//! Where a language server's program is found and how it is launched: dxtutor's own installs, the PATH, the
//! registry's folders, the special resolvers (rustup, node, go) and the PATH the server itself gets (ADR-0012 B5a:
//! out of `lsp.rs`; only the visibility changed).

use super::*;

/// Where programs are looked for: the home folder, a PATH and the environment variables. In the
/// app it is [`Host::current`]; the tests build one with an empty PATH and a temporary home.
pub(super) struct Host {
    pub(super) home: Option<PathBuf>,
    pub(super) path: OsString,
    pub(super) var: EnvLookup,
    /// dxtutor's own folder of installed servers (`<app data>/lsp-servers`, LSP P3): looked in first
    pub(super) managed: Option<PathBuf>,
}

/// Reads an environment variable (the process's, or a test's).
pub(super) type EnvLookup = Box<dyn Fn(&str) -> Option<String>>;

impl Host {
    fn current() -> Host {
        Host {
            home: home_dir(),
            path: augmented_path(None),
            var: Box::new(|k| std::env::var(k).ok()),
            managed: managed_root(),
        }
    }
}

pub(super) fn home_dir() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .filter(|h| !h.is_empty())
        .map(PathBuf::from)
}

/// `program` on the host's PATH.
pub(super) fn on_path(host: &Host, program: &str) -> Option<PathBuf> {
    std::env::split_paths(&host.path)
        .map(|d| d.join(program))
        .find(|p| p.is_file())
}

/// The folders a `searchDirs` entry stands for: `~/` is the home folder and ONE `*` segment
/// expands to every match, the highest version first.
pub(super) fn expand_dir(host: &Host, hint: &str) -> Vec<PathBuf> {
    let expanded = match hint.strip_prefix("~/") {
        Some(rest) => match &host.home {
            Some(h) => h.join(rest).to_string_lossy().into_owned(),
            None => return Vec::new(),
        },
        None => hint.to_string(),
    };
    glob_candidates(&expanded)
}

/// `program` in the first of `dirs` that holds it.
pub(super) fn in_dirs(host: &Host, program: &str, dirs: &[String]) -> Option<PathBuf> {
    dirs.iter()
        .flat_map(|d| expand_dir(host, d))
        .map(|d| d.join(program))
        .find(|p| p.is_file())
}

/// (Para os testes.) Resolve um servidor nativo: primeiro o PATH (aumentado), depois pastas conhecidas —
/// `~/` é a pasta do utilizador e um segmento `*` escolhe a versão mais recente (ex.: a
/// toolchain do swiftly, que traz o `sourcekit-lsp`). Erro legível se não estiver instalado.
#[cfg(test)]
pub(super) fn native_server(name: &str, hints: &[&str]) -> Result<String, String> {
    let host = Host::current();
    let dirs: Vec<String> = hints.iter().map(|h| h.to_string()).collect();
    on_path(&host, name)
        .or_else(|| in_dirs(&host, name, &dirs))
        .map(|p| p.to_string_lossy().into_owned())
        .ok_or_else(|| not_found(name))
}

pub(super) fn not_found(name: &str) -> String {
    format!("servidor de linguagem `{name}` não encontrado — instala-o e põe-no no PATH")
}

/// Every expansion of a single `*` segment, the highest version first (`6.10.0` > `6.4.3`,
/// compared numerically, segment by segment). A path without `*` is itself.
pub(super) fn glob_candidates(path: &str) -> Vec<PathBuf> {
    let Some((before, after)) = path.split_once('*') else {
        return vec![PathBuf::from(path)];
    };
    let key = |s: &str| -> Vec<u64> {
        s.split(|c: char| !c.is_ascii_digit())
            .filter_map(|p| p.parse().ok())
            .collect()
    };
    let Ok(rd) = std::fs::read_dir(before) else {
        return Vec::new();
    };
    let mut names: Vec<String> = rd
        .flatten()
        .filter(|e| e.path().is_dir())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .collect();
    names.sort_by_key(|n| std::cmp::Reverse(key(n)));
    names
        .into_iter()
        .map(|n| PathBuf::from(format!("{before}{n}{after}")))
        .collect()
}

/// Expande um único segmento `*` para a entrada com a versão mais alta.
#[cfg(test)]
pub(super) fn newest_glob(path: &str) -> Option<PathBuf> {
    glob_candidates(path).into_iter().next()
}

/// `<app data>/lsp-servers`: where dxtutor installs servers from the registry's recipes (LSP P3,
/// `tutor_eval::lspinstall`). `None` in unit tests and before start-up.
pub(crate) fn managed_root() -> Option<PathBuf> {
    conf().lock().unwrap().managed.clone()
}

/// The server's program in dxtutor's own folder (an install from a recipe) — unless its
/// `envOverride` variable is set, which still wins.
pub(super) fn managed_hit(server: &Server, host: &Host) -> Option<PathBuf> {
    let env_set = server
        .env_override
        .as_ref()
        .and_then(|var| (host.var)(var))
        .is_some_and(|v| !v.is_empty());
    if env_set {
        return None;
    }
    lspinstall::managed_program(host.managed.as_deref()?, &server.id, &server.command)
}

/// The binary a registry server runs, found the way its `resolver` says (see `tutor_eval::langreg`).
/// An `envOverride` variable that is set wins; if it names no file, that is the answer (not a
/// silent fall-through to another binary). Then dxtutor's own folder of installed servers (LSP P3),
/// then the resolver. A human error when nothing is found lets the UI tell the student what to add.
pub(super) fn resolve_server(server: &Server, host: &Host) -> Result<String, String> {
    if let Some(var) = &server.env_override {
        if let Some(v) = (host.var)(var).filter(|v| !v.is_empty()) {
            return if Path::new(&v).is_file() {
                Ok(v)
            } else {
                Err(format!("{var}={v}: esse ficheiro não existe"))
            };
        }
    }
    if let Some(p) = managed_hit(server, host) {
        return Ok(p.to_string_lossy().into_owned());
    }
    let name = server.command.as_str();
    let dirs = &server.search_dirs;
    let found = match server.resolver() {
        "rustup" => rustup_toolchain_bin(host, name)
            .or_else(|| on_path(host, name).filter(|p| !is_rustup_proxy(host, p)))
            .or_else(|| in_dirs(host, name, dirs)),
        "go" => gopath_bin(host, name)
            .or_else(|| in_dirs(host, name, dirs))
            .or_else(|| on_path(host, name)),
        "node" => in_dirs(host, name, dirs).or_else(|| on_path(host, name)),
        _ => on_path(host, name).or_else(|| in_dirs(host, name, dirs)),
    };
    found
        .map(|p| p.to_string_lossy().into_owned())
        .ok_or_else(|| not_found(name))
}

/// rust-analyzer from a CONCRETE toolchain. The bare `rust-analyzer` on PATH is often the rustup
/// PROXY, which INFINITELY RECURSES (and crashes) when the active toolchain of the opened project
/// lacks the component (common with a nightly-pinned fuzz crate): `rustup which --toolchain
/// stable`, else a `~/.rustup/toolchains/*/bin` that has it (stable first).
pub(super) fn rustup_toolchain_bin(host: &Host, name: &str) -> Option<PathBuf> {
    let rustup = on_path(host, "rustup").or_else(|| {
        let p = host.home.as_ref()?.join(".cargo/bin/rustup");
        p.is_file().then_some(p)
    });
    if let Some(rustup) = rustup {
        if let Ok(out) = Command::new(rustup)
            .env("PATH", &host.path)
            .args(["which", "--toolchain", "stable", name])
            .output()
        {
            if out.status.success() {
                let p = PathBuf::from(String::from_utf8_lossy(&out.stdout).trim());
                if p.is_file() {
                    return Some(p);
                }
            }
        }
    }
    let rd = std::fs::read_dir(host.home.as_ref()?.join(".rustup/toolchains")).ok()?;
    let mut fallback = None;
    for e in rd.flatten() {
        let b = e.path().join("bin").join(name);
        if b.is_file() {
            if e.file_name().to_string_lossy().starts_with("stable") {
                return Some(b);
            }
            fallback.get_or_insert(b);
        }
    }
    fallback
}

/// Is `p` a rustup proxy (a link to the `rustup` binary)? rustup installs its proxies as hard
/// links (symbolic on some systems) next to `rustup`.
pub(super) fn is_rustup_proxy(host: &Host, p: &Path) -> bool {
    let canon = std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    if canon
        .file_name()
        .is_some_and(|n| n.to_string_lossy().starts_with("rustup"))
    {
        return true;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        let id = |q: &Path| std::fs::metadata(q).ok().map(|m| (m.dev(), m.ino()));
        let me = id(p);
        let rustups = [
            p.parent().map(|d| d.join("rustup")),
            on_path(host, "rustup"),
        ];
        if me.is_some() && rustups.iter().flatten().any(|r| id(r) == me) {
            return true;
        }
    }
    #[cfg(not(unix))]
    let _ = host;
    false
}

/// `program` in `$(go env GOPATH)/bin` (every GOPATH entry).
pub(super) fn gopath_bin(host: &Host, program: &str) -> Option<PathBuf> {
    let go = on_path(host, "go")?;
    let out = Command::new(go)
        .env("PATH", &host.path)
        .args(["env", "GOPATH"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let gp = String::from_utf8_lossy(&out.stdout).trim().to_string();
    std::env::split_paths(&gp)
        .map(|d| d.join("bin").join(program))
        .find(|p| p.is_file())
}

/// Resolve the language server command (program + args) of a registry server. A human error
/// when the server isn't installed lets the UI tell the student what to add. The resolvers that
/// run a program (`rustup`, `go`) remember what they found for the rest of the run — never a
/// miss, so a server installed from the notice is found without restarting the app. dxtutor's own
/// folder is looked in before that memory (a stat): what it installs wins at once.
pub(super) fn server_cmd(server: &Server) -> Result<(String, Vec<String>), String> {
    let host = Host::current();
    if let Some(p) = managed_hit(server, &host) {
        return Ok((p.to_string_lossy().into_owned(), server.args.clone()));
    }
    static FOUND: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    let cache = FOUND.get_or_init(Default::default);
    let cacheable = matches!(server.resolver(), "rustup" | "go");
    // an override can change how the same server id is found: the key is everything that decides it
    let key = format!(
        "{}\u{0}{}\u{0}{}\u{0}{:?}\u{0}{:?}",
        server.id,
        server.command,
        server.resolver(),
        server.search_dirs,
        server.env_override
    );
    if cacheable {
        if let Some(p) = cache.lock().unwrap().get(&key) {
            return Ok((p.clone(), server.args.clone()));
        }
    }
    let program = resolve_server(server, &host)?;
    if cacheable {
        cache.lock().unwrap().insert(key, program.clone());
    }
    Ok((program, server.args.clone()))
}

/// The global `node_modules` for `NODE_PATH` (quirk `nodePath`): typescript-language-server does
/// `require('typescript')` and does NOT bundle it, so without this it can't find the
/// globally-installed `typescript` and silently answers nothing. The one next to the server
/// (`<prefix>/bin/server` → `<prefix>/lib/node_modules`, where `npm install -g` put both), else
/// the newest nvm node's. NOTE: it needs the classic TypeScript 5.x `tsserver.js`; `typescript@7`
/// (the native tsgo preview) ships no tsserver and breaks it — keep the global `typescript` on 5.x.
pub(super) fn node_global_modules(program: &str) -> Option<String> {
    let beside = Path::new(program)
        .parent()
        .and_then(Path::parent)
        .map(|prefix| prefix.join("lib/node_modules"))
        .filter(|p| p.is_dir());
    beside
        .or_else(|| {
            let host = Host {
                home: home_dir(),
                path: OsString::new(),
                var: Box::new(|_| None),
                managed: None,
            };
            expand_dir(&host, "~/.nvm/versions/node/*/lib/node_modules")
                .into_iter()
                .find(|p| p.is_dir())
        })
        .map(|p| p.to_string_lossy().into_owned())
}

/// The login shell's PATH (`shellenv`: a desktop app started from the launcher inherits a bare
/// PATH, without nvm's node or `~/go/bin`). Not asked in unit tests, which must not start a shell.
pub(super) fn login_shell_path() -> Option<String> {
    if cfg!(test) {
        None
    } else {
        crate::shellenv::get().get("PATH").cloned()
    }
}

/// PATH for finding and running the servers, so they find their runtimes (gopls needs `go`; the
/// node servers need `node`) regardless of the app's own PATH: `front` (the node server's own
/// bin folder, whose `node` is the one it was installed with), the go folders, the login shell's
/// PATH and the app's — without repeats, joined the platform's way (`;` on Windows).
pub(super) fn augmented_path(front: Option<&Path>) -> OsString {
    let mut dirs: Vec<PathBuf> = Vec::new();
    dirs.extend(front.map(Path::to_path_buf));
    dirs.push(PathBuf::from("/usr/local/go/bin"));
    dirs.extend(home_dir().map(|h| h.join("go/bin")));
    let base = std::env::var_os("PATH").unwrap_or_default();
    join_dirs(
        dirs,
        login_shell_path().map(OsString::from).as_deref(),
        &base,
    )
}

/// `extra` then every entry of `login` and `base`, first occurrence kept.
pub(super) fn join_dirs(
    extra: Vec<PathBuf>,
    login: Option<&std::ffi::OsStr>,
    base: &std::ffi::OsStr,
) -> OsString {
    let mut seen = HashSet::new();
    let all: Vec<PathBuf> = extra
        .into_iter()
        .chain(
            login
                .map(|l| std::env::split_paths(l).collect::<Vec<_>>())
                .unwrap_or_default(),
        )
        .chain(std::env::split_paths(base))
        .filter(|d| !d.as_os_str().is_empty() && seen.insert(d.clone()))
        .collect();
    std::env::join_paths(all).unwrap_or_else(|_| base.to_os_string())
}

/// The environment a server dxtutor installed needs to start (`lspinstall::launch_env`).
pub(super) fn managed_launch_env(program: &str) -> Vec<(String, String)> {
    let Some(m) = managed_root() else {
        return Vec::new();
    };
    lspinstall::launch_env(
        &m,
        Path::new(program),
        &augmented_path(None),
        std::env::var_os("DOTNET_ROOT").is_some(),
    )
}

/// The PATH the install commands look for the package managers in (the login shell's, with the go
/// folders), and give the terminal task.
pub(crate) fn login_path() -> OsString {
    augmented_path(None)
}
