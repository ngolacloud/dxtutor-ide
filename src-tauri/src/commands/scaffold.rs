//! «New Project»: a new project from one of the Delonix templates (`delonix init -t`), the rules of
//! `tutor_scaffold`. Three commands, all off the UI thread:
//! - `project_templates` — the catalog (languages, frameworks, servers and apps), each with the command
//!   that installs its dependencies;
//! - `project_new_plan` — where the project goes and what will happen, for the approval dialog;
//!   nothing is written;
//! - `project_new` — writes it (in a folder that must be new or empty), installs the dependencies with
//!   the template's package manager (which also writes the lock file) — or, when the person turned that
//!   off, only produces the lock file —, `git init` on `main` and the commit `chore: scaffold`; recorded
//!   in the audit log of the new project before and with the result.
//!
//! Each phase is reported as it happens (`scaffold://progress`: files, secrets, install, git), and the
//! install's output line by line (`scaffold://output`), so the dialog shows what is going on during a
//! `pnpm install` that takes a minute. The backend chooses every command; the UI never sends one.

use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tutor_scaffold::{self as sc, GitOutcome, Rendered, Request, TemplateInfo};

use crate::board::{record_ide_audit, IdeAudit};

/// How long producing a lock file may take (it resolves dependencies over the network).
const LOCK_TIMEOUT: Duration = Duration::from_secs(180);
/// How long installing the dependencies may take (a `pnpm install` of Next.js, a `cargo fetch`).
const INSTALL_TIMEOUT: Duration = Duration::from_secs(900);
/// The lines of the install's output kept for the result (the end of a failure).
const TAIL: usize = 30;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewProjectPlan {
    pub dir: String,
    pub template: String,
    pub version: String,
    pub files: usize,
    pub port: String,
    pub tls_port: Option<String>,
    /// What runs, in words: the approval dialog shows it and the audit log keeps it.
    pub command: String,
    /// The exact install command, when the dependencies will be installed.
    pub install: Option<String>,
    /// Its program is not on the login shell's `PATH`: the phase will be skipped, with the command.
    pub install_missing: bool,
}

/// The lock file of the template's package manager (when the dependencies are not installed).
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum LockOutcome {
    /// The template has none, or the install wrote it.
    None,
    Generated {
        file: String,
    },
    /// The package manager is not installed: run the command in the project.
    Missing {
        file: String,
        command: String,
    },
    Failed {
        file: String,
        command: String,
        detail: String,
    },
}

/// The dependencies.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum DepsOutcome {
    /// Nothing to install (a web server, an application image).
    None,
    Installed {
        command: String,
    },
    /// The person chose not to install them now.
    Skipped {
        command: String,
    },
    /// The package manager is not installed: run the command in the project.
    Missing {
        command: String,
    },
    Failed {
        command: String,
        detail: String,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewProject {
    pub dir: String,
    pub template: String,
    pub version: String,
    pub files: usize,
    pub port: String,
    pub health: String,
    /// The template serves TLS: its certificate (`tls/`, git-ignored) is not generated here.
    pub tls_port: Option<String>,
    pub deps: DepsOutcome,
    pub lock: LockOutcome,
    pub git: GitOutcome,
}

/// One phase, as it starts and ends (`scaffold://progress`).
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub dir: String,
    /// `files`, `secrets`, `install`, `git`
    pub phase: &'static str,
    /// `running`, `ok`, `skipped`, `failed`
    pub state: &'static str,
    pub detail: Option<String>,
}

/// What `create` reports while it works.
pub enum Event {
    Phase(&'static str, &'static str, Option<String>),
    Line(String),
}

fn plan_of(
    parent: &str,
    name: &str,
    template: &str,
    version: Option<&str>,
    owner: Option<&str>,
) -> Result<(PathBuf, Rendered), String> {
    let dir = sc::target_dir(Path::new(parent.trim()), name.trim())?;
    // planning needs no secrets: they are drawn when the project is written
    let req = Request::new(template, name.trim(), version).owner(owner);
    let r = sc::render(&req, &mut |n| Ok(vec![0; n]))?;
    Ok((dir, r))
}

fn describe(dir: &Path, r: &Rendered, install: bool) -> String {
    let deps = match (install, sc::install_command(r)) {
        (true, Some((bin, args))) => format!(
            ", installs the dependencies with `{}` (over the network)",
            sc::command_line(bin, args)
        ),
        _ => r
            .lock
            .as_deref()
            .and_then(|l| {
                sc::lock_command(l)
                    .map(|(bin, args)| format!(", `{}` for {l}", sc::command_line(bin, args)))
            })
            .unwrap_or_default(),
    };
    format!(
        "create {} from {}{}: {} files{}, then git init (main) and commit «{}»",
        dir.display(),
        match sc::golden_base(&r.template) {
            Some(b) => format!("the golden path {} (the Delonix template {b}, an image pipeline and the guided deploy)", r.template),
            None => format!("the Delonix template {}", r.template),
        },
        if r.version.is_empty() { String::new() } else { format!(" {}", r.version) },
        r.files.len() + usize::from(r.env.is_some()),
        deps,
        sc::SCAFFOLD_COMMIT
    )
}

/// The New Project catalog.
#[tauri::command]
pub async fn project_templates() -> Result<Vec<TemplateInfo>, String> {
    Ok(sc::catalog())
}

/// Where the project goes and what will happen; writes nothing. Refuses a name, a version or a
/// folder the project cannot use, with the reason.
#[tauri::command]
pub async fn project_new_plan(
    app: AppHandle,
    parent: String,
    name: String,
    template: String,
    version: Option<String>,
    install: Option<bool>,
    owner: Option<String>,
) -> Result<NewProjectPlan, String> {
    // S5: a parent folder the human has not opened is used only after they say so (native dialog)
    crate::grants::ask(
        &app,
        std::path::Path::new(&parent),
        crate::grants::Purpose::CreateIn,
    )
    .await?;
    tauri::async_runtime::spawn_blocking(move || {
        let install = install.unwrap_or(true);
        let (dir, r) = plan_of(
            &parent,
            &name,
            &template,
            version.as_deref(),
            owner.as_deref(),
        )?;
        let cmd = sc::install_command(&r).filter(|_| install);
        Ok(NewProjectPlan {
            command: describe(&dir, &r, install),
            dir: dir.display().to_string(),
            template: r.template.clone(),
            version: r.version.clone(),
            files: r.files.len() + usize::from(r.env.is_some()),
            port: r.port.clone(),
            tls_port: r.tls_port.clone(),
            install: cmd.map(|(bin, args)| sc::command_line(bin, args)),
            install_missing: cmd.is_some_and(|(bin, _)| !on_path(bin)),
        })
    })
    .await
    .map_err(|e| format!("plan task failed: {e}"))?
}

/// Creates the project (after the person approved the plan in the UI), reporting each phase.
#[tauri::command]
pub async fn project_new(
    app: AppHandle,
    parent: String,
    name: String,
    template: String,
    version: Option<String>,
    install: Option<bool>,
    owner: Option<String>,
) -> Result<NewProject, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let install = install.unwrap_or(true);
        let (dir, plan) = plan_of(
            &parent,
            &name,
            &template,
            version.as_deref(),
            owner.as_deref(),
        )?;
        let root = dir.display().to_string();
        let label = describe(&dir, &plan, install);
        let entry = |outcome: Option<&str>, reason: Option<String>| IdeAudit {
            feature: "project".into(),
            action: "new".into(),
            command: label.clone(),
            scope: Some(root.clone()),
            approved: true,
            reason,
            outcome: outcome.map(String::from),
            decided_at: None,
        };
        // an operation that cannot be recorded does not run
        record_ide_audit(&app, &root, &entry(None, None)).map_err(|e| e.message)?;
        let emit = |e: Event| match e {
            Event::Phase(phase, state, detail) => {
                let _ = app.emit(
                    "scaffold://progress",
                    Progress {
                        dir: root.clone(),
                        phase,
                        state,
                        detail,
                    },
                );
            }
            Event::Line(line) => {
                let _ = app.emit(
                    "scaffold://output",
                    serde_json::json!({ "dir": root, "line": line }),
                );
            }
        };
        let request =
            Request::new(&template, name.trim(), version.as_deref()).owner(owner.as_deref());
        let result = create(&dir, &request, install, &emit);
        let after = match &result {
            Ok(p) => entry(
                Some("ok"),
                Some(format!(
                    "{} files; deps: {:?}; git: {:?}; lock: {:?}",
                    p.files, p.deps, p.git, p.lock
                )),
            ),
            Err(e) => entry(Some("failed"), Some(e.clone())),
        };
        let _ = record_ide_audit(&app, &root, &after);
        result
    })
    .await
    .map_err(|e| format!("new project task failed: {e}"))?
}

/// Installs what the template needs (or only writes its lock file, when `install` is off).
pub(crate) fn install_deps(
    dir: &Path,
    r: &Rendered,
    install: bool,
    emit: &dyn Fn(Event),
) -> (DepsOutcome, LockOutcome) {
    // the lock goes into the first commit, produced against the version just written (as Delonix)
    match sc::install_command(r) {
        None => {
            emit(Event::Phase("install", "skipped", None));
            (DepsOutcome::None, make_lock(dir, r.lock.as_deref()))
        }
        Some((bin, args)) if !install => {
            emit(Event::Phase(
                "install",
                "skipped",
                Some(sc::command_line(bin, args)),
            ));
            let command = sc::command_line(bin, args);
            (
                DepsOutcome::Skipped { command },
                make_lock(dir, r.lock.as_deref()),
            )
        }
        Some((bin, args)) => {
            let command = sc::command_line(bin, args);
            if !on_path(bin) {
                emit(Event::Phase("install", "skipped", Some(command.clone())));
                (DepsOutcome::Missing { command }, LockOutcome::None)
            } else {
                emit(Event::Phase("install", "running", Some(command.clone())));
                let mut cmd = crate::shellenv::command(bin);
                cmd.args(args).current_dir(dir);
                let run = run_streaming(cmd, INSTALL_TIMEOUT, &|l| emit(Event::Line(l)));
                match run {
                    Ok(end) if end.ok => {
                        emit(Event::Phase("install", "ok", Some(command.clone())));
                        (DepsOutcome::Installed { command }, LockOutcome::None)
                    }
                    Ok(end) => {
                        let detail = end.detail(INSTALL_TIMEOUT);
                        emit(Event::Phase("install", "failed", Some(detail.clone())));
                        (DepsOutcome::Failed { command, detail }, LockOutcome::None)
                    }
                    Err(detail) => {
                        emit(Event::Phase("install", "failed", Some(detail.clone())));
                        (DepsOutcome::Failed { command, detail }, LockOutcome::None)
                    }
                }
            }
        }
    }
}

fn create(
    dir: &Path,
    request: &Request,
    install: bool,
    emit: &dyn Fn(Event),
) -> Result<NewProject, String> {
    let fail = |phase: &'static str, e: String| {
        emit(Event::Phase(phase, "failed", Some(e.clone())));
        e
    };
    emit(Event::Phase("files", "running", None));
    let r = sc::render(request, &mut sc::os_random).map_err(|e| fail("files", e))?;
    let files = sc::write(dir, &r).map_err(|e| fail("files", e))?;
    emit(Event::Phase("files", "ok", Some(files.to_string())));
    // `write` wrote the `.env` with the secrets drawn above (0600, git-ignored)
    emit(match r.env {
        Some(_) => Event::Phase("secrets", "ok", Some(".env".into())),
        None => Event::Phase("secrets", "skipped", None),
    });

    let (deps, lock) = install_deps(dir, &r, install, emit);

    emit(Event::Phase("git", "running", None));
    let git = sc::git_init(dir, &|| crate::shellenv::command("git"));
    emit(match &git {
        GitOutcome::Committed => Event::Phase("git", "ok", None),
        GitOutcome::Failed { detail } => Event::Phase("git", "failed", Some(detail.clone())),
        other => Event::Phase("git", "skipped", Some(format!("{other:?}"))),
    });
    Ok(NewProject {
        dir: dir.display().to_string(),
        template: r.template,
        version: r.version,
        files,
        port: r.port,
        health: r.health,
        tls_port: r.tls_port,
        deps,
        lock,
        git,
    })
}

fn on_path(bin: &str) -> bool {
    crate::shellenv::get()
        .get("PATH")
        .is_some_and(|p| std::env::split_paths(p).any(|d| d.join(bin).is_file()))
}

/// How a streamed command ended.
pub struct RunEnd {
    /// exited 0
    pub ok: bool,
    /// killed at the time limit
    pub timed_out: bool,
    pub code: Option<i32>,
    /// the last lines of its output (stdout and stderr together)
    pub tail: Vec<String>,
}

impl RunEnd {
    fn detail(&self, limit: Duration) -> String {
        if self.timed_out {
            return format!("took more than {} s", limit.as_secs());
        }
        let last = self
            .tail
            .iter()
            .rev()
            .find(|l| !l.trim().is_empty())
            .map(|l| l.trim().chars().take(300).collect::<String>())
            .unwrap_or_default();
        match self.code {
            Some(c) if last.is_empty() => format!("exit code {c}"),
            Some(c) => format!("exit code {c}: {last}"),
            None => last,
        }
    }
}

/// Runs `cmd` with no stdin, hands each line of its stdout and stderr to `on_line` as it comes, and
/// kills it at `limit`.
pub fn run_streaming(
    mut cmd: Command,
    limit: Duration,
    on_line: &dyn Fn(String),
) -> Result<RunEnd, String> {
    // its own process group: at the limit the package manager's children go with it (they hold the
    // pipes open, and would keep a timed-out install running)
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut cmd, 0);
    let mut child = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let (tx, rx) = mpsc::channel::<String>();
    let pump = |r: Box<dyn Read + Send>, tx: mpsc::Sender<String>| {
        std::thread::spawn(move || {
            for line in BufReader::new(r).lines() {
                let Ok(l) = line else { break };
                // a progress bar redraws with `\r`: its last state is the line
                let l = l.rsplit('\r').next().unwrap_or("").to_string();
                if tx.send(l).is_err() {
                    break;
                }
            }
        })
    };
    let a = pump(Box::new(child.stdout.take().expect("piped")), tx.clone());
    let b = pump(Box::new(child.stderr.take().expect("piped")), tx);
    let start = Instant::now();
    let mut tail: Vec<String> = Vec::new();
    let mut timed_out = false;
    loop {
        match rx.recv_timeout(Duration::from_millis(200)) {
            Ok(l) => {
                tail.push(l.clone());
                if tail.len() > TAIL {
                    tail.remove(0);
                }
                on_line(l);
            }
            // both pipes closed: the program is done with its output
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
            Err(mpsc::RecvTimeoutError::Timeout) => {}
        }
        if start.elapsed() > limit {
            timed_out = true;
            #[cfg(unix)]
            // SAFETY: a signal to the process group this function created (`process_group(0)`)
            unsafe {
                libc::killpg(child.id() as libc::pid_t, libc::SIGKILL);
            }
            let _ = child.kill();
            break;
        }
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    let _ = (a.join(), b.join());
    Ok(RunEnd {
        ok: !timed_out && status.success(),
        timed_out,
        code: status.code(),
        tail,
    })
}

fn make_lock(dir: &Path, lock: Option<&str>) -> LockOutcome {
    let Some(file) = lock else {
        return LockOutcome::None;
    };
    let Some((bin, args)) = sc::lock_command(file) else {
        return LockOutcome::None;
    };
    let command = sc::command_line(bin, args);
    let file = file.to_string();
    if !on_path(bin) {
        return LockOutcome::Missing { file, command };
    }
    let mut cmd = crate::shellenv::command(bin);
    cmd.args(args).current_dir(dir);
    match run_streaming(cmd, LOCK_TIMEOUT, &|_| {}) {
        Ok(end) if end.ok && dir.join(&file).exists() => LockOutcome::Generated { file },
        Ok(end) => LockOutcome::Failed {
            file,
            command,
            detail: end.detail(LOCK_TIMEOUT),
        },
        Err(detail) => LockOutcome::Failed {
            file,
            command,
            detail,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    #[test]
    fn the_plan_says_where_and_what_and_refuses_what_cannot_be() {
        let parent = tempfile::tempdir().unwrap();
        let p = parent.path().display().to_string();
        let (dir, r) = plan_of(&p, "shop", "rust", None, None).unwrap();
        assert_eq!(dir, parent.path().join("shop"));
        let d = describe(&dir, &r, true);
        assert!(d.contains("from the Delonix template rust 1.90"), "{d}");
        assert!(
            d.contains("installs the dependencies with `cargo fetch` (over the network)"),
            "{d}"
        );
        assert!(d.ends_with("commit «chore: scaffold»"), "{d}");
        // without the install, only the lock file, as before
        let d = describe(&dir, &r, false);
        assert!(
            d.contains("`cargo generate-lockfile` for Cargo.lock"),
            "{d}"
        );
        assert!(plan_of(&p, "Shop", "rust", None, None).is_err());
        assert!(plan_of(&p, "shop", "rust", Some("2.0"), None).is_err());
        assert!(plan_of("relative", "shop", "rust", None, None).is_err());
        assert!(
            !parent.path().join("shop").exists(),
            "planning writes nothing"
        );
    }

    /// ADR-0015 O7: what a golden path writes is what the guided deploy reads — with nothing left to connect
    /// between them: the manifests, the image, whose signature is asked of the project's own workflow.
    #[test]
    fn the_guided_deploy_reads_every_golden_path_as_it_comes() {
        let ids: Vec<String> = sc::catalog()
            .into_iter()
            .filter(|t| t.needs_owner)
            .map(|t| t.id)
            .collect();
        assert!(ids.len() >= 8, "{ids:?}");
        for id in &ids {
            deploy_reads(id);
        }
    }

    fn deploy_reads(id: &str) {
        use tutor_platform::deploy::{self, Status};
        let parent = tempfile::tempdir().unwrap();
        let dir = parent.path().join("shop-api");
        let req = Request::new(id, "shop-api", None).owner(Some("Acme"));
        // only the files: the package managers (and the network) are not what this is about
        sc::write(&dir, &sc::render(&req, &mut |n| Ok(vec![0; n])).unwrap()).unwrap();
        assert!(plan_of(&parent.path().display().to_string(), "x", id, None, None).is_err());
        let git = |a: &[&str]| {
            let ok = Command::new("git")
                .args(["-c", "user.name=t", "-c", "user.email=t@example.com"])
                .args(a)
                .current_dir(&dir)
                .status();
            assert!(ok.unwrap().success(), "{a:?}");
        };
        // the image the pipeline published goes in with its own script, and only that one
        let digest = format!("sha256:{}", "a".repeat(64));
        let image = format!("ghcr.io/acme/shop-api:sha-0123456789ab@{digest}");
        let point = |r: &str| {
            let o = Command::new("sh")
                .args(["scripts/use-image.sh", r])
                .current_dir(&dir)
                .output();
            o.unwrap().status.success()
        };
        for bad in [
            "",
            "ghcr.io/acme/shop-api:latest",
            &format!("ghcr.io/other/shop-api@{digest}"),
        ] {
            assert!(!point(bad), "{bad}");
        }
        assert!(point(&image) && point(&image), "it can be moved again");
        git(&["init", "-q"]);
        git(&["add", "-A"]);
        git(&["commit", "-qm", "feat: deploy the first image"]);

        let bin = tempfile::tempdir().unwrap();
        let log = bin.path().join("cosign.log");
        for (tool, body) in [
            ("cosign", format!("echo \"$*\" >> {}", log.display())),
            ("kubectl", "exit 1".into()),
        ] {
            tutor_testkit::write_exec(&bin.path().join(tool), &format!("#!/bin/sh\n{body}\n"));
        }
        let fake = |p: &str| bin.path().join(p);
        let cmd = |p: &str| Command::new(if p == "git" { p.into() } else { fake(p) });
        let has = |p: &str| p == "git" || fake(p).exists();
        let store = tutor_platform::keychain::MemStore::default();
        let t = deploy::Tools {
            cmd: &cmd,
            has: &has,
            store: &store,
        };
        let target = deploy::Target {
            env: "staging".into(),
            context: "nowhere".into(),
            namespace: "shop".into(),
            ..Default::default()
        };
        let p = deploy::plan(&t, &dir, &target).unwrap();
        assert_eq!(
            (p.deployments, p.images),
            (vec!["shop-api".to_string()], vec![image.clone()])
        );
        let of = |id: &str| p.gates.iter().find(|g| g.id == id).unwrap().status;
        assert_eq!((of("version"), of("signature")), (Status::Ok, Status::Ok));
        // no IaC that could drift; and only the ones with a key have a Secret to wait for
        assert_eq!(of("drift"), Status::Skipped);
        let key = deploy::expected_secrets(&deploy::read_manifests(&dir, "deploy/k8s").unwrap());
        let (want, check) = match id {
            "golden-django" | "golden-laravel" => (vec!["shop-api"], Status::NotConnected),
            _ => (vec![], Status::Skipped),
        };
        assert_eq!(
            (key, of("secret-check")),
            (want.iter().map(|s| s.to_string()).collect(), check)
        );
        assert!(p.blockers.is_empty(), "{:?}", p.blockers);
        let asked = std::fs::read_to_string(&log).unwrap();
        assert!(asked.contains("--certificate-identity https://github.com/Acme/shop-api/.github/workflows/image.yml@refs/heads/main"), "{asked}");
        assert!(asked.trim_end().ends_with(&image), "{asked}");
    }

    #[test]
    fn a_missing_package_manager_is_said_with_its_command() {
        let d = tempfile::tempdir().unwrap();
        assert_eq!(make_lock(d.path(), None), LockOutcome::None);
        assert_eq!(make_lock(d.path(), Some("yarn.lock")), LockOutcome::None);
        if !on_path("composer") {
            assert_eq!(
                make_lock(d.path(), Some("composer.lock")),
                LockOutcome::Missing {
                    file: "composer.lock".into(),
                    command: "composer update --no-install --no-interaction --no-progress".into()
                }
            );
        }
    }

    #[test]
    fn a_streamed_command_hands_each_line_and_says_how_it_ended() {
        let seen = Mutex::new(Vec::new());
        let mut c = Command::new("sh");
        c.args([
            "-c",
            "echo one; echo two >&2; printf '10%%\\r50%%\\r100%%\\n'; exit 3",
        ]);
        let end = run_streaming(c, Duration::from_secs(10), &|l| {
            seen.lock().unwrap().push(l)
        })
        .unwrap();
        let mut got = seen.into_inner().unwrap();
        got.sort();
        assert_eq!(got, vec!["100%", "one", "two"]);
        assert!(!end.ok && !end.timed_out);
        assert_eq!(end.code, Some(3));
        assert!(end
            .detail(Duration::from_secs(10))
            .starts_with("exit code 3: "));

        let mut slow = Command::new("sh");
        slow.args(["-c", "echo start; sleep 5"]);
        let t = Instant::now();
        let end = run_streaming(slow, Duration::from_millis(300), &|_| {}).unwrap();
        assert!(end.timed_out && !end.ok && t.elapsed() < Duration::from_secs(3));
        assert_eq!(end.detail(Duration::from_secs(1)), "took more than 1 s");
    }

    #[test]
    fn each_phase_is_reported_in_order() {
        // nginx: files and no dependencies; the folder is not inside a repository, so git commits
        let parent = tempfile::tempdir().unwrap();
        let dir = parent.path().join("edge");
        let events = Mutex::new(Vec::new());
        let p = create(&dir, &Request::new("nginx", "edge", None), true, &|e| {
            if let Event::Phase(phase, state, _) = e {
                events.lock().unwrap().push(format!("{phase}:{state}"));
            }
        })
        .unwrap();
        assert_eq!(p.deps, DepsOutcome::None);
        let ev = events.into_inner().unwrap();
        assert_eq!(
            &ev[..4],
            [
                "files:running",
                "files:ok",
                "secrets:skipped",
                "install:skipped"
            ]
        );
        assert_eq!(ev[4], "git:running");
        assert!(ev[5].starts_with("git:"), "{ev:?}");
        assert!(
            std::fs::read_dir(&dir).unwrap().count() > 3,
            "the files are written"
        );

        // a project with dependencies, installing turned off: the phase says the command for later
        let dir = parent.path().join("svc");
        let events = Mutex::new(Vec::new());
        let p = create(&dir, &Request::new("go", "svc", None), false, &|e| {
            if let Event::Phase(phase, state, d) = e {
                events
                    .lock()
                    .unwrap()
                    .push(format!("{phase}:{state}:{}", d.unwrap_or_default()));
            }
        })
        .unwrap();
        assert_eq!(
            p.deps,
            DepsOutcome::Skipped {
                command: "go mod download".into()
            }
        );
        assert!(events
            .into_inner()
            .unwrap()
            .contains(&"install:skipped:go mod download".to_string()));
    }
}

/* ───── ADR-0017 D1: the folder of a project the Co-Dev starts (`crate::codev_project`) ───── */

/// Where the Co-Dev makes new projects, as the UI shows it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectsHome {
    /// the folder (absolute)
    pub path: String,
    /// it is on disk already
    pub exists: bool,
    /// the human allowed it (the Co-Dev creates there without asking again)
    pub granted: bool,
}

fn projects_home(home: Option<&str>) -> Result<PathBuf, String> {
    match home.map(str::trim).filter(|h| !h.is_empty()) {
        Some(h) if Path::new(h).is_absolute() => Ok(PathBuf::from(h)),
        Some(h) => Err(format!("{h}: the projects folder must be an absolute path")),
        None => crate::codev_project::home_folder()
            .map(|h| crate::codev_project::default_home(&h))
            .ok_or_else(|| "no home folder (HOME) to put the projects in".into()),
    }
}

/// The projects folder by default (or `home`), whether it exists and whether it is allowed.
#[tauri::command]
pub async fn codev_project_home(
    app: AppHandle,
    home: Option<String>,
) -> Result<ProjectsHome, String> {
    use tauri::Manager;
    let path = projects_home(home.as_deref())?;
    let granted = app.state::<crate::grants::Grants>().covers(&path);
    Ok(ProjectsHome {
        exists: path.is_dir(),
        path: path.display().to_string(),
        granted,
    })
}

/// Makes `<projects folder>/<name>` (with `-n` when taken), the files the window had in memory
/// and `git init` on `main`; the `request` it is made for goes to its brief (ADR-0024 N2), with the secrets masked.
/// The projects folder is asked about in the native dialog the first
/// time (only it is granted); recorded in the audit log before and with the result.
#[tauri::command]
pub async fn codev_project_create(
    app: AppHandle,
    home: Option<String>,
    name: String,
    files: Vec<crate::codev_project::MemoryFile>,
    request: Option<String>,
) -> Result<crate::codev_project::Created, String> {
    use crate::codev_project as cp;
    let home = projects_home(home.as_deref())?;
    // refused before anyone is asked
    sc::check_project_name(&name)?;
    cp::check_files(&files)?;
    crate::grants::ask(&app, &home, crate::grants::Purpose::ProjectsHome).await?;
    tauri::async_runtime::spawn_blocking(move || {
        let home = crate::grants::resolve(&home)?;
        let (dir, _) = cp::free_dir(&home, &name)?;
        let root = dir.display().to_string();
        let label = cp::describe(
            &dir,
            files.len(),
            request.as_deref().is_some_and(|r| !r.trim().is_empty()),
        );
        let entry = |outcome: Option<&str>, reason: Option<String>| IdeAudit {
            feature: "codev".into(),
            action: "project.create".into(),
            command: label.clone(),
            scope: Some(root.clone()),
            approved: true,
            reason,
            outcome: outcome.map(String::from),
            decided_at: None,
        };
        // an operation that cannot be recorded does not run
        record_ide_audit(&app, &root, &entry(None, None)).map_err(|e| e.message)?;
        let made = cp::create(&home, &name, &files, request.as_deref(), &|| {
            crate::shellenv::command("git")
        });
        let (outcome, reason) = match &made {
            Ok(c) if c.dir == root => ("ok", None),
            Ok(c) => (
                "ok",
                Some(format!("made {} (the name was taken meanwhile)", c.dir)),
            ),
            Err(e) => ("failed", Some(e.clone())),
        };
        let _ = record_ide_audit(&app, &root, &entry(Some(outcome), reason));
        made
    })
    .await
    .map_err(|e| format!("create task failed: {e}"))?
}

/// ADR-0017 D2: does a request made with no folder open need a project, and its folder's name — the
/// light model of the Co-Dev's provider (the model-call policy applies), or a rule when there is no
/// model or its answer does not parse. Never fails: the Co-Dev must not stop here.
#[tauri::command]
pub async fn codev_project_intent(
    app: AppHandle,
    request: String,
    context: Option<String>,
    provider: String,
    model: Option<String>,
) -> Result<crate::codev_project::Intent, String> {
    let config = crate::config_dir(&app).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        crate::codev_project::intent(
            &config,
            &request,
            context.as_deref().unwrap_or(""),
            &provider,
            model.as_deref(),
        )
    })
    .await
    .map_err(|e| format!("intent task failed: {e}"))
}

/// ADR-0024 N4: the phase a project born from a request is in (`null`: none to propose), from its files and its board.
#[tauri::command]
pub async fn codev_project_phase(
    app: AppHandle,
    root: String,
) -> Result<Option<crate::codev_project::phases::Standing>, String> {
    let db = crate::board::db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        crate::codev_project::phases::standing(Path::new(&root), &db)
    })
    .await
    .map_err(|e| format!("phase task failed: {e}"))?
}

/// ADR-0024 N4: keeps what the person answered to the Co-Dev's questions in the project's brief, with the secrets
/// masked, while the project is in one of its phases. How many were kept (0: this project keeps none).
#[tauri::command]
pub async fn codev_project_answers(
    app: AppHandle,
    root: String,
    answers: Vec<crate::codev_project::phases::Answer>,
) -> Result<usize, String> {
    let db = crate::board::db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        crate::codev_project::phases::keep_answers(
            Path::new(&root),
            &db,
            &answers,
            &crate::arch_rules::today(),
        )
    })
    .await
    .map_err(|e| format!("answers task failed: {e}"))?
}

/* ───── ADR-0024 N5: the start of a project born from a request (`crate::codev_project::kickoff`) ───── */

async fn starting<T: Send + 'static>(
    app: AppHandle,
    root: String,
    f: impl FnOnce(&crate::codev_project::kickoff::At) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let (db, ibase) = (
        crate::board::db_path(&app)?,
        super::codev_review::ibase(&app)?,
    );
    let _work = crate::awake::hold();
    tauri::async_runtime::spawn_blocking(move || {
        f(&crate::codev_project::kickoff::At {
            root: PathBuf::from(root.trim()),
            db,
            ibase,
        })
    })
    .await
    .map_err(|e| format!("project start task failed: {e}"))?
}

/// The person accepts the ADR at `path` (relative to `root`) as the project's stack.
#[tauri::command]
pub async fn codev_kickoff_stack(app: AppHandle, root: String, path: String) -> Result<(), String> {
    starting(app, root, move |at| at.accept_stack(&path)).await
}

/// The skeleton from a template of «New Project», in the project's folder: with `write` off, what it would write, what
/// it would leave out and the command that installs its dependencies; with `write` on, it does that.
#[tauri::command]
pub async fn codev_kickoff_template(
    app: AppHandle,
    root: String,
    template: String,
    write: bool,
) -> Result<crate::codev_project::kickoff::FromTemplate, String> {
    starting(app, root, move |at| at.template(&template, write)).await
}

/// The issue that creates the skeleton, when no template fits: made once, Ready. Its key.
#[tauri::command]
pub async fn codev_kickoff_issue(app: AppHandle, root: String) -> Result<String, String> {
    starting(app, root, |at| at.skeleton_issue()).await
}

/// Runs the mandatory checks on the last commit, in a clean worktree: `checks` are the ones the person approved, and
/// they run only if they are still the Project's. Whether they passed.
#[tauri::command]
pub async fn codev_kickoff_run(
    app: AppHandle,
    root: String,
    checks: Vec<tutor_board::project::Check>,
) -> Result<bool, String> {
    starting(app, root, move |at| {
        at.run_checks(&checks, Some(crate::shellenv::get()))
    })
    .await
}
