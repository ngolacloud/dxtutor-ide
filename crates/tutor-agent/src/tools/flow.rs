//! Ferramentas do fluxo plano → entrega (F6): `todo_write`, `exit_plan` e `task`.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use serde_json::{json, Value};

use super::{coding_tools, ToolsetOptions};
use crate::agent::{Agent, AgentConfig, Decision};
use crate::provider::{Effort, Provider, SystemBlock};
use crate::tool::{SubagentStep, Tool, ToolCtx, ToolOutput};
use crate::types::{Message, Role, Transcript};

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Todo {
    pub content: String,
    /// `pending` | `in_progress` | `completed`
    pub status: String,
}

/// `todo_write`: substitui a lista de tarefas da sessão (a UI mostra-a como checklist).
pub struct TodoWrite {
    pub todos: Arc<Mutex<Vec<Todo>>>,
}

impl Tool for TodoWrite {
    fn name(&self) -> &str {
        "todo_write"
    }
    fn description(&self) -> &str {
        "Regista o plano de execução como lista de tarefas (substitui a lista inteira). Usa-a \
         em trabalho com vários passos: uma tarefa `in_progress` de cada vez, marca \
         `completed` logo que terminas e verificas cada uma."
    }
    fn input_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "todos": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "content": {"type": "string"},
                            "status": {"enum": ["pending", "in_progress", "completed"]}
                        },
                        "required": ["content", "status"],
                        "additionalProperties": false
                    }
                }
            },
            "required": ["todos"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        true // só mexe no estado da sessão
    }
    fn mutates_files(&self) -> bool {
        false
    }
    fn run(&self, input: &Value, _ctx: &ToolCtx) -> ToolOutput {
        let list = todos_of(input);
        let doing = list.iter().filter(|t| t.status == "in_progress").count();
        let done = list.iter().filter(|t| t.status == "completed").count();
        let mut out: Vec<String> = vec![];
        if !list.is_empty() {
            out.push(checklist(&list));
        }
        out.push(format!("{done}/{} feitas", list.len()));
        if doing > 1 {
            out.push("aviso: mais de uma tarefa em curso — trabalha numa de cada vez".into());
        }
        *self.todos.lock().unwrap() = list;
        ToolOutput::ok(out.join("\n"))
    }
}

/// The plan the human approved (`exit_plan`): what the harness holds the changes to.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct ApprovedPlan {
    pub text: String,
    /// The files its steps name (none: the plan did not say).
    pub files: Vec<String>,
    /// Approved in an earlier request and still open: the host carried it into this one.
    pub carried: bool,
}

impl ApprovedPlan {
    pub fn of(input: &Value) -> Self {
        let mut files: Vec<String> = vec![];
        for f in input["steps"]
            .as_array()
            .into_iter()
            .flatten()
            .flat_map(|s| s["files"].as_array().into_iter().flatten())
            .filter_map(|f| f["path"].as_str())
        {
            if !f.trim().is_empty() && !files.iter().any(|x| x == f) {
                files.push(f.to_string());
            }
        }
        ApprovedPlan {
            text: input["plan"].as_str().unwrap_or_default().to_string(),
            files,
            carried: false,
        }
    }
}

/// Is there work left in the task list?
pub fn unfinished(todos: &[Todo]) -> bool {
    todos.iter().any(|t| t.status != "completed")
}

/// The longest plan text the reminder repeats (the files and the tasks always go whole).
const PLAN_REMINDER: usize = 1_500;

/// What the harness reminds the model of after a compaction, a resume or a new request: the approved plan and the
/// tasks left. `None` when there is neither.
pub fn reminder(plan: Option<&ApprovedPlan>, todos: &[Todo]) -> Option<String> {
    let left = unfinished(todos);
    if plan.is_none() && !left {
        return None;
    }
    let mut out = vec!["[harness] O estado do trabalho, guardado pelo IDE:".to_string()];
    if let Some(p) = plan {
        let text: String = p.text.chars().take(PLAN_REMINDER).collect();
        let cut = if text.len() < p.text.len() { "…" } else { "" };
        out.push(format!("Plano aprovado pela pessoa:\n{text}{cut}"));
        if !p.files.is_empty() {
            out.push(format!("Ficheiros do plano: {}", p.files.join(", ")));
        }
    }
    if left {
        out.push(format!("Tarefas:\n{}", checklist(todos)));
    }
    Some(out.join("\n"))
}

fn checklist(todos: &[Todo]) -> String {
    todos
        .iter()
        .map(|t| {
            let mark = match t.status.as_str() {
                "completed" => "[x]",
                "in_progress" => "[~]",
                _ => "[ ]",
            };
            format!("{mark} {}", t.content)
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn todos_of(input: &Value) -> Vec<Todo> {
    input["todos"]
        .as_array()
        .map(|a| {
            a.iter()
                .map(|t| Todo {
                    content: t["content"].as_str().unwrap_or_default().to_string(),
                    status: t["status"].as_str().unwrap_or("pending").to_string(),
                })
                .collect()
        })
        .unwrap_or_default()
}

/// The task list and the approved plan as the conversation left them (a resumed or rewound session): the last
/// `todo_write` and `exit_plan` that ran. A new plan starts a new list; a plan closes as in a live session, with
/// `finish_issue` or with a new request made when no task was left.
pub fn state_of(messages: &[Message]) -> (Vec<Todo>, Option<ApprovedPlan>) {
    let mut calls: std::collections::HashMap<&str, (&str, &Value)> = Default::default();
    let (mut todos, mut plan) = (vec![], None);
    let mut before = None;
    for (m, b) in messages
        .iter()
        .flat_map(|m| m.content.iter().map(move |b| (m, b)))
    {
        match b["type"].as_str() {
            Some("tool_use") => {
                if let (Some(id), Some(name)) = (b["id"].as_str(), b["name"].as_str()) {
                    calls.insert(id, (name, &b["input"]));
                }
            }
            Some("tool_result") if b["is_error"] != true => {
                match b["tool_use_id"].as_str().and_then(|id| calls.get(id)) {
                    Some(("todo_write", input)) => todos = todos_of(input),
                    Some(("exit_plan", input)) => {
                        plan = Some(ApprovedPlan::of(input));
                        todos = vec![];
                    }
                    Some(("finish_issue", _)) => plan = None,
                    _ => {}
                }
            }
            // a new request after an answer (after tool results it goes on with an interrupted turn)
            Some("text")
                if m.role == Role::User
                    && before == Some(Role::Assistant)
                    && !unfinished(&todos) =>
            {
                plan = None
            }
            _ => {}
        }
        before = Some(m.role);
    }
    (todos, plan)
}

/// `exit_plan`: sai do modo plano com o plano proposto. A política pede sempre aprovação
/// ao humano antes de correr; correr = o plano foi aprovado.
pub struct ExitPlan {
    pub plan_mode: Arc<AtomicBool>,
    /// Toolset 5: the plan also lists its steps with the files and lines each one touches
    /// (the Run view draws them, A3 HARNESS-01).
    pub steps: bool,
    /// Toolset 6 (RF-G08): the plan can be proposed in any mode, and an approved plan lets
    /// the turn change files in Manual and Assist. `None`: toolset ≤ 5 (plan mode only).
    pub approved: Option<Arc<AtomicBool>>,
    /// The approved plan, kept for the policy and the reminders.
    pub plan: Arc<Mutex<Option<ApprovedPlan>>>,
    /// The task list: a new plan starts a new one.
    pub todos: Arc<Mutex<Vec<Todo>>>,
}

impl Tool for ExitPlan {
    fn name(&self) -> &str {
        "exit_plan"
    }
    fn description(&self) -> &str {
        if self.approved.is_some() {
            return "Apresenta o plano ao humano para aprovação (markdown: objectivo, passos \
                    concretos, como vais verificar, riscos; e em `steps` cada ficheiro com o \
                    intervalo de linhas que vais mexer). Nos modos Manual e Assistido é \
                    obrigatório antes de alterar ficheiros; no modo plano termina-o. Aprovado, \
                    executas só o plano.";
        }
        "No modo plano, apresenta o plano ao humano para aprovação (markdown: objectivo, \
         passos concretos com os ficheiros a mexer, como vais verificar, riscos). Se for \
         aprovado, o modo plano termina e executas o plano."
    }
    fn input_schema(&self) -> Value {
        if !self.steps {
            return json!({
                "type": "object",
                "properties": {"plan": {"type": "string", "description": "o plano em markdown"}},
                "required": ["plan"],
                "additionalProperties": false
            });
        }
        json!({
            "type": "object",
            "properties": {
                "plan": {"type": "string", "description": "o plano em markdown"},
                "steps": {
                    "type": "array",
                    "description": "os passos do plano, cada um com os ficheiros (e linhas, se já as conheces) que vai mexer",
                    "items": {
                        "type": "object",
                        "properties": {
                            "text": {"type": "string"},
                            "files": {
                                "type": "array",
                                "items": {
                                    "type": "object",
                                    "properties": {
                                        "path": {"type": "string"},
                                        "start": {"type": "integer", "minimum": 1},
                                        "end": {"type": "integer", "minimum": 1}
                                    },
                                    "required": ["path"],
                                    "additionalProperties": false
                                }
                            }
                        },
                        "required": ["text"],
                        "additionalProperties": false
                    }
                }
            },
            "required": ["plan"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        false // passa pela aprovação humana
    }
    fn mutates_files(&self) -> bool {
        false
    }
    fn run(&self, input: &Value, _ctx: &ToolCtx) -> ToolOutput {
        // runs only after the human approved it (the policy always asks for exit_plan)
        if let Some(a) = &self.approved {
            *self.plan.lock().unwrap() = Some(ApprovedPlan::of(input));
            self.todos.lock().unwrap().clear();
            a.store(true, Ordering::SeqCst);
            self.plan_mode.store(false, Ordering::SeqCst);
            return ToolOutput::ok(
                "Plano aprovado pelo humano: executa-o pela ordem dos passos (um ficheiro de cada \
                 vez, como o plano os lista), regista-o com todo_write e verifica cada passo. O que \
                 não estiver no plano não o faças: sugere-o com suggest.",
            );
        }
        if !self.plan_mode.swap(false, Ordering::SeqCst) {
            return ToolOutput::err("não estás em modo plano: executa directamente");
        }
        ToolOutput::ok(
            "Plano aprovado pelo humano. O modo plano terminou: executa o plano pela ordem dos \
             passos (um ficheiro de cada vez, como o plano os lista), regista-o com todo_write e \
             verifica cada passo.",
        )
    }
}

/// O que um sub-agente precisa para correr.
#[derive(Clone)]
pub struct SubagentSpec {
    pub provider: Arc<dyn Provider>,
    pub model: String,
    /// The provider's light model (Haiku, a Flash), for the sub-agents that only investigate — explorer, tester,
    /// architect — the way the IDE writes commit messages with it. The reviewer, the implementer and the project's
    /// agents keep `model`. `None`: every sub-agent runs on `model` (the person turned it off, or the provider has no
    /// lighter model). The step `usage` names it, so whoever counts the cost prices it right.
    pub light_model: Option<String>,
    pub effort: Effort,
    /// Língua em que o sub-agente responde (a da sessão: a interface quando ela começou).
    pub lang: crate::context::ReplyLang,
}

/// `task`: lança um sub-agente só de leitura, com contexto próprio, e devolve o relatório.
/// É só leitura, por isso vários podem correr em paralelo no mesmo turno.
pub struct Task {
    pub spec: SubagentSpec,
    /// Toolset 5: the sub-agent may take a role (reviewer, tester, architect), each with its
    /// own brief (A3 HARNESS-06). All of them only read.
    pub roles: bool,
    /// Toolset 17 (H5f): the role `implementer` writes — in a worktree of its own (`subwork`), never in the project.
    pub implementer: bool,
    /// Toolset 24 (H7): `agent` names one of the project's or the person's agents (`.dxtutor/agents/<name>.md`): its
    /// prompt and its read tools, in place of a role.
    pub agents: bool,
}

const IMPLEMENTER_PROMPT: &str = "És um sub-agente implementador do Co-Dev do dxtutor IDE. Trabalhas numa cópia \
do projecto só tua (uma worktree git com o estado actual, mudanças por commitar incluídas): o que alterares não chega \
ao projecto sem o Co-Dev principal o aplicar. Tens read, glob, grep, edit, write, git_status e git_diff — não corres \
comandos nem testes. Faz só o que te pedem, com o menor número de alterações, lendo cada ficheiro antes de o editar. \
No fim responde com um relatório curto: o que mudaste (ficheiros e porquê), o que ficou por fazer e o que deve ser \
testado.";

/// The tools of an implementer: files only (no command runs without a human there).
const IMPLEMENTER_TOOLS: &[&str] = &[
    "read",
    "glob",
    "grep",
    "edit",
    "write",
    "git_status",
    "git_diff",
];

/// The briefs of the roles (all read-only: a sub-agent runs without asking for approval).
fn role_brief(role: &str) -> &'static str {
    match role {
        "reviewer" => "És o revisor do Co-Dev do dxtutor IDE. Lê as alterações em curso (git_diff, git_status) e o \
código à volta e procura defeitos reais: erros de lógica, casos limite, regressões, riscos de segurança, testes em falta. \
Para cada achado dá o ficheiro e a linha, a gravidade (alta/média/baixa) e porquê. Não inventes problemas; se não encontras \
nada relevante, diz isso. Só tens ferramentas de leitura.",
        "tester" => "És o testador do Co-Dev do dxtutor IDE. Mapeia os testes que existem para o que te pedem (onde estão, \
o que cobrem) e o que fica por testar: casos limite, erros, integrações. Propõe os casos de teste em falta, com o ficheiro \
onde iriam e o que verificam. Não corres comandos: só tens ferramentas de leitura.",
        "architect" => "És o arquitecto do Co-Dev do dxtutor IDE. Mapeia os módulos, as dependências e as fronteiras que \
interessam ao pedido, com caminhos de ficheiros. Propõe até três opções de desenho com as suas consequências e recomenda \
uma, explicando porquê. Não alteras nada: só tens ferramentas de leitura.",
        _ => SUBAGENT_PROMPT,
    }
}

/// The roles that only investigate: they run on the light model when the session has one. The reviewer judges the
/// changes (a weaker model misses defects), an implementer writes and a project's agent is the project's choice — they
/// keep the session's model.
pub const LIGHT_ROLES: &[&str] = &["explorer", "tester", "architect"];

/// What a sub-agent on the light model is also told: the Co-Dev acts on its report (an `edit` needs the exact text), so
/// the code it cites is copied, never paraphrased.
const LIGHT_QUOTE: &str = "Quando citas código, copia as linhas tal como estão no ficheiro (sem as resumir nem \
reescrever), com o caminho e o número de cada linha: o Co-Dev usa-as para editar. Diz o que não leste.";

/// The light model a sub-agent of `role` runs on, if any.
fn light_model_for(spec: &SubagentSpec, role: &str) -> Option<String> {
    spec.light_model
        .as_ref()
        .filter(|m| !m.trim().is_empty() && **m != spec.model && LIGHT_ROLES.contains(&role))
        .cloned()
}

const SUBAGENT_PROMPT: &str = "És um sub-agente de investigação do Co-Dev do dxtutor IDE. \
Tens só ferramentas de leitura (read, glob, grep, git_status, git_diff). Investiga o que te \
pedem no projecto e responde com um relatório curto e factual: o que encontraste, com \
caminhos de ficheiros e números de linha, e o que não conseguiste confirmar. Não proponhas \
alterações que não te pediram.";

impl Tool for Task {
    fn name(&self) -> &str {
        "task"
    }
    fn description(&self) -> &str {
        if self.implementer {
            return "Delega a um sub-agente com contexto próprio: uma investigação só de leitura (procurar onde algo \
                    está implementado, mapear um módulo, recolher factos dispersos) ou, com o papel `implementer`, uma \
                    alteração feita numa cópia do projecto só dele — o projecto não muda: volta o relatório e o patch \
                    (e onde ficou guardado), que aplicas com `git apply` (precisa de aprovação) ou refazes com edit. \
                    Vários `task` no mesmo turno correm em paralelo.";
        }
        "Delega uma investigação só de leitura a um sub-agente com contexto próprio (procurar \
         onde algo está implementado, mapear um módulo, recolher factos dispersos). Devolve o \
         relatório dele. Vários `task` no mesmo turno correm em paralelo."
    }
    fn input_schema(&self) -> Value {
        if !self.roles {
            return json!({
                "type": "object",
                "properties": {
                    "description": {"type": "string", "description": "3-6 palavras"},
                    "prompt": {"type": "string", "description": "o que investigar, com o contexto necessário"}
                },
                "required": ["description", "prompt"],
                "additionalProperties": false
            });
        }
        let mut schema = json!({
            "type": "object",
            "properties": {
                "description": {"type": "string", "description": "3-6 palavras"},
                "prompt": {"type": "string", "description": "o que fazer, com o contexto necessário"},
                "agent": if self.agents {
                    json!({"type": "string", "description": "o nome de um agente do projecto ou da pessoa (listados no system prompt): o prompt e as ferramentas dele, no lugar do role"})
                } else {
                    Value::Null
                },
                "role": if self.implementer {
                    json!({
                        "enum": ["explorer", "reviewer", "tester", "architect", "implementer"],
                        "description": "explorer (por omissão): investiga; reviewer: revê as alterações em curso; tester: mapeia os testes e o que falta testar; architect: mapeia módulos e propõe opções de desenho; implementer: faz uma alteração numa cópia do projecto e devolve o patch"
                    })
                } else {
                    json!({
                        "enum": ["explorer", "reviewer", "tester", "architect"],
                        "description": "explorer (por omissão): investiga; reviewer: revê as alterações em curso; tester: mapeia os testes e o que falta testar; architect: mapeia módulos e propõe opções de desenho"
                    })
                }
            },
            "required": ["description", "prompt"],
            "additionalProperties": false
        });
        if !self.agents {
            if let Some(p) = schema["properties"].as_object_mut() {
                p.remove("agent");
            }
        }
        schema
    }
    fn read_only(&self) -> bool {
        true
    }
    fn run(&self, input: &Value, ctx: &ToolCtx) -> ToolOutput {
        self.run_observed(input, ctx, &|_| {})
    }
    fn reports_progress(&self) -> bool {
        true
    }
    /// O mapa de agentes da UI segue o sub-agente: o papel, cada ferramenta que corre e os
    /// tokens acumulados (o texto em streaming dele não sai daqui).
    fn run_observed(
        &self,
        input: &Value,
        ctx: &ToolCtx,
        progress: &(dyn Fn(SubagentStep) + Sync),
    ) -> ToolOutput {
        let prompt = input["prompt"].as_str().unwrap_or_default();
        // toolset 24 (H7): one of the project's or the person's agents — its prompt and its read tools
        let agent = match input["agent"]
            .as_str()
            .map(str::trim)
            .filter(|a| self.agents && !a.is_empty())
        {
            None => None,
            Some(name) => {
                let all = crate::extensions::all_agents(&ctx.root);
                match all.iter().find(|a| a.name == name) {
                    Some(a) => Some(a.clone()),
                    None => {
                        let names: Vec<&str> = all.iter().map(|a| a.name.as_str()).collect();
                        return ToolOutput::err(if names.is_empty() {
                            format!("não há o agente «{name}»: este projecto e a pessoa não definem agentes")
                        } else {
                            format!("não há o agente «{name}»; há: {}", names.join(", "))
                        });
                    }
                }
            }
        };
        // H5f: an implementer works in a worktree of its own, with the file tools
        let implementer = agent.is_none() && self.implementer && input["role"] == "implementer";
        let work = if implementer {
            match super::subwork::SubWork::start(&ctx.root) {
                Ok(w) => Some(w),
                Err(e) => return ToolOutput::err(format!("o implementador não arrancou: {e}")),
            }
        } else {
            None
        };
        let tools: Vec<Arc<dyn Tool>> = coding_tools(&ToolsetOptions::default())
            .into_iter()
            .filter(|t| {
                if let Some(a) = &agent {
                    t.read_only() && a.tools.iter().any(|n| n == t.name())
                } else if implementer {
                    IMPLEMENTER_TOOLS.contains(&t.name())
                } else {
                    t.read_only()
                }
            })
            .collect();
        let role = if let Some(a) = &agent {
            format!("agent:{}", a.name)
        } else if self.roles {
            input["role"].as_str().unwrap_or("explorer").to_string()
        } else {
            "explorer".to_string()
        };
        let light = light_model_for(&self.spec, &role);
        let mut cfg = AgentConfig::new(light.clone().unwrap_or_else(|| self.spec.model.clone()));
        cfg.effort = self.spec.effort;
        cfg.max_iterations = 30;
        progress(SubagentStep::Started { role: role.clone() });
        let brief = if let Some(a) = &agent {
            format!(
                "És um sub-agente do Co-Dev do dxtutor IDE, com o papel que o projecto definiu abaixo. Só tens \
                 ferramentas de leitura ({}): nada do que fazes muda o projecto. Responde com um relatório curto e \
                 factual, com caminhos e linhas.\n\n{}",
                a.tools.join(", "),
                a.prompt
            )
        } else if implementer {
            IMPLEMENTER_PROMPT.to_string()
        } else if light.is_some() {
            format!("{} {LIGHT_QUOTE}", role_brief(&role))
        } else {
            role_brief(&role).to_string()
        };
        cfg.system = vec![SystemBlock {
            text: format!("{brief} {}", self.spec.lang.reply_rule()),
            cache: true,
        }];
        let child_ctx = ToolCtx {
            root: work
                .as_ref()
                .map(|w| w.dir.clone())
                .unwrap_or_else(|| PathBuf::from(&ctx.root)),
            cancel: ctx.cancel.clone(),
        };
        let child = Agent::new(self.spec.provider.clone(), tools, cfg, child_ctx);
        let mut t = Transcript::new();
        let mut usage = (0u64, 0u64);
        let r = child.run_turn(
            &mut t,
            Some(Message::user_text(prompt)),
            &mut |e| match e {
                crate::agent::AgentEvent::Usage { turn, .. } => {
                    usage = (
                        turn.input_tokens + turn.cache_read_input_tokens,
                        turn.output_tokens,
                    );
                    progress(SubagentStep::Usage {
                        turn,
                        model: light.clone(),
                    });
                }
                crate::agent::AgentEvent::ToolStart { id, name, input } => {
                    progress(SubagentStep::ToolStart { id, name, input })
                }
                crate::agent::AgentEvent::ToolResult {
                    id, name, is_error, ..
                } => progress(SubagentStep::ToolResult { id, name, is_error }),
                _ => {}
            },
            // read-only tools, or (implementer) files in a worktree no one else sees
            &mut |_| Decision::Allow,
        );
        let report = t.last().map(|m| m.text()).unwrap_or_default();
        if let Some(w) = work {
            let id = format!(
                "task-{}",
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_millis())
                    .unwrap_or(0)
            );
            let changes = match w.changes(&id) {
                Ok(c) => c,
                Err(e) => {
                    return ToolOutput::err(format!(
                        "as alterações do implementador perderam-se: {e}"
                    ))
                }
            };
            drop(w);
            let summary = format!(
                "[sub-agente implementador: {} mensagens, {} tokens de entrada, {} de saída]",
                t.len(),
                usage.0,
                usage.1
            );
            let head = match &r {
                Ok(_) => report.trim().to_string(),
                Err(e) => format!("o implementador falhou: {e}"),
            };
            return match changes.saved {
                None => ToolOutput::ok(format!("{head}\n\nNenhum ficheiro mudou.\n\n{summary}")),
                Some(path) => {
                    let mut diff = changes.patch.clone();
                    if diff.chars().count() > 15_000 {
                        diff = diff.chars().take(15_000).collect::<String>()
                            + "\n… (o resto está no patch)";
                    }
                    ToolOutput::ok(format!(
                        "{head}\n\nO projecto NÃO mudou. Alterações do implementador:\n{}\n\nPatch: {}\nPara as manter, aplica-o na raiz do projecto com `git apply {}` (pede aprovação) e corre os testes; ou refá-las com edit. Revê-as antes.\n\n```diff\n{diff}\n```\n\n{summary}",
                        changes.stat,
                        path.display(),
                        path.display()
                    ))
                }
            };
        }
        match r {
            Ok(_) if !report.trim().is_empty() => ToolOutput::ok(format!(
                "{report}\n\n[sub-agente{}: {} mensagens, {} tokens de entrada, {} de saída]",
                light
                    .as_deref()
                    .map(|m| format!(" ({m})"))
                    .unwrap_or_default(),
                t.len(),
                usage.0,
                usage.1
            )),
            Ok(o) => ToolOutput::err(format!("o sub-agente terminou sem relatório ({o:?})")),
            Err(e) => ToolOutput::err(format!("o sub-agente falhou: {e}")),
        }
    }
}

pub const ASK_HUMAN: &str = "ask_human";

/// The text as the comparison sees it: lower case, letters and digits, single spaces (accents kept: «não» ≠ «nao»
/// matters little here, both sides go through the same).
fn words_of(s: &str) -> Vec<String> {
    s.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_string)
        .collect()
}

/// Does `question` only repeat the human's `request` — the same words, or nearly — instead of asking something?
/// Such a question leaves the human nothing to decide (a small model does it: it hands the request back). A real
/// question names something the request does not (the options, what is unclear).
pub fn echoes_request(question: &str, request: &str) -> bool {
    let (q, r) = (words_of(question), words_of(request));
    if q.is_empty() || r.is_empty() {
        return false;
    }
    if q == r {
        return true;
    }
    use std::collections::HashSet;
    let qs: HashSet<&String> = q.iter().collect();
    let rs: HashSet<&String> = r.iter().collect();
    let common = qs.intersection(&rs).count() as f64;
    // the words the question adds to the request: a real question names something new (the options, what is
    // unclear); «queres que …?» around the request adds two at most
    let new = qs.difference(&rs).count();
    new <= 2 && common >= 0.6 * rs.len() as f64
}

/// The question of an `ask_human` that asks only one (`""` when it asks several: that is never the request handed back).
pub fn only_question(input: &Value) -> &str {
    match input["questions"].as_array().map(Vec::as_slice) {
        Some([q]) => q["question"].as_str().unwrap_or_default(),
        Some(_) => "",
        None => input["question"].as_str().unwrap_or_default(),
    }
}

/// What the model is told when its `ask_human` repeats the request.
pub fn echo_refusal(request: &str) -> String {
    let r: String = request.trim().chars().take(160).collect();
    format!(
        "ask_human recusado: a pergunta só repete o pedido do humano («{r}»). O pedido já é a resposta: continua o \
         trabalho com as ferramentas. Pergunta só quando falta uma decisão concreta que é dele (uma escolha entre \
         opções, o âmbito, a prioridade), e diz quais são as opções."
    )
}

/// Toolset 6 (RF-G06): when the request is ambiguous or contradicts the architect's rules,
/// the agent asks instead of choosing. Read-only: it records the question; the policy then
/// refuses any change until the human answers in the next message.
///
/// Toolset 27: up to [`MAX_QUESTIONS`] questions at once, each with its choices (one or several may be picked) and what
/// each choice means — the person answers on a card, and can always write another answer.
pub struct AskHuman {
    pub question: Arc<Mutex<Option<String>>>,
    pub questions: Arc<Mutex<Option<Value>>>,
    pub v27: bool,
}

/// The most questions one `ask_human` carries (`/spec` asks all it needs in one call), and the most choices of a
/// question.
pub const MAX_QUESTIONS: usize = 12;
pub const MAX_CHOICES: usize = 12;

/// The questions of a toolset 27 call: the texts trimmed, the same choice once. `Err`: what the model must fix.
fn questions_of(input: &Value) -> Result<Vec<Value>, String> {
    let given = input["questions"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    if given.is_empty() || given.len() > MAX_QUESTIONS {
        return Err(format!("entre 1 e {MAX_QUESTIONS} perguntas"));
    }
    let text = |v: &Value| v.as_str().unwrap_or("").trim().to_string();
    given
        .iter()
        .map(|q| {
            let question = text(&q["question"]);
            if question.is_empty() {
                return Err("a pergunta está vazia".to_string());
            }
            let mut seen = std::collections::HashSet::new();
            let mut options = vec![];
            for o in q["options"].as_array().into_iter().flatten() {
                let label = text(&o["label"]);
                if label.is_empty() || !seen.insert(label.clone()) {
                    continue;
                }
                let mut v = json!({ "label": label });
                let description = text(&o["description"]);
                if !description.is_empty() {
                    v["description"] = json!(description);
                }
                options.push(v);
            }
            if options.len() > MAX_CHOICES {
                return Err(format!("no máximo {MAX_CHOICES} opções por pergunta"));
            }
            let mut v = json!({ "question": question, "options": options });
            let header = text(&q["header"]);
            if !header.is_empty() {
                v["header"] = json!(header);
            }
            if q["multi_select"].as_bool() == Some(true) {
                v["multi_select"] = json!(true);
            }
            Ok(v)
        })
        .collect()
}

/// The questions in words, one per line: «pergunta (a / b)».
fn questions_text(questions: &[Value]) -> String {
    questions
        .iter()
        .map(|q| {
            let labels: Vec<&str> = q["options"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|o| o["label"].as_str())
                .collect();
            let question = q["question"].as_str().unwrap_or_default();
            if labels.is_empty() {
                question.to_string()
            } else {
                format!("{question} ({})", labels.join(" / "))
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

impl Tool for AskHuman {
    fn name(&self) -> &str {
        ASK_HUMAN
    }
    fn description(&self) -> &str {
        if self.v27 {
            return "Quando o pedido é ambíguo, contradiz as regras do projecto/arquitecto, ou falta uma \
                    decisão que é do humano (âmbito, prioridade, abordagem), pergunta em vez de escolher. \
                    Faz todas as perguntas numa só chamada, só as que precisas (até 12). Dá a cada uma as opções concretas (2 a 4), com o \
                    que cada uma implica; se recomendas uma, põe-na em primeiro e di-lo na etiqueta. `multi_select` \
                    só quando várias opções podem valer ao mesmo tempo. Não metas uma opção «Outra»: o humano pode \
                    sempre escrever a sua resposta. Depois desta ferramenta não alteres mais nada: termina a \
                    resposta; o humano responde na próxima mensagem.";
        }
        "Quando o pedido é ambíguo, contradiz as regras do projecto/arquitecto, ou falta uma \
         decisão que é do humano (âmbito, prioridade, abordagem), pergunta em vez de escolher. \
         Depois desta ferramenta não alteres mais nada: termina a resposta; o humano responde \
         na próxima mensagem."
    }
    fn input_schema(&self) -> Value {
        if self.v27 {
            return json!({
                "type": "object",
                "properties": {
                    "questions": {
                        "type": "array",
                        "description": "as perguntas, no máximo 12",
                        "items": {
                            "type": "object",
                            "properties": {
                                "question": {"type": "string", "description": "a pergunta, curta e concreta"},
                                "header": {"type": "string", "description": "o tema em uma ou duas palavras (ex.: «Base de dados»)"},
                                "multi_select": {"type": "boolean", "description": "true se pode escolher várias opções"},
                                "options": {
                                    "type": "array",
                                    "description": "as opções, se as houver",
                                    "items": {
                                        "type": "object",
                                        "properties": {
                                            "label": {"type": "string", "description": "a opção, em poucas palavras"},
                                            "description": {"type": "string", "description": "o que implica escolhê-la"}
                                        },
                                        "required": ["label"],
                                        "additionalProperties": false
                                    }
                                }
                            },
                            "required": ["question"],
                            "additionalProperties": false
                        }
                    }
                },
                "required": ["questions"],
                "additionalProperties": false
            });
        }
        json!({
            "type": "object",
            "properties": {
                "question": {"type": "string", "description": "a pergunta, curta e concreta"},
                "options": {"type": "array", "items": {"type": "string"}, "description": "as opções, se as houver"}
            },
            "required": ["question"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        true
    }
    fn mutates_files(&self) -> bool {
        false
    }
    fn run(&self, input: &Value, _ctx: &ToolCtx) -> ToolOutput {
        const ASKED: &str =
            "Pergunta entregue ao humano. Pára aqui: termina a resposta sem mais ferramentas; \
             nada muda até ele responder.";
        if self.v27 {
            let questions = match questions_of(input) {
                Ok(q) => q,
                Err(e) => return ToolOutput::err(e),
            };
            *self.question.lock().unwrap() = Some(questions_text(&questions));
            *self.questions.lock().unwrap() = Some(Value::Array(questions));
            return ToolOutput::ok(ASKED);
        }
        let q = input["question"].as_str().unwrap_or("").trim().to_string();
        if q.is_empty() {
            return ToolOutput::err("a pergunta está vazia");
        }
        let opts: Vec<&str> = input["options"]
            .as_array()
            .map(|a| a.iter().filter_map(Value::as_str).collect())
            .unwrap_or_default();
        let text = if opts.is_empty() {
            q
        } else {
            format!("{q} ({})", opts.join(" / "))
        };
        *self.question.lock().unwrap() = Some(text);
        ToolOutput::ok(ASKED)
    }
}

/// Toolset 6 (RF-G02/B05): something outside the request is suggested, never done; the host
/// puts it in the Project inbox, where a human accepts or rejects it.
pub struct Suggest {
    pub suggestions: Arc<Mutex<Vec<(String, String)>>>,
}

impl Tool for Suggest {
    fn name(&self) -> &str {
        "suggest"
    }
    fn description(&self) -> &str {
        "Algo que reparaste fora do pedido (outra correcção, uma melhoria, uma issue nova): não \
         o faças nem o metas neste trabalho — sugere-o. Vai para a caixa de entrada do Project e \
         o humano decide."
    }
    fn input_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "a sugestão numa linha"},
                "why": {"type": "string", "description": "porquê, e onde (ficheiro e linhas)"}
            },
            "required": ["title"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        true
    }
    fn mutates_files(&self) -> bool {
        false
    }
    fn run(&self, input: &Value, _ctx: &ToolCtx) -> ToolOutput {
        let title = input["title"].as_str().unwrap_or("").trim().to_string();
        if title.is_empty() {
            return ToolOutput::err("a sugestão não tem título");
        }
        let why = input["why"].as_str().unwrap_or("").trim().to_string();
        self.suggestions.lock().unwrap().push((title, why));
        ToolOutput::ok("Sugestão registada na caixa de entrada do Project. Não a implementes.")
    }
}

/// Toolset 7 (RF-B06/G04): the end of an issue. Co-Dev answers every acceptance criterion
/// with met / not met and the proof (a test, a line, an output); the host keeps the table on
/// the issue and sends it to Review. After it the agent changes nothing more — in Auto too.
pub struct FinishIssue {
    pub criteria: Arc<Mutex<Vec<String>>>,
    pub finished: Arc<Mutex<Option<Value>>>,
    /// Toolset 10 (Board B): the project's Definition of Done, answered item by item like the
    /// criteria. `None`: an older session (its schema and description stay byte for byte).
    pub dod: Option<Arc<Mutex<Vec<String>>>>,
    /// S4b: what the host checks before the issue may end (the security analysis of the work): `Err` holds it
    /// with the reason, which goes back to the model; `Ok` lets it end, with a note for the model. Not part of
    /// the description nor of the schema (the prefix of a session does not change).
    pub gate: Arc<Mutex<Option<FinishGate>>>,
    /// Toolset 26: with no issue in this session, the error says how to get one (`ide project.next`), so the
    /// model does not call it again and again. Not part of the description nor of the schema.
    pub next_hint: bool,
}

/// S4b: the host's check before an issue ends ([`FinishIssue::gate`]).
pub type FinishGate = Arc<dyn Fn() -> Result<String, String> + Send + Sync>;

/// Why the answers to a list do not close it.
enum Unanswered {
    /// A wrong answer (an index that does not exist, no proof): the message.
    Bad(String),
    /// The items left unanswered (`2, 3`).
    Missing(String),
}

/// The rows of `given` (`[{index, met, evidence}]`) for `items`, each answered once with a proof;
/// `what` names them in the errors («critério», «item da DoD»).
fn answer_rows(
    given: &[Value],
    items: &[String],
    what: &str,
    key: &str,
) -> Result<Vec<Value>, Unanswered> {
    let mut rows: Vec<Option<Value>> = vec![None; items.len()];
    for g in given {
        let i = g["index"].as_u64().unwrap_or(0) as usize;
        if i == 0 || i > items.len() {
            return Err(Unanswered::Bad(format!(
                "{what} {i} não existe (há {})",
                items.len()
            )));
        }
        let evidence = g["evidence"].as_str().unwrap_or("").trim();
        if evidence.is_empty() {
            return Err(Unanswered::Bad(format!(
                "o {what} {i} precisa de uma prova"
            )));
        }
        rows[i - 1] = Some(json!({
            "index": i,
            key: items[i - 1],
            "met": g["met"].as_bool().unwrap_or(false),
            "evidence": evidence,
        }));
    }
    let missing: Vec<String> = rows
        .iter()
        .enumerate()
        .filter(|(_, r)| r.is_none())
        .map(|(i, _)| (i + 1).to_string())
        .collect();
    if !missing.is_empty() {
        return Err(Unanswered::Missing(missing.join(", ")));
    }
    Ok(rows.into_iter().flatten().collect())
}

impl Tool for FinishIssue {
    fn name(&self) -> &str {
        "finish_issue"
    }
    fn description(&self) -> &str {
        if self.dod.is_some() {
            return "No fim de uma issue, responde a cada critério de aceitação e a cada item da \
             Definition of Done (`dod`): cumprido ou não, com a prova (teste, ficheiro:linha, saída \
             de um comando). A issue passa a Review pelas regras do quadro (o Done é sempre do \
             humano) e não alteras mais nada a seguir.";
        }
        "No fim de uma issue, responde a cada critério de aceitação: cumprido ou não, com a \
         prova (teste, ficheiro:linha, saída de um comando). A issue passa a Review (o Done é \
         sempre do humano) e não alteras mais nada a seguir."
    }
    fn input_schema(&self) -> Value {
        if self.dod.is_some() {
            let rows = |n: &str| {
                json!({
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "index": {"type": "integer", "minimum": 1, "description": n},
                            "met": {"type": "boolean"},
                            "evidence": {"type": "string", "description": "a prova: teste, ficheiro:linha, saída"}
                        },
                        "required": ["index", "met", "evidence"],
                        "additionalProperties": false
                    }
                })
            };
            return json!({
                "type": "object",
                "properties": {
                    "criteria": rows("o número do critério (1, 2, …)"),
                    "dod": rows("o número do item da DoD (1, 2, …)"),
                    "summary": {"type": "string"}
                },
                "required": ["criteria"],
                "additionalProperties": false
            });
        }
        json!({
            "type": "object",
            "properties": {
                "criteria": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "index": {"type": "integer", "minimum": 1, "description": "o número do critério (1, 2, …)"},
                            "met": {"type": "boolean"},
                            "evidence": {"type": "string", "description": "a prova: teste, ficheiro:linha, saída"}
                        },
                        "required": ["index", "met", "evidence"],
                        "additionalProperties": false
                    }
                },
                "summary": {"type": "string"}
            },
            "required": ["criteria"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        true
    }
    fn mutates_files(&self) -> bool {
        false
    }
    fn run(&self, input: &Value, _ctx: &ToolCtx) -> ToolOutput {
        // already answered in this turn: once is enough (a small model calls it again and again)
        if self.finished.lock().unwrap().is_some() {
            return ToolOutput::err(
                "as respostas desta issue já estão registadas: não chames finish_issue outra vez; acaba o turno com \
                 uma resposta escrita à pessoa (o que fizeste)",
            );
        }
        let criteria = self.criteria.lock().unwrap().clone();
        if criteria.is_empty() {
            let mut why =
                String::from("este pedido não é uma issue com critérios: não há nada para fechar");
            if self.next_hint {
                why.push_str(
                    ". Se estás a trabalhar numa issue do Project, chama primeiro a `ide` com project.next: retoma \
                     a issue Em curso (com o sim da pessoa) e dá-te os critérios. Não chames finish_issue antes disso.",
                );
            }
            return ToolOutput::err(why);
        }
        // S4b: the host's check first — held, nothing is recorded and the issue does not move
        let gate = self.gate.lock().unwrap().clone();
        let note = match gate.map(|g| g()) {
            Some(Err(why)) => return ToolOutput::err(why),
            Some(Ok(note)) => note,
            None => String::new(),
        };
        let mut out = self.answer(input, &criteria);
        if !out.is_error && !note.trim().is_empty() {
            out.content.push_str("\n\n");
            out.content.push_str(note.trim());
        }
        out
    }
}

impl FinishIssue {
    /// The answers to the criteria (and, from toolset 10, to the DoD), recorded when complete.
    fn answer(&self, input: &Value, criteria: &[String]) -> ToolOutput {
        let criteria = criteria.to_vec();
        if let Some(dod) = &self.dod {
            return self.run_v10(input, &criteria, &dod.lock().unwrap().clone());
        }
        let given = input["criteria"].as_array().cloned().unwrap_or_default();
        let mut rows: Vec<Option<Value>> = vec![None; criteria.len()];
        for g in &given {
            let i = g["index"].as_u64().unwrap_or(0) as usize;
            if i == 0 || i > criteria.len() {
                return ToolOutput::err(format!("critério {i} não existe (há {})", criteria.len()));
            }
            let evidence = g["evidence"].as_str().unwrap_or("").trim();
            if evidence.is_empty() {
                return ToolOutput::err(format!("o critério {i} precisa de uma prova"));
            }
            rows[i - 1] = Some(json!({
                "index": i,
                "criterion": criteria[i - 1],
                "met": g["met"].as_bool().unwrap_or(false),
                "evidence": evidence,
            }));
        }
        let missing: Vec<String> = rows
            .iter()
            .enumerate()
            .filter(|(_, r)| r.is_none())
            .map(|(i, _)| (i + 1).to_string())
            .collect();
        if !missing.is_empty() {
            return ToolOutput::err(format!(
                "responde a todos os critérios: faltam {}",
                missing.join(", ")
            ));
        }
        let table: Vec<Value> = rows.into_iter().flatten().collect();
        let met = table.iter().filter(|r| r["met"] == true).count();
        *self.finished.lock().unwrap() = Some(json!({
            "criteria": table,
            "summary": input["summary"].as_str().unwrap_or(""),
        }));
        ToolOutput::ok(format!(
            "Registado: {met}/{} critérios cumpridos. A issue passa a Review e o Done é do humano. \
             Termina aqui, sem mais alterações.",
            criteria.len()
        ))
    }
}

impl FinishIssue {
    /// Toolset 10: the criteria and the DoD items, each answered with a proof.
    fn run_v10(&self, input: &Value, criteria: &[String], dod: &[String]) -> ToolOutput {
        let given = |k: &str| input[k].as_array().cloned().unwrap_or_default();
        let crit = match answer_rows(&given("criteria"), criteria, "critério", "criterion") {
            Ok(r) => r,
            Err(Unanswered::Bad(e)) => return ToolOutput::err(e),
            Err(Unanswered::Missing(e)) => {
                return ToolOutput::err(format!("responde a todos os critérios: faltam {e}"))
            }
        };
        // a project without a Definition of Done: answering one is no reason to fail the criteria (small models do)
        if dod.is_empty() && !given("dod").is_empty() {
            return ToolOutput::err(
                "este projecto não tem Definition of Done: chama finish_issue outra vez só com `criteria`, sem `dod`",
            );
        }
        let items = match answer_rows(&given("dod"), dod, "item da DoD", "item") {
            Ok(r) => r,
            Err(Unanswered::Bad(e)) => return ToolOutput::err(e),
            Err(Unanswered::Missing(e)) => {
                return ToolOutput::err(format!(
                    "responde a todos os itens da Definition of Done (`dod`): faltam {e}"
                ))
            }
        };
        let met = |rows: &[Value]| rows.iter().filter(|r| r["met"] == true).count();
        let (cm, dm) = (met(&crit), met(&items));
        *self.finished.lock().unwrap() = Some(json!({
            "criteria": crit,
            "dod": items,
            "summary": input["summary"].as_str().unwrap_or(""),
        }));
        let dod_line = if dod.is_empty() {
            String::new()
        } else {
            format!(", {dm}/{} itens da DoD", dod.len())
        };
        ToolOutput::ok(format!(
            "Registado: {cm}/{} critérios cumpridos{dod_line}. A issue passa a Review se as regras do \
             quadro o deixarem (WIP, test-first); o Done é do humano. Termina aqui, sem mais alterações.",
            criteria.len()
        ))
    }
}

#[cfg(test)]
mod finish_v10_tests {
    use super::*;

    fn tool(dod: &[&str]) -> FinishIssue {
        FinishIssue {
            criteria: Arc::new(Mutex::new(vec!["a".into(), "b".into()])),
            finished: Arc::new(Mutex::new(None)),
            gate: Default::default(),
            next_hint: true,
            dod: Some(Arc::new(Mutex::new(
                dod.iter().map(|s| s.to_string()).collect(),
            ))),
        }
    }

    fn ctx() -> ToolCtx {
        ToolCtx {
            root: PathBuf::from("/tmp"),
            cancel: Arc::new(AtomicBool::new(false)),
        }
    }

    fn row(i: u64, met: bool) -> Value {
        json!({"index": i, "met": met, "evidence": format!("proof {i}")})
    }

    #[test]
    fn a_dod_the_project_has_not_and_a_second_answer_say_what_to_do() {
        // no Definition of Done in this project: the model is told to leave `dod` out, not «item 1 não existe (há 0)»
        let t = tool(&[]);
        let out = t.run(
            &json!({"criteria": [row(1, true), row(2, true)], "dod": [row(1, true)]}),
            &ctx(),
        );
        assert!(
            out.is_error
                && out.content.contains("não tem Definition of Done")
                && out.content.contains("sem `dod`"),
            "{}",
            out.content
        );
        assert!(t.finished.lock().unwrap().is_none());
        let out = t.run(&json!({"criteria": [row(1, true), row(2, true)]}), &ctx());
        assert!(!out.is_error, "{}", out.content);
        // answered once: a second call changes nothing and says to end the turn
        let before = t.finished.lock().unwrap().clone();
        let out = t.run(&json!({"criteria": [row(1, false), row(2, false)]}), &ctx());
        assert!(
            out.is_error
                && out.content.contains("já estão registadas")
                && out.content.contains("acaba o turno"),
            "{}",
            out.content
        );
        assert_eq!(*t.finished.lock().unwrap(), before);
    }

    #[test]
    fn toolset_10_answers_the_dod_items_too() {
        let t = tool(&["Docs updated", "Reviewed"]);
        assert!(t.input_schema()["properties"]["dod"].is_object());
        assert!(t.description().contains("Definition of Done"));
        // every DoD item must be answered
        let out = t.run(
            &json!({"criteria": [row(1, true), row(2, true)], "dod": [row(1, true)]}),
            &ctx(),
        );
        assert!(
            out.is_error && out.content.contains("Definition of Done (`dod`): faltam 2"),
            "{}",
            out.content
        );
        let out = t.run(
            &json!({"criteria": [row(1, true), row(2, true)], "dod": [row(3, true)]}),
            &ctx(),
        );
        assert!(
            out.is_error && out.content.contains("item da DoD 3 não existe"),
            "{}",
            out.content
        );
        let out = t.run(
            &json!({"criteria": [row(1, true)], "dod": [row(1, true), row(2, true)]}),
            &ctx(),
        );
        assert!(
            out.is_error && out.content.contains("critérios: faltam 2"),
            "{}",
            out.content
        );
        assert!(t.finished.lock().unwrap().is_none());
        let out = t.run(
            &json!({"criteria": [row(1, true), row(2, false)], "dod": [row(2, false), row(1, true)], "summary": "s"}),
            &ctx(),
        );
        assert!(!out.is_error, "{}", out.content);
        assert!(
            out.content
                .contains("1/2 critérios cumpridos, 1/2 itens da DoD"),
            "{}",
            out.content
        );
        let f = t.finished.lock().unwrap().clone().unwrap();
        assert_eq!(
            f["dod"][0],
            json!({"index": 1, "item": "Docs updated", "met": true, "evidence": "proof 1"})
        );
        assert_eq!(f["criteria"][1]["criterion"], "b");
        // a project without a DoD: only the criteria
        let t = tool(&[]);
        let out = t.run(&json!({"criteria": [row(1, true), row(2, true)]}), &ctx());
        assert!(
            !out.is_error && !out.content.contains("DoD"),
            "{}",
            out.content
        );
        assert_eq!(
            t.finished.lock().unwrap().clone().unwrap()["dod"],
            json!([])
        );
    }

    /// S4b: the host's gate holds the end of the issue (nothing recorded) and its note reaches the model.
    #[test]
    fn the_hosts_gate_holds_the_end_of_an_issue() {
        let t = tool(&[]);
        *t.gate.lock().unwrap() = Some(Arc::new(|| {
            Err("retido: A05 app/db.py:2 py-sql".to_string())
        }));
        let out = t.run(&json!({"criteria": [row(1, true), row(2, true)]}), &ctx());
        assert!(
            out.is_error && out.content.contains("py-sql"),
            "{}",
            out.content
        );
        assert!(t.finished.lock().unwrap().is_none());
        *t.gate.lock().unwrap() = Some(Arc::new(|| Ok("atenção: 1 achado médio".to_string())));
        let out = t.run(&json!({"criteria": [row(1, true), row(2, true)]}), &ctx());
        assert!(
            !out.is_error && out.content.ends_with("atenção: 1 achado médio"),
            "{}",
            out.content
        );
        assert!(t.finished.lock().unwrap().is_some());
    }

    #[test]
    fn without_an_issue_toolset_26_says_to_call_project_next_first() {
        let t = FinishIssue {
            criteria: Arc::new(Mutex::new(vec![])),
            ..tool(&[])
        };
        let out = t.run(&json!({"criteria": [row(1, true)]}), &ctx());
        assert!(
            out.is_error
                && out.content.contains("project.next")
                && out.content.contains("Não chames finish_issue"),
            "{}",
            out.content
        );
        // an older session keeps its answer as it was
        let old = FinishIssue {
            criteria: Arc::new(Mutex::new(vec![])),
            next_hint: false,
            ..tool(&[])
        };
        let out = old.run(&json!({"criteria": [row(1, true)]}), &ctx());
        assert_eq!(
            out.content,
            "este pedido não é uma issue com critérios: não há nada para fechar"
        );
    }

    #[test]
    fn an_older_session_keeps_its_schema_and_description() {
        let old = FinishIssue {
            dod: None,
            ..tool(&["x"])
        };
        assert!(old.input_schema()["properties"].get("dod").is_none());
        assert!(!old.description().contains("Definition of Done"));
    }
}

#[cfg(test)]
mod plan_order_tests {
    use super::*;

    /// RF-S08 (F3.3): once the plan is approved, the agent is told to follow its steps in order,
    /// one file at a time (the chat marks a block ahead of the plan or outside it).
    #[test]
    fn the_approved_plan_is_followed_in_the_order_of_its_steps() {
        let ctx = ToolCtx {
            root: PathBuf::from("/tmp"),
            cancel: Arc::new(AtomicBool::new(false)),
        };
        let approved = ExitPlan {
            plan_mode: Arc::new(AtomicBool::new(false)),
            steps: true,
            approved: Some(Arc::new(AtomicBool::new(false))),
            plan: Default::default(),
            todos: Default::default(),
        };
        let out = approved.run(&json!({"plan": "x"}), &ctx);
        assert!(
            !out.is_error && out.content.contains("pela ordem dos passos"),
            "{}",
            out.content
        );
        let plan_mode = ExitPlan {
            plan_mode: Arc::new(AtomicBool::new(true)),
            steps: true,
            approved: None,
            plan: Default::default(),
            todos: Default::default(),
        };
        let out = plan_mode.run(&json!({"plan": "x"}), &ctx);
        assert!(
            !out.is_error && out.content.contains("pela ordem dos passos"),
            "{}",
            out.content
        );
    }
}

#[cfg(test)]
mod state_tests {
    use super::*;

    fn turn(id: &str, name: &str, input: Value, is_error: bool) -> [Message; 2] {
        [
            Message::assistant(vec![
                json!({"type": "tool_use", "id": id, "name": name, "input": input}),
            ]),
            Message::tool_results(&[crate::types::ToolResult {
                tool_use_id: id.into(),
                content: "x".into(),
                is_error,
                images: vec![],
            }]),
        ]
    }
    fn plan(id: &str, path: &str, refused: bool) -> [Message; 2] {
        let steps = json!([{"text": "s", "files": [{"path": path}, {"path": path}]}]);
        turn(
            id,
            "exit_plan",
            json!({"plan": format!("mudar {path}"), "steps": steps}),
            refused,
        )
    }
    fn tasks(id: &str, status: &str) -> [Message; 2] {
        let todos = json!([{"content": "um", "status": "completed"}, {"content": "dois", "status": status}]);
        turn(id, "todo_write", json!({ "todos": todos }), false)
    }
    fn said(t: &str) -> [Message; 2] {
        [
            Message::assistant(vec![json!({"type": "text", "text": t})]),
            Message::user_text("e agora?"),
        ]
    }

    /// What a resumed session gets back is what the live one would have.
    #[test]
    fn the_tasks_and_the_plan_come_back_from_the_conversation() {
        let mut m = vec![Message::user_text("faz")];
        m.extend(plan("1", "a.rs", false));
        m.extend(plan("2", "b.rs", true)); // the person refused this one
        m.extend(tasks("3", "in_progress"));
        m.extend(said("vou a meio"));
        let (todos, p) = state_of(&m);
        assert_eq!(todos.len(), 2);
        assert_eq!(p.as_ref().unwrap().files, ["a.rs"]);
        let r = reminder(p.as_ref(), &todos).unwrap();
        for part in [
            "mudar a.rs",
            "Ficheiros do plano: a.rs",
            "[x] um",
            "[~] dois",
        ] {
            assert!(r.contains(part), "{r}");
        }
        // everything done and a new request: the plan closed, and there is nothing to remind of
        m.extend(tasks("4", "completed"));
        assert!(state_of(&m).1.is_some());
        m.extend(said("feito"));
        let (todos, p) = state_of(&m);
        assert_eq!((p.as_ref(), reminder(p.as_ref(), &todos)), (None, None));
        // a new plan starts a new list; finishing the issue closes it
        m.extend(plan("5", "c.rs", false));
        assert_eq!(state_of(&m).0, vec![]);
        m.extend(turn("6", "finish_issue", json!({}), false));
        assert_eq!(state_of(&m).1, None);
    }
}
