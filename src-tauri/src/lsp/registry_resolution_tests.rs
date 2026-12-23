use super::*;

fn host(home: &Path, path: &Path) -> Host {
    Host {
        home: Some(home.to_path_buf()),
        path: path.as_os_str().to_os_string(),
        var: Box::new(|_| None),
        managed: None,
    }
}

fn touch_exe(p: &Path) {
    std::fs::create_dir_all(p.parent().unwrap()).unwrap();
    tutor_testkit::write_exec(p, "#!/bin/sh\n");
}

fn rust() -> &'static Server {
    langreg::registry().server("rust").unwrap()
}

#[test]
fn rust_analyzer_missing_from_path_and_toolchains_is_not_installed() {
    // Antes caía num `rust-analyzer` solto e o aviso «servidor em falta» nunca aparecia.
    let home = tempfile::tempdir().unwrap();
    let bin = tempfile::tempdir().unwrap();
    let err = resolve_server(rust(), &host(home.path(), bin.path())).unwrap_err();
    assert!(
        err.contains("rust-analyzer") && err.contains("não encontrado"),
        "{err}"
    );
}

#[test]
fn dxtutors_own_folder_is_looked_in_first_and_an_env_override_still_wins() {
    let home = tempfile::tempdir().unwrap();
    let bin = tempfile::tempdir().unwrap();
    let managed = tempfile::tempdir().unwrap();
    let py = langreg::registry().server("python").unwrap();
    touch_exe(&bin.path().join("pyright-langserver"));
    let h = Host {
        managed: Some(managed.path().to_path_buf()),
        ..host(home.path(), bin.path())
    };
    assert_eq!(
        resolve_server(py, &h).unwrap(),
        bin.path().join("pyright-langserver").display().to_string()
    );
    // an npm install into <managed>/python (`--global --prefix`) puts it in bin/
    let mine = managed.path().join("python/bin/pyright-langserver");
    touch_exe(&mine);
    assert_eq!(resolve_server(py, &h).unwrap(), mine.display().to_string());
    // rust-analyzer: a release there beats the rustup toolchain; DXTUTOR_RUST_ANALYZER beats both
    let ra = managed.path().join("rust/bin/rust-analyzer");
    touch_exe(&ra);
    touch_exe(
        &home
            .path()
            .join(".rustup/toolchains/stable-x/bin/rust-analyzer"),
    );
    assert_eq!(
        resolve_server(rust(), &h).unwrap(),
        ra.display().to_string()
    );
    let mine_too = home.path().join("my-ra");
    touch_exe(&mine_too);
    let v = mine_too.display().to_string();
    let he = Host {
        var: Box::new(move |k| (k == "DXTUTOR_RUST_ANALYZER").then(|| v.clone())),
        managed: Some(managed.path().to_path_buf()),
        ..host(home.path(), bin.path())
    };
    assert_eq!(
        resolve_server(rust(), &he).unwrap(),
        mine_too.display().to_string()
    );
}

#[test]
fn rust_analyzer_is_found_in_a_toolchain_or_on_path_but_never_as_the_rustup_proxy() {
    let home = tempfile::tempdir().unwrap();
    let bin = tempfile::tempdir().unwrap();
    // só o proxy do rustup no PATH (uma ligação ao `rustup`): não conta
    touch_exe(&bin.path().join("rustup-real"));
    #[cfg(unix)]
    {
        std::fs::hard_link(bin.path().join("rustup-real"), bin.path().join("rustup")).unwrap();
        std::fs::hard_link(bin.path().join("rustup"), bin.path().join("rust-analyzer")).unwrap();
        assert!(is_rustup_proxy(
            &host(home.path(), bin.path()),
            &bin.path().join("rust-analyzer")
        ));
    }
    // o `rustup` falso não responde a `which`: sem toolchain, não está instalado
    std::fs::write(bin.path().join("rustup-real"), "#!/bin/sh\nexit 1\n").unwrap();
    #[cfg(unix)]
    assert!(resolve_server(rust(), &host(home.path(), bin.path())).is_err());
    // uma toolchain com o componente resolve (a stable primeiro)
    let nightly = home
        .path()
        .join(".rustup/toolchains/nightly-x/bin/rust-analyzer");
    let stable = home
        .path()
        .join(".rustup/toolchains/stable-x/bin/rust-analyzer");
    touch_exe(&nightly);
    touch_exe(&stable);
    assert_eq!(
        resolve_server(rust(), &host(home.path(), bin.path())).unwrap(),
        stable.display().to_string()
    );
    // um rust-analyzer verdadeiro no PATH (não ligado ao rustup) também serve
    let home2 = tempfile::tempdir().unwrap();
    let bin2 = tempfile::tempdir().unwrap();
    touch_exe(&bin2.path().join("rust-analyzer"));
    assert_eq!(
        resolve_server(rust(), &host(home2.path(), bin2.path())).unwrap(),
        bin2.path().join("rust-analyzer").display().to_string()
    );
}

#[test]
fn an_env_override_wins_and_a_wrong_one_is_reported() {
    let home = tempfile::tempdir().unwrap();
    let bin = tempfile::tempdir().unwrap();
    let ra = bin.path().join("my-ra");
    touch_exe(&ra);
    let ra_s = ra.display().to_string();
    let mut h = host(home.path(), Path::new(""));
    h.var = Box::new(move |k| (k == "DXTUTOR_RUST_ANALYZER").then(|| ra_s.clone()));
    assert_eq!(
        resolve_server(rust(), &h).unwrap(),
        ra.display().to_string()
    );
    h.var = Box::new(|k| (k == "DXTUTOR_RUST_ANALYZER").then(|| "/no/such/ra".to_string()));
    let err = resolve_server(rust(), &h).unwrap_err();
    assert!(err.contains("DXTUTOR_RUST_ANALYZER=/no/such/ra"), "{err}");
}

#[test]
fn node_servers_come_from_the_newest_nvm_that_has_them_then_path() {
    let reg = langreg::registry();
    let ts = reg.server("typescript").unwrap();
    let home = tempfile::tempdir().unwrap();
    let empty = tempfile::tempdir().unwrap();
    assert!(resolve_server(ts, &host(home.path(), empty.path())).is_err());
    // v9 < v25 numericamente; a v26 não tem o servidor
    let nvm = home.path().join(".nvm/versions/node");
    touch_exe(&nvm.join("v9.0.0/bin/typescript-language-server"));
    touch_exe(&nvm.join("v25.0.0/bin/typescript-language-server"));
    std::fs::create_dir_all(nvm.join("v26.1.0/bin")).unwrap();
    let got = resolve_server(ts, &host(home.path(), empty.path())).unwrap();
    assert!(
        got.ends_with("v25.0.0/bin/typescript-language-server"),
        "{got}"
    );
    // o NODE_PATH é o node_modules global ao lado do servidor
    std::fs::create_dir_all(nvm.join("v25.0.0/lib/node_modules/typescript")).unwrap();
    assert_eq!(
        node_global_modules(&got).unwrap(),
        nvm.join("v25.0.0/lib/node_modules").display().to_string()
    );
    // sem nvm, o PATH
    let home2 = tempfile::tempdir().unwrap();
    let bin = tempfile::tempdir().unwrap();
    touch_exe(&bin.path().join("pyright-langserver"));
    let py = reg.server("python").unwrap();
    assert!(resolve_server(py, &host(home2.path(), bin.path())).is_ok());
    // só o typescript-language-server precisa do NODE_PATH
    assert!(ts.has_quirk("nodePath") && !py.has_quirk("nodePath"));
}

#[test]
fn path_entries_are_split_and_joined_the_platform_way_without_repeats() {
    let sep = if cfg!(windows) { ";" } else { ":" };
    let login = OsString::from(["/a", "/b"].join(sep));
    let base = OsString::from(["/b", "/c", ""].join(sep));
    let got = join_dirs(
        vec![PathBuf::from("/x"), PathBuf::from("/a")],
        Some(&login),
        &base,
    );
    let dirs: Vec<PathBuf> = std::env::split_paths(&got).collect();
    assert_eq!(dirs, ["/x", "/a", "/b", "/c"].map(PathBuf::from).to_vec());
    // nenhuma versão do node fica escrita no código
    assert!(!std::env::split_paths(&augmented_path(None))
        .any(|d| d.to_string_lossy().contains("v25.0.0")));
}

#[test]
fn every_registry_server_is_a_session_group_with_its_markers_and_signal() {
    let ids: Vec<String> = langs_for(None).into_iter().map(|l| l.id).collect();
    assert_eq!(
        ids,
        [
            "rust",
            "go",
            "typescript",
            "python",
            "cpp",
            "swift",
            "csharp",
            "java",
            "kotlin",
            "sql"
        ]
    );
    let ra = lang_for_path("/w/src/MAIN.RS").unwrap();
    assert_eq!(
        (ra.id.as_str(), ra.ready_signal.as_str()),
        ("rust", "cachepriming")
    );
    assert_eq!(ra.markers, ["Cargo.toml".to_string()]);
    assert_eq!(
        lang_for_path("/w/a.mjs").unwrap().server_label,
        "typescript-language-server"
    );
    assert!(
        lang_for_path("/w/Dockerfile").is_none(),
        "a language without a server"
    );
}

#[test]
fn a_vsix_language_reaches_the_server_its_extension_names_and_goes_when_uninstalled() {
    // the real `golang.go` VSIX's languages (part of them) and a VSIX that claims `.h`
    let go = |id: &str, names: &[&str], exts: &[&str]| ContribLanguage {
        id: id.into(),
        filenames: names.iter().map(|x| x.to_string()).collect(),
        extensions: exts.iter().map(|x| x.to_string()).collect(),
        from: vec!["Golang.Go".into()],
        ..Default::default()
    };
    set_contributions(vec![
        go("go.mod", &["go.mod"], &[]),
        go("go.asm", &[], &[".s"]),
        ContribLanguage {
            id: "objective-c".into(),
            extensions: vec![".h".into()],
            from: vec!["acme.objc".into()],
            ..Default::default()
        },
    ]);
    let gomod = lang_for_path("/p4-vsix/mod/go.mod").expect("gopls for go.mod");
    assert_eq!(
        (gomod.id.as_str(), gomod.server_label.as_str()),
        ("go", "gopls")
    );
    let lang_id =
        file_language(&gomod.eff.registry, "/p4-vsix/mod/go.mod").map(|f| f.lsp_id().to_string());
    assert_eq!(
        lang_id.as_deref(),
        Some("go.mod"),
        "the VSIX id is the LSP languageId"
    );
    assert_eq!(
        server_status("/p4-vsix/mod/go.mod").map(|s| s.language),
        Some("go".into())
    );
    assert!(
        lang_for_path("/p4-vsix/a.s").is_none(),
        "gopls does not list go.asm"
    );
    assert_eq!(
        lang_for_path("/p4-vsix/a.h").map(|l| l.id),
        Some("cpp".into()),
        "the registry wins"
    );
    set_contributions(Vec::new());
    assert!(
        lang_for_path("/p4-vsix/mod/go.mod").is_none(),
        "uninstalled: gone"
    );
}
