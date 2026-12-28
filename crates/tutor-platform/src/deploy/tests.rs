use super::*;
use crate::keychain::MemStore;
use tutor_testkit::write_exec;

const APP: &str = "apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 1
  template:
    spec:
      containers:
        - name: web
          image: \"shop/web:1.0\"
          envFrom:
            - secretRef:
                name: shop-env
---
apiVersion: v1
kind: Secret
metadata:
  name: shop-env
stringData:
  DB_PASSWORD: local-pw-123
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  ports:
    - port: 80
";

#[test]
fn the_manifests_without_their_secrets() {
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(d.path().join("deploy/k8s")).unwrap();
    std::fs::write(d.path().join("deploy/k8s/app.yaml"), APP).unwrap();
    let m = read_manifests(d.path(), "deploy/k8s").unwrap();
    assert_eq!(
        (m.deployments.clone(), m.images.clone(), m.secrets.clone()),
        (
            vec!["web".to_string()],
            vec!["shop/web:1.0".to_string()],
            vec!["shop-env".to_string()]
        )
    );
    assert!(
        !m.text.contains("kind: Secret") && !m.text.contains("local-pw-123"),
        "{}",
        m.text
    );
    assert!(m.text.contains("kind: Service"));
    assert_eq!(expected_secrets(&m), vec!["shop-env"]);
    assert!(read_manifests(d.path(), "nope").is_err());
}

/// ADR-0015 O6b: the Secrets come only from what the workloads say, however it is written (the usual
/// `envFrom: [- secretRef]` was missed when the manifests did not declare the Secret themselves).
#[test]
fn the_secrets_the_workloads_expect_however_they_are_written() {
    let m = Manifests {
        text: "envFrom:
  - secretRef:
      name: from-list   # the usual way
  - secretRef: { name: \"inline\" }
  - secretRef:
      optional: true
      name: optional-one
env:
  - valueFrom:
      secretKeyRef:
        key: K
        name: 'key-first'
  - configMapKeyRef:
      name: not-a-secret
volumes:
  - secret:
      secretName: mounted
"
        .into(),
        ..Default::default()
    };
    assert_eq!(
        expected_secrets(&m),
        ["from-list", "inline", "key-first", "mounted"]
    );
    assert_eq!(
        secret_refs(&m.text, "secretKeyRef"),
        [("key-first".to_string(), Some("K".to_string()))]
    );
}

/// A project whose only infrastructure is a Helm chart has nothing that drifts: the gate says
/// there is no IaC (skipped) instead of «not connected», which in production would block the
/// deploy for a drift nobody can ever connect. A chart is in the pipeline's folders, not in
/// Terraform's.
#[test]
fn a_chart_only_project_has_no_drift_to_connect() {
    let d = tempfile::tempdir().unwrap();
    let root = d.path();
    std::fs::create_dir_all(root.join("deploy/chart/templates")).unwrap();
    std::fs::write(root.join("deploy/chart/Chart.yaml"), "name: shop\n").unwrap();
    let cmd = |p: &str| Command::new(p);
    let has = |_: &str| true;
    let store = MemStore::default();
    let t = Tools {
        cmd: &cmd,
        has: &has,
        store: &store,
    };
    let cfg = Config::default();
    let g = |env: &str| {
        drift_gate(
            &t,
            root,
            &Target {
                env: env.into(),
                ..Default::default()
            },
            &cfg,
        )
    };
    assert_eq!(g("production").status, Status::Skipped);
    assert!(g("production")
        .summary
        .contains("no infrastructure as code"));
    // with Terraform next to it, the environment has to point at it
    std::fs::write(root.join("main.tf"), "terraform {}\n").unwrap();
    assert_eq!(g("production").status, Status::NotConnected);
}

#[test]
fn the_pure_rules() {
    assert_eq!(
        issue_of("feat(web): SHOP-42 the cart"),
        Some("SHOP-42".into())
    );
    assert_eq!(issue_of("fix: a-1 and utf-8, X-1"), None);
    let w = vec![Window {
        days: vec!["mon".into(), "tue".into()],
        from: "09:00".into(),
        to: "16:00".into(),
    }];
    assert!(in_window(&w, 0, 9 * 60));
    assert!(!in_window(&w, 0, 16 * 60));
    assert!(!in_window(&w, 2, 10 * 60));
    let g = |id: &str, s: Status| Gate::new(id, s, "");
    let gates = vec![
        g("version", Status::Ok),
        g("sbom", Status::NotInstalled),
        g("slo", Status::NotConnected),
        g("window", Status::Skipped),
    ];
    // staging: only a failed check blocks; production: not installed / not connected too, unless waived
    assert!(blockers("staging", &gates, &[]).is_empty());
    assert_eq!(blockers("production", &gates, &[]), vec!["sbom", "slo"]);
    assert_eq!(
        blockers("production", &gates, &["sbom".into()]),
        vec!["slo"]
    );
    assert_eq!(waivable("production", &gates), vec!["sbom", "slo"]);
    assert!(waivable("staging", &gates).is_empty());
    // the second approver and staging are never waived (owner decision): no gh keeps production closed
    let prod = vec![
        g("approver", Status::NotConnected),
        g("staging", Status::NotConnected),
        g("slo", Status::NotConnected),
    ];
    assert_eq!(waivable("production", &prod), vec!["slo"]);
    assert_eq!(
        blockers(
            "production",
            &prod,
            &["approver".into(), "staging".into(), "slo".into()]
        ),
        vec!["approver", "staging"]
    );
    assert!(confirmed("staging", None, None).is_ok());
    assert!(confirmed("production", Some("prod"), Some("release"))
        .unwrap_err()
        .contains("type production"));
    assert!(confirmed("production", Some(" production "), Some(" "))
        .unwrap_err()
        .contains("needs a reason"));
    assert!(confirmed("production", Some("production"), Some("release 1.4")).is_ok());
    let failed = vec![g("version", Status::Failed)];
    assert_eq!(
        blockers("production", &failed, &["version".into()]),
        vec!["version"]
    );
    let prs = r#"[{"number":7,"url":"https://github.com/o/r/pull/7","reviews":[{"author":{"login":"ana"},"state":"APPROVED"},{"author":{"login":"bruno"},"state":"COMMENTED"},{"author":{"login":"Carla"},"state":"APPROVED"}]}]"#;
    assert_eq!(approver_of(prs, "ana").map(|x| x.0), Some("Carla".into()));
    assert_eq!(approver_of(prs, "carla").map(|x| x.0), Some("ana".into()));
    // approving your own pull request is no second approval
    let mine =
        r#"[{"number":8,"url":"u","reviews":[{"author":{"login":"ana"},"state":"APPROVED"}]}]"#;
    assert_eq!(approver_of(mine, "ANA"), None);
}

/// A fake `kubectl` and `gh`: log their arguments (and kubectl's stdin) and answer like the real ones.
fn fakes(dir: &Path, staging_version: &str) -> PathBuf {
    let bin = dir.join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let log = dir.join("calls.log");
    let kubectl = format!(
        r#"#!/bin/sh
echo "kubectl $*" >> {log}
case "$*" in
  *" version "*|*" version") exit 0 ;;
  *"auth whoami"*) printf 'kind-admin' ;;
  *"get secret"*) echo "secret/shop-env" ;;
  *"--dry-run=server"*) cat > /dev/null; [ -f {dir}/deny ] && {{ echo 'admission webhook "policy" denied the request: image must be signed' >&2; exit 1; }}; echo ok ;;
  *"create namespace"*) printf 'apiVersion: v1\nkind: Namespace\nmetadata:\n  name: shop\n' ;;
  *"get deploy -o json"*) printf '{{"items":[{{"metadata":{{"name":"web","annotations":{{"dxtutor.io/version":"%s"}}}},"spec":{{"replicas":1}},"status":{{"readyReplicas":1}}}}]}}' "{sv}" ;;
  *"apply -f -"*) cat >> {dir}/applied.yaml; echo "applied" ;;
  *annotate*) echo "annotated" ;;
  *"rollout status"*) echo "successfully rolled out" ;;
esac
"#,
        log = log.display(),
        dir = dir.display(),
        sv = staging_version
    );
    let gh = format!(
        r#"#!/bin/sh
echo "gh $*" >> {log}
case "$*" in
  "api user -q .login") echo ana ;;
  "pr list"*) echo '[{{"number":7,"url":"https://github.com/o/r/pull/7","reviews":[{{"author":{{"login":"bruno"}},"state":"APPROVED"}}]}}]' ;;
esac
"#,
        log = log.display()
    );
    for (n, s) in [("kubectl", kubectl), ("gh", gh)] {
        write_exec(&bin.join(n), &s);
    }
    bin
}

fn git(root: &Path, args: &[&str]) {
    assert!(
        Command::new("git")
            .args(args)
            .current_dir(root)
            .output()
            .unwrap()
            .status
            .success(),
        "git {args:?}"
    );
}

fn project() -> tempfile::TempDir {
    let d = tempfile::tempdir().unwrap();
    let r = d.path();
    git(r, &["init", "-q", "-b", "main"]);
    git(r, &["config", "user.email", "t@example.com"]);
    git(r, &["config", "user.name", "ana"]);
    std::fs::create_dir_all(r.join("deploy/k8s")).unwrap();
    std::fs::write(r.join("deploy/k8s/app.yaml"), APP).unwrap();
    git(r, &["add", "."]);
    git(r, &["commit", "-qm", "feat: SHOP-7 the web"]);
    d
}

fn head(r: &Path) -> String {
    String::from_utf8(
        Command::new("git")
            .args(["rev-parse", "HEAD"])
            .current_dir(r)
            .output()
            .unwrap()
            .stdout,
    )
    .unwrap()
    .trim()
    .to_string()
}

/// r23 F4c2 acceptance: a staging deploy plans every check (missing tools say so), applies the
/// manifests WITHOUT the Secrets (no value leaves for the cluster), annotates the version and waits
/// for the rollout; production is blocked by what it cannot verify until each is waived with a reason,
/// needs staging to run this version and a second approver.
#[test]
fn staging_then_production_with_a_fake_cluster() {
    let p = project();
    let root = p.path();
    let sha = head(root);
    let tools_dir = tempfile::tempdir().unwrap();
    let bin = fakes(tools_dir.path(), &sha[..12]);
    let cmd = |prog: &str| -> Command {
        let fake = bin.join(prog);
        if fake.exists() {
            Command::new(fake)
        } else {
            Command::new(prog)
        }
    };
    let has = |prog: &str| matches!(prog, "kubectl" | "gh" | "git");
    let store = MemStore::default();
    let t = Tools {
        cmd: &cmd,
        has: &has,
        store: &store,
    };
    let target = Target {
        env: "staging".into(),
        context: "kind-dev".into(),
        namespace: "shop".into(),
        ..Default::default()
    };
    let plan = plan(&t, root, &target).unwrap();
    let st = |id: &str| {
        plan.gates
            .iter()
            .find(|g| g.id == id)
            .map(|g| g.status)
            .unwrap()
    };
    assert_eq!(st("version"), Status::Ok);
    assert_eq!(
        (st("sbom"), st("signature"), st("vulns")),
        (
            Status::NotInstalled,
            Status::NotInstalled,
            Status::NotInstalled
        )
    );
    assert!(plan
        .gates
        .iter()
        .filter(|g| g.status == Status::NotInstalled)
        .all(|g| g.hint.is_some()));
    assert_eq!(
        st("secrets"),
        Status::NotConnected,
        "Vault not connected: {:?}",
        plan.gates
    );
    assert_eq!(
        (st("secret-check"), st("slo")),
        (Status::NotConnected, Status::NotConnected)
    );
    assert_eq!(
        (st("drift"), st("window"), st("migrations")),
        (Status::Skipped, Status::Skipped, Status::Skipped)
    );
    assert_eq!(st("admission"), Status::Ok);
    assert_eq!(
        plan.identity,
        Identity {
            git: "ana".into(),
            cluster: Some("kind-admin".into()),
            vault: None
        }
    );
    assert_eq!(
        (plan.issue.as_deref(), plan.secrets_from_vault.clone()),
        (Some("SHOP-7"), vec!["shop-env".to_string()])
    );
    assert!(
        plan.blockers.is_empty() && plan.waivable.is_empty(),
        "staging: only a failed check blocks"
    );
    assert!(plan.commands[1].contains("without the Secrets (shop-env)"));
    let mut lines = vec![];
    let r = rollout(&plan.id, &t, &[], &mut |l| lines.push(l.to_string())).unwrap();
    assert!(r.ok, "{lines:#?}");
    let applied = std::fs::read_to_string(tools_dir.path().join("applied.yaml")).unwrap();
    assert!(
        applied.contains("kind: Deployment")
            && !applied.contains("kind: Secret")
            && !applied.contains("local-pw-123"),
        "{applied}"
    );
    let calls = std::fs::read_to_string(tools_dir.path().join("calls.log")).unwrap();
    // only this deploy's Deployments carry its version — measured on kind: `--all` marked the
    // namespace's other Deployments with it too
    assert!(
        calls.contains(&format!(
            "annotate deploy/web dxtutor.io/version={}",
            &sha[..12]
        )),
        "{calls}"
    );
    assert!(!calls.contains("--all"), "{calls}");
    assert!(calls.contains("rollout status deploy/web --timeout=180s"));
    assert!(
        rollout(&plan.id, &t, &[], &mut |_| {})
            .unwrap_err()
            .contains("no longer kept"),
        "a plan is used once"
    );

    // production: staging runs this version, bruno approved the PR; what cannot be verified blocks
    let prod = Target {
        env: "production".into(),
        context: "prod".into(),
        namespace: "shop".into(),
        staging: Some(("kind-dev".into(), "shop".into())),
        ..Default::default()
    };
    let pp = super::plan(&t, root, &prod).unwrap();
    let pst = |id: &str| {
        pp.gates
            .iter()
            .find(|g| g.id == id)
            .map(|g| g.status)
            .unwrap()
    };
    assert_eq!(
        (pst("staging"), pst("approver")),
        (Status::Ok, Status::Ok),
        "{:#?}",
        pp.gates
    );
    assert_eq!(pp.approver.as_deref(), Some("bruno"));
    assert_eq!(
        pp.blockers,
        vec![
            "sbom",
            "signature",
            "vulns",
            "secrets",
            "secret-check",
            "slo"
        ]
    );
    assert_eq!(pp.waivable, pp.blockers);
    assert!(rollout(&pp.id, &t, &[], &mut |_| {})
        .unwrap_err()
        .contains("blocked by: sbom"));
    let some: Vec<(String, String)> = pp
        .waivable
        .iter()
        .map(|g| (g.clone(), "no scanner here yet".to_string()))
        .collect();
    let mut short = some.clone();
    short[0].1 = " ".into();
    assert!(rollout(&pp.id, &t, &short, &mut |_| {})
        .unwrap_err()
        .contains("needs a reason"));
    assert!(rollout(
        &pp.id,
        &t,
        &[("version".into(), "x".repeat(5))],
        &mut |_| {}
    )
    .unwrap_err()
    .contains("cannot be waived"));
    let r = rollout(&pp.id, &t, &some, &mut |_| {}).unwrap();
    assert!(r.ok && r.waivers.len() == 6);
}

#[test]
fn a_dirty_tree_a_moved_head_or_changed_manifests_are_refused() {
    let p = project();
    let root = p.path();
    let tools_dir = tempfile::tempdir().unwrap();
    let bin = fakes(tools_dir.path(), "none");
    let cmd = |prog: &str| -> Command {
        let fake = bin.join(prog);
        if fake.exists() {
            Command::new(fake)
        } else {
            Command::new(prog)
        }
    };
    let has = |prog: &str| matches!(prog, "kubectl" | "git");
    let store = MemStore::default();
    let t = Tools {
        cmd: &cmd,
        has: &has,
        store: &store,
    };
    let target = Target {
        env: "staging".into(),
        context: "kind-dev".into(),
        namespace: "shop".into(),
        ..Default::default()
    };
    std::fs::write(root.join("deploy/k8s/app.yaml"), APP.replace("1.0", "1.1")).unwrap();
    let dirty = plan(&t, root, &target).unwrap();
    assert_eq!(dirty.blockers, vec!["version"]);
    assert!(rollout(&dirty.id, &t, &[], &mut |_| {})
        .unwrap_err()
        .contains("blocked by: version"));
    git(root, &["commit", "-qam", "chore: 1.1"]);
    let ok = plan(&t, root, &target).unwrap();
    std::fs::write(root.join("README.md"), "x").unwrap();
    git(root, &["add", "."]);
    git(root, &["commit", "-qm", "docs: readme"]);
    assert!(rollout(&ok.id, &t, &[], &mut |_| {})
        .unwrap_err()
        .contains("HEAD moved"));
    // the cluster's admission policy refuses: a failed check, never waivable
    std::fs::write(tools_dir.path().join("deny"), "").unwrap();
    let denied = plan(&t, root, &target).unwrap();
    assert_eq!(denied.blockers, vec!["admission"]);
    assert!(denied
        .gates
        .iter()
        .any(|g| g.id == "admission" && g.detail.contains("must be signed")));
    assert!(plan(
        &t,
        root,
        &Target {
            env: "dev".into(),
            ..target.clone()
        }
    )
    .is_err());
    assert!(plan(
        &t,
        root,
        &Target {
            namespace: "".into(),
            ..target
        }
    )
    .unwrap_err()
    .contains("choose staging's cluster"));
}

/// The SLO gate against a (fake) Prometheus: production fails on a spent budget and only a waiver with a reason
/// lifts it; staging warns and never blocks; no SLO for the Deployment skips; no source says how to connect one.
#[test]
fn the_slo_gate_and_its_waiver() {
    use crate::metrics::testkit::{fake, vector, BUILD, EMPTY};
    let url = fake(|path, q, _| match path {
        "/api/v1/status/buildinfo" => (200, BUILD.into()),
        _ if q.contains("web_errors") => (200, vector(50.0)),
        _ if q.contains("web_total") => (200, vector(1000.0)),
        _ if q.contains("api_errors") => (200, vector(1.0)),
        _ if q.contains("api_total") => (200, vector(10_000.0)),
        _ => (200, EMPTY.into()),
    });
    let d = tempfile::tempdir().unwrap();
    let store = MemStore::default();
    let cmd = |p: &str| Command::new(p);
    let t = Tools {
        cmd: &cmd,
        has: &|_: &str| false,
        store: &store,
    };
    let deps = |n: &[&str]| n.iter().map(|s| s.to_string()).collect::<Vec<_>>();
    // no source
    let g = slo_gate(&t, d.path(), "production", &deps(&["web"]));
    assert_eq!(g.status, Status::NotConnected);
    assert!(g.hint.unwrap().contains("metrics.json"));
    std::fs::create_dir_all(d.path().join(".dxtutor")).unwrap();
    std::fs::write(
        d.path().join(".dxtutor/metrics.json"),
        format!(r#"{{"prometheus": {{"url": "{url}"}}}}"#),
    )
    .unwrap();
    std::fs::write(
        d.path().join(".dxtutor/slo.json"),
        r#"{"services": [
          {"name": "web", "objective": 99.9, "errors": "sum(web_errors[$window])", "total": "sum(web_total[$window])"},
          {"name": "api", "objective": 99, "errors": "sum(api_errors[$window])", "total": "sum(api_total[$window])", "deployments": ["api-v2"]}
        ]}"#,
    )
    .unwrap();
    // 5% errors at 99.9%: spent
    let prod = slo_gate(&t, d.path(), "production", &deps(&["web"]));
    assert_eq!(prod.status, Status::Failed, "{prod:?}");
    assert!(prod.summary.starts_with("web: ") && prod.summary.contains("overspent"));
    assert!(prod.detail.contains("sum(web_errors[30d])"));
    let stg = slo_gate(&t, d.path(), "staging", &deps(&["web"]));
    assert_eq!(stg.status, Status::Warning);
    assert!(blockers("staging", &[stg], &[]).is_empty());
    // production: blocks, is waivable, and the waiver lifts it
    let gates = vec![prod];
    assert_eq!(blockers("production", &gates, &[]), vec!["slo"]);
    assert_eq!(waivable("production", &gates), vec!["slo"]);
    assert!(blockers("production", &gates, &["slo".into()]).is_empty());
    // in staging a failed check is never waivable (and the SLO never fails there)
    assert!(waivable("staging", &gates).is_empty());
    // another failed check stays unwaivable in production
    let other = vec![Gate::new("vulns", Status::Failed, "x")];
    assert!(waivable("production", &other).is_empty());
    assert_eq!(
        blockers("production", &other, &["vulns".into()]),
        vec!["vulns"]
    );
    // 0.01% at 99%: fine; by its Deployment's name
    let ok = slo_gate(&t, d.path(), "production", &deps(&["api-v2"]));
    assert_eq!(ok.status, Status::Ok, "{ok:?}");
    assert!(
        ok.summary.starts_with("api: 99% of the 30d budget left"),
        "{}",
        ok.summary
    );
    // no SLO covers it
    let none = slo_gate(&t, d.path(), "production", &deps(&["worker"]));
    assert_eq!(none.status, Status::Skipped);
    assert!(none.summary.contains("covers worker"));
}

// ───── short-lived cluster credentials (NOTAS-r23 point 4) ─────

/// A fake Vault answering the Kubernetes secrets engine, logging `METHOD path` of each request.
pub(crate) fn fake_vault(
    route: impl Fn(&str, &str) -> (u16, String) + Send + Sync + 'static,
) -> (
    crate::vault::Target,
    std::sync::Arc<std::sync::Mutex<Vec<String>>>,
) {
    use std::io::{BufRead, BufReader, Write as _};
    let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = format!("http://{}", l.local_addr().unwrap());
    let seen = std::sync::Arc::new(std::sync::Mutex::new(vec![]));
    let log = seen.clone();
    std::thread::spawn(move || {
        for s in l.incoming().flatten() {
            let mut r = BufReader::new(s.try_clone().unwrap());
            let mut line = String::new();
            if r.read_line(&mut line).is_err() {
                continue;
            }
            let mut parts = line.split_whitespace();
            let (method, path) = (
                parts.next().unwrap_or("").to_string(),
                parts.next().unwrap_or("").to_string(),
            );
            let mut len = 0usize;
            loop {
                let mut h = String::new();
                if r.read_line(&mut h).is_err() || h.trim().is_empty() {
                    break;
                }
                if let Some(v) = h.to_ascii_lowercase().strip_prefix("content-length:") {
                    len = v.trim().parse().unwrap_or(0);
                }
            }
            let mut body = vec![0u8; len];
            use std::io::Read as _;
            let _ = r.read_exact(&mut body);
            log.lock().unwrap().push(format!("{method} {path}"));
            let (code, out) = route(&method, &path);
            let mut s = s;
            let _ = write!(s, "HTTP/1.1 {code} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{out}", out.len());
        }
    });
    (crate::vault::Target::new(&addr, None).unwrap(), seen)
}

/// The human's own kubeconfig, with a token of their own in it.
const HUMAN_KUBECONFIG: &str = r#"{"apiVersion":"v1","kind":"Config",
"clusters":[{"name":"c1","cluster":{"server":"https://cluster.example:6443","certificate-authority-data":"Q0E="}}],
"users":[{"name":"ana","user":{"token":"HUMAN-TOKEN"}}],
"contexts":[{"name":"kind-dev","context":{"cluster":"c1","user":"ana","namespace":"shop"}}],
"current-context":"kind-dev"}"#;

/// A `kubectl` that answers `config view` with the human's kubeconfig, keeps a copy of the kubeconfig
/// it was handed (with its mode), and says who the cluster sees.
fn kube_with_config(dir: &Path, whoami: &str) -> PathBuf {
    let bin = dir.join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let body = format!(
        r#"#!/bin/sh
echo "kubectl $*" >> {log}
kc=""
prev=""
for a in "$@"; do [ "$prev" = "--kubeconfig" ] && kc="$a"; prev="$a"; done
if [ -n "$kc" ] && [ "$kc" != "{human}" ]; then
  cp "$kc" {dir}/seen-kubeconfig.json
  stat -c %a "$kc" > {dir}/seen-mode
  echo "$kc" > {dir}/seen-path
fi
case "$*" in
  *"config view"*) cat {human} ;;
  *"auth whoami"*) {whoami} ;;
  *" version "*|*" version") exit 0 ;;
  *"get secret"*) echo "secret/shop-env" ;;
  *"--dry-run=server"*) cat > /dev/null; echo ok ;;
  *"create namespace"*) printf 'apiVersion: v1\nkind: Namespace\nmetadata:\n  name: shop\n' ;;
  *"apply -f -"*) cat >> {dir}/applied.yaml; echo "applied" ;;
  *annotate*) echo "annotated" ;;
  *"rollout status"*) echo "successfully rolled out" ;;
esac
"#,
        log = dir.join("calls.log").display(),
        dir = dir.display(),
        human = dir.join("kube.json").display(),
        whoami = whoami
    );
    std::fs::write(dir.join("kube.json"), HUMAN_KUBECONFIG).unwrap();
    write_exec(&bin.join("kubectl"), &body);
    bin
}

fn creds_project(root: &Path, env: &str) {
    std::fs::create_dir_all(root.join(".dxtutor")).unwrap();
    std::fs::write(
        root.join(".dxtutor/deploy.json"),
        format!(
            r#"{{"environments":{{"{env}":{{"kubeCreds":{{"mount":"kubernetes","role":"shop-deployer"}}}}}}}}"#
        ),
    )
    .unwrap();
    // committed, so this project's HEAD is its own: a plan's id is the hash of the environment, the
    // cluster, the commit and the manifests — two tests with the same tree in the same second would
    // otherwise plan the same id and take each other's plan out of the kept ones
    git(root, &["add", "."]);
    git(
        root,
        &[
            "commit",
            "-qm",
            "chore: SHOP-9 deploy with credentials from Vault",
        ],
    );
}

/// NOTAS-r23 point 4: with `kubeCreds` declared, every cluster call of the plan and of the rollout runs
/// with a token Vault issued for this deploy, in a 0600 kubeconfig that holds the human's cluster but
/// never their credential, deleted and revoked when the operation ends — while the commands the human
/// approves still name their own kubeconfig.
#[test]
fn the_deploy_runs_with_credentials_vault_issues_and_revokes() {
    let p = project();
    let root = p.path();
    creds_project(root, "staging");
    let sha = head(root);
    let tools_dir = tempfile::tempdir().unwrap();
    let dir = tools_dir.path().to_path_buf();
    let bin = kube_with_config(&dir, "printf 'system:serviceaccount:shop:deployer'");
    let (vt, seen) = fake_vault(|method, path| {
        match (method, path) {
        ("GET", "/v1/kubernetes/creds/shop-deployer") => (
            200,
            r#"{"lease_id":"kubernetes/creds/shop-deployer/abc","lease_duration":3600,"renewable":true,
                "data":{"service_account_name":"deployer","service_account_namespace":"shop",
                        "service_account_token":"VAULT-ISSUED-TOKEN"}}"#
                .into(),
        ),
        _ => (204, "{}".into()),
    }
    });
    let store = MemStore::default();
    store.set(&vt.account(), "hvs.ana").unwrap();
    let cmd = |prog: &str| -> Command {
        let fake = bin.join(prog);
        if fake.exists() {
            Command::new(fake)
        } else {
            Command::new(prog)
        }
    };
    let has = |prog: &str| matches!(prog, "kubectl" | "git");
    let t = Tools {
        cmd: &cmd,
        has: &has,
        store: &store,
    };
    let target = Target {
        env: "staging".into(),
        context: "kind-dev".into(),
        namespace: "shop".into(),
        kubeconfig: Some(dir.join("kube.json").to_string_lossy().to_string()),
        vault: Some(vt.clone()),
        ..Default::default()
    };
    let plan = plan(&t, root, &target).unwrap();

    // the check says what Vault issued, and the identity is the cluster's view of that token
    let g = plan.gates.iter().find(|g| g.id == "credentials").unwrap();
    assert_eq!(g.status, Status::Ok, "{g:?}");
    assert!(
        g.summary.contains("kubernetes/creds/shop-deployer")
            && g.summary.contains("1 h")
            && g.summary.contains("shop/deployer"),
        "{}",
        g.summary
    );
    assert!(
        g.detail.contains("system:serviceaccount:shop:deployer"),
        "{}",
        g.detail
    );
    assert_eq!(
        plan.identity.cluster.as_deref(),
        Some("system:serviceaccount:shop:deployer")
    );
    assert!(!plan.blockers.contains(&"credentials".to_string()));

    // the kubeconfig the commands ran with: the human's cluster, Vault's token, 0600 — and gone now
    let seen_file = std::fs::read_to_string(dir.join("seen-kubeconfig.json")).unwrap();
    assert!(
        seen_file.contains("VAULT-ISSUED-TOKEN")
            && seen_file.contains("https://cluster.example:6443")
            && seen_file.contains("Q0E="),
        "{seen_file}"
    );
    assert!(
        !seen_file.contains("HUMAN-TOKEN"),
        "the human's own credential entered the file: {seen_file}"
    );
    assert_eq!(
        std::fs::read_to_string(dir.join("seen-mode"))
            .unwrap()
            .trim(),
        "600"
    );
    let used = std::fs::read_to_string(dir.join("seen-path")).unwrap();
    assert!(
        !Path::new(used.trim()).exists(),
        "the temporary kubeconfig was left behind: {used}"
    );
    // the checks that read the cluster ran with it, not with the human's kubeconfig
    let calls = std::fs::read_to_string(dir.join("calls.log")).unwrap();
    for c in calls.lines().filter(|l| {
        l.contains("--dry-run=server") || l.contains("get secret") || l.contains("auth whoami")
    }) {
        assert!(
            c.contains("--kubeconfig") && !c.contains("kube.json"),
            "a check ran with the human's identity: {c}"
        );
    }
    // what the human approves is still their own command
    assert!(
        plan.commands.iter().all(|c| c.contains("kube.json")),
        "{:?}",
        plan.commands
    );
    // the lease was revoked when the plan returned
    assert!(
        seen.lock()
            .unwrap()
            .contains(&"PUT /v1/sys/leases/revoke".to_string()),
        "{:?}",
        seen.lock().unwrap()
    );
    assert!(
        !crate::vault::held_leases().contains(&"kubernetes/creds/shop-deployer/abc".to_string())
    );

    // the rollout: its own credentials, said once, and the apply runs with them
    std::fs::remove_file(dir.join("calls.log")).unwrap();
    let mut lines = vec![];
    let mut on = |l: &str| lines.push(l.to_string());
    let out = rollout(&plan.id, &t, &[], &mut on).unwrap();
    assert!(out.ok, "{out:?}");
    assert!(
        lines.iter().any(|l| l
            == "· credentials from Vault: kubernetes/creds/shop-deployer, service account shop/deployer"),
        "{lines:?}"
    );
    let calls = std::fs::read_to_string(dir.join("calls.log")).unwrap();
    for c in calls.lines().filter(|l| l.contains("apply -f -")) {
        assert!(!c.contains("kube.json"), "the apply ran as the human: {c}");
    }
    // but the human still reads their own command
    assert!(lines
        .iter()
        .any(|l| l.starts_with("$ ") && l.contains("kube.json")));
    assert_eq!(sha, plan.version);
    assert_eq!(
        seen.lock()
            .unwrap()
            .iter()
            .filter(|r| *r == "PUT /v1/sys/leases/revoke")
            .count(),
        2,
        "one lease per operation, each revoked"
    );
}

/// A declared credential that cannot be had blocks the deploy, and nothing falls back to the human's
/// kubeconfig: Vault refusing fails the check (no waiver lifts it) and the rollout does not start; a
/// cluster that refuses the token fails it too.
#[test]
fn a_credential_that_cannot_be_had_blocks_the_deploy() {
    let p = project();
    let root = p.path();
    creds_project(root, "staging");
    let tools_dir = tempfile::tempdir().unwrap();
    let dir = tools_dir.path().to_path_buf();
    let bin = kube_with_config(&dir, "printf 'ana'");
    let (vt, _seen) = fake_vault(|_, path| {
        if path.contains("/creds/") {
            (403, r#"{"errors":["permission denied"]}"#.into())
        } else {
            (204, "{}".into())
        }
    });
    let store = MemStore::default();
    store.set(&vt.account(), "hvs.ana").unwrap();
    let cmd = |prog: &str| -> Command {
        let fake = bin.join(prog);
        if fake.exists() {
            Command::new(fake)
        } else {
            Command::new(prog)
        }
    };
    let has = |prog: &str| matches!(prog, "kubectl" | "git");
    let t = Tools {
        cmd: &cmd,
        has: &has,
        store: &store,
    };
    let target = Target {
        env: "staging".into(),
        context: "kind-dev".into(),
        namespace: "shop".into(),
        kubeconfig: Some(dir.join("kube.json").to_string_lossy().to_string()),
        vault: Some(vt.clone()),
        ..Default::default()
    };
    let plan = plan(&t, root, &target).unwrap();
    let g = plan.gates.iter().find(|g| g.id == "credentials").unwrap();
    assert_eq!(g.status, Status::Failed, "{g:?}");
    assert!(g.summary.contains("did not issue"), "{}", g.summary);
    assert!(plan.blockers.contains(&"credentials".to_string()));
    // not waivable, in either environment
    assert!(!waivable("production", &plan.gates).contains(&"credentials".to_string()));
    assert!(
        blockers("production", &plan.gates, &["credentials".to_string()])
            .contains(&"credentials".to_string())
    );
    // and the rollout refuses to run as the human
    let mut on = |_: &str| {};
    let e = rollout(&plan.id, &t, &[], &mut on).unwrap_err();
    assert!(e.contains("credentials"), "{e}");
    assert!(!dir.join("applied.yaml").exists(), "it applied anyway");

    // a cluster that refuses the token: the same answer
    let bin = kube_with_config(
        &dir,
        "echo 'error: You must be logged in to the server (Unauthorized)' >&2; exit 1",
    );
    let (vt2, _s2) = fake_vault(|method, path| {
        match (method, path) {
        ("GET", "/v1/kubernetes/creds/shop-deployer") => (
            200,
            r#"{"lease_id":"l1","lease_duration":900,"data":{"service_account_token":"vault-sa-token-l1"}}"#.into(),
        ),
        _ => (204, "{}".into()),
    }
    });
    store.set(&vt2.account(), "hvs.ana").unwrap();
    let cmd2 = |prog: &str| -> Command {
        let fake = bin.join(prog);
        if fake.exists() {
            Command::new(fake)
        } else {
            Command::new(prog)
        }
    };
    let t2 = Tools {
        cmd: &cmd2,
        has: &has,
        store: &store,
    };
    let target2 = Target {
        vault: Some(vt2),
        ..target.clone()
    };
    let plan2 = super::plan(&t2, root, &target2).unwrap();
    let g2 = plan2.gates.iter().find(|g| g.id == "credentials").unwrap();
    assert_eq!(g2.status, Status::Failed, "{g2:?}");
    assert!(
        g2.summary.contains("refuses the credentials"),
        "{}",
        g2.summary
    );
    assert!(plan2.blockers.contains(&"credentials".to_string()));
}
