//! E2: the project's specification, as files the team reviews like code — never a database.
//!
//! - `docs/spec/README.md`: the product and its context (`## Context`/`## Contexto`): market, currency, audience,
//!   sales model, where it runs and the personal data it keeps. A field without an answer is a GAP (a question for
//!   the human), never a guess.
//! - `docs/spec/requirements.md` (`RF-n`), `business-rules.md` (`RN-n`), `quality.md` (`RNF-n`, by an ISO/IEC 25010
//!   characteristic, with a metric and how it is verified) and `constraints.md` (`RT-n`): one `## ID — title` heading
//!   per item, then `Key: value` lines (Portuguese or English keys) and lists.
//! - `docs/adr/NNNN-slug.md`: one decision each (`# NNNN. Title`, `Status:`/`Estado:`, Context, Decision,
//!   Consequences).
//!
//! [`load`] reads them, [`check`] says what is wrong (`error`) and what is missing (`gap`), in words the model or the
//! person can act on, and [`trace`] answers «what does a change here touch?»: the requirements whose `Code:` covers a
//! path, the rules they follow and the OTHER requirements that follow the same rules (the code they cover is where a
//! change may break something), and the decisions that name any of them. Rules here, never in the prompt.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;

use serde::{Deserialize, Serialize};

use super::plan::scope_matches;

pub const SPEC_DIR: &str = "docs/spec";
pub const ADR_DIR: &str = "docs/adr";
const MAX_FILE: u64 = 512 * 1024;
const MAX_ADRS: usize = 300;

/// The item files: (file, id prefix, what it holds).
pub const FILES: &[(&str, &str, &str)] = &[
    ("requirements.md", "RF", "functional requirements"),
    ("business-rules.md", "RN", "business rules"),
    ("quality.md", "RNF", "quality requirements"),
    ("constraints.md", "RT", "technical constraints"),
];

/// The context the README answers, with the keys accepted for each (Portuguese and English).
pub const CONTEXT: &[(&str, &[&str])] = &[
    ("market", &["mercado", "market", "mercados", "markets"]),
    ("currency", &["moeda", "currency", "moedas", "currencies"]),
    (
        "audience",
        &["público", "publico", "audience", "utilizadores", "users"],
    ),
    (
        "salesModel",
        &[
            "modelo de venda",
            "sales model",
            "modelo de negócio",
            "modelo de negocio",
            "business model",
        ],
    ),
    (
        "platform",
        &["onde corre", "plataforma", "platform", "runs on"],
    ),
    (
        "personalData",
        &["dados pessoais", "personal data", "privacidade", "privacy"],
    ),
];

/// ISO/IEC 25010:2023 product quality characteristics, with the words accepted for each.
pub const ISO25010: &[(&str, &[&str])] = &[
    (
        "functional suitability",
        &[
            "functional suitability",
            "adequacao funcional",
            "adequação funcional",
        ],
    ),
    (
        "performance efficiency",
        &[
            "performance efficiency",
            "performance",
            "eficiencia de desempenho",
            "eficiência de desempenho",
            "desempenho",
        ],
    ),
    ("compatibility", &["compatibility", "compatibilidade"]),
    (
        "interaction capability",
        &[
            "interaction capability",
            "usability",
            "capacidade de interaccao",
            "capacidade de interação",
            "capacidade de interacção",
            "usabilidade",
        ],
    ),
    (
        "reliability",
        &["reliability", "fiabilidade", "confiabilidade"],
    ),
    ("security", &["security", "seguranca", "segurança"]),
    (
        "maintainability",
        &["maintainability", "manutenibilidade", "manutibilidade"],
    ),
    (
        "flexibility",
        &[
            "flexibility",
            "portability",
            "flexibilidade",
            "portabilidade",
        ],
    ),
    (
        "safety",
        &[
            "safety",
            "seguranca operacional",
            "segurança operacional",
            "protecao",
            "protecção",
            "proteção",
        ],
    ),
];

const PRIORITIES: &[(&str, &[&str])] = &[
    ("must", &["must", "deve", "obrigatorio", "obrigatório"]),
    ("should", &["should", "deveria", "importante"]),
    ("could", &["could", "poderia", "desejavel", "desejável"]),
    ("wont", &["won't", "wont", "nao vai", "não vai", "fora"]),
];

const ADR_STATUSES: &[(&str, &[&str])] = &[
    ("proposed", &["proposed", "proposto", "proposta"]),
    ("accepted", &["accepted", "aceite", "aceito", "aceita"]),
    ("rejected", &["rejected", "rejeitado", "rejeitada"]),
    (
        "superseded",
        &[
            "superseded",
            "substituido",
            "substituído",
            "substituida",
            "substituída",
        ],
    ),
    ("deprecated", &["deprecated", "obsoleto", "obsoleta"]),
];

const ADR_SECTIONS: &[(&str, &[&str])] = &[
    ("context", &["context", "contexto"]),
    ("decision", &["decision", "decisão", "decisao"]),
    (
        "consequences",
        &["consequences", "consequências", "consequencias"],
    ),
];

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub title: String,
    pub file: String,
    pub line: usize,
    /// The `Key: value` lines, by the key as written (lower case).
    pub fields: BTreeMap<String, String>,
    pub criteria: Vec<String>,
    /// The code it covers (`Code:`/`Código:`), relative to the project; globs allowed.
    pub code: Vec<String>,
    /// The ids it names (`RF-2`, `RN-1`, `ADR-3`…), its own excluded.
    pub refs: Vec<String>,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Adr {
    /// `ADR-<n>` (the number of the file name, without the zeros).
    pub id: String,
    pub number: u32,
    pub title: String,
    pub file: String,
    /// The normalised status (`proposed`, `accepted`…), empty when it has none or one we do not know.
    pub status: String,
    pub status_text: String,
    pub sections: Vec<String>,
    pub refs: Vec<String>,
}

/// Something the model took for granted in the brief (`docs/spec/brief.md`), still without an answer.
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Assumption {
    pub text: String,
    pub line: usize,
    /// The ids it names.
    pub refs: Vec<String>,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Spec {
    /// `docs/spec` exists.
    pub exists: bool,
    pub title: String,
    /// The context fields the README answers (normalised key → answer).
    pub context: BTreeMap<String, String>,
    pub requirements: Vec<Item>,
    pub rules: Vec<Item>,
    pub quality: Vec<Item>,
    pub constraints: Vec<Item>,
    pub adrs: Vec<Adr>,
    /// ADR-0024 N2: the open assumptions of the project's brief.
    pub assumptions: Vec<Assumption>,
    /// Files that could not be read (too big, not text).
    pub unreadable: Vec<String>,
    /// Literal code paths that do not exist in the folder (globs are never checked).
    #[serde(skip)]
    missing_paths: HashSet<String>,
    /// What the parser found wrong (headings without an id).
    #[serde(skip)]
    parse_problems: Vec<Problem>,
}

impl Spec {
    pub fn items(&self) -> impl Iterator<Item = &Item> {
        self.requirements
            .iter()
            .chain(&self.rules)
            .chain(&self.quality)
            .chain(&self.constraints)
    }

    pub fn item(&self, id: &str) -> Option<&Item> {
        let id = id.trim().to_uppercase();
        self.items().find(|i| i.id == id)
    }

    /// E3: how many items are confirmed by a person (🟢: no `Confiança:` or `confirmada`) and how many were only
    /// inferred from the code (🟡: `Confiança: inferida`). The gaps (🔴) are [`check`]'s.
    pub fn confidence(&self) -> (usize, usize) {
        let inferred = self.items().filter(|i| inferred(i)).count();
        (self.items().count() - inferred, inferred)
    }

    pub fn adr(&self, id: &str) -> Option<&Adr> {
        let n = adr_number(id)?;
        self.adrs.iter().find(|a| a.number == n)
    }
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Problem {
    /// Stable, for the UI: `NO_SPEC`, `CONTEXT_GAP`, `DUP_ID`, `WRONG_FILE`, `BAD_ID`, `NO_CRITERIA`,
    /// `CRITERION_NOT_GWT`, `NO_PRIORITY`, `BAD_PRIORITY`, `NFR_NO_CHARACTERISTIC`, `NFR_BAD_CHARACTERISTIC`,
    /// `NFR_NO_METRIC`, `NFR_NO_VERIFICATION`, `BAD_REF`, `BAD_PATH`, `CODE_NOT_FOUND`, `NO_CODE`, `ADR_BAD_NAME`,
    /// `ADR_NO_STATUS`, `ADR_BAD_STATUS`, `ADR_MISSING_SECTION`, `UNREADABLE`, `INFERRED` (E3),
    /// `ASSUMPTION_SETTLED` (ADR-0024 N2).
    pub code: &'static str,
    /// `error`: the spec is wrong; `gap`: something is missing that only the human can answer.
    pub severity: &'static str,
    pub file: String,
    pub line: usize,
    pub id: String,
    pub message: String,
}

fn problem(
    code: &'static str,
    gap: bool,
    file: &str,
    line: usize,
    id: &str,
    message: String,
) -> Problem {
    Problem {
        code,
        severity: if gap { "gap" } else { "error" },
        file: file.into(),
        line,
        id: id.into(),
        message,
    }
}

/// Lower case without the Portuguese accents, for comparing words.
fn fold(s: &str) -> String {
    s.trim()
        .to_lowercase()
        .chars()
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ã' => 'a',
            'é' | 'ê' => 'e',
            'í' => 'i',
            'ó' | 'ô' | 'õ' => 'o',
            'ú' => 'u',
            'ç' => 'c',
            c => c,
        })
        .collect()
}

/// The canonical name a word stands for in `table` (folded comparison; the answer may say more after it). The
/// longest word wins: «segurança operacional» is safety, «segurança» security.
fn canon(table: &[(&'static str, &[&str])], text: &str) -> Option<&'static str> {
    let t = fold(text);
    let t = t.trim_matches(|c: char| c == '*' || c == '`' || c == '_' || c.is_whitespace());
    let fits = |w: &str| {
        t == w
            || t.strip_prefix(w)
                .is_some_and(|rest| rest.starts_with([' ', '(', ',', ':', '.', ';']))
    };
    table
        .iter()
        .flat_map(|(name, words)| words.iter().map(move |w| (*name, fold(w))))
        .filter(|(_, w)| fits(w))
        .max_by_key(|(_, w)| w.len())
        .map(|(name, _)| name)
}

/// `RF-3`, `RN-12`, `RNF-1`, `RT-2` → the prefix, if `s` is one.
fn id_prefix(s: &str) -> Option<&'static str> {
    let (p, n) = s.split_once('-')?;
    if n.is_empty() || !n.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    ["RF", "RN", "RNF", "RT", "ADR"]
        .into_iter()
        .find(|x| *x == p)
}

/// The ids named in `text` (`RF-2`, `ADR-0003` → `ADR-3`), in order, without repeats.
pub fn ids_in(text: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    let cs: Vec<char> = text.chars().collect();
    let mut i = 0;
    while i < cs.len() {
        let start_ok = i == 0 || !cs[i - 1].is_alphanumeric();
        if start_ok && cs[i].is_ascii_uppercase() {
            let mut j = i;
            while j < cs.len() && cs[j].is_ascii_uppercase() {
                j += 1;
            }
            if j < cs.len() && cs[j] == '-' {
                let mut k = j + 1;
                while k < cs.len() && cs[k].is_ascii_digit() {
                    k += 1;
                }
                let end_ok = k == cs.len() || !cs[k].is_alphanumeric();
                if k > j + 1 && end_ok {
                    let word: String = cs[i..k].iter().collect();
                    if let Some(p) = id_prefix(&word) {
                        let id = if p == "ADR" {
                            format!("ADR-{}", word[4..].parse::<u32>().unwrap_or(0))
                        } else {
                            word
                        };
                        if !out.contains(&id) {
                            out.push(id);
                        }
                    }
                    i = k;
                    continue;
                }
            }
            i = j.max(i + 1);
            continue;
        }
        i += 1;
    }
    out
}

fn adr_number(id: &str) -> Option<u32> {
    let id = id.trim().to_uppercase();
    id.strip_prefix("ADR-")?.parse().ok()
}

/// A `Key: value` line (`Key: v`, `- Key: v`, `**Key:** v`, `- **Key**: v`), the key folded.
fn key_value(line: &str) -> Option<(String, String)> {
    let l = line.trim().trim_start_matches(['-', '*', '+']).trim_start();
    let l = l.strip_prefix("**").unwrap_or(l);
    let (k, v) = l.split_once(':')?;
    let k = k.trim().trim_end_matches("**").trim();
    let v = v.trim().trim_start_matches("**").trim();
    if k.is_empty() || k.len() > 40 || k.contains('`') || k.contains('/') {
        return None;
    }
    // a criterion «Dado …: …» is not a key
    let f = fold(k);
    if ["dado", "given", "quando", "when", "entao", "then"]
        .iter()
        .any(|w| f.starts_with(w))
    {
        return None;
    }
    Some((f, v.to_string()))
}

/// A heading below an item's own (`### Critérios:`, `#### **Code**`) as the key line it stands for: without the marks,
/// and with the colon when it is one of the keys that hold a list.
fn sub_heading(line: &str) -> Option<String> {
    let h = line.trim_start().strip_prefix("###")?;
    let h = h.trim_start_matches('#');
    if !h.starts_with([' ', '\t']) {
        return None;
    }
    let h = h.trim().trim_end_matches('#').trim_end();
    let key = fold(h.trim_matches('*').trim());
    let holds_a_list = CRITERIA_KEYS
        .iter()
        .chain(CODE_KEYS)
        .any(|k| fold(k) == key);
    Some(if holds_a_list {
        format!("{h}:")
    } else {
        h.to_string()
    })
}

/// A2: the MoSCoW priority an item says (`must`, `should`, `could`, `wont`), if it says one the rules know.
pub fn priority(it: &Item) -> Option<&'static str> {
    field(it, &["prioridade", "priority"]).and_then(|p| canon(PRIORITIES, p))
}

/// Whether an item says it is already built (`Estado: implementado`, `Status: done`…).
pub fn built(it: &Item) -> bool {
    field(it, &["estado", "status"]).is_some_and(|st| {
        let f = fold(st);
        f.starts_with("implementad")
            || f.starts_with("implemented")
            || f.starts_with("feito")
            || f.starts_with("done")
    })
}

fn field<'a>(it: &'a Item, keys: &[&str]) -> Option<&'a str> {
    keys.iter()
        .find_map(|k| it.fields.get(&fold(k)))
        .map(String::as_str)
        .filter(|v| !v.trim().is_empty())
}

const CODE_KEYS: &[&str] = &["código", "codigo", "code", "ficheiros", "files"];
const CRITERIA_KEYS: &[&str] = &[
    "critérios",
    "criterios",
    "critérios de aceitação",
    "criterios de aceitacao",
    "criteria",
    "acceptance criteria",
    "aceitação",
    "acceptance",
];

/// The paths in a `Code:` value or list item: separated by commas or spaces, backticks dropped.
fn paths_in(v: &str) -> Vec<String> {
    v.split([',', ';', ' '])
        .map(|p| p.trim().trim_matches('`').trim())
        .filter(|p| !p.is_empty() && *p != "-")
        .map(String::from)
        .collect()
}

/// The items of one file: one per `## ID — title` heading.
fn parse_items(text: &str, file: &str) -> (Vec<Item>, Vec<Problem>) {
    let mut items: Vec<Item> = vec![];
    let mut problems = vec![];
    // what a list item belongs to: the last key line
    let mut list: Option<String> = None;
    let mut body = String::new();
    let flush = |items: &mut Vec<Item>, body: &mut String| {
        if let Some(it) = items.last_mut() {
            it.refs = ids_in(body).into_iter().filter(|r| *r != it.id).collect();
        }
        body.clear();
    };
    for (n, raw) in text.lines().enumerate() {
        let line = n + 1;
        let t = raw.trim_end();
        if let Some(h) = t.strip_prefix("## ") {
            flush(&mut items, &mut body);
            list = None;
            let h = h.trim();
            let (id, title) = match h.find([' ', ':']) {
                Some(k) => (
                    &h[..k],
                    h[k..]
                        .trim_start_matches([' ', ':', '—', '–', '-', '.'])
                        .trim(),
                ),
                None => (h, ""),
            };
            if id_prefix(id).is_none() || id.starts_with("ADR") {
                problems.push(problem(
                    "BAD_ID",
                    false,
                    file,
                    line,
                    "",
                    format!("the heading «## {h}» has no id: each item is «## RF-1 — title» (RF, RN, RNF or RT and a number)"),
                ));
                items.push(Item {
                    id: String::new(),
                    file: file.into(),
                    line,
                    ..Default::default()
                });
                continue;
            }
            items.push(Item {
                id: id.to_string(),
                title: title.to_string(),
                file: file.into(),
                line,
                ..Default::default()
            });
            continue;
        }
        if t.starts_with("# ") {
            continue;
        }
        let Some(it) = items.last_mut() else { continue };
        if it.id.is_empty() {
            continue;
        }
        body.push_str(t);
        body.push('\n');
        // `### Critérios:` (or without the colon) is the same as `Critérios:`: small models write it as a heading
        let heading = sub_heading(t);
        let t = heading.as_deref().unwrap_or(t);
        let indented = raw.starts_with("  ") || raw.starts_with('\t');
        let is_list = t.trim_start().starts_with(['-', '*', '+'])
            || t.trim_start()
                .chars()
                .next()
                .is_some_and(|c| c.is_ascii_digit())
                && t.contains(". ");
        if is_list && (indented || list.is_some()) && key_value(t).is_none_or(|_| indented) {
            let entry = t
                .trim_start()
                .trim_start_matches(['-', '*', '+'])
                .trim_start();
            let entry = match entry.split_once(". ") {
                Some((num, rest)) if num.chars().all(|c| c.is_ascii_digit()) => rest,
                _ => entry,
            };
            match list.as_deref() {
                Some(k) if CRITERIA_KEYS.iter().any(|c| fold(c) == k) => {
                    it.criteria.push(entry.trim().to_string())
                }
                Some(k) if CODE_KEYS.iter().any(|c| fold(c) == k) => {
                    it.code.extend(paths_in(entry))
                }
                _ => {}
            }
            continue;
        }
        if let Some((k, v)) = key_value(t) {
            if CODE_KEYS.iter().any(|c| fold(c) == k) {
                it.code.extend(paths_in(&v));
            }
            if CRITERIA_KEYS.iter().any(|c| fold(c) == k) && !v.is_empty() {
                it.criteria.push(v.clone());
            }
            it.fields.insert(k.clone(), v);
            list = Some(k);
            continue;
        }
        if t.trim().is_empty() {
            continue;
        }
        // prose ends a list that is not indented
        if !is_list {
            list = None;
        }
    }
    flush(&mut items, &mut body);
    (
        items.into_iter().filter(|i| !i.id.is_empty()).collect(),
        problems,
    )
}

fn parse_context(text: &str) -> (String, BTreeMap<String, String>) {
    let mut title = String::new();
    let mut ctx = BTreeMap::new();
    for l in text.lines() {
        if title.is_empty() {
            if let Some(t) = l.strip_prefix("# ") {
                title = t.trim().to_string();
            }
        }
        if let Some((k, v)) = key_value(l) {
            if let Some((name, _)) = CONTEXT
                .iter()
                .find(|(_, ws)| ws.iter().any(|w| fold(w) == k))
            {
                ctx.entry(name.to_string()).or_insert(v);
            }
        }
    }
    (title, ctx)
}

fn parse_adr(text: &str, file: &str, number: u32) -> Adr {
    let mut a = Adr {
        id: format!("ADR-{number}"),
        number,
        file: file.into(),
        ..Default::default()
    };
    for l in text.lines() {
        let t = l.trim();
        if a.title.is_empty() {
            if let Some(h) = t.strip_prefix("# ") {
                let h = h.trim();
                let rest = h.trim_start_matches(|c: char| {
                    c.is_ascii_digit() || c == '.' || c == ' ' || c == ':' || c == '—' || c == '-'
                });
                a.title = if rest.is_empty() {
                    h.to_string()
                } else {
                    rest.trim().to_string()
                };
                continue;
            }
        }
        if let Some(h) = t.strip_prefix("## ") {
            let h = fold(h);
            if let Some((name, _)) = ADR_SECTIONS
                .iter()
                .find(|(_, ws)| ws.iter().any(|w| h.starts_with(&fold(w))))
            {
                if !a.sections.iter().any(|s| s == name) {
                    a.sections.push(name.to_string());
                }
                // «## Status» as a section: its first line is the status
            }
            if a.status_text.is_empty() && (h.starts_with("estado") || h.starts_with("status")) {
                a.status_text = "\u{0}".into(); // the next non-empty line
            }
            continue;
        }
        if a.status_text == "\u{0}" && !t.is_empty() {
            a.status_text = t.trim_start_matches(['-', '*']).trim().to_string();
            continue;
        }
        if a.status_text.is_empty() {
            if let Some((k, v)) = key_value(t) {
                if k == "estado" || k == "status" {
                    a.status_text = v;
                }
            }
        }
    }
    if a.status_text == "\u{0}" {
        a.status_text.clear();
    }
    a.status = canon(ADR_STATUSES, &a.status_text)
        .unwrap_or_default()
        .to_string();
    a.refs = ids_in(text).into_iter().filter(|r| *r != a.id).collect();
    a
}

fn read(path: &Path) -> Result<Option<String>, ()> {
    match std::fs::metadata(path) {
        Err(_) => Ok(None),
        Ok(m) if m.len() > MAX_FILE => Err(()),
        Ok(_) => std::fs::read_to_string(path).map(Some).map_err(|_| ()),
    }
}

fn safe_rel(p: &str) -> bool {
    !p.starts_with('/')
        && !p.starts_with('~')
        && !p.split('/').any(|s| s == "..")
        && !p.contains('\\')
}

/// The specification of the project in `root` (nothing is written; missing files are empty).
pub fn load(root: &Path) -> Spec {
    let mut s = Spec::default();
    let dir = root.join(SPEC_DIR);
    s.exists = dir.is_dir();
    let mut problems_seen = vec![];
    match read(&dir.join("README.md")) {
        Ok(Some(t)) => (s.title, s.context) = parse_context(&t),
        Ok(None) => {}
        Err(()) => s.unreadable.push(format!("{SPEC_DIR}/README.md")),
    }
    for (file, prefix, _) in FILES {
        let rel = format!("{SPEC_DIR}/{file}");
        match read(&dir.join(file)) {
            Ok(Some(t)) => {
                let (items, p) = parse_items(&t, &rel);
                problems_seen.extend(p);
                let target = match *prefix {
                    "RF" => &mut s.requirements,
                    "RN" => &mut s.rules,
                    "RNF" => &mut s.quality,
                    _ => &mut s.constraints,
                };
                target.extend(items);
            }
            Ok(None) => {}
            Err(()) => s.unreadable.push(rel),
        }
    }
    match read(&root.join(tutor_brief::FILE)) {
        Ok(Some(t)) => {
            s.assumptions = tutor_brief::assumptions(&t)
                .into_iter()
                .map(|(line, text)| Assumption {
                    refs: ids_in(&text),
                    text,
                    line,
                })
                .collect()
        }
        Ok(None) => {}
        Err(()) => s.unreadable.push(tutor_brief::FILE.into()),
    }
    if let Ok(rd) = std::fs::read_dir(root.join(ADR_DIR)) {
        let mut names: Vec<String> = rd
            .flatten()
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| n.ends_with(".md") && !n.eq_ignore_ascii_case("README.md"))
            .collect();
        names.sort();
        for n in names.into_iter().take(MAX_ADRS) {
            let rel = format!("{ADR_DIR}/{n}");
            let num: Option<u32> = n.split(['-', '_', '.']).next().and_then(|x| x.parse().ok());
            match (num, read(&root.join(&rel))) {
                (Some(num), Ok(Some(t))) => s.adrs.push(parse_adr(&t, &rel, num)),
                (None, Ok(Some(_))) => s.adrs.push(Adr {
                    file: rel,
                    ..Default::default()
                }),
                (_, Err(())) => s.unreadable.push(rel),
                _ => {}
            }
        }
    }
    let missing: HashSet<String> = s
        .items()
        .flat_map(|it| it.code.iter())
        .filter(|p| !p.contains(['*', '?']) && safe_rel(p))
        .filter(|p| !root.join(p.trim_end_matches('/')).exists())
        .cloned()
        .collect();
    s.missing_paths = missing;
    s.parse_problems = problems_seen;
    s
}

impl Spec {
    /// What is wrong with the spec (`error`) and what only the human can answer (`gap`), errors first.
    pub fn check(&self) -> Vec<Problem> {
        check(self)
    }
}

/// `Confiança: inferida` (or `Confidence: inferred`): written from the code, not confirmed by a person.
pub fn inferred(it: &Item) -> bool {
    field(it, &["confiança", "confianca", "confidence"]).is_some_and(|c| {
        let f = fold(c);
        f.starts_with("inferid")
            || f.starts_with("inferred")
            || f.starts_with("baixa")
            || f.starts_with("low")
    })
}

/// See [`Spec::check`].
pub fn check(s: &Spec) -> Vec<Problem> {
    let mut v: Vec<Problem> = s.parse_problems.clone();
    if !s.exists {
        v.push(problem(
            "NO_SPEC",
            true,
            SPEC_DIR,
            0,
            "",
            "this project has no specification yet: `/spec <what the product is>` asks the questions and drafts docs/spec".into(),
        ));
        return v;
    }
    for f in &s.unreadable {
        v.push(problem(
            "UNREADABLE",
            false,
            f,
            0,
            "",
            format!("{f} could not be read (over 512 KB, or not text)"),
        ));
    }
    let readme = format!("{SPEC_DIR}/README.md");
    for (name, words) in CONTEXT {
        let answer = s.context.get(*name).map(|a| a.trim()).unwrap_or_default();
        if answer.is_empty()
            || answer == "?"
            || fold(answer).starts_with("por definir")
            || fold(answer).starts_with("tbd")
        {
            v.push(problem(
                "CONTEXT_GAP",
                true,
                &readme,
                0,
                name,
                format!(
                    "the README does not say the {} («{}: …» under Context): ask the human",
                    words[1], words[0]
                ),
            ));
        }
    }
    // ids: unique, in their own file
    let mut seen: HashMap<&str, &Item> = HashMap::new();
    for it in s.items() {
        let want = FILES
            .iter()
            .find(|(f, _, _)| it.file.ends_with(f))
            .map(|f| f.1);
        let prefix = id_prefix(&it.id).unwrap_or_default();
        if want.is_some_and(|w| w != prefix) {
            v.push(problem(
                "WRONG_FILE",
                false,
                &it.file,
                it.line,
                &it.id,
                format!(
                    "{} is a {prefix} but lives in {}: move it to the file of its kind",
                    it.id, it.file
                ),
            ));
        }
        if let Some(first) = seen.get(it.id.as_str()) {
            v.push(problem(
                "DUP_ID",
                false,
                &it.file,
                it.line,
                &it.id,
                format!(
                    "{} is used twice (also {}:{}): give the second a new number",
                    it.id, first.file, first.line
                ),
            ));
        } else {
            seen.insert(&it.id, it);
        }
    }
    let mut adr_seen: HashMap<u32, &Adr> = HashMap::new();
    for a in &s.adrs {
        if a.number == 0 {
            v.push(problem(
                "ADR_BAD_NAME",
                false,
                &a.file,
                0,
                "",
                format!("{} is not named NNNN-title.md", a.file),
            ));
            continue;
        }
        if let Some(first) = adr_seen.get(&a.number) {
            v.push(problem(
                "DUP_ID",
                false,
                &a.file,
                0,
                &a.id,
                format!("{} has the number of {}", a.file, first.file),
            ));
        } else {
            adr_seen.insert(a.number, a);
        }
        if a.status_text.is_empty() {
            v.push(problem(
                "ADR_NO_STATUS",
                false,
                &a.file,
                0,
                &a.id,
                format!(
                    "{} has no status («Estado: Proposto|Aceite|Rejeitado|Substituído por ADR-n»)",
                    a.id
                ),
            ));
        } else if a.status.is_empty() {
            v.push(problem(
                "ADR_BAD_STATUS",
                false,
                &a.file,
                0,
                &a.id,
                format!(
                    "{}: «{}» is not a status (Proposto, Aceite, Rejeitado, Substituído, Obsoleto)",
                    a.id, a.status_text
                ),
            ));
        }
        for (name, words) in ADR_SECTIONS {
            if !a.sections.iter().any(|x| x == name) {
                v.push(problem(
                    "ADR_MISSING_SECTION",
                    false,
                    &a.file,
                    0,
                    &a.id,
                    format!("{} has no «## {}» section", a.id, words[1]),
                ));
            }
        }
    }
    let known = |r: &str| -> bool {
        match adr_number(r) {
            Some(n) => adr_seen.contains_key(&n),
            None => seen.contains_key(r),
        }
    };
    for it in s.items() {
        for r in &it.refs {
            if !known(r) {
                v.push(problem(
                    "BAD_REF",
                    false,
                    &it.file,
                    it.line,
                    &it.id,
                    format!("{} names {r}, which does not exist", it.id),
                ));
            }
        }
        for p in &it.code {
            if !safe_rel(p) {
                v.push(problem(
                    "BAD_PATH",
                    false,
                    &it.file,
                    it.line,
                    &it.id,
                    format!("{}: «{p}» is not a path inside the project", it.id),
                ));
            }
        }
    }
    for a in &s.adrs {
        for r in &a.refs {
            if !known(r) {
                v.push(problem(
                    "BAD_REF",
                    false,
                    &a.file,
                    0,
                    &a.id,
                    format!("{} names {r}, which does not exist", a.id),
                ));
            }
        }
    }
    // ADR-0024 N2: an assumption about something a requirement already says. Whether the two agree only a reader can
    // tell; the requirement is what the person approved, so it wins
    for a in &s.assumptions {
        for r in &a.refs {
            let settled = s.requirements.iter().any(|q| &q.id == r && !inferred(q));
            if settled {
                v.push(problem(
                    "ASSUMPTION_SETTLED",
                    true,
                    tutor_brief::FILE,
                    a.line,
                    r,
                    format!("the brief still assumes something about {r}, which is a requirement now: where they differ {r} wins — correct the assumption, or move it to Decisions"),
                ));
            } else if !known(r) {
                v.push(problem(
                    "BAD_REF",
                    false,
                    tutor_brief::FILE,
                    a.line,
                    r,
                    format!("an assumption of the brief names {r}, which does not exist"),
                ));
            }
        }
    }
    for it in &s.requirements {
        if it.criteria.is_empty() {
            v.push(problem(
                "NO_CRITERIA",
                false,
                &it.file,
                it.line,
                &it.id,
                format!(
                    "{} has no acceptance criteria («Critérios:» and a list in Dado/Quando/Então)",
                    it.id
                ),
            ));
        }
        for c in &it.criteria {
            if !super::is_gwt(c) {
                v.push(problem(
                    "CRITERION_NOT_GWT",
                    false,
                    &it.file,
                    it.line,
                    &it.id,
                    format!(
                        "{}: the criterion «{c}» is not in Dado/Quando/Então (Given/When/Then)",
                        it.id
                    ),
                ));
            }
        }
        match field(it, &["prioridade", "priority"]) {
            None => v.push(problem(
                "NO_PRIORITY",
                true,
                &it.file,
                it.line,
                &it.id,
                format!(
                    "{} has no priority (Must, Should, Could, Won't): ask the human",
                    it.id
                ),
            )),
            Some(p) if canon(PRIORITIES, p).is_none() => v.push(problem(
                "BAD_PRIORITY",
                false,
                &it.file,
                it.line,
                &it.id,
                format!(
                    "{}: «{p}» is not a priority (Must, Should, Could, Won't)",
                    it.id
                ),
            )),
            _ => {}
        }
        if built(it) && it.code.is_empty() {
            v.push(problem(
                "NO_CODE",
                true,
                &it.file,
                it.line,
                &it.id,
                format!(
                    "{} is implemented but does not say where («Código:» with its files)",
                    it.id
                ),
            ));
        }
        for p in &it.code {
            if built(it) && s.missing_paths.contains(p) {
                v.push(problem(
                    "CODE_NOT_FOUND",
                    false,
                    &it.file,
                    it.line,
                    &it.id,
                    format!("{} is implemented in «{p}», which does not exist", it.id),
                ));
            }
        }
    }
    for it in &s.quality {
        match field(it, &["característica", "caracteristica", "characteristic"]) {
            None => v.push(problem("NFR_NO_CHARACTERISTIC", false, &it.file, it.line, &it.id, format!("{} does not say its ISO/IEC 25010 characteristic («Característica: desempenho»…)", it.id))),
            Some(c) if canon(ISO25010, c).is_none() => v.push(problem(
                "NFR_BAD_CHARACTERISTIC",
                false,
                &it.file,
                it.line,
                &it.id,
                format!("{}: «{c}» is not an ISO/IEC 25010 characteristic ({})", it.id, ISO25010.iter().map(|x| x.0).collect::<Vec<_>>().join(", ")),
            )),
            _ => {}
        }
        if field(it, &["métrica", "metrica", "metric", "meta", "target"]).is_none() {
            v.push(problem(
                "NFR_NO_METRIC",
                false,
                &it.file,
                it.line,
                &it.id,
                format!(
                    "{} has no measurable metric («Métrica: p95 < 300 ms»…)",
                    it.id
                ),
            ));
        }
        if field(
            it,
            &[
                "verificação",
                "verificacao",
                "verification",
                "como se verifica",
            ],
        )
        .is_none()
        {
            v.push(problem(
                "NFR_NO_VERIFICATION",
                false,
                &it.file,
                it.line,
                &it.id,
                format!(
                    "{} does not say how it is verified («Verificação: teste de carga no CI»…)",
                    it.id
                ),
            ));
        }
    }
    for it in s.items().filter(|i| inferred(i)) {
        v.push(problem(
            "INFERRED",
            true,
            &it.file,
            it.line,
            &it.id,
            format!("{} was inferred from the code: the human confirms it (then «Confiança: confirmada») or corrects it", it.id),
        ));
    }
    v.sort_by_key(|p| (p.severity != "error", p.file.clone(), p.line));
    v
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Hit {
    pub id: String,
    pub title: String,
    pub file: String,
    pub line: usize,
    /// Why it is here: `code` (its `Code:` covers the path), `named` (the item asked for), `rule` (a rule a hit
    /// follows), `shares-rule` (follows a rule a hit follows), `names` (names a hit), `named-by` (a hit names it).
    pub via: String,
    pub code: Vec<String>,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Trace {
    /// What was asked: a path or an id.
    pub of: String,
    /// The requirements the path is in (or the item asked for).
    pub direct: Vec<Hit>,
    /// What a change there may touch too: their rules, the requirements that follow the same rules or name them,
    /// and the quality requirements and constraints that name them.
    pub related: Vec<Hit>,
    /// The decisions that name any of them.
    pub adrs: Vec<String>,
}

fn hit(it: &Item, via: &str) -> Hit {
    Hit {
        id: it.id.clone(),
        title: it.title.clone(),
        file: it.file.clone(),
        line: it.line,
        via: via.into(),
        code: it.code.clone(),
    }
}

/// «What does a change to `of` touch?» — `of` is a path relative to the project or an id (`RF-3`).
pub fn trace(s: &Spec, of: &str) -> Trace {
    let of = of.trim().trim_start_matches("./");
    let mut t = Trace {
        of: of.to_string(),
        ..Default::default()
    };
    let direct: Vec<&Item> = match id_prefix(&of.to_uppercase()) {
        Some(p) if p != "ADR" => s.item(of).into_iter().collect(),
        _ => s
            .items()
            .filter(|it| {
                it.code
                    .iter()
                    .any(|p| scope_matches(p, of) || scope_matches(of, p))
            })
            .collect(),
    };
    let named = id_prefix(&of.to_uppercase()).is_some();
    let ids: HashSet<&str> = direct.iter().map(|i| i.id.as_str()).collect();
    t.direct = direct
        .iter()
        .map(|i| hit(i, if named { "named" } else { "code" }))
        .collect();
    // the rules the hits follow
    let rules: HashSet<&str> = direct
        .iter()
        .flat_map(|i| i.refs.iter())
        .map(String::as_str)
        .filter(|r| r.starts_with("RN-"))
        .chain(ids.iter().copied().filter(|r| r.starts_with("RN-")))
        .collect();
    let mut added: HashSet<String> = ids.iter().map(|x| x.to_string()).collect();
    let mut push = |t: &mut Trace, it: &Item, via: &str| {
        if added.insert(it.id.clone()) {
            t.related.push(hit(it, via));
        }
    };
    for r in &rules {
        if let Some(it) = s.item(r) {
            push(&mut t, it, "rule");
        }
    }
    for it in s.items() {
        if it.refs.iter().any(|r| rules.contains(r.as_str())) && !it.id.starts_with("RN-") {
            push(&mut t, it, "shares-rule");
        }
    }
    for it in s.items() {
        if it.refs.iter().any(|r| ids.contains(r.as_str())) {
            push(&mut t, it, "named-by");
        }
    }
    for i in &direct {
        for r in &i.refs {
            if let Some(it) = s.item(r) {
                push(&mut t, it, "names");
            }
        }
    }
    let all: HashSet<String> = t
        .direct
        .iter()
        .chain(&t.related)
        .map(|h| h.id.clone())
        .collect();
    t.adrs = s
        .adrs
        .iter()
        .filter(|a| a.refs.iter().any(|r| all.contains(r)))
        .map(|a| {
            format!(
                "{} ({}) {}",
                a.id,
                if a.status.is_empty() { "?" } else { &a.status },
                a.title
            )
        })
        .collect();
    t
}

/// E2b: an issue of the Project that implements an item of the specification.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IssueLink {
    pub key: String,
    pub title: String,
    pub state: String,
    /// linked by hand (`Issue.requirements`); otherwise its text names the id
    pub linked: bool,
}

/// E2b: what the Project's «Spec» view shows — the specification, what [`check`] finds, how much of it a person
/// confirmed, and the issues that implement each item.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct View {
    #[serde(flatten)]
    pub spec: Spec,
    pub problems: Vec<Problem>,
    pub confirmed: usize,
    pub inferred: usize,
    /// the ids only inferred from the code (`Confiança: inferida`)
    pub inferred_ids: Vec<String>,
    /// item id → the issues that implement it (an id no item has is kept: the view says it is missing)
    pub issues: BTreeMap<String, Vec<IssueLink>>,
}

/// E2b: the view of `s` with the Project's `issues`.
pub fn view(s: Spec, issues: &[super::Issue]) -> View {
    let problems = check(&s);
    let (confirmed, inferred) = s.confidence();
    let inferred_ids = s
        .items()
        .filter(|i| self::inferred(i))
        .map(|i| i.id.clone())
        .collect();
    let mut by_id: BTreeMap<String, Vec<IssueLink>> = BTreeMap::new();
    for i in issues {
        for id in super::issue_requirements(i) {
            by_id.entry(id.clone()).or_default().push(IssueLink {
                key: i.key.clone(),
                title: i.title.clone(),
                state: i.state.clone(),
                linked: i.requirements.contains(&id),
            });
        }
    }
    View {
        spec: s,
        problems,
        confirmed,
        inferred,
        inferred_ids,
        issues: by_id,
    }
}

/// E4b: one way the specification did not follow a change — a finding of the integration review (the guided
/// gate's other half: the Co-Dev wrote code for a requirement, the specification must say so where it lands).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Follow {
    /// `REQUIREMENT_MISSING` (the issue names an RF the specification does not have), `CODE_NOT_RECORDED` (the
    /// issue's RF covers none of the production code it changed), `UNTRACED` (production code no requirement
    /// covers), `SPEC_ERROR` (an error of [`check`] in a specification file the change touched, or in an item it
    /// concerns).
    pub code: String,
    /// The id, the path or `file:line`.
    pub subject: String,
    pub detail: String,
}

/// At most this many findings: the first ones say what to do.
const MAX_FOLLOW: usize = 30;

/// E4b: did the specification follow a change? `s` is the specification as the candidate has it, `changed` the
/// files the change touches (relative to the project), `issue` the ids the issue names (only its `RF-n` count).
/// Pure; nothing without a specification.
pub fn follow(s: &Spec, changed: &[String], issue: &[String]) -> Vec<Follow> {
    if !s.exists {
        return vec![];
    }
    let changed: Vec<String> = changed
        .iter()
        .map(|p| p.trim().trim_start_matches("./").replace('\\', "/"))
        .collect();
    let prod: Vec<&String> = changed
        .iter()
        .filter(|p| super::reverse::is_production(p))
        .collect();
    let covers = |it: &Item, path: &str| {
        it.code
            .iter()
            .any(|p| scope_matches(p, path) || scope_matches(path, p))
    };
    let mut out = vec![];
    let mut not_recorded = false;
    let wanted: Vec<String> = issue
        .iter()
        .map(|i| i.trim().to_uppercase())
        .filter(|i| id_prefix(i) == Some("RF"))
        .collect();
    for id in &wanted {
        match s.requirements.iter().find(|r| &r.id == id) {
            None => out.push(Follow {
                code: "REQUIREMENT_MISSING".into(),
                subject: id.clone(),
                detail: format!(
                    "the issue implements {id}, which docs/spec/requirements.md does not have"
                ),
            }),
            Some(r) if !prod.is_empty() && !prod.iter().any(|p| covers(r, p)) => {
                not_recorded = true;
                let files: Vec<&str> = prod.iter().take(5).map(|p| p.as_str()).collect();
                out.push(Follow {
                    code: "CODE_NOT_RECORDED".into(),
                    subject: id.clone(),
                    detail: format!(
                        "its `Código:` covers none of the production code this change touches: {}",
                        files.join(", ")
                    ),
                });
            }
            Some(_) => {}
        }
    }
    // the issue's requirement is the place to record it: one finding says it, not one per file
    if !not_recorded {
        for p in &prod {
            if !s.requirements.iter().any(|r| covers(r, p)) {
                out.push(Follow {
                    code: "UNTRACED".into(),
                    subject: p.to_string(),
                    detail: "no requirement's `Código:` covers this production code".into(),
                });
            }
        }
    }
    // the items it concerns: the issue's, and those whose code it touches
    let mut ids: HashSet<String> = wanted.into_iter().collect();
    for it in s.items() {
        if prod.iter().any(|p| covers(it, p)) {
            ids.insert(it.id.clone());
        }
    }
    for p in check(s) {
        if p.severity != "error" {
            continue;
        }
        if changed.contains(&p.file) || (!p.id.is_empty() && ids.contains(&p.id)) {
            out.push(Follow {
                code: "SPEC_ERROR".into(),
                subject: if p.id.is_empty() {
                    format!("{}:{}", p.file, p.line)
                } else {
                    p.id.clone()
                },
                detail: format!("{}: {}", p.code, p.message),
            });
        }
    }
    out.truncate(MAX_FOLLOW);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(root: &Path, rel: &str, text: &str) {
        let p = root.join(rel);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, text).unwrap();
    }

    fn shop() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        write(r, "src/products/register.ts", "");
        write(r, "src/sales/checkout.ts", "");
        write(
            r,
            "docs/spec/README.md",
            "# Loja\n\n## Contexto\n\n- Mercado: Angola e Brasil\n- Moeda: AOA e BRL\n- Público: lojas pequenas\n- Modelo de venda: assinatura mensal\n- Onde corre: web\n- Dados pessoais: ?\n",
        );
        write(
            r,
            "docs/spec/requirements.md",
            "# Requisitos\n\n## RF-1 — Registar produto\n\nPrioridade: Must\nEstado: implementado\nRegras: RN-1\nCódigo: `src/products/**`\nCritérios:\n- Dado um produto sem preço, quando o registo, então é recusado\n\n## RF-2 — Vender\n\nPrioridade: Must\nSegue RN-1 e ADR-0001.\nCódigo: src/sales/checkout.ts\nCritérios:\n- Dado um carrinho, quando pago, então a venda fica gravada\n\n## RF-3 — Relatórios\n\nPrioridade: talvez\nEstado: implementado\nCódigo: src/reports.ts\nCritérios:\n- funciona\n- Dado X, quando Y, então RN-9\n",
        );
        write(
            r,
            "docs/spec/business-rules.md",
            "## RN-1 — Preço em kwanzas com IVA\n\nO preço inclui o IVA.\n",
        );
        write(
            r,
            "docs/spec/quality.md",
            "## RNF-1 — Checkout rápido\n\nCaracterística: eficiência de desempenho\nMétrica: p95 < 300 ms para RF-2\nVerificação: teste de carga no CI\n\n## RNF-2 — Bonito\n\nCaracterística: beleza\n",
        );
        write(
            r,
            "docs/adr/0001-precos-em-centimos.md",
            "# 1. Preços em cêntimos\n\nEstado: Aceite\n\n## Contexto\n\nRN-1.\n\n## Decisão\n\nInteiros.\n\n## Consequências\n\nNenhum float.\n",
        );
        write(
            r,
            "docs/adr/0002-sem-estado.md",
            "# 2. Sem estado\n\n## Contexto\n\nx\n",
        );
        d
    }

    #[test]
    fn the_view_joins_the_specification_its_problems_and_the_issues_that_implement_each_item() {
        let d = shop();
        let mut store = super::super::ProjectStore::in_memory().unwrap();
        let mk = |st: &mut super::super::ProjectStore, v: serde_json::Value| {
            st.apply("/p", "Ana", 1, serde_json::from_value(v).unwrap())
                .unwrap()
        };
        mk(
            &mut store,
            serde_json::json!({"op": "create_issue", "title": "Registar (RF-1)", "kind": "story"}),
        );
        let p = mk(
            &mut store,
            serde_json::json!({"op": "create_issue", "title": "Vender", "kind": "story"}),
        );
        let key = p.issues.last().unwrap().key.clone();
        let p = mk(
            &mut store,
            serde_json::json!({"op": "update_issue", "key": key, "requirements": ["RF-2", "RF-9"]}),
        );
        let v = view(load(d.path()), &p.issues);
        let json = serde_json::to_value(&v).unwrap();
        assert_eq!(json["requirements"].as_array().unwrap().len(), 3);
        assert!(json["problems"]
            .as_array()
            .unwrap()
            .iter()
            .any(|p| p["id"] == "RF-3"));
        assert_eq!(v.issues["RF-1"].len(), 1);
        assert!(!v.issues["RF-1"][0].linked);
        assert!(v.issues["RF-2"][0].linked && v.issues["RF-2"][0].key == key);
        // linked to an id the specification does not have: kept, the view says so
        assert!(v.issues.contains_key("RF-9"));
        assert_eq!(v.confirmed + v.inferred, v.spec.items().count());
    }

    #[test]
    fn an_assumption_a_requirement_settled_is_shown_and_one_about_nothing_is_wrong() {
        let d = shop();
        let add = |text: &str| {
            let brief = tutor_brief::new("uma loja")
                .replace("## Assumptions\n", &format!("## Assumptions\n\n{text}"));
            std::fs::write(d.path().join(tutor_brief::FILE), brief).unwrap();
            let s = load(d.path());
            check(&s)
                .into_iter()
                .filter(|p| p.file == tutor_brief::FILE)
                .map(|p| (p.code, p.severity, p.id, p.line))
                .collect::<Vec<_>>()
        };
        assert_eq!(add("- one currency — easy to reverse\n"), []);
        let v = add("- one currency\n- only the owner registers products (RF-1)\n- see RF-99\n");
        assert_eq!(v.len(), 2, "{v:?}");
        assert!(
            v.iter()
                .any(|p| (p.0, p.1, p.2.as_str()) == ("ASSUMPTION_SETTLED", "gap", "RF-1")),
            "{v:?}"
        );
        assert!(
            v.iter()
                .any(|p| (p.0, p.1, p.2.as_str()) == ("BAD_REF", "error", "RF-99")),
            "{v:?}"
        );
    }

    #[test]
    fn the_specification_follows_a_change_or_the_review_says_how_it_did_not() {
        let d = shop();
        let s = load(d.path());
        let v = |x: &[&str]| x.iter().map(|y| y.to_string()).collect::<Vec<_>>();
        let codes = |f: &[Follow]| {
            f.iter()
                .map(|x| format!("{} {}", x.code, x.subject))
                .collect::<Vec<_>>()
        };
        // RF-1 records the change; tests and documents never count
        let f = follow(
            &s,
            &v(&[
                "src/products/register.ts",
                "tests/products.test.ts",
                "README.md",
            ]),
            &v(&["RF-1"]),
        );
        assert!(f.is_empty(), "{f:?}");
        // production code no requirement covers
        let f = follow(&s, &v(&["./src/billing/invoice.ts"]), &[]);
        assert_eq!(codes(&f), ["UNTRACED src/billing/invoice.ts"]);
        // the issue's requirement does not record where it landed: one finding, not one per file
        let f = follow(
            &s,
            &v(&["src/billing/invoice.ts", "src/billing/tax.ts"]),
            &v(&["rf-1"]),
        );
        assert_eq!(codes(&f), ["CODE_NOT_RECORDED RF-1"]);
        assert!(f[0].detail.contains("src/billing/tax.ts"));
        // a requirement the specification does not have (only RF ids count)
        let f = follow(&s, &v(&["src/products/register.ts"]), &v(&["RF-9", "RN-1"]));
        assert_eq!(codes(&f), ["REQUIREMENT_MISSING RF-9"]);
        // the errors of a specification file the change touched
        let f = follow(&s, &v(&["docs/spec/requirements.md"]), &[]);
        assert!(
            !f.is_empty() && f.iter().all(|x| x.code == "SPEC_ERROR"),
            "{f:?}"
        );
        assert!(codes(&f).contains(&"SPEC_ERROR RF-3".to_string()));
        // ... not of one it did not touch
        assert!(follow(&s, &v(&["docs/spec/quality.md"]), &[])
            .iter()
            .all(|x| x.subject != "RF-3"));
        // no specification: nothing to follow
        let e = tempfile::tempdir().unwrap();
        assert!(follow(&load(e.path()), &v(&["src/x.ts"]), &v(&["RF-1"])).is_empty());
    }

    /// Seen with a small model behind the guided door: it wrote `### Critérios:`, was refused, and rewrote the file
    /// over and over.
    #[test]
    fn the_criteria_may_be_under_a_heading() {
        for h in [
            "### Critérios:",
            "### Critérios",
            "#### Critérios de aceitação:",
            "### **Critérios:**",
            "### **Acceptance criteria**",
            "### criterios ###",
        ] {
            let d = tempfile::tempdir().unwrap();
            write(
                d.path(),
                "docs/spec/requirements.md",
                &format!("## RF-1 — Somar\n\nPrioridade: Must\n\n{h}\n\n- Dado dois números, quando os somo, então vejo o total\n1. Dado um texto, quando o somo, então é recusado\n\n### Código\n- src/soma.py\n\n### Notas\n- isto não é um critério\n\n## RF-2 — Outro\nPrioridade: Must\n"),
            );
            let s = load(d.path());
            let rf = &s.requirements[0];
            assert_eq!(rf.criteria.len(), 2, "{h}: {rf:?}");
            assert_eq!(rf.code, vec!["src/soma.py"], "{h}");
            let problems = check(&s);
            assert!(problems.iter().all(|p| p.id != "RF-1"), "{h}: {problems:?}");
            // an item without criteria is still said
            assert!(problems
                .iter()
                .any(|p| p.id == "RF-2" && p.code == "NO_CRITERIA"));
        }
    }

    #[test]
    fn the_spec_is_read_from_its_files_in_portuguese_or_english() {
        let d = shop();
        let s = load(d.path());
        assert!(s.exists);
        assert_eq!(s.title, "Loja");
        assert_eq!(s.context["market"], "Angola e Brasil");
        assert_eq!(s.context["salesModel"], "assinatura mensal");
        assert_eq!(s.requirements.len(), 3);
        let rf1 = &s.requirements[0];
        assert_eq!(
            (rf1.id.as_str(), rf1.title.as_str()),
            ("RF-1", "Registar produto")
        );
        assert_eq!(rf1.code, vec!["src/products/**"]);
        assert_eq!(rf1.refs, vec!["RN-1"]);
        assert_eq!(rf1.criteria.len(), 1);
        assert_eq!(s.requirements[1].refs, vec!["RN-1", "ADR-1"]);
        assert_eq!(s.rules[0].id, "RN-1");
        assert_eq!(s.adrs[0].status, "accepted");
        assert_eq!(s.adrs[0].title, "Preços em cêntimos");
        assert_eq!(
            s.adrs[0].sections,
            vec!["context", "decision", "consequences"]
        );
        // English keys and an indented list
        let d2 = tempfile::tempdir().unwrap();
        write(
            d2.path(),
            "docs/spec/requirements.md",
            "## RF-7: Sign in\n\n- **Priority:** Should\n- **Acceptance criteria:**\n  - Given a user, when they sign in, then they see the home\n  - Given a wrong password, when they sign in, then it is refused\n- **Code:**\n  - src/auth/login.rs, src/auth/session.rs\n",
        );
        let s2 = load(d2.path());
        let rf = &s2.requirements[0];
        assert_eq!(rf.criteria.len(), 2, "{rf:?}");
        assert_eq!(rf.code, vec!["src/auth/login.rs", "src/auth/session.rs"]);
        assert!(
            check(&s2).iter().all(|p| p.id != "RF-7"),
            "{:?}",
            check(&s2)
        );
    }

    #[test]
    fn what_is_wrong_and_what_is_missing_are_said_with_their_place() {
        let d = shop();
        let p = check(&load(d.path()));
        let has = |code: &str, id: &str| p.iter().any(|x| x.code == code && x.id == id);
        assert!(has("CONTEXT_GAP", "personalData"), "{p:#?}");
        assert!(!has("CONTEXT_GAP", "market"));
        assert!(has("BAD_PRIORITY", "RF-3"));
        assert!(has("CRITERION_NOT_GWT", "RF-3"));
        assert!(has("BAD_REF", "RF-3"), "RN-9 does not exist");
        assert!(
            has("CODE_NOT_FOUND", "RF-3"),
            "implemented in a file that is not there"
        );
        assert!(!has("CODE_NOT_FOUND", "RF-1") && !has("CODE_NOT_FOUND", "RF-2"));
        assert!(has("NFR_BAD_CHARACTERISTIC", "RNF-2"));
        assert!(has("NFR_NO_METRIC", "RNF-2") && has("NFR_NO_VERIFICATION", "RNF-2"));
        assert!(!p.iter().any(|x| x.id == "RNF-1"), "{p:#?}");
        assert!(has("ADR_NO_STATUS", "ADR-2") && has("ADR_MISSING_SECTION", "ADR-2"));
        assert!(!p.iter().any(|x| x.id == "ADR-1"));
        // errors first, gaps after
        let first_gap = p.iter().position(|x| x.severity == "gap").unwrap();
        assert!(p[first_gap..].iter().all(|x| x.severity == "gap"));
        let rf3 = p.iter().find(|x| x.code == "BAD_PRIORITY").unwrap();
        assert_eq!(rf3.file, "docs/spec/requirements.md");
        assert!(rf3.line > 0);
    }

    #[test]
    fn duplicates_wrong_files_and_headings_without_an_id_are_errors() {
        let d = tempfile::tempdir().unwrap();
        write(
            d.path(),
            "docs/spec/requirements.md",
            "## RF-1 — a\nPrioridade: Must\nCritérios:\n- Dado a, quando b, então c\n\n## RF-1 — b\nPrioridade: Must\nCritérios:\n- Dado a, quando b, então c\n\n## RN-4 — misplaced\n\n## Login\n",
        );
        write(
            d.path(),
            "docs/spec/constraints.md",
            "## RT-1 — ../secrets\nCódigo: ../x, /etc/passwd\n",
        );
        let p = check(&load(d.path()));
        let codes: Vec<&str> = p.iter().map(|x| x.code).collect();
        assert!(codes.contains(&"DUP_ID"), "{p:#?}");
        assert!(codes.contains(&"WRONG_FILE"));
        assert!(codes.contains(&"BAD_ID"));
        assert_eq!(p.iter().filter(|x| x.code == "BAD_PATH").count(), 2);
    }

    #[test]
    fn what_was_inferred_from_the_code_is_a_gap_until_a_person_confirms_it() {
        let d = tempfile::tempdir().unwrap();
        write(
            d.path(),
            "docs/spec/requirements.md",
            "## RF-1 — a\nPrioridade: Must\nConfiança: inferida\nCritérios:\n- Dado a, quando b, então c\n\n## RF-2 — b\nPrioridade: Must\nConfiança: confirmada\nCritérios:\n- Dado a, quando b, então c\n",
        );
        let s = load(d.path());
        assert_eq!(s.confidence(), (1, 1));
        let p = check(&s);
        let inf: Vec<&Problem> = p.iter().filter(|x| x.code == "INFERRED").collect();
        assert_eq!(inf.len(), 1);
        assert_eq!((inf[0].id.as_str(), inf[0].severity), ("RF-1", "gap"));
    }

    #[test]
    fn no_spec_is_one_gap_that_says_how_to_start() {
        let d = tempfile::tempdir().unwrap();
        let p = check(&load(d.path()));
        assert_eq!(p.len(), 1);
        assert_eq!((p[0].code, p[0].severity), ("NO_SPEC", "gap"));
        assert!(p[0].message.contains("/spec"));
    }

    #[test]
    fn a_change_to_product_code_shows_that_sales_follow_the_same_rule() {
        let d = shop();
        let s = load(d.path());
        let t = trace(&s, "src/products/register.ts");
        assert_eq!(
            t.direct.iter().map(|h| h.id.as_str()).collect::<Vec<_>>(),
            vec!["RF-1"]
        );
        let rel: Vec<(&str, &str)> = t
            .related
            .iter()
            .map(|h| (h.id.as_str(), h.via.as_str()))
            .collect();
        assert!(rel.contains(&("RN-1", "rule")), "{rel:?}");
        assert!(rel.contains(&("RF-2", "shares-rule")), "{rel:?}");
        let rf2 = t.related.iter().find(|h| h.id == "RF-2").unwrap();
        assert_eq!(rf2.code, vec!["src/sales/checkout.ts"]);
        assert!(
            t.adrs.iter().any(|a| a.starts_with("ADR-1 (accepted)")),
            "{:?}",
            t.adrs
        );
        // by id: the quality requirement that names RF-2 comes with it
        let t = trace(&s, "RF-2");
        assert_eq!(t.direct[0].via, "named");
        assert!(
            t.related
                .iter()
                .any(|h| h.id == "RNF-1" && h.via == "named-by"),
            "{:?}",
            t.related
        );
        // a folder covers the files under it
        assert_eq!(trace(&s, "src/products").direct.len(), 1);
        assert!(trace(&s, "src/other.rs").direct.is_empty());
    }

    #[test]
    fn ids_are_found_in_text_and_adr_numbers_lose_their_zeros() {
        assert_eq!(
            ids_in("see RF-12, RN-3 and ADR-0007; not XRF-1 nor RF-"),
            vec!["RF-12", "RN-3", "ADR-7"]
        );
        assert_eq!(ids_in("RNF-2."), vec!["RNF-2"]);
        assert_eq!(
            canon(ISO25010, "Desempenho (latência)"),
            Some("performance efficiency")
        );
        assert_eq!(canon(ISO25010, "Segurança"), Some("security"));
        assert_eq!(canon(PRIORITIES, "Won't"), Some("wont"));
    }
}
