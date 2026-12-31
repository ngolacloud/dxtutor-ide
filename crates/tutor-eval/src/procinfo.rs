//! The processes of this machine, as the kernel lists them: who started each one, when, where it runs, with what
//! command line and how much memory it holds. The debugger's attach list, the processes of a worktree, a language
//! server's memory and a terminal's folder all read it here.
//!
//! - **Linux:** `/proc/<pid>/{stat,status,cmdline,cwd}`.
//! - **macOS:** `libproc` (`proc_listallpids`, `proc_pidinfo`, `proc_pid_rusage`) and the `KERN_PROCARGS2` sysctl.
//! - Elsewhere there is nothing to read ([`AVAILABLE`]).
//!
//! What cannot be read (the process ended, or is another person's) is `None`: nothing is made up. A command line can
//! hold secrets; the environment never comes with it.

use std::path::PathBuf;

/// Can processes be read on this system?
pub const AVAILABLE: bool = cfg!(any(target_os = "linux", target_os = "macos"));

/// Who a process is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Info {
    pub ppid: u32,
    /// its owner (the effective user)
    pub uid: u32,
    /// when it started (clock ticks since boot on Linux, microseconds since 1970 on macOS): with the pid, it names
    /// THIS process — a pid is reused. Only compared, never shown.
    pub start: u64,
    /// it ended and nobody has reaped it yet
    pub zombie: bool,
}

pub use system::{command, cwd, info, name, pids, rss_kb};

#[cfg(target_os = "linux")]
mod system {
    use super::*;

    pub fn pids() -> Vec<u32> {
        std::fs::read_dir("/proc")
            .map(|rd| {
                rd.flatten()
                    .filter_map(|e| e.file_name().to_str()?.parse().ok())
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn info(pid: u32) -> Option<Info> {
        use std::os::unix::fs::MetadataExt;
        let s = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
        // `pid (name) state ppid …`: the name may hold spaces and parentheses
        let f: Vec<&str> = s[s.rfind(')')? + 1..].split_whitespace().collect();
        let status = std::fs::read_to_string(format!("/proc/{pid}/status")).ok();
        let uid = status
            .as_deref()
            .and_then(|s| {
                s.lines()
                    .find_map(|l| l.strip_prefix("Uid:"))?
                    .split_whitespace()
                    .nth(1)?
                    .parse()
                    .ok()
            })
            .or_else(|| Some(std::fs::metadata(format!("/proc/{pid}")).ok()?.uid()))?;
        Some(Info {
            ppid: f.get(1)?.parse().ok()?,
            uid,
            start: f.get(19)?.parse().ok()?,
            zombie: *f.first()? == "Z",
        })
    }

    pub fn cwd(pid: u32) -> Option<PathBuf> {
        std::fs::read_link(format!("/proc/{pid}/cwd")).ok()
    }

    /// The program's name («bash», «cargo»), without its folder or arguments.
    pub fn name(pid: u32) -> Option<String> {
        let s = std::fs::read_to_string(format!("/proc/{pid}/comm")).ok()?;
        Some(s.trim().to_string()).filter(|s| !s.is_empty())
    }

    /// The command line, its arguments separated by spaces; `[name]` when it has none (a kernel thread).
    pub fn command(pid: u32) -> Option<String> {
        let raw = std::fs::read(format!("/proc/{pid}/cmdline")).ok()?;
        let s = raw
            .split(|b| *b == 0)
            .filter(|p| !p.is_empty())
            .map(|p| String::from_utf8_lossy(p).into_owned())
            .collect::<Vec<_>>()
            .join(" ");
        if !s.is_empty() {
            return Some(s);
        }
        let name = std::fs::read_to_string(format!("/proc/{pid}/comm")).ok()?;
        Some(format!("[{}]", name.trim()))
    }

    /// Resident memory (KiB).
    pub fn rss_kb(pid: u32) -> Option<u64> {
        let s = std::fs::read_to_string(format!("/proc/{pid}/status")).ok()?;
        crate::procusage::proc_field(&s, "VmRSS").map(|b| b / 1024)
    }
}

#[cfg(target_os = "macos")]
mod system {
    use super::*;

    pub fn pids() -> Vec<u32> {
        // SAFETY: with no buffer it only counts.
        let n = unsafe { libc::proc_listallpids(std::ptr::null_mut(), 0) };
        // room for the ones that start in between
        let mut v = vec![0 as libc::pid_t; n.max(0) as usize + 128];
        // SAFETY: the size given is the buffer's.
        let n = unsafe {
            libc::proc_listallpids(
                v.as_mut_ptr().cast(),
                std::mem::size_of_val(v.as_slice()) as libc::c_int,
            )
        };
        v.truncate(n.max(0) as usize);
        v.into_iter().filter(|p| *p > 0).map(|p| p as u32).collect()
    }

    /// `proc_pidinfo` of a whole `T`.
    ///
    /// # Safety
    /// `T` must be the plain C struct that `flavor` fills.
    unsafe fn pidinfo<T>(pid: u32, flavor: libc::c_int) -> Option<T> {
        let mut t: T = std::mem::zeroed();
        let size = std::mem::size_of::<T>() as libc::c_int;
        let n = libc::proc_pidinfo(
            pid as libc::c_int,
            flavor,
            0,
            (&mut t as *mut T).cast(),
            size,
        );
        (n == size).then_some(t)
    }

    fn bsd(pid: u32) -> Option<libc::proc_bsdinfo> {
        // SAFETY: `PROC_PIDTBSDINFO` fills a `proc_bsdinfo`.
        unsafe { pidinfo(pid, libc::PROC_PIDTBSDINFO) }
    }

    /// Text of a C array, up to its first NUL.
    fn text(b: &[libc::c_char]) -> Vec<u8> {
        b.iter()
            .take_while(|c| **c != 0)
            .map(|c| *c as u8)
            .collect()
    }

    /// The program's name («zsh», «cargo»), without its folder or arguments. Another user's process (a `sudo`)
    /// only gives its first 15 letters.
    pub fn name(pid: u32) -> Option<String> {
        let n = match bsd(pid) {
            Some(b) => match text(&b.pbi_name) {
                n if n.is_empty() => text(&b.pbi_comm),
                n => n,
            },
            None => {
                // SAFETY: `PROC_PIDT_SHORTBSDINFO` fills a `proc_bsdshortinfo`.
                let b: libc::proc_bsdshortinfo =
                    unsafe { pidinfo(pid, libc::PROC_PIDT_SHORTBSDINFO) }?;
                text(&b.pbsi_comm)
            }
        };
        Some(String::from_utf8_lossy(&n).into_owned()).filter(|s| !s.is_empty())
    }

    pub fn info(pid: u32) -> Option<Info> {
        let b = bsd(pid)?;
        Some(Info {
            ppid: b.pbi_ppid,
            uid: b.pbi_uid,
            start: b.pbi_start_tvsec * 1_000_000 + b.pbi_start_tvusec,
            zombie: b.pbi_status == libc::SZOMB,
        })
    }

    pub fn cwd(pid: u32) -> Option<PathBuf> {
        use std::os::unix::ffi::OsStringExt;
        // SAFETY: `PROC_PIDVNODEPATHINFO` fills a `proc_vnodepathinfo`.
        let v: libc::proc_vnodepathinfo = unsafe { pidinfo(pid, libc::PROC_PIDVNODEPATHINFO) }?;
        let p = text(v.pvi_cdir.vip_path.as_flattened());
        (!p.is_empty()).then(|| PathBuf::from(std::ffi::OsString::from_vec(p)))
    }

    /// The arguments in a `KERN_PROCARGS2` buffer: their count, the program's path, NULs, then the arguments — and
    /// after them the environment, which is never read.
    pub(super) fn args_of(b: &[u8]) -> Option<Vec<String>> {
        let argc = i32::from_ne_bytes(b.get(..4)?.try_into().ok()?);
        let b = &b[4..];
        let path = b.iter().position(|c| *c == 0)?;
        let first = path + b[path..].iter().position(|c| *c != 0)?;
        Some(
            b[first..]
                .split(|c| *c == 0)
                .take(argc.max(0) as usize)
                .map(|a| String::from_utf8_lossy(a).into_owned())
                .collect(),
        )
    }

    /// The command line, its arguments separated by spaces; `[name]` when the system does not give it.
    pub fn command(pid: u32) -> Option<String> {
        let name = bsd(pid)?;
        let mut mib = [libc::CTL_KERN, libc::KERN_PROCARGS2, pid as libc::c_int];
        let mut size = 0usize;
        // SAFETY: with no buffer it only gives the size.
        let ok = unsafe {
            libc::sysctl(
                mib.as_mut_ptr(),
                3,
                std::ptr::null_mut(),
                &mut size,
                std::ptr::null_mut(),
                0,
            )
        } == 0;
        let mut b = vec![0u8; if ok { size } else { 0 }];
        // SAFETY: `size` is the buffer's; the kernel writes how much it filled.
        let ok = ok
            && unsafe {
                libc::sysctl(
                    mib.as_mut_ptr(),
                    3,
                    b.as_mut_ptr().cast(),
                    &mut size,
                    std::ptr::null_mut(),
                    0,
                )
            } == 0;
        b.truncate(size);
        let line = ok
            .then(|| args_of(&b))
            .flatten()
            .unwrap_or_default()
            .into_iter()
            .filter(|a| !a.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        if !line.is_empty() {
            return Some(line);
        }
        let n = match text(&name.pbi_name) {
            n if n.is_empty() => text(&name.pbi_comm),
            n => n,
        };
        Some(format!("[{}]", String::from_utf8_lossy(&n)))
    }

    /// Resident memory (KiB).
    pub fn rss_kb(pid: u32) -> Option<u64> {
        // SAFETY: a plain C struct, the one `RUSAGE_INFO_V0` fills.
        let mut r: libc::rusage_info_v0 = unsafe { std::mem::zeroed() };
        let ok = unsafe {
            libc::proc_pid_rusage(
                pid as libc::c_int,
                libc::RUSAGE_INFO_V0,
                (&mut r as *mut libc::rusage_info_v0).cast(),
            )
        };
        (ok == 0).then_some(r.ri_resident_size / 1024)
    }
}

#[cfg(not(any(target_os = "linux", target_os = "macos")))]
mod system {
    use super::*;

    pub fn pids() -> Vec<u32> {
        vec![]
    }
    pub fn info(_pid: u32) -> Option<Info> {
        None
    }
    pub fn cwd(_pid: u32) -> Option<PathBuf> {
        None
    }
    pub fn command(_pid: u32) -> Option<String> {
        None
    }
    pub fn name(_pid: u32) -> Option<String> {
        None
    }
    pub fn rss_kb(_pid: u32) -> Option<u64> {
        None
    }
}

#[cfg(all(test, any(target_os = "linux", target_os = "macos")))]
mod tests {
    use super::*;
    use std::process::Command;

    #[test]
    fn a_child_is_read_as_it_is_and_gone_once_it_ends() {
        let d = tempfile::tempdir().unwrap();
        let mut c = Command::new("sleep")
            .arg("30")
            .current_dir(d.path())
            .env("DXTUTOR_SECRET_OF_THE_TEST", "never-shown")
            .spawn()
            .unwrap();
        std::thread::sleep(std::time::Duration::from_millis(100));
        let pid = c.id();
        assert!(pids().contains(&pid) && pids().contains(&std::process::id()));
        let i = info(pid).unwrap();
        assert_eq!(i.ppid, std::process::id());
        assert_eq!(i.uid, info(std::process::id()).unwrap().uid);
        assert!(i.start > 0 && !i.zombie);
        assert_eq!(info(pid).unwrap().start, i.start, "the same process");
        assert_eq!(cwd(pid).unwrap(), d.path().canonicalize().unwrap());
        assert_eq!(command(pid).unwrap(), "sleep 30");
        // (a `sleep` that is a link says what it points to: `gsleep`)
        assert!(name(pid).unwrap().ends_with("sleep"));
        // another user's process: init/launchd
        assert!(!name(1).unwrap().is_empty());
        assert!(rss_kb(pid).unwrap() > 0);
        c.kill().unwrap();
        c.wait().unwrap();
        assert!(info(pid).is_none() && cwd(pid).is_none() && command(pid).is_none());
        assert!(rss_kb(pid).is_none());
    }

    #[test]
    fn a_process_that_ended_and_was_not_reaped_does_not_look_alive() {
        let mut c = Command::new("true").spawn().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert!(info(c.id()).is_none_or(|i| i.zombie));
        c.wait().unwrap();
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn the_environment_is_never_part_of_the_command_line() {
        let mut b = 2i32.to_ne_bytes().to_vec();
        b.extend(b"/bin/x\0\0\0\0x\0-a b\0TOKEN=secret\0");
        assert_eq!(system::args_of(&b).unwrap(), ["x", "-a b"]);
        assert_eq!(system::args_of(b"ab"), None);
    }
}
