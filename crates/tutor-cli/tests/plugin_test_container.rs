//! `dxt plugin prepare`/`test` de um curso com `.devcontainer/` (o curso de Python do repositório): o binário real com
//! um runtime de contentores FALSO, escolhido por `DXTUTOR_COURSE_RUNTIME`. O contentor a sério prova-se no CI
//! (`course-images.yml`) e no `tutor-course-env`.
#![cfg(unix)]

use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;

const FAKE: &str = r#"#!/bin/sh
here=$(dirname "$0")
echo "$@" >> "$here/calls"
case "$1" in
  image) [ -e "$here/built" ] ;;
  build) touch "$here/built"; echo "STEP 1" ;;
  run)
    echo '{"line":"course","protocol":1,"course":"python-basics","about":"graded as python with Python 3.12.1"}'
    echo '{"line":"step","course":"python-basics","unit":"u1","step":"s1","kind":"drill","verdict":"passed","note":"","secs":0.1}'
    if [ -e "$here/fails" ]; then v=failed; n=1; else v=passed; n=0; fi
    echo "{\"line\":\"step\",\"course\":\"python-basics\",\"unit\":\"u1\",\"step\":\"s2\",\"kind\":\"challenge\",\"verdict\":\"$v\",\"note\":\"why\",\"secs\":0.2}"
    echo "{\"line\":\"done\",\"passed\":1,\"failed\":$n,\"skipped\":0,\"grader\":\"dxtutor-grade 0.8.0\"}"
    exit $n ;;
esac
"#;

fn python_course() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../courses/python")
}

fn dxt(runtime: &Path, args: &[&str]) -> (bool, String) {
    let out = Command::new(env!("CARGO_BIN_EXE_dxt"))
        .args(args)
        .env("DXTUTOR_COURSE_RUNTIME", runtime)
        .output()
        .expect("run dxt");
    let text = format!(
        "{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    (out.status.success(), text)
}

#[test]
fn a_course_with_a_devcontainer_is_built_and_tested_in_its_container() {
    let tmp = tempfile::tempdir().unwrap();
    let rt = tmp.path().join("podman");
    std::fs::write(&rt, FAKE).unwrap();
    std::fs::set_permissions(&rt, std::fs::Permissions::from_mode(0o755)).unwrap();
    let course = python_course();
    let dir = course.to_str().unwrap();

    let (ok, out) = dxt(&rt, &["plugin", "test", dir]);
    assert!(!ok && out.contains("dxt plugin prepare"), "{out}");

    let (ok, out) = dxt(&rt, &["plugin", "prepare", dir]);
    assert!(
        ok && out.contains("ghcr.io/ngolacloud/dxtutor-grade:"),
        "{out}"
    );
    assert!(
        out.contains("podman build -t localhost/dxtutor-course-python-basics:"),
        "{out}"
    );

    let (ok, out) = dxt(&rt, &["plugin", "test", dir, "--only", "u1"]);
    assert!(ok, "{out}");
    assert!(out.contains("graded as python with Python 3.12.1"), "{out}");
    assert!(
        out.contains("1 ok, 0 failed, 0 skipped (dxtutor-grade 0.8.0)"),
        "{out}"
    );
    let calls = std::fs::read_to_string(tmp.path().join("calls")).unwrap();
    let run = calls.lines().rfind(|l| l.starts_with("run ")).unwrap();
    for opt in [
        "--network none",
        "--read-only",
        "--cap-drop=ALL",
        "--check --course python-basics --only u1",
    ] {
        assert!(run.contains(opt), "{run}");
    }

    std::fs::write(tmp.path().join("fails"), "").unwrap();
    let (ok, out) = dxt(&rt, &["plugin", "test", dir]);
    assert!(!ok && out.contains("✗ challenge s2 — why"), "{out}");

    let (ok, out) = dxt(Path::new("/nowhere/podman"), &["plugin", "test", dir]);
    assert!(!ok && out.contains("no such program"), "{out}");
}
