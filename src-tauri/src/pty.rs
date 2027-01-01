//! Real PTY terminals: embedded xterm.js views talking to live OS shells.
//!
//! Each terminal instance is a pseudo-terminal opened with `portable-pty`, keyed by an id
//! the UI chooses (several instances live side by side, like VS Code's terminal list).
//! A reader thread streams the master's bytes to the webview down that terminal's own channel, in
//! batches of a few milliseconds ([`Coalescer`]), and its real exit code last on the same channel
//! (and in the `pty://exit` event, `{ id, code }`). The view says what it has drawn (`pty_ack`);
//! with too much undrawn the reader stops reading, the kernel's buffer fills and the program waits,
//! as in any terminal ([`Flow`]). Keystrokes go back through `pty_write` (a queue per terminal: the
//! order they came in, without waiting for a program that does not read), resizes through
//! `pty_resize`. This is the user's own shell (`$SHELL` on Unix, PowerShell on Windows),
//! with their rc files, not a one-shot command runner.
//!
//! Shell integration (cwd + exit code of each command, as OSC sequences) is planned by
//! [`crate::shell_integration`]; this module only spawns and pumps bytes.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{mpsc, Arc, Condvar, Mutex};
use std::thread;
use std::time::Duration;

use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::shell_integration;

/// A live PTY session. The master is kept for resizing and for asking which process is in
/// the foreground; `keys` feeds keystrokes; the killer ends the child on close.
struct Session {
    master: Box<dyn MasterPty + Send>,
    keys: Keys,
    /// What the page has not drawn yet; `None` for a view that does not say (the external agents).
    flow: Option<Arc<Flow>>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    pid: Option<u32>,
    shell: String,
    generation: u64,
}

/// Tauri-managed state: every open terminal instance, by the UI's id.
#[derive(Default)]
pub struct PtyState(Mutex<HashMap<String, Session>>);

static GENERATION: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Serialize)]
struct ExitEvent<'a> {
    id: &'a str,
    code: i64,
}

/// A shell the user can pick for a new terminal ("bash", "zsh", "pwsh", …).
#[derive(Clone, Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ShellProfile {
    pub name: String,
    pub path: String,
    pub default: bool,
}

/// What is running in a terminal right now (for the tab title and the split cwd).
#[derive(Clone, Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct PtyInfo {
    pub shell: String,
    pub shell_pid: Option<u32>,
    /// Name of the foreground process ("bash", "cargo", "node", "vim", …).
    pub process: Option<String>,
    /// Working directory of the foreground process, when the OS exposes it.
    pub cwd: Option<String>,
}

/// Split `buf` at the last complete UTF-8 boundary. Returns how many leading bytes form
/// complete characters; the rest is an unfinished multi-byte sequence to carry over to the
/// next read (a 4 KiB read routinely cuts "ç" or a box-drawing glyph in half). An invalid
/// sequence is not carried: it is emitted (lossily) so the stream never stalls.
pub fn utf8_boundary(buf: &[u8]) -> usize {
    match std::str::from_utf8(buf) {
        Ok(_) => buf.len(),
        Err(e) if e.error_len().is_none() => e.valid_up_to(),
        Err(_) => buf.len(),
    }
}

/// The default shell of this OS user.
pub fn default_shell() -> String {
    #[cfg(windows)]
    {
        if which("pwsh.exe").is_some() {
            return "pwsh.exe".into();
        }
        "powershell.exe".into()
    }
    #[cfg(not(windows))]
    {
        std::env::var("SHELL")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "/bin/bash".into())
    }
}

/// Resolve a program name against PATH (absolute/relative paths are checked as-is).
fn which(program: &str) -> Option<std::path::PathBuf> {
    let p = std::path::Path::new(program);
    if p.components().count() > 1 {
        return p.is_file().then(|| p.to_path_buf());
    }
    std::env::var_os("PATH").and_then(|paths| {
        std::env::split_paths(&paths)
            .map(|d| d.join(program))
            .find(|c| c.is_file())
    })
}

/// Parse `/etc/shells` into profiles: existing executables only, one entry per shell name
/// (the first path wins), the user's `$SHELL` first and marked default. Pure on its inputs.
pub fn shells_from(
    etc_shells: &str,
    user_shell: &str,
    exists: impl Fn(&str) -> bool,
) -> Vec<ShellProfile> {
    let name_of = |p: &str| p.rsplit('/').next().unwrap_or(p).to_string();
    let mut out: Vec<ShellProfile> = Vec::new();
    let mut push = |path: &str, default: bool| {
        let name = name_of(path);
        if name.is_empty() || out.iter().any(|s| s.name == name) || !exists(path) {
            return;
        }
        out.push(ShellProfile {
            name,
            path: path.to_string(),
            default,
        });
    };
    push(user_shell, true);
    for line in etc_shells.lines() {
        let l = line.trim();
        // rbash is the restricted bash (no cd, fixed PATH): useless as a working terminal
        if l.is_empty()
            || l.starts_with('#')
            || l.ends_with("/nologin")
            || l.ends_with("/false")
            || l.ends_with("/rbash")
        {
            continue;
        }
        push(l, false);
    }
    out
}

/// What runs when a terminal ends (r23 F4c: revoke its Vault lease).
type OnExit = Option<Box<dyn FnOnce(&AppHandle) + Send>>;

/// The most output (UTF-16 units, the page's `length`) the page may have received and not drawn. Past it
/// the reader stops until the page is down to [`FLOW_LOW`].
pub const FLOW_HIGH: usize = 384 * 1024;
pub const FLOW_LOW: usize = 96 * 1024;
/// A page that says nothing for this long lets another [`FLOW_HIGH`] through: macOS suspends the page of a
/// window nobody sees, and a build in it must not stop because of that.
pub const FLOW_STALL: Duration = Duration::from_secs(1);

#[derive(Default)]
struct FlowState {
    undrawn: usize,
    acks: u64,
    closed: bool,
}

/// How much of a terminal's output the page still has to draw. The reader calls [`Flow::wait`] before each
/// read; `pty_ack` calls [`Flow::ack`].
#[derive(Default)]
pub struct Flow(Mutex<FlowState>, Condvar);

impl Flow {
    fn sent(&self, text: &str) {
        if let Ok(mut s) = self.0.lock() {
            s.undrawn += text.chars().map(char::len_utf16).sum::<usize>();
        }
    }

    fn ack(&self, units: usize) {
        if let Ok(mut s) = self.0.lock() {
            s.undrawn = s.undrawn.saturating_sub(units);
            s.acks += 1;
            self.1.notify_one();
        }
    }

    /// The terminal was closed: nobody will draw anything else.
    fn close(&self) {
        if let Ok(mut s) = self.0.lock() {
            s.closed = true;
            self.1.notify_one();
        }
    }

    /// Wait until the page can take more. False when the terminal was closed.
    fn wait(&self, stall: Duration) -> bool {
        let Ok(mut s) = self.0.lock() else {
            return false;
        };
        if s.undrawn > FLOW_HIGH {
            while !s.closed && s.undrawn > FLOW_LOW {
                let acks = s.acks;
                s = match self.1.wait_timeout(s, stall) {
                    Ok((mut s, t)) => {
                        if t.timed_out() && s.acks == acks {
                            s.undrawn = 0;
                        }
                        s
                    }
                    Err(_) => return false,
                };
            }
        }
        !s.closed
    }
}

/// The most input a terminal keeps for a program that is not reading it.
const KEYS_MAX: usize = 16 * 1024 * 1024;

/// The input of a terminal on its way to it: a queue and the thread that writes it, in order. A write to a
/// PTY waits while the program does not read (a big paste into a `sleep`); it waits there, never in the
/// thread of the window.
struct Keys {
    queue: mpsc::Sender<Vec<u8>>,
    waiting: Arc<AtomicUsize>,
}

impl Keys {
    fn start(mut writer: Box<dyn Write + Send>) -> Self {
        let (queue, keys) = mpsc::channel::<Vec<u8>>();
        let waiting = Arc::new(AtomicUsize::new(0));
        let w = waiting.clone();
        thread::spawn(move || {
            for k in keys {
                let done = writer.write_all(&k).and_then(|_| writer.flush());
                w.fetch_sub(k.len(), Ordering::Relaxed);
                if done.is_err() {
                    return; // the terminal ended: the next send says so
                }
            }
        });
        Self { queue, waiting }
    }

    fn send(&self, data: String) -> Result<(), String> {
        let n = data.len();
        if self.waiting.fetch_add(n, Ordering::Relaxed) + n > KEYS_MAX {
            self.waiting.fetch_sub(n, Ordering::Relaxed);
            return Err("pty write failed: the program is not reading its input".into());
        }
        self.queue
            .send(data.into_bytes())
            .map_err(|_| "pty write failed: the terminal ended".to_string())
    }
}

/// A message of a terminal's own channel: its output (a string), or, last, how it ended (`{"exit": code}`).
/// The end goes down the same channel because the channel keeps its messages in order and an event does not
/// keep order with it (a message over 8 KB reaches the page by a fetch, after a later event).
#[derive(Clone, Serialize, Debug, PartialEq)]
#[serde(untagged)]
pub enum ChannelMsg {
    Data(String),
    Exit { exit: i64 },
}

/// How long the first chunk of a batch waits for the next ones. A key's echo arrives this much later (a
/// terminal redraws at 60 Hz, a frame is 16 ms); a busy program sends one message per window instead of one
/// per read.
pub const BATCH_WINDOW: Duration = Duration::from_millis(5);

#[derive(Default)]
struct Pending {
    text: String,
    closed: bool,
}

/// Joins the text pushed within [`BATCH_WINDOW`] into one send, in order, on its own thread (a PTY read
/// blocks: the reader cannot time a batch itself). [`Coalescer::finish`] sends what is left and waits, so
/// whatever is sent after it (the exit) comes after the last output.
pub struct Coalescer {
    shared: Arc<(Mutex<Pending>, Condvar)>,
    sender: Option<thread::JoinHandle<()>>,
}

impl Coalescer {
    pub fn start(window: Duration, send: impl Fn(String) + Send + 'static) -> Self {
        let shared = Arc::new((Mutex::new(Pending::default()), Condvar::new()));
        let s = shared.clone();
        let sender = thread::spawn(move || {
            let (lock, cv) = &*s;
            loop {
                let Ok(mut p) = lock.lock() else { return };
                while p.text.is_empty() && !p.closed {
                    p = match cv.wait(p) {
                        Ok(p) => p,
                        Err(_) => return,
                    };
                }
                if p.text.is_empty() {
                    return; // closed, nothing left
                }
                // let the rest of the burst arrive; closing ends the wait (the batch goes now)
                let deadline = std::time::Instant::now() + window;
                while !p.closed {
                    let left = deadline.saturating_duration_since(std::time::Instant::now());
                    if left.is_zero() {
                        break;
                    }
                    p = match cv.wait_timeout(p, left) {
                        Ok((p, _)) => p,
                        Err(_) => return,
                    };
                }
                let text = std::mem::take(&mut p.text);
                drop(p);
                send(text);
            }
        });
        Self {
            shared,
            sender: Some(sender),
        }
    }

    pub fn push(&self, text: &str) {
        if text.is_empty() {
            return;
        }
        let (lock, cv) = &*self.shared;
        if let Ok(mut p) = lock.lock() {
            // only the first chunk of a batch wakes the sender; the rest wait for the window
            let first = p.text.is_empty();
            p.text.push_str(text);
            if first {
                cv.notify_one();
            }
        }
    }

    /// Send what is pending and wait for the sender to end.
    pub fn finish(mut self) {
        self.close();
    }

    fn close(&mut self) {
        if let Ok(mut p) = self.shared.0.lock() {
            p.closed = true;
        }
        self.shared.1.notify_one();
        if let Some(h) = self.sender.take() {
            let _ = h.join();
        }
    }
}

impl Drop for Coalescer {
    fn drop(&mut self) {
        self.close();
    }
}

/// How a terminal's output is masked on its way out (r23 F4a, ADR-0013 S6.6).
enum Masking {
    /// A task: a possible secret's start waits for the next read.
    Task(tutor_protect::stream::Masker, Box<dyn Fn(String) + Send>),
    /// An interactive shell: it waits at most `RETAIN`.
    Shell(tutor_protect::stream::Retaining),
}

impl Masking {
    fn push(&mut self, chunk: &str) {
        match self {
            Masking::Task(m, send) => send(m.push(chunk)),
            Masking::Shell(r) => r.push(chunk),
        }
    }

    /// Send what is held (the process ended). The shell's release thread is joined: nothing it
    /// holds a copy of sends after this.
    fn finish(self) {
        match self {
            Masking::Task(mut m, send) => send(m.flush()),
            Masking::Shell(r) => r.finish(),
        }
    }
}

/// Open a PTY, spawn `cmd` on its slave, stream its output down `channel`, and store the session under
/// `id` (replacing a previous one with the same id).
#[allow(clippy::too_many_arguments)]
fn spawn_with_command(
    app: AppHandle,
    state: State<'_, PtyState>,
    id: String,
    rows: u16,
    cols: u16,
    cmd: CommandBuilder,
    shell: String,
    on_exit: OnExit,
    hold: bool,
    channel: Channel<ChannelMsg>,
    flow: Option<Arc<Flow>>,
) -> Result<(), String> {
    let pair = native_pty_system()
        .openpty(PtySize {
            rows: rows.max(1),
            cols: cols.max(1),
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| format!("openpty failed: {e}"))?;

    let mut child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| format!("could not start {shell}: {e}"))?;
    // The slave is owned by the child now; dropping our handle lets the master see EOF.
    drop(pair.slave);

    let mut reader = pair
        .master
        .try_clone_reader()
        .map_err(|e| format!("cloning pty reader failed: {e}"))?;
    let writer = pair
        .master
        .take_writer()
        .map_err(|e| format!("taking pty writer failed: {e}"))?;
    let killer = child.clone_killer();
    let pid = child.process_id();
    let generation = GENERATION.fetch_add(1, Ordering::Relaxed);

    state.0.lock().map_err(|_| "pty lock poisoned")?.insert(
        id.clone(),
        Session {
            master: pair.master,
            keys: Keys::start(writer),
            flow: flow.clone(),
            killer,
            pid,
            shell,
            generation,
        },
    );

    // Reader thread: pump PTY bytes (whole UTF-8 characters only) until EOF, then reap the
    // child for its real exit code and drop the session if it is still this generation.
    thread::spawn(move || {
        let mut buf = [0u8; 16384];
        let mut carry: Vec<u8> = Vec::new();
        // r23 F4a (X04): secrets in the output are masked before they reach the webview.
        // A task holds back a possible secret's start until the next read; an interactive shell
        // holds it for at most `RETAIN` (its echo comes a key at a time and cannot wait for a
        // next read that may never come) — a secret split between two reads is masked in both.
        let c = channel.clone();
        let batch = Arc::new(Coalescer::start(BATCH_WINDOW, move |text| {
            let _ = c.send(ChannelMsg::Data(text));
        }));
        let send = {
            let (batch, flow) = (batch.clone(), flow.clone());
            move |data: String| {
                if let Some(f) = &flow {
                    f.sent(&data);
                }
                batch.push(&data);
            }
        };
        let mut mask = if hold {
            Masking::Task(tutor_protect::stream::Masker::holding(), Box::new(send))
        } else {
            Masking::Shell(tutor_protect::stream::Retaining::start(
                tutor_protect::stream::RETAIN,
                send,
            ))
        };
        // a closed terminal is read to its end and nothing of it is sent: the program must not wait for us
        let mut open = true;
        loop {
            open = open && flow.as_ref().is_none_or(|f| f.wait(FLOW_STALL));
            match reader.read(&mut buf) {
                Ok(n) if n > 0 && !open => carry.clear(),
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    carry.extend_from_slice(&buf[..n]);
                    let cut = utf8_boundary(&carry);
                    if cut == 0 {
                        continue;
                    }
                    mask.push(&String::from_utf8_lossy(&carry[..cut]));
                    carry.drain(..cut);
                }
            }
        }
        if !carry.is_empty() {
            mask.push(&String::from_utf8_lossy(&carry));
        }
        // the last output reaches the view before the exit does: what is held, then the batch
        mask.finish();
        if let Ok(b) = Arc::try_unwrap(batch) {
            b.finish();
        }
        let code = child.wait().map(|s| i64::from(s.exit_code())).unwrap_or(-1);
        if let Ok(mut map) = app.state::<PtyState>().0.lock() {
            if map.get(&id).is_some_and(|s| s.generation == generation) {
                map.remove(&id);
            }
        }
        if let Some(f) = on_exit {
            f(&app);
        }
        let _ = channel.send(ChannelMsg::Exit { exit: code });
        let _ = app.emit("pty://exit", ExitEvent { id: &id, code });
    });
    Ok(())
}

/// What a terminal takes from Vault (r23 F4c): the Vault (its token, from the keychain, as
/// `VAULT_TOKEN` — never through the UI) and, optionally, a lease of dynamic credentials, revoked
/// when the terminal ends.
#[derive(serde::Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PtyVault {
    pub addr: String,
    #[serde(default)]
    pub namespace: Option<String>,
    #[serde(default)]
    pub lease: Option<String>,
}

/// Common environment of every terminal: a capable TERM, truecolor, a UTF-8 locale when
/// the app was started without one, and the caller's extra variables (DOCKER_HOST, …).
fn base_env(cmd: &mut CommandBuilder, env: Option<HashMap<String, String>>) {
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    cmd.env("TERM_PROGRAM", "dxtutor");
    cmd.env("TERM_PROGRAM_VERSION", env!("CARGO_PKG_VERSION"));
    if std::env::var_os("LANG").is_none() && std::env::var_os("LC_ALL").is_none() {
        cmd.env("LANG", "C.UTF-8");
    }
    // the human's own terminal: their git with their config (the IDE's hardening is for the IDE's git)
    if std::env::var_os(tutor_eval::git::HARDENED_MARK).is_some() {
        for k in tutor_eval::git::hardened_names() {
            cmd.env_remove(k);
        }
    }
    for (k, v) in env.unwrap_or_default() {
        cmd.env(k, v);
    }
}

/// Spawn a terminal instance `id`. With no `command` it is an interactive `shell` (default:
/// the user's own) with shell integration when the shell supports it; with a `command` it
/// runs that line through `sh -c` (`cmd /C` on Windows) on the PTY — a task terminal whose
/// colours and progress bars render exactly as in a real terminal, and whose exit code
/// arrives last on `on_data`, after its output. `cwd` defaults to HOME.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn pty_spawn(
    app: AppHandle,
    state: State<'_, PtyState>,
    id: String,
    rows: u16,
    cols: u16,
    cwd: Option<String>,
    shell: Option<String>,
    command: Option<String>,
    env: Option<HashMap<String, String>>,
    vault: Option<PtyVault>,
    on_data: Channel<ChannelMsg>,
) -> Result<(), String> {
    // r23 F4c: the Vault environment is resolved here, in Rust (the token never crosses the IPC)
    let mut on_exit: OnExit = None;
    let mut env = env;
    if let Some(v) = &vault {
        let (t, venv) = crate::commands::vault::terminal_env(
            &v.addr,
            v.namespace.as_deref(),
            v.lease.as_deref(),
        )?;
        env.get_or_insert_with(HashMap::new).extend(venv);
        if let Some(lease) = v.lease.clone() {
            on_exit = Some(Box::new(move |app: &AppHandle| {
                let r = crate::commands::vault::revoke_after(&t, &lease);
                let _ = app.emit(
                    "vault://lease-revoked",
                    serde_json::json!({"lease": lease, "ok": r.is_ok(), "error": r.err()}),
                );
            }));
        }
    }
    let is_task = command
        .as_deref()
        .map(str::trim)
        .is_some_and(|c| !c.is_empty());
    let (mut cmd, label) = match command.as_deref().map(str::trim).filter(|c| !c.is_empty()) {
        Some(line) => {
            #[cfg(windows)]
            let mut c = CommandBuilder::new("cmd.exe");
            #[cfg(windows)]
            c.args(["/C", line]);
            #[cfg(not(windows))]
            let mut c = CommandBuilder::new("/bin/sh");
            #[cfg(not(windows))]
            c.args(["-c", line]);
            (c, "task".to_string())
        }
        None => {
            let program = shell
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(default_shell);
            let mut c = CommandBuilder::new(&program);
            if let Some(plan) = shell_integration::plan(&program, shell_integration::LOGIN) {
                c.args(&plan.args);
                for (k, v) in plan.env {
                    c.env(k, v);
                }
            }
            (c, program)
        }
    };
    base_env(&mut cmd, env);
    let dir = cwd
        .filter(|d| std::path::Path::new(d).is_dir())
        .or_else(|| std::env::var("HOME").ok())
        .or_else(|| std::env::var("USERPROFILE").ok());
    if let Some(d) = dir {
        cmd.cwd(d);
    }
    spawn_with_command(
        app,
        state,
        id,
        rows,
        cols,
        cmd,
        label,
        on_exit,
        is_task,
        on_data,
        Some(Arc::default()),
    )
}

/// Spawn an external agent's `program` (resolved by `crate::agents`, never a line from the UI) on a PTY
/// as terminal `id`, in `cwd`, with the login shell's environment (the agent finds its node, its
/// credentials and the project's tools as in the person's own terminal). Interactive: its output is
/// masked as it comes (no hold — the agent redraws its screen a key at a time) and goes, in batches,
/// down this terminal's own `channel`, and its exit code last on the same channel (and in `pty://exit`),
/// like any terminal's. Its page keeps a log of its own and does not say what it drew: no [`Flow`].
#[allow(clippy::too_many_arguments)]
pub(crate) fn spawn_agent(
    app: AppHandle,
    state: State<'_, PtyState>,
    id: String,
    rows: u16,
    cols: u16,
    program: &std::path::Path,
    args: &[String],
    label: &str,
    cwd: &std::path::Path,
    channel: Channel<ChannelMsg>,
) -> Result<(), String> {
    let mut cmd = CommandBuilder::new(program);
    cmd.args(args);
    cmd.env_clear();
    for (k, v) in crate::agents::env() {
        cmd.env(k, v);
    }
    base_env(&mut cmd, None);
    cmd.cwd(cwd);
    spawn_with_command(
        app,
        state,
        id,
        rows,
        cols,
        cmd,
        label.to_string(),
        None,
        false,
        channel,
        None,
    )
}

/// Spawn a terminal instance INSIDE the persistent devcontainer session for `root`
/// (`<engine> exec -it <session> sh`) on a PTY — a live terminal attached to the container.
/// Errors when no session is running.
#[tauri::command]
pub async fn pty_spawn_in_session(
    app: AppHandle,
    state: State<'_, PtyState>,
    id: String,
    rows: u16,
    cols: u16,
    root: String,
    on_data: Channel<ChannelMsg>,
) -> Result<(), String> {
    let path = std::path::Path::new(&root);
    let name = tutor_eval::session_name(path);
    if !tutor_eval::session_running(&name) {
        return Err("No running session — press Reopen in Container first.".into());
    }
    let (program, args) = tutor_eval::session_shell_command(path);
    let mut cmd = CommandBuilder::new(&program);
    for a in args {
        cmd.arg(a);
    }
    base_env(&mut cmd, None);
    spawn_with_command(
        app,
        state,
        id,
        rows,
        cols,
        cmd,
        format!("{program} (container)"),
        None,
        false,
        on_data,
        Some(Arc::default()),
    )
}

/// Forward keystrokes (or pasted text) from xterm to terminal `id`. Synchronous so they keep the order they
/// were typed in; it only queues them ([`Keys`]).
#[tauri::command]
pub fn pty_write(state: State<'_, PtyState>, id: String, data: String) -> Result<(), String> {
    let map = state.0.lock().map_err(|_| "pty lock poisoned")?;
    map.get(&id)
        .ok_or("terminal is not running")?
        .keys
        .send(data)
}

/// The view of terminal `id` drew `units` (UTF-16) of its output: the reader may go on ([`Flow`]).
#[tauri::command]
pub async fn pty_ack(state: State<'_, PtyState>, id: String, units: usize) -> Result<(), String> {
    let map = state.0.lock().map_err(|_| "pty lock poisoned")?;
    if let Some(f) = map.get(&id).and_then(|s| s.flow.as_ref()) {
        f.ack(units);
    }
    Ok(())
}

/// Resize terminal `id` when its view changes size.
#[tauri::command]
pub fn pty_resize(
    state: State<'_, PtyState>,
    id: String,
    rows: u16,
    cols: u16,
) -> Result<(), String> {
    let map = state.0.lock().map_err(|_| "pty lock poisoned")?;
    if let Some(session) = map.get(&id) {
        session
            .master
            .resize(PtySize {
                rows: rows.max(1),
                cols: cols.max(1),
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| format!("pty resize failed: {e}"))?;
    }
    Ok(())
}

/// Kill terminal `id` (the trash button). The reader thread then emits its `pty://exit`.
/// Returns false when no such terminal was running.
#[tauri::command]
pub fn pty_kill(state: State<'_, PtyState>, id: String) -> bool {
    let session = state.0.lock().ok().and_then(|mut m| m.remove(&id));
    session.is_some()
}

/// The shells this machine offers for a new terminal (the "+ ▾" profile menu).
#[tauri::command]
pub async fn pty_shells() -> Vec<ShellProfile> {
    #[cfg(windows)]
    {
        let mut out = Vec::new();
        for (name, exe) in [
            ("PowerShell", "pwsh.exe"),
            ("Windows PowerShell", "powershell.exe"),
            ("Command Prompt", "cmd.exe"),
        ] {
            if which(exe).is_some() {
                let default = out.is_empty();
                out.push(ShellProfile {
                    name: name.into(),
                    path: exe.into(),
                    default,
                });
            }
        }
        out
    }
    #[cfg(not(windows))]
    {
        let etc = std::fs::read_to_string("/etc/shells").unwrap_or_default();
        shells_from(&etc, &default_shell(), |p| which(p).is_some())
    }
}

/// What terminal `id` is running now: its shell, and the foreground process with its cwd
/// (`tutor_eval::procinfo`: it asks the kernel and starts no process — the page asks every few seconds).
#[tauri::command]
pub async fn pty_info(state: State<'_, PtyState>, id: String) -> Result<PtyInfo, String> {
    let map = state.0.lock().map_err(|_| "pty lock poisoned")?;
    let s = map.get(&id).ok_or("terminal is not running")?;
    let mut info = PtyInfo {
        shell: s.shell.clone(),
        shell_pid: s.pid,
        ..Default::default()
    };
    #[cfg(unix)]
    {
        let fg = s.master.process_group_leader().map(|p| p as u32).or(s.pid);
        drop(map);
        if let Some(pid) = fg {
            info.process = tutor_eval::procinfo::name(pid);
            info.cwd = tutor_eval::procinfo::cwd(pid).map(|p| p.to_string_lossy().into_owned());
        }
    }
    Ok(info)
}

impl Drop for Session {
    fn drop(&mut self) {
        if let Some(f) = &self.flow {
            f.close();
        }
        // Closing a terminal ends its shell (and, through the hang-up, its job tree).
        let _ = self.killer.kill();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn collecting() -> (Arc<Mutex<Vec<String>>>, impl Fn(String) + Send + 'static) {
        let got = Arc::new(Mutex::new(Vec::new()));
        let g = got.clone();
        (got, move |s| g.lock().unwrap().push(s))
    }

    #[test]
    fn a_burst_goes_in_one_message_in_order() {
        let (got, send) = collecting();
        let c = Coalescer::start(Duration::from_millis(200), send);
        for i in 0..50 {
            c.push(&format!("{i},"));
        }
        c.finish();
        let got = got.lock().unwrap();
        let want: String = (0..50).map(|i| format!("{i},")).collect();
        assert_eq!(got.concat(), want);
        assert_eq!(
            got.len(),
            1,
            "a burst inside the window is one message: {got:?}"
        );
    }

    #[test]
    fn output_apart_in_time_goes_in_separate_messages() {
        let (got, send) = collecting();
        let c = Coalescer::start(Duration::from_millis(2), send);
        c.push("a");
        thread::sleep(Duration::from_millis(60));
        c.push("b");
        thread::sleep(Duration::from_millis(60));
        c.finish();
        assert_eq!(*got.lock().unwrap(), vec!["a".to_string(), "b".to_string()]);
    }

    #[test]
    fn finish_sends_what_is_left_before_it_returns() {
        let (got, send) = collecting();
        // a window longer than the test: only finish can send it
        let c = Coalescer::start(Duration::from_secs(30), send);
        let t = std::time::Instant::now();
        c.push("last line");
        c.push("");
        c.finish();
        assert_eq!(*got.lock().unwrap(), vec!["last line".to_string()]);
        // the sender is in its window: closing ends it at once
        assert!(t.elapsed() < Duration::from_secs(5), "finish ends the wait");
    }

    #[test]
    fn a_channel_message_is_the_text_or_the_exit() {
        let data = serde_json::to_string(&ChannelMsg::Data("a\u{1b}[0m".into())).unwrap();
        assert_eq!(data, r#""a\u001b[0m""#);
        let exit = serde_json::to_string(&ChannelMsg::Exit { exit: 3 }).unwrap();
        assert_eq!(exit, r#"{"exit":3}"#);
    }

    #[test]
    fn nothing_pushed_sends_nothing() {
        let (got, send) = collecting();
        Coalescer::start(Duration::from_millis(1), send).finish();
        assert!(got.lock().unwrap().is_empty());
    }

    #[test]
    fn the_reader_waits_for_the_page_and_goes_on_when_it_drew() {
        let f = Arc::new(Flow::default());
        f.sent(&"x".repeat(FLOW_HIGH));
        assert!(
            f.wait(Duration::from_secs(30)),
            "up to the limit it goes on"
        );
        f.sent("é𝄞"); // 1 + 2 units, as the page counts them
        assert_eq!(f.0.lock().unwrap().undrawn, FLOW_HIGH + 3);
        let (tx, rx) = mpsc::channel();
        let g = f.clone();
        let t = thread::spawn(move || tx.send(g.wait(Duration::from_secs(30))).unwrap());
        assert!(
            rx.recv_timeout(Duration::from_millis(100)).is_err(),
            "over it, it waits"
        );
        f.ack(1000);
        assert!(
            rx.recv_timeout(Duration::from_millis(100)).is_err(),
            "until the page is well under"
        );
        f.ack(FLOW_HIGH - FLOW_LOW);
        assert_eq!(rx.recv_timeout(Duration::from_secs(5)), Ok(true));
        t.join().unwrap();
    }

    #[test]
    fn a_page_that_sleeps_slows_a_program_down_and_never_stops_it() {
        let f = Flow::default();
        f.sent(&"x".repeat(FLOW_HIGH + 1));
        let t = std::time::Instant::now();
        assert!(f.wait(Duration::from_millis(50)));
        assert!(t.elapsed() >= Duration::from_millis(50));
        f.ack(FLOW_HIGH); // a late answer does not underflow
        assert_eq!(f.0.lock().unwrap().undrawn, 0);
    }

    #[test]
    fn closing_a_terminal_frees_its_reader() {
        let f = Arc::new(Flow::default());
        f.sent(&"x".repeat(FLOW_HIGH + 1));
        let g = f.clone();
        let t = thread::spawn(move || g.wait(Duration::from_secs(30)));
        thread::sleep(Duration::from_millis(30));
        f.close();
        assert!(!t.join().unwrap());
    }

    /// A PTY whose program does not read: a write of this size waits for it.
    struct Slow(Arc<Mutex<Vec<u8>>>, Duration);
    impl Write for Slow {
        fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
            thread::sleep(self.1);
            self.0.lock().unwrap().extend_from_slice(b);
            Ok(b.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    #[test]
    fn keys_keep_their_order_and_never_wait_for_the_program() {
        let got = Arc::new(Mutex::new(Vec::new()));
        let k = Keys::start(Box::new(Slow(got.clone(), Duration::from_millis(20))));
        let t = std::time::Instant::now();
        for i in 0..20 {
            k.send(format!("{i},")).unwrap();
        }
        assert!(
            t.elapsed() < Duration::from_millis(100),
            "{:?}",
            t.elapsed()
        );
        assert!(
            k.send("x".repeat(KEYS_MAX)).is_err(),
            "no more than the limit is kept"
        );
        let want: String = (0..20).map(|i| format!("{i},")).collect();
        let t = std::time::Instant::now();
        while got.lock().unwrap().len() < want.len() && t.elapsed() < Duration::from_secs(10) {
            thread::sleep(Duration::from_millis(5));
        }
        assert_eq!(String::from_utf8_lossy(&got.lock().unwrap()), want);
    }

    #[test]
    fn utf8_boundary_carries_a_split_character() {
        let s = "olá ç".as_bytes();
        // "ç" is two bytes; cut after its first byte.
        let cut = &s[..s.len() - 1];
        assert_eq!(utf8_boundary(cut), s.len() - 2);
        assert_eq!(utf8_boundary(s), s.len());
    }

    #[test]
    fn utf8_boundary_does_not_stall_on_invalid_bytes() {
        let bad = [b'a', 0xff, b'b'];
        assert_eq!(utf8_boundary(&bad), bad.len());
    }

    #[test]
    fn shells_from_puts_the_user_shell_first_and_dedupes_by_name() {
        let etc = "# comment\n/bin/sh\n/bin/bash\n/usr/bin/rbash\n/usr/bin/bash\n/usr/bin/zsh\n/usr/sbin/nologin\n/usr/bin/fish\n";
        let got = shells_from(etc, "/usr/bin/zsh", |p| p != "/usr/bin/fish");
        let names: Vec<&str> = got.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, ["zsh", "sh", "bash"]);
        assert!(got[0].default && !got[1].default);
        assert_eq!(got[2].path, "/bin/bash");
    }
}
