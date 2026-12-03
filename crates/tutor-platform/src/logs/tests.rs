//! The logs source against a fake Loki: what it reads, what it refuses to guess, and that no log line leaves
//! this module with a secret in it.
use std::sync::Mutex;

use super::*;
use crate::keychain::MemStore;
use crate::metrics::testkit::{decode, fake_raw};

/// The buildinfo answer of a REAL Loki (measured against 3.7.11): the bare object, with no `{status, data}`
/// envelope — unlike Prometheus, and unlike Loki's own query API. The fake said the envelope once, and every
/// real Loki came back «not connected» because of it.
const BUILD: &str =
    "{\"version\":\"3.5.1\",\"revision\":\"56f8c86a\",\"branch\":\"release-3.5.x\"}";
/// What a gateway that wraps the answer would say; read just as well.
const BUILD_WRAPPED: &str = "{\"status\":\"success\",\"data\":{\"version\":\"3.5.1\"}}";

fn vector(n: f64) -> String {
    format!("{{\"status\":\"success\",\"data\":{{\"resultType\":\"vector\",\"result\":[{{\"metric\":{{}},\"value\":[1,\"{n}\"]}}]}}}}")
}

const NO_STREAMS: &str =
    "{\"status\":\"success\",\"data\":{\"resultType\":\"streams\",\"result\":[]}}";

fn streams(lines: &[(&str, &str)]) -> String {
    let vs: Vec<String> = lines
        .iter()
        .map(|(ts, l)| format!("[\"{ts}\",{}]", serde_json::to_string(l).unwrap()))
        .collect();
    format!(
        "{{\"status\":\"success\",\"data\":{{\"resultType\":\"streams\",\"result\":[{{\"stream\":{{\"app\":\"web\"}},\"values\":[{}]}}]}}}}",
        vs.join(",")
    )
}

fn param(qs: &str, k: &str) -> String {
    qs.split('&')
        .find_map(|kv| kv.strip_prefix(&format!("{k}=")))
        .map(decode)
        .unwrap_or_default()
}

/// A project with these two files (either may be `""` — then it is not written).
fn project(metrics_json: &str, slo_json: &str) -> tempfile::TempDir {
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(d.path().join(".dxtutor")).unwrap();
    if !metrics_json.is_empty() {
        std::fs::write(d.path().join(METRICS_FILE), metrics_json).unwrap();
    }
    if !slo_json.is_empty() {
        std::fs::write(d.path().join(SLO_FILE), slo_json).unwrap();
    }
    d
}

fn cfg(url: &str) -> String {
    format!("{{\"loki\":{{\"url\":\"{url}\",\"auth\":{{\"kind\":\"none\"}}}}}}")
}

fn slo_with(logs: &str) -> String {
    format!(
        "{{\"services\":[{{\"name\":\"web\",\"objective\":99.9,\"errors\":\"e[$window]\",\"total\":\"t[$window]\"{logs}}}]}}"
    )
}

/// What the fake Loki was asked, in order.
#[derive(Default)]
struct Seen(Mutex<Vec<(String, String)>>);

impl Seen {
    fn push(&self, path: &str, qs: &str) {
        self.0.lock().unwrap().push((path.into(), qs.into()));
    }
    fn of(&self, path: &str) -> Vec<String> {
        self.0
            .lock()
            .unwrap()
            .iter()
            .filter(|(p, _)| p == path)
            .map(|(_, q)| q.clone())
            .collect()
    }
}

#[test]
fn without_loki_the_source_is_not_connected_and_says_how_to_connect_it() {
    let store = MemStore::default();
    let d = project("", "");
    let s = source(&store, d.path());
    assert_eq!((s.kind.as_str(), s.connected), ("logs", false));
    assert_eq!(s.notes, "not connected");
    assert!(s.hint.unwrap().contains("loki"));
    let o = overview(&store, d.path());
    assert!(!o.configured && !o.connected && o.url.is_none());
    // a project with metrics but no loki says exactly that
    let d = project("{\"prometheus\":{\"url\":\"http://127.0.0.1:9\"}}", "");
    let s = source(&store, d.path());
    assert!(!s.connected);
    assert!(s.notes.contains("has no loki"), "{}", s.notes);
}

#[test]
fn an_unreachable_loki_is_not_connected_and_says_so() {
    // port 9 (discard) with nothing listening on this host
    let d = project(&cfg("http://127.0.0.1:9"), "");
    let s = source(&MemStore::default(), d.path());
    assert!(!s.connected);
    assert!(s.notes.contains("is not reachable"), "{}", s.notes);
}

#[test]
fn the_source_names_the_loki_its_version_and_where_the_token_came_from() {
    let seen = std::sync::Arc::new(Seen::default());
    let (s2, auth_seen) = (seen.clone(), std::sync::Arc::new(Mutex::new(String::new())));
    let a2 = auth_seen.clone();
    let url = fake_raw(move |path, qs, auth| {
        s2.push(path, qs);
        *a2.lock().unwrap() = auth.to_string();
        (200, BUILD.to_string())
    });
    let store = MemStore::default();
    store
        .set(&crate::metrics::token_account(&url), "lokitok")
        .unwrap();
    let d = project(
        &format!("{{\"loki\":{{\"url\":\"{url}\",\"auth\":{{\"kind\":\"keychain\"}}}}}}"),
        "",
    );
    let s = source(&store, d.path());
    assert!(s.connected, "{s:?}");
    let via = s.via.unwrap();
    assert!(via.contains("Loki 3.5.1 at "), "{via}");
    assert!(via.contains("read-only (token in the keychain)"), "{via}");
    // the version came from the buildinfo path, with the bearer token
    assert_eq!(seen.of("/loki/api/v1/status/buildinfo").len(), 1);
    assert_eq!(*auth_seen.lock().unwrap(), "Bearer lokitok");
    // and with no service declaring a selector, it says so instead of guessing one
    assert!(s.notes.contains("declares a log selector"), "{}", s.notes);
}

/// The shape of the buildinfo answer: the bare object a real Loki sends, and the envelope a gateway in front
/// of it may add. Reading the first one through the query envelope was the bug the real Loki found.
#[test]
fn the_version_is_read_bare_as_a_real_loki_sends_it_and_wrapped_as_a_gateway_may() {
    for (what, body) in [("bare", BUILD), ("wrapped", BUILD_WRAPPED)] {
        let b = body.to_string();
        let url = fake_raw(move |_, _, _| (200, b.clone()));
        let store = MemStore::default();
        let d = project(&cfg(&url), "");
        let l = live(&store, d.path()).unwrap_or_else(|e| panic!("{what}: {e:?}"));
        assert_eq!(l.version, "3.5.1", "{what}");
        let s = source(&store, d.path());
        assert!(s.connected, "{what}: {s:?}");
    }
}

#[test]
fn a_service_without_a_selector_is_reported_never_guessed() {
    let url = fake_raw(|path, _, _| {
        if path.ends_with("buildinfo") {
            (200, BUILD.to_string())
        } else {
            panic!("nothing else may be asked: {path}");
        }
    });
    let d = project(&cfg(&url), &slo_with(""));
    let store = MemStore::default();
    let l = live(&store, d.path()).unwrap();
    assert_eq!(l.slos.len(), 1);
    assert!(l.with_selector().is_empty());
    let lines = incident_lines(&l, 1_700_000_000_000, 1_700_000_600_000);
    assert_eq!(
        lines,
        vec!["logs · not checked: web has no log selector in .dxtutor/slo.json"]
    );
    let o = overview(&store, d.path());
    assert!(o.connected && o.services.len() == 1);
    assert_eq!(o.services[0].selector, None);
    assert_eq!(o.services[0].notes, "no log selector in .dxtutor/slo.json");
    assert!(o.notes.contains("declares a log selector"));
}

#[test]
fn a_logs_field_that_is_not_a_stream_selector_is_refused_when_the_file_is_read() {
    let d = project("", &slo_with(",\"logs\":\"app=web\""));
    let e = crate::metrics::load_slos(d.path()).unwrap_err();
    assert!(e.contains("LogQL stream selector"), "{e}");
    assert!(e.contains("starts with {"), "{e}");
    // the right shape loads
    let d = project("", &slo_with(",\"logs\":\"{app=\\\"web\\\"}\""));
    let s = crate::metrics::load_slos(d.path()).unwrap();
    assert_eq!(selector(&s[0]), Some("{app=\"web\"}"));
}

#[test]
fn the_incident_check_counts_before_and_since_and_brings_the_last_lines() {
    let seen = std::sync::Arc::new(Seen::default());
    let s2 = seen.clone();
    let url = fake_raw(move |path, qs, _| {
        s2.push(path, qs);
        let q = param(qs, "query");
        match path {
            p if p.ends_with("buildinfo") => (200, BUILD.to_string()),
            "/loki/api/v1/query" if q.contains("[1h]") => (200, vector(12.0)),
            "/loki/api/v1/query" => (200, vector(340.0)),
            "/loki/api/v1/query_range" => (
                200,
                // out of order on purpose: the newest line must come first
                streams(&[
                    ("1700000100000000000", "level=error older"),
                    ("1700000300000000000", "level=error newest"),
                    ("1700000200000000000", "level=error middle"),
                ]),
            ),
            p => panic!("unexpected path {p}"),
        }
    });
    let d = project(
        &cfg(&url),
        &slo_with(",\"logs\":\"{app=\\\"web\\\"}\",\"logErrors\":\"|= \\\"level=error\\\"\""),
    );
    let l = live(&MemStore::default(), d.path()).unwrap();
    let lines = incident_lines(&l, 1_700_000_000_000, 1_700_000_600_000);
    assert_eq!(
        lines[0],
        format!("logs · web: 12 error lines in the hour before, 340 since 15 min before it opened (Loki {url})")
    );
    assert_eq!(
        &lines[1..],
        [
            "logs · web · level=error newest",
            "logs · web · level=error middle",
            "logs · web · level=error older",
        ]
    );
    // the queries, as sent: the selector with its filter, and the sample asked backwards and capped
    let counts = seen.of("/loki/api/v1/query");
    assert_eq!(counts.len(), 2);
    assert_eq!(
        param(&counts[0], "query"),
        "sum(count_over_time({app=\"web\"} |= \"level=error\"[1h]))"
    );
    // the hour before is asked AT 15 minutes before it opened, the «since» window at now
    assert_eq!(param(&counts[0], "time"), "1699999100.000");
    assert_eq!(
        param(&counts[1], "query"),
        "sum(count_over_time({app=\"web\"} |= \"level=error\"[1500s]))"
    );
    assert_eq!(param(&counts[1], "time"), "");
    let range = seen.of("/loki/api/v1/query_range");
    assert_eq!(range.len(), 1);
    assert_eq!(param(&range[0], "direction"), "backward");
    assert_eq!(param(&range[0], "limit"), "3");
    assert_eq!(param(&range[0], "start"), "1699999100000000000");
    assert_eq!(param(&range[0], "end"), "1700000600000000000");
    assert_eq!(
        param(&range[0], "query"),
        "{app=\"web\"} |= \"level=error\""
    );
}

#[test]
fn without_an_error_filter_every_line_is_counted_and_the_line_says_so() {
    let url = fake_raw(|path, qs, _| match path {
        p if p.ends_with("buildinfo") => (200, BUILD.to_string()),
        "/loki/api/v1/query" => {
            assert_eq!(
                param(qs, "query"),
                "sum(count_over_time({app=\"web\"}[1h]))".replace(
                    "1h",
                    if param(qs, "time").is_empty() {
                        "1500s"
                    } else {
                        "1h"
                    }
                )
            );
            (200, vector(7.0))
        }
        _ => (200, NO_STREAMS.to_string()),
    });
    let d = project(&cfg(&url), &slo_with(",\"logs\":\"{app=\\\"web\\\"}\""));
    let l = live(&MemStore::default(), d.path()).unwrap();
    let lines = incident_lines(&l, 1_700_000_000_000, 1_700_000_600_000);
    assert_eq!(lines.len(), 1, "no streams: no sample lines — {lines:?}");
    assert!(
        lines[0].contains("7 lines in the hour before"),
        "{}",
        lines[0]
    );
    assert!(
        lines[0].contains("counting every line — no logErrors filter in .dxtutor/slo.json"),
        "{}",
        lines[0]
    );
}

#[test]
fn a_secret_in_a_log_line_never_leaves_this_module() {
    tutor_protect::redact::learn_values(["lokitestsecret-7f3a91".to_string()]);
    let url = fake_raw(|path, _, _| match path {
        p if p.ends_with("buildinfo") => (200, BUILD.to_string()),
        "/loki/api/v1/query" => (200, vector(1.0)),
        _ => (
            200,
            streams(&[(
                "1700000300000000000",
                "level=error DATABASE_URL=postgres://u:lokitestsecret-7f3a91@db/app",
            )]),
        ),
    });
    let d = project(&cfg(&url), &slo_with(",\"logs\":\"{app=\\\"web\\\"}\""));
    let l = live(&MemStore::default(), d.path()).unwrap();
    let lines = incident_lines(&l, 1_700_000_000_000, 1_700_000_600_000);
    let sample = lines.iter().find(|x| x.contains("DATABASE_URL")).unwrap();
    assert!(
        !sample.contains("lokitestsecret-7f3a91"),
        "the secret reached the timeline: {sample}"
    );
}

#[test]
fn a_sample_line_is_one_line_and_cut() {
    let long = format!("a\tb\nc {}", "x".repeat(LINE_CHARS * 2));
    let s = show(&long);
    assert!(!s.contains('\n') && !s.contains('\t'), "{s}");
    assert_eq!(s.chars().count(), LINE_CHARS + 1, "cut plus the ellipsis");
    assert!(s.ends_with('…'));
    assert_eq!(show("  plain  "), "  plain");
    assert_eq!(stream("{a=\"b\"}", None), "{a=\"b\"}");
    assert_eq!(stream("{a=\"b\"}", Some("|= \"x\"")), "{a=\"b\"} |= \"x\"");
}
