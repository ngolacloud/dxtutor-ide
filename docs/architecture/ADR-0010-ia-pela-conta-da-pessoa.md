# ADR-0010 — A IA pela conta da pessoa (ACP como motor do Co-Dev) e a validação ao vivo do Co-Dev

- **Estado:** aceite (2026-12-16); em curso desde 2026-12-17 (A1, A2, A2b, A2c, A3 e A4 feitas; A0, A5 e A6 do dono)
- **Data:** 2026-12-16
- **Decisor:** responsável do projecto
- **Relacionado:** ADR-0003 (o harness v2; a validação ao vivo das F4–F8 passou para aqui), `docs/v2/AUDIT-harness-2.md`
  (W4, as validações com serviços reais), `crates/tutor-agent/src/acp.rs`, `src-tauri/src/acp_host.rs`,
  `src-tauri/src/agents.rs`

## Contexto

O Co-Dev fala com os modelos por chave de API (Anthropic, OpenAI, Gemini), pelo Ollama local ou pelo gateway da
organização. Quem tem uma assinatura do Claude Code ou usa o Gemini CLI com a sua conta não tem uma conta de API, e
pediu (2026-12-16) para usar essa conta no dxtutor.

O dxtutor já corre esses programas (W4): o cliente ACP (`tutor_agent::acp`) arranca o programa do catálogo
(`claude-agent-acp`, `gemini --acp`, `codex-acp`, `opencode acp`) e as escritas dele passam pela revisão de hunks do
editor. Mas é um separador à parte, não o painel do Co-Dev, e falta-lhe: a entrada na conta (o `initialize` não lê os
`authMethods` nem trata o `auth_required`), a capacidade `terminal` (anuncia `"terminal": false`, por isso os comandos
do agente correm na shell dele, fora da sandbox e da política) e as ferramentas do dxtutor (o `session/new` manda
`"mcpServers": []`).

**As regras dos fabricantes** (lidas a 2026-12-16 nas páginas oficiais da Anthropic): é permitido que a pessoa entre
com a sua assinatura no binário do Claude Code **tal como é publicado**; não é permitido que um terceiro ofereça a
entrada na conta do Claude.ai dentro da sua aplicação, encaminhe pedidos pelas credenciais de um plano em nome da
pessoa, nem recolha, guarde ou intermedeie as credenciais ou os tokens de sessão — a entrada tem de acabar no fluxo da
própria Anthropic. Os produtos feitos com o Agent SDK não podem oferecer a entrada do Claude.ai nem os limites do plano
sem aprovação prévia. Uma notícia de 2026-05-13 fala de um crédito mensal do Agent SDK nos planos: não está nas páginas
oficiais lidas, por isso não conta até se confirmar na página de suporte da Anthropic. As regras do Gemini CLI (Google)
e do Codex CLI (OpenAI) ainda não foram lidas.

## Decisão

1. **O motor do painel do Co-Dev pode ser um agente ACP com a conta da pessoa** — «Claude Code (a tua conta)», «Gemini
   CLI (a tua conta)» — ao lado dos fornecedores por chave. A conversa, a revisão de hunks, as aprovações, a auditoria, a
   faixa de sessões e a caixa «Precisa de ti» são as mesmas.
2. **O dxtutor nunca entra na conta por ninguém.** Não lê, não guarda, não passa e não mostra tokens de outro programa.
   Quando o agente diz que precisa de entrar, o dxtutor abre o próprio programa do fabricante num terminal do dxtutor (o
   comando vem do catálogo, nunca da UI) e a pessoa entra lá, no fluxo do fabricante. Os programas correm tal como são
   publicados: o dxtutor não os modifica, não os empacota e não os pré-instala.
3. **Antes de uma versão com isto ligado, os termos confirmam-se por escrito** (fatia A0, do dono): o artigo de suporte
   da Anthropic sobre o Agent SDK com um plano, as regras do Gemini CLI e as do Codex CLI. Até lá a escolha existe só
   com o interruptor «experimental» e diz à pessoa que corre o programa do fabricante com a conta dela.
4. **O que o agente faz passa pelo dxtutor sempre que o protocolo o permite:** os ficheiros pelo editor (já feito), os
   comandos pela capacidade `terminal` do cliente (na sandbox e com a política da sessão), as ferramentas do dxtutor
   (`ide`, `spec`, `preview`, só leitura primeiro) por um servidor MCP local passado no `session/new`. O que um agente
   faz pelos próprios meios (a shell dele, editar sem perguntar) diz-se, como hoje no W4.

## Âmbito

Dentro: a escolha do motor no compositor, a entrada pela conta no programa do fabricante, a capacidade `terminal`, as
ferramentas do dxtutor por MCP, a quota quando o agente a disser, e a validação ao vivo do Co-Dev que estava no
ADR-0003 (F4–F8) e no AUDIT-harness-2 (serviços reais, Gemini/Codex ACP, e2e com modelo real).
Fora: ler o uso do plano a partir dos ficheiros de outro programa (decisão de 2026-12-05), o Aider (não fala ACP),
oferecer a entrada da conta a partir de uma página do dxtutor.

## Fatias

| Id | O quê | Testes | App real | e2e | Ao vivo | Estado |
|---|---|---|---|---|---|---|
| A0 | Os termos: Anthropic (artigo de suporte do Agent SDK com um plano), Google (Gemini CLI), OpenAI (Codex CLI); a conclusão e as ligações escritas aqui | não se aplica | não se aplica | não se aplica | **dono**: ler e decidir | por fazer |
| A1 | Entrar na conta: o `initialize` lê os `authMethods`; um `auth_required` (ou um erro de autenticação) vira «precisas de entrar no <programa>» e o botão abre o comando de entrada do catálogo num terminal do dxtutor; depois, «Tentar outra vez» volta a abrir a sessão | agente ACP falso que pede autenticação (`acp_host`), `tests/agents.acp.test.ts` | passo `acpAuth` com o agente falso | não se aplica | A6 | feita (#326, 2026-12-17) |
| A2 | O motor no painel: o compositor oferece os agentes ACP instalados; a conversa usa o presenter, a revisão de hunks e as aprovações do Co-Dev; a sessão aparece na faixa, nas «Sessions» e na caixa «Precisa de ti»; o custo diz «na tua conta». Feito com o interruptor «Agentes da tua conta (experimental)» das Definições (decisão 3) e a secção «A tua conta» no menu do modelo; `routedGateway` dá as conversas simples ao agente escolhido (as sessões com ferramentas do dxtutor — `/backlog`, `/project`, `/debug`, `/pricing`, issue, worktree, arquitectura, `/retomar` — ficam no agente v2); o arranque é o do separador (o comando do catálogo no diálogo, auditado antes e com o resultado); uma permissão responde-se com a opção de uma vez, nunca «sempre» | `tests/codev.acp-engine.test.ts`, `tests/codev.composer.test.ts` (a secção só quando o anfitrião a dá); o `acp_host` não mudou | passo `acpEngine` com o agente falso (o `gemini.py` do `selftest.sh` responde ao `session/prompt`: texto, uma permissão, uma escrita) | `e2e/codev-acp-engine.e2e.ts` (menu → aprovar → «Permitir» → aceitar o bloco) | A6 | feita (#400, 2026-12-21) (ui:test 2176/2176, zero diff de golden; passos `acpEngine`, `acpAuth`, `codevAuto`, `codevBeside` PASS; e2e 2/2) |
| A2b | A auditoria das decisões sobre os blocos de um agente ACP (a linha que a A6.1 pede: aceites e rejeitados, com o agente, e quem decidiu), no `acp_host` (`acp_audit.rs`): a linha escreve-se ANTES de o ficheiro mudar e, se não se puder escrever, a alteração é recusada e o agente sabe porquê; vale para o separador e para o Co-Dev. A resposta a uma permissão simples é a A2c | `cargo test -p dxtutor-ide --lib acp_` (a linha com o agente e sem segredos; aceite, recusado, parado; sem auditoria nada muda) | passo `acpEngine` (`hunks.review` do `hello.txt` na auditoria) | não se aplica (não muda a UI) | A6.1 | feita (#401, 2026-12-21; acp_ 8/8; ui:test 2176/2176, zero diff de golden; passos `acpEngine` e `acpAuth` PASS) |
| A2c | A resposta a uma permissão simples de um agente ACP (correr um comando, ir buscar uma página) na mesma auditoria: `acp`/`permission` com o que foi pedido, a opção escolhida e quem respondeu; escreve-se ANTES de a resposta chegar ao agente e, se não se puder escrever, um «sim» passa a recusa e a pessoa é avisada | `cargo test -p dxtutor-ide --lib acp_` (a linha, sem segredos mesmo num comando cortado; «sempre», recusado, parado; sem auditoria nada se permite); `agents.acp.test.ts`, `codev.acp-engine.test.ts` | passo `acpEngine` (a linha do «run the tests») | não se aplica (só um aviso novo na conversa, coberto nos testes) | A2b | feita (#412, 2026-12-21): acp_ 10/10; ui:test 2183/2183, zero diff de golden; passos `acpEngine` e `acpAuth` PASS |
| A3 | A capacidade `terminal`: medir primeiro se `claude-agent-acp`, `gemini --acp` e `codex-acp` a usam; se sim, `terminal/create` corre na sandbox da sessão (`OsSandbox::wrap`) com a política; se não, dizê-lo no separador e no ADR com a versão medida. **Medido a 2026-12-22, lendo os pacotes publicados (sem os correr): nenhum chama `terminal/create`.** `@agentclientprotocol/claude-agent-acp` 0.119.1 corre o Bash do próprio Claude Code e só manda a saída para mostrar (`_meta.terminal_info`/`terminal_output`); `@google/gemini-cli` 0.74.1 (`--acp`) lê só `clientCapabilities.fs` e corre a shell dele; `@agentclientprotocol/codex-acp` 2.16.1 corre os comandos no Codex e manda terminais só de mostrar. O SDK de cada um traz o `createTerminal`, mas nenhum o chama. Por isso o `initialize` continua com `"terminal": false` (oferecê-lo não muda nada do que fazem) e a UI diz onde os comandos correm: o separador (`acpWarn`) e o primeiro aviso da conversa do Co-Dev (`acpAccount`: «Os comandos que ele corre vão na shell dele, fora da sandbox e da política do dxtutor: quando ele pergunta antes, respondes aqui»). Um comando para o qual o agente pede permissão passa pela pessoa e pela auditoria (A2c). O OpenCode (`opencode acp`) não foi medido. Medir de novo quando um adaptador mudar de versão grande | `tests/codev.acp-engine.test.ts` (o aviso pela chave) | não se aplica (só muda o texto) | não se aplica | A6.3 | feita (2026-12-22): medição, sem código novo do protocolo |
| A4 | As ferramentas do dxtutor para o agente: `dxtutor-ide mcp-serve --root <pasta> --data <dados> --agent <id>` (stdio, `mcp_serve.rs`) com UMA ferramenta `ide` e só as acções que lêem (as do conjunto 13, o `spec.*` e as de nível «leitura» do 14); `work.bind`, `incident.*` que mudam, `iac.plan`, `deploy.plan` e `runbook.check` não são oferecidas e são recusadas (um agente de fora não tem o diálogo de aprovação daqui); cada chamada, recusadas incluídas, vai à auditoria do Project (`acp`/`mcp.<acção>`, `agent <id>`) e sem a linha não há resposta; o que volta é mascarado (a redacção + os `.env` da pasta: vai para o modelo de outro fabricante). O `acp_host::start` passa-o no `session/new` (`acp::McpStdio`, `Client::new_session_with`) | `cargo test -p dxtutor-ide --lib mcp_serve acp_host`, `cargo test -p dxtutor-ide --test mcp_serve` (o binário real arrancado por um agente ACP falso: lê, a acção é recusada, as duas auditadas), `cargo test -p tutor-agent acp::` | passo `acpAuth` (a sessão que abre recebe o servidor; o agente falso lê o `workspace.projects`, o `incident.open` é recusado, as duas linhas na auditoria) | não se aplica | A6 (A6.4) | feita (2026-12-20) |
| A5 | A validação ao vivo herdada do Co-Dev com chave (ADR-0003 F4–F8, AUDIT-harness-2): hooks, MCP remoto com OAuth, elicitação, pesquisa web, plugins, compactação, contexto longo — a checklist abaixo, com limites | não se aplica | não se aplica | não se aplica | **dono**, com limites | por fazer |
| A6 | A validação ao vivo com as CLIs reais da pessoa: instalar `claude-agent-acp` e `gemini`, entrar pela conta, e as corridas curtas da checklist | não se aplica | não se aplica | não se aplica | **dono**, com limites | por fazer |
| G1 | Quem faz cada papel: nas Definições, com o interruptor ligado e agentes instalados, «Quem faz cada papel» escolhe o motor do **Coder** (as conversas; o mesmo valor que o chip do modelo) e do **Planner** (o `/plano` e o modo Plano: «o mesmo da conversa», o modelo com chave, ou um agente da conta). O `routedGateway` escolhe pelo papel de cada arranque (`domain/role-engines.ts`: `roleOf`, `engineForRole`); um Planner que aponta para um agente desinstalado volta ao da conversa; o `/plano` numa conversa já aberta fica nela. O revisor independente, as issues e as worktrees, `/backlog`, `/project`, `/debug` e `/pricing` ficam no modelo com chave (G2, G3; a G2a leva as issues da própria pasta). Achado: o «Routing by role» antigo das Definições (`ROUTE`) não escolhe nenhum modelo — só pinta os pontos, o «quem» e a estimativa de uso; fica como estava e reporta-se | `tests/codev.role-engines.test.ts` (o domínio, o encaminhamento e a vista) | não se aplica (só a UI; o `acp_host` não mudou) | não se aplica (coberto pelos testes do `routedGateway`) | A2 | feita (2026-12-22) |
| G2a | Uma issue do Project no agente da conta, na própria pasta: o papel **Issues** de «Quem faz cada papel» (por omissão o modelo com chave; `dx2.codevIssueEngine`) e o `roleOf`/`engineForRole` do G1; o `needsDxtutorTools` deixa de mandar as issues ao v2 (as numa worktree continuam). O `agents_acp_start` recebe a issue; o `acp_host` guarda os blocos de cada revisão e, depois da linha da auditoria, grava os aceites como change sets da issue (`acp_audit::project_changes`, `acp:<agente>`, `human`); sem os poder gravar, o bloco fica e a conversa diz porquê (`change_unlinked`). O 1.º turno diz a issue e que movê-la é da pessoa; sem chave, o ⚡ Agente começa se o papel tiver um agente pronto. Fica para a G2b (a worktree: reservas, proposta só de leitura, remover no fim) e a G2c (o revisor independente) | `cargo test -p dxtutor-ide --lib acp_` (os aceites ligados, os recusados não, a falha avisada; os change sets na base real); `tests/codev.acp-engine.test.ts`, `tests/codev.role-engines.test.ts` | não se aplica (o passo `acpEngine` não muda) | não se aplica (coberto pelos testes do `routedGateway`) | G1 | feita (2026-12-22) |
| G2b | Uma issue numa worktree no agente da conta: o `needsDxtutorTools` deixa de mandar ao v2 as issues numa worktree. O `agents_acp_start` recebe `worktree`/`project` e encontra a worktree da issue como o v2 (`issue_worktree`, partilhado com o `codev_agent_start`: nunca um caminho da UI); o agente corre lá, a auditoria, a issue e o MCP ficam na pasta aberta. Cada ficheiro é reservado antes da revisão dos blocos na MESMA tabela do v2 (`acp_audit::project_claims`, `acp:<corrida>`): um ficheiro de outra sessão aberta é recusado, auditado (`denied`) e avisado (`claim_held`). Uma corrida aberta conta como viva para o `claim_abandoned`, o `session_in` e o fecho do v2 (`acp_host::running_in`/`live_claimant`); ao parar, as reservas voltam e a worktree limpa sai, auditada (`project_close`; `keepWorktree` deixa-a, sair da app deixa todas). Fica para a G2c (o revisor independente) | `cargo test -p dxtutor-ide --lib acp_` (reserva recusada sem revisão nem escrita; `keep`; reservas na base real; worktree limpa removida e suja mantida num repositório git real, ambas auditadas); `tests/codev.acp-engine.test.ts` | não se aplica (o passo `acpEngine` não muda) | não se aplica (coberto pelos testes do `routedGateway`) | G2a | feita (2026-12-22) |
| G2c | O revisor independente num agente da conta: o papel **Revisor** de «Quem faz cada papel» (`dx2.codevReviewEngine`, `reviewerAgent`) junta `account` ao `services.codevReview.reviewer()`. O `codev_review_state`/`codev_review_request` recebem `account`: o plano a aprovar ganha a linha com o comando exacto do agente (`account::plan_line`, `acp_host::reviewer_line`) e o pedido só corre esse plano (`request_on_account`). Depois das verificações, `acp_host::start_reviewer` corre o agente na worktree temporária só de leitura (`Wires.read_only`: o anfitrião recusa cada escrita e cada permissão, auditadas, sem perguntar; sem MCP); sem `review_verdict`, o veredicto vem num bloco ```json e o `ReviewVerdictTool` verifica-o contra o candidato, o que não bate volta-lhe (três respostas no máximo). O revisor fica `acp:<agente>`, tokens 0 (contam no plano). A autonomia da fase 5 continua no modelo com chave | `cargo test -p dxtutor-ide --lib g2c` (o anfitrião só de leitura com o agente falso; o veredicto que falta ou está errado volta com o motivo; o plano com o comando do agente, o pedido sem ele recusado e um agente que não arranca deixa a revisão `failed` num repositório real); `tests/integration.test.ts`, `tests/codev.role-engines.test.ts` | não se aplica (o passo `integration` não muda) | não se aplica (coberto pelos testes do caso de uso) | G2b | feita (2026-12-22) |

## Validação ao vivo (com limites: poucas corridas curtas, na quota do plano, nunca crédito de API sem o OK do dono)

- [ ] A6.1 Claude Code: entrar pelo `claude` num terminal do dxtutor; uma conversa no painel que muda uma linha; o hunk
      revisto e aceite; a auditoria tem a linha. Anotar o uso que o plano mostrou.
      - **2026-12-22, o caminho do painel sem a janela — passou.** `claude` 2.1.355 com a conta claude.ai (`claude auth
        status`: `authMethod: claude.ai`, sem `ANTHROPIC_API_KEY`), `claude-agent-acp` 0.119.1 pela linha do catálogo no
        PATH da shell de login; o teste ignorado `acp_host::tests::a6_1_live_…` (`DXTUTOR_A6_LIVE=1 cargo test -p
        dxtutor-ide --lib a6_1_live -- --ignored --nocapture`) pede «In notes.txt, replace the line `2` with `beta`»: um
        `hunk_review`, aceite; nenhuma outra permissão; `end_turn` em 17 s; o ficheiro ficou `alpha/beta/gamma`; a
        auditoria do Project tem `acp` · `hunks.review` · `notes.txt` · `allowed`. O agente não escreveu prosa antes da
        edição (o `why` do bloco veio vazio).
      - Falta: a mesma corrida na janela (o chip «A tua conta › Claude Code», o «Aceitar» no editor) e o uso que o plano
        mostrou.
- [ ] A6.2 Gemini CLI: o mesmo.
- [ ] A6.3 Um agente a pedir um comando: a pessoa respondeu à permissão no painel (A2c, a linha na auditoria) e o
      aviso disse que o comando corre na shell do agente, fora da sandbox (A3: nenhum adaptador usa `terminal`).
- [ ] A6.4 Uma ferramenta do dxtutor (`spec.check`) chamada pelo agente (A4).
- [ ] A5.1–A5.n As funcionalidades do ADR-0003 F4–F8 e da H7 com um modelo real, uma corrida curta cada, com a data e o
      custo escritos (a lista exacta faz-se no início da A5 a partir do AUDIT-harness-2 §«validações»).

## Riscos

- Os termos mudarem ou não permitirem o uso: a A0 é a porta; sem ela, nada sai numa versão.
- Um adaptador mudar o comportamento entre versões (o `claude-agent-acp` 0.117.1 escreve o disco sozinho): cada fatia
  diz a versão medida, e os testes com agentes falsos fixam o contrato do nosso lado.
- Confundir «a tua conta» com o custo do dxtutor: o painel diz de quem é a conta e que o uso conta no plano da pessoa.
