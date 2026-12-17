//! Masking of a process's output as it streams (r23 F4a, X04): the terminal (`pty://data`), the
//! tasks that run in it, and a debugged program's output (`debug://output`). The same rules and
//! learned values as the redaction, applied to each chunk before it leaves the backend.
//!
//! A chunk boundary can split a secret. For a non-interactive stream, [`Masker::holding`] keeps a
//! short tail of an unfinished line (up to [`HOLD`] bytes, only when it could be a secret's start)
//! for the next chunk. An interactive terminal cannot wait for the next chunk — its echo comes a key
//! at a time and a prompt has no newline — so [`Retaining`] holds the same tail for at most
//! [`RETAIN`] and then shows it masked on its own (ADR-0013 S6.6: measured, a GitHub token split
//! between two reads of the PTY reached the terminal whole). The rest of a write comes microseconds
//! after its start; a secret whose two halves are more than [`RETAIN`] apart can still pass.

use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use crate::redact::current;

/// The most a masker holds back between chunks.
pub const HOLD: usize = 96;

#[derive(Default)]
pub struct Masker {
    tail: String,
    hold: bool,
}

impl Masker {
    /// Each chunk masked as it comes (an interactive terminal).
    pub fn new() -> Self {
        Masker::default()
    }

    /// Holds a possible secret's start until the next chunk (a non-interactive stream).
    pub fn holding() -> Self {
        Masker {
            tail: String::new(),
            hold: true,
        }
    }

    /// The masked text of `chunk` that can be shown now.
    pub fn push(&mut self, chunk: &str) -> String {
        let mut text = std::mem::take(&mut self.tail);
        text.push_str(chunk);
        // hold back the end of an unfinished last line if it may be the start of a secret
        let cut = match text.rfind('\n') {
            Some(i) => i + 1,
            None => 0,
        };
        let last = &text[cut..];
        if self.hold && !last.is_empty() && last.len() <= HOLD && may_continue(last) {
            self.tail = last.to_string();
            text.truncate(cut);
        }
        current().mask(&text)
    }

    /// What is left (the process ended).
    pub fn flush(&mut self) -> String {
        let t = std::mem::take(&mut self.tail);
        current().mask(&t)
    }

    /// Is a possible secret's start held back?
    pub fn holds(&self) -> bool {
        !self.tail.is_empty()
    }
}

/// The most an interactive terminal waits for the rest of a possible secret. Under a frame (16 ms is
/// one at 60 Hz) plus a little: a key whose echo ends in `NAME=` shows this much later.
pub const RETAIN: Duration = Duration::from_millis(25);

struct Retained {
    mask: Masker,
    /// Counts the chunks that left something held: a release is for the hold it saw, not a newer one.
    held: u64,
    closed: bool,
    send: Box<dyn FnMut(String) + Send>,
}

/// A [`Masker::holding`] for an interactive terminal: what it holds is released, masked, after
/// `retain` if no chunk completes it. Every send goes through `send`, in order, under one lock (the
/// reader of the PTY and the release thread both send).
pub struct Retaining {
    shared: Arc<(Mutex<Retained>, Condvar)>,
    release: Option<thread::JoinHandle<()>>,
}

impl Retaining {
    pub fn start(retain: Duration, send: impl FnMut(String) + Send + 'static) -> Self {
        let shared = Arc::new((
            Mutex::new(Retained {
                mask: Masker::holding(),
                held: 0,
                closed: false,
                send: Box::new(send),
            }),
            Condvar::new(),
        ));
        let s = shared.clone();
        let release = thread::spawn(move || {
            let (lock, cv) = &*s;
            let Ok(mut p) = lock.lock() else { return };
            loop {
                if p.closed {
                    return;
                }
                if !p.mask.holds() {
                    p = match cv.wait(p) {
                        Ok(p) => p,
                        Err(_) => return,
                    };
                    continue;
                }
                // wait for the chunk that completes it; a newer hold starts its own wait
                let seen = p.held;
                let deadline = Instant::now() + retain;
                while !p.closed && p.held == seen {
                    let left = deadline.saturating_duration_since(Instant::now());
                    if left.is_zero() {
                        break;
                    }
                    p = match cv.wait_timeout(p, left) {
                        Ok((p, _)) => p,
                        Err(_) => return,
                    };
                }
                if !p.closed && p.held == seen && p.mask.holds() {
                    let text = p.mask.flush();
                    if !text.is_empty() {
                        (p.send)(text);
                    }
                }
            }
        });
        Self {
            shared,
            release: Some(release),
        }
    }

    /// Mask `chunk` and send what can be shown now.
    pub fn push(&self, chunk: &str) {
        let (lock, cv) = &*self.shared;
        let Ok(mut p) = lock.lock() else { return };
        let text = p.mask.push(chunk);
        if !text.is_empty() {
            (p.send)(text);
        }
        if p.mask.holds() {
            p.held += 1;
            cv.notify_one();
        }
    }

    /// Send what is held and stop the release thread (the process ended).
    pub fn finish(mut self) {
        self.close();
    }

    fn close(&mut self) {
        if let Ok(mut p) = self.shared.0.lock() {
            if !p.closed {
                p.closed = true;
                let text = p.mask.flush();
                if !text.is_empty() {
                    (p.send)(text);
                }
            }
        }
        self.shared.1.notify_one();
        if let Some(h) = self.release.take() {
            let _ = h.join();
        }
    }
}

impl Drop for Retaining {
    fn drop(&mut self) {
        self.close();
    }
}

/// Could the end of this text be the beginning of a secret that the next chunk completes?
/// (a URL with credentials, a key prefix, a `NAME=` assignment.) Prompts and plain output are
/// shown at once.
fn may_continue(s: &str) -> bool {
    let w = s.rsplit(|c: char| c.is_whitespace()).next().unwrap_or("");
    if w.is_empty() {
        return false;
    }
    w.contains("://")
        || w.contains('=')
        // `app:s3cr…` may continue; a prompt that ends in `:` (`Password:`) must show at once
        || w.contains(':') && !w.ends_with(':') && w.len() > 3
        || [
            "sk-",
            "ghp_",
            "gho_",
            "github_pat_",
            "AKIA",
            "xox",
            "AIza",
            "eyJ",
            "-----BEGIN",
        ]
        .iter()
        .any(|p| w.starts_with(p) || p.starts_with(w) && w.len() >= 2)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_across_chunks_and_shows_plain_text_at_once() {
        // an interactive terminal: a typed `export X=` shows at once (masked if it is a secret)
        let mut t = Masker::new();
        assert_eq!(t.push("export X="), "export X=");
        assert_eq!(
            t.push("token ghp_0123456789abcdefghijABCDEFGHIJ\r\n"),
            "token ••••\r\n"
        );
        let mut m = Masker::holding();
        assert_eq!(m.push("$ ls\nsrc  target\n$ "), "$ ls\nsrc  target\n$ ");
        // a URL with credentials split in two chunks
        let a = m.push("DATABASE_URL=postgres://app:s3cr");
        let b = m.push("3tpass@db:5432/app\n");
        assert_eq!(
            format!("{a}{b}"),
            "DATABASE_URL=postgres://app:••••@db:5432/app\n"
        );
        assert!(!a.contains("s3cr"));
        let c = m.push("token ghp_0123456789abcdefghij");
        let d = m.push("ABCDEFGHIJ done\n");
        assert!(!format!("{c}{d}").contains("0123456789"), "{c}{d}");
        assert_eq!(m.push("plain"), "plain");
        // a task that asks for something shows the question at once (it ends in `:`, nothing follows yet)
        assert_eq!(m.push("Password:"), "Password:");
        assert_eq!(m.push("Enter the value: "), "Enter the value: ");
        // what is held is shown when the process ends
        assert_eq!(m.push("TOKEN="), "");
        assert_eq!(m.flush(), "TOKEN=");
        assert_eq!(m.flush(), "");
    }

    fn collector() -> (Arc<Mutex<Vec<String>>>, impl FnMut(String) + Send + 'static) {
        let got = Arc::new(Mutex::new(Vec::new()));
        let g = got.clone();
        (got, move |t| g.lock().unwrap().push(t))
    }

    #[test]
    fn an_interactive_terminal_masks_a_secret_split_between_two_reads() {
        // ADR-0013 S6.6, measured: `Masker::new` let this whole token through
        let (got, send) = collector();
        let r = Retaining::start(Duration::from_secs(5), send);
        r.push("token ghp_0123456789");
        r.push("abcdefghijABCDEFGHIJ done\r\n");
        r.finish();
        let all = got.lock().unwrap().concat();
        assert_eq!(all, "token •••• done\r\n", "{all}");
        assert!(!all.contains("0123456789"), "{all}");
    }

    #[test]
    fn what_an_interactive_terminal_holds_shows_after_the_wait() {
        let (got, send) = collector();
        let r = Retaining::start(Duration::from_millis(20), send);
        // plain echo and a prompt show at once
        r.push("$ ");
        r.push("l");
        r.push("Password:");
        assert_eq!(got.lock().unwrap().concat(), "$ lPassword:");
        // a key whose echo may start a secret waits, then shows on its own
        r.push("\r\n$ export X=");
        let t0 = Instant::now();
        while !got.lock().unwrap().concat().ends_with("export X=") {
            assert!(t0.elapsed() < Duration::from_secs(5), "never released");
            thread::sleep(Duration::from_millis(2));
        }
        assert!(
            t0.elapsed() >= Duration::from_millis(15),
            "{:?}",
            t0.elapsed()
        );
        // a later chunk starts afresh, and the end sends what is held
        r.push("postgres://app:s3cr");
        r.finish();
        let all = got.lock().unwrap().concat();
        assert!(all.ends_with("export X=postgres://app:s3cr"), "{all}");
    }

    #[test]
    fn a_hold_completed_in_time_is_not_released_early() {
        let (got, send) = collector();
        let r = Retaining::start(Duration::from_millis(200), send);
        r.push("DATABASE_URL=postgres://app:s3cr");
        thread::sleep(Duration::from_millis(30));
        r.push("3tpass@db:5432/app\n");
        r.finish();
        let all = got.lock().unwrap().concat();
        assert_eq!(all, "DATABASE_URL=postgres://app:••••@db:5432/app\n");
    }
}
