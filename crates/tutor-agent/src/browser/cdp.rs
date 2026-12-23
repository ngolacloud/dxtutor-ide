//! The Chrome DevTools Protocol, synchronously: one connection to the browser, the requests answered by id, the events
//! kept for whoever waits for them.
//!
//! Two ways to the browser. On Unix the `--remote-debugging-pipe` (file descriptors 3 and 4, messages ended by NUL):
//! nothing listens on a port, and the browser exits when the pipe closes, so a dxtutor that dies takes it along. On
//! Windows the port (`--remote-debugging-port=0`, the WebSocket the browser writes in `DevToolsActivePort`), on
//! 127.0.0.1 only. A reader thread turns what arrives into [`Value`]s on a channel; [`Cdp::call`] sends and waits for
//! its answer, keeping the events that arrive meanwhile.

use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};

use serde_json::{json, Value};

/// How a message goes to the browser.
pub trait Outbound: Send {
    fn send(&mut self, msg: &str) -> std::io::Result<()>;
}

/// The pipe: each message ends with a NUL byte.
pub struct PipeOut<W: Write + Send>(pub W);

impl<W: Write + Send> Outbound for PipeOut<W> {
    fn send(&mut self, msg: &str) -> std::io::Result<()> {
        self.0.write_all(msg.as_bytes())?;
        self.0.write_all(&[0])?;
        self.0.flush()
    }
}

/// The reader of the pipe: every NUL-ended message, parsed, to the channel (until the pipe closes).
pub fn read_pipe<R: Read + Send + 'static>(r: R) -> Receiver<Value> {
    let (tx, rx) = channel();
    std::thread::Builder::new()
        .name("cdp-pipe".into())
        .spawn(move || {
            let mut r = BufReader::new(r);
            let mut buf = Vec::new();
            loop {
                buf.clear();
                match r.read_until(0, &mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        if buf.last() == Some(&0) {
                            buf.pop();
                        }
                        if let Ok(v) = serde_json::from_slice::<Value>(&buf) {
                            if tx.send(v).is_err() {
                                break;
                            }
                        }
                    }
                }
            }
        })
        .expect("spawn the CDP reader");
    rx
}

/// The WebSocket of the port: one socket, read by its thread, written under a lock.
pub mod ws {
    use super::*;
    use std::net::TcpStream;
    use std::sync::{Arc, Mutex};
    use tungstenite::{Message, WebSocket};

    pub struct WsOut(Arc<Mutex<WebSocket<TcpStream>>>);

    impl Outbound for WsOut {
        fn send(&mut self, msg: &str) -> std::io::Result<()> {
            let mut ws = self.0.lock().unwrap();
            ws.send(Message::text(msg.to_string()))
                .map_err(|e| std::io::Error::other(e.to_string()))
        }
    }

    /// Connects to `ws://127.0.0.1:<port><path>` (never another host: the address is built here).
    pub fn connect(port: u16, path: &str) -> Result<(WsOut, Receiver<Value>), String> {
        if !path.starts_with("/devtools/browser/") {
            return Err(format!("not a DevTools address: {path}"));
        }
        let stream = TcpStream::connect(("127.0.0.1", port)).map_err(|e| e.to_string())?;
        stream.set_nodelay(true).ok();
        let url = format!("ws://127.0.0.1:{port}{path}");
        let (ws, _) = tungstenite::client::client(
            url.as_str(),
            stream.try_clone().map_err(|e| e.to_string())?,
        )
        .map_err(|e| format!("the DevTools WebSocket: {e}"))?;
        // reads wake up now and then so that a send is never stuck behind a read that waits forever
        stream
            .set_read_timeout(Some(Duration::from_millis(50)))
            .ok();
        let ws = Arc::new(Mutex::new(ws));
        let (tx, rx) = channel();
        let reader = ws.clone();
        std::thread::Builder::new()
            .name("cdp-ws".into())
            .spawn(move || loop {
                let got = reader.lock().unwrap().read();
                match got {
                    Ok(Message::Text(t)) => {
                        if let Ok(v) = serde_json::from_str::<Value>(t.as_str()) {
                            if tx.send(v).is_err() {
                                break;
                            }
                        }
                    }
                    Ok(Message::Close(_)) => break,
                    Ok(_) => {}
                    Err(tungstenite::Error::Io(e))
                        if matches!(
                            e.kind(),
                            std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                        ) =>
                    {
                        std::thread::sleep(Duration::from_millis(5));
                    }
                    Err(_) => break,
                }
            })
            .map_err(|e| e.to_string())?;
        Ok((WsOut(ws), rx))
    }
}

/// An event of the browser: its method, its params and the session (the tab) it belongs to.
#[derive(Debug, Clone)]
pub struct Event {
    pub method: String,
    pub params: Value,
    pub session: Option<String>,
}

pub struct Cdp {
    out: Box<dyn Outbound>,
    rx: Receiver<Value>,
    next: u64,
    /// what arrived while waiting for an answer, oldest first
    pub events: VecDeque<Event>,
    pub timeout: Duration,
}

const KEEP_EVENTS: usize = 2000;

/// How a dialog of the page is answered: an `alert` (and leaving the page) with OK; a `confirm` or a `prompt` with
/// Cancel — the page never gets a «yes» the person did not give.
pub fn dialog_accept(kind: &str) -> bool {
    kind == "alert" || kind == "beforeunload"
}

impl Cdp {
    pub fn new(out: Box<dyn Outbound>, rx: Receiver<Value>) -> Cdp {
        Cdp {
            out,
            rx,
            next: 0,
            events: VecDeque::new(),
            timeout: Duration::from_secs(20),
        }
    }

    fn keep(&mut self, v: Value) {
        // a dialog blocks the page — and the call that opened it (a click waits for its mouse-up) — until it is
        // answered: answer it at once (the answer's reply has no `method` and is dropped)
        if v["method"] == "Page.javascriptDialogOpening" {
            self.next += 1;
            let kind = v["params"]["type"].as_str().unwrap_or("alert");
            let mut msg = json!({
                "id": self.next,
                "method": "Page.handleJavaScriptDialog",
                "params": {"accept": dialog_accept(kind)},
            });
            if let Some(s) = v["sessionId"].as_str() {
                msg["sessionId"] = json!(s);
            }
            let _ = self.out.send(&msg.to_string());
        }
        if let Some(m) = v["method"].as_str() {
            if self.events.len() >= KEEP_EVENTS {
                self.events.pop_front();
            }
            self.events.push_back(Event {
                method: m.to_string(),
                params: v["params"].clone(),
                session: v["sessionId"].as_str().map(str::to_string),
            });
        }
    }

    /// Sends `method` (to the tab `session`, or to the browser) and waits for its answer: the `result`, or the
    /// browser's error.
    pub fn call(
        &mut self,
        session: Option<&str>,
        method: &str,
        params: Value,
    ) -> Result<Value, String> {
        self.next += 1;
        let id = self.next;
        let mut msg = json!({ "id": id, "method": method, "params": params });
        if let Some(s) = session {
            msg["sessionId"] = json!(s);
        }
        self.out
            .send(&msg.to_string())
            .map_err(|e| format!("the browser went away ({e})"))?;
        let until = Instant::now() + self.timeout;
        loop {
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return Err(format!(
                    "the browser did not answer {method} in {} s",
                    self.timeout.as_secs()
                ));
            }
            match self.rx.recv_timeout(left) {
                Ok(v) if v["id"].as_u64() == Some(id) => {
                    if let Some(e) = v.get("error") {
                        return Err(format!(
                            "{method}: {}",
                            e["message"].as_str().unwrap_or("the browser refused")
                        ));
                    }
                    return Ok(v["result"].clone());
                }
                Ok(v) => self.keep(v),
                Err(RecvTimeoutError::Timeout) => continue,
                Err(RecvTimeoutError::Disconnected) => return Err("the browser went away".into()),
            }
        }
    }

    /// Takes in what arrived until now, without waiting.
    pub fn drain(&mut self) -> bool {
        loop {
            match self.rx.try_recv() {
                Ok(v) => self.keep(v),
                Err(std::sync::mpsc::TryRecvError::Empty) => return true,
                Err(std::sync::mpsc::TryRecvError::Disconnected) => return false,
            }
        }
    }

    /// Waits up to `wait` for an event that `pred` accepts, keeping the others. `stop` is checked between waits
    /// (the call's cancel). The event found is removed from the queue.
    pub fn wait_for(
        &mut self,
        wait: Duration,
        stop: &dyn Fn() -> bool,
        pred: &dyn Fn(&Event) -> bool,
    ) -> Option<Event> {
        let until = Instant::now() + wait;
        loop {
            if let Some(i) = self.events.iter().position(pred) {
                return self.events.remove(i);
            }
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() || stop() {
                return None;
            }
            match self.rx.recv_timeout(left.min(Duration::from_millis(100))) {
                Ok(v) => self.keep(v),
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => return None,
            }
        }
    }

    /// Takes the events that `pred` accepts out of the queue.
    pub fn take(&mut self, pred: &dyn Fn(&Event) -> bool) -> Vec<Event> {
        let (hit, rest): (Vec<Event>, Vec<Event>) = self.events.drain(..).partition(|e| pred(e));
        self.events = rest.into();
        hit
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::Sender;
    use std::sync::{Arc, Mutex};

    /// A browser in memory: what is sent goes to `sent`; `answer` decides what comes back.
    struct Fake {
        sent: Arc<Mutex<Vec<Value>>>,
        tx: Sender<Value>,
    }
    impl Outbound for Fake {
        fn send(&mut self, msg: &str) -> std::io::Result<()> {
            let v: Value = serde_json::from_str(msg).unwrap();
            self.sent.lock().unwrap().push(v.clone());
            let id = v["id"].clone();
            // an event first, then the answer (as the browser does while it works)
            self.tx
                .send(
                    json!({"method": "Page.loadEventFired", "params": {"n": id}, "sessionId": "S"}),
                )
                .unwrap();
            if v["method"] == "Bad.method" {
                self.tx
                    .send(json!({"id": id, "error": {"code": -32601, "message": "'Bad.method' wasn't found"}}))
                    .unwrap();
            } else if v["method"] != "Silent.method" {
                self.tx
                    .send(json!({"id": id, "result": {"echo": v["params"]}}))
                    .unwrap();
            }
            Ok(())
        }
    }

    fn fake() -> (Cdp, Arc<Mutex<Vec<Value>>>) {
        let (tx, rx) = channel();
        let sent = Arc::new(Mutex::new(vec![]));
        (
            Cdp::new(
                Box::new(Fake {
                    sent: sent.clone(),
                    tx,
                }),
                rx,
            ),
            sent,
        )
    }

    #[test]
    fn a_call_gets_its_answer_and_keeps_the_events() {
        let (mut c, sent) = fake();
        let r = c
            .call(
                Some("S"),
                "Page.navigate",
                json!({"url": "http://localhost:3000/"}),
            )
            .unwrap();
        assert_eq!(r["echo"]["url"], "http://localhost:3000/");
        assert_eq!(sent.lock().unwrap()[0]["sessionId"], "S");
        assert_eq!(c.events.len(), 1);
        assert_eq!(c.events[0].method, "Page.loadEventFired");
        let e = c
            .wait_for(Duration::from_millis(10), &|| false, &|e| {
                e.method == "Page.loadEventFired"
            })
            .unwrap();
        assert_eq!(e.session.as_deref(), Some("S"));
        assert!(c.events.is_empty());
        let err = c.call(None, "Bad.method", json!({})).unwrap_err();
        assert!(err.contains("wasn't found"), "{err}");
        assert!(sent.lock().unwrap()[1].get("sessionId").is_none());
        c.timeout = Duration::from_millis(200);
        let err = c.call(None, "Silent.method", json!({})).unwrap_err();
        assert!(err.contains("did not answer"), "{err}");
        assert_eq!(c.take(&|e| e.method == "Page.loadEventFired").len(), 2);
    }

    #[test]
    fn the_pipe_frames_messages_with_nul() {
        let mut out = PipeOut(Vec::new());
        out.send("{\"id\":1}").unwrap();
        out.send("{\"id\":2}").unwrap();
        assert_eq!(out.0, b"{\"id\":1}\0{\"id\":2}\0");
        let rx = read_pipe(std::io::Cursor::new(out.0.clone()));
        let got: Vec<Value> = rx.iter().collect();
        assert_eq!(got, vec![json!({"id": 1}), json!({"id": 2})]);
    }
}
