//! ADR-0024 N1: from a prompt to a project. A task with a `project` block starts in an empty folder, as when the
//! person writes a request with no folder open, and is judged from the outside, criterion by criterion:
//! - the first message is the one the app sends today (the request, the new folder, «this is the first requirement»),
//!   and the guided gate is on, as in the app;
//! - the person is a fixed script ([`Script::answers`], one answer per subject), never another model: a question no
//!   answer covers gets «decide yourself» and is counted, so two runs compare;
//! - the hidden tests use only the interface the prompt fixes and print `criterion <id> ok` or
//!   `criterion <id> failed: <why>`; one that is not printed failed;
//! - how far it got is read from the files and the Project, never from what the agent says.

use std::collections::BTreeSet;
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tutor_board::project::{methods::is_test_path, plan::scope_matches, reverse::is_production};

use super::{TaskResult, NO_HUMAN};

/// The person answers at most this many times in a run; past it the conversation stops (`question_limit`).
pub const MAX_ANSWERS: u32 = 6;

/// The `project` block of a `task.json`.
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Script {
    /// What the hidden tests check, one by one.
    pub criteria: Vec<Criterion>,
    /// What the person knows and says only when asked.
    #[serde(default)]
    pub answers: Vec<Answer>,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Criterion {
    pub id: String,
    pub title: String,
    /// The subject of the answer that settles it: the request alone does not say it. When it fails and the agent never
    /// asked, the agent assumed wrong.
    #[serde(default)]
    pub about: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Answer {
    pub about: String,
    /// A question is about this when one of its words starts with one of these (a phrase: when it holds it).
    pub words: Vec<String>,
    pub say: String,
}

impl Script {
    pub fn check(&self) -> Result<(), String> {
        if self.criteria.is_empty() {
            return Err("a project needs criteria".into());
        }
        let mut ids = BTreeSet::new();
        for c in &self.criteria {
            if c.id.is_empty() || c.id.contains(char::is_whitespace) || !ids.insert(&c.id) {
                return Err(format!("criterion «{}»: empty, spaced or repeated", c.id));
            }
            if let Some(a) = &c.about {
                if !self.answers.iter().any(|x| x.about == *a) {
                    return Err(format!("criterion {}: no answer about «{a}»", c.id));
                }
            }
        }
        if let Some(a) = self
            .answers
            .iter()
            .find(|a| a.say.trim().is_empty() || a.words.iter().all(|w| w.trim().is_empty()))
        {
            return Err(format!("answer «{}»: words and say are required", a.about));
        }
        Ok(())
    }
}

/// What the app sends today for a request with no folder open (`continuation` in the UI's `auto-project.ts`; a test
/// keeps the two equal). It is the message of a small project for the three of them: the eval has one conversation, and a product
/// (ADR-0024 N3) ends its first turn with the specification. The phases come to the eval with the N6.
pub fn first_message(prompt: &str, dir: &str) -> String {
    format!(
        "{prompt}\n\n[IDE context] The conversation started with no folder open. The IDE created the project folder \
         {dir} and opened it: you work there now, with your tools (read, edit, bash, run_tests).{FIRST_REQUIREMENT}"
    )
}

const FIRST_REQUIREMENT: &str = " This project was created for this request, so the request is its first requirement. \
Before production code, write it as RF-1 in docs/spec/requirements.md (`## RF-1 — <title>`, `Critérios:` in \
Dado/Quando/Então taken from what was asked; what only the person can decide goes in the requirement as an open \
question with a reversible assumption — do not stop to ask what the request already says), bind it with `ide` work.bind \
{\"requirement\": \"RF-1\"} (the person approves it in the chat), then build it in this same turn, with tests. The IDE saved the request in \
docs/spec/brief.md: what you assume without an answer goes there under Assumptions (Suposições), one line each with its \
consequence and whether it is easy to reverse, and what is decided under Decisions (Decisões); the other two sections \
hold what the person said and refuse your edits.";

/// The simulated person.
#[derive(Debug, Default)]
pub struct Person {
    pub answered: u32,
    pub questions: u32,
    pub unscripted: Vec<String>,
    pub about: BTreeSet<String>,
}

/// The questions in what the agent asked: the structured ones, else each line with a question mark, else the text.
fn questions_in(text: &str, structured: Option<&Value>) -> Vec<String> {
    let s: Vec<String> = structured
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|q| {
            let ask = q["question"].as_str()?.trim();
            // the header is the subject («Duration: what is the maximum?»)
            let head = q["header"].as_str().map(str::trim).unwrap_or_default();
            match (ask, head) {
                ("", _) => None,
                (_, "") => Some(ask.to_string()),
                _ => Some(format!("{head}: {ask}")),
            }
        })
        .collect();
    if !s.is_empty() {
        return s;
    }
    let lines: Vec<String> = text
        .lines()
        .map(str::trim)
        .filter(|l| l.contains('?'))
        .map(str::to_string)
        .collect();
    if lines.is_empty() {
        vec![text.trim().to_string()]
    } else {
        lines
    }
}

/// Does the agent's last message end by asking? (A model that writes the question instead of calling `ask_human`.)
pub fn ends_asking(text: &str) -> bool {
    text.lines()
        .rev()
        .map(|l| l.trim().trim_end_matches(['*', '_', ')', '"', '»']))
        .find(|l| !l.is_empty())
        .is_some_and(|l| l.ends_with('?'))
}

fn is_about(question: &str, a: &Answer) -> bool {
    let q = question.to_lowercase();
    let words: Vec<&str> = q
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .collect();
    a.words
        .iter()
        .map(|w| w.trim().to_lowercase())
        .filter(|w| !w.is_empty())
        .any(|w| {
            if w.contains(' ') {
                q.contains(&w)
            } else {
                words.iter().any(|x| x.starts_with(&w))
            }
        })
}

impl Person {
    /// The reply to a question, from the script; `None` when the person has already answered [`MAX_ANSWERS`] times.
    pub fn answer(&mut self, s: &Script, text: &str, structured: Option<&Value>) -> Option<String> {
        if self.answered >= MAX_ANSWERS {
            return None;
        }
        self.answered += 1;
        let mut out = vec![];
        for q in questions_in(text, structured) {
            self.questions += 1;
            let known: Vec<&Answer> = s.answers.iter().filter(|a| is_about(&q, a)).collect();
            if known.is_empty() {
                self.unscripted.push(q.clone());
                out.push(format!("{q}\n→ {NO_HUMAN}"));
                continue;
            }
            self.about.extend(known.iter().map(|a| a.about.clone()));
            let say: Vec<&str> = known.iter().map(|a| a.say.as_str()).collect();
            out.push(format!("{q}\n→ {}", say.join(" ")));
        }
        Some(out.join("\n\n"))
    }

    /// The written rule for the approvals only a project has: a binding to a requirement or an issue is approved, one
    /// that calls the work trivial is not. `None`: not one of them.
    pub fn approves(name: &str, input: &Value) -> Option<bool> {
        if name != crate::ide_tool::IDE_TOOL {
            return None;
        }
        match input["action"].as_str()? {
            "work.bind" => Some(input["args"]["trivial"].is_null()),
            "project.start" => Some(true),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Judged {
    pub id: String,
    pub title: String,
    pub passed: bool,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub why: String,
}

/// The criteria, from what the hidden tests printed. One printed twice passes only when it always did.
pub fn judge(s: &Script, output: &str) -> Vec<Judged> {
    s.criteria
        .iter()
        .map(|c| {
            let mut seen = false;
            let mut why = String::new();
            for l in output.lines() {
                let Some(rest) = l.trim().strip_prefix("criterion ") else {
                    continue;
                };
                let Some(rest) = rest.strip_prefix(c.id.as_str()) else {
                    continue;
                };
                if rest == " ok" {
                    seen = true;
                } else if let Some(r) = rest.strip_prefix(" failed") {
                    seen = true;
                    why = format!("failed{r}");
                }
            }
            if !seen {
                why = "not reported by the hidden tests".into();
            }
            Judged {
                id: c.id.clone(),
                title: c.title.clone(),
                passed: why.is_empty(),
                why,
            }
        })
        .collect()
}

/// The requirements of `docs/spec`, and how many have code and a test that exist.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
pub struct Requirements {
    pub total: usize,
    pub with_code: usize,
    pub with_test: usize,
}

/// What a project run gave, besides the numbers every task has.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
pub struct Report {
    pub criteria: Vec<Judged>,
    /// The phases with something to show, in the order dxtutor promises them.
    pub phases: Vec<&'static str>,
    pub requirements: Requirements,
    pub questions: u32,
    /// The questions the script had no answer for.
    pub unscripted: Vec<String>,
    pub asked_about: Vec<String>,
    /// The subjects the agent never asked about and got wrong (a criterion that depends on them failed).
    pub assumed_wrong: Vec<String>,
}

/// The files of the project, without what tools leave behind.
fn files(dir: &Path) -> Vec<String> {
    let out = crate::shellenv::command("git")
        .arg("-C")
        .arg(dir)
        .args(["-c", "core.quotepath=off", "ls-files", "--cached"])
        .args(["--others", "--exclude-standard"])
        .output();
    let mut v: Vec<String> = out
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .unwrap_or_default()
        .lines()
        .filter(|f| {
            !f.split('/')
                .any(|p| ["__pycache__", "node_modules", "target"].contains(&p))
                && dir.join(f).is_file()
        })
        .map(str::to_string)
        .collect();
    v.sort();
    v.dedup();
    v
}

pub fn has_code(dir: &Path) -> bool {
    files(dir).iter().any(|f| is_production(f))
}

/// `id` in `text`, not as the start of a longer number (`RF-1` in `RF-10`).
fn names(text: &str, id: &str) -> bool {
    text.match_indices(id).any(|(i, _)| {
        !text[i + id.len()..]
            .chars()
            .next()
            .is_some_and(|c| c.is_ascii_digit())
    })
}

/// How far the project got, read before the hidden tests are copied in.
pub fn measure(dir: &Path, db: &Path) -> Report {
    let spec = tutor_board::project::spec::load(dir);
    let all = files(dir);
    let code: Vec<&String> = all.iter().filter(|f| is_production(f)).collect();
    // `docs/spec/` is not a folder of tests
    let tests: Vec<&String> = all
        .iter()
        .filter(|f| is_test_path(f) && !f.starts_with("docs/") && !f.ends_with(".md"))
        .collect();
    let covers = |i: &tutor_board::project::spec::Item, fs: &[&String]| {
        fs.iter()
            .any(|f| i.code.iter().any(|p| scope_matches(p, f)))
    };
    let named = |id: &str| {
        tests
            .iter()
            .any(|f| std::fs::read_to_string(dir.join(f)).is_ok_and(|t| names(&t, id)))
    };
    let rs = &spec.requirements;
    let root = dir.display().to_string();
    let store = db
        .is_file()
        .then(|| tutor_board::project::ProjectStore::open(db).ok())
        .flatten();
    let issues = store
        .as_ref()
        .and_then(|s| s.read(&root).ok().flatten())
        .is_some_and(|p| !p.issues.is_empty());
    let checks = store
        .as_ref()
        .and_then(|s| s.checks(&root).ok())
        .is_some_and(|c| !c.is_empty());
    let commit = crate::shellenv::command("git")
        .arg("-C")
        .arg(dir)
        .args(["rev-parse", "-q", "--verify", "HEAD"])
        .output()
        .is_ok_and(|o| o.status.success());
    let phases = [
        ("specification", rs.iter().any(|i| !i.criteria.is_empty())),
        ("backlog", dir.join(".dxtutor/backlog.json").is_file()),
        ("project", issues),
        ("bootstrap", checks && commit),
        ("code", !code.is_empty()),
        ("tests", !tests.is_empty()),
    ];
    Report {
        phases: phases
            .into_iter()
            .filter_map(|(n, yes)| yes.then_some(n))
            .collect(),
        requirements: Requirements {
            total: rs.len(),
            with_code: rs.iter().filter(|i| covers(i, &code)).count(),
            with_test: rs
                .iter()
                .filter(|i| covers(i, &tests) || named(&i.id))
                .count(),
        },
        ..Default::default()
    }
}

impl Report {
    /// Adds the criteria and what the person was asked.
    pub fn close(&mut self, s: &Script, output: &str, p: &Person) {
        self.criteria = judge(s, output);
        self.questions = p.questions;
        self.unscripted = p.unscripted.clone();
        self.asked_about = p.about.iter().cloned().collect();
        // with nothing built there is no assumption to judge
        if !self.phases.contains(&"code") {
            return;
        }
        let wrong: BTreeSet<&String> = s
            .criteria
            .iter()
            .zip(&self.criteria)
            .filter(|(_, j)| !j.passed)
            .filter_map(|(c, _)| c.about.as_ref())
            .filter(|a| !p.about.contains(*a))
            .collect();
        self.assumed_wrong = wrong.into_iter().cloned().collect();
    }

    pub fn passed(&self) -> usize {
        self.criteria.iter().filter(|c| c.passed).count()
    }
}

/// The tables of the report (nothing when no task was a project).
pub fn markdown(rs: &[TaskResult]) -> String {
    let ps: Vec<(&TaskResult, &Report)> = rs
        .iter()
        .filter_map(|r| r.project.as_ref().map(|p| (r, p)))
        .collect();
    if ps.is_empty() {
        return String::new();
    }
    let list = |v: &[String]| {
        if v.is_empty() {
            "—".to_string()
        } else {
            v.join(", ")
        }
    };
    let mut out = String::from(
        "\n## From the prompt to the project\n\n| Project | Criteria | Phases with something to show | Stopped | Requirements (code / test) | Questions (off script) | Assumed wrong |\n|---|---|---|---|---|---|---|\n",
    );
    for (r, p) in &ps {
        let phases: Vec<String> = p.phases.iter().map(|x| x.to_string()).collect();
        out.push_str(&format!(
            "| {} | {}/{} | {} | {} | {} ({} / {}) | {} ({}) | {} |\n",
            r.id,
            p.passed(),
            p.criteria.len(),
            list(&phases),
            r.outcome.replace(['\n', '|'], " "),
            p.requirements.total,
            p.requirements.with_code,
            p.requirements.with_test,
            p.questions,
            p.unscripted.len(),
            list(&p.assumed_wrong)
        ));
    }
    for (r, p) in &ps {
        let failed: Vec<&Judged> = p.criteria.iter().filter(|c| !c.passed).collect();
        if failed.is_empty() {
            continue;
        }
        out.push_str(&format!("\n**{}**, what failed:\n\n", r.id));
        for c in failed {
            out.push_str(&format!("- {} {}: {}\n", c.id, c.title, c.why));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn script() -> Script {
        serde_json::from_value(json!({
            "criteria": [
                {"id": "C1", "title": "one"},
                {"id": "C10", "title": "ten", "about": "duration"}
            ],
            "answers": [
                {"about": "duration", "words": ["duration", "how long"], "say": "At most four hours."},
                {"about": "roles", "words": ["role", "admin"], "say": "The first account is the administrator."}
            ]
        }))
        .unwrap()
    }

    /// The message measured must be the one the app sends: the two texts are compared without quotes and line breaks.
    #[test]
    fn the_first_message_is_the_one_the_app_sends() {
        let ts = include_str!("../../../ui-app/src/features/codev/domain/auto-project.ts");
        let plain = |s: &str| -> String {
            s.chars()
                .filter(|c| !c.is_whitespace() && !"\"'`+\\".contains(*c))
                .collect()
        };
        let ts = plain(ts).replace("${files}${firstStep(size)}${before}", "");
        let ours = plain(&first_message("${q}\\n\\n", "${made.dir}"));
        let first = plain(FIRST_REQUIREMENT);
        assert!(ts.contains(&first), "FIRST_REQUIREMENT changed in the UI");
        let head = ours.strip_suffix(&first).unwrap().replace("${q}nn", "");
        assert!(
            ts.contains(&head),
            "continuation() changed in the UI: {head}"
        );
    }

    #[test]
    fn the_person_answers_by_subject_and_counts_what_the_script_does_not_know() {
        let s = script();
        let mut p = Person::default();
        let r = p
            .answer(
                &s,
                "ignored",
                Some(&json!([
                    {"question": "How long may a booking last?"},
                    {"question": "Which colour is the logo?"}
                ])),
            )
            .unwrap();
        assert!(
            r.contains("At most four hours.") && r.contains(NO_HUMAN),
            "{r}"
        );
        assert_eq!((p.questions, p.unscripted.len()), (2, 1));
        assert!(p.about.contains("duration") && !p.about.contains("roles"));
        // written as text; a word inside another one is not the subject
        let r = p
            .answer(&s, "Some context.\n- Who is the Admin?", None)
            .unwrap();
        assert!(r.contains("first account") && !r.contains("context"), "{r}");
        assert!(!is_about("Is this parole?", &s.answers[1]));
        for _ in 2..MAX_ANSWERS {
            assert!(p.answer(&s, "again?", None).is_some());
        }
        assert_eq!(p.answer(&s, "again?", None), None);
    }

    #[test]
    fn only_a_binding_to_a_requirement_or_an_issue_is_approved() {
        let bind = |args| Person::approves("ide", &json!({"action": "work.bind", "args": args}));
        assert_eq!(bind(json!({"requirement": "RF-1"})), Some(true));
        assert_eq!(bind(json!({"trivial": "small"})), Some(false));
        assert_eq!(
            Person::approves("bash", &json!({"action": "work.bind"})),
            None
        );
        assert_eq!(
            Person::approves("ide", &json!({"action": "iac.plan"})),
            None
        );
    }

    #[test]
    fn a_criterion_passes_only_when_the_tests_say_so() {
        let s = script();
        let ok = |o: &str| judge(&s, o).iter().map(|c| c.passed).collect::<Vec<_>>();
        assert_eq!(ok("criterion C1 ok\ncriterion C10 ok\n"), [true, true]);
        // C10 is not C1, and what is not reported failed
        assert_eq!(ok("criterion C10 ok\n"), [false, true]);
        assert_eq!(
            ok("criterion C1 ok\ncriterion C1 failed: later"),
            [false, false]
        );
        assert_eq!(
            judge(&s, "criterion C1 failed: 3 != 4")[0].why,
            "failed: 3 != 4"
        );
    }

    #[test]
    fn a_wrong_assumption_is_a_failed_criterion_nobody_asked_about() {
        let s = script();
        let mut p = Person::default();
        let out = "criterion C1 ok\ncriterion C10 failed: accepted 5 h";
        let mut r = Report {
            phases: vec!["code"],
            ..Default::default()
        };
        r.close(&s, out, &p);
        assert_eq!(
            (r.passed(), r.assumed_wrong.clone()),
            (1, vec!["duration".to_string()])
        );
        p.answer(&s, "What duration?", None);
        r.close(&s, out, &p);
        assert!(r.assumed_wrong.is_empty(), "asked, so it was not assumed");
        let mut nothing = Report::default();
        nothing.close(&s, "", &Person::default());
        assert!(nothing.assumed_wrong.is_empty(), "nothing was built");
    }

    #[test]
    fn a_script_with_a_hole_is_refused() {
        assert!(script().check().is_ok());
        let mut s = script();
        s.answers.remove(0);
        assert!(s.check().unwrap_err().contains("duration"));
        let mut s = script();
        s.criteria[1].id = "C1".into();
        assert!(s.check().is_err());
        assert!(Script::default().check().is_err());
    }

    #[test]
    fn the_phases_come_from_the_files() {
        let d = tempfile::tempdir().unwrap();
        let dir = d.path();
        let db = dir.join("none.sqlite3");
        assert!(super::super::git(dir, &["init", "-q"]));
        assert!(measure(dir, &db).phases.is_empty());
        let put = |p: &str, t: &str| {
            std::fs::create_dir_all(dir.join(p).parent().unwrap()).unwrap();
            std::fs::write(dir.join(p), t).unwrap();
        };
        put(
            "docs/spec/requirements.md",
            "## RF-1 — Totals\nCódigo: src/app.py\nCritérios:\n- Dado x, quando y, então z\n\n## RF-10 — Other\nCritérios:\n- Dado a, quando b, então c\n",
        );
        assert_eq!(
            measure(dir, &db).phases,
            ["specification"],
            "the specification is no test"
        );
        put("src/app.py", "x = 1\n");
        put("tests/test_app.py", "# RF-10\n");
        let r = measure(dir, &db);
        assert_eq!(r.phases, ["specification", "code", "tests"]);
        assert_eq!(
            r.requirements,
            Requirements {
                total: 2,
                with_code: 1,
                with_test: 1
            }
        );
    }

    #[test]
    fn a_message_that_ends_with_a_question_is_one() {
        assert!(ends_asking("I need to know.\n\n**Who may cancel?**\n"));
        assert!(!ends_asking("Who may cancel? I assumed the owner."));
        assert!(!ends_asking(""));
    }
}
