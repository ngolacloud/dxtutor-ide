//! `dxt plugin validate`/`test` contra o plugin-fixture de framework com um passo de projecto
//! (`crates/tutor-plugins/tests/fixtures/framework-project`): valida estritamente, e o `test` recusa-o porque não tem
//! `.devcontainer/` — desde o ADR-0008 um curso só se avalia no seu contentor. O conteúdo prova-se com o motor desse
//! contentor no `tutor-grade` (`tests/project_fixture.rs`).

use std::path::{Path, PathBuf};
use std::process::Command;

fn fixture() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../tutor-plugins/tests/fixtures/framework-project")
}

fn dxt(args: &[&str]) -> (bool, String) {
    let out = Command::new(env!("CARGO_BIN_EXE_dxt"))
        .args(args)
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
fn the_fixture_validates_strictly_and_is_tested_only_in_a_container() {
    let dir = fixture();
    let (ok, out) = dxt(&["plugin", "validate", dir.to_str().unwrap(), "--strict"]);
    assert!(ok, "{out}");
    for cmd in ["test", "prepare"] {
        let (ok, out) = dxt(&["plugin", cmd, dir.to_str().unwrap()]);
        assert!(!ok, "{out}");
        assert!(out.contains("has no .devcontainer/"), "{out}");
    }
    let (ok, out) = dxt(&["plugin", "test", dir.to_str().unwrap(), "--host"]);
    assert!(!ok, "{out}");
    assert!(out.contains("--host is gone"), "{out}");
}
