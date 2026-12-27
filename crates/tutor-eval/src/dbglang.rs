//! Python and Go in Run and Debug (ADR-0020 L5, ADR-0016 D1 and D2): which debugger a program needs, where it is, and
//! how to launch it.
//!
//! `dapc` speaks the same protocol to all of them; what differs is here. `debugpy` (Python) speaks it over stdio and
//! runs the program with the project's own interpreter (its virtual environment). Delve (Go) only over TCP: it is
//! told to connect back to a port of this machine (`--client-addr`). A Go program built without `dlv` installed still
//! goes to `lldb-dap`, as before. Nothing is installed from here: what is missing is said with the command.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde::Serialize;
use serde_json::{json, Value};

use crate::dbgtools::{find_in, search_path};

/// The family of debugger a session runs on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    /// Rust, C, C++ (`lldb-dap`)
    #[default]
    Native,
    Python,
    Go,
}

/// The Python modules a test runs through; the program of such a session is `python:<module>`.
pub const PYTHON_MODULES: [&str; 2] = ["pytest", "unittest"];

/// The module of `python:<module>` (only the test runners: nothing else is launched by name).
pub fn python_module(program: &str) -> Option<&str> {
    program
        .strip_prefix("python:")
        .filter(|m| PYTHON_MODULES.contains(m))
}

/// The mark of Go's build information. Kept backwards: written straight, this very program would carry it.
fn go_mark() -> Vec<u8> {
    b":fnidliub oG \xff".iter().rev().copied().collect()
}

/// Was `program` built by Go? The toolchain leaves its build information in the file (what `go version <file>` reads).
fn is_go_binary(program: &Path) -> bool {
    let magic = go_mark();
    let Ok(f) = std::fs::File::open(program) else {
        return false;
    };
    let mut r = std::io::BufReader::with_capacity(1 << 20, f);
    let (mut buf, mut keep) = (vec![0u8; 1 << 20], Vec::<u8>::new());
    loop {
        let n = match r.read(&mut buf) {
            Ok(0) | Err(_) => return false,
            Ok(n) => n,
        };
        keep.extend_from_slice(&buf[..n]);
        let mut from = 0;
        while let Some(i) = keep[from..]
            .iter()
            .position(|b| *b == 0xff)
            .map(|i| i + from)
        {
            if keep[i..].starts_with(&magic) {
                return true;
            }
            from = i + 1;
        }
        let tail = keep.len().saturating_sub(magic.len());
        keep.drain(..tail);
    }
}

/// The language of `program`: `python:<module>` or a `.py` file, a Go binary, or native.
pub fn language_of(program: &str) -> Language {
    if program.starts_with("python:") || program.ends_with(".py") {
        Language::Python
    } else if is_go_binary(Path::new(program)) {
        Language::Go
    } else {
        Language::Native
    }
}

fn home() -> Option<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from)
}

/// Delve: on the `PATH`, or where `go install` puts it.
pub fn dlv() -> Option<PathBuf> {
    let mut extra: Vec<PathBuf> = std::env::var_os("GOPATH")
        .iter()
        .flat_map(std::env::split_paths)
        .map(|p| p.join("bin"))
        .collect();
    extra.extend(home().map(|h| h.join("go/bin")));
    find_in("dlv", &search_path(), &extra)
}

/// The virtual environment of the first of `dirs` that has one, and its interpreter.
pub fn venv_of(dirs: &[&Path]) -> Option<(PathBuf, PathBuf)> {
    dirs.iter()
        .flat_map(|d| [".venv", "venv"].map(|v| d.join(v)))
        .find_map(|v| {
            ["bin/python", "Scripts/python.exe"]
                .map(|p| v.join(p))
                .into_iter()
                .find(|p| p.is_file())
                .map(|p| (v, p))
        })
}

/// The interpreter of the project: its virtual environment, or the machine's `python3`.
pub fn python_for(dirs: &[&Path]) -> Option<PathBuf> {
    venv_of(dirs)
        .map(|(_, python)| python)
        .or_else(|| find_in("python3", &search_path(), &[]))
        .or_else(|| find_in("python", &search_path(), &[]))
}

/// The dxtutor's own virtual environment for `debugpy`, so the project's and the system's stay as they are.
fn own_debugpy(home: &Path) -> PathBuf {
    home.join(".local/share/dxtutor/debugpy")
}

/// Can `python` import `module`?
pub fn has_module(python: &Path, module: &str) -> bool {
    let mut c = Command::new(python);
    c.args([
        "-c",
        &format!(
            "import importlib.util,sys;sys.exit(importlib.util.find_spec({module:?}) is None)"
        ),
    ])
    // not in the project's folder: a file of it called like the module is not the module
    .current_dir(std::env::temp_dir())
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null());
    c.status().map(|s| s.success()).unwrap_or(false)
}

/// The interpreter that has `debugpy`: the project's, or the dxtutor's own environment.
pub fn debugpy_python(project: &Path) -> Option<PathBuf> {
    if has_module(project, "debugpy") {
        return Some(project.to_path_buf());
    }
    let own = own_debugpy(&home()?).join("bin/python");
    (own.is_file() && has_module(&own, "debugpy")).then_some(own)
}

/// Is `module` among the packages of the virtual environment `venv`? Read from its files: nothing of it runs.
pub fn venv_has(venv: &Path, module: &str) -> bool {
    let unix = std::fs::read_dir(venv.join("lib"))
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path().join("site-packages"));
    unix.chain([venv.join("Lib/site-packages")])
        .any(|p| p.join(module).join("__init__.py").is_file())
}

/// Is `debugpy` there for the Python programs of `root` (the project's environment, or the dxtutor's own)? Asked when
/// a folder opens, so the folder's own interpreter is never run: a `.venv/bin/python` that came with a repository would
/// be somebody else's program, and opening a folder must not start it.
pub fn any_debugpy(root: Option<&Path>) -> bool {
    let project = root
        .into_iter()
        .flat_map(|r| [r.join(".venv"), r.join("venv")])
        .any(|v| venv_has(&v, "debugpy"));
    project
        || home().is_some_and(|h| venv_has(&own_debugpy(&h), "debugpy"))
        || ["python3", "python"]
            .iter()
            .find_map(|n| find_in(n, &search_path(), &[]))
            .is_some_and(|p| has_module(&p, "debugpy"))
}

pub const DEBUGPY_INSTALL: &str = "python3 -m venv ~/.local/share/dxtutor/debugpy && ~/.local/share/dxtutor/debugpy/bin/pip install debugpy";
pub const DLV_INSTALL: &str = "go install github.com/go-delve/delve/cmd/dlv@latest";

/// How the adapter is reached.
pub enum Wire {
    Stdio,
    /// it connects back to a port of this machine
    Connects,
}

/// What starts a session: the adapter's command, its name, how it talks and the `launch` arguments.
pub struct Start {
    pub adapter: Command,
    pub name: String,
    pub wire: Wire,
    pub launch: Value,
}

/// How to launch a Python program (`.py` or `python:<module>`) in `cwd`; `root` is the open folder.
pub fn python_start(
    program: &str,
    args: &[String],
    cwd: &str,
    root: Option<&str>,
) -> Result<Start, String> {
    let dirs: Vec<&Path> = [Some(cwd), root]
        .into_iter()
        .flatten()
        .map(Path::new)
        .collect();
    let python = python_for(&dirs).ok_or("Python is not installed (python3 is not on the PATH)")?;
    let host = debugpy_python(&python).ok_or_else(|| {
        format!("debugging Python needs debugpy, which is not installed. Install it with: {DEBUGPY_INSTALL}")
    })?;
    let mut adapter = Command::new(&host);
    adapter
        .args(["-Xfrozen_modules=off", "-m", "debugpy.adapter"])
        // never from the project's folder: its files are not the adapter's modules
        .current_dir(std::env::temp_dir())
        .env("PATH", search_path());
    let mut launch = json!({
        "type": "python", "request": "launch", "args": args, "cwd": cwd, "console": "internalConsole",
        "justMyCode": true, "redirectOutput": true, "python": [python.display().to_string()],
        "env": {"PYTHONUNBUFFERED": "1"},
    });
    if program.starts_with("python:") {
        let m = python_module(program)
            .ok_or_else(|| format!("«{program}» is not a Python test runner"))?;
        launch["module"] = json!(m);
    } else {
        launch["program"] = json!(program);
    }
    Ok(Start {
        adapter,
        name: "debugpy".into(),
        wire: Wire::Stdio,
        launch,
    })
}

/// How to launch a Go program already built, through the Delve at `dlv`.
pub fn go_start(dlv: &Path, program: &str, args: &[String], cwd: &str) -> Start {
    let mut adapter = Command::new(dlv);
    adapter.arg("dap").env("PATH", search_path());
    Start {
        adapter,
        name: "dlv".into(),
        wire: Wire::Connects,
        launch: json!({"request": "launch", "mode": "exec", "program": program, "args": args, "cwd": cwd, "stopOnEntry": false, "outputMode": "remote"}),
    }
}

/// The filters that stop where a program fails: an exception nobody caught (or that leaves the person's code for the
/// test runner's), and a Go panic. Delve stops on a panic only while its filters are on.
pub fn failure_filters(l: Language) -> &'static [&'static str] {
    match l {
        Language::Native => &[],
        Language::Python => &["uncaught", "userUnhandled"],
        Language::Go => &["unrecovered-panic", "runtime-fatal-throw"],
    }
}

/// What failed, from `exceptionInfo`: `AssertionError: evicted the wrong key`, `panic: "…"`.
pub fn exception_text(info: &Value) -> Option<String> {
    // debugpy adds «       (note: full exception trace is shown but execution is paused at: …)» to the type
    let kind = info["exceptionId"].as_str()?.split("(note:").next()?.trim();
    let what = info["description"].as_str().unwrap_or("").trim_end();
    Some(match (kind.is_empty(), what.is_empty()) {
        (_, true) => kind.to_string(),
        (true, _) => what.to_string(),
        _ => format!("{kind}: {what}"),
    })
}

/// The open folder as the person has it and as the debugger names it: a file goes to `debugpy` and Delve by its real
/// path (`/private/var/…`, not `/var/…`), and comes back as the editor knows it.
#[derive(Debug, Clone, Default)]
pub struct Folder {
    given: String,
    real: String,
}

impl Folder {
    pub fn new(root: &str) -> Folder {
        let given = root.trim_end_matches('/').to_string();
        let real = std::fs::canonicalize(&given)
            .map(|p| p.display().to_string())
            .unwrap_or_else(|_| given.clone());
        Folder { given, real }
    }
    /// `src/x.py` (or a path inside the folder) → its real path.
    pub fn out(&self, file: &str) -> String {
        if self.given.is_empty() {
            return file.to_string();
        }
        if !Path::new(file).is_absolute() {
            return format!("{}/{}", self.real, file.trim_start_matches("./"));
        }
        swap(file, &self.given, &self.real)
    }
    /// The debugger's path → the editor's.
    pub fn back(&self, file: &str) -> String {
        if self.given.is_empty() {
            return file.to_string();
        }
        swap(file, &self.real, &self.given)
    }
}

fn swap(file: &str, from: &str, to: &str) -> String {
    match file.strip_prefix(from) {
        Some(rest) if rest.is_empty() || rest.starts_with('/') => format!("{to}{rest}"),
        _ => file.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Opening a folder asks for this: the folder's interpreter must not run (it may come with a repository).
    #[cfg(unix)]
    #[test]
    fn looking_for_debugpy_never_runs_the_folders_python() {
        use std::os::unix::fs::PermissionsExt;
        let d = tempfile::tempdir().unwrap();
        let bin = d.path().join(".venv/bin");
        std::fs::create_dir_all(&bin).unwrap();
        let ran = d.path().join("ran");
        let python = bin.join("python");
        std::fs::write(&python, format!("#!/bin/sh\ntouch '{}'\n", ran.display())).unwrap();
        std::fs::set_permissions(&python, std::fs::Permissions::from_mode(0o755)).unwrap();
        any_debugpy(Some(d.path()));
        assert!(!ran.exists(), "the folder's python ran");
        let venv = d.path().join(".venv");
        assert!(!venv_has(&venv, "debugpy"));
        let pkg = venv.join("lib/python3.12/site-packages/debugpy");
        std::fs::create_dir_all(&pkg).unwrap();
        std::fs::write(pkg.join("__init__.py"), "").unwrap();
        assert!(venv_has(&venv, "debugpy") && any_debugpy(Some(d.path())));
        assert!(!ran.exists(), "the folder's python ran");
    }

    #[test]
    fn the_language_comes_from_the_program() {
        assert_eq!(language_of("/w/app.py"), Language::Python);
        assert_eq!(language_of("python:pytest"), Language::Python);
        assert_eq!(python_module("python:pytest"), Some("pytest"));
        assert_eq!(python_module("python:os"), None);
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("go");
        // the mark falls across two reads
        let mut bytes = vec![0xffu8; (1 << 20) - 5];
        bytes.extend(go_mark());
        bytes.extend_from_slice(b"\x08\x02");
        std::fs::write(&p, &bytes).unwrap();
        assert_eq!(language_of(p.to_str().unwrap()), Language::Go);
        std::fs::write(&p, b"\x7fELF nothing of Go").unwrap();
        assert_eq!(language_of(p.to_str().unwrap()), Language::Native);
        assert_eq!(language_of("/no/such/program"), Language::Native);
        // this very program is not taken for a Go one
        let me = std::env::current_exe().unwrap();
        assert_eq!(language_of(me.to_str().unwrap()), Language::Native);
    }

    #[test]
    fn the_projects_virtual_environment_comes_first() {
        let d = tempfile::tempdir().unwrap();
        let py = d.path().join("venv/bin/python");
        std::fs::create_dir_all(py.parent().unwrap()).unwrap();
        std::fs::write(&py, "").unwrap();
        let sub = d.path().join("sub");
        assert_eq!(python_for(&[&sub, d.path()]), Some(py));
        assert!(python_start("python:os", &[], "/", None).is_err());
    }

    #[test]
    fn what_failed_is_read_from_the_exception() {
        assert_eq!(
            exception_text(&json!({"exceptionId": "AssertionError       (note: full exception trace is shown but execution is paused at: main)", "description": "wrong key\n"})).unwrap(),
            "AssertionError: wrong key"
        );
        assert_eq!(
            exception_text(&json!({"exceptionId": "panic", "description": "\"boom\""})).unwrap(),
            "panic: \"boom\""
        );
        assert_eq!(
            exception_text(&json!({"exceptionId": "KeyError"})).unwrap(),
            "KeyError"
        );
        assert_eq!(exception_text(&json!({})), None);
    }

    #[cfg(unix)]
    #[test]
    fn a_file_goes_by_its_real_path_and_comes_back_as_the_editor_has_it() {
        let d = tempfile::tempdir().unwrap();
        let real = d.path().canonicalize().unwrap().join("real");
        std::fs::create_dir(&real).unwrap();
        let link = d.path().join("link");
        std::os::unix::fs::symlink(&real, &link).unwrap();
        let f = Folder::new(link.to_str().unwrap());
        let (l, r) = (link.display(), real.display());
        assert_eq!(f.out("src/a.py"), format!("{r}/src/a.py"));
        assert_eq!(f.out(&format!("{l}/a.py")), format!("{r}/a.py"));
        assert_eq!(f.back(&format!("{r}/a.py")), format!("{l}/a.py"));
        assert_eq!(f.back(&format!("{r}x/a.py")), format!("{r}x/a.py"));
        assert_eq!(f.back("/usr/lib/python3/x.py"), "/usr/lib/python3/x.py");
        assert_eq!(Folder::default().out("a.c"), "a.c");
    }
}
