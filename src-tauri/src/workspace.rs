//! Real folders on disk: load a project into the IDE, write and delete files.
//! Every path coming from the UI is relative and is checked to stay inside the root.

use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

/// Directories that are never loaded into the editor.
pub const IGNORED_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    "build",
    ".venv",
    "venv",
    "__pycache__",
    ".idea",
    ".next",
    ".cache",
    ".gradle",
    ".terraform",
    "vendor",
];

/// A Terraform/OpenTofu state file (r23 F4b, P05): it holds every value the infrastructure has,
/// secrets included. The editor never loads, opens or writes one; the state is read through the
/// IaC state view (addresses and ids only).
pub fn is_state_file(path: &str) -> bool {
    let name = path.rsplit(['/', '\\']).next().unwrap_or(path);
    name.ends_with(".tfstate")
        || name.ends_with(".tfstate.backup")
        || name.ends_with(".tfstate.lock.info")
}

/// The refusal of a state file, in the words the UI shows.
pub fn refuse_state_file(path: &str) -> Result<(), String> {
    if is_state_file(path) {
        Err(format!("{path}: a state file is not opened in the editor (it holds the infrastructure's secrets) — use Ops › State"))
    } else {
        Ok(())
    }
}

#[derive(Debug, Serialize, Clone, PartialEq)]
pub struct FileEntry {
    pub path: String,
    pub content: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Loaded {
    pub root: String,
    pub name: String,
    pub files: Vec<FileEntry>,
    /// Files left out because they are binary, too big, or over the file limit.
    pub skipped: usize,
    /// The file limit or the size budget was reached: the rest of the folder was not loaded.
    pub truncated: bool,
    /// Folders git ignores as a whole (build output, caches, coverage…), not loaded.
    pub ignored_dirs: usize,
}

/// The folders under `root` that git ignores as a whole (`out/`, `coverage/`…), relative to `root` and
/// without the trailing `/`. `--directory` names a folder only when nothing in it is tracked, so a tracked
/// file is never hidden; an ignored FILE (a `.env`) is not a folder and stays in the editor. Not a
/// repository, or no git: none.
pub fn git_ignored_dirs(root: &Path) -> HashSet<String> {
    let out = std::process::Command::new("git")
        .arg("-C")
        .arg(root)
        .args([
            "ls-files",
            "-z",
            "--others",
            "--ignored",
            "--exclude-standard",
            "--directory",
        ])
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .output();
    match out {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout)
            .split('\0')
            .filter_map(|p| p.strip_suffix('/'))
            .map(String::from)
            .collect(),
        _ => HashSet::new(),
    }
}

/// Loads every text file under `root`, within the policy: at most `max_files` files of at most
/// `max_bytes` each and `max_total` bytes in all (the page keeps about as much as it is given — measured:
/// 150 MB of text took the page from 205 to 358 MB). Folders git ignores as a whole are not walked.
pub fn load(root: &Path, policy: LoadPolicy) -> io::Result<Loaded> {
    let root = root.canonicalize()?;
    if !root.is_dir() {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "not a folder"));
    }
    let ignored = git_ignored_dirs(&root);
    let mut files = Vec::new();
    let mut skipped = 0usize;
    let mut truncated = false;
    let mut total = 0u64;
    let mut ignored_dirs = 0usize;
    let mut stack = vec![root.clone()];
    while let Some(dir) = stack.pop() {
        let mut entries: Vec<_> = match fs::read_dir(&dir) {
            Ok(rd) => rd.filter_map(Result::ok).collect(),
            Err(_) => continue,
        };
        entries.sort_by_key(|e| e.file_name());
        for e in entries {
            let p = e.path();
            let name = e.file_name().to_string_lossy().to_string();
            let ft = match e.file_type() {
                Ok(t) => t,
                Err(_) => continue,
            };
            if ft.is_symlink() {
                skipped += 1;
                continue;
            }
            if ft.is_dir() {
                if IGNORED_DIRS.contains(&name.as_str()) {
                    continue;
                }
                // `.dxtutor/` holds what the app reads and writes for the project (ADR-0014 P1): left out, the page
                // took a design or a team that is on the disk for missing and wrote over it
                if name != ".dxtutor"
                    && ignored.contains(&to_slash(p.strip_prefix(&root).unwrap_or(&p)))
                {
                    ignored_dirs += 1;
                    continue;
                }
                stack.push(p);
                continue;
            }
            if is_state_file(&name) {
                skipped += 1;
                continue;
            }
            if files.len() >= policy.max_files {
                truncated = true;
                skipped += 1;
                continue;
            }
            let len = e.metadata().map(|m| m.len()).unwrap_or(u64::MAX);
            if len > policy.max_bytes {
                skipped += 1;
                continue;
            }
            if total + len > policy.max_total {
                truncated = true;
                skipped += 1;
                continue;
            }
            match fs::read(&p) {
                Ok(bytes) => match String::from_utf8(bytes) {
                    Ok(content) if !content.contains('\0') => {
                        let rel = p.strip_prefix(&root).unwrap_or(&p);
                        total += content.len() as u64;
                        files.push(FileEntry {
                            path: to_slash(rel),
                            content,
                        });
                    }
                    _ => skipped += 1,
                },
                Err(_) => skipped += 1,
            }
        }
    }
    files.sort_by(|a, b| a.path.cmp(&b.path));
    let name = root
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "workspace".into());
    Ok(Loaded {
        root: root.to_string_lossy().to_string(),
        name,
        files,
        skipped,
        truncated,
        ignored_dirs,
    })
}

/// Política do caso de uso «abrir workspace»: quantos ficheiros e de que tamanho máximo o
/// editor carrega. É a *regra* (não o mecanismo) — vive no caso de uso, não no comando Tauri
/// nem no walk de disco. O `Default` é o contrato público actual (4000 ficheiros, 768 KiB cada,
/// 48 MiB ao todo — P2: a página guarda tanto quanto recebe; antes, o pior caso eram 3 GB).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LoadPolicy {
    pub max_files: usize,
    pub max_bytes: u64,
    pub max_total: u64,
}

impl Default for LoadPolicy {
    fn default() -> Self {
        Self {
            max_files: 4000,
            max_bytes: 768 * 1024,
            max_total: 48 * 1024 * 1024,
        }
    }
}

/// Erro tipado do caso de uso. A fronteira IPC (comando Tauri) ainda o mapeia para `String`,
/// mas o caso de uso fala em variantes — base para erros tipados ponta-a-ponta (Etapa 3).
#[derive(Debug)]
pub enum OpenError {
    /// A raiz existe mas não é uma pasta.
    NotADirectory,
    /// A raiz não existe / não é acessível (e outros erros de E/S do walk).
    Io(io::Error),
}

impl std::fmt::Display for OpenError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            // Mantém a mensagem histórica do comando ("not a folder") estável na UI.
            OpenError::NotADirectory => write!(f, "not a folder"),
            OpenError::Io(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for OpenError {}

/// Caso de uso «abrir workspace para o editor» — **independente de Tauri**: recebe a raiz e a
/// política, delega o walk de disco a [`load`] (o mecanismo) e devolve um resultado tipado com
/// erro tipado. O comando `bridge::load_workspace` é apenas o adaptador fino que o invoca e
/// mapeia `OpenError` → `String` na fronteira IPC.
pub fn open_workspace(root: &Path, policy: LoadPolicy) -> Result<Loaded, OpenError> {
    load(root, policy).map_err(|e| match e.kind() {
        io::ErrorKind::InvalidInput => OpenError::NotADirectory,
        _ => OpenError::Io(e),
    })
}

fn to_slash(p: &Path) -> String {
    p.components()
        .map(|c| c.as_os_str().to_string_lossy().to_string())
        .collect::<Vec<_>>()
        .join("/")
}

/// Joins a relative path to the root, refusing anything that could escape it.
pub fn safe_join(root: &Path, rel: &str) -> Result<PathBuf, String> {
    if rel.is_empty() {
        return Err("empty path".into());
    }
    let relp = Path::new(rel);
    for c in relp.components() {
        match c {
            Component::Normal(_) | Component::CurDir => {}
            _ => return Err(format!("path must stay inside the workspace: {rel}")),
        }
    }
    Ok(root.join(relp))
}

/// Refuses `p` when the part of it that exists on disk resolves — through symlinks — to
/// somewhere outside `root`. One implementation for the whole app: the agent's tools use
/// the same guard (`tutor_agent::sandbox`).
pub fn ensure_within(root: &Path, p: &Path) -> Result<(), String> {
    tutor_agent::sandbox::ensure_within(root, p)
}

pub fn write(root: &Path, rel: &str, content: &str) -> Result<(), String> {
    refuse_state_file(rel)?;
    let p = safe_join(root, rel)?;
    ensure_within(root, &p)?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&p, content).map_err(|e| format!("{rel}: {e}"))
}

pub fn delete(root: &Path, rel: &str) -> Result<(), String> {
    let p = safe_join(root, rel)?;
    ensure_within(root, &p)?;
    match fs::remove_file(&p) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("{rel}: {e}")),
    }
}

/// Expands a leading `~` to the user's home folder.
pub fn expand_home(p: &str) -> String {
    if let Some(rest) = p.strip_prefix('~') {
        let home = std::env::var("HOME")
            .or_else(|_| std::env::var("USERPROFILE"))
            .unwrap_or_default();
        format!("{home}{rest}")
    } else {
        p.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn policy(max_files: usize, max_bytes: u64) -> LoadPolicy {
        LoadPolicy {
            max_files,
            max_bytes,
            max_total: u64::MAX,
        }
    }

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dxtutor-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn loads_text_files_and_skips_ignored_and_binary() {
        let d = tmp("load");
        fs::create_dir_all(d.join("src")).unwrap();
        fs::create_dir_all(d.join("node_modules/x")).unwrap();
        fs::write(d.join("src/main.rs"), "fn main() {}\n").unwrap();
        fs::write(d.join("README.md"), "# hi\n").unwrap();
        fs::write(d.join("node_modules/x/a.js"), "x").unwrap();
        fs::write(d.join("logo.bin"), [0u8, 159, 146, 150]).unwrap();
        // r23 F4b: a state file is never loaded into the editor, nor written from it
        fs::write(d.join("terraform.tfstate"), "{\"serial\": 1}").unwrap();
        let l = load(&d, policy(100, 1024)).unwrap();
        let paths: Vec<_> = l.files.iter().map(|f| f.path.as_str()).collect();
        assert_eq!(paths, vec!["README.md", "src/main.rs"]);
        assert_eq!(l.skipped, 2);
        assert!(write(&d, "infra/terraform.tfstate", "{}")
            .unwrap_err()
            .contains("state file"));
        assert!(is_state_file("a/b.tfstate.backup") && !is_state_file("main.tf"));
        assert!(!l.truncated);
    }

    #[test]
    fn respects_the_file_limit() {
        let d = tmp("limit");
        for i in 0..5 {
            fs::write(d.join(format!("f{i}.txt")), "x").unwrap();
        }
        let l = load(&d, policy(3, 1024)).unwrap();
        assert_eq!(l.files.len(), 3);
        assert!(l.truncated);
    }

    #[cfg(unix)]
    #[test]
    fn refuses_writes_through_symlinks_that_leave_the_root() {
        let base = std::env::temp_dir().join(format!("dxtutor-ws-link-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let (root, out) = (base.join("ws"), base.join("outside"));
        fs::create_dir_all(root.join("src")).unwrap();
        fs::create_dir_all(&out).unwrap();
        std::os::unix::fs::symlink(&out, root.join("docs")).unwrap();
        std::os::unix::fs::symlink(root.join("src"), root.join("alias")).unwrap();
        assert!(write(&root, "docs/authorized_keys", "x").is_err());
        assert!(!out.join("authorized_keys").exists());
        assert!(write(&root, "alias/ok.rs", "x").is_ok());
        assert!(write(&root, "new/dir/a.rs", "x").is_ok());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn refuses_paths_that_escape_the_root() {
        let root = Path::new("/tmp/ws");
        assert!(safe_join(root, "../etc/passwd").is_err());
        assert!(safe_join(root, "/etc/passwd").is_err());
        assert!(safe_join(root, "a/../../b").is_err());
        assert_eq!(safe_join(root, "a/b.rs").unwrap(), root.join("a/b.rs"));
    }

    #[test]
    fn writes_nested_files_and_deletes_them() {
        let d = tmp("write");
        write(&d, "deep/dir/x.txt", "hello").unwrap();
        assert_eq!(
            fs::read_to_string(d.join("deep/dir/x.txt")).unwrap(),
            "hello"
        );
        delete(&d, "deep/dir/x.txt").unwrap();
        assert!(!d.join("deep/dir/x.txt").exists());
        delete(&d, "deep/dir/x.txt").unwrap();
    }

    #[test]
    fn default_policy_is_the_public_contract() {
        let p = LoadPolicy::default();
        assert_eq!(p.max_files, 4000);
        assert_eq!(p.max_bytes, 768 * 1024);
        assert_eq!(p.max_total, 48 * 1024 * 1024);
    }

    #[test]
    fn respects_the_size_budget() {
        let d = tmp("budget");
        for i in 0..5 {
            fs::write(d.join(format!("f{i}.txt")), "x".repeat(100)).unwrap();
        }
        let l = load(
            &d,
            LoadPolicy {
                max_files: 100,
                max_bytes: 1024,
                max_total: 250,
            },
        )
        .unwrap();
        assert_eq!(l.files.len(), 2, "two files of 100 bytes fit in 250");
        assert!(l.truncated);
        assert_eq!(l.skipped, 3);
    }

    #[test]
    fn skips_the_folders_git_ignores_but_not_ignored_files_or_tracked_ones() {
        let d = tmp("gitignore");
        let git = |args: &[&str]| {
            std::process::Command::new("git")
                .args(["-c", "user.email=t@t", "-c", "user.name=t"])
                .args(args)
                .current_dir(&d)
                .output()
                .unwrap()
        };
        if !git(&["init", "-q"]).status.success() {
            eprintln!("skipped: no git");
            return;
        }
        fs::create_dir_all(d.join("src")).unwrap();
        fs::create_dir_all(d.join("out/deep")).unwrap();
        fs::create_dir_all(d.join("logs")).unwrap();
        fs::write(d.join(".gitignore"), "out/\n.env\nlogs/\n.dxtutor/\n").unwrap();
        fs::write(d.join("src/main.rs"), "fn main() {}\n").unwrap();
        fs::write(d.join(".env"), "A=1\n").unwrap();
        fs::write(d.join("out/deep/gen.js"), "x").unwrap();
        fs::create_dir_all(d.join(".dxtutor")).unwrap();
        fs::write(d.join(".dxtutor/arch.json"), "{}\n").unwrap();
        // a tracked file inside an ignored folder keeps the folder in the editor
        fs::write(d.join("logs/keep.md"), "kept\n").unwrap();
        fs::write(d.join("logs/run.log"), "noise\n").unwrap();
        git(&["add", "-f", "logs/keep.md"]);
        git(&["add", "-A"]);
        git(&["commit", "-qm", "init"]);
        let l = load(&d, policy(100, 1024)).unwrap();
        let paths: Vec<_> = l.files.iter().map(|f| f.path.as_str()).collect();
        assert!(!paths.iter().any(|p| p.starts_with("out/")), "{paths:?}");
        assert!(paths.contains(&".env"), "an ignored file stays: {paths:?}");
        assert!(paths.contains(&"logs/keep.md"), "{paths:?}");
        assert!(
            paths.contains(&".dxtutor/arch.json"),
            "the project's own files stay: {paths:?}"
        );
        assert_eq!(l.ignored_dirs, 1);
        // not a repository: nothing is ignored by git
        let plain = tmp("gitignore-plain");
        fs::create_dir_all(plain.join("out")).unwrap();
        fs::write(plain.join(".gitignore"), "out/\n").unwrap();
        fs::write(plain.join("out/gen.js"), "x").unwrap();
        let l = load(&plain, policy(100, 1024)).unwrap();
        assert!(l.files.iter().any(|f| f.path == "out/gen.js"));
        assert_eq!(l.ignored_dirs, 0);
    }

    #[test]
    fn open_workspace_applies_the_policy_limits() {
        let d = tmp("usecase-policy");
        for i in 0..5 {
            fs::write(d.join(format!("f{i}.txt")), "x").unwrap();
        }
        let policy = LoadPolicy {
            max_files: 3,
            max_bytes: 1024,
            max_total: u64::MAX,
        };
        let l = open_workspace(&d, policy).unwrap();
        assert_eq!(l.files.len(), 3, "a política do caso de uso é respeitada");
        assert!(l.truncated);
    }

    #[test]
    fn open_workspace_reports_not_a_directory_typed() {
        let d = tmp("usecase-notdir");
        let file = d.join("a.txt");
        fs::write(&file, "x").unwrap();
        let err = open_workspace(&file, LoadPolicy::default()).unwrap_err();
        assert!(matches!(err, OpenError::NotADirectory));
        // A mensagem na fronteira IPC mantém-se "not a folder".
        assert_eq!(err.to_string(), "not a folder");
    }

    #[test]
    fn open_workspace_reports_io_error_for_missing_root() {
        let missing = std::env::temp_dir().join("dxtutor-does-not-exist-xyz-123");
        let _ = fs::remove_dir_all(&missing);
        let err = open_workspace(&missing, LoadPolicy::default()).unwrap_err();
        assert!(matches!(err, OpenError::Io(_)));
    }
}
