//! O plano paralelo da sprint e a verificação de âmbito antes de outro Co-Dev (Multi Co-Dev, fases 1 e 2), a partir do
//! store e da pasta. Só leitura.

use super::*;

/// Os ficheiros da pasta que o plano lê no máximo (o resto não entra nas sobreposições).
const PLAN_MAX_FILES: usize = 50_000;

/// O plano de `sprint` a partir do store e da pasta (separado do comando para os testes).
pub fn sprint_plan_from(
    st: &ProjectStore,
    root: &str,
    dir: &Path,
    sprint: Option<&str>,
    codevs: Option<u32>,
    now: i64,
) -> Result<tutor_board::project::plan::SprintPlan, ProjectError> {
    use tutor_board::project::plan::{plan_sprint, MAX_CODEVS};
    if codevs.is_some_and(|n| n == 0 || n > MAX_CODEVS) {
        return Err(ProjectError {
            code: "invalid".into(),
            message: tutor_board::project::text::bad_codevs(MAX_CODEVS),
            overridable: false,
        });
    }
    let mut src = st.plan_source(root, sprint, now)?;
    let files = tutor_agent::issue_prompt::project_files(dir, PLAN_MAX_FILES);
    known_from_git(dir, &mut src.issues, &src.commits, &src.branches);
    let n = codevs.or(src.sprint.codevs).unwrap_or(1);
    let mut plan = plan_sprint(&src.issues, &src.states, n, &files);
    plan.sprint = Some(src.sprint.id.clone());
    Ok(plan)
}

/// Junta aos ficheiros conhecidos de cada issue (não Done) os dos commits ligados e do ramo, e os
/// conflitos previstos do ramo com o HEAD (`merge-tree`, nada muda).
fn known_from_git(
    dir: &Path,
    issues: &mut [tutor_board::project::plan::PlanIssue],
    commits: &std::collections::BTreeMap<String, Vec<String>>,
    branches: &std::collections::BTreeMap<String, String>,
) {
    let names: Vec<String> = branches.values().cloned().collect();
    let predicted = if names.is_empty() {
        vec![]
    } else {
        tutor_eval::gitwork::predict_conflicts(dir, &names).unwrap_or_default()
    };
    for i in issues {
        if i.state == "done" {
            continue;
        }
        let mut known: std::collections::BTreeSet<String> = i.known_files.drain(..).collect();
        if let Some(shas) = commits.get(&i.key) {
            known.extend(tutor_eval::gitwork::commit_files(dir, shas).unwrap_or_default());
        }
        if let Some(b) = branches.get(&i.key) {
            known.extend(tutor_eval::gitwork::branch_files(dir, b).unwrap_or_default());
            if let Some(p) = predicted.iter().find(|p| &p.branch == b) {
                i.branch_conflicts = p.files.clone();
            }
        }
        i.known_files = known.into_iter().collect();
    }
}

/// O que a verificação de âmbito devolve: as sobreposições de `key` com cada issue em curso e
/// quantos ficheiros da pasta entraram na conta.
#[derive(serde::Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScopeCheck {
    pub overlaps: Vec<tutor_board::project::plan::Overlap>,
    pub files: u32,
}

/// A verificação de uma issue (`me`) contra as de `running` a partir do store e da pasta `dir` (separada
/// para os testes). Cada issue é `(pasta do Project, chave)`: duas com a mesma chave em Projects
/// diferentes são issues diferentes.
pub fn scope_overlap_from(
    st: &ProjectStore,
    dir: &Path,
    me: &(String, String),
    running: &[(String, String)],
    now: i64,
) -> Result<ScopeCheck, ProjectError> {
    let mut by_board: std::collections::BTreeMap<&str, Vec<String>> = Default::default();
    for (b, k) in running.iter().filter(|r| *r != me) {
        by_board.entry(b).or_default().push(k.clone());
    }
    if by_board.is_empty() {
        return Ok(ScopeCheck {
            overlaps: vec![],
            files: 0,
        });
    }
    by_board.entry(&me.0).or_default().push(me.1.clone());
    let files = tutor_agent::issue_prompt::project_files(dir, PLAN_MAX_FILES);
    let mut mine = None;
    let mut rest = vec![];
    for (board, keys) in by_board {
        let mut src = st.scope_source(board, &keys, now)?;
        known_from_git(dir, &mut src.issues, &src.commits, &src.branches);
        for mut i in src.issues {
            if board == me.0 && i.key == me.1 {
                mine = Some(i);
                continue;
            }
            if board != me.0 {
                // the key alone does not say which issue it is: «DX-1 (apps/web)»
                let rel = Path::new(board)
                    .strip_prefix(dir)
                    .unwrap_or(Path::new(board));
                let rel = rel.display().to_string();
                i.key = format!("{} ({})", i.key, if rel.is_empty() { "." } else { &rel });
            }
            rest.push(i);
        }
    }
    let Some(mine) = mine else {
        return Err(ProjectError {
            code: "not_found".into(),
            message: tutor_board::project::text::no_issue(&me.1),
            overridable: false,
        });
    };
    Ok(ScopeCheck {
        overlaps: tutor_board::project::plan::overlaps_with(&mine, &rest, &files),
        files: files.len() as u32,
    })
}
