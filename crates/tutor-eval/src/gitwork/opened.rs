//! The git of the folder the IDE opened (ADR-0012, the raw `git` of the UI → `git_*` commands): is it a
//! repository, where it sits in it, which files differ from `HEAD`, and the `HEAD` text of the ones the
//! editor needs as their «original». The page asked for these with `git rev-parse`, `git status` and
//! `git cat-file --batch` through the `exec`; here the backend runs them and parses the bytes.
//!
//! Read-only: nothing here changes the repository. `git status` runs with the process-wide hardening
//! (`git::harden_process_env`: no `core.fsmonitor`, no pager); `cat-file` never runs a textconv.

use std::io::{Read, Write};
use std::path::Path;
use std::process::{Command, Stdio};

use serde::Serialize;

/// The opened folder inside its repository.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Opened {
    /// where the folder sits in the repository (`apps/web/`), empty at its top
    pub prefix: String,
    /// what differs from `HEAD` under the folder
    pub entries: Vec<Entry>,
}

/// One entry of `git status --porcelain=v1`, under the opened folder.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    /// the two status columns (`" M"`, `"D "`, `"??"`, `"R "`…)
    pub xy: String,
    /// relative to the opened folder (the new path of a rename or copy)
    pub path: String,
}

fn git(root: &Path) -> Command {
    let mut c = Command::new("git");
    c.arg("-C").arg(root);
    c
}

/// The opened folder's place in its repository and its changes, or `None` when it is not inside a
/// repository's work tree (or git is missing).
pub fn opened(root: &Path) -> Option<Opened> {
    let inside = git(root)
        .args(["rev-parse", "--is-inside-work-tree"])
        .output()
        .ok()?;
    if !inside.status.success() || String::from_utf8_lossy(&inside.stdout).trim() != "true" {
        return None;
    }
    let prefix = git(root)
        .args(["rev-parse", "--show-prefix"])
        .output()
        .ok()?;
    let prefix = String::from_utf8_lossy(&prefix.stdout).trim().to_string();
    let status = git(root)
        .args(["status", "--porcelain=v1", "-z", "--untracked-files=all"])
        .output()
        .ok()?;
    let entries = if status.status.success() {
        parse_status(&status.stdout, &prefix)
    } else {
        Vec::new()
    };
    Some(Opened { prefix, entries })
}

/// The entries of `git status --porcelain=v1 -z` (paths from the repository's top) under `prefix`, with the
/// prefix taken off. A rename or a copy is followed by its old path, which is skipped.
pub fn parse_status(out: &[u8], prefix: &str) -> Vec<Entry> {
    let parts: Vec<&[u8]> = out.split(|b| *b == 0).collect();
    let mut entries = Vec::new();
    let mut i = 0;
    while i < parts.len() {
        let e = parts[i];
        i += 1;
        if e.len() < 4 {
            continue;
        }
        let xy = String::from_utf8_lossy(&e[..2]).to_string();
        if xy.starts_with('R') || xy.starts_with('C') {
            i += 1;
        }
        let path = String::from_utf8_lossy(&e[3..]).to_string();
        let Some(rel) = path.strip_prefix(prefix) else {
            continue;
        };
        if rel.is_empty() {
            continue;
        }
        entries.push(Entry {
            xy,
            path: rel.to_string(),
        });
    }
    entries
}

/// The `HEAD` text of each path (relative to the opened folder), in order: `None` when the path is not a
/// file in `HEAD`. Bytes that are not UTF-8 are replaced (U+FFFD), as the editor's files are text.
pub fn heads(root: &Path, paths: &[String]) -> Vec<Option<String>> {
    let mut out: Vec<Option<String>> = vec![None; paths.len()];
    // `cat-file --batch` reads one request per line: a path with a line break goes on its own
    let (batch, single): (Vec<usize>, Vec<usize>) =
        (0..paths.len()).partition(|&i| !paths[i].contains('\n'));
    if !batch.is_empty() {
        let stdin: String = batch
            .iter()
            .map(|&i| format!("HEAD:./{}\n", paths[i]))
            .collect();
        if let Some(found) =
            run_batch(root, stdin.as_bytes()).and_then(|o| parse_batch(&o, batch.len()))
        {
            for (j, &i) in batch.iter().enumerate() {
                out[i] = found[j]
                    .as_deref()
                    .map(|b| String::from_utf8_lossy(b).to_string());
            }
        }
    }
    for i in single {
        let spec = format!("HEAD:./{}", paths[i]);
        if let Ok(o) = git(root).args(["cat-file", "blob"]).arg(spec).output() {
            if o.status.success() {
                out[i] = Some(String::from_utf8_lossy(&o.stdout).to_string());
            }
        }
    }
    out
}

fn run_batch(root: &Path, stdin: &[u8]) -> Option<Vec<u8>> {
    let mut child = git(root)
        .args(["cat-file", "--batch"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut input = child.stdin.take()?;
    let data = stdin.to_vec();
    // writing and reading at once: a large answer would fill the pipe while the requests are still going in
    let writer = std::thread::spawn(move || {
        let _ = input.write_all(&data);
    });
    let mut out = Vec::new();
    child.stdout.take()?.read_to_end(&mut out).ok()?;
    let _ = writer.join();
    child.wait().ok()?.success().then_some(out)
}

/// The content of each of the `n` answers of `git cat-file --batch` (`<oid> <type> <size>\n<bytes>\n`, or
/// `<request> missing\n`), in order: `None` for a missing path or one that is not a blob (a folder). `None`
/// as a whole when the output is not `n` well-formed answers.
pub fn parse_batch(out: &[u8], n: usize) -> Option<Vec<Option<Vec<u8>>>> {
    let mut res = Vec::with_capacity(n);
    let mut i = 0;
    while res.len() < n {
        let nl = i + out[i..].iter().position(|b| *b == b'\n')?;
        let head = String::from_utf8_lossy(&out[i..nl]).to_string();
        i = nl + 1;
        if head.ends_with(" missing") || head.ends_with(" ambiguous") {
            res.push(None);
            continue;
        }
        let mut f = head.split(' ');
        let (oid, kind, size) = (f.next()?, f.next()?, f.next()?);
        if f.next().is_some()
            || !(40..=64).contains(&oid.len())
            || !oid.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return None;
        }
        let size: usize = size.parse().ok()?;
        if i + size >= out.len() || out[i + size] != b'\n' {
            return None;
        }
        res.push((kind == "blob").then(|| out[i..i + size].to_vec()));
        i += size + 1;
    }
    (i == out.len()).then_some(res)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn g(dir: &Path, args: &[&str]) {
        let ok = Command::new("git")
            .args([
                "-c",
                "user.email=t@t",
                "-c",
                "user.name=t",
                "-c",
                "commit.gpgsign=false",
            ])
            .args(args)
            .current_dir(dir)
            .output()
            .expect("git")
            .status
            .success();
        assert!(ok, "git {args:?}");
    }

    fn has_git() -> bool {
        Command::new("git").arg("--version").output().is_ok()
    }

    #[test]
    fn the_status_is_cut_to_the_folder_and_skips_the_old_path_of_a_rename() {
        let out = b" M apps/web/a.ts\0R  apps/web/new.ts\0apps/web/old.ts\0?? apps/web/n e w.ts\0 M other/b.rs\0D  apps/web/gone.ts\0";
        let e = parse_status(out, "apps/web/");
        let got: Vec<(&str, &str)> = e.iter().map(|e| (e.xy.as_str(), e.path.as_str())).collect();
        assert_eq!(
            got,
            [
                (" M", "a.ts"),
                ("R ", "new.ts"),
                ("??", "n e w.ts"),
                ("D ", "gone.ts")
            ]
        );
        // at the top every entry counts, and the old path of a copy is skipped too
        let e = parse_status(b"C  b.rs\0a.rs\0 M c.rs\0", "");
        assert_eq!(
            e.iter().map(|e| e.path.as_str()).collect::<Vec<_>>(),
            ["b.rs", "c.rs"]
        );
    }

    #[test]
    fn a_batch_that_does_not_match_is_refused() {
        let oid = "a".repeat(40);
        let ok = format!("{oid} blob 2\nhi\nx missing\n{oid} tree 0\n\n");
        assert_eq!(
            parse_batch(ok.as_bytes(), 3),
            Some(vec![Some(b"hi".to_vec()), None, None])
        );
        assert_eq!(
            parse_batch(format!("{oid} blob 5\nhi\n").as_bytes(), 1),
            None,
            "short content"
        );
        assert_eq!(
            parse_batch(format!("{oid} blob 2\nhi\nextra").as_bytes(), 1),
            None,
            "trailing bytes"
        );
        assert_eq!(parse_batch(b"not an answer\n", 1), None);
        assert_eq!(parse_batch(b"", 1), None);
    }

    #[test]
    fn a_real_repository_gives_the_changes_and_the_head_texts() {
        if !has_git() {
            return;
        }
        let tmp = tempfile::tempdir().unwrap();
        let d = tmp.path();
        g(d, &["init", "-q", "-b", "main"]);
        fs::create_dir_all(d.join("web/src")).unwrap();
        fs::write(d.join("web/src/a.ts"), "export const a = \"olá — ✓ 😀\";\n").unwrap();
        fs::write(d.join("web/no-newline.txt"), "last line").unwrap();
        fs::write(d.join("web/empty.txt"), "").unwrap();
        fs::write(d.join("web/bin.dat"), [0x66, 0xff, 0xfe, 0x0a, 0x00]).unwrap();
        fs::write(d.join("web/gone.txt"), "bye\n").unwrap();
        fs::write(d.join("top.rs"), "fn main() {}\n").unwrap();
        g(d, &["add", "-A"]);
        g(d, &["commit", "-qm", "init"]);
        fs::write(d.join("web/src/a.ts"), "changed\n").unwrap();
        fs::remove_file(d.join("web/gone.txt")).unwrap();
        fs::write(d.join("web/new.txt"), "new\n").unwrap();
        fs::write(d.join("top.rs"), "fn main() { }\n").unwrap();

        assert_eq!(
            opened(&d.join("web/src/../..").join("nowhere")),
            None,
            "a folder that is not there"
        );
        let outside = tempfile::tempdir().unwrap();
        assert_eq!(opened(outside.path()), None, "not a repository");

        let o = opened(&d.join("web")).expect("a repository");
        assert_eq!(o.prefix, "web/");
        let mut got: Vec<(String, String)> = o
            .entries
            .iter()
            .map(|e| (e.xy.clone(), e.path.clone()))
            .collect();
        got.sort();
        assert_eq!(
            got,
            [
                (" D".into(), "gone.txt".into()),
                (" M".into(), "src/a.ts".into()),
                ("??".into(), "new.txt".into())
            ],
            "only the folder's, without the prefix (top.rs is outside it)"
        );

        let paths: Vec<String> = [
            "src/a.ts",
            "no-newline.txt",
            "empty.txt",
            "bin.dat",
            "gone.txt",
            "new.txt",
            "src",
            "a\nb",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        let h = heads(&d.join("web"), &paths);
        assert_eq!(
            h[0].as_deref(),
            Some("export const a = \"olá — ✓ 😀\";\n"),
            "UTF-8 whole"
        );
        assert_eq!(h[1].as_deref(), Some("last line"));
        assert_eq!(h[2].as_deref(), Some(""));
        assert_eq!(
            h[3].as_deref(),
            Some("f\u{fffd}\u{fffd}\n\0"),
            "binary bytes replaced, as the exec gave them"
        );
        assert_eq!(
            h[4].as_deref(),
            Some("bye\n"),
            "a deleted file still has its HEAD"
        );
        assert_eq!(h[5], None, "a new file is not in HEAD");
        assert_eq!(h[6], None, "a folder is not a file");
        assert_eq!(h[7], None, "a path with a line break that is not in HEAD");
        assert!(heads(&d.join("web"), &[]).is_empty());
    }

    #[test]
    fn a_path_with_a_line_break_is_read_on_its_own() {
        if !has_git() {
            return;
        }
        let tmp = tempfile::tempdir().unwrap();
        let d = tmp.path();
        g(d, &["init", "-q", "-b", "main"]);
        fs::write(d.join("a\nb.txt"), "odd\n").unwrap();
        fs::write(d.join("c.txt"), "plain\n").unwrap();
        g(d, &["add", "-A"]);
        g(d, &["commit", "-qm", "init"]);
        let h = heads(d, &["a\nb.txt".to_string(), "c.txt".to_string()]);
        assert_eq!(h, [Some("odd\n".to_string()), Some("plain\n".to_string())]);
    }
}
