//! Short-lived cluster credentials for the guided deploy (NOTAS-r23 point 4).
//!
//! Until here a deploy ran with the human's own kubeconfig: whoever can open the IDE can apply to
//! production with the identity their `~/.kube/config` carries, and that identity never expires. An
//! environment that declares `kubeCreds` (`.dxtutor/deploy.json`) deploys instead with a token Vault's
//! Kubernetes secrets engine issues for it (`<mount>/creds/<role>`), good for the lease's TTL and
//! revoked when the operation ends.
//!
//! The rules, measured and deliberate:
//!
//! - **The token never goes in argv** (`/proc/<pid>/cmdline` is world-readable, and `--token` would put
//!   it there for every process on the machine to read): it goes in a temporary kubeconfig, 0600,
//!   deleted when the [`Session`] drops. The cluster and its CA are the human's
//!   (`kubectl config view --minify --flatten`, which embeds a `certificate-authority` file); the
//!   context keeps its name, so the commands differ from the human's by the kubeconfig path alone.
//! - **The human's own credential never enters that file**: only the cluster entry is copied, and the
//!   user is a new one with Vault's token.
//! - **What is shown is not what runs** ([`Target::run_kubeconfig`](super::Target)): the plan's
//!   commands, and every `$ …` line of the rollout, keep the human's kubeconfig — a path in the system
//!   temp folder means nothing to them, and the approved command must be the one they can read.
//! - **Every cluster call of the deploy uses it**, the checks included (the admission dry-run above
//!   all): a dry-run that passes as one identity and an apply that runs as another is exactly the hole
//!   this closes. The exceptions are the staging check of a production deploy (another cluster) and the
//!   canary's advisory reads (`found`/`analyse`), which only inform a human and would cost a lease per
//!   click.
//! - **A declared credential that Vault cannot issue fails the check**, and `credentials` is not
//!   waivable: falling back to the human's kubeconfig in silence is what this feature prevents.
//! - **A renewable lease is kept alive while the operation runs** (ADR-0015): a rollout of many
//!   Deployments (each `rollout status` waits up to 180 s) can outlast a short TTL, and a token that
//!   expires mid-rollout leaves half of it applied. A keeper thread renews the lease at half its TTL
//!   (`sys/leases/renew`, the same increment), sooner after a failure, and stops before the lease is
//!   revoked. Vault's max TTL still caps it: when nothing is left to extend, the keeper stops.

use std::path::Path;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::{last_words, run, Config, Gate, Status, Target, Tools};
use crate::keychain::Store;
use crate::vault;

/// Where an environment's cluster credentials come from: Vault's Kubernetes secrets engine.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct KubeCreds {
    /// the engine's mount (`kubernetes`)
    pub mount: String,
    /// the role (`shop-deployer`): Vault binds it to a service account in the cluster
    pub role: String,
}

/// A credential in use: the target the commands must run with, and the lease behind it. Dropping it
/// revokes the lease and deletes the kubeconfig.
pub struct Session<'a> {
    target: Target,
    lease: vault::Lease,
    who: String,
    account: String,
    file: Option<tempfile::TempPath>,
    vault: vault::Target,
    store: &'a dyn Store,
    keeper: Option<Keeper>,
}

/// The thread that renews a lease while its [`Session`] lives.
struct Keeper {
    stop: Arc<(Mutex<bool>, Condvar)>,
    renewals: Arc<AtomicU32>,
    error: Arc<Mutex<Option<String>>>,
    thread: Option<std::thread::JoinHandle<()>>,
}

impl Keeper {
    fn stop(&mut self) {
        let (flag, cv) = &*self.stop;
        *flag.lock().unwrap() = true;
        cv.notify_all();
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

/// When to renew a lease of `ttl` seconds: at half of it, and never more often than once a second.
pub(crate) fn renew_after(ttl: u64) -> Duration {
    Duration::from_millis(ttl.saturating_mul(500).max(1000))
}

/// Starts renewing the lease, when it can be renewed and has a TTL.
fn keep(v: &vault::Target, token: String, lease: &vault::Lease) -> Option<Keeper> {
    if !lease.renewable || lease.ttl == 0 {
        return None;
    }
    let stop = Arc::new((Mutex::new(false), Condvar::new()));
    let renewals = Arc::new(AtomicU32::new(0));
    let error = Arc::new(Mutex::new(None));
    let (s, n, e) = (stop.clone(), renewals.clone(), error.clone());
    let (v, id, increment) = (v.clone(), lease.lease_id.clone(), lease.ttl);
    let thread = std::thread::spawn(move || {
        let mut ttl = increment;
        loop {
            let (flag, cv) = &*s;
            let guard = flag.lock().unwrap();
            let (guard, _) = cv
                .wait_timeout_while(guard, renew_after(ttl), |stopped| !*stopped)
                .unwrap();
            if *guard {
                return;
            }
            drop(guard);
            match vault::renew_lease_with(&v, &token, &id, increment) {
                Ok(0) => {
                    // the role's max TTL is reached: the lease ends when it ends
                    *e.lock().unwrap() =
                        Some("Vault cannot extend the lease further (its max TTL)".into());
                    return;
                }
                Ok(granted) => {
                    n.fetch_add(1, Ordering::SeqCst);
                    *e.lock().unwrap() = None;
                    ttl = granted;
                }
                Err(err) => {
                    // try again sooner, while the token still works
                    *e.lock().unwrap() = Some(err);
                    ttl = (ttl / 2).max(2);
                }
            }
        }
    });
    Some(Keeper {
        stop,
        renewals,
        error,
        thread: Some(thread),
    })
}

impl Session<'_> {
    /// The target to run with (the human's, plus the temporary kubeconfig; what is shown is unchanged).
    pub fn target(&self) -> &Target {
        &self.target
    }
    pub fn lease(&self) -> &vault::Lease {
        &self.lease
    }
    /// The Vault path the credentials came from (`kubernetes/creds/shop-deployer`).
    pub fn who(&self) -> &str {
        &self.who
    }
    /// The cluster service account Vault bound the role to (`shop/deployer`), when it says so.
    pub fn account(&self) -> &str {
        &self.account
    }
    /// How many times the lease was renewed while this session ran.
    pub fn renewals(&self) -> u32 {
        self.keeper
            .as_ref()
            .map_or(0, |k| k.renewals.load(Ordering::SeqCst))
    }
    /// Why the last renewal failed, when it did (cleared by the next one that works).
    pub fn renew_error(&self) -> Option<String> {
        self.keeper
            .as_ref()
            .and_then(|k| k.error.lock().unwrap().clone())
    }
}

impl Drop for Session<'_> {
    fn drop(&mut self) {
        // no renewal may race the revocation
        if let Some(k) = self.keeper.as_mut() {
            k.stop();
        }
        // the operation ended: the token stops working now, not when its TTL runs out
        let _ = vault::revoke_lease(self.store, &self.vault, &self.lease.lease_id);
    }
}

fn ttl_text(secs: u64) -> String {
    match secs {
        0 => "no TTL".into(),
        s if s % 3600 == 0 => format!("{} h", s / 3600),
        s if s >= 120 => format!("{} min", s / 60),
        s => format!("{s} s"),
    }
}

/// The token among the lease's fields: the Kubernetes engine's `service_account_token`, or the only
/// field whose name ends in `token`. Never says a value.
fn token_of(env: &std::collections::HashMap<String, String>) -> Result<String, String> {
    if let Some(v) = env.get(&vault::env_name("service_account_token")) {
        return Ok(v.clone());
    }
    let mut toks: Vec<&String> = env
        .iter()
        .filter(|(k, _)| k.ends_with("TOKEN"))
        .map(|(_, v)| v)
        .collect();
    if toks.len() == 1 {
        return Ok(toks.remove(0).clone());
    }
    let mut names: Vec<&str> = env.keys().map(String::as_str).collect();
    names.sort();
    Err(format!(
        "these credentials carry no cluster token (fields: {}): is the role from a Kubernetes secrets engine?",
        names.join(", ")
    ))
}

/// The cluster of the human's current context, with its CA embedded, and the context's namespace.
fn cluster_of(
    t: &Tools,
    root: &Path,
    target: &Target,
) -> Result<(String, Value, Option<String>), String> {
    let mut args: Vec<String> = super::kube_args(target);
    args.extend(
        ["config", "view", "--minify", "--flatten", "-o", "json"]
            .iter()
            .map(|s| s.to_string()),
    );
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    // its stdout carries the human's own credential: it is parsed here and never printed
    let o = run(t, "kubectl", &refs, root, None);
    if o.code != 0 {
        return Err(format!(
            "cannot read the cluster of context {:?}: {}",
            target.context,
            last_words(&o.stderr)
        ));
    }
    let v: Value = serde_json::from_str(&o.stdout)
        .map_err(|e| format!("kubectl config view did not answer JSON: {e}"))?;
    let c = v["clusters"]
        .as_array()
        .and_then(|a| a.first())
        .ok_or_else(|| format!("context {:?} has no cluster", target.context))?;
    let name = c["name"].as_str().unwrap_or("cluster").to_string();
    let ns = v["contexts"]
        .as_array()
        .and_then(|a| a.first())
        .and_then(|x| x["context"]["namespace"].as_str())
        .map(str::to_string);
    Ok((name, c["cluster"].clone(), ns))
}

/// Writes the kubeconfig the deploy runs with: the human's cluster, Vault's token, the same context
/// name. 0600 (what [`tempfile`] creates), in the system temp folder, deleted when the session drops.
fn write_kubeconfig(
    context: &str,
    cluster_name: &str,
    cluster: &Value,
    namespace: &str,
    token: &str,
) -> Result<tempfile::TempPath, String> {
    let doc = json!({
        "apiVersion": "v1",
        "kind": "Config",
        "clusters": [{ "name": cluster_name, "cluster": cluster }],
        "users": [{ "name": "dxtutor-vault", "user": { "token": token } }],
        "contexts": [{ "name": context, "context": {
            "cluster": cluster_name, "user": "dxtutor-vault", "namespace": namespace,
        }}],
        "current-context": context,
    });
    let mut f = tempfile::Builder::new()
        .prefix("dxtutor-kubeconfig-")
        .suffix(".json")
        .tempfile()
        .map_err(|e| format!("a temporary kubeconfig: {e}"))?;
    // kubectl reads a JSON kubeconfig (YAML's superset; measured with kubectl 1.36)
    serde_json::to_writer(&mut f, &doc).map_err(|e| format!("writing the kubeconfig: {e}"))?;
    use std::io::Write;
    f.flush()
        .map_err(|e| format!("writing the kubeconfig: {e}"))?;
    Ok(f.into_temp_path())
}

/// Asks Vault for the environment's credentials and builds the target that uses them.
fn issue<'a>(
    t: &Tools<'a>,
    root: &Path,
    target: &Target,
    c: &KubeCreds,
) -> Result<Session<'a>, String> {
    if c.mount.trim().is_empty() || c.role.trim().is_empty() {
        return Err("kubeCreds needs a mount and a role".into());
    }
    let v = target
        .vault
        .clone()
        .ok_or("this environment declares kubeCreds but has no Vault: sign in to Vault first")?;
    let lease = vault::dynamic(t.store, &v, &c.mount, &c.role)?;
    // from here the lease exists: every way out goes through Drop, which revokes it
    let mut s = Session {
        target: target.clone(),
        lease,
        who: format!("{}/creds/{}", c.mount.trim(), c.role.trim()),
        account: String::new(),
        file: None,
        vault: v,
        store: t.store,
        keeper: None,
    };
    // the token that asked for the lease renews it (read once: the thread outlives no borrow)
    if let Ok(token) = vault::token_for(t.store, &s.vault) {
        s.keeper = keep(&s.vault, token, &s.lease);
    }
    let (_, env) = vault::lease_env(&s.lease.lease_id)
        .ok_or("the credentials Vault issued are no longer held")?;
    let token = token_of(&env)?;
    let name = env.get(&vault::env_name("service_account_name"));
    let ns = env.get(&vault::env_name("service_account_namespace"));
    s.account = match (ns, name) {
        (Some(ns), Some(n)) => format!("{ns}/{n}"),
        (_, Some(n)) => n.clone(),
        _ => String::new(),
    };
    let (cluster_name, cluster, ctx_ns) = cluster_of(t, root, target)?;
    let ns = if target.namespace.trim().is_empty() {
        ctx_ns.unwrap_or_default()
    } else {
        target.namespace.clone()
    };
    let f = write_kubeconfig(&target.context, &cluster_name, &cluster, &ns, &token)?;
    s.target.run_kubeconfig = Some(f.to_string_lossy().to_string());
    s.file = Some(f);
    Ok(s)
}

/// The credentials a deploy to this target must use: `None` when the environment declares none (the
/// deploy runs with the human's kubeconfig, as before).
pub fn for_target<'a>(
    t: &Tools<'a>,
    root: &Path,
    target: &Target,
    cfg: &Config,
) -> Result<Option<Session<'a>>, String> {
    let Some(c) = cfg
        .environments
        .get(&target.env)
        .and_then(|e| e.kube_creds.clone())
    else {
        return Ok(None);
    };
    issue(t, root, target, &c).map(Some)
}

/// The `credentials` check, and the credentials the rest of the plan runs with.
///
/// Not declared: skipped. Declared and issued: `ok`, and the cluster is asked who it sees
/// (`kubectl auth whoami`) — a refusal of the token itself fails the check, because the rollout would
/// fail too; a cluster that cannot answer (an older Kubernetes, no route) leaves the check green with
/// the reason, since issuing is the part this check owns. Declared and not issued: `failed`, and no
/// waiver lifts it.
pub fn gate<'a>(
    t: &Tools<'a>,
    root: &Path,
    target: &Target,
    cfg: &Config,
) -> (Gate, Option<Session<'a>>) {
    let declared = cfg
        .environments
        .get(&target.env)
        .and_then(|e| e.kube_creds.clone());
    let Some(c) = declared else {
        return (
            Gate::new(
                "credentials",
                Status::Skipped,
                "the deploy runs with your kubeconfig",
            )
            .hint(
                "declare environments.<env>.kubeCreds {mount, role} in .dxtutor/deploy.json for \
                 short-lived credentials from Vault",
            ),
            None,
        );
    };
    let s = match issue(t, root, target, &c) {
        Ok(s) => s,
        Err(e) => {
            return (
                Gate::new(
                    "credentials",
                    Status::Failed,
                    format!("Vault did not issue {}/creds/{}", c.mount, c.role),
                )
                .detail(tutor_protect::redact::current().mask(&e)),
                None,
            )
        }
    };
    let who = s.who().to_string();
    let account = if s.account.is_empty() {
        String::new()
    } else {
        format!(", service account {}", s.account)
    };
    let mut g = Gate::new(
        "credentials",
        Status::Ok,
        format!("Vault issues {who} ({}{account})", ttl_text(s.lease.ttl)),
    );
    let o = super::kubectl(
        t,
        s.target(),
        &[
            "auth",
            "whoami",
            "-o",
            "jsonpath={.status.userInfo.username}",
        ],
        root,
        None,
    );
    let said = o.stdout.trim().to_string();
    if o.code == 0 && !said.is_empty() {
        g = g.detail(format!("the cluster sees {said}"));
    } else {
        let why = format!("{} {}", o.stdout, o.stderr).to_ascii_lowercase();
        if ["unauthorized", "401", "invalid bearer token", "forbidden"]
            .iter()
            .any(|w| why.contains(w))
        {
            return (
                Gate::new(
                    "credentials",
                    Status::Failed,
                    format!("the cluster refuses the credentials of {who}"),
                )
                .detail(last_words(&format!("{}{}", o.stdout, o.stderr))),
                None,
            );
        }
        g = g.detail(format!(
            "the cluster did not confirm it: {}",
            last_words(&format!("{}{}", o.stdout, o.stderr))
        ));
    }
    (g, Some(s))
}

#[cfg(test)]
mod keeper_tests {
    use super::*;
    use crate::deploy::tests::fake_vault;
    use std::time::Instant;

    fn lease(ttl: u64, renewable: bool) -> vault::Lease {
        vault::Lease {
            lease_id: "kubernetes/creds/shop-deployer/abc".into(),
            ttl,
            renewable,
            fields: vec![],
            env: vec![],
        }
    }

    fn renews(seen: &Mutex<Vec<String>>) -> usize {
        seen.lock()
            .unwrap()
            .iter()
            .filter(|l| l.as_str() == "PUT /v1/sys/leases/renew")
            .count()
    }

    #[test]
    fn a_lease_is_renewed_at_half_its_ttl_and_stops_when_asked() {
        assert_eq!(renew_after(3600), Duration::from_secs(1800));
        assert_eq!(renew_after(1), Duration::from_secs(1));
        assert_eq!(renew_after(0), Duration::from_secs(1));
        let (vt, seen) = fake_vault(|method, path| match (method, path) {
            ("PUT", "/v1/sys/leases/renew") => {
                (200, r#"{"lease_duration":2,"renewable":true}"#.into())
            }
            _ => (204, "{}".into()),
        });
        let mut k =
            keep(&vt, "hvs.ana".into(), &lease(2, true)).expect("a renewable lease is kept");
        let until = Instant::now() + Duration::from_secs(6);
        while k.renewals.load(Ordering::SeqCst) < 2 && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(50));
        }
        assert!(
            k.renewals.load(Ordering::SeqCst) >= 2,
            "{:?}",
            seen.lock().unwrap()
        );
        assert!(k.error.lock().unwrap().is_none());
        let started = Instant::now();
        k.stop();
        // stopping does not wait for the next renewal
        assert!(started.elapsed() < Duration::from_millis(500));
        let after = renews(&seen);
        std::thread::sleep(Duration::from_millis(1500));
        assert_eq!(renews(&seen), after, "renewed after it was stopped");
    }

    #[test]
    fn a_failed_renewal_is_kept_and_vaults_max_ttl_ends_the_keeper() {
        // Vault no longer holds it: the error is recorded and it tries again
        let (vt, _) = fake_vault(|_, _| (400, r#"{"errors":["lease not found"]}"#.into()));
        let mut k = keep(&vt, "hvs.ana".into(), &lease(2, true)).unwrap();
        let until = Instant::now() + Duration::from_secs(4);
        while k.error.lock().unwrap().is_none() && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(50));
        }
        assert!(k.error.lock().unwrap().is_some());
        assert_eq!(k.renewals.load(Ordering::SeqCst), 0);
        k.stop();

        // the max TTL is reached: nothing more to extend, the thread ends by itself
        let (vt, seen) = fake_vault(|_, _| (200, r#"{"lease_duration":0}"#.into()));
        let mut k = keep(&vt, "hvs.ana".into(), &lease(1, true)).unwrap();
        let t = k.thread.take().unwrap();
        let until = Instant::now() + Duration::from_secs(4);
        while !t.is_finished() && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(50));
        }
        assert!(t.is_finished());
        assert_eq!(renews(&seen), 1);
        assert!(k
            .error
            .lock()
            .unwrap()
            .as_deref()
            .unwrap_or("")
            .contains("max TTL"));
    }

    #[test]
    fn a_lease_that_cannot_be_renewed_is_not_kept() {
        let (vt, seen) = fake_vault(|_, _| (200, "{}".into()));
        assert!(keep(&vt, "hvs.ana".into(), &lease(3600, false)).is_none());
        assert!(keep(&vt, "hvs.ana".into(), &lease(0, true)).is_none());
        assert!(seen.lock().unwrap().is_empty());
    }
}
