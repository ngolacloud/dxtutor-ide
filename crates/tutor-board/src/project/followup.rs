//! R2 (ADR-0021): where what the reviewer finds goes. The serious findings go back to the issue's Co-Dev, with
//! their text, at most [`MAX_ROUNDS`] times; past that the issue is blocked and waits for a person. The others
//! become issues of the Project linked to the one under review, and the same finding never opens two.
//!
//! None of this is an [`super::Op`]: the interface cannot claim that a review returned an issue. The backend
//! calls it (`codev_review::followup`), for a person or for a delegation.

use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::Serialize;

use super::integration::Verdict;
use super::said::Said;
use super::{err, insert_issue, issue_row, log, text as say, ProjectError, ProjectStore};

/// How many times a review returns an issue to its Co-Dev before a person has to look at it.
pub const MAX_ROUNDS: u32 = 2;
/// The kind of link from an issue a finding opened to the issue under review.
pub const LINK_KIND: &str = "found_in";
/// The longest title an issue gets from a finding (characters).
const MAX_TITLE: usize = 110;

/// Something the reviewer found: a defect ([`super::integration::ReviewFinding`]) or a security weakness (kind
/// `security`), told the same way.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    pub severity: String,
    /// `bug`, `gap`, `test`, `design` or `security`
    pub kind: String,
    pub file: String,
    pub lines: String,
    pub issue: String,
    pub scenario: String,
    pub fix: String,
}

impl Found {
    pub fn serious(&self) -> bool {
        self.severity == "high"
    }

    /// `bug src/pay.rs:12-14`
    pub fn label(&self) -> String {
        format!("{} {}:{}", self.kind, self.file, self.lines)
    }
}

/// Everything the reviewer found, the defects first.
pub fn found(v: &Verdict) -> Vec<Found> {
    let defects = v.findings.iter().flatten().map(|f| Found {
        severity: f.severity.clone(),
        kind: f.kind.clone(),
        file: f.file.clone(),
        lines: f.lines.clone(),
        issue: f.issue.clone(),
        scenario: f.scenario.clone(),
        fix: f.fix.clone(),
    });
    let security = v.security.iter().map(|f| Found {
        severity: f.severity.clone(),
        kind: "security".into(),
        file: f.file.clone(),
        lines: f.lines.clone(),
        issue: format!("{}: {}", f.category, f.issue),
        scenario: String::new(),
        fix: f.fix.clone(),
    });
    defects.chain(security).collect()
}

/// The findings as the Co-Dev reads them, one per line.
pub fn as_text(found: &[Found]) -> String {
    found
        .iter()
        .map(|f| {
            let mut s = format!(
                "- [{} {}] {}:{} — {}",
                f.severity,
                f.kind,
                f.file,
                f.lines,
                one_line(&f.issue)
            );
            if !f.scenario.trim().is_empty() {
                s.push_str(&format!(" | {}", one_line(&f.scenario)));
            }
            if !f.fix.trim().is_empty() {
                s.push_str(&format!(" | → {}", one_line(&f.fix)));
            }
            s
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The words of a finding, lower case and without punctuation: its key, with the kind and the file. The lines
/// are not in it (they move with the first fix).
fn words(s: &str) -> String {
    s.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

/// The same finding said again: the same words, or most of them (a model does not repeat itself to the letter).
/// Only asked of findings of the same kind on the same file.
fn same(a: &str, b: &str) -> bool {
    if a == b {
        return true;
    }
    let set = |s: &str| -> std::collections::BTreeSet<String> {
        s.split(' ').map(str::to_string).collect()
    };
    let (a, b) = (set(a), set(b));
    let common = a.intersection(&b).count();
    let all = a.union(&b).count();
    // under four words in common, two short sentences look alike by chance
    common >= 4 && common * 10 >= all * 6
}

/// What a return did.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Returned {
    /// this round, from 1; past [`MAX_ROUNDS`] the issue was blocked instead
    pub round: u32,
    pub limit: u32,
    pub blocked: bool,
    /// where the issue is now
    pub state: String,
}

/// An issue a finding has: opened now, or already there.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FindingIssue {
    /// `bug src/pay.rs:12-14`, as the review says it
    pub finding: String,
    pub key: String,
    pub created: bool,
}

/// What a review still leaves to do, for the panel.
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FollowUp {
    /// the rounds since a person last unblocked the issue
    pub rounds: u32,
    pub limit: u32,
    /// the review shown has serious findings
    pub serious: usize,
    /// they already went back to the Co-Dev
    pub returned: bool,
    /// the other findings, and the issue each one has (`None`: not opened)
    pub others: Vec<(String, Option<String>)>,
}

fn rounds(c: &Connection, root: &str, key: &str) -> rusqlite::Result<u32> {
    c.query_row(
        "SELECT COUNT(*) FROM review_returns WHERE root = ?1 AND key = ?2 AND cleared = 0",
        params![root, key],
        |r| r.get(0),
    )
}

fn already_returned(c: &Connection, root: &str, key: &str, review: i64) -> rusqlite::Result<bool> {
    c.query_row(
        "SELECT EXISTS(SELECT 1 FROM review_returns WHERE root = ?1 AND key = ?2 AND review = ?3 AND cleared = 0)",
        params![root, key, review],
        |r| r.get(0),
    )
}

/// The issue finding `f` has already (`words`: its text through [`words`]).
fn issue_of(c: &Connection, root: &str, f: &Found, text: &str) -> rusqlite::Result<Option<String>> {
    let mut st = c.prepare(
        "SELECT words, issue FROM finding_issues WHERE root = ?1 AND kind = ?2 AND file = ?3 ORDER BY id",
    )?;
    let rows = st
        .query_map(params![root, f.kind, f.file], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows
        .into_iter()
        .find(|(w, _)| same(w, text))
        .map(|(_, i)| i))
}

/// A person unblocked the issue (or it was integrated): the rounds start again.
pub(super) fn clear_rounds(c: &Connection, root: &str, key: &str) -> rusqlite::Result<()> {
    c.execute(
        "UPDATE review_returns SET cleared = 1 WHERE root = ?1 AND key = ?2",
        params![root, key],
    )
    .map(|_| ())
}

fn title(f: &Found) -> String {
    let t = one_line(&f.issue);
    if t.chars().count() <= MAX_TITLE {
        return t;
    }
    let cut: String = t.chars().take(MAX_TITLE - 1).collect();
    format!("{}…", cut.trim_end())
}

fn description(f: &Found, origin: &str, review: i64) -> String {
    let mut s = format!(
        "{}\n\n`{}:{}` · {} · {}\n",
        f.issue.trim(),
        f.file,
        f.lines,
        f.kind,
        f.severity
    );
    if !f.scenario.trim().is_empty() {
        s.push_str(&format!("\n{}\n", f.scenario.trim()));
    }
    if !f.fix.trim().is_empty() {
        s.push_str(&format!("\n→ {}\n", f.fix.trim()));
    }
    s.push_str(&format!("\n{origin} · #{review}"));
    s
}

impl ProjectStore {
    /// Review `review` of issue `key` found something serious (`text`): the issue goes back to In progress and
    /// its next prompt has the text. Past [`MAX_ROUNDS`] it is blocked too, for a person. Refused for an issue
    /// that is done or already blocked, and for a review that already returned it.
    pub fn return_to_codev(
        &mut self,
        root: &str,
        actor: &str,
        now: i64,
        key: &str,
        review: i64,
        text: &str,
    ) -> Result<Returned, ProjectError> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let row = issue_row(&tx, root, key)?;
        if row.state == "done" {
            return Err(err("invalid", say::already_done(key)));
        }
        if let Some(b) = &row.blocked {
            return Err(err(
                "blocked",
                Said::BlockedBy {
                    key: key.into(),
                    why: b.clone(),
                }
                .text(),
            ));
        }
        if already_returned(&tx, root, key, review)? {
            return Err(err("returned", say::already_returned(review, key)));
        }
        let round = rounds(&tx, root, key)? + 1;
        let blocked = round > MAX_ROUNDS;
        tx.execute(
            "INSERT INTO review_returns (root, key, review, round, text, at, cleared) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0)",
            params![root, key, review, round, text, now],
        )?;
        let state = if matches!(row.state.as_str(), "review" | "accept") {
            "progress".to_string()
        } else {
            row.state.clone()
        };
        let why = blocked.then_some(Said::ReviewNeedsHelp { limit: MAX_ROUNDS });
        tx.execute(
            "UPDATE issues SET state = ?3, blocked = ?4, updated = ?5 WHERE root = ?1 AND key = ?2",
            params![root, key, state, why.as_ref().map(Said::text), now],
        )?;
        let head = if blocked {
            Said::ReviewStillFinds {
                review,
                findings: text.into(),
            }
        } else {
            Said::ReviewReturned {
                review,
                round,
                limit: MAX_ROUNDS,
                findings: text.into(),
            }
        };
        log(&tx, root, key, now, actor, "returned", None, None, head)?;
        if state != row.state {
            log(
                &tx,
                root,
                key,
                now,
                actor,
                "moved",
                Some(&row.state),
                Some(&state),
                Said::ReviewSentBack,
            )?;
        }
        if let Some(b) = why {
            // when it became blocked: the reports measure blocked time from this entry
            log(&tx, root, key, now, actor, "blocked", None, None, b)?;
        }
        tx.execute(
            "UPDATE projects SET updated = ?2 WHERE root = ?1",
            params![root, now],
        )?;
        tx.commit()?;
        Ok(Returned {
            round,
            limit: MAX_ROUNDS,
            blocked,
            state,
        })
    }

    /// Opens an issue for each of `found` that has none, linked to `origin`: no two for the same finding, even
    /// when a person deleted the first or already finished it. They go to the backlog, not Ready: a person
    /// decides them.
    pub fn open_finding_issues(
        &mut self,
        root: &str,
        actor: &str,
        now: i64,
        origin: &str,
        review: i64,
        found: &[Found],
    ) -> Result<Vec<FindingIssue>, ProjectError> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        issue_row(&tx, root, origin)?;
        let (origin_title, epic, component): (String, String, String) = tx.query_row(
            "SELECT title, epic, component FROM issues WHERE root = ?1 AND key = ?2",
            params![root, origin],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let mut out = vec![];
        for f in found {
            let text = words(&f.issue);
            if let Some(key) = issue_of(&tx, root, f, &text)? {
                out.push(FindingIssue {
                    finding: f.label(),
                    key,
                    created: false,
                });
                continue;
            }
            let kind = if matches!(f.kind.as_str(), "bug" | "security") {
                "bug"
            } else {
                "task"
            };
            let key = insert_issue(
                &tx,
                root,
                actor,
                now,
                &title(f),
                kind,
                if f.severity == "low" { "low" } else { "medium" },
                None,
                &epic,
                &description(f, origin, review),
                &[],
                None,
                Said::FromReview {
                    review,
                    origin: origin.into(),
                },
            )?;
            tx.execute(
                "UPDATE issues SET component = ?3 WHERE root = ?1 AND key = ?2",
                params![root, key, component],
            )?;
            tx.execute(
                "INSERT INTO issue_links (root, key, kind, ref, title, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![root, key, LINK_KIND, origin, origin_title, now],
            )?;
            tx.execute(
                "INSERT INTO finding_issues (root, kind, file, words, issue, origin, review, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![root, f.kind, f.file, text, key, origin, review, now],
            )?;
            log(
                &tx,
                root,
                origin,
                now,
                actor,
                "follow_up",
                None,
                None,
                format!("{key}: {}", title(f)).as_str(),
            )?;
            out.push(FindingIssue {
                finding: f.label(),
                key,
                created: true,
            });
        }
        if out.iter().any(|x| x.created) {
            tx.execute(
                "UPDATE projects SET updated = ?2 WHERE root = ?1",
                params![root, now],
            )?;
        }
        tx.commit()?;
        Ok(out)
    }

    /// What review `review` of issue `key`, which found `all`, still leaves to do.
    pub fn follow_up(
        &self,
        root: &str,
        key: &str,
        review: i64,
        all: &[Found],
    ) -> Result<FollowUp, ProjectError> {
        let mut others = vec![];
        for f in all.iter().filter(|f| !f.serious()) {
            others.push((f.label(), issue_of(&self.conn, root, f, &words(&f.issue))?));
        }
        Ok(FollowUp {
            rounds: rounds(&self.conn, root, key)?,
            limit: MAX_ROUNDS,
            serious: all.iter().filter(|f| f.serious()).count(),
            returned: already_returned(&self.conn, root, key, review)?,
            others,
        })
    }

    /// The findings issue `key` came back with, for its next prompt: of its newest review only (an older one's
    /// were about code that was reviewed again since).
    pub fn returned_findings(&self, root: &str, key: &str) -> Result<Option<String>, ProjectError> {
        Ok(self
            .conn
            .query_row(
                "SELECT text FROM review_returns WHERE root = ?1 AND key = ?2 AND review =
                    (SELECT MAX(id) FROM integration_reviews WHERE root = ?1 AND key = ?2)
                 ORDER BY id DESC LIMIT 1",
                params![root, key],
                |r| r.get(0),
            )
            .optional()?)
    }
}
