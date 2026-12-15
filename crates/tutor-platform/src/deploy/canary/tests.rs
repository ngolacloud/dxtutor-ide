//! The canary's rules against a fake cluster (and a fake Prometheus): what it plans, what it refuses
//! instead of guessing, what the analysis says, and that aborting only ever deletes the canary.
use std::path::{Path, PathBuf};
use std::process::Command;

use super::*;
use crate::keychain::{MemStore, Store as _};
use crate::metrics::testkit::fake;
use tutor_testkit::write_exec;

const APP: &str = "apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 4
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
        - name: web
          image: \"shop/web:1.1\"
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: web
  ports:
    - port: 80
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: web-cfg
data:
  mode: prod
";

/// A cluster with `web` at `stable` replicas and a Service that selects it, plus whatever canary
/// Deployments and pods the caller asks for.
struct Cluster {
    dir: tempfile::TempDir,
    bin: PathBuf,
}

struct Fake<'a> {
    stable: Option<u32>,
    /// the Service's selector (empty: no Service selects anything)
    selector: &'a str,
    /// the canaries `get deploy -l` answers, as `(name, desired)`
    canaries: &'a [(&'a str, u32)],
    /// the canary pods, as `(owner deployment, ready, restarts, waiting reason)`
    pods: &'a [(&'a str, bool, u32, &'a str)],
    delete_fails: bool,
}

impl Default for Fake<'_> {
    fn default() -> Self {
        Fake {
            stable: Some(4),
            selector: "\"app\":\"web\"",
            canaries: &[],
            pods: &[],
            delete_fails: false,
        }
    }
}

fn cluster(f: &Fake) -> Cluster {
    let dir = tempfile::tempdir().unwrap();
    let bin = dir.path().join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let log = dir.path().join("calls.log");
    let deploys = match f.stable {
        Some(r) => format!("{{\"metadata\":{{\"name\":\"web\"}},\"spec\":{{\"replicas\":{r}}}}}"),
        None => String::new(),
    };
    let canaries = f
        .canaries
        .iter()
        .map(|(n, d)| {
            format!("{{\"metadata\":{{\"name\":\"{n}\"}},\"spec\":{{\"replicas\":{d}}}}}")
        })
        .collect::<Vec<_>>()
        .join(",");
    let pods = f
        .pods
        .iter()
        .enumerate()
        .map(|(i, (owner, ready, restarts, waiting))| {
            let st = if waiting.is_empty() {
                String::new()
            } else {
                format!(",\"state\":{{\"waiting\":{{\"reason\":\"{waiting}\"}}}}")
            };
            format!(
                "{{\"metadata\":{{\"name\":\"{owner}-{i}\",\"ownerReferences\":[{{\"name\":\"{owner}-rs\"}}]}},\"status\":{{\"conditions\":[{{\"type\":\"Ready\",\"status\":\"{}\"}}],\"containerStatuses\":[{{\"restartCount\":{restarts}{st}}}]}}}}",
                if *ready { "True" } else { "False" }
            )
        })
        .collect::<Vec<_>>()
        .join(",");
    let svc = if f.selector.is_empty() {
        String::new()
    } else {
        format!(
            "{{\"metadata\":{{\"name\":\"web\"}},\"spec\":{{\"selector\":{{{}}}}}}}",
            f.selector
        )
    };
    let script = format!(
        r#"#!/bin/sh
echo "kubectl $*" >> {log}
case "$*" in
  *"get svc -o json"*) printf '{{"items":[{svc}]}}' ;;
  *"get deploy -l"*) printf '{{"items":[{canaries}]}}' ;;
  *"get pods -l"*) printf '{{"items":[{pods}]}}' ;;
  *"get deploy -o json"*) printf '{{"items":[{all_deploys}]}}' ;;
  *"apply -f -"*) cat >> {dir}/applied.yaml; echo "deployment.apps/web-dxt-canary created" ;;
  *"rollout status"*) echo "deployment \"web-dxt-canary\" successfully rolled out" ;;
  *"delete deploy -l"*) {del} ;;
  *" version"*) exit 0 ;;
  *"config view"*) printf '{{"clusters":[{{"name":"c1","cluster":{{"server":"https://cluster.example:6443"}}}}],"contexts":[{{"name":"kind-dev","context":{{"cluster":"c1","user":"ana","namespace":"shop"}}}}],"users":[{{"name":"ana","user":{{"token":"HUMAN-TOKEN"}}}}]}}' ;;
esac
"#,
        log = log.display(),
        dir = dir.path().display(),
        all_deploys = [deploys.as_str(), canaries.as_str()]
            .iter()
            .filter(|s| !s.is_empty())
            .copied()
            .collect::<Vec<_>>()
            .join(","),
        del = if f.delete_fails {
            "echo 'Error from server: forbidden' >&2; exit 1"
        } else {
            "echo 'deployment.apps \"web-dxt-canary\" deleted'"
        }
    );
    write_exec(&bin.join("kubectl"), &script);
    Cluster { dir, bin }
}

impl Cluster {
    fn applied(&self) -> String {
        std::fs::read_to_string(self.dir.path().join("applied.yaml")).unwrap_or_default()
    }
    fn calls(&self) -> String {
        std::fs::read_to_string(self.dir.path().join("calls.log")).unwrap_or_default()
    }
}

fn git(root: &Path, args: &[&str]) {
    assert!(Command::new("git")
        .args(args)
        .current_dir(root)
        .output()
        .unwrap()
        .status
        .success());
}

/// A project with the manifests above, committed, and `metrics.json`/`slo.json` when asked.
fn project(metrics: &str, slo: &str) -> tempfile::TempDir {
    let d = tempfile::tempdir().unwrap();
    let r = d.path();
    git(r, &["init", "-q", "-b", "main"]);
    git(r, &["config", "user.email", "t@example.com"]);
    git(r, &["config", "user.name", "ana"]);
    std::fs::create_dir_all(r.join("deploy/k8s")).unwrap();
    std::fs::create_dir_all(r.join(".dxtutor")).unwrap();
    std::fs::write(r.join("deploy/k8s/app.yaml"), APP).unwrap();
    if !metrics.is_empty() {
        std::fs::write(r.join(".dxtutor/metrics.json"), metrics).unwrap();
    }
    if !slo.is_empty() {
        std::fs::write(r.join(".dxtutor/slo.json"), slo).unwrap();
    }
    git(r, &["add", "."]);
    git(r, &["commit", "-qm", "feat: SHOP-7 the web"]);
    d
}

struct Harness {
    proj: tempfile::TempDir,
    cluster: Cluster,
    store: MemStore,
}

impl Harness {
    fn new(f: &Fake, metrics: &str, slo: &str) -> Harness {
        Harness {
            proj: project(metrics, slo),
            cluster: cluster(f),
            store: MemStore::default(),
        }
    }
    fn root(&self) -> &Path {
        self.proj.path()
    }
    fn target(&self, env: &str) -> Target {
        Target {
            env: env.into(),
            context: "kind-dev".into(),
            namespace: "shop".into(),
            ..Default::default()
        }
    }
    fn with<R>(&self, f: impl FnOnce(&Tools) -> R) -> R {
        let bin = self.cluster.bin.clone();
        let cmd = move |prog: &str| -> Command {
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
            store: &self.store,
        };
        f(&t)
    }
    /// A deploy plan good enough for the canary (the canary only reads its id, env, cluster and version).
    fn plan(&self, env: &str) -> DeployPlan {
        let sha = String::from_utf8(
            Command::new("git")
                .args(["rev-parse", "HEAD"])
                .current_dir(self.root())
                .output()
                .unwrap()
                .stdout,
        )
        .unwrap()
        .trim()
        .to_string();
        DeployPlan {
            id: "p1".into(),
            env: env.into(),
            context: "kind-dev".into(),
            namespace: "shop".into(),
            version: sha,
            deployments: vec!["web".into()],
            ..Default::default()
        }
    }
    fn manifests(&self) -> String {
        super::super::read_manifests(self.root(), "deploy/k8s")
            .unwrap()
            .text
    }
}

/// The acceptance of the canary: a quarter of four pods is one, behind the Service that already fronts
/// them; the stable Deployment is not touched; the manifest and the commands are exactly these.
#[test]
fn a_quarter_of_four_pods_is_one_canary_pod_behind_the_service_that_already_fronts_them() {
    let h = Harness::new(&Fake::default(), "", "");
    let p = h.plan("staging");
    let cp = h
        .with(|t| {
            plan(
                t,
                &p,
                h.root(),
                &h.target("staging"),
                &h.manifests(),
                25,
                "15m",
            )
        })
        .unwrap();
    assert!(cp.blocked.is_none(), "{cp:?}");
    assert_eq!(cp.refusals, vec![]);
    assert_eq!(cp.workloads.len(), 1);
    let w = &cp.workloads[0];
    assert_eq!(
        (
            w.deployment.as_str(),
            w.canary.as_str(),
            w.stable_replicas,
            w.canary_replicas,
            w.service.as_str()
        ),
        ("web", "web-dxt-canary", 4, 1, "web")
    );
    // the share is the one it really gets (1 of 5 pods), not the 25% that was asked for
    assert!((w.share - 0.2).abs() < 1e-9, "{}", w.share);
    // the ConfigMap and the Service are not canaried: they only go out on promote
    assert_eq!(cp.not_canaried, vec!["Service/web", "ConfigMap/web-cfg"]);
    let doc = &w.doc;
    assert!(doc.contains("name: web-dxt-canary"), "{doc}");
    assert!(doc.contains("replicas: 1"), "{doc}");
    assert!(doc.contains("shop/web:1.1"), "{doc}");
    // the pods carry the canary label (so the project's queries can tell them apart) and the Service's
    // selector (app: web) is still matched, which is what splits the traffic
    // the label is on the Deployment and on its pods; the version is an annotation
    assert_eq!(doc.matches(&format!("{LABEL}: ")).count(), 2, "{doc}");
    // (a version of only digits is a number to YAML, so it is written quoted: the test repository's commit decides)
    let ver = &p.version[..12];
    assert!(
        doc.contains(&format!("{}: {ver}", super::super::ANN_VER))
            || doc.contains(&format!("{}: '{ver}'", super::super::ANN_VER)),
        "{doc}"
    );
    assert!(doc.contains("app: web"), "{doc}");
    assert!(!doc.contains("namespace:"), "{doc}");
    assert_eq!(
        cp.commands,
        vec![
            "kubectl --context kind-dev -n shop apply -f -   # web-dxt-canary · 1 of 5 pod(s) on ".to_string()
                + &p.version[..12]
                + " (20% of the traffic)",
            "kubectl --context kind-dev -n shop rollout status deploy/web-dxt-canary --timeout=180s".into(),
        ]
    );
    // starting applies the canary and nothing else — the stable `web` is never written to
    h.with(|t| start(t, &cp, h.root(), &h.target("staging"), &mut |_| {}))
        .unwrap();
    let applied = h.cluster.applied();
    assert!(applied.contains("name: web-dxt-canary"), "{applied}");
    assert_eq!(applied.matches("kind: Deployment").count(), 1, "{applied}");
    assert!(!applied.contains("kind: ConfigMap"), "{applied}");
    let calls = h.cluster.calls();
    assert!(!calls.contains("annotate"), "{calls}");
    assert!(!calls.contains("deploy/web "), "{calls}");
}

/// Nothing is guessed: no stable Deployment, no Service, or a canary that would be most of the traffic,
/// and the workload is refused with the reason — never canaried anyway.
#[test]
fn what_cannot_be_canaried_is_refused_with_the_reason() {
    let cases: Vec<(Fake, &str, u8, &str)> = vec![
        (
            Fake {
                stable: None,
                ..Default::default()
            },
            "no-stable",
            25,
            "there is no web in shop yet",
        ),
        (
            Fake {
                stable: Some(0),
                ..Default::default()
            },
            "no-stable",
            25,
            "scaled to zero",
        ),
        (
            Fake {
                selector: "\"app\":\"other\"",
                ..Default::default()
            },
            "no-service",
            25,
            "no Service in shop selects web's pods",
        ),
        (
            Fake {
                selector: "",
                ..Default::default()
            },
            "no-service",
            25,
            "would get no traffic",
        ),
        (
            // one stable pod: one canary pod is half the traffic, which is not a canary
            Fake {
                stable: Some(1),
                ..Default::default()
            },
            "share-too-big",
            10,
            "50% of the traffic, and a canary has to stay under 50%",
        ),
        (
            Fake {
                canaries: &[("web-dxt-canary", 1)],
                ..Default::default()
            },
            "name-taken",
            25,
            "already exists in shop",
        ),
    ];
    for (f, code, share, words) in cases {
        let h = Harness::new(&f, "", "");
        let p = h.plan("staging");
        let cp = h
            .with(|t| {
                plan(
                    t,
                    &p,
                    h.root(),
                    &h.target("staging"),
                    &h.manifests(),
                    share,
                    "15m",
                )
            })
            .unwrap();
        assert!(cp.workloads.is_empty(), "{code}: {cp:?}");
        assert_eq!(cp.refusals.len(), 1, "{code}: {cp:?}");
        let r = &cp.refusals[0];
        assert_eq!((r.deployment.as_str(), r.code.as_str()), ("web", code));
        assert!(r.why.contains(words), "{code}: {}", r.why);
        // and with no workload left, there is no canary at all: the commands are empty and it says why
        assert!(
            cp.blocked.as_deref().is_some_and(|b| b.contains(code)),
            "{cp:?}"
        );
        assert!(cp.commands.is_empty());
        assert!(
            h.with(|t| start(t, &cp, h.root(), &h.target("staging"), &mut |_| {}))
                .is_err(),
            "{code}: a blocked canary must not start"
        );
        assert_eq!(h.cluster.applied(), "", "{code}: nothing may be applied");
    }
}

/// A document that names another namespace is refused: the deploy's namespace comes from the command.
#[test]
fn a_document_that_names_another_namespace_is_refused() {
    let h = Harness::new(&Fake::default(), "", "");
    std::fs::write(
        h.root().join("deploy/k8s/app.yaml"),
        APP.replace(
            "  name: web\nspec:",
            "  name: web\n  namespace: other\nspec:",
        ),
    )
    .unwrap();
    let p = h.plan("staging");
    let cp = h
        .with(|t| {
            plan(
                t,
                &p,
                h.root(),
                &h.target("staging"),
                &h.manifests(),
                25,
                "15m",
            )
        })
        .unwrap();
    assert_eq!(cp.refusals.len(), 1, "{cp:?}");
    assert_eq!(cp.refusals[0].code, "other-namespace");
    assert!(
        cp.refusals[0].why.contains("namespace other"),
        "{:?}",
        cp.refusals[0]
    );
}

/// A share or a period that is not offered is an error, not a silent default.
#[test]
fn a_share_or_a_period_that_is_not_offered_is_refused() {
    let h = Harness::new(&Fake::default(), "", "");
    let p = h.plan("staging");
    let (root, target, m) = (h.root(), h.target("staging"), h.manifests());
    assert!(h
        .with(|t| plan(t, &p, root, &target, &m, 90, "15m"))
        .unwrap_err()
        .contains("one of 10, 25, 50 percent"));
    for bad in ["", "15", "m", "0m", "15d", "abc"] {
        assert!(
            h.with(|t| plan(t, &p, root, &target, &m, 25, bad)).is_err(),
            "{bad:?} is not a period"
        );
    }
    assert!(good_period("30s") && good_period("15m") && good_period("2h"));
    // two stable pods are the fewest a canary can live beside: one canary pod is a third of the traffic
    let h2 = Harness::new(
        &Fake {
            stable: Some(2),
            ..Default::default()
        },
        "",
        "",
    );
    let cp = h2
        .with(|t| {
            plan(
                t,
                &h2.plan("staging"),
                h2.root(),
                &h2.target("staging"),
                &h2.manifests(),
                10,
                "15m",
            )
        })
        .unwrap();
    assert_eq!(cp.refusals, vec![]);
    assert!(
        (cp.workloads[0].share - 1.0 / 3.0).abs() < 1e-9,
        "{:?}",
        cp.workloads[0]
    );
}

/// The cluster is the truth: a canary is found by its label, with its pods, even with no plan in memory.
#[test]
fn the_canary_is_found_in_the_cluster_with_its_pods() {
    let f = Fake {
        canaries: &[("web-dxt-canary", 2)],
        pods: &[
            ("web-dxt-canary", true, 0, ""),
            ("web-dxt-canary", true, 0, ""),
        ],
        ..Default::default()
    };
    let h = Harness::new(&f, "", "");
    let ver = h.plan("staging").version;
    let fs = h
        .with(|t| found(t, h.root(), &h.target("staging"), &ver))
        .unwrap();
    assert_eq!(fs.len(), 1);
    assert_eq!(
        (
            fs[0].canary.as_str(),
            fs[0].deployment.as_str(),
            fs[0].desired,
            fs[0].ready,
            fs[0].restarts
        ),
        ("web-dxt-canary", "web", 2, 2, 0)
    );
    // it asked for exactly this version's label
    assert!(
        h.cluster
            .calls()
            .contains(&format!("-l {LABEL}={}", &ver[..12])),
        "{}",
        h.cluster.calls()
    );
}

/// The verdict comes from the pods and from the project's metrics; with no metrics source it is
/// «unknown», which holds the promote in production and not in staging.
#[test]
fn the_pods_and_the_metrics_give_the_verdict_and_what_it_holds() {
    let healthy = Fake {
        canaries: &[("web-dxt-canary", 1)],
        pods: &[("web-dxt-canary", true, 0, "")],
        ..Default::default()
    };
    let h = Harness::new(&healthy, "", "");
    let ver = h.plan("staging").version;
    let a = h.with(|t| {
        analyse(
            t,
            h.root(),
            &h.target("staging"),
            &ver,
            "15m",
            &["web".into()],
        )
    });
    assert_eq!(a.verdict, "unknown", "{a:?}");
    let pods = a.points.iter().find(|p| p.id == "pods").unwrap();
    assert_eq!(pods.status, Status::Ok, "{pods:?}");
    let errors = a.points.iter().find(|p| p.id == "errors").unwrap();
    assert_eq!(errors.status, Status::NotConnected);
    assert!(
        errors.summary.contains("no metrics source connected"),
        "{errors:?}"
    );
    // staging: «not connected» does not hold the promote; production: it does, and a reason opens it
    assert_eq!(a.blockers, Vec::<String>::new());
    assert!(may_promote(&a, &[]).is_ok());
    let ap = h.with(|t| {
        analyse(
            t,
            h.root(),
            &h.target("production"),
            &ver,
            "15m",
            &["web".into()],
        )
    });
    assert_eq!(
        (ap.verdict.as_str(), ap.blockers.clone()),
        ("unknown", vec!["errors".to_string()])
    );
    assert!(may_promote(&ap, &[]).unwrap_err().contains("unknown"));
    assert!(may_promote(&ap, &[("errors".into(), "no metrics yet".into())]).is_ok());
    assert!(may_promote(&ap, &[("errors".into(), "x".into())])
        .unwrap_err()
        .contains("needs a reason"));

    // a pod that is not ready, or one that restarted: degraded, and it holds the promote in both
    let bad = Fake {
        canaries: &[("web-dxt-canary", 2)],
        pods: &[
            ("web-dxt-canary", true, 3, ""),
            ("web-dxt-canary", false, 0, "CrashLoopBackOff"),
        ],
        ..Default::default()
    };
    let h2 = Harness::new(&bad, "", "");
    let ver2 = h2.plan("staging").version;
    let d = h2.with(|t| {
        analyse(
            t,
            h2.root(),
            &h2.target("staging"),
            &ver2,
            "15m",
            &["web".into()],
        )
    });
    assert_eq!(d.verdict, "degraded", "{d:?}");
    let pods = d.points.iter().find(|p| p.id == "pods").unwrap();
    assert_eq!(pods.status, Status::Failed);
    assert!(pods.summary.contains("1/2 ready, 3 restart(s)"), "{pods:?}");
    assert!(pods.detail.contains("CrashLoopBackOff"), "{pods:?}");
    assert!(d.blockers.contains(&"pods".to_string()));
    assert!(may_promote(&d, &[]).unwrap_err().contains("degraded"));
    // staging: a failed point may be waived with a reason (audited by the caller)
    assert!(may_promote(&d, &[("pods".into(), "a known flake".into())]).is_ok());
    let dp = h2.with(|t| {
        analyse(
            t,
            h2.root(),
            &h2.target("production"),
            &ver2,
            "15m",
            &["web".into()],
        )
    });
    assert!(dp.blockers.contains(&"pods".to_string()));
    assert!(!dp.waivable.contains(&"pods".to_string()));
    assert!(
        may_promote(&dp, &[("pods".into(), "ship it anyway".into())])
            .unwrap_err()
            .contains("cannot be waived in production")
    );

    // and with no canary at all there is nothing to promote
    let none = Harness::new(&Fake::default(), "", "");
    let a0 = none.with(|t| {
        analyse(
            t,
            none.root(),
            &none.target("staging"),
            &ver,
            "15m",
            &["web".into()],
        )
    });
    assert_eq!(a0.verdict, "none");
    assert!(a0.notes.contains("no canary of"), "{a0:?}");
    assert!(may_promote(&a0, &[])
        .unwrap_err()
        .contains("there is no canary"));
}

/// With `canaryErrors`/`canaryTotal` declared, the analysis reads the NEW VERSION alone; without them it
/// reads the service as a whole and says so, instead of pretending the number is the canary's.
#[test]
fn the_errors_point_reads_the_canary_alone_only_when_the_project_declares_it() {
    let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
    let s2 = seen.clone();
    let url = fake(move |path, q, _| {
        if path.ends_with("buildinfo") {
            return (
                200,
                "{\"status\":\"success\",\"data\":{\"version\":\"3.16.0\"}}".into(),
            );
        }
        s2.lock().unwrap().push(q.to_string());
        let n = if q.contains("canary") { "9" } else { "1" };
        (
            200,
            format!("{{\"status\":\"success\",\"data\":{{\"resultType\":\"vector\",\"result\":[{{\"metric\":{{}},\"value\":[1,\"{n}\"]}}]}}}}"),
        )
    });
    let metrics =
        format!("{{\"prometheus\":{{\"url\":\"{url}\",\"auth\":{{\"kind\":\"none\"}}}}}}");
    let slo = "{\"services\":[{\"name\":\"web\",\"objective\":99,\"window\":\"30d\",\
        \"errors\":\"sum(rate(err[$window]))\",\"total\":\"sum(rate(all[$window]))\",\
        \"canaryErrors\":\"sum(rate(err{canary=\\\"1\\\"}[$window]))\",\
        \"canaryTotal\":\"sum(rate(all{canary=\\\"1\\\"}[$window]))\"}]}";
    let f = Fake {
        canaries: &[("web-dxt-canary", 1)],
        pods: &[("web-dxt-canary", true, 0, "")],
        ..Default::default()
    };
    let h = Harness::new(&f, &metrics, slo);
    let ver = h.plan("staging").version;
    let a = h.with(|t| {
        analyse(
            t,
            h.root(),
            &h.target("staging"),
            &ver,
            "15m",
            &["web".into()],
        )
    });
    let e = a.points.iter().find(|p| p.id == "errors").unwrap();
    // 9 errors of 9 requests is far over the 1% the objective allows: the canary is bad
    assert_eq!(e.status, Status::Failed, "{e:?}");
    assert_eq!(a.verdict, "degraded");
    assert!(e.summary.contains("(the canary)"), "{e:?}");
    let qs = seen.lock().unwrap().clone();
    assert!(qs.iter().all(|q| q.contains("canary=")), "{qs:?}");
    // the period it was asked for, not the SLO's own
    assert!(qs.iter().all(|q| q.contains("[15m]")), "{qs:?}");

    // the same project without the canary queries: the number is both versions, and it says so
    let slo2 = "{\"services\":[{\"name\":\"web\",\"objective\":99,\"window\":\"30d\",\
        \"errors\":\"sum(rate(err[$window]))\",\"total\":\"sum(rate(all[$window]))\"}]}";
    let h2 = Harness::new(&f, &metrics, slo2);
    let ver2 = h2.plan("staging").version;
    let a2 = h2.with(|t| {
        analyse(
            t,
            h2.root(),
            &h2.target("staging"),
            &ver2,
            "15m",
            &["web".into()],
        )
    });
    let e2 = a2.points.iter().find(|p| p.id == "errors").unwrap();
    assert!(e2.summary.contains("(the service as a whole)"), "{e2:?}");
    assert!(
        e2.summary.contains("declare canaryErrors and canaryTotal"),
        "{e2:?}"
    );
}

/// Aborting is the safe direction: it deletes the canary by its label and touches nothing else. The
/// command it runs is the one the human approved.
#[test]
fn aborting_deletes_only_the_canary() {
    let f = Fake {
        canaries: &[("web-dxt-canary", 1)],
        pods: &[("web-dxt-canary", true, 0, "")],
        ..Default::default()
    };
    let h = Harness::new(&f, "", "");
    let ver = h.plan("staging").version;
    let target = h.target("staging");
    assert_eq!(
        remove_commands(&target, &ver),
        vec![format!(
            "kubectl --context kind-dev -n shop delete deploy -l {LABEL}={} --wait=true",
            &ver[..12]
        )]
    );
    let mut lines = vec![];
    let gone = h
        .with(|t| {
            remove(t, h.root(), &target, &ver, &mut |l| {
                lines.push(l.to_string())
            })
        })
        .unwrap();
    assert_eq!(gone, vec!["web-dxt-canary".to_string()]);
    assert!(
        lines.iter().any(|l| l.contains("delete deploy -l")),
        "{lines:?}"
    );
    let calls = h.cluster.calls();
    assert!(!calls.contains("apply"), "{calls}");
    // nothing to delete is not an error (an abort after an abort)
    let empty = Harness::new(&Fake::default(), "", "");
    assert_eq!(
        empty
            .with(|t| remove(t, empty.root(), &target, &ver, &mut |_| {}))
            .unwrap(),
        Vec::<String>::new()
    );
    // a delete the cluster refuses is an error, never a silent success
    let hf = Harness::new(
        &Fake {
            canaries: &[("web-dxt-canary", 1)],
            delete_fails: true,
            ..Default::default()
        },
        "",
        "",
    );
    let e = hf
        .with(|t| remove(t, hf.root(), &target, &ver, &mut |_| {}))
        .unwrap_err();
    assert!(e.contains("was not deleted"), "{e}");
}

/// A cluster that does not answer plans no canary — and says so instead of planning an empty one.
#[test]
fn a_cluster_that_does_not_answer_plans_no_canary() {
    let h = Harness::new(&Fake::default(), "", "");
    write_exec(&h.cluster.bin.join("kubectl"), "#!/bin/sh\nexit 1\n");
    let p = h.plan("staging");
    let cp = h
        .with(|t| {
            plan(
                t,
                &p,
                h.root(),
                &h.target("staging"),
                &h.manifests(),
                25,
                "15m",
            )
        })
        .unwrap();
    assert!(cp.workloads.is_empty());
    assert!(
        cp.blocked
            .as_deref()
            .is_some_and(|b| b.contains("the cluster did not answer")),
        "{cp:?}"
    );
}

/// NOTAS-r23 point 4: with `kubeCreds` declared, the canary's own calls — planning it, applying it and
/// aborting it — run with the credentials Vault issues, while what the human reads stays their command.
#[test]
fn the_canary_runs_with_the_credentials_of_the_environment() {
    /// Declares the credentials in the project and gives the target a Vault that issues them.
    fn with_creds(h: &Harness) -> (Target, std::sync::Arc<std::sync::Mutex<Vec<String>>>) {
        std::fs::write(
            h.root().join(".dxtutor/deploy.json"),
            r#"{"environments":{"staging":{"kubeCreds":{"mount":"kubernetes","role":"shop-deployer"}}}}"#,
        )
        .unwrap();
        let (vt, seen) = crate::deploy::tests::fake_vault(|method, path| match (method, path) {
            ("GET", "/v1/kubernetes/creds/shop-deployer") => (
                200,
                r#"{"lease_id":"l-canary","lease_duration":900,
                    "data":{"service_account_token":"VAULT-ISSUED-TOKEN"}}"#
                    .into(),
            ),
            _ => (204, "{}".into()),
        });
        h.store.set(&vt.account(), "hvs.ana").unwrap();
        (
            Target {
                vault: Some(vt),
                ..h.target("staging")
            },
            seen,
        )
    }
    /// Every call that touched the cluster carried the issued credential, never the human's.
    fn with_the_credential(calls: &str, how_many: usize) {
        let touching: Vec<&str> = calls
            .lines()
            .filter(|l| {
                l.contains("apply -f -")
                    || l.contains("delete deploy -l")
                    || l.contains("rollout status")
            })
            .collect();
        assert_eq!(touching.len(), how_many, "{calls}");
        for c in touching {
            assert!(
                c.contains("--kubeconfig") && c.contains("dxtutor-kubeconfig"),
                "a canary command ran as the human: {c}"
            );
        }
    }

    // planning and starting a canary
    let h = Harness::new(&Fake::default(), "", "");
    let (target, seen) = with_creds(&h);
    let p = h.plan("staging");
    let cp = h
        .with(|t| plan(t, &p, h.root(), &target, APP, 25, "15m"))
        .unwrap();
    assert!(cp.blocked.is_none(), "{:?}", cp.blocked);
    // the plan the human approves names their own cluster flags, not a temporary file
    assert!(
        cp.commands
            .iter()
            .all(|c| !c.contains("dxtutor-kubeconfig")),
        "{:?}",
        cp.commands
    );
    let mut lines = vec![];
    h.with(|t| {
        start(t, &cp, h.root(), &target, &mut |l| {
            lines.push(l.to_string())
        })
    })
    .unwrap();
    assert!(
        lines.iter().all(|l| !l.contains("dxtutor-kubeconfig")),
        "{lines:?}"
    );
    with_the_credential(&h.cluster.calls(), 2);
    let seen = seen.lock().unwrap();
    assert_eq!(seen.iter().filter(|r| r.contains("/creds/")).count(), 2);
    // one lease per operation, each revoked when it ends
    assert_eq!(
        seen.iter()
            .filter(|r| *r == "PUT /v1/sys/leases/revoke")
            .count(),
        2,
        "{seen:?}"
    );

    // aborting one
    let a = Harness::new(
        &Fake {
            canaries: &[("web-dxt-canary", 1)],
            pods: &[("web-dxt-canary", true, 0, "")],
            ..Default::default()
        },
        "",
        "",
    );
    let (target, aseen) = with_creds(&a);
    let gone = a
        .with(|t| remove(t, a.root(), &target, &p.version, &mut |_| {}))
        .unwrap();
    assert_eq!(gone, vec!["web-dxt-canary".to_string()]);
    with_the_credential(&a.cluster.calls(), 1);
    assert_eq!(
        aseen
            .lock()
            .unwrap()
            .iter()
            .filter(|r| *r == "PUT /v1/sys/leases/revoke")
            .count(),
        1
    );
    // (`held_leases` is the process's: only this lease is asserted, other tests run beside it)
    assert!(!crate::vault::held_leases().contains(&"l-canary".to_string()));
}
