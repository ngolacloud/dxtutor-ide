# Segundo levantamento do harness do Co-Dev — o código escrito no editor e a paridade com o Claude Desktop

Data: 2026-12-13. Base: `develop` em `7c582013` (depois do #220). Continua o `AUDIT-harness.md` (2026-11-27), cujo
plano H0–H6 está todo fundido (#74–#93) e medido (33/33, PR #104).

O objectivo do dono, dito assim: **«garantir que os agentes de IA, quando estão a escrever código, escrevem
directamente no editor, para o Dev acompanhar ao vivo o que o agente está a escrever, e que o harness do dxtutor está
ao nível do harness do Claude Desktop»** — e, no fim do plano, ao mesmo nível ou acima.

Método: leitura do código com `ficheiro:linha` (o loop do agente, o anfitrião, as ferramentas, o MCP, os hooks, a UI
do Co-Dev). A comparação com o Claude Code/Desktop é a das capacidades que a sessão que fez este levantamento usava.

---

## 1. O que já está bem

- **O código muda pelo editor, bloco a bloco** (`RF-CODEV-STREAM.md`, I1–I8): o `edit`/`edit_lines`/`write` chegam
  em streaming como blocos só nas linhas que mudam; o disco só muda com o bloco aceite (ou provisório no Auto, com
  validação e rollback); o `write` não reescreve um ficheiro que existe sem o humano; o que um `bash` escreve é
  reposto e proposto como blocos (`agent.rs`, `bash_review.rs`); a aplicação do patch de um sub-agente implementador
  passa por aí (`git apply` pelo `bash`). Explain, Code review e o «completar exercício» usam a mesma revisão.
- **Engenharia, não vibe coding:** especificação (`docs/spec`, `spec::check`, rastreio), porta guiada (só se muda
  código de produção com uma issue ou um requisito), `/spec`, `/reverse`, Project com método (DoR/DoD, teste
  primeiro verificado), o «Process» de cada issue, a porta de integração (verificações no commit actual + revisor
  com evidência + aprovação funcional humana), segurança OWASP (SAST/SCA, `finish_issue` retido por um alto) e
  autonomia que nunca salta a porta. **Nisto o dxtutor está à frente do Claude Desktop**, que não tem nenhuma destas
  portas.
- **Segurança:** sandbox bwrap com a rede desligada e lista de domínios, redacção de segredos e pseudonimização antes
  de cada pedido, secret scan antes de cada commit, integridade das skills/hooks/MCP, descrições MCP fixadas, pastas
  concedidas, auditoria.
- **Harness:** plano aprovado, tarefas, sub-agentes (um que escreve numa worktree), Multi Co-Dev com worktrees e
  reservas, compactação em todos os fornecedores, imagens, MCP stdio e HTTP com OAuth, hooks `pre_tool` que decidem,
  headless, revisão de PR no CI, agentes agendados, a ferramenta `ide` com as skills de Platform/SRE, `/debug`,
  `/pricing`.

## 2. Onde o código ainda chega ao disco sem passar pelo editor

| # | Caminho | Hoje | Prova | Fase |
|---|---|---|---|---|
| F1 | Ferramentas MCP | um servidor stdio corre na pasta do projecto e escreve sem revisão | `mcp.rs:808-823`, `417-418` | **W1** |
| F2 | Hooks `post_tool`/`stop` (p.ex. `prettier --write`) | escrevem depois do bloco aceite, sem revisão | `agent.rs` (pós-ferramenta), `hooks.rs:6` | **W1** |
| F3 | `run_tests`/`lint` | um `lint --fix`, um snapshot reescrito: o `bash_review` só olhava para o nome `bash` | `agent.rs:1082`, `exec.rs:331-396` | **W1** |
| F4 | O chat antigo (`liveChat`, `write_file` do ficheiro inteiro) | no Auto escreve o ficheiro inteiro; é a alternativa no browser e em modelos sem ferramentas | `tool-executor.ts:74`, `codev/index.ts:499-511` | W2 |
| F5 | Agentes externos (Claude Code, Codex, Gemini CLI) em modo «pasta» | escrevem no disco do projecto; o Dev não os vê a escrever | `features/agents/index.ts:81-96`; não há ACP | W4 |
| F6 | Ficheiro novo do `write` | não aparece ao vivo: só uma pré-visualização tirada ao abrir | `hunk-review.ts:92-93`, `244-245` | W3 |
| F7 | A validação do Auto (`hunks::run_checks`) | corre os testes/lint do projecto **fora da sandbox** e o que escrevem fica | `hunks.rs:934`, `codev_agent.rs` (5 chamadas) | **W1** |

Também: o `why` do `hunk_review` vai sempre vazio (`codev_agent.rs:1655-1661`) — o Dev vê o quê, não o porquê de
cada bloco; e uma sessão numa worktree só se segue em modo só de leitura (`codev/index.ts:359-374`). Ambos na W3.

## 3. O harness face ao Claude Desktop

| Capacidade | Claude Code/Desktop | dxtutor | Prova |
|---|---|---|---|
| Mensagem a meio do turno | entra no turno em curso | fica em fila até o turno acabar | `composer.ts:457-461`, `agent.rs:694-708` |
| Pesquisa na web | sim | só `web_fetch` | `tools/web.rs:87` |
| Eventos de hook | antes/depois da ferramenta, Stop, SubagentStop, PreCompact, Notification, SessionEnd, prompt | `pre_tool`, `post_tool`, `stop`, `session_start`, `prompt_submit` | `hooks.rs:50-62` |
| MCP | ferramentas, recursos, prompts, elicitação | só ferramentas (o resto: -32601) | `mcp.rs:499-508`, `641-705` |
| Sub-agentes definidos pelo projecto | `.claude/agents/*.md` | 5 papéis fixos, sem aninhar | `flow.rs:236-302` |
| Skills e memória do utilizador | `~/.claude/skills`, `CLAUDE.md` global, memória automática | só as do projecto e as embutidas; memória só em `.dxtutor/memory`, sem ferramenta | `extensions.rs:500-554`, `context.rs:273-294` |
| Ferramentas carregadas a pedido | sim | todas as definições em cada pedido | `agent.rs:518` |
| Contexto de 1M | sim | não pede | `anthropic/mod.rs:199-208` |
| O agente vê a app a correr (browser, capturas) | sim | só o humano captura (modo de design da pré-visualização) | nenhuma ferramenta |
| Plugins, marketplace, workflows multi-agente | sim | não | — |
| Avaliação | benchmarks públicos | 33 tarefas, saturada (33/33); nada difícil; nunca as mesmas tarefas no Claude Code | `evals/README.md:51-73` |

## 4. Plano (uma fase por PR na `develop`)

| Fase | O quê | Aceite quando |
|---|---|---|
| **W1** Nenhuma escrita fora do editor | F1, F2, F3 e F7: o que uma ferramenta que corre um processo (`bash`, `run_tests`, `lint`, MCP — `Tool::writes_by_process`) ou um hook `post_tool`/`stop` escreve volta como blocos, com quem escreveu na revisão; a validação do Auto corre na sandbox da sessão e repõe o que os testes escreveram | um teste por caminho: o ficheiro reposto, a pergunta ao humano, só o aceite fica |
| W2 Tirar o chat antigo | F4: no browser e em modelos sem ferramentas, só explicação | nenhum caminho escreve um ficheiro inteiro |
| W3 Ao vivo de ponta a ponta | F6, o `why` de cada bloco, rever os blocos de uma worktree no editor | o ficheiro novo aparece enquanto é escrito; cada bloco diz porquê |
| W4 ACP para os agentes externos | F5: o dxtutor é o cliente ACP do Claude Code, Gemini CLI e Codex; cada escrita é um bloco | um agente externo numa pasta não escreve sem o editor |
| H7 Paridade | mensagens a meio do turno, pesquisa na web, os hooks em falta, MCP com recursos/prompts/elicitação, `.dxtutor/agents/*.md`, skills e memória do utilizador, captura da pré-visualização como ferramenta, ferramentas a pedido | cada linha da §3 com testes |
| H8 Medir a sério | tarefas difíceis (vários ficheiros, ambiguidade) e as mesmas no Claude Code | relatório comparado (gasta crédito: só com o OK do dono) |

W1–W3 são só código (nenhuma corrida paga).

## 5. Decisão do dono (2026-12-13)

Aceitou o levantamento: começa pela W1, e no fim do plano o harness tem de estar ao nível do Claude Desktop ou acima.

## 6. Estado

- **W1** (este PR): `Tool::writes_by_process` (bash, `run_tests`/`lint`, MCP), `bash_review::Writer`, os hooks
  `post_tool` corridos logo a seguir à chamada (o que escrevem é revisto como `<id>~h<n>`) e o `stop` no fim do turno
  (`stop-<n>~h<n>`, aviso ao humano), `via_kind` na revisão do anfitrião (`via_label`), e a validação do Auto na sandbox
  da sessão com `Check.restored`. Fica de fora: o servidor MCP remoto (escreve noutra máquina) e o Co-Dev sem blocos
  (CLI/TUI, headless — não há editor).

### Depois da noite de 2026-12-13→14 (um PR por fase, nenhum fundido; o dono valida)

| Item | PR | Prova (testes) | Nunca provado contra o serviço real |
|---|---|---|---|
| F1–F3, F7 (W1) | #260 | `bash_review`, `run_checks`, `hunks_loop` | — |
| F4 — o chat antigo só explica (W2) | #262 | `codev.live-chat`, `codev.tool-executor` | — |
| F6, o `why`, os blocos de uma worktree no editor (W3) | #264 | `hunks_loop`, `codev.hunk-review`, `codev.worktrees` | — |
| F5 — agentes externos pelo ACP (W4) | #266 | `acp_client` (um agente ACP falso), `agents.acp` | um Claude Code/Gemini CLI/Codex a sério por ACP |
| Mensagem a meio do turno | #267 | `agent_loop` | — |
| Hooks `subagent_stop`, `pre_compact`, `notification`, `session_end` | #268 | `hooks::`, `agent_loop` | — |
| Skills, comandos, instruções e memória da pessoa | #269 | `extensions::`, `context::` (as instruções da pessoa) | — |
| `.dxtutor/agents/*.md` no `task` e a ferramenta `memory` (conjunto 24) | #270 | `flow`, `tools::memory` | — |
| MCP: prompts e recursos | #271 | `mcp::catalog` (servidor falso) | um servidor MCP de terceiros |
| MCP: elicitação | #275 | `mcp::elicit`, `codev_elicit` | um servidor MCP de terceiros |
| Pesquisa na web (servidor da Anthropic) | #272 | `anthropic::`, `agent_loop`, `redact` | a API da Anthropic |
| Ferramentas carregadas a pedido (tool search) | #273 | `anthropic::`, `agent_loop`, `redact` | a API da Anthropic |
| Contexto de 1M | #276 | `which_claude_models_read_a_million_tokens`, `codev.composer`, e2e `harness` | a API da Anthropic |
| O agente vê a pré-visualização (`preview`) | #274 | `preview_tool`, passo `previewAgent` do auto-teste (Xvfb) | — |
| Plugins no formato do Claude Code (marketplace) | #278 (sobre #270) | `plugins::`, `codev_plugins`, `codev.plugins`; lido o `anthropics/claude-plugins-official` (200 entradas) | buscar um plugin na app |
| Workflows multi-agente com guião | — | — (vários `task` numa resposta já correm em paralelo) | — |
| Tarefas difíceis e as mesmas no Claude Code (H8a) | #277 | `codev-eval verify` (5 novas, 0 incoerentes) | nenhuma corrida com modelo (gasta crédito: espera o OK) |

Os PRs juntos, com os conflitos resolvidos e as contagens de comandos (404), estão no ramo `integ/harness-2`:
`ui:build`, `ui:test` (192 ficheiros, 2038 testes), `arch:check`, `cargo fmt`, `cargo test --workspace` (sem falhas).
