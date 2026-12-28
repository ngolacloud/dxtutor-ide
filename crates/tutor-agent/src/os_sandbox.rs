//! H1 (docs/v2/AUDIT-harness.md): the operating-system sandbox for what the agent RUNS — `bash`,
//! `run_tests`/`lint` and the project's hooks — with bubblewrap on Linux.
//!
//! Inside it:
//! - the whole disk is read-only; the project folder, a private `/tmp`, the git folders of a worktree and
//!   the toolchains' caches (`~/.cache`, `~/.cargo/registry`, `~/go/pkg`, `~/.npm`…) are writable;
//! - `.git/hooks`, `.git/config` and `.dxtutor/` stay read-only inside the project (`.dxtutor/memory/` is
//!   the agent's): a command cannot plant a hook or loosen the project's own rules;
//! - credentials are hidden (`~/.ssh`, `~/.aws`, `~/.kube`, `~/.config/gh`, the IDE's `keys.json`, the
//!   session bus of the keychain, `.netrc`, `.git-credentials`…) and environment variables that look like
//!   credentials are removed;
//! - **the network is off** (`--unshare-net`: loopback only) unless the project turns it on;
//! - its own PID namespace, killed with the IDE.
//!
//! What the project's `.dxtutor/sandbox.json` may change: it can always TIGHTEN; turning the sandbox
//! off, the network on or a folder outside the project writable counts only once the person trusts the
//! file (as hooks and MCP servers). Without a sandbox (Windows, a Linux kernel without user namespaces,
//! a macOS process that is itself already sandboxed) commands run as before and the session says so:
//! never a silent «sandboxed».
//!
//! On macOS the same rules run under Seatbelt (`sandbox-exec -p <profile>`, [`Backend::Seatbelt`]), with
//! what it cannot do the same way:
//! - writes outside the allowed folders, hidden credentials and the network are DENIED (`Operation not
//!   permitted`) rather than mounted away: a hidden `~/.ssh` cannot be listed, not just empty;
//! - there is no private `/tmp`: `/private/tmp` and the user's own temporary folders
//!   (`/private/var/folders/…`, `TMPDIR` and the compilers' cache) are writable, as they are the person's;
//! - the keychain is closed (its files and the `securityd` services);
//! - «network off» still lets a command reach this machine's loopback (a test's own server works, so does
//!   any other local service): there is no network namespace. DNS and every other address are denied;
//! - no PID namespace: what a command leaves running is not killed with the IDE.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

use serde::Deserialize;

/// The project's sandbox settings.
pub const CONFIG_FILE: &str = ".dxtutor/sandbox.json";

#[derive(Debug, Clone, Default, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct SandboxConfig {
    /// `false` turns the sandbox off (needs trust).
    #[serde(default)]
    pub enabled: Option<bool>,
    /// `"off"` (default), `"allowlist"` (only `allowDomains`, through the IDE's proxy) or `"on"`. Anything
    /// but `"off"` needs trust.
    #[serde(default)]
    pub network: Option<String>,
    /// H1b: the domains `"allowlist"` lets through (`example.com`, `*.example.com`; ports 80 and 443).
    #[serde(default, rename = "allowDomains")]
    pub allow_domains: Vec<String>,
    /// More writable folders: inside the project they are fine; outside it they need trust.
    #[serde(default)]
    pub writable: Vec<String>,
}

impl SandboxConfig {
    pub fn load(root: &Path) -> Result<Option<SandboxConfig>, String> {
        let p = root.join(CONFIG_FILE);
        match std::fs::read_to_string(&p) {
            Err(_) => Ok(None),
            Ok(t) => serde_json::from_str(&t)
                .map(Some)
                .map_err(|e| format!("{CONFIG_FILE}: {e}")),
        }
    }

    /// Does it loosen anything (so it counts only when trusted)?
    pub fn loosens(&self, root: &Path) -> bool {
        self.enabled == Some(false)
            || self.network.as_deref() == Some("on")
            || (self.network.as_deref() == Some("allowlist") && !self.allow_domains.is_empty())
            || self
                .writable
                .iter()
                .any(|w| !root.join(w).starts_with(root) || w.contains(".."))
    }
}

/// H1b: the network allowlist inside the sandbox — the proxy's socket folder (mounted inside), the command
/// that starts the bridge (the IDE's own binary), and what the proxy refused.
#[derive(Debug, Clone)]
pub struct NetBridge {
    pub dir: PathBuf,
    pub bridge: Vec<OsString>,
    pub denied: std::sync::Arc<std::sync::Mutex<Vec<String>>>,
}

/// How the rules are enforced on this machine.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Backend {
    /// bubblewrap on Linux: mounts and namespaces.
    Bubblewrap,
    /// Seatbelt on macOS (`sandbox-exec`): a profile that denies.
    Seatbelt,
}

impl Backend {
    /// The backend that `program` (what [`available`] found) runs.
    pub fn of(program: &Path) -> Backend {
        if program.file_name().is_some_and(|n| n == "sandbox-exec") {
            Backend::Seatbelt
        } else {
            Backend::Bubblewrap
        }
    }
}

/// The sandbox of one project.
#[derive(Debug, Clone)]
pub struct OsSandbox {
    /// `bwrap` or `sandbox-exec`.
    pub program: PathBuf,
    pub backend: Backend,
    pub root: PathBuf,
    pub writable: Vec<PathBuf>,
    /// Read-only inside the writable ones (`.git/hooks`, `.git/config`, `.dxtutor`).
    pub readonly: Vec<PathBuf>,
    /// Writable again inside a read-only one (`.dxtutor/memory`).
    pub rewritable: Vec<PathBuf>,
    pub hidden_dirs: Vec<PathBuf>,
    pub hidden_files: Vec<PathBuf>,
    pub network: bool,
    /// H1b: the allowlist (the network stays off; only the proxy reaches out).
    pub net: Option<NetBridge>,
}

/// Folders under HOME that hold credentials.
const HIDDEN_DIRS: &[&str] = &[
    ".ssh",
    ".gnupg",
    ".aws",
    ".azure",
    ".config/gcloud",
    ".kube",
    ".docker",
    ".config/gh",
    ".password-store",
    ".local/share/keyrings",
    ".config/dxtutor",
    ".config/ao.ngolacloud.dxtutor-ide",
    ".terraform.d",
    ".config/hub",
    ".config/op",
    // macOS: the keychain's files and the IDE's own folder (`keys.json`, the grants)
    "Library/Keychains",
    "Library/Application Support/ao.ngolacloud.dxtutor-ide",
];
/// Files under HOME that hold credentials.
const HIDDEN_FILES: &[&str] = &[
    ".netrc",
    ".git-credentials",
    ".vault-token",
    ".npmrc",
    ".pypirc",
    ".cargo/credentials.toml",
    ".cargo/credentials",
    ".pgpass",
    ".my.cnf",
];
/// Toolchain caches under HOME (writable, when they exist).
const CACHES: &[&str] = &[
    ".cache",
    ".cargo/registry",
    ".cargo/git",
    "go/pkg",
    ".npm",
    ".local/share/pnpm",
    ".gradle",
    ".m2/repository",
    ".nuget/packages",
    ".bun/install/cache",
    ".deno",
    // macOS
    "Library/Caches",
];

/// Seatbelt: the `securityd` services behind the keychain (TLS keeps working without them).
const KEYCHAIN_SERVICES: &[&str] = &[
    "com.apple.SecurityServer",
    "com.apple.securityd.xpc",
    "com.apple.security.agent",
    "com.apple.secd",
    "com.apple.security.keychain-db",
];

/// An environment variable whose name says it carries a credential.
pub fn credential_var(name: &str) -> bool {
    let n = name.to_ascii_uppercase();
    [
        "TOKEN",
        "SECRET",
        "PASSWORD",
        "PASSWD",
        "API_KEY",
        "APIKEY",
        "ACCESS_KEY",
        "PRIVATE_KEY",
        "CREDENTIAL",
    ]
    .iter()
    .any(|w| n.contains(w))
        || n.starts_with("AWS_")
        || n == "DBUS_SESSION_BUS_ADDRESS"
        || n == "SSH_AUTH_SOCK"
        || n == "GPG_AGENT_INFO"
}

fn git_dirs(root: &Path) -> Vec<PathBuf> {
    let out = Command::new("git")
        .arg("-C")
        .arg(root)
        .args([
            "rev-parse",
            "--path-format=absolute",
            "--git-dir",
            "--git-common-dir",
        ])
        .output();
    match out {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout)
            .lines()
            .map(|l| PathBuf::from(l.trim()))
            .filter(|p| p.is_absolute())
            .collect(),
        _ => vec![],
    }
}

impl OsSandbox {
    /// The sandbox of `root`: `program` what [`available`] found (it picks the [`Backend`]), `home` for
    /// the credentials and caches, `runtime` the session's runtime folder (`XDG_RUNTIME_DIR`, the
    /// keychain's bus), `cfg` the project's settings as they count (the loosening ones only when trusted
    /// — the caller decides).
    pub fn for_project(
        program: &Path,
        root: &Path,
        home: Option<&Path>,
        runtime: Option<&Path>,
        cfg: &SandboxConfig,
    ) -> OsSandbox {
        let backend = Backend::of(program);
        let root = std::fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
        let exists = |p: &PathBuf| p.exists();
        // never hide (or re-bind) something that contains the project
        let outside = |p: &PathBuf| !root.starts_with(p);
        let mut writable = vec![];
        let mut readonly = vec![
            root.join(".dxtutor"),
            root.join(".git/hooks"),
            root.join(".git/config"),
        ];
        // the rules of the workspace's projects too: a review reads them
        for p in crate::workspace::detect(&root)
            .projects
            .iter()
            .filter(|p| p.path != ".")
        {
            readonly.push(root.join(&p.path).join(".dxtutor"));
        }
        for g in git_dirs(&root) {
            if !g.starts_with(&root) {
                readonly.push(g.join("hooks"));
                readonly.push(g.join("config"));
                writable.push(g);
            }
        }
        if let Some(h) = home {
            writable.extend(CACHES.iter().map(|c| h.join(c)));
        }
        for w in &cfg.writable {
            let p = if Path::new(w).is_absolute() {
                PathBuf::from(w)
            } else {
                root.join(w)
            };
            writable.push(p);
        }
        if backend == Backend::Seatbelt {
            // no private /tmp on macOS: the shared one and the user's own temporary folders
            // (`/private/var/folders/xx/…/{T,C}`: TMPDIR and the compilers' module cache)
            writable.push(PathBuf::from("/private/tmp"));
            if let Ok(t) = std::fs::canonicalize(std::env::temp_dir()) {
                let user = match t.parent() {
                    Some(p) if t.starts_with("/private/var/folders") && t.ends_with("T") => {
                        p.to_path_buf()
                    }
                    _ => t,
                };
                writable.push(user);
            }
        }
        writable.retain(|p| exists(p) && p != &root);
        writable.sort();
        writable.dedup();
        readonly.retain(exists);
        let rewritable: Vec<PathBuf> = vec![root.join(".dxtutor/memory")]
            .into_iter()
            .filter(exists)
            .collect();
        let (mut hidden_dirs, mut hidden_files) = (vec![], vec![]);
        if let Some(h) = home {
            hidden_dirs.extend(
                HIDDEN_DIRS
                    .iter()
                    .map(|d| h.join(d))
                    .filter(|p| p.is_dir() && outside(p)),
            );
            hidden_files.extend(
                HIDDEN_FILES
                    .iter()
                    .map(|f| h.join(f))
                    .filter(|p| p.is_file()),
            );
        }
        if let Some(r) = runtime.filter(|r| r.is_dir()).map(Path::to_path_buf) {
            if outside(&r) {
                hidden_dirs.push(r);
            }
        }
        OsSandbox {
            program: program.to_path_buf(),
            backend,
            root,
            writable,
            readonly,
            rewritable,
            hidden_dirs,
            hidden_files,
            network: cfg.network.as_deref() == Some("on"),
            net: None,
        }
    }

    /// ADR-0013 S6.2b: the sandbox to COMPILE a candidate nobody approved yet (its `build.rs` and macros run), in the
    /// folder `dir` of the checkout `tree`. Stricter than a session's: only `scratch` is writable — not the checkout,
    /// not the git folders, not the toolchains' caches —, the network is off and no setting of the project counts. The
    /// checkout lives in the IDE's own data folder, which [`Self::for_project`] would then leave readable: everything
    /// else in it stays hidden.
    pub fn for_candidate(
        program: &Path,
        tree: &Path,
        dir: &Path,
        scratch: &Path,
        home: Option<&Path>,
        runtime: Option<&Path>,
    ) -> OsSandbox {
        let mut sb = Self::for_project(program, dir, home, runtime, &SandboxConfig::default());
        let tree = std::fs::canonicalize(tree).unwrap_or_else(|_| tree.to_path_buf());
        sb.writable = vec![scratch.to_path_buf()];
        sb.rewritable = vec![];
        for d in home
            .into_iter()
            .flat_map(|h| HIDDEN_DIRS.iter().map(move |d| h.join(d)))
            .filter_map(|d| std::fs::canonicalize(d).ok())
            .filter(|d| tree.starts_with(d))
        {
            // from the hidden folder down to the checkout, all that does not lead to it
            for level in tree.ancestors().skip(1).take_while(|a| a.starts_with(&d)) {
                for e in std::fs::read_dir(level).into_iter().flatten().flatten() {
                    let p = e.path();
                    if tree.starts_with(&p) {
                        continue;
                    }
                    if p.is_dir() {
                        sb.hidden_dirs.push(p);
                    } else if p.is_file() {
                        sb.hidden_files.push(p);
                    }
                }
            }
        }
        sb.readonly = vec![tree];
        sb
    }

    /// H1b: the network through the allowlist proxy (and nothing else).
    pub fn with_net(mut self, net: NetBridge) -> Self {
        self.network = false;
        self.net = Some(net);
        self
    }

    /// The `host:port`s the allowlist refused since the last call.
    pub fn take_denied(&self) -> Vec<String> {
        self.net
            .as_ref()
            .and_then(|n| n.denied.lock().ok().map(|mut d| std::mem::take(&mut *d)))
            .unwrap_or_default()
    }

    /// The bubblewrap arguments, before the command (the order matters: a later mount covers an
    /// earlier one).
    pub fn args(&self) -> Vec<OsString> {
        let mut a: Vec<OsString> = vec![];
        let mut push = |flag: &str, p: &[&Path]| {
            a.push(flag.into());
            for x in p {
                a.push(x.as_os_str().to_os_string());
            }
        };
        push("--die-with-parent", &[]);
        push("--unshare-pid", &[]);
        push("--ro-bind", &[Path::new("/"), Path::new("/")]);
        push("--dev", &[Path::new("/dev")]);
        push("--proc", &[Path::new("/proc")]);
        push("--tmpfs", &[Path::new("/tmp")]);
        if let Some(n) = &self.net {
            push("--bind", &[&n.dir, Path::new(crate::net_proxy::INSIDE_DIR)]);
            // the bridge's own binary, when it lives under /tmp (an AppImage), stays visible
            if let Some(dir) = n
                .bridge
                .first()
                .map(Path::new)
                .and_then(Path::parent)
                .filter(|d| d.starts_with("/tmp"))
            {
                push("--ro-bind", &[dir, dir]);
            }
        }
        push("--bind", &[&self.root, &self.root]);
        for w in &self.writable {
            push("--bind", &[w, w]);
        }
        for r in &self.readonly {
            push("--ro-bind", &[r, r]);
        }
        for r in &self.rewritable {
            push("--bind", &[r, r]);
        }
        for d in &self.hidden_dirs {
            push("--tmpfs", &[d]);
        }
        for f in &self.hidden_files {
            push("--ro-bind", &[Path::new("/dev/null"), f]);
        }
        if !self.network {
            push("--unshare-net", &[]);
        }
        push("--chdir", &[&self.root]);
        a
    }

    /// The Seatbelt profile (SBPL) of the same rules. Later rules win, so the order is: everything
    /// allowed, then writes denied, the writable folders, the read-only ones inside them, the
    /// re-writable ones, the hidden credentials, the keychain and, last, the network.
    pub fn seatbelt_profile(&self) -> String {
        let mut p = String::from("(version 1)\n(allow default)\n(deny file-write*)\n");
        let paths = |rule: &str, kind: &str, list: &[&Path]| -> String {
            if list.is_empty() {
                return String::new();
            }
            let mut s = format!("({rule}");
            for x in list {
                s.push_str(&format!(" ({kind} {})", sbpl_str(&real(x))));
            }
            s.push_str(")\n");
            s
        };
        let mut writable: Vec<&Path> = vec![&self.root];
        writable.extend(self.writable.iter().map(PathBuf::as_path));
        p.push_str(&paths("allow file-write*", "subpath", &writable));
        p.push_str(
            "(allow file-write* (literal \"/dev/null\") (literal \"/dev/zero\") (literal \"/dev/dtracehelper\") \
             (regex #\"^/dev/tty\") (regex #\"^/dev/fd/\") (regex #\"^/dev/ptmx$\"))\n",
        );
        let ro: Vec<&Path> = self.readonly.iter().map(PathBuf::as_path).collect();
        p.push_str(&paths("deny file-write*", "subpath", &ro));
        let rw: Vec<&Path> = self.rewritable.iter().map(PathBuf::as_path).collect();
        p.push_str(&paths("allow file-write*", "subpath", &rw));
        let dirs: Vec<&Path> = self.hidden_dirs.iter().map(PathBuf::as_path).collect();
        p.push_str(&paths("deny file-read* file-write*", "subpath", &dirs));
        let files: Vec<&Path> = self.hidden_files.iter().map(PathBuf::as_path).collect();
        p.push_str(&paths("deny file-read* file-write*", "literal", &files));
        p.push_str("(deny mach-lookup");
        for s in KEYCHAIN_SERVICES {
            p.push_str(&format!(" (global-name {})", sbpl_str(s)));
        }
        p.push_str(")\n");
        if !self.network {
            // loopback only (no namespace: it is this machine's loopback); DNS goes through a Unix
            // socket (mDNSResponder), so it is denied too
            p.push_str(
                "(deny network-outbound)\n(allow network-outbound (remote ip \"localhost:*\"))\n",
            );
            if let Some(n) = &self.net {
                // the bridge reaches the proxy's socket, and nothing may replace it
                let sock = Path::new(&real(&n.dir)).join(crate::net_proxy::SOCKET_NAME);
                p.push_str(&format!(
                    "(allow network-outbound (remote unix-socket (path-literal {})))\n",
                    sbpl_str(&sock.to_string_lossy())
                ));
                p.push_str(&paths("deny file-write*", "subpath", &[&n.dir]));
            }
        }
        p
    }

    /// `cmd`, run inside the sandbox (its program, arguments, environment and folder kept; credential
    /// variables removed).
    pub fn wrap(&self, cmd: &Command) -> Command {
        use crate::net_proxy::{BRIDGE_PORT, INSIDE_DIR, SOCKET_NAME};
        let mut w = Command::new(&self.program);
        // inside bubblewrap the bridge has its own network (a fixed port) and sees the socket's folder
        // where it is mounted; under Seatbelt it shares this machine's loopback and the real folder
        let (port, sock) = match (self.backend, &self.net) {
            (Backend::Bubblewrap, _) | (_, None) => {
                (BRIDGE_PORT, Path::new(INSIDE_DIR).join(SOCKET_NAME))
            }
            (Backend::Seatbelt, Some(n)) => (free_port(), n.dir.join(SOCKET_NAME)),
        };
        match self.backend {
            Backend::Bubblewrap => {
                w.args(self.args());
                w.arg("--");
            }
            Backend::Seatbelt => {
                w.arg("-p").arg(self.seatbelt_profile());
            }
        }
        match &self.net {
            Some(n) => {
                use crate::net_proxy::{BridgeSpec, BRIDGE_ENV};
                let (prog, args) = n.bridge.split_first().expect("a bridge command");
                w.arg(prog).args(args);
                let mut argv = vec![cmd.get_program().to_string_lossy().into_owned()];
                argv.extend(cmd.get_args().map(|a| a.to_string_lossy().into_owned()));
                let spec = BridgeSpec { port, sock, argv };
                w.env(BRIDGE_ENV, serde_json::to_string(&spec).unwrap_or_default());
                let proxy = format!("http://127.0.0.1:{port}");
                for k in [
                    "HTTP_PROXY",
                    "HTTPS_PROXY",
                    "http_proxy",
                    "https_proxy",
                    "ALL_PROXY",
                    "all_proxy",
                ] {
                    w.env(k, &proxy);
                }
                for k in ["NO_PROXY", "no_proxy"] {
                    w.env(k, "localhost,127.0.0.1,::1");
                }
            }
            None => {
                w.arg(cmd.get_program()).args(cmd.get_args());
            }
        }
        for (k, _) in std::env::vars_os() {
            if credential_var(&k.to_string_lossy()) {
                w.env_remove(&k);
            }
        }
        for (k, v) in cmd.get_envs() {
            match v {
                Some(v) if !credential_var(&k.to_string_lossy()) => {
                    w.env(k, v);
                }
                _ => {
                    w.env_remove(k);
                }
            }
        }
        if let Some(d) = cmd.get_current_dir() {
            w.current_dir(d);
        }
        w
    }
}

/// The path as Seatbelt matches it (links resolved: `/var` is `/private/var`); as given when it does
/// not exist.
fn real(p: &Path) -> String {
    std::fs::canonicalize(p)
        .unwrap_or_else(|_| p.to_path_buf())
        .to_string_lossy()
        .into_owned()
}

/// A string literal of SBPL.
fn sbpl_str(s: &str) -> String {
    format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""))
}

/// A loopback port free right now (Seatbelt's bridge shares this machine's loopback).
fn free_port() -> u16 {
    std::net::TcpListener::bind(("127.0.0.1", 0))
        .and_then(|l| l.local_addr())
        .map(|a| a.port())
        .unwrap_or(crate::net_proxy::BRIDGE_PORT)
}

/// The sandbox program of this machine (`bwrap` on Linux, `sandbox-exec` on macOS), if it works here
/// (checked once): `Err` says why not.
pub fn available() -> Result<PathBuf, String> {
    static CACHE: OnceLock<Result<PathBuf, String>> = OnceLock::new();
    CACHE.get_or_init(probe).clone()
}

fn probe() -> Result<PathBuf, String> {
    if cfg!(target_os = "macos") {
        return probe_seatbelt();
    }
    if !cfg!(target_os = "linux") {
        return Err(
            "the sandbox uses bubblewrap (Linux) or Seatbelt (macOS); none on this system".into(),
        );
    }
    let bwrap = ["/usr/bin/bwrap", "/usr/local/bin/bwrap", "/bin/bwrap"]
        .iter()
        .map(PathBuf::from)
        .find(|p| p.is_file())
        .ok_or("bubblewrap (bwrap) is not installed — e.g. `sudo apt install bubblewrap`")?;
    let out = Command::new(&bwrap)
        .args([
            "--die-with-parent",
            "--unshare-pid",
            "--ro-bind",
            "/",
            "/",
            "--dev",
            "/dev",
            "--proc",
            "/proc",
            "--unshare-net",
            "true",
        ])
        .output()
        .map_err(|e| format!("bwrap could not start: {e}"))?;
    if out.status.success() {
        Ok(bwrap)
    } else {
        Err(format!(
            "bwrap does not work here (user namespaces?): {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ))
    }
}

fn probe_seatbelt() -> Result<PathBuf, String> {
    let exe = PathBuf::from("/usr/bin/sandbox-exec");
    if !exe.is_file() {
        return Err("sandbox-exec (Seatbelt) is not on this Mac".into());
    }
    // the profile it will run, in miniature: fails when this process is itself sandboxed (Seatbelt
    // does not nest) or the system refuses profiles
    let out = Command::new(&exe)
        .args([
            "-p",
            "(version 1)(allow default)(deny network-outbound)(deny file-write*)",
            "/usr/bin/true",
        ])
        .output()
        .map_err(|e| format!("sandbox-exec could not start: {e}"))?;
    if out.status.success() {
        Ok(exe)
    } else {
        Err(format!(
            "sandbox-exec does not work here (is the IDE itself sandboxed?): {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ))
    }
}

/// When a command failed because of the sandbox, what to tell the model.
pub fn hint(output: &str) -> Option<&'static str> {
    let o = output.to_ascii_lowercase();
    let net = [
        "network is unreachable",
        "could not resolve host",
        "temporary failure in name resolution",
        "name or service not known",
        "failed to lookup address",
        "getaddrinfo",
        "enotfound",
        "eai_again",
        "dial tcp",
        "connection refused",
    ];
    if net.iter().any(|n| o.contains(n)) {
        return Some(
            "[sandbox] the network is off for commands in this project. Work offline (vendored or cached \
             dependencies), ask the human to turn the network on in .dxtutor/sandbox.json, or run this one \
             command with `unsandboxed: true` — the human approves it.",
        );
    }
    if o.contains("read-only file system") {
        return Some(
            "[sandbox] only the project folder (outside .git/hooks, .git/config and .dxtutor), /tmp and the \
             toolchain caches are writable. Write inside the project, or run this one command with \
             `unsandboxed: true` — the human approves it.",
        );
    }
    // Seatbelt denies instead of mounting away: one error for a write, a hidden file and a connection
    if cfg!(target_os = "macos") && o.contains("operation not permitted") {
        return Some(
            "[sandbox] on macOS the sandbox answers «Operation not permitted» when a command writes outside \
             the project (or into .git/hooks, .git/config, .dxtutor), the temporary folders and the toolchain \
             caches, reads a hidden credential (~/.ssh, ~/.aws, the keychain…) or opens a connection beyond \
             this machine's loopback. Stay inside those, ask the human to change .dxtutor/sandbox.json, or run \
             this one command with `unsandboxed: true` — the human approves it.",
        );
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A folder the sandbox does not make writable. Under Seatbelt the temporary folders are the
    /// person's and stay writable, so the fake HOME lives in the checkout's `target/` there — or, for a
    /// checkout that is itself in a temporary folder, in the person's caches (the tests give the sandbox a
    /// fake HOME, so the real caches are not writable in it). The checkout is the one cargo runs the test
    /// for: with a target folder shared between worktrees, `env!` can name another one (seen: a worktree in
    /// `/private/tmp`, where the write «escaped» because the sandbox allows it there).
    fn outside_tmp() -> tempfile::TempDir {
        if cfg!(target_os = "macos") {
            let checkout = std::env::var_os("CARGO_MANIFEST_DIR")
                .map(PathBuf::from)
                .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")));
            let home = PathBuf::from(std::env::var_os("HOME").expect("HOME"));
            [
                checkout.join("../../target/sandbox-tests"),
                home.join("Library/Caches/dxtutor-sandbox-tests"),
            ]
            .iter()
            .filter(|t| std::fs::create_dir_all(t).is_ok())
            .map(|t| std::fs::canonicalize(t).unwrap())
            .find(|t| !t.starts_with("/private/tmp") && !t.starts_with("/private/var/folders"))
            .map(|t| tempfile::tempdir_in(t).unwrap())
            .expect("a folder outside the temporary ones")
        } else {
            tempfile::tempdir().unwrap()
        }
    }

    fn fake_home() -> tempfile::TempDir {
        let h = outside_tmp();
        for d in [".ssh", ".kube", ".cache", ".cargo/registry", ".config/gh"] {
            std::fs::create_dir_all(h.path().join(d)).unwrap();
        }
        std::fs::write(h.path().join(".netrc"), "machine x").unwrap();
        h
    }

    #[test]
    fn the_mounts_confine_writes_hide_credentials_and_cut_the_network() {
        let home = fake_home();
        let root = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(root.path().join(".dxtutor/memory")).unwrap();
        // the rules of a project of the workspace are as protected as the workspace's
        std::fs::create_dir_all(root.path().join("apps/web/.dxtutor")).unwrap();
        std::fs::write(root.path().join("apps/web/package.json"), "{}").unwrap();
        let s = OsSandbox::for_project(
            Path::new("/usr/bin/bwrap"),
            root.path(),
            Some(home.path()),
            None,
            &SandboxConfig::default(),
        );
        let args: Vec<String> = s
            .args()
            .iter()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        let j = args.join(" ");
        let r = s.root.display().to_string();
        let h = home.path().display().to_string();
        assert!(j.starts_with("--die-with-parent --unshare-pid --ro-bind / / --dev /dev --proc /proc --tmpfs /tmp"), "{j}");
        assert!(j.contains(&format!("--bind {r} {r}")));
        assert!(j.contains(&format!("--ro-bind {r}/.dxtutor {r}/.dxtutor --ro-bind {r}/apps/web/.dxtutor {r}/apps/web/.dxtutor --bind {r}/.dxtutor/memory {r}/.dxtutor/memory")), "{j}");
        assert!(j.contains(&format!("--bind {h}/.cache {h}/.cache")), "{j}");
        assert!(
            j.contains(&format!("--tmpfs {h}/.ssh"))
                && j.contains(&format!("--tmpfs {h}/.config/gh")),
            "{j}"
        );
        assert!(
            j.contains(&format!("--ro-bind /dev/null {h}/.netrc")),
            "{j}"
        );
        assert!(
            !j.contains(".aws"),
            "a folder that does not exist is not mounted"
        );
        assert!(j.ends_with(&format!("--unshare-net --chdir {r}")), "{j}");
        let on = OsSandbox::for_project(
            Path::new("/usr/bin/bwrap"),
            root.path(),
            Some(home.path()),
            None,
            &SandboxConfig {
                network: Some("on".into()),
                ..Default::default()
            },
        );
        assert!(!on.args().iter().any(|a| a == "--unshare-net"));
    }

    #[test]
    fn the_program_picks_the_backend() {
        assert_eq!(
            Backend::of(Path::new("/usr/bin/bwrap")),
            Backend::Bubblewrap
        );
        assert_eq!(
            Backend::of(Path::new("/usr/bin/sandbox-exec")),
            Backend::Seatbelt
        );
    }

    /// The same rules, as a Seatbelt profile (pure: checked on every system).
    #[test]
    fn the_seatbelt_profile_confines_writes_hides_credentials_and_cuts_the_network() {
        let home = fake_home();
        std::fs::create_dir_all(home.path().join("Library/Keychains")).unwrap();
        std::fs::create_dir_all(home.path().join("Library/Caches")).unwrap();
        let root = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(root.path().join(".dxtutor/memory")).unwrap();
        let s = OsSandbox::for_project(
            Path::new("/usr/bin/sandbox-exec"),
            root.path(),
            Some(home.path()),
            None,
            &SandboxConfig::default(),
        );
        assert_eq!(s.backend, Backend::Seatbelt);
        let p = s.seatbelt_profile();
        let r = real(&s.root);
        let h = real(home.path());
        let at = |needle: &str| {
            p.find(needle)
                .unwrap_or_else(|| panic!("{needle} not in:\n{p}"))
        };
        assert!(
            p.starts_with("(version 1)\n(allow default)\n(deny file-write*)\n"),
            "{p}"
        );
        // the order is the meaning: a later rule wins
        let w = at(&format!("(allow file-write* (subpath \"{r}\")"));
        let ro = at(&format!("(deny file-write* (subpath \"{r}/.dxtutor\")"));
        let rw = at(&format!(
            "(allow file-write* (subpath \"{r}/.dxtutor/memory\"))"
        ));
        assert!(w < ro && ro < rw, "{p}");
        assert!(p.contains(&format!("(subpath \"{h}/.cache\")")), "{p}");
        assert!(
            p.contains(&format!("(subpath \"{h}/Library/Caches\")")),
            "{p}"
        );
        if cfg!(target_os = "macos") {
            assert!(p.contains("(subpath \"/private/tmp\")"), "{p}");
        }
        let hidden = at("(deny file-read* file-write* (subpath");
        assert!(hidden > rw, "{p}");
        for d in [".ssh", ".kube", ".config/gh", "Library/Keychains"] {
            assert!(
                p[hidden..].contains(&format!("(subpath \"{h}/{d}\")")),
                "{d}: {p}"
            );
        }
        assert!(p.contains(&format!("(literal \"{h}/.netrc\")")), "{p}");
        assert!(
            p.contains("(global-name \"com.apple.SecurityServer\")"),
            "{p}"
        );
        assert!(
            p.ends_with(
                "(deny network-outbound)\n(allow network-outbound (remote ip \"localhost:*\"))\n"
            ),
            "{p}"
        );
        let on = OsSandbox::for_project(
            Path::new("/usr/bin/sandbox-exec"),
            root.path(),
            Some(home.path()),
            None,
            &SandboxConfig {
                network: Some("on".into()),
                ..Default::default()
            },
        );
        assert!(!on.seatbelt_profile().contains("network-outbound"));
        // a path with a quote stays one SBPL string
        assert_eq!(sbpl_str(r#"/a "b"\c"#), r#""/a \"b\"\\c""#);
    }

    #[test]
    fn a_project_config_that_loosens_needs_trust() {
        let root = Path::new("/w/p");
        assert!(!SandboxConfig::default().loosens(root));
        assert!(!SandboxConfig {
            writable: vec!["build".into()],
            network: Some("off".into()),
            ..Default::default()
        }
        .loosens(root));
        assert!(SandboxConfig {
            network: Some("on".into()),
            ..Default::default()
        }
        .loosens(root));
        assert!(SandboxConfig {
            enabled: Some(false),
            ..Default::default()
        }
        .loosens(root));
        assert!(SandboxConfig {
            writable: vec!["/opt/x".into()],
            ..Default::default()
        }
        .loosens(root));
        assert!(SandboxConfig {
            writable: vec!["../x".into()],
            ..Default::default()
        }
        .loosens(root));
        // H1b: an allowlist opens the network to its domains
        let parsed: SandboxConfig =
            serde_json::from_str(r#"{"network": "allowlist", "allowDomains": ["*.crates.io"]}"#)
                .unwrap();
        assert_eq!(parsed.allow_domains, ["*.crates.io"]);
        assert!(parsed.loosens(root));
    }

    #[test]
    fn credential_variables_are_recognised() {
        for v in [
            "GITHUB_TOKEN",
            "ANTHROPIC_API_KEY",
            "AWS_REGION",
            "DB_PASSWORD",
            "MY_SECRET",
            "SSH_AUTH_SOCK",
            "DBUS_SESSION_BUS_ADDRESS",
        ] {
            assert!(credential_var(v), "{v}");
        }
        for v in ["PATH", "HOME", "LANG", "CARGO_HOME", "GOPATH", "NODE_ENV"] {
            assert!(!credential_var(v), "{v}");
        }
    }

    #[test]
    fn a_sandbox_failure_gets_a_hint() {
        assert!(hint("curl: (6) Could not resolve host: example.com")
            .unwrap()
            .contains("network is off"));
        assert!(hint("touch: cannot touch '/etc/x': Read-only file system")
            .unwrap()
            .contains("writable"));
        assert!(hint("assertion failed").is_none());
    }

    /// The network bridge of the test below: this test binary is the bridge, as the IDE's is in the app.
    #[test]
    #[ignore]
    fn bridge_child() {
        if let Some(code) = crate::net_proxy::bridge_main() {
            std::process::exit(code);
        }
    }

    /// H1b, for real: inside the sandbox only the allowlist goes out, through the proxy.
    #[test]
    fn the_allowlist_is_the_only_way_out_of_the_sandbox() {
        use crate::net_proxy::{Allowlist, Proxy};
        use std::io::{Read, Write};
        let Ok(bwrap) = available() else {
            eprintln!("skipped: no usable bubblewrap here");
            return;
        };
        let origin = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = origin.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for mut c in origin.incoming().flatten() {
                let mut b = [0u8; 1024];
                let _ = c.read(&mut b);
                let _ = c.write_all(
                    b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok",
                );
            }
        });
        let tmp = tempfile::tempdir().unwrap();
        let proxy = Proxy::start(
            &tmp.path().join("net"),
            Allowlist::new(&["127.0.0.1".into()], &[port]),
        )
        .unwrap();
        let exe = std::env::current_exe().unwrap();
        let bridge: Vec<OsString> = vec![
            exe.into(),
            "--exact".into(),
            "os_sandbox::tests::bridge_child".into(),
            "--ignored".into(),
            "--nocapture".into(),
            "-q".into(),
        ];
        let home = fake_home();
        let root = tempfile::tempdir().unwrap();
        let sb = OsSandbox::for_project(
            &bwrap,
            root.path(),
            Some(home.path()),
            None,
            &SandboxConfig::default(),
        )
        .with_net(NetBridge {
            dir: proxy.socket.parent().unwrap().to_path_buf(),
            bridge,
            denied: proxy.denied_log(),
        });
        let script = format!(
            r#"
import os, socket
PORT = int(os.environ["HTTP_PROXY"].rsplit(":", 1)[1])
def ask(req):
    s = socket.create_connection(("127.0.0.1", PORT), 5); s.sendall(req.encode()); d = b""
    while True:
        c = s.recv(4096)
        if not c: break
        d += c
    return d.decode(errors="replace").split("\r\n")[0]
print("A:" + ask("GET http://127.0.0.1:{port}/ HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"))
print("B:" + ask("CONNECT example.com:443 HTTP/1.1\r\n\r\n"))
try:
    socket.create_connection(("1.1.1.1", 53), 3); print("C:direct")
except OSError:
    print("C:blocked")
"#
        );
        let mut c = Command::new("python3");
        c.arg("-c").arg(script);
        let o = sb.wrap(&c).current_dir(root.path()).output().unwrap();
        let out = String::from_utf8_lossy(&o.stdout);
        assert!(
            o.status.success(),
            "{out}\n{}",
            String::from_utf8_lossy(&o.stderr)
        );
        assert!(out.contains("A:HTTP/1.1 200 OK"), "{out}");
        assert!(out.contains("B:HTTP/1.1 403 Forbidden"), "{out}");
        assert!(out.contains("C:blocked"), "{out}");
        assert_eq!(sb.take_denied(), vec!["example.com:443".to_string()]);
    }

    /// The real thing, when this machine can run bubblewrap.
    #[test]
    fn inside_the_sandbox_writes_stay_in_the_project_and_secrets_are_gone() {
        let Ok(bwrap) = available() else {
            eprintln!("skipped: no usable bubblewrap here");
            return;
        };
        let home = fake_home();
        std::fs::write(home.path().join(".ssh/id_ed25519"), "PRIVATE").unwrap();
        let root = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir_in(home.path()).unwrap();
        let s = OsSandbox::for_project(
            &bwrap,
            root.path(),
            Some(home.path()),
            None,
            &SandboxConfig::default(),
        );
        let run = |script: &str| {
            let mut c = Command::new("sh");
            c.arg("-c")
                .arg(script)
                .env("GITHUB_TOKEN", "ghp_x")
                .env("KEEP", "1");
            let o = s.wrap(&c).current_dir(root.path()).output().unwrap();
            (
                o.status.success(),
                String::from_utf8_lossy(&o.stdout).trim().to_string(),
            )
        };
        assert!(run("echo ok > in-project.txt").0);
        assert!(root.path().join("in-project.txt").exists());
        assert!(!run(&format!("echo x > {}/escape.txt", outside.path().display())).0);
        assert!(!outside.path().join("escape.txt").exists());
        assert!(
            run("echo x > /tmp/scratch && cat /tmp/scratch").0,
            "a private /tmp"
        );
        assert_eq!(
            run(&format!("ls -A {}/.ssh | wc -l", home.path().display())).1,
            "0",
            "~/.ssh is empty inside"
        );
        assert_eq!(
            run(&format!("cat {}/.netrc | wc -c", home.path().display())).1,
            "0"
        );
        assert_eq!(run("echo \"${GITHUB_TOKEN:-gone}-${KEEP}\"").1, "gone-1");
        // no network: not even resolving a name or reaching an address
        assert!(
            !run("python3 -c \"import socket; socket.create_connection(('1.1.1.1', 53), 3)\"").0
        );
        assert!(run("python3 -c \"import socket; s = socket.socket(); s.bind(('127.0.0.1', 0)); print('lo')\"").0, "loopback works");
        if s.backend == Backend::Seatbelt {
            // the keychain is closed and the hidden folder cannot even be listed
            let k = run("security list-keychains 2>&1").1;
            assert!(!k.contains(".keychain"), "the keychain is reachable: {k}");
            assert!(!run(&format!("ls {}/.ssh", home.path().display())).0);
            // the person's temporary folder is writable (compilers need it), the project's rules are not
            assert!(
                run("echo x > \"$TMPDIR/dxtutor-sb-probe\" && rm \"$TMPDIR/dxtutor-sb-probe\"").0
            );
        }
    }

    /// ADR-0013 S6.2b: a candidate compiled in the IDE's own folder reads none of the rest of it, and writes nowhere
    /// but the scratch folder.
    #[test]
    fn a_candidate_writes_only_the_scratch_and_reads_nothing_else_of_the_ides_folder() {
        let home = tempfile::tempdir().unwrap();
        let h = std::fs::canonicalize(home.path()).unwrap();
        let data = h.join(".config/dxtutor");
        let tree = data.join("integration/one");
        std::fs::create_dir_all(tree.join("crate/src")).unwrap();
        std::fs::create_dir_all(data.join("integration/two")).unwrap();
        std::fs::create_dir_all(data.join("sessions")).unwrap();
        std::fs::create_dir_all(h.join(".cargo/registry")).unwrap();
        std::fs::write(data.join("keys.json"), "KEY").unwrap();
        let scratch = tempfile::tempdir().unwrap();
        let dir = tree.join("crate");
        let sb = |program: &Path| {
            OsSandbox::for_candidate(program, &tree, &dir, scratch.path(), Some(&h), None)
        };
        let s = sb(Path::new("bwrap"));
        assert!(!s.network && s.net.is_none());
        assert_eq!(s.writable, [scratch.path().to_path_buf()]);
        assert_eq!(s.readonly, [tree.clone()]);
        assert!(s.hidden_files.contains(&data.join("keys.json")));
        for d in ["sessions", "integration/two"] {
            assert!(s.hidden_dirs.contains(&data.join(d)), "{d}");
        }
        assert!(!s.hidden_dirs.iter().any(|d| tree.starts_with(d)));
        let Ok(program) = available() else {
            eprintln!("skipped: no usable sandbox here");
            return;
        };
        let s = sb(&program);
        let run = |script: String| {
            let mut c = Command::new("sh");
            c.arg("-c").arg(script).current_dir(&dir);
            let o = s.wrap(&c).output().unwrap();
            String::from_utf8_lossy(&o.stdout).trim().to_string()
        };
        assert_eq!(run("pwd".into()), dir.display().to_string());
        assert_eq!(run(format!("cat '{}/keys.json'", data.display())), "");
        let free = |p: &Path| run(format!("echo x > '{}/probe' && echo wrote", p.display()));
        assert_eq!(free(scratch.path()), "wrote");
        for p in [&dir, &tree, &h.join(".cargo/registry")] {
            assert_eq!(free(p), "", "{}", p.display());
            assert!(!p.join("probe").exists());
        }
    }
}
