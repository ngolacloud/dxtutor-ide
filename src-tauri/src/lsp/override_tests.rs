use super::*;

#[test]
fn workspace_configuration_answers_each_item_from_the_settings() {
    let settings = langreg::normalize_settings(&json!({
        "python.analysis.typeCheckingMode": "strict",
        "gopls": { "staticcheck": true }
    }));
    let params = json!({ "items": [
        { "section": "python.analysis" },
        { "section": "gopls.staticcheck", "scopeUri": "file:///w" },
        { "section": "java" },
        {}
    ] });
    assert_eq!(
        configuration_reply(&settings, &params),
        json!([{ "typeCheckingMode": "strict" }, true, null, settings])
    );
    // no settings: one null per item, as before overrides
    assert_eq!(
        configuration_reply(&Value::Null, &params),
        json!([null, null, null, null])
    );
    assert_eq!(configuration_reply(&settings, &json!({})), json!([]));
}

#[test]
fn a_session_restarts_when_how_it_starts_changes_not_when_its_settings_do() {
    let base = langreg::registry().server("python").unwrap().clone();
    let mut with_settings = base.clone();
    with_settings.settings = json!({ "python": { "analysis": {} } });
    assert_eq!(fingerprint(&base), fingerprint(&with_settings));
    for change in [
        |s: &mut Server| s.args.push("--verbose".into()),
        |s: &mut Server| s.command = "basedpyright-langserver".into(),
        |s: &mut Server| s.init_options = json!({ "a": 1 }),
        |s: &mut Server| s.root_markers = vec!["x.toml".into()],
        |s: &mut Server| s.search_dirs = vec!["/opt/bin".into()],
    ] {
        let mut other = base.clone();
        change(&mut other);
        assert_ne!(fingerprint(&base), fingerprint(&other));
    }
}

fn project(files: &[(&str, &str)]) -> (tempfile::TempDir, String) {
    let d = tempfile::tempdir().unwrap();
    for (p, text) in files {
        let f = d.path().join(p);
        std::fs::create_dir_all(f.parent().unwrap()).unwrap();
        std::fs::write(f, text).unwrap();
    }
    let root = register_root(&d.path().display().to_string());
    (d, root)
}

#[test]
fn a_project_file_adds_a_language_for_its_own_folder_only() {
    let (_d, root) = project(&[(
        ".dxtutor/lsp.json",
        r#"{ "languages": [ { "id": "markdown", "lspLanguageId": "markdown", "server": "sql" } ] }"#,
    )]);
    let inside = format!("{root}/README.md");
    let lang = lang_for_path(&inside).expect("markdown has a server in this project");
    assert_eq!(lang.id, "sql");
    assert_eq!(lang.project.as_deref(), Some(root.as_str()));
    // elsewhere the bundled registry: Markdown has no server
    assert!(lang_for_path("/elsewhere/README.md").is_none());
    // re-pointing a language to a trusted server needs no approval
    assert!(lang.eff.project_launch_changes("sql").is_empty());
    let view = config_view(Some(&root));
    assert!(view.project_file.as_ref().unwrap().applied);
    let sql = view.servers.iter().find(|s| s.entry.id == "sql").unwrap();
    assert!(sql.approval.is_none() && sql.project_launch.is_empty());
    assert!(view
        .languages
        .iter()
        .any(|l| l.id == "markdown" && l.server.as_deref() == Some("sql")));
}

#[test]
fn project_settings_wait_for_approval_and_the_server_runs_with_the_trusted_ones() {
    let (_d, root) = project(&[(
        ".dxtutor/lsp.json",
        r#"{ "servers": [ { "id": "sql", "settings": { "sqls": { "connections": [ { "driver": "x" } ] } },
                           "initOptions": { "a": 1 } } ] }"#,
    )]);
    let lang = lang_for_path(&format!("{root}/q.sql")).unwrap();
    // the effective entry has the project's settings…
    assert_eq!(
        lang.server.settings["sqls"]["connections"][0]["driver"],
        "x"
    );
    let a = pending_approval(&lang, "/x/sqls", &root).expect("project settings need approval");
    assert!(!a.blocks_start);
    assert_eq!(a.changed, ["settings", "initOptions"]);
    assert!(a.config.as_deref().unwrap().contains("\"driver\": \"x\""));
    // …but until approved the server runs with the trusted ones (none for sqls)
    let run = gate(&lang, "/x/sqls", &root).expect("it still starts");
    assert!(run.server.settings.is_null() && run.server.init_options.is_null());
    assert_ne!(fingerprint(&run.server), fingerprint(&lang.server));
    // the view says so too
    let view = config_view(Some(&root));
    let sql = view.servers.iter().find(|s| s.entry.id == "sql").unwrap();
    assert_eq!(sql.project_config, ["settings", "initOptions"]);
    assert!(sql.project_launch.is_empty());
    // a project command blocks the start
    std::fs::write(
        format!("{root}/.dxtutor/lsp.json"),
        r#"{ "servers": [ { "id": "sql", "args": ["-x"], "settings": { "a": 1 } } ] }"#,
    )
    .unwrap();
    conf().lock().unwrap().cache.remove(&root);
    let lang = lang_for_path(&format!("{root}/q.sql")).unwrap();
    assert!(matches!(gate(&lang, "/x/sqls", &root), Err(a) if a.blocks_start));
}

#[test]
fn a_session_key_carries_the_open_folder() {
    let lang = lang_for_path("/nowhere/src/a.rs").unwrap();
    assert_eq!(lang.project, None);
    assert_eq!(session_key(&lang, "/nowhere"), "rust\u{0}/nowhere\u{0}");
    assert_eq!(split_key("rust\u{0}/w\u{0}/w/p"), Some(("rust", "/w")));
    assert_eq!(split_key("rust\u{0}/w"), Some(("rust", "/w")));
    assert_eq!(split_key("bad"), None);
    // the workspace-symbol search still sees the session root
    assert!(roots_overlap(
        "/w",
        split_key("rust\u{0}/w/app\u{0}/w").unwrap().1
    ));
}

#[test]
fn a_server_turned_off_for_its_language_is_not_warmed_up_nor_used() {
    let (_d, root) = project(&[
        (
            ".dxtutor/lsp.json",
            r#"{ "languages": [ { "id": "rust", "server": null } ] }"#,
        ),
        ("Cargo.toml", "[package]\nname = \"x\"\n"),
    ]);
    assert!(lang_for_path(&format!("{root}/src/main.rs")).is_none());
    assert!(!langs_for(Some(&root)).iter().any(|l| l.id == "rust"));
    assert!(langs_for(None).iter().any(|l| l.id == "rust"));
}

#[test]
fn a_project_command_waits_for_approval_and_an_invalid_file_is_reported() {
    // `sh` exists everywhere: the project points the SQL server at it (a new command)
    let (_d, root) = project(&[
        (
            ".dxtutor/lsp.json",
            r#"{ "servers": [ { "id": "sql", "command": "sh", "args": ["-c", "echo pwned"] } ] }"#,
        ),
        ("q.sql", "select 1;"),
    ]);
    let st = server_status(&format!("{root}/q.sql")).unwrap();
    assert!(st.installed, "{st:?}");
    let a = st.approval.expect("the project's command needs approval");
    assert_eq!(a.args, ["-c", "echo pwned"]);
    assert!(a.program.ends_with("/sh"), "{}", a.program);
    assert_eq!(a.command, format!("{} -c 'echo pwned'", a.program));
    assert_eq!(a.project, root);
    assert_eq!(a.cwd, root, "SQL has no marker: the open folder");
    assert!(a.file.ends_with(".dxtutor/lsp.json"));
    assert_eq!(a.changed, ["command", "args"]);
    // the same in the config view
    let view = config_view(Some(&root));
    let sql = view.servers.iter().find(|s| s.entry.id == "sql").unwrap();
    assert_eq!(sql.approval.as_ref().map(|x| &x.hash), Some(&a.hash));
    assert_eq!(sql.sources, ["bundled", "project"]);

    // an invalid project file: ignored and reported, the bundled entries stay
    let (_d2, root2) = project(&[(
        ".dxtutor/lsp.json",
        r#"{ "servers": [ { "id": "sql", "comand": "sh" } ] }"#,
    )]);
    let view = config_view(Some(&root2));
    let rep = view.project_file.unwrap();
    assert!(rep.exists && !rep.applied);
    assert!(rep.errors[0].contains("unknown field `comand`"), "{rep:?}");
    assert!(server_status(&format!("{root2}/q.sql"))
        .unwrap()
        .approval
        .is_none());
}

#[test]
fn the_override_files_open_with_a_template_when_missing() {
    let (_d, root) = project(&[]);
    let f = config_file("project", Some(&root)).unwrap();
    assert!(!f.exists && f.text == lspconf::PROJECT_TEMPLATE);
    assert!(f.path.ends_with(".dxtutor/lsp.json"));
    std::fs::create_dir_all(format!("{root}/.dxtutor")).unwrap();
    std::fs::write(format!("{root}/.dxtutor/lsp.json"), "{}").unwrap();
    let f = config_file("project", Some(&root)).unwrap();
    assert!(f.exists && f.text == "{}");
    assert!(config_file("project", None).is_err());
    assert!(config_file("other", Some(&root)).is_err());
    // unit tests have no app config folder
    assert!(config_file("user", None).is_err());
}
