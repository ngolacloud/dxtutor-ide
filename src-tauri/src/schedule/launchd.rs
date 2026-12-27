//! The macOS timer of a scheduled agent: a launchd agent of the person (`~/Library/LaunchAgents/<label>.plist`) that
//! runs this binary's `agent schedule run <id>`, as the `systemd --user` pair does on Linux.
//!
//! What launchd does differently, and what is done about it:
//! - it loads every plist of that folder at login, so a pause is `disable` (kept across logins) AND `bootout`;
//! - `bootout` kills a run under way (stopping a systemd timer does not): pausing or removing waits for the run;
//! - it does not say when a job runs next: [`next`] works it out from the same `when`, in local time;
//! - a time missed while the Mac slept runs when it wakes; one missed while it was off does not run.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use super::{hhmm, on_calendar, unit_name, Env, Schedule, DAYS};

/// The person's login session, where their agents live.
fn domain() -> String {
    #[cfg(unix)]
    let uid = unsafe { libc::getuid() };
    #[cfg(not(unix))]
    let uid = 0;
    format!("gui/{uid}")
}

fn target(s: &Schedule) -> String {
    format!("{}/{}", domain(), unit_name(&s.id))
}

pub fn file(env: &Env, s: &Schedule) -> PathBuf {
    env.units.join(format!("{}.plist", unit_name(&s.id)))
}

fn xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// `StartCalendarInterval` of a `when`: the keys left out mean «every».
fn interval(when: &str) -> Result<Vec<(&'static str, u8)>, String> {
    on_calendar(when)?;
    let parts: Vec<&str> = when.trim().split('@').collect();
    let at = |t: &str| hhmm(t).map(|(h, m)| vec![("Hour", h), ("Minute", m)]);
    Ok(match parts.as_slice() {
        [_, t] => at(t)?,
        [_, d, t] => {
            let mut v = at(t)?;
            v.push(("Weekday", day(d)));
            v
        }
        _ => vec![("Minute", 0)],
    })
}

/// 1 = Monday … 7 = Sunday (launchd takes 0 and 7 as Sunday).
fn day(d: &str) -> u8 {
    DAYS.iter().position(|x| *x == d).unwrap_or(0) as u8 + 1
}

pub fn plist(s: &Schedule, exe: &Path) -> Result<String, String> {
    let exe = exe.display().to_string();
    // an app opened from where it was downloaded runs from a random read-only copy that is gone the next time
    if exe.contains("/AppTranslocation/") {
        return Err("macOS is running the IDE from a temporary copy: move the app to Applications and open it from there".into());
    }
    let args: String = [exe.as_str(), "agent", "schedule", "run", &s.id]
        .iter()
        .map(|a| format!("\t\t<string>{}</string>\n", xml(a)))
        .collect();
    let when: String = interval(&s.when)?
        .iter()
        .map(|(k, v)| format!("\t\t<key>{k}</key>\n\t\t<integer>{v}</integer>\n"))
        .collect();
    Ok(format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
         <!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n\
         <plist version=\"1.0\">\n<dict>\n\t<key>Label</key>\n\t<string>{label}</string>\n\
         \t<key>ProgramArguments</key>\n\t<array>\n{args}\t</array>\n\
         \t<key>StartCalendarInterval</key>\n\t<dict>\n{when}\t</dict>\n\
         \t<key>Nice</key>\n\t<integer>10</integer>\n</dict>\n</plist>\n",
        label = xml(&unit_name(&s.id)),
    ))
}

fn ctl(env: &Env, args: &[&str]) -> Result<String, String> {
    let prog = &env.ctl;
    let o = std::process::Command::new(prog)
        .args(args)
        .output()
        .map_err(|e| format!("{prog}: {e} — scheduled agents need launchd"))?;
    if !o.status.success() {
        return Err(format!(
            "{prog} {}: {}",
            args.join(" "),
            String::from_utf8_lossy(&o.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&o.stdout).into_owned())
}

/// The jobs launchd knows, by label, and whether each runs now (`launchctl list`: PID, last status, label).
pub fn jobs(env: &Env) -> Result<HashMap<String, bool>, String> {
    Ok(ctl(env, &["list"])?
        .lines()
        .filter_map(|l| {
            let mut c = l.split('\t');
            let (pid, _, label) = (c.next()?, c.next()?, c.next()?);
            Some((label.trim().to_string(), pid.trim().parse::<u32>().is_ok()))
        })
        .collect())
}

/// What each action runs, as the approval dialog and the audit show it.
pub fn commands(env: &Env, action: &str, s: &Schedule) -> Vec<String> {
    let (t, f) = (target(s), file(env, s).display().to_string());
    match action {
        "add" => vec![
            format!("write {f}"),
            format!("launchctl bootstrap {} {f}", domain()),
        ],
        "remove" => vec![format!("launchctl bootout {t}"), format!("rm {f}")],
        "pause" => vec![
            format!("launchctl disable {t}"),
            format!("launchctl bootout {t}"),
        ],
        "resume" => vec![
            format!("launchctl enable {t}"),
            format!("launchctl bootstrap {} {f}", domain()),
        ],
        _ => vec![format!("launchctl kickstart {t}")],
    }
}

pub fn load(env: &Env, s: &Schedule) -> Result<(), String> {
    let f = file(env, s).display().to_string();
    ctl(env, &["bootstrap", &domain(), &f]).map(|_| ())
}

/// Takes the job out of launchd, never under a run: that would kill it halfway.
fn unload(env: &Env, s: &Schedule) -> Result<(), String> {
    match jobs(env)?.get(&unit_name(&s.id)) {
        Some(true) => Err(format!(
            "{} is running now: wait for it to end (stopping its timer on macOS would kill the run)",
            s.name
        )),
        Some(false) => ctl(env, &["bootout", &target(s)]).map(|_| ()),
        None => Ok(()),
    }
}

pub fn remove(env: &Env, s: &Schedule) -> Result<(), String> {
    unload(env, s)?;
    if s.paused {
        // the mark of the pause does not outlive the schedule
        let _ = ctl(env, &["enable", &target(s)]);
    }
    let _ = std::fs::remove_file(file(env, s));
    Ok(())
}

pub fn set_paused(env: &Env, s: &Schedule, paused: bool) -> Result<(), String> {
    let t = target(s);
    if paused {
        unload(env, s)?;
        ctl(env, &["disable", &t]).map(|_| ()).inspect_err(|_| {
            // not paused after all: its timer goes back
            let _ = load(env, s);
        })
    } else {
        ctl(env, &["enable", &t])?;
        if jobs(env)?.contains_key(&unit_name(&s.id)) {
            return Ok(());
        }
        load(env, s).inspect_err(|_| {
            let _ = ctl(env, &["disable", &t]);
        })
    }
}

pub fn start(env: &Env, s: &Schedule) -> Result<(), String> {
    if s.paused {
        return Err(format!("{} is paused: resume it to run it", s.name));
    }
    ctl(env, &["kickstart", &target(s)]).map(|_| ())
}

/// When a `when` comes next after `now` (seconds since the epoch), in local time.
#[cfg(unix)]
pub fn next(when: &str, now: u64) -> Option<u64> {
    let at = interval(when).ok()?;
    let get = |k: &str| at.iter().find(|(n, _)| *n == k).map(|(_, v)| *v as i32);
    let t = now as libc::time_t;
    let mut tm: libc::tm = unsafe { std::mem::zeroed() };
    if unsafe { libc::localtime_r(&t, &mut tm) }.is_null() {
        return None;
    }
    let make = |days: i32, hours: i32| {
        let mut x = tm;
        x.tm_sec = 0;
        x.tm_min = get("Minute").unwrap_or(0);
        x.tm_hour = get("Hour").unwrap_or(tm.tm_hour) + hours;
        x.tm_mday += days;
        x.tm_isdst = -1;
        unsafe { libc::mktime(&mut x) }
    };
    let first = match (get("Hour"), get("Weekday")) {
        (None, _) => make(0, 1),
        (_, None) => Some(make(0, 0))
            .filter(|x| *x > t)
            .unwrap_or_else(|| make(1, 0)),
        (_, Some(d)) => {
            let days = (d % 7 - tm.tm_wday).rem_euclid(7);
            Some(make(days, 0))
                .filter(|x| *x > t)
                .unwrap_or_else(|| make(days + 7, 0))
        }
    };
    u64::try_from(first).ok()
}

#[cfg(not(unix))]
pub fn next(_when: &str, _now: u64) -> Option<u64> {
    None
}

/// launchd starts a job with the system's bare PATH: a run would not find the person's `node` or `cargo`. The login
/// shell's PATH takes its place; one the caller chose is left alone.
pub fn person_path() {
    const BARE: &str = "/usr/bin:/bin:/usr/sbin:/sbin";
    if std::env::var("PATH").is_ok_and(|p| p == BARE) {
        if let Some(p) = crate::shellenv::get().get("PATH") {
            std::env::set_var("PATH", p);
        }
    }
}
