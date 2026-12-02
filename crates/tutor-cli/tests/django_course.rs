//! The official Django course with the real `dxt`: it validates strictly. Every step is proven in the course's own
//! container in CI (`course-images.yml`).

use std::path::{Path, PathBuf};
use std::process::Command;

fn course() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../courses/django")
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
fn the_django_course_validates_strictly() {
    let dir = course();
    let (ok, out) = dxt(&["plugin", "validate", dir.to_str().unwrap(), "--strict"]);
    assert!(ok, "{out}");
    assert!(out.contains("9 units, 36 steps, 0 warning(s)"), "{out}");
}

/// The image of a course brings what `[build] dependencies` names: the same lines in both places.
#[test]
fn the_images_pin_what_the_courses_declare() {
    let courses = course().join("..");
    let declared = |dir: &str| {
        tutor_plugins::load_dir(&courses.join(dir)).unwrap().1[0]
            .build
            .dependencies
            .clone()
    };
    let lines = |path: &str, from: &str, to: &str| -> Vec<String> {
        let raw = std::fs::read_to_string(courses.join(path)).unwrap();
        raw.lines()
            .skip_while(|l| !from.is_empty() && *l != from)
            .skip(usize::from(!from.is_empty()))
            .take_while(|l| *l != to)
            .filter(|l| !l.is_empty() && !l.starts_with('#'))
            .map(String::from)
            .collect()
    };
    assert_eq!(
        lines("django/.devcontainer/requirements.txt", "", "\0"),
        declared("django")
    );
    assert_eq!(
        lines(
            "seiva/.devcontainer/seed/Cargo.toml",
            "[dependencies]",
            "[workspace]"
        ),
        declared("seiva")
    );
}
