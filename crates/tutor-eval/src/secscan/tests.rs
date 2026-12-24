use super::*;
use serde_json::json;
use std::process::Command;

fn lines(v: &[&str]) -> Vec<(usize, String)> {
    v.iter()
        .enumerate()
        .map(|(i, s)| (i + 1, s.to_string()))
        .collect()
}

fn rules_hit(file: &str, text: &str) -> Vec<String> {
    check_lines(file, &lines(&[text]))
        .into_iter()
        .map(|f| format!("{} {}", f.rule, f.severity))
        .collect()
}

#[test]
fn the_added_lines_of_a_diff_with_their_numbers() {
    let diff = "diff --git a/src/a.py b/src/a.py\nindex 1..2 100644\n--- a/src/a.py\n+++ b/src/a.py\n@@ -3,0 +4,2 @@ def f():\n+    x = 1\n+    y = 2\n@@ -10 +12 @@\n-old\n+new\ndiff --git a/gone.txt b/gone.txt\n--- a/gone.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-bye\n";
    let a = added_lines(diff);
    assert_eq!(
        a["src/a.py"],
        vec![
            (4, "    x = 1".into()),
            (5, "    y = 2".into()),
            (12, "new".into())
        ]
    );
    assert!(!a.contains_key("gone.txt"));
}

#[test]
fn our_rules_find_the_usual_sinks_and_leave_the_safe_idioms() {
    // exploitable as written: high
    for (file, text, rule) in [
        (
            "app/run.py",
            "subprocess.run(cmd, shell=True)",
            "py-shell-true",
        ),
        ("app/run.py", "os.system(f\"ping {host}\")", "py-os-system"),
        ("app/run.py", "result = eval(request.args['x'])", "py-eval"),
        (
            "app/db.py",
            "cur.execute(f\"SELECT * FROM u WHERE id={uid}\")",
            "py-sql",
        ),
        (
            "app/db.py",
            "cur.execute(\"SELECT * FROM u WHERE id=%s\" % uid)",
            "py-sql",
        ),
        ("app/net.py", "requests.get(url, verify=False)", "py-tls"),
        (
            "web/api.ts",
            "db.query(`SELECT * FROM users WHERE id = ${req.params.id}`)",
            "js-sql",
        ),
        ("web/api.js", "exec(`convert ${file} out.png`)", "js-exec"),
        (
            "web/api.js",
            "https.request({ rejectUnauthorized: false })",
            "js-tls",
        ),
        ("web/x.js", "const f = new Function(body)", "js-function"),
        (
            "src/db.rs",
            "conn.execute(&format!(\"DELETE FROM t WHERE id = {id}\"), [])?;",
            "rs-sql",
        ),
        ("src/net.rs", ".danger_accept_invalid_certs(true)", "rs-tls"),
        (
            "cmd/db.go",
            "rows, err := db.Query(fmt.Sprintf(\"SELECT * FROM t WHERE n = '%s'\", n))",
            "go-sql",
        ),
        (
            "cmd/net.go",
            "tls.Config{InsecureSkipVerify: true}",
            "go-tls",
        ),
        (
            "src/Dao.java",
            "st.executeQuery(\"SELECT * FROM t WHERE n = '\" + name + \"'\");",
            "jv-sql",
        ),
        (
            "www/i.php",
            "mysqli_query($db, \"SELECT * FROM t WHERE id=\" . $_GET['id']);",
            "php-sql",
        ),
    ] {
        assert_eq!(
            rules_hit(file, text),
            vec![format!("{rule} high")],
            "{file}: {text}"
        );
    }
    // worth a look, but not blocking
    for (file, text, rule) in [
        ("web/v.ts", "el.innerHTML = name", "js-html"),
        (
            "web/v.ts",
            "const token = Math.random().toString(36)",
            "js-random-secret",
        ),
        ("app/s.py", "data = pickle.loads(blob)", "py-pickle"),
        ("app/s.py", "cfg = yaml.load(text)", "py-yaml"),
        (
            "src/sh.rs",
            "Command::new(\"sh\").arg(\"-c\").arg(line)",
            "rs-shell",
        ),
    ] {
        assert_eq!(
            rules_hit(file, text),
            vec![format!("{rule} medium")],
            "{file}: {text}"
        );
    }
    // the safe idioms: nothing
    for (file, text) in [
        ("app/run.py", "subprocess.run([\"ping\", host], check=True)"),
        ("app/run.py", "value = ast.literal_eval(text)"),
        ("app/run.py", "eval(\"1 + 1\")"),
        (
            "app/db.py",
            "cur.execute(\"SELECT * FROM u WHERE id = %s\", (uid,))",
        ),
        ("app/s.py", "cfg = yaml.load(text, Loader=yaml.SafeLoader)"),
        (
            "web/api.ts",
            "db.query(\"SELECT * FROM users WHERE id = $1\", [id])",
        ),
        ("web/api.ts", "const m = /a(b)/.exec(text)"),
        ("web/v.ts", "el.innerHTML = \"<b>static</b>\""),
        ("web/v.ts", "el.innerHTML = `<b>${esc(name)}</b>`"),
        ("web/v.ts", "const jitter = Math.random() * 100"),
        (
            "src/db.rs",
            "conn.execute(\"DELETE FROM t WHERE id = ?1\", [id])?;",
        ),
        (
            "cmd/db.go",
            "rows, err := db.Query(\"SELECT * FROM t WHERE n = ?\", n)",
        ),
        (
            "app/run.py",
            "# subprocess.run(cmd, shell=True) is what we must not do",
        ),
        ("README.md", "subprocess.run(cmd, shell=True)"),
    ] {
        assert!(
            rules_hit(file, text).is_empty(),
            "{file}: {text} → {:?}",
            rules_hit(file, text)
        );
    }
    // test code is not shipped
    for file in [
        "tests/net.py",
        "app/test_net.py",
        "pkg/net_test.py",
        "a/fixtures/net.py",
    ] {
        assert!(is_test_path(file), "{file}");
        assert!(
            rules_hit(file, "requests.get(url, verify=False)").is_empty(),
            "{file}"
        );
    }
    for file in [
        "cmd/net_test.go",
        "web/api.test.ts",
        "src/__tests__/x.js",
        "web/a.spec.tsx",
    ] {
        assert!(is_test_path(file), "{file}");
    }
    assert!(!is_test_path("src/testing.rs") && !is_test_path("app/contest.py"));
}

#[test]
fn a_key_follows_the_text_of_the_line_not_its_number() {
    let a = check_lines("app/net.py", &[(3, "requests.get(u, verify=False)".into())]);
    let b = check_lines(
        "app/net.py",
        &[(40, "    requests.get(u, verify=False)".into())],
    );
    let c = check_lines(
        "app/net.py",
        &[(40, "requests.get(v, verify=False)".into())],
    );
    assert_eq!(
        a[0].key, b[0].key,
        "moved and re-indented: the same finding"
    );
    assert_ne!(a[0].key, c[0].key, "a changed line is a new finding");
    assert!(a[0].key.starts_with("sec:dxtutor:py-tls:app/net.py:"));
}

#[test]
fn the_packages_a_lock_pins() {
    let cargo = "[[package]]\nname = \"zip\"\nversion = \"2.6.1\"\nsource = \"x\"\n\n[[package]]\nname = \"url\"\nversion = \"2.5.9\"\n";
    let p = lock_packages("cargo", "Cargo.lock", cargo).unwrap();
    assert!(p.contains(&("zip".into(), "2.6.1".into())) && p.len() == 2);
    let npm = json!({"packages": {"": {"name": "app"}, "node_modules/vite": {"version": "8.4.1"}, "node_modules/a/node_modules/b": {"version": "1.0.0"}}}).to_string();
    let p = lock_packages("npm", "package-lock.json", &npm).unwrap();
    assert!(
        p.contains(&("vite".into(), "8.4.1".into())) && p.contains(&("b".into(), "1.0.0".into()))
    );
    assert_eq!(p.len(), 2, "the root package is not a dependency");
    let p = lock_packages(
        "go",
        "go.sum",
        "golang.org/x/net v0.20.0 h1:abc=\ngolang.org/x/net v0.20.0/go.mod h1:def=\n",
    )
    .unwrap();
    assert_eq!(
        p.into_iter().collect::<Vec<_>>(),
        vec![("golang.org/x/net".to_string(), "v0.20.0".to_string())]
    );
    let p = lock_packages(
        "python",
        "requirements.txt",
        "Django==5.2.1 --hash=sha256:x\nrequests[socks]==2.32.0 ; python_version>'3'\n# c\n",
    )
    .unwrap();
    assert!(
        p.contains(&("django".into(), "5.2.1".into()))
            && p.contains(&("requests".into(), "2.32.0".into()))
    );
    assert!(lock_packages("other", "yarn.lock", "x").is_none());
    assert_eq!(lock_kind("web/package-lock.json"), Some("npm"));
    assert_eq!(lock_kind("requirements-dev.txt"), Some("python"));
    assert_eq!(lock_kind("src/main.rs"), None);
}

#[test]
fn trivy_results_of_one_lock_file() {
    let v = json!({"Results": [
        {"Target": "web/package-lock.json", "Vulnerabilities": [{"VulnerabilityID": "CVE-1", "PkgName": "lodash", "InstalledVersion": "4.17.20", "Severity": "HIGH", "Title": "proto pollution", "FixedVersion": "4.17.21"}]},
        {"Target": "Cargo.lock", "Vulnerabilities": [{"VulnerabilityID": "RUSTSEC-1", "PkgName": "zip", "InstalledVersion": "2.6.1", "Severity": "CRITICAL"}]}
    ]});
    let got = parse_trivy(&v, "package-lock.json");
    assert_eq!(got.len(), 1);
    assert_eq!((got[0].1.as_str(), got[0].3.as_str()), ("lodash", "high"));
    assert_eq!(ruff_class("S602"), ("A05", "high"));
    assert_eq!(ruff_class("S311").1, "medium");
}

/* ───── a real repository ───── */

fn git(d: &Path, args: &[&str]) -> String {
    let o = Command::new("git")
        .args([
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "-c",
            "commit.gpgsign=false",
        ])
        .args(args)
        .current_dir(d)
        .output()
        .unwrap();
    assert!(
        o.status.success(),
        "git {args:?}: {}",
        String::from_utf8_lossy(&o.stderr)
    );
    String::from_utf8_lossy(&o.stdout).trim().to_string()
}

fn repo() -> (tempfile::TempDir, String) {
    let d = tempfile::tempdir().unwrap();
    git(d.path(), &["init", "-q", "-b", "main"]);
    std::fs::create_dir_all(d.path().join("app")).unwrap();
    std::fs::write(
        d.path().join("app/net.py"),
        "import requests\n\ndef get(u):\n    return requests.get(u, verify=False)\n",
    )
    .unwrap();
    std::fs::write(
        d.path().join("Cargo.lock"),
        "[[package]]\nname = \"url\"\nversion = \"2.5.9\"\n",
    )
    .unwrap();
    git(d.path(), &["add", "-A"]);
    git(d.path(), &["commit", "-qm", "base"]);
    let base = git(d.path(), &["rev-parse", "HEAD"]);
    (d, base)
}

#[test]
fn a_real_candidate_only_its_added_lines_and_the_packages_it_adds() {
    let (d, base) = repo();
    // an old weakness stays out (not this change's); a new one counts
    std::fs::write(
        d.path().join("app/db.py"),
        "def find(cur, uid):\n    cur.execute(f\"SELECT * FROM u WHERE id={uid}\")\n",
    )
    .unwrap();
    std::fs::write(
        d.path().join("Cargo.lock"),
        "[[package]]\nname = \"url\"\nversion = \"2.5.9\"\n\n[[package]]\nname = \"zip\"\nversion = \"2.6.1\"\n",
    )
    .unwrap();
    git(d.path(), &["add", "-A"]);
    git(d.path(), &["commit", "-qm", "change"]);
    let head = git(d.path(), &["rev-parse", "HEAD"]);
    // no tool installed at all: our rules run, the dependency check is a high finding of its own
    let none = |_: &str| false;
    let cmd = |p: &str| Command::new(p);
    let r = scan(&Ctx {
        git_dir: d.path(),
        tree: d.path(),
        base: &base,
        commit: &head,
        cmd: &cmd,
        has: &none,
        compile: Err("no sandbox".into()),
    });
    let got: Vec<(String, String, Option<usize>)> = r
        .findings
        .iter()
        .map(|f| (f.rule.clone(), f.file.clone(), f.line))
        .collect();
    assert!(
        got.contains(&("py-sql".into(), "app/db.py".into(), Some(2))),
        "{got:?}"
    );
    assert!(
        !got.iter().any(|(r, _, _)| r == "py-tls"),
        "the old line is not this change's: {got:?}"
    );
    let missing = r
        .findings
        .iter()
        .find(|f| f.rule == "sca-not-installed")
        .unwrap();
    assert_eq!(
        (missing.severity.as_str(), missing.file.as_str()),
        ("high", "Cargo.lock")
    );
    assert!(r.tools.iter().any(|t| t.name == "dependencies · Cargo.lock"
        && t.status == "not_installed"
        && t.required));
    assert_eq!((r.files, r.lines), (2, 6));
    // a fake cargo-audit that reports zip (added) and url (already there): only zip counts
    let bin = tempfile::tempdir().unwrap();
    let audit = json!({"vulnerabilities": {"list": [
        {"advisory": {"id": "RUSTSEC-2025-0001", "title": "symlink escape"}, "package": {"name": "zip", "version": "2.6.1"}, "versions": {"patched": [">=9.0.0"]}},
        {"advisory": {"id": "RUSTSEC-2025-0002", "title": "old"}, "package": {"name": "url", "version": "2.5.9"}, "versions": {"patched": []}}
    ]}});
    let script = bin.path().join("cargo");
    tutor_testkit::write_exec(&script, &format!("#!/bin/sh\ncat <<'J'\n{audit}\nJ\n"));
    let has = |p: &str| p == "cargo-audit";
    let fake = move |p: &str| {
        Command::new(if p == "cargo" {
            script.clone()
        } else {
            p.into()
        })
    };
    let r = scan(&Ctx {
        git_dir: d.path(),
        tree: d.path(),
        base: &base,
        commit: &head,
        cmd: &fake,
        has: &has,
        compile: Err("no sandbox".into()),
    });
    let sca: Vec<&SecFinding> = r.findings.iter().filter(|f| f.category == "A03").collect();
    assert_eq!(sca.len(), 1, "{sca:?}");
    assert_eq!(
        (sca[0].rule.as_str(), sca[0].severity.as_str()),
        ("RUSTSEC-2025-0001", "high")
    );
    assert_eq!(sca[0].key, "sec:sca:RUSTSEC-2025-0001:zip@2.6.1");
    assert!(sca[0].fix.contains(">=9.0.0"));
    // a tool that fails is a high finding too: never a silent pass
    let broken = |p: &str| {
        let mut c = Command::new("sh");
        if p == "cargo" {
            c.args(["-c", "echo 'no network' >&2; exit 1"]);
        }
        c
    };
    let r = scan(&Ctx {
        git_dir: d.path(),
        tree: d.path(),
        base: &base,
        commit: &head,
        cmd: &broken,
        has: &has,
        compile: Err("no sandbox".into()),
    });
    let failed = r.findings.iter().find(|f| f.rule == "sca-failed").unwrap();
    assert!(failed.message.contains("no network") && failed.severity == "high");
}

/// S4b: the work of a session while it is written — uncommitted and new files included, the person's index
/// untouched — and only the code (no dependency check: it is the integration gate's).
#[test]
fn the_work_in_progress_of_a_folder_is_analysed_without_touching_its_index() {
    let (d, base) = repo();
    // staged by the person, and a new file nobody added
    std::fs::write(d.path().join("app/a.py"), "import os\nos.system(cmd)\n").unwrap();
    git(d.path(), &["add", "app/a.py"]);
    std::fs::write(
        d.path().join("app/db.py"),
        "def find(cur, uid):\n    cur.execute(f\"SELECT * FROM u WHERE id={uid}\")\n",
    )
    .unwrap();
    std::fs::write(d.path().join(".gitignore"), "secret.py\n").unwrap();
    std::fs::write(d.path().join("secret.py"), "eval(x)\n").unwrap();
    // a dependency added: it is not looked at here
    std::fs::write(
        d.path().join("Cargo.lock"),
        "[[package]]\nname = \"url\"\nversion = \"2.5.9\"\n\n[[package]]\nname = \"zip\"\nversion = \"2.6.1\"\n",
    )
    .unwrap();
    let staged_before = git(d.path(), &["diff", "--cached", "--name-only"]);
    assert_eq!(worktree_base(d.path(), d.path()).unwrap(), base);
    let tree = worktree_snapshot(d.path()).unwrap();
    assert_eq!(
        git(d.path(), &["diff", "--cached", "--name-only"]),
        staged_before
    );
    let none = |_: &str| false;
    let cmd = |p: &str| Command::new(p);
    let r = scan_code(&Ctx {
        git_dir: d.path(),
        tree: d.path(),
        base: &base,
        commit: &tree,
        cmd: &cmd,
        has: &none,
        compile: Err("no sandbox".into()),
    });
    let got: Vec<(String, String)> = r
        .findings
        .iter()
        .map(|f| (f.rule.clone(), f.file.clone()))
        .collect();
    assert!(
        got.contains(&("py-sql".into(), "app/db.py".into())),
        "{got:?}"
    );
    assert!(
        got.contains(&("py-os-system".into(), "app/a.py".into())),
        "{got:?}"
    );
    assert!(
        !got.iter().any(|(_, f)| f == "secret.py"),
        "ignored: {got:?}"
    );
    assert!(!r.findings.iter().any(|f| f.source == "sca"), "{got:?}");
    assert!(!r
        .tools
        .iter()
        .any(|t| t.name.contains("audit") || t.name.contains("trivy")));

    // a Co-Dev worktree on its branch: the base is where it forked from the project folder's branch
    let wt = tempfile::tempdir().unwrap();
    let wdir = wt.path().join("w");
    git(
        d.path(),
        &[
            "worktree",
            "add",
            "-q",
            "-b",
            "issue",
            wdir.to_str().unwrap(),
            &base,
        ],
    );
    std::fs::write(wdir.join("x.py"), "y = 1\n").unwrap();
    git(&wdir, &["add", "-A"]);
    git(&wdir, &["commit", "-qm", "on the branch"]);
    assert_eq!(worktree_base(&wdir, d.path()).unwrap(), base);
}

#[test]
fn the_lines_a_write_call_puts_in_a_file() {
    // write: a new file, every line; a rewritten one, only what is new
    let w =
        json!({"path": "app/db.py", "content": "def f(c, u):\n\n    c.execute(f\"SELECT {u}\")\n"});
    let (p, l) = call_lines("write", &w, None).unwrap();
    assert_eq!(p, "app/db.py");
    assert_eq!(
        l,
        vec![
            (1, "def f(c, u):".into()),
            (3, "    c.execute(f\"SELECT {u}\")".into())
        ]
    );
    let (_, l) = call_lines("write", &w, Some("def f(c, u):\n    pass\n")).unwrap();
    assert_eq!(l, vec![(3, "    c.execute(f\"SELECT {u}\")".into())]);
    // edit: the new lines, numbered where they are in the file (after the call, or before it in a review)
    let e = json!({"path": "a.py", "old_string": "x = 1\ny = 2", "new_string": "x = 1\neval(y)"});
    let after = "import os\n\nx = 1\neval(y)\n";
    assert_eq!(
        call_lines("edit", &e, Some(after)).unwrap().1,
        vec![(4, "eval(y)".into())]
    );
    let before = "import os\n\nx = 1\ny = 2\n";
    assert_eq!(
        call_lines("edit", &e, Some(before)).unwrap().1,
        vec![(4, "eval(y)".into())]
    );
    // edit_lines: from `start`, without the anchor's lines
    let el = json!({"path": "a.py", "start": 7, "end": 8, "anchor": "a = 1\nb = 2", "new_text": "a = 1\nos.system(c)"});
    assert_eq!(
        call_lines("edit_lines", &el, None).unwrap().1,
        vec![(8, "os.system(c)".into())]
    );
    // anything else is not a write
    assert!(call_lines("read", &json!({"path": "a.py"}), None).is_none());
    assert!(call_lines("write", &json!({"content": "x"}), None).is_none());
}

/// ADR-0013 S6.2: pip-audit's JSON, as a list or under `dependencies`; no severity, so each one is high.
#[test]
fn pip_audit_results_in_both_shapes_and_counted_high() {
    let pkg = json!({"name": "jinja2", "version": "3.1.2", "vulns": [
        {"id": "GHSA-h5c8-rqwp-cp95", "fix_versions": ["3.1.3"], "aliases": ["CVE-2024-22195"], "description": "xmlattr allows keys with spaces\nmore"}
    ]});
    let clean = json!({"name": "idna", "version": "3.7", "vulns": []});
    for v in [
        json!([pkg, clean]),
        json!({"dependencies": [pkg, clean], "fixes": []}),
    ] {
        let got = parse_pip_audit(&v);
        assert_eq!(got.len(), 1, "{got:?}");
        let (id, name, ver, sev, title, fixed) = &got[0];
        assert_eq!(
            (id.as_str(), name.as_str(), ver.as_str(), sev.as_str()),
            ("GHSA-h5c8-rqwp-cp95", "jinja2", "3.1.2", "high")
        );
        assert!(
            title.starts_with("xmlattr allows keys with spaces")
                && title.contains("counted as high")
        );
        assert_eq!(fixed, &vec!["3.1.3".to_string()]);
    }
    assert!(parse_pip_audit(&json!({"error": "x"})).is_empty());
}

/// osv-scanner's JSON: only the lock asked about; the severity from the group's CVSS, else the advisory's, else high.
#[test]
fn osv_scanner_results_of_one_lock_with_their_severity() {
    let v = json!({"results": [
        {"source": {"path": "/r/app/poetry.lock", "type": "lockfile"}, "packages": [
            {"package": {"name": "django", "version": "4.2.0", "ecosystem": "PyPI"},
             "vulnerabilities": [
                {"id": "GHSA-a", "summary": "SQL injection", "affected": [{"ranges": [{"type": "ECOSYSTEM", "events": [{"introduced": "0"}, {"fixed": "4.2.14"}]}]}]},
                {"id": "GHSA-b", "summary": "ReDoS", "database_specific": {"severity": "MODERATE"}},
                {"id": "GHSA-c", "summary": "no severity anywhere"}
             ],
             "groups": [{"ids": ["GHSA-a", "CVE-1"], "max_severity": "9.8"}, {"ids": ["GHSA-b"], "max_severity": ""}]}
        ]},
        {"source": {"path": "/r/other/poetry.lock.bak", "type": "lockfile"}, "packages": [
            {"package": {"name": "x", "version": "1"}, "vulnerabilities": [{"id": "GHSA-z"}], "groups": []}
        ]}
    ]});
    let got = parse_osv(&v, "poetry.lock");
    let sev: Vec<(&str, &str)> = got.iter().map(|x| (x.0.as_str(), x.3.as_str())).collect();
    assert_eq!(
        sev,
        vec![("GHSA-a", "high"), ("GHSA-b", "medium"), ("GHSA-c", "high")]
    );
    assert_eq!(got[0].5, vec!["4.2.14".to_string()]);
    assert_eq!((got[0].1.as_str(), got[0].2.as_str()), ("django", "4.2.0"));
}

/// A real candidate: a pinned requirements file goes to pip-audit (pins only: `--no-deps --disable-pip`), a Go module
/// to osv-scanner by its go.mod; only the packages the change adds count; a tool that fails is high.
#[test]
fn a_candidate_python_and_go_locks_use_pip_audit_and_osv_scanner() {
    let (d, base) = repo();
    std::fs::write(
        d.path().join("requirements.txt"),
        "jinja2==3.1.2\nidna==3.7  # pinned\n",
    )
    .unwrap();
    std::fs::create_dir_all(d.path().join("svc")).unwrap();
    std::fs::write(
        d.path().join("svc/go.mod"),
        "module x\n\ngo 1.22\n\nrequire golang.org/x/net v0.17.0\n",
    )
    .unwrap();
    std::fs::write(
        d.path().join("svc/go.sum"),
        "golang.org/x/net v0.17.0 h1:abc=\ngolang.org/x/net v0.17.0/go.mod h1:def=\n",
    )
    .unwrap();
    git(d.path(), &["add", "-A"]);
    git(d.path(), &["commit", "-qm", "deps"]);
    let head = git(d.path(), &["rev-parse", "HEAD"]);
    let bin = tempfile::tempdir().unwrap();
    let pip = json!([
        {"name": "jinja2", "version": "3.1.2", "vulns": [{"id": "GHSA-h5c8", "fix_versions": ["3.1.3"], "aliases": [], "description": "xmlattr"}]},
        {"name": "idna", "version": "3.7", "vulns": []}
    ]);
    let osv = json!({"results": [{"source": {"path": "go.mod", "type": "lockfile"}, "packages": [
        {"package": {"name": "golang.org/x/net", "version": "0.17.0", "ecosystem": "Go"},
         "vulnerabilities": [{"id": "GO-2024-2687", "summary": "HTTP/2 CONTINUATION flood", "affected": [{"ranges": [{"events": [{"introduced": "0"}, {"fixed": "0.23.0"}]}]}]}],
         "groups": [{"ids": ["GO-2024-2687"], "max_severity": "5.3"}]}
    ]}]});
    let log = bin.path().join("calls");
    let pip_bin = bin.path().join("pip-audit");
    let osv_bin = bin.path().join("osv-scanner");
    tutor_testkit::write_exec(
        &pip_bin,
        &format!("#!/bin/sh\necho \"pip-audit $* @ $(basename \"$PWD\")\" >> '{}'\ncat <<'J'\n{pip}\nJ\nexit 1\n", log.display()),
    );
    tutor_testkit::write_exec(
        &osv_bin,
        &format!("#!/bin/sh\necho \"osv-scanner $* @ $(basename \"$PWD\")\" >> '{}'\ncat <<'J'\n{osv}\nJ\nexit 1\n", log.display()),
    );
    let has = |p: &str| p == "pip-audit" || p == "osv-scanner";
    let fake = |p: &str| match p {
        "pip-audit" => Command::new(&pip_bin),
        "osv-scanner" => Command::new(&osv_bin),
        _ => Command::new(p),
    };
    let r = scan(&Ctx {
        git_dir: d.path(),
        tree: d.path(),
        base: &base,
        commit: &head,
        cmd: &fake,
        has: &has,
        compile: Err("no sandbox".into()),
    });
    let calls = std::fs::read_to_string(&log).unwrap();
    assert!(
        calls.contains("pip-audit -r requirements.txt --no-deps --disable-pip --format json --progress-spinner off"),
        "{calls}"
    );
    assert!(
        calls.contains("osv-scanner scan --format json -L go.mod @ svc"),
        "{calls}"
    );
    let sca: Vec<(&str, &str, &str)> = r
        .findings
        .iter()
        .filter(|f| f.category == "A03")
        .map(|f| (f.source.as_str(), f.rule.as_str(), f.severity.as_str()))
        .collect();
    assert!(sca.contains(&("pip-audit", "GHSA-h5c8", "high")), "{sca:?}");
    assert!(
        sca.contains(&("osv-scanner", "GO-2024-2687", "medium")),
        "{sca:?}"
    );
    // the Cargo.lock did not change: skipped, not checked
    assert!(
        !r.findings.iter().any(|f| f.file == "Cargo.lock"),
        "{:?}",
        r.findings
    );
    // a tool that fails (not 0/1) is a high finding, never a pass
    let broken = |p: &str| {
        let mut c = Command::new("sh");
        if p == "pip-audit" || p == "osv-scanner" {
            c.args(["-c", "echo 'database unreachable' >&2; exit 127"]);
        }
        c
    };
    let r = scan(&Ctx {
        git_dir: d.path(),
        tree: d.path(),
        base: &base,
        commit: &head,
        cmd: &broken,
        has: &has,
        compile: Err("no sandbox".into()),
    });
    let failed: Vec<&str> = r
        .findings
        .iter()
        .filter(|f| f.rule == "sca-failed")
        .map(|f| f.file.as_str())
        .collect();
    assert_eq!(failed.len(), 2, "{:?}", r.findings);
    assert!(r
        .findings
        .iter()
        .any(|f| f.rule == "sca-failed" && f.message.contains("database unreachable")));
}

#[test]
fn clippy_only_the_closed_list_on_the_added_lines_with_paths_from_the_workspace() {
    let msg = |code: &str, file: &str, line: usize| {
        json!({"reason": "compiler-message", "message": {"level": "warning", "message": "m", "code": {"code": code},
            "spans": [{"file_name": file, "line_start": line, "is_primary": true}]}})
        .to_string()
    };
    let out = [
        msg("clippy::uninit_vec", "a/src/lib.rs", 2),
        msg("clippy::undocumented_unsafe_blocks", "a/src/lib.rs", 2),
        msg("clippy::uninit_vec", "a/src/lib.rs", 9), // not an added line
        msg("clippy::needless_return", "a/src/lib.rs", 2), // not in the list
        msg("invalid_value", "a/tests/t.rs", 1),      // test code
        "not json".into(),
    ]
    .join("\n");
    let added = BTreeMap::from([
        ("rust/a/src/lib.rs".to_string(), lines(&["", "x"])),
        ("rust/a/tests/t.rs".to_string(), lines(&["x"])),
    ]);
    let mut r = SecReport::default();
    clippy::parse(&out, Path::new("rust"), Path::new("/w"), &added, &mut r);
    let got: Vec<_> = r
        .findings
        .iter()
        .map(|f| {
            (
                f.rule.as_str(),
                f.severity.as_str(),
                f.file.as_str(),
                f.line,
            )
        })
        .collect();
    assert_eq!(
        got,
        [
            ("uninit_vec", "high", "rust/a/src/lib.rs", Some(2)),
            (
                "undocumented_unsafe_blocks",
                "low",
                "rust/a/src/lib.rs",
                Some(2)
            ),
        ]
    );
    assert!(r.findings.iter().all(|f| !f.fix.is_empty()));
}

#[test]
fn clippy_never_compiles_without_the_sandbox_and_an_output_cut_short_is_not_a_pass() {
    let (d, base) = repo();
    std::fs::create_dir_all(d.path().join("src")).unwrap();
    std::fs::write(d.path().join("Cargo.toml"), "[package]\nname = \"x\"\n").unwrap();
    std::fs::write(d.path().join("src/lib.rs"), "pub fn a() {}\n").unwrap();
    git(d.path(), &["add", "-A"]);
    git(d.path(), &["commit", "-qm", "rust"]);
    let head = git(d.path(), &["rev-parse", "HEAD"]);
    let cmd = |p: &str| Command::new(p);
    let run = |has: bool, compile: Result<Compile, String>| {
        let r = scan(&Ctx {
            git_dir: d.path(),
            tree: d.path(),
            base: &base,
            commit: &head,
            cmd: &cmd,
            has: &|p| has && p.starts_with("cargo") && p != "cargo-audit",
            compile,
        });
        assert!(!r.findings.iter().any(|f| f.source == "clippy"));
        let t = r.tools.into_iter().find(|t| t.name == "clippy").unwrap();
        assert!(!t.required, "it never blocks by not running");
        (t.status, t.detail)
    };
    let (status, detail) = run(true, Err("no bubblewrap".into()));
    assert_eq!(status, "skipped");
    assert!(detail.contains("no bubblewrap"), "{detail}");
    let manifest = d.path().join("Cargo.toml").display().to_string();
    let answer = |clippy: (bool, &'static str, &'static str)| {
        let manifest = manifest.clone();
        move |c: Command, _: &Path, _: &Path| {
            Ok(if c.get_args().any(|a| a == "clippy") {
                (clippy.0, clippy.1.into(), clippy.2.into())
            } else {
                (true, manifest.clone(), String::new())
            })
        }
    };
    let end = "{\"reason\":\"build-finished\",\"success\":true}";
    assert_eq!(run(false, Ok(&answer((true, end, "")))).0, "not_installed");
    assert_eq!(run(true, Ok(&answer((true, end, "")))).0, "ran");
    assert_eq!(
        run(true, Ok(&answer((true, "{\"reason\":", "")))).0,
        "failed"
    );
    let (status, detail) = run(
        true,
        Ok(&answer((
            false,
            "",
            "warning: x\nerror: no matching package named `y` found\n",
        ))),
    );
    assert_eq!(status, "failed");
    assert!(detail.contains("no matching package"), "{detail}");
}
