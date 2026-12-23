use super::*;

#[test]
fn formats_cached_diagnostics_under_the_root() {
    let mut c = HashMap::new();
    c.insert(
        "file:///p/src/a.rs".to_string(),
        json!([{"severity": 1, "range": {"start": {"line": 4, "character": 2}}, "message": "mismatched types\nexpected i32"},
               {"severity": 2, "range": {"start": {"line": 9, "character": 0}}, "message": "unused variable"}]),
    );
    c.insert(
        "file:///outro/b.rs".to_string(),
        json!([{"severity": 1, "range": {"start": {"line": 0, "character": 0}}, "message": "x"}]),
    );
    let root = std::path::Path::new("/p");
    assert_eq!(
        format_diagnostics(root, None, &c),
        vec![
            "src/a.rs:5:3 erro: mismatched types",
            "src/a.rs:10:1 aviso: unused variable"
        ]
    );
    assert!(format_diagnostics(root, Some(std::path::Path::new("/p/src/z.rs")), &c).is_empty());
}
