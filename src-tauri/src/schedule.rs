//! H6c (docs/v2/AUDIT-harness.md §6): scheduled agents — a headless Co-Dev request (`headless::run`) that runs on its
//! own at a set time, through a `systemd --user` timer that calls this same binary (`agent schedule run <id>`).
//!
//! ```text
//! dxtutor-ide agent schedule add --name nightly-review --when daily@07:30 --cwd ~/src/shop -p "review yesterday's commits"
//!                                [--write] [--provider P] [--model M] [--effort E]
//! dxtutor-ide agent schedule list | run <id> | remove <id>
//! ```
//! Rules (here, not in a UI): a schedule is the PERSON's — it lives in the IDE's config (`schedules.json`), never in a
//! project file, so a repository can never make an agent run by itself; it is READ-ONLY by default (the plan mode,
//! where not even a plan is approved) and writes only with `--write` (then `auto` mode: the person's rules decide, and
//! whatever the policy asks is refused — nobody is there); each run is kept (`<data>/schedules/<id>/<time>.json`) and
//! goes to the project's audit log like any Co-Dev session; a desktop notification says how it ended, when
//! `notify-send` exists. `when` is `hourly`, `daily@HH:MM` or `weekly@Mon@HH:MM` (local time). `DXTUTOR_SYSTEMCTL`
//! points at another `systemctl` (the tests use a fake one).

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::headless::{self, Args};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub id: String,
    pub name: String,
    /// `hourly`, `daily@HH:MM` or `weekly@Mon@HH:MM`
    pub when: String,
    pub cwd: String,
    pub prompt: String,
    #[serde(default)]
    pub write: bool,
    #[serde(default)]
    pub provider: Option<String>,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub effort: Option<String>,
    pub created: u64,
    /// stopped by the person (its timer disabled); `resume` starts it again
    #[serde(default)]
    pub paused: bool,
}

/// Where a schedule lives and what runs it: the process's own by default (`Env::current`); the tests point it at
/// temporary folders and a fake `systemctl`.
#[derive(Debug, Clone)]
pub struct Env {
    /// `schedules.json`
    pub config: PathBuf,
    /// `schedules/<id>/<time>.json`, the kept runs
    pub data: PathBuf,
    /// the `systemd --user` unit folder
    pub units: PathBuf,
    pub systemctl: String,
    /// the binary the service runs (`agent schedule run <id>`)
    pub exe: Option<PathBuf>,
}

impl Env {
    pub fn current() -> Env {
        Env {
            config: headless::config_dir(),
            data: headless::data_dir(),
            units: unit_dir(),
            systemctl: std::env::var("DXTUTOR_SYSTEMCTL").unwrap_or_else(|_| "systemctl".into()),
            exe: std::env::current_exe().ok(),
        }
    }
}

const DAYS: &[&str] = &["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

fn hhmm(s: &str) -> Result<(u8, u8), String> {
    let (h, m) = s
        .split_once(':')
        .ok_or_else(|| format!("«{s}» is not HH:MM"))?;
    let (h, m): (u8, u8) = (
        h.parse().map_err(|_| format!("«{s}» is not HH:MM"))?,
        m.parse().map_err(|_| format!("«{s}» is not HH:MM"))?,
    );
    if h > 23 || m > 59 {
        return Err(format!("«{s}» is not a time of day"));
    }
    Ok((h, m))
}

/// The systemd `OnCalendar=` of a `when` (only the forms above: nothing else reaches the unit file).
pub fn on_calendar(when: &str) -> Result<String, String> {
    let parts: Vec<&str> = when.trim().split('@').collect();
    match parts.as_slice() {
        ["hourly"] => Ok("hourly".into()),
        ["daily", t] => hhmm(t).map(|(h, m)| format!("*-*-* {h:02}:{m:02}:00")),
        ["weekly", d, t] if DAYS.contains(d) => {
            hhmm(t).map(|(h, m)| format!("{d} *-*-* {h:02}:{m:02}:00"))
        }
        _ => Err(format!(
            "«{when}»: use hourly, daily@HH:MM or weekly@Mon@HH:MM (Mon…Sun)"
        )),
    }
}

fn valid_name(n: &str) -> bool {
    !n.is_empty()
        && n.len() <= 40
        && n.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn store_file(env: &Env) -> PathBuf {
    env.config.join("schedules.json")
}

pub fn load() -> Vec<Schedule> {
    load_in(&Env::current())
}

pub fn load_in(env: &Env) -> Vec<Schedule> {
    std::fs::read_to_string(store_file(env))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

fn save(env: &Env, all: &[Schedule]) -> Result<(), String> {
    let f = store_file(env);
    if let Some(d) = f.parent() {
        std::fs::create_dir_all(d).map_err(|e| format!("{}: {e}", d.display()))?;
    }
    std::fs::write(&f, serde_json::to_string_pretty(all).unwrap_or_default())
        .map_err(|e| format!("{}: {e}", f.display()))
}

fn unit_dir() -> PathBuf {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            PathBuf::from(std::env::var_os("HOME").unwrap_or_default()).join(".config")
        });
    base.join("systemd/user")
}

fn unit_name(id: &str) -> String {
    format!("dxtutor-agent-{id}")
}

fn systemctl(env: &Env, args: &[&str]) -> Result<String, String> {
    let prog = &env.systemctl;
    let o = std::process::Command::new(prog)
        .arg("--user")
        .args(args)
        .output()
        .map_err(|e| format!("{prog}: {e} — scheduled agents need systemd --user"))?;
    if !o.status.success() {
        return Err(format!(
            "{prog} --user {}: {}",
            args.join(" "),
            String::from_utf8_lossy(&o.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&o.stdout).into_owned())
}

/// The unit files of a schedule: the service runs this binary's `agent schedule run <id>`; the timer is persistent
/// (a run missed while the machine was off happens at the next start).
pub fn units(s: &Schedule, exe: &Path) -> Result<(String, String), String> {
    let cal = on_calendar(&s.when)?;
    let exe = exe.display().to_string();
    if exe.contains(char::is_whitespace) || exe.contains(['"', '\'', '\\', '%']) {
        return Err(format!(
            "the IDE's path «{exe}» has characters a unit file cannot hold"
        ));
    }
    let service = format!(
        "[Unit]\nDescription=dxtutor scheduled agent {name}\n\n[Service]\nType=oneshot\nExecStart={exe} agent schedule run {id}\nNice=10\n",
        name = s.name,
        id = s.id
    );
    let timer = format!(
        "[Unit]\nDescription=dxtutor scheduled agent {name}\n\n[Timer]\nOnCalendar={cal}\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n",
        name = s.name
    );
    Ok((service, timer))
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// What adding a schedule does, before it is done: the schedule as it will be kept (name checked, folder canonical,
/// id), the two unit files and the `systemctl` commands — what the approval dialog shows. `created` is the time the
/// id is made from: the same plan gives the same id when it is added (`add_planned`).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub schedule: Schedule,
    pub calendar: String,
    pub service: String,
    pub timer: String,
    pub unit: String,
    pub commands: Vec<String>,
}

pub fn plan(env: &Env, mut s: Schedule, created: u64) -> Result<Plan, String> {
    if !valid_name(&s.name) {
        return Err("--name: letters, digits, - and _ (at most 40)".into());
    }
    let calendar = on_calendar(&s.when)?;
    if s.prompt.trim().is_empty() {
        return Err("a schedule needs a request (-p)".into());
    }
    if s.prompt.chars().count() > MAX_PROMPT {
        return Err(format!(
            "the request is longer than {MAX_PROMPT} characters"
        ));
    }
    let cwd = PathBuf::from(&s.cwd)
        .canonicalize()
        .map_err(|e| format!("--cwd {}: {e}", s.cwd))?;
    s.cwd = cwd.display().to_string();
    if load_in(env).iter().any(|x| x.name == s.name) {
        return Err(format!(
            "a schedule named {} exists: remove it first",
            s.name
        ));
    }
    s.created = created;
    s.paused = false;
    s.id = format!("{}-{:x}", s.name, s.created);
    let exe = env
        .exe
        .clone()
        .ok_or("the IDE cannot find its own binary")?;
    let (service, timer) = units(&s, &exe)?;
    let unit = unit_name(&s.id);
    Ok(Plan {
        commands: vec![
            format!(
                "write {}",
                env.units.join(format!("{unit}.service")).display()
            ),
            format!(
                "write {}",
                env.units.join(format!("{unit}.timer")).display()
            ),
            "systemctl --user daemon-reload".into(),
            format!("systemctl --user enable --now {unit}.timer"),
        ],
        schedule: s,
        calendar,
        service,
        timer,
        unit,
    })
}

/// The longest request a schedule keeps (characters).
pub const MAX_PROMPT: usize = 8000;

/// Adds a schedule and installs its timer.
pub fn add(s: Schedule) -> Result<Schedule, String> {
    add_planned(&Env::current(), s, now())
}

/// [`add`] with the `created` of the plan the person approved (within the last hour; otherwise now).
pub fn add_planned(env: &Env, s: Schedule, created: u64) -> Result<Schedule, String> {
    let t = now();
    let created = if created <= t && t - created <= 3600 {
        created
    } else {
        t
    };
    let p = plan(env, s, created)?;
    let dir = &env.units;
    std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let name = &p.unit;
    std::fs::write(dir.join(format!("{name}.service")), &p.service).map_err(|e| e.to_string())?;
    std::fs::write(dir.join(format!("{name}.timer")), &p.timer).map_err(|e| e.to_string())?;
    let installed = systemctl(env, &["daemon-reload"])
        .and_then(|_| systemctl(env, &["enable", "--now", &format!("{name}.timer")]));
    if let Err(e) = installed {
        let _ = std::fs::remove_file(dir.join(format!("{name}.service")));
        let _ = std::fs::remove_file(dir.join(format!("{name}.timer")));
        return Err(e);
    }
    let mut all = load_in(env);
    all.push(p.schedule.clone());
    save(env, &all)?;
    Ok(p.schedule)
}

fn find(env: &Env, key: &str) -> Result<(Vec<Schedule>, usize), String> {
    let all = load_in(env);
    let i = all
        .iter()
        .position(|s| s.id == key || s.name == key)
        .ok_or_else(|| format!("no schedule {key}"))?;
    Ok((all, i))
}

/// A schedule by id or name.
pub fn get(env: &Env, key: &str) -> Result<Schedule, String> {
    find(env, key).map(|(all, i)| all[i].clone())
}

/// Removes a schedule (by id or name): the timer stops, the units go; its kept runs stay.
pub fn remove(key: &str) -> Result<Schedule, String> {
    remove_in(&Env::current(), key)
}

pub fn remove_in(env: &Env, key: &str) -> Result<Schedule, String> {
    let (mut all, i) = find(env, key)?;
    let s = all.remove(i);
    let name = unit_name(&s.id);
    let _ = systemctl(env, &["disable", "--now", &format!("{name}.timer")]);
    let _ = std::fs::remove_file(env.units.join(format!("{name}.service")));
    let _ = std::fs::remove_file(env.units.join(format!("{name}.timer")));
    let _ = systemctl(env, &["daemon-reload"]);
    save(env, &all)?;
    Ok(s)
}

/// Pauses a schedule (its timer is disabled and stopped: nothing runs until it is resumed) or resumes it.
pub fn set_paused(env: &Env, key: &str, paused: bool) -> Result<Schedule, String> {
    let (mut all, i) = find(env, key)?;
    let timer = format!("{}.timer", unit_name(&all[i].id));
    if paused {
        systemctl(env, &["disable", "--now", &timer])?;
    } else {
        systemctl(env, &["enable", "--now", &timer])?;
    }
    all[i].paused = paused;
    save(env, &all)?;
    Ok(all[i].clone())
}

/// Runs a schedule now, as its timer would: systemd starts its service (in the background, with the same unit), so
/// the run is the same one the timer makes — read-only unless the schedule writes — and is kept and notified.
pub fn start(env: &Env, key: &str) -> Result<Schedule, String> {
    let s = get(env, key)?;
    systemctl(
        env,
        &[
            "start",
            "--no-block",
            &format!("{}.service", unit_name(&s.id)),
        ],
    )?;
    Ok(s)
}

/// When a timer runs next and ran last (ms since the epoch), as systemd says.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Timer {
    pub next_ms: Option<u64>,
    pub last_ms: Option<u64>,
}

/// One kept run, short: enough for the list (the result's start, masked).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunInfo {
    /// seconds since the epoch
    pub at: u64,
    pub outcome: String,
    pub result: String,
    pub requests: u64,
    pub cost_usd: Option<f64>,
    pub refused: Vec<String>,
}

/// `scheduled` (the timer is on), `running` (its service runs now), `paused`, or `missing` (in the list, but systemd
/// does not know its timer: the units were removed outside the IDE).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub schedule: Schedule,
    pub state: &'static str,
    pub timer: Timer,
    pub runs: Vec<RunInfo>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// `systemd --user` answers (without it nothing can be scheduled)
    pub available: bool,
    pub reason: Option<String>,
    pub items: Vec<Item>,
}

/// The runs kept per schedule in the status (newest first).
pub const STATUS_RUNS: usize = 10;
/// The longest result the status carries per run (characters).
pub const RESULT_MAX: usize = 4000;

fn us_to_ms(v: &serde_json::Value) -> Option<u64> {
    v.as_u64().filter(|n| *n > 0).map(|n| n / 1000)
}

/// Every schedule with its timer, whether it runs now, and its last runs — read only.
pub fn status(env: &Env) -> Status {
    let reachable = systemctl(env, &["show-environment"]);
    let (timers, services) = if reachable.is_ok() {
        let json = |args: &[&str]| -> Vec<serde_json::Value> {
            systemctl(env, args)
                .ok()
                .and_then(|o| serde_json::from_str(&o).ok())
                .unwrap_or_default()
        };
        (
            json(&[
                "list-timers",
                "--all",
                "--output=json",
                "--no-pager",
                "dxtutor-agent-*.timer",
            ]),
            json(&[
                "list-units",
                "--all",
                "--output=json",
                "--no-pager",
                "dxtutor-agent-*.service",
            ]),
        )
    } else {
        (vec![], vec![])
    };
    let mask = tutor_protect::redact::current();
    let items = load_in(env)
        .into_iter()
        .map(|s| {
            let unit = unit_name(&s.id);
            let t = timers
                .iter()
                .find(|t| t["unit"] == format!("{unit}.timer").as_str());
            let running = services.iter().any(|u| {
                u["unit"] == format!("{unit}.service").as_str()
                    && matches!(u["active"].as_str(), Some("active" | "activating"))
            });
            let timer = t
                .map(|t| Timer {
                    next_ms: us_to_ms(&t["next"]),
                    last_ms: us_to_ms(&t["last"]),
                })
                .unwrap_or_default();
            let state = if running {
                "running"
            } else if s.paused {
                "paused"
            } else if reachable.is_ok() && t.is_none() {
                "missing"
            } else {
                "scheduled"
            };
            let runs = run_infos(env, &s.id, &mask);
            Item {
                schedule: s,
                state,
                timer,
                runs,
            }
        })
        .collect();
    Status {
        available: reachable.is_ok(),
        reason: reachable.err(),
        items,
    }
}

fn run_infos(env: &Env, id: &str, mask: &tutor_protect::redact::Redactor) -> Vec<RunInfo> {
    let Ok(rd) = std::fs::read_dir(runs_dir(env, id)) else {
        return vec![];
    };
    let mut v: Vec<(u64, PathBuf)> = rd
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            let at: u64 = p.file_stem()?.to_str()?.parse().ok()?;
            (p.extension()? == "json").then_some((at, p))
        })
        .collect();
    v.sort_by_key(|a| std::cmp::Reverse(a.0));
    v.into_iter()
        .take(STATUS_RUNS)
        .filter_map(|(at, p)| {
            let j: serde_json::Value =
                serde_json::from_str(&std::fs::read_to_string(p).ok()?).ok()?;
            let result = mask.mask(j["result"].as_str().unwrap_or(""));
            let mut cut: String = result.chars().take(RESULT_MAX).collect();
            if result.chars().count() > RESULT_MAX {
                cut.push('…');
            }
            Some(RunInfo {
                at,
                outcome: j["outcome"].as_str().unwrap_or("?").to_string(),
                result: cut,
                requests: j["requests"].as_u64().unwrap_or(0),
                cost_usd: j["cost_usd"].as_f64(),
                refused: j["refused"]
                    .as_array()
                    .map(|a| {
                        a.iter()
                            .filter_map(|x| x.as_str().map(|x| mask.mask(x)))
                            .collect()
                    })
                    .unwrap_or_default(),
            })
        })
        .collect()
}

fn runs_dir(env: &Env, id: &str) -> PathBuf {
    env.data.join("schedules").join(id)
}

/// The kept runs of a schedule, newest first: (file stem = time, outcome).
pub fn runs(id: &str) -> Vec<(String, String)> {
    let mut v: Vec<(String, String)> = std::fs::read_dir(runs_dir(&Env::current(), id))
        .map(|rd| {
            rd.flatten()
                .filter_map(|e| {
                    let t = std::fs::read_to_string(e.path()).ok()?;
                    let j: serde_json::Value = serde_json::from_str(&t).ok()?;
                    Some((
                        e.path().file_stem()?.to_string_lossy().to_string(),
                        j["outcome"].as_str().unwrap_or("?").to_string(),
                    ))
                })
                .collect()
        })
        .unwrap_or_default();
    v.sort_by(|a, b| b.0.cmp(&a.0));
    v
}

/// Runs a schedule now (what its timer calls): headless, read-only unless `write`; the outcome is kept and notified.
pub fn run_now(key: &str) -> Result<headless::Outcome, String> {
    let s = load()
        .into_iter()
        .find(|s| s.id == key || s.name == key)
        .ok_or_else(|| format!("no schedule {key}"))?;
    let a = Args {
        cwd: Some(PathBuf::from(&s.cwd)),
        provider: s.provider.clone(),
        model: s.model.clone(),
        effort: s.effort.clone(),
        mode: "auto".into(),
        output: "json".into(),
        plan: !s.write,
        ..Default::default()
    };
    let out = headless::run(&a, &s.prompt, &mut |_| {});
    let dir = runs_dir(&Env::current(), &s.id);
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let file = dir.join(format!("{}.json", now()));
    std::fs::write(
        &file,
        serde_json::to_string_pretty(&out).unwrap_or_default(),
    )
    .map_err(|e| format!("{}: {e}", file.display()))?;
    // best effort: a desktop notification of how it ended
    let summary: String = out
        .result
        .lines()
        .next()
        .unwrap_or("")
        .chars()
        .take(160)
        .collect();
    let _ = std::process::Command::new("notify-send")
        .args([&format!("dxtutor · {} — {}", s.name, out.outcome), &summary])
        .output();
    Ok(out)
}

fn value(args: &[String], i: &mut usize, name: &str) -> Result<String, String> {
    *i += 1;
    args.get(*i)
        .cloned()
        .ok_or_else(|| format!("{name} needs a value"))
}

const USAGE: &str =
    "usage: dxtutor-ide agent schedule add --name N --when hourly|daily@HH:MM|weekly@Mon@HH:MM \
--cwd DIR -p REQUEST [--write] [--provider P] [--model M] [--effort E]\n\
       dxtutor-ide agent schedule list | run <id|name> | remove <id|name>";

/// `agent schedule …`: the exit code.
pub fn cli(args: &[String]) -> i32 {
    match args.first().map(String::as_str) {
        Some("add") => {
            let mut s = Schedule {
                id: String::new(),
                name: String::new(),
                when: String::new(),
                cwd: ".".into(),
                prompt: String::new(),
                write: false,
                provider: None,
                model: None,
                effort: None,
                created: 0,
                paused: false,
            };
            let mut i = 1;
            while i < args.len() {
                let r = match args[i].as_str() {
                    "--name" => value(args, &mut i, "--name").map(|v| s.name = v),
                    "--when" => value(args, &mut i, "--when").map(|v| s.when = v),
                    "--cwd" | "-C" => value(args, &mut i, "--cwd").map(|v| s.cwd = v),
                    "-p" | "--prompt" => value(args, &mut i, "-p").map(|v| s.prompt = v),
                    "--provider" => value(args, &mut i, "--provider").map(|v| s.provider = Some(v)),
                    "--model" => value(args, &mut i, "--model").map(|v| s.model = Some(v)),
                    "--effort" => value(args, &mut i, "--effort").map(|v| s.effort = Some(v)),
                    "--write" => {
                        s.write = true;
                        Ok(())
                    }
                    o => Err(format!("unknown option {o}\n{USAGE}")),
                };
                if let Err(e) = r {
                    eprintln!("{e}");
                    return 2;
                }
                i += 1;
            }
            match add(s) {
                Ok(s) => {
                    println!(
                        "scheduled {} ({}, {}) in {} — {}",
                        s.id,
                        s.when,
                        if s.write { "may write" } else { "read-only" },
                        s.cwd,
                        unit_name(&s.id)
                    );
                    0
                }
                Err(e) => {
                    eprintln!("{e}");
                    1
                }
            }
        }
        Some("list") => {
            let all = load();
            if all.is_empty() {
                println!("no scheduled agents");
            }
            for s in all {
                let last = runs(&s.id)
                    .into_iter()
                    .next()
                    .map(|(t, o)| format!("last run {t}: {o}"))
                    .unwrap_or_else(|| "never ran".into());
                println!(
                    "{}  {}  {}  {}  — {}\n    {}",
                    s.id,
                    s.when,
                    if s.write { "write" } else { "read-only" },
                    s.cwd,
                    last,
                    s.prompt.lines().next().unwrap_or("")
                );
            }
            0
        }
        Some("run") => match args.get(1).map(|k| run_now(k)) {
            Some(Ok(out)) => {
                println!("{}", out.result.trim_end());
                headless::exit_code(&out.outcome)
            }
            Some(Err(e)) => {
                eprintln!("{e}");
                1
            }
            None => {
                eprintln!("{USAGE}");
                2
            }
        },
        Some("remove") => match args.get(1).map(|k| remove(k)) {
            Some(Ok(s)) => {
                println!("removed {}", s.id);
                0
            }
            Some(Err(e)) => {
                eprintln!("{e}");
                1
            }
            None => {
                eprintln!("{USAGE}");
                2
            }
        },
        _ => {
            eprintln!("{USAGE}");
            2
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn when_becomes_a_calendar_and_nothing_else_reaches_the_unit() {
        assert_eq!(on_calendar("hourly").unwrap(), "hourly");
        assert_eq!(on_calendar("daily@07:30").unwrap(), "*-*-* 07:30:00");
        assert_eq!(
            on_calendar("weekly@Mon@9:05").unwrap(),
            "Mon *-*-* 09:05:00"
        );
        for bad in [
            "daily@25:00",
            "daily@7",
            "weekly@Funday@10:00",
            "minutely",
            "daily@07:30\nExecStart=/bin/sh",
            "",
        ] {
            assert!(on_calendar(bad).is_err(), "{bad:?}");
        }
        assert!(valid_name("nightly-review") && !valid_name("a b") && !valid_name("x\ny"));
        let s = Schedule {
            id: "nightly-1".into(),
            name: "nightly".into(),
            when: "daily@07:30".into(),
            cwd: "/p".into(),
            prompt: "x".into(),
            write: false,
            provider: None,
            model: None,
            effort: None,
            created: 1,
            paused: false,
        };
        let (service, timer) = units(&s, Path::new("/opt/dxtutor/dxtutor-ide")).unwrap();
        assert!(service.contains("ExecStart=/opt/dxtutor/dxtutor-ide agent schedule run nightly-1"));
        assert!(timer.contains("OnCalendar=*-*-* 07:30:00") && timer.contains("Persistent=true"));
        assert!(units(&s, Path::new("/opt/my apps/dxtutor-ide")).is_err());
    }

    /// A fake `systemctl`: keeps its arguments, answers `list-timers`/`list-units` from files the test writes, and
    /// fails everything when `down` exists (no `systemd --user`).
    fn fake(dir: &Path) -> Env {
        let bin = dir.join("systemctl");
        tutor_testkit::write_exec(
            &bin,
            &format!(
                "#!/bin/sh\nD='{d}'\n[ -e \"$D/down\" ] && {{ echo 'Failed to connect to bus' >&2; exit 1; }}\n\
                 echo \"$@\" >> \"$D/calls\"\ncase \"$*\" in\n*list-timers*) cat \"$D/timers.json\" 2>/dev/null || echo '[]';;\n\
                 *list-units*) cat \"$D/units.json\" 2>/dev/null || echo '[]';;\nesac\nexit 0\n",
                d = dir.display()
            ),
        );
        Env {
            config: dir.join("cfg"),
            data: dir.join("data"),
            units: dir.join("units"),
            systemctl: bin.display().to_string(),
            exe: Some(PathBuf::from("/opt/dxtutor/dxtutor-ide")),
        }
    }

    fn input(name: &str, cwd: &Path) -> Schedule {
        Schedule {
            id: String::new(),
            name: name.into(),
            when: "daily@07:30".into(),
            cwd: cwd.display().to_string(),
            prompt: "review yesterday's commits".into(),
            write: false,
            provider: None,
            model: None,
            effort: None,
            created: 0,
            paused: false,
        }
    }

    fn calls(dir: &Path) -> String {
        std::fs::read_to_string(dir.join("calls")).unwrap_or_default()
    }

    #[test]
    fn the_plan_is_what_is_added_and_the_panel_sees_each_state() {
        let d = tempfile::tempdir().unwrap();
        let env = fake(d.path());
        let proj = d.path().join("proj");
        std::fs::create_dir_all(&proj).unwrap();
        let t = now() - 30;

        // the plan: the schedule as kept, the units and the exact commands; nothing written
        let p = plan(&env, input("nightly", &proj), t).unwrap();
        assert_eq!(p.schedule.id, format!("nightly-{t:x}"));
        assert_eq!(
            p.schedule.cwd,
            proj.canonicalize().unwrap().display().to_string()
        );
        assert_eq!(p.calendar, "*-*-* 07:30:00");
        assert_eq!(
            p.commands[3],
            format!("systemctl --user enable --now dxtutor-agent-nightly-{t:x}.timer")
        );
        assert!(p.service.contains(&format!(
            "ExecStart=/opt/dxtutor/dxtutor-ide agent schedule run nightly-{t:x}"
        )));
        assert!(!env.units.exists() && calls(d.path()).is_empty());
        for bad in [
            Schedule {
                name: "a b".into(),
                ..input("x", &proj)
            },
            Schedule {
                when: "daily@07:30\nExecStart=/bin/sh".into(),
                ..input("x", &proj)
            },
            Schedule {
                prompt: " ".into(),
                ..input("x", &proj)
            },
            Schedule {
                prompt: "x".repeat(MAX_PROMPT + 1),
                ..input("x", &proj)
            },
            Schedule {
                cwd: d.path().join("nope").display().to_string(),
                ..input("x", &proj)
            },
        ] {
            assert!(plan(&env, bad.clone(), t).is_err(), "{bad:?}");
        }

        // added with the approved plan's time: the same id, the units, the timer on
        let s = add_planned(&env, input("nightly", &proj), t).unwrap();
        assert_eq!(s.id, p.schedule.id);
        let unit = format!("dxtutor-agent-{}", s.id);
        assert_eq!(
            std::fs::read_to_string(env.units.join(format!("{unit}.timer"))).unwrap(),
            p.timer
        );
        assert!(calls(d.path()).contains(&format!("--user enable --now {unit}.timer")));
        assert!(
            plan(&env, input("nightly", &proj), t).is_err(),
            "the name is taken"
        );
        // a plan older than an hour does not set the id
        let old = add_planned(&env, input("weekly", &proj), t - 7200).unwrap();
        assert_ne!(old.id, format!("weekly-{:x}", t - 7200));

        // the state: systemd's timer (µs → ms), a run kept (masked, newest first)
        std::fs::write(
            d.path().join("timers.json"),
            format!(
                r#"[{{"next":1796580287501346,"last":1796576491284244,"unit":"{unit}.timer"}}]"#
            ),
        )
        .unwrap();
        let runs = env.data.join("schedules").join(&s.id);
        std::fs::create_dir_all(&runs).unwrap();
        std::fs::write(
            runs.join("100.json"),
            r#"{"outcome":"done","result":"old","requests":1}"#,
        )
        .unwrap();
        std::fs::write(
            runs.join("200.json"),
            r#"{"outcome":"refused","result":"token ghp_0123456789abcdefghijABCDEFGHIJ seen","requests":3,"cost_usd":0.012,"refused":["bash: rm -rf x"]}"#,
        )
        .unwrap();
        let st = status(&env);
        assert!(st.available && st.reason.is_none());
        let it = st.items.iter().find(|i| i.schedule.id == s.id).unwrap();
        assert_eq!(it.state, "scheduled");
        assert_eq!(
            it.timer,
            Timer {
                next_ms: Some(1796580287501),
                last_ms: Some(1796576491284)
            }
        );
        assert_eq!(
            it.runs.iter().map(|r| r.at).collect::<Vec<_>>(),
            vec![200, 100]
        );
        assert_eq!(
            (
                it.runs[0].outcome.as_str(),
                it.runs[0].requests,
                it.runs[0].cost_usd
            ),
            ("refused", 3, Some(0.012))
        );
        assert!(
            !it.runs[0].result.contains("ghp_0123456789"),
            "{}",
            it.runs[0].result
        );
        assert_eq!(it.runs[0].refused, vec!["bash: rm -rf x"]);
        // the other one: systemd does not know its timer
        assert_eq!(
            st.items
                .iter()
                .find(|i| i.schedule.id == old.id)
                .unwrap()
                .state,
            "missing"
        );

        // running now; paused; resumed; run now
        std::fs::write(
            d.path().join("units.json"),
            format!(r#"[{{"unit":"{unit}.service","active":"activating"}}]"#),
        )
        .unwrap();
        assert_eq!(status(&env).items[0].state, "running");
        std::fs::remove_file(d.path().join("units.json")).unwrap();
        assert!(set_paused(&env, &s.id, true).unwrap().paused);
        assert!(calls(d.path()).contains(&format!("--user disable --now {unit}.timer")));
        assert_eq!(status(&env).items[0].state, "paused");
        assert!(!set_paused(&env, "nightly", false).unwrap().paused);
        start(&env, &s.id).unwrap();
        assert!(calls(d.path()).contains(&format!("--user start --no-block {unit}.service")));
        assert!(start(&env, "nope").is_err());

        // without systemd --user: said, nothing changes, the list is still read
        std::fs::write(d.path().join("down"), "").unwrap();
        let st = status(&env);
        assert!(!st.available && st.reason.as_deref().unwrap().contains("bus"));
        assert_eq!(st.items.len(), 2);
        assert_eq!(st.items[0].state, "scheduled");
        assert!(set_paused(&env, &s.id, true).is_err());
        assert!(
            !load_in(&env)[0].paused,
            "a pause that systemd refused is not recorded"
        );
        std::fs::remove_file(d.path().join("down")).unwrap();

        // removed: the units go, the runs stay
        remove_in(&env, &s.id).unwrap();
        assert!(!env.units.join(format!("{unit}.timer")).exists());
        assert!(runs.join("200.json").exists());
        assert_eq!(load_in(&env).len(), 1);
    }
}
