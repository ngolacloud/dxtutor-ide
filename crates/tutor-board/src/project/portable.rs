//! The Project as a file of the repository (ADR-0014 P5, Q7): `.dxtutor/board.json`, written from the store and
//! read back without loss — what a team shares with the code, or takes to another machine.
//!
//! - **What goes**: the settings, the issues with their criteria, links and activity, the sprints with the history
//!   the reports read, the releases, the retrospective and the inbox ([`TABLES`]). Every column of those tables goes
//!   (they are read from the schema), so a new column is never forgotten.
//! - **What stays**: what is of this machine or of its work in progress — the audit log, the change sets, test runs,
//!   reviews, claims, deliveries, breakpoints ([`LOCAL_TABLES`]). A table in neither list fails a test.
//! - **The file is not trusted**: anyone who writes to the repository writes it. It is checked whole ([`parse`]) before
//!   anything is touched, [`preview`] says what it brings that decides something (the mandatory checks' commands, the
//!   guided gate off, the functional approvals), and only a person imports it.
//! - **Importing replaces** the Project of the folder, in one transaction. What was there is given back as the same
//!   file, for the caller to keep.

use std::collections::{BTreeMap, BTreeSet};

use rusqlite::types::{Value as Sql, ValueRef};
use serde_json::{json, Map, Value};

use super::*;

/// Where the file lives in the project.
pub const BOARD_PATH: &str = ".dxtutor/board.json";
/// The largest file that is read.
pub const MAX_BYTES: u64 = 32 * 1024 * 1024;
const FORMAT: &str = "dxtutor-board";
/// The version of the file's shape (the columns have the schema's own version, `schema`).
const VERSION: u64 = 1;

/// The tables that go, with their order in the file (the same Project always gives the same text).
pub(super) const TABLES: [(&str, &str); 11] = [
    ("issues", "key"),
    ("acceptance", "key, ord"),
    ("issue_links", "key, kind, ref"),
    ("activity", "id"),
    ("sprints", "id"),
    ("sprint_scope", "id"),
    ("sprint_snapshots", "sprint, kind, key"),
    ("estimate_changes", "id"),
    ("releases", "version"),
    ("retro", "id"),
    ("inbox", "id"),
];

/// The tables that stay in this machine's store.
#[cfg(test)]
pub(super) const LOCAL_TABLES: [&str; 21] = [
    "artifacts",
    "audit",
    "autonomy_delegations",
    "autonomy_events",
    "autonomy_switch",
    "breakpoints",
    "change_sets",
    "deploys",
    "file_claims",
    "iac_accepted",
    "incident_events",
    "incidents",
    "integration_prs",
    "integration_reviews",
    "queue_events",
    "remote_branches",
    "runbook_runs",
    "schema_version",
    "test_cases",
    "test_results",
    "test_runs",
];

/// The columns that hold JSON: they go as JSON, not as text with quotes inside.
const JSON_COLUMNS: [&str; 10] = [
    "wip",
    "dor",
    "dod",
    "checks",
    "dod_done",
    "dor_done",
    "scope",
    "deps",
    "requirements",
    "functional_criteria",
];

fn bad(m: impl Into<String>) -> ProjectError {
    err("invalid", format!("{BOARD_PATH}: {}", m.into()))
}

struct Column {
    name: String,
    /// `INTEGER`, `REAL` or `TEXT`
    kind: String,
    /// it must be in the file: `NOT NULL` without a default
    needed: bool,
    nullable: bool,
}

/// The columns of `table` that go: all but the folder and the row number of this store.
fn columns(c: &Connection, table: &str) -> Result<Vec<Column>, ProjectError> {
    let mut st = c.prepare(&format!("PRAGMA table_info({table})"))?;
    let rows = st
        .query_map([], |r| {
            let (name, kind): (String, String) = (r.get(1)?, r.get(2)?);
            let (not_null, default): (bool, Option<String>) = (r.get(3)?, r.get(4)?);
            let row_number = name == "id" && kind == "INTEGER";
            Ok((
                name == "root" || row_number,
                Column {
                    needed: not_null && default.is_none(),
                    nullable: !not_null,
                    name,
                    kind,
                },
            ))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows
        .into_iter()
        .filter(|(skip, _)| !skip)
        .map(|(_, c)| c)
        .collect())
}

fn is_json(column: &str) -> bool {
    JSON_COLUMNS.contains(&column) || column == "criteria_report"
}

fn rows(
    c: &Connection,
    table: &str,
    order: &str,
    root: &str,
) -> Result<Vec<Map<String, Value>>, ProjectError> {
    let cols = columns(c, table)?;
    let names: Vec<String> = cols.iter().map(|c| format!("\"{}\"", c.name)).collect();
    let mut st = c.prepare(&format!(
        "SELECT {} FROM {table} WHERE root = ?1 ORDER BY {order}",
        names.join(", ")
    ))?;
    let mut q = st.query(params![root])?;
    let mut out = vec![];
    while let Some(r) = q.next()? {
        let mut row = Map::new();
        for (i, col) in cols.iter().enumerate() {
            let v = match r.get_ref(i)? {
                // what is not there is not written: the file stays short
                ValueRef::Null => continue,
                ValueRef::Integer(n) => json!(n),
                ValueRef::Real(n) => json!(n),
                ValueRef::Text(t) => {
                    let t = String::from_utf8_lossy(t);
                    if is_json(&col.name) {
                        serde_json::from_str(&t)
                            .map_err(|e| err("db", format!("{table}.{}: {e}", col.name)))?
                    } else {
                        json!(t)
                    }
                }
                ValueRef::Blob(_) => return Err(err("db", format!("{table}.{}: blob", col.name))),
            };
            row.insert(col.name.clone(), v);
        }
        out.push(row);
    }
    Ok(out)
}

/// The Project of `root` as the file's text (`None`: the folder has no Project).
pub(super) fn export(c: &Connection, root: &str) -> Result<Option<String>, ProjectError> {
    let Some(project) = rows(c, "projects", "root", root)?.pop() else {
        return Ok(None);
    };
    let mut file = Map::new();
    file.insert("format".into(), json!(FORMAT));
    file.insert("version".into(), json!(VERSION));
    file.insert("schema".into(), json!(schema::SCHEMA_VERSION));
    file.insert("project".into(), Value::Object(project));
    for (table, order) in TABLES {
        file.insert(table.into(), json!(rows(c, table, order, root)?));
    }
    serde_json::to_string_pretty(&Value::Object(file))
        .map(|s| Some(s + "\n"))
        .map_err(|e| err("db", e.to_string()))
}

/// A file that was read and checked: every row with the values as the store keeps them.
pub struct Board {
    tables: Vec<(&'static str, Vec<BTreeMap<String, Sql>>)>,
}

fn text(row: &BTreeMap<String, Sql>, column: &str) -> String {
    match row.get(column) {
        Some(Sql::Text(t)) => t.clone(),
        _ => String::new(),
    }
}

fn list<T: serde::de::DeserializeOwned>(
    row: &BTreeMap<String, Sql>,
    column: &str,
) -> Result<Vec<T>, ProjectError> {
    match row.get(column) {
        Some(Sql::Text(t)) => serde_json::from_str(t).map_err(|e| bad(format!("{column}: {e}"))),
        _ => Ok(vec![]),
    }
}

impl Board {
    fn of(&self, table: &str) -> &[BTreeMap<String, Sql>] {
        self.tables
            .iter()
            .find(|(t, _)| *t == table)
            .map_or(&[], |(_, r)| r)
    }

    fn checks(&self) -> Result<Vec<Check>, ProjectError> {
        list(&self.of("projects")[0], "checks")
    }
}

fn value(table: &str, col: &Column, v: &Value) -> Result<Sql, ProjectError> {
    let wrong = || bad(format!("{table}.{} não tem o tipo esperado", col.name));
    if v.is_null() {
        return if col.nullable {
            Ok(Sql::Null)
        } else {
            Err(wrong())
        };
    }
    if is_json(&col.name) {
        return serde_json::to_string(v).map(Sql::Text).map_err(|_| wrong());
    }
    Ok(match col.kind.as_str() {
        "INTEGER" => Sql::Integer(v.as_i64().ok_or_else(wrong)?),
        "REAL" => Sql::Real(v.as_f64().filter(|n| n.is_finite()).ok_or_else(wrong)?),
        _ => Sql::Text(v.as_str().ok_or_else(wrong)?.to_string()),
    })
}

fn read_rows(
    c: &Connection,
    table: &'static str,
    list: &[Value],
) -> Result<Vec<BTreeMap<String, Sql>>, ProjectError> {
    let cols = columns(c, table)?;
    let mut out = vec![];
    for item in list {
        let o = item
            .as_object()
            .ok_or_else(|| bad(format!("uma linha de {table} não é um objecto")))?;
        if let Some(k) = o.keys().find(|k| !cols.iter().any(|c| &c.name == *k)) {
            return Err(bad(format!("{table} tem um campo desconhecido: {k}")));
        }
        let mut row = BTreeMap::new();
        for col in &cols {
            match o.get(&col.name) {
                Some(v) => {
                    row.insert(col.name.clone(), value(table, col, v)?);
                }
                None if col.needed => {
                    return Err(bad(format!("falta {} numa linha de {table}", col.name)))
                }
                None => {}
            }
        }
        out.push(row);
    }
    Ok(out)
}

/// `DX-12`, or the name an issue of the first Board had: plain letters, digits, `-` and `_` (it goes into branch names
/// and prompts), never an option of a command.
fn key_ok(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= 40
        && !key.starts_with('-')
        && key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// A branch git would take, and never an option of a command.
fn branch_ok(b: &str) -> bool {
    !b.starts_with('-')
        && !b.contains("..")
        && !b
            .chars()
            .any(|c| c.is_whitespace() || c.is_control() || "~^:?*[\\".contains(c))
}

/// Reads and checks the whole file. Nothing is written.
pub(super) fn parse(c: &Connection, text_in: &str) -> Result<Board, ProjectError> {
    let file: Value = serde_json::from_str(text_in).map_err(|e| bad(e.to_string()))?;
    if file["format"] != json!(FORMAT) {
        return Err(bad("não é um Project exportado pelo dxtutor"));
    }
    let newer = |v: &Value, ours: u64| v.as_u64().is_none_or(|v| v > ours);
    if newer(&file["version"], VERSION) || newer(&file["schema"], schema::SCHEMA_VERSION as u64) {
        return Err(bad(
            "foi escrito por uma versão mais nova do dxtutor: actualiza a app",
        ));
    }
    let known = |k: &str| {
        ["format", "version", "schema", "project"].contains(&k) || TABLES.iter().any(|t| t.0 == k)
    };
    if let Some(k) = file.as_object().and_then(|o| o.keys().find(|k| !known(k))) {
        return Err(bad(format!("secção desconhecida: {k}")));
    }
    let mut tables = vec![(
        "projects",
        read_rows(c, "projects", std::slice::from_ref(&file["project"]))?,
    )];
    for (table, _) in TABLES {
        let rows = match &file[table] {
            Value::Null => vec![],
            Value::Array(a) => read_rows(c, table, a)?,
            _ => return Err(bad(format!("{table} não é uma lista"))),
        };
        tables.push((table, rows));
    }
    // a file of before the ids: each issue gets the one every machine reaches from it
    for i in tables
        .iter_mut()
        .filter(|(t, _)| *t == "issues")
        .flat_map(|(_, rows)| rows)
        .filter(|i| !i.contains_key("uid"))
    {
        let created = match i.get("created") {
            Some(Sql::Integer(n)) => *n,
            _ => 0,
        };
        let id = uid::of_before(&text(i, "key"), created);
        i.insert("uid".into(), Sql::Text(id));
    }
    let mut b = Board { tables };
    let top = check(&b)?;
    // a counter behind the issues that exist would give a new one the key of another
    let project = &mut b.tables[0].1[0];
    if !matches!(project.get("seq"), Some(Sql::Integer(n)) if *n >= top) {
        project.insert("seq".into(), Sql::Integer(top));
    }
    Ok(b)
}

/// What the store's own operations never let in. Gives the highest number the issues of the prefix use.
fn check(b: &Board) -> Result<i64, ProjectError> {
    let p = &b.of("projects")[0];
    one_of(&text(p, "method"), &METHODS, "método")?;
    let prefix = text(p, "key_prefix");
    if prefix.is_empty() || prefix.len() > 8 || !prefix.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err(bad(format!("prefixo inválido: {prefix}")));
    }
    if let Some(Sql::Text(w)) = p.get("wip") {
        serde_json::from_str::<BTreeMap<String, u32>>(w).map_err(|e| bad(format!("wip: {e}")))?;
    }
    list::<String>(p, "dor")?;
    list::<String>(p, "dod")?;
    if valid_checks(b.checks()?)? != b.checks()? {
        return Err(bad("as verificações obrigatórias não estão bem escritas"));
    }

    for s in b.of("sprints") {
        one_of(
            &text(s, "state"),
            &["planned", "active", "closed"],
            "estado de sprint",
        )?;
    }
    let active = |s: &&BTreeMap<String, Sql>| text(s, "state") == "active";
    if b.of("sprints").iter().filter(active).count() > 1 {
        return Err(bad("tem mais do que uma sprint activa"));
    }
    let mut keys = BTreeSet::new();
    let mut ids = BTreeSet::new();
    let mut top: i64 = 0;
    for i in b.of("issues") {
        let key = text(i, "key");
        if !key_ok(&key) {
            return Err(bad(format!("chave de issue inválida: {key}")));
        }
        let id = text(i, "uid");
        if !uid::valid(&id) {
            return Err(bad(format!("{key}: id inválido")));
        }
        if !ids.insert(id.clone()) {
            return Err(bad(format!("{key}: o id {id} é o de outra issue")));
        }
        one_of(&text(i, "kind"), &KINDS, "tipo")?;
        one_of(&text(i, "priority"), &PRIORITIES, "prioridade")?;
        one_of(&text(i, "cos"), &COS, "classe de serviço")?;
        one_of(&text(i, "state"), &STATES, "estado")?;
        if !branch_ok(&text(i, "branch")) {
            return Err(bad(format!("{key}: ramo inválido")));
        }
        list::<bool>(i, "dod_done")?;
        list::<bool>(i, "dor_done")?;
        list::<String>(i, "scope")?;
        list::<String>(i, "deps")?;
        list::<String>(i, "functional_criteria")?;
        if requirement_ids(&list(i, "requirements")?)? != list::<String>(i, "requirements")? {
            return Err(bad(format!("{key}: requisitos mal escritos")));
        }
        if let Some((p, n)) = key.rsplit_once('-') {
            if p == prefix {
                top = top.max(n.parse::<u32>().unwrap_or(0) as i64);
            }
        }
        if !keys.insert(key.clone()) {
            return Err(bad(format!("{key} aparece duas vezes")));
        }
    }
    for table in ["acceptance", "issue_links"] {
        if let Some(r) = b.of(table).iter().find(|r| !keys.contains(&text(r, "key"))) {
            return Err(bad(format!(
                "{table} fala de {}, que não existe",
                text(r, "key")
            )));
        }
    }
    Ok(top)
}

/// What importing the file would do, for the person to read before.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreview {
    pub issues: usize,
    pub sprints: usize,
    /// issues only the file has / both have with a difference / only this Project has (they go away)
    pub added: Vec<String>,
    pub changed: Vec<String>,
    pub removed: Vec<String>,
    /// the settings, or the sprints, releases, retrospective or inbox are not the same
    pub settings_changed: bool,
    pub planning_changed: bool,
    /// the mandatory checks the integration will run, when they are not the ones here
    pub checks: Option<Vec<Check>>,
    /// the file turns the guided gate off, and it is on here
    pub guided_off: bool,
    /// functional approvals the file brings that are not here (`KEY — who`)
    pub approvals: Vec<String>,
    /// nothing to do
    pub same: bool,
}

type Issues = BTreeMap<String, Value>;

/// Each issue with all that is its own, to compare.
fn whole_issues(file: &Value) -> Issues {
    let mut out: Issues = BTreeMap::new();
    for table in ["issues", "acceptance", "issue_links", "activity"] {
        for r in file[table].as_array().into_iter().flatten() {
            let key = r["key"].as_str().unwrap_or_default().to_string();
            let Some(slot) = (match table {
                "issues" => Some(out.entry(key).or_insert_with(|| json!({}))),
                _ => out.get_mut(&key),
            }) else {
                continue;
            };
            match slot[table].as_array_mut() {
                Some(a) => a.push(r.clone()),
                None => slot[table] = json!([r]),
            }
        }
    }
    out
}

fn approvals(issues: &[Map<String, Value>]) -> BTreeSet<String> {
    issues
        .iter()
        .filter_map(|i| {
            let by = i.get("functional_by")?.as_str()?;
            Some(format!("{} — {by}", i.get("key")?.as_str()?))
        })
        .collect()
}

/// The file as [`export`] would write it, from what was checked (its own spelling does not count).
fn normal(c: &Connection, b: &Board) -> Result<String, ProjectError> {
    const TMP: &str = "\u{0}board.json";
    let sp = c.unchecked_transaction()?;
    write(&sp, TMP, b)?;
    let text = export(&sp, TMP)?.ok_or_else(|| bad("vazio"))?;
    sp.rollback()?;
    Ok(text)
}

pub(super) fn preview(
    c: &Connection,
    root: &str,
    b: &Board,
) -> Result<ImportPreview, ProjectError> {
    let parse = |s: String| serde_json::from_str::<Value>(&s).map_err(|e| err("db", e.to_string()));
    let new = parse(normal(c, b)?)?;
    let old = match export(c, root)? {
        Some(s) => parse(s)?,
        None => json!({}),
    };
    let (a, z) = (whole_issues(&old), whole_issues(&new));
    let only = |x: &Issues, y: &Issues| -> Vec<String> {
        x.keys().filter(|k| !y.contains_key(*k)).cloned().collect()
    };
    let changed: Vec<String> = z
        .iter()
        .filter(|(k, v)| a.get(*k).is_some_and(|o| o != *v))
        .map(|(k, _)| k.clone())
        .collect();
    // when it was last touched is not a setting
    let settings = |f: &Value| {
        let mut p = f["project"].clone();
        if let Some(o) = p.as_object_mut() {
            for k in ["updated", "created", "seq", "history_since"] {
                o.remove(k);
            }
        }
        p
    };
    let planning = |f: &Value| -> Vec<Value> {
        [
            "sprints",
            "sprint_scope",
            "sprint_snapshots",
            "estimate_changes",
            "releases",
            "retro",
            "inbox",
        ]
        .iter()
        .map(|t| f.get(*t).cloned().unwrap_or_else(|| json!([])))
        .collect()
    };
    let rows_of = |f: &Value| -> Vec<Map<String, Value>> {
        f["issues"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|i| i.as_object().cloned())
            .collect()
    };
    let here = approvals(&rows_of(&old));
    let checks_here = old["project"]["checks"].clone();
    let checks_new = new["project"]["checks"].clone();
    let (added, removed) = (only(&z, &a), only(&a, &z));
    let (settings_changed, planning_changed) = (
        settings(&old) != settings(&new),
        planning(&old) != planning(&new),
    );
    Ok(ImportPreview {
        issues: z.len(),
        sprints: b.of("sprints").len(),
        same: added.is_empty()
            && removed.is_empty()
            && changed.is_empty()
            && !settings_changed
            && !planning_changed,
        added,
        changed,
        removed,
        settings_changed,
        planning_changed,
        checks: (checks_here != checks_new)
            .then(|| b.checks())
            .transpose()?,
        guided_off: new["project"]["guided"] == json!(0) && old["project"]["guided"] != json!(0),
        approvals: approvals(&rows_of(&new))
            .into_iter()
            .filter(|x| !here.contains(x))
            .collect(),
    })
}

fn write(c: &Connection, root: &str, b: &Board) -> Result<(), ProjectError> {
    for (table, rows) in &b.tables {
        c.execute(
            &format!("DELETE FROM {table} WHERE root = ?1"),
            params![root],
        )?;
        for row in rows {
            let names: Vec<String> = row.keys().map(|k| format!(", \"{k}\"")).collect();
            let marks: Vec<String> = (2..row.len() + 2).map(|n| format!(", ?{n}")).collect();
            let values = std::iter::once(Sql::Text(root.to_string())).chain(row.values().cloned());
            c.execute(
                &format!(
                    "INSERT INTO {table} (root{}) VALUES (?1{})",
                    names.concat(),
                    marks.concat()
                ),
                rusqlite::params_from_iter(values),
            )
            .map_err(|e| bad(format!("{table}: {e}")))?;
        }
    }
    Ok(())
}

/// Replaces the Project of `root` by the file, in the transaction `tx`. Gives what was there, as a file.
pub(super) fn import(
    tx: &Connection,
    root: &str,
    b: &Board,
) -> Result<Option<String>, ProjectError> {
    let before = export(tx, root)?;
    write(tx, root, b)?;
    // it must be a Project the app can show
    read_project(tx, root)?;
    Ok(before)
}
