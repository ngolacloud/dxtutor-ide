//! What an issue lacks to be Ready (ADR-0023 T5): a code and what it is about. The page and the rules decide by the
//! code; the sentence is said in the interface's language, when it is read.

use serde::{Deserialize, Serialize, Serializer};

use super::text;

/// One thing an issue lacks. The names are stored (the activity keeps them): never renamed, only added.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "code", content = "what", rename_all = "camelCase")]
pub enum Lack {
    /// Acceptance criteria.
    Criteria,
    /// This criterion in Given/When/Then.
    Gwt(String),
    /// The user story: as, I want, so that.
    Story,
    /// A file scope.
    Scope,
    /// This dependency Done.
    Dep(String),
    /// This dependency does not exist.
    DepGone(String),
    /// Blocked, and why.
    Blocked(String),
    /// This item of the project's own Definition of Ready.
    DorItem(String),
    /// The person's own approval.
    Approval,
}

impl std::fmt::Display for Lack {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&match self {
            Lack::Criteria => text::lack_criteria(),
            Lack::Gwt(c) => text::lack_gwt(c),
            Lack::Story => text::lack_story(),
            Lack::Scope => text::lack_scope(),
            Lack::Dep(k) => text::lack_dep(k),
            Lack::DepGone(k) => text::lack_dep_gone(k),
            Lack::Blocked(why) => text::lack_blocked(why),
            Lack::DorItem(item) => format!("DoR: \"{item}\""),
            Lack::Approval => text::lack_approval(),
        })
    }
}

/// All of them in one line.
pub fn listed<'a>(lacks: impl IntoIterator<Item = &'a Lack>) -> String {
    let v: Vec<String> = lacks.into_iter().map(Lack::to_string).collect();
    v.join("; ")
}

/// For the page: each code with its sentence (`text`).
pub(super) fn with_text<S: Serializer>(lacks: &[Lack], s: S) -> Result<S::Ok, S::Error> {
    #[derive(Serialize)]
    struct Said<'a> {
        #[serde(flatten)]
        lack: &'a Lack,
        text: String,
    }
    s.collect_seq(lacks.iter().map(|lack| Said {
        lack,
        text: lack.to_string(),
    }))
}
