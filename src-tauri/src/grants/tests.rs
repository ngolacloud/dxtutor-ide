use super::*;
use serde_json::json;

fn tmp() -> tempfile::TempDir {
    tempfile::tempdir().unwrap()
}

#[test]
fn a_command_works_only_in_a_folder_the_human_opened() {
    let home = tmp();
    let project = home.path().join("project");
    let other = home.path().join("other");
    std::fs::create_dir_all(project.join("src")).unwrap();
    std::fs::create_dir_all(&other).unwrap();
    let g = Grants::in_memory();
    let root = |p: &Path| json!({"root": p.to_string_lossy()});

    // nothing opened yet: refused, with the code the UI knows
    let e = check("git_status", &root(&project), &g).unwrap_err();
    assert!(e.starts_with(NOT_OPENED), "{e}");

    g.grant(&project).unwrap();
    assert!(check("git_status", &root(&project), &g).is_ok());
    // a folder inside it is inside it
    assert!(check("git_status", &root(&project.join("src")), &g).is_ok());
    // a sibling, the parent and a climb out are not
    assert!(check("git_status", &root(&other), &g).is_err());
    assert!(check("git_status", &root(home.path()), &g).is_err());
    let climb = format!("{}/../other", project.display());
    assert!(check("git_status", &json!({"root": climb}), &g).is_err());
    // the `workspace` argument is checked the same way
    assert!(check(
        "project_apply",
        &json!({"workspace": other.to_string_lossy()}),
        &g
    )
    .is_err());
    // no folder (null) is no folder; an empty one is not a folder
    assert!(check("llm_policy_status", &json!({"root": null}), &g).is_ok());
    assert!(check("ports_list", &json!({}), &g).is_ok());
    assert!(check("git_status", &json!({"root": ""}), &g).is_err());
    assert!(check("git_status", &json!({"root": 7}), &g).is_err());
    // a relative root is never inside
    assert!(check("git_status", &json!({"root": "project"}), &g).is_err());
    // `load_workspace` decides with the human, the guard lets it ask
    assert!(check("load_workspace", &root(&other), &g).is_ok());
}

#[test]
fn a_free_path_must_be_inside_an_opened_folder() {
    let home = tmp();
    let project = home.path().join("project");
    std::fs::create_dir_all(&project).unwrap();
    std::fs::write(project.join("ARCHITECTURE.md"), "x").unwrap();
    std::fs::write(home.path().join("secret.txt"), "x").unwrap();
    let g = Grants::in_memory();
    g.grant(&project).unwrap();
    let read = |p: String| check("read_text_file", &json!({"path": p}), &g);

    assert!(read(format!("{}/ARCHITECTURE.md", project.display())).is_ok());
    // a file that does not exist yet, inside: allowed (the command says it is missing)
    assert!(read(format!("{}/docs/new.md", project.display())).is_ok());
    assert!(read(format!("{}/secret.txt", home.path().display())).is_err());
    assert!(read(format!("{}/../secret.txt", project.display())).is_err());
    assert!(read(format!("{}/missing/../../secret.txt", project.display())).is_err());
    assert!(read("/etc/passwd".into()).is_err());
    // the argument is required
    assert!(check("read_text_file", &json!({}), &g).is_err());
    assert!(check(
        "list_dir",
        &json!({"path": home.path().to_string_lossy()}),
        &g
    )
    .is_err());
    assert!(check(
        "read_folder_sources",
        &json!({"dir": project.to_string_lossy()}),
        &g
    )
    .is_ok());
    assert!(check("run_path", &json!({"path": "/usr/bin/true"}), &g).is_err());
}

#[cfg(unix)]
#[test]
fn a_link_out_of_the_folder_is_outside_it() {
    let home = tmp();
    let project = home.path().join("project");
    let outside = home.path().join("outside");
    std::fs::create_dir_all(&project).unwrap();
    std::fs::create_dir_all(&outside).unwrap();
    std::fs::write(outside.join("id_rsa"), "x").unwrap();
    std::os::unix::fs::symlink(&outside, project.join("link")).unwrap();
    let g = Grants::in_memory();
    g.grant(&project).unwrap();
    let p = format!("{}/link/id_rsa", project.display());
    assert!(check("read_text_file", &json!({"path": p}), &g).is_err());
    let r = format!("{}/link", project.display());
    assert!(check("git_status", &json!({"root": r}), &g).is_err());
}

#[test]
fn the_grants_survive_a_restart_and_only_rust_writes_them() {
    let home = tmp();
    let project = home.path().join("project");
    std::fs::create_dir_all(&project).unwrap();
    let file = home.path().join("cfg/granted-folders.json");
    let g = Grants::load(file.clone());
    assert!(!g.covers(&project));
    g.grant(&project).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(&file).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
    }
    let again = Grants::load(file.clone());
    assert!(again.covers(&project.join("src/main.rs")));
    // a broken file is an empty list: the human is asked again
    std::fs::write(&file, "{not json").unwrap();
    assert!(!Grants::load(file).covers(&project));
    // a file is not a folder
    std::fs::write(home.path().join("f"), "x").unwrap();
    assert!(g.grant(&home.path().join("f")).is_err());
}

#[test]
fn one_question_at_a_time_and_a_refusal_is_not_asked_again() {
    let home = tmp();
    let a = std::fs::canonicalize(home.path()).unwrap();
    let g = Grants::in_memory();
    assert!(g.begin_asking(&a));
    // a second request while the first question is on screen is refused, not queued
    assert!(!g.begin_asking(&a));
    g.end_asking(&a, false).unwrap();
    // refused in this run: a script cannot ask again and again
    assert!(!g.begin_asking(&a));
    assert!(!g.covers(&a));
    // the human opening it themselves (the folder dialog) still works
    g.grant(&a).unwrap();
    assert!(g.begin_asking(&a));
    g.end_asking(&a, true).unwrap();
    assert!(g.covers(&a));
}

#[test]
fn the_unused_file_commands_are_gone() {
    // S5: commands that wrote, created, renamed or deleted any path had no caller; they left
    let lib = include_str!("../lib.rs");
    let block = lib.split("generate_handler![").nth(1).unwrap();
    for gone in [
        "write_text_file",
        "create_path",
        "delete_path",
        "rename_path",
        "workspace_resolve",
        "workspace_action",
    ] {
        assert!(
            !block.contains(&format!("::{gone},")),
            "{gone} is still registered"
        );
    }
    // and every command goes through the guard
    assert!(lib.contains("grants::guarded(tauri::generate_handler!["));
}

#[test]
fn a_new_folder_is_made_only_inside_an_opened_one() {
    let home = tmp();
    let parent = home.path().join("workspaces");
    std::fs::create_dir_all(&parent).unwrap();
    let g = Grants::in_memory();
    let clone =
        |p: &Path| json!({"url": "https://example.com/r.git", "parentDir": p.to_string_lossy()});
    // the plans ask the human (native dialog), the guard lets them
    assert!(check("git_clone_plan", &clone(&parent), &g).is_ok());
    assert!(check(
        "project_new_plan",
        &json!({"parent": parent.to_string_lossy()}),
        &g
    )
    .is_ok());
    // the commands that create need the folder granted
    assert!(check("git_clone", &clone(&parent), &g).is_err());
    assert!(check(
        "project_new",
        &json!({"parent": parent.to_string_lossy()}),
        &g
    )
    .is_err());
    g.grant(&parent).unwrap();
    assert!(check("git_clone", &clone(&parent), &g).is_ok());
    assert!(check(
        "project_new",
        &json!({"parent": parent.join("new").to_string_lossy()}),
        &g
    )
    .is_ok());

    // the question is about the folder that exists on the way to the new one
    let real = std::fs::canonicalize(&parent).unwrap();
    assert_eq!(
        asked_folder(&parent.join("a/b"), Purpose::CreateIn).unwrap(),
        real
    );
    assert_eq!(asked_folder(&parent, Purpose::Open).unwrap(), real);
    assert!(asked_folder(&parent.join("a"), Purpose::Open).is_err());
    assert!(asked_folder(Path::new("relative"), Purpose::CreateIn).is_err());
}

#[test]
fn the_projects_folder_is_asked_about_itself_never_the_folder_above() {
    let t = tempfile::tempdir().unwrap();
    let real = std::fs::canonicalize(t.path()).unwrap();
    let home = t.path().join("Projects");
    // missing: the question is about Projects itself, not about the home folder above it
    assert_eq!(
        asked_folder(&home, Purpose::ProjectsHome).unwrap(),
        real.join("Projects")
    );
    assert_eq!(asked_folder(&home, Purpose::CreateIn).unwrap(), real);
    make_home(&real.join("Projects")).unwrap();
    let g = Grants::in_memory();
    g.grant(&real.join("Projects")).unwrap();
    assert!(g.covers(&real.join("Projects/dns-cli")));
    assert!(
        !g.covers(&real.join("other")),
        "only the projects folder is granted"
    );
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(&real, real.join("link")).unwrap();
        assert!(
            make_home(&real.join("link")).is_err(),
            "never through a symlink"
        );
    }
}
