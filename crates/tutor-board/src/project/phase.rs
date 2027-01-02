//! ADR-0024 N4: the phase a project born from a request is in, read from its files and its Project — never from what a
//! model remembers. Closing the app, another engine or a week later give the same answer.
//!
//! [`phase`] is pure, from the [`Facts`] the host read. Each phase ends by proposing the next one; none starts by
//! itself. A project with no brief was not born this way and has no phase, and neither has a small program (one
//! requirement and no product description): it is built in the conversation that made it. It becomes a product by
//! itself, when a second requirement or the product's description is written.

use serde::Serialize;

use super::spec::Spec;

/// What the host read of the project.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Facts {
    /// `docs/spec/brief.md` exists: the project was born from a request.
    pub brief: bool,
    pub requirements: usize,
    /// The product is described: `docs/spec/README.md` has a title or context.
    pub product: bool,
    /// What `spec.check` says is wrong, and what only a person can answer.
    pub errors: usize,
    pub gaps: usize,
    /// There is production code.
    pub code: bool,
    /// The issues of a valid backlog draft (`None`: there is none, or it has problems).
    pub drafted: Option<usize>,
    /// The issues of the Project.
    pub issues: usize,
}

impl Facts {
    /// The part of the facts the specification says.
    pub fn of_spec(s: &Spec) -> Facts {
        let problems = s.check();
        let gaps = problems.iter().filter(|p| p.severity == "gap").count();
        Facts {
            requirements: s.requirements.len(),
            product: !s.title.is_empty() || !s.context.is_empty(),
            errors: problems.len() - gaps,
            gaps,
            ..Facts::default()
        }
    }

    /// A small program: its one requirement, and nothing that describes a product.
    fn small(&self) -> bool {
        self.requirements == 1 && !self.product
    }

    /// Are the person's answers still those of these phases? From the first issue on they are about the work.
    pub fn collects_answers(&self) -> bool {
        self.brief && self.issues == 0 && !(self.small() && self.drafted.is_none())
    }
}

/// The phase to do now; `Build`: the Project exists.
#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Spec,
    Backlog,
    Project,
    Build,
}

/// The phase, or `None` when there is none to propose.
pub fn phase(f: &Facts) -> Option<Phase> {
    if !f.brief {
        return None;
    }
    if f.issues > 0 {
        return Some(Phase::Build);
    }
    if f.drafted.is_some() {
        return Some(Phase::Project);
    }
    if f.small() {
        return None;
    }
    if f.requirements == 0 {
        // code with no requirement: a small program whose requirement nobody wrote
        return (f.product || !f.code).then_some(Phase::Spec);
    }
    Some(if f.errors > 0 {
        Phase::Spec
    } else {
        Phase::Backlog
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_phase_comes_from_what_is_written() {
        let born = Facts {
            brief: true,
            ..Facts::default()
        };
        let product = Facts {
            product: true,
            requirements: 3,
            ..born.clone()
        };
        let cases = [
            (
                "no brief",
                Facts {
                    brief: false,
                    ..product.clone()
                },
                None,
            ),
            ("only the brief", born.clone(), Some(Phase::Spec)),
            (
                "described, no requirement yet",
                Facts {
                    requirements: 0,
                    code: true,
                    ..product.clone()
                },
                Some(Phase::Spec),
            ),
            (
                "a requirement is wrong",
                Facts {
                    errors: 1,
                    ..product.clone()
                },
                Some(Phase::Spec),
            ),
            (
                "gaps do not hold it",
                Facts {
                    gaps: 4,
                    ..product.clone()
                },
                Some(Phase::Backlog),
            ),
            (
                "a draft",
                Facts {
                    drafted: Some(5),
                    ..product.clone()
                },
                Some(Phase::Project),
            ),
            (
                "a draft of a small one",
                Facts {
                    requirements: 1,
                    drafted: Some(2),
                    ..born.clone()
                },
                Some(Phase::Project),
            ),
            (
                "the Project",
                Facts {
                    drafted: Some(5),
                    issues: 5,
                    ..product.clone()
                },
                Some(Phase::Build),
            ),
            (
                "small",
                Facts {
                    requirements: 1,
                    code: true,
                    ..born.clone()
                },
                None,
            ),
            (
                "small, its requirement not written",
                Facts {
                    code: true,
                    ..born.clone()
                },
                None,
            ),
            (
                "small that grew",
                Facts {
                    requirements: 2,
                    code: true,
                    ..born.clone()
                },
                Some(Phase::Backlog),
            ),
        ];
        for (what, f, want) in cases {
            assert_eq!(phase(&f), want, "{what}");
        }
    }

    #[test]
    fn the_answers_are_kept_until_there_is_a_project() {
        let f = Facts {
            brief: true,
            ..Facts::default()
        };
        assert!(f.collects_answers());
        assert!(Facts {
            requirements: 1,
            product: true,
            ..f.clone()
        }
        .collects_answers());
        assert!(!Facts {
            requirements: 1,
            ..f.clone()
        }
        .collects_answers());
        assert!(!Facts {
            issues: 1,
            ..f.clone()
        }
        .collects_answers());
        assert!(!Facts::default().collects_answers());
    }
}
