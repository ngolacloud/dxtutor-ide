//! Keeping the course between turns: the plan the person approved stays in force while its work is open, a resumed
//! session gets its tasks and plan back, and a turn that stops with tasks left is asked once to go on or say why.

use super::*;
use tutor_agent::tools::flow::{reminder, state_of, unfinished};

/// The state of a session that starts from `transcript` (empty: nothing). An interrupted conversation (it does not
/// end with an answer) counts as open work.
pub(super) fn restore(flow: &FlowState, transcript: &Transcript) -> bool {
    let (todos, plan) = state_of(transcript.messages());
    flow.plan_approved.store(plan.is_some(), Ordering::SeqCst);
    *flow.todos.lock().unwrap() = todos;
    *flow.plan.lock().unwrap() = plan;
    transcript
        .last()
        .is_some_and(|m| m.role != tutor_agent::Role::Assistant)
}

/// The plan and the tasks go with every summary of the context.
pub(super) fn anchor(flow: &FlowState) -> tutor_agent::agent::Anchor {
    let (plan, todos) = (flow.plan.clone(), flow.todos.clone());
    Arc::new(move || {
        let plan = plan.lock().unwrap().clone();
        let todos = todos.lock().unwrap().clone();
        reminder(plan.as_ref(), &todos)
    })
}

/// A new message from the person: does the approved plan stay? While its work is open — tasks left, a turn that did
/// not get to its end, a question waiting for this answer — and the request is not for another issue. Otherwise it
/// closes, and a change needs a new plan (F1.8). Called before the question and `finished` are cleared.
pub(super) fn carry_plan(s: &Session, issue: Option<&str>) {
    let interrupted = s.interrupted.swap(false, Ordering::SeqCst);
    let mut plan = s.flow.plan.lock().unwrap();
    let todos = s.flow.todos.lock().unwrap().clone();
    let other_issue = issue.is_some_and(|k| s.issue_key.lock().unwrap().as_deref() != Some(k));
    let open = s.flow.plan_approved.load(Ordering::SeqCst)
        && s.flow.finished.lock().unwrap().is_none()
        && !other_issue
        && (interrupted || unfinished(&todos) || s.flow.question.lock().unwrap().is_some());
    match plan.as_mut().filter(|_| open) {
        Some(p) => {
            p.carried = true;
            let state = reminder(Some(p), &todos).unwrap_or_default();
            s.notes.lock().unwrap().push(format!(
                "{state}\nO plano continua em vigor nesta mensagem: se ela continua este trabalho, segue-o sem o voltares \
                 a propor. Se pede outra coisa, ou se o plano já não serve, apresenta um novo com exit_plan antes de \
                 alterar ficheiros."
            ));
        }
        None => {
            *plan = None;
            s.flow.plan_approved.store(false, Ordering::SeqCst);
        }
    }
}

/// Did the turn stop before its end (stopped, limits, an error)? The next message then goes on with its plan.
pub(super) fn cut_short(r: &Result<TurnOutcome, AgentError>) -> bool {
    !matches!(r, Ok(TurnOutcome::Done { truncated: false }))
}

/// Should a turn that ended be asked to go on? Only when it worked on its task list (`msgs` = the turn's messages),
/// tasks are left, and it is not the person's move (a question, a finished issue, plan mode).
pub(super) fn left_tasks(flow: &FlowState, msgs: &[Message]) -> bool {
    let worked = msgs
        .iter()
        .flat_map(|m| m.content.iter())
        .any(|b| b["type"] == "tool_use" && b["name"] == "todo_write");
    let asks = msgs
        .iter()
        .rfind(|m| m.role == tutor_agent::Role::Assistant)
        .is_some_and(|m| m.text().trim_end().ends_with('?'));
    worked
        && !asks
        && unfinished(&flow.todos.lock().unwrap())
        && flow.question.lock().unwrap().is_none()
        && flow.finished.lock().unwrap().is_none()
        && !flow.plan_mode.load(Ordering::SeqCst)
}

pub(super) fn left_tasks_nudge(flow: &FlowState) -> String {
    let state = reminder(None, &flow.todos.lock().unwrap()).unwrap_or_default();
    format!(
        "{state}\nAcabaste o turno com tarefas por fazer. Se podes avançar sem a pessoa, continua agora. Se já estão \
         feitas, ou deixaram de fazer sentido, actualiza a lista com todo_write. Se esperas pela pessoa ou algo te \
         bloqueia, não avances: diz numa ou duas frases o que falta e porquê, na língua da conversa."
    )
}
