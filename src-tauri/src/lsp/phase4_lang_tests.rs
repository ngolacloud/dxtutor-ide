use super::*;

#[test]
fn formatting_asks_for_the_document_or_the_range() {
    let (m, p) = format_request("file:///w/A.java", 4, true, None);
    assert_eq!(m, "textDocument/formatting");
    assert_eq!(p["options"]["tabSize"], 4);
    assert_eq!(p["options"]["insertSpaces"], true);
    assert!(p.get("range").is_none());
    let (m, p) = format_request("file:///w/A.java", 2, false, Some((2, 0, 3, 5)));
    assert_eq!(m, "textDocument/rangeFormatting");
    assert_eq!(p["range"]["start"]["line"], 2);
    assert_eq!(p["range"]["end"]["character"], 5);
    assert!(capabilities()["textDocument"]["formatting"].is_object());
    assert_eq!(
        capabilities()["textDocument"]["documentSymbol"]["hierarchicalDocumentSymbolSupport"],
        true
    );
}

#[test]
fn code_actions_get_the_diagnostics_that_touch_the_range() {
    let r = |l: u32, c1: u32, c2: u32| json!({ "range": { "start": { "line": l, "character": c1 }, "end": { "line": l, "character": c2 } }, "message": format!("{l}:{c1}") });
    let diags = json!([r(3, 8, 30), r(5, 0, 4), r(3, 40, 44)]);
    // o cursor em qualquer ponto da linha 3 apanha os dois diagnósticos dela, não o da 5
    let got = diagnostics_in_range(&diags, 3, 3);
    assert_eq!(got.len(), 2);
    assert_eq!(got[0]["message"], "3:8");
    assert_eq!(diagnostics_in_range(&diags, 4, 6).len(), 1);
    assert!(diagnostics_in_range(&Value::Null, 0, 9).is_empty());
    // diagnósticos de um texto mais antigo do que a última edição → esperar pelos novos
    let t = Instant::now();
    let later = t + Duration::from_millis(5);
    assert!(diagnostics_stale(Some(later), Some(t)));
    assert!(diagnostics_stale(Some(t), None));
    assert!(!diagnostics_stale(Some(t), Some(later)));
    assert!(!diagnostics_stale(None, Some(t)));
    // pedidos do servidor: id número OU texto (o jdtls usa texto); respostas não são pedidos
    assert_eq!(
        server_request_id(&json!({ "id": "13", "method": "workspace/configuration" })),
        Some(json!("13"))
    );
    assert_eq!(
        server_request_id(&json!({ "id": 7, "method": "window/workDoneProgress/create" })),
        Some(json!(7))
    );
    assert_eq!(server_request_id(&json!({ "id": 7, "result": null })), None);
    assert_eq!(server_request_id(&json!({ "method": "$/progress" })), None);
    let caps = capabilities();
    assert_eq!(caps["workspace"]["applyEdit"], true);
    assert!(caps["textDocument"]["codeAction"]["codeActionLiteralSupport"].is_object());
}

#[test]
fn jdtls_starts_with_signature_help_enabled() {
    assert_eq!(
        init_options("java")["settings"]["java"]["signatureHelp"]["enabled"],
        true
    );
    assert!(init_options("kotlin").is_null());
    assert!(capabilities()["textDocument"]["signatureHelp"].is_object());
}

#[test]
fn workspace_symbols_cover_methods_and_the_sessions_of_the_open_folder() {
    // sem isto o jdtls só devolve tipos no workspace/symbol
    assert_eq!(
        init_options("java")["settings"]["java"]["symbols"]["includeSourceMethodDeclarations"],
        true
    );
    assert_eq!(
        capabilities()["workspace"]["symbol"]["symbolKind"]["valueSet"]
            .as_array()
            .map(|a| a.len()),
        Some(26)
    );
    // a sessão pertence à pasta aberta: a mesma, uma subpasta (marcador), ou uma acima
    assert!(roots_overlap("/w/proj", "/w/proj"));
    assert!(roots_overlap("/w/proj/", "/w/proj/app"));
    assert!(roots_overlap("/w/proj/app", "/w/proj"));
    assert!(!roots_overlap("/w/proj", "/w/project"));
    assert!(!roots_overlap("/w/proj", "/w/other"));
}

#[test]
fn type_hierarchy_is_asked_only_of_servers_that_announce_it() {
    assert!(capabilities()["textDocument"]["typeHierarchy"].is_object());
    // jdtls: `typeHierarchyProvider: true`; kotlin-language-server não o anuncia (medido)
    assert!(caps_support(
        &json!({ "typeHierarchyProvider": true }),
        "typeHierarchyProvider"
    ));
    assert!(caps_support(
        &json!({ "typeHierarchyProvider": { "workDoneProgress": false } }),
        "typeHierarchyProvider"
    ));
    assert!(!caps_support(
        &json!({ "typeHierarchyProvider": false }),
        "typeHierarchyProvider"
    ));
    assert!(!caps_support(
        &json!({ "hoverProvider": true }),
        "typeHierarchyProvider"
    ));
    assert!(!caps_support(&Value::Null, "typeHierarchyProvider"));
}

#[test]
fn server_status_names_the_language_and_server() {
    assert_eq!(server_status("/w/notes.txt"), None);
    let st = server_status("/w/src/Main.java").unwrap();
    assert_eq!(
        (st.language.as_str(), st.server.as_str()),
        ("java", "jdtls")
    );
    // instalado ou não depende da máquina; sem servidor, diz porquê
    assert_eq!(st.installed, st.problem.is_none());
}

#[test]
fn a_file_without_a_project_marker_falls_back_to_the_open_folder() {
    let roots: HashSet<String> = ["/w/proj".to_string(), "/w/proj/sub/".to_string()].into();
    assert_eq!(
        fallback_root("/w/proj/q.sql", &roots).as_deref(),
        Some("/w/proj")
    );
    // a pasta aberta mais funda ganha
    assert_eq!(
        fallback_root("/w/proj/sub/A.java", &roots).as_deref(),
        Some("/w/proj/sub")
    );
    // um prefixo de nome não é uma pasta-mãe; fora de todas → None
    assert_eq!(fallback_root("/w/project/x.sql", &roots), None);
    assert_eq!(fallback_root("/elsewhere/x.sql", &roots), None);
}

#[test]
fn the_new_learning_track_languages_map_to_their_servers() {
    for (path, id, label) in [
        ("src/main.cpp", "cpp", "clangd"),
        ("lib/util.h", "cpp", "clangd"),
        ("Sources/App/main.swift", "swift", "sourcekit-lsp"),
        ("Program.cs", "csharp", "csharp-ls"),
        ("src/Main.java", "java", "jdtls"),
        ("App.kt", "kotlin", "kotlin-language-server"),
        ("schema.sql", "sql", "sqls"),
    ] {
        let lang = lang_for_path(path).unwrap_or_else(|| panic!("{path}"));
        assert_eq!(
            (lang.id.as_str(), lang.server_label.as_str()),
            (id, label),
            "{path}"
        );
    }
    assert!(lang_for_path("notes.txt").is_none());
}

#[test]
fn newest_glob_picks_the_highest_version_numerically() {
    let dir = tempfile::tempdir().unwrap();
    for v in ["6.4.3", "6.10.0", "5.9.2"] {
        std::fs::create_dir_all(dir.path().join(v).join("usr/bin")).unwrap();
    }
    let got = newest_glob(&format!("{}/*/usr/bin", dir.path().display())).unwrap();
    assert!(got.ends_with("6.10.0/usr/bin"), "{got:?}");
    assert!(newest_glob("/no/such/dir/*/bin").is_none());
}

#[test]
fn a_missing_server_is_a_readable_error_and_a_known_one_resolves() {
    let err = native_server("dxtutor-no-such-language-server", &[]).unwrap_err();
    assert!(err.contains("not found"), "{err}");
    let pt = tutor_text::with(tutor_text::Lang::PtAo, || {
        native_server("dxtutor-no-such-language-server", &[]).unwrap_err()
    });
    assert!(pt.contains("não encontrado"), "{pt}");
    // A shell existe em qualquer máquina: prova o caminho do PATH.
    assert!(native_server("sh", &[]).is_ok());
}
