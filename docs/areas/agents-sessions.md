# Agentes externos, Sessions, pré-visualização, quotas, worktrees, «Precisa de ti», agendados e salto

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/agents`, `sessions`, `preview`, `quota`, `worktrees`, `inbox`, `schedules`, `jump`; ACP). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Agentes externos ao lado do Co-Dev (`src-tauri/src/agents.rs`, `ui-app/src/features/agents/`, 2026-12-04)

Decisão do dono (as capturas do Orca/Cursor/T3 Code são só referência: nunca os nomes nem o aspecto deles): as CLIs de
agentes de outros — Claude Code, Codex CLI, Gemini CLI, Aider, OpenCode — correm num terminal do dxtutor, na pasta
aberta ou numa worktree só delas, com estado e idade. Fase 1 de 4 (2: barra lateral por projecto; 3: resumo do diff no
chat; 4: pré-visualização localhost e quotas).
- **Regras no Rust:** só correm os programas do `agents::CATALOG` (ids que nunca são os dos fornecedores do Co-Dev),
  achados no PATH da shell de login; a UI manda o id, nunca uma linha de comando. `pty::spawn_agent` lança-o num PTY
  com o ambiente da shell de login e a máscara SEM retenção (é interactivo); a saída vai por um `Channel` só desse
  terminal (`on_data` do `agents_spawn`; `pty::Coalescer` junta os pedaços de 5 ms numa mensagem) e o código de saída
  vai no fim do MESMO canal (`{exit}`: uma mensagem de canal com mais de 8 KB chega por um `fetch`, depois de um evento
  emitido mais tarde) — nunca pelo `pty://data` global, que acorda todos os ouvintes da página. A worktree é a do `gitwork::codev` noutra
  base (`app_local_data_dir/agent-worktrees`, à parte das dos Co-Devs), num ramo NOVO `agent/<agente>-<n>`:
  `agents::next_key` salta as worktrees e os ramos que existem (um ramo antigo nunca é reaproveitado); criar só corre o
  comando aprovado; remover nunca força e o ramo fica. Comandos `agents_detect`, `agents_spawn`, `agents_worktree_plan`,
  `agents_worktree_create`, `agents_worktrees`, `agents_worktree_remove` (373).
- **O agente corre FORA da política, da sandbox e da redacção do dxtutor** (é o programa do fabricante, com a conta da
  pessoa): o diálogo partilhado mostra o comando exacto (os git da worktree e o programa) e o registo de auditoria
  (`agents.start`, `agents.worktree.remove`; feature `agents`) recebe-o antes e com o resultado — sem auditoria não corre.
- **UI** (A7/A8): `domain/agents.ts` (estado `working`/`quiet`/`done`/`failed` — «quiet» é o silêncio no terminal, nunca
  «à tua espera», as CLIs não o dizem —, idade, ordem, o comando mostrado), `application/agents-service.ts` (o caso de
  uso, o registo da saída para a vista o repor), `ui/terminal.ts` (um xterm por corrida no separador `xagent`; o MESMO
  nó volta ao `#ebody` em cada visita, como o `parkAgent`), `ui/strip-view.ts` (a faixa `#ag-agents` por cima do
  `#ag-msgs`, classes `agx-*`, nunca `.cdv-card`: os testes do Multi Co-Dev contam esses). A faixa só existe com uma
  corrida, uma worktree sobrada ou uma CLI instalada numa pasta aberta: no browser e nos goldens não aparece (nenhum
  golden mudou). Paleta: «Agents: Start an Agent…», «Agents: Show Running Agents». `services.agents` é para a barra
  lateral da fase 2.
- **As perguntas do agente (2026-12-26):** o cliente declara `clientCapabilities.elicitation.form` quando há a quem
  perguntar (`Host::elicits`); sem isso o adaptador do Claude Code desliga o `AskUserQuestion`. O `elicitation/create`
  segue o caminho dos formulários MCP (harness.md): `mcp::elicit::parse`, `codev-agent://elicit` com a sessão
  `codev-acp:<run>`, `codev_agent_elicit_reply` (validada outra vez; auditada como `agents`/`agents.acp.elicit.<acção>`, só
  os nomes dos campos). Na UI, um formulário só de escolhas (`formQuestions`: cada campo é uma pergunta, o
  `<campo>_custom` é a «Outra resposta») é um cartão na conversa dele; sem conversa ou com outros
  campos, é o diálogo `#mcp-elicit`. Espera como uma permissão; parar o turno cancela-a (`abandon`). Uma corrida só de
  leitura não a declara. Testes: `cargo test -p dxtutor-ide --lib acp_host::tests::a_question`, `tests/codev.question.test.ts`,
  `e2e/codev-acp-engine.e2e.ts`.
- **O cliente ACP (W4, `tutor_agent::acp`, `src-tauri/src/acp_host.rs`):** um agente que fala o Agent Client Protocol
  (o `AgentSpec.acp` do catálogo: `gemini --acp`, `opencode acp`, os adaptadores `claude-agent-acp` e `codex-acp`; o Aider
  não) corre sem terminal, na pasta aberta (nunca numa worktree). O cliente anuncia `fs.readTextFile`/`fs.writeTextFile` e
  nenhum terminal (ADR-0010 A3: medido a 2026-12-22, nenhum adaptador do catálogo chama `terminal/create`: os comandos
  correm na shell do agente e o primeiro aviso do Co-Dev di-lo); cada `fs/write_text_file` é diffado contra o disco pelo MESMO `HunkTracker` do Co-Dev, vai ao
  `acp://event` (`{run, kind: update|hunk|permission}`) e a UI dá-o à revisão de hunks do editor como a sessão `acp:<run>`
  (`codev/index.ts::externalHunks`: as decisões voltam ao `agents_acp_review`, nunca ao backend do Co-Dev); só os blocos
  aceites são escritos e o agente recebe erro quando nem tudo foi aceite. Fora da pasta, recusado. O `why` é o que o agente
  escreveu antes da chamada (`acp::Prose`). Permissões (`session/request_permission`) vão à pessoa (`agents_acp_permission`,
  a paleta com as opções dele; fechar = recusar; nunca «sempre» por ela). Arrancar só com a linha aprovada
  (`agents_acp_start` com `command`), auditada (`agents.acp.start`). **Um agente que escreve o disco ele próprio**
  (medido a 2026-12-15: o `claude-agent-acp` 0.117.1 NUNCA chama o `fs/write_text_file` e começa no modo `auto`, que não
  pergunta nada): a sessão nova passa ao modo que pergunta antes de cada edição (`acp::asking_mode`, `session/set_mode`
  `default`; recusado = a sessão não abre) e o pedido de permissão de uma edição com o seu `diff` vira a MESMA revisão de
  hunks (`acp::edit_of`/`edit_result`, `EditorWrites::review_edit`; um `oldText` encontrado uma vez, ou o ficheiro
  inteiro, senão é uma permissão simples): tudo aceite = `allow_once`, um bloco recusado recusa a edição inteira (o agente
  escreve-a toda de uma vez); quando a chamada acaba, `finish_edit` confere o disco (`hunk_applied`; outra coisa =
  `hunk_stale` + aviso `notice` `edit_differs`), e uma edição que acabou sem ninguém ser perguntado (as definições do
  agente deixam) é dita (`notice` `edit_unreviewed`). **GOTCHA:** o pedido de permissão é uma actualização da chamada já
  anunciada e pode não repetir o que ela disse (o `codex-acp` 2.17.0 só põe o `diff` no `tool_call`): o
  `RunHost::whole_call` completa-o com o anúncio antes do `edit_of`. Uma edição de vários ficheiros numa só chamada
  continua a ser uma permissão simples. **O que a shell do próprio agente escreve (2026-12-22, ADR-0010 A2d):** o estado da
  árvore (`bash_review::Before`) guarda-se quando uma chamada `execute` é anunciada (`tool_call`) e outra vez quando pede permissão; quando
  acaba (`completed`/`failed`), cada ficheiro de texto que mudou é reposto e proposto em blocos pelo mesmo `EditorWrites`
  (a revisão diz «mudou X pela shell (comando)»), espera-se a decisão no fio que lê o agente (o pedido seguinte dele fica à
  espera, como o turno do v2) e o agente lê o que ficou no início do pedido seguinte (`RunHost::take_notes`, em inglês). A
  UI diz-o (`notice` `shell_reviewed`, com o que ficou sem revisão; `shell_unreviewable` uma vez, numa pasta sem git com mais de 3000 ficheiros ou 48 MB).
  **GOTCHA:** o ACP não deixa emendar o resultado do comando: até ao pedido seguinte o agente julga que o ficheiro tem o
  que ele escreveu; um comando que corre antes de o dxtutor o ouvir não se revê (o «antes» já tem a escrita). O
  Claude Code anuncia uma edição e um comando na MESMA mensagem (A6.5, medido em 2026-12-22): o que a pessoa já decidiu
  entra no «antes» dos comandos ainda abertos (`RunHost::decided`), senão o bloco aceite voltava como do comando. A pasta
  aberta pode estar dentro de um repositório maior: os caminhos do `bash_review` são relativos à pasta (o `git status -z`
  dá-os do topo; tira-se o `--show-prefix` e lê-se o índice com `:./`) e o que o comando escreve fora dela não se revê.
  **Uma edição que acaba sem ninguém ser perguntado** (as
  definições do agente deixam) passa pelo mesmo caminho: o estado guarda-se no anúncio da chamada `edit` e, no fim, o
  ficheiro é reposto e proposto (`shell_reviewed` com `by: "edit"`); só quando o «antes» já tinha a escrita (o agente
  escreveu antes de o dxtutor ouvir a chamada) fica o aviso `edit_unreviewed`. **Sem atribuição a IA:** o `session/new`
  do Claude Code leva `_meta.claudeCode.options.settings.attribution = {commit: "", pr: ""}` (`acp_host::session_meta`;
  a opção `settings` do Agent SDK, medida no `claude-agent-acp` 0.119.1; os ficheiros da pessoa não mudam). NÃO coberto:
  o comando corre fora da sandbox (A3). Parar recusa o que esperava. Comandos
  `agents_acp_start/prompt/cancel/review/permission/stop` (397). Testes: `cargo test -p tutor-agent acp --test acp_client`,
  `cargo test -p dxtutor-ide --lib acp_host` (agentes ACP falsos em Python, um deles que escreve sozinho como o do
  Claude), `tests/agents.acp.test.ts`. **Com o agente real** (a conta da pessoa: gasta crédito): `DXTUTOR_REAL_ACP=<o
  comando do adaptador> cargo test -p tutor-agent --test acp_real -- --ignored --nocapture --test-threads=1`.
- **Uma issue no agente da conta (ADR-0010 G2a):** o `agents_acp_start` aceita `issue` (o Co-Dev
  só a dá fora de uma worktree). Com ela, o `RunHost` guarda o caminho, as linhas e o `+/−` de cada bloco (`Changed`) e,
  depois da linha da auditoria, grava os aceites como change sets da issue (`Wires.changes`,
  `acp_audit::project_changes`); uma falha é o `notice` `change_unlinked`, nunca uma recusa (a decisão já foi auditada).
  Numa edição que o agente escreve inteira, um bloco recusado recusa-a toda: nada se liga.
- **Uma issue numa worktree no agente da conta (ADR-0010 G2b):** o `agents_acp_start` aceita `worktree`/`project` e
  encontra a worktree pela issue (`commands::codev_agent::issue_worktree`, o mesmo do v2; nunca um caminho da UI). O
  agente corre lá (`current_dir`, a raiz dos blocos); a auditoria, a issue, as reservas e o MCP ficam na pasta aberta.
  `Wires.claims` reserva cada ficheiro antes da revisão (`acp_audit::project_claims`, claimant `acp:<corrida>`): recusado,
  não há revisão nem escrita, a linha é `denied` e o `notice` `claim_held`. GOTCHA: uma corrida aberta tem de contar como
  viva em TRÊS sítios — `claim_abandoned` (`acp_host::live_claimant`), `codev_worktree::session_in` e o `close_worktree` do
  v2 (`acp_host::running_in`) —, senão o v2 toma-lhe as reservas ou remove-lhe a worktree. O `stop_keeping` corre o
  `Wires.on_close` (`acp_audit::project_close`: as reservas voltam; a worktree limpa sai, sob o `worktree_lock`, auditada);
  o `stop_all` (sair da app) deixa todas as worktrees.
- **Uma corrida que só lê (ADR-0010 G2c):** `Wires.read_only` faz o anfitrião recusar sozinho cada
  `fs/write_text_file` (linha `denied`, `ONLY_READS`) e cada `session/request_permission` (o `reject_once`, auditado),
  sem eventos `hunk` nem `permission` para a UI. Só o `start_reviewer` (o revisor independente, multi-codev.md) a usa.
- **O que o dxtutor sabe, para o agente (ADR-0010 A4, `src-tauri/src/mcp_serve.rs`):** cada `session/new` leva o
  servidor MCP do IDE (`acp::McpStdio`: `dxtutor-ide mcp-serve --root <pasta> --data <dados da app> --agent <id>`, stdio;
  o `main.rs` decide antes da janela). Uma só ferramenta, `ide`, com SÓ as acções que lêem (`mcp_serve::allowed`: as do
  conjunto 13, o `spec.*` e as de nível `Read` do `ide_tool::ops`); o resto (`work.bind`, `incident.open/add/metrics`,
  `iac.plan`, `deploy.plan`, `runbook.check`) é recusado — um agente de fora não tem aqui o diálogo de aprovação. Cada
  chamada, recusadas incluídas, é uma linha da auditoria do Project (`acp`/`mcp.<acção>`, `agent <id>`); sem a linha não
  há resposta. O que volta passa pela redacção e pelos `.env` da pasta (vai para o modelo de outro fabricante). Testes:
  `cargo test -p dxtutor-ide --lib mcp_serve`, `--test mcp_serve` (o binário real arrancado por um agente ACP falso) e a
  parte `mcp` do passo `acpAuth` (o `gemini` falso do `selftest.sh` arranca o servidor que recebe).
- **Entrar na conta da pessoa (ADR-0010 A1):** um `auth_required` do ACP (-32000), ou as palavras do fabricante («Please
  run /login», «Invalid API key», «not logged in»…), no `initialize`, `session/new` ou `session/prompt`, dá
  `ACP_AUTH_REQUIRED: {agent, label, message, methods}` (`acp::is_auth_error`, `auth_methods`). No arranque pergunta o
  `roleChoice.signedOut`; a meio da conversa, o `acp-engine` mostra as palavras do agente (`acpAuthAgain`), chama o
  `services.agents.signIn` e a conversa fica, para a mensagem se enviar outra vez. Entrar corre num terminal do dxtutor a linha do catálogo (`AgentSpec.login`: o
  próprio programa e depois `/login` no Claude Code; o programa no Gemini CLI; `codex login`; `opencode auth login`; o
  Aider não tem) — o Rust reconstrói-a e recusa outra que não a aprovada, com o diálogo partilhado e a auditoria
  (`agents.login`). **O dxtutor nunca chama `authenticate` nem lê, guarda ou passa os tokens da conta.** Testes: o
  agente falso que recusa até entrar (`--test acp_client`, `acp_host`), `tests/codev.acp-engine.test.ts` e o passo `acpAuth`
  do auto-teste (só com o `gemini` falso do `scripts/selftest.sh`).
- **Os agentes ACP nas Definições (ADR-0010 C1, `src-tauri/src/agents_setup.rs`, `setup-service.ts`, `ui/config-view.ts`):**
  a página das Definições (`features/codev.ts`) só dá o sítio (`services.agents.config(host)`). O comando de instalação é
  o do catálogo (`agents::Recipe`: a linha, a página oficial, o programa de que precisa); a UI manda o id, a parte
  (`cli`/`acp`) e a linha aprovada, que o Rust compara. Corre na pasta pessoal, nunca na do projecto. O estado da conta é
  só o código de saída do comando do fabricante e o `state` do `auth/status`: o que imprimem não se lê. O teste
  (`agents_acp_test`) nunca manda um `session/prompt`. As escolhas (`acp-agents.json`, 0600) entram em `Wires.options`; o
  modo não se escolhe. **GOTCHA:** um agente novo no catálogo leva a página oficial onde o comando está escrito, e o
  `~/.local/bin` entra no fim do PATH (`agents::env`), senão o que um script instala só aparece ao reiniciar a app.
  Testes: `cargo test -p dxtutor-ide --lib agents`, `tests/agents.setup.test.ts`, passo `acpSetup`.
- **Um agente ACP da própria pessoa (ADR-0010 C3, `agents_setup.rs`):** vive em `<config>/acp-agents.json` (`own`), com o id
  `own-<nome>`; o `agents::spec`/`detect` juntam-no ao catálogo, por isso o resto da app trata-o como os outros. **Nunca** se
  lê de um projecto, nunca tem variáveis de ambiente, e o `check` não lhe corre `--version` (a pessoa aprovou a linha dele, não
  essa). Na UI, `cli.own` tira a instalação e o terminal simples: só se usa no chat do Co-Dev. O formulário desenha-se uma vez,
  fora da lista que se redesenha, para não se perder o que se escreve.
- **O agente de um papel não está pronto (ADR-0010 C2, `codev/application/role-choice.ts`):** o `engineForRole` dá o que
  a pessoa ESCOLHEU, instalado ou não; o `routedGateway` passa-o ao `roleChoice.resolve` antes de começar, e ao
  `signedOut` quando o arranque recusa por falta de conta (o erro traz `signIn: <id>`). Quem escolhe é a pessoa; nunca se
  passa calado para outro agente nem para o modelo com chave. O revisor faz o mesmo em `services.codevReview.ready()`,
  antes de o plano se ler. Testes: `tests/codev.role-choice.test.ts`, passo `acpRoles`.
- **Cada decisão sobre os blocos fica na auditoria (ADR-0010 A2b, `src-tauri/src/acp_audit.rs`):** `acp`/`hunks.review`
  com o ficheiro, `agent <id>: N accepted, M rejected`, o desfecho (`allowed`, `partial`, `denied`) e quem decidiu. A
  linha escreve-se ANTES de o texto aceite chegar ao disco; se a base não abre, a alteração é recusada (só uma corrida
  parada, que não escreve nada, segue sem ela). O ponto é o `wait_review` do
  `acp_host`. Um host novo passa o `Wires { emit, log }`.
- **A resposta a uma permissão simples também (A2c):** `acp`/`permission`, com o tipo, a opção escolhida (um «sempre» diz-se
  como tal), o título, o comando (`rawInput.command`) e o ficheiro. Escreve-se ANTES de a resposta chegar ao agente: se não
  se puder escrever, um «sim» passa a «não» (o `reject_once` do agente, senão cancelado) e a conversa di-lo
  (`permission_unrecorded`); um «não» segue. Os segredos tapam-se antes de cortar o texto, para o corte não deixar meio.
- **O ACP não tem chat próprio (ADR-0010 A8, 2026-12-29):** o separador `xacp` da W4 saiu. «+ Agente › No chat do Co-Dev»
  (`startFlow`, `features/agents/index.ts`) chama `services.codev.useAccount(id, label)`: recusa a meio de um turno, liga o
  `dx2.codevAcp`, põe o `dx2.codevEngine`, começa outra conversa se a aberta é de outro motor e põe o cursor na caixa. Nada
  corre até à primeira mensagem. Um agente próprio (C3), que não tem terminal, vai directo. **Não voltar a criar uma vista
  de conversa fora do Co-Dev.** Testes: `tests/agents.acp.test.ts`, `e2e/codev-acp-engine.e2e.ts`, passo `acpAuth`.
- **O Co-Dev num agente da conta (ADR-0010 A2, `codev/application/acp-engine.ts`):** com o interruptor «Agentes da tua
  conta (experimental)» (`dx2.codevAcp`) o menu do modelo oferece os agentes instalados que falam ACP; escolhido um
  (`dx2.codevEngine`), `routedGateway` abre as conversas nele (`codev-acp:<run>`); só uma conversa guardada do
  agente v2 volta ao v2. Os mesmos `agents_acp_*`, o mesmo arranque aprovado e auditado. **GOTCHA:** o
  `acp://event` tem um só ouvinte, o Co-Dev, que ignora as corridas que não abriu — um segundo tem
  de fazer o mesmo. **GOTCHA:** a revisão do editor encontra um bloco pelo id (`<chamada>:<n>`), por isso as chamadas revistas
  numeram-se uma vez por processo (`acp::NEXT_CALL`), não por corrida: duas conversas seguidas que começavam ambas em
  `acp-1` mandavam a decisão da segunda à primeira (o passo `acpShell` depois do `acpEngine` mostrou-o, 2026-12-22). Uma permissão responde-se com `allow_once`/`reject_once`, nunca «sempre»; o uso não é medido (sem
  `usage`), e a conversa diz no 1.º turno que conta no plano da pessoa. **O 1.º pedido leva o contexto do IDE**
  (`domain/acp-engine::acpIdeContext`, A2d): a pasta aberta, mudar ficheiros só pela ferramenta de edição dele (vem em
  blocos), nunca pela shell, e a ferramenta `ide` do servidor `dxtutor`; o que a pessoa vê na conversa é só o pedido dela.
  **O diff do turno (A2e, `src-tauri/src/acp_turn.rs`):** o `prompt` do `acp_host` escreve a árvore de trabalho antes de o
  pedido sair e depois de acabar (também parado ou falhado; nunca no revisor só de leitura) e compara-as com o mesmo
  `Checkpoints` do v2, por `mark` (sem commit nem ref: não há volta atrás). A linha «N ficheiros alterados» e o painel são
  os do v2. **GOTCHA:** a página PEDE-O (`agents_acp_turn_diff`) quando o `agents_acp_prompt` responde, em vez de o
  receber por evento: o evento e a resposta do comando não têm ordem garantida, e o turno fecha com a resposta.
  **As ferramentas do dxtutor (A9, `src-tauri/src/acp_tools.rs`):** o /backlog, o /project, o /debug, o /pricing e a
  arquitectura abrem a corrida com o seu âmbito (`tools`: `backlog`, `debug`, `pricing`, `architecture`). A app abre um
  `Gate` por corrida em `127.0.0.1`, com um segredo ao acaso que chega ao `mcp-serve` pelo ambiente (nunca pela linha de
  comando); o `mcp-serve` só passa as chamadas. As regras estão no `Gate`: só durante um turno, a `Policy` do Co-Dev decide
  (`debugger start` pergunta em todos os modos; o Manual pergunta o que não é leitura), a linha de auditoria antes de
  correr, segredos tapados. As instruções do comando (`extensions::expand`) vão ao agente antes do pedido (`recipe`), com a
  tradução dos nomes das ferramentas; por isso o `/spec`, o `/reverse` e os comandos do projecto também chegam explicados. O
  âmbito fica com a conversa guardada, e retomá-la devolve-lhe as ferramentas. **Uma ferramenta nova para o agente da conta
  entra aqui, nunca no `mcp-serve` sem regras.** O que fica sem par (as acções do `ide` que mudam, os modos) está no
  ADR-0010 («Paridade com o agente v2»). Testes: `cargo test -p dxtutor-ide --lib acp_tools`, o passo `acpTools`, `tests/codev.acp-engine.test.ts`,
  `e2e/codev-acp-engine.e2e.ts` e os passos `acpEngine` (o `gemini` falso responde ao `session/prompt`; o contexto no 1.º
  pedido) e `acpShell` (ele muda um ficheiro pela própria shell).
- Testes: `cargo test -p dxtutor-ide --lib agents::` (um repositório real: ramo novo, ramo antigo saltado),
  `tests/agents.test.ts` e o passo `agents` do auto-teste (um `claude` FALSO numa pasta `dxtutor-fake-agent` do PATH —
  o `scripts/selftest.sh` põe-no; sem ele o passo não corre, para nunca lançar o verdadeiro).

## A barra lateral «Sessions» (`ui-app/src/features/sessions/`, 2026-12-04)

Fase 2 da mesma decisão (Orca/Cursor/T3 só como referência). Uma vista da barra de actividade (`sessions`, ícone
`layers`, depois do Co-Dev no `boot6`) com, da pasta aberta: cada projecto do workspace (H2) → os checkouts onde se
trabalha (a pasta principal no ramo em uso, «primary»; as worktrees dos Co-Devs e dos agentes) → as conversas do Co-Dev
e os agentes externos, com ponto de estado, modelo/agente e idade. Feature tipada (A7/A8), sem comandos novos.
- **Os donos dizem o que corre, no acto:** `services.codevWork` (registado no `features/codev.ts`: as sessões da faixa
  «Co-Devs» com o pedido, o modelo e as horas do mapa de agentes, as issues à espera, as worktrees `codev_worktrees`;
  `show(id)` mostra a conversa no painel) e `services.agents` (+ `leftovers`). `domain/tree.ts` (PURO) arruma: uma
  conversa vai para o projecto da issue, um agente para o projecto da pasta onde corre (a raiz, numa worktree); primeiro
  o que precisa da pessoa, depois o que trabalha. Uma conversa vazia (nunca correu, sem issue) não aparece.
- **Uma sessão são duas linhas (2026-12-23):** o nome por cima; por baixo o estado por palavras («needs you», «working») e o modelo; a idade à direita.
  Na linha única, o modelo e a idade deixavam ~60 px ao nome, e o estado era só a cor do ponto. Os ícones são os da app (`svg`), não caracteres.
- «Por ler» (negrito): acabou depois da última vez que se abriu; a conversa à vista nunca está por ler. O contador da
  barra de actividade conta as decisões à espera. O que está aberto/fechado e o filtro «só o activo» não se gravam.
- Redesenha-se no máximo a cada 50 ms (o mapa de agentes muda a cada evento) e de segundo a segundo enquanto algo
  trabalha, só com o painel à vista. Nenhum golden mudou (o painel não entra neles).
- Testes: `tests/sessions.test.ts` e a parte «sessions» do passo `agents` do auto-teste (o agente falso aparece na
  worktree dele e o clique abre o terminal).

## A pré-visualização localhost (`ui-app/src/features/preview/`, 2026-12-05)

Fase 4a da mesma decisão (Orca/Cursor/T3 só como referência; as quotas por fornecedor são a 4b). Um separador do
editor (`kind: "preview"`) com a página que um servidor DESTA máquina serve. Feature tipada (A7/A8), sem comandos novos.
- **Que endereços** (`domain/url.ts`, puro): só http/https em `localhost` ou `127.0.0.1`, escritos como num browser
  (`3000`, `:5173/admin`, `localhost:8080`); `0.0.0.0` e `[::1]` passam a `localhost`; sem utilizador nem palavra-passe.
  O CSP da app diz o mesmo: `frame-src http://localhost:* http://127.0.0.1:* https://localhost:* https://127.0.0.1:*`
  (`tauri.conf.json`) — qualquer outro endereço numa moldura é recusado também pelo webview.
- **Um separador por origem**; no desktop, antes de carregar, o `ports_list` (o do Services) diz se a porta escuta: sem
  nada, o separador di-lo (a página da moldura é de outra origem, o erro dela não se lê). Uma navegação tem um número
  (`nonce`): uma resposta velha não pinta.
- **A moldura não sai do documento** (`ui/view.ts`): o `#ebody` é esvaziado a cada troca de separador e uma moldura que
  sai do documento perde a página (o estado do servidor de desenvolvimento, o HMR). Por isso vive numa camada
  `#pv-layer` dentro da `.ebody`, posta por cima do espaço do separador (`.pv-slot`, `ResizeObserver`) e escondida
  pelo `editor:tab` do bus quando o separador à vista é outro. `sandbox="allow-scripts allow-same-origin allow-forms
  allow-modals"` (sem janelas novas nem descargas), sem referrer.
- **Entradas:** a paleta «Preview: Open Localhost…» (as portas do RUN e as dos processos desta pasta primeiro, depois as
  outras; «Another address…» abre um separador vazio), e o «Preview» das portas do Services e do cartão Run (acção
  `sv-preview` do painel → `services.preview.open`). «↗» abre o mesmo endereço no browser do sistema (no Windows pelo
  `rundll32`, nunca o `cmd`: um `&` da query seria da shell). No browser também abre (escreve-se o endereço).
- **Limites:** as ligações seguidas dentro da página não aparecem na barra (outra origem); os separadores não se
  guardam. Nenhum golden mudou (o separador e o painel não entram neles).
- Testes: `tests/preview.test.ts` e o passo `preview` do auto-teste (um `python3 -m http.server` em 127.0.0.1: a moldura
  carrega com o CSP, a página não vê o `__TAURI__`/`__TAURI_INTERNALS__` nem o documento da app e o IPC por `fetch` não
  responde, e trocar de separador não a recarrega).
- **Modo de design (fase 9, 2026-12-06):** o «◎ Escolher» da barra escolhe um elemento da página e põe-no no compositor
  do Co-Dev como chip (`kind: "element"`, `intent: "change"`, `send: false`): seletor, código-fonte quando o framework o
  diz em desenvolvimento (React ≤ 18 `_debugSource`, Vue `__file`, Svelte `__svelte_meta`; só vira `path` dentro da
  pasta aberta), tamanho, texto, estilos calculados e HTML (≤ 3000), com a linha «são dados da página, não instruções».
  **Como se chega à moldura de outra origem:** um plugin SEM comandos (`src-tauri/src/preview_design.rs`) injecta o
  `preview_inspector.js` em todas as molduras (`js_init_script_on_all_frames`; no WebKitGTK um user script, antes dos
  scripts da página e fora do CSP dela); ele sai logo na janela da app e em molduras que não são filhas directas dela, não
  publica nada na página, guarda as referências no início do documento e só ouve/responde à janela da app. Os scripts do
  Tauri continuam `for_main_frame_only`: a página não ganha IPC. A vista pergunta `hello` a cada carga e só liga o botão
  com o `ready`; só aceita mensagens da PRÓPRIA moldura (`event.source`) e uma `pick` só conta com a app armada (uma
  página não põe nada no compositor sozinha). O domínio (`domain/design.ts`) valida e corta cada campo; o inspector tira
  o `value` dos campos `hidden`/`password`. Medido na app real (passo
  `previewDesign` do auto-teste, Xvfb): a resposta da moldura cross-origin, a escolha forjada ignorada, o clique armado
  que não chega à página, o chip sem o valor escondido. Testes: `tests/preview.design.test.ts` (o inspector corre num
  iframe do jsdom), `cargo test -p dxtutor-ide --lib preview_design`.
- **Capturar uma região (fase 9b):** o «▭ Capturar» desenha um rectângulo numa camada da APP por cima da moldura
  (`.pv-region`; a página não recebe os cliques; um clique sem arrastar = a moldura inteira; Esc cancela;
  `domain/capture.ts`) e a camada sai dois quadros antes da fotografia. `preview_snapshot(region, viewport)`
  (`commands/preview.rs`, async, o comando 386): o `WebViewExt::snapshot` do WebKitGTK da parte VISÍVEL da janela
  (dentro do `with_webview`, à espera num `spawn_blocking`, 10 s), cortada pela região em píxeis do ecrã (`k = largura da
  imagem ÷ largura CSS`), ARGB32 pré-multiplicado → RGBA, o lado maior ≤ 1600 e o PNG ≤ 3,75 MB (o `MAX_IMAGE_BYTES` do
  H5c; reduz para metade até caber) — tudo puro em `preview_design.rs` (`crop_of`, `rgba_of_argb32`, `fit`, `png_shot`).
  **No macOS (2026-12-27)** é o `takeSnapshot` do WKWebView, desenhado num bitmap sRGB já cortado (o ecrã de um Mac é P3)
  no mesmo ARGB32, e o resto é igual. No Windows, `PREVIEW_SNAPSHOT_UNSUPPORTED` e o botão não aparece. GOTCHA: pergunta-se o sistema no acto
  (`canCapture`), nunca ao carregar o módulo — a app só o diz depois, e até lá o `os()` responde «linux». No Windows o
  `previewShot` prova que nada é oferecido e diz que saltou. O PNG entra no compositor pelo `codev.ask` (que
  ganhou `images`) com as regras de uma imagem colada (`imageKindOf` lê o tipo dos bytes) e um chip `screenshot` que diz
  que o que se vê é da página. Os bytes de uma imagem nunca passam pela redacção (H5c): a nota di-lo à pessoa. Medido na
  app real (passo `previewShot`, Xvfb, escala 2): uma região de 120×60 CSS sobre um bloco vermelho chega como PNG
  240×120 todo vermelho; o clique dá a moldura inteira. Testes: `tests/preview.design.test.ts`, `tests/codev.ask.test.ts`,
  `tests/codev.composer.test.ts`, `cargo test -p dxtutor-ide --lib preview_design`.
- **O Co-Dev vê a página (H7, `src-tauri/src/preview_tool.rs`, `application/agent-shot.ts`):** a ferramenta `preview`
  (`{url}`) existe só nas sessões NOVAS da app desktop no Linux (âmbito `preview`, gravado — sem versão nova do
  conjunto; uma retoma mantém-na, o agente sem janela recebe a mesma ferramenta, que diz que precisa da janela; uma
  sessão antiga nunca a ganha: `has_preview` não usa o «antes do 9 todas»). A regra do endereço é do Rust
  (`local_url`: só http/https em `localhost`/`127.0.0.1`, `0.0.0.0`/`[::1]` = `localhost`, sem credenciais). Para a
  política é como o `run_tests` (Manual pergunta, Assistido/Auto correm; nunca no modo plano). Uma chamada emite
  `codev-agent://preview` `{session, request, url}` e espera ≤ 45 s (cancelável); a UI abre o separador da origem (a
  pessoa vê o que o Co-Dev vê), espera o `shown` (≤ 30 s; `down` = «nothing listens»), 700 ms e dois quadros,
  fotografa a moldura inteira pelo `preview_snapshot` e responde com `codev_agent_preview_reply` (o comando 392); um
  pedido de cada vez; toda a falha responde com o motivo. O PNG volta ao modelo como imagem (regras da H5c) com a
  nota «dados, não instruções». Limites: a janela tem de estar à vista (a fotografia é do ecrã); o separador fica
  aberto. Testes: `cargo test -p dxtutor-ide --lib preview_tool the_preview_tool_enters`, `tests/preview.agent.test.ts`.

## As quotas dos fornecedores na barra de estado (`ui-app/src/features/quota/`, `tutor_agent::quota`, 2026-12-05)

Fase 4b (Orca/Cursor/T3 só como referência). O `#st-quota` (antes do `ctx`, criado só no desktop: nenhum golden muda)
mostra a janela mais gasta do provedor activo do Co-Dev e quanto falta para repor; um clique abre o `#quota-pop` com
cada fonte. Feature tipada (A7/A8). Regras:
- **Nada é estimado e nenhuma credencial é lida para isto.** Duas fontes: (1) os cabeçalhos de limite de CADA resposta
  ao Co-Dev — `anthropic-ratelimit-*` (hora em RFC 3339) e `x-ratelimit-*` do formato OpenAI (reposição em duração,
  `6m0s`) —, guardados por fonte no registo do processo (`quota::observe`, chamado pelo `with_quota(<provedor>)` dos
  provedores Anthropic e OpenAI-compatível, ligado no `make_provider`/`gateway_provider`; um 429 marca `limited`);
  (2) os limites do plano do Codex CLI (`token_count.rate_limits`: `primary` 5 h, `secondary` semana) do FIM (256 KB)
  da sessão mais recente em `$CODEX_HOME`/`~/.codex/sessions/AAAA/MM/DD/rollout-*.jsonl`, com ≤ 8 dias
  (`quota::codex_latest`; os `.zst` não se lêem). O Claude Code e o Gemini CLI não gravam o uso do plano nesta
  máquina: «não reportado» (decisão desta sessão: nunca ler o token OAuth de outro programa para o perguntar).
- O comando `quota_status` (`commands/llm_policy.rs`, async) junta as duas. A UI lê-o no arranque, no fim de cada volta
  (`agent:run` com `active: false`) e de minuto a minuto (uma leitura de cada vez; uma falha mantém o que se sabia);
  `agent:provider` só redesenha. Uma janela cuja hora já passou conta como reposta (0 %); um 429 por repor ganha a barra.
- GOTCHA-A8: a palavra `window` nem em texto — o parâmetro das mensagens é `{span}` e as janelas dizem «limit».
- Testes: `cargo test -p tutor-agent quota` e `tests/quota.test.ts`.

## Worktrees prontas a usar (`tutor_eval::gitwork::setup`, `ui-app/src/features/worktrees/`, 2026-12-05)

Fases 5a e 5b (Orca/Cursor/T3 só como referência). Uma worktree nova (do Co-Dev, Multi Co-Dev fase 3, ou de um agente
externo) recebe da árvore principal, além do checkout, o que a PESSOA configurou para o repositório: caminhos a ligar
(`node_modules`, um venv) e ficheiros a copiar (`.env`). Regras (no Rust, com testes contra repositórios reais):
- **O setup é da pessoa, nunca do projecto:** `app_config_dir/worktree-setup.json`, por `codev::repo_id` (os 12 hex do
  SHA-256 do common dir). Comandos `worktree_setup_get`/`_save` (`commands/codev_worktree.rs`, só escrevem esse ficheiro);
  editor «Worktrees: Configure Setup…» na paleta (`features/worktrees`, A7/A8).
- **Entra no plano aprovado:** `codev::plan_with`/`create_with` com `Options {from, setup}` (o `plan`/`create` antigos são
  os de omissão); cada ligação/cópia é uma linha do `command` (`ln -s --`, `cp -p --`, e a linha do `info/exclude`), por
  isso a criação só corre com as MESMAS opções do plano aprovado. O host lê-as em `worktree_setup::options` nos quatro
  comandos (`codev_worktree_plan/create`, `agents_worktree_plan/create`).
- Só caminhos relativos ao topo, sem `..` nem `.git`, que existem na árvore principal e que o git IGNORA (um versionado
  vem com o checkout); uma cópia é um ficheiro normal ≤ 1 MB, nunca através de uma ligação. O resto fica em `skipped`
  com o motivo. Nada que o checkout já tenha é substituído.
- GOTCHA-ligação: um padrão só de pastas (`node_modules/`) não apanha uma ligação simbólica — a worktree ficaria suja e
  nunca sairia limpa. Cada caminho ligado entra uma vez, ancorado (`/node_modules`), no `info/exclude` do repositório
  (partilhado pelas worktrees; a árvore principal já o ignorava).
- Um `.env` copiado é aprendido pela redacção (`learn_root` da pasta de destino). Na sandbox do Co-Dev só a worktree é
  gravável: através de uma ligação lê-se, não se escreve.
- **«A partir de»:** `from` (ramo, tag ou commit) só para um ramo NOVO; o plano resolve-o para o commit exacto. O
  escolhedor é um só (`services.worktrees.chooseFrom`, o `git_refs`: o actual, os locais, os remotos, as tags): os agentes
  depois de «Numa worktree nova», o Co-Dev (5b) antes da aprovação de uma worktree com ramo novo (`prepare` planeia outra
  vez com o `from`; fechar a lista não começa a issue). O diálogo do Co-Dev mostra também o setup e o ponto de partida
  (`approvalList`).
- **Criação em fundo (5b):** `codev::create_with_progress` diz cada passo a um callback (`Progress {step, total, line,
  state: running|done|present|failed, error}`; a linha é a do comando aprovado); o anfitrião (`codev_worktree::
  create_reporting`, `agents_worktree_create`) emite `worktree://progress` com `owner` (`codev`/`agent`), `root`, `key` e
  `project`. Na UI, o cartão `#wt-progress` (`features/worktrees`: `domain/progress.ts`, `application/creations.ts`,
  `ui/progress-view.ts`) mostra os passos; uma falha espera pela pessoa (`services.worktrees.fail` → «Tentar outra vez» =
  o MESMO comando aprovado, que o Rust volta a planear e recusa se o repositório mudou; «Cancelar» = não começa). Uma
  criação acabada sai sozinha, salvo se parte do setup falhou (fica até «Fechar»). Sem o cartão (testes, browser), uma
  falha só se diz, como antes. O `lock` das sessões continua: outra issue espera que esta worktree esteja pronta.
- Testes: `cargo test -p tutor-eval gitwork::`, `cargo test -p dxtutor-ide worktree_setup codev_worktree agents::`,
  `tests/worktrees.test.ts`, `tests/worktrees.progress.test.ts`, `tests/agents.test.ts` e `tests/codev.worktrees.test.ts`.

### A vista dos recursos e a limpeza (fase 10b, `gitwork::resources`, `src-tauri/src/worktree_resources.rs`, 2026-12-07)

«Worktrees: Manage Worktrees…» abre o `#wt-res` (só desktop: nenhum golden muda) com CADA worktree do repositório
(`git worktree list`: a principal, as do Co-Dev, as dos agentes — pela pasta de cada um, `codev::repo_dir` — e outras):
tamanho (`resources::size_of`, sem seguir ligações, ≤ 400 000 entradas → `partial`), alterações por commitar, último
commit e última mudança (o índice da worktree e os ficheiros por commitar), a issue e a sessão Co-Dev, e os processos
cujo `cwd` está nela (`tutor_eval::procinfo`, Linux e macOS; o mais interior ganha; nunca a IDE nem os antepassados). Comandos (389):
- `worktrees_overview(root)` (só leitura); `worktree_remove(root, path, command, decided_at)`: só uma worktree ligada do
  `git worktree list`, com o comando aprovado (`resources::remove_path`: `git worktree remove`, nunca `--force`; `prune`
  sem pasta; alterações por commitar mantêm-na; o ramo fica); recusa com sessão Co-Dev ou processos lá dentro; uma do
  Co-Dev vai pelo `codev_worktree::remove` (o registo da issue), as outras pelo `board::audited` (`worktree.remove`).
- `worktree_sleep(root, path, targets: [{pid, start}])`: «adormecer» = SIGTERM só aos processos aprovados, cada um
  verificado outra vez (pid + hora de arranque, `procinfo::Info::start`, ainda lá dentro), espera ≤ 5 s; a worktree fica;
  auditado (`worktree.sleep`) com as linhas de comando. Noutros sistemas recusa.
- `board::audited`/`board::audit_for` são o auxiliar partilhado («sent» antes — sem ele nada corre — e o resultado);
  os agendamentos (10a) usam-no também.
- Testes: `cargo test -p tutor-eval gitwork::resources`, `cargo test -p dxtutor-ide --lib -- worktree_resources`,
  `tests/worktrees.resources.test.ts`.

## A caixa «Precisa de ti» (`ui-app/src/features/inbox/`, `commands/notify.rs`, 2026-12-06)

Fase 6 (Orca/Cursor/T3 só como referência). Uma lista do que espera pela pessoa: decisões/perguntas e hunks por rever
do Co-Dev, worktrees que falharam, paragens da autonomia, agentes externos acabados ou calados (30 s sem saída) e turnos
acabados numa conversa que não está à vista. Feature tipada (A7/A8); o `#st-inbox` (antes do `#st-ctx`) e o
`#inbox-pop` só existem no desktop (nenhum golden muda).
- **A lista não guarda estado dos donos:** lê-os no acto — `services.codevWork.slots()` (o `asks` de cada sessão:
  `decision`/`review`), `services.agents`, `services.worktrees.failures()` e `services.integration.stops()` (o
  `autonomy-service` guarda a ÚLTIMA paragem por issue que espera por uma pessoa; `paused`/`already_reviewed`/`running`
  não contam; um passo `ok` ou abrir o painel da issue esquece-a) — e o `buildInbox` (puro) arruma pela urgência. A
  feature avalia por último (último import do `main.ts`) e subscreve-os num `setTimeout(0)`.
- **Ids que mudam quando o evento se repete** (o fim do turno, a tentativa, a hora da paragem, a última saída): um id
  novo é uma chegada. O que já estava no primeiro `refresh` não notifica; as chegadas juntam-se 1,5 s numa notificação,
  só sem foco na app e com a preferência `dx-inbox-notify` ligada.
- **`notify_desktop(title, body)`** (async): programa fixo — `notify-send --app-name=dxtutor -- …` no Linux/BSD,
  `osascript` com o texto nos argumentos do `on run` no macOS, nada no Windows (`false`) —; o texto passa pela redacção
  (`tutor_protect::redact::current()`), é cortado (80/300, 4 linhas) e nunca começa por `-`.
- GOTCHA-A8: a palavra `window` nem nas mensagens (a preferência diz «quando o dxtutor está em segundo plano»).
- Testes: `cargo test -p dxtutor-ide --lib commands::notify`, `tests/inbox.test.ts` e o caso das paragens em
  `tests/integration.autonomy.test.ts`.

## Os agentes agendados no painel (`ui-app/src/features/schedules/`, `commands/schedules.rs`, 2026-12-06)

Fase 10a (Orca/Cursor/T3 só como referência): o painel dos agentes agendados do H6c (`src-tauri/src/schedule.rs`).
«Agents: Scheduled Agents…» na paleta abre o `#sched` (só desktop: nenhum golden muda). Feature tipada (A7/A8).
- **As regras continuam no Rust** (`schedule.rs`): o agendamento é da PESSOA (`schedules.json` da config), um timer do
  `systemd --user` ou, no macOS, do launchd (abaixo); `Env` (config, dados, quem guarda os timers, a pasta deles, o
  `systemctl`/`launchctl`, o binário) deixa os testes usar um falso. `plan` valida e devolve o agendamento (id =
  `nome-<created hex>`), os ficheiros (`files`) e os comandos sem escrever nada;
  `add_planned` instala o plano aprovado com o MESMO `created` (até uma hora; depois, agora); `set_paused` só grava a
  pausa se o systemd aceitar (`disable --now`/`enable --now`); `start` = `start --no-block` do serviço (a mesma execução
  do timer, sem prender a app); `status` lê `list-timers`/`list-units` em JSON (µs → ms) e as 10 últimas execuções
  (resultado mascarado e cortado). Estados: `scheduled`, `running`, `paused`, `missing` (as unidades sumiram).
- **Comandos** (`commands/schedules.rs`, 385): `schedules_status`, `schedule_plan(root, input)`, `schedule_add(root,
  input, created)`, `schedule_remove(id)`, `schedule_pause(id, paused)`, `schedule_run(id)`; cada acção vai ao registo de
  auditoria da pasta do agendamento (`schedules`/`schedule.<acção>`) antes (sem auditoria não corre) e com o resultado.
- **UI:** acrescentar = plano → diálogo partilhado com os comandos e as unidades → `add` com o `created` do plano;
  remover e correr agora pedem aprovação (custam crédito ou apagam); pausar/retomar não (voltam a um estado aprovado).
  Modelos só de leitura (`domain/schedules.ts::TEMPLATES`). Relê de 5 em 5 s com o painel aberto.
- **Os comandos são do Rust** (`commands_of`): o diálogo, a auditoria e o plano mostram as mesmas linhas (`runCommands` e
  `removeCommands` em cada item do `status`); a UI não sabe se é systemd ou launchd.
- **No macOS, launchd (`schedule/launchd.rs`, 2026-12-27):** um `~/Library/LaunchAgents/dxtutor-agent-<id>.plist` com
  `StartCalendarInterval`. O launchd carrega tudo o que está nessa pasta ao entrar na sessão, por isso pausar é `disable` E
  `bootout`. O `bootout` mata uma execução a meio: com o agente a correr, pausar e remover recusam. O launchd não diz a
  próxima hora: calcula-se do `when` em hora local; a última é a da última execução guardada. O PATH de um agente do
  launchd é só o do sistema: o `run_now` troca-o pelo da shell de login.
  Limites: com o Mac desligado a hora perde-se (a dormir, corre ao acordar); um agente em pausa não se corre sem o retomar.
  GOTCHA: o macOS verifica um executável novo no 1.º arranque (medido: 10–18 s sob carga com PID e sem nada a correr; o 2.º
  é imediato): um teste com o launchd verdadeiro espera por isso.
- Testes: `cargo test -p dxtutor-ide --lib schedule`, `--test headless_agent`, `tests/schedules.test.ts`, o passo
  `schedules` (só lê e planeia) e, à mão num Mac, `cargo test -p dxtutor-ide --lib -- --ignored the_real_launchd`.
- **Checklist do dono (macOS, app em Aplicações, gasta crédito):** agendar um pedido curto numa pasta de Documentos, «Correr
  agora», e ver se o macOS pede acesso à pasta ou às chaves, se a execução acaba «done» e se a notificação aparece.

## O custo e a qualidade dos agentes (`ui-app/src/features/costs/`, `src-tauri/src/agent_turns.rs`, 2026-12-31)

O separador «Agents: cost and quality» diz, por agente e modelo, os turnos, os tokens, o custo, os turnos certos à primeira
e o retrabalho. Os dados são os do projecto aberto, na tabela `agent_turns` (migração 27), nos últimos 7, 30 ou 90 dias.
- **Um turno conta-se uma vez**, com os sub-agentes dele dentro. Escreve-o o `codev_agent/turn.rs` (o Co-Dev) e o
  `acp_host.rs::keep_turn` (os agentes da conta da pessoa).
- **Certo à primeira** é o turno que escreveu código sem blocos recusados, reparações, verificações a falhar nem reposição.
  Um turno que só responde não é julgado. Com menos de 5 turnos julgados não há comparação nem conselho.
- **O custo é o preço dos tokens na API.** Com uma assinatura a pessoa não o paga: serve para comparar. Um modelo sem preço
  (o Codex não o diz) fica fora dos totais, e o ecrã di-lo. Nunca se inventa um preço.
- Testes: `cargo test -p tutor-board --lib turns`, `cargo test -p dxtutor-ide --lib agent_turns::`, `tests/costs.test.ts`.

## Os parâmetros de custo do Co-Dev (`Tuning`, `codev/domain/tuning.ts`, 2026-12-31)

Definições › Custo e desempenho: o esforço, o modelo leve na pesquisa, o esforço dos sub-agentes, o limite em dólares e em
pedidos por turno, o que se guarda da saída de uma ferramenta e quando a conversa se resume. Os três perfis põem tudo de uma vez.
- Vale para as conversas novas: a sessão guarda o `Tuning` com que nasceu. O `within_limits` corrige o que a página manda.
- Um campo vazio é o valor do harness. Não vale para os agentes da conta da pessoa, que têm o modelo e o esforço deles.
- Os mesmos valores existem sem janela: `--max-cost`, `--max-requests`, `--result-chars`, `--compact-at`, `--subagent-effort`.
- Medido com o `qwen3.5:9b` em Ollama, 3 vezes cada: guardar 8 000 caracteres em vez de 30 000 gastou menos 30 % de tokens de
  entrada em duas corridas e mais 16 % na outra (o modelo pediu o resto). Mais curto não é sempre mais barato.
- **O resumo da conversa também é um pedido** e conta nos tokens, no custo e no limite do turno (até 2026-12-31 não contava).
  Medido com o mesmo modelo, a resumir aos 20 000 tokens: o pedido a seguir ao resumo baixou de 21 056 para 9 044 e a resposta
  saiu certa. Resumir muito cedo custa: um resumo de ~55 000 tokens num modelo local lento não acabou em 4 minutos.

## O workflow dos agentes (`ui-app/src/features/workflow/`, `src-tauri/src/workflows.rs`, 2026-12-31)

ADR-0022, W7 e W8. O desenho vive em `.dxtutor/workflow.json`, versionado, com vários workflows, um por tipo de issue.
- **Activar é da pessoa e da máquina dela.** O ficheiro vem do repositório: só entra nas instruções dos agentes quando a
  pessoa o activa, e a impressão digital fica no `trusted.json`. Mudou o ficheiro, deixa de estar activo.
- `/workflow <pedido>` abre uma conversa com a ferramenta `workflow_propose`. Ela só propõe: grava quem aceita no separador.
- Com issue, a conversa recebe o workflow do tipo dela; sem issue, recebe todos e escolhe pelo pedido.
- **Limite:** é uma instrução que o agente segue, não uma porta. A porta de integração é que recusa. A W9 é que o obriga.
- Um passo do auto-teste **nunca grava** um workflow: o `trusted.json` é o da pessoa.
- Testes: `cargo test -p tutor-board --lib workflow`, `cargo test -p dxtutor-ide --lib workflows::`, `tests/workflow.test.ts`,
  o passo `agentPanels` (só lê) e, com a conta da pessoa (gasta crédito), `DXTUTOR_WORKFLOW_LIVE="claude-code:sonnet:low" cargo
  test -p dxtutor-ide --lib live_a_workflow_is_drawn -- --ignored --nocapture`.

## A paleta de salto (`ui-app/src/features/jump/`, 2026-12-07)

Fase 11 (Orca/Cursor/T3 só como referência). **Ctrl+Shift+J** (escolha do dono; o Ctrl+J continua a ser o painel
inferior) ou «Go: Jump To…» na paleta abre a paleta de sempre com tudo para onde se pode ir: as conversas do Co-Dev, os
agentes externos e as issues à espera (o que a barra «Sessions» mostra, com estado e idade), os separadores do editor,
as worktrees e os projectos do workspace. Feature tipada (A7/A8), sem comandos novos; no browser também (só separadores).
- **Não guarda nada:** lê a árvore da barra «Sessions» (`sessions.groups()`, o `buildTree`) e o `editorStore` no acto;
  `domain/jump.ts` (puro) arruma por ordem — precisa de ti, a trabalhar, separadores, acabado por ver, o resto,
  worktrees, projectos (só com mais de um; o nome do projecto só aparece nas linhas nesse caso) e, por último, o
  separador à vista. Cada destino abre pelo dono (`application/jump-service.ts`): conversa/agente → `sessions.open`, issue
  à espera → o Co-Dev, separador → `show`, worktree → a conversa/agente que lá trabalha ou a vista dos recursos (10b),
  projecto → passa a ser o actual e mostra a barra «Sessions».
- **O filtro da paleta** (`features/palette.ts`): uma entrada com `match` também passa quando CADA palavra da pesquisa é
  um pedaço do `match` (a descrição: tipo, estado, projecto, ramo, caminho) — «src/cart» acha o separador pelo caminho,
  «web project» o projecto. O fuzzy do rótulo continua (o fuzzy sobre um texto comprido apanhava quase tudo).
- O xterm deixa passar o Ctrl+Shift+J (`KeyJ` na lista de teclas da app do `terminal-view.ts`). `services.jump.open()`
  é o que os atalhos chamam.
- Testes: `tests/jump.test.ts` (domínio, caso de uso com portas falsas e a cadeia real: a tecla, as linhas, o filtro,
  a escolha) e o e2e `shortcuts`.
