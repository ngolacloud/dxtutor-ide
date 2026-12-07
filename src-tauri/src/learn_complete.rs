//! The Co-Dev completes a Learning Track exercise (owner decisions, 2026-12-07).
//!
//! The learner asks the Co-Dev to finish the exercise that is open; what it writes goes to the exercise editor as
//! hunks, the learner accepts or rejects them and presses Submit like always. A pass this way is worth no points (the
//! page keeps that score; this module only answers).
//!
//! The rules are here, not in the page:
//! - **What the model sees** ([`exercise`], [`build_prompt`]): the instructions, the task, the entry, what is
//!   forbidden, every hint, the starter files (the read-only ones included: the learner sees them too), the learner's
//!   current files and the output of the last grading. **Never the hidden tests nor the reference solution** — the
//!   page cannot send them either: the backend reads the step from the installed course.
//! - **What comes back** ([`parse_answer`]): whole files, only the ones the learner may change (a project step's
//!   read-only files and unknown paths are dropped and listed); an answer that uses what the exercise forbids is asked
//!   again once, then refused.
//! - **The model** is the cheap one of the Co-Dev's provider ([`crate::git_ai::light_model`]), low effort, no tools;
//!   the model-call policy decides first and the provider redacts the request, like every other path to a model.

use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};
use tutor_agent::Provider;
use tutor_core::lesson::Task;
use tutor_core::{Step, StepKind};

/// The longest answer asked for (whole files).
const ANSWER_TOKENS: u32 = 6_000;
/// The most text of one file, and of the grader's output, that a request carries.
const FILE_MAX: usize = 12_000;
const GRADER_MAX: usize = 4_000;

/// What the learner has in the editor now (sent by the page).
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Current {
    /// The single file of the exercise (a project step: its main file).
    #[serde(default)]
    pub code: String,
    /// A project step: the learner's editable files (path → content).
    #[serde(default)]
    pub files: Option<BTreeMap<String, String>>,
    /// The output of the last grading of this step, when it failed.
    #[serde(default)]
    pub grader: Option<String>,
}

/// The exercise as the model may see it (read by [`exercise`]).
#[derive(Debug, Clone, PartialEq)]
pub struct Exercise {
    pub title: String,
    pub language: String,
    pub task: &'static str,
    pub instructions: String,
    pub entry: String,
    pub forbid: Vec<String>,
    pub hints: Vec<String>,
    /// `None`: a single-file exercise. `Some`: the project's files (path → starter content) and which may change.
    pub project: Option<ProjectView>,
    pub starter: String,
    /// The single file now (a project: unused).
    pub current: String,
    /// A project: the editable files now.
    pub current_files: BTreeMap<String, String>,
    pub grader: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ProjectView {
    pub main: String,
    pub starter: BTreeMap<String, String>,
    pub editable: Vec<String>,
}

/// What goes back to the page: the files to propose in the editor and what it cost.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Completion {
    /// A single-file exercise: the whole file.
    pub code: Option<String>,
    /// A project step: the editable files the model changed (path → whole content).
    pub files: BTreeMap<String, String>,
    /// Paths the model wrote that the learner may not change (dropped).
    pub ignored: Vec<String>,
    /// One or two sentences on what the model did, in the learner's language.
    pub note: String,
    pub provider: String,
    pub model: String,
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub cost_usd: Option<f64>,
}

/// The step `step` of a course in `language` as the model may see it, with what the learner has now. Only a
/// `challenge` (a lesson or a drill has nothing to complete). `pt`: the learner reads the course in Portuguese.
pub fn exercise(
    language: &str,
    step: &Step,
    current: &Current,
    pt: bool,
) -> Result<Exercise, String> {
    if step.kind != StepKind::Challenge {
        return Err(format!(
            "`{}` is not an exercise: only a challenge can be completed",
            step.id
        ));
    }
    let pick = |en: &str, pt_text: &str| -> String {
        if pt && !pt_text.trim().is_empty() {
            pt_text.to_string()
        } else {
            en.to_string()
        }
    };
    let project = step.project.as_ref().map(|p| ProjectView {
        main: p.main.clone(),
        starter: p.starter.clone(),
        editable: p.editable().into_iter().map(str::to_string).collect(),
    });
    let current_files = match &project {
        Some(p) => p
            .editable
            .iter()
            .map(|rel| {
                let now = current
                    .files
                    .as_ref()
                    .and_then(|f| f.get(rel))
                    .cloned()
                    .unwrap_or_else(|| p.starter.get(rel).cloned().unwrap_or_default());
                (rel.clone(), now)
            })
            .collect(),
        None => BTreeMap::new(),
    };
    Ok(Exercise {
        title: pick(&step.title, &step.pt.title),
        language: language.to_string(),
        task: match step.task {
            Task::Write => "write",
            Task::Fix => "fix",
            Task::Complete => "complete",
        },
        instructions: pick(&step.instructions, &step.pt.instructions),
        entry: step.entry.clone(),
        forbid: step
            .forbid
            .iter()
            .filter(|f| !f.trim().is_empty())
            .cloned()
            .collect(),
        hints: step.hints.iter().map(|h| pick(&h.en, &h.pt)).collect(),
        project,
        starter: step.starter.clone(),
        current: current.code.clone(),
        current_files,
        grader: current.grader.clone().unwrap_or_default(),
    })
}

fn cut(s: &str, max: usize) -> String {
    if s.len() <= max {
        return s.to_string();
    }
    let mut end = max;
    while !s.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}\n… (cut)", &s[..end])
}

/// The tail of the grader's output (the failing test is usually at the end).
fn tail(s: &str, max: usize) -> String {
    if s.len() <= max {
        return s.to_string();
    }
    let mut start = s.len() - max;
    while !s.is_char_boundary(start) {
        start += 1;
    }
    format!("(… cut)\n{}", &s[start..])
}

fn system(pt: bool) -> String {
    format!(
        "You complete a programming exercise of a course, in the learner's editor: the learner asked you to finish it. \
Make the hidden tests pass by doing what the instructions ask. Keep the names, the signatures and the code the starter \
already has; change only what is needed; never use what the exercise forbids; never remove or weaken code to fake a \
pass. Reply with each file you changed, whole: a line `FILE: <path>` and then one fenced code block with the entire \
file (a single-file exercise: just one fenced code block, no FILE line). Then a line starting with `NOTE:` and one or \
two sentences, in {}, on what you did and why. No other text.",
        if pt { "Portuguese (Angola)" } else { "English" }
    )
}

/// The request the model gets: the exercise and what the learner has, never the tests nor the solution.
pub fn build_prompt(e: &Exercise) -> String {
    let mut s = format!(
        "Exercise: {}\nLanguage: {}\nTask: {} the code\n",
        e.title, e.language, e.task
    );
    if !e.entry.is_empty() {
        s.push_str(&format!("Entry point: `{}`\n", e.entry));
    }
    if !e.forbid.is_empty() {
        let list: Vec<String> = e.forbid.iter().map(|f| format!("`{f}`")).collect();
        s.push_str(&format!("The answer may not use: {}\n", list.join(", ")));
    }
    s.push_str(&format!(
        "\n## Instructions\n{}\n",
        cut(e.instructions.trim(), FILE_MAX)
    ));
    if !e.hints.is_empty() {
        s.push_str("\n## Hints\n");
        for h in &e.hints {
            s.push_str(&format!("- {}\n", h.trim()));
        }
    }
    match &e.project {
        None => {
            s.push_str(&format!(
                "\n## Starter\n```\n{}\n```\n",
                cut(e.starter.trim_matches('\n'), FILE_MAX)
            ));
            s.push_str(&format!(
                "\n## The learner's file now\n```\n{}\n```\n",
                cut(e.current.trim_matches('\n'), FILE_MAX)
            ));
        }
        Some(p) => {
            s.push_str(&format!(
                "\n## Files (main: `{}`)\nYou may change only: {}\n",
                p.main,
                p.editable
                    .iter()
                    .map(|r| format!("`{r}`"))
                    .collect::<Vec<_>>()
                    .join(", ")
            ));
            for (rel, text) in &p.starter {
                if p.editable.contains(rel) {
                    continue;
                }
                s.push_str(&format!(
                    "\nFILE: {rel} (read-only)\n```\n{}\n```\n",
                    cut(text.trim_matches('\n'), FILE_MAX)
                ));
            }
            for (rel, text) in &e.current_files {
                s.push_str(&format!(
                    "\nFILE: {rel} (the learner's, now)\n```\n{}\n```\n",
                    cut(text.trim_matches('\n'), FILE_MAX)
                ));
            }
        }
    }
    if !e.grader.trim().is_empty() {
        s.push_str(&format!(
            "\n## The last grading failed with\n```\n{}\n```\n",
            tail(e.grader.trim(), GRADER_MAX)
        ));
    }
    s
}

/// What the model answered: the blocks with the path named before each, and the note.
#[derive(Debug, Clone, PartialEq, Default)]
struct Blocks {
    blocks: Vec<(Option<String>, String)>,
    note: String,
}

fn file_line(line: &str) -> Option<String> {
    let t = line
        .trim()
        .trim_matches(|c| c == '*' || c == '#' || c == '`')
        .trim();
    let rest = t
        .strip_prefix("FILE:")
        .or_else(|| t.strip_prefix("File:"))?;
    let path = rest
        .trim()
        .trim_matches(|c| c == '`' || c == '*')
        .trim()
        .trim_start_matches("./");
    let path = path.split_whitespace().next().unwrap_or("");
    (!path.is_empty()).then(|| path.to_string())
}

fn blocks_of(text: &str) -> Blocks {
    let mut out = Blocks::default();
    let mut path: Option<String> = None;
    let mut open: Option<(usize, Vec<&str>)> = None;
    let mut in_note = false;
    for line in text.lines() {
        let t = line.trim_start();
        let ticks = t.chars().take_while(|&c| c == '`').count();
        if let Some((n, body)) = open.as_mut() {
            if ticks >= *n && t.trim_end().chars().all(|c| c == '`') {
                let mut code = body.join("\n");
                code.push('\n');
                out.blocks.push((path.take(), code));
                open = None;
            } else {
                body.push(line);
            }
            continue;
        }
        if ticks >= 3 {
            in_note = false;
            open = Some((ticks, vec![]));
            continue;
        }
        if let Some(p) = file_line(line) {
            in_note = false;
            path = Some(p);
            continue;
        }
        let bare = t.trim_start_matches(['*', '#', ' ']);
        if let Some(rest) = bare.strip_prefix("NOTE:") {
            in_note = true;
            out.note = rest.trim().trim_start_matches('*').trim().to_string();
            continue;
        }
        if in_note && !t.trim().is_empty() {
            if !out.note.is_empty() {
                out.note.push(' ');
            }
            out.note.push_str(t.trim());
        }
    }
    out
}

/// The files of the model's answer, as the editor gets them.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Answer {
    pub code: Option<String>,
    pub files: BTreeMap<String, String>,
    pub ignored: Vec<String>,
    pub note: String,
}

/// Reads the model's answer for `e`: a single-file exercise takes its first block; a project takes the blocks of the
/// files the learner may change (a block without a path is the main file when it is the only editable one).
pub fn parse_answer(text: &str, e: &Exercise) -> Result<Answer, String> {
    let b = blocks_of(text);
    let mut a = Answer {
        note: b.note.chars().take(600).collect(),
        ..Default::default()
    };
    match &e.project {
        None => {
            a.code = b.blocks.into_iter().next().map(|(_, c)| c);
            if a.code.is_none() {
                return Err("the model gave no code".into());
            }
        }
        Some(p) => {
            for (path, code) in b.blocks {
                let path = match path {
                    Some(path) => path,
                    None if p.editable.len() == 1 => p.editable[0].clone(),
                    None => continue,
                };
                if p.editable.contains(&path) {
                    a.files.insert(path, code);
                } else if !a.ignored.contains(&path) {
                    a.ignored.push(path);
                }
            }
            if a.files.is_empty() {
                return Err("the model gave no file the learner may change".into());
            }
        }
    }
    Ok(a)
}

/// What the exercise forbids that the answer uses.
fn uses_forbidden<'a>(a: &Answer, e: &'a Exercise) -> Option<&'a str> {
    a.code
        .iter()
        .chain(a.files.values())
        .find_map(|c| tutor_core::lesson::forbidden(c, &e.forbid))
}

/// Asks `provider` (with `model`) to complete `e`; an answer that uses what is forbidden is asked again once.
pub fn complete_with(
    provider: &dyn Provider,
    provider_id: &str,
    model: &str,
    e: &Exercise,
    pt: bool,
) -> Result<Completion, String> {
    let system = system(pt);
    let prompt = build_prompt(e);
    let (text, used, mut usage) =
        crate::git_ai::ask(provider, model, &system, prompt.clone(), ANSWER_TOKENS)?;
    let mut answer = parse_answer(&text, e)?;
    let mut used = used;
    if let Some(bad) = uses_forbidden(&answer, e) {
        let again = format!(
            "{prompt}\n\nYour previous answer used `{bad}`, which this exercise forbids. Answer again without it."
        );
        let (text, model2, usage2) =
            crate::git_ai::ask(provider, model, &system, again, ANSWER_TOKENS)?;
        usage.input_tokens += usage2.input_tokens;
        usage.output_tokens += usage2.output_tokens;
        usage.cache_read_input_tokens += usage2.cache_read_input_tokens;
        usage.cache_creation_input_tokens += usage2.cache_creation_input_tokens;
        used = model2;
        answer = parse_answer(&text, e)?;
        if let Some(bad) = uses_forbidden(&answer, e) {
            return Err(format!(
                "ANSWER_FORBIDDEN: {bad} (the Co-Dev used it twice)"
            ));
        }
    }
    Ok(Completion {
        code: answer.code,
        files: answer.files,
        ignored: answer.ignored,
        note: answer.note,
        provider: provider_id.into(),
        cost_usd: tutor_agent::cost::cost_usd(&used, &usage),
        model: used,
        input_tokens: usage.input_tokens,
        output_tokens: usage.output_tokens,
    })
}

/// The whole job for the command: the step from the installed course, the policy, the provider and the call.
pub fn complete(
    config: &Path,
    step_id: &str,
    language: Option<&str>,
    current: &Current,
    pt: bool,
    provider: &str,
    model: Option<&str>,
) -> Result<Completion, String> {
    let (course, step) = crate::study::find_step(step_id, language).map_err(|e| e.to_string())?;
    let e = exercise(&course.language, &step, current, pt)?;
    let (p, model) = crate::git_ai::light_provider(config, None, provider, model)?;
    complete_with(p.as_ref(), provider, &model, &e, pt)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::Mutex;
    use tutor_agent::{Effort, ProviderError, Request, Response, StopReason, StreamEvent, Usage};

    /// A model that answers from a list, in order, and keeps what it was asked.
    struct Fake {
        answers: Mutex<Vec<String>>,
        seen: Mutex<Vec<Request>>,
    }
    impl Fake {
        fn new(answers: &[&str]) -> Fake {
            Fake {
                answers: Mutex::new(answers.iter().rev().map(|s| s.to_string()).collect()),
                seen: Mutex::new(vec![]),
            }
        }
    }
    impl Provider for Fake {
        fn stream(
            &self,
            req: &Request,
            _: &mut dyn FnMut(StreamEvent) -> bool,
        ) -> Result<Response, ProviderError> {
            self.seen.lock().unwrap().push(req.clone());
            let text = self.answers.lock().unwrap().pop().unwrap_or_default();
            Ok(Response {
                id: "m".into(),
                model: req.model.clone(),
                content: vec![json!({"type": "text", "text": text})],
                stop_reason: StopReason::EndTurn,
                stop_details: None,
                usage: Usage {
                    input_tokens: 1200,
                    output_tokens: 200,
                    ..Default::default()
                },
                invalid_tool_inputs: vec![],
            })
        }
    }

    const TESTS: &str = "#[test] fn hidden_test_secret() { assert_eq!(double(2), 4); }";
    const SOLUTION: &str = "pub fn double(n: i32) -> i32 { n * 2 } // REFERENCE";

    fn single() -> Step {
        serde_json::from_value(json!({
            "kind": "challenge", "id": "ch-double", "title": "Double it", "points": 10,
            "instructions": "Return twice `n`.", "entry": "double",
            "pt": {"instructions": "Devolve o dobro de `n`."},
            "hints": [{"en": "Multiply.", "pt": "Multiplica."}, "Use `*`."],
            "forbid": [".clone()"],
            "starter": "pub fn double(n: i32) -> i32 { todo!() }\n",
            "tests": TESTS,
            "gabarito": {"solution": SOLUTION, "time": "O(1)", "space": "O(1)", "justification": "x"}
        }))
        .unwrap()
    }

    fn project() -> Step {
        serde_json::from_value(json!({
            "kind": "challenge", "id": "pj-shop", "title": "Shop", "instructions": "Sum the cart.",
            "project": {
                "main": "src/cart.py",
                "starter": {"src/cart.py": "def total(c):\n    pass\n", "src/model.py": "ITEMS = []\n"},
                "readonly": ["src/model.py"],
                "tests": {"tests/test_cart.py": TESTS},
                "solution": {"src/cart.py": SOLUTION},
                "explanation": "x"
            }
        }))
        .unwrap()
    }

    #[test]
    fn the_prompt_never_carries_the_tests_nor_the_solution() {
        let cur = Current {
            code: "pub fn double(n: i32) -> i32 { n + n + 1 }\n".into(),
            files: None,
            grader: Some("test hidden ... FAILED\nleft: 5 right: 4".into()),
        };
        let e = exercise("rust", &single(), &cur, false).unwrap();
        let p = build_prompt(&e);
        assert!(
            p.contains("Return twice `n`.")
                && p.contains("- Multiply.")
                && p.contains("- Use `*`.")
        );
        assert!(p.contains("todo!()") && p.contains("n + n + 1") && p.contains("left: 5 right: 4"));
        assert!(p.contains("may not use: `.clone()`") && p.contains("Entry point: `double`"));
        assert!(!p.contains("hidden_test_secret") && !p.contains("REFERENCE"));

        let pt = build_prompt(&exercise("rust", &single(), &cur, true).unwrap());
        assert!(
            pt.contains("Devolve o dobro")
                && pt.contains("- Multiplica.")
                && pt.contains("- Use `*`.")
        );

        let pj = build_prompt(&exercise("python", &project(), &Current::default(), false).unwrap());
        assert!(pj.contains("You may change only: `src/cart.py`"));
        assert!(pj.contains("FILE: src/model.py (read-only)") && pj.contains("ITEMS = []"));
        assert!(pj.contains("FILE: src/cart.py (the learner's, now)") && pj.contains("pass"));
        assert!(!pj.contains("hidden_test_secret") && !pj.contains("REFERENCE"));
    }

    #[test]
    fn only_a_challenge_is_completed() {
        let concept: Step = serde_json::from_value(json!({
            "kind": "concept", "id": "c1", "title": "Read", "body": "x"
        }))
        .unwrap();
        let e = exercise("rust", &concept, &Current::default(), false).unwrap_err();
        assert!(e.contains("not an exercise"), "{e}");
    }

    #[test]
    fn a_single_file_answer_is_the_first_block_and_the_note() {
        let e = exercise("rust", &single(), &Current::default(), false).unwrap();
        let a = parse_answer(
            "```rust\npub fn double(n: i32) -> i32 {\n    n * 2\n}\n```\n\nNOTE: It multiplies by two.\nThe test wants 4.",
            &e,
        )
        .unwrap();
        assert_eq!(
            a.code.as_deref(),
            Some("pub fn double(n: i32) -> i32 {\n    n * 2\n}\n")
        );
        assert_eq!(a.note, "It multiplies by two. The test wants 4.");
        assert!(parse_answer("I cannot.", &e).is_err());
    }

    #[test]
    fn a_project_answer_keeps_only_the_files_the_learner_may_change() {
        let e = exercise("python", &project(), &Current::default(), false).unwrap();
        let a = parse_answer(
            "FILE: `src/cart.py`\n```python\ndef total(c):\n    return sum(c)\n```\n**FILE: src/model.py**\n```python\nITEMS = [1]\n```\nFILE: ../etc/passwd\n```\nx\n```\nNOTE: Sums it.",
            &e,
        )
        .unwrap();
        assert_eq!(a.files.len(), 1);
        assert_eq!(a.files["src/cart.py"], "def total(c):\n    return sum(c)\n");
        assert_eq!(
            a.ignored,
            vec!["src/model.py".to_string(), "../etc/passwd".to_string()]
        );
        // one editable file: a block without a path is that one
        let a = parse_answer("```\ndef total(c):\n    return 0\n```", &e).unwrap();
        assert!(a.files.contains_key("src/cart.py"));
        assert!(parse_answer("FILE: src/model.py\n```\nx\n```", &e).is_err());
    }

    #[test]
    fn the_cheap_model_completes_and_a_forbidden_answer_is_asked_again_once() {
        let e = exercise("rust", &single(), &Current::default(), true).unwrap();
        let fake = Fake::new(&[
            "```rust\npub fn double(n: i32) -> i32 { n.clone() * 2 }\n```\nNOTE: x",
            "```rust\npub fn double(n: i32) -> i32 { n * 2 }\n```\nNOTE: Multiplica por dois.",
        ]);
        let c = complete_with(&fake, "claude", "claude-haiku-5-5", &e, true).unwrap();
        assert_eq!(
            c.code.as_deref(),
            Some("pub fn double(n: i32) -> i32 { n * 2 }\n")
        );
        assert_eq!(c.note, "Multiplica por dois.");
        assert_eq!((c.input_tokens, c.output_tokens), (2400, 400));
        assert!(c.cost_usd.is_some());
        let seen = fake.seen.lock().unwrap();
        assert_eq!(seen.len(), 2);
        assert_eq!(seen[0].effort, Effort::Low);
        assert!(seen[0].tools.is_empty() && !seen[0].compaction);
        assert!(seen[0].system[0].text.contains("Portuguese (Angola)"));
        assert!(seen[1].messages[0].text().contains("used `.clone()`"));
        drop(seen);

        let twice = Fake::new(&["```\nn.clone()\n```", "```\nn.clone()\n```"]);
        let err = complete_with(&twice, "claude", "claude-haiku-5-5", &e, false).unwrap_err();
        assert!(err.starts_with("ANSWER_FORBIDDEN: .clone()"), "{err}");
    }
}
