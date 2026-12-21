//! The blue-green rollout (ADR-0015): thin adapters over `tutor_platform::deploy::green`, which decides what
//! can have a green side, when the traffic may move and what may be deleted. Here: the deploy's own gate, the
//! production confirmation, the audit log before and after every write, and the lines on `deploy://output`.
//!
//! The switch is the moment the new version starts serving everybody, so it answers to the same gate as a
//! deploy. Going back and discarding answer to none: they return to, or keep, the version that was serving.

use std::path::PathBuf;

use tauri::{AppHandle, Emitter};
use tutor_platform::deploy::{self, green, Target};

use super::deploy::{roll, tools, TargetArg, Waiver, Way};

fn pairs(w: &[Waiver]) -> Vec<(String, String)> {
    w.iter()
        .map(|x| (x.gate.clone(), x.reason.clone()))
        .collect()
}

fn given(reason: Option<String>) -> Option<String> {
    reason
        .map(|r| r.trim().to_string())
        .filter(|r| !r.is_empty())
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("deploy task failed: {e}"))?
}

fn lines(app: &AppHandle, plan_id: &str) -> impl FnMut(&str) + Send + 'static {
    let (app, id) = (app.clone(), plan_id.to_string());
    move |line| {
        let _ = app.emit(
            "deploy://output",
            serde_json::json!({"planId": id, "line": line}),
        );
    }
}

/// The decision, before anything runs: without the audit log nothing is written.
fn audit_first(
    app: &AppHandle,
    root: &str,
    action: &str,
    label: &str,
    reason: Option<&str>,
) -> Result<(), String> {
    crate::board::audit_backend(app, root, "deploy", action, label, reason).map_err(|e| {
        format!(
            "nothing was changed: the audit log could not record it ({})",
            e.message
        )
    })
}

fn audit_result(app: &AppHandle, root: &str, action: &str, label: &str, r: &Result<(), String>) {
    let (action, text) = match r {
        Ok(()) => (format!("{action}-ok"), label.to_string()),
        Err(e) => (format!("{action}-failed"), format!("{label} · {e}")),
    };
    let _ = crate::board::audit_backend(app, root, "deploy", &action, &text, None);
}

fn at(what: &str, t: &Target) -> String {
    format!("{what} in {} ({}/{})", t.env, t.context, t.namespace)
}

/// The green side of a kept plan: what would be applied, by which label the traffic will move, what is refused
/// and why, and the exact commands. Reads the cluster; writes nothing.
#[tauri::command]
pub async fn deploy_green_plan(plan_id: String) -> Result<green::GreenPlan, String> {
    blocking(move || {
        let (p, root, target, manifests) = deploy::kept(&plan_id)?;
        green::plan(&tools(), &p, &root, &target, &manifests)
    })
    .await
}

/// Prepares the green side: the whole new version, with no traffic. Nothing that serves is touched, so it needs
/// no typed confirmation; the deploy's gate (with its waivers) still has to be open.
#[tauri::command]
pub async fn deploy_green_start(
    app: AppHandle,
    root: String,
    plan_id: String,
    reason: Option<String>,
    waivers: Vec<Waiver>,
) -> Result<green::GreenPlan, String> {
    let (id, w) = (plan_id.clone(), pairs(&waivers));
    let (gp, root_p, target) = blocking(move || {
        let (p, root, target, manifests) = deploy::check(&id, &tools(), &w)?;
        let gp = green::plan(&tools(), &p, &root, &target, &manifests)?;
        Ok((gp, root, target))
    })
    .await?;
    if let Some(b) = &gp.blocked {
        return Err(b.clone());
    }
    let label = at(
        &format!(
            "green side of {}: {}",
            &gp.version[..gp.version.len().min(12)],
            gp.workloads
                .iter()
                .map(|w| format!("{} with {} pod(s)", w.green, w.replicas))
                .collect::<Vec<_>>()
                .join(", ")
        ),
        &target,
    );
    audit_first(&app, &root, "green-start", &label, given(reason).as_deref())?;
    let (mut on, gp2) = (lines(&app, &plan_id), gp.clone());
    let r = blocking(move || green::start(&tools(), &gp2, &root_p, &target, &mut on)).await;
    audit_result(&app, &root, "green-start", &label, &r);
    r.map(|()| gp)
}

/// The green side as the cluster has it — one left behind by an IDE that was closed is found too — with the
/// project's metrics once it serves, and the exact commands of each next step. Reads only.
#[tauri::command]
pub async fn deploy_green_status(
    root: String,
    target: TargetArg,
    period: String,
    deployments: Vec<String>,
) -> Result<green::State, String> {
    blocking(move || {
        let t = target.target()?;
        green::read(
            &tools(),
            &PathBuf::from(root.trim()),
            &t,
            &period,
            &deployments,
        )
    })
    .await
}

/// Sends the traffic to the green side. The deploy's gate again, production typed with a reason, and the rule
/// no waiver opens: every green pod of this version ready.
#[tauri::command]
pub async fn deploy_green_switch(
    app: AppHandle,
    root: String,
    plan_id: String,
    confirm: Option<String>,
    reason: Option<String>,
    waivers: Vec<Waiver>,
) -> Result<(), String> {
    let (id, w) = (plan_id.clone(), pairs(&waivers));
    let (p, root_p, target, _) = blocking(move || deploy::check(&id, &tools(), &w)).await?;
    let reason = given(reason);
    deploy::confirmed(&p.env, confirm.as_deref(), reason.as_deref())?;
    let label = at(
        &format!(
            "traffic to the green side of {}",
            &p.version[..p.version.len().min(12)]
        ),
        &target,
    );
    audit_first(&app, &root, "green-switch", &label, reason.as_deref())?;
    let mut on = lines(&app, &plan_id);
    let r = blocking(move || green::switch(&tools(), &root_p, &target, &p.version, &mut on)).await;
    audit_result(&app, &root, "green-switch", &label, &r);
    r
}

/// Sends the traffic back to the version that was serving: no plan and no gate, going back never waits.
#[tauri::command]
pub async fn deploy_green_back(
    app: AppHandle,
    root: String,
    target: TargetArg,
    reason: Option<String>,
) -> Result<Vec<String>, String> {
    let t = target.target()?;
    let label = at("traffic back to the blue side", &t);
    audit_first(&app, &root, "green-back", &label, given(reason).as_deref())?;
    let (mut on, dir) = (lines(&app, ""), PathBuf::from(root.trim()));
    let r = blocking(move || green::back(&tools(), &dir, &t, &mut on)).await;
    audit_result(
        &app,
        &root,
        "green-back",
        &label,
        &r.as_ref().map(|_| ()).map_err(Clone::clone),
    );
    r
}

/// Finishes: with the traffic on green the blue side goes to the new version, the Services return to it, the
/// ordinary rollout records the deploy, and the green side is deleted.
#[tauri::command]
pub async fn deploy_green_finish(
    app: AppHandle,
    root: String,
    plan_id: String,
    confirm: Option<String>,
    reason: Option<String>,
    waivers: Vec<Waiver>,
) -> Result<tutor_board::project::deploys::DeployRecord, String> {
    roll(app, root, plan_id, confirm, reason, waivers, Way::Green).await
}

/// Deletes the green side; the backend refuses while any Service sends it traffic.
#[tauri::command]
pub async fn deploy_green_discard(
    app: AppHandle,
    root: String,
    target: TargetArg,
    reason: Option<String>,
) -> Result<Vec<String>, String> {
    let t = target.target()?;
    let label = at("discard the green side", &t);
    audit_first(
        &app,
        &root,
        "green-discard",
        &label,
        given(reason).as_deref(),
    )?;
    let (mut on, dir) = (lines(&app, ""), PathBuf::from(root.trim()));
    let r = blocking(move || green::discard(&tools(), &dir, &t, &mut on)).await;
    audit_result(
        &app,
        &root,
        "green-discard",
        &label,
        &r.as_ref().map(|_| ()).map_err(Clone::clone),
    );
    r
}
