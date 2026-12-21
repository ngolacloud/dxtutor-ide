//! The blue-green rollout (ADR-0015): the whole new version beside the one that serves, with no traffic; then
//! the traffic moves at once, and moves back at once if it went wrong.
//!
//! **How, with plain Kubernetes.** The stable Deployment is the *blue* side. The *green* one is a separate
//! Deployment, `<name>`[`SUFFIX`], with as many pods as the blue has now and the same manifest except for ONE
//! pod label: a label every Service in front of the workload selects by, which gets another value. So no Service
//! sends the green side anything until the human switches, and the switch is one field of the Service's selector.
//! If somebody applies the project's manifests in the middle, the Service's own selector comes back and the
//! traffic returns to blue: the version that was serving.
//!
//! - **start:** applies the green side and waits for it. Nothing that serves is touched.
//! - **switch:** only with every green pod ready (no waiver opens that), and through the deploy's own gate: this
//!   is the moment the new version starts serving. Each patch tests the value it replaces, so a Service somebody
//!   changed meanwhile is not overwritten; if one Service fails, the ones already moved go back.
//! - **back:** the same patch the other way. No gate: going back must never wait.
//! - **finish:** the manifests go out while the traffic is still on green (everything but the switched
//!   Services), the blue side becomes the new version, the Services return to it, and only then green goes.
//! - **discard:** deletes the green side, refused while any Service still sends it traffic.
//!
//! **What is refused instead of guessed** ([`Refusal`]): no workload or no Service yet, two Services with no
//! label in common, a label a NetworkPolicy selects these pods by (green would run outside the policy), a
//! persistent volume (two whole versions would write to it), another workload behind the same Service (it
//! would lose its traffic), and a name already taken.
use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value as Json;

use super::canary::{self, kube_json, pod_labels, pods_of, services, Point, Refusal};
use super::{kubectl, shown_kubectl, DeployPlan, Out, Status, Target, Tools};

/// On the green Deployment and its pods, with the version as its value: how it is found again.
pub const LABEL: &str = "dxtutor.io/green";
/// How the traffic moves, kept on the green Deployment (the cluster is the truth, not this IDE).
pub const ANN_SWITCH: &str = "dxtutor.io/green-switch";
/// Appended to the Deployment's name and to the value of the label the Services select by.
pub const SUFFIX: &str = "-dxt-green";
/// The longest value a Kubernetes label takes.
const LABEL_MAX: usize = 63;

/// How the traffic of one workload moves: the Services in front of it, and the selector's label with its two
/// values.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Switch {
    pub key: String,
    pub blue: String,
    pub green: String,
    pub services: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Workload {
    /// the Deployment that serves now, untouched until the finish
    pub deployment: String,
    pub green: String,
    /// as many pods as the blue side has right now
    pub replicas: u32,
    pub switch: Switch,
    /// the green manifest, as it will be applied
    pub doc: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GreenPlan {
    pub plan_id: String,
    pub env: String,
    pub context: String,
    pub namespace: String,
    pub version: String,
    pub workloads: Vec<Workload>,
    pub refusals: Vec<Refusal>,
    /// what the manifests hold besides these Deployments: it only goes out on finish
    pub not_included: Vec<String>,
    /// the exact commands the start runs
    pub commands: Vec<String>,
    pub blocked: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    pub green: String,
    pub deployment: String,
    pub version: String,
    pub desired: u32,
    pub ready: u32,
    pub restarts: u32,
    pub pod_states: Vec<String>,
    pub services: Vec<String>,
    /// where its Services send the traffic: `blue` | `green` | `mixed`
    pub traffic: String,
    #[serde(skip)]
    pub switch: Option<Switch>,
}

/// The green side as the CLUSTER has it now.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct State {
    pub env: String,
    pub namespace: String,
    pub found: Vec<Found>,
    /// `none` | `waiting` (the traffic is on blue) | `live` (on green) | `mixed`
    pub phase: String,
    /// every green pod is ready
    pub ready: bool,
    pub points: Vec<Point>,
    /// the exact commands of each next step — the UI shows them and never writes one of its own
    pub switch_commands: Vec<String>,
    pub back_commands: Vec<String>,
    /// what the finish runs before the plan's own commands (only with the traffic on green)
    pub finish_commands: Vec<String>,
    pub discard_commands: Vec<String>,
}

fn short(version: &str) -> String {
    version.chars().take(12).collect()
}

fn say(o: &Out, on: &mut dyn FnMut(&str)) {
    for l in format!("{}{}", o.stdout, o.stderr)
        .lines()
        .filter(|l| !l.trim().is_empty())
    {
        on(&tutor_protect::redact::current().mask(l));
    }
}

/// Whether the network policies of the namespace pick pods by this label and value: then the green pods, which
/// carry another value, would be outside a policy that covers the blue ones.
fn policy_picks(v: &Json, key: &str, value: &str) -> bool {
    match v {
        Json::Array(a) => a.iter().any(|x| policy_picks(x, key, value)),
        Json::Object(m) => m.iter().any(|(k, x)| {
            (k == "podSelector"
                && (x["matchLabels"][key].as_str() == Some(value)
                    || x["matchExpressions"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .any(|e| e["key"].as_str() == Some(key))))
                || policy_picks(x, key, value)
        }),
        _ => false,
    }
}

fn selects(sel: &BTreeMap<String, String>, labels: &BTreeMap<String, String>) -> bool {
    !sel.is_empty() && sel.iter().all(|(k, v)| labels.get(k) == Some(v))
}

/// `spec.template.metadata.labels` of a live object.
fn live_labels(d: &Json) -> BTreeMap<String, String> {
    d["spec"]["template"]["metadata"]["labels"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(k, v)| v.as_str().map(|v| (k.clone(), v.to_string())))
        .collect()
}

/// The label the traffic will move by, or why there is none (`code`, `why`).
fn choose(
    name: &str,
    labels: &BTreeMap<String, String>,
    svcs: &[(String, BTreeMap<String, String>)],
    policies: &Result<Json, String>,
    namespace: &str,
) -> Result<Switch, (&'static str, String)> {
    let fronting: Vec<&(String, BTreeMap<String, String>)> =
        svcs.iter().filter(|(_, s)| selects(s, labels)).collect();
    if fronting.is_empty() {
        return Err((
            "no-service",
            format!(
                "no Service in {namespace} selects {name}'s pods, so there is no traffic to switch"
            ),
        ));
    }
    let names: Vec<String> = fronting.iter().map(|(n, _)| n.clone()).collect();
    let common: Vec<(&String, &String)> = fronting[0]
        .1
        .iter()
        .filter(|(k, _)| fronting.iter().all(|(_, s)| s.contains_key(*k)))
        .collect();
    if common.is_empty() {
        return Err((
            "no-label",
            format!(
                "the Services {} select {name}'s pods by different labels: no single one moves the traffic",
                names.join(", ")
            ),
        ));
    }
    let policies = policies.as_ref().map_err(|e| {
        (
            "network-policy",
            format!("the network policies of {namespace} could not be read, and the green pods could be outside them: {e}"),
        )
    })?;
    let free: Vec<&(&String, &String)> = common
        .iter()
        .filter(|(k, v)| !policy_picks(policies, k, v))
        .collect();
    if free.is_empty() {
        return Err((
            "network-policy",
            format!(
                "a NetworkPolicy selects {name}'s pods by {}: the green pods would run outside it",
                common
                    .iter()
                    .map(|(k, _)| k.as_str())
                    .collect::<Vec<_>>()
                    .join(", ")
            ),
        ));
    }
    let Some((k, v)) = free
        .iter()
        .find(|(_, v)| v.chars().count() + SUFFIX.len() <= LABEL_MAX)
    else {
        return Err((
            "label-too-long",
            format!("{name}'s label value is too long to have a green one ({LABEL_MAX} characters at most)"),
        ));
    };
    Ok(Switch {
        key: k.to_string(),
        blue: v.to_string(),
        green: format!("{v}{SUFFIX}"),
        services: names,
    })
}

fn green_doc(
    v: &serde_norway::Value,
    green: &str,
    replicas: u32,
    version: &str,
    sw: &Switch,
) -> Result<String, String> {
    use serde_norway::{Mapping, Value};
    let mut v = canary::side_doc(v, green, replicas, LABEL, version)?;
    let bad = "this Deployment document is not readable";
    let root = v.as_mapping_mut().ok_or(bad)?;
    root.get_mut(Value::from("metadata"))
        .and_then(Value::as_mapping_mut)
        .ok_or(bad)?
        .entry(Value::from("annotations"))
        .or_insert_with(|| Value::Mapping(Mapping::new()))
        .as_mapping_mut()
        .ok_or(bad)?
        .insert(
            Value::from(ANN_SWITCH),
            Value::from(serde_json::to_string(sw).map_err(|e| e.to_string())?),
        );
    let spec = root
        .get_mut(Value::from("spec"))
        .and_then(Value::as_mapping_mut)
        .ok_or(bad)?;
    if let Some(sel) = spec
        .get_mut(Value::from("selector"))
        .and_then(Value::as_mapping_mut)
    {
        let by_expression = sel
            .get(Value::from("matchExpressions"))
            .and_then(Value::as_sequence)
            .into_iter()
            .flatten()
            .any(|e| e.get("key").and_then(Value::as_str) == Some(sw.key.as_str()));
        if by_expression {
            return Err(format!(
                "its selector uses an expression on {}, which cannot take the green value",
                sw.key
            ));
        }
        if let Some(m) = sel
            .get_mut(Value::from("matchLabels"))
            .and_then(Value::as_mapping_mut)
        {
            if m.contains_key(Value::from(sw.key.as_str())) {
                m.insert(Value::from(sw.key.as_str()), Value::from(sw.green.as_str()));
            }
        }
    }
    spec.get_mut(Value::from("template"))
        .and_then(Value::as_mapping_mut)
        .and_then(|t| t.get_mut(Value::from("metadata")))
        .and_then(Value::as_mapping_mut)
        .and_then(|m| m.get_mut(Value::from("labels")))
        .and_then(Value::as_mapping_mut)
        .ok_or(bad)?
        .insert(Value::from(sw.key.as_str()), Value::from(sw.green.as_str()));
    serde_norway::to_string(&v).map_err(|e| format!("the green manifest could not be written: {e}"))
}

/// Whether the pods of this document mount a persistent volume claim.
fn claims_a_volume(v: &serde_norway::Value) -> bool {
    v.get("spec")
        .and_then(|s| s.get("template"))
        .and_then(|t| t.get("spec"))
        .and_then(|s| s.get("volumes"))
        .and_then(|v| v.as_sequence())
        .into_iter()
        .flatten()
        .any(|x| x.get("persistentVolumeClaim").is_some())
}

/// The green side of a deploy plan: what would be applied, by which label the traffic will move, and what is
/// refused. Reads the cluster — it writes nothing.
pub fn plan(
    t: &Tools,
    p: &DeployPlan,
    root: &Path,
    target: &Target,
    manifests: &str,
) -> Result<GreenPlan, String> {
    // the credential these commands run with (what is shown stays the human's)
    let creds = super::creds::for_target(t, root, target, &super::load_config(root)?)?;
    let target = creds.as_ref().map(|c| c.target()).unwrap_or(target);
    let version = short(&p.version);
    let ns = target.namespace.clone();
    let mut out = GreenPlan {
        plan_id: p.id.clone(),
        env: p.env.clone(),
        context: p.context.clone(),
        namespace: ns.clone(),
        version: p.version.clone(),
        workloads: vec![],
        refusals: vec![],
        not_included: vec![],
        commands: vec![],
        blocked: None,
    };
    let read = services(t, target, root).and_then(|s| {
        Ok((
            s,
            kube_json(
                t,
                target,
                root,
                &["-n", &ns, "get", "deploy,sts,ds", "-o", "json"],
            )?,
        ))
    });
    let (svcs, live) = match read {
        Ok(x) => x,
        Err(e) => {
            out.blocked = Some(format!(
                "the cluster did not answer, so no green side can be planned: {e}"
            ));
            return Ok(out);
        }
    };
    let policies = kube_json(
        t,
        target,
        root,
        &["-n", &ns, "get", "networkpolicy", "-o", "json"],
    );
    let items: Vec<&Json> = live["items"].as_array().into_iter().flatten().collect();
    let deploy = |name: &str| -> Option<&&Json> {
        items.iter().find(|d| {
            d["kind"].as_str().unwrap_or("Deployment") == "Deployment"
                && d["metadata"]["name"].as_str() == Some(name)
        })
    };
    for doc in serde_norway::Deserializer::from_str(manifests) {
        let Ok(v) = serde_norway::Value::deserialize(doc) else {
            break;
        };
        let text = |a: &str, b: &str| -> String {
            v.get(a)
                .and_then(|m| if b.is_empty() { Some(m) } else { m.get(b) })
                .and_then(|x| x.as_str())
                .unwrap_or_default()
                .to_string()
        };
        let (kind, name) = (text("kind", ""), text("metadata", "name"));
        if kind != "Deployment" {
            if !kind.is_empty() {
                out.not_included.push(if name.is_empty() {
                    kind
                } else {
                    format!("{kind}/{name}")
                });
            }
            continue;
        }
        let green = format!("{name}{SUFFIX}");
        let doc_ns = text("metadata", "namespace");
        let blue = deploy(&name)
            .and_then(|d| d["spec"]["replicas"].as_u64())
            .unwrap_or(0) as u32;
        let refused: Result<(Switch, String), (&str, String)> = if !doc_ns.is_empty()
            && doc_ns != ns
        {
            Err((
                "other-namespace",
                format!("the document says namespace {doc_ns}, the deploy goes to {ns}"),
            ))
        } else if deploy(&green).is_some() {
            Err((
                "name-taken",
                format!("{green} already exists in {ns}: finish it or discard it first"),
            ))
        } else if deploy(&format!("{name}{}", canary::SUFFIX)).is_some() {
            Err((
                "canary-running",
                format!("{name} has a canary running in {ns}: promote it or abort it first"),
            ))
        } else if blue == 0 {
            Err((
                "no-stable",
                format!("{name} is not serving in {ns} yet: the first deploy of a workload is a rolling update"),
            ))
        } else if claims_a_volume(&v) {
            Err((
                "shared-volume",
                format!("{name} mounts a persistent volume: two whole versions would write to it"),
            ))
        } else {
            choose(&name, &pod_labels(&v), &svcs, &policies, &ns).and_then(|sw| {
                green_doc(&v, &green, blue, &version, &sw)
                    .map(|d| (sw, d))
                    .map_err(|e| ("bad-manifest", e))
            })
        };
        match refused {
            Ok((switch, doc)) => out.workloads.push(Workload {
                deployment: name,
                green,
                replicas: blue,
                switch,
                doc,
            }),
            Err((code, why)) => out.refusals.push(Refusal {
                deployment: name,
                code: code.into(),
                why,
            }),
        }
    }
    // the switch moves ALL the traffic of a Service: every workload behind it has to have a green side, and
    // they have to move by the same label. One refusal can bring another, so this runs until nothing changes.
    loop {
        let bad = out.workloads.iter().enumerate().find_map(|(i, w)| {
            for (name, sel) in svcs
                .iter()
                .filter(|(n, _)| w.switch.services.contains(n))
            {
                for d in items.iter().filter(|d| selects(sel, &live_labels(d))) {
                    let who = d["metadata"]["name"].as_str().unwrap_or_default();
                    let same = out.workloads.iter().any(|o| {
                        o.deployment == who
                            && o.switch.key == w.switch.key
                            && d["kind"].as_str().unwrap_or("Deployment") == "Deployment"
                    });
                    if !same {
                        return Some((
                            i,
                            format!("the Service {name} also sends traffic to {who}, which has no green side and would lose it"),
                        ));
                    }
                }
            }
            None
        });
        let Some((i, why)) = bad else { break };
        let w = out.workloads.remove(i);
        out.refusals.push(Refusal {
            deployment: w.deployment,
            code: "other-workload".into(),
            why,
        });
    }
    for w in &out.workloads {
        out.commands.push(format!(
            "{}   # {} · {} pod(s) on {version}, no traffic yet",
            shown_kubectl(target, &format!("-n {ns} apply -f -")),
            w.green,
            w.replicas
        ));
        out.commands.push(shown_kubectl(
            target,
            &format!("-n {ns} rollout status deploy/{} --timeout=180s", w.green),
        ));
    }
    if out.workloads.is_empty() {
        out.blocked = Some(if out.refusals.is_empty() {
            "the manifests have no Deployment".into()
        } else {
            format!(
                "no workload can have a green side: {}",
                out.refusals
                    .iter()
                    .map(|r| format!("{} ({})", r.deployment, r.code))
                    .collect::<Vec<_>>()
                    .join(", ")
            )
        });
    }
    Ok(out)
}

/// Applies the green side of `gp` and waits for it. Nothing that serves is touched.
pub fn start(
    t: &Tools,
    gp: &GreenPlan,
    root: &Path,
    target: &Target,
    on: &mut dyn FnMut(&str),
) -> Result<(), String> {
    if let Some(b) = &gp.blocked {
        return Err(b.clone());
    }
    let creds = super::creds::for_target(t, root, target, &super::load_config(root)?)?;
    let target = creds.as_ref().map(|c| c.target()).unwrap_or(target);
    let ns = target.namespace.as_str();
    for w in &gp.workloads {
        let args = ["-n", ns, "apply", "-f", "-"];
        on(&format!(
            "$ {}   # {}",
            shown_kubectl(target, &args.join(" ")),
            w.green
        ));
        let o = kubectl(t, target, &args, root, Some(&w.doc));
        say(&o, on);
        if o.code != 0 {
            return Err(format!("{} was not applied", w.green));
        }
        wait_for(t, target, root, &w.green, on).map_err(|_| {
            format!(
                "{} did not become ready — the traffic is still on {}; discard it or read its pods",
                w.green, w.deployment
            )
        })?;
    }
    Ok(())
}

fn wait_for(
    t: &Tools,
    target: &Target,
    root: &Path,
    deployment: &str,
    on: &mut dyn FnMut(&str),
) -> Result<(), ()> {
    let d = format!("deploy/{deployment}");
    let args = [
        "-n",
        target.namespace.as_str(),
        "rollout",
        "status",
        &d,
        "--timeout=180s",
    ];
    on(&format!("$ {}", shown_kubectl(target, &args.join(" "))));
    let o = kubectl(t, target, &args, root, None);
    say(&o, on);
    if o.code == 0 {
        Ok(())
    } else {
        Err(())
    }
}

/// The annotation comes back from the cluster: names that are not Kubernetes names never reach a command.
fn switch_of(d: &Json) -> Option<Switch> {
    let name = |s: &str| {
        !s.is_empty()
            && !s.starts_with('-')
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '.' | '_'))
    };
    let raw = d["metadata"]["annotations"][ANN_SWITCH].as_str()?;
    let sw: Switch = serde_json::from_str(raw).ok()?;
    let good = name(&sw.key.replace('/', "."))
        && name(&sw.blue)
        && name(&sw.green)
        && sw.blue != sw.green
        && !sw.services.is_empty()
        && sw.services.iter().all(|s| name(s));
    good.then_some(sw)
}

/// The selector patch of one Service. It TESTS the value it replaces: a Service somebody changed is left alone.
fn patch(sw: &Switch, to_green: bool) -> String {
    let (from, to) = if to_green {
        (&sw.blue, &sw.green)
    } else {
        (&sw.green, &sw.blue)
    };
    let path = format!(
        "/spec/selector/{}",
        sw.key.replace('~', "~0").replace('/', "~1")
    );
    serde_json::json!([
        {"op": "test", "path": path, "value": from},
        {"op": "replace", "path": path, "value": to},
    ])
    .to_string()
}

fn shown_patch(target: &Target, service: &str, sw: &Switch, to_green: bool) -> String {
    shown_kubectl(
        target,
        &format!(
            "-n {} patch svc {service} --type=json -p '{}'",
            target.namespace,
            patch(sw, to_green)
        ),
    )
}

/// The green side as the cluster has it, whatever its version: one left by an IDE that was closed, or by an
/// older commit, is found too. Reads only. `points` stays empty (see [`read`]).
fn look(t: &Tools, root: &Path, target: &Target) -> Result<State, String> {
    let ns = target.namespace.as_str();
    let ds = kube_json(
        t,
        target,
        root,
        &["-n", ns, "get", "deploy", "-l", LABEL, "-o", "json"],
    )?;
    let mut st = State {
        env: target.env.clone(),
        namespace: target.namespace.clone(),
        phase: "none".into(),
        ..Default::default()
    };
    let items: Vec<&Json> = ds["items"].as_array().into_iter().flatten().collect();
    if items.is_empty() {
        return Ok(st);
    }
    let pods = kube_json(
        t,
        target,
        root,
        &["-n", ns, "get", "pods", "-l", LABEL, "-o", "json"],
    )?;
    let svcs = services(t, target, root)?;
    let selector = |name: &str| svcs.iter().find(|(n, _)| n == name).map(|(_, s)| s);
    for d in items {
        let green = d["metadata"]["name"]
            .as_str()
            .unwrap_or_default()
            .to_string();
        let (ready, restarts, pod_states) = pods_of(&pods, &green);
        let sw = switch_of(d);
        // where the traffic is, read from the Services themselves: what serves green's pods, and what the
        // switch says should
        let labels = live_labels(d);
        let on_green: Vec<&String> = svcs
            .iter()
            .filter(|(_, s)| selects(s, &labels))
            .map(|(n, _)| n)
            .collect();
        let traffic = if on_green.is_empty() {
            "blue"
        } else if sw
            .as_ref()
            .is_some_and(|s| s.services.iter().all(|n| on_green.contains(&n)))
        {
            "green"
        } else {
            "mixed"
        };
        if let Some(sw) = &sw {
            for s in &sw.services {
                match selector(s).and_then(|m| m.get(&sw.key)) {
                    Some(v) if *v == sw.blue => {
                        push(&mut st.switch_commands, shown_patch(target, s, sw, true))
                    }
                    Some(v) if *v == sw.green => {
                        push(&mut st.back_commands, shown_patch(target, s, sw, false))
                    }
                    _ => {}
                }
            }
        }
        st.found.push(Found {
            deployment: green.strip_suffix(SUFFIX).unwrap_or(&green).to_string(),
            version: d["metadata"]["labels"][LABEL]
                .as_str()
                .unwrap_or_default()
                .to_string(),
            desired: d["spec"]["replicas"].as_u64().unwrap_or(0) as u32,
            ready,
            restarts,
            pod_states,
            services: sw.as_ref().map(|s| s.services.clone()).unwrap_or_default(),
            traffic: traffic.into(),
            switch: sw,
            green,
        });
    }
    st.found.sort_by(|a, b| a.green.cmp(&b.green));
    let all = |x: &str| st.found.iter().all(|f| f.traffic == x);
    st.phase = if all("blue") {
        "waiting"
    } else if all("green") {
        "live"
    } else {
        "mixed"
    }
    .into();
    st.ready = st
        .found
        .iter()
        .all(|f| f.desired > 0 && f.ready >= f.desired);
    st.discard_commands = vec![shown_kubectl(target, &delete_args(target, &st).join(" "))];
    Ok(st)
}

fn push(to: &mut Vec<String>, x: String) {
    if !to.contains(&x) {
        to.push(x);
    }
}

fn delete_args(target: &Target, st: &State) -> Vec<String> {
    let mut a: Vec<String> = ["-n", &target.namespace, "delete", "deploy"]
        .map(String::from)
        .into();
    a.extend(st.found.iter().map(|f| f.green.clone()));
    a.push("--wait=true".into());
    a
}

/// What the green side is doing: its pods and, once it serves, the project's metrics over the period.
pub fn read(
    t: &Tools,
    root: &Path,
    target: &Target,
    period: &str,
    deployments: &[String],
) -> Result<State, String> {
    let mut st = look(t, root, target)?;
    if st.found.is_empty() {
        return Ok(st);
    }
    let bad: Vec<String> = st
        .found
        .iter()
        .flat_map(|f| {
            f.pod_states
                .iter()
                .map(move |s| format!("{}: {s}", f.green))
        })
        .collect();
    st.points.push(Point {
        id: "pods".into(),
        status: if st.ready && bad.is_empty() {
            Status::Ok
        } else {
            Status::Failed
        },
        summary: st
            .found
            .iter()
            .map(|f| {
                format!(
                    "{}: {}/{} ready, {} restart(s)",
                    f.green, f.ready, f.desired, f.restarts
                )
            })
            .collect::<Vec<_>>()
            .join(" · "),
        detail: bad.join("\n"),
    });
    if st.phase == "live" {
        st.finish_commands = settle_commands(deployments, target, &st);
        let period = if canary::good_period(period) {
            period.trim()
        } else {
            "15m"
        };
        st.points
            .push(canary::errors_point(t, root, period, deployments, false));
    }
    Ok(st)
}

/// The rule for sending the traffic to green: it is of this version and every pod is ready. No waiver opens it —
/// all the traffic would go to pods that do not answer.
pub fn may_switch(st: &State, version: &str) -> Result<(), String> {
    if st.found.is_empty() {
        return Err(format!("there is no green side in {}", st.namespace));
    }
    let ver = short(version);
    if let Some(f) = st.found.iter().find(|f| f.version != ver) {
        return Err(format!(
            "{} is on {}, not on {ver}: discard it and prepare this version",
            f.green, f.version
        ));
    }
    if let Some(f) = st.found.iter().find(|f| f.switch.is_none()) {
        return Err(format!(
            "{} does not say how its traffic moves: discard it and prepare it again",
            f.green
        ));
    }
    if let Some(f) = st
        .found
        .iter()
        .find(|f| f.desired == 0 || f.ready < f.desired)
    {
        return Err(format!(
            "{} has {} of {} pod(s) ready: the traffic stays where it is",
            f.green, f.ready, f.desired
        ));
    }
    Ok(())
}

/// The Services to move, each with its switch, and the ones that cannot be: somebody changed them, or they are
/// gone. The way to green refuses when there is one; the way back moves the others all the same.
type Moves = (Vec<(String, Switch)>, Vec<String>);

/// The Services that are not on the wanted side yet.
fn to_move(
    t: &Tools,
    root: &Path,
    target: &Target,
    st: &State,
    to_green: bool,
) -> Result<Moves, String> {
    let svcs = services(t, target, root)?;
    let mut out: Vec<(String, Switch)> = vec![];
    let mut left: Vec<String> = vec![];
    for sw in st.found.iter().filter_map(|f| f.switch.as_ref()) {
        for s in &sw.services {
            let now = svcs
                .iter()
                .find(|(n, _)| n == s)
                .and_then(|(_, m)| m.get(&sw.key));
            let (from, to) = if to_green {
                (&sw.blue, &sw.green)
            } else {
                (&sw.green, &sw.blue)
            };
            if out.iter().any(|(n, _)| n == s) || now == Some(to) {
                continue;
            }
            if now != Some(from) {
                push(
                    &mut left,
                    format!(
                        "the Service {s} no longer selects by {}={from}: somebody changed it, and it is left as it is",
                        sw.key
                    ),
                );
                continue;
            }
            out.push((s.clone(), sw.clone()));
        }
    }
    Ok((out, left))
}

/// Everything that can go back to blue goes, one failure never holds the others; what stayed is the error.
fn all_back(
    t: &Tools,
    root: &Path,
    target: &Target,
    st: &State,
    on: &mut dyn FnMut(&str),
) -> Result<Vec<String>, String> {
    let (moves, mut left) = to_move(t, root, target, st, false)?;
    let mut done = vec![];
    for m in moves {
        match patch_all(t, root, target, std::slice::from_ref(&m), false, on) {
            Ok(()) => done.push(m.0),
            Err((_, e)) => left.push(e),
        }
    }
    if left.is_empty() {
        return Ok(done);
    }
    Err(if done.is_empty() {
        left.join("; ")
    } else {
        format!("{} went back, but {}", done.join(", "), left.join("; "))
    })
}

fn patch_all(
    t: &Tools,
    root: &Path,
    target: &Target,
    moves: &[(String, Switch)],
    to_green: bool,
    on: &mut dyn FnMut(&str),
) -> Result<(), (usize, String)> {
    for (i, (s, sw)) in moves.iter().enumerate() {
        on(&format!("$ {}", shown_patch(target, s, sw, to_green)));
        let body = patch(sw, to_green);
        let o = kubectl(
            t,
            target,
            &[
                "-n",
                &target.namespace,
                "patch",
                "svc",
                s,
                "--type=json",
                "-p",
                &body,
            ],
            root,
            None,
        );
        say(&o, on);
        if o.code != 0 {
            return Err((i, format!("the Service {s} was not changed")));
        }
    }
    Ok(())
}

/// Sends the traffic to green, after [`may_switch`] on the cluster as it is NOW. If one Service fails, the ones
/// already moved go back: the traffic never stays split between two versions by accident.
pub fn switch(
    t: &Tools,
    root: &Path,
    target: &Target,
    version: &str,
    on: &mut dyn FnMut(&str),
) -> Result<(), String> {
    let creds = super::creds::for_target(t, root, target, &super::load_config(root)?)?;
    let target = creds.as_ref().map(|c| c.target()).unwrap_or(target);
    let st = look(t, root, target)?;
    may_switch(&st, version)?;
    let (moves, left) = to_move(t, root, target, &st, true)?;
    if !left.is_empty() {
        return Err(left.join("; "));
    }
    if let Err((n, e)) = patch_all(t, root, target, &moves, true, on) {
        return Err(match patch_all(t, root, target, &moves[..n], false, on) {
            Ok(()) => format!("{e}: the traffic is on the version that was serving"),
            Err((_, back)) => {
                format!("{e}, and {back} either: read the Services before anything else")
            }
        });
    }
    Ok(())
}

/// Sends the traffic back to blue. It answers to no gate: going back must never wait for one.
pub fn back(
    t: &Tools,
    root: &Path,
    target: &Target,
    on: &mut dyn FnMut(&str),
) -> Result<Vec<String>, String> {
    let creds = super::creds::for_target(t, root, target, &super::load_config(root)?)?;
    let target = creds.as_ref().map(|c| c.target()).unwrap_or(target);
    let st = look(t, root, target)?;
    all_back(t, root, target, &st, on)
}

/// The manifests without the Services the switch moved: applying those would send the traffic back to blue
/// before blue is on the new version.
fn without_services(manifests: &str, moved: &[String]) -> String {
    let mut docs: Vec<String> = vec![];
    let mut cur = String::new();
    for l in manifests.lines().chain(std::iter::once("---")) {
        if l.trim_end() != "---" {
            cur.push_str(l);
            cur.push('\n');
            continue;
        }
        let doc = std::mem::take(&mut cur);
        let (kind, name) = super::kind_and_name(&doc);
        let is_moved = kind.as_deref() == Some("Service")
            && name.as_deref().is_some_and(|n| {
                let n = n.trim_matches('\'');
                moved.iter().any(|m| m == n)
            });
        if !doc.trim().is_empty() && !is_moved {
            docs.push(doc);
        }
    }
    docs.join("---\n")
}

/// The first half of the finish, with all the traffic on green: the blue side becomes the new version, and the
/// Services return to it. What follows is the ordinary rollout, which finds nothing left to move.
pub fn settle(
    t: &Tools,
    p: &DeployPlan,
    root: &Path,
    target: &Target,
    manifests: &str,
    on: &mut dyn FnMut(&str),
) -> Result<(), String> {
    let creds = super::creds::for_target(t, root, target, &super::load_config(root)?)?;
    let target = creds.as_ref().map(|c| c.target()).unwrap_or(target);
    let st = look(t, root, target)?;
    may_finish(&st, &p.version)?;
    let moved: Vec<String> = st.found.iter().flat_map(|f| f.services.clone()).collect();
    let args = ["-n", target.namespace.as_str(), "apply", "-f", "-"];
    on(&format!(
        "$ {}   # all but the Service(s) {}: the traffic stays on green",
        shown_kubectl(target, &args.join(" ")),
        moved.join(", ")
    ));
    let o = kubectl(
        t,
        target,
        &args,
        root,
        Some(&without_services(manifests, &moved)),
    );
    say(&o, on);
    if o.code != 0 {
        return Err("the manifests were not applied — the traffic is still on green".into());
    }
    for d in &p.deployments {
        wait_for(t, target, root, d, on)
            .map_err(|_| format!("{d} did not become ready — the traffic is still on green"))?;
    }
    all_back(t, root, target, &st, on)
        .map(|_| ())
        .map_err(|e| format!("{e}: both sides are on the new version, read the Services"))
}

/// The commands the finish runs before the ordinary rollout's (for the approval dialog).
fn settle_commands(deployments: &[String], target: &Target, st: &State) -> Vec<String> {
    let mut out = vec![format!(
        "{}   # all but the switched Service(s)",
        shown_kubectl(target, &format!("-n {} apply -f -", target.namespace))
    )];
    for d in deployments {
        out.push(shown_kubectl(
            target,
            &format!(
                "-n {} rollout status deploy/{d} --timeout=180s",
                target.namespace
            ),
        ));
    }
    out.extend(st.back_commands.iter().cloned());
    out
}

/// The finish only makes sense with all the traffic on a green side of this version.
pub fn may_finish(st: &State, version: &str) -> Result<(), String> {
    may_switch(st, version)?;
    if st.phase != "live" {
        return Err("the traffic is not on the green side: send it there first".into());
    }
    Ok(())
}

/// Deletes the green side. Refused while any Service sends it traffic: that would be an outage.
pub fn discard(
    t: &Tools,
    root: &Path,
    target: &Target,
    on: &mut dyn FnMut(&str),
) -> Result<Vec<String>, String> {
    let creds = super::creds::for_target(t, root, target, &super::load_config(root)?)?;
    let target = creds.as_ref().map(|c| c.target()).unwrap_or(target);
    let st = look(t, root, target)?;
    if st.found.is_empty() {
        return Ok(vec![]);
    }
    if let Some(f) = st.found.iter().find(|f| f.traffic != "blue") {
        return Err(format!(
            "{} is serving: send the traffic back first",
            f.green
        ));
    }
    let args = delete_args(target, &st);
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    on(&format!("$ {}", shown_kubectl(target, &args.join(" "))));
    let o = kubectl(t, target, &args, root, None);
    say(&o, on);
    if o.code != 0 {
        return Err("the green side was not deleted".into());
    }
    Ok(st.found.into_iter().map(|f| f.green).collect())
}

#[cfg(test)]
#[path = "green/tests.rs"]
mod tests;
