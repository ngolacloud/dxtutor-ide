# ADR-0010 — A IA pela conta da pessoa (ACP como motor do Co-Dev) e a validação ao vivo do Co-Dev

- **Estado:** aceite (2026-12-16); em curso desde 2026-12-17 (A1, A2, A2b, A2c, A3, A4 e C1–C3 feitas; A0, A5 e A6 do dono)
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
   Escolher o agente em «+ Agente › No chat do Co-Dev» é a pessoa a ligá-lo (A8): a escolha é dela e a primeira mensagem
   continua a pedir a aprovação do comando.
4. **O que o agente faz passa pelo dxtutor sempre que o protocolo o permite:** os ficheiros pelo editor (já feito), os
   comandos pela capacidade `terminal` do cliente (na sandbox e com a política da sessão), as ferramentas do dxtutor
   (`ide`, `spec`, `preview`, só leitura primeiro) por um servidor MCP local passado no `session/new`. O que um agente
   faz pelos próprios meios (a shell dele, editar sem perguntar) diz-se, como hoje no W4.

5. **«Instalar» não é pré-instalar nem empacotar (pedido do dono, 2026-12-22).** O dxtutor pode correr o comando de
   instalação de um agente quando, e só quando, a pessoa o pede: o comando é o que o fabricante documenta, vem do catálogo
   do backend com a página de onde saiu (`agents::Recipe`), aparece inteiro no diálogo de aprovação, corre num terminal à
   vista, na pasta pessoal (nunca na do projecto, cujo `.npmrc` podia mudar o registo), e vai à auditoria antes e com o
   resultado. O programa vem do fabricante tal como é publicado e fica da pessoa, fora do dxtutor; instalar não entra em
   nenhuma conta. A A0 continua por fazer: o motor do Co-Dev fica atrás do interruptor experimental.
6. **Do estado da conta lê-se só o «sim» ou o «não».** Do comando do fabricante que o diz (`claude auth status`, `codex
   login status`, `agy login --status`) usa-se o código de saída e a saída nem é recebida; do `auth/status` do ACP, só o
   campo `state`. O teste de ligação abre uma sessão vazia numa pasta temporária e nunca manda um pedido ao modelo.
7. **Um agente da pessoa é um programa qualquer, por isso é ela que o aprova (C3, 2026-12-22).** Guarda-se só na
   configuração dela, nunca se lê de um projecto: um repositório não pode acrescentar um programa que o dxtutor corra. O
   programa é um nome do PATH ou um caminho absoluto, sem shell; nenhum argumento tem espaços, para a linha lida ser a que
   corre. Não há variáveis de ambiente, e um argumento com ar de chave é recusado: as credenciais são do agente. Corre
   fora da sandbox e das regras do dxtutor, como os outros agentes da conta, e o diálogo di-lo.

### O que os fabricantes documentam (lido a 2026-12-22 nas páginas oficiais e nos pacotes publicados)

| Agente | Instalar | Fala ACP com | Entrar | Diz se entrou |
|---|---|---|---|---|
| Claude Code | `npm install -g @anthropic-ai/claude-code@latest` + adaptador `@agentclientprotocol/claude-agent-acp` (Node 22+) | `claude-agent-acp` | `claude`, `/login` | `claude auth status` |
| Codex CLI | `npm install -g @openai/codex` + adaptador `@agentclientprotocol/codex-acp` | `codex-acp` | `codex login` | `codex login status` |
| Antigravity CLI | `curl -fsSL https://antigravity.google/cli/install.sh \| bash` | `agy acp` | `agy login` | `agy login --status` |
| Gemini CLI | `npm install -g @google/gemini-cli` | `gemini --acp` | `gemini` | não documentado |
| OpenCode | `npm i -g @opencode/cli@latest` (o `opencode-ai` é a versão 1) | `opencode acp` | `opencode auth login` | não documentado |
| GitHub Copilot CLI | `npm install -g @github/copilot` | `copilot --acp` | `copilot login` | não documentado |
| Qwen Code | `npm install -g @qwen-code/qwen-code@latest` (Node 22+) | `qwen --acp` | `qwen`, `/auth` | não documentado |
| Mistral Vibe | `curl -LsSf https://mistral.ai/vibe/install.sh \| bash` | `vibe-acp` | `vibe` | não documentado |
| goose | `brew install block-goose-cli` | `goose acp` | `goose configure` | não documentado |

- **Gemini ou Antigravity:** a Google anunciou que, a 2026-06-18, o Gemini CLI deixava de servir as contas gratuitas, AI Pro
  e AI Ultra, que passam para o Antigravity CLI; ficam as licenças do Gemini Code Assist Standard/Enterprise e as chaves de
  API pagas ([anúncio](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)). O
  corpo da página de autenticação do Gemini CLI ainda descreve o AI Pro/Ultra; o aviso no topo dela diz que foi
  substituído. O ecrã diz em cada um para que conta serve.
- **Antigravity:** fala ACP sem adaptador ([`agy acp`](https://antigravity.google/docs/cli/acp)). Aceita contas pessoais,
  Google Workspace, Gemini Enterprise e chaves de API ([entrada](https://antigravity.google/docs/install?tab=cli)). O script
  põe o `agy` em `~/.local/bin` e corre o `agy install`, que junta essa pasta ao PATH na configuração da shell. O registo do
  protocolo lança-o com `--process-per-session`, que a documentação não menciona: o dxtutor segue a documentação.
- **Codex:** o adaptador começa no modo `agent`, em que o Codex se revê a si próprio e não pergunta; o dxtutor passa-o ao
  `read-only`, que pede aprovação para editar (`acp::ASKING_MODES`). Por medir ao vivo (A6).
- **O modo não é uma escolha do ecrã:** é o que traz as edições ao editor em blocos. Só o modelo e as opções dele
  (`acp::CHOOSABLE`) se escolhem.
- **O Cursor fica de fora:** não se confirmou a página oficial do ponto de entrada ACP.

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
| A2d | O agente da conta no editor como com uma chave (pedido do dono, 2026-12-22: o `claude-agent-acp` editava pela própria shell e nada chegava aos blocos): (1) o 1.º pedido leva o contexto do IDE (`domain/acp-engine::acpIdeContext`: a pasta aberta, mudar ficheiros só pela ferramenta de edição dele, que vem ao editor em blocos, nunca pela shell, e a ferramenta `ide` do servidor `dxtutor`); (2) o que a shell do agente escreve revê-se DEPOIS do comando, como o `bash_review` do agente v2: o `acp_host` guarda o estado da árvore quando uma chamada `execute` é anunciada ou pede permissão e, quando acaba, repõe cada ficheiro de texto que mudou e propõe-no em blocos; o agente lê no pedido seguinte o que ficou (`RunHost::take_notes`); (3) o mesmo para uma edição que acaba sem ninguém ser perguntado (as definições do agente deixaram; o dono viu «✓ Write main.rs» sem blocos): reposta e proposta em blocos, e só dita (`edit_unreviewed`, como antes) quando o «antes» já tinha a escrita; (4) sem atribuição a IA nos commits: o `session/new` do Claude Code leva `_meta.claudeCode.options.settings.attribution = {commit: "", pr: ""}` (a opção `settings` do Agent SDK, que o `claude-agent-acp` 0.119.1 passa ao CLI acima dos ficheiros de definições da pessoa, que não mudam), e o contexto do 1.º pedido pede o mesmo a qualquer agente (o dono viu um commit com «Co-Authored-By: Claude»). Limites medidos: só numa pasta git (fora dela diz-se uma vez, `shell_unreviewable`); os ignorados, os apagados, os binários e mais de 30 ficheiros ficam como o comando os deixou (ditos); o agente só sabe no pedido seguinte (o ACP não deixa emendar o resultado de um comando); um comando que corre antes de o dxtutor o ouvir, ou uma edição em paralelo com o comando, não se separam | `cargo test -p dxtutor-ide --lib acp_host` (um agente falso que escreve pela shell: aceite, recusado, pasta sem git; um que edita sem perguntar: reposto, aceite, e só dito quando escreveu antes de o dxtutor ouvir; as opções do `session/new` do Claude Code), `cargo test -p tutor-agent acp`, `tests/codev.acp-engine.test.ts`, `tests/agents.acp.test.ts` | passos `acpEngine` (o contexto no 1.º pedido) e `acpShell` (o `gemini` falso muda o `shell.txt` pela shell: reposto, em blocos, aceite, auditado, e o pedido seguinte di-lo) | não se aplica (só avisos novos na conversa, cobertos nos testes) | A6.5 | feita (2026-12-22) |
| A2e | O diff do turno (decisão do dono, 2026-12-22): o `acp_host` escreve a árvore de trabalho quando o pedido sai e quando acaba (`acp_turn.rs`, `Checkpoints::mark`: sem commit nem ref), também num turno parado ou falhado, e a conversa ganha a linha «N ficheiros alterados · Ver diferenças» e o painel do agente v2, que diz o turno em vez do checkpoint. O Co-Dev pede-o quando o `agents_acp_prompt` responde (`agents_acp_turn_diff`, e `agents_acp_turn_file` por ficheiro). De passagem, no código partilhado: os caminhos do diff são os da pasta aberta mesmo quando ela está dentro de um repositório maior (antes o patch vinha vazio, também no v2). Limites: só com git; os ignorados não aparecem; uma mudança da pessoa durante o turno também conta; o separador de agentes não o mostra | `cargo test -p tutor-agent checkpoint`, `cargo test -p dxtutor-ide --lib acp_host` (cada fim de turno, sem git, um bloco recusado não aparece, o revisor não compara), `tests/codev.acp-engine.test.ts`, `tests/codev.turn-diff.test.ts` | passo `acpShell` (a linha, o painel e o patch do `shell.txt`; o turno seguinte, que nada muda, não dá linha) | `e2e/codev-acp-engine.e2e.ts` (a linha e o painel) | A6.5 (f) | feita (#468, 2026-12-22) (ui:test 2284/2284, zero diff de golden; passos `acpAuth`, `acpEngine` e `acpShell` PASS; e2e PASS no CI) |
| A3 | A capacidade `terminal`: medir primeiro se `claude-agent-acp`, `gemini --acp` e `codex-acp` a usam; se sim, `terminal/create` corre na sandbox da sessão (`OsSandbox::wrap`) com a política; se não, dizê-lo no separador e no ADR com a versão medida. **Medido a 2026-12-22, lendo os pacotes publicados (sem os correr): nenhum chama `terminal/create`.** `@agentclientprotocol/claude-agent-acp` 0.119.1 corre o Bash do próprio Claude Code e só manda a saída para mostrar (`_meta.terminal_info`/`terminal_output`); `@google/gemini-cli` 0.74.1 (`--acp`) lê só `clientCapabilities.fs` e corre a shell dele; `@agentclientprotocol/codex-acp` 2.16.1 corre os comandos no Codex e manda terminais só de mostrar. O SDK de cada um traz o `createTerminal`, mas nenhum o chama. Por isso o `initialize` continua com `"terminal": false` (oferecê-lo não muda nada do que fazem) e a UI diz onde os comandos correm: o separador (`acpWarn`) e o primeiro aviso da conversa do Co-Dev (`acpAccount`: «Os comandos que ele corre vão na shell dele, fora da sandbox e da política do dxtutor: quando ele pergunta antes, respondes aqui»). Um comando para o qual o agente pede permissão passa pela pessoa e pela auditoria (A2c). O OpenCode (`opencode acp`) não foi medido. Medir de novo quando um adaptador mudar de versão grande | `tests/codev.acp-engine.test.ts` (o aviso pela chave) | não se aplica (só muda o texto) | não se aplica | A6.3 | feita (2026-12-22): medição, sem código novo do protocolo |
| A4 | As ferramentas do dxtutor para o agente: `dxtutor-ide mcp-serve --root <pasta> --data <dados> --agent <id>` (stdio, `mcp_serve.rs`) com UMA ferramenta `ide` e só as acções que lêem (as do conjunto 13, o `spec.*` e as de nível «leitura» do 14); `work.bind`, `incident.*` que mudam, `iac.plan`, `deploy.plan` e `runbook.check` não são oferecidas e são recusadas (um agente de fora não tem o diálogo de aprovação daqui); cada chamada, recusadas incluídas, vai à auditoria do Project (`acp`/`mcp.<acção>`, `agent <id>`) e sem a linha não há resposta; o que volta é mascarado (a redacção + os `.env` da pasta: vai para o modelo de outro fabricante). O `acp_host::start` passa-o no `session/new` (`acp::McpStdio`, `Client::new_session_with`) | `cargo test -p dxtutor-ide --lib mcp_serve acp_host`, `cargo test -p dxtutor-ide --test mcp_serve` (o binário real arrancado por um agente ACP falso: lê, a acção é recusada, as duas auditadas), `cargo test -p tutor-agent acp::` | passo `acpAuth` (a sessão que abre recebe o servidor; o agente falso lê o `workspace.projects`, o `incident.open` é recusado, as duas linhas na auditoria) | não se aplica | A6 (A6.4) | feita (2026-12-20) |
| A5 | A validação ao vivo herdada do Co-Dev com chave (ADR-0003 F4–F8, AUDIT-harness-2): hooks, MCP remoto com OAuth, elicitação, pesquisa web, plugins, compactação, contexto longo — a checklist abaixo, com limites | não se aplica | não se aplica | não se aplica | **dono**, com limites | por fazer |
| A6 | A validação ao vivo com as CLIs reais da pessoa: instalar `claude-agent-acp` e `gemini`, entrar pela conta, e as corridas curtas da checklist | não se aplica | não se aplica | não se aplica | **dono**, com limites | por fazer |
| G1 | Quem faz cada papel: nas Definições, com o interruptor ligado e agentes instalados, «Quem faz cada papel» escolhe o motor do **Coder** (as conversas; o mesmo valor que o chip do modelo) e do **Planner** (o `/plano` e o modo Plano: «o mesmo da conversa», o modelo com chave, ou um agente da conta). O `routedGateway` escolhe pelo papel de cada arranque (`domain/role-engines.ts`: `roleOf`, `engineForRole`); um Planner que aponta para um agente desinstalado volta ao da conversa; o `/plano` numa conversa já aberta fica nela. O revisor independente, as issues e as worktrees, `/backlog`, `/project`, `/debug` e `/pricing` ficam no modelo com chave (G2, G3; a G2a leva as issues da própria pasta). Achado: o «Routing by role» antigo das Definições (`ROUTE`) não escolhe nenhum modelo — só pinta os pontos, o «quem» e a estimativa de uso; fica como estava e reporta-se | `tests/codev.role-engines.test.ts` (o domínio, o encaminhamento e a vista) | não se aplica (só a UI; o `acp_host` não mudou) | não se aplica (coberto pelos testes do `routedGateway`) | A2 | feita (2026-12-22) |
| G2a | Uma issue do Project no agente da conta, na própria pasta: o papel **Issues** de «Quem faz cada papel» (por omissão o modelo com chave; `dx2.codevIssueEngine`) e o `roleOf`/`engineForRole` do G1; o `needsDxtutorTools` deixa de mandar as issues ao v2 (as numa worktree continuam). O `agents_acp_start` recebe a issue; o `acp_host` guarda os blocos de cada revisão e, depois da linha da auditoria, grava os aceites como change sets da issue (`acp_audit::project_changes`, `acp:<agente>`, `human`); sem os poder gravar, o bloco fica e a conversa diz porquê (`change_unlinked`). O 1.º turno diz a issue e que movê-la é da pessoa; sem chave, o ⚡ Agente começa se o papel tiver um agente pronto. Fica para a G2b (a worktree: reservas, proposta só de leitura, remover no fim) e a G2c (o revisor independente) | `cargo test -p dxtutor-ide --lib acp_` (os aceites ligados, os recusados não, a falha avisada; os change sets na base real); `tests/codev.acp-engine.test.ts`, `tests/codev.role-engines.test.ts` | não se aplica (o passo `acpEngine` não muda) | não se aplica (coberto pelos testes do `routedGateway`) | G1 | feita (2026-12-22) |
| G2b | Uma issue numa worktree no agente da conta: o `needsDxtutorTools` deixa de mandar ao v2 as issues numa worktree. O `agents_acp_start` recebe `worktree`/`project` e encontra a worktree da issue como o v2 (`issue_worktree`, partilhado com o `codev_agent_start`: nunca um caminho da UI); o agente corre lá, a auditoria, a issue e o MCP ficam na pasta aberta. Cada ficheiro é reservado antes da revisão dos blocos na MESMA tabela do v2 (`acp_audit::project_claims`, `acp:<corrida>`): um ficheiro de outra sessão aberta é recusado, auditado (`denied`) e avisado (`claim_held`). Uma corrida aberta conta como viva para o `claim_abandoned`, o `session_in` e o fecho do v2 (`acp_host::running_in`/`live_claimant`); ao parar, as reservas voltam e a worktree limpa sai, auditada (`project_close`; `keepWorktree` deixa-a, sair da app deixa todas). Fica para a G2c (o revisor independente) | `cargo test -p dxtutor-ide --lib acp_` (reserva recusada sem revisão nem escrita; `keep`; reservas na base real; worktree limpa removida e suja mantida num repositório git real, ambas auditadas); `tests/codev.acp-engine.test.ts` | não se aplica (o passo `acpEngine` não muda) | não se aplica (coberto pelos testes do `routedGateway`) | G2a | feita (2026-12-22) |
| G2c | O revisor independente num agente da conta: o papel **Revisor** de «Quem faz cada papel» (`dx2.codevReviewEngine`, `reviewerAgent`) junta `account` ao `services.codevReview.reviewer()`. O `codev_review_state`/`codev_review_request` recebem `account`: o plano a aprovar ganha a linha com o comando exacto do agente (`account::plan_line`, `acp_host::reviewer_line`) e o pedido só corre esse plano (`request_on_account`). Depois das verificações, `acp_host::start_reviewer` corre o agente na worktree temporária só de leitura (`Wires.read_only`: o anfitrião recusa cada escrita e cada permissão, auditadas, sem perguntar; sem MCP); sem `review_verdict`, o veredicto vem num bloco ```json e o `ReviewVerdictTool` verifica-o contra o candidato, o que não bate volta-lhe (três respostas no máximo). O revisor fica `acp:<agente>`, tokens 0 (contam no plano). A autonomia da fase 5 continua no modelo com chave | `cargo test -p dxtutor-ide --lib g2c` (o anfitrião só de leitura com o agente falso; o veredicto que falta ou está errado volta com o motivo; o plano com o comando do agente, o pedido sem ele recusado e um agente que não arranca deixa a revisão `failed` num repositório real); `tests/integration.test.ts`, `tests/codev.role-engines.test.ts` | não se aplica (o passo `integration` não muda) | não se aplica (coberto pelos testes do caso de uso) | G2b | feita (2026-12-22) |
| C1 | Os agentes ACP nas Definições («Configurar os agentes», `features/agents`: `domain/setup.ts`, `application/setup-service.ts`, `ui/config-view.ts`; `src-tauri/src/agents_setup.rs`): cada agente do catálogo com o estado (não instalado, falta o adaptador, instalado, precisa de entrar, pronto, não respondeu), a versão, a linha que corre, «Testar a ligação» (`initialize`, `auth/status` e uma sessão vazia numa pasta temporária; nenhum pedido ao modelo), «Instalar» e «Entrar» (aprovados, auditados, num terminal à vista) e o modelo quando o agente o oferece (`configOptions` ou o `models` antigo), gravado em `<config>/acp-agents.json` (0600) e posto em cada sessão nova; uma escolha que o agente já não aceita diz-se e não pára a sessão (`optionsRefused`). O catálogo ganha Antigravity, Copilot, Qwen, Vibe e goose. Sem pasta aberta nada corre: a auditoria vive no projecto | `cargo test -p dxtutor-ide --lib agents`, `cargo test -p tutor-agent acp --test acp_client` (as opções, o modelo primeiro), `tests/agents.setup.test.ts` | passo `acpSetup` (agentes falsos: testar → entrar → pronto → modelo na sessão seguinte; instalar com um `npm` falso, só quando é esse que a app encontrou) | não se aplica (coberto pelos testes do ecrã e pelo passo) | A6.7 | feita (2026-12-22) |
| C2 | O agente de um papel não está pronto: `application/role-choice.ts` pergunta à pessoa antes de começar (instalar ou entrar, outro agente instalado que não diga que falta entrar, o modelo com chave se houver uma), para o Coder, o Planner, as Issues e o Revisor. **Nunca se troca calado** (muda a regra da G1, em que um Planner desinstalado voltava ao da conversa, e a da G2a/G2c, em que voltava ao modelo com chave): outro agente gasta outro plano e o modelo com chave gasta crédito. A alternativa vale só para aquele arranque; fechar a lista não começa nada. O estado vem do `agents_check` (4 s no máximo) ou do `auth_required` do arranque. «Quem faz cada papel» diz o que falta a cada agente e mantém à vista uma escolha que já não está instalada; a conversa leva o nome de quem responde de facto | `tests/codev.role-choice.test.ts`, `tests/codev.role-engines.test.ts`, `tests/codev.acp-engine.test.ts`, `tests/integration.test.ts` | passo `acpRoles` (o Coder num agente que não está instalado: a lista, o `gemini` falso desta vez, a escolha das Definições fica; fechar não começa nada) | não se aplica (coberto pelos testes e pelo passo) | A6.7 | feita (2026-12-22) |
| C3 | O agente ACP da própria pessoa («Outro agente», nas Definições; `agents_setup.rs`: `Own`, `own_save`, `own_specs`): um nome e a linha do programa. O backend resolve o programa e diz a linha exacta; a pessoa aprova-a, a auditoria grava-a (`agents.own.add`) e só então fica guardada em `<config>/acp-agents.json`. Daí em diante é um agente como os outros (testar, modelo, papéis), e cada arranque volta a pedir a aprovação da linha. Regras na decisão 7 | `cargo test -p dxtutor-ide --lib agents` (a linha aprovada ou nada; o que se recusa; o nome repetido; remover), `tests/agents.setup.test.ts` | passo `acpSetup` (acrescentar o `gemini` falso pelo caminho, testar, remover, auditado) | não se aplica (coberto pelos testes do ecrã e pelo passo) | A6.8 | feita (2026-12-22) |
| C4 | Na caixa de escrita, o modelo e o esforço que o agente da conta anuncia, e os comandos dele no «/» (pedido do dono, 2026-12-26). O `acp_host` guarda o que a sessão oferece (`Offer`: `session/new`, a resposta do `session/set_config_option`, `config_option_update`, `available_commands_update`) e manda-o à página; `agents_acp_options` põe uma escolha na sessão aberta. A escolha fica nas do agente (C1), vale a partir da mensagem seguinte e, durante um turno, espera pelo fim. Um agente que não anuncia a opção não a mostra; o modo nunca se oferece. O «/» fica na caixa, filtra, e o comando escolhido vira etiqueta; o do agente vai sozinho no início do pedido | `cargo test -p tutor-agent acp`, `cargo test -p dxtutor-ide --lib acp_host`, `tests/codev.composer.test.ts`, `tests/codev.acp-engine.test.ts` | passos `composerTexts` e `acpComposer` (o `gemini` falso) | `e2e/codev-composer.e2e.ts` | A6.9 | feita (2026-12-26) |
| A7 | Imagens, retomar e a verificação final nos agentes da conta (decisão do dono, 2026-12-27; muda a decisão 5, que deixava o retomar de fora). As imagens vão a quem as aceita; o `/retomar` junta as conversas dos dois motores e volta a cada uma pelo `session/load` (ou `session/resume`); um turno com alterações aceites acaba com os testes e o lint do projecto, na sandbox e com as regras do modo, e uma correcção no máximo. **Medido a 2026-12-27, lendo os pacotes instalados (sem os correr):** `claude-agent-acp` 0.119.1 e `codex-acp` 2.17.0 anunciam `loadSession` e `promptCapabilities.image`. Fica de fora: retomar a conversa de uma issue, os pontos de restauro | `cargo test -p dxtutor-ide --lib a7_ acp_sessions`, `tests/codev.acp-engine.test.ts` | passo `acpResume` (o `gemini` falso) | não se aplica (sem ecrã novo) | A6.10 | feita (2026-12-27) |
| A8 | Um só chat (pedido do dono, 2026-12-29): um agente ACP conversa no painel do Co-Dev e o separador próprio da W4 (`xacp`, `acp-view.ts`, `acp-service.ts`) sai. «+ Agente › No chat do Co-Dev» faz dele o motor da conversa (`services.codev.useAccount`), sem correr nada até à primeira mensagem. Um pedido de entrada a meio da conversa mostra as palavras do agente, abre a entrada no programa dele e mantém a conversa (antes aparecia o erro `ACP_AUTH_REQUIRED` em bruto) | `tests/agents.acp.test.ts`, `tests/codev.acp-engine.test.ts` | passos `acpAuth` e `acpSetup` (agentes falsos) | `e2e/codev-acp-engine.e2e.ts` | A6 | feita (2026-12-29) |
| A9 | O `/backlog`, o `/project`, o `/debug`, o `/pricing` e a arquitectura no agente da conta, sem chave de API (decisão do dono, 2026-12-29: ponto 2 da «Paridade»). A app serve as ferramentas só à corrida que as leva (`acp_tools.rs`: `127.0.0.1`, um segredo por corrida, só durante um turno, a `Policy` do Co-Dev, a auditoria antes de correr) e o `mcp-serve` passa-lhe as chamadas; as instruções do comando vão com o pedido. Lançar o depurador pergunta sempre. Uma conversa retomada mantém as ferramentas. Fica de fora: as acções do `ide` que mudam (ponto 1) e as revisões da autonomia | `cargo test -p dxtutor-ide --lib acp_tools`, `tests/codev.acp-engine.test.ts` (A9) | passo `acpTools` (o `gemini` falso) | não se aplica (sem ecrã novo) | A6.11 | feita (2026-12-29); falta a prova ao vivo do dono |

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
- [ ] A6.5 (A2d) Claude Code pela conta, numa pasta git: pedir «muda a saudação do README» e ver (a) se ele usa a
      ferramenta de edição (os blocos aparecem ANTES de o disco mudar) ou ainda a shell; (b) se usar a shell, o ficheiro
      volta ao que era e chega em blocos quando o comando acaba, e o pedido seguinte começa por «[dxtutor] Your shell
      command…»; (c) se ele chama a ferramenta `ide` (o `workspace.projects`, por exemplo) sem se lhe pedir. Anotar a
      versão do `claude-agent-acp`, se a chamada `execute` chega anunciada ANTES de o comando correr (sem isso o estado
      «antes» já tem a escrita e nada se revê) e se o Claude corre ferramentas em paralelo com o comando.
      (d) Um commit pedido ao agente não leva «Co-Authored-By: Claude…» (a opção `attribution` do `session/new`); se
      levar, anotar a versão do `claude-agent-acp` e do `claude`. (e) Uma escrita de um ficheiro novo («Write main.rs»):
      chega em blocos ANTES de o disco mudar (o agente perguntou) ou depois (reposta: as definições dele deixaram); se
      só aparecer o aviso «mudou sem perguntar», o `claude` escreveu antes de o dxtutor ouvir a chamada.
      (f) (A2e) No fim do turno a conversa diz «N ficheiros alterados · Ver diferenças» só com o que ficou no disco, e o
      painel abre cada ficheiro.
      **Em parte, 2026-12-22** (`claude-agent-acp` 0.119.1, `claude` 2.1.355, macOS; dois ficheiros novos, `hello.lisp` e
      `hello.az`, antes do #496):
      (a) usou a ferramenta de edição (`Write`) nos dois; mudar um ficheiro que já existe está por ver. (b) Nenhum comando
      escreveu na pasta: por ver. Uma edição e um comando vêm anunciados na MESMA mensagem, e o bloco já aceite voltava a ser
      pedido como do comando: corrigido no #496, por repetir ao vivo. (c) Carregou a definição da ferramenta `ide` sem se lhe
      pedir, mas nunca a chamou. (d) Por ver. (e) O `hello.lisp` só chegou ao disco 6 s depois do pedido de escrita, com a
      resposta da pessoa. (f) O diff foi calculado, mas a linha ficava acima das ferramentas e não se via: corrigido no #496.
- [x] A6.9 (C4) Claude Code (e o Codex, se o dono o usar) pela conta, na app: (a) o menu do modelo › «Ver os modelos do
      Claude Code» mostra os modelos da conta e o esforço, sem gastar um pedido; (b) escolher outro modelo e outro esforço,
      uma mensagem curta, e perguntar ao agente que modelo é; (c) mudar o esforço a meio de um turno: vale no seguinte;
      (d) fechar e abrir a app: a escolha continua lá; (e) depois da 1.ª mensagem, «/» mostra os «Comandos do Claude Code»,
      e um deles (o `/context`, por exemplo) corre como no terminal. Anotar a versão do adaptador.
      - **2026-12-26, na app empacotada (macOS, Apple Silicon) — passou com o Claude Code** (`claude-agent-acp` 0.119.1, `claude`
        2.1.355): o dono confirmou que o modelo, o esforço e o «/» funcionam, sem relato alínea a alínea. O Codex está por ver.
- [ ] A6.7 (C1) Cada agente que o dono quiser usar, pelas Definições › Configurar os agentes: instalar (o comando à vista),
      entrar, testar até «pronto», escolher um modelo e uma conversa curta que muda uma linha em blocos. Uma linha por
      agente, com a versão: Codex (o modo `read-only` traz a edição em blocos?), Antigravity, OpenCode, Copilot, Qwen,
      Vibe, goose, Gemini CLI (só com licença do Code Assist ou chave).
      - Antigravity CLI 1.6.1 (macOS, 2026-12-22): **a ligação e a edição em blocos passam**. «Testar a ligação» respondeu
        em ~4 s, sem pedido ao modelo, e ofereceu o modelo e o nível de raciocínio; o arranque pediu a aprovação de
        `agy acp`; a edição de uma linha veio em bloco, o disco só mudou depois de aceite (só essa linha) e a auditoria
        tem a aprovação e o «1 accepted, 0 rejected». Por ver: instalar e entrar pelo ecrã (já estava instalado e com
        sessão iniciada), escolher outro modelo e recusar um bloco.
      - Codex CLI 0.179.0 com `codex-acp` 2.17.0 (macOS, 2026-12-22): **passa, depois de uma correcção**. Entrou com a
        conta ChatGPT; «Testar a ligação» respondeu em ~2–5 s, sem pedido ao modelo, com o modelo e o esforço de
        raciocínio. À primeira, a edição pediu licença num «Permitir / Recusar» simples, sem blocos: o adaptador manda o
        diff só no anúncio da chamada (`tool_call`) e o pedido de permissão traz apenas o id e o caminho. O `acp_host`
        passou a juntar ao pedido o que o anúncio já disse (`RunHost::whole_call`); repetido, o bloco veio ao editor, o
        disco só mudou depois de aceite (só essa linha) e a auditoria tem «1 accepted, 0 rejected». Corrido na app real
        por um passo temporário do auto-teste, num repositório descartável. Por ver: instalar pelo botão, escolher outro
        modelo e uma edição de vários ficheiros numa só chamada (o `edit_of` só mostra em blocos a de um ficheiro; a de
        vários continua a ser um «Permitir / Recusar» simples).
- [ ] A6.10 (A7) Claude Code e Codex pela conta, uma conversa curta em cada: uma imagem anexada que o agente descreve; uma
      alteração aceite e a verificação final no fim do turno; fechar, `/retomar`, e uma pergunta sobre o que se disse antes.
- [ ] A6.11 (A9) Claude Code ou Codex pela conta, sem nenhuma chave de API ligada: um `/backlog` curto (o cartão aparece e o
  ficheiro fica gravado), o `/project` a seguir, um `/debug` que lança um teste no depurador, um `/pricing` e um pedido de
  arquitectura (a proposta aparece no Studio). Anotar quantas vezes o programa pede a permissão dele.
- [ ] A6.8 (C3) Um agente ACP que o dono use e não esteja na lista: acrescentar, testar a ligação e uma conversa curta.
- [ ] A5.1–A5.n As funcionalidades do ADR-0003 F4–F8 e da H7 com um modelo real, uma corrida curta cada, com a data e o
      custo escritos (a lista exacta faz-se no início da A5 a partir do AUDIT-harness-2 §«validações»).

## Paridade com o agente v2: o que espera por decisão do dono (2026-12-22)

O dono pediu que o Co-Dev com «Claude Code (a tua conta)» se comporte no editor como com uma chave. A A2d fecha o que se
podia fechar sem mudar o desenho (o contexto do IDE e a revisão do que a shell escreve). O resto NÃO se faz sem uma
decisão escrita aqui, porque alarga o que um programa de outro fabricante pode fazer no dxtutor:

1. **As acções do `ide` que mudam alguma coisa** (`work.bind`, `incident.open/add/metrics`, `iac.plan`, `deploy.plan`,
   `runbook.check`). Hoje o `mcp-serve` recusa-as: é um processo à parte, sem o diálogo de aprovação. Ligá-las pede um
   caminho do `mcp-serve` até à janela (um socket local da app, autenticado por corrida) para a aprovação partilhada e a
   auditoria. **Recomendação:** não, por agora; fica só leitura até a A6 mostrar que o agente usa o `ide` de todo. O
   caminho até à janela existe desde a A9; a decisão continua em aberto.
2. **O `backlog_propose` e as outras ferramentas que propõem** (`arch_propose`, o depurador do `/debug`, os preços do
   `/pricing`). **Decidido pelo dono a 2026-12-29 e feito na A9:** estes comandos correm no agente da conta sem pedir chave.
   O caminho até à janela é o `Gate` da corrida (`acp_tools.rs`); uma proposta só vale quando a pessoa a aceita e lançar o
   depurador pergunta sempre.
3. **Os modos de aprovação** (Manual / Assistido / Auto). O motor da conta responde `setMode` com `false`: o agente fica
   sempre no modo dele que pergunta antes de cada edição (`acp::asking_mode`). Mapear o Auto para o `acceptEdits` do
   Claude faria as edições chegarem ao disco SEM blocos (contra o E1). **Recomendação:** manter; o Auto só com a A3 (os
   comandos pela capacidade `terminal`, na sandbox e com a política).
4. **A atribuição a IA nos commits.** Feito para o Claude Code (a opção do `session/new`) e pedido no contexto a todos;
   o dxtutor NÃO recusa um `git commit` com o trailer (a pessoa vê o comando no pedido de permissão e pode recusá-lo).
   **Pergunta:** a política deve recusá-lo sozinha, como o `claude-guard.sh` deste repositório? **Recomendação:** não —
   a regra é deste repositório, não de quem usa o dxtutor; fica a opção e o contexto.
5. **O diff do turno:** decidido pelo dono a 2026-12-22 e feito na A2e. O retomar foi decidido a 2026-12-27 e feito na A7. **Os pontos de restauro, as regras de
   permissão do dxtutor e as mensagens a meio do turno** ficam de fora, por recomendação: são do programa do agente, e o
   Source Control serve para voltar atrás.
6. **Os tokens e o custo.** O uso conta no plano da pessoa e o dxtutor não o mede (decisão de 2026-12-05): fica.

## Riscos

- Os termos mudarem ou não permitirem o uso: a A0 é a porta; sem ela, nada sai numa versão.
- Um adaptador mudar o comportamento entre versões (o `claude-agent-acp` 0.117.1 escreve o disco sozinho): cada fatia
  diz a versão medida, e os testes com agentes falsos fixam o contrato do nosso lado.
- Confundir «a tua conta» com o custo do dxtutor: o painel diz de quem é a conta e que o uso conta no plano da pessoa.
