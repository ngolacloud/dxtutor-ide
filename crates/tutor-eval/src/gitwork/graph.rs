//! The commit graph the Source Control and the Commit Graph draw (ADR-0012, the raw `git` of the UI →
//! `git_*` commands): the checked-out branch, the last commits of every ref with the files each one
//! touched, the branches and the tags. The page ran `git rev-parse`, `git log` and two `git for-each-ref`
//! through the `exec` and parsed their text; here the backend runs them and gives the records. Laying
//! the commits out on branches stays in the page (`syncGit`). Read-only.

use std::path::Path;
use std::process::Command;

use serde::Serialize;

/// The graph's raw records, newest commit first.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Graph {
    /// `git rev-parse --abbrev-ref HEAD`: the branch, or `HEAD` when detached or before the first commit
    pub head: String,
    pub commits: Vec<Commit>,
    pub branches: Vec<Ref>,
    pub tags: Vec<Ref>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub hash: String,
    pub parents: Vec<String>,
    pub author: String,
    /// seconds since the epoch (the author date)
    pub time: i64,
    pub subject: String,
    /// the paths the commit touched (from the repository's top)
    pub files: Vec<String>,
}

/// A branch or a tag: the commit it names (an annotated tag peeled to its commit).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ref {
    pub name: String,
    pub sha: String,
}

/// How many commits the graph reads (as the page did).
pub const MAX_COMMITS: usize = 400;

fn out(root: &Path, args: &[&str]) -> (bool, String) {
    match Command::new("git").arg("-C").arg(root).args(args).output() {
        Ok(o) => (
            o.status.success(),
            String::from_utf8_lossy(&o.stdout).to_string(),
        ),
        Err(_) => (false, String::new()),
    }
}

/// The graph of the repository `root` is in. A repository without commits has no commits nor refs and a
/// `head` of `HEAD` (what git says before the first commit).
pub fn graph(root: &Path, max: usize) -> Graph {
    let mut head = out(root, &["rev-parse", "--abbrev-ref", "HEAD"])
        .1
        .trim()
        .to_string();
    // «HEAD» is a detached HEAD, or a branch with no commit yet (a repository just made): that one has a name
    if head == "HEAD" {
        let branch = out(root, &["symbolic-ref", "--short", "-q", "HEAD"]);
        if branch.0 && !branch.1.trim().is_empty() {
            head = branch.1.trim().to_string();
        }
    }
    let n = max.to_string();
    let [skip, all] = crate::git::ALL_REFS;
    let log = out(
        root,
        &[
            "log",
            skip,
            all,
            "--date-order",
            "-n",
            &n,
            "--name-only",
            "--format=%x1e%H%x1f%P%x1f%an%x1f%at%x1f%s",
        ],
    );
    let heads = out(
        root,
        &[
            "for-each-ref",
            "--format=%(refname:short)%1f%(objectname)",
            "refs/heads",
        ],
    );
    let tags = out(
        root,
        &[
            "for-each-ref",
            "--format=%(refname:short)%1f%(objectname)%1f%(*objectname)",
            "refs/tags",
        ],
    );
    Graph {
        head,
        commits: if log.0 { parse_log(&log.1) } else { Vec::new() },
        branches: if heads.0 {
            parse_refs(&heads.1)
        } else {
            Vec::new()
        },
        tags: if tags.0 {
            parse_refs(&tags.1)
        } else {
            Vec::new()
        },
    }
}

/// The records of `git log --name-only --format=%x1e%H%x1f%P%x1f%an%x1f%at%x1f%s`: each starts with a record
/// separator, the fields are unit-separated and the file names follow on their own lines.
pub fn parse_log(s: &str) -> Vec<Commit> {
    s.split('\x1e')
        .map(str::trim)
        .filter(|r| !r.is_empty())
        .filter_map(|r| {
            let mut lines = r.lines();
            let mut f = lines.next()?.split('\x1f');
            let hash = f.next()?.trim().to_string();
            if hash.is_empty() {
                return None;
            }
            let parents = f
                .next()
                .unwrap_or("")
                .split_whitespace()
                .map(str::to_string)
                .collect();
            let author = f.next().unwrap_or("").to_string();
            let time = f.next().unwrap_or("").trim().parse().unwrap_or(0);
            let subject = f.next().unwrap_or("").to_string();
            let files = lines
                .map(str::trim)
                .filter(|l| !l.is_empty())
                .map(str::to_string)
                .collect();
            Some(Commit {
                hash,
                parents,
                author,
                time,
                subject,
                files,
            })
        })
        .collect()
}

/// The lines of `git for-each-ref --format=%(refname:short)%1f%(objectname)[%1f%(*objectname)]`: the peeled
/// object, when there is one (an annotated tag), is the commit.
pub fn parse_refs(s: &str) -> Vec<Ref> {
    s.lines()
        .filter_map(|l| {
            let mut f = l.split('\x1f');
            let name = f.next()?.trim();
            let object = f.next()?.trim();
            let peeled = f.next().map(str::trim).filter(|p| !p.is_empty());
            (!name.is_empty() && !object.is_empty()).then(|| Ref {
                name: name.to_string(),
                sha: peeled.unwrap_or(object).to_string(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn g(dir: &Path, args: &[&str]) -> String {
        let o = Command::new("git")
            .args([
                "-c",
                "user.email=t@t",
                "-c",
                "user.name=Ana Sá",
                "-c",
                "commit.gpgsign=false",
                "-c",
                "tag.gpgsign=false",
            ])
            .args(args)
            .current_dir(dir)
            .env("GIT_AUTHOR_DATE", "1700000000 +0000")
            .env("GIT_COMMITTER_DATE", "1700000000 +0000")
            .output()
            .expect("git");
        assert!(
            o.status.success(),
            "git {args:?}: {}",
            String::from_utf8_lossy(&o.stderr)
        );
        String::from_utf8_lossy(&o.stdout).trim().to_string()
    }

    fn has_git() -> bool {
        Command::new("git").arg("--version").output().is_ok()
    }

    #[test]
    fn a_new_repository_is_on_its_branch_and_a_detached_head_is_not() {
        if !has_git() {
            return;
        }
        let d = tempfile::tempdir().unwrap();
        let said = crate::git::init(d.path()).unwrap();
        assert!(said.contains(".git"), "{said}");
        let new = graph(d.path(), 10);
        assert_eq!((new.head.as_str(), new.commits.len()), ("main", 0));
        g(d.path(), &["commit", "-q", "--allow-empty", "-m", "one"]);
        assert_eq!(graph(d.path(), 10).head, "main");
        g(d.path(), &["checkout", "-q", "--detach"]);
        assert_eq!(graph(d.path(), 10).head, "HEAD");
        assert!(crate::git::init(&d.path().join("missing")).is_err());
    }

    #[test]
    fn the_log_records_and_the_refs_are_parsed() {
        let log = "\x1eaaa\x1fbbb ccc\x1fAna\x1f1700000000\x1fMerge x: y\n\nsrc/a.rs\nREADME.md\n\x1ebbb\x1f\x1fRui\x1f17\x1f\n";
        let c = parse_log(log);
        assert_eq!(c.len(), 2);
        assert_eq!(c[0].parents, ["bbb", "ccc"]);
        assert_eq!(c[0].subject, "Merge x: y");
        assert_eq!(c[0].files, ["src/a.rs", "README.md"]);
        assert_eq!(
            (c[1].parents.len(), c[1].time, c[1].subject.as_str()),
            (0, 17, "")
        );
        assert!(parse_log("").is_empty());
        let r = parse_refs("main\x1faaa\nv1\x1fttt\x1fccc\nv2\x1fddd\x1f\n\x1f\n");
        assert_eq!(
            r,
            [
                Ref {
                    name: "main".into(),
                    sha: "aaa".into()
                },
                Ref {
                    name: "v1".into(),
                    sha: "ccc".into()
                },
                Ref {
                    name: "v2".into(),
                    sha: "ddd".into()
                }
            ]
        );
    }

    #[test]
    fn a_real_repository_gives_its_graph() {
        if !has_git() {
            return;
        }
        let tmp = tempfile::tempdir().unwrap();
        let d = tmp.path();
        g(d, &["init", "-q", "-b", "main"]);
        let empty = graph(d, MAX_COMMITS);
        assert_eq!(
            (
                empty.head.as_str(),
                empty.commits.len(),
                empty.branches.len()
            ),
            ("main", 0, 0),
            "before the first commit the branch has its name"
        );

        fs::create_dir_all(d.join("src")).unwrap();
        fs::write(d.join("src/a.rs"), "a\n").unwrap();
        g(d, &["add", "-A"]);
        g(d, &["commit", "-qm", "first: olá"]);
        let first = g(d, &["rev-parse", "HEAD"]);
        g(d, &["tag", "-a", "v1", "-m", "Release v1"]);
        g(d, &["tag", "light"]);
        g(d, &["checkout", "-qb", "develop"]);
        fs::write(d.join("b.txt"), "b\n").unwrap();
        g(d, &["add", "-A"]);
        g(d, &["commit", "-qm", "second"]);
        let second = g(d, &["rev-parse", "HEAD"]);

        let gr = graph(&d.join("src"), MAX_COMMITS);
        assert_eq!(gr.head, "develop");
        assert_eq!(
            gr.commits
                .iter()
                .map(|c| c.hash.as_str())
                .collect::<Vec<_>>(),
            [second.as_str(), first.as_str()]
        );
        assert_eq!(gr.commits[0].parents, std::slice::from_ref(&first));
        assert_eq!(
            gr.commits[0].files,
            ["b.txt"],
            "paths from the repository's top, even from a subfolder"
        );
        assert_eq!(gr.commits[1].files, ["src/a.rs"]);
        assert_eq!(
            (gr.commits[1].author.as_str(), gr.commits[1].time),
            ("Ana Sá", 1_700_000_000)
        );
        assert_eq!(gr.commits[1].subject, "first: olá");
        let mut b: Vec<(&str, &str)> = gr
            .branches
            .iter()
            .map(|r| (r.name.as_str(), r.sha.as_str()))
            .collect();
        b.sort();
        assert_eq!(b, [("develop", second.as_str()), ("main", first.as_str())]);
        let t: Vec<(&str, &str)> = gr
            .tags
            .iter()
            .map(|r| (r.name.as_str(), r.sha.as_str()))
            .collect();
        assert_eq!(
            t,
            [("light", first.as_str()), ("v1", first.as_str())],
            "the annotated tag peeled to its commit"
        );
        assert_eq!(graph(d, 1).commits.len(), 1, "at most `max`");

        g(d, &["checkout", "-q", "--detach", &first]);
        assert_eq!(graph(d, MAX_COMMITS).head, "HEAD", "detached");
        let outside = tempfile::tempdir().unwrap();
        let none = graph(outside.path(), MAX_COMMITS);
        assert!(none.commits.is_empty() && none.branches.is_empty() && none.tags.is_empty());
    }
}
