//! The canary rollout (NOTAS-r23 point 4, «features with no blocker»): a part of the traffic on the new
//! version first, read what happens, and only then promote — or abort, which puts nothing back because the
//! stable workload was never touched.
//!
//! **What a canary is here, and why.** The dxtutor talks to a cluster with `kubectl` and nothing else: no
//! service mesh, no Argo Rollouts, no Flagger. So the canary is **by replicas**, the only split plain
//! Kubernetes offers: for each Deployment of the plan, the new version goes out as a SEPARATE Deployment
//! named `<name>`[`SUFFIX`] with the same pod labels — so the Service that already fronts the workload sends
//! it pods' share of the traffic — while the stable Deployment stays exactly as it was. There is no weighted
//! routing, no header or cookie routing and no sticky sessions: the share is the share of the pods, and the
//! plan says the share it actually achieves, never the one that was asked for.
//!
//! **What is refused instead of guessed** ([`Refusal`]): a Deployment that does not exist in the namespace
//! yet (a first deploy has nothing to compare against), one whose pods no Service selects (a canary nobody
//! routes to is a lie), one where the canary would take more than [`MAX_SHARE`] of the pods (with one stable
//! pod, one canary pod is half the traffic — that is a deploy, not a canary), a document whose
//! `metadata.namespace` is another namespace, and a name already taken in the cluster. Everything in the
//! manifests that is not a Deployment is **not** canaried and only goes out on promote; the plan lists it.
use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value as Json;

use super::{kubectl, shown_kubectl, DeployPlan, Status, Target, Tools, ANN_VER};

/// The label every canary object carries, with the version as its value: how a canary is found again
/// (the cluster is the truth — a canary left by an IDE that was closed is still found).
pub const LABEL: &str = "dxtutor.io/canary";
/// Appended to the stable Deployment's name. Long enough to never be a workload's own name.
pub const SUFFIX: &str = "-dxt-canary";
/// A canary must be LESS than half of the pods: at half, the unproven version serves as much traffic as
/// the proven one, which is a deploy and not a canary. With a single stable pod there is no canary.
pub const MAX_SHARE: f64 = 0.5;
/// The shares the UI offers (percent of the stable pods).
pub const SHARES: [u8; 3] = [10, 25, 50];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Workload {
    /// the stable Deployment, untouched by the canary
    pub deployment: String,
    pub canary: String,
    /// what the cluster says the stable has right now
    pub stable_replicas: u32,
    pub canary_replicas: u32,
    /// the share of the pods the canary really gets: `canary / (stable + canary)`
    pub share: f64,
    /// the Service that will send it traffic (its selector is a subset of the pod labels)
    pub service: String,
    /// the canary manifest, as it will be applied
    pub doc: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Refusal {
    pub deployment: String,
    /// `no-stable` | `no-service` | `share-too-big` | `other-namespace` | `name-taken` | `bad-manifest`
    pub code: String,
    pub why: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanaryPlan {
    pub plan_id: String,
    pub env: String,
    pub context: String,
    pub namespace: String,
    pub version: String,
    /// the share that was asked for (percent); each workload says the share it really gets
    pub asked_share: u8,
    /// how long the analysis looks back (`15m`) — `period`, never the other word (the UI's A8)
    pub analysis_period: String,
    pub workloads: Vec<Workload>,
    pub refusals: Vec<Refusal>,
    /// what the manifests hold besides Deployments: it only goes out on promote
    pub not_canaried: Vec<String>,
    /// the exact commands the start runs
    pub commands: Vec<String>,
    /// why no canary is possible at all (then `workloads` is empty)
    pub blocked: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    pub canary: String,
    pub deployment: String,
    pub version: String,
    pub desired: u32,
    pub ready: u32,
    pub restarts: u32,
    /// the pod states as the cluster words them (`CrashLoopBackOff`…), the worst first
    pub pod_states: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Point {
    /// `pods` | `errors`
    pub id: String,
    pub status: Status,
    pub summary: String,
    pub detail: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Analysis {
    pub env: String,
    pub namespace: String,
    pub version: String,
    pub analysis_period: String,
    pub found: Vec<Found>,
    pub points: Vec<Point>,
    /// `healthy` | `degraded` | `unknown` | `none`
    pub verdict: String,
    /// the points that keep the promote shut
    pub blockers: Vec<String>,
    /// of those, the ones a reason can open (never in production for a failed one)
    pub waivable: Vec<String>,
    /// the exact command an abort would run — the UI shows it in the approval dialog and never writes a
    /// command of its own
    pub abort_commands: Vec<String>,
    pub notes: String,
}

pub(super) fn kube_json(
    t: &Tools,
    target: &Target,
    root: &Path,
    args: &[&str],
) -> Result<Json, String> {
    let o = kubectl(t, target, args, root, None);
    if o.code != 0 {
        let e = format!("{}{}", o.stderr.trim(), o.stdout.trim());
        return Err(tutor_protect::redact::current().mask(e.trim()));
    }
    serde_json::from_str(&o.stdout)
        .map_err(|e| format!("kubectl answered something that is not JSON: {e}"))
}

/// `spec.template.metadata.labels` of a Deployment document.
pub(super) fn pod_labels(v: &serde_norway::Value) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    let labels = v
        .get("spec")
        .and_then(|s| s.get("template"))
        .and_then(|t| t.get("metadata"))
        .and_then(|m| m.get("labels"));
    if let Some(serde_norway::Value::Mapping(m)) = labels {
        for (k, val) in m {
            if let (Some(k), Some(val)) = (k.as_str(), val.as_str()) {
                out.insert(k.to_string(), val.to_string());
            }
        }
    }
    out
}

/// The namespace's Services, each with its selector; a Service without a selector (an ExternalName, or one
/// with hand-made Endpoints) selects nothing and is left out.
pub(super) fn services(
    t: &Tools,
    target: &Target,
    root: &Path,
) -> Result<Vec<(String, BTreeMap<String, String>)>, String> {
    let v = kube_json(
        t,
        target,
        root,
        &["-n", &target.namespace, "get", "svc", "-o", "json"],
    )?;
    let mut out = vec![];
    for s in v["items"].as_array().into_iter().flatten() {
        let name = s["metadata"]["name"]
            .as_str()
            .unwrap_or_default()
            .to_string();
        let Some(sel) = s["spec"]["selector"].as_object() else {
            continue;
        };
        if sel.is_empty() {
            continue;
        }
        let m: BTreeMap<String, String> = sel
            .iter()
            .filter_map(|(k, v)| v.as_str().map(|v| (k.clone(), v.to_string())))
            .collect();
        out.push((name, m));
    }
    Ok(out)
}

/// The Service that fronts these pods: its selector must be a non-empty subset of the pod labels, as
/// Kubernetes matches them.
fn service_for(
    svcs: &[(String, BTreeMap<String, String>)],
    labels: &BTreeMap<String, String>,
) -> Option<String> {
    svcs.iter()
        .find(|(_, sel)| sel.iter().all(|(k, v)| labels.get(k) == Some(v)))
        .map(|(n, _)| n.clone())
}

/// The Deployment of `v` under another name, with `replicas` pods and `label` = the version on it and on its
/// pods — the canary's, and the green side's of [`super::green`].
pub(super) fn side_doc(
    v: &serde_norway::Value,
    name: &str,
    replicas: u32,
    label: &str,
    version: &str,
) -> Result<serde_norway::Value, String> {
    use serde_norway::{Mapping, Value};
    let mut v = v.clone();
    let m = v
        .as_mapping_mut()
        .ok_or("this Deployment document is not a mapping")?;
    let meta = m
        .entry(Value::from("metadata"))
        .or_insert_with(|| Value::Mapping(Mapping::new()))
        .as_mapping_mut()
        .ok_or("metadata is not a mapping")?;
    meta.insert(Value::from("name"), Value::from(name));
    // the namespace comes from the command (`-n`), never from the document
    meta.remove(Value::from("namespace"));
    let labels = meta
        .entry(Value::from("labels"))
        .or_insert_with(|| Value::Mapping(Mapping::new()))
        .as_mapping_mut()
        .ok_or("metadata.labels is not a mapping")?;
    labels.insert(Value::from(label), Value::from(version));
    let anns = meta
        .entry(Value::from("annotations"))
        .or_insert_with(|| Value::Mapping(Mapping::new()))
        .as_mapping_mut()
        .ok_or("metadata.annotations is not a mapping")?;
    anns.insert(Value::from(ANN_VER), Value::from(version));
    let spec = m
        .get_mut(Value::from("spec"))
        .and_then(Value::as_mapping_mut)
        .ok_or("this Deployment has no spec")?;
    spec.insert(Value::from("replicas"), Value::from(replicas));
    // the canary's pods say they are the canary; the Service's selector does not see this label, so the
    // routing does not change — it is here so the pods, and the project's queries, can tell them apart
    let tmpl_labels = spec
        .get_mut(Value::from("template"))
        .and_then(Value::as_mapping_mut)
        .ok_or("this Deployment has no spec.template")?
        .entry(Value::from("metadata"))
        .or_insert_with(|| Value::Mapping(Mapping::new()))
        .as_mapping_mut()
        .ok_or("spec.template.metadata is not a mapping")?
        .entry(Value::from("labels"))
        .or_insert_with(|| Value::Mapping(Mapping::new()))
        .as_mapping_mut()
        .ok_or("spec.template.metadata.labels is not a mapping")?;
    tmpl_labels.insert(Value::from(label), Value::from(version));
    Ok(v)
}

fn canary_doc(
    v: &serde_norway::Value,
    canary: &str,
    replicas: u32,
    version: &str,
) -> Result<String, String> {
    serde_norway::to_string(&side_doc(v, canary, replicas, LABEL, version)?)
        .map_err(|e| format!("the canary manifest could not be written: {e}"))
}

fn round_share(stable: u32, pct: u8) -> u32 {
    let k = (f64::from(stable) * f64::from(pct) / 100.0).round() as u32;
    k.max(1)
}

/// Checks `15m`-style periods: a number and `s`, `m` or `h`.
pub fn good_period(p: &str) -> bool {
    let p = p.trim();
    p.len() >= 2
        && matches!(p.chars().last(), Some('s' | 'm' | 'h'))
        && p[..p.len() - 1].chars().all(|c| c.is_ascii_digit())
        && p[..p.len() - 1].parse::<u32>().is_ok_and(|n| n > 0)
}

/// The canary of a deploy plan: what would be applied, with what share, and what is refused.
/// Reads the cluster (Deployments and Services) — it writes nothing.
pub fn plan(
    t: &Tools,
    p: &DeployPlan,
    root: &Path,
    target: &Target,
    manifests: &str,
    share: u8,
    period: &str,
) -> Result<CanaryPlan, String> {
    if !SHARES.contains(&share) {
        return Err(format!(
            "a canary's share is one of {} percent, not {share}",
            SHARES.map(|s| s.to_string()).join(", ")
        ));
    }
    if !good_period(period) {
        return Err(format!(
            "{period:?} is not a period to look back over (a number and s, m or h, like 15m)"
        ));
    }
    // the credential the canary's commands run with (what is shown stays the human's)
    let creds = super::creds::for_target(t, root, target, &super::load_config(root)?)?;
    let target = creds.as_ref().map(|c| c.target()).unwrap_or(target);
    let version = p.version.chars().take(12).collect::<String>();
    let mut out = CanaryPlan {
        plan_id: p.id.clone(),
        env: p.env.clone(),
        context: p.context.clone(),
        namespace: p.namespace.clone(),
        version: p.version.clone(),
        asked_share: share,
        analysis_period: period.trim().to_string(),
        workloads: vec![],
        refusals: vec![],
        not_canaried: vec![],
        commands: vec![],
        blocked: None,
    };
    let svcs = match services(t, target, root) {
        Ok(s) => s,
        Err(e) => {
            out.blocked = Some(format!(
                "the cluster did not answer, so no canary can be planned: {e}"
            ));
            return Ok(out);
        }
    };
    let live: Json = kube_json(
        t,
        target,
        root,
        &["-n", &target.namespace, "get", "deploy", "-o", "json"],
    )
    .unwrap_or(Json::Null);
    let live_names: Vec<String> = live["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|d| d["metadata"]["name"].as_str().map(String::from))
        .collect();
    let replicas_of = |name: &str| -> Option<u32> {
        live["items"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|d| d["metadata"]["name"].as_str() == Some(name))
            .and_then(|d| d["spec"]["replicas"].as_u64())
            .map(|r| r as u32)
    };
    use serde::Deserialize;
    for doc in serde_norway::Deserializer::from_str(manifests) {
        let Ok(v) = serde_norway::Value::deserialize(doc) else {
            break;
        };
        let kind = v
            .get("kind")
            .and_then(|k| k.as_str())
            .unwrap_or_default()
            .to_string();
        let name = v
            .get("metadata")
            .and_then(|m| m.get("name"))
            .and_then(|n| n.as_str())
            .unwrap_or_default()
            .to_string();
        if kind != "Deployment" {
            if !kind.is_empty() {
                out.not_canaried.push(if name.is_empty() {
                    kind
                } else {
                    format!("{kind}/{name}")
                });
            }
            continue;
        }
        let refuse = |out: &mut CanaryPlan, code: &str, why: String| {
            out.refusals.push(Refusal {
                deployment: name.clone(),
                code: code.into(),
                why,
            });
        };
        if let Some(ns) = v
            .get("metadata")
            .and_then(|m| m.get("namespace"))
            .and_then(|n| n.as_str())
        {
            if ns != target.namespace {
                refuse(
                    &mut out,
                    "other-namespace",
                    format!(
                        "the document says namespace {ns}, the deploy goes to {}",
                        target.namespace
                    ),
                );
                continue;
            }
        }
        let canary = format!("{name}{SUFFIX}");
        if live_names.contains(&canary) {
            refuse(
                &mut out,
                "name-taken",
                format!(
                    "{canary} already exists in {}: abort that canary first",
                    target.namespace
                ),
            );
            continue;
        }
        let Some(stable) = replicas_of(&name) else {
            refuse(
                &mut out,
                "no-stable",
                format!(
                    "there is no {name} in {} yet: the first deploy of a workload is a rolling update",
                    target.namespace
                ),
            );
            continue;
        };
        if stable == 0 {
            refuse(
                &mut out,
                "no-stable",
                format!(
                    "{name} is scaled to zero in {}: there is no traffic to split",
                    target.namespace
                ),
            );
            continue;
        }
        let labels = pod_labels(&v);
        let Some(service) = service_for(&svcs, &labels) else {
            refuse(
                &mut out,
                "no-service",
                format!(
                    "no Service in {} selects {name}'s pods, so a canary would get no traffic",
                    target.namespace
                ),
            );
            continue;
        };
        let k = round_share(stable, share);
        let real = f64::from(k) / f64::from(stable + k);
        if real >= MAX_SHARE {
            refuse(
                &mut out,
                "share-too-big",
                format!(
                    "{k} canary pod(s) beside {stable} stable one(s) is {:.0}% of the traffic, and a canary has to stay under {:.0}%",
                    real * 100.0,
                    MAX_SHARE * 100.0
                ),
            );
            continue;
        }
        let doc = match canary_doc(&v, &canary, k, &version) {
            Ok(d) => d,
            Err(e) => {
                refuse(&mut out, "bad-manifest", e);
                continue;
            }
        };
        out.workloads.push(Workload {
            deployment: name.clone(),
            canary,
            stable_replicas: stable,
            canary_replicas: k,
            share: real,
            service,
            doc,
        });
    }
    if out.workloads.is_empty() && out.blocked.is_none() {
        out.blocked = Some(if out.refusals.is_empty() {
            "the manifests have no Deployment to canary".into()
        } else {
            format!(
                "no workload can be canaried: {}",
                out.refusals
                    .iter()
                    .map(|r| format!("{} ({})", r.deployment, r.code))
                    .collect::<Vec<_>>()
                    .join(", ")
            )
        });
    }
    for w in &out.workloads {
        out.commands.push(format!(
            "{}   # {} · {} of {} pod(s) on {} ({:.0}% of the traffic)",
            shown_kubectl(target, &format!("-n {} apply -f -", target.namespace)),
            w.canary,
            w.canary_replicas,
            w.stable_replicas + w.canary_replicas,
            version,
            w.share * 100.0
        ));
        out.commands.push(shown_kubectl(
            target,
            &format!(
                "-n {} rollout status deploy/{} --timeout=180s",
                target.namespace, w.canary
            ),
        ));
    }
    Ok(out)
}

/// Applies the canary of `cp`, telling `on` each line. The stable workloads are not touched.
pub fn start(
    t: &Tools,
    cp: &CanaryPlan,
    root: &Path,
    target: &Target,
    on: &mut dyn FnMut(&str),
) -> Result<(), String> {
    if let Some(b) = &cp.blocked {
        return Err(b.clone());
    }
    // the credential the canary's commands run with (what is shown stays the human's)
    let creds = super::creds::for_target(t, root, target, &super::load_config(root)?)?;
    let target = creds.as_ref().map(|c| c.target()).unwrap_or(target);
    for w in &cp.workloads {
        let args = ["-n", target.namespace.as_str(), "apply", "-f", "-"];
        on(&format!(
            "$ {}   # {}",
            shown_kubectl(target, &args[..].join(" ")),
            w.canary
        ));
        let o = kubectl(t, target, &args, root, Some(&w.doc));
        for l in format!("{}{}", o.stdout, o.stderr)
            .lines()
            .filter(|l| !l.trim().is_empty())
        {
            on(&tutor_protect::redact::current().mask(l));
        }
        if o.code != 0 {
            return Err(format!("{} was not applied", w.canary));
        }
        let st = [
            "-n",
            target.namespace.as_str(),
            "rollout",
            "status",
            &format!("deploy/{}", w.canary),
            "--timeout=180s",
        ];
        let st: Vec<&str> = st.iter().map(|s| *s).collect();
        on(&format!("$ {}", shown_kubectl(target, &st[..].join(" "))));
        let o = kubectl(t, target, &st, root, None);
        for l in format!("{}{}", o.stdout, o.stderr)
            .lines()
            .filter(|l| !l.trim().is_empty())
        {
            on(&tutor_protect::redact::current().mask(l));
        }
        if o.code != 0 {
            return Err(format!(
                "{} did not become ready — the stable workload is untouched; abort the canary or read its pods",
                w.canary
            ));
        }
    }
    Ok(())
}

/// The pods of one Deployment in a `get pods` answer: how many are ready, the restarts, and the states the
/// cluster words as a problem.
pub(super) fn pods_of(pods: &Json, deployment: &str) -> (u32, u32, Vec<String>) {
    let mut ready = 0;
    let mut restarts = 0;
    let mut states: Vec<String> = vec![];
    for p in pods["items"].as_array().into_iter().flatten() {
        let owned = p["metadata"]["ownerReferences"]
            .as_array()
            .into_iter()
            .flatten()
            .any(|o| {
                o["name"]
                    .as_str()
                    .is_some_and(|n| n.starts_with(&format!("{deployment}-")))
            });
        if !owned {
            continue;
        }
        let conds = p["status"]["conditions"].as_array();
        let is_ready = conds
            .into_iter()
            .flatten()
            .any(|c| c["type"].as_str() == Some("Ready") && c["status"].as_str() == Some("True"));
        if is_ready {
            ready += 1;
        }
        for c in p["status"]["containerStatuses"]
            .as_array()
            .into_iter()
            .flatten()
        {
            restarts += c["restartCount"].as_u64().unwrap_or(0) as u32;
            if let Some(r) = c["state"]["waiting"]["reason"].as_str() {
                if !states.contains(&r.to_string()) {
                    states.push(r.to_string());
                }
            }
            if let Some(r) = c["state"]["terminated"]["reason"].as_str() {
                if r != "Completed" && !states.contains(&r.to_string()) {
                    states.push(r.to_string());
                }
            }
        }
    }
    (ready, restarts, states)
}

/// The canaries of this version in the namespace, as the CLUSTER has them (so one left behind by an IDE
/// that was closed is found too), with their pods.
pub fn found(t: &Tools, root: &Path, target: &Target, version: &str) -> Result<Vec<Found>, String> {
    let ver = version.chars().take(12).collect::<String>();
    let sel = format!("{LABEL}={ver}");
    let ds = kube_json(
        t,
        target,
        root,
        &[
            "-n",
            &target.namespace,
            "get",
            "deploy",
            "-l",
            &sel,
            "-o",
            "json",
        ],
    )?;
    let pods = kube_json(
        t,
        target,
        root,
        &[
            "-n",
            &target.namespace,
            "get",
            "pods",
            "-l",
            &sel,
            "-o",
            "json",
        ],
    )
    .unwrap_or(Json::Null);
    let mut out = vec![];
    for d in ds["items"].as_array().into_iter().flatten() {
        let canary = d["metadata"]["name"]
            .as_str()
            .unwrap_or_default()
            .to_string();
        let deployment = canary.strip_suffix(SUFFIX).unwrap_or(&canary).to_string();
        let desired = d["spec"]["replicas"].as_u64().unwrap_or(0) as u32;
        let (ready, restarts, states) = pods_of(&pods, &canary);
        out.push(Found {
            canary,
            deployment,
            version: ver.clone(),
            desired,
            ready,
            restarts,
            pod_states: states,
        });
    }
    out.sort_by(|a, b| a.canary.cmp(&b.canary));
    Ok(out)
}

fn pct(x: f64) -> String {
    format!("{:.2}%", x * 100.0)
}

/// What the canary's pods and the project's metrics say about it. Reads only.
pub fn analyse(
    t: &Tools,
    root: &Path,
    target: &Target,
    version: &str,
    period: &str,
    deployments: &[String],
) -> Analysis {
    let period = if good_period(period) {
        period.trim()
    } else {
        "15m"
    };
    let mut a = Analysis {
        env: target.env.clone(),
        namespace: target.namespace.clone(),
        version: version.to_string(),
        analysis_period: period.to_string(),
        found: vec![],
        points: vec![],
        verdict: "none".into(),
        blockers: vec![],
        waivable: vec![],
        abort_commands: remove_commands(target, version),
        notes: String::new(),
    };
    match found(t, root, target, version) {
        Ok(f) => a.found = f,
        Err(e) => {
            a.verdict = "unknown".into();
            a.points.push(Point {
                id: "pods".into(),
                status: Status::NotConnected,
                summary: format!("the cluster did not answer: {e}"),
                detail: String::new(),
            });
            a.blockers.push("pods".into());
            a.waivable.push("pods".into());
            return a;
        }
    }
    if a.found.is_empty() {
        a.notes = format!(
            "no canary of {} in {}",
            version.chars().take(12).collect::<String>(),
            target.namespace
        );
        return a;
    }
    // pods
    let not_ready: Vec<&Found> = a.found.iter().filter(|f| f.ready < f.desired).collect();
    let restarts: u32 = a.found.iter().map(|f| f.restarts).sum();
    let bad: Vec<String> = a
        .found
        .iter()
        .flat_map(|f| {
            f.pod_states
                .iter()
                .map(move |s| format!("{}: {s}", f.canary))
        })
        .collect();
    let line = a
        .found
        .iter()
        .map(|f| {
            format!(
                "{}: {}/{} ready, {} restart(s)",
                f.canary, f.ready, f.desired, f.restarts
            )
        })
        .collect::<Vec<_>>()
        .join(" · ");
    a.points.push(
        if !not_ready.is_empty() || !bad.is_empty() || restarts > 0 {
            Point {
                id: "pods".into(),
                status: Status::Failed,
                summary: line,
                detail: bad.join("\n"),
            }
        } else {
            Point {
                id: "pods".into(),
                status: Status::Ok,
                summary: line,
                detail: String::new(),
            }
        },
    );
    // errors, from the project's metrics source
    a.points
        .push(errors_point(t, root, period, deployments, true));
    let failed: Vec<String> = a
        .points
        .iter()
        .filter(|p| p.status == Status::Failed)
        .map(|p| p.id.clone())
        .collect();
    let unsure: Vec<String> = a
        .points
        .iter()
        .filter(|p| matches!(p.status, Status::NotConnected | Status::NotInstalled))
        .map(|p| p.id.clone())
        .collect();
    a.verdict = if !failed.is_empty() {
        "degraded"
    } else if !unsure.is_empty() {
        "unknown"
    } else {
        "healthy"
    }
    .into();
    // a failed point always holds the promote; «not connected» only in production — and either way the
    // human may open it with a reason, except a failed one in production (the same rule as the gates)
    a.blockers = failed.clone();
    if target.env == "production" {
        a.blockers.extend(unsure.clone());
        a.waivable = unsure;
    } else {
        a.waivable = failed;
    }
    a
}

/// The error rate the project's metrics give over the period. `canary`: read the canary alone when the project
/// declares how; otherwise the Service as a whole (which, after a blue-green switch, IS the new version).
pub(super) fn errors_point(
    t: &Tools,
    root: &Path,
    period: &str,
    deployments: &[String],
    canary: bool,
) -> Point {
    let split = canary;
    let l = match crate::metrics::live(t.store, root) {
        Ok(l) => l,
        Err(u) => {
            return Point {
                id: "errors".into(),
                status: Status::NotConnected,
                summary: if u.notes == "not connected" {
                    "no metrics source connected: nothing reads what the new version is doing"
                        .into()
                } else {
                    format!("metrics: {}", u.notes)
                },
                detail: u.hint.unwrap_or_default(),
            }
        }
    };
    let mine = crate::metrics::slos_for(&l.slos, deployments);
    if mine.is_empty() {
        return Point {
            id: "errors".into(),
            status: Status::NotConnected,
            summary: format!(
                "no SLO in {} covers {}",
                crate::metrics::SLO_FILE,
                if deployments.is_empty() {
                    "these manifests".to_string()
                } else {
                    deployments.join(", ")
                }
            ),
            detail: String::new(),
        };
    }
    let (mut lines, mut queries, mut over, mut unknown) = (vec![], vec![], vec![], vec![]);
    for s in mine {
        let allowed = 1.0 - s.objective / 100.0;
        let canary = s
            .canary_errors
            .as_deref()
            .zip(s.canary_total.as_deref())
            .filter(|_| split);
        let (q_err, q_tot, whose) = match canary {
            Some((e, tt)) => (e, tt, "the canary"),
            None => (
                s.errors.as_str(),
                s.total.as_str(),
                "the service as a whole",
            ),
        };
        match crate::metrics::ratio_over(&l.prom, q_err, q_tot, period) {
            Ok((r, qs)) => {
                queries.extend(qs);
                match r {
                    None => {
                        lines.push(format!("{}: no requests in the last {period}", s.name));
                        unknown.push(s.name.clone());
                    }
                    Some(x) => {
                        lines.push(format!(
                            "{}: {} errors in the last {period} ({whose}), {:.1}× the {} the objective allows",
                            s.name,
                            pct(x),
                            if allowed > 0.0 { x / allowed } else { 0.0 },
                            pct(allowed)
                        ));
                        if allowed > 0.0 && x > allowed {
                            over.push(s.name.clone());
                        }
                    }
                }
                if split && canary.is_none() {
                    lines.push(format!(
                        "{}: these numbers are both versions — declare canaryErrors and canaryTotal in {} to read the canary alone",
                        s.name,
                        crate::metrics::SLO_FILE
                    ));
                }
            }
            Err(e) => {
                lines.push(format!("{}: {e}", s.name));
                unknown.push(s.name.clone());
            }
        }
    }
    let summary = lines.join(" · ");
    let detail = format!(
        "Prometheus {} at {}\n{}",
        l.version,
        l.prom.url,
        queries.join("\n")
    );
    if !over.is_empty() {
        Point {
            id: "errors".into(),
            status: Status::Failed,
            summary,
            detail,
        }
    } else if !unknown.is_empty() {
        Point {
            id: "errors".into(),
            status: Status::NotConnected,
            summary,
            detail,
        }
    } else {
        Point {
            id: "errors".into(),
            status: Status::Ok,
            summary,
            detail,
        }
    }
}

/// The rule for promoting a canary: a failed point always holds it, «not connected» holds it in production,
/// and a waiver needs a reason and must be one the analysis allows. Decided here, never in the UI.
pub fn may_promote(a: &Analysis, waivers: &[(String, String)]) -> Result<(), String> {
    if a.found.is_empty() {
        return Err(format!(
            "there is no canary of {} in {}",
            a.version.chars().take(12).collect::<String>(),
            a.namespace
        ));
    }
    let mut left = vec![];
    for b in &a.blockers {
        match waivers.iter().find(|(g, _)| g == b) {
            Some((_, why)) if why.trim().chars().count() >= 3 && a.waivable.contains(b) => {}
            Some((_, why)) if why.trim().chars().count() < 3 => {
                return Err(format!("waiving {b} needs a reason"))
            }
            Some(_) => return Err(format!("{b} cannot be waived in {}", a.env)),
            None => left.push(b.clone()),
        }
    }
    if left.is_empty() {
        Ok(())
    } else {
        Err(format!("the canary is {}: {}", a.verdict, left.join(", ")))
    }
}

/// Deletes the canaries of a version. The stable workloads are not touched, so this is the safe
/// direction: aborting restores nothing because nothing was changed.
pub fn remove(
    t: &Tools,
    root: &Path,
    target: &Target,
    version: &str,
    on: &mut dyn FnMut(&str),
) -> Result<Vec<String>, String> {
    // the credential the canary's commands run with (what is shown stays the human's)
    let creds = super::creds::for_target(t, root, target, &super::load_config(root)?)?;
    let target = creds.as_ref().map(|c| c.target()).unwrap_or(target);
    let fs = found(t, root, target, version)?;
    if fs.is_empty() {
        return Ok(vec![]);
    }
    let ver = version.chars().take(12).collect::<String>();
    let sel = format!("{LABEL}={ver}");
    let args = [
        "-n",
        target.namespace.as_str(),
        "delete",
        "deploy",
        "-l",
        &sel,
        "--wait=true",
    ];
    on(&format!("$ {}", shown_kubectl(target, &args[..].join(" "))));
    let o = kubectl(t, target, &args, root, None);
    for l in format!("{}{}", o.stdout, o.stderr)
        .lines()
        .filter(|l| !l.trim().is_empty())
    {
        on(&tutor_protect::redact::current().mask(l));
    }
    if o.code != 0 {
        return Err(format!("the canary of {ver} was not deleted"));
    }
    Ok(fs.into_iter().map(|f| f.canary).collect())
}

/// The exact commands an abort runs (for the approval dialog).
pub fn remove_commands(target: &Target, version: &str) -> Vec<String> {
    let ver = version.chars().take(12).collect::<String>();
    vec![shown_kubectl(
        target,
        &format!(
            "-n {} delete deploy -l {LABEL}={ver} --wait=true",
            target.namespace
        ),
    )]
}

/// Who the canary belongs to, for the audit line and the record.
pub fn label_of(version: &str) -> String {
    format!("{LABEL}={}", version.chars().take(12).collect::<String>())
}

#[cfg(test)]
#[path = "canary/tests.rs"]
mod tests;
