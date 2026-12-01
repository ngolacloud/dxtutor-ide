//! O plugin-fixture de framework com um passo de projecto (`crates/tutor-plugins/tests/fixtures/framework-project`)
//! provado pelo `dxtutor-grade --check`, o motor que corre no contentor de cada curso (ADR-0008), com o `python3` desta
//! máquina: os ficheiros da solução passam e os iniciais falham; e uma cópia em que o starter já passa é reprovada.
//! Até à F4c isto era o `dxt plugin test --host`.

use std::path::{Path, PathBuf};
use std::process::Command;

use tutor_core::grade::{CheckLine, CheckVerdict};

fn fixture() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../tutor-plugins/tests/fixtures/framework-project")
}

/// O binário (ver `grade_cli.rs`: um `RUSTC_WRAPPER` em `sh` larga as variáveis com hífen).
fn bin() -> PathBuf {
    option_env!("CARGO_BIN_EXE_dxtutor-grade")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let exe = std::env::current_exe().unwrap();
            exe.parent()
                .unwrap()
                .parent()
                .unwrap()
                .join("dxtutor-grade")
        })
}

fn python_available() -> bool {
    Command::new("python3")
        .arg("--version")
        .output()
        .is_ok_and(|o| o.status.success())
}

fn check(dir: &Path) -> (i32, Vec<CheckLine>) {
    let out = Command::new(bin())
        .args(["--course-dir", dir.to_str().unwrap(), "--check"])
        .output()
        .unwrap();
    let text = String::from_utf8(out.stdout).unwrap();
    (
        out.status.code().unwrap_or(-1),
        text.lines().map(|l| CheckLine::parse(l).unwrap()).collect(),
    )
}

#[test]
fn every_step_of_the_fixture_passes() {
    if !python_available() {
        eprintln!("skipped: python3 is not installed");
        return;
    }
    let (code, got) = check(&fixture());
    assert_eq!(code, 0, "{got:?}");
    assert!(
        matches!(&got[0], CheckLine::Course { course, about, .. }
            if course == "minishop-fixture" && about.starts_with("graded as python with Python 3")),
        "{:?}",
        got[0]
    );
    assert!(
        got.iter().any(|l| matches!(l, CheckLine::Step(s)
            if s.step == "msf-p1-cart" && s.verdict == CheckVerdict::Passed)),
        "{got:?}"
    );
    assert!(
        matches!(
            got.last(),
            Some(CheckLine::Done {
                passed: 3,
                failed: 0,
                ..
            })
        ),
        "{got:?}"
    );
}

#[test]
fn a_project_whose_starter_already_passes_is_rejected() {
    if !python_available() {
        return;
    }
    let tmp = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(tmp.path().join("courses")).unwrap();
    std::fs::copy(
        fixture().join("dxtutor-plugin.json"),
        tmp.path().join("dxtutor-plugin.json"),
    )
    .unwrap();
    let course = std::fs::read_to_string(fixture().join("courses/minishop.toml")).unwrap();
    // O teste do carrinho vazio passa a ser o único, e o starter de `total` já o cumpre: os
    // testes deixam de provar alguma coisa.
    let weak = course
        .replace(
            "def total(items):\n    raise NotImplementedError",
            "def total(items):\n    return 0",
        )
        .replace(
            "def with_vat(amount):\n    raise NotImplementedError",
            "def with_vat(amount):\n    return 0",
        );
    let start = weak.find("[unit.step.project.tests]").unwrap();
    let end = weak.find("[unit.step.project.solution]").unwrap();
    let weak = format!(
        "{}[unit.step.project.tests]\n\"test_shop.py\" = '''\nimport unittest\nfrom shop.cart import total\n\nclass Cart(unittest.TestCase):\n    def test_empty(self):\n        self.assertEqual(total([]), 0)\n'''\n\n{}",
        &weak[..start],
        &weak[end..]
    );
    std::fs::write(tmp.path().join("courses/minishop.toml"), weak).unwrap();
    let (code, got) = check(tmp.path());
    assert_eq!(code, 1, "{got:?}");
    assert!(
        got.iter().any(|l| matches!(l, CheckLine::Step(s)
            if s.verdict == CheckVerdict::Failed && s.note.contains("the starter files already pass the tests"))),
        "{got:?}"
    );
}
