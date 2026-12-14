//! PII — personal data leaves for a model as a placeholder and comes back as itself.
//!
//! Before any request leaves for a model ([`crate::redact::guard_json`] / [`crate::redact::guard_body`], the same
//! last step that masks the secrets), each email, phone number, IBAN, card number, Angolan NIF and BI, and Brazilian
//! CPF and CNPJ is replaced by a stable placeholder (`{{PII_EMAIL_1_a3f9}}`); the model works with the placeholder,
//! and what it answers — the text, the tool calls, the streamed pieces — gets the real values back on this machine
//! ([`restore`], [`restore_json`], [`Restorer`]) before anything reads it.
//!
//! - **The map never leaves the process.** It lives in memory only (not on disk, not in the session log, not in the
//!   audit log — which only says how many and of what kind), with a per-process tag in every placeholder so a text
//!   that happens to contain one (these docs) is never "restored". The same value is always the same placeholder in
//!   one run, so the requests of a conversation keep their prompt cache.
//! - **Secrets are not pseudonymized:** they are masked for good ([`crate::redact`]), before this runs.
//! - **Only what validates:** an IBAN passes mod-97 with the country's length, a card number the Luhn check with a real
//!   issuer prefix, a CPF/CNPJ its check digits; an Angolan NIF (no public check digit) and a number without the
//!   international prefix only next to a word that says what it is (`NIF`, `tel`, `telefone`, `phone`…). Ordinary code
//!   — timestamps, ids, versions, `pkg@1.2.3`, `git@github.com` — is left alone.
//! - **The model's own reasoning is not touched:** a `thinking` block is signed by the provider; changing a byte of it
//!   (either way) would make the next request fail. It never holds the real values (the model never saw them).

use std::collections::HashMap;
use std::sync::{OnceLock, RwLock};

use regex::Regex;
use serde::Serialize;
use serde_json::Value;

/// What a value is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Email,
    Phone,
    Iban,
    Card,
    /// Angola's tax number (an individual's is the BI number; a company's has 10 digits).
    Nif,
    /// Angola's identity card number.
    Bi,
    /// Brazil's individual tax number.
    Cpf,
    /// Brazil's company tax number.
    Cnpj,
}

impl Kind {
    pub fn tag(self) -> &'static str {
        match self {
            Kind::Email => "EMAIL",
            Kind::Phone => "PHONE",
            Kind::Iban => "IBAN",
            Kind::Card => "CARD",
            Kind::Nif => "NIF",
            Kind::Bi => "BI",
            Kind::Cpf => "CPF",
            Kind::Cnpj => "CNPJ",
        }
    }
}

/// One value found in a text: its byte range and what it is.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Found {
    pub start: usize,
    pub end: usize,
    pub kind: Kind,
    /// Found only because a word next to it says what it is (`NIF: …`, `tel …`): the same value elsewhere in this
    /// run is replaced too, word or no word.
    pub by_word: bool,
}

/* ───────────── detection ───────────── */

struct Detector {
    kind: Kind,
    re: Regex,
    /// The value is capture group 1 (the rest is the word that says what it is).
    group: bool,
    valid: fn(&str) -> bool,
}

fn detectors() -> &'static [Detector] {
    static D: OnceLock<Vec<Detector>> = OnceLock::new();
    D.get_or_init(|| {
        let d = |kind, p: &str, group, valid: fn(&str) -> bool| Detector {
            kind,
            re: Regex::new(p).expect("pii pattern"),
            group,
            valid,
        };
        vec![
            d(Kind::Email, r"(?i)\b[a-z0-9][a-z0-9._%+\-]{0,63}@(?:[a-z0-9](?:[a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}\b", false, email_ok),
            d(Kind::Iban, r"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,32}", false, |_| true),
            d(Kind::Card, r"\b\d(?:[ \-]?\d){12,18}\b", false, card_ok),
            d(Kind::Bi, r"\b\d{9}[A-Z]{2}\d{3}\b", false, |_| true),
            d(Kind::Nif, r#"(?i)\b(?:NIF|contribuinte)\b\s*(?:n\.?[ºo°]?\.?\s*)?[:=]?\s*["']?(\d{9}[A-Z]{2}\d{3}|\d{10})\b"#, true, |_| true),
            d(Kind::Cpf, r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b", false, cpf_ok),
            d(Kind::Cpf, r#"(?i)\bCPF\b\s*(?:n\.?[ºo°]?\.?\s*)?[:=]?\s*["']?(\d{11})\b"#, true, cpf_ok),
            d(Kind::Cnpj, r"\b\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}\b", false, cnpj_ok),
            d(Kind::Cnpj, r#"(?i)\bCNPJ\b\s*(?:n\.?[ºo°]?\.?\s*)?[:=]?\s*["']?(\d{14})\b"#, true, cnpj_ok),
            // international: `+244 923 456 789`, `+55 (11) 91234-5678` — not part of a word, a number or a version
            d(Kind::Phone, r#"(?:^|[\s(\[{<:;,='"`])(\+\d[\d \-.()]{6,22}\d)"#, true, phone_ok),
            // an Angolan mobile as people write it: `923 456 789`
            d(Kind::Phone, r"\b9[1-9]\d[ \-]\d{3}[ \-]\d{3}\b", false, |_| true),
            // a Brazilian number as people write it: `(11) 91234-5678`
            d(Kind::Phone, r"\(\d{2}\) ?9?\d{4}-\d{4}\b", false, |_| true),
            // any number next to the word that says it is one
            d(Kind::Phone, r#"(?i)\b(?:tel|telef|telefone|telem[oó]vel|telem|phone|mobile|cell|whatsapp|contacto|contato)\b\.?\s*(?:n\.?[ºo°]?\.?\s*)?[:=]?\s*["']?(\d[\d \-]{7,16}\d)"#, true, phone_ok),
        ]
    })
}

/// Domains that are never a person's address (documentation, tests, this machine) and names that are not a mailbox
/// (`git@github.com:…`, `icon@2x.png`).
fn email_ok(s: &str) -> bool {
    let Some((local, domain)) = s.rsplit_once('@') else {
        return false;
    };
    let d = domain.to_ascii_lowercase();
    let tld = d.rsplit('.').next().unwrap_or("");
    const FILES: &[&str] = &[
        "png", "jpg", "jpeg", "gif", "svg", "webp", "ico", "js", "mjs", "ts", "tsx", "jsx", "css",
        "scss", "rs", "py", "go", "md", "json", "html", "txt", "lock", "toml", "yaml", "yml",
        "wasm", "map",
    ];
    if FILES.contains(&tld) || matches!(tld, "test" | "invalid" | "localhost" | "example" | "local")
    {
        return false;
    }
    let base = d.split('.').rev().take(2).collect::<Vec<_>>();
    if base.len() == 2 && base[1] == "example" {
        return false;
    }
    !matches!(local.to_ascii_lowercase().as_str(), "git")
}

fn digits(s: &str) -> Vec<u32> {
    s.chars().filter_map(|c| c.to_digit(10)).collect()
}

fn phone_ok(s: &str) -> bool {
    (8..=15).contains(&digits(s).len())
}

fn luhn(d: &[u32]) -> bool {
    let sum: u32 = d
        .iter()
        .rev()
        .enumerate()
        .map(|(i, &x)| {
            if i % 2 == 1 {
                let y = x * 2;
                if y > 9 {
                    y - 9
                } else {
                    y
                }
            } else {
                x
            }
        })
        .sum();
    sum.is_multiple_of(10)
}

fn card_ok(s: &str) -> bool {
    let d = digits(s);
    let n = d.len();
    let lead = |k: usize| d.iter().take(k).fold(0u32, |a, &x| a * 10 + x);
    let issuer = match d.first() {
        Some(4) => matches!(n, 13 | 16 | 19),
        Some(5) => n == 16 && (51..=55).contains(&lead(2)),
        Some(2) => n == 16 && (2221..=2720).contains(&lead(4)),
        Some(3) => match lead(2) {
            34 | 37 => n == 15,
            35 => (16..=19).contains(&n),
            30 | 36 | 38 => (14..=19).contains(&n),
            _ => false,
        },
        Some(6) => {
            (16..=19).contains(&n)
                && (lead(4) == 6011 || lead(2) == 65 || (644..=649).contains(&lead(3)))
        }
        _ => false,
    };
    issuer && luhn(&d) && d.iter().any(|&x| x != d[0])
}

fn cpf_ok(s: &str) -> bool {
    let d = digits(s);
    if d.len() != 11 || d.iter().all(|&x| x == d[0]) {
        return false;
    }
    let check = |k: usize| {
        let sum: u32 = (0..k).map(|i| d[i] * (k as u32 + 1 - i as u32)).sum();
        let r = (sum * 10) % 11;
        if r == 10 {
            0
        } else {
            r
        }
    };
    check(9) == d[9] && check(10) == d[10]
}

fn cnpj_ok(s: &str) -> bool {
    let d = digits(s);
    if d.len() != 14 || d.iter().all(|&x| x == d[0]) {
        return false;
    }
    let check = |k: usize| {
        let w: Vec<u32> = if k == 12 {
            vec![5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        } else {
            vec![6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        };
        let sum: u32 = (0..k).map(|i| d[i] * w[i]).sum();
        let r = sum % 11;
        if r < 2 {
            0
        } else {
            11 - r
        }
    };
    check(12) == d[12] && check(13) == d[13]
}

/// The length of an IBAN in each country that has one (ISO 13616 registry).
fn iban_len(country: &str) -> Option<usize> {
    Some(match country {
        "AO" | "PT" | "MZ" | "CV" | "ST" | "GW" | "LY" => 25,
        "BR" | "PS" | "QA" | "UA" | "EG" => 29,
        "AD" | "CZ" | "ES" | "MD" | "PK" | "RO" | "SA" | "SE" | "SK" | "TN" | "VG" => 24,
        "AE" | "GI" | "IL" | "TL" | "IQ" => 23,
        "AL" | "AZ" | "CY" | "DO" | "GT" | "HU" | "LB" | "PL" | "BY" | "SV" => 28,
        "AT" | "BA" | "EE" | "KZ" | "LT" | "XK" => 20,
        "BE" => 16,
        "BG" | "BH" | "CR" | "DE" | "GB" | "GE" | "IE" | "ME" | "RS" => 22,
        "CH" | "HR" | "LI" | "LV" => 21,
        "DK" | "FI" | "FO" | "GL" | "NL" | "SD" => 18,
        "FR" | "GR" | "IT" | "MC" | "MR" | "SM" => 27,
        "IS" | "TR" => 26,
        "JO" | "KW" | "MU" => 30,
        "LU" => 20,
        "MK" | "SI" => 19,
        "MT" | "SC" => 31,
        "NO" => 15,
        "LC" => 32,
        _ => return None,
    })
}

fn mod97(iban: &str) -> bool {
    let r = format!("{}{}", &iban[4..], &iban[..4]);
    let mut acc: u64 = 0;
    for c in r.chars() {
        let v = match c.to_digit(36) {
            Some(v) => v as u64,
            None => return false,
        };
        acc = if v >= 10 {
            (acc * 100 + v) % 97
        } else {
            (acc * 10 + v) % 97
        };
    }
    acc == 1
}

/// The IBAN at the start of `s` (spaces allowed between groups): its byte length in `s`, cut at the country's length
/// — the pattern may have run on into the next word.
fn iban_at(s: &str) -> Option<usize> {
    let want = iban_len(s.get(..2)?)?;
    let mut compact = String::new();
    for (i, c) in s.char_indices() {
        if c == ' ' {
            continue;
        }
        compact.push(c);
        if compact.len() == want {
            return mod97(&compact).then_some(i + c.len_utf8());
        }
    }
    None
}

/// Every personal value in `text`, in order, never overlapping (the earliest wins, then the longest).
pub fn find(text: &str) -> Vec<Found> {
    let mut all = vec![];
    for det in detectors() {
        for c in det.re.captures_iter(text) {
            let Some(m) = (if det.group { c.get(1) } else { c.get(0) }) else {
                continue;
            };
            let (start, mut end) = (m.start(), m.end());
            if det.kind == Kind::Iban {
                match iban_at(&text[start..end]) {
                    Some(n) => end = start + n,
                    None => continue,
                }
            } else if !(det.valid)(m.as_str()) {
                continue;
            }
            all.push(Found {
                start,
                end,
                kind: det.kind,
                by_word: det.group,
            });
        }
    }
    without_overlaps(all)
}

fn without_overlaps(mut all: Vec<Found>) -> Vec<Found> {
    all.sort_by(|a, b| a.start.cmp(&b.start).then(b.end.cmp(&a.end)));
    let mut out: Vec<Found> = vec![];
    for f in all {
        if out.last().is_none_or(|l| f.start >= l.end) {
            out.push(f);
        }
    }
    out
}

/* ───────────── the map ───────────── */

/// How many different values one run keeps a placeholder for. Past it, a new value is masked for good (`••••`) —
/// never sent as it is.
pub const MAX_VALUES: usize = 50_000;

struct Vault {
    tag: String,
    to_token: HashMap<String, String>,
    to_value: HashMap<String, String>,
    next: HashMap<Kind, u32>,
    by_kind: HashMap<Kind, usize>,
    /// The values that were found by their word ([`Found::by_word`]).
    by_word: Vec<(String, Kind)>,
}

impl Vault {
    fn new(tag: String) -> Self {
        Vault {
            tag,
            to_token: HashMap::new(),
            to_value: HashMap::new(),
            next: HashMap::new(),
            by_kind: HashMap::new(),
            by_word: vec![],
        }
    }

    /// The placeholder of `value`, and whether it is new.
    fn token(&mut self, kind: Kind, value: &str) -> Option<(String, bool)> {
        if let Some(t) = self.to_token.get(value) {
            return Some((t.clone(), false));
        }
        if self.to_token.len() >= MAX_VALUES {
            return None;
        }
        let n = self.next.entry(kind).or_insert(0);
        *n += 1;
        let t = format!("{{{{PII_{}_{}_{}}}}}", kind.tag(), n, self.tag);
        self.to_token.insert(value.to_string(), t.clone());
        self.to_value.insert(t.clone(), value.to_string());
        *self.by_kind.entry(kind).or_insert(0) += 1;
        Some((t, true))
    }
}

fn process_tag() -> String {
    use std::hash::{BuildHasher, Hasher};
    let mut h = std::collections::hash_map::RandomState::new().build_hasher();
    h.write_u32(std::process::id());
    if let Ok(t) = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) {
        h.write_u128(t.as_nanos());
    }
    format!("{:04x}", h.finish() & 0xffff)
}

fn vault() -> &'static RwLock<Vault> {
    static V: OnceLock<RwLock<Vault>> = OnceLock::new();
    V.get_or_init(|| RwLock::new(Vault::new(process_tag())))
}

/// What one call replaced.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Outcome {
    /// Values replaced (the same value twice counts twice).
    pub replaced: usize,
    /// The kinds of the values seen for the first time in this run.
    pub new: Vec<Kind>,
}

impl Outcome {
    fn add(&mut self, o: Outcome) {
        self.replaced += o.replaced;
        self.new.extend(o.new);
    }
}

/// `text` with every personal value replaced by its placeholder.
pub fn pseudonymize(text: &str) -> (String, Outcome) {
    let mut found = find(text);
    let mut o = Outcome::default();
    let Ok(mut v) = vault().write() else {
        // a poisoned lock never lets a value through
        return (
            mask_all(text, &found),
            Outcome {
                replaced: found.len(),
                new: vec![],
            },
        );
    };
    // a value found by its word once is replaced wherever it appears later, word or no word
    for f in found.iter().filter(|f| f.by_word) {
        let value = &text[f.start..f.end];
        if !v.by_word.iter().any(|(x, _)| x == value) {
            v.by_word.push((value.to_string(), f.kind));
        }
    }
    let mut extra = vec![];
    for (value, kind) in &v.by_word {
        for (i, _) in text.match_indices(value.as_str()) {
            let end = i + value.len();
            let alnum = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric());
            if !alnum(text[..i].chars().next_back()) && !alnum(text[end..].chars().next()) {
                extra.push(Found {
                    start: i,
                    end,
                    kind: *kind,
                    by_word: true,
                });
            }
        }
    }
    if !extra.is_empty() {
        found.extend(extra);
        found = without_overlaps(found);
    }
    if found.is_empty() {
        return (text.to_string(), o);
    }
    let mut out = String::with_capacity(text.len());
    let mut at = 0;
    for f in &found {
        out.push_str(&text[at..f.start]);
        match v.token(f.kind, &text[f.start..f.end]) {
            Some((t, new)) => {
                out.push_str(&t);
                if new {
                    o.new.push(f.kind);
                }
            }
            None => out.push_str(crate::redact::MASK),
        }
        o.replaced += 1;
        at = f.end;
    }
    out.push_str(&text[at..]);
    (out, o)
}

fn mask_all(text: &str, found: &[Found]) -> String {
    let mut out = String::new();
    let mut at = 0;
    for f in found {
        out.push_str(&text[at..f.start]);
        out.push_str(crate::redact::MASK);
        at = f.end;
    }
    out.push_str(&text[at..]);
    out
}

/// Pseudonymizes every string inside a request body, in place — but never an image's bytes nor the model's signed
/// reasoning (`thinking`, `redacted_thinking`).
pub fn pseudonymize_json(v: &mut Value) -> Outcome {
    match v {
        Value::String(s) => {
            let (m, o) = pseudonymize(s);
            if o.replaced > 0 {
                *s = m;
            }
            o
        }
        Value::Array(a) => {
            let mut o = Outcome::default();
            for x in a {
                o.add(pseudonymize_json(x));
            }
            o
        }
        Value::Object(obj) => {
            let ty = obj.get("type").and_then(Value::as_str).unwrap_or("");
            if matches!(ty, "thinking" | "redacted_thinking")
                || crate::redact::server_web_block(obj)
                || crate::redact::server_tool_block(obj)
            {
                return Outcome::default();
            }
            let base64_source = ty == "base64";
            let mut o = Outcome::default();
            for (k, x) in obj.iter_mut() {
                match (k.as_str(), &*x) {
                    ("data", Value::String(_)) if base64_source => {}
                    ("url", Value::String(u)) if u.starts_with("data:image/") => {}
                    ("images", Value::Array(_)) | ("signature", _) => {}
                    _ => o.add(pseudonymize_json(x)),
                }
            }
            o
        }
        _ => Outcome::default(),
    }
}

fn token_re() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"\{\{PII_[A-Z]+_\d+_[0-9a-f]{4}\}\}").expect("token"))
}

/// `text` with the placeholders of this run back to their values. A placeholder this run never made (another run's,
/// or one the model invented) stays as it is.
pub fn restore(text: &str) -> String {
    if !text.contains("{{PII_") {
        return text.to_string();
    }
    let Ok(v) = vault().read() else {
        return text.to_string();
    };
    token_re()
        .replace_all(text, |c: &regex::Captures| {
            v.to_value
                .get(&c[0])
                .cloned()
                .unwrap_or_else(|| c[0].to_string())
        })
        .into_owned()
}

/// Restores every string inside a JSON value (a tool call's input), in place.
pub fn restore_json(v: &mut Value) {
    match v {
        Value::String(s) => {
            if s.contains("{{PII_") {
                *s = restore(s);
            }
        }
        Value::Array(a) => a.iter_mut().for_each(restore_json),
        Value::Object(o) => o.values_mut().for_each(restore_json),
        _ => {}
    }
}

/// Restores a text that arrives in pieces (a streamed answer): a piece that ends in what may be the start of a
/// placeholder keeps that end until the next piece says what it is.
#[derive(Debug, Default, Clone)]
pub struct Restorer {
    held: String,
}

/// The longest placeholder (`{{PII_` + kind + `_` + up to 10 digits + `_` + 4 hex + `}}`).
const LONGEST: usize = 6 + 5 + 1 + 10 + 1 + 4 + 2;

impl Restorer {
    pub fn new() -> Self {
        Restorer::default()
    }

    /// What can be shown of `piece` now, restored.
    pub fn push(&mut self, piece: &str) -> String {
        self.held.push_str(piece);
        let cut = hold_from(&self.held);
        let ready: String = self.held[..cut].to_string();
        self.held.drain(..cut);
        restore(&ready)
    }

    /// The rest, at the end of the stream.
    pub fn finish(&mut self) -> String {
        restore(&std::mem::take(&mut self.held))
    }
}

/// Where the end of `s` that may still become a placeholder starts (`s.len()` when none).
fn hold_from(s: &str) -> usize {
    let start = s.len().saturating_sub(LONGEST);
    // a char boundary at or after `start`
    let start = (start..=s.len())
        .find(|&i| s.is_char_boundary(i))
        .unwrap_or(s.len());
    for (i, _) in s[start..].char_indices() {
        let tail = &s[start + i..];
        if may_become_token(tail) {
            return start + i;
        }
    }
    s.len()
}

fn may_become_token(t: &str) -> bool {
    const OPEN: &str = "{{PII_";
    if t.len() <= OPEN.len() {
        return OPEN.starts_with(t);
    }
    if !t.starts_with(OPEN) || t.contains("}}") {
        return false;
    }
    let rest = &t[OPEN.len()..];
    // KIND_digits_hex}  — only the characters a placeholder has, and at most `}` at the end
    let body = rest.trim_end_matches('}');
    body.chars().all(|c| {
        c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_' || ('a'..='f').contains(&c)
    }) && rest.len() - body.len() <= 1
}

/// How many different values this run has replaced, by kind.
pub fn known() -> Vec<(Kind, usize)> {
    let mut v: Vec<(Kind, usize)> = vault()
        .read()
        .map(|v| v.by_kind.iter().map(|(k, n)| (*k, *n)).collect())
        .unwrap_or_default();
    v.sort();
    v
}

/* ───────────── what the app is told ───────────── */

type OnNew = Box<dyn Fn(&str, &[Kind]) + Send + Sync>;

fn hook() -> &'static RwLock<Option<OnNew>> {
    static H: OnceLock<RwLock<Option<OnNew>>> = OnceLock::new();
    H.get_or_init(|| RwLock::new(None))
}

/// Told when a request carried values never seen before in this run (their kinds, never the values), and from where.
pub fn on_new(f: impl Fn(&str, &[Kind]) + Send + Sync + 'static) {
    if let Ok(mut h) = hook().write() {
        *h = Some(Box::new(f));
    }
}

pub(crate) fn report(origin: &str, o: &Outcome) {
    if o.new.is_empty() {
        return;
    }
    if let Ok(h) = hook().read() {
        if let Some(f) = h.as_ref() {
            f(origin, &o.new);
        }
    }
}

#[cfg(test)]
mod tests;
