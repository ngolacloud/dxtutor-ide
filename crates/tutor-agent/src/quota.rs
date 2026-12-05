//! Quotas dos fornecedores, lidas de onde eles as dizem (fase 4b da UI de agentes).
//!
//! Duas fontes, nenhuma pede uma credencial a ninguém:
//! - os cabeçalhos de limite de CADA resposta do modelo ao Co-Dev — os documentados da Anthropic
//!   (`anthropic-ratelimit-{requests,tokens,input-tokens,output-tokens}-{limit,remaining,reset}`, a hora em
//!   RFC 3339) e os do formato OpenAI (`x-ratelimit-{limit,remaining,reset}-{requests,tokens}`, a reposição em
//!   duração: `6m0s`, `20ms`). O provedor que tem uma chave de quota ([`Anthropic::with_quota`],
//!   [`OpenAiCompat::with_quota`]) guarda a última leitura no registo do processo ([`observe`]); uma
//!   resposta 429 também conta (é quando mais interessa saber quando repõe).
//! - os limites do plano que o Codex CLI grava nas suas sessões (`token_count` com `rate_limits`: `primary` e
//!   `secondary`, `used_percent`, `window_minutes`, `resets_at` — ou, nas versões antigas,
//!   `resets_in_seconds` contado da hora da linha): [`codex_line`] lê UMA linha; quem procura o ficheiro é o
//!   anfitrião.
//!
//! Nada aqui adivinha: uma janela sem números não entra, e a hora de leitura vai sempre junto.
//!
//! [`Anthropic::with_quota`]: crate::anthropic::Anthropic::with_quota
//! [`OpenAiCompat::with_quota`]: crate::openai::OpenAiCompat::with_quota

use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::sync::Mutex;

/// Uma janela de limite.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Window {
    /// `requests`, `tokens`, `input_tokens`, `output_tokens` (por minuto, da API) ou `primary`/`secondary`
    /// (as janelas do plano do Codex CLI, com `minutes`)
    pub id: String,
    /// a duração da janela, quando a fonte a diz
    pub minutes: Option<i64>,
    pub limit: Option<u64>,
    pub remaining: Option<u64>,
    /// gasto, 0–100 (pode passar de 100 no Codex)
    pub used_percent: Option<f64>,
    /// quando repõe (segundos desde 1970)
    pub resets_at: Option<i64>,
}

/// O que uma fonte disse da última vez.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    /// o provedor do Co-Dev (`claude`, `codex`, `gemini`, `gateway`) ou `codex-cli`
    pub source: String,
    /// `headers` (a última resposta) ou `session` (o ficheiro de sessão do Codex CLI)
    pub origin: &'static str,
    pub windows: Vec<Window>,
    /// quando se leu (segundos desde 1970)
    pub read_at: i64,
    /// a resposta era um 429 (o limite foi atingido)
    pub limited: bool,
    /// o plano, quando a fonte o diz (o Codex CLI)
    pub plan: Option<String>,
}

static LAST: Mutex<BTreeMap<String, Snapshot>> = Mutex::new(BTreeMap::new());

/// Agora, em segundos desde 1970.
pub fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// Guarda o que os cabeçalhos de uma resposta dizem (nada, se não disserem nada).
pub fn observe(source: &str, status: u16, header: &dyn Fn(&str) -> Option<String>) {
    let now = now_secs();
    let windows = from_headers(header, now);
    if windows.is_empty() {
        return;
    }
    let snap = Snapshot {
        source: source.to_string(),
        origin: "headers",
        windows,
        read_at: now,
        limited: status == 429,
        plan: None,
    };
    if let Ok(mut m) = LAST.lock() {
        m.insert(source.to_string(), snap);
    }
}

/// O que o processo viu nas respostas, por fonte.
pub fn observed() -> Vec<Snapshot> {
    LAST.lock()
        .map(|m| m.values().cloned().collect())
        .unwrap_or_default()
}

/// As janelas dos cabeçalhos de uma resposta: os da Anthropic e os do formato OpenAI.
pub fn from_headers(header: &dyn Fn(&str) -> Option<String>, now: i64) -> Vec<Window> {
    let num = |name: &str| header(name).and_then(|v| v.trim().parse::<u64>().ok());
    let mut out = Vec::new();
    for (id, key) in [
        ("requests", "requests"),
        ("tokens", "tokens"),
        ("input_tokens", "input-tokens"),
        ("output_tokens", "output-tokens"),
    ] {
        let limit = num(&format!("anthropic-ratelimit-{key}-limit"));
        let remaining = num(&format!("anthropic-ratelimit-{key}-remaining"));
        let resets_at =
            header(&format!("anthropic-ratelimit-{key}-reset")).and_then(|v| rfc3339(v.trim()));
        push(&mut out, id, limit, remaining, resets_at);
    }
    for id in ["requests", "tokens"] {
        if out.iter().any(|w| w.id == id) {
            continue; // um gateway pode mandar os dois formatos: o da Anthropic ganha
        }
        let limit = num(&format!("x-ratelimit-limit-{id}"));
        let remaining = num(&format!("x-ratelimit-remaining-{id}"));
        let resets_at = header(&format!("x-ratelimit-reset-{id}"))
            .and_then(|v| duration_secs(v.trim()))
            .map(|s| now + s.ceil() as i64);
        push(&mut out, id, limit, remaining, resets_at);
    }
    out
}

fn push(
    out: &mut Vec<Window>,
    id: &str,
    limit: Option<u64>,
    remaining: Option<u64>,
    resets_at: Option<i64>,
) {
    if limit.is_none() && remaining.is_none() {
        return;
    }
    let used_percent = match (limit, remaining) {
        (Some(l), Some(r)) if l > 0 => {
            Some(((l.saturating_sub(r)) as f64 / l as f64 * 1000.0).round() / 10.0)
        }
        _ => None,
    };
    out.push(Window {
        id: id.to_string(),
        minutes: None,
        limit,
        remaining,
        used_percent,
        resets_at,
    });
}

/// Os limites do plano numa linha de sessão do Codex CLI (`None` se a linha não os tem).
pub fn codex_line(line: &str) -> Option<Snapshot> {
    if !line.contains("rate_limits") {
        return None;
    }
    let v: Value = serde_json::from_str(line).ok()?;
    let payload = if v["payload"].is_object() {
        &v["payload"]
    } else {
        &v
    };
    if payload["type"].as_str() != Some("token_count") {
        return None;
    }
    let rl = &payload["rate_limits"];
    if !rl.is_object() {
        return None;
    }
    let at = v["timestamp"].as_str().and_then(rfc3339);
    let mut windows = Vec::new();
    for id in ["primary", "secondary"] {
        let w = &rl[id];
        let Some(used) = w["used_percent"].as_f64() else {
            continue;
        };
        let resets_at = w["resets_at"]
            .as_i64()
            .or_else(|| Some(at? + w["resets_in_seconds"].as_i64()?));
        windows.push(Window {
            id: id.to_string(),
            minutes: w["window_minutes"].as_i64(),
            limit: None,
            remaining: None,
            used_percent: Some(used),
            resets_at,
        });
    }
    if windows.is_empty() {
        return None;
    }
    Some(Snapshot {
        source: "codex-cli".into(),
        origin: "session",
        windows,
        read_at: at.unwrap_or(0),
        limited: rl["rate_limit_reached_type"].as_str().is_some(),
        plan: rl["plan_type"].as_str().map(str::to_string),
    })
}

/// Os limites do plano mais recentes que o Codex CLI gravou: a sessão mais nova de
/// `<codex_home>/sessions/AAAA/MM/DD/rollout-*.jsonl` (as pastas dos últimos dias, a mais nova primeiro), lida só
/// do fim (256 KB) e só a última linha com `rate_limits`. Uma sessão com mais de 8 dias já não diz nada da janela
/// semanal: fica de fora. Os `.zst` (comprimidos) não se lêem. Só lê: nada sai daqui senão os números.
pub fn codex_latest(codex_home: &std::path::Path, now: i64) -> Option<Snapshot> {
    use std::io::{Read, Seek, SeekFrom};
    const MAX_AGE: i64 = 8 * 24 * 3600;
    const TAIL: u64 = 256 * 1024;
    let sorted_dirs = |p: &std::path::Path| -> Vec<std::path::PathBuf> {
        let mut v: Vec<_> = std::fs::read_dir(p)
            .into_iter()
            .flatten()
            .flatten()
            .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
            .filter(|e| {
                e.file_name()
                    .to_str()
                    .is_some_and(|n| n.bytes().all(|b| b.is_ascii_digit()))
            })
            .map(|e| e.path())
            .collect();
        v.sort();
        v.reverse();
        v
    };
    let mut days = Vec::new();
    'all: for y in sorted_dirs(&codex_home.join("sessions")) {
        for m in sorted_dirs(&y) {
            for d in sorted_dirs(&m) {
                days.push(d);
                if days.len() >= 9 {
                    break 'all;
                }
            }
        }
    }
    let mut files: Vec<(i64, std::path::PathBuf)> = days
        .iter()
        .flat_map(|d| std::fs::read_dir(d).into_iter().flatten().flatten())
        .filter(|e| {
            let n = e.file_name();
            let n = n.to_string_lossy();
            n.starts_with("rollout-") && n.ends_with(".jsonl")
        })
        .filter_map(|e| {
            let meta = e.metadata().ok()?;
            if !meta.is_file() {
                return None;
            }
            let mtime = meta
                .modified()
                .ok()?
                .duration_since(std::time::UNIX_EPOCH)
                .ok()?
                .as_secs() as i64;
            (now - mtime <= MAX_AGE).then(|| (mtime, e.path()))
        })
        .collect();
    files.sort_by_key(|a| std::cmp::Reverse(a.0));
    for (_, path) in files.into_iter().take(5) {
        let Ok(mut f) = std::fs::File::open(&path) else {
            continue;
        };
        let len = f.metadata().map(|m| m.len()).unwrap_or(0);
        let start = len.saturating_sub(TAIL);
        if f.seek(SeekFrom::Start(start)).is_err() {
            continue;
        }
        let mut buf = Vec::new();
        if f.take(TAIL).read_to_end(&mut buf).is_err() {
            continue;
        }
        let text = String::from_utf8_lossy(&buf);
        // a primeira linha de um pedaço do meio pode vir cortada: o parse dela falha e salta-se
        if let Some(s) = text.lines().rev().find_map(codex_line) {
            if now - s.read_at <= MAX_AGE {
                return Some(s);
            }
        }
    }
    None
}

/// `2025-01-01T12:00:30Z`, `2025-01-01T12:00:30.123+01:00` → segundos desde 1970.
pub fn rfc3339(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() < 20
        || b[4] != b'-'
        || b[7] != b'-'
        || !matches!(b[10], b'T' | b't' | b' ')
        || b[13] != b':'
        || b[16] != b':'
    {
        return None;
    }
    let n = |r: std::ops::Range<usize>| s.get(r)?.parse::<i64>().ok();
    let (y, mo, d, h, mi, se) = (
        n(0..4)?,
        n(5..7)?,
        n(8..10)?,
        n(11..13)?,
        n(14..16)?,
        n(17..19)?,
    );
    if !(1..=12).contains(&mo) || !(1..=31).contains(&d) || h > 23 || mi > 59 || se > 60 {
        return None;
    }
    let mut rest = &s[19..];
    if let Some(r) = rest.strip_prefix('.') {
        let k = r.find(|c: char| !c.is_ascii_digit()).unwrap_or(r.len());
        rest = &r[k..];
    }
    let offset = match rest {
        "Z" | "z" => 0,
        o if o.len() == 6 && (o.starts_with('+') || o.starts_with('-')) && &o[3..4] == ":" => {
            let v = o[1..3].parse::<i64>().ok()? * 3600 + o[4..6].parse::<i64>().ok()? * 60;
            if o.starts_with('-') {
                -v
            } else {
                v
            }
        }
        _ => return None,
    };
    // dias desde 1970 (algoritmo de Howard Hinnant, calendário gregoriano)
    let y2 = if mo <= 2 { y - 1 } else { y };
    let era = y2.div_euclid(400);
    let yoe = y2 - era * 400;
    let mp = (mo + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    Some(days * 86_400 + h * 3600 + mi * 60 + se - offset)
}

/// `1h2m3.5s`, `6m0s`, `20ms`, `0.5s`, `12` (segundos) → segundos.
pub fn duration_secs(s: &str) -> Option<f64> {
    if s.is_empty() {
        return None;
    }
    if let Ok(v) = s.parse::<f64>() {
        return (v >= 0.0).then_some(v);
    }
    let mut total = 0.0;
    let mut rest = s;
    while !rest.is_empty() {
        let k = rest.find(|c: char| !(c.is_ascii_digit() || c == '.'))?;
        if k == 0 {
            return None;
        }
        let v: f64 = rest[..k].parse().ok()?;
        rest = &rest[k..];
        let (mult, len) = if rest.starts_with("ms") {
            (0.001, 2)
        } else if rest.starts_with('h') {
            (3600.0, 1)
        } else if rest.starts_with('m') {
            (60.0, 1)
        } else if rest.starts_with('s') {
            (1.0, 1)
        } else {
            return None;
        };
        total += v * mult;
        rest = &rest[len..];
    }
    Some(total)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn h(pairs: &[(&str, &str)]) -> impl Fn(&str) -> Option<String> {
        let m: HashMap<String, String> = pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect();
        move |k: &str| m.get(k).cloned()
    }

    #[test]
    fn the_anthropic_headers_become_windows() {
        let get = h(&[
            ("anthropic-ratelimit-requests-limit", "50"),
            ("anthropic-ratelimit-requests-remaining", "49"),
            ("anthropic-ratelimit-requests-reset", "2025-01-01T00:00:30Z"),
            ("anthropic-ratelimit-input-tokens-limit", "40000"),
            ("anthropic-ratelimit-input-tokens-remaining", "10000"),
            (
                "anthropic-ratelimit-input-tokens-reset",
                "2025-01-01T01:00:30+01:00",
            ),
            ("anthropic-ratelimit-output-tokens-remaining", "7000"),
        ]);
        let w = from_headers(&get, 0);
        assert_eq!(w.len(), 3);
        assert_eq!(w[0].id, "requests");
        assert_eq!(w[0].used_percent, Some(2.0));
        assert_eq!(w[0].resets_at, Some(1_735_689_630));
        assert_eq!(w[1].id, "input_tokens");
        assert_eq!(w[1].used_percent, Some(75.0));
        assert_eq!(w[1].resets_at, Some(1_735_689_630), "the offset counts");
        assert_eq!(w[2].id, "output_tokens");
        assert_eq!(
            (w[2].limit, w[2].remaining, w[2].used_percent),
            (None, Some(7000), None),
            "no limit, no percentage"
        );
    }

    #[test]
    fn the_openai_headers_and_their_durations() {
        let get = h(&[
            ("x-ratelimit-limit-requests", "500"),
            ("x-ratelimit-remaining-requests", "125"),
            ("x-ratelimit-reset-requests", "1m30s"),
            ("x-ratelimit-limit-tokens", "30000"),
            ("x-ratelimit-remaining-tokens", "29000"),
            ("x-ratelimit-reset-tokens", "20ms"),
        ]);
        let w = from_headers(&get, 1000);
        assert_eq!(w.len(), 2);
        assert_eq!(
            (w[0].id.as_str(), w[0].used_percent, w[0].resets_at),
            ("requests", Some(75.0), Some(1090))
        );
        assert_eq!((w[1].id.as_str(), w[1].resets_at), ("tokens", Some(1001)));
        assert!(from_headers(&h(&[("content-type", "text/event-stream")]), 0).is_empty());
        assert_eq!(duration_secs("1h2m3.5s"), Some(3723.5));
        assert_eq!(duration_secs("6m0s"), Some(360.0));
        assert_eq!(duration_secs("12"), Some(12.0));
        assert_eq!(duration_secs("soon"), None);
        assert_eq!(duration_secs("5x"), None);
        assert_eq!(rfc3339("2024-02-29T23:59:59Z"), Some(1_709_251_199));
        assert_eq!(rfc3339("2025-01-01T00:00:00.123Z"), Some(1_735_689_600));
        assert_eq!(rfc3339("yesterday"), None);
        assert_eq!(rfc3339("2025-13-01T00:00:00Z"), None);
    }

    #[test]
    fn a_response_is_recorded_per_source_and_a_429_says_limited() {
        observe(
            "test-quota-src",
            429,
            &h(&[
                ("x-ratelimit-limit-requests", "10"),
                ("x-ratelimit-remaining-requests", "0"),
            ]),
        );
        observe("test-quota-none", 200, &h(&[]));
        let all = observed();
        let s = all
            .iter()
            .find(|s| s.source == "test-quota-src")
            .expect("recorded");
        assert!(s.limited);
        assert_eq!(s.windows[0].used_percent, Some(100.0));
        assert!(
            all.iter().all(|s| s.source != "test-quota-none"),
            "nothing said, nothing recorded"
        );
    }

    #[test]
    fn the_codex_cli_session_line_gives_the_plan_windows() {
        let new = r#"{"timestamp":"2025-11-20T10:00:00.000Z","type":"event_msg","payload":{"type":"token_count","info":null,"rate_limits":{"limit_id":"codex","primary":{"used_percent":42.5,"window_minutes":300,"resets_at":1763643600},"secondary":{"used_percent":12.0,"window_minutes":10080,"resets_at":1764000000},"credits":null,"plan_type":"plus","rate_limit_reached_type":null}}}"#;
        let s = codex_line(new).expect("parsed");
        assert_eq!(s.source, "codex-cli");
        assert_eq!(s.plan.as_deref(), Some("plus"));
        assert_eq!(s.read_at, 1_763_632_800);
        assert_eq!(s.windows.len(), 2);
        assert_eq!(
            (
                s.windows[0].minutes,
                s.windows[0].used_percent,
                s.windows[0].resets_at
            ),
            (Some(300), Some(42.5), Some(1_763_643_600))
        );
        assert!(!s.limited);
        // the older format: resets_in_seconds from the line's time
        let old = r#"{"timestamp":"2025-09-01T00:00:00Z","type":"event_msg","payload":{"type":"token_count","info":{},"rate_limits":{"primary":{"used_percent":100.0,"window_minutes":300,"resets_in_seconds":600},"secondary":null,"rate_limit_reached_type":"primary"}}}"#;
        let o = codex_line(old).expect("parsed");
        assert_eq!(o.windows.len(), 1);
        assert_eq!(
            o.windows[0].resets_at,
            Some(rfc3339("2025-09-01T00:00:00Z").unwrap() + 600)
        );
        assert!(o.limited);
        assert!(codex_line(
            r#"{"type":"event_msg","payload":{"type":"token_count","rate_limits":null}}"#
        )
        .is_none());
        assert!(codex_line(
            r#"{"type":"response_item","payload":{"type":"message","content":"rate_limits"}}"#
        )
        .is_none());
        assert!(codex_line("not json rate_limits").is_none());
    }
    #[test]
    fn the_newest_codex_session_is_read_from_its_end() {
        let home = tempfile::tempdir().unwrap();
        let line = |at: &str, used: f64| {
            format!(
                r#"{{"timestamp":"{at}","type":"event_msg","payload":{{"type":"token_count","rate_limits":{{"primary":{{"used_percent":{used},"window_minutes":300,"resets_at":1}},"plan_type":"pro"}}}}}}"#
            )
        };
        let now = now_secs();
        let iso = |t: i64| {
            // the line's time is what matters for the age; write it as RFC 3339 from seconds
            let days = t.div_euclid(86_400);
            let secs = t.rem_euclid(86_400);
            let (y, m, d) = civil(days);
            format!(
                "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z",
                secs / 3600,
                secs / 60 % 60,
                secs % 60
            )
        };
        let day = home.path().join("sessions/2026/12/04");
        std::fs::create_dir_all(&day).unwrap();
        let older = home.path().join("sessions/2026/12/03");
        std::fs::create_dir_all(&older).unwrap();
        // a big session: the plan line is at the end, after more than the tail of noise
        let noise = format!(
            "{}\n",
            r#"{"type":"response_item","payload":{"type":"message","content":"x"}}"#
        )
        .repeat(5000);
        let body = format!(
            "{}\n{noise}{}\n{}\n",
            line(&iso(now - 50), 10.0),
            line(&iso(now - 20), 33.5),
            r#"{"type":"turn_context"}"#
        );
        std::fs::write(day.join("rollout-a.jsonl"), body).unwrap();
        std::fs::write(
            older.join("rollout-b.jsonl"),
            format!("{}\n", line(&iso(now - 10), 99.0)),
        )
        .unwrap();
        std::fs::write(day.join("rollout-c.jsonl.zst"), "compressed").unwrap();
        // the newest by mtime is rollout-b (written last); make rollout-a the newest
        let f = std::fs::File::options()
            .append(true)
            .open(day.join("rollout-a.jsonl"))
            .unwrap();
        f.set_modified(std::time::SystemTime::now() + std::time::Duration::from_secs(5))
            .unwrap();
        let s = codex_latest(home.path(), now + 5).expect("found");
        assert_eq!(
            s.windows[0].used_percent,
            Some(33.5),
            "the last plan line of the newest session"
        );
        assert_eq!(s.plan.as_deref(), Some("pro"));
        // too old: nothing
        assert!(codex_latest(home.path(), now + 9 * 24 * 3600).is_none());
        assert!(codex_latest(&home.path().join("nowhere"), now).is_none());
    }

    fn civil(z: i64) -> (i64, i64, i64) {
        let z = z + 719_468;
        let era = z.div_euclid(146_097);
        let doe = z - era * 146_097;
        let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let d = doy - (153 * mp + 2) / 5 + 1;
        let m = if mp < 10 { mp + 3 } else { mp - 9 };
        (yoe + era * 400 + i64::from(m <= 2), m, d)
    }
}
