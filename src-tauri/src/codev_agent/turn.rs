//! One turn of a Co-Dev session (ADR-0012 B2): `send` runs the loop with the host's gates around each call and
//! settles the issue, the checks and the diff at the end. Moved from `codev_agent.rs` unchanged.

use super::*;

/// Corre um turno **de forma bloqueante** (o adaptador chama isto numa thread).
/// `text: None` repete a partir do histórico actual (botão «tentar de novo»).
/// `on_event` recebe os eventos do loop; `on_approval` é chamado quando uma chamada
/// precisa de decisão humana — a resposta chega por [`approve`].
pub fn send(
    id: &str,
    text: Option<String>,
    origin: Option<Origin>,
    on_event: &mut dyn FnMut(AgentEvent),
    on_approval: &mut dyn FnMut(&ApprovalRequest),
) -> Result<TurnOutcome, String> {
    send_with_images(id, text, vec![], origin, on_event, on_approval)
}

/// H5c: [`send`] with the images the person attached to the message (already sized: `Image::from_bytes`).
pub fn send_with_images(
    id: &str,
    text: Option<String>,
    images: Vec<tutor_agent::types::Image>,
    origin: Option<Origin>,
    on_event: &mut dyn FnMut(AgentEvent),
    on_approval: &mut dyn FnMut(&ApprovalRequest),
) -> Result<TurnOutcome, String> {
    let s = get(id)?;
    if s.busy.swap(true, Ordering::SeqCst) {
        return Err(text::turn_running());
    }
    // H5d: the project's prompt_submit hooks see the request before anything else (an issue is not started, the
    // model is not asked): exit 2 refuses it; their output goes with it as an operator note
    let mut hook_note = None;
    if let (Some(q), Some(h)) = (text.as_deref(), s.agent.hooks.as_ref()) {
        if q.trim() != extensions::COMPACT_COMMAND_LINE
            && q.trim() != mcp::catalog::LIST_COMMAND_LINE
        {
            let (outcome, failed) = h.prompt_submit(q);
            for text in failed {
                (*on_event)(AgentEvent::Notice { text });
            }
            match outcome {
                tutor_agent::hooks::PromptOutcome::Block(why) => {
                    (*on_event)(AgentEvent::Notice {
                        text: text::refused_by_hook(why),
                    });
                    let outcome = TurnOutcome::Done { truncated: false };
                    (*on_event)(AgentEvent::Done {
                        outcome: outcome.clone(),
                    });
                    s.busy.store(false, Ordering::SeqCst);
                    return Ok(outcome);
                }
                tutor_agent::hooks::PromptOutcome::Allow(note) => hook_note = note,
            }
        }
    }
    // RF-G01: the turn's human request. A new message brings its own (none → its actions are
    // blocked); «try again» (`text: None`) answers the same request as before.
    if text.is_some() {
        let o = origin.map(|mut o| {
            o.by = crate::board::actor(&s.project_root.display().to_string());
            o.scope.retain(|p| !p.trim().is_empty());
            // H2: a chat (or editor) request in a project's session changes that project's files; outside
            // it, the policy asks (RF-G03)
            if o.scope.is_empty() && o.issue.is_none() {
                if let Some(p) = &s.project {
                    o.scope = vec![format!("{p}/**")];
                }
            }
            o
        });
        // the approved plan stays while its work is open (otherwise a new request needs its own); the message answers
        // the last question and starts a new issue run
        // (`/compact` and `/mcp` ask for no work: they leave the plan as it is)
        if !text.as_deref().is_some_and(|q| {
            [
                extensions::COMPACT_COMMAND_LINE,
                mcp::catalog::LIST_COMMAND_LINE,
            ]
            .contains(&q.trim())
        }) {
            course::carry_plan(&s, o.as_ref().and_then(|o| o.issue.as_deref()));
        }
        // E4: a trivial change was approved for the request it came with; a requirement stays
        {
            let mut b = s.bound.lock().unwrap();
            if matches!(*b, Some(crate::ide_tool::WorkBinding::Trivial { .. })) {
                *b = None;
            }
        }
        *s.flow.question.lock().unwrap() = None;
        *s.flow.questions.lock().unwrap() = None;
        *s.flow.finished.lock().unwrap() = None;
        s.flow.criteria.lock().unwrap().clear();
        s.flow.dod.lock().unwrap().clear();
        let mut o = o;
        if let Some(k) = o.as_ref().and_then(|o| o.issue.clone()) {
            // ADR-0024 N5: the work of an issue the project's start holds is not done without the issue either
            if let Some(db) = s.change_log.as_deref() {
                let board = s.board_root.display().to_string();
                if let Err(why) = crate::codev_project::kickoff::allow(db, &board, &k) {
                    s.busy.store(false, Ordering::SeqCst);
                    return Err(why);
                }
            }
            work_on(&s, &k);
            // RF-B02/G01: an issue request counts only when the issue is Ready
            let project = project_of(&s);
            let issue = project
                .as_ref()
                .and_then(|p| p.issues.iter().find(|i| i.key == k).cloned());
            // Board B: starting work moves a Ready issue to In progress by the normal move (WIP,
            // readiness); refused, the request does nothing until the human moves it
            let started = match &issue {
                Some(i) if i.missing.is_empty() && i.state == "todo" => {
                    start_work(&s, &k, o.as_ref())
                }
                _ => Ok(()),
            };
            match issue {
                Some(i) if !i.missing.is_empty() => {
                    (*on_event)(AgentEvent::Notice {
                        text: text::not_ready(k, tutor_board::project::lack::listed(&i.missing)),
                    });
                    o = None;
                }
                Some(_) if started.is_err() => {
                    let why = started.err().unwrap_or_default();
                    (*on_event)(AgentEvent::Notice {
                        text: text::not_started(k, why),
                    });
                    o = None;
                }
                Some(i) => {
                    *s.flow.criteria.lock().unwrap() =
                        i.acceptance.iter().map(|c| c.text.clone()).collect();
                    *s.flow.dod.lock().unwrap() =
                        project.as_ref().map(|p| p.dod.clone()).unwrap_or_default();
                    if let Some(origin) = o.as_mut() {
                        if origin.scope.is_empty() {
                            origin.scope = i.scope.clone();
                        }
                    }
                }
                None => {}
            }
        }
        // toolset 26: an issue the person accepted in this conversation (`ide project.next`/`project.start`) stays
        // its work across their requests — its criteria (cleared above) come back, so finish_issue can end it. Not
        // once it left the work (Review or later)
        let mut adopted = None;
        if o.as_ref().and_then(|o| o.issue.as_ref()).is_none() {
            let accepted = match &*s.bound.lock().unwrap() {
                Some(crate::ide_tool::WorkBinding::Issue { key, .. }) => Some(key.clone()),
                _ => None,
            };
            if let Some(k) = accepted {
                let open = project_of(&s)
                    .and_then(|p| {
                        p.issues
                            .iter()
                            .find(|i| i.key == k)
                            .map(|i| i.state.clone())
                    })
                    .is_some_and(|st| matches!(st.as_str(), "todo" | "progress"));
                if open {
                    adopt_issue(&s, &k);
                    adopted = Some(k);
                }
            }
        }
        // RF-T03: the budget of the issue (or its sprint) this request may spend — the request's, or the one the
        // person accepted in this conversation
        let budget = o
            .as_ref()
            .and_then(|o| o.issue.as_deref())
            .or(adopted.as_deref())
            .and_then(|k| budget_for(&s, k));
        if let Some(why) = budget.as_ref().and_then(|b| budget_refusal(&s, b)) {
            s.busy.store(false, Ordering::SeqCst);
            return Err(why);
        }
        *s.budget.lock().unwrap() = budget;
        *s.origin.lock().unwrap() = o;
    }
    s.policy.lock().unwrap().origin = s.origin.lock().unwrap().clone();
    s.agent.ctx.cancel.store(false, Ordering::Relaxed);
    let session = s.clone();
    // one sink for the loop's events and the host's own (hunk_review, validation): one
    // channel, in the order things happen (RF-CODEV-STREAM I4)
    let sink = RefCell::new(on_event);
    // the turn's report is built from every event the UI sees (HARNESS-07)
    let turn_log: RefCell<Option<tutor_agent::report::TurnLog>> = RefCell::new(None);
    let turn_start = std::cell::Cell::new(0usize);
    // the turn's cost and outcome («Cost & quality»)
    let tally = RefCell::new(crate::agent_turns::Tally::default());
    let emit = |e: AgentEvent| {
        if !matches!(e, AgentEvent::Usage { .. } | AgentEvent::Subagent { .. }) {
            tally.borrow_mut().observe(&e, "");
        }
        if let Some(l) = turn_log.borrow_mut().as_mut() {
            l.observe(&e);
        }
        (**sink.borrow_mut())(e)
    };
    let auto = RefCell::new(AutoTurn::default());
    let work = RefCell::new(verify::Work::default());
    let held_done: RefCell<Option<AgentEvent>> = RefCell::new(None);
    let metas: RefCell<HashMap<String, HunkMeta>> = RefCell::new(HashMap::new());
    // the model that answered, for the audit log
    let served_by: RefCell<Option<String>> = RefCell::new(None);
    // the model whose price counts
    let model_now = || priced_model(&session, served_by.borrow().as_deref());
    // what the turn's earlier runs of the loop used (`another_go`)
    let used_before: RefCell<tutor_agent::provider::Usage> = RefCell::new(Default::default());
    // the person's own limit for a turn (Settings › Cost and performance)
    let turn_limit = RefCell::new(session.turn_usd.map(|limit| Budget {
        label: text::this_turn(),
        limit,
        spent: 0.0,
        warned: false,
    }));
    let used_now: RefCell<tutor_agent::provider::Usage> = RefCell::new(Default::default());
    let mut on_loop_event = |mut e: AgentEvent| {
        if let AgentEvent::Usage { turn, .. } = &mut e {
            *turn = *used_before.borrow() + *turn;
            *used_now.borrow_mut() = *turn;
        }
        // the turn's money, its sub-agents included
        if matches!(e, AgentEvent::Usage { .. } | AgentEvent::Subagent { .. }) {
            tally.borrow_mut().observe(&e, &model_now());
        }
        match &e {
            AgentEvent::Usage { .. }
            | AgentEvent::Subagent {
                step: tutor_agent::tool::SubagentStep::Usage { .. },
                ..
            } => {
                // RF-T03: warn at 80%, stop before the limit
                let request = match &e {
                    AgentEvent::Usage { request, .. } => {
                        tutor_agent::cost::request_cost_usd(&model_now(), request)
                    }
                    _ => Some(0.0),
                };
                let spent = tally.borrow().meter.cost_usd();
                if let (Some(tc), Some(rc)) = (spent, request) {
                    let own = turn_limit
                        .borrow_mut()
                        .as_mut()
                        .map(|b| budget_check(b, tc, rc));
                    let issue = session
                        .budget
                        .lock()
                        .unwrap()
                        .as_mut()
                        .map(|b| budget_check(b, tc, rc));
                    for (text, stop) in [own, issue].into_iter().flatten() {
                        let Some(text) = text else { continue };
                        emit(AgentEvent::Notice { text: text.clone() });
                        if stop {
                            session.agent.ctx.cancel.store(true, Ordering::Relaxed);
                            let mut e = audit_entry(&session, "budget");
                            e.reason = Some(text);
                            e.outcome = Some("stopped".into());
                            audit(&session, e);
                        }
                    }
                }
            }
            AgentEvent::ServedBy { model } => *served_by.borrow_mut() = Some(model.clone()),
            AgentEvent::Checkpoint { id, .. } => {
                auto.borrow_mut().checkpoint = Some(*id);
                session
                    .cp_marks
                    .lock()
                    .unwrap()
                    .insert(*id, turn_start.get());
            }
            AgentEvent::HunkStart {
                hunk,
                call,
                path,
                range,
                ..
            } => {
                metas.borrow_mut().insert(
                    hunk.clone(),
                    HunkMeta {
                        call: call.clone(),
                        path: path.clone(),
                        start: range.start as u32,
                        end: range.end as u32,
                        ..Default::default()
                    },
                );
            }
            AgentEvent::HunkEnd { hunk, lines, text } => {
                if let Some(m) = metas.borrow_mut().get_mut(hunk) {
                    m.text = text.clone();
                    m.added = lines.added as u32;
                    m.removed = lines.removed as u32;
                }
            }
            AgentEvent::HunkApplied {
                hunk, provisional, ..
            } => {
                let m = metas.borrow().get(hunk).cloned().unwrap_or_default();
                work.borrow_mut().observe(&session, &e, Some(&m.path));
                tdd_observe(&session, &e, Some((&m.path, &m.text)));
                if *provisional {
                    let mut a = auto.borrow_mut();
                    a.provisional.push(hunk.clone());
                    a.provisional_meta.push((hunk.clone(), m));
                } else {
                    record_change_sets(&session, &[(hunk.clone(), m)], "human", &emit);
                }
            }
            // `done` waits for Auto's validation and the turn's report (sent after the turn)
            AgentEvent::Done { .. } => {
                *held_done.borrow_mut() = Some(e);
                return;
            }
            // RF-G03: a `bash` command may write outside the issue's scope without the policy seeing
            // the files — the working tree before and after it says what it changed
            AgentEvent::ToolStart { id, name, .. } if name == "bash" => {
                bash_scope_start(&session, id)
            }
            AgentEvent::ToolResult { id, name, .. } if name == "bash" => {
                bash_scope_end(&session, id, &mut |n| emit(n))
            }
            AgentEvent::HunkRejected { .. } => work.borrow_mut().observe(&session, &e, None),
            // Board B: a failing run_tests with only tests changed is the red step of TDD
            AgentEvent::ToolResult { .. } => {
                work.borrow_mut().observe(&session, &e, None);
                if let Some(tests) = tdd_observe(&session, &e, None) {
                    let mut a = audit_entry(&session, "tdd");
                    a.tool = Some("run_tests".into());
                    a.path = Some(tests);
                    a.outcome = Some("red".into());
                    audit(&session, a);
                }
            }
            _ => {}
        }
        emit(e);
    };
    // did the last decision wait for the human? (who decided, for the audit log)
    let asked_human = std::cell::Cell::new(false);
    let mut decide_call = |call: &PendingCall, verdict: Verdict| -> Decision {
        if session.review_edits && !call.hunks.is_empty() {
            let mode = session.policy.lock().unwrap().mode;
            let can_validate = !session.checks.is_empty() && session.agent.checkpoints.is_some();
            let reason = match hunk_gate(verdict, mode, can_validate) {
                HunkGate::Deny(reason) => return Decision::Deny(DeniedBy::Rule, reason),
                HunkGate::Provisional => {
                    // the baseline: the checks before the turn's first change
                    if auto.borrow().baseline.is_none() {
                        emit(AgentEvent::Validation {
                            status: ValidationStatus::Running,
                            checks: vec![],
                            baseline: vec![],
                            accepted: false,
                        });
                        let b = hunks::run_checks(
                            &session.checks,
                            &session.agent.ctx,
                            session.sandbox.as_deref(),
                        );
                        auto.borrow_mut().baseline = Some(b);
                    }
                    return Decision::Hunks {
                        accepted: call.hunks.clone(),
                        rejected: vec![],
                        provisional: true,
                    };
                }
                HunkGate::Review { reason, degraded } => {
                    if degraded && !std::mem::replace(&mut auto.borrow_mut().degraded, true) {
                        emit(AgentEvent::Notice {
                            text: reason.clone(),
                        });
                    }
                    reason
                }
            };
            // E1/W1: a change a command, an MCP tool or a hook wrote (put back and proposed): the review says who
            let reason = match call.input.get("via").and_then(|v| v.as_str()) {
                Some(via) => format!(
                    "{} — {reason}",
                    via_label(call.input.get("via_kind").and_then(|v| v.as_str()), via)
                ),
                None => reason,
            };
            let (tx, rx) = mpsc::channel();
            session
                .pending
                .lock()
                .unwrap()
                .insert(call.id.clone(), (tx, None));
            session
                .review
                .lock()
                .unwrap()
                .insert(call.id.clone(), call.hunks.clone());
            let violations = session
                .violating
                .lock()
                .unwrap()
                .get(&call.id)
                .cloned()
                .unwrap_or_default();
            notify_hooks(&session, text::waits_review(&reason));
            emit(AgentEvent::HunkReview {
                call: call.id.clone(),
                hunks: call.hunks.clone(),
                reason,
                // W3: the model's own words for the change, so the Dev sees why each block, not only what
                why: call.why.clone(),
                violations,
            });
            asked_human.set(true);
            let d = wait_decision(&rx, &session.agent.ctx.cancel);
            session.pending.lock().unwrap().remove(&call.id);
            session.review.lock().unwrap().remove(&call.id);
            session.violating.lock().unwrap().remove(&call.id);
            session.overrides.lock().unwrap().remove(&call.id);
            return d;
        }
        let (reason, dangerous, suggested_rule) = match verdict {
            Verdict::Allow => return Decision::Allow,
            Verdict::Deny { reason } => return Decision::Deny(DeniedBy::Rule, reason),
            Verdict::Ask {
                reason,
                dangerous,
                suggested_rule,
            } => (reason, dangerous, suggested_rule),
        };
        let (tx, rx) = mpsc::channel();
        session
            .pending
            .lock()
            .unwrap()
            .insert(call.id.clone(), (tx, suggested_rule.clone()));
        notify_hooks(&session, text::waits_decision(&call.name, &reason));
        on_approval(&ApprovalRequest {
            call: call.clone(),
            reason,
            dangerous,
            suggested_rule,
        });
        asked_human.set(true);
        let d = wait_decision(&rx, &session.agent.ctx.cancel);
        session.pending.lock().unwrap().remove(&call.id);
        d
    };
    // every decision on an action goes to the audit log (RF-T01)
    let mut approve = |call: &PendingCall| -> Decision {
        let verdict = rewrite_gate(
            session.policy.lock().unwrap().decide(call),
            call,
            &session.agent.ctx.root,
            &metas.borrow(),
        );
        // RF-A03/A04: in the IDE's review a change that breaks the rules reaches the human, in red,
        // and is accepted only with the architect's override; elsewhere (CLI/TUI) it is refused
        let verdict = if session.review_edits && !call.hunks.is_empty() {
            match violations_of(
                call,
                &session.project_root,
                &session.agent.ctx.root,
                &metas.borrow(),
            ) {
                Ok(v) => {
                    let verdict = review_conformance(verdict, &v);
                    if !v.is_empty() && !matches!(verdict, Verdict::Deny { .. }) {
                        session.violating.lock().unwrap().insert(call.id.clone(), v);
                    }
                    verdict
                }
                Err(reason) => Verdict::Deny { reason },
            }
        } else {
            conformance_gate(
                verdict,
                call,
                &session.project_root,
                &session.agent.ctx.root,
                &metas.borrow(),
            )
        };
        let verdict = role_gate(
            verdict,
            call,
            &session.project_root,
            &session.agent.ctx.root,
        );
        // E4: the guided gate — production code only for an issue or a requirement
        let verdict = guided_gate(&session, call, verdict, &metas.borrow());
        // Multi Co-Dev (phase 3): a file another open session claimed is refused here
        let (verdict, claimed_now) = claim_gate(&session, call, verdict);
        asked_human.set(false);
        let d = decide_call(call, verdict.clone());
        if matches!(d, Decision::Allow) {
            if let Some(b) = binding_asked(&session, call) {
                // toolset 26: the issue the person accepted — its key, criteria and DoD for the flow tools
                if let crate::ide_tool::WorkBinding::Issue { key, .. } = &b {
                    adopt_issue(&session, key);
                }
                *session.bound.lock().unwrap() = Some(b);
            }
        }
        if let Some(path) = &claimed_now {
            // the write did not happen: the claim it took goes back
            let refused = match &d {
                Decision::Deny(..) => true,
                Decision::Hunks { accepted, .. } => accepted.is_empty(),
                _ => false,
            };
            if refused {
                release_claim(&session, path);
            }
        }
        let mut e = audit_entry(&session, "call");
        e.tool = Some(call.name.clone());
        e.call = Some(call.id.clone());
        e.path = call
            .input
            .get("path")
            .and_then(|p| p.as_str())
            .map(str::to_string);
        let ranges: Vec<String> = call
            .hunks
            .iter()
            .filter_map(|h| {
                metas
                    .borrow()
                    .get(h)
                    .map(|m| format!("{}-{}", m.start, m.end))
            })
            .collect();
        e.lines = (!ranges.is_empty()).then(|| ranges.join(","));
        e.command = call.command.clone().or_else(|| {
            // H4: an `ide` call keeps its action and arguments (compact) in the log
            (call.name == crate::ide_tool::IDE_TOOL).then(|| {
                let a = call.input["action"].as_str().unwrap_or("?");
                let mut s = format!(
                    "ide {a} {}",
                    call.input
                        .get("args")
                        .map(|v| v.to_string())
                        .unwrap_or_default()
                );
                if s.chars().count() > 500 {
                    s = s.chars().take(499).collect::<String>() + "…";
                }
                s.trim_end().to_string()
            })
        });
        let (verdict_s, reason) = match &verdict {
            Verdict::Allow => ("allow", None),
            Verdict::Ask { reason, .. } => ("ask", Some(reason.clone())),
            Verdict::Deny { reason } => ("deny", Some(reason.clone())),
        };
        e.verdict = Some(verdict_s.into());
        e.outcome = Some(outcome_of(&d).into());
        e.decided_by = Some(if session.agent.ctx.cancel.load(Ordering::Relaxed) {
            "cancel".to_string()
        } else if asked_human.get() {
            format!("human:{}", e.actor)
        } else {
            "policy".to_string()
        });
        e.decided_at = Some(now_ms());
        e.reason = match &d {
            Decision::Deny(_, r) => Some(r.clone()),
            _ => reason,
        };
        audit(&session, e);
        d
    };
    let mut t = s.transcript.lock().unwrap();
    turn_start.set(t.len());
    *turn_log.borrow_mut() = Some(tutor_agent::report::TurnLog::new(
        text.as_deref().unwrap_or(&text::last_request_again()),
        now_ms() as u64,
    ));
    // H7: an MCP prompt of the session (`/mcp__<server>__<prompt> args`), asked of its server once
    let mut mcp_prompt = text
        .as_deref()
        .and_then(|q| mcp::catalog::expand_prompt(&s.mcp_clients, q));
    // the model was asked this turn (not a command the IDE answers itself, such as `/mcp` or `/compact`)
    let mut asked_model = false;
    let r = match text {
        // H5b: `/compact` summarizes the conversation now (no request to answer)
        Some(q) if q.trim() == extensions::COMPACT_COMMAND_LINE => {
            s.agent.compact_now(&mut t, &mut on_loop_event)
        }
        // H7: `/mcp` lists the prompts and resources of the session's MCP servers (for the person)
        Some(q) if q.trim() == mcp::catalog::LIST_COMMAND_LINE => {
            emit(AgentEvent::Notice {
                text: mcp::catalog::listing(&s.mcp_clients),
            });
            let outcome = TurnOutcome::Done { truncated: false };
            emit(AgentEvent::Done {
                outcome: outcome.clone(),
            });
            Ok(outcome)
        }
        // H7: an MCP prompt the server could not give is said, and nothing goes to the model
        Some(_) if matches!(mcp_prompt, Some(Err(_))) => {
            if let Some(Err(e)) = mcp_prompt.take() {
                emit(AgentEvent::Notice { text: e });
            }
            let outcome = TurnOutcome::Done { truncated: false };
            emit(AgentEvent::Done {
                outcome: outcome.clone(),
            });
            Ok(outcome)
        }
        Some(q) => {
            // slash commands do projecto (.dxtutor/commands): o modelo recebe o prompt expandido. Um que a análise de
            // integridade retém não se expande (o do IDE com o mesmo nome, se houver, sim): a pessoa sabe porquê
            if let Some(name) = withheld_command(&s.project_root, &q) {
                emit(AgentEvent::Notice {
                    text: text::command_withheld(name),
                });
            }
            // H7: an MCP prompt of the session (`/mcp__<server>__<prompt> args`) is the request
            let q = match mcp_prompt.take() {
                Some(Ok(prompt)) => prompt,
                _ => q,
            };
            // H7: the resources the person mentioned (`@mcp:<server>:<uri>`) go with it, as data
            let q = {
                let (blocks, failed) = mcp::catalog::attach_resources(&s.mcp_clients, &q);
                for text in failed {
                    emit(AgentEvent::Notice { text });
                }
                format!("{q}{blocks}")
            };
            let q = match extensions::expand(&s.project_root, &q) {
                // E3: the host computes the plan from the folder as it is and gives it with the request
                Some((name, prompt)) if name == extensions::REVERSE_COMMAND => {
                    format!("{prompt}{}", reverse_plan_note(&spec_folder(&s)))
                }
                // ADR-0024 N4: a phase of the project starts with its brief
                Some((name, prompt)) => {
                    let lang = match s.lang {
                        ReplyLang::En => tutor_text::Lang::En,
                        ReplyLang::Pt => tutor_text::Lang::PtAo,
                    };
                    let brief = crate::codev_project::phases::note(&name, &spec_folder(&s), lang);
                    format!("{prompt}{brief}")
                }
                None => q,
            };
            if t.is_empty() {
                for text in &s.startup_notices {
                    emit(AgentEvent::Notice { text: text.clone() });
                }
            }
            // H5c: the person's images go with the message, after its text
            let mut m = Message::user_text(q);
            m.content.extend(images.iter().map(|i| i.block()));
            t.push(m);
            if let Some(n) = hook_note.take() {
                t.push(Message::system(format!(
                    "[hook prompt_submit do projecto]\n{n}"
                )));
            }
            // anuncia o modo no primeiro turno e quando muda (mensagem system a meio)
            let mode = s.policy.lock().unwrap().mode;
            let mut announced = s.announced.lock().unwrap();
            if *announced != Some(mode) {
                *announced = Some(mode);
                t.push(Message::system(mode_note(mode, s.review_edits)));
            }
            drop(announced);
            // the project's workflow, when the person turned one on and this conversation has not heard it
            let issue = s.issue_key.lock().unwrap().clone();
            if let Some(n) = s.workflow.as_ref().and_then(|w| w(issue.as_deref())) {
                t.push(Message::system(n));
            }
            for n in std::mem::take(&mut *s.notes.lock().unwrap()) {
                t.push(Message::system(n));
            }
            asked_model = true;
            s.agent
                .run_turn(&mut t, None, &mut on_loop_event, &mut approve)
        }
        // «tentar de novo»: continua do histórico, sem nota nova
        None => {
            asked_model = true;
            s.agent
                .run_turn(&mut t, None, &mut on_loop_event, &mut approve)
        }
    };
    // one more go of the model in this same turn: its checkpoint stays the only one, its tokens add up, and it ends once
    let another_go = || {
        s.agent
            .has_checkpoint
            .store(auto.borrow().checkpoint.is_some(), Ordering::SeqCst);
        *used_before.borrow_mut() = *used_now.borrow();
        held_done.take();
    };
    // a turn the model ended without a word (a small model often does, e.g. right after `ide project.next` gave it
    // the issue's prompt): the harness gives it one more go, with a note that says so — it goes on with the work and
    // ends in words. Only once a turn, and never after the iteration limit, a stop or a refusal
    let r = match r {
        Ok(TurnOutcome::Done { .. })
            if asked_model
                && !wrote_text(&t.messages()[turn_start.get().min(t.messages().len())..]) =>
        {
            t.push(Message::system(silent_turn_nudge(s.lang)));
            another_go();
            s.agent
                .run_turn(&mut t, None, &mut on_loop_event, &mut approve)
        }
        r => r,
    };
    // it ended with tasks of its own list left: once, it goes on or says what is missing
    let r = match r {
        Ok(TurnOutcome::Done { truncated: false })
            if asked_model
                && course::left_tasks(
                    &s.flow,
                    &t.messages()[turn_start.get().min(t.messages().len())..],
                ) =>
        {
            t.push(Message::system(course::left_tasks_nudge(&s.flow)));
            another_go();
            s.agent
                .run_turn(&mut t, None, &mut on_loop_event, &mut approve)
        }
        r => r,
    };
    // Auto: what the changes broke is fixed by who broke it, with the turn's context, before anything is undone
    let mut r = r;
    let mut finished = None;
    let mut wrote_before = 0;
    while matches!(r, Ok(TurnOutcome::Done { truncated: false }))
        && !auto.borrow().provisional.is_empty()
    {
        let baseline = auto.borrow().baseline.clone().unwrap_or_default();
        emit(AgentEvent::Validation {
            status: ValidationStatus::Running,
            checks: vec![],
            baseline: baseline.clone(),
            accepted: false,
        });
        let checks = hunks::run_checks(&s.checks, &s.agent.ctx, s.sandbox.as_deref());
        if s.agent.ctx.cancel.load(Ordering::Relaxed) {
            r = Ok(TurnOutcome::Cancelled);
            *held_done.borrow_mut() = Some(AgentEvent::Done {
                outcome: TurnOutcome::Cancelled,
            });
            break;
        }
        let broken = hunks::broke(&baseline, &checks);
        let (tried, wrote) = (auto.borrow().repairs, auto.borrow().provisional.len());
        auto.borrow_mut().checked = Some(checks.clone());
        // no more tries, a try that changed nothing, or a question only the person answers
        if broken.is_empty()
            || tried >= MAX_REPAIRS
            || (tried > 0 && wrote == wrote_before)
            || s.flow.question.lock().unwrap().is_some()
        {
            break;
        }
        emit(AgentEvent::Validation {
            status: ValidationStatus::Repairing,
            checks,
            baseline,
            accepted: false,
        });
        // a finished issue takes no more changes (G04): it is reopened for the fix, and stays finished if it works
        finished = s.flow.finished.lock().unwrap().take().or(finished);
        wrote_before = wrote;
        {
            let mut a = auto.borrow_mut();
            a.repairs = tried + 1;
            a.checked = None;
        }
        t.push(Message::system(repair_note(
            &broken,
            MAX_REPAIRS - tried - 1,
        )));
        another_go();
        r = s
            .agent
            .run_turn(&mut t, None, &mut on_loop_event, &mut approve);
    }
    let mut verified = auto.borrow().checked.clone().unwrap_or_default();
    // the final check of what the person accepted (Manual, Assisted): the tests and the lint run once, by the mode's own
    // rules (Manual asks, as for any command), and one fix is proposed. Nothing is undone
    let mut fixes = 0;
    while s.review_edits
        && matches!(r, Ok(TurnOutcome::Done { truncated: false }))
        && auto.borrow().provisional.is_empty()
        && work.borrow().has_code()
        && s.flow.question.lock().unwrap().is_none()
    {
        if s.checks.is_empty() {
            if !s.told_no_checks.swap(true, Ordering::SeqCst) {
                emit(AgentEvent::Notice {
                    text: text::no_checks(),
                });
            }
            break;
        }
        // a finished issue takes no more calls (G04): it is reopened for this, and closed again below
        finished = s.flow.finished.lock().unwrap().take().or(finished);
        let status = |status, checks: Vec<Check>| {
            emit(AgentEvent::Validation {
                status,
                checks,
                baseline: vec![],
                accepted: true,
            })
        };
        let mut checks = vec![];
        for (n, (command, tool)) in s.checks_by_tool().enumerate() {
            if let Some(c) = work.borrow().green.get(command) {
                checks.push(c.clone());
                continue;
            }
            let id = format!("verify-{}-{fixes}-{n}", turn_start.get());
            let call = PendingCall {
                id: id.clone(),
                name: tool.into(),
                input: serde_json::json!({}),
                read_only: false,
                command: Some(command.to_string()),
                hunks: vec![],
                hook: None,
                why: None,
            };
            let decision = approve(&call);
            if s.agent.ctx.cancel.load(Ordering::Relaxed) {
                break;
            }
            let check = if matches!(decision, Decision::Allow) {
                emit(AgentEvent::ToolStart {
                    id: id.clone(),
                    name: tool.into(),
                    input: serde_json::json!({}),
                });
                hunks::run_checks_within(
                    &[command.to_string()],
                    &s.agent.ctx,
                    s.sandbox.as_deref(),
                    issue_flow::ISSUE_CHECKS_TIMEOUT,
                )
                .remove(0)
            } else {
                work.borrow_mut().refused = true;
                Check {
                    command: command.to_string(),
                    ok: false,
                    summary: match decision {
                        Decision::Deny(_, why) => why,
                        _ => text::did_not_run(),
                    },
                    restored: vec![],
                    unfinished: true,
                    output: String::new(),
                }
            };
            emit(AgentEvent::ToolResult {
                id,
                name: tool.into(),
                content: check.summary.clone(),
                is_error: !check.ok,
            });
            checks.push(check);
        }
        if s.agent.ctx.cancel.load(Ordering::Relaxed) {
            status(ValidationStatus::Skipped, checks);
            r = Ok(TurnOutcome::Cancelled);
            *held_done.borrow_mut() = Some(AgentEvent::Done {
                outcome: TurnOutcome::Cancelled,
            });
            break;
        }
        let broken = verify::failed(&checks);
        let before = s.last_checks.lock().unwrap().clone();
        for c in checks.iter().filter(|c| !c.unfinished) {
            s.last_checks
                .lock()
                .unwrap()
                .insert(c.command.clone(), c.ok);
        }
        let changed = work.borrow().files.len();
        if broken.is_empty() {
            let all = checks.iter().all(|c| c.ok);
            if all {
                verified = checks.clone();
            }
            status(
                if all {
                    ValidationStatus::Passed
                } else {
                    ValidationStatus::Skipped
                },
                checks,
            );
            break;
        }
        if fixes >= verify::MAX_FIXES || !verify::worth_a_fix(&work.borrow(), &broken, &before) {
            if checks.iter().all(|c| !c.unfinished) {
                verified = checks.clone();
            }
            status(ValidationStatus::Failed, checks);
            s.notes.lock().unwrap().push(verify::left_failing(&broken));
            break;
        }
        status(ValidationStatus::Repairing, checks.clone());
        fixes += 1;
        t.push(Message::system(verify::fix_note(&broken, &before)));
        another_go();
        r = s
            .agent
            .run_turn(&mut t, None, &mut on_loop_event, &mut approve);
        // nothing changed, or the fix did not get to its end: the result stands
        if !matches!(r, Ok(TurnOutcome::Done { truncated: false }))
            || work.borrow().files.len() == changed
        {
            verified = checks.clone();
            status(ValidationStatus::Failed, checks);
            s.notes.lock().unwrap().push(verify::left_failing(&broken));
            break;
        }
    }
    if let Some(f) = finished {
        s.flow.finished.lock().unwrap().get_or_insert(f);
    }
    s.interrupted.store(course::cut_short(&r), Ordering::SeqCst);
    // still without a word: the harness closes it with a sentence from
    // what the turn did. The transcript is never edited: the next turn gets it as a note, so the model knows what the
    // person read
    let msgs = t.messages();
    if matches!(
        &r,
        Ok(TurnOutcome::Done { .. } | TurnOutcome::IterationLimit | TurnOutcome::Stuck { .. })
    ) && !wrote_text(&msgs[turn_start.get().min(msgs.len())..])
    {
        let todos = s.flow.todos.lock().unwrap().clone();
        let line = turn_log
            .borrow()
            .as_ref()
            .map(|l| l.closing(&todos, s.lang != ReplyLang::En))
            .unwrap_or_default();
        if !line.is_empty() {
            s.notes.lock().unwrap().push(format!(
                "In the previous turn you ended without a written answer; the IDE told the person: «{line}» \
                 Answer in words this time: what you did, and the person's decision if one is needed."
            ));
            emit(AgentEvent::Stream {
                event: tutor_agent::StreamEvent::TextDelta {
                    index: 0,
                    text: line,
                },
            });
        }
    }
    if let Some(log) = s.log.lock().unwrap().as_mut() {
        let _ = log.sync(&t); // append-only: só as mensagens novas
    }
    drop(t);
    let stopped = matches!(&r, Ok(TurnOutcome::Cancelled));
    // Auto: validate the provisional changes, then tell the UI the turn is done
    let turn = auto.take();
    let turn_checkpoint = turn.checkpoint;
    if !turn.provisional.is_empty() {
        validate(&s, turn, &emit);
    }
    // RF-G07: after Stop, what was already written stays (after Auto's validation, which may have
    // undone it) — the human keeps it or drops it, from the chat
    if stopped {
        stop_review(&s, turn_checkpoint, &emit);
    } else {
        turn_diff(&s, turn_checkpoint, &emit);
    }
    settle_flow(&s, &verified, &emit);
    if let Some(log) = turn_log.take() {
        report_turn(&s, log, &emit);
    }
    let tally = tally.take();
    let usage = tally.meter.usage;
    let model = served_by
        .take()
        .unwrap_or_else(|| s.agent.cfg.model.clone());
    let mut e = audit_entry(&s, "turn");
    e.tokens_in = Some(
        (usage.input_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens)
            as i64,
    );
    e.tokens_out = Some(usage.output_tokens as i64);
    // RF-T04: the cost from the provider's real tokens
    let mut row = tally.row();
    e.cost_usd = row.cost_usd;
    e.model = Some(model);
    e.outcome = Some(
        match &r {
            Ok(TurnOutcome::Done { .. }) => "done",
            Ok(TurnOutcome::Cancelled) => "cancelled",
            Ok(TurnOutcome::Refused { .. }) => "refused",
            Ok(TurnOutcome::IterationLimit) => "iteration_limit",
            Ok(TurnOutcome::Stuck { .. }) => "stuck",
            Err(_) => "error",
        }
        .into(),
    );
    row.agent = crate::agent_turns::CODEV.into();
    row.session = e.session.clone();
    row.issue_key = e.issue_key.clone();
    row.model = e.model.clone().unwrap_or_default();
    row.effort = s.agent.cfg.effort.as_str().into();
    row.mode = if s.flow.plan_mode.load(Ordering::SeqCst) {
        "plan".into()
    } else {
        e.mode.clone()
    };
    row.outcome = e.outcome.clone().unwrap_or_default();
    if let Some(db) = &s.change_log {
        crate::agent_turns::write(db, &s.board_root.display().to_string(), &row);
    }
    audit(&s, e);
    // H7: a message that arrived after the turn's last request never reached the model: say so
    let late = s.agent.take_inbox();
    if !late.is_empty() {
        emit(AgentEvent::Notice {
            text: text::message_too_late(late.join(" · ")),
        });
    }
    if let Some(done) = held_done.take() {
        emit(done);
    }
    s.busy.store(false, Ordering::SeqCst);
    r.map_err(|e: AgentError| match &e {
        AgentError::Provider(p) if openai::is_tools_unsupported(p) => format!("{NO_TOOLS_MARK}{e}"),
        _ => e.to_string(),
    })
}

/// The note that gives a model which ended its turn without a word one more go ([`send`]).
pub(super) fn silent_turn_nudge(lang: ReplyLang) -> &'static str {
    match lang {
        ReplyLang::En => {
            "You ended your turn without writing anything to the person. If the work you were given is not \
             finished (for example the issue you just started), go on with it now with your tools, test first. \
             Then end with a written answer: what you did, and what the person can decide next."
        }
        _ => {
            "Acabaste o turno sem escrever nada à pessoa. Se o trabalho que te deram não está acabado (por exemplo, \
             a issue que acabaste de começar), continua-o agora com as tuas ferramentas, primeiro o teste. Depois \
             acaba com uma resposta escrita: o que fizeste e o que a pessoa pode decidir a seguir."
        }
    }
}

/// Did the model write any text in `msgs` (one turn's messages)?
pub(super) fn wrote_text(msgs: &[Message]) -> bool {
    msgs.iter()
        .filter(|m| m.role == tutor_agent::Role::Assistant)
        .flat_map(|m| m.content.iter())
        .any(|b| b["type"] == "text" && b["text"].as_str().is_some_and(|t| !t.trim().is_empty()))
}
