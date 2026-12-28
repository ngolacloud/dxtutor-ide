//! The guided deploy (r23 F4c2, docs/v2/AUDIT-r23.md §4.4 — D01–D04): thin adapters over
//! `tutor_platform::deploy`. The rule (what blocks, the waivers, HEAD and manifests unchanged) lives
//! there; here, production's typed confirmation, the audit log before and after, the record in the
//! project base, and the rollout's lines as `deploy://output`.
//!
//! The canary (NOTAS-r23 point 4) is the same shape: `deploy::canary` decides what can be canaried, with
//! what share, and whether its analysis lets a promote through; here each step that writes is approved by
//! the human, audited before and with its result, and its lines go to the same `deploy://output`. Starting
//! a canary never touches the stable workload, so aborting it needs nothing put back.

use std::path::PathBuf;

use tauri::{AppHandle, Emitter};
use tutor_platform::deploy::{self, Target, Tools};
use tutor_platform::keychain::OsStore;

fn store() -> &'static OsStore {
    static S: std::sync::OnceLock<OsStore> = std::sync::OnceLock::new();
    S.get_or_init(OsStore::new)
}

/// Where a deploy goes, as the UI knows it (the Environments' clusters, the Vault it points at).
#[derive(serde::Deserialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct TargetArg {
    pub env: String,
    pub context: String,
    pub namespace: String,
    pub kubeconfig: Option<String>,
    pub staging_context: Option<String>,
    pub staging_namespace: Option<String>,
    pub vault_addr: Option<String>,
    pub vault_namespace: Option<String>,
    pub kv_mount: Option<String>,
}

impl TargetArg {
    pub(crate) fn target(self) -> Result<Target, String> {
        let vault = match self
            .vault_addr
            .as_deref()
            .map(str::trim)
            .filter(|a| !a.is_empty())
        {
            Some(a) => Some(tutor_platform::vault::Target::new(
                a,
                self.vault_namespace.as_deref(),
            )?),
            None => None,
        };
        Ok(Target {
            env: self.env,
            context: self.context.trim().into(),
            namespace: self.namespace.trim().into(),
            kubeconfig: self.kubeconfig,
            // only the backend sets this one (the short-lived kubeconfig of `deploy::creds`)
            run_kubeconfig: None,
            staging: match (self.staging_context, self.staging_namespace) {
                (Some(c), Some(n)) => Some((c, n)),
                _ => None,
            },
            vault,
            kv_mount: self.kv_mount,
        })
    }
}

pub(crate) fn tools() -> Tools<'static> {
    Tools {
        cmd: &crate::shellenv::command,
        has: &crate::shellenv::has,
        store: store(),
    }
}

/// The plan: target, identity, secrets (names only), every preflight check, the strategy, and the
/// exact commands; what blocks and what can be waived.
#[tauri::command]
pub async fn deploy_plan(root: String, target: TargetArg) -> Result<deploy::DeployPlan, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let t = target.target()?;
        deploy::plan(&tools(), &PathBuf::from(root.trim()), &t)
    })
    .await
    .map_err(|e| format!("deploy task failed: {e}"))?
}

#[derive(serde::Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Waiver {
    pub gate: String,
    pub reason: String,
}

/// The waivers as the rules read them: the check and the reason.
pub(super) fn pairs(w: &[Waiver]) -> Vec<(String, String)> {
    w.iter()
        .map(|x| (x.gate.clone(), x.reason.clone()))
        .collect()
}

/// `label` with what was waived and why, as the audit log keeps it.
pub(super) fn waived(label: String, w: &[(String, String)]) -> String {
    if w.is_empty() {
        return label;
    }
    let l: Vec<String> = w.iter().map(|(g, r)| format!("{g} ({r})")).collect();
    format!("{label} · waived: {}", l.join(", "))
}

/// Rolls a plan out: production needs `confirm` = `production` (typed) and a reason; the plan is checked
/// again (blockers, waivers, HEAD, manifests); the decision goes to the audit log first, the rollout's
/// lines arrive as `deploy://output`, and the result is recorded (project base) and audited.
#[tauri::command]
pub async fn deploy_rollout(
    app: AppHandle,
    root: String,
    plan_id: String,
    confirm: Option<String>,
    reason: Option<String>,
    waivers: Vec<Waiver>,
) -> Result<tutor_board::project::deploys::DeployRecord, String> {
    roll(app, root, plan_id, confirm, reason, waivers, Way::Rolling).await
}

/// ADR-0015 O6b: runs the plan's `secret-check` — a temporary Job that reads the Secrets inside the cluster and says
/// no value. The human approved its exact commands; production asks for a reason; audited before and with the result;
/// the lines arrive as `deploy://output`. The plan comes back with the check's answer.
#[tauri::command]
pub async fn deploy_secret_check(
    app: AppHandle,
    root: String,
    plan_id: String,
    reason: Option<String>,
) -> Result<deploy::DeployPlan, String> {
    let reason = reason
        .map(|r| r.trim().to_string())
        .filter(|r| !r.is_empty());
    let (plan, _, _, _) = deploy::kept(&plan_id)?;
    let Some(offer) = &plan.secret_check else {
        return Err("there is nothing to check in this plan".into());
    };
    if plan.env == "production" && reason.as_deref().is_none_or(|r| r.chars().count() < 3) {
        return Err("checking the Secrets of production needs a reason".into());
    }
    let label = format!(
        "secret-check of {} in {} ({}/{})",
        offer.secrets.join(", "),
        plan.env,
        plan.context,
        plan.namespace
    );
    crate::board::audit_backend(
        &app,
        &root,
        "deploy",
        "secret-check",
        &label,
        reason.as_deref(),
    )
    .map_err(|e| {
        format!(
            "not checked: the audit log could not record it ({})",
            e.message
        )
    })?;
    let app2 = app.clone();
    let done = tauri::async_runtime::spawn_blocking(move || {
        deploy::secret_check::run(&plan_id, &tools(), &mut |line| {
            let _ = app2.emit(
                "deploy://output",
                serde_json::json!({"planId": plan_id, "line": line}),
            );
        })
    })
    .await
    .map_err(|e| format!("deploy task failed: {e}"))?;
    let (action, said) = match &done {
        Ok(p) => match p.gates.iter().find(|g| g.id == "secret-check") {
            Some(g) if g.status == deploy::Status::Ok => ("secret-check-ok", g.summary.clone()),
            Some(g) if g.status == deploy::Status::Failed => {
                ("secret-check-failed", g.summary.clone())
            }
            g => (
                "secret-check-not-run",
                g.map(|g| g.summary.clone()).unwrap_or_default(),
            ),
        },
        Err(e) => ("secret-check-not-run", e.clone()),
    };
    let _ = crate::board::audit_backend(
        &app,
        &root,
        "deploy",
        action,
        &format!("{label} · {said}"),
        None,
    );
    done
}

/// What the rollout ends: nothing before it, a canary, or a blue-green switch.
pub(super) enum Way {
    Rolling,
    /// the analysis that let the promote through and the waivers it needed; the canary is deleted after the
    /// stable workload is on the new version
    Canary(Box<deploy::canary::Analysis>, Vec<(String, String)>),
    /// the blue side is brought to the new version with the traffic on green, the Services return to it, and
    /// only then the green side is deleted
    Green,
}

/// The rollout the plain deploy, a canary's promote and a blue-green's finish go through: the plan checked
/// again, the human's decision audited BEFORE anything runs, the lines as they come, the record, and the
/// result audited.
pub(super) async fn roll(
    app: AppHandle,
    root: String,
    plan_id: String,
    confirm: Option<String>,
    reason: Option<String>,
    waivers: Vec<Waiver>,
    way: Way,
) -> Result<tutor_board::project::deploys::DeployRecord, String> {
    let w = pairs(&waivers);
    let (plan, _, target, _) = deploy::check(&plan_id, &tools(), &w)?;
    let reason = reason
        .map(|r| r.trim().to_string())
        .filter(|r| !r.is_empty());
    deploy::confirmed(&plan.env, confirm.as_deref(), reason.as_deref())?;
    let label = waived(
        format!(
            "deploy {} to {} ({}/{})",
            &plan.version[..plan.version.len().min(12)],
            plan.env,
            plan.context,
            plan.namespace,
        ),
        &w,
    );
    let label = match &way {
        Way::Canary(a, cw) => format!(
            "{label} · promoting the canary ({}{})",
            a.verdict,
            if cw.is_empty() {
                String::new()
            } else {
                format!(
                    ", waived: {}",
                    cw.iter()
                        .map(|(g, r)| format!("{g} ({r})"))
                        .collect::<Vec<_>>()
                        .join(", ")
                )
            }
        ),
        Way::Green => format!("{label} · finishing the blue-green"),
        Way::Rolling => label,
    };
    let action = match &way {
        Way::Canary(..) => "canary-promote",
        Way::Green => "green-finish",
        Way::Rolling => "rollout",
    };
    crate::board::audit_backend(&app, &root, "deploy", action, &label, reason.as_deref()).map_err(
        |e| {
            format!(
                "not deployed: the audit log could not record it ({})",
                e.message
            )
        },
    )?;
    let app2 = app.clone();
    let id = plan_id.clone();
    let green = matches!(way, Way::Green);
    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut on = |line: &str| {
            let _ = app2.emit(
                "deploy://output",
                serde_json::json!({"planId": id, "line": line}),
            );
        };
        if green {
            let (p, root, target, manifests) = deploy::check(&id, &tools(), &w)?;
            if let Err(e) = deploy::green::settle(&tools(), &p, &root, &target, &manifests, &mut on)
            {
                on(&e);
                return Ok(deploy::Rollout {
                    plan: p,
                    waivers: w.clone(),
                    ok: false,
                    failed_step: Some("blue side".into()),
                });
            }
        }
        deploy::rollout(&id, &tools(), &w, &mut on)
    })
    .await
    .map_err(|e| format!("deploy task failed: {e}"))??;
    let gates: serde_json::Map<String, serde_json::Value> = result
        .plan
        .gates
        .iter()
        .map(|g| {
            (
                g.id.clone(),
                serde_json::to_value(g.status).unwrap_or_default(),
            )
        })
        .collect();
    let rec = tutor_board::project::deploys::DeployRecord {
        env: result.plan.env.clone(),
        context: result.plan.context.clone(),
        namespace: result.plan.namespace.clone(),
        version: result.plan.version.clone(),
        issue: result.plan.issue.clone(),
        approver: result.plan.approver.clone(),
        ok: result.ok,
        failed_step: result.failed_step.clone(),
        waivers: serde_json::to_string(&result.waivers).unwrap_or_else(|_| "[]".into()),
        gates: serde_json::Value::Object(gates).to_string(),
        reason: reason.clone(),
        ..Default::default()
    };
    // the canary (or the green side) goes only after the stable workload is on the new version; if the rollout
    // failed it STAYS, because it may still be serving and taking it away is the human's decision
    if result.ok && !matches!(way, Way::Rolling) {
        let (app2, root2) = (app.clone(), root.clone());
        let (target, version) = (target.clone(), result.plan.version.clone());
        let gone = tauri::async_runtime::spawn_blocking(move || {
            let root = PathBuf::from(root2.trim());
            let mut on = |l: &str| {
                let _ = app2.emit(
                    "deploy://output",
                    serde_json::json!({"planId": plan_id, "line": l}),
                );
            };
            if green {
                deploy::green::discard(&tools(), &root, &target, &mut on)
            } else {
                deploy::canary::remove(&tools(), &root, &target, &version, &mut on)
            }
        })
        .await
        .map_err(|e| format!("deploy task failed: {e}"))?;
        let (what, done) = if green {
            ("green side", "green-removed")
        } else {
            ("canary", "canary-removed")
        };
        let _ = crate::board::audit_backend(
            &app,
            &root,
            "deploy",
            done,
            &match &gone {
                Ok(names) if names.is_empty() => format!("no {what} left to delete"),
                Ok(names) => names.join(", "),
                Err(e) => format!("the {what} is still there: {e}"),
            },
            None,
        );
    }
    let id = crate::board::record_deploy(&app, &root, rec.clone()).map_err(|e| e.message)?;
    let _ = crate::board::audit_backend(
        &app,
        &root,
        "deploy",
        &format!("{action}-{}", if result.ok { "ok" } else { "failed" }),
        &format!(
            "{label}{}",
            result
                .failed_step
                .as_deref()
                .map(|s| format!(" · failed at {s}"))
                .unwrap_or_default()
        ),
        None,
    );
    Ok(tutor_board::project::deploys::DeployRecord { id, ..rec })
}

/// The canary of a kept plan: what would be applied, with what share of the pods, what is refused and
/// why, and the exact commands. Reads the cluster; writes nothing.
#[tauri::command]
pub async fn deploy_canary_plan(
    plan_id: String,
    share: u8,
    period: String,
) -> Result<deploy::canary::CanaryPlan, String> {
    tauri::async_runtime::spawn_blocking(move || {
        // the plan only shows; what blocks it — and what was waived — is asked again by the start
        let (p, root, target, manifests) = deploy::kept(&plan_id)?;
        deploy::canary::plan(
            &tools(),
            &p,
            &root,
            &target,
            &manifests,
            share,
            period.trim(),
        )
    })
    .await
    .map_err(|e| format!("deploy task failed: {e}"))?
}

/// Starts the canary: the human approved these exact commands, the decision is audited BEFORE anything
/// runs, the lines arrive as `deploy://output`, and the result is audited. The stable workload is not
/// touched, so this never needs a typed confirmation — aborting puts nothing back.
#[tauri::command]
pub async fn deploy_canary_start(
    app: AppHandle,
    root: String,
    plan_id: String,
    share: u8,
    period: String,
    reason: Option<String>,
    waivers: Vec<Waiver>,
) -> Result<deploy::canary::CanaryPlan, String> {
    let reason = reason
        .map(|r| r.trim().to_string())
        .filter(|r| !r.is_empty());
    let w = pairs(&waivers);
    let (id, pd, given) = (plan_id.clone(), period.clone(), w.clone());
    let (cp, root_p, target) = tauri::async_runtime::spawn_blocking(move || {
        let (p, root, target, manifests) = deploy::check(&id, &tools(), &given)?;
        let cp = deploy::canary::plan(&tools(), &p, &root, &target, &manifests, share, pd.trim())?;
        Ok::<_, String>((cp, root, target))
    })
    .await
    .map_err(|e| format!("deploy task failed: {e}"))??;
    if let Some(b) = &cp.blocked {
        return Err(b.clone());
    }
    let label = format!(
        "canary of {} in {} ({}/{}): {}",
        &cp.version[..cp.version.len().min(12)],
        cp.env,
        cp.context,
        cp.namespace,
        cp.workloads
            .iter()
            .map(|w| format!(
                "{} with {} of {} pod(s)",
                w.canary,
                w.canary_replicas,
                w.stable_replicas + w.canary_replicas
            ))
            .collect::<Vec<_>>()
            .join(", ")
    );
    let label = waived(label, &w);
    crate::board::audit_backend(
        &app,
        &root,
        "deploy",
        "canary-start",
        &label,
        reason.as_deref(),
    )
    .map_err(|e| {
        format!(
            "the canary did not start: the audit log could not record it ({})",
            e.message
        )
    })?;
    let (app2, cp2, id2) = (app.clone(), cp.clone(), plan_id.clone());
    let started = tauri::async_runtime::spawn_blocking(move || {
        deploy::canary::start(&tools(), &cp2, &root_p, &target, &mut |line| {
            let _ = app2.emit(
                "deploy://output",
                serde_json::json!({"planId": id2, "line": line}),
            );
        })
    })
    .await
    .map_err(|e| format!("deploy task failed: {e}"))?;
    let _ = crate::board::audit_backend(
        &app,
        &root,
        "deploy",
        match &started {
            Ok(()) => "canary-started",
            Err(_) => "canary-start-failed",
        },
        &match &started {
            Ok(()) => label.clone(),
            Err(e) => format!("{label} · {e}"),
        },
        None,
    );
    started?;
    Ok(cp)
}

/// What the canary of a version is doing: its pods as the cluster has them and the project's metrics over
/// the period, with the verdict and what holds a promote. Reads only — and it finds a canary left behind
/// by an IDE that was closed, because the cluster is the truth.
#[tauri::command]
pub async fn deploy_canary_status(
    root: String,
    target: TargetArg,
    version: String,
    period: String,
    deployments: Vec<String>,
) -> Result<deploy::canary::Analysis, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let t = target.target()?;
        Ok(deploy::canary::analyse(
            &tools(),
            &PathBuf::from(root.trim()),
            &t,
            version.trim(),
            period.trim(),
            &deployments,
        ))
    })
    .await
    .map_err(|e| format!("deploy task failed: {e}"))?
}

/// Promotes the canary: the deploy's own gate again (blockers, HEAD, manifests, the plan's age), then the
/// canary's rule (a failed point always holds it; «not connected» holds it in production; a waiver needs a
/// reason), then the ordinary rollout — and only afterwards is the canary deleted.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn deploy_canary_promote(
    app: AppHandle,
    root: String,
    plan_id: String,
    period: String,
    confirm: Option<String>,
    reason: Option<String>,
    waivers: Vec<Waiver>,
    canary_waivers: Vec<Waiver>,
) -> Result<tutor_board::project::deploys::DeployRecord, String> {
    let cw: Vec<(String, String)> = canary_waivers
        .iter()
        .map(|x| (x.gate.clone(), x.reason.clone()))
        .collect();
    let w = pairs(&waivers);
    let (id, pd, cw2) = (plan_id.clone(), period.clone(), cw.clone());
    let analysis = tauri::async_runtime::spawn_blocking(move || {
        let (p, root, target, _) = deploy::check(&id, &tools(), &w)?;
        let a = deploy::canary::analyse(
            &tools(),
            &root,
            &target,
            &p.version,
            pd.trim(),
            &p.deployments,
        );
        deploy::canary::may_promote(&a, &cw2)?;
        Ok::<_, String>(a)
    })
    .await
    .map_err(|e| format!("deploy task failed: {e}"))??;
    roll(
        app,
        root,
        plan_id,
        confirm,
        reason,
        waivers,
        Way::Canary(Box::new(analysis), cw),
    )
    .await
}

/// Aborts the canary: deletes it and nothing else. The human approved the exact command, it is audited
/// before and with its result, and the stable workload was never changed — there is nothing to undo.
#[tauri::command]
pub async fn deploy_canary_abort(
    app: AppHandle,
    root: String,
    target: TargetArg,
    version: String,
    reason: Option<String>,
) -> Result<Vec<String>, String> {
    let reason = reason
        .map(|r| r.trim().to_string())
        .filter(|r| !r.is_empty());
    let t = target.target()?;
    let label = format!(
        "abort the canary {} in {} ({}/{})",
        deploy::canary::label_of(&version),
        t.env,
        t.context,
        t.namespace
    );
    crate::board::audit_backend(
        &app,
        &root,
        "deploy",
        "canary-abort",
        &label,
        reason.as_deref(),
    )
    .map_err(|e| {
        format!(
            "the canary was not aborted: the audit log could not record it ({})",
            e.message
        )
    })?;
    let (app2, root2, ver) = (app.clone(), root.clone(), version.clone());
    let gone = tauri::async_runtime::spawn_blocking(move || {
        deploy::canary::remove(
            &tools(),
            &PathBuf::from(root2.trim()),
            &t,
            &ver,
            &mut |line| {
                let _ = app2.emit(
                    "deploy://output",
                    serde_json::json!({"planId": "", "line": line}),
                );
            },
        )
    })
    .await
    .map_err(|e| format!("deploy task failed: {e}"))?;
    let _ = crate::board::audit_backend(
        &app,
        &root,
        "deploy",
        match &gone {
            Ok(_) => "canary-aborted",
            Err(_) => "canary-abort-failed",
        },
        &match &gone {
            Ok(names) if names.is_empty() => format!("{label} · there was none"),
            Ok(names) => format!("{label} · {}", names.join(", ")),
            Err(e) => format!("{label} · {e}"),
        },
        None,
    );
    gone
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_audited_label_says_what_was_waived_and_why() {
        let w = pairs(&[Waiver {
            gate: "slo".into(),
            reason: "no source yet".into(),
        }]);
        assert_eq!(
            waived("canary of abc".into(), &w),
            "canary of abc · waived: slo (no source yet)"
        );
        assert_eq!(waived("canary of abc".into(), &[]), "canary of abc");
    }
}
