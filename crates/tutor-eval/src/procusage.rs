//! What a running process uses, as the kernel counts it: CPU time, memory, disk, energy, GPU and NPU. The debugger
//! reads it while the program runs and at every stop (`debug_usage`), so each step can say what it cost.
//!
//! Every number is a measurement or absent (`None`): nothing is estimated.
//! - **macOS:** `proc_pid_rusage` (the same source as Activity Monitor) gives CPU, memory (`phys_footprint`), disk,
//!   energy and the Neural Engine's memory; the GPU time of a process is in the I/O registry
//!   (`AGXDeviceUserClient`, Apple silicon), read with `ioreg`. Neither needs privileges for the person's own process.
//! - **Linux:** `/proc/<pid>/{stat,status,io}`; the GPU (and an NPU driven through `accel`) by the DRM counters in
//!   `/proc/<pid>/fdinfo` (`drm-engine-*`), when the driver publishes them.
//! - Elsewhere there is nothing to read: an error says so.
//!
//! Only the process itself is counted, not its children.

use serde::Serialize;

/// One reading. The counters only grow (the caller subtracts two readings); `mem` and `npu_mem` are «now».
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Usage {
    /// CPU time of all its threads, user and system (ms)
    pub cpu_ms: f64,
    /// memory it occupies now, and the most it has occupied (bytes)
    pub mem: u64,
    pub mem_peak: u64,
    /// bytes that reached the disk (not what the cache answered); `None`: the system does not let it be read
    pub disk_read: Option<u64>,
    pub disk_written: Option<u64>,
    /// GPU time (ms); `None`: this GPU or driver does not count it per process
    pub gpu_ms: Option<f64>,
    /// memory held in the Neural Engine (bytes, macOS)
    pub npu_mem: Option<u64>,
    /// NPU time (ms, Linux `accel` drivers)
    pub npu_ms: Option<f64>,
    /// energy (millijoules, macOS)
    pub energy_mj: Option<f64>,
}

/// The accumulated GPU time (ms) of `pid` in what `ioreg -r -c AGXDeviceUserClient` prints. `None` when the machine has
/// no such client at all (not an Apple GPU); 0 when it has, and none is this process's.
pub fn gpu_ms_from_ioreg(text: &str, pid: u32) -> Option<f64> {
    let mut any = false;
    let mut ns = 0u64;
    // one block per client: `"AppUsage" = (…)` and `"IOUserClientCreator" = "pid 407, WindowServer"`
    for block in text.split("+-o ").skip(1) {
        any = true;
        let mine = block
            .split_once("\"IOUserClientCreator\" = \"pid ")
            .and_then(|(_, r)| r.split_once(','))
            .and_then(|(n, _)| n.trim().parse::<u32>().ok())
            == Some(pid);
        if !mine {
            continue;
        }
        ns += block
            .split("\"accumulatedGPUTime\"=")
            .skip(1)
            .filter_map(|r| {
                let digits: String = r.chars().take_while(char::is_ascii_digit).collect();
                digits.parse::<u64>().ok()
            })
            .sum::<u64>();
    }
    any.then_some(ns as f64 / 1e6)
}

/// `utime + stime` (clock ticks) of `/proc/<pid>/stat`. The name may hold spaces and parentheses.
pub fn ticks_from_stat(stat: &str) -> Option<u64> {
    let rest = &stat[stat.rfind(')')? + 1..];
    let w: Vec<&str> = rest.split_whitespace().collect();
    Some(w.get(11)?.parse::<u64>().ok()? + w.get(12)?.parse::<u64>().ok()?)
}

/// A `Name:   123 kB` or `name: 123` line of a `/proc` file, in bytes for `kB`.
pub fn proc_field(text: &str, name: &str) -> Option<u64> {
    let v = text
        .lines()
        .find_map(|l| l.strip_prefix(name)?.strip_prefix(':'))?;
    let mut w = v.split_whitespace();
    let n: u64 = w.next()?.parse().ok()?;
    Some(if w.next() == Some("kB") { n * 1024 } else { n })
}

/// One DRM client of `/proc/<pid>/fdinfo/<fd>`: its identity (a client opened twice counts once), whether the driver is
/// an NPU's, and the time of its engines (ns).
pub fn drm_client(fdinfo: &str) -> Option<(String, bool, u64)> {
    let get = |k: &str| {
        fdinfo
            .lines()
            .find_map(|l| l.strip_prefix(k)?.strip_prefix(':'))
            .map(str::trim)
    };
    let driver = get("drm-driver")?;
    let id = format!(
        "{driver}/{}/{}",
        get("drm-pdev").unwrap_or(""),
        get("drm-client-id")?
    );
    let mut counted = false;
    let ns = fdinfo
        .lines()
        .filter(|l| l.starts_with("drm-engine-") && !l.starts_with("drm-engine-capacity-"))
        .filter_map(|l| {
            l.split_once(':')?
                .1
                .split_whitespace()
                .next()?
                .parse::<u64>()
                .ok()
        })
        .inspect(|_| counted = true)
        .sum();
    let npu = matches!(driver, "intel_vpu" | "amdxdna" | "rocket" | "ethosu");
    counted.then_some((id, npu, ns))
}

/// Reads what `pid` uses now.
#[cfg(target_os = "macos")]
#[allow(deprecated)] // `mach_timebase_info` of libc: no new dependency for one call
pub fn read(pid: u32) -> Result<Usage, String> {
    /// `struct rusage_info_v6` (`sys/resource.h`): the `libc` crate stops at v4. The older flavours are prefixes of it.
    #[repr(C)]
    #[derive(Default)]
    struct RusageV6 {
        uuid: [u8; 16],
        user_time: u64,
        system_time: u64,
        _wakeups_pageins_wired: [u64; 4],
        _resident: u64,
        phys_footprint: u64,
        _start_exit_child: [u64; 8],
        disk_read: u64,
        disk_written: u64,
        _qos_billed_serviced: [u64; 9],
        _logical_writes: u64,
        max_footprint: u64,
        _instructions_to_flags: [u64; 7],
        _performance_cores: [u64; 4],
        energy_nj: u64,
        _penergy_secure: [u64; 3],
        neural_footprint: u64,
        _neural_max: [u64; 2],
        _reserved: [u64; 9],
    }
    // the offsets of the system's own header, checked while compiling
    const _: () = assert!(
        std::mem::size_of::<RusageV6>() == 464
            && std::mem::offset_of!(RusageV6, phys_footprint) == 72
            && std::mem::offset_of!(RusageV6, disk_read) == 144
            && std::mem::offset_of!(RusageV6, max_footprint) == 240
            && std::mem::offset_of!(RusageV6, energy_nj) == 336
            && std::mem::offset_of!(RusageV6, neural_footprint) == 368
    );
    let raw = |flavor: libc::c_int| {
        let mut r = RusageV6::default();
        // SAFETY: the buffer is the size of the largest flavour asked for (v6); an older one fills a prefix of it.
        let ok = unsafe {
            libc::proc_pid_rusage(pid as libc::c_int, flavor, (&mut r as *mut RusageV6).cast())
        };
        (ok == 0).then_some(r)
    };
    let (r, v6) = match raw(6) {
        Some(r) => (r, true),
        None => (
            raw(4).ok_or_else(|| {
                format!("process {pid} cannot be measured (it ended, or it is not yours)")
            })?,
            false,
        ),
    };
    let mut tb = libc::mach_timebase_info { numer: 0, denom: 0 };
    // SAFETY: fills the struct given.
    unsafe { libc::mach_timebase_info(&mut tb) };
    let to_ms = |t: u64| t as f64 * f64::from(tb.numer.max(1)) / f64::from(tb.denom.max(1)) / 1e6;
    let gpu = std::process::Command::new("/usr/sbin/ioreg")
        .args(["-r", "-w0", "-c", "AGXDeviceUserClient"])
        .stdin(std::process::Stdio::null())
        .output()
        .ok()
        .and_then(|o| gpu_ms_from_ioreg(&String::from_utf8_lossy(&o.stdout), pid));
    Ok(Usage {
        cpu_ms: to_ms(r.user_time) + to_ms(r.system_time),
        mem: r.phys_footprint,
        mem_peak: r.max_footprint.max(r.phys_footprint),
        disk_read: Some(r.disk_read),
        disk_written: Some(r.disk_written),
        gpu_ms: gpu,
        npu_mem: v6.then_some(r.neural_footprint),
        npu_ms: None,
        energy_mj: v6.then_some(r.energy_nj as f64 / 1e6),
    })
}

/// Reads what `pid` uses now.
#[cfg(target_os = "linux")]
pub fn read(pid: u32) -> Result<Usage, String> {
    let gone = |_| format!("process {pid} cannot be measured (it ended, or it is not yours)");
    let file = |n: &str| std::fs::read_to_string(format!("/proc/{pid}/{n}"));
    let ticks = ticks_from_stat(&file("stat").map_err(gone)?).ok_or("unreadable /proc stat")?;
    let status = file("status").map_err(gone)?;
    let io = file("io").ok();
    // SAFETY: no pointers; a constant of the system.
    let hz = unsafe { libc::sysconf(libc::_SC_CLK_TCK) }.max(1) as f64;
    let mem = proc_field(&status, "VmRSS").unwrap_or(0);
    let mut clients = std::collections::HashMap::new();
    for e in std::fs::read_dir(format!("/proc/{pid}/fdinfo"))
        .into_iter()
        .flatten()
        .flatten()
    {
        if let Some((id, npu, ns)) = std::fs::read_to_string(e.path())
            .ok()
            .and_then(|t| drm_client(&t))
        {
            clients.insert(id, (npu, ns));
        }
    }
    // no client yet: 0 is only true when the driver would have counted one, and that is not known
    let time = |want: bool| {
        let v: Vec<u64> = clients
            .values()
            .filter(|(npu, _)| *npu == want)
            .map(|(_, ns)| *ns)
            .collect();
        (!v.is_empty()).then(|| v.iter().sum::<u64>() as f64 / 1e6)
    };
    Ok(Usage {
        cpu_ms: ticks as f64 * 1000.0 / hz,
        mem,
        mem_peak: proc_field(&status, "VmHWM").unwrap_or(mem),
        disk_read: io.as_deref().and_then(|t| proc_field(t, "read_bytes")),
        disk_written: io.as_deref().and_then(|t| proc_field(t, "write_bytes")),
        gpu_ms: time(false),
        npu_mem: None,
        npu_ms: time(true),
        energy_mj: None,
    })
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
pub fn read(_pid: u32) -> Result<Usage, String> {
    Err("measuring a process is not available on this system".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    const IOREG: &str = r#"
+-o AGXDeviceUserClient  <class AGXDeviceUserClient, id 0x1, active>
    {
      "AppUsage" = ()
      "IOUserClientCreator" = "pid 416, runningboardd"
    }
+-o AGXDeviceUserClient  <class AGXDeviceUserClient, id 0x2, active>
    {
      "AppUsage" = ({"API"="Metal","lastSubmittedTime"=46,"accumulatedGPUTime"=3000000},{"API"="Metal","lastSubmittedTime"=45,"accumulatedGPUTime"=1500000})
      "IOUserClientCreator" = "pid 407, WindowServer"
    }
"#;

    #[test]
    fn gpu_time_is_the_sum_of_the_process_clients() {
        assert_eq!(gpu_ms_from_ioreg(IOREG, 407), Some(4.5));
        assert_eq!(gpu_ms_from_ioreg(IOREG, 416), Some(0.0));
        assert_eq!(gpu_ms_from_ioreg(IOREG, 40), Some(0.0));
        assert_eq!(gpu_ms_from_ioreg("", 407), None);
    }

    #[test]
    fn proc_files_are_read_by_field() {
        let stat = "12 (a (b) c) S 1 2 3 4 5 6 7 8 9 10 40 2 0 0 20 0 1 0 9";
        assert_eq!(ticks_from_stat(stat), Some(42));
        assert_eq!(ticks_from_stat("nothing"), None);
        let status = "Name:\tx\nVmHWM:\t    2048 kB\nVmRSS:\t    1024 kB\n";
        assert_eq!(proc_field(status, "VmRSS"), Some(1024 * 1024));
        assert_eq!(proc_field("read_bytes: 4096\n", "read_bytes"), Some(4096));
        assert_eq!(proc_field(status, "VmSwap"), None);
    }

    #[test]
    fn drm_clients_split_the_gpu_from_the_npu() {
        let gpu = "pos:\t0\ndrm-driver:\ti915\ndrm-client-id:\t7\ndrm-pdev:\t0000:00:02.0\ndrm-engine-render:\t2000 ns\ndrm-engine-capacity-video:\t2\ndrm-engine-video:\t500 ns\n";
        assert_eq!(
            drm_client(gpu),
            Some(("i915/0000:00:02.0/7".into(), false, 2500))
        );
        let npu = "drm-driver:\tamdxdna\ndrm-client-id:\t1\ndrm-engine-npu-amdxdna:\t9 ns\n";
        assert_eq!(drm_client(npu), Some(("amdxdna//1".into(), true, 9)));
        // a driver that does not count time is «not known», not zero
        assert_eq!(drm_client("drm-driver:\tx\ndrm-client-id:\t1\n"), None);
        assert_eq!(drm_client("pos:\t0\nflags:\t02\n"), None);
    }

    /// This very process: it burns CPU and takes memory, and both show in the second reading.
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    #[test]
    fn real_reading_grows_with_the_work() {
        let pid = std::process::id();
        let a = read(pid).unwrap();
        let block = std::hint::black_box(vec![7u8; 64 << 20]);
        let t = std::time::Instant::now();
        let mut x = 0u64;
        while t.elapsed().as_millis() < 300 {
            x = std::hint::black_box(x.wrapping_mul(31).wrapping_add(1));
        }
        let b = read(pid).unwrap();
        assert!(b.cpu_ms - a.cpu_ms > 100.0, "{a:?} {b:?}");
        assert!(b.mem_peak >= 64 << 20, "{b:?}");
        assert!(b.mem_peak >= b.mem);
        drop(block);
        assert!(read(u32::MAX / 2).is_err());
    }
}
