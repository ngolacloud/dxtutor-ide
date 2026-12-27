//! The page of the window stays awake while there is work under way, and sleeps at rest.
//!
//! On macOS a window nobody sees (covered, minimised, the display off) loses WebKit's assertion on its page process:
//! 8 minutes after it was last seen, or at once when it never was. From then on the system suspends that process about
//! a second after the last call from the app. An event wakes it (`emit` is a call into the page), but the ANSWER of a
//! command does not: the page that waited for a turn, for the program being debugged or for a command it ran only goes
//! on when the person looks at the window again. So whoever does that work takes a [`hold`] for as long as it lasts, and
//! while there is one the app calls the page twice a second.
//!
//! With no hold nothing runs: the thread waits on a condition, with no timer, and the page sleeps as the system wants.

use std::sync::{Condvar, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

/// Between two calls into the page (it is suspended about 1 s after the last one).
#[cfg(target_os = "macos")]
const BEAT: Duration = Duration::from_millis(500);

/// After the last hold: the page takes the answer and starts what comes next (the next command of the turn, the next
/// message of the queue) without being suspended in between. Shorter than any poll of the page (the Observe panel asks
/// every 3 s): a page that only polls falls asleep.
const LINGER: Duration = Duration::from_secs(2);

#[derive(Default)]
struct State {
    holds: usize,
    /// when the page may sleep, once there is no hold
    until: Option<Instant>,
}

impl State {
    fn awake(&self, now: Instant) -> bool {
        self.holds > 0 || self.until.is_some_and(|t| now < t)
    }
}

struct Awake {
    state: Mutex<State>,
    changed: Condvar,
}

static AWAKE: Awake = Awake::new();

impl Awake {
    const fn new() -> Self {
        Awake {
            state: Mutex::new(State {
                holds: 0,
                until: None,
            }),
            changed: Condvar::new(),
        }
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn hold(&'static self) -> Hold {
        self.lock().holds += 1;
        self.changed.notify_all();
        Hold(self)
    }

    /// Returns when the page has to be awake; at rest it waits without a timer.
    #[cfg(any(target_os = "macos", test))]
    fn wait_for_work(&self) {
        let mut s = self.lock();
        while !s.awake(Instant::now()) {
            s = self.changed.wait(s).unwrap_or_else(PoisonError::into_inner);
        }
    }
}

/// Work under way: the page stays awake until this is dropped (and [`LINGER`] more).
#[must_use = "the page may sleep again as soon as this is dropped"]
pub struct Hold(&'static Awake);

impl Drop for Hold {
    fn drop(&mut self) {
        let mut s = self.0.lock();
        s.holds -= 1;
        if s.holds == 0 {
            s.until = Some(Instant::now() + LINGER);
        }
    }
}

/// Keeps the page awake for as long as the value lives. On the other systems it only counts: they do not suspend it.
pub fn hold() -> Hold {
    AWAKE.hold()
}

/// Calls the page of `window` while there is work.
#[cfg(target_os = "macos")]
pub fn watch(window: tauri::WebviewWindow) {
    std::thread::spawn(move || loop {
        AWAKE.wait_for_work();
        if window.eval("void 0").is_err() {
            return;
        }
        std::thread::sleep(BEAT);
    });
}

/// The self-test's own hold: its steps wait on timers, and a run left alone with the display off must go on.
static SELFTEST: Mutex<Option<Hold>> = Mutex::new(None);

pub fn hold_selftest() {
    *SELFTEST.lock().unwrap_or_else(PoisonError::into_inner) = Some(hold());
}

/// The self-test run of the «pageAwake» step never shows its window (`scripts/selftest.sh`): a page that was never seen
/// has none of the time macOS gives to one seen a moment ago.
pub fn never_seen() -> bool {
    crate::ephemeral_web_store() && std::env::var_os("DXTUTOR_SELFTEST_UNSEEN").is_some()
}

/// Self-test only (the «pageAwake» step): for `ms` nobody sees the window and the run gives up its own hold, as the
/// person's app has none. Then both come back.
#[tauri::command]
pub async fn selftest_unseen(window: tauri::WebviewWindow, ms: u64) -> Result<(), String> {
    if !crate::ephemeral_web_store() {
        return Err("only in a self-test".into());
    }
    window.hide().map_err(|e| e.to_string())?;
    *SELFTEST.lock().unwrap_or_else(PoisonError::into_inner) = None;
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(ms.min(60_000)));
        hold_selftest();
        if !never_seen() {
            let _ = window.show();
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::channel;

    fn fresh() -> &'static Awake {
        Box::leak(Box::new(Awake::new()))
    }

    #[test]
    fn the_page_is_awake_while_any_work_lasts_and_a_moment_more() {
        let a = fresh();
        let now = Instant::now;
        assert!(!a.lock().awake(now()), "at rest it sleeps");
        let turn = a.hold();
        let debugging = a.hold();
        drop(turn);
        assert!(a.lock().awake(now() + LINGER * 100), "one is still going");
        drop(debugging);
        assert!(a.lock().awake(now()), "the page takes the answer");
        assert!(!a.lock().awake(now() + LINGER), "and then sleeps");
    }

    #[test]
    fn work_that_panics_lets_the_page_sleep() {
        let a = fresh();
        let _ = std::thread::spawn(|| {
            let _work = a.hold();
            panic!("the work failed (expected in this test)");
        })
        .join();
        assert_eq!(a.lock().holds, 0);
    }

    #[test]
    fn at_rest_nothing_runs_until_there_is_work() {
        let a = fresh();
        let (woke, waits) = channel();
        std::thread::spawn(move || {
            a.wait_for_work();
            let _ = woke.send(());
        });
        assert!(waits.recv_timeout(Duration::from_millis(200)).is_err());
        let _work = a.hold();
        assert!(waits.recv_timeout(Duration::from_secs(10)).is_ok());
    }

    /// A page that polls more often than this would never sleep (`OBS_MS`, features/infra.ts: 3 s).
    #[test]
    fn a_poll_of_the_page_does_not_keep_it_awake() {
        assert!(LINGER < Duration::from_secs(3));
    }

    /// Who works for the page takes a hold: without it nothing fails, the answer is only late, and only on a Mac.
    #[test]
    fn the_work_takes_a_hold() {
        let sources = [
            (
                include_str!("commands/codev_agent.rs"),
                &["codev_agent_send"][..],
            ),
            (include_str!("commands/agents.rs"), &["agents_acp_prompt"]),
            (
                include_str!("commands/assistant.rs"),
                &["assistant_chat_stream"],
            ),
            (include_str!("bridge.rs"), &["exec", "llm_chat"]),
            (
                include_str!("commands/debug_cmds.rs"),
                &[
                    "debug_build",
                    "debug_launch",
                    "debug_run",
                    "debug_continue",
                    "debug_step",
                    "debug_run_to",
                    "debug_restart_frame",
                    "debug_reverse",
                    "debug_travel",
                ],
            ),
        ];
        for (source, commands) in sources {
            for c in commands {
                let at = source.find(&format!("fn {c}(")).expect(c);
                let body = source[at..].split("\n#[").next().unwrap();
                assert!(body.contains("crate::awake::hold()"), "{c} takes no hold");
            }
        }
    }
}
