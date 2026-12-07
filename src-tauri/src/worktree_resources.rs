//! UI phase 10b: the processes that run in a worktree, and putting a worktree to sleep — stopping them while the
//! worktree stays. A process is a worktree's when its working directory is inside it (a dev server, an external
//! agent's CLI, a watcher, a shell): read from `/proc` (Linux; elsewhere nothing is measured and nothing is
//! stopped). The IDE itself and its ancestors are never listed. Stopping sends SIGTERM only to the processes the
//! person approved, each checked again (the same pid, the same start time, still inside) right before.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// A process running in a worktree.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Proc {
    pub pid: u32,
    /// its start time (clock ticks since boot): with the pid, it names THIS process (a pid is reused)
    pub start: u64,
    /// its command line, cut
    pub command: String,
    /// resident memory (KiB)
    pub rss_kb: u64,
}

/// A process the person approved to stop.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
pub struct Target {
    pub pid: u32,
    pub start: u64,
}

/// What stopping did.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Slept {
    /// asked to stop and gone
    pub stopped: Vec<u32>,
    /// asked to stop, still running after the wait
    pub remaining: Vec<u32>,
    /// not touched: gone already, another process with that pid now, or no longer inside
    pub skipped: Vec<u32>,
}

/// Are processes measured on this system?
pub const MEASURED: bool = cfg!(target_os = "linux");

const COMMAND_MAX: usize = 200;

#[cfg(target_os = "linux")]
mod linux {
    use super::*;

    /// (ppid, start) of a process, from `/proc/<pid>/stat` (the name may hold spaces and parentheses).
    pub fn stat(pid: u32) -> Option<(u32, u64)> {
        let s = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
        let rest = &s[s.rfind(')')? + 2..];
        let f: Vec<&str> = rest.split_whitespace().collect();
        Some((f.get(1)?.parse().ok()?, f.get(19)?.parse().ok()?))
    }

    pub fn cwd(pid: u32) -> Option<PathBuf> {
        std::fs::read_link(format!("/proc/{pid}/cwd")).ok()
    }

    pub fn command(pid: u32) -> String {
        let raw = std::fs::read(format!("/proc/{pid}/cmdline")).unwrap_or_default();
        let mut s = raw
            .split(|b| *b == 0)
            .filter(|p| !p.is_empty())
            .map(|p| String::from_utf8_lossy(p).into_owned())
            .collect::<Vec<_>>()
            .join(" ");
        if s.is_empty() {
            s = std::fs::read_to_string(format!("/proc/{pid}/comm"))
                .map(|c| format!("[{}]", c.trim()))
                .unwrap_or_default();
        }
        if s.chars().count() > COMMAND_MAX {
            s = s.chars().take(COMMAND_MAX - 1).collect::<String>() + "…";
        }
        s
    }

    pub fn rss_kb(pid: u32) -> u64 {
        std::fs::read_to_string(format!("/proc/{pid}/status"))
            .ok()
            .and_then(|s| {
                s.lines()
                    .find(|l| l.starts_with("VmRSS:"))
                    .and_then(|l| l.split_whitespace().nth(1)?.parse().ok())
            })
            .unwrap_or(0)
    }

    pub fn pids() -> Vec<u32> {
        std::fs::read_dir("/proc")
            .map(|rd| {
                rd.flatten()
                    .filter_map(|e| e.file_name().to_str()?.parse().ok())
                    .collect()
            })
            .unwrap_or_default()
    }

    /// This process and its ancestors (never stopped: stopping them would stop the IDE).
    pub fn own_line() -> Vec<u32> {
        let mut v = vec![std::process::id()];
        let mut p = std::process::id();
        for _ in 0..64 {
            match stat(p) {
                Some((pp, _)) if pp > 1 && !v.contains(&pp) => {
                    v.push(pp);
                    p = pp;
                }
                _ => break,
            }
        }
        v
    }
}

fn canon(p: &Path) -> PathBuf {
    std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf())
}

/// The processes of each folder in `dirs` (same order). A process inside two (a worktree inside another) is the
/// innermost one's.
pub fn processes_in(dirs: &[PathBuf]) -> Vec<Vec<Proc>> {
    let mut out: Vec<Vec<Proc>> = vec![vec![]; dirs.len()];
    #[cfg(target_os = "linux")]
    {
        let tops: Vec<PathBuf> = dirs.iter().map(|d| canon(d)).collect();
        let own = linux::own_line();
        for pid in linux::pids() {
            if own.contains(&pid) {
                continue;
            }
            let Some(cwd) = linux::cwd(pid) else { continue };
            let best = tops
                .iter()
                .enumerate()
                .filter(|(_, t)| cwd.starts_with(t))
                .max_by_key(|(_, t)| t.as_os_str().len())
                .map(|(i, _)| i);
            let (Some(i), Some((_, start))) = (best, linux::stat(pid)) else {
                continue;
            };
            out[i].push(Proc {
                pid,
                start,
                command: linux::command(pid),
                rss_kb: linux::rss_kb(pid),
            });
        }
        for v in &mut out {
            v.sort_by_key(|p| p.pid);
        }
    }
    out
}

/// Stops the approved processes of the folder `top`: SIGTERM to each that is still the same process and still
/// inside, then waits up to `wait` for them to go. Never this process nor its ancestors.
pub fn sleep(top: &Path, targets: &[Target], wait: std::time::Duration) -> Result<Slept, String> {
    if !MEASURED {
        return Err("processes are not measured on this system: nothing was stopped".into());
    }
    let mut r = Slept::default();
    #[cfg(target_os = "linux")]
    {
        let top = canon(top);
        let own = linux::own_line();
        let mut sent = vec![];
        for t in targets {
            let same = linux::stat(t.pid).is_some_and(|(_, s)| s == t.start);
            let inside = linux::cwd(t.pid).is_some_and(|c| c.starts_with(&top));
            if own.contains(&t.pid) || !same || !inside {
                r.skipped.push(t.pid);
                continue;
            }
            // SAFETY: a plain signal to a pid we have just checked
            if unsafe { libc::kill(t.pid as libc::pid_t, libc::SIGTERM) } == 0 {
                sent.push(*t);
            } else {
                r.skipped.push(t.pid);
            }
        }
        let alive =
            |t: &Target| linux::stat(t.pid).is_some_and(|(_, s)| s == t.start) && !zombie(t.pid);
        let until = std::time::Instant::now() + wait;
        while sent.iter().any(alive) && std::time::Instant::now() < until {
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        for t in sent {
            if alive(&t) {
                r.remaining.push(t.pid);
            } else {
                r.stopped.push(t.pid);
            }
        }
    }
    #[cfg(not(target_os = "linux"))]
    let _ = (top, targets, wait);
    Ok(r)
}

#[cfg(target_os = "linux")]
fn zombie(pid: u32) -> bool {
    std::fs::read_to_string(format!("/proc/{pid}/stat"))
        .ok()
        .and_then(|s| s.rfind(')').map(|i| s[i + 2..].starts_with('Z')))
        .unwrap_or(false)
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;
    use std::process::Command;
    use std::time::Duration;

    #[test]
    fn the_processes_of_a_worktree_and_putting_it_to_sleep() {
        let t = tempfile::tempdir().unwrap();
        let (a, b) = (t.path().join("a"), t.path().join("a/inner"));
        std::fs::create_dir_all(&b).unwrap();
        let mut outer = Command::new("sleep")
            .arg("30")
            .current_dir(&a)
            .spawn()
            .unwrap();
        let mut inner = Command::new("sleep")
            .arg("31")
            .current_dir(&b)
            .spawn()
            .unwrap();
        std::thread::sleep(Duration::from_millis(100));

        let found = processes_in(&[a.clone(), b.clone()]);
        let pids = |v: &[Proc]| v.iter().map(|p| p.pid).collect::<Vec<_>>();
        assert_eq!(
            pids(&found[0]),
            vec![outer.id()],
            "the innermost folder owns a process: {found:?}"
        );
        assert_eq!(pids(&found[1]), vec![inner.id()]);
        assert_eq!(found[0][0].command, "sleep 30");
        assert!(found[0][0].rss_kb > 0);
        // the test itself (an ancestor-free process whose cwd is elsewhere) is never listed
        assert!(processes_in(&[std::env::current_dir().unwrap()])[0]
            .iter()
            .all(|p| p.pid != std::process::id()));

        // a wrong start time (a reused pid) or a folder it is not in: not touched
        let p = &found[0][0];
        let wrong = Target {
            pid: p.pid,
            start: p.start + 1,
        };
        let r = sleep(&a, &[wrong], Duration::from_millis(100)).unwrap();
        assert_eq!(r.skipped, vec![p.pid]);
        let elsewhere = Target {
            pid: inner.id(),
            start: found[1][0].start,
        };
        assert_eq!(
            sleep(&t.path().join("x"), &[elsewhere], Duration::ZERO)
                .unwrap()
                .skipped,
            vec![inner.id()]
        );
        // this process is never stopped
        let me = Target {
            pid: std::process::id(),
            start: 0,
        };
        assert_eq!(
            sleep(t.path(), &[me], Duration::ZERO).unwrap().skipped,
            vec![std::process::id()]
        );

        let r = sleep(
            &a,
            &[Target {
                pid: p.pid,
                start: p.start,
            }],
            Duration::from_secs(3),
        )
        .unwrap();
        assert_eq!(r.stopped, vec![outer.id()], "{r:?}");
        assert!(!outer.wait().unwrap().success());
        let _ = inner.kill();
        let _ = inner.wait();
    }
}
