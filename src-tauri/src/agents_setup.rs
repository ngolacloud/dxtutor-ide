//! Setting up the agents of the person's account (ADR-0010 C1): what the settings screen asks about an agent of
//! [`crate::agents::CATALOG`] — its version, whether the person is signed in, whether it answers over the Agent
//! Client Protocol — the installation the person asks for, and what they chose for it (its model).
//!
//! The rules, all here:
//! - **Every command comes from the catalogue.** The UI names an agent; a line it sends back is only compared with the
//!   catalogue's (what the person approved is what runs).
//! - **Installing is the person's act:** the vendor's own command, in a terminal they see, in their home folder —
//!   never the project's, whose `.npmrc` could point npm at another registry. dxtutor bundles and patches nothing.
//! - **The account stays the vendor's:** of the program that says whether the person is signed in only the exit code is
//!   read, and of `auth/status` only the state. What they print may name the account: it goes nowhere.
//! - **A test sends no prompt:** `initialize`, `auth/status` when the agent has it, and an empty session in an empty
//!   temporary folder, whose every request (a file, a permission) is refused.

use std::collections::{BTreeMap, HashMap};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{mpsc, Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tutor_agent::acp::{
    auth_methods, config_options, AuthMethod, Client, ConfigOption, Host, PermissionOption,
    AUTH_REQUIRED_PREFIX,
};

/// How long a program has to say its version or whether the person is signed in.
const ASK: Duration = Duration::from_secs(10);
/// How long an agent has to open an empty session (Node.js agents take seconds on a cold disk).
const TEST: Duration = Duration::from_secs(60);

// ───── installing ─────

/// What an installation runs.
#[derive(Debug, PartialEq)]
pub struct Installer {
    pub program: PathBuf,
    pub args: Vec<String>,
    pub label: String,
    pub dir: PathBuf,
}

/// The vendor's command that installs `part` (`cli` or `acp`) of `agent`, when `approved` is that very line.
pub fn installer(
    agent: &str,
    part: &str,
    approved: &str,
    env: &HashMap<String, String>,
) -> Result<Installer, String> {
    let s = crate::agents::spec(agent)?;
    let recipe = match part {
        "cli" => s.install,
        "acp" => {
            s.acp
                .ok_or_else(|| format!("{} does not speak the Agent Client Protocol", s.label))?
                .install
        }
        other => return Err(format!("unknown part to install: {other:?}")),
    };
    if recipe.command.is_empty() {
        return Err(format!("{} is installed by you, not by dxtutor", s.label));
    }
    if approved.trim() != recipe.command {
        return Err(format!(
            "the command changed since it was approved: {recipe}"
        ));
    }
    let path = env.get("PATH").map(String::as_str).unwrap_or("");
    if crate::agents::find_on(path, recipe.needs).is_none() {
        return Err(format!("{} is needed to run: {recipe}", recipe.needs));
    }
    let home = env
        .get("HOME")
        .or_else(|| env.get("USERPROFILE"))
        .map(PathBuf::from)
        .filter(|h| h.is_absolute() && h.is_dir())
        .ok_or("no home folder to install from")?;
    let (program, args) = if cfg!(windows) {
        (
            PathBuf::from("cmd"),
            vec!["/C".to_string(), recipe.command.to_string()],
        )
    } else {
        let bash = crate::agents::find_on(path, "bash").ok_or("bash is needed to install")?;
        // a download that fails is a failed installation, not an empty script that «worked»
        let line = format!("set -o pipefail; {recipe}");
        (bash, vec!["-c".to_string(), line])
    };
    Ok(Installer {
        program,
        args,
        label: s.label.into(),
        dir: home,
    })
}

// ───── what the program says about itself ─────

/// What an agent's program says about itself.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Check {
    pub agent: String,
    /// its `--version`
    pub version: Option<String>,
    /// `None`: the vendor documents no way to ask, or it did not answer
    pub signed_in: Option<bool>,
}

pub fn check(agent: &str) -> Result<Check, String> {
    check_in(agent, &crate::agents::env(), ASK)
}

fn check_in(agent: &str, env: &HashMap<String, String>, wait: Duration) -> Result<Check, String> {
    let s = crate::agents::spec(agent)?;
    let path = env.get("PATH").map(String::as_str).unwrap_or("");
    // C3: the person approved the line of their own agent, not `--version`: it is never run for that
    let found = (!is_own_id(s.id))
        .then(|| crate::agents::find_on(path, s.program))
        .flatten();
    let Some(program) = found else {
        return Ok(Check {
            agent: s.id.into(),
            version: None,
            signed_in: None,
        });
    };
    let version = ask(&program, &["--version"], env, wait, true)
        .filter(|(code, _)| *code == Some(0))
        .and_then(|(_, out)| version_of(&out));
    let signed_in = s
        .signed_in
        .and_then(|args| ask(&program, args, env, wait, false))
        .and_then(|(code, _)| match code {
            Some(0) => Some(true),
            Some(1) => Some(false),
            _ => None,
        });
    Ok(Check {
        agent: s.id.into(),
        version,
        signed_in,
    })
}

/// The version in what `--version` printed: its first word that starts with a digit (`codex-cli 0.179.0`,
/// `2.1.355 (Claude Code)`, `v1.2`).
fn version_of(out: &str) -> Option<String> {
    out.split_whitespace()
        .map(|w| w.strip_prefix('v').unwrap_or(w))
        .find(|w| w.starts_with(|c: char| c.is_ascii_digit()) && w.contains('.'))
        .map(|w| {
            w.trim_end_matches(|c: char| !c.is_ascii_alphanumeric())
                .chars()
                .take(40)
                .collect()
        })
}

/// Runs `program args` with nothing on its stdin, outside any project, for at most `wait`: its exit code and, only
/// with `read`, what it printed. Without `read` the output is never even received.
fn ask(
    program: &Path,
    args: &[&str],
    env: &HashMap<String, String>,
    wait: Duration,
    read: bool,
) -> Option<(Option<i32>, String)> {
    let dir = tempfile::tempdir().ok()?;
    let mut child = Command::new(program)
        .args(args)
        .current_dir(dir.path())
        .env_clear()
        .envs(env)
        .stdin(Stdio::null())
        .stdout(if read { Stdio::piped() } else { Stdio::null() })
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    // read on a thread of its own: a grandchild that keeps the pipe open must not hold the answer
    let (tx, rx) = mpsc::channel();
    if let Some(out) = child.stdout.take() {
        std::thread::spawn(move || {
            let mut s = Vec::new();
            let _ = out.take(8192).read_to_end(&mut s);
            let _ = tx.send(String::from_utf8_lossy(&s).into_owned());
        });
    }
    let until = Instant::now() + wait;
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) if Instant::now() < until => std::thread::sleep(Duration::from_millis(20)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    };
    let out = if read {
        rx.recv_timeout(Duration::from_millis(500))
            .unwrap_or_default()
    } else {
        String::new()
    };
    Some((status.code(), out))
}

// ───── the connection test ─────

/// What a connection test learned.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tested {
    pub agent: String,
    /// the name and version the agent gives itself
    pub name: Option<String>,
    pub version: Option<String>,
    /// `None`: it does not say (an agent that needs the account may only say so at the first prompt)
    pub signed_in: Option<bool>,
    /// an empty session opened
    pub opened: bool,
    /// the agent's own words when it asks for a sign-in
    pub message: Option<String>,
    pub methods: Vec<AuthMethod>,
    /// what the person may choose of it
    pub options: Vec<ConfigOption>,
}

/// The host of a test: nothing is read, written or allowed.
struct Closed;

impl Host for Closed {
    fn read_text_file(
        &self,
        _: &str,
        _: &str,
        _: Option<u64>,
        _: Option<u64>,
    ) -> Result<String, String> {
        Err("this is only a connection test".into())
    }
    fn write_text_file(&self, _: &str, _: &str, _: &str) -> Result<(), String> {
        Err("this is only a connection test".into())
    }
    fn request_permission(&self, _: &str, _: &Value, _: &[PermissionOption]) -> Option<String> {
        None
    }
    fn update(&self, _: &str, _: &Value) {}
}

/// Tries the ACP entry point of `agent`, when `shown` is its line (the one on the person's screen).
pub fn test(agent: &str, shown: &str) -> Result<Tested, String> {
    let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
    let (cmd, line, _) = crate::acp_host::entry_point(agent, dir.path())?;
    if line != shown.trim() {
        return Err(format!("the command changed since it was shown: {line}"));
    }
    test_with(agent, cmd, dir.path(), TEST)
}

fn test_with(agent: &str, cmd: Command, dir: &Path, wait: Duration) -> Result<Tested, String> {
    let dir = dir.canonicalize().map_err(|e| e.to_string())?;
    let client = Arc::new(Client::spawn(cmd, Arc::new(Closed))?);
    // the protocol's requests wait for ever: an agent that says nothing is stopped from here
    let (done, finished) = mpsc::channel::<()>();
    let watch = {
        let client = client.clone();
        std::thread::spawn(move || {
            let late = finished.recv_timeout(wait) == Err(mpsc::RecvTimeoutError::Timeout);
            client.kill();
            late
        })
    };
    let r = handshake(agent, &client, &dir);
    drop(done);
    let late = watch.join().unwrap_or(false);
    match r {
        Err(_) if late => Err(format!("it did not answer in {} s", wait.as_secs())),
        r => r,
    }
}

fn handshake(agent: &str, client: &Client, dir: &Path) -> Result<Tested, String> {
    let init = client.initialize()?;
    let said = |k: &str| {
        init["agentInfo"][k]
            .as_str()
            .map(|s| s.chars().take(80).collect::<String>())
    };
    let mut t = Tested {
        agent: agent.into(),
        name: said("title").or_else(|| said("name")),
        version: said("version"),
        signed_in: client.signed_in(&init),
        opened: false,
        message: None,
        methods: auth_methods(&init),
        options: vec![],
    };
    if t.signed_in == Some(false) {
        return Ok(t);
    }
    match client.open_session(dir, &[], crate::acp_host::session_meta(agent).as_ref()) {
        Ok((_, opened)) => {
            t.opened = true;
            t.options = config_options(&opened);
            Ok(t)
        }
        Err(e) => match e.strip_prefix(AUTH_REQUIRED_PREFIX) {
            Some(m) => {
                t.signed_in = Some(false);
                t.message = Some(m.chars().take(300).collect());
                Ok(t)
            }
            None => Err(e),
        },
    }
}

// ───── what the person chose ─────

/// The file of the person's choices (`<config>/acp-agents.json`): theirs, never a project's.
#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Store {
    /// agent → option → value
    options: BTreeMap<String, BTreeMap<String, String>>,
    /// C3: the agents the person added
    #[serde(skip_serializing_if = "Vec::is_empty")]
    own: Vec<Own>,
}

static STORE: OnceLock<PathBuf> = OnceLock::new();
/// one change of the file at a time
static WRITING: Mutex<()> = Mutex::new(());

/// Where the choices live (the app says it once, when it starts).
pub fn set_store(file: PathBuf) {
    let _ = STORE.set(file);
}

fn load(file: &Path) -> Result<Store, String> {
    match std::fs::read_to_string(file) {
        Ok(s) => serde_json::from_str(&s).map_err(|e| format!("{}: {e}", file.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Store::default()),
        Err(e) => Err(format!("{}: {e}", file.display())),
    }
}

fn save(file: &Path, s: &Store) -> Result<(), String> {
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let body = serde_json::to_string_pretty(s).map_err(|e| e.to_string())?;
    let tmp = file.with_extension("json.tmp");
    crate::grants::write_private(&tmp, &body)?;
    std::fs::rename(&tmp, file).map_err(|e| e.to_string())
}

/// What the person chose for `agent`; nothing when there is no file (or it cannot be read: the agent then runs
/// with its own defaults).
pub fn chosen(agent: &str) -> BTreeMap<String, String> {
    STORE
        .get()
        .and_then(|f| load(f).ok())
        .and_then(|mut s| s.options.remove(agent))
        .unwrap_or_default()
}

/// Keeps `options` for `agent` (empty: forget them).
pub fn choose(agent: &str, options: BTreeMap<String, String>) -> Result<(), String> {
    choose_in(
        STORE.get().ok_or("the app has no settings folder")?,
        agent,
        options,
    )
}

fn choose_in(file: &Path, agent: &str, options: BTreeMap<String, String>) -> Result<(), String> {
    let id = crate::agents::spec(agent)?.id;
    let short = |s: &String| !s.is_empty() && s.len() <= 200 && !s.chars().any(char::is_control);
    if options.len() > 20 || !options.iter().all(|(k, v)| short(k) && short(v)) {
        return Err("not an option of an agent".into());
    }
    let _one = WRITING.lock().unwrap_or_else(|e| e.into_inner());
    // a file that cannot be read is never replaced: it may hold choices this version does not know
    let mut s = load(file)?;
    if options.is_empty() {
        s.options.remove(id);
    } else {
        s.options.insert(id.into(), options);
    }
    save(file, &s)
}

// ───── the person's own agents (C3) ─────

/// An agent the person added: a program of theirs that speaks the Agent Client Protocol. It lives in the person's file,
/// never in a project's (a repository must not be able to add a program that dxtutor runs), and has no environment of
/// its own (it would be a place to leave keys in clear).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Own {
    pub id: String,
    pub label: String,
    /// a name looked up on the PATH, or an absolute path
    pub program: String,
    pub args: Vec<String>,
}

/// What adding an agent runs from then on: the exact line, to approve.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct OwnPlan {
    pub id: String,
    pub command: String,
    pub saved: bool,
}

const OWN_MAX: usize = 20;

/// Whether `id` has the form of an agent the person added.
pub fn is_own_id(id: &str) -> bool {
    id.strip_prefix(crate::agents::OWN_PREFIX).is_some_and(|s| {
        !s.is_empty()
            && s.len() <= 24
            && !s.starts_with('-')
            && !s.ends_with('-')
            && s.chars()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
    })
}

/// The agents the person added, as the catalogue describes its own. One that this version would not accept is left out:
/// the file may have been written by hand.
pub fn own_specs() -> Vec<&'static crate::agents::AgentSpec> {
    let Some(s) = STORE.get().and_then(|f| load(f).ok()) else {
        return vec![];
    };
    s.own
        .iter()
        .filter(|o| is_own_id(&o.id) && check_own(&o.label, &o.program, &o.args).is_ok())
        .take(OWN_MAX)
        .map(interned)
        .collect()
}

/// One `&'static` per distinct agent (the rest of the app holds the catalogue's by reference); it only grows when the
/// person adds another.
fn interned(o: &Own) -> &'static crate::agents::AgentSpec {
    static KNOWN: Mutex<Vec<(Own, &'static crate::agents::AgentSpec)>> = Mutex::new(Vec::new());
    let mut known = KNOWN.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((_, s)) = known.iter().find(|(k, _)| k == o) {
        return s;
    }
    let text = |s: &str| -> &'static str { Box::leak(s.to_string().into_boxed_str()) };
    let args: Vec<&'static str> = o.args.iter().map(|a| text(a)).collect();
    let program = text(&o.program);
    let s: &'static crate::agents::AgentSpec = Box::leak(Box::new(crate::agents::AgentSpec {
        id: text(&o.id),
        label: text(&o.label),
        program,
        install: crate::agents::NO_RECIPE,
        acp: Some(crate::agents::AcpSpec {
            program,
            args: Box::leak(args.into_boxed_slice()),
            install: crate::agents::NO_RECIPE,
        }),
        login: Some(&[]),
        signed_in: None,
    }));
    known.push((o.clone(), s));
    s
}

/// What the person may add. The line they approve is the program and the arguments joined by spaces, so none of them
/// may have one: what is read is then exactly what runs. No shell reads it.
fn check_own(label: &str, program: &str, args: &[String]) -> Result<(), String> {
    let plain = |s: &str| {
        !s.is_empty() && s.len() <= 300 && !s.chars().any(|c| c.is_whitespace() || c.is_control())
    };
    if label.trim() != label
        || label.is_empty()
        || label.chars().count() > 40
        || label.chars().any(char::is_control)
    {
        return Err("the name has 1 to 40 characters".into());
    }
    let absolute = Path::new(program).is_absolute();
    if !plain(program) || (!absolute && program.contains(['/', '\\'])) {
        return Err(
            "the program is a name on your PATH or an absolute path, without spaces".into(),
        );
    }
    if args.len() > 20 || !args.iter().all(|a| plain(a)) {
        return Err("up to 20 arguments, each without spaces".into());
    }
    let line = format!("{program} {}", args.join(" "));
    if tutor_agent::redact::Redactor::default().mask(&line) != line {
        return Err("an argument looks like a key: the agent keeps its own credentials".into());
    }
    Ok(())
}

/// `own-` and the letters and digits of `label`.
fn own_id(label: &str) -> Result<String, String> {
    let mut s = String::new();
    for c in label.to_lowercase().chars() {
        if c.is_ascii_alphanumeric() {
            s.push(c);
        } else if !s.is_empty() && !s.ends_with('-') {
            s.push('-');
        }
        if s.len() == 24 {
            break;
        }
    }
    let id = format!("{}{}", crate::agents::OWN_PREFIX, s.trim_end_matches('-'));
    if is_own_id(&id) {
        Ok(id)
    } else {
        Err("the name needs a letter from a to z or a digit".into())
    }
}

/// Adds an agent of the person. Without `approved`, only says the line it will run; with it, keeps the agent when that
/// is still the line.
pub fn own_save(
    label: &str,
    program: &str,
    args: Vec<String>,
    approved: Option<&str>,
) -> Result<OwnPlan, String> {
    let file = STORE.get().ok_or("the app has no settings folder")?;
    own_save_in(
        file,
        label,
        program,
        args,
        approved,
        &crate::agents::search_path(),
    )
}

fn own_save_in(
    file: &Path,
    label: &str,
    program: &str,
    args: Vec<String>,
    approved: Option<&str>,
    path: &str,
) -> Result<OwnPlan, String> {
    let (label, program) = (label.trim(), program.trim());
    check_own(label, program, &args)?;
    let id = own_id(label)?;
    let found = crate::agents::find_on(path, program)
        .ok_or_else(|| format!("{program} was not found, or is not a program"))?;
    let command = std::iter::once(found.display().to_string())
        .chain(args.iter().cloned())
        .collect::<Vec<_>>()
        .join(" ");
    let _one = WRITING.lock().unwrap_or_else(|e| e.into_inner());
    let mut s = load(file)?;
    if s.own.iter().any(|o| o.id == id) {
        return Err(format!("there is already an agent named {label}"));
    }
    if s.own.len() >= OWN_MAX {
        return Err(format!("up to {OWN_MAX} agents of your own"));
    }
    let Some(approved) = approved else {
        return Ok(OwnPlan {
            id,
            command,
            saved: false,
        });
    };
    if approved.trim() != command {
        return Err(format!(
            "the command changed since it was approved: {command}"
        ));
    }
    s.own.push(Own {
        id: id.clone(),
        label: label.into(),
        program: program.into(),
        args,
    });
    save(file, &s)?;
    Ok(OwnPlan {
        id,
        command,
        saved: true,
    })
}

/// Forgets an agent of the person and what they chose for it. The program stays where it is.
pub fn own_remove(id: &str) -> Result<(), String> {
    own_remove_in(STORE.get().ok_or("the app has no settings folder")?, id)
}

fn own_remove_in(file: &Path, id: &str) -> Result<(), String> {
    let _one = WRITING.lock().unwrap_or_else(|e| e.into_inner());
    let mut s = load(file)?;
    let before = s.own.len();
    s.own.retain(|o| o.id != id);
    if s.own.len() == before {
        return Err(format!("not an agent you added: {id:?}"));
    }
    s.options.remove(id);
    save(file, &s)
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn program(dir: &Path, name: &str, body: &str) {
        tutor_testkit::write_exec(&dir.join(name), &format!("#!/bin/sh\n{body}\n"));
    }

    fn env(bin: &Path) -> HashMap<String, String> {
        HashMap::from([
            ("PATH".into(), format!("{}:/usr/bin:/bin", bin.display())),
            ("HOME".into(), bin.display().to_string()),
        ])
    }

    #[test]
    fn an_installation_runs_only_the_catalogues_line_from_the_home_folder() {
        let d = tempfile::tempdir().unwrap();
        let line = "npm install -g @agentclientprotocol/codex-acp";
        // no npm: said, nothing runs
        let bare = HashMap::from([
            ("PATH".to_string(), "/nonexistent".to_string()),
            ("HOME".to_string(), d.path().display().to_string()),
        ]);
        assert!(installer("codex-cli", "acp", line, &bare)
            .unwrap_err()
            .contains("npm is needed"));
        program(d.path(), "npm", "exit 0");
        let e = env(d.path());
        let i = installer("codex-cli", "acp", line, &e).unwrap();
        assert_eq!(i.args, ["-c", &format!("set -o pipefail; {line}")]);
        assert_eq!(i.dir, d.path());
        // another line, another part, an agent that is not in the catalogue, one without ACP
        for bad in ["npm install -g evil", &format!("{line}; rm -rf ~"), ""] {
            assert!(installer("codex-cli", "acp", bad, &e)
                .unwrap_err()
                .contains("changed since it was approved"));
        }
        assert!(installer("codex-cli", "other", line, &e).is_err());
        assert!(installer("sh", "cli", line, &e).is_err());
        assert!(installer("aider", "acp", line, &e).is_err());
    }

    #[test]
    fn a_program_says_its_version_and_the_sign_in_by_its_exit_code_alone() {
        let d = tempfile::tempdir().unwrap();
        let e = env(d.path());
        let wait = Duration::from_secs(10);
        // not installed
        let c = check_in("claude-code", &e, wait).unwrap();
        assert_eq!((c.version, c.signed_in), (None, None));
        let claude = |code: u8| {
            program(
                d.path(),
                "claude",
                &format!("[ \"$1\" = --version ] && echo '2.1.355 (Claude Code)' && exit 0\n[ \"$1 $2\" = 'auth status' ] && echo someone@example.com && exit {code}\nexit 9"),
            )
        };
        for (code, said) in [(0, Some(true)), (1, Some(false)), (2, None)] {
            claude(code);
            let c = check_in("claude-code", &e, wait).unwrap();
            assert_eq!(c.version.as_deref(), Some("2.1.355"));
            assert_eq!(c.signed_in, said);
            // what it printed about the account goes nowhere
            assert!(!serde_json::to_string(&c).unwrap().contains("someone"));
        }
        // the Gemini CLI documents no such command: not asked, not guessed
        program(
            d.path(),
            "gemini",
            "[ \"$1\" = --version ] && echo 0.74.1 && exit 0\ntouch asked",
        );
        let c = check_in("gemini-cli", &e, wait).unwrap();
        assert_eq!((c.version.as_deref(), c.signed_in), (Some("0.74.1"), None));
        // one that never answers does not hold the screen
        program(d.path(), "codex", "exec sleep 30");
        let t = Instant::now();
        let c = check_in("codex-cli", &e, Duration::from_millis(300)).unwrap();
        assert_eq!((c.version, c.signed_in), (None, None));
        assert!(t.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn a_version_is_read_from_what_each_program_prints() {
        for (out, v) in [
            ("codex-cli 0.179.0\n", Some("0.179.0")),
            ("v1.2.3", Some("1.2.3")),
            ("GitHub Copilot CLI 1.0.129.", Some("1.0.129")),
            ("no version here 7", None),
            ("", None),
        ] {
            assert_eq!(version_of(out).as_deref(), v, "{out:?}");
        }
    }

    /// An agent that logs each method it gets. `argv[1]`: `ready`, `status-out`, `refuses`, `silent`.
    const AGENT: &str = r#"
import json, os, sys, time
how, log = sys.argv[1], sys.argv[2]
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
for line in sys.stdin:
    m = json.loads(line)
    with open(log, "a") as f: f.write(m["method"] + "\n")
    if how == "silent": time.sleep(60)
    r = {"jsonrpc": "2.0", "id": m.get("id")}
    if m["method"] == "initialize":
        caps = {"auth": {"status": {}}} if how in ("ready", "status-out") else {}
        send({**r, "result": {"protocolVersion": 1, "agentInfo": {"name": "fake", "title": "Fake", "version": "3.1"}, "agentCapabilities": caps, "authMethods": [{"id": "x", "name": "Sign in"}]}})
    elif m["method"] == "auth/status":
        send({**r, "result": {"state": "authenticated" if how == "ready" else "unauthenticated", "accounts": [{"label": "someone@example.com"}]}})
    elif m["method"] == "session/new" and how == "refuses":
        send({**r, "error": {"code": -32000, "message": "Authentication required"}})
    elif m["method"] == "session/new":
        send({**r, "result": {"sessionId": "s", "configOptions": [
            {"id": "mode", "name": "Mode", "category": "mode", "type": "select", "currentValue": "agent", "options": [{"value": "agent", "name": "Auto"}, {"value": "read-only", "name": "Ask"}]},
            {"id": "model", "name": "Model", "category": "model", "type": "select", "currentValue": "a", "options": [{"value": "a", "name": "A"}, {"value": "b", "name": "B"}]}]}})
    else:
        send({**r, "result": {}})
"#;

    fn tried(how: &str, wait: Duration) -> (Result<Tested, String>, Vec<String>) {
        let d = tempfile::tempdir().unwrap();
        let log = d.path().join("log");
        let mut c = Command::new("python3");
        c.args(["-I", "-c", AGENT, how]).arg(&log);
        let r = test_with("gemini-cli", c, d.path(), wait);
        let seen = std::fs::read_to_string(&log).unwrap_or_default();
        (r, seen.lines().map(str::to_string).collect())
    }

    #[test]
    fn a_test_opens_an_empty_session_and_never_sends_a_prompt() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        let wait = Duration::from_secs(30);
        let (r, seen) = tried("ready", wait);
        let t = r.unwrap();
        assert!(t.opened);
        assert_eq!(t.signed_in, Some(true));
        assert_eq!(
            (t.name.as_deref(), t.version.as_deref()),
            (Some("Fake"), Some("3.1"))
        );
        // the model may be chosen; the mode may not
        assert_eq!(t.options.len(), 1);
        assert_eq!(t.options[0].id, "model");
        assert!(!serde_json::to_string(&t).unwrap().contains("someone"));
        // its only modes option was put in the one that asks; no prompt, no sign-in by dxtutor
        assert_eq!(
            seen,
            [
                "initialize",
                "auth/status",
                "session/new",
                "session/set_config_option"
            ]
        );

        // signed out, said by the protocol: no session is even tried
        let (r, seen) = tried("status-out", wait);
        let t = r.unwrap();
        assert_eq!((t.signed_in, t.opened), (Some(false), false));
        assert_eq!(seen, ["initialize", "auth/status"]);

        // signed out, said by the refusal of the session
        let t = tried("refuses", wait).0.unwrap();
        assert_eq!((t.signed_in, t.opened), (Some(false), false));
        assert_eq!(t.message.as_deref(), Some("Authentication required"));
        assert_eq!(t.methods[0].name, "Sign in");

        // one that never answers is stopped, and said
        let e = tried("silent", Duration::from_secs(1)).0.unwrap_err();
        assert!(e.contains("did not answer"), "{e}");
    }

    #[test]
    fn the_choices_are_the_persons_file_and_an_unreadable_one_is_kept() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("cfg").join("acp-agents.json");
        let one = |k: &str, v: &str| BTreeMap::from([(k.to_string(), v.to_string())]);
        choose_in(&f, "codex-cli", one("model", "b")).unwrap();
        choose_in(&f, "claude-code", one("model", "opus")).unwrap();
        assert_eq!(load(&f).unwrap().options["codex-cli"], one("model", "b"));
        assert_eq!(
            std::fs::metadata(&f).unwrap().permissions().mode() & 0o777,
            0o600
        );
        choose_in(&f, "codex-cli", BTreeMap::new()).unwrap();
        assert!(!load(&f).unwrap().options.contains_key("codex-cli"));
        assert!(choose_in(&f, "nope", one("model", "b")).is_err());
        assert!(choose_in(&f, "codex-cli", one("model", "a\nb")).is_err());
        std::fs::write(&f, "{ not json").unwrap();
        assert!(choose_in(&f, "codex-cli", one("model", "b")).is_err());
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "{ not json");
    }

    fn strs(a: &[&str]) -> Vec<String> {
        a.iter().map(|x| x.to_string()).collect()
    }

    #[test]
    fn an_agent_of_the_person_is_kept_only_with_the_line_they_approved() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("acp-agents.json");
        program(d.path(), "my-acp", "exit 0");
        let path = d.path().display().to_string();
        let save = |label: &str, program: &str, args: &[&str], ok: Option<&str>| {
            own_save_in(&f, label, program, strs(args), ok, &path)
        };
        let line = format!("{path}/my-acp serve --acp");
        // asking for the line keeps nothing
        let p = save(" My Agent ", "my-acp", &["serve", "--acp"], None).unwrap();
        assert_eq!(
            (p.id.as_str(), &p.command, p.saved),
            ("own-my-agent", &line, false)
        );
        assert!(!f.exists());
        // another line than the one it would run
        for bad in ["my-acp serve --acp", &format!("{line} --yolo"), ""] {
            assert!(save("My Agent", "my-acp", &["serve", "--acp"], Some(bad))
                .unwrap_err()
                .contains("changed since it was approved"));
        }
        assert!(!f.exists());
        assert!(
            save("My Agent", "my-acp", &["serve", "--acp"], Some(&line))
                .unwrap()
                .saved
        );
        assert_eq!(
            std::fs::metadata(&f).unwrap().permissions().mode() & 0o777,
            0o600
        );
        // the same name again never replaces what was approved
        assert!(save("my agent", "my-acp", &[], None)
            .unwrap_err()
            .contains("already"));
        let s = load(&f).unwrap();
        let spec = interned(&s.own[0]);
        assert_eq!(
            (spec.id, spec.program, spec.label),
            ("own-my-agent", "my-acp", "My Agent")
        );
        assert_eq!(spec.acp.unwrap().args, ["serve", "--acp"]);
        assert!(std::ptr::eq(spec, interned(&s.own[0])));
        // removing it forgets its choices; one that is not theirs is not removed
        let mut with = s.clone();
        with.options.insert(
            "own-my-agent".into(),
            BTreeMap::from([("model".into(), "x".into())]),
        );
        super::save(&f, &with).unwrap();
        assert!(own_remove_in(&f, "claude-code").is_err());
        own_remove_in(&f, "own-my-agent").unwrap();
        assert_eq!(load(&f).unwrap(), Store::default());
    }

    #[test]
    fn what_is_read_is_what_runs_and_no_key_is_kept() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("acp-agents.json");
        program(d.path(), "my-acp", "exit 0");
        std::fs::write(d.path().join("text"), "not a program").unwrap();
        let path = d.path().display().to_string();
        let save = |label: &str, program: &str, args: &[&str]| {
            own_save_in(&f, label, program, strs(args), None, &path)
        };
        assert!(save("ok", &format!("{path}/my-acp"), &[]).is_ok());
        for (label, program, args) in [
            ("", "my-acp", &[][..]),
            ("a\nb", "my-acp", &[]),
            ("ação ".repeat(20).as_str(), "my-acp", &[]),
            ("«»", "my-acp", &[]),
            ("x", "", &[]),
            ("x", "./my-acp", &[]),
            ("x", "../my-acp", &[]),
            ("x", "my-acp --flag", &[]),
            ("x", "text", &[]),
            ("x", "nope", &[]),
            ("x", "my-acp", &["a b"]),
            ("x", "my-acp", &[""]),
            ("x", "my-acp", &["a\u{a0}b"]),
            (
                "x",
                "my-acp",
                &["--key=sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"],
            ),
        ] {
            assert!(
                save(label, program, args).is_err(),
                "{label:?} {program:?} {args:?}"
            );
        }
        for (id, ok) in [
            ("own-a", true),
            ("own-", false),
            ("own-A", false),
            ("own-a/b", false),
            ("claude-code", false),
        ] {
            assert_eq!(is_own_id(id), ok, "{id}");
        }
    }
}
