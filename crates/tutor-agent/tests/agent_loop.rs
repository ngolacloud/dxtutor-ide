//! O loop do agente contra um provedor falso guionado (sem rede): cada teste dá a
//! sequência de respostas do "modelo" e verifica o histórico, os eventos, os pedidos
//! enviados e o que as ferramentas fizeram.

use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tutor_agent::{
    Agent, AgentConfig, AgentError, AgentEvent, Decision, DeniedBy, Message, PendingCall, Provider,
    ProviderError, Request, Response, Role, StopReason, StreamEvent, Tool, ToolCtx, ToolOutput,
    Transcript, TurnOutcome, Usage,
};

// ───── provedor guionado ─────

struct Scripted {
    replies: Mutex<VecDeque<Result<Response, ProviderError>>>,
    requests: Mutex<Vec<Request>>,
}

impl Scripted {
    fn new(replies: Vec<Result<Response, ProviderError>>) -> Arc<Self> {
        Arc::new(Scripted {
            replies: Mutex::new(replies.into()),
            requests: Mutex::new(vec![]),
        })
    }
    fn requests(&self) -> Vec<Request> {
        self.requests.lock().unwrap().clone()
    }
}

impl Provider for Scripted {
    fn stream(
        &self,
        req: &Request,
        on_event: &mut dyn FnMut(StreamEvent) -> bool,
    ) -> Result<Response, ProviderError> {
        self.requests.lock().unwrap().push(req.clone());
        if !on_event(StreamEvent::Ping) {
            return Err(ProviderError::Cancelled);
        }
        self.replies
            .lock()
            .unwrap()
            .pop_front()
            .expect("o guião acabou")
    }
}

fn resp(stop: StopReason, content: Vec<Value>) -> Result<Response, ProviderError> {
    Ok(Response {
        id: "msg".into(),
        model: "claude-opus-5-5".into(),
        content,
        stop_reason: stop,
        stop_details: None,
        usage: Usage {
            input_tokens: 10,
            output_tokens: 5,
            ..Default::default()
        },
        invalid_tool_inputs: vec![],
    })
}

fn text(t: &str) -> Value {
    json!({"type": "text", "text": t})
}

fn call(id: &str, name: &str, input: Value) -> Value {
    json!({"type": "tool_use", "id": id, "name": name, "input": input})
}

// ───── ferramentas falsas ─────

type OnRun = Arc<dyn Fn(&ToolCtx) + Send + Sync>;

/// Regista quando correu (para verificar paralelismo/ordem) e devolve o input.
struct Probe {
    name: &'static str,
    ro: bool,
    sleep_ms: u64,
    log: Arc<Mutex<Vec<(String, Instant, Instant)>>>,
    on_run: Option<OnRun>,
}

impl Tool for Probe {
    fn name(&self) -> &str {
        self.name
    }
    fn description(&self) -> &str {
        "sonda"
    }
    fn input_schema(&self) -> Value {
        json!({"type": "object", "properties": {"x": {"type": "string"}}, "required": ["x"], "additionalProperties": false})
    }
    fn read_only(&self) -> bool {
        self.ro
    }
    fn run(&self, input: &Value, ctx: &ToolCtx) -> ToolOutput {
        let t0 = Instant::now();
        std::thread::sleep(Duration::from_millis(self.sleep_ms));
        if let Some(f) = &self.on_run {
            f(ctx);
        }
        self.log
            .lock()
            .unwrap()
            .push((self.name.to_string(), t0, Instant::now()));
        ToolOutput::ok(format!(
            "{}:{}",
            self.name,
            input["x"].as_str().unwrap_or("")
        ))
    }
}

type Log = Arc<Mutex<Vec<(String, Instant, Instant)>>>;

fn probe(name: &'static str, ro: bool, sleep_ms: u64, log: &Log) -> Arc<dyn Tool> {
    Arc::new(Probe {
        name,
        ro,
        sleep_ms,
        log: log.clone(),
        on_run: None,
    })
}

struct Harness {
    agent: Agent,
    provider: Arc<Scripted>,
    cancel: Arc<AtomicBool>,
    sleeps: Arc<Mutex<Vec<Duration>>>,
}

fn harness(replies: Vec<Result<Response, ProviderError>>, tools: Vec<Arc<dyn Tool>>) -> Harness {
    let provider = Scripted::new(replies);
    let cancel = Arc::new(AtomicBool::new(false));
    let sleeps = Arc::new(Mutex::new(vec![]));
    let s2 = sleeps.clone();
    let ctx = ToolCtx {
        root: PathBuf::from("/tmp/ws"),
        cancel: cancel.clone(),
    };
    let agent = Agent::new(
        provider.clone(),
        tools,
        AgentConfig::new("claude-opus-5-5"),
        ctx,
    )
    .with_sleeper(move |d| s2.lock().unwrap().push(d));
    Harness {
        agent,
        provider,
        cancel,
        sleeps,
    }
}

fn run(
    h: &Harness,
    t: &mut Transcript,
    user: Option<&str>,
    approve: &mut dyn FnMut(&PendingCall) -> Decision,
) -> (Result<TurnOutcome, AgentError>, Vec<AgentEvent>) {
    let mut evs = vec![];
    let r = h.agent.run_turn(
        t,
        user.map(Message::user_text),
        &mut |e| evs.push(e),
        approve,
    );
    (r, evs)
}

fn allow(_: &PendingCall) -> Decision {
    Decision::Allow
}

fn results_of(m: &Message) -> Vec<(String, String, bool)> {
    m.content
        .iter()
        .map(|b| {
            (
                b["tool_use_id"].as_str().unwrap().to_string(),
                b["content"].as_str().unwrap().to_string(),
                b["is_error"] == true,
            )
        })
        .collect()
}

// ───── testes ─────

#[test]
fn tool_use_then_result_then_end_turn() {
    let log: Log = Default::default();
    let h = harness(
        vec![
            resp(
                StopReason::ToolUse,
                vec![text("Vou ver."), call("t1", "read", json!({"x": "a.rs"}))],
            ),
            resp(StopReason::EndTurn, vec![text("Feito.")]),
        ],
        vec![probe("read", true, 0, &log)],
    );
    let mut t = Transcript::new();
    let (r, evs) = run(&h, &mut t, Some("lê a.rs"), &mut allow);
    assert_eq!(r.unwrap(), TurnOutcome::Done { truncated: false });

    let roles: Vec<Role> = t.messages().iter().map(|m| m.role).collect();
    assert_eq!(
        roles,
        [Role::User, Role::Assistant, Role::User, Role::Assistant]
    );
    assert_eq!(
        results_of(&t.messages()[2]),
        [("t1".into(), "read:a.rs".into(), false)]
    );
    assert_eq!(t.messages()[3].text(), "Feito.");

    // o segundo pedido levou o tool_result e as definições das ferramentas
    let reqs = h.provider.requests();
    assert_eq!(reqs.len(), 2);
    assert_eq!(reqs[1].messages.len(), 3);
    assert_eq!(reqs[1].tools[0].name, "read");
    assert!(evs
        .iter()
        .any(|e| matches!(e, AgentEvent::ToolStart { name, .. } if name == "read")));
    assert!(evs
        .iter()
        .any(|e| matches!(e, AgentEvent::Usage { turn, .. } if turn.input_tokens == 20)));
    assert!(matches!(evs.last(), Some(AgentEvent::Done { .. })));
}

#[test]
fn reads_run_in_parallel_mutations_in_order_results_in_one_message() {
    let log: Log = Default::default();
    let h = harness(
        vec![
            resp(
                StopReason::ToolUse,
                vec![
                    call("a", "ra", json!({"x": "1"})),
                    call("b", "rb", json!({"x": "2"})),
                    call("c", "w", json!({"x": "3"})),
                    call("d", "rd", json!({"x": "4"})),
                ],
            ),
            resp(StopReason::EndTurn, vec![text("ok")]),
        ],
        vec![
            probe("ra", true, 150, &log),
            probe("rb", true, 150, &log),
            probe("w", false, 10, &log),
            probe("rd", true, 10, &log),
        ],
    );
    let mut t = Transcript::new();
    run(&h, &mut t, Some("vai"), &mut allow).0.unwrap();

    let log = log.lock().unwrap();
    let get = |n: &str| log.iter().find(|(x, ..)| x == n).cloned().unwrap();
    let (a, b, w, d) = (get("ra"), get("rb"), get("w"), get("rd"));
    assert!(
        a.1 < b.2 && b.1 < a.2,
        "as leituras ra/rb deviam sobrepor-se"
    );
    assert!(
        w.1 >= a.2 && w.1 >= b.2,
        "a mutação só começa depois das leituras anteriores"
    );
    assert!(d.1 >= w.2, "a leitura seguinte espera pela mutação");

    // uma só mensagem, pela ordem pedida
    let ids: Vec<String> = results_of(&t.messages()[2])
        .into_iter()
        .map(|r| r.0)
        .collect();
    assert_eq!(ids, ["a", "b", "c", "d"]);
}

#[test]
fn refusal_is_not_appended_and_no_tool_runs() {
    let log: Log = Default::default();
    let mut refused = resp(
        StopReason::Refusal,
        vec![call("t1", "w", json!({"x": "1"}))],
    )
    .unwrap();
    refused.stop_details = Some(json!({"category": "cyber"}));
    let h = harness(vec![Ok(refused)], vec![probe("w", false, 0, &log)]);
    let mut t = Transcript::new();
    let (r, _) = run(&h, &mut t, Some("faz algo"), &mut allow);
    assert_eq!(
        r.unwrap(),
        TurnOutcome::Refused {
            details: Some(json!({"category": "cyber"}))
        }
    );
    assert_eq!(t.len(), 1, "só a mensagem do utilizador");
    assert!(log.lock().unwrap().is_empty());
}

#[test]
fn max_tokens_mid_tool_retries_once_with_the_ceiling_then_gives_up() {
    let log: Log = Default::default();
    let h = harness(
        vec![
            resp(
                StopReason::MaxTokens,
                vec![call("t1", "w", json!({"x": "meio"}))],
            ),
            resp(StopReason::EndTurn, vec![text("ok")]),
        ],
        vec![probe("w", false, 0, &log)],
    );
    let mut t = Transcript::new();
    assert_eq!(
        run(&h, &mut t, Some("escreve"), &mut allow).0.unwrap(),
        TurnOutcome::Done { truncated: false }
    );
    let reqs = h.provider.requests();
    assert_eq!(reqs[0].max_tokens, 64_000);
    assert_eq!(reqs[1].max_tokens, 128_000);
    assert_eq!(t.len(), 2, "a resposta cortada não entrou no histórico");
    assert!(log.lock().unwrap().is_empty());

    let h = harness(
        vec![
            resp(
                StopReason::MaxTokens,
                vec![call("t1", "w", json!({"x": "a"}))],
            ),
            resp(
                StopReason::MaxTokens,
                vec![call("t1", "w", json!({"x": "b"}))],
            ),
        ],
        vec![probe("w", false, 0, &log)],
    );
    let mut t = Transcript::new();
    assert_eq!(
        run(&h, &mut t, Some("escreve"), &mut allow).0,
        Err(AgentError::MaxTokensExhausted)
    );
    assert_eq!(t.len(), 1);
}

#[test]
fn text_cut_by_max_tokens_is_kept_and_flagged() {
    let h = harness(
        vec![resp(StopReason::MaxTokens, vec![text("muito texto")])],
        vec![],
    );
    let mut t = Transcript::new();
    assert_eq!(
        run(&h, &mut t, Some("explica"), &mut allow).0.unwrap(),
        TurnOutcome::Done { truncated: true }
    );
    assert_eq!(t.len(), 2);
}

#[test]
fn invalid_json_bad_schema_unknown_tool_and_denial_never_run() {
    let log: Log = Default::default();
    let mut r1 = resp(
        StopReason::ToolUse,
        vec![
            call("j", "w", json!({})),
            call("s", "w", json!({"x": 3})),
            call("u", "nao_existe", json!({})),
            call("n", "w", json!({"x": "negada"})),
            call("ok", "w", json!({"x": "sim"})),
        ],
    )
    .unwrap();
    r1.invalid_tool_inputs = vec![("j".into(), "{\"x\": \"cor".into())];
    let h = harness(
        vec![Ok(r1), resp(StopReason::EndTurn, vec![text("ok")])],
        vec![probe("w", false, 0, &log)],
    );
    let mut asked = vec![];
    let mut approve = |p: &PendingCall| {
        asked.push(p.id.clone());
        if p.id == "n" {
            Decision::Deny(DeniedBy::Human, "não mexas aí".into())
        } else {
            Decision::Allow
        }
    };
    let mut t = Transcript::new();
    run(&h, &mut t, Some("vai"), &mut approve).0.unwrap();

    let res = results_of(&t.messages()[2]);
    assert!(res[0].1.contains("INVALID_JSON") && res[0].2);
    assert!(res[1].1.contains("input.x: esperado string") && res[1].2);
    assert!(res[2].1.contains("unknown tool") && res[2].2);
    assert!(res[3].1.contains("não mexas aí") && res[3].2);
    assert_eq!(res[4], ("ok".into(), "w:sim".into(), false));
    // só as chamadas válidas chegam à aprovação; só a aprovada correu
    assert_eq!(asked, ["n", "ok"]);
    assert_eq!(log.lock().unwrap().len(), 1);
}

/// Uma recusa de uma REGRA (a porta guiada da E4, a política, um ficheiro reservado por outra
/// sessão, uma corrida sem ninguém ao teclado) nunca se anuncia como se a pessoa tivesse dito
/// que não: ela pode nem ter sido perguntada. Dizer-lhe o contrário manda o modelo pedir outra
/// vez em vez de seguir o caminho que a própria recusa indica.
#[test]
fn a_rule_that_refuses_is_never_announced_as_the_human() {
    let log: Log = Default::default();
    let h = harness(
        vec![
            resp(
                StopReason::ToolUse,
                vec![
                    call("h", "w", json!({"x": "humano"})),
                    call("r", "w", json!({"x": "regra"})),
                ],
            ),
            resp(StopReason::EndTurn, vec![text("ok")]),
        ],
        vec![probe("w", false, 0, &log)],
    );
    let mut approve = |p: &PendingCall| match p.id.as_str() {
        "h" => Decision::Deny(DeniedBy::Human, "não quero".into()),
        _ => Decision::Deny(
            DeniedBy::Rule,
            "porta guiada do projecto: liga a um requisito".into(),
        ),
    };
    let mut t = Transcript::new();
    run(&h, &mut t, Some("vai"), &mut approve).0.unwrap();

    let res = results_of(&t.messages()[2]);
    assert!(
        res[0].1.contains("the person did not authorise"),
        "{}",
        res[0].1
    );
    assert!(res[0].1.contains("não quero"));
    assert!(
        res[1].1.contains("a rule refused this call"),
        "{}",
        res[1].1
    );
    assert!(res[1].1.contains("nobody was asked"));
    assert!(!res[1].1.contains("the person did not authorise"));
    // o motivo da regra chega inteiro: é ele que diz ao modelo o que fazer a seguir
    assert!(res[1]
        .1
        .contains("porta guiada do projecto: liga a um requisito"));
    assert!(res[0].2 && res[1].2);
    // nenhuma das duas correu
    assert!(log.lock().unwrap().is_empty());
}

#[test]
fn cancel_during_tools_keeps_the_transcript_valid() {
    let log: Log = Default::default();
    let cancel_flag: Arc<AtomicBool>;
    let h = {
        let provider = Scripted::new(vec![resp(
            StopReason::ToolUse,
            vec![
                call("a", "w", json!({"x": "1"})),
                call("b", "w2", json!({"x": "2"})),
            ],
        )]);
        let cancel = Arc::new(AtomicBool::new(false));
        cancel_flag = cancel.clone();
        let stopper: OnRun = Arc::new(|ctx: &ToolCtx| ctx.cancel.store(true, Ordering::Relaxed));
        let w: Arc<dyn Tool> = Arc::new(Probe {
            name: "w",
            ro: false,
            sleep_ms: 0,
            log: log.clone(),
            on_run: Some(stopper),
        });
        let ctx = ToolCtx {
            root: PathBuf::from("/tmp/ws"),
            cancel,
        };
        Agent::new(
            provider,
            vec![w, probe("w2", false, 0, &log)],
            AgentConfig::new("m"),
            ctx,
        )
    };
    let mut t = Transcript::new();
    let mut evs = vec![];
    let r = h.run_turn(
        &mut t,
        Some(Message::user_text("vai")),
        &mut |e| evs.push(e),
        &mut allow,
    );
    assert_eq!(r.unwrap(), TurnOutcome::Cancelled);
    assert!(cancel_flag.load(Ordering::Relaxed));
    // o tool_use tem sempre o seu tool_result: a 2.ª chamada foi marcada como cancelada
    let res = results_of(t.last().unwrap());
    assert_eq!(res.len(), 2);
    assert!(!res[0].2);
    assert!(res[1].1.contains("cancelled") && res[1].2);
    assert_eq!(log.lock().unwrap().len(), 1);
}

#[test]
fn cancel_before_the_request_stops_without_calling_the_model() {
    let h = harness(vec![], vec![]);
    h.cancel.store(true, Ordering::Relaxed);
    let mut t = Transcript::new();
    assert_eq!(
        run(&h, &mut t, Some("olá"), &mut allow).0.unwrap(),
        TurnOutcome::Cancelled
    );
    assert!(h.provider.requests().is_empty());
}

#[test]
fn mid_stream_overload_is_retried_with_a_retrying_event() {
    let h = harness(
        vec![
            Err(ProviderError::Stream {
                kind: "overloaded_error".into(),
                message: "Overloaded".into(),
            }),
            resp(StopReason::EndTurn, vec![text("ok")]),
        ],
        vec![],
    );
    let mut t = Transcript::new();
    let (r, evs) = run(&h, &mut t, Some("olá"), &mut allow);
    assert_eq!(r.unwrap(), TurnOutcome::Done { truncated: false });
    assert!(evs
        .iter()
        .any(|e| matches!(e, AgentEvent::Retrying { attempt: 1, .. })));
    assert_eq!(h.sleeps.lock().unwrap().len(), 1);
}

#[test]
fn hard_errors_surface_and_the_turn_can_be_continued() {
    let h = harness(
        vec![
            Err(ProviderError::Http {
                status: 401,
                kind: "authentication_error".into(),
                message: "bad key".into(),
            }),
            resp(StopReason::EndTurn, vec![text("agora sim")]),
        ],
        vec![],
    );
    let mut t = Transcript::new();
    let (r, _) = run(&h, &mut t, Some("olá"), &mut allow);
    assert!(matches!(
        r,
        Err(AgentError::Provider(ProviderError::Http {
            status: 401,
            ..
        }))
    ));
    assert_eq!(t.len(), 1);
    // "tentar de novo": continua do mesmo ponto, sem repetir a mensagem do utilizador
    assert_eq!(
        run(&h, &mut t, None, &mut allow).0.unwrap(),
        TurnOutcome::Done { truncated: false }
    );
    assert_eq!(t.len(), 2);
    assert_eq!(
        run(&h, &mut t, None, &mut allow).0,
        Err(AgentError::NothingToContinue)
    );
}

#[test]
fn pause_turn_is_resumed_with_the_paused_assistant_turn_last() {
    let h = harness(
        vec![
            resp(StopReason::PauseTurn, vec![text("a meio")]),
            resp(StopReason::EndTurn, vec![text("fim")]),
        ],
        vec![],
    );
    let mut t = Transcript::new();
    run(&h, &mut t, Some("olá"), &mut allow).0.unwrap();
    let reqs = h.provider.requests();
    assert!(!reqs[0].resume_paused);
    assert!(reqs[1].resume_paused);
    assert_eq!(reqs[1].messages.last().unwrap().role, Role::Assistant);
}

#[test]
fn iteration_limit_leaves_a_continuable_transcript() {
    let log: Log = Default::default();
    let replies = (0..3)
        .map(|i| {
            resp(
                StopReason::ToolUse,
                vec![call(&format!("t{i}"), "r", json!({"x": "."}))],
            )
        })
        .collect();
    let mut h = harness(replies, vec![probe("r", true, 0, &log)]);
    h.agent.cfg.max_iterations = 3;
    let mut t = Transcript::new();
    assert_eq!(
        run(&h, &mut t, Some("vai"), &mut allow).0.unwrap(),
        TurnOutcome::IterationLimit
    );
    assert_eq!(
        t.last().unwrap().role,
        Role::User,
        "termina nos tool_results: pode continuar"
    );
    assert_eq!(log.lock().unwrap().len(), 3);
}

#[test]
fn served_by_reports_a_server_side_fallback() {
    let mut r = resp(StopReason::EndTurn, vec![text("ok")]).unwrap();
    r.model = "claude-opus-4-8".into();
    let h = harness(vec![Ok(r)], vec![]);
    let mut t = Transcript::new();
    let (_, evs) = run(&h, &mut t, Some("olá"), &mut allow);
    assert!(evs.contains(&AgentEvent::ServedBy {
        model: "claude-opus-4-8".into()
    }));
}

#[test]
fn huge_results_are_clipped_keeping_head_and_tail() {
    let big = format!(
        "INICIO{}FIM",
        "x".repeat(tutor_agent::agent::MAX_RESULT_CHARS * 2)
    );
    let out = tutor_agent::agent::clip(big);
    assert!(out.starts_with("INICIO") && out.ends_with("FIM") && out.contains("truncado"));
    assert!(out.chars().count() < tutor_agent::agent::MAX_RESULT_CHARS + 300);
    // a nota diz como pedir menos de cada vez
    assert!(
        out.contains("offset/limit") && out.contains("tail"),
        "{out:.0}"
    );
}

/// The person's choice (Settings › Cost and performance): a tool's result enters the conversation cut to it, and every
/// request after it carries the shorter one.
#[test]
fn the_person_chooses_how_much_of_a_result_is_kept() {
    let sent = |max: Option<usize>| {
        let log: Log = Default::default();
        let mut h = harness(
            vec![
                resp(
                    StopReason::ToolUse,
                    vec![call("t1", "bash", json!({"x": "x".repeat(20_000)}))],
                ),
                resp(StopReason::EndTurn, vec![text("ok")]),
            ],
            vec![probe("bash", true, 0, &log)],
        );
        if let Some(m) = max {
            h.agent.cfg.max_result_chars = m;
        }
        let mut t = Transcript::new();
        run(&h, &mut t, Some("vai"), &mut allow).0.unwrap();
        let last = h.provider.requests().pop().unwrap();
        let result = last.messages.last().unwrap().content[0]["content"].to_string();
        result.chars().count()
    };
    let (whole, cut) = (sent(None), sent(Some(8_000)));
    assert!(whole > 20_000, "{whole}");
    assert!((8_000..9_000).contains(&cut), "{cut}");
}

#[test]
fn events_serialize_for_the_ui() {
    let e = AgentEvent::Stream {
        event: StreamEvent::TextDelta {
            index: 0,
            text: "olá".into(),
        },
    };
    assert_eq!(
        serde_json::to_value(&e).unwrap(),
        json!({"kind": "stream", "event": {"type": "text_delta", "index": 0, "text": "olá"}})
    );
    let d = AgentEvent::Done {
        outcome: TurnOutcome::Done { truncated: false },
    };
    assert_eq!(serde_json::to_value(&d).unwrap()["outcome"]["type"], "done");
}

// ───── H5b: client compaction ─────

fn has_block(m: &Message) -> bool {
    m.content
        .iter()
        .any(|b| b["type"] == tutor_agent::agent::COMPACTION_BLOCK)
}

#[test]
fn a_long_context_is_compacted_on_the_client_and_requests_start_from_the_summary() {
    let log: Log = Default::default();
    let mut h = harness(
        vec![
            resp(
                StopReason::ToolUse,
                vec![call("t1", "read", json!({"x": "a.rs"}))],
            ),
            // the summary (not streamed to the UI, not in the transcript as a message)
            resp(StopReason::EndTurn, vec![text("RESUMO: leu a.rs")]),
            resp(StopReason::EndTurn, vec![text("Feito.")]),
            // the next turn: compacted again (from the person's new message)
            resp(StopReason::EndTurn, vec![text("RESUMO2")]),
            resp(StopReason::EndTurn, vec![text("ok")]),
        ],
        vec![probe("read", true, 0, &log)],
    );
    h.agent.cfg.client_compaction_at = Some(5); // every reply «uses» 10 tokens
    let mut t = Transcript::new();
    let (r, evs) = run(&h, &mut t, Some("lê a.rs"), &mut allow);
    assert_eq!(r.unwrap(), TurnOutcome::Done { truncated: false });
    let reqs = h.provider.requests();
    assert_eq!(reqs.len(), 3);
    // the summary request: what came before the cut (the call and its result stay) + the instruction, no stream
    assert_eq!(reqs[1].messages.len(), 1);
    assert_eq!(reqs[1].messages[0].content.len(), 2);
    assert!(reqs[1].messages[0].content[1]["text"]
        .as_str()
        .unwrap()
        .contains("about to be compacted"));
    // the request after it: the summary, then the call and its result as they were
    let m = &reqs[2].messages;
    assert_eq!(m.len(), 3);
    assert!(m[0]
        .text()
        .starts_with("<summary of the conversation so far>\nRESUMO: leu a.rs"));
    assert_eq!(m[1].role, Role::Assistant);
    assert_eq!(m[2].role, Role::User);
    assert!(
        reqs.iter()
            .all(|r| r.messages.iter().all(|m| !has_block(m))),
        "the block never reaches a provider"
    );
    // the transcript only grows: the answer carries the compaction
    assert_eq!(t.len(), 4);
    assert!(has_block(&t.messages()[3]));
    assert_eq!(t.messages()[3].content[0]["keep_from"], 1);
    assert_eq!(t.messages()[3].text(), "Feito.");
    assert!(evs
        .iter()
        .any(|e| matches!(e, AgentEvent::Notice { text } if text.contains("context compacted"))));

    // the summary is a request too: its tokens are in the turn's count
    let counted: Vec<u64> = evs
        .iter()
        .filter_map(|e| match e {
            AgentEvent::Usage { turn, .. } => Some(turn.input_tokens),
            _ => None,
        })
        .collect();
    assert_eq!(counted.len(), 3, "one per request: {counted:?}");
    assert_eq!(counted[2], counted[0] * 3);

    // a new turn: compacted again from the person's message — the summary goes in that message
    let (r, _) = run(&h, &mut t, Some("e agora?"), &mut allow);
    assert_eq!(r.unwrap(), TurnOutcome::Done { truncated: false });
    let reqs = h.provider.requests();
    assert_eq!(reqs.len(), 5);
    let m = &reqs[4].messages;
    assert_eq!(m.len(), 1);
    assert!(m[0].content[0]["text"]
        .as_str()
        .unwrap()
        .contains("RESUMO2"));
    assert_eq!(m[0].content[1]["text"], "e agora?");
    // the second summary was made from the first one's view (cumulative), never from the raw start
    assert!(reqs[3].messages[0].text().contains("RESUMO: leu a.rs"));
    assert_eq!(t.messages()[5].content[0]["keep_from"], 4);
}

#[test]
fn compact_now_summarizes_everything_and_claude_is_left_to_the_server() {
    let mut h = harness(
        vec![
            resp(StopReason::EndTurn, vec![text("Olá.")]),
            resp(StopReason::EndTurn, vec![text("RESUMO TOTAL")]),
            resp(StopReason::EndTurn, vec![text("continua")]),
        ],
        vec![],
    );
    let mut t = Transcript::new();
    run(&h, &mut t, Some("olá"), &mut allow).0.unwrap();
    // Claude (client compaction off): said, nothing changes
    let mut evs = vec![];
    h.agent.compact_now(&mut t, &mut |e| evs.push(e)).unwrap();
    assert_eq!(t.len(), 2);
    assert!(evs
        .iter()
        .any(|e| matches!(e, AgentEvent::Notice { text } if text.contains("on the server"))));
    // another provider: the whole conversation becomes the summary
    h.agent.cfg.client_compaction_at = Some(1_000_000);
    let mut evs = vec![];
    h.agent.compact_now(&mut t, &mut |e| evs.push(e)).unwrap();
    assert_eq!(t.len(), 3);
    assert!(has_block(&t.messages()[2]));
    assert!(matches!(evs.last(), Some(AgentEvent::Done { .. })));
    run(&h, &mut t, Some("e depois?"), &mut allow).0.unwrap();
    let last = h.provider.requests().pop().unwrap();
    // [summary, the compaction's own note, the new message]
    assert_eq!(last.messages.len(), 3);
    assert!(last.messages[0].text().contains("RESUMO TOTAL"));
    assert_eq!(last.messages[2].text(), "e depois?");
    // right after a compaction: nothing to compact (no request)
    let n = h.provider.requests().len();
    let mut u = Transcript::new();
    for m in t.messages().iter().take(3) {
        u.push(m.clone());
    }
    let mut evs = vec![];
    h.agent.compact_now(&mut u, &mut |e| evs.push(e)).unwrap();
    assert_eq!(u.len(), 3);
    assert_eq!(h.provider.requests().len(), n);
    assert!(evs.iter().any(
        |e| matches!(e, AgentEvent::Notice { text } if text.starts_with("nothing to compact"))
    ));
}

// ───── H5d: pre_tool hooks before the human ─────

#[cfg(unix)]
#[test]
fn a_pre_tool_hook_blocks_before_the_human_is_asked_and_its_advice_reaches_the_policy() {
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(d.path().join(".dxtutor")).unwrap();
    std::fs::write(
        d.path().join(".dxtutor/hooks.json"),
        r#"{"pre_tool":[{"match":"write","command":"echo '{\"decision\":\"deny\",\"reason\":\"use edit\"}'"},
                        {"match":"read","command":"echo '{\"decision\":\"allow\",\"reason\":\"reads are fine\"}'"}]}"#,
    )
    .unwrap();
    let log: Log = Default::default();
    let mut h = harness(
        vec![
            resp(
                StopReason::ToolUse,
                vec![
                    call("w", "write", json!({"x": "a.rs"})),
                    call("r", "read", json!({"x": "b.rs"})),
                ],
            ),
            resp(StopReason::EndTurn, vec![text("ok")]),
        ],
        vec![probe("write", false, 0, &log), probe("read", true, 0, &log)],
    );
    h.agent.hooks = Some(Arc::new(
        tutor_agent::hooks::Hooks::load(d.path()).unwrap().unwrap(),
    ));
    let mut t = Transcript::new();
    let mut asked: Vec<PendingCall> = vec![];
    let (r, _) = run(&h, &mut t, Some("muda"), &mut |c| {
        asked.push(c.clone());
        Decision::Allow
    });
    r.unwrap();
    // the write never reached the human; the read did, with the hook's advice
    assert_eq!(
        asked.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(),
        ["read"]
    );
    assert_eq!(
        asked[0].hook,
        Some(tutor_agent::agent::HookAdvice::Allow {
            reason: "reads are fine".into()
        })
    );
    let res = results_of(&t.messages()[2]);
    assert_eq!(res[0].0, "w");
    assert!(res[0].2 && res[0].1.contains("blocked by a project hook: use edit"));
    assert_eq!(res[1], ("r".into(), "read:b.rs".into(), false));
}

// ───── H7: subagent_stop and pre_compact hooks ─────

#[cfg(unix)]
fn hooks_in(json: &str) -> (tempfile::TempDir, Arc<tutor_agent::hooks::Hooks>) {
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(d.path().join(".dxtutor")).unwrap();
    std::fs::write(d.path().join(".dxtutor/hooks.json"), json).unwrap();
    let h = tutor_agent::hooks::Hooks::load(d.path()).unwrap().unwrap();
    (d, Arc::new(h))
}

#[cfg(unix)]
#[test]
fn a_subagent_stop_hook_adds_to_the_report_of_its_role() {
    // the probe's schema has no `role`: the call is the default role, `explorer`
    let (_d, hooks) = hooks_in(
        r#"{"subagent_stop":[{"match":"explorer","command":"grep -q '\"result\":\"task:1\"' && { echo 'confirma no código' >&2; exit 2; }"},
                             {"match":"implementer","command":"echo 'não é este' >&2; exit 2"}]}"#,
    );
    let log: Log = Default::default();
    let mut h = harness(
        vec![
            resp(
                StopReason::ToolUse,
                vec![call("a", "task", json!({"x": "1"}))],
            ),
            resp(StopReason::EndTurn, vec![text("ok")]),
        ],
        vec![probe("task", true, 0, &log)],
    );
    h.agent.hooks = Some(hooks);
    let mut t = Transcript::new();
    run(&h, &mut t, Some("faz"), &mut allow).0.unwrap();
    let res = results_of(&t.messages()[2]);
    assert_eq!(res[0].1, "task:1\n\n[project hook] confirma no código");
}

#[cfg(unix)]
#[test]
fn a_pre_compact_hook_shapes_the_summary_or_refuses_compact() {
    let (_d, keep) = hooks_in(r#"{"pre_compact":[{"command":"echo 'guarda a decisão do RF-3'"}]}"#);
    let mut h = harness(
        vec![
            resp(StopReason::EndTurn, vec![text("Olá.")]),
            resp(StopReason::EndTurn, vec![text("RESUMO")]),
        ],
        vec![],
    );
    h.agent.cfg.client_compaction_at = Some(1_000_000);
    let mut t = Transcript::new();
    run(&h, &mut t, Some("olá"), &mut allow).0.unwrap();
    // refused: nothing is summarized, no request
    let (_d2, no) = hooks_in(
        r#"{"pre_compact":[{"command":"grep -q manual && { echo 'há uma revisão aberta' >&2; exit 2; }; exit 0"}]}"#,
    );
    h.agent.hooks = Some(no);
    let n = h.provider.requests().len();
    let mut evs = vec![];
    h.agent.compact_now(&mut t, &mut |e| evs.push(e)).unwrap();
    assert_eq!(t.len(), 2);
    assert_eq!(h.provider.requests().len(), n);
    assert!(evs.iter().any(
        |e| matches!(e, AgentEvent::Notice { text } if text.contains("há uma revisão aberta"))
    ));
    // kept: the summary request carries what the project asks to keep
    h.agent.hooks = Some(keep);
    h.agent.compact_now(&mut t, &mut |_| {}).unwrap();
    assert_eq!(t.len(), 3);
    let ask = h.provider.requests().pop().unwrap();
    assert!(ask
        .messages
        .last()
        .unwrap()
        .text()
        .contains("guarda a decisão do RF-3"));
}

/// S4b: the host's advisor puts its note on the result of a call that ran — never on one that failed nor on
/// one that did not run — so the model sees it while it writes.
#[test]
fn the_advisor_notes_the_result_of_a_write_that_ran() {
    let log: Log = Default::default();
    let mut h = harness(
        vec![
            resp(
                StopReason::ToolUse,
                vec![
                    call("w1", "write", json!({"x": "db.py"})),
                    call("r1", "read", json!({"x": "a.rs"})),
                ],
            ),
            resp(StopReason::EndTurn, vec![text("ok")]),
        ],
        vec![probe("write", false, 0, &log), probe("read", true, 0, &log)],
    );
    h.agent.advisor = Some(Arc::new(|name: &str, input: &Value| {
        (name == "write")
            .then(|| format!("[segurança] {}: A05 py-sql", input["x"].as_str().unwrap()))
    }));
    let mut t = Transcript::new();
    let (r, _) = run(&h, &mut t, Some("escreve"), &mut allow);
    assert!(r.is_ok());
    let res = results_of(&t.messages()[2]);
    assert_eq!(res[0].1, "write:db.py\n\n[segurança] db.py: A05 py-sql");
    assert_eq!(res[1].1, "read:a.rs");
}

#[test]
fn a_message_written_during_the_turn_enters_it() {
    // H7: one arrives while a tool runs → it goes with the results; one arrives while the model writes its final
    // answer → the turn goes on with it instead of ending
    let log: Log = Default::default();
    let shared: Arc<Mutex<Vec<String>>> = Default::default();
    let inbox = shared.clone();
    let tool: Arc<dyn Tool> = Arc::new(Probe {
        name: "read",
        ro: true,
        sleep_ms: 0,
        log: log.clone(),
        on_run: Some(Arc::new(move |_| {
            inbox.lock().unwrap().push("  usa tabs  ".into());
        })),
    });
    let mut h = harness(
        vec![
            resp(
                StopReason::ToolUse,
                vec![call("t1", "read", json!({"x": "a.rs"}))],
            ),
            resp(StopReason::EndTurn, vec![text("Feito.")]),
        ],
        vec![tool],
    );
    h.agent.inbox = shared.clone();
    let mut t = Transcript::new();
    let (r, evs) = run(&h, &mut t, Some("lê a.rs"), &mut allow);
    assert_eq!(r.unwrap(), TurnOutcome::Done { truncated: false });
    let results = &t.messages()[2];
    assert_eq!(results.role, Role::User);
    assert_eq!(results.content[0]["type"], "tool_result");
    let texts: Vec<&str> = results
        .content
        .iter()
        .filter(|b| b["type"] == "text")
        .filter_map(|b| b["text"].as_str())
        .collect();
    assert_eq!(texts.len(), 1);
    assert!(texts[0].starts_with(tutor_agent::agent::INTERJECTION));
    assert!(texts[0].ends_with("\nusa tabs"));
    // the model saw it in the next request
    assert_eq!(h.provider.requests()[1].messages[2], *results);
    assert!(evs
        .iter()
        .any(|e| matches!(e, AgentEvent::Notice { text } if text.contains("entered the turn"))));

    // one waits when the model gives its final answer: the turn goes on with it (blank ones are dropped)
    let h2 = harness(
        vec![
            resp(StopReason::EndTurn, vec![text("Feito.")]),
            resp(StopReason::EndTurn, vec![text("Testes a verde.")]),
        ],
        vec![],
    );
    h2.agent
        .inbox
        .lock()
        .unwrap()
        .push("corre os testes".into());
    h2.agent.inbox.lock().unwrap().push("   ".into());
    let mut t2 = Transcript::new();
    let (r2, _) = run(&h2, &mut t2, Some("faz x"), &mut allow);
    assert_eq!(r2.unwrap(), TurnOutcome::Done { truncated: false });
    let roles: Vec<Role> = t2.messages().iter().map(|m| m.role).collect();
    assert_eq!(
        roles,
        [Role::User, Role::Assistant, Role::User, Role::Assistant]
    );
    assert!(t2.messages()[2].text().ends_with("\ncorre os testes"));
    assert_eq!(h2.provider.requests().len(), 2);
    assert!(h2.agent.inbox.lock().unwrap().is_empty());
}

#[test]
fn the_servers_web_searches_reach_the_ui_and_the_history_keeps_their_blocks() {
    let search = |id: &str, q: &str| json!({"type": "server_tool_use", "id": id, "name": "web_search", "input": {"query": q}});
    let found = json!({"type": "web_search_tool_result", "tool_use_id": "srv1", "content": [
        {"type": "web_search_result", "url": "https://v2.tauri.app/release/", "title": "Tauri 2.12 ", "encrypted_content": "Eq1"},
        {"type": "web_search_result", "url": "https://github.com/tauri-apps/wry", "title": "wry", "encrypted_content": "Eq2"},
    ]});
    let failed = json!({"type": "web_search_tool_result", "tool_use_id": "srv2",
        "content": {"type": "web_search_tool_result_error", "error_code": "max_uses_exceeded"}});
    let provider = Scripted::new(vec![
        resp(
            StopReason::PauseTurn,
            vec![search("srv1", "tauri 2.12 wry"), found.clone()],
        ),
        resp(
            StopReason::EndTurn,
            vec![
                search("srv2", "wry webkitgtk"),
                failed.clone(),
                text("a 2.12 é a última"),
            ],
        ),
    ]);
    let mut cfg = AgentConfig::new("claude-opus-5-5");
    cfg.web_search = Some(5);
    let agent = Agent::new(
        provider.clone(),
        vec![],
        cfg,
        ToolCtx {
            root: PathBuf::from("/tmp/ws"),
            cancel: Arc::new(AtomicBool::new(false)),
        },
    );
    let mut t = Transcript::new();
    let mut evs = vec![];
    agent
        .run_turn(
            &mut t,
            Some(Message::user_text("que versão do tauri?")),
            &mut |e| evs.push(e),
            &mut allow,
        )
        .unwrap();
    let reqs = provider.requests();
    assert!(reqs.iter().all(|r| r.web_search == Some(5)));
    assert!(
        reqs[1].resume_paused,
        "the paused turn is resumed as it came"
    );
    let shown: Vec<(String, String, bool, String)> = evs
        .iter()
        .filter_map(|e| match e {
            AgentEvent::ToolStart { id, name, input } => Some((
                id.clone(),
                name.clone(),
                false,
                input["query"].as_str().unwrap_or("").to_string(),
            )),
            AgentEvent::ToolResult {
                id,
                name,
                is_error,
                content,
            } => Some((id.clone(), name.clone(), *is_error, content.clone())),
            _ => None,
        })
        .collect();
    assert_eq!(shown.len(), 4, "{shown:?}");
    assert_eq!(shown[0].3, "tauri 2.12 wry");
    assert_eq!(
        shown[1].3,
        "2 resultados\n- Tauri 2.12 — https://v2.tauri.app/release/\n- wry — https://github.com/tauri-apps/wry"
    );
    assert!(!shown[1].2 && shown[1].1 == "web_search");
    assert!(shown[3].2 && shown[3].3.contains("max_uses_exceeded"));
    // nothing ran here, and the history keeps what the server sent, encrypted content included
    let msgs = t.messages();
    assert_eq!(msgs[1].content[1], found);
    assert_eq!(msgs.last().unwrap().content[1], failed);
    assert!(msgs
        .iter()
        .all(|m| m.role != Role::User || m.content.iter().all(|b| b["type"] != "tool_result")));
}

#[test]
fn a_deferred_tool_found_by_the_servers_search_runs_like_any_other() {
    let log: Log = Default::default();
    let found = json!({"type": "tool_search_tool_result", "tool_use_id": "srv1", "content": {
        "type": "tool_search_tool_search_result",
        "tool_references": [{"type": "tool_reference", "tool_name": "jira_issue"}]}});
    let failed = json!({"type": "tool_search_tool_result", "tool_use_id": "srv2", "content": {
        "type": "tool_search_tool_result_error", "error_code": "unavailable"}});
    let provider = Scripted::new(vec![
        resp(
            StopReason::ToolUse,
            vec![
                json!({"type": "server_tool_use", "id": "srv1", "name": "tool_search_tool_bm25", "input": {"query": "jira issue"}}),
                found.clone(),
                call("t1", "jira_issue", json!({"x": "DX-1"})),
            ],
        ),
        resp(
            StopReason::EndTurn,
            vec![
                json!({"type": "server_tool_use", "id": "srv2", "name": "tool_search_tool_bm25", "input": {"query": "slack"}}),
                failed,
                text("feito"),
            ],
        ),
    ]);
    let mut cfg = AgentConfig::new("claude-opus-5-5");
    cfg.deferred = vec!["jira_issue".into()];
    let agent = Agent::new(
        provider.clone(),
        vec![probe("jira_issue", true, 0, &log)],
        cfg,
        ToolCtx {
            root: PathBuf::from("/tmp/ws"),
            cancel: Arc::new(AtomicBool::new(false)),
        },
    );
    let mut t = Transcript::new();
    let mut evs = vec![];
    agent
        .run_turn(
            &mut t,
            Some(Message::user_text("abre a issue")),
            &mut |e| evs.push(e),
            &mut allow,
        )
        .unwrap();
    assert!(provider
        .requests()
        .iter()
        .all(|r| r.deferred == ["jira_issue".to_string()]));
    let shown: Vec<(String, String, bool, String)> = evs
        .iter()
        .filter_map(|e| match e {
            AgentEvent::ToolStart { id, name, input } => Some((
                id.clone(),
                name.clone(),
                false,
                input["query"].as_str().unwrap_or("").to_string(),
            )),
            AgentEvent::ToolResult {
                id,
                name,
                is_error,
                content,
            } => Some((id.clone(), name.clone(), *is_error, content.clone())),
            _ => None,
        })
        .collect();
    assert_eq!(
        shown[0],
        (
            "srv1".into(),
            "tool_search".into(),
            false,
            "jira issue".into()
        )
    );
    assert_eq!(
        shown[1],
        (
            "srv1".into(),
            "tool_search".into(),
            false,
            "1 ferramentas: jira_issue".into()
        )
    );
    // the discovered tool ran here, as any tool
    assert_eq!(shown[2].1, "jira_issue");
    assert!(log
        .lock()
        .unwrap()
        .iter()
        .any(|l| l.0.contains("jira_issue")));
    assert!(shown
        .iter()
        .any(|s| s.1 == "tool_search" && s.2 && s.3.contains("unavailable")));
    // the search's blocks stay in the history as they came, and no tool_result answers a server call
    assert_eq!(t.messages()[1].content[1], found);
    assert!(t
        .messages()
        .iter()
        .flat_map(|m| m.content.iter())
        .all(|b| b["tool_use_id"] != "srv1" || b["type"] == "tool_search_tool_result"));
}

/// A command that always fails the same way.
struct Broken(Arc<std::sync::atomic::AtomicUsize>);

impl Tool for Broken {
    fn name(&self) -> &str {
        "run"
    }
    fn description(&self) -> &str {
        "falha"
    }
    fn input_schema(&self) -> Value {
        json!({"type": "object", "properties": {}})
    }
    fn read_only(&self) -> bool {
        false
    }
    fn run(&self, _: &Value, _: &ToolCtx) -> ToolOutput {
        self.0.fetch_add(1, Ordering::SeqCst);
        ToolOutput::err("boom")
    }
}

#[test]
fn a_call_that_keeps_failing_stops_the_turn_before_the_iteration_limit() {
    let runs = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let again = |n: usize| {
        (0..n)
            .map(|i| {
                resp(
                    StopReason::ToolUse,
                    vec![call(&format!("t{i}"), "run", json!({}))],
                )
            })
            .collect::<Vec<_>>()
    };
    let h = harness(again(10), vec![Arc::new(Broken(runs.clone()))]);
    let mut t = Transcript::new();
    let mut asked = 0;
    let (r, _) = run(&h, &mut t, Some("vai"), &mut |_| {
        asked += 1;
        Decision::Allow
    });
    assert_eq!(
        r.unwrap(),
        TurnOutcome::Stuck {
            tool: "run".into(),
            times: 5
        }
    );
    // it ran three times, the person was asked three times, and the other two were refused
    assert_eq!((runs.load(Ordering::SeqCst), asked), (3, 3));
    assert_eq!(h.provider.requests().len(), 5);
    let last = results_of(t.last().unwrap());
    assert!(last[0].2 && last[0].1.contains("muda de abordagem"));

    // the person writes meanwhile («the server is up now»): the count starts again
    runs.store(0, Ordering::SeqCst);
    let mut replies = again(4);
    replies.push(resp(StopReason::EndTurn, vec![text("Parei.")]));
    let h = harness(replies, vec![Arc::new(Broken(runs.clone()))]);
    let (inbox, mut n) = (h.agent.inbox.clone(), 0);
    let (r, _) = run(&h, &mut Transcript::new(), Some("vai"), &mut |_| {
        n += 1;
        if n == 3 {
            inbox.lock().unwrap().push("já arranquei o servidor".into());
        }
        Decision::Allow
    });
    assert_eq!(r.unwrap(), TurnOutcome::Done { truncated: false });
    assert_eq!(runs.load(Ordering::SeqCst), 4);
}

#[test]
fn the_plan_and_the_tasks_go_with_the_summary_of_the_context() {
    let log: Log = Default::default();
    let mut h = harness(
        vec![
            resp(
                StopReason::ToolUse,
                vec![call("t1", "read", json!({"x": "a.rs"}))],
            ),
            resp(StopReason::EndTurn, vec![text("RESUMO")]),
            resp(StopReason::EndTurn, vec![text("Feito.")]),
        ],
        vec![probe("read", true, 0, &log)],
    );
    h.agent.cfg.client_compaction_at = Some(5);
    h.agent.anchor = Some(Arc::new(|| Some("[ ] falta o lexer".into())));
    let mut t = Transcript::new();
    run(&h, &mut t, Some("vai"), &mut allow).0.unwrap();
    let first = h.provider.requests()[2].messages[0].text();
    assert!(
        first.contains("RESUMO") && first.contains("[ ] falta o lexer"),
        "{first}"
    );

    // compacted by the server, inside a response that calls a tool: the state goes with the results
    let mut h = harness(
        vec![
            resp(
                StopReason::ToolUse,
                vec![
                    json!({"type": "compaction", "content": "RESUMO"}),
                    call("t1", "read", json!({"x": "a.rs"})),
                ],
            ),
            resp(StopReason::EndTurn, vec![text("Feito.")]),
        ],
        vec![probe("read", true, 0, &log)],
    );
    h.agent.anchor = Some(Arc::new(|| Some("[ ] falta o lexer".into())));
    let mut t = Transcript::new();
    run(&h, &mut t, Some("vai"), &mut allow).0.unwrap();
    let sent = h.provider.requests()[1].messages.last().unwrap().clone();
    assert_eq!(sent.content[0]["type"], "tool_result");
    assert_eq!(sent.content[1]["text"], "[ ] falta o lexer");
}

/// The real request body of every request, in order: what the API would refuse fails here.
fn bodies(h: &Harness) -> Vec<Value> {
    h.provider
        .requests()
        .iter()
        .map(|r| tutor_agent::anthropic::body(r).expect("the API takes the request"))
        .collect()
}

#[test]
fn a_harness_note_after_an_answer_makes_requests_the_api_takes() {
    let h = harness(
        vec![
            resp(StopReason::EndTurn, vec![text("Feito.")]),
            resp(StopReason::EndTurn, vec![text("Corrigido.")]),
            resp(StopReason::EndTurn, vec![text("De nada.")]),
        ],
        vec![],
    );
    let mut t = Transcript::new();
    run(&h, &mut t, Some("corrige"), &mut allow).0.unwrap();
    // what the host does when the checks broke: a note, and the turn goes on without a message of the person's
    t.push(Message::system("os testes falham"));
    run(&h, &mut t, None, &mut allow).0.unwrap();
    run(&h, &mut t, Some("obrigado"), &mut allow).0.unwrap();
    let b = bodies(&h);
    assert!(b[1]["messages"][2].to_string().contains("os testes falham"));
    assert_eq!(b[2]["messages"][2], b[1]["messages"][2], "same prefix");
}

#[test]
fn a_turn_stopped_before_its_first_answer_does_not_end_the_conversation() {
    let h = harness(
        vec![
            Err(ProviderError::Cancelled),
            resp(StopReason::EndTurn, vec![text("Sim.")]),
        ],
        vec![],
    );
    let mut t = Transcript::new();
    t.push(Message::user_text("faz isto"));
    t.push(Message::system("Modo: Auto."));
    assert_eq!(
        run(&h, &mut t, None, &mut allow).0.unwrap(),
        TurnOutcome::Cancelled
    );
    run(&h, &mut t, Some("afinal, aquilo"), &mut allow)
        .0
        .unwrap();
    assert_eq!(bodies(&h).len(), 2);
}

#[test]
fn the_journal_gets_the_turn_as_it_goes_with_every_call_answered() {
    let log: Log = Default::default();
    let mut h = harness(
        vec![
            resp(
                StopReason::ToolUse,
                vec![call("t1", "read", json!({"x": "a.rs"}))],
            ),
            resp(StopReason::EndTurn, vec![text("Feito.")]),
        ],
        vec![probe("read", true, 0, &log)],
    );
    let seen: Arc<Mutex<Vec<Vec<Role>>>> = Default::default();
    let s2 = seen.clone();
    h.agent.journal = Some(Arc::new(move |t| {
        s2.lock()
            .unwrap()
            .push(t.messages().iter().map(|m| m.role).collect());
    }));
    let mut t = Transcript::new();
    run(&h, &mut t, Some("lê a.rs"), &mut allow).0.unwrap();
    assert_eq!(
        *seen.lock().unwrap(),
        [
            vec![Role::User],
            vec![Role::User, Role::Assistant, Role::User]
        ]
    );
}
