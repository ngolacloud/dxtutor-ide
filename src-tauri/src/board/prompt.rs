//! The prompt an issue goes to the Co-Dev with, from the store and the folder (RF-B03/B04): requirements, method,
//! links and code. The commands `project_issue_prompt` and the agent use the same one.

use super::*;

/// The prompt of `key` from the store, with the code and the rules of `dir` (separate from the command
/// for the tests).
pub fn issue_prompt_from(
    st: &ProjectStore,
    root: &str,
    dir: &Path,
    key: &str,
    lang: Option<&str>,
) -> Result<tutor_agent::issue_prompt::Rendered, ProjectError> {
    let p = st.load(root, now_ms())?;
    let i = p
        .issues
        .iter()
        .find(|i| i.key == key)
        .ok_or_else(|| ProjectError {
            code: "not_found".into(),
            message: tutor_board::project::text::no_issue(key),
            overridable: false,
        })?;
    let detail = st.detail(root, key)?;
    // RF-B07: the error of the last failed test run goes with the next attempt
    let previous_failure = if i.attempts > 0 {
        detail.activity.iter().find_map(|a| a.failed_tests())
    } else {
        None
    };
    let data = tutor_agent::issue_prompt::IssueData {
        key: i.key.clone(),
        uid: i.uid.clone(),
        title: i.title.clone(),
        kind: i.kind.clone(),
        story_as: i.story_as.clone(),
        story_want: i.story_want.clone(),
        story_so: i.story_so.clone(),
        description: i.description.clone(),
        criteria: i.acceptance.iter().map(|c| c.text.clone()).collect(),
        scope: i.scope.clone(),
        previous_failure,
        returned: st.returned_findings(root, key)?,
        links: issue_links(&p, i, &detail, dir),
        method: Some(methodology(&p, i, now_ms())),
        requirements: issue_requirement_refs(i, Path::new(root)),
        // the project's own, like its requirements; whoever works the issue reads it in the prompt, on any engine
        brief: std::fs::read_to_string(Path::new(root).join(tutor_brief::FILE)).ok(),
    };
    let mut r =
        tutor_agent::issue_prompt::render_in(dir, Path::new(root), &data, lang, &syntax_outline);
    // ADR-0022 W1: work that began goes on from what is recorded, whoever takes it up (another session, another engine)
    if let Some(s) = situation(st, root, key) {
        r.text = format!("{}\n\n{s}\n", r.text.trim_end());
        r.tokens = r.text.chars().count().div_ceil(4);
    }
    Ok(r)
}

/// E2b: the requirements of the issue (linked by hand, then the ones its text names) as the project's `docs/spec` has
/// them, for the prompt: title, priority, criteria, where they live and the other items they follow; one the
/// specification does not have is marked `missing`. Read when the prompt is made: the files are the truth.
fn issue_requirement_refs(
    i: &tutor_board::project::Issue,
    project: &Path,
) -> Vec<tutor_agent::issue_prompt::RequirementRef> {
    use tutor_agent::issue_prompt::RequirementRef;
    use tutor_board::project::spec;
    let ids = tutor_board::project::issue_requirements(i);
    if ids.is_empty() {
        return Vec::new();
    }
    let s = spec::load(project);
    ids.iter()
        .map(|id| match s.item(id) {
            None => RequirementRef {
                id: id.clone(),
                missing: true,
                ..Default::default()
            },
            Some(it) => RequirementRef {
                id: it.id.clone(),
                title: it.title.clone(),
                priority: spec::priority(it).unwrap_or_default().to_string(),
                criteria: it.criteria.clone(),
                code: it.code.clone(),
                follows: it
                    .refs
                    .iter()
                    .filter(|r| !ids.contains(r))
                    .filter_map(|r| {
                        let title = s.item(r).map(|o| o.title.clone()).or_else(|| {
                            s.adrs.iter().find(|a| &a.id == r).map(|a| a.title.clone())
                        })?;
                        Some((r.clone(), title))
                    })
                    .collect(),
                missing: false,
                inferred: spec::inferred(it),
            },
        })
        .collect()
}

/// How the board works, for the prompt (Board B): the method, the running sprint the issue is in
/// (goal and days left), the DoD, the WIP of the columns the work goes through (In progress and
/// Review, when limited), the pair, the class of service and, for XP, test-first.
fn methodology(
    p: &tutor_board::project::Project,
    i: &tutor_board::project::Issue,
    now: i64,
) -> tutor_agent::issue_prompt::Methodology {
    use tutor_agent::issue_prompt::{Methodology, SprintRef, WipRef};
    use tutor_board::project::methods;
    const DAY: i64 = 86_400_000;
    let sprint = i
        .sprint
        .as_ref()
        .filter(|_| methods::uses_capacity(&p.method))
        .and_then(|id| {
            p.sprints
                .iter()
                .find(|s| &s.id == id && s.state == "active")
        })
        .map(|s| SprintRef {
            name: s.name.clone(),
            goal: s.goal.clone(),
            days_left: ((s.end - now).max(0) + DAY - 1) / DAY,
        });
    let wip = ["progress", "review"]
        .iter()
        .filter_map(|st| {
            p.wip.get(*st).map(|limit| WipRef {
                state: st.to_string(),
                count: p.issues.iter().filter(|x| x.state == *st).count() as u32,
                limit: *limit,
            })
        })
        .collect();
    Methodology {
        label: methods::label(&p.method).to_string(),
        sprint,
        dod: p.dod.clone(),
        wip,
        pair: i.pair.clone(),
        cos: i.cos.clone(),
        test_first: methods::test_first(&p.method),
    }
}

/// Where the issue lives in the project, for the prompt (backlog phase 1, Q3): its branch, epic,
/// dependencies (title and state), the commits linked to it (newest first) and the files changed for
/// it — those of its change sets (most recent first) and then, Q3 phase 3, those the linked commits
/// really changed under `dir` (git's diff; outside a repository, none), each once. The prompt caps each list.
fn issue_links(
    p: &tutor_board::project::Project,
    i: &tutor_board::project::Issue,
    detail: &tutor_board::project::IssueDetail,
    dir: &Path,
) -> tutor_agent::issue_prompt::IssueLinks {
    use tutor_agent::issue_prompt::{CommitRef, DepRef, IssueLinks};
    let deps = i
        .deps
        .iter()
        .map(|k| {
            let d = p.issues.iter().find(|x| &x.key == k);
            DepRef {
                key: k.clone(),
                title: d.map(|d| d.title.clone()).unwrap_or_default(),
                state: d.map(|d| d.state.clone()).unwrap_or_default(),
            }
        })
        .collect();
    let commits: Vec<CommitRef> = i
        .links
        .iter()
        .filter(|l| l.kind == "commit")
        .map(|l| CommitRef {
            sha: l.reference.clone(),
            subject: l.title.clone(),
        })
        .collect();
    let mut files: Vec<String> = Vec::new();
    for c in &detail.change_sets {
        if !files.contains(&c.path) {
            files.push(c.path.clone());
        }
    }
    let shas: Vec<String> = commits.iter().map(|c| c.sha.clone()).collect();
    if !shas.is_empty() {
        for f in tutor_eval::gitwork::commit_files_under(dir, &shas).unwrap_or_default() {
            if !files.contains(&f) {
                files.push(f);
            }
        }
    }
    IssueLinks {
        branch: i.branch.clone(),
        epic: i.epic.clone(),
        component: Some(i.component.clone()).filter(|c| !c.is_empty()),
        deps,
        commits,
        files,
    }
}

/// The symbols of a file for the prompt's code context (RF-E03): the syntax map — quick and the
/// same on every machine, with no language server to wait for. Empty for a file it does not know.
pub(super) fn syntax_outline(path: &str, code: &str) -> Vec<tutor_agent::issue_prompt::Symbol> {
    let Some(lang) = crate::codeintel::outline_lang(path) else {
        return Vec::new();
    };
    tutor_eval::codemap::outline(code, lang)
        .into_iter()
        .map(|s| tutor_agent::issue_prompt::Symbol {
            kind: serde_json::to_value(s.kind)
                .ok()
                .and_then(|v| v.as_str().map(str::to_string))
                .unwrap_or_default(),
            name: s.name,
            start: s.start_line as usize,
            end: s.end_line as usize,
        })
        .collect()
}
