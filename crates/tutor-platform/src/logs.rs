//! The logs source (r23, NOTAS-r23 point 3(b) — the part the metrics source left open): Loki, read-only.
//!
//! - **Where:** the `loki` endpoint of [`crate::metrics::METRICS_FILE`] — the slot the metrics source already
//!   declares — with the same three ways to authenticate (`none`, `keychain`, `vault`) and the same client, so a
//!   token is read here, in the backend, and never reaches the UI.
//! - **Which streams are a service's:** `.dxtutor/slo.json`, next to the SLO that already names the service:
//!   `logs` is its LogQL stream selector (`{app="web"}`) and the optional `logErrors` the line filter that tells
//!   an error apart (`|= "level=error"`). **Nothing is guessed:** a service without a selector is reported as not
//!   checked, with why; without `logErrors` the check counts EVERY line and says so, instead of inventing what an
//!   error looks like in that project's logs.
//! - **Incidents:** how many lines each service logged in the hour before the incident opened and since 15 minutes
//!   before it opened, plus the last few lines — the shape the metrics check already uses on the timeline.
//! - Only GETs on `/loki/api/v1/…`; nothing here writes to Loki. Every log line that leaves this module goes
//!   through the project's redaction first (a log line is the likeliest place for a secret to surface).

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::keychain::Store;
use crate::metrics::{self, Api, Slo, Unconnected, METRICS_FILE, SLO_FILE};
use crate::sources::Source;

/// Shown wherever the logs source is not configured.
pub const CONFIGURE_HINT: &str = concat!(
    "Add loki to .dxtutor/metrics.json: {\"loki\": {\"url\": \"http://localhost:3100\", \"auth\": {\"kind\": ",
    "\"none\"}}} — auth kind \"keychain\" (set the token in Ops › Data sources) or \"vault\" (addr, mount, path, ",
    "field); then, per service in .dxtutor/slo.json, \"logs\": \"{app=\\\"web\\\"}\" and optionally \"logErrors\": ",
    "\"|= \\\"level=error\\\"\""
);

const QUERY: &str = "/loki/api/v1/query";
const RANGE: &str = "/loki/api/v1/query_range";
const BUILDINFO: &str = "/loki/api/v1/status/buildinfo";

/// Sample lines per service on an incident's timeline.
pub const SAMPLE_LINES: usize = 3;
/// A sample line is cut here (the timeline is for reading, not for a whole stack trace).
pub const LINE_CHARS: usize = 200;

fn off(notes: impl Into<String>, hint: Option<&str>) -> Unconnected {
    Unconnected {
        notes: notes.into(),
        hint: hint.map(String::from),
    }
}

// ───── the connection ─────

/// Loki connected, with the services that declare a log selector.
#[derive(Debug)]
pub struct Live {
    pub api: Api,
    pub version: String,
    /// every SLO of the project (a service without `logs` is reported, not dropped)
    pub slos: Vec<Slo>,
}

impl Live {
    /// The services that declare a selector, in the order of the file.
    pub fn with_selector(&self) -> Vec<&Slo> {
        self.slos.iter().filter(|s| selector(s).is_some()).collect()
    }
}

/// A service's stream selector, when it declares one.
pub fn selector(s: &Slo) -> Option<&str> {
    s.logs.as_deref().map(str::trim).filter(|q| !q.is_empty())
}

/// A service's error filter, when it declares one.
pub fn error_filter(s: &Slo) -> Option<&str> {
    s.log_errors
        .as_deref()
        .map(str::trim)
        .filter(|q| !q.is_empty())
}

/// The project's Loki, connected and answering.
pub fn live(store: &dyn Store, root: &Path) -> Result<Live, Unconnected> {
    let cfg = match metrics::load_config(root) {
        Ok(Some(c)) => c,
        Ok(None) => return Err(off("not connected", Some(CONFIGURE_HINT))),
        Err(e) => return Err(off(e, Some(CONFIGURE_HINT))),
    };
    let Some(ep) = cfg.loki.clone() else {
        return Err(off(
            format!("{METRICS_FILE} has no loki"),
            Some(CONFIGURE_HINT),
        ));
    };
    let api = metrics::connect(store, &ep, "loki")?;
    let version = version(&api).map_err(|e| off(e, None))?;
    let slos = metrics::load_slos(root).map_err(|e| off(e, None))?;
    Ok(Live { api, version, slos })
}

/// Loki's version. GOTCHA measured against Loki 3.7.11: unlike Prometheus, which wraps the same path, Loki
/// answers `buildinfo` with the BARE object (`{"version": "3.7.11", …}`) — no `{status, data}` envelope, the
/// one its query API does use. Reading it through [`Api::get`] called every real Loki «not connected», so it
/// is read as a body and both shapes are accepted (a gateway in front of it may wrap the answer). A missing
/// version is `?` rather than a failure — what matters is that the endpoint answered at all.
pub fn version(api: &Api) -> Result<String, String> {
    let d = api.get_body(BUILDINFO, &[])?;
    let v = d["version"]
        .as_str()
        .or_else(|| d["data"]["version"].as_str());
    Ok(v.unwrap_or("?").to_string())
}

/// The `logs` data source as Ops shows it.
pub fn source(store: &dyn Store, root: &Path) -> Source {
    match live(store, root) {
        Ok(l) => {
            let n = l.with_selector().len();
            Source {
                kind: "logs".into(),
                connected: true,
                via: Some(format!(
                    "Loki {} at {}, read-only{}",
                    l.version,
                    l.api.url,
                    match l.api.auth {
                        "keychain" => " (token in the keychain)",
                        "vault" => " (token from Vault)",
                        _ => "",
                    }
                )),
                notes: if n == 0 {
                    format!("no service in {SLO_FILE} declares a log selector")
                } else {
                    String::new()
                },
                hint: (n == 0).then(|| CONFIGURE_HINT.to_string()),
            }
        }
        Err(u) => Source {
            kind: "logs".into(),
            connected: false,
            via: None,
            notes: u.notes,
            hint: u.hint,
        },
    }
}

// ───── the queries ─────

/// `{app="web"} |= "level=error"` — the selector with the filter, when there is one.
pub fn stream(sel: &str, filter: Option<&str>) -> String {
    match filter {
        Some(f) => format!("{sel} {f}"),
        None => sel.to_string(),
    }
}

/// How many lines the stream had in `window` ending at `at` (unix seconds; `None`: now). `None`: no streams.
pub fn count(
    api: &Api,
    sel: &str,
    filter: Option<&str>,
    window: &str,
    at: Option<f64>,
) -> Result<Option<f64>, String> {
    let q = format!("sum(count_over_time({}[{window}]))", stream(sel, filter));
    api.scalar_on(QUERY, &q, at)
}

/// The newest lines of the stream between `start_ms` and `end_ms`, masked and cut. Newest first.
pub fn sample(
    api: &Api,
    sel: &str,
    filter: Option<&str>,
    start_ms: i64,
    end_ms: i64,
    limit: usize,
) -> Result<Vec<String>, String> {
    if limit == 0 {
        return Ok(vec![]);
    }
    let (start, end) = (
        format!("{}", (start_ms.max(0) as i128) * 1_000_000),
        format!("{}", (end_ms.max(0) as i128) * 1_000_000),
    );
    let lim = limit.to_string();
    let d = api.get(
        RANGE,
        &[
            ("query", stream(sel, filter).as_str()),
            ("start", &start),
            ("end", &end),
            ("limit", &lim),
            ("direction", "backward"),
        ],
    )?;
    let mut xs: Vec<(i128, String)> = vec![];
    for s in d["result"].as_array().into_iter().flatten() {
        for v in s["values"].as_array().into_iter().flatten() {
            let ts = v[0]
                .as_str()
                .and_then(|t| t.parse::<i128>().ok())
                .unwrap_or(0);
            if let Some(line) = v[1].as_str() {
                xs.push((ts, line.to_string()));
            }
        }
    }
    xs.sort_by_key(|a| std::cmp::Reverse(a.0));
    xs.truncate(limit);
    Ok(xs.into_iter().map(|(_, l)| show(&l)).collect())
}

/// A log line as it may leave the backend: redacted first, then cut on a character boundary.
pub fn show(line: &str) -> String {
    let masked = tutor_protect::redact::current().mask(line.trim_end());
    let one = masked.replace(['\n', '\r', '\t'], " ");
    if one.chars().count() <= LINE_CHARS {
        return one;
    }
    let cut: String = one.chars().take(LINE_CHARS).collect();
    format!("{cut}…")
}

fn num(x: f64) -> String {
    format!("{x:.0}")
}

/// What the logs say about an incident opened at `opened_ms`: per service with a selector, the lines in the hour
/// before it opened and since 15 minutes before, the last few lines, and — because an incident records what was
/// NOT checked too — one line naming the services that declare no selector.
pub fn incident_lines(l: &Live, opened_ms: i64, now_ms: i64) -> Vec<String> {
    let opened = opened_ms as f64 / 1000.0;
    let since_s = ((now_ms - opened_ms) / 1000).max(0) + 900;
    let since = format!("{since_s}s");
    let mut out = vec![];
    for s in l.with_selector() {
        let sel = selector(s).unwrap_or_default();
        let filter = error_filter(s);
        let what = if filter.is_some() {
            "error lines"
        } else {
            "lines"
        };
        let before = count(&l.api, sel, filter, "1h", Some(opened - 900.0));
        let after = count(&l.api, sel, filter, &since, None);
        match (before, after) {
            (Ok(b), Ok(a)) => {
                let show_n = |x: Option<f64>| x.map(num).unwrap_or_else(|| "no".into());
                out.push(format!(
                    "logs · {}: {} {what} in the hour before, {} since 15 min before it opened{} (Loki {})",
                    s.name,
                    show_n(b),
                    show_n(a),
                    if filter.is_none() {
                        format!(", counting every line — no logErrors filter in {SLO_FILE}")
                    } else {
                        String::new()
                    },
                    l.api.url
                ));
            }
            (Err(e), _) | (_, Err(e)) => {
                out.push(format!("logs · {}: the query failed: {e}", s.name));
                continue;
            }
        }
        match sample(
            &l.api,
            sel,
            filter,
            opened_ms - 900_000,
            now_ms,
            SAMPLE_LINES,
        ) {
            Ok(lines) if lines.is_empty() => {}
            Ok(lines) => out.extend(
                lines
                    .into_iter()
                    .map(|x| format!("logs · {} · {x}", s.name)),
            ),
            Err(e) => out.push(format!(
                "logs · {}: the lines could not be read: {e}",
                s.name
            )),
        }
    }
    let without: Vec<&str> = l
        .slos
        .iter()
        .filter(|s| selector(s).is_none())
        .map(|s| s.name.as_str())
        .collect();
    if !without.is_empty() {
        out.push(format!(
            "logs · not checked: {} {} no log selector in {SLO_FILE}",
            without.join(", "),
            if without.len() == 1 { "has" } else { "have" }
        ));
    }
    out
}

// ───── what Ops shows ─────

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceLogs {
    pub service: String,
    pub selector: Option<String>,
    pub error_filter: Option<String>,
    /// lines in the last hour (`None`: no streams, or not checked)
    pub last_hour: Option<f64>,
    pub notes: String,
}

/// Everything Ops shows about the logs source.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub configured: bool,
    pub url: Option<String>,
    pub auth: Option<String>,
    pub connected: bool,
    pub version: Option<String>,
    pub notes: String,
    pub hint: Option<String>,
    pub services: Vec<ServiceLogs>,
}

pub fn overview(store: &dyn Store, root: &Path) -> Overview {
    let cfg = metrics::load_config(root).ok().flatten();
    let ep = cfg.as_ref().and_then(|c| c.loki.clone());
    let mut o = Overview {
        configured: ep.is_some(),
        url: ep
            .as_ref()
            .map(|e| e.url.trim().trim_end_matches('/').to_string()),
        auth: ep.as_ref().map(|e| e.auth.kind().to_string()),
        ..Default::default()
    };
    let l = match live(store, root) {
        Ok(l) => l,
        Err(u) => {
            o.notes = u.notes;
            o.hint = u.hint;
            return o;
        }
    };
    o.connected = true;
    o.version = Some(l.version.clone());
    for s in &l.slos {
        let Some(sel) = selector(s) else {
            o.services.push(ServiceLogs {
                service: s.name.clone(),
                selector: None,
                error_filter: None,
                last_hour: None,
                notes: format!("no log selector in {SLO_FILE}"),
            });
            continue;
        };
        let filter = error_filter(s);
        let (last_hour, notes) = match count(&l.api, sel, filter, "1h", None) {
            Ok(Some(n)) => (Some(n), String::new()),
            Ok(None) => (None, "no lines in the last hour".into()),
            Err(e) => (None, e),
        };
        o.services.push(ServiceLogs {
            service: s.name.clone(),
            selector: Some(sel.to_string()),
            error_filter: filter.map(String::from),
            last_hour,
            notes,
        });
    }
    if l.with_selector().is_empty() {
        o.notes = format!("no service in {SLO_FILE} declares a log selector");
        o.hint = Some(CONFIGURE_HINT.to_string());
    }
    o
}

#[cfg(test)]
mod tests;
