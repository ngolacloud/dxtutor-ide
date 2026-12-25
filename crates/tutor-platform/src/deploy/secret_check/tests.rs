use super::*;
use crate::keychain::MemStore;
use tutor_testkit::write_exec;

const APP: &str = "apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  template:
    spec:
      containers:
        - name: web
          image: shop/web:1.0
          envFrom:
            - secretRef:
                name: shop-env
          env:
            - name: TOKEN
              valueFrom:
                secretKeyRef:
                  key: TOKEN
                  name: shop-env
            - name: EXTRA
              valueFrom:
                secretKeyRef:
                  name: shop-env
                  key: EXTRA
                  optional: true
";

fn answer(ok: bool, key: Value) -> String {
    serde_json::json!({"protocol": 1, "ok": ok, "secrets": [{"secret": "shop-env", "exists": true, "ok": ok, "keys": [key]}]})
        .to_string()
}

fn key(name: &str, non_empty: bool, host: &str) -> Value {
    serde_json::json!({"key": name, "exists": true, "readable": true, "nonEmpty": non_empty, "host": host, "ok": true})
}

#[test]
fn the_keys_the_workloads_name_in_any_order_but_the_optional_ones() {
    assert_eq!(key_refs(APP), ["shop-env/TOKEN"]);
    assert!(dns_name("shop-env") && dns_name("a.b"));
    for bad in ["", "-a", "A", "{{ .Values.secret }}", "a\"b", "a/b"] {
        assert!(!dns_name(bad), "{bad}");
    }
}

#[test]
fn the_report_is_green_only_when_it_says_so_and_nothing_in_it_contradicts() {
    let g = read(&answer(true, key("DB_URL", true, "resolves"))).unwrap();
    assert_eq!(g.status, Status::Ok);
    assert!(
        g.summary.contains("1 host(s) that resolve"),
        "{}",
        g.summary
    );
    let g = read(&answer(true, key("X", true, "not_checked"))).unwrap();
    assert!(g.detail.contains("not checked"), "{}", g.detail);
    for (k, why) in [
        (key("X", false, "none"), "shop-env/X: empty"),
        (key("X", true, "does_not_resolve"), "does not resolve"),
    ] {
        let g = read(&answer(false, k.clone())).unwrap();
        assert_eq!(g.status, Status::Failed);
        assert!(g.summary.contains(why), "{}", g.summary);
        // «ok» with a bad key in it is not believed
        assert_eq!(read(&answer(true, k)), None);
    }
    assert_eq!(read(""), None);
    assert_eq!(read("{\"protocol\":2,\"ok\":true,\"secrets\":[{}]}"), None);
    assert_eq!(read("{\"protocol\":1,\"ok\":true,\"secrets\":[]}"), None);
}

/// A fake cluster: `$dir/pods.json` and `$dir/log` are what it answers; `$dir/refuse` refuses the Job.
fn cluster(dir: &Path) -> PathBuf {
    let k = dir.join("kubectl");
    write_exec(
        &k,
        &format!(
            r#"#!/bin/sh
echo "$*" >> {d}/calls
case "$*" in
  *"get secret"*) echo secret/shop-env ;;
  *"create -f -"*) cat > {d}/job.yaml; [ -f {d}/refuse ] && {{ echo 'jobs.batch is forbidden' >&2; exit 1; }}; echo created ;;
  *"get pods"*) cat {d}/pods.json ;;
  *"logs job/"*) cat {d}/log ;;
  *"--dry-run=server"*) cat > /dev/null ;;
esac
"#,
            d = dir.display()
        ),
    );
    k
}

#[test]
fn a_person_runs_it_the_plan_reads_its_answer_and_the_job_always_goes() {
    let p = tempfile::tempdir().unwrap();
    let root = p.path();
    let git = |a: &[&str]| {
        assert!(Command::new("git")
            .args(["-c", "user.name=t", "-c", "user.email=t@example.com"])
            .args(a)
            .current_dir(root)
            .output()
            .unwrap()
            .status
            .success());
    };
    std::fs::create_dir_all(root.join("deploy/k8s")).unwrap();
    std::fs::write(root.join("deploy/k8s/app.yaml"), APP).unwrap();
    git(&["init", "-q"]);
    git(&["add", "."]);
    git(&["commit", "-qm", "feat: web"]);
    let d = tempfile::tempdir().unwrap();
    let d = d.path();
    let k = cluster(d);
    let cmd = |prog: &str| {
        Command::new(if prog == "kubectl" {
            k.as_os_str()
        } else {
            prog.as_ref()
        })
    };
    let has = |prog: &str| matches!(prog, "kubectl" | "git");
    let store = MemStore::default();
    let t = Tools {
        cmd: &cmd,
        has: &has,
        store: &store,
    };
    let target = |env: &str| Target {
        env: env.into(),
        context: "kind-dev".into(),
        namespace: "shop".into(),
        ..Default::default()
    };
    let state = |s: Value| {
        let pods = serde_json::json!({"items": [{"status": {"containerStatuses": [{"name": "sidecar", "state": {"running": {}}}, {"name": "check", "state": s}]}}]});
        std::fs::write(d.join("pods.json"), pods.to_string()).unwrap();
    };
    let calls = || std::fs::read_to_string(d.join("calls")).unwrap_or_default();
    let of = |p: &DeployPlan| p.gates.iter().find(|g| g.id == GATE).unwrap().clone();

    // planning runs nothing: in production it blocks until it is run (or waived with a reason)
    let plan = super::super::plan(&t, root, &target("production")).unwrap();
    assert!(!calls().contains("create -f -"), "{}", calls());
    assert_eq!(of(&plan).status, Status::NotConnected);
    assert!(plan.blockers.contains(&GATE.to_string()) && plan.waivable.contains(&GATE.to_string()));
    let offer = plan.secret_check.clone().unwrap();
    assert_eq!(offer.secrets, ["shop-env"]);
    assert!(offer.commands[0].contains(IMAGE) && IMAGE.contains("@sha256:"));

    // everything is right: the check no longer blocks, the job had no more than it needs, and it is gone
    state(serde_json::json!({"terminated": {"exitCode": 0}}));
    std::fs::write(d.join("log"), answer(true, key("TOKEN", true, "none"))).unwrap();
    let mut lines = vec![];
    let after = run(&plan.id, &t, &mut |l| lines.push(l.to_string())).unwrap();
    assert_eq!(of(&after).status, Status::Ok, "{lines:#?}");
    assert!(!after.blockers.contains(&GATE.to_string()));
    let job = std::fs::read_to_string(d.join("job.yaml")).unwrap();
    for has in [
        "- \"shop-env\"\n            - \"shop-env/TOKEN\"",
        "runAsNonRoot: true",
        "automountServiceAccountToken: false",
        "readOnlyRootFilesystem: true",
        "secretName: \"shop-env\"",
        "optional: true",
    ] {
        assert!(job.contains(has), "{has}\n{job}");
    }
    let name = job_name(&plan.id);
    assert!(
        calls().contains(&format!("delete job {name}")),
        "{}",
        calls()
    );
    // the commands that ran are the ones that were approved
    for c in offer.commands.iter().filter(|c| !c.contains("get events")) {
        let c = c
            .trim_start_matches("kubectl ")
            .split("   #")
            .next()
            .unwrap();
        assert!(calls().contains(c), "{c}\n{}", calls());
    }
    // the rollout reads the same answer
    assert_eq!(kept(&plan.id).unwrap().0, after);

    // something is wrong: it fails, and no waiver lifts it
    state(serde_json::json!({"terminated": {"exitCode": 1}}));
    std::fs::write(
        d.join("log"),
        answer(false, key("DB_URL", true, "does_not_resolve")),
    )
    .unwrap();
    let bad = run(&plan.id, &t, &mut |_| {}).unwrap();
    assert_eq!(of(&bad).status, Status::Failed);
    assert!(bad.blockers.contains(&GATE.to_string()) && !bad.waivable.contains(&GATE.to_string()));

    // it could not run: not green, not failed, said why — and the job goes all the same
    std::fs::remove_file(d.join("calls")).unwrap();
    state(
        serde_json::json!({"waiting": {"reason": "ImagePullBackOff", "message": "Back-off pulling image"}}),
    );
    let g = of(&run(&plan.id, &t, &mut |_| {}).unwrap());
    assert_eq!(g.status, Status::NotConnected);
    assert!(g.summary.contains("ImagePullBackOff"), "{}", g.summary);
    assert!(calls().contains("delete job"));
    std::fs::write(d.join("refuse"), "").unwrap();
    let g = of(&run(&plan.id, &t, &mut |_| {}).unwrap());
    assert!(
        g.status == Status::NotConnected && g.summary.contains("forbidden"),
        "{}",
        g.summary
    );
    assert!(run("nope", &t, &mut |_| {})
        .unwrap_err()
        .contains("no longer kept"));
}

#[test]
fn without_secrets_there_is_nothing_to_check() {
    let m = Manifests::default();
    assert_eq!(gate(&m, &Target::default(), true).status, Status::Skipped);
    assert_eq!(offer("0123456789ab", &m, &Target::default(), true), None);
}
