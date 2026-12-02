//! What F5 can debug in a folder, and how each one is built (Run and Debug).
//!
//! Before, F5 only knew a `Cargo.toml` at the root of the folder and assumed `target/debug/<bin>`; anything else
//! asked for a path, with no hint. Now the backend lists the programs: every binary and example of the Cargo
//! packages in the folder (through `cargo metadata`, so workspaces, subfolders and `CARGO_TARGET_DIR` count), every
//! `main` package of a Go module (built without optimisations, so the debugger sees the variables), and — when there
//! is neither — the executables already in the folder. The build command is the backend's: the UI asks for a target by
//! its id and never sends a command.

use std::collections::{BTreeSet, HashMap};
use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;
use serde_json::Value;

/// A program F5 can debug.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    /// stable: what the UI sends back to build it
    pub id: String,
    /// `cargo`, `cargo-example`, `go`, `exe`
    pub kind: String,
    /// what the person reads (`app`, `app (example)`, `./cmd/server`)
    pub label: String,
    /// the executable the debugger launches
    pub program: String,
    /// where the build runs (and where the program starts)
    pub cwd: String,
    /// the build, argv; none = already built
    pub build: Option<Vec<String>>,
}

/// Folders never looked into.
const SKIP: &[&str] = &[
    ".git",
    "target",
    "node_modules",
    "vendor",
    ".venv",
    "venv",
    "__pycache__",
    ".dxtutor",
    "dist",
    "build",
];

/// The files called `name` at the root and up to `depth` folders down (the root's first).
fn manifests(root: &Path, name: &str, depth: usize) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let mut level = vec![root.to_path_buf()];
    for d in 0..=depth {
        let mut next = Vec::new();
        for dir in level {
            let f = dir.join(name);
            if f.is_file() {
                out.push(f);
            }
            if d == depth {
                continue;
            }
            let Ok(rd) = std::fs::read_dir(&dir) else {
                continue;
            };
            let mut subs: Vec<PathBuf> = rd
                .flatten()
                .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
                .filter(|e| {
                    let n = e.file_name().to_string_lossy().to_string();
                    !n.starts_with('.') && !SKIP.contains(&n.as_str())
                })
                .map(|e| e.path())
                .collect();
            subs.sort();
            next.extend(subs);
        }
        level = next;
    }
    out
}

fn run(argv: &[&str], cwd: &Path, env: &HashMap<String, String>) -> Option<String> {
    let mut c = Command::new(argv[0]);
    c.args(&argv[1..]).current_dir(cwd);
    if !env.is_empty() {
        c.env_clear().envs(env);
    }
    let o = c.output().ok()?;
    o.status
        .success()
        .then(|| String::from_utf8_lossy(&o.stdout).to_string())
}

fn rel(root: &Path, p: &Path) -> String {
    p.strip_prefix(root).unwrap_or(p).display().to_string()
}

/// The binaries and examples of the Cargo packages in `meta` (`cargo metadata --no-deps`).
pub fn cargo_targets(root: &Path, meta: &Value, exe_suffix: &str) -> Vec<Target> {
    let tdir = meta["target_directory"].as_str().unwrap_or_default();
    let mut out = Vec::new();
    for p in meta["packages"].as_array().into_iter().flatten() {
        let (Some(pkg), Some(manifest)) = (p["name"].as_str(), p["manifest_path"].as_str()) else {
            continue;
        };
        for t in p["targets"].as_array().into_iter().flatten() {
            let kinds: Vec<&str> = t["kind"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .collect();
            let Some(name) = t["name"].as_str() else {
                continue;
            };
            let (kind, flag, dir, label) = if kinds.contains(&"bin") {
                ("cargo", "--bin", "debug".to_string(), name.to_string())
            } else if kinds.contains(&"example") {
                (
                    "cargo-example",
                    "--example",
                    "debug/examples".to_string(),
                    format!("{name} (example)"),
                )
            } else {
                continue;
            };
            let program = Path::new(tdir)
                .join(&dir)
                .join(format!("{name}{exe_suffix}"));
            let mdir = Path::new(manifest).parent().unwrap_or(root);
            out.push(Target {
                id: format!("{kind}:{}:{name}", rel(root, Path::new(manifest))),
                kind: kind.into(),
                label: if mdir == root {
                    label
                } else {
                    format!("{label} · {}", rel(root, mdir))
                },
                program: program.display().to_string(),
                cwd: mdir.display().to_string(),
                build: Some(
                    [
                        "cargo",
                        "build",
                        "--manifest-path",
                        manifest,
                        "-p",
                        pkg,
                        flag,
                        name,
                    ]
                    .iter()
                    .map(|s| s.to_string())
                    .collect(),
                ),
            });
        }
    }
    out
}

/// The `main` packages of a Go module (`go list -f '{{if eq .Name "main"}}{{.ImportPath}}|{{.Dir}}{{end}}' ./...`),
/// built without optimisations into `bin_dir`.
pub fn go_targets(
    root: &Path,
    module_dir: &Path,
    listing: &str,
    bin_dir: &Path,
    exe_suffix: &str,
) -> Vec<Target> {
    listing
        .lines()
        .filter_map(|l| l.split_once('|'))
        .map(|(import, dir)| {
            let base = import.rsplit('/').next().unwrap_or(import);
            // two packages may share a last segment: the program's name carries a short hash of the import path
            let h = {
                use sha2::{Digest, Sha256};
                let d = Sha256::digest(import.as_bytes());
                d[..3]
                    .iter()
                    .map(|b| format!("{b:02x}"))
                    .collect::<String>()
            };
            let program = bin_dir.join(format!("{base}-{h}{exe_suffix}"));
            let r = rel(root, Path::new(dir));
            Target {
                id: format!("go:{import}"),
                kind: "go".into(),
                label: if r.is_empty() {
                    format!("{base} (go)")
                } else {
                    format!("./{r}")
                },
                program: program.display().to_string(),
                cwd: module_dir.display().to_string(),
                build: Some(
                    [
                        "go",
                        "build",
                        "-gcflags=all=-N -l",
                        "-o",
                        &program.display().to_string(),
                        import,
                    ]
                    .iter()
                    .map(|s| s.to_string())
                    .collect(),
                ),
            }
        })
        .collect()
}

/// Is `p` a native executable (ELF or Mach-O, with the executable bit)?
fn native_executable(p: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let Ok(m) = p.metadata() else { return false };
        if !m.is_file() || m.permissions().mode() & 0o111 == 0 {
            return false;
        }
    }
    let mut head = [0u8; 4];
    let ok = std::fs::File::open(p)
        .and_then(|mut f| std::io::Read::read_exact(&mut f, &mut head))
        .is_ok();
    ok && (head == [0x7f, b'E', b'L', b'F']
        || head == [0xcf, 0xfa, 0xed, 0xfe]
        || head == [0xce, 0xfa, 0xed, 0xfe])
}

/// The executables already in the folder (3 levels, at most 30), when nothing else can be built.
pub fn executables(root: &Path) -> Vec<Target> {
    let mut out = Vec::new();
    let mut level = vec![root.to_path_buf()];
    for _ in 0..3 {
        let mut next = Vec::new();
        for dir in level {
            let Ok(rd) = std::fs::read_dir(&dir) else {
                continue;
            };
            let mut es: Vec<_> = rd.flatten().collect();
            es.sort_by_key(|e| e.file_name());
            for e in es {
                let p = e.path();
                let n = e.file_name().to_string_lossy().to_string();
                if e.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                    if !n.starts_with('.') && !SKIP.contains(&n.as_str()) {
                        next.push(p);
                    }
                } else if native_executable(&p) && out.len() < 30 {
                    out.push(Target {
                        id: format!("exe:{}", rel(root, &p)),
                        kind: "exe".into(),
                        label: rel(root, &p),
                        program: p.display().to_string(),
                        cwd: root.display().to_string(),
                        build: None,
                    });
                }
            }
        }
        level = next;
    }
    out
}

/// What F5 can debug in `root`. `env` is the login shell's (empty: the process's); Go programs go to `bin_dir`.
pub fn targets(root: &Path, env: &HashMap<String, String>, bin_dir: &Path) -> Vec<Target> {
    let suffix = std::env::consts::EXE_SUFFIX;
    let mut out = Vec::new();
    let mut seen_pkgs = BTreeSet::new();
    for m in manifests(root, "Cargo.toml", 2) {
        let ms = m.display().to_string();
        // a member of a workspace already read is not read again
        if seen_pkgs.contains(&ms) {
            continue;
        }
        let Some(json) = run(
            &[
                "cargo",
                "metadata",
                "--no-deps",
                "--format-version",
                "1",
                "--manifest-path",
                &ms,
            ],
            root,
            env,
        ) else {
            continue;
        };
        let Ok(meta) = serde_json::from_str::<Value>(&json) else {
            continue;
        };
        for p in meta["packages"].as_array().into_iter().flatten() {
            if let Some(mp) = p["manifest_path"].as_str() {
                seen_pkgs.insert(mp.to_string());
            }
        }
        for t in cargo_targets(root, &meta, suffix) {
            if !out.iter().any(|o: &Target| o.id == t.id) {
                out.push(t);
            }
        }
    }
    for m in manifests(root, "go.mod", 2) {
        let dir = m.parent().unwrap_or(root);
        if let Some(l) = run(
            &[
                "go",
                "list",
                "-f",
                "{{if eq .Name \"main\"}}{{.ImportPath}}|{{.Dir}}{{end}}",
                "./...",
            ],
            dir,
            env,
        ) {
            out.extend(go_targets(root, dir, &l, bin_dir, suffix));
        }
    }
    if out.is_empty() {
        out = executables(root);
    }
    out
}

/// The result of building a target.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Built {
    pub ok: bool,
    /// the end of the build's output (both streams)
    pub out: String,
}

/// Builds `t` (its own command, in its own folder) with `env`.
pub fn build(t: &Target, env: &HashMap<String, String>) -> Built {
    let Some(argv) = &t.build else {
        return Built {
            ok: true,
            out: String::new(),
        };
    };
    if let Some(dir) = Path::new(&t.program).parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let mut c = Command::new(&argv[0]);
    c.args(&argv[1..]).current_dir(&t.cwd);
    if !env.is_empty() {
        c.env_clear().envs(env);
    }
    match c.output() {
        Ok(o) => {
            let mut s = String::from_utf8_lossy(&o.stdout).to_string();
            s.push_str(&String::from_utf8_lossy(&o.stderr));
            let tail: String = {
                let cs: Vec<char> = s.chars().collect();
                cs[cs.len().saturating_sub(4000)..].iter().collect()
            };
            Built {
                ok: o.status.success(),
                out: tail,
            }
        }
        Err(e) => Built {
            ok: false,
            out: format!("{}: {e}", argv[0]),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn cargo_binaries_and_examples_with_the_real_target_directory() {
        let root = Path::new("/w");
        let meta = json!({
            "target_directory": "/tmp/tgt",
            "packages": [
                {"name": "app", "manifest_path": "/w/Cargo.toml", "targets": [
                    {"name": "app", "kind": ["bin"]}, {"name": "app", "kind": ["lib"]}, {"name": "demo", "kind": ["example"]}
                ]},
                {"name": "tool", "manifest_path": "/w/crates/tool/Cargo.toml", "targets": [{"name": "tool", "kind": ["bin"]}]}
            ]
        });
        let ts = cargo_targets(root, &meta, "");
        assert_eq!(
            ts.iter().map(|t| t.label.as_str()).collect::<Vec<_>>(),
            ["app", "demo (example)", "tool · crates/tool"]
        );
        assert_eq!(ts[0].program, "/tmp/tgt/debug/app");
        assert_eq!(ts[1].program, "/tmp/tgt/debug/examples/demo");
        assert_eq!(ts[2].cwd, "/w/crates/tool");
        assert_eq!(
            ts[2].build.as_deref().unwrap(),
            [
                "cargo",
                "build",
                "--manifest-path",
                "/w/crates/tool/Cargo.toml",
                "-p",
                "tool",
                "--bin",
                "tool"
            ]
        );
        assert_eq!(ts[2].id, "cargo:crates/tool/Cargo.toml:tool");
    }

    #[test]
    fn go_main_packages_are_built_without_optimisations() {
        let root = Path::new("/w");
        let ts = go_targets(
            root,
            root,
            "example.com/shop|/w\nexample.com/shop/cmd/server|/w/cmd/server\n",
            Path::new("/data/bin"),
            "",
        );
        assert_eq!(
            ts.iter().map(|t| t.label.as_str()).collect::<Vec<_>>(),
            ["shop (go)", "./cmd/server"]
        );
        let b = ts[1].build.as_ref().unwrap();
        assert_eq!(&b[..3], ["go", "build", "-gcflags=all=-N -l"]);
        assert_eq!(b[4], ts[1].program);
        assert!(ts[1].program.starts_with("/data/bin/server-"));
        assert_ne!(ts[0].program, ts[1].program);
    }

    #[test]
    fn the_manifests_are_found_below_the_root_but_not_in_build_folders() {
        let t = tempfile::tempdir().unwrap();
        for p in [
            "Cargo.toml",
            "crates/a/Cargo.toml",
            "target/x/Cargo.toml",
            "node_modules/m/Cargo.toml",
            "a/b/c/Cargo.toml",
        ] {
            let f = t.path().join(p);
            std::fs::create_dir_all(f.parent().unwrap()).unwrap();
            std::fs::write(f, "").unwrap();
        }
        let found: Vec<String> = manifests(t.path(), "Cargo.toml", 2)
            .iter()
            .map(|p| rel(t.path(), p))
            .collect();
        assert_eq!(found, ["Cargo.toml", "crates/a/Cargo.toml"]);
    }

    #[test]
    fn the_folders_executables_when_nothing_builds() {
        let t = tempfile::tempdir().unwrap();
        let elf = t.path().join("out/prog");
        std::fs::create_dir_all(elf.parent().unwrap()).unwrap();
        std::fs::write(&elf, b"\x7fELF....").unwrap();
        std::fs::write(t.path().join("script.sh"), "#!/bin/sh\n").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            for f in [&elf, &t.path().join("script.sh")] {
                std::fs::set_permissions(f, std::fs::Permissions::from_mode(0o755)).unwrap();
            }
        }
        let ts = executables(t.path());
        assert_eq!(
            ts.iter().map(|t| t.label.as_str()).collect::<Vec<_>>(),
            ["out/prog"]
        );
        assert!(ts[0].build.is_none());
    }

    /// A real Cargo workspace: `cargo metadata` reads it, a member is not read twice, and the build makes the program.
    #[test]
    fn a_real_cargo_workspace() {
        if Command::new("cargo").arg("--version").output().is_err() {
            return;
        }
        let t = tempfile::tempdir().unwrap();
        let w = |p: &str, s: &str| {
            let f = t.path().join(p);
            std::fs::create_dir_all(f.parent().unwrap()).unwrap();
            std::fs::write(f, s).unwrap();
        };
        w(
            "Cargo.toml",
            "[workspace]\nmembers = [\"crates/hello\"]\nresolver = \"2\"\n",
        );
        w(
            "crates/hello/Cargo.toml",
            "[package]\nname = \"hello\"\nversion = \"0.1.0\"\nedition = \"2021\"\n",
        );
        w(
            "crates/hello/src/main.rs",
            "fn main() { println!(\"hi\"); }\n",
        );
        let env: HashMap<String, String> = std::env::vars()
            .filter(|(k, _)| k != "CARGO_TARGET_DIR")
            .collect();
        let ts = targets(t.path(), &env, &t.path().join("bin"));
        assert_eq!(ts.len(), 1, "{ts:?}");
        assert_eq!(ts[0].label, "hello · crates/hello");
        assert_eq!(
            ts[0].program,
            t.path().join("target/debug/hello").display().to_string()
        );
        let b = build(&ts[0], &env);
        assert!(b.ok, "{}", b.out);
        assert!(Path::new(&ts[0].program).is_file());
    }
}
