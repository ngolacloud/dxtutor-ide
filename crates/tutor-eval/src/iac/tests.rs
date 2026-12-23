use super::*;
use serde_json::json;

fn plain(tool: &str) -> Command {
    Command::new(tool)
}

fn on_path(tool: &str) -> bool {
    std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).any(|d| d.join(tool).is_file()))
        .unwrap_or(false)
}

#[test]
fn reads_the_scanners_json() {
    let tflint = json!({"issues": [{"rule": {"name": "terraform_unused_declarations", "severity": "warning"}, "message": "variable \"x\" is declared but not used", "range": {"filename": "main.tf", "start": {"line": 3}}}],
        "errors": [{"message": "Failed to load configurations", "range": {"filename": "bad.tf", "start": {"line": 1}}}]});
    let f = parse_tflint(&tflint.to_string(), "infra");
    assert_eq!(
        (f[0].file.as_str(), f[0].line, f[0].severity.as_str()),
        ("infra/main.tf", 3, "warning")
    );
    assert_eq!(
        (f[1].rule.as_str(), f[1].severity.as_str()),
        ("tflint-error", "error")
    );

    let checkov = json!([{"check_type": "terraform", "results": {"failed_checks": [{"check_id": "CKV_AWS_18", "check_name": "Ensure the S3 bucket has access logging enabled", "file_path": "/main.tf", "file_line_range": [5, 9], "resource": "aws_s3_bucket.logs", "severity": null}]}}]);
    let f = parse_checkov(&checkov.to_string(), "infra");
    assert_eq!(
        (f[0].rule.as_str(), f[0].file.as_str(), f[0].line),
        ("CKV_AWS_18", "infra/main.tf", 5)
    );
    assert_eq!(
        (f[0].severity.as_str(), f[0].resource.as_deref()),
        ("error", Some("aws_s3_bucket.logs"))
    );
    // one report as an object, and a severity when the platform gives one
    let one = json!({"results": {"failed_checks": [{"check_id": "CKV_X", "file_path": "/a.tf", "file_line_range": [1, 1], "severity": "LOW"}]}});
    assert_eq!(parse_checkov(&one.to_string(), ".")[0].severity, "warning");

    let trivy = json!({"Results": [{"Target": "main.tf", "Misconfigurations": [
        {"AVDID": "AVD-AWS-0086", "Title": "S3 Access block should block public ACL", "Message": "No public access block", "Severity": "HIGH", "Status": "FAIL", "CauseMetadata": {"Resource": "aws_s3_bucket.logs", "StartLine": 5}},
        {"AVDID": "AVD-AWS-0090", "Severity": "MEDIUM", "Status": "PASS", "CauseMetadata": {}}]}]});
    let f = parse_trivy(&trivy.to_string(), ".");
    assert_eq!(f.len(), 1);
    assert_eq!(
        (
            f[0].rule.as_str(),
            f[0].file.as_str(),
            f[0].line,
            f[0].severity.as_str()
        ),
        ("AVD-AWS-0086", "main.tf", 5, "error")
    );

    let conftest = json!([{"filename": "plan.json", "namespace": "main", "successes": 3, "failures": [{"msg": "aws_s3_bucket.logs must be private"}], "warnings": [{"msg": "tag owner missing"}]}]);
    let f = parse_conftest(&conftest.to_string(), "infra");
    assert_eq!(
        (f.len(), f[0].severity.as_str(), f[1].severity.as_str()),
        (2, "error", "warning")
    );

    let infracost = json!({"currency": "USD", "totalMonthlyCost": "17.52", "projects": [{"breakdown": {"resources": [{"name": "aws_instance.web", "monthlyCost": "17.52"}, {"name": "aws_s3_bucket.logs", "monthlyCost": null}]}}]});
    let (costs, total, cur) = parse_infracost(&infracost.to_string());
    assert_eq!(
        (
            costs.get("aws_instance.web").copied(),
            costs.len(),
            total,
            cur.as_str()
        ),
        (Some(17.52), 1, Some(17.52), "USD")
    );

    let validate = json!({"valid": false, "diagnostics": [{"severity": "error", "summary": "Unsupported argument", "detail": "An argument named \"pasword\" is not expected here.", "range": {"filename": "main.tf", "start": {"line": 7}}}]});
    let f = parse_validate(&validate.to_string(), "infra");
    assert_eq!(
        (f[0].file.as_str(), f[0].line, f[0].severity.as_str()),
        ("infra/main.tf", 7, "error")
    );
    assert!(f[0].message.starts_with("Unsupported argument: "));
}

#[test]
fn reads_the_state_without_its_values() {
    let st = json!({"version": 4, "serial": 7, "lineage": "abc", "resources": [
        {"mode": "managed", "type": "aws_db_instance", "name": "main", "instances": [{"attributes": {"id": "db-1", "password": "hunter2"}, "sensitive_attributes": [[{"type": "get_attr", "value": "password"}]]}]},
        {"module": "module.net", "mode": "data", "type": "aws_vpc", "name": "main", "instances": [{"index_key": 0, "attributes": {"id": "vpc-1"}}, {"index_key": "b", "attributes": {"id": "vpc-2"}}]}]});
    let (serial, lineage, r) = parse_state(&st.to_string()).unwrap();
    assert_eq!((serial, lineage.as_deref()), (Some(7), Some("abc")));
    assert_eq!(r[0].address, "aws_db_instance.main");
    assert_eq!(
        (r[0].id.as_deref(), r[0].sensitive.clone()),
        (Some("db-1"), vec!["password".to_string()])
    );
    assert_eq!(r[1].address, "module.net.data.aws_vpc.main[0]");
    assert_eq!(r[2].address, "module.net.data.aws_vpc.main[\"b\"]");
    assert!(!serde_json::to_string(&r).unwrap().contains("hunter2"));
    assert_eq!(parse_state("").unwrap(), (None, None, vec![]));
}

#[test]
fn the_plan_knows_modules_replacements_blast_radius_and_write_only_arguments() {
    let plan = json!({
        "resource_changes": [
            {"address": "aws_db_instance.main", "change": {"actions": ["delete", "create"], "before": {"engine": "postgres"}, "after": {"engine": "mysql"}, "replace_paths": [["engine"]]}, "action_reason": "replace_because_cannot_update"},
            {"address": "module.app.aws_instance.web[0]", "module_address": "module.app", "change": {"actions": ["update"], "before": {"ami": "a"}, "after": {"ami": "b"}}}
        ],
        "configuration": {"root_module": {
            "resources": [
                {"address": "aws_db_instance.main", "expressions": {"password_wo": {"references": ["var.db_password"]}}},
                {"address": "aws_route53_record.db", "expressions": {"records": {"references": ["aws_db_instance.main.address", "aws_db_instance.main"]}}},
                {"address": "aws_cloudwatch_metric_alarm.dns", "expressions": {"dimensions": {"references": ["aws_route53_record.db.fqdn"]}}},
                {"address": "aws_lb.front", "expressions": {"targets": {"references": ["module.app.ids", "module.app"]}}}
            ],
            "module_calls": {"app": {"expressions": {"db_host": {"references": ["aws_db_instance.main.address"]}},
                "module": {"resources": [{"address": "aws_instance.web", "expressions": {}}, {"address": "aws_eip.web", "expressions": {"instance": {"references": ["aws_instance.web.id"]}}}]}}}
        }}
    });
    let (changes, _) = ops::parse_plan(&plan.to_string()).unwrap();
    let db = &changes[0];
    assert_eq!(
        (db.action.as_str(), db.reason.as_deref()),
        ("replace", Some("replace_because_cannot_update"))
    );
    assert_eq!(db.replace_paths, vec!["engine"]);
    assert_eq!(db.write_only, vec!["password_wo"]);
    assert_eq!(
        db.dependents,
        // a module that takes the address is a dependent as a whole (its variables are not followed inside)
        vec![
            "aws_cloudwatch_metric_alarm.dns",
            "aws_lb.front",
            "aws_route53_record.db",
            "module.app"
        ]
    );
    let web = &changes[1];
    assert_eq!(web.module.as_deref(), Some("module.app"));
    assert_eq!(
        web.dependents,
        vec!["aws_lb.front", "module.app.aws_eip.web"]
    );
}

/// ADR-0013 S6.4: what a module call is passed reaches, through the module's variable, the resources
/// inside that use it (also by `count`), and further down a nested call; the module stays a dependent
/// as a whole (a `local` inside is not in the plan), and a variable is never shown.
#[test]
fn the_blast_radius_follows_a_module_call_inside() {
    let plan = json!({
        "resource_changes": [
            {"address": "terraform_data.db", "change": {"actions": ["update"], "before": {"input": "v1"}, "after": {"input": "v2"}}}
        ],
        "configuration": {"root_module": {
            "resources": [
                {"address": "terraform_data.db", "expressions": {"input": {"constant_value": "v1"}}},
                {"address": "terraform_data.lb", "expressions": {"input": {"references": ["module.app.web_id", "module.app"]}}},
                {"address": "terraform_data.counted", "expressions": {}, "count_expression": {"references": ["terraform_data.db.input", "terraform_data.db"]}}
            ],
            "module_calls": {
                "app": {"expressions": {"db_host": {"references": ["terraform_data.db.input", "terraform_data.db"]}, "other": {"constant_value": "x"}},
                    "module": {
                        "resources": [
                            {"address": "terraform_data.web", "expressions": {"input": {"references": ["var.db_host"]}}},
                            {"address": "terraform_data.cache", "expressions": {"input": {"references": ["local.host"]}}},
                            {"address": "terraform_data.spare", "expressions": {"input": {"constant_value": "x"}}, "count_expression": {"references": ["var.db_host"]}},
                            {"address": "terraform_data.unrelated", "expressions": {"input": {"references": ["var.other"]}}}
                        ],
                        "module_calls": {"inner": {"expressions": {"host": {"references": ["var.db_host"]}},
                            "module": {"resources": [{"address": "terraform_data.deep", "expressions": {"input": {"references": ["var.host"]}}}]}}}
                    }},
                "quiet": {"expressions": {"name": {"constant_value": "q"}},
                    "module": {"resources": [{"address": "terraform_data.q", "expressions": {"input": {"references": ["var.name"]}}}]}}
            }
        }}
    });
    let (changes, _) = ops::parse_plan(&plan.to_string()).unwrap();
    assert_eq!(
        changes[0].dependents,
        vec![
            "module.app",
            "module.app.module.inner",
            "module.app.module.inner.terraform_data.deep",
            "module.app.terraform_data.spare",
            "module.app.terraform_data.web",
            "terraform_data.counted",
            "terraform_data.lb",
        ]
    );
}

/// The same with the plan OpenTofu really writes (a local module, a nested one, `count` and a
/// `local` inside).
#[test]
fn the_blast_radius_follows_a_real_module_call() {
    let Some(tool) = ["tofu", "terraform"].into_iter().find(|t| on_path(t)) else {
        eprintln!("skipped: no tofu/terraform");
        return;
    };
    let d = tempfile::tempdir().unwrap();
    let root = d.path();
    std::fs::create_dir_all(root.join("app/inner")).unwrap();
    std::fs::write(
        root.join("main.tf"),
        "resource \"terraform_data\" \"db\" {\n  input = \"v1\"\n}\n\nmodule \"app\" {\n  source  = \"./app\"\n  db_host = terraform_data.db.input\n}\n\nresource \"terraform_data\" \"lb\" {\n  input = module.app.web_id\n}\n",
    )
    .unwrap();
    std::fs::write(
        root.join("app/main.tf"),
        "variable \"db_host\" {}\n\nlocals {\n  host = var.db_host\n}\n\nresource \"terraform_data\" \"web\" {\n  input = var.db_host\n}\n\nresource \"terraform_data\" \"cache\" {\n  input = local.host\n}\n\nresource \"terraform_data\" \"spare\" {\n  count = length(var.db_host) > 0 ? 1 : 0\n  input = \"x\"\n}\n\nmodule \"inner\" {\n  source = \"./inner\"\n  host   = var.db_host\n}\n\noutput \"web_id\" {\n  value = terraform_data.web.id\n}\n",
    )
    .unwrap();
    std::fs::write(
        root.join("app/inner/main.tf"),
        "variable \"host\" {}\n\nresource \"terraform_data\" \"deep\" {\n  input = var.host\n}\n",
    )
    .unwrap();
    let run = |args: &[&str]| {
        let o = Command::new(tool)
            .args(args)
            .current_dir(root)
            .env("TF_IN_AUTOMATION", "1")
            .output()
            .unwrap();
        assert!(
            o.status.success(),
            "{args:?}: {}",
            String::from_utf8_lossy(&o.stderr)
        );
        String::from_utf8_lossy(&o.stdout).into_owned()
    };
    run(&["init", "-input=false", "-no-color"]);
    run(&["plan", "-input=false", "-no-color", "-out=p.bin"]);
    let (changes, _) = ops::parse_plan(&run(&["show", "-json", "p.bin"])).unwrap();
    let db = changes
        .iter()
        .find(|c| c.address == "terraform_data.db")
        .unwrap();
    assert_eq!(
        db.dependents,
        vec![
            "module.app",
            "module.app.module.inner",
            "module.app.module.inner.terraform_data.deep",
            "module.app.terraform_data.spare",
            "module.app.terraform_data.web",
            "terraform_data.lb",
        ]
    );
}

#[test]
fn a_finding_key_survives_moving_the_line() {
    let d = tempfile::tempdir().unwrap();
    std::fs::write(d.path().join("a.tf"), "locals {\n  password = \"x\"\n}\n").unwrap();
    let f = Finding {
        source: "built-in".into(),
        rule: "secret-argument".into(),
        file: "a.tf".into(),
        line: 2,
        ..Default::default()
    };
    let k = finding_key(d.path(), &f);
    std::fs::write(
        d.path().join("a.tf"),
        "# moved\nlocals {\n    password   = \"x\"\n}\n",
    )
    .unwrap();
    assert_eq!(
        finding_key(
            d.path(),
            &Finding {
                line: 3,
                ..f.clone()
            }
        ),
        k
    );
    assert_ne!(
        finding_key(
            d.path(),
            &Finding {
                rule: "other".into(),
                line: 3,
                ..f
            }
        ),
        k
    );
}

fn ctx<'a>(
    root: &'a Path,
    dir: &'a str,
    plans: &'a Path,
    accepted: &'a HashSet<String>,
) -> Ctx<'a> {
    Ctx {
        root,
        dir,
        target: None,
        plans,
        accepted,
        cmd: &plain,
        has: &on_path,
    }
}

fn status(r: &PipelineRun, id: &str) -> Status {
    r.stages
        .iter()
        .find(|s| s.id == id)
        .map(|s| s.status)
        .unwrap()
}

/// r23 F4b acceptance: the pipeline runs every stage (the tools that are missing say so), keeps the
/// plan, and the apply applies that file; a later edit, a failed stage or a secret in the state block
/// it until the risk is accepted.
#[test]
fn real_pipeline_with_opentofu() {
    if !on_path("tofu") && !on_path("terraform") {
        eprintln!("skipped: no tofu/terraform");
        return;
    }
    let d = tempfile::tempdir().unwrap();
    let plans = tempfile::tempdir().unwrap();
    let root = d.path();
    let infra = root.join("infra");
    std::fs::create_dir_all(&infra).unwrap();
    std::fs::write(
        infra.join("main.tf"),
        "resource \"terraform_data\" \"a\" {\n  input = \"v1\"\n}\n\nresource \"terraform_data\" \"b\" {\n  input = terraform_data.a.output\n}\n",
    )
    .unwrap();
    let none = HashSet::new();
    let mut seen = vec![];
    let r = run(
        &ctx(root, "infra", plans.path(), &none),
        &mut |s: &Stage| seen.push((s.id.clone(), s.status)),
    );
    assert!(!r.blocked, "{:#?}", r);
    assert_eq!(r.stages.len(), ORDER.len());
    assert_eq!(seen.len(), ORDER.len() * 2);
    assert_eq!(seen[0], ("init".to_string(), Status::Running));
    for (id, st) in [
        ("init", Status::Ok),
        ("fmt", Status::Ok),
        ("validate", Status::Ok),
        ("rules", Status::Ok),
        ("state", Status::Skipped),
        ("plan", Status::Ok),
        ("drift", Status::Ok),
    ] {
        assert_eq!(status(&r, id), st, "{id}: {:#?}", r.stages);
    }
    for tool in ["tflint", "checkov", "trivy", "conftest", "infracost"] {
        if !on_path(tool) {
            let s = r.stages.iter().find(|s| s.id == tool).unwrap();
            assert_eq!(s.status, Status::NotInstalled);
            assert!(
                s.hint.as_deref().unwrap_or("").contains(tool)
                    || s.hint.as_deref().unwrap_or("").contains("Install")
            );
        } else if tool != "infracost" {
            // installed: the scanner ran on this clean configuration and found nothing that blocks
            // (conftest is skipped: this project has no `policy/` folder)
            let want = if tool == "conftest" {
                Status::Skipped
            } else {
                Status::Ok
            };
            assert_eq!(status(&r, tool), want, "{tool}: {:#?}", r.stages);
        }
    }
    // infracost installed without an API key: «not connected», and the hint is to sign in, not to install
    let ic = r.stages.iter().find(|s| s.id == "infracost").unwrap();
    if ic.status == Status::NotConnected {
        assert_eq!(ic.hint.as_deref(), Some(CONNECT_INFRACOST));
    }
    let p = r.plan.as_ref().unwrap();
    assert_eq!((p.add, p.change, p.destroy), (2, 0, 0));
    assert_eq!(
        p.changes
            .iter()
            .find(|c| c.address == "terraform_data.a")
            .unwrap()
            .dependents,
        vec!["terraform_data.b"]
    );
    assert_eq!(r.id.len(), 64);
    // the reviewed plan file is kept, private, and the apply applies it
    let a = apply_command(root, "infra", &r.id, plans.path()).unwrap();
    assert!(
        a.command.starts_with("cd infra && ")
            && a.command.contains(&a.plan_file)
            && a.command.contains(" apply -input=false "),
        "{}",
        a.command
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(
            std::fs::metadata(&a.plan_file)
                .unwrap()
                .permissions()
                .mode()
                & 0o777,
            0o600
        );
    }
    assert!(apply_command(root, ".", &r.id, plans.path()).is_err());
    assert!(apply_command(root, "infra", &"0".repeat(64), plans.path()).is_err());
    let ok = Command::new("sh")
        .arg("-c")
        .arg(&a.command)
        .current_dir(root)
        .output()
        .unwrap();
    assert!(
        ok.status.success(),
        "{}",
        String::from_utf8_lossy(&ok.stderr)
    );
    // the state: addresses and ids
    let st = state(&ctx(root, "infra", plans.path(), &none));
    assert!(st.ok, "{}", st.notes);
    assert_eq!(st.backend, "local");
    assert!(st.lock_readable && st.lock.is_none());
    assert_eq!(
        st.resources
            .iter()
            .map(|r| r.address.as_str())
            .collect::<Vec<_>>(),
        vec!["terraform_data.a", "terraform_data.b"]
    );
    assert!(st
        .resources
        .iter()
        .all(|r| r.id.as_deref().is_some_and(|i| !i.is_empty())));
    assert!(st.serial.is_some());

    // a plan made before an edit is not applied after it
    let r2 = run(&ctx(root, "infra", plans.path(), &none), &mut |_| {});
    std::fs::write(
        infra.join("extra.tf"),
        "resource \"terraform_data\" \"c\" {\n  input = \"v\"\n}\n",
    )
    .unwrap();
    assert!(r2.plan.as_ref().unwrap().changes.is_empty());
    assert!(
        apply_command(root, "infra", &r2.id, plans.path()).is_err(),
        "nothing to apply"
    );
    let r3 = run(&ctx(root, "infra", plans.path(), &none), &mut |_| {});
    assert!(!r3.blocked);
    std::fs::write(
        infra.join("extra.tf"),
        "resource \"terraform_data\" \"c\" {\n  input = \"w\"\n}\n",
    )
    .unwrap();
    assert!(apply_command(root, "infra", &r3.id, plans.path())
        .unwrap_err()
        .contains("configuration changed"));

    // a secret in the code fails the built-in rules: blocked, in Rust, until the risk is accepted
    std::fs::write(
        infra.join("extra.tf"),
        "variable \"db_password\" {\n  type      = string\n  sensitive = true\n  default   = \"s3cr3t-value\"\n}\n\nlocals {\n  password = var.db_password\n}\n\nresource \"terraform_data\" \"c\" {\n  input = local.password\n}\n",
    )
    .unwrap();
    let r4 = run(&ctx(root, "infra", plans.path(), &none), &mut |_| {});
    assert_eq!(status(&r4, "rules"), Status::Failed, "{:#?}", r4.stages);
    assert!(r4.blocked && r4.blockers.contains(&"rules".to_string()));
    assert!(apply_command(root, "infra", &r4.id, plans.path())
        .unwrap_err()
        .contains("pipeline failed"));
    let finding = r4.stages.iter().find(|s| s.id == "rules").unwrap().findings[0].clone();
    assert_eq!(
        (finding.file.as_str(), finding.line, finding.rule.as_str()),
        ("infra/extra.tf", 8, "secret-argument")
    );
    let accepted: HashSet<String> = [finding.key.clone()].into();
    let r5 = run(&ctx(root, "infra", plans.path(), &accepted), &mut |_| {});
    assert!(!r5.blocked, "{:#?}", r5.stages);
    assert!(r5.stages.iter().find(|s| s.id == "rules").unwrap().findings[0].accepted);
    let a5 = apply_command(root, "infra", &r5.id, plans.path()).unwrap();
    assert!(Command::new("sh")
        .arg("-c")
        .arg(&a5.command)
        .current_dir(root)
        .status()
        .unwrap()
        .success());

    // now the state keeps the secret: the state stage says where, never what
    let r6 = run(&ctx(root, "infra", plans.path(), &accepted), &mut |_| {});
    let s = r6.stages.iter().find(|s| s.id == "state").unwrap();
    assert_eq!(s.status, Status::Failed, "{:#?}", s);
    assert_eq!(s.findings[0].resource.as_deref(), Some("terraform_data.c"));
    assert_eq!(
        (s.findings[0].file.as_str(), s.findings[0].line),
        ("infra/extra.tf", 11)
    );
    let json = serde_json::to_string(&r6).unwrap();
    assert!(
        !json.contains("s3cr3t-value"),
        "a secret value was serialized"
    );
    let st = state(&ctx(root, "infra", plans.path(), &none));
    assert!(!serde_json::to_string(&st).unwrap().contains("s3cr3t-value"));
    assert!(st.backup_serial.is_some());

    // a targeted run plans one address; a bad one is refused before any tool runs
    let t = Ctx {
        target: Some("terraform_data.a"),
        ..ctx(root, "infra", plans.path(), &accepted)
    };
    assert_eq!(
        run(&t, &mut |_| {}).target.as_deref(),
        Some("terraform_data.a")
    );
    let bad = Ctx {
        target: Some("-destroy"),
        ..ctx(root, "infra", plans.path(), &accepted)
    };
    assert!(run(&bad, &mut |_| {})
        .notes
        .contains("not a resource address"));
    assert!(run(&ctx(root, "../etc", plans.path(), &none), &mut |_| {})
        .notes
        .contains("outside"));
}

#[test]
fn an_unformatted_file_fails_fmt() {
    if !on_path("tofu") && !on_path("terraform") {
        eprintln!("skipped: no tofu/terraform");
        return;
    }
    let d = tempfile::tempdir().unwrap();
    let plans = tempfile::tempdir().unwrap();
    std::fs::write(
        d.path().join("main.tf"),
        "resource \"terraform_data\" \"a\" {\ninput=\"v1\"\n}\n",
    )
    .unwrap();
    let none = HashSet::new();
    let r = run(&ctx(d.path(), ".", plans.path(), &none), &mut |_| {});
    let fmt = r.stages.iter().find(|s| s.id == "fmt").unwrap();
    assert_eq!(
        (fmt.status, fmt.findings[0].file.as_str()),
        (Status::Failed, "main.tf")
    );
    assert!(r.blocked);
    assert!(apply_command(d.path(), ".", &r.id, plans.path()).is_err());
}

/// A fake `infracost` (run by `sh`, so no exec of a file just written) under a HOME of its own,
/// with a display and a key-less environment the pipeline must not pass on.
fn fake_infracost(dir: &Path, body: &str) -> impl Fn(&str) -> Command {
    let script = dir.join("infracost.sh");
    std::fs::write(&script, format!("#!/bin/sh\n{body}\n")).unwrap();
    let home = dir.join("home");
    std::fs::create_dir_all(&home).unwrap();
    move |_tool: &str| {
        let mut c = Command::new("sh");
        c.arg(&script)
            .env("HOME", &home)
            .env_remove("XDG_CONFIG_HOME")
            .env_remove("INFRACOST_CLI_OAUTH_TOKEN_CACHE_PATH")
            .env("DISPLAY", ":0")
            .env("WAYLAND_DISPLAY", "wayland-0")
            .env("DBUS_SESSION_BUS_ADDRESS", "unix:path=/nowhere")
            .env("XDG_RUNTIME_DIR", "/run/user/0")
            .env("XDG_CURRENT_DESKTOP", "GNOME")
            .env("DESKTOP_SESSION", "ubuntu");
        for k in INFRACOST_KEY_VARS {
            c.env_remove(k);
        }
        c
    }
}

fn infracost_ctx<'a>(
    root: &'a Path,
    accepted: &'a HashSet<String>,
    cmd: &'a dyn Fn(&str) -> Command,
) -> Ctx<'a> {
    Ctx {
        root,
        dir: ".",
        target: None,
        plans: root,
        accepted,
        cmd,
        has: &|_| true,
    }
}

#[test]
fn infracost_credentials_are_found_without_running_it() {
    let d = tempfile::tempdir().unwrap();
    let home = d.path().to_string_lossy().to_string();
    let env = |vars: Vec<(&'static str, String)>| {
        move |k: &str| vars.iter().find(|(n, _)| *n == k).map(|(_, v)| v.clone())
    };
    assert!(!infracost_signed_in(&env(vec![("HOME", home.clone())])));
    assert!(infracost_signed_in(&env(vec![
        ("HOME", home.clone()),
        ("INFRACOST_API_KEY", "ico-x".into())
    ])));
    assert!(!infracost_signed_in(&env(vec![
        ("HOME", home.clone()),
        ("INFRACOST_API_KEY", " ".into())
    ])));
    let cfg = d.path().join(".config/infracost");
    std::fs::create_dir_all(&cfg).unwrap();
    // 0.10: the api_key of credentials.yml; an empty one is not a key
    std::fs::write(
        cfg.join("credentials.yml"),
        "version: \"0.1\"\napi_key: \"\"\n",
    )
    .unwrap();
    assert!(!infracost_signed_in(&env(vec![("HOME", home.clone())])));
    std::fs::write(
        cfg.join("credentials.yml"),
        "version: \"0.1\"\napi_key: ico-abc\n",
    )
    .unwrap();
    assert!(infracost_signed_in(&env(vec![("HOME", home.clone())])));
    std::fs::remove_file(cfg.join("credentials.yml")).unwrap();
    // 2.x: the token `infracost auth login` caches
    std::fs::write(cfg.join("token.json"), "{}").unwrap();
    assert!(infracost_signed_in(&env(vec![("HOME", home.clone())])));
    assert!(!infracost_signed_in(&env(vec![
        ("HOME", home.clone()),
        (
            "INFRACOST_CLI_OAUTH_TOKEN_CACHE_PATH",
            d.path().join("none.json").to_string_lossy().into()
        )
    ])));
}

/// Seen in the desktop self-test: infracost without a key opened a browser sign-in and waited. Now
/// it is not even started without credentials.
#[test]
fn infracost_without_credentials_is_never_started() {
    let d = tempfile::tempdir().unwrap();
    let marker = d.path().join("started");
    let cmd = fake_infracost(d.path(), &format!("touch '{}'\nsleep 30", marker.display()));
    let none = HashSet::new();
    let c = infracost_ctx(d.path(), &none, &cmd);
    let t0 = Instant::now();
    let (s, costs) = infracost_stage(&c, d.path(), &d.path().join("plan.json"), INFRACOST_TIMEOUT);
    assert_eq!(s.status, Status::NotConnected, "{s:#?}");
    assert_eq!(s.hint.as_deref(), Some(CONNECT_INFRACOST));
    assert!(costs.is_empty());
    assert!(!marker.exists(), "infracost was started");
    assert!(t0.elapsed() < Duration::from_secs(5));
}

/// With credentials it runs with stdin on /dev/null, no display, no session bus or desktop, a
/// browser that fails and the device flow — and its costs reach the stage.
#[test]
fn infracost_runs_without_a_terminal_or_a_display() {
    let d = tempfile::tempdir().unwrap();
    let seen = d.path().join("seen.txt");
    let cmd = fake_infracost(
        d.path(),
        &format!(
            "{{ if [ /dev/fd/0 -ef /dev/null ]; then echo stdin=/dev/null; else echo stdin=other; fi; echo \"display=${{DISPLAY-unset}}\"; echo \"wayland=${{WAYLAND_DISPLAY-unset}}\"; echo \"dbus=${{DBUS_SESSION_BUS_ADDRESS-unset}}\"; echo \"runtime=${{XDG_RUNTIME_DIR-unset}}\"; echo \"desktop=${{XDG_CURRENT_DESKTOP-unset}}${{DESKTOP_SESSION-unset}}\"; echo \"browser=$BROWSER\"; echo \"device=$INFRACOST_CLI_OAUTH_USE_DEVICE_FLOW\"; echo \"args=$*\"; }} > '{}'\necho '{{\"currency\":\"USD\",\"totalMonthlyCost\":\"3.5\",\"projects\":[{{\"breakdown\":{{\"resources\":[{{\"name\":\"aws_instance.web\",\"monthlyCost\":\"3.5\"}}]}}}}]}}'",
            seen.display()
        ),
    );
    std::fs::create_dir_all(d.path().join("home/.config/infracost")).unwrap();
    std::fs::write(d.path().join("home/.config/infracost/token.json"), "{}").unwrap();
    let none = HashSet::new();
    let c = infracost_ctx(d.path(), &none, &cmd);
    let (s, costs) = infracost_stage(&c, d.path(), &d.path().join("plan.json"), INFRACOST_TIMEOUT);
    assert_eq!(s.status, Status::Ok, "{s:#?}");
    assert_eq!(s.summary, "3.50 USD/month");
    assert_eq!(costs.get("aws_instance.web"), Some(&3.5));
    let seen = std::fs::read_to_string(seen).unwrap();
    for want in [
        "stdin=/dev/null",
        "display=unset",
        "wayland=unset",
        "dbus=unset",
        "runtime=unset",
        "desktop=unsetunset",
        "browser=false",
        "device=true",
    ] {
        assert!(seen.lines().any(|l| l == want), "{want}: {seen}");
    }
    assert!(seen.contains("args=breakdown --path"), "{seen}");
}

/// A future infracost that still asks to sign in, or hangs, is stopped (its children too).
#[test]
fn infracost_is_stopped_at_a_sign_in_prompt_and_at_the_deadline() {
    let none = HashSet::new();
    let signed_in = |d: &Path| {
        std::fs::create_dir_all(d.join("home/.config/infracost")).unwrap();
        std::fs::write(d.join("home/.config/infracost/token.json"), "{}").unwrap();
    };
    let d = tempfile::tempdir().unwrap();
    let cmd = fake_infracost(
        d.path(),
        "echo 'Please go to the following URL to log in:'\necho 'https://login.infracost.io/activate'\nsleep 30 &\nsleep 30",
    );
    signed_in(d.path());
    let t0 = Instant::now();
    let (s, _) = infracost_stage(
        &infracost_ctx(d.path(), &none, &cmd),
        d.path(),
        &d.path().join("plan.json"),
        INFRACOST_TIMEOUT,
    );
    assert_eq!(s.status, Status::NotConnected, "{s:#?}");
    assert_eq!(s.hint.as_deref(), Some(CONNECT_INFRACOST));
    assert!(!s.detail.contains("activate"), "{s:#?}");
    assert!(t0.elapsed() < Duration::from_secs(10), "{:?}", t0.elapsed());

    let d = tempfile::tempdir().unwrap();
    let cmd = fake_infracost(d.path(), "sleep 30 &\nsleep 30");
    signed_in(d.path());
    let t0 = Instant::now();
    let (s, _) = infracost_stage(
        &infracost_ctx(d.path(), &none, &cmd),
        d.path(),
        &d.path().join("plan.json"),
        Duration::from_secs(1),
    );
    assert_eq!(s.status, Status::Failed, "{s:#?}");
    assert!(s.summary.contains("did not finish"), "{s:#?}");
    assert!(t0.elapsed() < Duration::from_secs(10), "{:?}", t0.elapsed());
}

// ───── Helm charts (NOTAS-r23 point 4) ─────

const CHART: &str = "apiVersion: v2\nname: shop\ndescription: a chart for the tests\ntype: application\nversion: 0.1.0\nappVersion: \"1.0\"\n";
const VALUES: &str =
    "image:\n  repository: shop/web\n  tag: \"1.0\"\nreplicas: 2\nprivileged: true\n";
const DEPLOYMENT: &str = "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {{ .Release.Name }}-web\nspec:\n  replicas: {{ .Values.replicas }}\n  selector:\n    matchLabels:\n      app: web\n  template:\n    metadata:\n      labels:\n        app: web\n    spec:\n      containers:\n        - name: web\n          image: \"{{ .Values.image.repository }}:{{ .Values.image.tag }}\"\n          securityContext:\n            privileged: {{ .Values.privileged }}\n          ports:\n            - containerPort: 8080\n";
const SERVICE: &str = "apiVersion: v1\nkind: Service\nmetadata:\n  name: {{ .Release.Name }}-web\nspec:\n  selector:\n    app: web\n  ports:\n    - port: 80\n      targetPort: 8080\n";
const POLICY: &str = "package main\n\ndeny contains msg if {\n\tinput.kind == \"Deployment\"\n\tc := input.spec.template.spec.containers[_]\n\tc.securityContext.privileged\n\tmsg := sprintf(\"%s runs a privileged container (%s)\", [input.metadata.name, c.name])\n}\n";

fn chart_project() -> tempfile::TempDir {
    let d = tempfile::tempdir().unwrap();
    let c = d.path().join("deploy/chart");
    std::fs::create_dir_all(c.join("templates")).unwrap();
    std::fs::create_dir_all(d.path().join("policy")).unwrap();
    std::fs::write(c.join("Chart.yaml"), CHART).unwrap();
    std::fs::write(c.join("values.yaml"), VALUES).unwrap();
    std::fs::write(c.join("templates/deployment.yaml"), DEPLOYMENT).unwrap();
    std::fs::write(c.join("templates/service.yaml"), SERVICE).unwrap();
    std::fs::write(d.path().join("policy/k8s.rego"), POLICY).unwrap();
    d
}

/// The pure parts: what `helm lint` says, what `helm template` rendered, and checkov's chart paths.
#[test]
fn reads_what_helm_says() {
    let lint = "==> Linting chart\n[INFO] Chart.yaml: icon is recommended\n[WARNING] /abs/path/chartdep: chart directory is missing these dependencies: redis\n[ERROR] templates/: broken/templates/cm.yaml:4:18\n  executing \"broken/templates/cm.yaml\" at <.Values.nope.deep>:\n    nil pointer evaluating interface {}.deep\n\nError: 1 chart(s) linted, 1 chart(s) failed\n";
    let f = parse_helm_lint(lint, "deploy/chart", "broken");
    // INFO is advice about the metadata, not a finding
    assert_eq!(f.len(), 2, "{f:#?}");
    assert_eq!(
        (f[0].severity.as_str(), f[0].rule.as_str()),
        ("warning", "lint")
    );
    assert!(f[0].message.contains("missing these dependencies: redis"));
    assert_eq!(
        (f[1].severity.as_str(), f[1].file.as_str(), f[1].line),
        ("error", "deploy/chart/templates/cm.yaml", 4)
    );
    // the indented lines that follow belong to the same finding
    assert!(
        f[1].message
            .contains("nil pointer evaluating interface {}.deep"),
        "{}",
        f[1].message
    );

    let rendered = "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: dxtutor-web\nspec:\n  selector:\n    app: web\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: dxtutor-web\n  labels:\n    app: web\nspec:\n  replicas: 2\n";
    assert_eq!(
        rendered_objects(rendered, "shop"),
        vec![
            (
                "templates/service.yaml".to_string(),
                "Service/dxtutor-web".to_string()
            ),
            (
                "templates/deployment.yaml".to_string(),
                "Deployment/dxtutor-web".to_string()
            ),
        ]
    );

    // checkov renders into a folder of its own: `/<chart>/templates/x.yaml` is `<dir>/templates/x.yaml`
    let f = fix_chart_paths(
        "deploy/chart",
        "shop",
        vec![
            Finding {
                file: "deploy/chart/shop/templates/deployment.yaml".into(),
                ..Default::default()
            },
            Finding {
                file: "deploy/chart/templates/service.yaml".into(),
                ..Default::default()
            },
        ],
    );
    assert_eq!(
        f.iter().map(|x| x.file.as_str()).collect::<Vec<_>>(),
        vec![
            "deploy/chart/templates/deployment.yaml",
            "deploy/chart/templates/service.yaml"
        ]
    );
    assert_eq!(chart_of(&PathBuf::from("/nope/at/all")), None);
}

/// NOTAS-r23 point 4: a Helm chart is a folder the pipeline can run in — it lints it, renders it (the
/// «plan» a human reads) and lets the scanners it already runs read the chart; a privileged container
/// is caught, the findings point at the template the human edits, and there is nothing to apply.
#[test]
fn real_pipeline_with_a_helm_chart() {
    if !on_path("helm") {
        eprintln!("skipped: no helm");
        return;
    }
    let d = chart_project();
    let plans = tempfile::tempdir().unwrap();
    let root = d.path();
    assert_eq!(
        crate::ops::iac_dirs(root),
        vec!["deploy/chart".to_string()],
        "the chart is a folder of its own, and its templates/ is not"
    );
    // but a chart is not Terraform: what asks about `.tf` (an environment's drift, the state)
    // must not see it — a chart has no state and nothing drifts from it.
    assert_eq!(crate::ops::tf_dirs(root), Vec::<String>::new());
    let none = HashSet::new();
    let mut seen = vec![];
    let r = run(
        &ctx(root, "deploy/chart", plans.path(), &none),
        &mut |s: &Stage| seen.push((s.id.clone(), s.status)),
    );
    assert_eq!((r.kind.as_str(), r.tool.as_str()), ("helm", "helm"));
    assert_eq!(
        r.stages.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(),
        ORDER_HELM.to_vec()
    );
    assert_eq!(seen.len(), ORDER_HELM.len() * 2);
    assert_eq!(seen[0], ("lint".to_string(), Status::Running));
    // a valid chart lints clean and renders both objects
    assert_eq!(status(&r, "lint"), Status::Ok, "{:#?}", r.stages);
    assert_eq!(status(&r, "template"), Status::Ok, "{:#?}", r.stages);
    let tpl = r.stages.iter().find(|s| s.id == "template").unwrap();
    assert!(tpl.summary.starts_with("2 objects"), "{}", tpl.summary);
    assert!(
        tpl.detail
            .contains("Deployment/dxtutor-web ← templates/deployment.yaml"),
        "{}",
        tpl.detail
    );
    // nothing to apply: a chart has no plan file
    assert!(r.id.is_empty() && r.plan.is_none());
    assert!(r.notes.contains("no plan to apply"), "{}", r.notes);
    assert!(apply_command(root, "deploy/chart", "", plans.path()).is_err());

    // the privileged container: conftest says so, and the finding can be accepted
    if on_path("conftest") {
        assert_eq!(status(&r, "conftest"), Status::Failed);
        let f = r
            .stages
            .iter()
            .find(|s| s.id == "conftest")
            .unwrap()
            .findings
            .iter()
            .find(|f| f.message.contains("privileged"))
            .expect("the policy's finding");
        assert_eq!(
            (f.severity.as_str(), f.file.as_str()),
            ("error", "deploy/chart")
        );
        assert!(r.blockers.contains(&"conftest".to_string()));
        let accepted: HashSet<String> = [f.key.clone()].into_iter().collect();
        let again = run(
            &ctx(root, "deploy/chart", plans.path(), &accepted),
            &mut |_: &Stage| {},
        );
        assert_eq!(status(&again, "conftest"), Status::Ok);
        assert!(!again.blockers.contains(&"conftest".to_string()));
    }
    // trivy renders the chart itself: its findings point at the template's own line
    if on_path("trivy") {
        let t = r.stages.iter().find(|s| s.id == "trivy").unwrap();
        let f = t
            .findings
            .iter()
            .find(|f| f.message.contains("privilege") || f.rule.contains("KSV-0001"))
            .unwrap_or_else(|| panic!("trivy said nothing: {:#?}", t));
        assert_eq!(f.file, "deploy/chart/templates/deployment.yaml");
        assert!(f.line > 0, "{f:#?}");
    }
    // checkov renders into a folder of its own: the chart's name never shows up in a path
    if on_path("checkov") {
        let c = r.stages.iter().find(|s| s.id == "checkov").unwrap();
        assert!(!c.findings.is_empty(), "{c:#?}");
        for f in &c.findings {
            assert!(
                f.file.starts_with("deploy/chart/templates/") && !f.file.contains("/shop/"),
                "{f:#?}"
            );
        }
    }
}

/// A chart that does not render fails, and says what to do when its dependencies are not vendored.
#[test]
fn a_chart_that_does_not_render_fails() {
    if !on_path("helm") {
        eprintln!("skipped: no helm");
        return;
    }
    let d = chart_project();
    let root = d.path();
    let plans = tempfile::tempdir().unwrap();
    let none = HashSet::new();
    // a template that reads a value that is not there
    std::fs::write(
        root.join("deploy/chart/templates/broken.yaml"),
        "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: {{ .Values.nope.deep }}\n",
    )
    .unwrap();
    let r = run(
        &ctx(root, "deploy/chart", plans.path(), &none),
        &mut |_: &Stage| {},
    );
    assert_eq!(status(&r, "template"), Status::Failed, "{:#?}", r.stages);
    assert_eq!(status(&r, "lint"), Status::Failed, "{:#?}", r.stages);
    assert!(r.blocked && r.blockers.contains(&"template".to_string()));
    // the scanners have nothing to read: conftest says so instead of passing
    assert_eq!(
        status(&r, "conftest"),
        if on_path("conftest") {
            Status::Skipped
        } else {
            Status::NotInstalled
        }
    );

    // dependencies that are not vendored: the hint says how to fetch them
    std::fs::remove_file(root.join("deploy/chart/templates/broken.yaml")).unwrap();
    let mut chart = CHART.to_string();
    chart.push_str("dependencies:\n  - name: redis\n    version: \"20.0.0\"\n    repository: https://charts.example/charts\n");
    std::fs::write(root.join("deploy/chart/Chart.yaml"), chart).unwrap();
    let r = run(
        &ctx(root, "deploy/chart", plans.path(), &none),
        &mut |_: &Stage| {},
    );
    let t = r.stages.iter().find(|s| s.id == "template").unwrap();
    assert_eq!(t.status, Status::Failed);
    assert!(
        t.hint
            .as_deref()
            .unwrap_or("")
            .contains("helm dependency build"),
        "{t:#?}"
    );
}

// ───── Terragrunt (ADR-0015 O5): a fake `terragrunt` and `tofu`, as the documentation says they behave ─────

/// A project with a unit whose module is elsewhere, the file it includes, and tools that write what they were called with
/// to `calls`. `init` leaves a lock file in the unit and the module's copy (with a local state) in the cache.
#[cfg(unix)]
struct Grunt {
    dir: tempfile::TempDir,
    plans: tempfile::TempDir,
    script: PathBuf,
    _bin: tempfile::TempDir,
}

#[cfg(unix)]
impl Grunt {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let bin = tempfile::tempdir().unwrap();
        let r = dir.path();
        std::fs::create_dir_all(r.join("live/prod/app")).unwrap();
        std::fs::create_dir_all(r.join("modules/app")).unwrap();
        std::fs::write(r.join("root.hcl"), "remote_state {}\n").unwrap();
        std::fs::write(
            r.join("live/prod/app/terragrunt.hcl"),
            "include \"root\" {\n  path = find_in_parent_folders(\"root.hcl\")\n}\n\nterraform {\n  source = \"../../../modules/app\"\n}\n",
        )
        .unwrap();
        std::fs::write(
            r.join("modules/app/main.tf"),
            "resource \"terraform_data\" \"a\" {}\n",
        )
        .unwrap();
        let script = bin.path().join("tool.sh");
        std::fs::write(
            &script,
            r#"tool=$1; shift
echo "$tool $* | bootstrap=$TG_BACKEND_BOOTSTRAP forward=$TG_TF_FORWARD_STDOUT ask=$TG_NON_INTERACTIVE" >> "$CALLS"
copy=.terragrunt-cache/h1/h2
[ -f "$CALLS.fail-$1" ] && { echo "it failed: $1" >&2; exit 1; }
case "$1" in
  init) mkdir -p $copy/.terraform; echo locked > .terraform.lock.hcl
        echo '{"backend":{"type":"local"}}' > $copy/.terraform/terraform.tfstate
        echo '{"ID":"l1","Who":"ana","Operation":"plan","Created":"now"}' > $copy/.terraform.tfstate.lock.info
        echo "Initializing the backend..." ;;
  validate) [ $tool = terragrunt ] && echo "Initializing..."; echo '{"valid":true,"diagnostics":[]}' ;;
  state) echo '{"version":4,"serial":7,"lineage":"l","resources":[{"mode":"managed","type":"terraform_data","name":"a","instances":[{"attributes":{"id":"i-1"}}]}]}' ;;
  plan) for a in "$@"; do case "$a" in -out=*) echo reviewed > "${a#-out=}" ;; esac; done ;;
  show) [ $tool = terragrunt ] && echo "a line of the tool"; echo '{"resource_changes":[{"address":"terraform_data.a","change":{"actions":["update"],"before":{"input":"1"},"after":{"input":"2"}}}],"resource_drift":[{"address":"terraform_data.d","change":{"actions":["update"],"before":{},"after":{}}}]}' ;;
esac
"#,
        )
        .unwrap();
        Grunt {
            dir,
            plans: tempfile::tempdir().unwrap(),
            script,
            _bin: bin,
        }
    }
    fn calls(&self) -> String {
        std::fs::read_to_string(self.script.with_extension("calls")).unwrap_or_default()
    }
    fn fail(&self, sub: &str, on: bool) {
        let f = PathBuf::from(format!(
            "{}.fail-{sub}",
            self.script.with_extension("calls").display()
        ));
        if on {
            std::fs::write(f, "").unwrap();
        } else {
            std::fs::remove_file(f).unwrap();
        }
    }
    fn with<T>(&self, has: &dyn Fn(&str) -> bool, f: impl FnOnce(&Ctx) -> T) -> T {
        self.within("live/prod/app", has, f)
    }
    fn within<T>(&self, dir: &str, has: &dyn Fn(&str) -> bool, f: impl FnOnce(&Ctx) -> T) -> T {
        let accepted: HashSet<String> = [drift_key(dir, "terraform_data.d")].into_iter().collect();
        let calls = self.script.with_extension("calls");
        let cmd = |tool: &str| {
            let mut c = Command::new("sh");
            c.arg(&self.script).arg(tool).env("CALLS", &calls);
            c
        };
        f(&Ctx {
            root: self.dir.path(),
            dir,
            target: None,
            plans: self.plans.path(),
            accepted: &accepted,
            cmd: &cmd,
            has,
        })
    }
}

#[cfg(unix)]
#[test]
fn a_terragrunt_unit_runs_every_stage_through_terragrunt() {
    let g = Grunt::new();
    let root = g.dir.path();
    let has = |t: &str| ["terragrunt", "tofu", "trivy", "checkov"].contains(&t);
    assert_eq!(
        crate::ops::iac_dirs(root),
        vec!["live/prod/app", "modules/app"]
    );
    assert_eq!(crate::ops::tf_dirs(root), crate::ops::iac_dirs(root));
    let r = g.with(&has, |c| run(c, &mut |_: &Stage| {}));
    assert_eq!(
        (r.kind.as_str(), r.tool.as_str()),
        ("terragrunt", "terragrunt")
    );
    assert_eq!(
        r.stages.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(),
        ORDER.to_vec()
    );
    assert!(!r.blocked, "{r:#?}");
    for (id, st) in [
        ("init", Status::Ok),
        ("fmt", Status::Ok),
        ("validate", Status::Ok),
        ("rules", Status::Ok),
        ("tflint", Status::Skipped),
        // installed, but there is no `.tf` here to read: never green
        ("checkov", Status::Skipped),
        ("trivy", Status::Skipped),
        ("state", Status::Ok),
        ("plan", Status::Ok),
        ("drift", Status::Ok),
    ] {
        assert_eq!(status(&r, id), st, "{id}: {:#?}", r.stages);
    }
    let p = r.plan.as_ref().unwrap();
    assert_eq!((p.change, p.drift.len()), (1, 1));
    let found = &r.stages.iter().find(|s| s.id == "drift").unwrap().findings[0];
    assert_eq!(found.file, "live/prod/app/terragrunt.hcl");
    // only Terragrunt ran, never asking and never creating the state's bucket
    let calls = g.calls();
    assert!(calls.contains("terragrunt hcl fmt --check --file terragrunt.hcl"));
    assert!(
        calls.lines().all(|l| l.starts_with("terragrunt ")
            && l.ends_with("bootstrap=false forward=true ask=true")),
        "{calls}"
    );

    // the apply is Terragrunt's, of the reviewed file (the lock file `init` wrote does not count as an edit)
    let apply = || apply_command(root, "live/prod/app", &r.id, g.plans.path());
    let a = apply().unwrap();
    assert_eq!(a.tool, "terragrunt");
    assert!(
        a.command
            .starts_with("cd live/prod/app && terragrunt apply -input=false "),
        "{}",
        a.command
    );
    assert_eq!(std::fs::read_to_string(&a.plan_file).unwrap(), "reviewed\n");
    // an edit in what the unit takes from elsewhere asks for a new plan
    for f in ["root.hcl", "modules/app/main.tf"] {
        let before = std::fs::read_to_string(root.join(f)).unwrap();
        std::fs::write(root.join(f), format!("{before}# edited\n")).unwrap();
        assert!(
            apply().unwrap_err().contains("configuration changed"),
            "{f}"
        );
        std::fs::write(root.join(f), before).unwrap();
    }
    assert!(apply().is_ok());

    // the state and its lock are the ones of the copy Terragrunt works in
    let st = g.with(&has, state);
    assert!(st.ok && st.lock_readable, "{st:?}");
    assert_eq!((st.tool.as_str(), st.serial), ("terragrunt", Some(7)));
    assert_eq!(st.lock.unwrap().who, "ana");
    assert_eq!(g.with(&has, drift).unwrap(), vec!["terraform_data.d"]);
}

/// The first `init` of a folder with a provider writes `.terraform.lock.hcl`. It is part of what the plan was made from,
/// not an edit made after it: the first plan can be applied, and a lock file that changes later still refuses it.
#[cfg(unix)]
#[test]
fn the_first_plan_of_a_folder_can_be_applied() {
    let g = Grunt::new();
    let (root, dir) = (g.dir.path(), "modules/app");
    let lock = root.join(dir).join(".terraform.lock.hcl");
    assert!(!lock.exists());
    let r = g.within(dir, &|t| t == "tofu", |c| run(c, &mut |_: &Stage| {}));
    assert_eq!((r.kind.as_str(), r.tool.as_str()), ("terraform", "tofu"));
    assert!(lock.exists() && !r.blocked, "{r:#?}");
    let apply = || apply_command(root, dir, &r.id, g.plans.path());
    assert_eq!(apply().map(|a| a.tool), Ok("tofu".to_string()));
    std::fs::write(&lock, "another version\n").unwrap();
    assert!(apply().unwrap_err().contains("configuration changed"));
}

#[cfg(unix)]
#[test]
fn a_failed_terragrunt_stage_blocks_and_a_missing_one_never_falls_back_to_tofu() {
    let g = Grunt::new();
    let has = |t: &str| ["terragrunt", "tofu"].contains(&t);
    for (sub, stage) in [("hcl", "fmt"), ("init", "init"), ("plan", "plan")] {
        g.fail(sub, true);
        let r = g.with(&has, |c| run(c, &mut |_: &Stage| {}));
        assert!(
            r.blocked && r.blockers.contains(&stage.to_string()),
            "{sub}: {:?}",
            r.blockers
        );
        let s = r.stages.iter().find(|s| s.id == stage).unwrap();
        assert!(s.detail.contains("it failed"), "{s:?}");
        assert!(apply_command(g.dir.path(), "live/prod/app", &r.id, g.plans.path()).is_err());
        g.fail(sub, false);
    }

    let before = g.calls();
    for has in [&|t: &str| t == "tofu", &|t: &str| t == "terragrunt"] as [&dyn Fn(&str) -> bool; 2]
    {
        let r = g.with(has, |c| run(c, &mut |_: &Stage| {}));
        assert!(r.blocked && r.stages.is_empty(), "{r:?}");
        assert!(r.notes.contains("Install"), "{}", r.notes);
        assert!(!g.with(has, state).ok);
        assert!(g.with(has, drift).is_err());
    }
    assert_eq!(g.calls(), before, "nothing ran");
}

/// The same with a `.tf` beside the `terragrunt.hcl`: OpenTofu formats it, and the scanners have something to read.
#[cfg(unix)]
#[test]
fn a_unit_with_its_own_tf_files_is_scanned_and_its_inputs_are_checked() {
    let g = Grunt::new();
    let unit = g.dir.path().join("live/prod/app");
    std::fs::write(unit.join("main.tf"), "").unwrap();
    std::fs::write(
        unit.join("terragrunt.hcl"),
        "inputs = {\n  password = \"hunter2-not-real\"\n}\n",
    )
    .unwrap();
    let has = |t: &str| ["terragrunt", "tofu", "trivy"].contains(&t);
    let r = g.with(&has, |c| run(c, &mut |_: &Stage| {}));
    assert_eq!(r.kind, "terragrunt");
    assert_eq!(status(&r, "trivy"), Status::Ok);
    assert!(g.calls().contains("tofu fmt -check"));
    let f = &r.stages.iter().find(|s| s.id == "rules").unwrap().findings;
    assert_eq!(
        (f[0].file.as_str(), f[0].line),
        ("live/prod/app/terragrunt.hcl", 2)
    );
    assert!(r.blockers.contains(&"rules".to_string()));
}
