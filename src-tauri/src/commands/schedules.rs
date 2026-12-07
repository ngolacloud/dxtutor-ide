//! The «Scheduled agents» panel (UI phase 10a) over the H6c scheduled agents (`crate::schedule`). The rules stay in
//! `schedule.rs`: a schedule is the PERSON's (the IDE's config, never a project file), read-only unless it writes,
//! installed as a `systemd --user` timer that runs this same binary. Here only what the panel needs: the state of each
//! (its timer, whether it runs now, its last runs, masked), the plan the approval dialog shows, and the actions —
//! add, remove, pause/resume, run now — each recorded in the audit log of the schedule's folder before and with the
//! result (`schedules` / `schedule.<action>`); without the audit nothing is done.

use crate::board::IdeAudit;
use crate::schedule::{self, Env, Plan, Schedule, Status};

/// What the panel sends to plan or add a schedule (the folder is the `root`: an opened folder, checked by the grants).
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleInput {
    pub name: String,
    pub when: String,
    pub prompt: String,
    #[serde(default)]
    pub write: bool,
    #[serde(default)]
    pub provider: Option<String>,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub effort: Option<String>,
}

fn schedule_of(root: &str, i: ScheduleInput) -> Schedule {
    let some = |v: Option<String>| v.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    Schedule {
        id: String::new(),
        name: i.name.trim().to_string(),
        when: i.when.trim().to_string(),
        cwd: root.trim().to_string(),
        prompt: i.prompt.trim().to_string(),
        write: i.write,
        provider: some(i.provider),
        model: some(i.model),
        effort: some(i.effort),
        created: 0,
        paused: false,
    }
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("schedule task failed: {e}"))?
}

/// The audit rows of one action: `sent` before (refused when it cannot be written), then `ok`/`failed`.
pub fn audited<T>(
    audit: &dyn Fn(&IdeAudit) -> Result<(), String>,
    action: &str,
    command: String,
    scope: &str,
    run: impl FnOnce() -> Result<T, String>,
) -> Result<T, String> {
    let row = |outcome: &str, command: String| IdeAudit {
        feature: "schedules".into(),
        action: format!("schedule.{action}"),
        command,
        scope: Some(scope.to_string()),
        approved: true,
        reason: None,
        outcome: Some(outcome.into()),
        decided_at: None,
    };
    audit(&row("sent", command.clone()))
        .map_err(|e| format!("not done: the audit log could not record it ({e})"))?;
    let r = run();
    let _ = audit(&row(
        if r.is_ok() { "ok" } else { "failed" },
        match &r {
            Ok(_) => command,
            Err(e) => format!("{command} — {e}"),
        },
    ));
    r
}

fn audit_for(app: &tauri::AppHandle, root: &str) -> impl Fn(&IdeAudit) -> Result<(), String> {
    let (app, root) = (app.clone(), root.to_string());
    move |row| crate::board::record_ide_audit(&app, &root, row).map_err(|e| e.message)
}

/// Every scheduled agent with its timer (next and last run), whether it runs now and its last runs — read only.
#[tauri::command]
pub async fn schedules_status() -> Status {
    tauri::async_runtime::spawn_blocking(|| schedule::status(&Env::current()))
        .await
        .unwrap_or(Status {
            available: false,
            reason: Some("the schedules could not be read".into()),
            items: vec![],
        })
}

/// What adding the schedule would do (the schedule as kept, the unit files and the commands) — writes nothing.
#[tauri::command]
pub async fn schedule_plan(root: String, input: ScheduleInput) -> Result<Plan, String> {
    blocking(move || schedule::plan(&Env::current(), schedule_of(&root, input), now())).await
}

/// Adds the planned schedule (the `created` of the approved plan keeps its id) and installs its timer. Audited.
#[tauri::command]
pub async fn schedule_add(
    app: tauri::AppHandle,
    root: String,
    input: ScheduleInput,
    created: u64,
) -> Result<Schedule, String> {
    blocking(move || {
        let env = Env::current();
        let s = schedule_of(&root, input);
        let p = schedule::plan(&env, s.clone(), created)?;
        let command = format!(
            "{} ({}, {}) — {}",
            p.commands.join(" && "),
            p.schedule.when,
            if p.schedule.write {
                "may write"
            } else {
                "read-only"
            },
            p.schedule.prompt.lines().next().unwrap_or("")
        );
        audited(
            &audit_for(&app, &root),
            "add",
            command,
            &p.schedule.cwd,
            || schedule::add_planned(&env, s, created),
        )
    })
    .await
}

/// Removes a schedule: its timer stops and its units go; its kept runs stay. Audited in its folder.
#[tauri::command]
pub async fn schedule_remove(app: tauri::AppHandle, id: String) -> Result<(), String> {
    blocking(move || {
        let env = Env::current();
        let s = schedule::get(&env, &id)?;
        let command = format!(
            "systemctl --user disable --now dxtutor-agent-{}.timer && remove its units",
            s.id
        );
        audited(&audit_for(&app, &s.cwd), "remove", command, &s.cwd, || {
            schedule::remove_in(&env, &s.id).map(|_| ())
        })
    })
    .await
}

/// Pauses (`paused: true`) or resumes a schedule. Audited in its folder.
#[tauri::command]
pub async fn schedule_pause(
    app: tauri::AppHandle,
    id: String,
    paused: bool,
) -> Result<Schedule, String> {
    blocking(move || {
        let env = Env::current();
        let s = schedule::get(&env, &id)?;
        let verb = if paused {
            "disable --now"
        } else {
            "enable --now"
        };
        let command = format!("systemctl --user {verb} dxtutor-agent-{}.timer", s.id);
        let action = if paused { "pause" } else { "resume" };
        audited(&audit_for(&app, &s.cwd), action, command, &s.cwd, || {
            schedule::set_paused(&env, &s.id, paused)
        })
    })
    .await
}

/// Runs a schedule now, as its timer would (systemd starts its service in the background). Audited in its folder.
#[tauri::command]
pub async fn schedule_run(app: tauri::AppHandle, id: String) -> Result<Schedule, String> {
    blocking(move || {
        let env = Env::current();
        let s = schedule::get(&env, &id)?;
        let command = format!(
            "systemctl --user start --no-block dxtutor-agent-{}.service ({})",
            s.id,
            if s.write { "may write" } else { "read-only" }
        );
        audited(&audit_for(&app, &s.cwd), "run", command, &s.cwd, || {
            schedule::start(&env, &s.id)
        })
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    #[test]
    fn an_action_runs_only_after_its_audit_row_and_records_the_result() {
        let rows = RefCell::new(Vec::<(String, String, String)>::new());
        let ok = |r: &IdeAudit| {
            rows.borrow_mut().push((
                r.action.clone(),
                r.outcome.clone().unwrap_or_default(),
                r.command.clone(),
            ));
            Ok(())
        };
        assert_eq!(
            audited(&ok, "run", "systemctl x".into(), "/w", || Ok(7)),
            Ok(7)
        );
        let e = audited(&ok, "pause", "systemctl y".into(), "/w", || {
            Err::<(), _>("no bus".into())
        });
        assert_eq!(e, Err("no bus".into()));
        assert_eq!(
            rows.into_inner(),
            vec![
                ("schedule.run".into(), "sent".into(), "systemctl x".into()),
                ("schedule.run".into(), "ok".into(), "systemctl x".into()),
                ("schedule.pause".into(), "sent".into(), "systemctl y".into()),
                (
                    "schedule.pause".into(),
                    "failed".into(),
                    "systemctl y — no bus".into()
                ),
            ]
        );
        let ran = RefCell::new(false);
        let down = |_: &IdeAudit| Err("disk full".to_string());
        let r = audited(&down, "remove", "rm".into(), "/w", || {
            *ran.borrow_mut() = true;
            Ok(())
        });
        assert!(r
            .unwrap_err()
            .contains("audit log could not record it (disk full)"));
        assert!(!*ran.borrow(), "nothing runs without the audit row");
    }
}
