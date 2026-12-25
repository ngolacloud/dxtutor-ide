//! ADR-0015 O6b (K03 of docs/v2/AUDIT-r23.md): the `secret-check` of the guided deploy. A temporary Job in the
//! environment's namespace mounts the Secrets the workloads expect and runs `dx-secret-check`, which says only that
//! each one exists, has a value and points to a host that resolves — never a value.
//!
//! - Planning a deploy never runs it: the Job changes the cluster, so a person approves the exact commands first
//!   ([`offer`]), and the desktop audits it before and with its result.
//! - The image is ours, fixed by digest ([`IMAGE`]). The pod has no root, no capabilities, no token of the cluster
//!   and a read-only disk; the Job is deleted at the end, and expires by itself if that fails.
//! - What did not run (the image could not be pulled, the cluster refused the Job) is «not connected» with why:
//!   neither green nor a failure that was not measured.

use super::*;

/// `dx-secret-check` 0.1.0 (tag `secret-check-v0.1.0`), amd64 and arm64.
pub const IMAGE: &str = "ghcr.io/ngolacloud/dx-secret-check:0.1.0@sha256:bb01eadbb5207a1f5a76cec1c8b9dd7b72347925634b4e65c5a7db1c4a283f98";
/// The report this IDE reads (`tutor_secret_check::PROTOCOL`).
const PROTOCOL: u64 = 1;
const GATE: &str = "secret-check";
/// How long the pod may take, the image's download included.
const DEADLINE: Duration = Duration::from_secs(120);

/// What the check would run, for the person to approve.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Offer {
    pub secrets: Vec<String>,
    pub commands: Vec<String>,
}

fn dns_name(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 253
        && s.starts_with(|c: char| c.is_ascii_alphanumeric())
        && s.ends_with(|c: char| c.is_ascii_alphanumeric())
        && s.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '-' | '.'))
}

/// The `SECRET/KEY`s the workloads name one by one (`secretKeyRef`).
fn key_refs(text: &str) -> Vec<String> {
    let safe = |k: &str| {
        !k.starts_with("..")
            && k.chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    };
    let mut out: Vec<String> = secret_refs(text, "secretKeyRef")
        .into_iter()
        .filter_map(|(n, k)| k.filter(|k| safe(k)).map(|k| format!("{n}/{k}")))
        .collect();
    out.sort();
    out.dedup();
    out
}

/// The Job: `secrets` mounted, `args` what the program is asked.
fn job(name: &str, secrets: &[String], args: &[String]) -> String {
    let list = |items: Vec<String>| items.concat();
    let args = list(
        args.iter()
            .map(|a| format!("            - \"{a}\"\n"))
            .collect(),
    );
    let mounts = list(
        secrets
            .iter()
            .enumerate()
            .map(|(i, s)| {
                format!("            - name: s{i}\n              mountPath: \"/dxtutor/secrets/{s}\"\n              readOnly: true\n")
            })
            .collect(),
    );
    // optional: a Secret that is missing mounts empty, and the report says so (the pod would never start)
    let volumes = list(
        secrets
            .iter()
            .enumerate()
            .map(|(i, s)| {
                format!("        - name: s{i}\n          secret:\n            secretName: \"{s}\"\n            optional: true\n            defaultMode: 288\n")
            })
            .collect(),
    );
    format!(
        "apiVersion: batch/v1
kind: Job
metadata:
  name: {name}
  labels:
    app.kubernetes.io/managed-by: dxtutor
spec:
  backoffLimit: 0
  activeDeadlineSeconds: {deadline}
  ttlSecondsAfterFinished: 300
  template:
    metadata:
      labels:
        app.kubernetes.io/managed-by: dxtutor
    spec:
      restartPolicy: Never
      automountServiceAccountToken: false
      enableServiceLinks: false
      securityContext:
        runAsNonRoot: true
        runAsUser: 65532
        runAsGroup: 65532
        fsGroup: 65532
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: check
          image: \"{IMAGE}\"
          args:
{args}          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: [\"ALL\"]
          resources:
            requests: {{ cpu: 10m, memory: 16Mi }}
            limits: {{ cpu: 100m, memory: 32Mi }}
          volumeMounts:
{mounts}      volumes:
{volumes}",
        deadline = DEADLINE.as_secs(),
    )
}

fn job_name(plan_id: &str) -> String {
    format!("dx-secret-check-{}", &plan_id[..plan_id.len().min(10)])
}

/// The Secrets a plan's workloads expect.
fn wanted(plan: &DeployPlan, manifests: &str) -> Vec<String> {
    expected_secrets(&Manifests {
        secrets: plan.secrets_from_vault.clone(),
        text: manifests.into(),
        ..Default::default()
    })
}

/// The check as the plan has it: not run yet.
pub(super) fn gate(m: &Manifests, target: &Target, reachable: bool) -> Gate {
    let want = expected_secrets(m);
    if want.is_empty() {
        return Gate::new(GATE, Status::Skipped, "the workloads expect no Secret");
    }
    if !reachable {
        return Gate::new(
            GATE,
            Status::NotConnected,
            format!("cluster {} not reachable", target.context),
        );
    }
    Gate::new(
        GATE,
        Status::NotConnected,
        format!(
            "not checked yet: a temporary Job reads {} inside the cluster and says no value",
            want.join(", ")
        ),
    )
}

/// What the person approves (`None`: nothing to check, or no cluster to check it in).
pub(super) fn offer(id: &str, m: &Manifests, target: &Target, reachable: bool) -> Option<Offer> {
    let secrets = expected_secrets(m);
    if secrets.is_empty() || !reachable {
        return None;
    }
    let (ns, name) = (&target.namespace, job_name(id));
    let k = |a: String| shown_kubectl(target, &format!("-n {ns} {a}"));
    Some(Offer {
        commands: vec![
            format!(
                "{}   # job/{name}: {IMAGE}, with {} mounted read-only",
                k("create -f -".into()),
                secrets.join(", ")
            ),
            k(format!(
                "get pods -l job-name={name} -o json   # until it ends, at most {} s",
                DEADLINE.as_secs()
            )),
            format!(
                "{}   # only if it does not end: why",
                k(format!(
                    "get events --field-selector involvedObject.name={name}"
                ))
            ),
            k(format!("logs job/{name} -c check")),
            k(format!("delete job {name} --ignore-not-found")),
        ],
        secrets,
    })
}

/// What the program's report says of the check (`None`: it is not a report this IDE reads).
fn read(stdout: &str) -> Option<Gate> {
    let v: Value = stdout
        .lines()
        .rev()
        .find_map(|l| serde_json::from_str::<Value>(l.trim()).ok())
        .filter(|v| v["protocol"].as_u64() == Some(PROTOCOL))?;
    let ok = v["ok"].as_bool()?;
    let secrets = v["secrets"].as_array().filter(|s| !s.is_empty())?;
    let (mut bad, mut lines, mut keys, mut hosts) = (vec![], vec![], 0, 0);
    for s in secrets {
        let name = s["secret"].as_str().unwrap_or("?");
        if s["exists"] != true {
            bad.push(format!("{name}: missing or without keys"));
        }
        for k in s["keys"].as_array().into_iter().flatten() {
            keys += 1;
            let at = format!("{name}/{}", k["key"].as_str().unwrap_or("?"));
            let host = k["host"].as_str().unwrap_or("");
            let why = if k["exists"] != true {
                (s["exists"] == true).then_some("missing")
            } else if k["readable"] != true {
                Some("cannot be read")
            } else if k["nonEmpty"] != true {
                Some("empty")
            } else if host == "does_not_resolve" {
                Some("its host does not resolve in the cluster")
            } else {
                None
            };
            hosts += usize::from(host == "resolves");
            lines.push(format!(
                "{at}: {}",
                why.unwrap_or(match host {
                    "resolves" => "has a value, its host resolves",
                    "not_checked" => "has a value; its host could not be read, not checked",
                    _ => "has a value",
                })
            ));
            bad.extend(why.map(|w| format!("{at}: {w}")));
        }
    }
    let g = match (ok, bad.is_empty()) {
        (true, true) => Gate::new(
            GATE,
            Status::Ok,
            format!(
                "{} Secret(s), {keys} key(s) with a value, {hosts} host(s) that resolve, read inside the cluster",
                secrets.len()
            ),
        ),
        (false, false) => Gate::new(GATE, Status::Failed, bad.join(" · ")),
        // the verdict and what it lists do not agree: not a report to trust
        _ => return None,
    };
    Some(g.detail(lines.join("\n")))
}

fn not_run(why: impl std::fmt::Display) -> Gate {
    Gate::new(GATE, Status::NotConnected, format!("it did not run: {why}"))
}

/// Waits for the `check` container to end: `Err` says why it will not.
fn wait(kube: &dyn Fn(&[&str]) -> Out, name: &str, every: Duration) -> Result<(), String> {
    let t0 = Instant::now();
    let label = format!("job-name={name}");
    loop {
        let o = kube(&["get", "pods", "-l", &label, "-o", "json"]);
        let last = if o.code == 0 {
            let v: Value = serde_json::from_str(&o.stdout).unwrap_or_default();
            let pod = &v["items"][0];
            let c = pod["status"]["containerStatuses"]
                .as_array()
                .into_iter()
                .flatten()
                .find(|c| c["name"] == "check");
            if c.is_some_and(|c| c["state"]["terminated"].is_object()) {
                return Ok(());
            }
            let waiting = c.map(|c| &c["state"]["waiting"]);
            let reason = waiting.and_then(|w| w["reason"].as_str()).unwrap_or("");
            let message = waiting.and_then(|w| w["message"].as_str()).unwrap_or("");
            let said = format!("{reason} {message}").trim().to_string();
            if matches!(
                reason,
                "ImagePullBackOff"
                    | "InvalidImageName"
                    | "CreateContainerConfigError"
                    | "CreateContainerError"
            ) {
                return Err(said);
            }
            said
        } else {
            last_words(&o.stderr)
        };
        if t0.elapsed() >= DEADLINE {
            // no pod at all: the namespace's rules say why in the Job's events
            let about = format!("involvedObject.name={name}");
            let e = kube(&[
                "get",
                "events",
                "--field-selector",
                &about,
                "-o",
                "jsonpath={.items[*].message}",
            ]);
            let why = [last, last_words(&e.stdout)]
                .into_iter()
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(" · ");
            return Err(format!(
                "it did not end in {} s{}",
                DEADLINE.as_secs(),
                if why.is_empty() {
                    why
                } else {
                    format!(" ({why})")
                }
            ));
        }
        std::thread::sleep(every);
    }
}

/// Runs the check of a kept plan and keeps the plan with its answer: what blocks and what can be waived are read again.
/// The Job is deleted whatever happened.
pub fn run(id: &str, t: &Tools, on: &mut dyn FnMut(&str)) -> Result<DeployPlan, String> {
    let (p, root, target, manifests) = kept(id)?;
    let secrets = wanted(&p, &manifests);
    if secrets.is_empty() {
        return Err("the workloads expect no Secret: there is nothing to check".into());
    }
    if let Some(bad) = secrets.iter().find(|s| !dns_name(s)) {
        return Err(format!("{bad:?} is not the name of a Secret"));
    }
    let cfg = load_config(&root)?;
    let creds = creds::for_target(t, &root, &target, &cfg)?;
    let target = creds.as_ref().map(|c| c.target().clone()).unwrap_or(target);
    let mut args = secrets.clone();
    args.extend(
        key_refs(&manifests)
            .into_iter()
            .filter(|k| secrets.iter().any(|s| k.starts_with(&format!("{s}/")))),
    );
    let name = job_name(id);
    let kube = |a: &[&str], stdin: Option<&str>| {
        let mut all = vec!["-n", target.namespace.as_str()];
        all.extend(a);
        kubectl(t, &target, &all, &root, stdin)
    };
    let shown = |a: &str| {
        format!(
            "$ {}",
            shown_kubectl(&target, &format!("-n {} {a}", target.namespace))
        )
    };
    on(&shown("create -f -"));
    let made = kube(&["create", "-f", "-"], Some(&job(&name, &secrets, &args)));
    let gate = if made.code != 0 {
        not_run(last_words(&made.stderr))
    } else {
        on(made.stdout.trim());
        let g = match wait(&|a| kube(a, None), &name, Duration::from_secs(1)) {
            Err(why) => not_run(why),
            Ok(()) => {
                let of = format!("job/{name}");
                on(&shown(&format!("logs {of} -c check")));
                let o = kube(&["logs", &of, "-c", "check"], None);
                read(&o.stdout).unwrap_or_else(|| {
                    not_run(format!(
                        "its answer could not be read {}",
                        last_words(&o.stderr)
                    ))
                })
            }
        };
        on(&shown(&format!("delete job {name} --ignore-not-found")));
        let gone = kube(&["delete", "job", &name, "--ignore-not-found"], None);
        if gone.code != 0 {
            on(&format!(
                "· the Job is still there ({}): it expires by itself",
                last_words(&gone.stderr)
            ));
        }
        g
    };
    on(&format!("· {}", gate.summary));
    let mut all = plans().lock().unwrap();
    let k = all
        .get_mut(id)
        .ok_or("this plan is no longer kept: plan the deploy again")?;
    if let Some(old) = k.plan.gates.iter_mut().find(|g| g.id == GATE) {
        *old = gate;
    }
    k.plan.blockers = blockers(&k.plan.env, &k.plan.gates, &[]);
    k.plan.waivable = waivable(&k.plan.env, &k.plan.gates);
    Ok(k.plan.clone())
}

#[cfg(test)]
mod tests;
