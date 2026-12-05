//! A2 — the Co-Dev's `pricing` tool: what the folder measures, the arithmetic of an estimate and the check of the
//! estimate document's sources. The rules are `tutor_board::project::pricing` (pure); this only reads the folder,
//! the Project and the document.
//!
//! Only in the pricing sessions (`/pricing`, scope `pricing`, toolset 23). Every action only reads: it never
//! writes (the model writes `docs/pricing/estimate.md` with `write`, a proposal reviewed in the editor), never
//! creates a Project (a read never does) and never goes to the network (research is `web_fetch`, decided by the
//! policy).

use std::io::Read;
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use tutor_agent::tool::{Tool, ToolCtx, ToolOutput};
use tutor_board::project::pricing::{self, EstimateInput, Facts};
use tutor_board::project::{reports, spec, ProjectStore};

pub const NAME: &str = "pricing";

const DESCRIPTION: &str = "Price this software from what is measured, by action. `facts`: what the folder measures \
now — the specification (requirements by priority, built or not, criteria), the Project (issues by state, points \
done and open, the open issues with no estimate, the velocity of the closed sprints) and the code (production and \
test lines); every number is «medido». `estimate`: the arithmetic of an estimate from your inputs in `estimate` — \
the size in points, the hours a point takes (`hours_per_point` low/likely/high, PERT) or the team's `velocity`, the \
rates by role with their shares, contingency, the margin on the price, tax, extra and monthly costs, a \
subscription; it returns effort, duration, cost, price and price with tax as low/expected/high with the formulas — \
copy them, never recompute. `check`: the estimate document (default docs/pricing/estimate.md) has an assumptions \
table whose every row says its source (medido, pessoa, pesquisa <URL> <AAAA-MM-DD>, suposição). Every action only \
reads.";

/// The code files counted, and the bytes read to count their lines.
const MAX_FILES: usize = 20_000;
const MAX_FILE_BYTES: u64 = 1 << 20;
const MAX_TOTAL_BYTES: u64 = 64 << 20;
/// The estimate document read by `check`.
const MAX_DOC_BYTES: u64 = 512 << 10;

pub struct PricingTool {
    /// The project folder the session prices (the workspace's project, H2): specification, code and document.
    board: PathBuf,
    /// The Project store (`None`: tests, CLI — no Project facts).
    db: Option<PathBuf>,
}

impl PricingTool {
    pub fn new(board: PathBuf, db: Option<PathBuf>) -> PricingTool {
        PricingTool { board, db }
    }

    fn project(&self) -> Option<(tutor_board::project::Project, Vec<reports::Velocity>)> {
        let store = ProjectStore::open(self.db.as_ref()?).ok()?;
        let key = self.board.display().to_string();
        let exists: bool = store
            .conn()
            .query_row("SELECT 1 FROM projects WHERE root = ?1", [&key], |_| {
                Ok(true)
            })
            .unwrap_or(false);
        if !exists {
            return None; // never created by a read
        }
        let now = crate::board::now_ms();
        let p = store.load(&key, now).ok()?;
        let velocity = reports::compute(store.conn(), &key, now)
            .map(|r| r.velocity)
            .unwrap_or_default();
        Some((p, velocity))
    }

    fn facts(&self) -> Facts {
        let s = spec::load(&self.board);
        let project = self.project();
        let mut total = 0u64;
        let files: Vec<(String, usize)> =
            tutor_agent::issue_prompt::project_files(&self.board, MAX_FILES)
                .into_iter()
                .filter(|p| {
                    tutor_board::project::reverse::is_production(p)
                        || tutor_board::project::methods::is_test_path(p)
                })
                .filter_map(|p| {
                    let lines = count_lines(&self.board.join(&p), &mut total)?;
                    Some((p, lines))
                })
                .collect();
        Facts {
            spec: pricing::spec_facts(&s, project.as_ref().map(|(p, _)| p.issues.as_slice())),
            project: project.map(|(p, v)| pricing::project_facts(&p, &v)),
            code: pricing::code_facts(&files),
        }
    }

    fn check(&self, file: &str) -> Result<String, String> {
        let path = crate::debug_tool::inside(&self.board, file)?;
        let mut text = String::new();
        std::fs::File::open(&path)
            .map_err(|e| {
                format!("{file}: {e} — write the estimate first (`write`), then check it")
            })?
            .take(MAX_DOC_BYTES)
            .read_to_string(&mut text)
            .map_err(|e| format!("{file}: {e}"))?;
        let today = pricing::date_of(crate::board::now_ms() / 1000);
        Ok(pricing::render_check(file, &pricing::check(&text, &today)))
    }
}

/// The lines of a text file within the limits (`None`: too big, not text, or the budget is spent).
fn count_lines(path: &Path, total: &mut u64) -> Option<usize> {
    let len = std::fs::metadata(path).ok()?.len();
    if len > MAX_FILE_BYTES || *total + len > MAX_TOTAL_BYTES {
        return None;
    }
    *total += len;
    let bytes = std::fs::read(path).ok()?;
    if bytes.contains(&0) {
        return None;
    }
    let n = bytes.iter().filter(|&&b| b == b'\n').count();
    Some(n + usize::from(bytes.last().is_some_and(|&b| b != b'\n')))
}

impl Tool for PricingTool {
    fn name(&self) -> &str {
        NAME
    }
    fn description(&self) -> &str {
        DESCRIPTION
    }
    fn input_schema(&self) -> Value {
        let cost = json!({
            "type": "object",
            "properties": {"name": {"type": "string"}, "amount": {"type": "number", "minimum": 0}},
            "required": ["name", "amount"],
            "additionalProperties": false
        });
        json!({
            "type": "object",
            "properties": {
                "action": {"type": "string", "enum": ["facts", "estimate", "check"]},
                "estimate": {
                    "type": "object",
                    "description": "for `estimate`: give exactly one of hours_per_point or velocity",
                    "properties": {
                        "currency": {"type": "string", "description": "ISO 4217: AOA, EUR, USD, BRL"},
                        "points": {"type": "number", "description": "the size of the work, in story points"},
                        "hours_per_point": {
                            "type": "object",
                            "properties": {"low": {"type": "number"}, "likely": {"type": "number"}, "high": {"type": "number"}},
                            "required": ["low", "likely", "high"],
                            "additionalProperties": false
                        },
                        "velocity": {
                            "type": "object",
                            "description": "the team's pace: points finished per iteration, working days of an iteration, people full time",
                            "properties": {
                                "per_iteration": {"type": "array", "items": {"type": "number"}},
                                "working_days": {"type": "number"},
                                "team_size": {"type": "number"}
                            },
                            "required": ["per_iteration", "working_days", "team_size"],
                            "additionalProperties": false
                        },
                        "roles": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "name": {"type": "string"},
                                    "rate": {"type": "number", "description": "per hour, in the currency"},
                                    "share": {"type": "number", "description": "the part of the work (shares add up to 1)"}
                                },
                                "required": ["name", "rate", "share"],
                                "additionalProperties": false
                            }
                        },
                        "hours_per_day": {"type": "number", "description": "default 8"},
                        "team_size": {"type": "number", "description": "people full time (gives the duration without a velocity)"},
                        "contingency_pct": {"type": "number"},
                        "margin_pct": {"type": "number", "description": "the margin on the price: price = cost ÷ (1 − margin)"},
                        "tax_pct": {"type": "number"},
                        "extras": {"type": "array", "items": cost.clone(), "description": "one-off costs besides the work"},
                        "monthly": {"type": "array", "items": cost, "description": "running costs per month"},
                        "subscription": {
                            "type": "object",
                            "properties": {"months": {"type": "integer", "minimum": 1}, "customers": {"type": "integer", "minimum": 1}},
                            "required": ["months", "customers"],
                            "additionalProperties": false
                        }
                    },
                    "required": ["currency", "points", "roles"],
                    "additionalProperties": false
                },
                "file": {"type": "string", "description": "for `check`: the document, relative to the project (default docs/pricing/estimate.md)"}
            },
            "required": ["action"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        true
    }
    fn run(&self, input: &Value, _ctx: &ToolCtx) -> ToolOutput {
        match input["action"].as_str().unwrap_or("") {
            "facts" => ToolOutput::ok(pricing::render_facts(&self.facts())),
            "estimate" => {
                let Some(e) = input.get("estimate") else {
                    return ToolOutput::err(
                        "`estimate` needs the `estimate` object (currency, points, roles…)",
                    );
                };
                match serde_json::from_value::<EstimateInput>(e.clone()) {
                    Err(err) => ToolOutput::err(format!("estimate: {err}")),
                    Ok(i) => match pricing::estimate(&i) {
                        Ok(est) => ToolOutput::ok(pricing::render_estimate(&est)),
                        Err(errs) => ToolOutput::err(format!(
                            "the estimate's input has problems — fix them all and call again:\n- {}",
                            errs.join("\n- ")
                        )),
                    },
                }
            }
            "check" => match self.check(input["file"].as_str().unwrap_or(pricing::ESTIMATE_FILE)) {
                Ok(t) => ToolOutput::ok(t),
                Err(e) => ToolOutput::err(e),
            },
            other => ToolOutput::err(format!(
                "unknown action «{other}»: facts, estimate or check"
            )),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicBool;
    use std::sync::Arc;

    fn ctx(root: &Path) -> ToolCtx {
        ToolCtx {
            root: root.to_path_buf(),
            cancel: Arc::new(AtomicBool::new(false)),
        }
    }

    /// The acceptance of A2: a folder with a spec, a Project with points and a closed sprint, and code — the facts
    /// are what is there, the estimate is the arithmetic, the document's sources are checked.
    #[test]
    fn the_pricing_tool_measures_computes_and_checks() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path().join("shop");
        std::fs::create_dir_all(root.join("docs/spec")).unwrap();
        std::fs::create_dir_all(root.join("src")).unwrap();
        std::fs::create_dir_all(root.join("tests")).unwrap();
        std::fs::write(
            root.join("docs/spec/requirements.md"),
            "# Requisitos\n\n## RF-1 — Registar produto\n\nPrioridade: Must\nCritérios:\n- Dado A, quando B, então C\n\n## RF-2 — Vender\n\nPrioridade: Should\nCritérios:\n- Dado A, quando B, então C\n",
        )
        .unwrap();
        std::fs::write(root.join("src/shop.rs"), "fn a() {}\nfn b() {}\nfn c() {}").unwrap();
        std::fs::write(root.join("tests/shop.rs"), "#[test]\nfn t() {}\n").unwrap();
        let db = d.path().join("board.sqlite3");
        let key = root.display().to_string();
        {
            use tutor_board::project::Op;
            let mut st = ProjectStore::open(&db).unwrap();
            for (title, points) in [("Registar produto (RF-1)", Some(5)), ("Relatórios", None)] {
                st.apply(
                    &key,
                    "ana",
                    1,
                    Op::CreateIssue {
                        title: title.into(),
                        kind: "story".into(),
                        priority: "high".into(),
                        points,
                        epic: String::new(),
                        description: String::new(),
                        acceptance: vec![],
                        sprint: None,
                        reason: None,
                    },
                )
                .unwrap();
            }
        }
        let t = PricingTool::new(root.clone(), Some(db.clone()));
        let c = ctx(&root);
        let facts = t.run(&json!({"action": "facts"}), &c);
        assert!(!facts.is_error, "{}", facts.content);
        let f = &facts.content;
        assert!(f.contains("requirements: 2 (must 1, should 1)"), "{f}");
        assert!(
            f.contains("requirements no issue implements (no estimate yet): RF-2"),
            "{f}"
        );
        assert!(f.contains("points: 5 total, 0 done, 5 open"), "{f}");
        assert!(f.contains("open issues with no estimate: 1"), "{f}");
        assert!(
            f.contains("production: 1 files, 3 lines; tests: 1 files, 2 lines"),
            "{f}"
        );
        // a read never creates a Project
        let other = PricingTool::new(d.path().join("other"), Some(db.clone()));
        assert!(other
            .run(&json!({"action": "facts"}), &c)
            .content
            .contains("no Project in this folder"));
        let n: i64 = ProjectStore::open(&db)
            .unwrap()
            .conn()
            .query_row("SELECT COUNT(*) FROM projects", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 1);

        let est = t.run(
            &json!({"action": "estimate", "estimate": {
                "currency": "AOA", "points": 10,
                "hours_per_point": {"low": 4, "likely": 6, "high": 14},
                "roles": [{"name": "dev", "rate": 10000, "share": 1}],
                "margin_pct": 20, "tax_pct": 14
            }}),
            &c,
        );
        assert!(!est.is_error, "{}", est.content);
        // 10 × 7 h × 10 000 = 700 000; ÷ 0.8 = 875 000; × 1.14 = 997 500
        assert!(
            est.content.contains("| price with tax |") && est.content.contains("997 500.00"),
            "{}",
            est.content
        );
        let bad = t.run(&json!({"action": "estimate", "estimate": {"currency": "AOA", "points": 10, "roles": []}}), &c);
        assert!(bad.is_error && bad.content.contains("exactly one of hours_per_point"));

        let missing = t.run(&json!({"action": "check"}), &c);
        assert!(missing.is_error && missing.content.contains("write the estimate first"));
        std::fs::create_dir_all(root.join("docs/pricing")).unwrap();
        std::fs::write(
            root.join(pricing::ESTIMATE_FILE),
            "# Estimativa\n\n| Item | Valor | Fonte |\n|---|---|---|\n| Pontos | 10 | medido |\n| Taxa | 10 000 | pessoa |\n| Margem | 20 % | suposição |\n| Imposto | 14 % | memória |\n",
        )
        .unwrap();
        let chk = t.run(&json!({"action": "check"}), &c);
        assert!(
            chk.content.contains("4 assumption rows") && chk.content.contains("BAD_SOURCE"),
            "{}",
            chk.content
        );
        assert!(chk.content.contains("must confirm: Margem"));
        assert!(
            t.run(&json!({"action": "check", "file": "../x.md"}), &c)
                .is_error
        );
        assert!(t.read_only());
    }
}
