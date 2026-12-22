//! A base opens on a saturated disk (ADR-0012 B8). SQLite syncs to disk while it holds the whole file in two
//! places: the switch of a new file to WAL (4 `fsync`s, measured) and the close of the last connection (2). With
//! the 5 s of a write, whoever opened the base meanwhile failed with `database is locked`. The slow disk is a
//! SQLite VFS whose `xSync` sleeps in the threads that ask for it; everything else is the system's own.
use rusqlite::ffi;
use std::cell::Cell;
use std::os::raw::{c_char, c_int};
use std::path::Path;
use std::sync::{Barrier, Mutex, Once, OnceLock};
use std::time::{Duration, Instant};
use tutor_board::project::ProjectStore;
use tutor_board::BoardStore;

type Sync = unsafe extern "C" fn(*mut ffi::sqlite3_file, c_int) -> c_int;
type Open = unsafe extern "C" fn(
    *mut ffi::sqlite3_vfs,
    *const c_char,
    *mut ffi::sqlite3_file,
    c_int,
    *mut c_int,
) -> c_int;

/// How long a write waits (`BUSY_WAIT`): the lock has to be held for longer than this.
const WRITE_WAIT: Duration = Duration::from_secs(5);

thread_local! {
    /// How long each `fsync` of this thread takes.
    static DELAY: Cell<Duration> = const { Cell::new(Duration::ZERO) };
}
/// The system's `xOpen`, its VFS (an address) and its `xSync`.
static OPEN: OnceLock<(Open, usize)> = OnceLock::new();
static SYNC: OnceLock<Sync> = OnceLock::new();
/// Each method table of the system (the base and its WAL use different ones on macOS) and its slow copy.
static METHODS: Mutex<Vec<(usize, usize)>> = Mutex::new(Vec::new());

unsafe extern "C" fn slow_sync(f: *mut ffi::sqlite3_file, flags: c_int) -> c_int {
    std::thread::sleep(DELAY.get());
    // SAFETY: `f` was opened by the system's VFS, whose `xSync` this is
    unsafe { SYNC.get().unwrap()(f, flags) }
}

unsafe extern "C" fn slow_open(
    _: *mut ffi::sqlite3_vfs,
    name: *const c_char,
    f: *mut ffi::sqlite3_file,
    flags: c_int,
    out: *mut c_int,
) -> c_int {
    let (open, vfs) = *OPEN.get().unwrap();
    // SAFETY: the arguments go as they came to the system's VFS; the method tables it gives are static, and the
    // copies are leaked, so both outlive every file
    unsafe {
        let rc = open(vfs as *mut _, name, f, flags, out);
        let system = (*f).pMethods;
        if rc != ffi::SQLITE_OK || system.is_null() {
            return rc;
        }
        let mut all = METHODS.lock().unwrap();
        let known = all.iter().find(|m| m.0 == system as usize).map(|m| m.1);
        let slow = known.unwrap_or_else(|| {
            let mut m = std::ptr::read(system);
            SYNC.get_or_init(|| m.xSync.unwrap());
            m.xSync = Some(slow_sync);
            let m = Box::into_raw(Box::new(m)) as usize;
            all.push((system as usize, m));
            m
        });
        (*f).pMethods = slow as *const _;
        rc
    }
}

/// Makes the slow VFS the default one of this test's process.
fn slow_disk() {
    static ONCE: Once = Once::new();
    // SAFETY: the VFS is a leaked copy of the system's, with only its name and `xOpen` changed
    ONCE.call_once(|| unsafe {
        ffi::sqlite3_initialize();
        let system = ffi::sqlite3_vfs_find(std::ptr::null());
        let mut v = std::ptr::read(system);
        OPEN.get_or_init(|| (v.xOpen.unwrap(), system as usize));
        v.xOpen = Some(slow_open);
        v.zName = c"slow-sync".as_ptr();
        v.pNext = std::ptr::null_mut();
        let rc = ffi::sqlite3_vfs_register(Box::into_raw(Box::new(v)), 1);
        assert_eq!(rc, ffi::SQLITE_OK);
    });
}

fn project(p: &Path) -> Result<(), String> {
    ProjectStore::open(p).map(drop)
}

fn board(p: &Path) -> Result<(), String> {
    BoardStore::open(p).map(drop).map_err(|e| e.to_string())
}

/// Three commands open a new base together, each `fsync` takes 2.5 s: one switches the file, two wait for it.
fn opens_together(open: fn(&Path) -> Result<(), String>) {
    slow_disk();
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("base.sqlite3");
    let gate = Barrier::new(3);
    let t = Instant::now();
    let all: Vec<_> = std::thread::scope(|s| {
        let all: Vec<_> = (0..3)
            .map(|_| {
                s.spawn(|| {
                    DELAY.set(Duration::from_millis(2500));
                    gate.wait();
                    let r = open(&p);
                    DELAY.set(Duration::ZERO);
                    r
                })
            })
            .collect();
        all.into_iter().map(|h| h.join().unwrap()).collect()
    });
    assert_eq!(all, vec![Ok(()); 3]);
    assert!(t.elapsed() > WRITE_WAIT, "the disk was not slow enough");
}

#[test]
fn a_new_project_base_opens_on_a_slow_disk() {
    opens_together(project);
}

#[test]
fn a_new_tasks_board_opens_on_a_slow_disk() {
    opens_together(board);
}

/// The last connection writes the WAL back when it closes, with the file held; the next command opens meanwhile.
#[test]
fn a_base_opens_while_the_last_connection_closes_on_a_slow_disk() {
    slow_disk();
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("base.sqlite3");
    let last = ProjectStore::open(&p).unwrap();
    last.load("/p", 1).unwrap();
    let closing = Barrier::new(2);
    std::thread::scope(|s| {
        s.spawn(|| {
            let last = last;
            DELAY.set(Duration::from_millis(3000));
            closing.wait();
            drop(last);
        });
        closing.wait();
        std::thread::sleep(Duration::from_millis(300));
        let t = Instant::now();
        assert_eq!(project(&p), Ok(()));
        assert!(t.elapsed() > WRITE_WAIT, "the close did not hold the base");
    });
}
