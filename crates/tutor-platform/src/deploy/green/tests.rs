//! The blue-green rules against a fake cluster that KEEPS state: the Services' selectors and the green
//! Deployment change with the commands, so the order (never an instant without a version serving) is proved.
use std::path::{Path, PathBuf};
use std::process::Command;

use super::*;
use crate::keychain::MemStore;
use tutor_testkit::write_exec;

fn app(name: &str, label: &str, extra: &str) -> String {
    format!(
        "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {name}\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: {label}\n  template:\n    metadata:\n      labels:\n        app: {label}\n        tier: front\n    spec:\n      containers:\n        - name: {name}\n          image: shop/{name}:1.1\n{extra}"
    )
}
const SVC: &str = "apiVersion: v1\nkind: Service\nmetadata:\n  name: web\nspec:\n  selector:\n    app: web\n  ports:\n    - port: 80\n";
const CFG: &str =
    "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: web-cfg\ndata:\n  mode: prod\n";

struct Fake {
    dir: tempfile::TempDir,
    store: MemStore,
}

impl Fake {
    /// `web` with 3 pods behind the Service `web` (`app: web`); no network policy.
    fn new() -> Fake {
        let dir = tempfile::tempdir().unwrap();
        let d = dir.path();
        for x in ["bin", "sel"] {
            std::fs::create_dir_all(d.join(x)).unwrap();
        }
        let script = r#"#!/bin/sh
D=@DIR@
echo "$*" >> $D/calls.log
case "$*" in
  *"get svc -o json"*)
    printf '{"items":['; c=''
    for f in $D/sel/*; do printf '%s{"metadata":{"name":"%s"},"spec":{"selector":%s}}' "$c" "$(basename $f)" "$(cat $f)"; c=','; done
    printf ']}' ;;
  *"get deploy,sts,ds"*) [ -f $D/down ] && { echo 'connection refused' >&2; exit 1; }; cat $D/live.json ;;
  *"get networkpolicy"*) [ -f $D/no-policies ] && { echo 'forbidden' >&2; exit 1; }; cat $D/policies.json ;;
  *"get deploy -l"*) cat $D/green.json 2>/dev/null || printf '{"items":[]}' ;;
  *"get pods -l"*) cat $D/pods.json ;;
  *"apply -f -"*) echo "--- applied with $(cat $D/sel/web)" >> $D/applied.txt; cat >> $D/applied.txt; echo configured ;;
  *"rollout status"*) for x in $(cat $D/not-ready 2>/dev/null); do case "$*" in *"deploy/$x "*) echo 'timed out' >&2; exit 1 ;; esac; done; echo 'successfully rolled out' ;;
  *"patch svc "*)
    s=$(echo "$*" | sed 's/.*patch svc \([^ ]*\) .*/\1/')
    [ -f $D/fail-$s ] && { echo 'Error from server: forbidden' >&2; exit 1; }
    from=$(echo "$*" | sed 's/.*"op":"test","path":"[^"]*","value":"\([^"]*\)".*/\1/')
    to=$(echo "$*" | sed 's/.*"op":"replace","path":"[^"]*","value":"\([^"]*\)".*/\1/')
    grep -q "\"$from\"" $D/sel/$s || { echo 'the server rejected our request: testing value failed' >&2; exit 1; }
    sed -i "s/\"$from\"/\"$to\"/" $D/sel/$s; echo "service/$s patched" ;;
  *"delete deploy"*) rm -f $D/green.json; echo deleted ;;
esac
"#
        .replace("@DIR@", &d.display().to_string());
        write_exec(&d.join("bin/kubectl"), &script);
        let f = Fake {
            dir,
            store: MemStore::default(),
        };
        f.set("sel/web", r#"{"app":"web"}"#);
        f.set("policies.json", r#"{"items":[]}"#);
        f.set("pods.json", r#"{"items":[]}"#);
        f.live(&[("Deployment", "web", 3, r#"{"app":"web","tier":"front"}"#)]);
        f
    }
    fn path(&self) -> &Path {
        self.dir.path()
    }
    fn set(&self, f: &str, text: &str) {
        std::fs::write(self.path().join(f), text).unwrap();
    }
    fn get(&self, f: &str) -> String {
        std::fs::read_to_string(self.path().join(f)).unwrap_or_default()
    }
    fn live(&self, xs: &[(&str, &str, u32, &str)]) {
        let items = xs
            .iter()
            .map(|(k, n, r, l)| format!(r#"{{"kind":"{k}","metadata":{{"name":"{n}"}},"spec":{{"replicas":{r},"template":{{"metadata":{{"labels":{l}}}}}}}}}"#))
            .collect::<Vec<_>>()
            .join(",");
        self.set("live.json", &format!(r#"{{"items":[{items}]}}"#));
    }
    fn with<R>(&self, f: impl FnOnce(&Tools) -> R) -> R {
        let bin: PathBuf = self.path().join("bin");
        let cmd = move |p: &str| {
            let fake = bin.join(p);
            Command::new(if fake.exists() { fake } else { p.into() })
        };
        let has = |p: &str| p == "kubectl";
        f(&Tools {
            cmd: &cmd,
            has: &has,
            store: &self.store,
        })
    }
    fn target(&self) -> Target {
        Target {
            env: "staging".into(),
            context: "kind-dev".into(),
            namespace: "shop".into(),
            ..Default::default()
        }
    }
    fn plan_of(&self, manifests: &str) -> GreenPlan {
        self.with(|t| plan(t, &deploy_plan(), self.path(), &self.target(), manifests))
            .unwrap()
    }
    /// Starts the green side and gives the cluster what it applied, with `ready` pods ready.
    fn started(&self, manifests: &str, ready: usize) -> GreenPlan {
        let gp = self.plan_of(manifests);
        self.with(|t| start(t, &gp, self.path(), &self.target(), &mut |_| {}))
            .unwrap();
        let docs: Vec<String> = gp
            .workloads
            .iter()
            .map(|w| {
                let v: Json = serde_norway::from_str(&w.doc).unwrap();
                v.to_string()
            })
            .collect();
        self.set(
            "green.json",
            &format!(r#"{{"items":[{}]}}"#, docs.join(",")),
        );
        let pods: Vec<String> = gp
            .workloads
            .iter()
            .flat_map(|w| (0..w.replicas as usize).map(move |i| (w.green.clone(), i < ready)))
            .map(|(g, ok)| format!(r#"{{"metadata":{{"ownerReferences":[{{"name":"{g}-7f9"}}]}},"status":{{"conditions":[{{"type":"Ready","status":"{}"}}],"containerStatuses":[{{"restartCount":0,"state":{{}}}}]}}}}"#, if ok { "True" } else { "False" }))
            .collect();
        self.set("pods.json", &format!(r#"{{"items":[{}]}}"#, pods.join(",")));
        gp
    }
    fn state(&self) -> State {
        self.with(|t| read(t, self.path(), &self.target(), "15m", &["web".into()]))
            .unwrap()
    }
    fn switch(&self) -> Result<(), String> {
        self.with(|t| switch(t, self.path(), &self.target(), VER, &mut |_| {}))
    }
    fn settle(&self, m: &str) -> Result<(), String> {
        self.with(|t| {
            settle(
                t,
                &deploy_plan(),
                self.path(),
                &self.target(),
                m,
                &mut |_| {},
            )
        })
    }
    fn back(&self) -> Result<Vec<String>, String> {
        self.with(|t| back(t, self.path(), &self.target(), &mut |_| {}))
    }
    fn discard(&self) -> Result<Vec<String>, String> {
        self.with(|t| discard(t, self.path(), &self.target(), &mut |_| {}))
    }
}

const VER: &str = "abcdef0123456789";
fn deploy_plan() -> DeployPlan {
    DeployPlan {
        id: "p1".into(),
        env: "staging".into(),
        context: "kind-dev".into(),
        namespace: "shop".into(),
        version: VER.into(),
        deployments: vec!["web".into()],
        ..Default::default()
    }
}
fn all() -> String {
    [app("web", "web", "").as_str(), SVC, CFG].join("---\n")
}
fn code(gp: &GreenPlan) -> Vec<&str> {
    gp.refusals.iter().map(|r| r.code.as_str()).collect()
}

#[test]
fn the_green_side_has_the_blue_ones_pods_and_no_service_reaches_it() {
    let f = Fake::new();
    let gp = f.plan_of(&all());
    assert_eq!((gp.blocked.as_deref(), code(&gp)), (None, vec![]));
    let w = &gp.workloads[0];
    // three pods: what the cluster has, not the two the manifest says
    assert_eq!((w.green.as_str(), w.replicas), ("web-dxt-green", 3));
    assert_eq!(gp.not_included, ["Service/web", "ConfigMap/web-cfg"]);
    let v: Json = serde_norway::from_str(&w.doc).unwrap();
    let pods = &v["spec"]["template"]["metadata"]["labels"];
    assert_eq!(pods["app"], "web-dxt-green");
    assert_eq!(pods["tier"], "front");
    assert_eq!(pods[LABEL], "abcdef012345");
    assert_eq!(v["spec"]["selector"]["matchLabels"]["app"], "web-dxt-green");
    assert!(v["metadata"].get("namespace").is_none());
    assert!(gp.commands[0]
        .starts_with("kubectl --context kind-dev -n shop apply -f -   # web-dxt-green · 3 pod(s)"));
    // the plan only read
    assert!(!f.get("calls.log").contains("apply"));

    f.started(&all(), 3);
    // what it applied is the green Deployment and nothing else, and the traffic did not move
    let applied = f.get("applied.txt");
    assert!(applied.contains("web-dxt-green") && !applied.contains("kind: Service"));
    assert_eq!(f.get("sel/web"), r#"{"app":"web"}"#);
    let st = f.state();
    assert_eq!((st.phase.as_str(), st.ready), ("waiting", true));
    assert_eq!((st.switch_commands.len(), st.back_commands.len()), (1, 0));
    assert_eq!(st.points.len(), 1, "no error rate before it serves");
}

#[test]
fn the_switch_moves_all_the_traffic_and_back_returns_it() {
    let f = Fake::new();
    f.started(&all(), 3);
    f.switch().unwrap();
    assert_eq!(f.get("sel/web"), r#"{"app":"web-dxt-green"}"#);
    let st = f.state();
    assert_eq!(st.phase, "live");
    assert_eq!(st.points[1].id, "errors");
    assert_eq!((st.switch_commands.len(), st.back_commands.len()), (0, 1));
    // the finish says its order: the manifests, the blue side, the Service
    let f3: Vec<&str> = st
        .finish_commands
        .iter()
        .map(|c| {
            ["apply", "rollout status", "patch svc"]
                .into_iter()
                .find(|w| c.contains(w))
                .unwrap()
        })
        .collect();
    assert_eq!(f3, ["apply", "rollout status", "patch svc"]);
    // the command shown is the one that ran
    let ran = f.get("calls.log");
    let ran = ran.lines().find(|l| l.contains("patch svc")).unwrap();
    assert_eq!(
        ran,
        r#"--context kind-dev -n shop patch svc web --type=json -p [{"op":"test","path":"/spec/selector/app","value":"web"},{"op":"replace","path":"/spec/selector/app","value":"web-dxt-green"}]"#
    );
    assert_eq!(f.back().unwrap(), ["web"]);
    assert_eq!(f.get("sel/web"), r#"{"app":"web"}"#);
    // nothing left to move: it is not an error
    assert_eq!(f.back().unwrap(), Vec::<String>::new());
}

#[test]
fn the_traffic_never_goes_to_pods_that_are_not_ready_nor_to_another_version() {
    let f = Fake::new();
    assert!(f.switch().unwrap_err().contains("there is no green side"));
    f.started(&all(), 2);
    assert!(f.switch().unwrap_err().contains("2 of 3 pod(s) ready"));
    f.started(&all(), 3);
    let e = f
        .with(|t| switch(t, f.path(), &f.target(), "ffff00001111", &mut |_| {}))
        .unwrap_err();
    assert!(e.contains("is on abcdef012345, not on ffff00001111"), "{e}");
    // a Service somebody changed meanwhile is left as it is
    f.set("sel/web", r#"{"app":"other"}"#);
    assert!(f.switch().unwrap_err().contains("somebody changed it"));
    assert!(!f.get("calls.log").contains("patch"));
}

#[test]
fn a_switch_that_fails_half_way_goes_back() {
    let f = Fake::new();
    f.set("sel/admin", r#"{"app":"web"}"#);
    f.started(&all(), 3);
    f.set("fail-web", "");
    let e = f.switch().unwrap_err();
    assert!(
        e.contains(
            "the Service web was not changed: the traffic is on the version that was serving"
        ),
        "{e}"
    );
    assert_eq!(f.get("sel/admin"), r#"{"app":"web"}"#);
    assert_eq!(f.state().phase, "waiting");
}

/// The way back returns every Service it can: one that was deleted, changed or refused never holds the others.
#[test]
fn the_way_back_moves_what_it_can_and_says_what_stayed() {
    let f = Fake::new();
    for s in ["sel/admin", "sel/old"] {
        f.set(s, r#"{"app":"web"}"#);
    }
    f.started(&all(), 3);
    f.switch().unwrap();
    std::fs::remove_file(f.path().join("sel/old")).unwrap();
    f.set("fail-admin", "");
    let e = f.back().unwrap_err();
    assert!(e.starts_with("web went back, but"), "{e}");
    assert!(
        e.contains("Service old") && e.contains("Service admin was not changed"),
        "{e}"
    );
    assert_eq!(f.get("sel/web"), r#"{"app":"web"}"#);
    // admin still sends green its traffic: it stays
    assert!(f.discard().unwrap_err().contains("is serving"));
}

#[test]
fn the_green_side_is_never_deleted_while_it_serves() {
    let f = Fake::new();
    assert_eq!(f.discard().unwrap(), Vec::<String>::new());
    f.started(&all(), 3);
    f.switch().unwrap();
    assert!(f.discard().unwrap_err().contains("is serving"));
    assert!(!f.get("calls.log").contains("delete"));
    // even when the annotation that says how it moves is gone: the Services themselves are read
    let g = f.get("green.json").replace("dxtutor.io/green-switch", "x");
    f.set("green.json", &g);
    assert!(f.discard().unwrap_err().contains("is serving"));
    f.set(
        "green.json",
        &g.replace("\"x\"", "\"dxtutor.io/green-switch\""),
    );
    f.back().unwrap();
    assert_eq!(f.discard().unwrap(), ["web-dxt-green"]);
    assert!(f
        .get("calls.log")
        .contains("delete deploy web-dxt-green --wait=true"));
    assert_eq!(f.state().phase, "none");
}

/// The order of the finish: the manifests go out with the traffic on green and without the moved Service, the
/// blue side is waited for, and only then the Service returns.
#[test]
fn the_finish_updates_blue_with_the_traffic_on_green() {
    let f = Fake::new();
    f.started(&all(), 3);
    assert!(f
        .settle(&all())
        .unwrap_err()
        .contains("send it there first"));
    f.switch().unwrap();
    f.set("applied.txt", "");
    f.set("calls.log", "");
    // the blue side does not get ready: everything stays on green
    f.set("not-ready", "web");
    let e = f.settle(&all()).unwrap_err();
    assert!(e.contains("the traffic is still on green"), "{e}");
    assert_eq!(f.state().phase, "live");
    f.set("not-ready", "");
    f.set("applied.txt", "");
    f.set("calls.log", "");
    f.settle(&all()).unwrap();
    let applied = f.get("applied.txt");
    assert!(
        applied.starts_with(r#"--- applied with {"app":"web-dxt-green"}"#),
        "{applied}"
    );
    assert!(applied.contains("name: web\n") && applied.contains("web-cfg"));
    assert!(!applied.contains("kind: Service"), "{applied}");
    let writes: Vec<String> = f
        .get("calls.log")
        .lines()
        .filter(|l| !l.contains(" get "))
        .map(|l| {
            l.split_whitespace()
                .skip(4)
                .take(3)
                .collect::<Vec<_>>()
                .join(" ")
        })
        .collect();
    assert_eq!(
        writes,
        ["apply -f -", "rollout status deploy/web", "patch svc web"]
    );
    assert_eq!(f.get("sel/web"), r#"{"app":"web"}"#);
    // and now it can go
    assert_eq!(f.discard().unwrap(), ["web-dxt-green"]);
}

#[test]
fn what_cannot_have_a_green_side_is_refused_with_the_reason() {
    let f = Fake::new();
    let one = |m: &str| {
        let gp = f.plan_of(m);
        assert!(gp.blocked.is_some() && gp.workloads.is_empty(), "{gp:?}");
        gp.refusals[0].code.clone()
    };
    // the deploy goes to another namespace, and a persistent volume
    let web = app("web", "web", "");
    assert_eq!(
        one(&web.replacen("  name: web\n", "  name: web\n  namespace: other\n", 1)),
        "other-namespace"
    );
    let vol = "      volumes:\n        - name: d\n          persistentVolumeClaim:\n            claimName: d\n";
    assert_eq!(one(&app("web", "web", vol)), "shared-volume");
    // a selector that uses an expression on the label
    let expr = web.replacen(
        "    matchLabels:\n      app: web\n",
        "    matchExpressions:\n      - {key: app, operator: In, values: [web]}\n",
        1,
    );
    assert_eq!(one(&expr), "bad-manifest");
    // a network policy that picks these pods by the label, or that cannot be read
    f.set("policies.json", r#"{"items":[{"spec":{"podSelector":{},"ingress":[{"from":[{"podSelector":{"matchLabels":{"app":"web"}}}]}]}}]}"#);
    assert_eq!(one(&web), "network-policy");
    f.set(
        "policies.json",
        r#"{"items":[{"spec":{"podSelector":{"matchLabels":{"app":"db"}}}}]}"#,
    );
    assert_eq!(f.plan_of(&web).blocked, None);
    f.set("no-policies", "");
    assert_eq!(one(&web), "network-policy");
    std::fs::remove_file(f.path().join("no-policies")).unwrap();
    // two Services with no label in common; none at all
    f.set("sel/all", r#"{"tier":"front"}"#);
    assert_eq!(one(&web), "no-label");
    f.set("sel/all", r#"{"tier":"front","app":"web"}"#);
    assert_eq!(f.plan_of(&web).workloads[0].switch.services, ["all", "web"]);
    std::fs::remove_file(f.path().join("sel/all")).unwrap();
    f.set("sel/web", r#"{"app":"api"}"#);
    assert_eq!(one(&web), "no-service");
    f.set("sel/web", r#"{"app":"web"}"#);
    // another workload behind the same Service would lose its traffic
    let l = r#"{"app":"web","tier":"front"}"#;
    f.live(&[("Deployment", "web", 3, l), ("StatefulSet", "legacy", 1, l)]);
    assert_eq!(one(&web), "other-workload");
    // …unless it moves too
    f.live(&[("Deployment", "web", 3, l), ("Deployment", "web-b", 1, l)]);
    let both = [web.clone(), app("web-b", "web", "")].join("---\n");
    assert_eq!(f.plan_of(&both).workloads.len(), 2);
    // names taken, a canary running, nothing serving, no cluster
    f.live(&[
        ("Deployment", "web", 3, l),
        ("Deployment", "web-dxt-green", 3, "{}"),
    ]);
    assert_eq!(one(&web), "name-taken");
    f.live(&[
        ("Deployment", "web", 3, l),
        ("Deployment", "web-dxt-canary", 1, l),
    ]);
    assert_eq!(one(&web), "canary-running");
    f.live(&[]);
    assert_eq!(one(&web), "no-stable");
    f.set("down", "");
    assert!(f.plan_of(&web).blocked.unwrap().contains("did not answer"));
}

/// The annotation comes from the cluster: what is not a name never reaches a command.
#[test]
fn a_switch_annotation_that_is_not_names_is_ignored() {
    let d = |v: &str| serde_json::json!({"metadata": {"annotations": {ANN_SWITCH: v}}});
    let sw = |k: &str, s: &str| {
        serde_json::json!({"key": k, "blue": "web", "green": "web-dxt-green", "services": [s]})
            .to_string()
    };
    assert!(switch_of(&d(&sw("app.kubernetes.io/name", "web"))).is_some());
    for bad in [
        sw("app", "--all"),
        sw("app", "a;b"),
        sw("a'b", "web"),
        "{}".into(),
        "x".into(),
    ] {
        assert_eq!(switch_of(&d(&bad)), None, "{bad}");
    }
    let s = switch_of(&d(&sw("app.kubernetes.io/name", "web"))).unwrap();
    assert!(patch(&s, true).contains("/spec/selector/app.kubernetes.io~1name"));
}
