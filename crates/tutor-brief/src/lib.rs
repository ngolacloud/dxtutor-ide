//! ADR-0024 N2: the project's brief, `docs/spec/brief.md` — the request a project was made for, kept in the project.
//!
//! Four sections: **Request** (the person's words) and **Answers** (each question and its answer) are written by the
//! IDE; **Assumptions** (what the model took for granted) and **Decisions** by the model, in the editor. The rule that
//! gives the file its worth is [`guard`]: a write of the model that changes the first two is refused, so what the
//! person said is never mixed with what the model supposed. A person edits the file as they like.
//!
//! Pure: no disk, no clock. Masking secrets is the caller's, before [`new`] (`tutor_protect::redact`).

pub mod text;

use std::path::Path;

use tutor_text::Lang;

/// Where it lives, relative to the project.
pub const FILE: &str = "docs/spec/brief.md";
/// The most of the brief an issue's prompt carries, in bytes. Open assumptions are never cut, even beyond it.
pub const PROMPT_MAX: usize = 2 * 1024;
/// The most of a request that is kept (a pasted document); [`new`] says it was cut.
pub const REQUEST_MAX: usize = 256 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Part {
    Request,
    Answers,
    Assumptions,
    Decisions,
}

const PARTS: [Part; 4] = [
    Part::Request,
    Part::Answers,
    Part::Assumptions,
    Part::Decisions,
];

impl Part {
    /// The section's name in the current language.
    pub fn name(self) -> String {
        match self {
            Part::Request => text::request(),
            Part::Answers => text::answers(),
            Part::Assumptions => text::assumptions(),
            Part::Decisions => text::decisions(),
        }
    }

    /// The section a heading names, in either language.
    fn of(heading: &str) -> Option<Part> {
        let h = heading.trim().trim_end_matches('#').trim().to_lowercase();
        PARTS.into_iter().find(|p| {
            [Lang::En, Lang::PtAo]
                .into_iter()
                .any(|l| tutor_text::with(l, || p.name()).to_lowercase() == h)
        })
    }

    /// What the person said: only the IDE and the person write it.
    fn of_the_person(self) -> bool {
        matches!(self, Part::Request | Part::Answers)
    }
}

/// Is `path` (relative, or absolute) a project's brief? A workspace has one per project. Case does not count: on macOS
/// and Windows `BRIEF.md` is the same file.
pub fn is_brief(path: &str) -> bool {
    let p = path.replace('\\', "/").to_lowercase();
    p == FILE || p.ends_with(&format!("/{FILE}"))
}

/// The brief of a new project, in the interface's language. The request goes in as a quote: a line of it is never
/// read as a section, whatever it says.
pub fn new(request: &str) -> String {
    let request = request.trim();
    let kept = head(request, REQUEST_MAX);
    let mut quoted: String = kept
        .lines()
        .map(|l| match l.trim_end() {
            "" => ">\n".into(),
            l => format!("> {l}\n"),
        })
        .collect();
    if kept.len() < request.len() {
        quoted.push_str("> […]\n");
    }
    format!(
        "# {}\n\n{}\n\n## {}\n\n{quoted}\n## {}\n\n## {}\n\n## {}\n",
        text::title(),
        text::intro(),
        text::request(),
        text::answers(),
        text::assumptions(),
        text::decisions(),
    )
}

/// The start of `s`, at most `max` bytes, at a character.
pub fn head(s: &str, max: usize) -> &str {
    if s.len() <= max {
        return s;
    }
    let mut i = max;
    while !s.is_char_boundary(i) {
        i -= 1;
    }
    &s[..i]
}

/// `## Name` → its level and name.
fn heading(line: &str) -> Option<(usize, &str)> {
    let t = line.trim_end();
    let indent = t.len() - t.trim_start_matches(' ').len();
    let t = t.trim_start_matches(' ');
    let level = t.len() - t.trim_start_matches('#').len();
    let rest = &t[level..];
    (indent < 4 && (1..=6).contains(&level) && (rest.is_empty() || rest.starts_with([' ', '\t'])))
        .then(|| (level, rest.trim()))
}

/// A section: what it is, the line of its heading (1-based) and its lines.
struct Section<'a> {
    part: Option<Part>,
    line: usize,
    body: Vec<&'a str>,
}

/// The sections, in order. One ends at a heading of its own level or above, or at any heading with the name of a
/// section: no heading hides one inside another.
fn sections(text: &str) -> Vec<Section<'_>> {
    let mut out: Vec<Section> = vec![];
    let mut level = 0;
    for (n, line) in text.lines().enumerate() {
        if let Some((l, name)) = heading(line) {
            let part = Part::of(name);
            if part.is_some() || l <= level || out.is_empty() {
                level = l;
                out.push(Section {
                    part,
                    line: n + 1,
                    body: vec![],
                });
                continue;
            }
        }
        if let Some(s) = out.last_mut() {
            s.body.push(line);
        }
    }
    out
}

/// What the person said, as the file has it: each of those sections with its text.
fn said(text: &str) -> Vec<(Part, String)> {
    sections(text)
        .into_iter()
        .filter_map(|s| {
            let p = s.part.filter(|p| p.of_the_person())?;
            let body: Vec<&str> = s.body.iter().map(|l| l.trim_end()).collect();
            Some((p, body.join("\n").trim().to_string()))
        })
        .collect()
}

/// May the model write `new` over `old` (`None`: there is no file)? Not when Request or Answers would change, go away
/// or be born with words in them. `file` is how the refusal names it.
pub fn guard(file: &str, old: Option<&str>, new: &str) -> Result<(), String> {
    let same = match old {
        Some(old) => said(old) == said(new),
        None => said(new).iter().all(|(_, body)| body.is_empty()),
    };
    if same {
        Ok(())
    } else {
        Err(text::refused(file))
    }
}

/// [`guard`] for the file at `path`, called `shown` in the refusal: one that is not a brief is never refused. `new`
/// `None`: the file goes away.
pub fn check_write(
    path: &Path,
    shown: &str,
    old: Option<&str>,
    new: Option<&str>,
) -> Result<(), String> {
    if is_brief(&path.to_string_lossy()) {
        guard(shown, old, new.unwrap_or_default())
    } else {
        Ok(())
    }
}

/// The entries of a section: a list item or a paragraph with the lines that follow it.
fn entries(text: &str, part: Part) -> Vec<(usize, String)> {
    let mut out: Vec<(usize, String)> = vec![];
    for s in sections(text).iter().filter(|s| s.part == Some(part)) {
        let mut open = false;
        for (k, l) in s.body.iter().enumerate() {
            if l.trim().is_empty() {
                open = false;
                continue;
            }
            let item = ["- ", "* ", "+ "].iter().any(|m| l.starts_with(m));
            match out.last_mut() {
                Some((_, e)) if open && !item => {
                    e.push('\n');
                    e.push_str(l.trim_end());
                }
                // the indented lines after a blank one still belong to their item
                Some((_, e)) if !item && l.starts_with("  ") && k > 0 && e.starts_with("- ") => {
                    e.push('\n');
                    e.push_str(l.trim_end());
                }
                _ => out.push((s.line + 1 + k, l.trim_end().to_string())),
            }
            open = true;
        }
    }
    out
}

/// The open assumptions, each with its line in the file (1-based). A closed one leaves the section (it goes to
/// Decisions, or away).
pub fn assumptions(text: &str) -> Vec<(usize, String)> {
    entries(text, Part::Assumptions)
}

/// Has the person answered anything yet?
pub fn has_answers(text: &str) -> bool {
    !entries(text, Part::Answers).is_empty()
}

/// The brief with what the person answered on `date`, after the answers it has: each question in one line and its
/// answer as a quote, so that no line of either is read as a section. A brief that lost its Answers gets them at the
/// end. The rest of the file stays byte for byte.
pub fn answered(text: &str, answers: &[(String, String)], date: &str) -> String {
    let new: String = answers
        .iter()
        .map(|(q, a)| {
            let q = q.split_whitespace().collect::<Vec<_>>().join(" ");
            let a: String = a
                .trim()
                .lines()
                .map(|l| format!("  > {}", l.trim_end()).trim_end().to_string() + "\n")
                .collect();
            format!("- {date} · {q}\n{a}")
        })
        .collect();
    if new.is_empty() {
        return text.into();
    }
    let all = sections(text);
    let Some(s) = all.iter().find(|s| s.part == Some(Part::Answers)) else {
        return format!("{}\n\n## {}\n\n{new}", text.trim_end(), text::answers());
    };
    let used = s
        .body
        .iter()
        .rposition(|l| !l.trim().is_empty())
        .map_or(0, |i| i + 1);
    let at: usize = text
        .split_inclusive('\n')
        .take(s.line + used)
        .map(str::len)
        .sum();
    let (before, after) = text.split_at(at);
    let gap = match (used, before.ends_with('\n')) {
        (0, true) => "\n",
        (0, false) => "\n\n",
        (_, true) => "",
        (_, false) => "\n",
    };
    format!("{before}{gap}{new}{after}")
}

/// The brief in an issue's prompt, in `lang`: marked as data, at most [`PROMPT_MAX`] bytes of it. What does not fit is
/// left out in this order — the oldest answers, the oldest decisions, the end of the request — and said. Empty when
/// the file says nothing.
pub fn block(text: &str, lang: Lang) -> String {
    block_within(text, lang, PROMPT_MAX)
}

/// [`block`] with another limit.
pub fn block_within(text: &str, lang: Lang, max: usize) -> String {
    tutor_text::with(lang, || {
        let list = |p| -> Vec<String> { entries(text, p).into_iter().map(|(_, e)| e).collect() };
        let mut request = said(text)
            .into_iter()
            .filter(|(p, _)| *p == Part::Request)
            .map(|(_, b)| b)
            .collect::<Vec<_>>()
            .join("\n");
        let (mut answers, mut decisions) = (list(Part::Answers), list(Part::Decisions));
        let assumptions = list(Part::Assumptions);
        let body = |request: &str, answers: &[String], decisions: &[String]| {
            [
                (Part::Request, request.to_string()),
                (Part::Answers, answers.join("\n")),
                (Part::Assumptions, assumptions.join("\n")),
                (Part::Decisions, decisions.join("\n")),
            ]
            .into_iter()
            .filter(|(_, b)| !b.trim().is_empty())
            .map(|(p, b)| format!("{}:\n{b}", p.name()))
            .collect::<Vec<_>>()
            .join("\n")
        };
        let mut out = body(&request, &answers, &decisions);
        if out.is_empty() {
            return out;
        }
        let mut left_out = vec![];
        let (mut a, mut d) = (0, 0);
        while out.len() > max && !answers.is_empty() {
            answers.remove(0);
            a += 1;
            out = body(&request, &answers, &decisions);
        }
        while out.len() > max && !decisions.is_empty() {
            decisions.remove(0);
            d += 1;
            out = body(&request, &answers, &decisions);
        }
        if a > 0 {
            left_out.push(text::cut_answers(a));
        }
        if d > 0 {
            left_out.push(text::cut_decisions(d));
        }
        if out.len() > max && !request.is_empty() {
            let over = out.len() - max;
            let keep = request.len().saturating_sub(over + "…".len());
            request = format!("{}…", head(&request, keep));
            left_out.push(text::cut_request());
            out = body(&request, &answers, &decisions);
        }
        if !left_out.is_empty() {
            out.push('\n');
            out.push_str(&text::cut(left_out.join(", ")));
        }
        format!("{}\n{out}", text::block_head())
    })
}

#[cfg(test)]
mod tests;
