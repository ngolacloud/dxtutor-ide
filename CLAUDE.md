# CLAUDE.md — dxtutor IDE

Desktop IDE (Tauri 2 + Rust) para o protótipo Co-Dev. Este ficheiro é o harness
de arquitectura: o mapa das camadas, a regra de dependências, os invariantes que
não podem regredir, e os comandos para os verificar. Lê isto antes de tocar nas
features em Clean Architecture (`ui-app/src/features/codev/`,
`ui-app/src/features/codereview/`) ou de extrair uma feature nova.

## Como se trabalha: `/adr` (ADR-0009, 2026-12-16)

O trabalho que falta vive em ADRs (`docs/architecture/README.md`: a ordem 0009 → 0016 e a definição de «pronto» —
testes automáticos, passo do auto-teste na app real fora do ecrã, e2e quando há UI, checklist ao vivo do dono quando
precisa de conta/crédito/hardware). A skill `/adr [n]` (`.claude/skills/adr/SKILL.md`) leva um ADR até lá, uma fatia
por PR para a `develop`, numa worktree própria, sem trailers de IA e sem merge. Os ADR-0001…0008 são histórico.

## Comandos (correr da raiz)

> `node`/`npm` são via **nvm** nesta máquina:
> `export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"` antes de `npm …`.

| Objectivo | Comando |
|---|---|
| **Typecheck + build da UI** | `npm run ui:build` (`tsc --noEmit` + `vite build`) |
| **Testes unitários + golden** | `npm run ui:test` (vitest) |
| **Lint de arquitectura** | `npm run arch:check` (`scripts/arch-check.sh`) |
| **Dependências sem vulnerabilidades** | `cargo deny --locked check advisories sources` + `npm audit --audit-level=high` (o `security.yml`) |
| App completa (embute a UI em compile-time) | `npm run dev` / `npm run build` |
| **Só o que a mudança pede** | `scripts/verify.sh` (`--plan` mostra, `--base REF`, `--e2e`, `--clean`; ADR-0009 H9.3) |

O `ui:test` usa no máximo 6 workers (`ui-app/vitest.config.ts`, medido em 2026-12-03): com ~21 o 1.º `bootApp` de
cada ficheiro passava de ~1 s para 11–20 s e dava falhas por tempo limite com a máquina carregada; mais workers só
disputam a CPU. Para outro número, `npm run ui:test -- --maxWorkers=N`.

O Tauri embute `ui-app/dist` em **compile-time** (`beforeBuildCommand` corre
`ui:build`): para ver uma mudança de UI na app, é preciso `ui:build` **e** rebuild
do binário. O binário fica em `<repo>/target/debug/` (não em `src-tauri/target/`).

## Invariantes (verificados por `arch:check`, não podem regredir)

`scripts/arch-check.sh` é a porta de CI leve (estática, sem compilar, sem
dependências — só `bash`/`awk`/`grep`). Verifica:

- **A1–A3** — os 404 comandos Tauri registados em `generate_handler!` batem certo
  com os `#[tauri::command]` por ficheiro e com a matriz `docs/architecture/IPC-MATRIX.md` (1:1).
- **A4–A5** — a cadeia de build aponta para a UI oficial única (`../ui-app/dist`);
  nenhuma config referencia `ui/` ou `ui-next/`. **Nunca** trocar `frontendDist`
  para `ui-next`.
- **A6** — baseline de `@ts-nocheck` (**directiva** `// @ts-nocheck`, não a palavra
  em prosa): **0 ficheiros** desde a U4j5b do ADR-0004 (era 11). Nenhum ficheiro da UI
  pode voltar a ter a directiva: código novo nasce tipado.
- **A9** — só os ficheiros da lista `A9_ALLOW` publicam no `window` (`Object.assign(window, …)`, `window.X = …`,
  uma superfície `publish({ … })` das pontes ou uma escrita por fachada `const G = window as …; G.X = …` — fecho da
  U7 do ADR-0004, medida corrigida na U7p). Código novo não publica: lê por import, pelo store de `app/store`
  ou pelo registo `app/services.ts`. A lista só encolhe — um ficheiro que deixa de publicar sai dela (o A9
  falha até sair). As métricas «globais publicadas» e «shims de estado» do `ui-metrics.sh` também só descem.
- **A10** — só os comandos da lista `SYNC_ALLOW` são síncronos. No Tauri um `#[tauri::command]` sem `async` corre
  na thread da UI: enquanto dura, a janela não responde (medido em 2026-11-26: o `fsync` do SQLite e as leituras do
  keychain no arranque deram «not responding» com a máquina carregada). Comando novo nasce `async` (o trabalho bloqueante
  vai num `spawn_blocking` quando é longo). Ficam síncronos só os que dependem da ORDEM de chegada (teclas e tamanho do
  terminal, mensagens a um agente/par/assistente em curso, ditado, gravações com debounce) e os puros e baratos.
- **A7–A8** — fronteiras da Clean Architecture das features extraídas (abaixo).
  A var `FEATURES` do `arch-check.sh` lista quais governam (hoje `codev`, `ext`,
  `codereview`, `scm`, `debug`, `board`, `visualizer`, `infra`, `panel`, `learn`, `arch`, `testing`, `lsp`, `project`, `hood` — o «Under the hood» e o traço reais da A8 — `ops` — o separador Ops da A9 —, `codebase` — Dependencies e Onboarding da A10 —, `comments`, `welcome` — a página de boas-vindas da r23 F6 — `protect` — a protecção de dados da r23 F4a — `vault` — o Vault da r23 F4c — `deploy` — o deploy guiado da r23 F4c2 — e `integration` — o painel «Rever e integrar» da fase 4 do Multi Co-Dev — `editing` — pares, aspas e indentação ao escrever —, `agents` — as CLIs de agentes de outros em terminais do dxtutor —, `sessions` — a barra lateral projecto → checkout → conversa/agente —, `preview` — a pré-visualização localhost —, `inbox` — a caixa «Precisa de ti» —, `schedules` — o painel dos agentes agendados —, `jump` — a paleta de salto (Ctrl+Shift+J) — e `explorer-menu` — o botão direito numa pasta do explorador, com o fluxo do projecto: backlog pelo Co-Dev, Project, conversa, testes, lint, RUN, terminal); cada nova
  extracção acrescenta-se lá. A `arch` (Studio de arquitectura de sistema, separador «Architecture»)
  é uma feature nova e tipada, separada do Studio do catálogo cloud (`features/studio.ts`). Nota: desde a U4i do ADR-0004 nenhuma
  feature tem `@ts-nocheck` (os resíduos `infra.ts`/`visualizer.ts` e o interpretador `vzRun`
  foram tipados), o `boot.ts` também (U4j1) e, por fim, o `app.ts` (U4j5b), que depois se dividiu
  em `app/commands.ts` (CMD/menus) e `app/boot-steps.ts` (boot, boot3–boot6) e deixou de existir (U4j5c).

## Arquitectura da feature Co-Dev (`ui-app/src/features/codev/`)

Piloto de Clean Architecture (ADR-0002). A feature está extraída do monólito
(`app.ts`/`v5.ts`/`v6.ts`) em camadas com fronteiras tipadas e verificadas:

```
features/codev/
  domain/          tipos, policy (approvalFor), composer, project-commands, agent-events,
                   provider-errors, pricing.
                   PURO: sem DOM, sem window, sem Tauri, sem importar de fora.
  application/     casos de uso: ports.ts + live-chat / agent-chat / tool-executor.
                   Deps injectadas por argumento; sem HTML. Cancelamento por AbortSignal.
  ui/              chat-view.ts (dono do DOM/markup) + actions.ts (1 listener
                   delegado no document: data-action + data-on, sem onclick inline).
  infrastructure/  legacy-bridge.ts — ÚNICO ficheiro que toca window.* (tipado).
  index.ts         raiz de composição: liga adapters (bridge) ↔ ui ↔ casos de uso.
features/codev.ts  RESÍDUO strangler (fora da subárvore): publica os shims window.*
                   que app.ts/board.ts ainda resolvem por global. Transitório.
```

### A regra de dependências (o centro não conhece a borda)

```
         domain  ←  application  ←  ui
            ↑            ↑           ↑
            └──────── index.ts ──────┘   (composição)
                         ↓
                 infrastructure (window)
```

- **`domain/` não importa `application/`, `ui/` nem `infrastructure/`.**
  Verificado por **A7** (reprova qualquer especificador de import com um segmento
  `application|ui|infrastructure`).
- **Só `infrastructure/legacy-bridge.ts` toca em `window`.** Todo o resto da
  subárvore (`domain/`/`application/`/`ui/`/`index.ts`) lê o mundo por imports do
  bridge ou por deps injectadas. Verificado por **A8** (`window` como código — pós
  strip de comentários — em qualquer outro ficheiro = falha).
- **Propostas de ficheiro inteiro revêem-se no editor** (2026-11-26): quem só tem o ficheiro novo inteiro (o
  `write_file` do chat antigo em Manual/Assistido, o painel Explain / Code review) chama `proposeInEditor`
  (`codev/index.ts`, em `services.proposals`). `domain/proposal.ts` tira do diff os blocos (só as linhas que mudam)
  e `application/local-proposals.ts` dá-os à MESMA revisão de hunks do agente v2 como sessão `local:` — o `review`
  da composição encaminha essas sessões para lá em vez do backend; no fim só os aceites são escritos. **W2 (2026-12-14):** o
  chat antigo (`doTool`, browser e modelos sem ferramentas) escreve SEMPRE por aqui, em todos os modos; onde o modo não
  pergunta, `propose(…, {auto: true})` aplica os blocos à vista, sem barra — nunca o ficheiro inteiro por fora do editor. O
  `hunk_applied` aceita `before` (o texto de antes, para o Ctrl+Z, quando quem escreve já o tem).
- O resíduo `features/codev.ts` é a excepção explícita: é o monólito a ser
  estrangulado, publica os shims e **não** é governado por A7/A8. Desaparece quando
  os consumidores (app.ts/board.ts) migrarem (passo 6 do ADR: trocar `window.FS`
  por comandos Tauri).

### O código só muda pelo editor (E1, conjunto 19, `docs/v2/RF-CODEV-STREAM.md` §10a)

Regra do dono (2026-12-04): o Dev acompanha no editor o que o agente escreve, e nunca um ficheiro inteiro para
mudar uma parte. O `write` só cria ficheiros (num que existe: `REWRITE_REFUSED`, salvo `rewrite: true` + `reason`,
que pergunta SEMPRE ao humano); com os hunks ligados, o que um `bash` escreve é reposto e proposto como hunks
(`tutor_agent::bash_review`, chamada `<bash>~n` com `via`), e só fica o aceite; a sessão à vista numa worktree
segue-se ao vivo e, desde a W3, decide-se bloco a bloco num separador `codev-wt` sobre o ficheiro da worktree; um ficheiro
novo vê-se a crescer num separador `codev-new` (`ui/proposal-tab.ts`); cada bloco diz porquê (`PendingCall.why`, a prosa
do modelo antes da chamada). Os agentes externos escrevem no disco deles (o ACP é o
caminho). **W1 (2026-12-13, `docs/v2/AUDIT-harness-2.md`):** o mesmo para `run_tests`/`lint`, as ferramentas MCP
(`Tool::writes_by_process`) e os hooks `post_tool`/`stop` (`<id>~h<n>`; a revisão diz quem escreveu: `via_kind`); a
validação do Auto corre na sandbox da sessão e repõe o que os testes escreveram (`Check.restored`). Ferramenta nova
que corre um processo no projecto = `writes_by_process() -> true`. Testes: `cargo test -p tutor-agent bash_review
run_checks --test hunks_loop --test flow --test tools`.

### A especificação antes do código (E2, conjunto 20, `tutor_board::project::spec`)

Engenharia, não vibe coding (decisão do dono, 2026-12-04): requisitos, regras, qualidade e decisões são ficheiros
do projecto, revistos como código. `docs/spec/README.md` (o produto e o `## Contexto`: mercado, moeda, público,
modelo de venda, onde corre, dados pessoais), `requirements.md` (`## RF-n — título`, `Prioridade:` MoSCoW, `Estado:`,
`Regras:`, `Código:` — onde vive —, `Critérios:` em Dado/Quando/Então), `business-rules.md` (`RN-n`), `quality.md`
(`RNF-n`: `Característica:` ISO/IEC 25010, `Métrica:`, `Verificação:`), `constraints.md` (`RT-n`) e
`docs/adr/NNNN-*.md` (`Estado:`, Contexto, Decisão, Consequências). Chaves em português ou inglês.
- **As regras são do Rust** (`spec::check`): ids únicos e no ficheiro do seu tipo, referências que existem, critérios
  GWT, prioridade, característica/métrica/verificação, ADR com estado e secções, `Código:` de um RF implementado que
  existe. O que só o humano sabe é `gap` (contexto por responder, prioridade em falta), nunca um palpite.
- **Rastreio** (`spec::trace`): de um caminho, os RF cujo `Código:` o cobre, as RN que seguem e os OUTROS requisitos
  que seguem as mesmas RN (onde a mudança pode partir algo) — e os ADR que os nomeiam.
- **Co-Dev:** a `ide` do conjunto 20 (`IdeTool.spec`, `host_tools_v20` no lugar da 14) tem `spec.check`, `spec.show` e
  `spec.trace` (este junta as issues do Project que nomeiam os ids); lê a especificação da árvore em que a sessão
  trabalha (uma worktree, no Multi Co-Dev). O `/spec <contexto>` (comando embutido) pergunta primeiro, num só
  `ask_human` (mercado, moeda, público, venda, onde corre, dados pessoais e a lei, metas de qualidade), e escreve só em
  `docs/spec`/`docs/adr`, pelo editor (E1); o `/backlog` passa a nomear o RF de cada issue; a skill `specification`
  diz para fazer `spec.trace` antes de mudar código. A vista na UI e a ligação issue↔RF (E2b), o reverso (E3) e a
  porta guiada (E4) estão abaixo.
- Testes: `cargo test -p tutor-board spec::`, `cargo test -p dxtutor-ide --lib ide_tool host_tools`,
  `cargo test -p tutor-agent extensions::`.

### A vista «Spec» e a ligação issue↔requisito (E2b, `spec::view`, `project_spec`)

- **A vista** (separador «Spec» do Project, em todos os métodos; `features/project/domain/spec.ts`, `ui/spec-view.ts`,
  catálogo `ui/spec-messages.ts`) desenha o `project_spec(root)` (só leitura; sem Project na pasta não o cria): a
  especificação, os problemas do `spec::check` (cada um abre o ficheiro na linha), uma tabela por tipo (id, título,
  prioridade, estado, código, critérios, `inferido`) e as issues de cada item — ligadas à mão ou que o nomeiam no texto
  (`spec::view`, pela regra de `issue_requirements`). Lê ao abrir a vista, depois de cada operação e no «Reload»; a
  leitura mais nova ganha.
- **A ligação** é `update_issue` com `requirements` (coluna `issues.requirements`, migração 23): o store só aceita ids
  `RF-n`/`RNF-n`/`RN-n`/`RT-n` (maiúsculas, sem repetidos; `requirement_ids`), não que existam na especificação (ela
  muda nos ficheiros; a UI diz quando um não existe). Os requisitos de uma issue são os ligados e depois os que o
  título, a história, a descrição e os critérios nomeiam (`issue_requirements`; a UI repete a regra em
  `issueRequirementIds`). A revisão de integração (E4b) usa os ligados (`GateData.requirements`) mais os do texto.
- **O prompt da issue leva-os** (`board::issue_requirement_refs` → `IssueData.requirements`, secção `{{requisitos}}`
  entre os critérios e o método; um template do projecto sem o marcador recebe-a por cima do código): cada requisito
  com o título, a prioridade, `inferido`, o `Código:`, os critérios (≤ 8) e os itens que segue (RN/RNF/RT/ADR, com o
  título), lidos do `docs/spec` da pasta do PROJECTO no momento; um id que a especificação não tem diz-se («confirma com
  `ask_human`»). No máximo 6 requisitos, linhas de 300 caracteres. Sem requisitos, nada (o custo das outras issues não
  muda). O revisor de integração continua a receber os seus pelo `spec_note`.
- Testes: `cargo test -p tutor-board migration_23 an_issue_links_the_requirements the_view_joins`,
  `cargo test -p tutor-agent issue_prompt`, `cargo test -p dxtutor-ide --lib the_prompt_carries_the_issue_requirements`,
  `tests/project.spec.test.ts`.

### O processo da issue (`tutor_board::project::process`, `project_issue_process`)

A secção «Process» do painel da issue mostra o percurso requisitos → arquitectura → implementação → testes →
documentação → revisão, cada passo com o estado (`done`, `doing`, `attention`, `todo`) e os itens que o compõem (um
código, bom/mau/só dito, o assunto e os argumentos; a frase é do catálogo `ui/process-messages.ts`). **Nada é
estimado:** um passo sem dados diz que não há nada gravado; trabalho fora do IDE que não cita a issue não aparece.
- **A regra é pura, no Rust** (`process::process(&Facts)`): requisitos (`issue_requirements` contra a especificação da
  pasta do PROJECTO — existe, tem critérios, não é só inferido), arquitectura (os ADR que a issue ou os requisitos
  nomeiam, e as regras do arquitecto da revisão mais recente), implementação (change sets, commits que a citam, ramo,
  a coluna), testes (ficheiros de teste mudados, a prova do teste primeiro pelas linhas `tdd`/`red` —
  `ProjectStore::tdd_reds` — quando o método a pede, a corrida mais recente dos commits ligados e as verificações da
  revisão), documentação (`spec::follow` sobre os change sets, com o prefixo do projecto tirado no workspace H2) e
  revisão (estado, veredicto, alta de segurança, aprovação funcional e a porta `integration::gate` de agora).
- **O comando** `project_issue_process(root, key, project?)` (só leitura, async; `codev_review::process`) junta os
  factos; a porta só se pergunta com ramo ou revisão (lê as pontas do git: `codev_review::facts`/`gate_of`). A UI
  lê-o com o detalhe da issue (e depois de cada operação; «⟳» lê outra vez); uma resposta para outra issue não pinta;
  um estado desconhecido lê-se como `todo` e um código desconhecido mostra-se como veio, nunca como bom.
- Testes: `cargo test -p tutor-board process:: the_red_runs_of_an_issue`, `cargo test -p dxtutor-ide --lib
  the_process_of_an_issue`, `tests/project.process.test.ts`.

### A especificação do código que já existe (E3, `tutor_board::project::reverse`, `/reverse`)

O reverso (a ideia da engenharia reversa para especificações — crédito ao projecto Reversa só pela ideia; nada do
texto dele) é nativo e não precisa de outro conjunto de ferramentas: o `/reverse <contexto>` é um comando embutido e,
ao expandi-lo, o `codev_agent::send` junta-lhe o plano que o anfitrião calcula da pasta em que a sessão trabalha
(`reverse_plan_note`: `project_files` + tamanhos, `spec::load`, preços do `tutor_agent::cost::PRICES`).
- **O plano é puro** (`reverse::plan`): as unidades (pastas debaixo dos contentores `src`/`crates`/`apps`…, divididas
  enquanto passam de 60 ficheiros, no máximo 40; testes, vendored e gerados não contam), as fases — `scout`
  (`docs/spec/README.md`), `modules` (`docs/spec/modules/<unidade>.md`), `rules` (RN e RF com o `Código:` real),
  `architecture` (`docs/spec/architecture.md`, Mermaid de contexto e contentores, que o Studio importa), `quality`
  (RNF, RT e ADR `Proposto`) e `review` (`spec.check` sem erros) —, as feitas (deduzidas dos ficheiros: parar e voltar
  a escrever `/reverse` continua onde ficou) e a estimativa (intervalo de tokens e dólares por modelo) do que falta.
- **O pedido** manda mostrar o plano e perguntar (`ask_human`, uma vez) antes de ler, fazer UMA fase por turno e parar,
  escrever só documentos (pelo editor, E1), e marcar o que só se deduziu com `Confiança: inferida`, que o `spec.check`
  dá como lacuna `INFERRED` até uma pessoa o confirmar.
- Testes: `cargo test -p tutor-board reverse:: spec::`, `cargo test -p tutor-agent extensions::`,
  `cargo test -p dxtutor-ide --lib the_reverse_plan extensions_status`.

### A porta guiada (E4, conjunto 21, `codev_agent::guided_gate`)

Regra do dono (2026-12-04): o Co-Dev muda código de PRODUÇÃO só para uma issue ou um requisito. Por projecto, ligada
por omissão (`projects.guided`, migração 21; `Op::Settings{guided}`; caixa «Co-Dev guided» nas Settings do Project).
- **A regra é do Rust:** no `send`, depois da política, das regras do arquitecto e dos papéis e ANTES das reservas, o
  `guided_gate` recusa uma escrita (ou os hunks de um `bash`) num ficheiro de produção (`reverse::is_production`:
  código-fonte que não é teste, documento, gerado nem vendored) quando a conversa não tem issue (`policy.origin.issue`)
  nem ligação, e a recusa diz ao modelo o caminho: `spec.trace`/`spec.show`, `ask_human`, escrever o requisito em
  `docs/spec/requirements.md`, `work.bind`. Testes e documentos mudam sem isto. Explain e Learning Track não passam
  pelo Co-Dev: não são afectados.
- **`ide` `work.bind`** (só no conjunto 21, `IdeTool.work`, `host_tools_v21`; o 20 passa a `toolset == 20`): pergunta
  SEMPRE ao humano (não é leitura). `{"requirement": "RF-n"}` só se o requisito existir na especificação da árvore da
  sessão (`spec_folder`: a worktree, no Multi Co-Dev) e tiver critérios — a ligação vale para a conversa;
  `{"trivial": "<motivo>"}` (≤ 300 caracteres) vale só para o pedido actual (o `send` limpa-a). Os dois de uma vez, ou
  nenhum, são recusados. A pergunta mostra o requisito e os critérios, ou o motivo; a decisão vai para a auditoria.
- **Quem não é guiado:** uma sessão de conjunto < 21 (retoma como era), o projecto com a caixa desligada, e o Co-Dev
  sem janela e as medições do harness (`StartSpec.unguided`: ninguém responde ao `work.bind`).
- **A revisão de integração confirma que a especificação acompanhou a mudança (E4b, `spec::follow`, pura):** com a porta
  ligada e um `docs/spec`, lido como o candidato o tem (a pasta do projecto na worktree temporária), cada achado fecha a
  1.ª condição da porta (código `spec`, como uma regra do arquitecto partida) e o revisor não corre: `REQUIREMENT_MISSING`
  (a issue nomeia — título, descrição, critérios — um `RF` que não existe), `CODE_NOT_RECORDED` (o `RF` da issue não cobre
  nenhum ficheiro de produção mudado; diz-se uma vez, não um `UNTRACED` por ficheiro), `UNTRACED` (produção que nenhum
  requisito cobre) e `SPEC_ERROR` (um erro do `spec::check` num ficheiro da especificação que a mudança tocou, ou num item
  que lhe diz respeito). Ficam em `integration_reviews.spec` (migração 22; as revisões antigas têm `[]`). O revisor recebe
  os requisitos que a mudança toca, com os critérios (`spec_note`), e um critério cumprido à custa de contradizer um
  deles é `not_met`. A especificação lê-se no momento da revisão: ligar a porta depois não torna velha uma revisão feita.
- Testes: `cargo test -p tutor-board guided migration_21 migration_22 is_production the_specification_follows
  a_specification_that_did_not`, `cargo test -p dxtutor-ide --lib the_guided_gate toolset_21 host_tools
  the_review_asks_that_the_specification`, `tests/project.gate.test.ts`, `tests/integration.test.ts`.

### O depurador do Co-Dev (A1, conjunto 22, `/debug`, `tutor_eval::dapprobe`, `src-tauri/src/debug_tool.rs`)

`/debug <sintoma>` abre SEMPRE uma conversa nova de depuração (`StartSpec.debug` → âmbito `debug`, gravado; a UI:
`agent-chat.ts::debug`, `codev-sessions.ts::debug`, `domain/debug.ts`). O comando embutido (`extensions::DEBUG_COMMAND`;
um `.dxtutor/commands/debug.md` substitui-o) é o método: reproduzir (um teste que falha; sem reprodução não se corrige),
2–3 hipóteses, prová-las no depurador, a causa com a prova, a correcção no editor com o teste que a guarda, `run_tests`.
- **A ferramenta `debug`** só existe nas sessões de depuração do conjunto ≥ 22 (`codev_agent::session_debug_tool`, depois
  das ferramentas do anfitrião — ordem fixa); as outras conversas não pagam a definição. É construída DENTRO do `start`
  porque usa a sandbox da sessão. Para a política é como o `run_tests` (corre código do projecto: Manual pergunta,
  Assistido/Auto correm, «permitir sempre» serve; não cria checkpoint).
- **Uma chamada = uma corrida** (`dapprobe::probe`, sobre o `dapc` do depurador do IDE): o `lldb-dap` arranca embrulhado
  no bwrap da sessão (`OsSandbox::wrap`; medido: o ptrace funciona com `--unshare-pid`/`--unshare-net`), com o ambiente
  da shell de login; breakpoints (≤ 10, com `condition`/`hit`), breakpoints de função (≤ 5; `rust_panic`) e expressões
  (≤ 10); em cada paragem até `max_stops` (3, no máximo 10) guarda a pilha (8 do topo + até 6 do projecto mais abaixo,
  com «…» no salto), as variáveis (um nível de filhos) e as expressões; depois termina o programa. Um vigia termina-o
  passado o `timeout_secs` (60, 5–300) ou se a pessoa cancelar. Numa paragem fora do projecto (um panic na biblioteca)
  as variáveis e expressões lêem-se no primeiro frame do projecto (o «Just My Code»).
- **`test`** (Rust): `cargo test --no-run --message-format=json` na sandbox, `--list` de cada binário e
  `dapprobe::pick_test` (o nome inteiro, ou o único que acaba em `::<nome>`; ambíguo ou ausente diz quais); corre com
  `--exact <teste> --nocapture` na pasta do pacote. **`program`**: um executável dentro da pasta da sessão (canónico).
  Caminhos com `..` que saiam dela são recusados (`debug_tool::inside`).
- GOTCHA-lldb (medido com o lldb-dap do swiftly, LLVM 21): as variáveis Rust lêem-se bem, mas as EXPRESSÕES são à C — uma
  fatia ou um Vec é `v.data_ptr[0]`/`v.length` (`v[0]` falha); a descrição da ferramenta e o `/debug` dizem-no. No frame do
  `rust_panic` (biblioteca sem informação de depuração) o lldb devolve `<error>`: por isso o «Just My Code».
- Testes: `cargo test -p tutor-eval dapprobe` (um programa C real: condição, variáveis, expressões, `max_stops`, o fim
  por tempo), `cargo test -p dxtutor-ide debug_tool the_debug_tool_enters` (a aceitação: um projecto Cargo com um bug, o
  teste depurado pelo nome DENTRO da sandbox, a paragem condicional com o valor errado e o panic lido no frame do teste;
  salta sem lldb-dap ou cargo) e o caso do conjunto 22 em `tests/codev.agent-chat.test.ts`.

### O preço do software (A2, conjunto 23, `/pricing`, `tutor_board::project::pricing`, `src-tauri/src/pricing_tool.rs`)

`/pricing <contexto>` abre SEMPRE uma conversa nova de preço (âmbito `pricing`, `StartSpec.pricing`; a UI encaminha-o
como o `/debug`, `codevEngine.agentPricing`). A skill embutida é o método: medir (`facts`), perguntar UMA vez
(`ask_human`: quem paga, mercado e moeda, modelo de venda, taxas, margem, imposto, custos mensais, prazo), dimensionar
(pontos do Project; o que não tem estimativa leva uma marcada `suposição`), pesquisar só o que falta com `web_fetch`
(`pesquisa <URL> <AAAA-MM-DD>`; nunca um número de memória como pesquisa), fazer a conta com `estimate` (o modelo NUNCA
a faz), escrever `docs/pricing/estimate.md` com `write` e verificá-lo com `check`. Regras (no Rust, puras, com testes):
- `facts`: a especificação (requisitos por MoSCoW — `spec::priority`/`spec::built` —, critérios, os sem issue), o
  Project (pontos por estado, abertos sem estimativa, velocidade dos sprints fechados por `reports::compute`; uma leitura
  NUNCA cria o Project) e o código (linhas de produção e de testes, `reverse::is_production`).
- `estimate`: horas por ponto em três valores (PERT: `(baixo + 4×provável + alto) ÷ 6`) OU da velocidade (`pessoas × h/dia × dias úteis
  ÷ pontos por iteração`: o máximo dá o baixo, a média o provável, o mínimo o alto); taxa média = Σ taxa × parte (as
  partes somam 1); custo = mão-de-obra × (1 + contingência) + extras; preço = custo ÷ (1 − margem) — margem SOBRE O
  PREÇO, ≤ 95 %; imposto por cima; assinatura = (preço ÷ meses + mensais ÷ (1 − margem)) ÷ clientes × (1 + imposto).
  Todos os erros de entrada de uma vez; devolve baixo/esperado/alto com as fórmulas.
- `check`: cada linha de uma tabela com coluna «Fonte»/«Source» diz `medido`, `pessoa`, `pesquisa` (com URL e data, não
  futura; mais de um ano = aviso) ou `suposição` (lista para a pessoa confirmar); sem tabela = erro. Lê só dentro da pasta.
- A ferramenta é só de leitura (corre sem perguntar, também no modo plano); só nas sessões de preço do conjunto 23.
- Testes: `cargo test -p tutor-board pricing`, `cargo test -p dxtutor-ide pricing`, `cargo test -p tutor-agent
  extensions`, `tests/codev.agent-chat.test.ts` (conjunto 23).

### O diff de um turno no chat (fase 3 do chat, `turn_diff`, `Checkpoints::turn_diff`, `features/codev/ui/turn-diff-panel.ts`)

No fim de um turno que mudou ficheiros (não parado: esse é o `stop_review`), o anfitrião (`codev_agent::turn_diff`,
depois da validação do Auto) compara o checkpoint do turno com a árvore de trabalho escrita AGORA como objecto git
(`write-tree` com um índice temporário: o índice e os ramos do humano não mudam) e emite `AgentEvent::TurnDiff
{checkpoint, tree, files: [{path, status A|M|D, added, removed (null = binário)}], more}` (no máximo 300 ficheiros). O
cartão diz «N ficheiros alterados +A −R · Ver diferenças»; o painel `#td-side` vive na `.ebody` à direita do editor
(classe `.td-split`, var `--td-w`, arrastável; como o `#cr-side` do Code review, por cima dele) e pede cada ficheiro a
`codev_agent_turn_file(session, checkpoint, tree, path)` → `FileDiff {patch, before, after, binary, truncated}` (512 KB
por lado; o `tree` tem de ser um id de árvore, o caminho relativo e sem `..`). O diff é o DESSE turno mesmo depois de
outros mudarem os ficheiros; «Lado a lado» usa o `openDiff` do editor. Sem git, nada. Testes: `cargo test -p tutor-agent
checkpoint`, `cargo test -p dxtutor-ide a_turn_that_changed`, `tests/codev.turn-diff.test.ts` e o caso da fase 3 em
`tests/codev.agent-chat.test.ts`.

### Tokens do agente v2 (fase 1)

O primeiro pedido de uma conversa neste repositório desceu de ~17k para ~7k tokens
(`cargo test -p dxtutor-ide --lib first_request_size -- --nocapture` mede-o). Regras:
- **Instruções do projecto** (`tutor_agent::context`): cada ficheiro até 12 KB entra inteiro; maior,
  entra o início (~6 KB, cortado no fim de uma linha) e o índice dos títulos com o número da linha,
  e o modelo lê a secção com `read` quando a tarefa lhe toca. O total é 32 KB. Logo, o que o Co-Dev
  tem de saber SEMPRE vai no início deste ficheiro.
- **Resultados**: `read` dá 500 linhas sem `limit` (28 KB no máximo), `grep` 150 linhas com o total,
  `bash` 20k caracteres (sobretudo o fim), a rede do loop 30k; cada corte diz como pedir o resto.
- **O mapa de um ficheiro longo** (conjunto 25, `tools::fs::file_map`, `codeintel::read_outliner`): um `read` sem
  `offset`/`limit` de um ficheiro com mais de 500 linhas numa linguagem que o mapa sintáctico conhece (`codemap::outline`,
  nunca o LSP) devolve as primeiras 40 linhas e os símbolos com o intervalo de linhas de cada um (≤ 300), e o modelo lê
  depois só o intervalo de que precisa. O mapa NÃO conta como leitura (`FileState` não o regista): editar pede ler as
  linhas (ou o `old_string` único da H8). Sem símbolos, linguagem desconhecida, ficheiro curto ou sessão < 25: como antes.
  A ideia é a do plugin «shunt» (Spotify): não pagar a leitura de um ficheiro inteiro para achar uma função. Testes:
  `cargo test -p tutor-agent --test tools a_long_file the_map_leaves`, `cargo test -p dxtutor-ide --lib the_read_map`.
- **Sub-agentes leves** (`tools::flow::light_model_for`, `codev_agent::subagent_light_model`): os papéis do `task` que só
  procuram (`explorer`, `tester`, `architect`; nunca o `reviewer`, o `implementer` nem um agente do projecto) correm no
  modelo LEVE do mesmo fornecedor (`git_ai::light_model`: Haiku no Claude, um Flash no Gemini; o Ollama e o gateway não
  têm outro), com a instrução de copiar as linhas citadas tal como estão, com caminho e número. É da pessoa: o «+» do
  compositor («Sub-agentes leves», LS `dx2.lightSubagents`, ligado por omissão) vale para as conversas NOVAS e grava-se
  com a sessão (âmbito `light_subagents`; uma retoma mantém-no, uma sessão antiga nunca o ganha). O uso diz o modelo
  (`SubagentStep::Usage.model`) e o `Meter::subagent_on` cobra-o ao preço dele. Nenhuma versão nova do conjunto (a
  descrição do `task` não mudou). A ideia é a do plugin «shunt» (Spotify). Medir: `codev-eval run --light-subagents`.
  Testes: `cargo test -p tutor-agent --test flow an_explorer_runs`, `cargo test -p tutor-agent cost::`,
  `cargo test -p dxtutor-ide --lib light_subagents`, `tests/codev.composer.test.ts`, `tests/workspace-projects.test.ts`.
- **Editar sem `read`** (H8, `tools::fs::edit_check`): um `edit` num ficheiro que o modelo viu pela shell (`cat -n`) ou
  num excerto do `grep` passa quando o `old_string` aparece EXACTAMENTE uma vez (a correspondência prova que o texto foi
  visto); ambíguo, ausente ou `replace_all` pede o `read`. No `edit_lines` (`hunks::plan_edit_lines`) a prova é uma
  `anchor` não vazia que coincide com as linhas; inserir sem `read` continua recusado. Um ficheiro lido e mudado desde
  a leitura continua recusado.
  Medido no H8: 21 edições recusadas e repetidas (≈ 15 % dos tokens de saída) em 4 das 5 tarefas difíceis.
- **Conjunto 9** (`TOOLSET_VERSION`, hoje 25): `finish_issue` só nas sessões de uma issue, `arch_propose` só
  nas de arquitectura (`SessionMeta.scopes`, gravado; uma retoma usa o gravado). Mudar a descrição
  de uma ferramenta muda o prefixo das sessões antigas: vai sempre atrás de uma versão nova.
- **Cache**: o breakpoint do system prompt do Claude vive 1 hora (escrita a 2×, as pausas de revisão
  passam dos 5 min); o custo conta as escritas de 1 h à parte (`cost.rs`, `pricing.ts`). O `ctx` da
  barra de estado mostra a percentagem lida da cache e o título o custo da conversa.
- **Ollama**: o agente usa a API nativa (`/api/chat`) com `num_ctx` por degraus (16k→128k); o
  endpoint OpenAI-compatível ignora o `num_ctx` e o contexto por omissão cortava o prompt. Com o esforço «Baixo» manda `think: false`;
  os outros não mandam nada (decide o modelo: um que só sabe raciocinar, como o qwen3:4b, escrevia o raciocínio na resposta).

### Mensagens a meio do turno (H7, `Agent.inbox`, `codev_agent_interject`)

Como no Claude Desktop: com o Co-Dev a trabalhar, o que a pessoa escreve (texto; um `/comando` continua na fila) entra
no turno em curso — `composer.ts` chama `host.interject` → `agentChat.interject` → `codev_agent_interject` → o
`Agent.inbox`. O loop tira-as antes de cada pedido seguinte: com os resultados das chamadas (blocos de texto depois dos
`tool_result`, prefixo `agent::INTERJECTION`) ou, se o modelo tinha acabado (`EndTurn`), como mensagem nova que mantém o
turno a andar; o aviso «entrou no turno» vai ao chat. Sem turno a correr, `false` e a mensagem vai para a fila; uma que
chegou depois do último pedido é dita no fim («envia-o outra vez»). Testes: `cargo test -p tutor-agent --test agent_loop
a_message_written_during_the_turn`, `tests/codev.composer.test.ts`, `tests/codev.agent-chat.test.ts` (H7).

### Mapa de agentes (`domain/agent-map.ts`, `application/agent-map.ts`, `ui/agent-map-view.ts`)

O chip «● N agentes» do compositor abre um modal com a sessão da conversa (raiz, à esquerda) e os seus agentes
(à direita). O modelo é «sessões e os seus sub-agentes»: a loja ouve o `codev-agent://event` de TODAS as sessões
(a conversa só segue a sua) e pede `codev_agent_live` ao abrir; numa sprint, cada Co-Dev de uma issue é uma
sessão-agente com os sub-agentes por baixo. O progresso de um `task` chega como `{kind: "subagent", call, step}`
(`tutor_agent::tool::SubagentStep`: `started`/`tool_start`/`tool_result`/`usage`), emitido pelo loop porque o
`Task` diz `reports_progress()`; o resultado da chamada continua a ser o relatório. Só no desktop; os goldens
não mostram o compositor. Testes: `tests/codev.agent-map.test.ts`, `cargo test -p tutor-agent --test flow`.

## Segunda feature extraída: Explain · Code review · Under the hood (`ui-app/src/features/codereview/`)

Primeira aplicação do procedimento da skill `extract-feature` a uma segunda
feature (ADR-0002, Fases 0–4 concluídas). Mesmas camadas e mesma regra de
dependências do Co-Dev, em menor escala:

```
features/codereview/
  domain/          types.ts, review.ts (reviewFindings), scoring.ts (severidade/score). PURO.
  application/     ports.ts + review-engine.ts (orquestração Explain/Code-Review/Hood, deps injectadas).
  ui/              actions.ts (1 listener delegado no document: data-action + data-on).
  infrastructure/  legacy-bridge.ts — ÚNICO ficheiro que toca window.*.
features/codereview.ts  RESÍDUO strangler + raiz de composição: compõe o motor com os
                   adaptadores do bridge, é dono do DOM/markup (renderCreviewView/renderHoodView)
                   e re-publica os shims window.* (v6.ts/debug.ts ainda resolvem por global).
```

Governada pelas mesmas A7/A8 (está em `FEATURES`). No desktop com pasta, a tab de Code
review junta às regras locais os analisadores reais do projecto (`review_code`, âmbito
`file`, pelo adaptador `infrastructure/tauri.ts`; ADR-0006 R2e2).

**Painel de documento ao lado do código (2026-11-26).** O Explain e o Code review já NÃO respondem no chat
do Co-Dev: abrem o `<aside id="cr-side">` dentro da `.ebody` (irmão do `#ebody`, sobrevive à troca de
separadores; a classe `.cr-split` e a var `--cr-w` encolhem o editor e o minimapa; arrastável). O caso de
uso é `application/doc-session.ts` (portas `ai`/`files`/`tests`/`view`; um pedido novo nunca deixa o antigo
pintar), o markdown é analisado no domínio (`domain/markdown.ts`, sem lookbehind — WebKitGTK) e desenhado
em `ui/doc-view.ts` com o `hlLine` do editor; os pedidos ao modelo estão em `domain/prompts.ts` (secções
fixas, linhas `L12` clicáveis). Sem modelo, o Explain mostra o resumo local. A revisão pede o ficheiro inteiro
num bloco ```<lang> improved: o painel mostra-o com realce ou diferenças, «Apply», «Apply & test» (a suite
pelo `run_tests`, o mesmo do agente) e «Revert»; a falhar, «Fix the failing tests» manda a saída ao modelo.
A revisão interactiva (filtros por severidade, excerto do código por achado, «Fix with AI», «Dismiss») é a
mesma no painel e na tab `creview` (o «Open as tab»); as acções da revisão levam `caminho|valor` no `data-on`.
Os 3 goldens da tab de Code review foram regenerados de propósito nesta mudança (ecrã novo pedido pelo
dono); os do «Under the hood» não mudaram. Testes: `tests/codereview.doc.test.ts`.

Nota: ao contrário do Co-Dev,
o markup (`renderCreviewView`/`renderHoodView`) vive no resíduo de composição
`features/codereview.ts`, não num `ui/*-view.ts` — por isso `ui/` só tem
`actions.ts`. A tabela de acções fica no resíduo (único sítio com o bridge à mão).

## Terceira feature extraída: Source Control + motor git (`ui-app/src/features/scm/`)

Terceira aplicação do procedimento `extract-feature` (ADR-0002, Fases 0–4
concluídas). Mesmas camadas e regra de dependências:

```
features/scm/
  domain/          types.ts, graph.ts (computeGraphLayout — lanes do DAG),
                   status.ts (statusOf/listChanges), gitflow.ts (isFlow/slug),
                   author.ts (resolveAuthor). PURO.
  application/     ports.ts + scm-engine.ts (makeScmEngine: gitInit/commit[v4]/
                   commitV2/checkout/gitMerge/gfStart/gfFinish/stage/discard, deps
                   injectadas; Date.now/Math.random como clock/ids; `store.repo()` e a
                   porta `flow` — ver abaixo).
  ui/              actions.ts (1 listener delegado: data-action + data-on).
  infrastructure/  legacy-bridge.ts — ÚNICO ficheiro que toca window.*.
features/scm.ts    RESÍDUO strangler + raiz de composição: DONO do estado (GIT/LANE/
                   STAGED/BRANCH/COMMIT_MSG/COMMITS/AUTHOR/GSEL) e do DOM
                   (renderScmPane/gfGuide/gfPrompt/pickBranch/drawTimeline/openGraph);
                   compõe o motor com os adaptadores do bridge e re-publica os shims
                   window.* (app.ts/v5/v6/bridge/pair + VIEW.graph/XC.git/checkpoint
                   ainda resolvem o motor por global).
```

Governada pelas mesmas A7/A8 (está em `FEATURES`). Como o codereview, o markup vive
no resíduo de composição `features/scm.ts` e `ui/` só tem `actions.ts`. **Sem git simulado
(ADR-0006, R1d):** `gitInit` dá um modelo VAZIO (sem ramo nem commits); só há repositório
quando `store.repo()` — no desktop `DXR.git` (a pasta aberta é um repo), no browser nunca.
Sem repo, commit/checkout/merge/gitflow recusam com aviso e o pane diz-o (com `git init` no
desktop com pasta); com repo, o motor é o espelho optimista e o git real vem da porta
`desktopPorts.scm` (platform/desktop/git.ts; o `syncGit` reconstrói o DAG do `git log`).
GOTCHA-commit: o botão «Commit» usa o commit v2 (`window.commit`); o Ctrl+Enter e os
auto-commits (board, terminal, agentes) usam o v4 git-aware (`window.commitGit`); no desktop
OS DOIS passam pela porta (commit real), tal como checkout/gitMerge/gfStart/gfFinish. As
acções do pane (commit, ramos, Ctrl+Enter, prompt e fim do gitflow) chamam as versões
PUBLICADAS (A0.5, docs/v2/UI-AUDIT.md: o bug aberto desde f07dbc1 está fechado), e o gitflow do motor (`gfStart`/`gfFinish`)
encadeia checkout/merge pela porta `flow`, ligada às mesmas — nunca às locais. Rede
de segurança em `tests/scm.golden.test.ts` (goldens do pane + caracterização do motor sobre
o histórico da fixture `tests/fixtures/sample-history.ts`, que o harness aplica com
`REPO=true`), `tests/scm.norepo.test.ts` (sem repositório + ligação do gitflow),
`tests/scm.desktop-port.test.ts` (cada entrada do pane consulta a porta desktop) e
`tests/scm.domain.test.ts` (domínio puro).

### Git real da r23 F3 (`features/scm/`, `tutor_eval::gitwork`)

O Commit Graph saiu de `features/graph.ts` para `features/scm/` (`domain/refs.ts`, `search.ts`, `activity.ts`,
`conflicts.ts`; `application/graph-screen.ts`, `hunks.ts`, `undo.ts`, `merge3.ts`; `ui/graph-view.ts`,
`hunks-view.ts`, `merge3-view.ts`; composição em `graph-screen.ts` e `extras.ts`). O backend é o módulo
`crates/tutor-eval/src/gitwork.rs` (refs, hunks, undo, previsão de conflitos, merge): git CLI e saída de máquina,
com testes contra repositórios reais. Regras:
- Tudo o que muda o repositório fora do editor passa por `approved(…)` (diálogo partilhado + `audit_record`
  antes e com o resultado); o commit, o checkout e o merge locais não pedem aprovação porque o undo os repõe.
- Antes de cada operação, `undo.snapshot(rótulo)` (refs em `refs/dxtutor/undo/<n>`).
- O commit do desktop respeita o índice (hunks em stage); a UI de hunks e o undo só aparecem no desktop com
  repositório, por isso os goldens do pane não mudam.
- F3b: sync (`git_sync_plan`/`git_sync`, nunca `--force`, o backend só corre o comando aprovado), o módulo
  `tutor_eval::gh` (só leitura; sem `gh` diz «not installed») com o Launchpad, o ciclo de vida do commit (tabela
  `test_results` na base do Project, migração 8, gravada pelo Testing), o Commit Composer (`git_commit_paths`) e as
  lanes (`git_lane_commit`, sem checkout) atrás de «Git: Lanes (experimental) on/off», desligadas por omissão.

## Quarta feature extraída: Run and Debug (`ui-app/src/features/debug/`)

Quarta aplicação do procedimento `extract-feature` (ADR-0002, Fases 0–4 concluídas).
Mesmas camadas e regra de dependências:

```
features/debug/
  domain/          breakpoints.ts (bpKey/bpLine/bpPath). PURO.
  application/     ports.ts + debug-engine.ts (makeDebugEngine: startDebug/dbgStep/dbgStop/
                   toggleBp, deps injectadas; store/editor/shell/view/notifier).
  ui/              actions.ts (1 listener delegado: data-action + data-on; chave própria).
  infrastructure/  legacy-bridge.ts — ÚNICO ficheiro que toca window.*.
features/debug.ts  RESÍDUO strangler + raiz de composição: DONO do estado (BPS, window-
                   backed) e do DOM (drawDbg/refreshDbg/renderDebugPane); compõe o motor
                   com os adaptadores do bridge, tem a tabela ACTIONS, e re-publica os shims
                   window.* (keydown/menus de v6 + a fachada dbgBreaks que o editor lê).
```

Governada pelas mesmas A7/A8 (está em `FEATURES`). Como o scm, o markup vive no
resíduo `features/debug.ts` e `ui/` só tem `actions.ts`. **Depuração real (ADR-0006, R4;
as sessões simuladas saíram na R1c2):** o motor é o gdb do backend (`debug_*`, adaptador
`infrastructure/tauri.ts`). F5 escolhe o programa (num projecto/workspace Cargo, `cargo
build` e o binário em `target/debug/` — `domain/session.ts::cargoTargets`; noutro, o
caminho do executável), lança o gdb, põe os breakpoints do gutter e corre; parado, o pane
mostra onde, as variáveis locais e a pilha, o editor pinta a linha (`dbgCurrent`), e
Continue/Step over (F10)/Step into (F11)/Stop (Shift+F5) seguem para o gdb. Sem gdb, di-lo
(com o que instalar). Os containers `#pane-debug`/`#pc-dbg` nascem no `boot6` (no `app/boot-steps.ts`
desde a U4j5c; o arranque não corre no harness) e são reproduzidos como fixtures no golden.
Rede de segurança em `tests/debug.golden.test.ts` (goldens do pane/assistente sem sessão e
com breakpoints, a sessão real com IPC falso — construir, lançar, breakpoints, parar,
variáveis, passo, fim —, sem gdb, sem binários, erro do gdb, e o dispatch dos breakpoints)
e `tests/debug.domain.test.ts` (domínio puro).

### Depurador real da r23 F2a (`features/debug/`, `tutor_eval::dapc`)

O que o adaptador sabe fazer vem do `initialize` (`dapc::SessionCaps` no `LaunchInfo.caps`) e o que o host
sabe fazer do `debug_capabilities` (adaptador; `timeTravel` com o motivo: Linux, rr, gdb, `perf_event_paranoid`
≤ 1), perguntado uma vez ao abrir a pasta. A barra flutuante (`ui/toolbar.ts`, `#dbg-tb`, arrastável) mostra só
os controlos que funcionam (`domain/caps.ts::toolbarFor`) e lista os outros com o motivo; o lldb-dap não tem
`restartFrame` nem `stepBack`, por isso «Restart frame» e andar para trás ficam escondidos até ao rr (F2b).
Regras:
- Comandos novos: `debug_run_to` (breakpoint temporário + continue), `debug_restart_frame`, `debug_data_breakpoints`
  (`dataBreakpointInfo` + `setDataBreakpoints`; o lldb-dap pára com `reason: "breakpoint"` e `description: "watchpoint N"`),
  `debug_read_memory`, `debug_exception_filters` (só os que o adaptador oferece; o panic do Rust continua a ser o
  breakpoint de função `rust_panic`) e `debug_test_targets` (`tutor_eval::testbins`: `cargo test --no-run
  --message-format=json` + `--list --format terse`; lança com `--exact <teste> --nocapture`). `debug_launch` ganhou `args`
  e `debug_evaluate` o `context` (`repl` na consola: o lldb responde `(int) $0 = 3`).
- A consola diz «may run code»: o DAP não garante avaliação sem efeitos (decisão Q5 do AUDIT-r23). As definições
  de excepção são o panic e os filtros do adaptador; «`Err` por `?`» não existe.
- Triggered e grupos: o DAP não os tem; o cliente só envia um breakpoint com `trigger` depois de o programa parar
  no trigger (`armed`, por sessão) e não envia os de um grupo desligado (`bpActive`). Guardam-se na base do
  Project (migração 9: `breakpoints.trigger_on`, `grp`); o resto das definições (watches, grupos desligados, Just My
  Code, filtros, histórico da consola) no LS por pasta (`dbgcfg:<root>`).
- Parado numa biblioteca (um panic pára no `rust_panic`), o Just My Code selecciona o primeiro frame do projecto; o
  `dbgCurrent` e as inline values seguem o frame seleccionado. O pânico lê-se da saída do programa
  (`domain/exception.ts`) e o cartão `#dbg-exc` vive na `.ed-wrap` por baixo da linha. O Co-Dev recebe os
  contextos `frame` e `panic` (decisão Q3).
- GOTCHA-ordem: o `dx:workspace` do debug pergunta as capacidades num `setTimeout(0)` — o quadro carrega primeiro
  (`board.persist.test`) — e a sessão gdb não faz chamadas novas (`debug.golden.test` fixa a sequência).
- Testes: `cargo test -p tutor-eval dapc testbins dap::` (sessões reais com o lldb-dap e um projecto Cargo real),
  `tests/debug.r23.test.ts` e o passo `debugR23` do auto-teste (o teste da cache LRU do brief falha no depurador, a
  correcção `pop_front`, run to cursor, e passa).

### O F5 encontra o depurador e o programa (D1, `tutor_eval::dbgtools`/`dbgtargets`)

- **O depurador** procura-se no PATH da shell de login (o `setup` dá-o: `dbgtools::set_search_path(lsp::login_path)`;
  a app aberta pelo lançador não via o `lldb-dap` do swiftly nem o de `~/.local/bin`), em nomes com versão
  (`lldb-dap-18`, o do Ubuntu) e em `/usr/lib/llvm-*/bin`, `~/.local/share/swiftly/bin` e no LLVM do Homebrew; o gdb e o
  rr pelo mesmo PATH. O `debug_capabilities` diz onde os encontrou (`adapterPath`, `gdbPath`) e o que instala os que
  faltam neste sistema (`install`, pelo `/etc/os-release`: apt/dnf/pacman/zypper, `xcode-select` no macOS). O painel
  mostra-o (`ui/tools-view.ts`: os comandos com «Copiar» — o dxtutor nunca corre um `sudo` — e «Verificar de novo», que
  pergunta outra vez ao host); só com o gdb diz o que o lldb-dap acrescenta.
- **O programa:** `debug_targets(root)` lista o que se pode depurar — os binários e exemplos de cada pacote Cargo da pasta
  (`cargo metadata --no-deps`, até 2 níveis: workspaces, subpastas, `CARGO_TARGET_DIR`), os pacotes `main` de cada
  módulo Go (`go list`, construídos com `-gcflags=all=-N -l` para `app_local_data_dir/debug-bin/<hash>`) ou, sem nada
  disso, os executáveis ELF/Mach-O da pasta. Um só = esse; vários = a pessoa escolhe; nenhum = pergunta o caminho a dizer
  que não encontrou nada. `debug_build(root, id)` constrói pelo id com o comando do backend (a UI nunca manda um), no
  ambiente da shell de login. Python e o `dlv` do Go ficam para uma fase seguinte.
- Testes: `cargo test -p tutor-eval dbgtools dbgtargets` (um workspace Cargo real), `tests/debug.find.test.ts`,
  `tests/debug.golden.test.ts` (a sessão real agora lista e constrói pelo backend).

### Gravar e reproduzir da r23 F2b (`tutor_eval::rr`, `dapc::DapSession::replay`)

O rr grava (`rr record --bind-to-cpu=<primeiro núcleo P>`: num Intel híbrido o contador de saltos que o rr usa só
existe na PMU `cpu_core`; o rr < 5.9 não conhece o Meteor Lake) e serve a gravação (`rr replay -s 0`); o gdb em
modo DAP (`gdb -i dap -x <rr gdbinit>`, `attach {program, target}`) conduz a reprodução pelo mesmo `dapc`. O
`debug_capabilities` faz uma gravação de teste uma vez por execução (`rr::probe`): sem ela, `rr-cannot-record`
com as palavras do rr. Medido no spike e nos testes reais (`dapc::tests::real_replay_with_rr`):
- O gdb 15 em DAP NÃO tem `stepBack`/`reverseContinue`: andar para trás é a consola (`reverse-next`, `-step`,
  `-finish`, `-continue`); a posição é o `when`/`when-ticks` do rr; o `seek-ticks` do rr precisa de
  `extended-remote` (o `attach` do DAP liga com `target remote`), por isso viajar é um breakpoint temporário no
  sítio da paragem (frame 0) — ou, para uma escrita, o watchpoint no endereço (`*(0x… as *mut usize)`), porque um
  watchpoint pára a meio da linha — até o momento bater.
- GOTCHA-ticks: os ticks do rr são POR THREAD (medido: recuar até antes da thread do teste salta de 1179 para
  118907). Um momento é `(evento, ticks)`: o evento é global e, dentro dele, só corre uma thread.
- GOTCHA-SIGPIPE: o `rr replay` escreve a saída do programa reproduzido no SEU stdout; fechar esse pipe mata o rr
  no primeiro `printf` («Remote connection closed»). O `ReplayServer` drena-o sempre e manda as linhas à consola.
- O panic: o gdb só resolve `__rustc::rust_panic` (o lldb `rust_panic`); o «parar em panic» envia os dois.
- Um watchpoint (`watch -l`) vigia o ENDEREÇO: antes da função começar e depois de sair, outro código usa-o; as
  consultas contam uma escrita enquanto o frame dono da variável está na pilha (a escrita pode estar num método
  chamado: `c.order` muda dentro de `VecDeque::push_back` via `&mut self`) e param quando ele sai; nunca dão
  `continue` no fim da gravação (fecha a ligação do rr). Só pára quando o valor MUDA. O valor lê-se por `print *$N` (o `&expr` guardado), porque onde se escreve o nome
  pode não existir (`self` em vez de `c`). Para trás, a paragem mostra o valor de antes: as mudanças registam-se
  no caminho para a frente.
- A reprodução começa, para o humano, em `main` (um breakpoint-guarda); no fim, `continue` fica no fim.
- Um erro numa consulta ou viagem não fecha a reprodução (`guarded(…, keep)`).
- Testes: `cargo test -p tutor-eval -- rr:: dapc::`, `tests/debug.rr.test.ts` e o passo `debugRR` do auto-teste.

## Quinta feature extraída: backlog, sprints e kanban (`ui-app/src/features/board/`)

Quinta aplicação do procedimento `extract-feature` (ADR-0002, Fases 0–4 concluídas).
Mesmas camadas e regra de dependências:

```
features/board/
  domain/          slug.ts (slug), issue.ts (STAGES + fábrica makeIssue),
                   kanban.ts (selectores inView/points/nodeStatus/autoSprint/
                   sprintCounts), types.ts. PURO.
  application/     ports.ts + board-engine.ts (makeBoardEngine: mkIssue/setStage/
                   autoTest/runIssue/delegate/runSprint/approveIssue/rejectIssue/
                   dropIssue/newIssue/openBoard/genBacklog/genBacklogIssues; deps
                   injectadas por 15 portas; handles opacos → toolResult/cardAppend/
                   cardSet — o motor NÃO toca window nem DOM).
  ui/              actions.ts (1 listener delegado: data-action + data-on; chave
                   própria __boardActionHandler__).
  infrastructure/  legacy-bridge.ts — ÚNICO ficheiro que toca window.*.
features/board.ts  RESÍDUO strangler + raiz de composição: DONO do estado (BL/STAGES,
                   window-backed) e do DOM (renderBoardView); compõe o motor com os
                   adaptadores do bridge, tem a tabela ACTIONS, e re-publica os shims
                   window.* (onclick/VIEW.board de v5/v6 + o catálogo/geradores do
                   monólito que FICAM: composeYaml/appFiles/k8s*/cloudMap + TECH/KIND/
                   CLOUD/isApp/sl/appDir — decisão do dono; desde a U7c/U7d do ADR-0004 os
                   geradores são exports de features/generators.ts e o CLOUD/validateDesign/usd/
                   codeGuard/TASKP chegam à ponte por import, não pelo window).
```

Governada pelas mesmas A7/A8 (está em `FEATURES`). Como o scm/debug, o markup vive no
resíduo e `ui/` só tem `actions.ts`. GOTCHA-decoração: `runIssue`/`delegate`/`runSprint`/
`approveIssue` publicam-se já COMPOSTAS com as políticas que antes eram decorações do
app.ts/v5/v6 (Studio, revisão/explicação, `codeGuard`, dono humano, custo — ADR-0004 U4g3) — as arestas internas e os handlers data-action
resolvem a versão do `window` no acto (`decorated*` do bridge), nunca a função local base.
O `VIEW.board` composto regista-se no board.ts; `renderBoardView` é o corpo base (goldens). O ARRASTAR dos cartões
(`board:card`/`board:col`) vai pelo despachante partilhado desde a U5d do ADR-0004 — os goldens do
quadro foram regenerados nessa altura (decisão do dono; o diff foi só a remoção dos 44 atributos
`ondrag*`/`ondrop`). Rede de segurança em
`tests/board.golden.test.ts` (goldens do pane vazio/povoado, caracterização de
genBacklogIssues/mkIssue, testes de dispatch delegado — o «Delegar» com agente falso) e
`tests/board.domain.test.ts` (domínio puro). **Sem runner guionado (ADR-0006, R3a):** correr
uma issue (Delegar, Sprint, ⚡ Agente) é ramo gitflow → o agente real implementa-a (porta
`agent`, `codevAgentStory`, modo plano) → commit do que mudou → os testes do projecto
(`projectTests`) → «Validação funcional» ou volta a desenvolvimento; a porta `scm.settle()`
espera pela fila git/disco do desktop entre os passos. Sem agente, di-lo. Saíram os
produtores `gen`/`fix` (templates dos geradores), os testes-predicado, o router e as pausas
encenadas — e com eles o bug do `sleep(380)` global. O «Gerar backlog» do Studio cria issues
só com o enunciado e o contexto do desenho na nota. **Backlog por pasta (R3b):** no desktop com pasta, o
quadro carrega-se do backend ao abrir a pasta (`board_load`) e grava-se quando muda
(`board_save`, por detecção de mudança com debounce — `board/domain/persist.ts` mapeia
Issue ↔ Story, o que não tem coluna vai em `meta`); no browser fica em memória. **Equipa do
projecto (R3c):** os escopos dos assistentes (onde escrevem, que comandos correm) derivam-se
da estrutura da pasta aberta (`features/team-scopes.ts`, pura) e o `.dxtutor/team.json` do
projecto manda; gravar a equipa escreve-o lá (sem pasta, no LS). O custo das issues vem do uso
real do agente (porta `onUsage` do agente v2 → contador de uso e `ctx`).

## Multi Co-Dev — o plano paralelo da sprint (Project, fase 1)

Assenta no Project (`board.sqlite3`, `crates/tutor-board/src/project/`), não no quadro Tasks. A sprint guarda
quantos Co-Devs a trabalham (`sprints.codevs`, migração 14, `Op::SetSprintCodevs`, 1–8). O planeador puro
`tutor_board::project::plan::plan_sprint` reparte as issues Ready da sprint por N lanes (uma por Co-Dev) em ondas:
uma issue só começa depois das dependências (onda anterior ou Done) e duas issues que se SOBREPÕEM nunca partilham
uma onda — a segunda fica em série. Sobrepõem-se quando um ficheiro pode ser mudado pelas duas: um ficheiro da pasta
(ou conhecido: change sets, commits ligados, ramo da issue, conflitos do `merge-tree`) apanhado por um glob do âmbito
de cada uma (as regras do `scope_matches` das permissões do Co-Dev, reimplementadas sem regex), ou conhecido das duas;
uma entrada literal conta como ficheiro antes de existir. Dentro da onda, a issue mais pesada vai para a lane com menos
pontos; determinístico (prioridade, rank, chave). Fica de fora, com motivo: não Ready (as dependências à parte), já no
fluxo, dependência que não está em Done nem no plano, ciclo, sobreposição com uma issue no fluxo. O comando
`project_sprint_plan` (SÓ LEITURA) junta a pasta (`tutor_agent::issue_prompt::project_files`, com o `.gitignore`) e o git
(`gitwork::branch_files`/`commit_files`/`predict_conflicts`); a UI desenha-o no Planning (`ui/plan-view.ts`, «Parallel
plan»). Testes: `cargo test -p tutor-board plan`, `board::tests::the_sprint_plan_…` e `tests/project.plan.test.ts`.
Fases seguintes: (2) uma sessão de Co-Dev por lane na UI; (3) uma worktree e ficheiros reservados por Co-Dev; (4) o
«Co-Dev reviewer» assistido, que revê cada merge request e integra num worktree temporário só com os testes a passar e
sem partir o ramo por omissão (sem conflitos, regras do arquitecto); (5) autonomia delegada pelo humano e PRs.

### Fase 2: várias sessões Co-Dev e os dados da porta de integração

**A porta (regra do dono, `docs/v2/QUESTIONS.md` Q9):** uma mudança só é integrada se (1) TODAS as verificações
obrigatórias passam no commit ACTUAL (correm de novo se o ramo andou), (2) o «Co-Dev reviewer» confirma os critérios de
aceitação da issue e (3) o responsável REGISTOU a aprovação funcional. A fase 2 guarda os dados; a 4 aplica a porta.
- **Uma conversa por sessão** (`codev/application/codev-sessions.ts`): cada sessão é um `makeAgentChat` com o seu
  presenter/gate (`ui/session-view.ts`); a à vista escreve no `#ag-msgs` e no `RUN` como antes, as outras num transcript
  fora do documento e num registo de execução próprio (trocar MOVE os nós e aplica o registo, `applyRun`). Começar outra
  issue do Project NÃO fecha a que corre: abre outra sessão. Sem worktrees (pasta sem git; a fase 3 abaixo), só se
  `project_scope_overlap` (só leitura; a regra `plan::overlaps_with` da fase 1) não encontrar sobreposição com nenhuma
  issue que tenha sessão aberta. Com sobreposição (ou se a verificação falhar), recusa com os ficheiros e oferece
  esperar: a issue fica na faixa e começa quando a sessão com que choca FECHAR — todas correm na MESMA árvore de trabalho.
- **Hunks por sessão** (`hunk-review.ts`): um overlay por sessão, as decisões vão para a sessão dona da chamada, o
  `done` de uma não fecha as revisões das outras, e o editor só desenha as sessões não escondidas (`setHidden`: as que
  não estão à vista). Com uma sessão é igual a antes (o overlay composto É o da sessão).
- A faixa «Co-Devs» (`ui/codevs-view.ts`, `#ag-codevs`) só existe com 2+ sessões ou uma issue à espera — com uma
  sessão o painel fica igual (nenhum golden mudou). O separador «Co-Dev run» e o `ctx` seguem a conversa à vista; o
  modo da modebar vale para todas; «Nova conversa» só recomeça a à vista; o quadro Tasks antigo («Delegar») continua
  na à vista.
- **Verificações obrigatórias:** `projects.checks` (JSON `[{name, command}]`, migração 15; `Op::Settings{checks}`),
  editadas nas Settings (`nome: comando` por linha). Desde a fase 4, vazio NUNCA abre a porta: o painel de integração
  oferece gravar o comando de testes detectado (`R.projectCmd("test")`) como verificação.
- **Aprovação funcional:** `Op::ApproveFunctional{key, note?}` / `RevokeFunctional{key, reason}` (colunas
  `issues.functional_*`, migração 15): só com critérios, uma vez, quem/quando do backend, actividade + linha no registo
  de auditoria na mesma transacção (`functional.approve`/`.revoke`); cai se os critérios mudarem. Quem pode:
  `roles::functional_check` no `project_apply` — o `assignee` da issue, ou PO/Tech Lead com equipa no `team.json`.
- Testes: `cargo test -p tutor-board` (`the_functional_approval_…`, `the_mandatory_checks_…`, `another_codev_may_start_…`),
  `cargo test -p dxtutor-ide roles:: board::`, `tests/codev.sessions.test.ts`, `tests/project.gate.test.ts` e o e2e
  `e2e/multi-codev.e2e.ts`. Para a fase 4: correr as verificações no commit actual e confirmar que a aprovação ainda vale
  nesse commit.

### Fase 3: uma worktree e ficheiros reservados por Co-Dev

- **Quando:** a issue que começa com outra sessão aberta (ou que já tem worktree) trabalha numa worktree git própria, no
  ramo da issue (o registado nela, ou `tutor_board::project::branches::branch_name` — a regra do «Create branch» da UI —,
  que fica registado). Sozinha, e a conversa livre, ficam na árvore principal como antes. Numa pasta sem git (ou sem
  commits) vale a regra da fase 2 (`codev-sessions.ts`: `prepare` → `unavailable`).
- **Onde:** `app_local_data_dir/worktrees/<12 hex do SHA-256 do git common dir>/<KEY>` — fora da pasta do projecto, para
  nenhuma ferramenta dele (testes, linters, watchers, pesquisa, o carregador do IDE) lá entrar e nunca aparecer no
  `git status`; o git regista-a (`git worktree list`), por isso uma que ficou de um crash encontra-se ao abrir a pasta.
- **Regras no Rust** (`tutor_eval::gitwork::codev`, caso de uso `src-tauri/src/codev_worktree.rs`, comandos
  `commands/codev_worktree.rs`): `codev_worktree_plan` dá os comandos exactos; `codev_worktree_create` só corre o aprovado
  e audita antes e com o resultado; um ramo em uso noutra worktree (a principal incluída) é recusado, nunca forçado;
  `git worktree remove` nunca com `--force` (alterações por commitar, novas incluídas, mantêm-na); o commit
  (`codev_worktree_commit`, o «✓» da faixa) é na worktree, no ramo dela, depois do secret scan (`guard_commit_as`: o scan
  lê a worktree, o motivo humano é o do projecto) e auditado; o merge no ramo principal é a fase 4.
- **A sessão** (`StartSpec.worktree`, resolvido pelo adaptador a partir das worktrees da app — nunca um caminho da UI;
  `SessionMeta.worktree` para a retoma): `ctx.root` e a raiz da política = a worktree (ler/escrever/editar/grep/bash/
  run_tests, checkpoints, prompt); `Session.project_root` = a pasta (Project, auditoria, papéis, permissões, regras do
  arquitecto, comandos do projecto, redacção, reservas). Os hooks só carregam se o ficheiro da worktree for byte a byte
  o confiado. Fechar remove a worktree se estiver limpa (auditado: `worktree` `removed`/`kept`), depois de esperar até
  10 s que o turno cancelado pare e nunca se outra sessão aberta lá trabalha (`worktree_lock` com o `start`); «recomeçar a
  mesma issue» fecha com `keep_worktree`.
- **Reservas** (`tutor_board::project::claims`, migração 18 `file_claims`: raiz, caminho, sessão, issue, pid, quando):
  o `claim_gate` do `codev_agent` reserva o ficheiro de cada `write`/`edit`/`edit_lines` antes da decisão (transacção
  imediata) e recusa-o se outra sessão aberta o tem, com a issue e a sessão dona; uma escrita recusada devolve a reserva
  que tomou. O que um `bash` mudou também se reserva (um ficheiro de outra vai para o chat, para o modelo e para a
  auditoria, `claim`/`held`). Voltam quando a sessão fecha; as de uma sessão que já não está aberta neste processo, ou
  cujo processo morreu, são abandonadas e retomadas. Sem base do Project (testes, CLI) nada se reserva; uma base que
  falha recusa a escrita.
- **UI:** com worktrees, a recusa por sobreposição da fase 2 passou a «começa, e as reservas decidem» (a sobreposição só
  se diz). Os hunks de uma sessão numa worktree nunca se pintam no editor (são de outra árvore): a barra da revisão diz
  o ramo e «Ver no editor» abre a proposta só de leitura (`hunkReview.proposal`); a faixa mostra o ramo, as reservas,
  «Ficheiros» (só de leitura, `codev_worktree_file`), «Commit» e as worktrees sem sessão («Limpar», aprovado). A faixa
  aparece também com uma só sessão numa worktree ou com worktrees guardadas; sem isso, nada muda (nenhum golden mudou).
- Testes: `cargo test -p tutor-eval gitwork::codev`, `cargo test -p tutor-board claims branches`,
  `cargo test -p dxtutor-ide codev_worktree codev_agent::worktree_tests`, `tests/codev.worktrees.test.ts`,
  `tests/codev.sessions.test.ts`, o e2e `e2e/multi-codev.e2e.ts` e o passo `worktrees` do auto-teste.

### Fase 4: o revisor Co-Dev assistido e a porta de integração

**A porta vive no Rust** (`tutor_board::project::integration::gate`, pura) e é perguntada outra vez no clique de
«Integrar», com os factos lidos nesse momento. Integra-se só se as três valem para as pontas de AGORA: (1) todas as
verificações obrigatórias passaram (exit 0) no candidato e as regras do arquitecto não acharam nada (e, com a porta
guiada da E4, a especificação acompanhou a mudança); (2) o revisor deu
`met` a cada critério, com evidência, para esse candidato e esses critérios; (3) a aprovação funcional existe e foi
dada para os critérios de agora (`issues.functional_criteria`, migração 19). Qualquer mudança de uma ponta, das
verificações ou dos critérios torna a revisão velha (`stale_*`); sem verificações (`none_set`) nunca abre.
- **O candidato** (`tutor_eval::gitwork::integrate`): o ramo da issue fundido na ponta do ramo por omissão — o que a
  pasta do projecto tem em uso — sem tocar em nada (`git merge-tree --write-tree` + `commit-tree`, pais: base e
  cabeça), guardado em `refs/dxtutor/review/<KEY>`; conflito = os ficheiros e nada mais. Destacado numa worktree
  temporária em `app_local_data_dir/integration/<repo>/<KEY>` (removida no fim da revisão, é da app).
- **«Pedir revisão»** (`codev_review_request`, caso de uso `src-tauri/src/codev_review.rs`): só o plano aprovado
  (`codev_review_state` dá o texto exacto), auditado antes (`review.request`) e com o resultado. Corre cada verificação
  lá (todas; comando, exit, tempo, fim da saída mascarado; ambiente da shell de login, sem `GIT_*`), as regras do
  arquitecto da pasta sobre os ficheiros que o candidato muda e o secret scan do que ele traz (`Scope::Between`). Só
  com tudo verde corre o revisor: um `Agent` à parte (não é uma sessão do Co-Dev: nenhum conjunto de ferramentas nem
  prompt de outra sessão muda) com `read`/`glob`/`grep` na worktree temporária e `review_verdict`; recebe o diff
  (40 KB no máximo), os critérios, a DoD e os resultados, nunca o repositório. A evidência é verificada contra o
  candidato (`file`: existe e tem as linhas; `test`: o nome aparece na árvore ou na saída; `output`: a verificação
  correu) e o `overall` tem de bater com os critérios; o que falha volta-lhe. Sem veredicto depois de lhe pedir duas
  vezes = `failed`. Provedor e modelo: os do Co-Dev (`services.codevReview`). Tudo em `integration_reviews`
  (migração 19) com as pontas, o commit e a árvore.
- **«Integrar»** (`codev_review_integrate`): porta outra vez → comando aprovado → auditoria `review.integrate` antes →
  `undo_snapshot` → secret scan (bloqueado → o `guard` partilhado pede motivo) → `git merge --ff-only <candidato>` na
  pasta do projecto (pára com alterações que o git sobreporia; nunca push nem force) → auditoria com o resultado →
  `ProjectStore::record_integration` (nunca uma `Op`: a UI não pode afirmar uma integração) liga o commit, regista
  `integrated` e anda com a issue um passo de cada vez pelo `move_check`, sem excepções (`held` onde uma regra recusa).
  Fase 3: a sessão aberta da issue fecha pela UI (reservas e worktree pelas regras dela); sem sessão, a worktree do
  Co-Dev sai se estiver limpa (auditado). O ramo fica.
- **UI** (`features/integration/`, A7/A8): o painel `#ig-panel` (por baixo do `#approval`) com as três condições, a
  evidência de cada uma e porque é que «Integrar» está desligado; abre-se pelo ⇥ da faixa «Co-Devs» e pela secção
  «Integration» do painel da issue no Project (só com ramo). Um código que o painel não conhece nunca diz «ok».
- Testes: `cargo test -p tutor-eval gitwork::integrate`, `cargo test -p tutor-board integration migration_19`,
  `cargo test -p tutor-protect between`, `cargo test -p dxtutor-ide codev_review` (repositórios reais e um modelo
  falso: cada ramo da porta), `tests/integration.test.ts`, `tests/codev.worktrees.test.ts` e o passo `integration` do
  auto-teste (sem modelo: a porta recusa no Rust). Fase 5: abaixo.

### Fase 5: autonomia delegada e pull requests

**As regras do dono, no Rust:** a autonomia nunca salta a porta da fase 4 (as três condições para as pontas de AGORA) e
nunca dá a aprovação funcional — essa é sempre de uma pessoa; o revisor nunca age sozinho sem uma delegação. Sem
delegação nada acontece e nada se grava: é a fase 4 tal e qual.
- **Delegar** (`tutor_board::project::autonomy`, migração 20: `autonomy_delegations`, `autonomy_events`,
  `autonomy_switch`, `remote_branches`, `integration_prs`): uma issue ou uma sprint, as acções `review` (pedir a revisão
  quando a sessão Co-Dev acaba a issue), `integrate` (merge local com a porta aberta) ou `pr` (push + pull request com a
  porta aberta; `integrate` e `pr` excluem-se), 1–168 h, revogável. Quem pode: `roles::delegation_check` (issue: o
  `assignee` ou PO/Tech Lead; sprint: PO/Tech Lead; sem pessoas no `team.json` nada é imposto), perguntado ao delegar e
  OUTRA VEZ, para quem delegou, antes de cada uso (`grantor_role`). Delegar, revogar, pausar e retomar gravam a linha de
  auditoria na mesma transacção (`autonomy.grant`/`.revoke`/`.pause`/`.resume`).
- **O ciclo** (`src-tauri/src/codev_autonomy.rs`, runtime instalado no arranque; sem ele, nos testes, nada corre):
  gatilhos `session_finished` (o `settle_flow` depois do `finish_issue`, a issue em Review), `committed` (o «Commit» da
  faixa, só se a autonomia parou por trabalho por commitar), `review_done` (uma revisão com tudo `met`) e
  `functional_approved` (o `project_apply`). Antes de cada acção: o interruptor geral (uma linha para toda a app; pausar
  pára as revisões autónomas a correr), o papel de quem delegou e o limite (`MAX_ACTIONS_PER_HOUR` = 6 por projecto).
  A revisão usa o mesmo plano que um humano aprovaria (`request_as`); integrar usa o caminho do clique (`integrate_as`:
  undo, auditoria antes e com o resultado, `record_integration` sem excepções) com o secret scan ESTRITO
  (`tutor_protect::scan::guard_strict`: um achado pára e nunca consome o `allow_once` de um humano). Cada passo, feito ou
  parado, é um `Event` com as linhas de auditoria que escreveu (`mode = autonomous`, `decided_by = delegation:<id>:<quem>`)
  e vai à UI por `codev-autonomy://event`; nunca repete sozinho (as mesmas pontas não se revêem outra vez).
- **Pull request** (`src-tauri/src/codev_pr.rs`, `tutor_eval::gitwork::publish`, `tutor_eval::gh::create_pr_with`): a
  mesma porta; `gh` instalado e com sessão ANTES de enviar (nunca faz login nem merge); push de `<commit revisto>:refs/
  heads/<ramo>` — nunca o ramo por omissão nem o `HEAD` do remoto (nem `main`/`master`/`trunk`), nunca `--force`/`+`,
  nunca não-fast-forward, nunca para um ramo remoto que o dxtutor não criou; `GIT_TERMINAL_PROMPT=0`, ssh em batch. O
  corpo (`autonomy::pr_body`, mascarado) leva as verificações com o commit candidato, o veredicto por critério com a
  evidência e quem aprovou funcionalmente e quando. Um pull request por revisão. `DXTUTOR_GH` aponta outro `gh` (o
  runner do auto-teste usa um falso que falha).
- **UI** (`features/integration`: `domain/autonomy.ts`, `application/autonomy-service.ts`, `ui/autonomy-view.ts`): a
  secção «Autonomy and pull request» do `#ig-panel` (o interruptor, o modo, o pull request, as delegações e o editor, o
  registo com «audit #N»). Comandos `codev_autonomy_state/grant/revoke/pause` e `codev_pr_state/open` (348). Nenhum
  golden mudou (o painel só existe no desktop).
- Testes: `cargo test -p tutor-board autonomy migration_20`, `cargo test -p tutor-eval gitwork::publish gh::`,
  `cargo test -p tutor-protect between`, `cargo test -p dxtutor-ide codev_autonomy roles::` (repositórios reais, um
  remoto bare local, um `gh` falso e um modelo falso: cada porta fechada pára uma vez), `tests/integration.autonomy.test.ts`
  e o passo `autonomy` do auto-teste (sem modelo nem GitHub: a pausa e a porta param o gatilho no backend, o pull request é
  recusado no Rust e o remoto fica vazio).

## `/backlog` e `/project`: o backlog e o Project feitos pelo Co-Dev (conjunto 11)

O backlog nasce da pasta seleccionada (código, README, desenho) ou de um pedido, e vai para o Project — nunca para o
quadro Tasks. Duas skills embutidas (`tutor_agent::extensions::builtin_commands`; um `.dxtutor/commands/<nome>.md` com
o mesmo nome substitui-as) e duas ferramentas do anfitrião (`src-tauri/src/backlog.rs`), só nas sessões de backlog
(`StartSpec.backlog`, âmbito `backlog`, `TOOLSET_VERSION` 11 — as outras sessões ficam iguais):
- **`/backlog <contexto>`**: o Co-Dev investiga a pasta e chama `backlog_propose` (não é só de leitura: em Manual o
  humano permite-a). As regras são do Rust (`tutor_board::project::backlog::validate`): critérios em
  Dado/Quando/Então, história nas stories, âmbito com ficheiros reais (relativos, dentro da pasta; um ficheiro novo com
  o caminho que vai ter), dependências sem ciclos — o que sai dele pode ficar Ready. Os problemas voltam ao modelo; um
  rascunho bom grava-se em `.dxtutor/backlog.json` e aparece no chat (`backlog://proposal`).
- **`/project <contexto>`** (na mesma sessão, se aberta): `project_propose` (só leitura) lê o ficheiro e valida o plano
  (`validate_plan`: método, iteração, sprints por ordem com as dependências antes, capacidade). O cartão oferece «Create
  the Project» e «Create and approve Ready»; o diálogo partilhado confirma, e `project_create_from_backlog` cria tudo
  numa transacção (`ProjectStore::create_from_backlog`), só se o ficheiro ainda for o do plano (`hash`), auditado antes
  e com o resultado. Uma issue cujo título o projecto já tem não é criada outra vez. Ready só com o papel (PO/Tech Lead)
  e só às issues a que não falta mais nada (a aprovação cobre os itens da DoR do projecto). Depois, cada issue Ready
  tem «Work on it with Co-Dev» (o prompt da issue, `project_issue_prompt`, com o âmbito e o código; um ficheiro do
  âmbito que ainda não existe diz «cria-o»).
- **O que já está construído (conjunto 18, `TOOLSET_VERSION` 18):** o `backlog_propose` das sessões novas aceita
  `done: {files, tests, note}` numa issue (o do 11 recusa-o; uma sessão do 11 retoma com a ferramenta de antes). As
  regras são do Rust: `validate` (pelo menos um ficheiro, sem globs, uma construída só depende de construídas, nunca
  numa sprint do plano) e `check_evidence` contra a pasta (os ficheiros existem; os testes existem e são ficheiros de
  teste, `methods::is_test_change`). O cartão mostra-as à parte com a evidência e uma caixa (marcada) para as criar em
  Done; o diálogo de aprovação lista-as. Com `done`, o `project_create_from_backlog` pede o papel (PO/Tech Lead, como
  um Done), volta a conferir a evidência, marca os critérios e a DoD e move-as `todo → done` com a actividade
  `imported`; os relatórios não as contam no tempo de ciclo (`reports::Hist.imported`). Sem `done`, ficam em To do
  com a evidência na descrição.
- **O Studio**: o «Generate backlog & delegate» (e a paleta, e o quadro vazio) com o agente manda `/backlog` com o
  desenho (`board/domain/backlog-context.ts`: componente, tecnologia, pasta, estado, ligações); sem agente (browser)
  fica o gerador antigo do quadro Tasks.
- Testes: `cargo test -p tutor-board backlog`, `cargo test -p dxtutor-ide backlog`, `cargo test -p tutor-agent`
  (`the_ide_commands_expand…`, `a_scope_file_that_does_not_exist_yet…`), `tests/codev.backlog.test.ts`,
  `tests/project.backlog.test.ts` e o caso do conjunto 11 em `tests/codev.agent-chat.test.ts`.

## Cada método muda as regras, e o Co-Dev segue-as (Project, Board B)

As regras vivem no Rust: `tutor_board::project::methods` (puro: defaults por método, a mudança de método,
`is_test_change`) e o `move_check`/`capacity_rule`/`tdd_gap` do `project/mod.rs`. Toda a regra é ultrapassável com
um motivo, gravado como `override` («excepção (código): motivo») na actividade da issue.
- **Método:** escolher um aplica os seus valores (iteração, WIP de `progress`/`review`/`accept`, sugestões de DoR/DoD,
  na língua pedida) SÓ onde a definição ainda é a do método anterior (uma DoR/DoD vazia nunca é do utilizador). O
  `project_method_preview` (só leitura) mostra o que muda e o que fica; o `settings` com `method` aplica a mesma
  mudança, e os campos do mesmo op ganham depois dela. GOTCHA-testes: escolher Scrum/XP passa a trazer itens de DoR —
  um teste que só quer as verificações fixas passa `"dor": []`.
- **Kanban:** um `expedite` entra numa coluna exactamente no limite de WIP (no máximo um acima dele; a actividade
  di-lo); o quadro ordena cada coluna por classe de serviço (`cardOrder`). Sem capacidade nem DoR nas mudanças.
- **Scrum, XP, Scrum + XP:** capacidade da sprint (`capacity`) em `plan_issue`, `create_issue` com sprint e
  `update_issue` com pontos — recusa só quando a mudança acrescenta pontos e passa a capacidade; fechar uma sprint e
  passar o resto à seguinte não é recusado. A DoR do projecto marca-se por issue (`issues.dor_done`, migração 17,
  como a `dod_done`): entra na prontidão (`DoR: «item»`) e na saída de To Do.
- **XP, Scrum + XP — teste primeiro:** de Em curso para Review, uma issue com change sets do Co-Dev precisa de uma
  linha `tdd`/`red` do registo de auditoria (o anfitrião grava-a no primeiro `run_tests` que FALHOU com só testes
  mudados — `tdd_observe`) cujos ficheiros de teste estejam nas alterações aceites. Trabalho só humano não é verificado.
- **Co-Dev:** a issue passa a Em curso pela mudança normal quando a sessão COMEÇA mesmo (`codev_agent::send`, que
  bloqueia o pedido se o Project recusar — uma sessão da fase 2 pode esperar pelos ficheiros de outra); se o WIP de Em
  curso já a recusaria, a UI pergunta antes o motivo (`startWipRefusal`) e move-a como `override`. O `codev_finished` usa o `move_check` (WIP, um passo, teste primeiro) e,
  recusado, deixa a issue onde está com uma entrada `held`. O prompt tem o bloco «Método» (`methodology_block`, um
  marcador `{{metodologia}}`; ≈ 150 tokens no máximo). Conjunto de ferramentas 10: o `finish_issue` responde a cada
  item da DoD (o anfitrião dá-a em `FlowState.dod`) e o store recusa a Review a um relatório com `dod` incompleto; as
  sessões do conjunto 9 retomam com o esquema antigo.
- Testes: `cargo test -p tutor-board` (`methods::`, e os `…method…`/`capacity`/`expedite`/`dor`/`codev_finished`/
  `test_first` do `project::tests`), `cargo test -p tutor-agent` (`issue_prompt`, `finish_v10`), os `codev_agent::tests`
  de início, `held` e passo vermelho, e `tests/project.methods.test.ts`.

## Métricas honestas e insights do Project (Board A)

Os relatórios da sprint já não reescrevem o passado. A migração 16 da base do Project grava o histórico: `sprint_scope`
(cada issue que entra/sai de uma sprint — criada nela, `PlanIssue`, transitada no `CloseSprint`, apagada — com a
estimativa desse momento), `estimate_changes` (antigo → novo; a actividade diz `estimativa 3 → 8`), `sprint_snapshots`
(`start` no `StartSprint` = o compromisso; `close` no `CloseSprint`, antes da transição) e `sprints.started_at`/`closed_at`;
`projects.history_since` diz quando o registo começou. O `TestsRun` passou a registar o `blocked` quando bloqueia. Quem
mexe na sprint ou nos pontos de uma issue usa `record_scope`/`record_replan` e grava o `estimate_changes` (no `mod.rs`).
`reports.rs` reconstrói cada dia (membros, estimativa e estado desse dia; uma issue já Done no início não conta): o
burndown (ideal a partir do comprometido), o burnup (âmbito + feito) e a velocidade comprometido vs feito (das
fotografias, sobrevive à transição). Nada é preenchido para trás: uma sprint começada antes da migração é `partial`
(sem compromisso; antes do registo, o âmbito e as estimativas são os de hoje). `insights.rs` é PURO: previsão do fim
(ritmo dos últimos ≤5 dias, pelo burnup), mudança de âmbito, sem estimativa, fiabilidade do compromisso, cartões
envelhecidos (vs p85 do ciclo), bloqueios, custo por ponto/derrapagem (auditoria `turn`) e retrabalho (testes); cada
um com gravidade, código, parâmetros e chaves, ou um `Withheld` com o que falta (nunca adivinha). A UI tem a frase de
cada código em `ui/reports-messages.ts` (en + ptAO) e desenha-os em `ui/reports-view.ts`; uma chave abre a issue
(`pj-open`). Testes: `cargo test -p tutor-board` (`insights::`, `tests::sprint_scope_…`, `the_burndown_…`,
`velocity_…`, `a_sprint_started_before_…`, `schema::tests`) e `tests/project.reports.test.ts`.

## Sexta feature extraída: Visualize execution (`ui-app/src/features/visualizer/`)

Sexta aplicação do procedimento `extract-feature` (ADR-0002, Fases 0–4 concluídas).
Um pipeline de compilador de um subconjunto de Rust + um overlay de execução
passo-a-passo. Mesmas camadas e regra de dependências:

```
features/visualizer/
  domain/          lexer.ts (vzLex+vzErr), parser.ts (vzParse→AST {fns}), hints.ts
                   (vzHints), narrate.ts (vzTell+VZSEEN, importa esc do core),
                   samples.ts (VZS), constants.ts (VZSZ/VZR/hex), types.ts. PURO.
                   interpreter.ts (vzRun + modelo de memória) — tipado desde a U4i3 do
                   ADR-0004 (o escalar `v` do valor fica `VzScalar = any`, o único any
                   deliberado). PURO (A7/A8 verdes).
  application/     ports.ts (VisualizePorts {run,narrate,resetSeen}) + visualize.ts
                   (buildVisualization: resetSeen→run→constrói notas; deps injectadas).
  ui/              actions.ts (bindActions: 1 listener delegado; guard no document, não
                   window; chave própria __vizActionHandler__).
  infrastructure/  legacy-bridge.ts — ÚNICO ficheiro que toca window.*.
features/visualizer.ts  RESÍDUO strangler (tipado desde a U4i2 do ADR-0004; FORA da subárvore) + raiz de
                   composição: DONO do overlay (vizOpen/vzRender/vzArrows/vzGo/vzPlay/…)
                   e do boot7 (decora VIEW.lt/VIEW.hood, EACT/MENUS/CMD); importa o motor
                   do domínio e o caso de uso, constrói a TABELA de acções (data-action)
                   e re-publica os shims window.* (boot7/VZ/VZS/viz*/vz* — startup.ts,
                   i18n e onclick inline resolvem por global).
```

Governada pelas mesmas A7/A8 (está em `FEATURES`). Como scm/debug/board, o overlay/markup
vive no resíduo e `ui/` só tem `actions.ts`. Particularidades: (1) o motor é PURO e
auto-suficiente → `application/` não tem porta de infraestrutura (só injecta funções do
domínio); (2) o overlay injecta o seu próprio `#viz` no `document.body` e decora
`VIEW.lt`/`VIEW.hood` (shims do app.ts/registo do codereview) só em `boot7` (não corre no harness) — por
isso o golden caracteriza o overlay via `vizOpen` com fonte explícita, sem fixtures;
(3) `interpreter.ts` usa os bytes de controlo `U+0000`/`U+0001` como sentinelas no `fmt`
(não mexer). Rede de segurança em `tests/visualizer.golden.test.ts`: 14 snapshots (motor
puro vzLex/vzParse/vzHints/vzRun/vzTell + overlay `#viz`) + 6 testes de dispatch delegado
(o golden strippa data-action → não prova o wiring).

## Sétima feature extraída: Infra (`ui-app/src/features/infra/`)

Sétima aplicação do procedimento `extract-feature` (ADR-0002, Fases 0–4 concluídas) e
o ÚLTIMO resíduo @ts-nocheck de feature. Dois motores num só pane: runtime de
contentores / dev-container / Kubernetes + environments / drift / observabilidade.
Decisão do dono: a subárvore nasce INTEIRAMENTE TIPADA (nenhum `@ts-nocheck` novo; A6
fica 8). Mesmas camadas e regra de dependências:

```
features/infra/
  domain/          types.ts, constants.ts (RTN/KCTX/ENVL/DSTY + defaultEnvs/Envx),
                   kubernetes.ts (projectContext/devcontainerJson/appEnv/k8sInfra/k8sDocs),
                   secrets.ts (urlHosts/designApps/dbSlugs/localSecrets/deriveSecrets/
                   secretCheck), environments.ts (envDeps/envStateOf/envHealthOf/
                   driftReport/commitsBetween), observability.ts (seeded/spark/obsLine/
                   buildObs — relógio injectado). PURO e TIPADO; recebe o mundo por arg.
  application/     ports.ts (State/CatalogPort/Workspace/Scm/Persist/Terminal/Nav/
                   Notifier/View/Clock) + infra-engine.ts (makeInfraEngine: orquestração
                   rtConnect/k8sConnect/dcAttach/dxDeploy/k8sScale/k8sDown/promote/
                   redeployEnv/initSecrets/envState/driftReport/… + wrappers dos
                   geradores; deps injectadas; hidratação de LS preguiçosa em closure).
  ui/              actions.ts (1 listener delegado: data-action + data-on; chave própria
                   __infraActionHandler__).
  infrastructure/  legacy-bridge.ts — ÚNICO ficheiro que toca window.*.
features/infra.ts  RESÍDUO strangler (tipado desde a U4i1 do ADR-0004; FORA da subárvore) + raiz de composição:
                   DONO do estado (ENVS/ENVX/K8S/DEVC/OBS window-backed) e do DOM
                   (renderInfraPane base v5+decoração v6 dobradas, renderEnvsView,
                   renderObserveView, drawRemote/infraDraw, cache OBS/polling); compõe o
                   motor com os adaptadores do bridge, tem a tabela ACTIONS, e re-publica
                   os shims window.* (envPrime/envDrift/envDriftStyle; rtConnect/k8sConnect/
                   dxDeploy publicados consultam a porta desktopPorts.infra (U4h4), e dcAttach/dcDetach/
                   k8sScale/k8sDown também (ADR-0006 R5b: sessão devcontainer_session_* e kubectl
                   reais; no browser não fingem); os ambientes staging/production lêem-se e
                   promovem-se pela porta EnvCluster (desktopPorts.infra.cluster, R5c1: kubectl
                   get/apply -f - com os segredos do ambiente) e a observabilidade pela porta
                   ObsSource (desktopPorts.infra.obs, R5c2: stats/compose logs, kubectl top/logs;
                   sem séries semeadas) — ACTIONS chama window.X).
```

Governada pelas mesmas A7/A8 (está em `FEATURES`). Particularidades: (1) o domínio é
TODO tipado — interfaces locais (Design/TechSpec/KindSpec/K8sState/Secrets/…) no centro,
os `any`/casts das formas opacas do monólito confinam-se ao bridge; (2) o `#pane-infra` nasce no `boot5`
(no `app/boot-steps.ts` desde a U4j5c), que não corre no harness → `infra.golden.test.ts` reproduz esta
fixture (e o antigo shim `RP.infra`) em `provideFixtures()`; (3) o estado window-backed PERSISTE entre testes no
jsdom mas a reavaliação de `infra.ts` reassigna `window.ENVS/ENVX/K8S/…` por `bootApp`;
LS é inoperante em headless (persistência é porta de infra, não se caracteriza). Rede de
segurança em `tests/infra.golden.test.ts` (3 goldens de #pane-infra + caracterização do
motor runtime/K8s/secrets/drift/obs + 6 testes de dispatch delegado) e
`tests/infra.domain.test.ts` (domínio puro, fixture sintética de design+catálogo).

## Oitava feature: painel inferior real (`ui-app/src/features/panel/`)

Não é uma extracção do monólito: é a feature NOVA que, **só na app desktop**, substitui a
demo do painel inferior por dados reais do workspace (sessão `develop-painel-inferior`).
Nasceu tipada e em camadas (governada por A7/A8):

```
features/panel/
  domain/          types.ts, shell-integration.ts (OSC 633/OSC 7), links.ts (ficheiro:linha,
                   URLs), problems.ts (agrupar/filtrar/juntar LSP), naming.ts. PURO.
  application/     ports.ts + terminals.ts (instâncias, grupos de divisão, tarefas com código
                   de saída real, histórico de comandos), problems-service.ts (scan em voo
                   único + debounce), output.ts (canais).
  ui/              terminal-view.ts (xterm.js), problems/output/services/assistant-view.ts,
                   actions.ts (chave __panelActionHandler__).
  infrastructure/  tauri.ts (pty_*, problems_scan, ports_list, eventos) + legacy-bridge.ts
                   (ÚNICO com window: DXR/FS/openPath; publica DXR.term, termOwnsKey,
                   diagnostics/drawProblems/drawStack reais).
  index.ts         raiz de composição; só arranca com `isDesktop()`.
```

Backend: `pty.rs` (várias sessões por id, UTF-8 inteiro entre leituras, código de saída),
`shell_integration.rs` (bash `--init-file` com marcador `PS0`; zsh `ZDOTDIR`), `shellenv.rs`
(ambiente da shell de login, para os checkers verem o node do nvm/cargo do rustup),
`problems.rs` (cargo check/tsc/go vet/ruff/eslint → Problem; eslint segue o script `lint`
do `package.json`), `ports.rs` (`/proc/net/tcp`), `commands/panel.rs`.
Particularidades: (1) não entra no harness de goldens — o caminho do browser/testes continua
a demo e os goldens ficam intactos; a rede é `tests/panel.{domain,application}.test.ts` +
o passo `panel` do auto-teste desktop (`platform/desktop/selftest.ts`: PTY real, /dev/pts,
integração de shell, scan); (2) `runInTerm` (`platform/desktop/terminal.ts`) delega em `DXR.term.runTask` (tarefas num PTY); o terminal de
linha `#term` fica para o terminal partilhado do PairCode; (3) `features/shortcuts.ts` chama
`termOwnsKey(e)` nos atalhos globais — com o foco no xterm, as teclas são da shell excepto
a lista curta de `isAppKey` (estilo `commandsToSkipShell` do VS Code).

## A camada desktop (`ui-app/src/platform/desktop/`, ADR-0004 U4h)

O que só existe na app Tauri (pastas no disco, autosave, terminal e git reais, modelos reais,
docker/kubectl) vive em `platform/desktop/`: `context.ts` (os clientes IPC, o objecto `R` =
`window.DXR`, processos `sh`/`git`/`stream`, a fila `enqueue`/`idle`, e os serviços tardios
`ctx.flushSave`/`ctx.syncGit`/`ctx.envFor`/`ctx.runInTerm`/… que cada módulo preenche) e um
módulo por área com um `install<Área>(ctx)` (terminal, workspace, git, llm, agent-tasks,
infra, remote, ext; o `demos` saiu na R3a do ADR-0006) + `selftest.ts`. O `bridge.ts` é só a composição: sai no browser, cria o
contexto, instala os módulos pela ordem das antigas secções (a ordem dos efeitos no eval
importa) e corre o arranque. Regra ao mexer: um módulo usa os serviços de outro SEMPRE por
`ctx.x(...)` no acto (nunca capturado no install), e nada de nomes soltos que resolvam para
um global por acaso. A U4h1 só mudou o código de sítio; a partir da U4h2 cada decoração
`window.X = …` passa a uma PORTA definida pela feature dona (`application/ports.ts`) e
registada em `app/desktop.ts` (`desktopPorts.<feature>`): o dono consulta-a no acto, nas
versões que publica, e a porta recebe a versão simulada como último argumento. Já migrado:
`scm` (commit/checkout/gitMerge/gfFinish — U4h2), `terminal` (run/termExec/promptHTML — U4h3), `stack` (dxRun/dxStop/drawStack) e `infra`
(rtConnect/k8sConnect/dxDeploy/VIEW.observe) — U4h4, `codev` (updateAgentUI/testProv/provState/
VIEW.settings/runMission) e `board` (runSprint) — U4h5a. O `SAMPLE` é estado que o
desktop configura (não uma decoração; o `LIVE_OK`, nunca lido, saiu na U7p11). `explorer` (syncTree), `welcome` (VIEW.welcome), `changelog`
(clLog/clShow) e `ext` (loadJSZip) — U4h5b. Ficam como CONTRIBUIÇÕES do desktop (não portas):
os itens do menu File, as entradas da paleta e o Ctrl+O — dissolvem-se quando as features
registarem os seus comandos (U7).

## Acções delegadas partilhadas (`ui-app/src/app/actions.ts`, ADR-0004 U5)

Os módulos sem despachante próprio emitem `data-action="dono:nome"` (+ `data-on`, o único payload —
os goldens tiram exactamente `data-action`/`data-on`) e registam a tabela com `registerActions`. O
despachante é o PRIMEIRO listener do document (primeiro import do `main.ts`) e imita o handler
inline: corre os antepassados com acção pela ordem da borbulha, `c.stop()` = `event.stopPropagation()`,
cede a um `el.onclick = f` posterior e a controlos desactivados. As acções chamam as funções
publicadas no acto (`callGlobal`) — não troques por ligações locais sem ver se alguém decora a
publicada. Handlers inline novos não: a métrica U5 do `ui-metrics.sh` está em 0, e desde a U5e o
CSP da app (`script-src 'self'`, sem `'unsafe-inline'`) bloqueava-os de qualquer forma. O passo `csp`
do auto-teste desktop prova-o na app real.

## Atalhos e zoom (`features/shortcuts.ts`, `app/zoom.ts`, `platform/desktop/zoom.ts`)

- **Cada tecla anunciada faz o que o seu comando faz.** O e2e `e2e/shortcuts.e2e.ts` lê as teclas da paleta (`CMD`) e
  dos menus (`MENUS`), corre o comando numa página limpa (o `localStorage` também: os breakpoints ficam lá), abre-a
  outra vez, carrega na tecla e compara o que se vê; uma tecla sem efeito também falha. Tecla nova num menu ou na paleta
  = este e2e verde (`CI=1 npx playwright test -c ui-app/e2e/playwright.config.ts shortcuts`).
- **Ctrl+L** abre ou fecha a conversa do Co-Dev (`toggleChat`, `features/codev.ts`); com o foco num terminal real a
  tecla é da shell (limpa o ecrã), como no VS Code.
- **Zoom da janela, só no desktop** (como o VS Code): Ctrl+= / Ctrl++ / Ctrl+- / Ctrl+0 (e o teclado numérico) e
  Ctrl+roda do rato; níveis −5…+8, factor 1,2^nível, guardado em `dx-zoom`; `plugin:webview|set_webview_zoom` (permissão
  `core:webview:allow-set-webview-zoom` na capability). Fora dos 100 %, o `#st-zoom` da barra de estado mostra a
  percentagem e um clique repõe. Com Alt a tecla não conta (o AltGr chega como Ctrl+Alt).

- **Anular e refazer** (`app/edit-history.ts`, 2026-12-01): o WebKitGTK da app no Linux NÃO liga Ctrl+Z/Ctrl+Shift+Z/
  Ctrl+Y ao anular nativo (medido com teclas X reais: nada acontecia). O editor guarda o histórico de cada ficheiro (o
  texto do FICHEIRO, em diferenças; escrever seguido sem pausa de 1 s nem Enter é um passo) e trata as três teclas e o
  menu Edit; sobrevive à troca de separador, e uma mudança feita por outro caminho (disco, Co-Dev, rename) apanha-se na
  pintura seguinte e também se anula. O Ctrl+Z do último bloco do Co-Dev continua primeiro. Nos outros campos de texto,
  o `shortcuts.ts` manda as teclas ao `execCommand('undo'|'redo')`. Testes: `tests/edit-history.test.ts`.

## RUN: correr o projecto como ele diz que corre (`tutor_eval::runplan`, 2026-12-01)

Decisões do dono: Ctrl+R e Ctrl+F5 = RUN; F5 = depurador quando há um alvo depurável, senão o RUN; Shift+F5 pára.
Na primeira vez o RUN mostra as maneiras detectadas (a recomendada à frente) e lembra a escolha por pasta; o
`.dxtutor/run.json` do projecto pode fixá-la para a equipa. Os logs vão ao vivo para o terminal de tarefa e para um
separador «Run log» (níveis, serviços, modo dev/debug). Fases: R1 detecção · R2 o RUN e as teclas · R3 o «Run log» ·
R4 integração.
- **R1 — o que corre (só leitura, regras no Rust):** `run_plan(root)` devolve cada maneira, com o comando EXACTO, a
  paragem, os comandos de logs por serviço, as portas, a ferramenta em falta e uma impressão digital
  (`fingerprint`: o comando + o texto do projecto que decide o que faz — a receita do Makefile, o script, a entrada do
  `run.json`; o R2 pede aprovação na 1.ª vez e quando ela muda). Ordem: `run.json` › devcontainer (a melhor maneira da
  raiz dentro da sessão, `container::session_run_line`) › Compose (Delonix primeiro num projecto Delonix — Delonixfile, manifesto ou o `.delonixignore`
  que todos os templates trazem —, senão Docker e Podman; só os motores instalados) › manifesto Delonix (`delonix build -t <img> -f Delonixfile .` só das
  imagens com o nome de um contentor/aplicação/stack, + `delonix stack apply -f delonix-manifest.yaml`; `kind:
  Container`, `Stack` e `Application`) › Makefile (`dev`/`run`/`start`/`serve`/`up`/`watch`, com o `##`) ›
  `package.json` (`dev`/`start:dev`/`start`/`serve`/`preview`, gestor pelo lockfile) › `cargo run [-p]`, `go run`,
  Django/FastAPI/`python3 main.py`. As ferramentas procuram-se no PATH da shell de login. Medido com os 13 templates e
  com `delonix init`: `docker compose config`, `delonix compose config`, `delonix stack validate` e `make -n` aceitam
  os comandos. Testes: `cargo test -p tutor-eval runplan`.
- **R2 — o RUN e as teclas (`features/runner/`, A7/A8; `app/run-keys.ts`):** as teclas, os menus, a barra do editor e
  a paleta chamam as MESMAS funções (`runProject`, `runOrDebug`, `stopRunOrDebug`), que lêem `services.runner` no acto;
  sem ele (browser, ou sem pasta) fica o de antes (o `dxRun` do Studio, o depurador). O F5 depura quando há sessão,
  binário Cargo na raiz ou `CMakeLists.txt` (`dbgHasTarget`). O Ctrl+R era o «recarregar» do webview (a página
  perdia o estado). Escolha: a da pessoa (`run-choice:<raiz>`) › a `default` do `run.json` › a única › pergunta na
  paleta. A aprovação partilhada mostra o comando, a pasta e o texto que o define, e só volta quando a impressão
  digital muda (`run-trust:<raiz>`, LS); CADA arranque vai à auditoria (`run.start`), e sem auditoria não corre. Uma
  configuração do devcontainer levanta a sessão primeiro, com as `forwardPorts` publicadas (`session_up_with_ports`).
  Corre num terminal de tarefa `RUN · <rótulo>` (interactivo) sem esperar pelo fim; um destacado (Compose/Delonix)
  fica «de pé» até ao Stop. Parar = `DXR.term.stopTask(rótulo)` (Ctrl+C no PTY, 8 s, depois mata) + o `stop` do plano
  num terminal `… · stop`. Testes: `tests/runner.test.ts`, `cargo test -p tutor-eval runplan forwarded`,
  `cargo test -p dxtutor-ide devcontainer`.
- **R3 — o «Run log»** (`domain/log.ts`, `application/run-log.ts`, `ui/log-view.ts`, `styles.css`): o separador do
  painel nasce no primeiro RUN (só desktop: nenhum golden muda). Entra a saída do terminal da tarefa (`runTask` com
  `onData`: o PTY entrega os pedaços ao xterm E ao registo) e, num destacado de pé, os `logs -f` de cada serviço do
  plano (`DXR.streamCmd`, `cd '<pasta>' && …`, mortos no Stop). Linhas limpas (CSI/OSC fora; o `\r` de uma barra de
  progresso fica com o último estado), o prefixo `serviço | ` só na saída de um Compose/Delonix, o nível pela linha
  (JSON/pino, logfmt, `[INFO]`, `ERROR:`, pânico, traceback, `error[E…]`), continuações herdam-no. 10 000 linhas no
  registo, 2 000 no documento; a vista ACRESCENTA nós e só redesenha tudo quando a corrida ou os filtros mudam; o
  campo do filtro nunca é redesenhado. Modo debug por pasta (`run-dev:<raiz>`): `DEV_ENV` por cima das variáveis do
  plano, reinicia o que corre e vai na linha da auditoria. O Compose corre em primeiro plano (`up --build`): os serviços
  chegam prefixados na saída da tarefa; o plano dá-lhe `COMPOSE_PROGRESS=plain` (no terminal, o progresso redesenha o
  ecrã e cada quadro seria uma linha). Testes: `tests/runner.log.test.ts`, `cargo test -p tutor-eval runplan`.
- **R4 — integração** (`domain/summary.ts`; no painel `domain/run-card.ts`, `ui/run-card-view.ts`): o runner guarda a
  última corrida da pasta (`last()`, esquecida ao trocar de pasta) e resume-a com as contagens do registo (`byService`:
  erros e avisos por serviço, que saem com as linhas que caem da cabeça) em `services.runner.summary()`; o painel lê-o
  no acto e põe o cartão «Run» no topo do Services (estado, comando, pasta, serviços → `showLog({service, level})` abre
  o Run log filtrado, as portas do plano em escuta ou não, Stop/Run). O `#st-run` (só desktop, antes do `#st-tests`):
  «▶ Run» parado (corre), «● rótulo» a correr, «✖ rótulo (código)» quando saiu mal (130 não conta) — os dois abrem o
  Run log. Barra e cartão acompanham no máximo 3×/s; o painel só redesenha com o Services à vista
  (`services.panel.redrawServices`). O passo `run` do auto-teste corre um Makefile real numa pasta temporária: Ctrl+R,
  aprovação, níveis, filtro, ligação, barra, cartão, modo debug e Shift+F5. Testes: `tests/runner.card.test.ts`.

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
- **Pelo editor (W4, `tutor_agent::acp`, `src-tauri/src/acp_host.rs`):** um agente que fala o Agent Client Protocol
  (o `AgentSpec.acp` do catálogo: `gemini --acp`, `opencode acp`, os adaptadores `claude-agent-acp` e `codex-acp`; o Aider
  não) corre sem terminal, na pasta aberta (nunca numa worktree). O cliente anuncia `fs.readTextFile`/`fs.writeTextFile` e
  nenhum terminal; cada `fs/write_text_file` é diffado contra o disco pelo MESMO `HunkTracker` do Co-Dev, vai ao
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
  agente deixam) é dita (`notice` `edit_unreviewed`). NÃO coberto (dito no diálogo e no separador): o que o agente corre
  na própria shell, e o que ele edita sem perguntar (só se diz depois). Parar recusa o que esperava. Comandos
  `agents_acp_start/prompt/cancel/review/permission/stop` (397). Testes: `cargo test -p tutor-agent acp --test acp_client`,
  `cargo test -p dxtutor-ide --lib acp_host` (agentes ACP falsos em Python, um deles que escreve sozinho como o do
  Claude), `tests/agents.acp.test.ts`. **Com o agente real** (a conta da pessoa: gasta crédito): `DXTUTOR_REAL_ACP=<o
  comando do adaptador> cargo test -p tutor-agent --test acp_real -- --ignored --nocapture --test-threads=1`.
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
  Fora do Linux, `PREVIEW_SNAPSHOT_UNSUPPORTED` e o botão não aparece. O PNG entra no compositor pelo `codev.ask` (que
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
cujo `cwd` está nela (`/proc`, só Linux, o mais interior ganha; nunca a IDE nem os antepassados). Comandos (389):
- `worktrees_overview(root)` (só leitura); `worktree_remove(root, path, command, decided_at)`: só uma worktree ligada do
  `git worktree list`, com o comando aprovado (`resources::remove_path`: `git worktree remove`, nunca `--force`; `prune`
  sem pasta; alterações por commitar mantêm-na; o ramo fica); recusa com sessão Co-Dev ou processos lá dentro; uma do
  Co-Dev vai pelo `codev_worktree::remove` (o registo da issue), as outras pelo `board::audited` (`worktree.remove`).
- `worktree_sleep(root, path, targets: [{pid, start}])`: «adormecer» = SIGTERM só aos processos aprovados, cada um
  verificado outra vez (pid + hora de arranque do `/proc/<pid>/stat`, ainda lá dentro), espera ≤ 5 s; a worktree fica;
  auditado (`worktree.sleep`) com as linhas de comando. Fora do Linux recusa.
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

## A IA nas acções git (fase 7a, `src-tauri/src/git_ai.rs`, `features/scm`, 2026-12-06)

Fase 7 (Orca/Cursor/T3 só como referência), partida em duas: a 7a (esta) e a 7b (o «Create PR» do Source Control, com
título e corpo redigidos, base e PRs empilhados). Regras:
- **A mensagem de commit** (`git_ai_commit_message(root, paths, provider, model)`, async, o comando 376): o RUST lê o
  diff (o índice quando tem algo — hunks incluídos —, senão os caminhos nomeados contra o HEAD e os novos que o git não
  ignora; `--no-ext-diff --no-textconv`; 20 KB, 6 KB por ficheiro, lock files só pelo nome; `NOTHING_TO_COMMIT:` sem
  nada), os 12 últimos assuntos (o estilo e a língua do repositório) e o ramo, e pede ao modelo LEVE do fornecedor do
  Co-Dev (`git_ai::light_model`: Haiku no Claude, um Flash no Gemini, senão o configurado; a rota do gateway nunca é
  adivinhada — sem rota, erro), esforço baixo, 400 tokens, sem fallbacks; a política do gateway e a redacção valem como
  em qualquer chamada. A resposta é limpa (`clean_message`: cercas, aspas, `Co-Authored-By`/`Signed-off-by`/«generated
  with» fora) e vai para a caixa — NUNCA se commita sozinha; o aviso diz o modelo, os tokens e o custo. A UI só manda os
  caminhos que o pane commitaria (`commitRels`), nunca o diff.
- **A caixa da mensagem** no desktop com repositório é um `<textarea id="scm-msg">` com «✦» (`extras.ts::commitBox`; o
  corpo de uma mensagem precisa de linhas); no browser e nos goldens fica o `<input>` (nenhum golden mudou). O «✦ Write
  the commit message» e a paleta «Co-Dev: Write Commit Message» passaram a este rascunho barato.
- **«Corrigir com IA»** (`application/git-ai.ts`): um commit do desktop que falha (o `gitOk` guarda a saída inteira em
  `output`; uma recusa do secret scan guarda o erro do backend em `cause`) fica num cartão por baixo do botão
  (`commitFailureCard`: `secret`/`hook`/`other`, as pré-visualizações já mascaradas) até ao commit seguinte passar ou a
  pessoa o fechar. O botão põe no compositor (`codev.ask`, `intent: "fix"`, `send: false`) um pedido de REPARAÇÃO no
  código, que diz sempre para nunca contornar (`--no-verify`, lista de excepções, desligar o hook) e, num segredo, para o
  ler do ambiente/Vault e dizer que tem de ser rodado. O `tests/scm.git-ai.test.ts` prova o texto nas duas línguas.
- **Operações pausadas** (`gitwork::paused_op`, `MergeState.kind`): o separador Merge serve também um rebase, um
  cherry-pick e um revert parados em conflitos — «Continuar» é `git <op> --continue` (com `GIT_EDITOR=true`, depois do
  secret scan) e «Abortar» `git <op> --abort`, aprovados e auditados (`git.<op>.continue`/`.abort`); os lados dizem o que
  o git quer dizer (num rebase o «nosso» é a base nova); «✦ Resolver tudo com IA» junta os ficheiros em conflito num só
  pedido (`conflictBlocks`, 6 KB por ficheiro). Um «Git: Pull» que pára num rebase abre o separador.
- Testes: `cargo test -p dxtutor-ide --lib git_ai`, `cargo test -p tutor-eval gitwork::` (`a_paused_rebase_…`,
  `a_paused_cherry_pick_…`) e `tests/scm.git-ai.test.ts`.

### Criar um pull request do Source Control (fase 7b, `tutor_eval::gitwork::prnew`, `features/scm`)

O separador «Create pull request» (`kind: "git-pr"`; paleta «Git: Create Pull Request…», o botão no «mais git» do pane e
«New pull request…» no Launchpad) propõe o ramo ACTUAL numa base. Regras, no Rust e com testes contra repositórios reais:
- **O plano** (`git_pr_plan(root, base, title, draft)`, só leitura): recusa um HEAD destacado, o ramo por omissão do
  remoto (e `main`/`master`/`trunk`, `publish::NEVER`) como cabeça, uma base igual ao ramo, uma base que o remoto não tem
  em `refs/remotes/<r>/` («fetch first») e nada para propor. As bases oferecidas são o ramo por omissão e os ramos remotos
  em que este assenta (`for-each-ref --merged HEAD --no-merged <r>/<omissão>`, os mais próximos primeiro, ≤ 20); uma base
  é `stack` quando o `gh` tem um pull request aberto com esse ramo como cabeça. Sugere-se a mais próxima que não é a de
  omissão (o empilhado), senão a de omissão. Dá os commits (≤ 50) e os ficheiros (≤ 300) que entram, as alterações por
  commitar que ficam de fora, o pull request que o ramo JÁ tem (então nada se cria: os commits novos chegam lá com o
  push) e os comandos EXACTOS: o push de `<commit>:refs/heads/<ramo>` do `publish` (nunca forçado), o `branch
  --set-upstream-to` se o ramo não o tem, e `gh pr create --base --head --title [--draft] --body-file -`.
- **Criar** (`git_pr_create(…, expected)`): planeia outra vez e só corre se os comandos forem os aprovados; recusa sem
  `gh` ou sem sessão (nunca um login) e com um pull request já aberto; corre o secret scan dos commits (`guard_commit`,
  `Scope::Between(merge-base, cabeça)`: um achado pára antes do push e o `guard` partilhado da UI pede o motivo); mascara
  o título e o corpo (a redacção + os `.env` da pasta); depois o push, o upstream e o `gh`.
- **O rascunho** (`git_ai_pr_message(root, base, provider, model)`): o Rust lê os commits (≤ 30) e o diff desde a base e
  o modelo de pull request do repositório (`.github`/`docs`/raiz, `pull_request_template.md`, ≤ 4 KB), e pede ao modelo
  LEVE (o mesmo `light_model` da 7a, 900 tokens) o título e a descrição — nunca inventa testes; a resposta vai para o
  formulário, nada se cria sozinho.
- **UI** (`domain/pr-new.ts`, `application/pr-new.ts`, `ui/pr-new-view.ts`): «Create» planeia com o título final,
  mostra os comandos no diálogo partilhado, audita (`git.pr.create`) antes e com o resultado e corre pelo `guard` do
  secret scan; uma recusa do backend fica no formulário. Só no desktop com repositório: nenhum golden mudou.
- Testes: `cargo test -p tutor-eval gitwork::prnew` (um remoto bare local e um `gh` falso: a base empilhada sugerida, o
  push de exactamente o commit planeado, o upstream, o corpo mascarado, as recusas sem nada no remoto, o segredo que pára
  o push, o push que precisaria de força), `cargo test -p dxtutor-ide --lib git_ai` e `tests/scm.pr-new.test.ts`.

## Os agentes agendados no painel (`ui-app/src/features/schedules/`, `commands/schedules.rs`, 2026-12-06)

Fase 10a (Orca/Cursor/T3 só como referência): o painel dos agentes agendados do H6c (`src-tauri/src/schedule.rs`).
«Agents: Scheduled Agents…» na paleta abre o `#sched` (só desktop: nenhum golden muda). Feature tipada (A7/A8).
- **As regras continuam no Rust** (`schedule.rs`): o agendamento é da PESSOA (`schedules.json` da config), um timer do
  `systemd --user`; `Env` (config, dados, pasta das unidades, `systemctl`, o binário) deixa os testes usar um systemctl
  falso. `plan` valida e devolve o agendamento (id = `nome-<created hex>`), as unidades e os comandos sem escrever nada;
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
- Testes: `cargo test -p dxtutor-ide --lib schedule`, `--test headless_agent`, `tests/schedules.test.ts`.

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

## A barra de título é nossa (`ui-app/src/features/titlebar/`, 2026-12-01)

A app corre **sem a moldura do sistema** (`decorations: false` no `tauri.conf.json`), como o Antigravity e o
VS Code: os controlos da janela são da IDE. Feature nova e tipada (A7/A8, está em `FEATURES`):

```
features/titlebar/
  domain/controls.ts       os três controlos e a sua ordem, o ícone/título de cada um (o do meio troca com o
                           estado), que parte da barra arrasta, o clique duplo, as 8 arestas e as classes das
                           pegas. PURO.
  application/             ports.ts (FramePort/FrameView) + frame-controls.ts (minimizar, maximizar, fechar,
                           arrastar, redimensionar; o estado «maximizada» pergunta-se SEMPRE à janela).
  ui/                      view.ts (o grupo nasce na `.tb-right` e as pegas na `.app`), actions.ts
                           (`win:*` no despachante partilhado + o rato), messages.ts (en/ptAO).
  infrastructure/frame.ts  a porta sobre o cliente IPC.
  index.ts                 composição; no browser `mount()` não faz nada e nenhum botão aparece.
```

- **O cliente IPC é `platform/tauri/frame.ts`** e é o ÚNICO sítio que nomeia os comandos do plugin de janela do
  Tauri (`minimize`, `toggle_maximize`, `is_maximized`, `close`, `start_dragging`, `start_resize_dragging`, com
  `label: null`). Tem de ser fora da subárvore: o A8 reprova a palavra `window` em qualquer ficheiro da feature
  que não seja o bridge — nos nomes dos comandos E no texto das mensagens (o `close` em inglês é «Close», não
  «Close window»). Não são comandos nossos: não entram na matriz de IPC (ficam 357).
- **Permissões** em `src-tauri/capabilities/default.json` (o `core:window:allow-start-resize-dragging` é novo; as
  outras já lá estavam, sem ninguém as usar). O `src-tauri/gen/schemas/capabilities.json` é gerado pelo build.
- **Redimensionar não depende do gestor de janelas dar arestas:** oito pegas finas (`.rz-grip`, 3 px nas arestas e
  8 px nos cantos) chamam o comando de redimensionar com a direcção; maximizada, as pegas saem.
- Um `mousedown` na barra arrasta a janela, menos onde o alvo (ou um antepassado até à barra) é um botão ou um
  campo — os menus, a caixa de comandos e os interruptores de layout continuam a ser cliques. `detail >= 2`
  (clique duplo) maximiza/restaura, como o `data-tauri-drag-region` do Tauri faz.
- Um erro da janela (uma permissão em falta) vai para um aviso: nunca um botão que não faz nada em silêncio.
- **Medido na app real** (2026-12-01, passo temporário do auto-teste sob Xvfb, depois removido): `frameless`, os
  três botões pela ordem, 8 pegas, os ícones desenhados, e as cinco chamadas à janela aceites (`is_maximized`,
  `toggle_maximize`, `start_dragging`, `start_resize_dragging`) sem erro de permissão. GOTCHA-Xvfb: sem gestor de
  janelas o `is_maximized` responde sempre `true` e o maximizar/mover/redimensionar não acontecem — o pedido chega,
  não há quem o execute; essa parte vê-se na máquina do dono, não no auto-teste.
- Os três `win-dot` decorativos (os pontos à macOS do protótipo) saíram do `index.html`. Nenhum golden mudou (a
  moldura não entra neles). Testes: `tests/titlebar.test.ts` (domínio, caso de uso com uma janela falsa, e a
  feature na cadeia real com o IPC falso: botões, arrasto, pegas, e no browser nada).
- Em fila, da mesma decisão do dono: os controlos de layout na barra («Customize Layout…», painéis, pesquisa), o
  diálogo «Customize Layout» (visibilidades, posição da barra lateral, alinhamento do painel, Full Screen/Zen/
  Centered, repor) e os Codicons nas barras.

## Personalizar o layout (`ui-app/src/features/layout/`, 2026-12-01)

A fase seguinte da mesma decisão: os controlos de layout na barra de título e o diálogo «Customize Layout».
Feature nova e tipada (A7/A8, está em `FEATURES`), a correr no browser e na app:

```
features/layout/
  domain/layout.ts        o estado (visibilidades da moldura, lado da barra lateral, caixa de comandos,
                          centrado, Zen), os valores por omissão, a leitura do que estava guardado, as
                          classes `lay-*` e as linhas do diálogo. PURO.
  application/            ports.ts (ShellPort/FullscreenPort/StorePort/LayoutViewPort) + layout-service.ts.
  ui/                     controls.ts (os dois botões da barra), dialog.ts (o `#lay`), actions.ts
                          (`layout:*` + Escape + Ctrl+Alt+B), messages.ts (en/ptAO).
  infrastructure/shell.ts a shell, o armazenamento local e o ecrã inteiro (janela da app, ou a API da página).
  index.ts                composição, `services.layout`, as entradas da paleta e do menu View.
  styles.css              as regras das classes e o diálogo (entra DEPOIS do shell.css — é a camada que
                          modifica a moldura; a ordem está em `app/styles.ts`).
```

- **Duas verdades, não:** a barra lateral primária, a secundária (o painel do Co-Dev) e o painel inferior
  continuam a ser as larguras que a `features/shell` guarda (`--side-w`/`--agent-w`/`--panel-h`), com os seus
  interruptores e atalhos; o diálogo LÊ-AS no acto e alterna-as onde vivem. O ecrã inteiro pergunta-se à janela.
  Só o que é novo (barra de menus, barra de actividade, barra de estado, lado da barra lateral, posição da caixa
  de comandos, centrado, Zen) é estado desta feature, guardado em `dx-layout` — **menos o Zen**, que nunca volta
  guardado (uma app a abrir em Zen esconderia tudo sem explicação).
- **A moldura passou a ter medidas variáveis:** `--act-w` (barra de actividade), `--status-h` (barra de estado) e
  `--title-h` no `shell.css`; esconder uma barra é pôr a variável a `0px` e `display:none`. O `#rsz-side` lê o
  `--act-w`.
- **Barra lateral à direita:** ela e a secundária trocam de lado (como no VS Code) por `grid-column` explícito, e o
  arrasto dos separadores inverte-se — o `mkRz` da shell aceita o `inv` como FUNÇÃO e pergunta
  `services.layout?.sidebarRight()` no momento em que se agarra.
- **GOTCHA-grelha (corrigido a 2026-12-01, bug do #148): um painel escondido deixa de ser item da grelha.** A
  moldura é uma grelha CSS e o layout esconde partes com `display:none` — com colocação AUTOMÁTICA, cada parte
  escondida empurra as outras uma coluna. Medido no Chromium sobre a UI construída (1440×900): o Zen deixava o
  editor a **0 px** (faixas `0 0 1fr 0`, o editor caía na primeira; o corpo a 132 px), esconder a barra de
  actividade punha o editor a **250 px** (a largura da barra lateral), e a barra lateral à direita empilhava os
  quatro painéis em quatro linhas (editor 762×**290**, corpo a 0) porque a colocação esparsa salta de linha quando
  a coluna vem antes do cursor. Por isso **cada painel tem coluna E linha explícitas** (`.mid>.activity|.side|
  .edit|.agent` no `shell.css`; o layout troca-as com a barra à direita e o Zen dá a faixa toda ao editor). Nenhum
  teste sem motor de desenho vê isto — o jsdom não faz layout: a rede é o `e2e/layout.e2e.ts`, que mede a caixa do
  editor em cada combinação de classes `lay-*` e reprova um editor colapsado.
- **F11 e Ctrl+K Z** ficam nos atalhos globais (`features/shortcuts.ts`), que perguntam por nós no acto: o F11 é o
  «step into» quando há sessão de depuração (`dbgActive()`, novo export da `features/debug`) e o ecrã inteiro
  quando não há. O Ctrl+Alt+B (barra lateral secundária) é da feature. O F11 entrou no `ELSEWHERE` do
  `e2e/shortcuts.e2e.ts` (como o zoom: é da janela da app, e o headless não prova o ecrã inteiro do browser), e o
  `seen()` desse e2e passou a olhar para as classes `lay-*` — sem isso, o Ctrl+K Z parecia uma tecla sem efeito.
- **O alinhamento do painel inferior** (centro, justificado, esquerda, direita — o «Panel Alignment» do VS Code; linha na
  Posição do diálogo e quatro comandos da paleta) é estado da feature (`panel` no `dx-layout`, classes
  `lay-panel-justify`/`-left`/`-right`; o centro não tem classe e não muda nada). **Nenhum nó sai do sítio:** com uma
  dessas classes a `.edit` passa a `display:contents` e os filhos dela (separadores, migalhas, `.ebody`, `#panel`)
  entram na grelha da `.mid`, que ganha as mesmas quatro linhas; o painel atravessa as colunas do alinhamento e a barra
  lateral que ele cobre (e o seu `#rsz-*`) acaba por cima dele. Com a barra lateral à direita as colunas trocam e
  «esquerda» cobre o Co-Dev. O jsdom não faz grelhas: a geometria mediu-se no Chromium (as seis combinações) e o
  `tests/layout.test.ts` fixa as colunas lidas do CSS. Nada no código mede a `.edit` (verificado antes de lhe tirar a
  caixa). Barra de actividade secundária não existe no dxtutor (a lateral secundária é o painel do Co-Dev): não se
  inventou uma opção que não faz nada.
  Em Zen o alinhamento não conta (as regras levam `body:not(.lay-zen)`): a `.edit` fica com a caixa dela e o Zen
  dá-lhe a faixa toda, como sem alinhamento. O `e2e/layout.e2e.ts` mede também as seis combinações e o Zen com cada
  alinhamento.
- As entradas da paleta e do menu View são da feature (o padrão do zoom: `CMD.push` + redefinir o `items` do View
  e redesenhar a menubar), não do `app/commands.ts`. O `tests/notes.docs.test.ts` passou a aceitar o rótulo de um
  comando vindo do catálogo da feature (antes só olhava para os literais do `commands.ts`/`boot-steps.ts`).
- Nenhum golden mudou. Testes: `tests/layout.test.ts` (domínio, caso de uso com portas falsas, e a feature na
  cadeia real: os botões pela ordem, o diálogo, as classes, o lado da barra lateral, o Ctrl+Alt+B, a paleta e o
  menu). **Medido na app real** (passo temporário do auto-teste sob Xvfb, removido): os dois botões, o diálogo com
  as 11 linhas (12 com o alinhamento do painel), uma visibilidade a aplicar-se (a barra de estado sai do ecrã), repor, e as permissões
  `set_fullscreen`/`is_fullscreen` aceites.

## Os ícones da interface, medidos (`ui-app/src/boot.ts`, `scripts/icon-audit.mjs`, 2026-12-01)

Decisão do dono (a terceira parte do pedido do Antigravity): **os 63 ícones ficam os nossos** — os Codicons do
VS Code são **CC BY 4.0**, não MIT como se pensava (no `microsoft/vscode-codicons` o `LICENSE` é CC BY 4.0 e só o
`LICENSE-CODE` é MIT), e trocar o conjunto por uma licença com obrigação de atribuição não se justificava. Em vez
da troca, afinaram-se os que estavam medidos fora de tom. **Nada de gosto: tudo medido no motor de desenho**
(`npm run icons:check` → `scripts/icon-audit.mjs`, Chromium pelo Playwright; o `getBBox` do próprio `<svg>`, que
conta os `transform` dos filhos).

O que a medição encontrou e ficou corrigido:
- **`class="fill"` não preenchia nada.** O `base.css` só tinha `svg.ico.fill` (a classe no `<svg>`), e a tabela de
  ícones põe `class="fill"` no CAMINHO: as 9 formas marcadas herdavam o `fill:none` do svg e desenhavam-se em
  CONTORNO (`sparkle`, `folder`, `folderOpen`, `dots`, `python`, `rust`, `broadcast`). Regra nova:
  `svg.ico .fill{fill:currentColor;stroke:none}`.
- **O buraco do `rust` era pintado com `--bg-side`** (`.ic-hole`): certo na barra lateral, errado em todo o resto.
  Agora é um buraco a sério — subcaminho com `fill-rule="evenodd"` — e o `.ic-hole` deixou de existir.
- **O `folder` desenhava fora do viewBox** (a aresta de baixo ia a x = −0,6, 15 de largura): `h-13` → `h-11.8`, e
  fica 1,6..14,4 como o `folderOpen`.
- **Descentrados**: `collapse` (6,75 / 6,5), `sparkle` (cy 7), `python` (cx 4,8 — só estava desenhada METADE da
  marca; a outra é a mesma forma rodada 180°), `rust` e `cloud`. Centrados por `translate` (ou pelos y absolutos,
  no `sparkle`).
- **O traço desenhado ia de 0,93 px (barra de estado, 13 px) a 1,58 px (cartão do Code review, 22 px)** — 70% de
  diferença no mesmo conjunto, porque só dois contextos ajustavam o `stroke-width`. Agora cada contexto que muda o
  tamanho ajusta-o para o traço VISÍVEL ficar nos ~1,15 px da base: 22 px → 0,84 · 15 px → 1,23 · 14 px → 1,31 ·
  13 px → 1,42.

Regras que ficam:
- **`npm run icons:check`** reprova um ícone cortado pelo viewBox, descentrado (centro a mais de 0,8 de (8,8)) ou
  fora do tamanho de tom (±28% da mediana, 11,6). `chev`, `close`, `win-close`, `win-min` e `dots` estão na lista
  `THIN`: são estreitos por natureza, como no VS Code.
- `tests/icons.test.ts` guarda o que se prova sem motor de desenho: a regra do `fill`, nenhum `.ic-hole`, nenhuma
  coordenada absoluta fora de [−0,5; 16,5] e o traço por tamanho.
- **Nenhum golden mudou**: os 7 snapshots que mostram ícones não contêm nenhum dos corrigidos (medido antes de
  mexer — `folder`, `collapse`, `python`, `rust`, `cloud` e `sparkle` não aparecem em nenhum), e o resto da
  afinação é CSS, que não entra nos snapshots.
- O conjunto `.cc-ico` do compositor (17/18 px, pesos 1,2–1,7) é outro e ficou como estava: foi afinado à mão para
  dar ênfase ao botão de enviar.

## O painel Infra do projecto aberto (`tutor_platform::infra`, `features/infra`, 2026-12-01)

Decisões do dono depois da auditoria: o painel serve Platform/DevOps/SRE e fala do PROJECTO ABERTO, não de formulários
globais (hoje o estado é um só para a app, no LS `env5`/`envx7`; «Connect socket» não liga nada; −/+ e «Delete from
cluster» mexem nos contextos reais do utilizador com um clique). Secções: Local · Ambientes · Entrega e operação · Co-Dev.
As partes do desenho do Studio (▶ da stack, ⎈ dos manifestos gerados, segredos por app do desenho) SAEM do painel (o
RUN e o deploy guiado substituem-nas; o Studio fica com os geradores) e os «Remote hosts» passam para a vista Remote.
Fases: I1 o comando e o modelo · I2 Local e Ambientes · I3 Entrega e operação · I4 Co-Dev.
- **I1 — `infra_overview(root)`** (só leitura; `commands/runbook.rs`): as ferramentas no PATH da shell de login
  (`TOOLS`), o devcontainer, os Compose (serviços e portas, `runplan::compose_services`), os manifestos por pasta
  (Kubernetes — documentos com `apiVersion`+`kind` —, Kustomize, Helm — o `Chart.yaml` é uma unidade, os templates não se
  lêem —, Delonix — só objectos `*delonix.io/*`, seja qual for o nome do ficheiro), a pasta que o deploy guiado aplica
  (`manifests` do `.dxtutor/deploy.json`, `deploy/k8s` por omissão), as pastas de IaC (`ops::iac_dirs`), os ambientes do
  `deploy.json`, os runbooks, os SLO (`period`: a feature não pode dizer a outra palavra, A8), a fonte de métricas, o que
  falta (`missing`) e os ficheiros que não se lêem (`problems`). A procura não entra em pastas escondidas nem de build/
  dependências, vai até 5 níveis e lê no máximo 400 YAML de ≤ 512 KB (medido: ~90 ms neste repositório). Na UI,
  `infra/domain/overview.ts` (`parseOverview`, `workloads`) e `infra/infrastructure/tauri.ts`; o painel usa-o na I2.
  Testes: `cargo test -p tutor-platform infra::`, `tests/infra.overview.test.ts`.
- **I2 — Local e Ambientes** (só na app desktop; no browser fica o pane antigo e os goldens não mudam). Composição no
  resíduo `features/infra.ts` (`renderProjectPane`), domínio `infra/domain/project-panel.ts`, caso de uso
  `infra/application/project-panel.ts`, vista `infra/ui/project-view.ts` (catálogo `project-messages.ts`), acções
  `infra:*` no despachante partilhado. **Local:** o RUN (`services.runner`: estado, Correr/Parar, Run log — o bloco
  `#ip-run` redesenha-se sozinho pelo `services.infra.infraRunChanged`), as ferramentas no PATH (docker/podman ligam o
  motor do terminal, como antes), o dev container (Ligar/Desligar reais), os Compose e os manifestos (abrem o ficheiro).
  **Ambientes:** staging e production (os que o deploy guiado conhece), com o que o `deploy.json` diz (Vault, IaC); o
  contexto (de `kubectl config get-contexts`, porta `desktopPorts.infra.contexts`, com o kubeconfig do deploy — o
  `ENVS.kube`) e o namespace são POR PASTA (LS `infra-targets`; a primeira vez, os que a app tinha passam para a pasta
  aberta) e passam ao `ENVX`, que o deploy e a observabilidade lêem; escolher o contexto sem namespace usa o sugerido
  (o mais usado nos manifestos do deploy, senão o nome da pasta). Cada ambiente mostra os workloads que o projecto
  declara com o que o cluster diz (`EnvCluster.read`, só leitura; um clique abre os logs e as métricas) e «Deploy…»
  (o deploy guiado). Sem −/+, «Delete from cluster», socket, KUBECONFIG, ▶/⎈ do Studio nem hosts SSH (passaram para a
  vista Remote, que os acrescenta e tira: `features/remote.ts`, guardados no mesmo `ENVS.ssh`). GOTCHA-ordem: abrir uma
  pasta só passa os alvos ao `ENVX` (o `board_load` tem de ser a primeira chamada: `board.persist.test`); o painel lê o
  projecto, os contextos e os ambientes na primeira vez que se mostra (`ensure`), no «⟳» e ao mudar um alvo — abrir
  uma pasta sem abrir o Infra não toca em nenhum cluster. Testes: `tests/infra.project.test.ts`, `tests/remote.r6c.test.ts`
  e o passo `infraProject` do auto-teste (kubeconfig temporário com um contexto falso, nunca os clusters do utilizador).
- **I3 — Entrega e operação** (só desktop, a mesma composição): o último deploy de cada ambiente (o registo do deploy
  guiado, `services.deploy.recent()`; o painel ouve o `services.deploy.subscribe`, ligado no primeiro desenho porque o
  deploy avalia depois), as pastas de IaC, os runbooks (título, passos, `schedule`), os SLO e a fonte de métricas (do
  `infra_overview`) e os incidentes POR RESOLVER (`incident_list`, só leitura, lido com o resto no `ensure`/«⟳»; SEV-1
  primeiro — `domain/project-panel.ts::delivery`). Cada linha leva a quem faz a coisa, pelo `services.ops` (que o
  `features/ops` regista): um deploy ao deploy guiado desse ambiente, uma pasta de IaC ao Ops com ela escolhida
  (`ops.selectDir`), um runbook ao Ops com ele escolhido (`selectRunbook`), um incidente ao Platform aberto nele, «A minha
  fila» à fila do Platform. O que falta diz-se em cada grupo (sem pastas `.tf`, sem `runbooks/*.md`, sem `slo.json`, sem
  fonte de métricas). A fila NÃO se conta no painel (o `queue_items` chama o `gh` e o `git log`): só se abre. Nada aqui
  muda alguma coisa. Testes: `tests/infra.project.test.ts` e o passo `infraProject` do auto-teste.
- **I4 — Co-Dev** (só desktop, com o Co-Dev carregado — `codevAsk.available()`): um «✦» onde há algo para perguntar —
  o RUN que saiu mal (o comando, o código e o excerto do Run log: `services.runner.excerpt()`, `runner/domain/log.ts::
  excerpt`), cada ambiente com alvo (aceso quando um workload caiu, não está pronto ou o cluster não respondeu), cada
  workload que caiu (o botão vive dentro da linha que abre os logs: o handler faz `c.stop()`) — e «✦ Propose …» por
  baixo do que falta (`infra/domain/codev.ts::proposals`: devcontainer, Compose, manifestos na pasta do deploy,
  `.dxtutor/deploy.json`, runbooks, `slo.json`; a fonte de métricas não, precisa do URL), mais a secção «Co-Dev» com
  «✦ Rever a infraestrutura». O contexto é texto de máquina do domínio (`overviewText`, `envText`, `workloadText`,
  `runText`); o caso de uso `infra/application/codev-assist.ts` pede pelo `codev.ask` partilhado: perguntar é `explain`
  e segue logo, propor é `change` e fica no compositor (o que o Co-Dev escrever é revisto no editor). Os pedidos dizem
  sempre para não mudar o cluster (o Co-Dev lê-o pela ferramenta `ide`, `kube.state`). GOTCHA-A8: o catálogo dos
  pedidos vive em `features/infra-codev-messages.ts`, FORA da subárvore, porque o do SLO nomeia o campo `window` do
  `slo.json`. Testes: `tests/infra.codev.test.ts` e o passo `infraProject` do auto-teste (o pedido é apanhado: nenhum
  modelo corre).

## CSS por feature (`ui-app/src/app/styles.ts`, ADR-0004 U6a)

Não há `public/styles.css` (partiu-se na U6a). Os tokens estão em `app/styles/theme.css`, a base partilhada
(reset, controlos, `.mini`/`.btn`/`.inp`/`.tag`/`.pcard`/`.tbl`/`.scm-row`, diálogo) em `app/styles/base.css`,
a moldura (barra de título, menus, actividade, painel lateral e inferior, barra de estado) em
`features/shell.css`, e cada feature no seu ficheiro (`features/<f>/styles.css` ou `features/<f>.css`).
Uma regra nova vai para o ficheiro do dono. O `src/app/styles.ts` lista-os pela ORDEM DA CASCATA: só conta
quando duas regras com a mesma especificidade em ficheiros diferentes disputam a mesma propriedade do mesmo
elemento. Um ramo que ainda edite o `public/styles.css` dá conflito modificado/apagado ao juntar-se:
mantém-se o apagado e as regras novas vão para o ficheiro do dono.

## Textos por chave (`ui-app/src/app/i18n.ts`, ADR-0004 U6b)

Texto novo da interface nasce com chave: um catálogo tipado por feature (`en` + `ptAO`, dados puros — p.ex.
`features/scm/ui/messages.ts`) e `const t = translator(CATÁLOGO)` no módulo que desenha. Nada de pares novos no
motor (`features/i18n.ts`, `PAIRS`): a métrica U6 do `ui-metrics.sh` só desce. Mudar de língua recarrega a interface
(U6c lote 3), por isso um par que só sirva texto migrado sai do motor (vai para `tests/fixtures/i18n-pruned-pairs.json`,
que continua a provar o catálogo). Ao migrar texto existente, os
valores do catálogo são os que o motor produzia (gera-os com `trText`); `tests/i18n.catalogs.test.ts` confirma-os
e os goldens provam o inglês. Parâmetros entram tal e qual — escapa-os (`esc`) se forem para HTML.
Texto emitido por `domain/`/`application/` não importa o `translator` (lê o `window`): o motor recebe uma porta
`copy(chave)` declarada no seu `ports.ts`, com o catálogo em `application/messages.ts`, e a composição injecta
`translator(CATÁLOGO)` (é assim no quadro e na infra). Catálogos de texto NOVO (sem par no motor) ficam num
ficheiro à parte (p.ex. `git-messages.ts`): o teste verifica-lhes só a estrutura.

## Globais e o registo de serviços (`ui-app/src/app/services.ts`, ADR-0004 U7)

Função ou estado de outro módulo lê-se por **import**, não pelo `window`; nada de `Object.assign(window, …)` novo
(a métrica U7 do `ui-metrics.sh` só desce e o A9 do `arch-check` reprova um ficheiro novo que publique). O que
ainda fica no `window`, e que sessão o desbloqueia, está no ADR-0004 («U7 — fecho»). A ordem de avaliação do `main.ts` conta: um import puxa a avaliação do
dono para mais cedo e troca a ordem dos efeitos. Se o dono avalia DEPOIS do leitor, o dono regista a sua API em
`services` (tipada por `import type`, que não muda a ordem) e o leitor chama-a no acto (`services.team!.isHuman(…)`),
nunca ao avaliar. Nos testes, o módulo vem fresco da cadeia do `bootApp` (`M = await import(…)` depois dele), não do
`window`. Antes de despublicar um nome, procura também os acessos dinâmicos (`callGlobal("x")`, `globalCalls`,
`window[nome]`) e os testes de outras sessões que o troquem.

## Learning Track + plugins de curso (`ui-app/src/features/learn/`, `crates/tutor-plugins/`)

ADR-0005. Os cursos de linguagem são **plugins** (dados, não código): um repo GitHub com
`dxtutor-plugin.json` + cursos no formato `tutor_core::Course` (TOML/JSON), com
`Course.overview` e `Unit.concepts` (o texto de leitura de cada tópico). Os oficiais vivem em
`github.com/ngolacloud/dxtutor-course-<id>`. O catálogo oficial tem no máximo 10 linguagens
(`learn/domain/catalog.ts`): rust, go, python, typescript, java, kotlin, swift, csharp,
cpp, sql.

- **A avaliação sai da IDE (ADR-0008, decisão do dono de 2026-11-28).** O executor é o devcontainer do curso e só
  ele; nenhum curso fica embutido; a sandbox Podman própria, o kind e a avaliação no browser saem; a IDE fica com a UI,
  a instalação dos cursos e o LSP. O contrato é o `tutor_core::grade` (protocolo 1: `GradeRequest` no stdin,
  `GradeReport` no stdout, sem a solução, códigos estáveis) e o avaliador é o `dxtutor-grade` (`crates/tutor-grade`),
  que entra na imagem do curso por uma fase com nome (`FROM …@sha256:… AS grader`) e corre com `run --rm -i --network none`, o curso
  só de leitura em `/dxtutor/course`. `tutor_plugins::load_dir` lê um curso de uma pasta com erros explícitos. Na IDE (F2, crate `tutor-course-env`), um
  curso instalado com `.devcontainer/` prepara-se construindo a imagem (o «Prepare course» de sempre, tipo `container`) e o
  `submit_step` avalia-o no contentor. **Desde a F4a a IDE só avalia no contentor:** `study::all_courses` são só os
  plugins instalados, `submit_step`/`learn_run` correm só no contentor (um curso sem `.devcontainer/` dá
  `COURSE_NEEDS_UPDATE` e a UI oferece «Update the course»), o «Prepare course» é só o build da imagem, o cluster de
  prática só o Delonix, e um cartão oficial por instalar diz «Install» (`lt-get`, instala o plugin oficial pelo id). A imagem do avaliador (`grader/`) publica-se
  numa tag `grader-v<versão>` (`.github/workflows/grader-image.yml`, que a prova em cada PR numa imagem de curso). O primeiro curso assim é o `courses/python` 2.0.0. O conteúdo prova-se com
  `dxt plugin prepare` + `dxt plugin test` (F3a: `dxtutor-grade --check` no contentor do curso; um curso sem
  `.devcontainer/` é recusado pelos dois) e no CI (`course-images.yml`, Docker e Podman). As dependências de um curso
  compilam-se na imagem (`DXTUTOR_CARGO_SEED`/`DXTUTOR_GO_SEED`, `tutor_eval::seed`: ligações só de leitura para a pasta
  da avaliação). **A F4c apagou o caminho antigo:** nenhum curso dentro do binário (o `tutor-core` não tem
  `builtin_courses`; os testes lêem `courses/` do disco por `course::repo_courses`), a cache preparada na máquina
  (`course_cache`; fica o `tutor_eval::course_build`: tempo limite e sementes da imagem), o sandbox Podman, o cluster
  kind, o `odoo_check::run` e o `dxt plugin test --host`. Os runners por linguagem ficam: são o motor do `dxtutor-grade`.
  No avaliador, um passo de contentores ou ao vivo sem a IDE do outro lado responde `LIVE_UNAVAILABLE`. Trabalho novo de
  cursos vai para o devcontainer, nunca para runners novos nem `include_str!`. Testes:
  `cargo test -p tutor-grade` (o binário com o curso de Python do repositório), `-p tutor-core grade` e
  `cargo test -p tutor-course-env` (um runtime falso: plano, build aprovado, opções do `run`, relatórios);
  os passos ao vivo do Kubernetes correm no cluster de prática que a IDE mantém com o delonix da máquina
  (`tutor_course_env::cluster`, estado só dela em `<dados>/dxtutor/practice-cluster`): o avaliador pede cada `kubectl`
  à IDE (`EngineCall.namespace`) e ela decide-o pelo `livecheck::cluster_call` e volta a verificar o manifesto;
  com um runtime a sério, `DXTUTOR_REAL_COURSE_ENV=<curso com .devcontainer/> cargo test -p tutor-course-env -- --ignored` (usa o
  armazenamento de imagens do utilizador: só a pedido; ≈7 min na primeira vez).
- **Fonte única dos cursos: `courses/<id>/`** (plugin oficial completo, publicado em
  `ngolacloud/dxtutor-course-<id>` com `scripts/publish-course.sh`). A UI não traz nenhum curso (o JSON e o
  `sync-ui-courses.py` saíram na F4a); os testes da UI usam `ui-app/tests/fixtures/learn/rust-course.json`, o DTO do
  backend de duas unidades do Rust (`get_course`), que o teste `the_ui_learn_fixture_is_the_backends_course_dto` compara
  (`DXTUTOR_WRITE_UI_FIXTURE=1` reescreve-o), servido por um backend falso (`tests/learn-backend.ts`).
- A avaliação procura o passo por **(linguagem, id)** (`submit_step` com `language`), porque Rust e
  Go repetem ids de passo.
- As 8 linguagens novas (**Python**, **C++**, **TypeScript**, **SQL**, **Java**, **Kotlin**, **C#** e **Swift**, em `courses/<id>/`) são avaliadas
  no contentor do curso pelos descritores em `crates/tutor-eval/src/plugin.rs` (Python com `unittest`; C++ com um mini-framework `TEST`/`CHECK`; TypeScript no Node com `dxt.test`; SQL no SQLite do Python com `query`/`script`; Java no source launcher do JDK 21 com `test(...)`; Kotlin com `kotlinc` e coroutines; C# com o Roslyn do SDK do .NET 8; Swift com `swiftc` em modo Swift 6). As linguagens novas
  seguem a mesma receita: um descritor ou runner, um curso, e `dxt plugin test courses/<id>`
  com 0 falhas antes de commitar.
- `crates/tutor-plugins` — manifesto, validação, origem, instalação e registo. É partilhado
  pelos comandos Tauri `plugin_*` (`commands/plugins.rs`) e pelo `dxt plugin …` (tutor-cli).
- `src-tauri/src/study.rs::all_courses()` — fonte única de cursos (os plugins instalados, em
  cache pelo mtime do registo). O `tutor-core` não traz cursos (F4c).
- `features/learn/` (governada por A7/A8, tipada): `domain/` (catalog, course-adapter), `application/`
  (CourseGateway + catalog-service), `ui/actions.ts`, `infrastructure/legacy-bridge.ts`. O
  resíduo `features/learn.ts` é dono do DOM e do motor. No browser não há cursos (os cartões dizem «In the desktop
  app»); no desktop todos usam o `submit_step` real.
- **Frameworks e ferramentas** (emenda de 2026-11-26 ao ADR-0005): categoria À PARTE das
  linguagens (o tecto de 10 é só delas). `Course.category` (`language` omisso, `framework`, `tool`)
  + `Course.subject` (`django`); o `language` continua a ser o que AVALIA (`python`) e a chave da
  unicidade dos ids de passo. Manifesto: `category` + `subject {id,name,icon,docs}`, validados no
  `tutor-plugins`. `study::course(language)` só devolve cursos de linguagem;
  `get_course(language, subject?)` o do framework. Na UI, `FRAMEWORK_CATALOG` (8 oficiais) e a
  secção «Frameworks & tools»; o percurso fica com a chave do subject (`LTS.lang = "django"`) e a
  linguagem do curso dá extensão, indentação e avaliador. Sem curso: «Coming soon», como uma
  linguagem sem plugin.
- **Lições interactivas** (`tutor_core::lesson`; no Rust, todas as unidades: `u1` a `u26` e as de bases de dados `udb1` a `udb6`; no Go, todas as unidades: `u1` a `u20` e
  `udb1` a `udb6`; no Python, todas as unidades: `py-u01` a `py-u28` e `py-udb1` a `py-udb6`; no TypeScript, todas as unidades:
  `ts-u01` a `ts-u28` e `ts-udb1` a `ts-udb6`; no Java, todas as unidades: `java-u01` a `java-u34`): um passo
  `concept` com `[[unit.step.lesson]]` (text/note/run/fail/trace/ask/table) abre num leitor a toda a largura no lugar do
  `body`. Cada texto é `{en, pt}` e o curso segue a língua da IDE (`[unit.pt]`, `[unit.step.pt]`, `justification_pt`): o backend manda as
  duas e só o `learn/domain/lesson.ts` (`localizeCourse`) escolhe, ao ler (`course()`; o `LOCALE` ainda não existe no eval).
  Nos desafios: `task`, `hints` (uma a uma) e `forbid` (recusado no Rust antes de compilar: `ANSWER_FORBIDDEN`). Os programas são
  PROVADOS pelo `dxtutor-grade --check` e correm pelo `learn_run` (só passos com lição; no contentor do curso se o tem —
  `Submission::Run`, avaliador ≥ 0.9.0, um mais antigo dá `GRADER_TOO_OLD` —, senão como um drill; no browser mostra-se a saída
  provada). UI: `application/lesson-session.ts` (estado por passo, uma corrida por bloco), `ui/lesson-view.ts`; um bloco redesenha-se
  sozinho. GOTCHA-markdown: o `mdFull` não aguenta um `*` de código dentro de itálico/negrito (o teste `draws …` apanha-o).
  Testes: `cargo test -p tutor-core lesson`, `-p tutor-grade`, `-p dxtutor-ide a_forbidden_answer`, `tests/learn.lessons.test.ts`,
  `e2e/learn-lesson.e2e.ts`.
- **Código com realce nos textos do curso** (2026-12-02): o markdown do Learning Track (enunciado, leitura, conceitos,
  dicas, justificações, os blocos de texto das lições) passa por `mdFull(s, fenceHl)` — cada bloco de código é realçado
  pela língua da cerca (```go, ```rust, ```sql; `syntax.ts::extOfLang`) com o `hlLines` do editor; uma cerca sem língua
  (saídas, diagramas) fica texto. A solução de referência é realçada pela extensão. Sem o segundo argumento o `mdFull` dá o
  HTML de sempre (os outros ecrãs e os goldens). O realce conhece as palavras-chave de cada linguagem dos cursos
  (`LANG_KW`: `func` no Go, `def` no Python…), também no editor. Testes: `tests/syntax.test.ts`, `tests/learn.lessons.test.ts`.
- **O Co-Dev completa o exercício, sem pontos** (`src-tauri/src/learn_complete.rs`, `learn/domain/assist.ts`,
  `application/complete-exercise.ts`, 2026-12-07): «✦ Completar com o Co-Dev» num desafio (só desktop), ou «completa o
  exercício» no chat com o passo aberto (`services.learn.wantsCompletion`/`completeOpen`, antes do `codevEngine.chat`).
  `learn_complete` (async) lê o passo do curso INSTALADO (`study::find_step`) e manda ao modelo LEVE do fornecedor do
  Co-Dev (`git_ai::light_provider`) só o enunciado, as dicas, o `forbid`, o código inicial, o actual e o fim da última
  avaliação falhada — NUNCA os testes ocultos nem a solução (o teste `the_prompt_never_carries…` prova-o); num projecto só
  os ficheiros editáveis voltam (os outros em `ignored`); uma resposta com o proibido é pedida outra vez uma vez, depois
  `ANSWER_FORBIDDEN`. A resposta é proposta no editor do exercício pela MESMA revisão de hunks do Co-Dev
  (`services.proposals.proposeInEditor`; o `editorOverlay.onTextView` deixa a textarea do Learning Track mostrar e editar
  a proposta) — nada se escreve sem aceitar; depois o aluno carrega em Submit. Um bloco aceite marca o passo `assisted`
  (`LTS.assisted`): passar vale 0 pontos (`pointsOf`). «Tentar sozinho» volta ao código inicial, tira a ajuda e, num passo
  já passado, deixa-o aberto (`LTS.redo`) até passar sem ajuda — então ganha os pontos; os passos seguintes continuam
  desbloqueados. Testes: `cargo test -p dxtutor-ide --lib learn_complete`, `tests/learn.assist.test.ts`.
- **O treino de escrita compara só as linhas com código** (`learn/domain/drill.ts::drillState`, 2026-12-02): as linhas
  vazias do alvo não contam (nem no «n/N linhas»), uma linha vazia a mais no que se escreveu não desalinha nada, e a
  indentação não conta (tabs ou espaços). O alvo mostra-se com o ✓ ao lado da linha (o `.tl` global do Testing era
  coluna: `.lt-target .tl` repõe a linha). Testes: `tests/learn.drill.test.ts`.
- **Passos de projecto** (`tutor_core::ProjectFiles`, `crates/tutor-core/src/project.rs`): um
  desafio com `project` (starter/tests/solution em ficheiros, `main`, `readonly`) no lugar de
  `starter`/`tests`/`gabarito`. As regras (caminhos seguros, só editáveis na entrega, só de leitura
  com a cópia do curso) vivem no modelo; o descritor escreve a árvore e corre o `project_test_cmd`
  (o Python e o TypeScript; o `RustRunner` corre-os também: um crate `student`, ou um workspace cujo
  `Cargo.toml` raiz declara `[workspace]` e recebe as `[workspace.dependencies]` do passo).
  `submit_step` ganhou `files` (o `code` continua). Na UI, a lista de ficheiros por cima do editor
  (`lt-file`). Testes e solução nunca vão para o webview.
- **Ficheiros de apoio** (`tutor_core::support`, Learn P1): um curso declara uma vez `[support]`
  (caminho na pasta de trabalho → ficheiro do plugin), só de leitura e partilhados por TODOS os passos.
  Quem lê o curso carrega-os (`tutor_plugins::support::load_support` do disco, sem ligações simbólicas);
  `Course::phase(step)` junta-os ao `Phase.support` e o descritor escreve-os depois dos do
  passo, sem nunca substituir nada (`create_new`). Os runners nativos (Rust/Go) recusam-nos. Nunca vão
  para o webview. Use SEMPRE `course.phase(step, …)` (não `step.as_phase`) onde se avalia.
- **Curso Dxjs** (`courses/dxjs/`, o 1.º framework oficial, avaliado pelo descritor TypeScript): o dxjs não está no npm, por isso o `support/` traz o `cdn/dxjs.js` 1.3.0
  (reconstruído dos tarballs da release e do `cdn/dxjs.entry.ts` da tag, sha256 fixo, igual byte a byte
  ao do `npm run build` na tag), um shim por pacote `@dxjs/*` (os nomes do `src/index.ts`, seguindo os
  `export * from "./…"`: o `asyncView`/`awaitBlock`/`asyncList` do `@dxjs/dom`), o happy-dom 15.11.7
  num só ficheiro e o `@dxtutor/dom` (DOM no `globalThis`, como os testes do dxjs). Regenerar/verificar
  com `node scripts/vendor-dxjs.mjs <checkout dxjs> <tarballs> --check`. Os passos de projecto TS correm
  `node --test` sobre os `*.test.ts` ocultos; os desafios de um ficheiro importam por alias
  (`effect as effectForTest`) para não chocar com os nomes do aluno. O 1.3.0 corrigiu as linhas de
  `list`: cada uma tem a sua raiz e as ligações vivem enquanto a linha existe (no 1.2.0 morriam na 1.ª
  mudança da lista); a unidade 11 chaveia pelo `id` e liga o que muda, e um teste dela falha com o 1.2.0.
  O `@dxjs/stream` não está no bundle cdn nem tem shim. O `dxt plugin test` diz a versão da ferramenta
  (`version_cmd` dos descritores).
- **`[build]` de um curso** (`tutor_core::build`): as dependências declaram-se UMA vez (`[build.vars]`, p.ex. a origem
  do Seiva, `git … tag = "v0.2.0"`; `resolve` junta-as às de cada passo no parse) e `prepare = true` diz que a avaliação
  nunca vai à rede. Desde o ADR-0008 quem as instala é a imagem do `.devcontainer/` do curso (o Seiva compila-as numa
  semente, o Django faz `pip install --require-hashes` das mesmas linhas — `tutor-cli/tests/django_course.rs` confere
  que batem certo —) e o avaliador tira-as do curso (`Course::dependencies_in_image`). Num curso Python cada linha é
  `nome==versão --hash=sha256:…` (`tutor_core::pip_requirement`: sem intervalos, URLs, índices nem opções). O
  «Prepare course» é o build da imagem: o backend constrói o comando (`course_prepare_status`), o diálogo partilhado
  mostra-o com as imagens base (`ApprovalRequest.list`), `course_prepare` só corre o aprovado, auditado antes e com o
  resultado. `timeout_secs` dá o tempo limite de cada compilação (`tutor_eval::course_build`). Testes: `cargo test
  -p tutor-core build`, `tests/learn.prepare.test.ts`, `tests/approval.test.ts`.
- **Cursos de ferramentas** (`courses/kubernetes/`, `courses/delonix/`, linguagem `yaml`; `courses/podman/` e
  `courses/docker/`, linguagem `dockerfile`; categoria `tool`). Avaliam-se por verificações (`tutor_core::toolcheck` =
  forma, lista permitida e avaliação; `tutor_eval::tool_runner` = YAML e comandos): cada desafio é um passo de projecto
  com um `checks.toml` oculto — `[[check]]` (caminho num documento + uma afirmação: `equals`, `matches`, `only_keys`,
  `selects`, `among`, `doc_count`…) e `[[run]]` SÓ de `kubectl kustomize <dir>`, `delonix manifest render -f`, `delonix
  compose config -f -p` (provados sem rede nem motor; `kubectl apply|create --dry-run=client` liga à API e `delonix
  manifest validate` lê os stores: recusados) e, nos cursos de contentores, a gramática de `tutor_core::podcmd`
  (build/run/volume create/exec/healthcheck run/inspect/history/logs/stop + `append`; o de Docker escreve `docker …`).
  Sem shell, ambiente limpo, `HOME`/`XDG_*`/`DELONIX_ROOT` e um `KUBECONFIG` vazio temporários; guardas no Rust:
  kustomization sem rede nem Helm, compose com a porta do anfitrião e sem `$`. **Contentores e cluster são da IDE:** o
  avaliador no contentor do curso não tem motor; cada comando de contentores vai à IDE (`tutor_eval::engine_proxy` →
  `tutor_course_env::practice`, que relê o comando, guarda o Containerfile com `tutor_core::containerfile` contra as
  imagens do curso INSTALADO e corre-o no Docker ou no Podman da máquina com `--pull=never`, `--network=none`,
  `--cap-drop=ALL`, limites, nomes da corrida e a etiqueta `io.dxtutor.practice`, apagando tudo no fim). As unidades
  12–18 do Kubernetes são **ao vivo** (`tutor_core::livecheck`: `apply`, `get -o json|yaml`, `rollout status|undo|history`,
  `wait --for=condition`, `logs`; `manifest_problems` antes de cada `apply`: só tipos com namespace, sem `hostPath`/
  `hostPort`/privilegiados, só as imagens do curso) no cluster de prática da IDE no Delonix (acima), num namespace novo
  por avaliação (`dxt-<passo>-…`, apagado no fim); as `[[check]]` que não lêem saídas ao vivo correm antes e, falhando,
  o cluster nem é tocado. As imagens de prática são o `[build] dependencies` (`registo/repo:tag@sha256`,
  `CacheKind::Images`/`Cluster`), puxadas pelo digest no «Prepare course»; a avaliação nunca puxa. Ferramenta em falta
  = erro com o que instalar. Testes: `cargo test -p tutor-core toolcheck tool_course podcmd containerfile livecheck`,
  `-p tutor-eval tool_runner engine_proxy`, `-p tutor-course-env`, `-p tutor-plugins --test tool_courses`,
  `tests/learn.tools.test.ts`, `tests/learn.cluster.test.ts`; guia em `docs/plugins/README.md`.
- **Curso de Odoo (Learn P3c):** `courses/odoo/` (framework `odoo`, linguagem de avaliação `odoo-module`)
  constrói o `l10n_ao` (PGC, impostos, posições fiscais, NIF, províncias) e o `l10n_ao_hr`
  (INSS, IRT, feriados) para o **Odoo 18, 19 e 20**, um desafio por série (ids `odoo<série>-sNN-…`). O TOML
  é **GERADO** por `scripts/build-odoo-course.py` a partir de `courses/odoo/src/` (texto, estágios e
  módulos reais por camada `common`/`18.0`/`19.0`/`20.0`; `--check`, `--tree série estágio pasta`):
  nunca se edita à mão. Cada desafio declara no `checks.toml` uma tabela `[odoo]` (`tutor_core::odootest`:
  série, módulos, etiquetas, `min_tests`, `enterprise`) e o `tutor_eval::odoo_check::run_local` corre-a no contentor
  do curso, cuja imagem traz o PostgreSQL e os Odoo (`DXTUTOR_PG_BIN`, `DXTUTOR_ODOO_HOME`): `-i … --test-tags …
  --stop-after-init` (`--without-demo=all` só no 18), e lê o registo: módulos carregados, a linha
  `odoo.tests.result` e NENHUM aviso ou erro (a lista `BENIGN_WARNINGS` só tem o que se mediu numa
  instalação limpa). Os passos Enterprise (o `l10n_ao_hr_payroll`, só 18 e 19) só correm com
  `DXTUTOR_ODOO_ENTERPRISE_<major>` (montado `:ro`); sem ele o `--check` salta-os
  (`ODOO_ENTERPRISE_MISSING`); o dxtutor nunca descarrega nem copia código Enterprise. Regra do módulo
  (decisão do dono): todo o valor legal é um registo editável na UI, semeado com a fonte e
  `noupdate="1"`; um valor não confirmado vai vazio e a conta recusa nomeando-o. Os factos legais e o que
  ficou de fora estão em `courses/odoo/README.md`; as diferenças entre séries em `courses/odoo/VERSIONS.md`.
  Testes: `cargo test -p tutor-core odoo`, `-p tutor-eval odoo_check`; `dxt plugin prepare courses/odoo` +
  `dxt plugin test courses/odoo`.
- Testes: `cargo test -p tutor-plugins`, `ui-app/tests/learn.domain.test.ts`,
  `learn.onboarding.test.ts`, `learn.frameworks.test.ts`; o plugin-fixture só de testes
  `crates/tutor-plugins/tests/fixtures/framework-project` passa pelo `dxtutor-grade --check`
  (`tutor-grade/tests/project_fixture.rs`; o `dxt plugin test` recusa-o, não tem `.devcontainer/`), pelo `study`
  (`src-tauri/tests/learn_project_step.rs`) e pela UI. Guia de autoria: `docs/plugins/README.md`.

## Extensões VS Code — contribuições declarativas (ADR-0005, Fase 4)

Não há extension host: o JavaScript de uma extensão nunca corre. O que um VSIX contribui de
forma declarativa é aplicado por código tipado em `features/ext/`, governado por A7/A8.

- **`domain/`:** `jsonc.ts`, `theme.ts` (tema → CSS confinado a `.ed`), `snippets.ts`,
  `textmate.ts` (tokenizador TextMate «lite», sem Oniguruma: traduz as regex para JS e
  ignora as que não compilam) e `contributions.ts` (ficheiros a ler, linguagens, toggle de
  comentário, `KNOWN_LANGUAGE_SERVERS`).
- **`application/contributions-engine.ts`:** lê o VSIX, guarda (LS `vsx-contrib`) e serve ao
  editor. O resíduo `ext.ts` publica `vsxHighlight` (usado pelo `paintEd`), `vsxSnippet`
  (Tab), `vsxToggleComment` (Ctrl+/), `vsxApplyTheme` e `vsxInstallOpenVsx`.
- **`ui/actions.ts`:** listener delegado da `ext` (chave `__extActionHandler__`). Os botões da
  Fase 4 (`vsx-theme`, `vsx-open-vsx`) e, desde a R6b do ADR-0006, as linhas, o detalhe e o «+»
  usam `data-action`.
- **Sem catálogo fixo (ADR-0006, R6b):** instaladas = VSIX reais; recomendadas = ids reais do Open
  VSX pela pilha (`domain/recommend.ts`); a pesquisa vai ao Open VSX (`vsix_search_open_vsx`,
  desktop); instalar descarrega o VSIX. Error Lens/YAML/Prettier eram código do dxtutor: são as
  funcionalidades «Built into dxtutor» (`window.builtinOn(key)`, lido pelo editor e pelos
  diagnósticos); Shift+Alt+F formata sempre.
- **Backend:** `vsix_fetch_open_vsx` e `vsix_search_open_vsx` (só open-vsx.org) e os servidores LSP das linguagens novas
  em `lsp.rs`.
- **Linguagens de um VSIX (LSP P4):** lêem-se `extensions`, `filenames`, `filenamePatterns`, `firstLine` e `aliases`
  (`languagesOf`; o primeiro alias é o nome) e as gramáticas em JSON ou em property list XML (`domain/plist.ts`, decide o
  conteúdo). As das extensões LIGADAS, juntadas por id (`contributedLanguages`, o comentário do `language-configuration`),
  entram POR BAIXO do registo de linguagens (`useContributed` em `lsp/domain/registry.ts`, posto pelo `ext.ts`): o editor
  (barra de estado, `vsxHighlight` com o caminho, Ctrl+/ de linha ou de bloco, snippets) pergunta por LINGUAGEM, não pela
  extensão do ficheiro. O registo ganha sempre (`languageConflicts` di-lo na página da extensão); o servidor é a regra do
  LSP abaixo. Instalar, desinstalar ou ligar/desligar avisa `onChange` → bus `ext:languages`. Uma extensão instalada antes
  guardou só `id`/`extensions` (a página pede para a reinstalar). Limitação conhecida do TextMate «lite»: regras que
  acabam num `\n` ou num `(?!\G)` (o comentário do Perl) continuam na linha seguinte.
- **Testes:** `ext.contributions.test.ts`, `ext.contrib-engine.test.ts` e
  `ext.phase4-harness.test.ts`; do P4, `ext.vsix-languages.test.ts` (domínio e motor), `ext.vsix-editor.test.ts` (no
  editor real) e `lsp.vsix.test.ts`, com VSIX reais em miniatura em `tests/fixtures/vsix/` (golang.go, Apache com
  `.tmLanguage` plist, Perl, ms-python; MIT). A página de detalhe só muda para itens VSIX, por isso os
  goldens do catálogo ficam intactos.

## Nona feature: Testing real (`ui-app/src/features/testing/`)

Feature NOVA (ADR-0006, R2a) que substitui `features/test.ts`: o pane «Testing» e o
`#st-tests` sobre os comandos reais do backend. Nasceu tipada e em camadas (governada por A7/A8):

```
features/testing/
  domain/          types.ts (TestItem/TestRun/TestState), results.ts (testKey/groupByFile;
                   parseSuiteOutput — estado de cada teste na saída de «Run all»: cargo
                   `test x ... ok|FAILED|ignored`, go `--- PASS|FAIL|SKIP`, unittest -v;
                   statesAfterSuite/countStates/statusBarText). PURO.
  application/     ports.ts (TestsPort/WorkspacePort) + testing-service.ts (descoberta, uma
                   corrida de cada vez, trocar de pasta descarta resultados em voo).
  ui/              testing-view.ts (markup) + actions.ts (chave __testingActionHandler__).
  infrastructure/  tauri.ts (list_tests/run_test/run_all_tests) + legacy-bridge.ts (ÚNICO com
                   window: DXR.root/projectCmd, openPath, runTask, PANE; publica renderTestPane).
  index.ts         raiz de composição; dona do `#st-tests` (o panel/diagnostics já não o limpam).
```

**Separador «Tests» do painel (2026-11-26):** `domain/live.ts` lê a saída da suite linha a linha (cargo, go -v,
pytest -v, unittest -v, vitest, jest), `application/live-runner.ts` corre-a pelo `DXR.streamCmd` (o `run_shell`
→ `proc-line`, sem Rust novo) e `ui/live-view.ts` desenha-a; o separador nasce na primeira corrida (só desktop,
fora dos goldens). `runLive` está em `services.tests`: o «Accept & test» do Code review e o `run_tests` do Co-Dev
(desktop) correm lá. O parser das falhas (`domain/test-report.ts`) é desta feature.

A descoberta do backend cobre Rust/Go/Python; para o resto (p.ex. `npm test`) o pane mostra o
comando de testes detectado e corre-o num terminal de tarefa. Sem pasta (browser), o pane diz
como abrir uma e nada chama o backend. Rede: `tests/testing.{domain,application,wiring}.test.ts`
(o wiring arranca a cadeia real com um `__TAURI__` falso) + o passo `testing` do selftest
desktop (teste Python real: list_tests → run_all_tests → run_test).

## O editor ligado ao servidor de linguagem (`ui-app/src/features/lsp/`)

Feature nova e tipada, só na app desktop (governada por A7/A8). Até aqui a UI oficial nunca
chamava os comandos `lsp_*` (quem os usava era a `ui-next`, apagada em `e2a89b3`).

- **Registo de linguagens (LSP P1): UM ficheiro de dados, `languages/registry.json`.** O backend embute-o
  (`tutor_eval::langreg`, `include_str!`) e a UI importa o MESMO ficheiro pelo Vite
  (`features/lsp/domain/registry.ts`; o browser não precisa do backend). Por linguagem: `id`, `name` (barra de
  estado), `lspLanguageId`, `extensions` (sem distinguir maiúsculas), `filenames` (`Dockerfile`, `Makefile`; ganham à
  extensão), `firstLine` (shebang, só quando o nome não diz nada), `lineComment` (Ctrl+/ sem VSIX), `outline` (a
  linguagem do `file_outline`/codemap) e `server`. Por servidor (uma sessão por servidor e raiz: o `id` é a chave e
  a `language` que a UI ouve): `label`, `command`+`args`, `resolver` (`path`/`node`/`go`/`rustup`), `envOverride`
  (`DXTUTOR_RUST_ANALYZER`, `DXTUTOR_GOPLS`), `searchDirs` (`~/`, um `*` = a versão mais alta primeiro),
  `rootMarkers`, `readySignal`, `initOptions` (o jdtls), `oneShot` (o cliente de um pedido do `tutor_eval::lsp`
  pode arrancá-lo: rust/go/ts/python, nunca um JVM), `quirks` (só `nodePath` e `rustupProxy` mudam código; os
  outros registam o que já é genérico), `install` (SÓ texto, a instrução à mão quando nenhuma receita serve),
  `recipes` (LSP P3, abaixo), `vscodeExtensions` (o `KNOWN_LANGUAGE_SERVERS`) e `vscodeLanguages` (LSP P4,
  abaixo). Leram-se daqui as
  nove cópias antigas: `LANGS`/`server_cmd`/pistas/`init_options` do `lsp.rs`, a tabela do `tutor_eval::lsp`,
  `codeintel::outline_lang`, `languages.ts`, `server-status.ts`, `ext/domain/contributions.ts`, os comentários do
  `ext.ts`, o `OUTLINE_LANG` do explorador e os nomes da barra de estado (o `LANG` do `editor.ts` saiu, e com
  ele as mutações do boot4/boot6). Uma linguagem nova é uma entrada no JSON; `langreg::validate` (teste
  `the_bundled_registry_is_well_formed`) reprova ids repetidos, uma extensão/nome em duas linguagens, um servidor
  inexistente, quirks/resolvers desconhecidos e campos com erros de escrita.
- **Encontrar o servidor** (`lsp.rs::resolve_server`, com um `Host` injectável nos testes): o PATH é o da shell de
  login (`shellenv`) + o da app + `/usr/local/go/bin` e `~/go/bin`, juntos com `join_paths` (sem versão do node
  escrita no código); um servidor node arranca com a pasta dele à frente do PATH (o `node` com que foi instalado)
  e o `NODE_PATH` é o `lib/node_modules` ao lado dele. O rust-analyzer vem de uma toolchain (`rustup which
  --toolchain stable`, `~/.rustup/toolchains/*/bin`) ou de um binário no PATH que NÃO seja o proxy do rustup;
  sem nenhum, `lsp_server_status` diz «não instalado» (antes caía num `rust-analyzer` solto e o aviso nunca
  aparecia). Os resolvers que correm um programa (`rustup`, `go`) guardam só o que encontraram, nunca a falta.
- **Linguagens dos VSIX instalados (LSP P4, `tutor_eval::langcontrib`).** Só se perguntam quando o registo não reconhece
  o ficheiro pelo nome; dentro delas, nome inteiro → padrão mais comprido → extensão mais comprida; a primeira linha só
  quando o nome não diz nada (a do registo primeiro). Uma linguagem com o id de uma do registo É essa. O servidor de uma
  só do VSIX é o do registo que nomeia a extensão em `vscodeExtensions` E a linguagem em `vscodeLanguages` (o gopls:
  `go.mod`/`go.sum`/`go.work`; o `pip-requirements` do `ms-python.python` fica sem servidor), e o id do VSIX é o
  `languageId`. A UI (`registry.ts`, `glob.ts`) e o Rust têm as mesmas regras e os mesmos casos de teste; o backend
  recebe a lista inteira por `lsp_contributions` antes de o cliente decidir a linguagem de um ficheiro
  (`application/contributions.ts`, só quando mudou) e o cliente fecha os documentos que perderam o servidor
  (`onLanguagesChanged`). Um VSIX nunca traz um comando: aprovação, overrides e receitas ficam iguais.
- **Overrides do registo (LSP P2, `tutor_eval::lspconf`, `docs/lsp/overrides.md`).** Ordem: o registo embutido →
  o `lsp.json` do utilizador (`app_config_dir`, p.ex. `~/.config/ao.ngolacloud.dxtutor-ide/lsp.json`) → o
  `.dxtutor/lsp.json` da pasta aberta. Mesmo formato do registo (`languages[]`/`servers[]` por `id`), JSON com
  comentários e vírgulas no fim (`langreg::strip_jsonc`). Uma entrada com id conhecido muda só os campos que dá
  (`settings`/`initOptions` juntam-se chave a chave, `null` repõe o valor por omissão); um id novo é uma entrada
  inteira. Cada ficheiro junta-se e passa pelo `langreg::validate` SOZINHO (`langreg::apply_overlay`): inválido →
  ignorado inteiro, os de baixo ficam, e o `FileReport` diz o ficheiro e o sítio (`servers[1] (rust): unknown field
  comand`, `line 4 column 3`). O `lsp.rs` guarda o registo efectivo por pasta (`effective`), um fio vê as datas dos
  ficheiros de 2 em 2 s (`init`, `reload_changed`) e `reconcile` pára o servidor que saiu, reinicia o que mudou de
  arranque (`fingerprint`: comando, args, resolver, pastas, initOptions, marcadores, quirks) e manda
  `workspace/didChangeConfiguration` ao que só mudou de definições; o evento `lsp://config` avisa a UI. O
  `workspace/configuration` responde pelas `settings` da entrada, por secção (`settings_section`: `java.format`
  → `settings.java.format`; chaves com pontos no topo contam como aninhadas), `null` sem definições (como antes).
  As sessões arrancam com `current_dir` na raiz. O editor guarda o texto dos documentos abertos (`docs()`): um
  servidor que (re)arranca recebe o `didOpen` de cada um antes do primeiro pedido (`ensure_doc_open`).
- **Confiança (regra no Rust).** O `lsp.json` do utilizador é dele: confiado. Do `.dxtutor/lsp.json` nada que possa
  pôr um servidor a correr algo vale sem o humano: (1) um servidor que ele ACRESCENTA, ou cujo
  `command`/`args`/`resolver`/`searchDirs`/`envOverride` muda em relação ao valor confiado (embutido + utilizador;
  `LAUNCH_FIELDS`), não arranca; (2) `settings`/`initOptions` diferentes das de confiança (`CONFIG_FIELDS`; p.ex. o
  `check.overrideCommand` do rust-analyzer corre um comando) não se aplicam — o servidor arranca com as de confiança
  (`Effective::trusted_config`) para a linguagem continuar a funcionar. `lsp.rs::gate` decide (em `open_session`,
  `lsp_start`, `restart` e `reconcile`); `lsp_server_status` devolve o `approval` (programa resolvido, args, pasta,
  ficheiro, campos mudados, `blocksStart`, `config` — as definições/initOptions do projecto e o que substituem —,
  hash); a faixa do editor tem «Review…», o diálogo partilhado mostra o comando e as definições, e
  `lsp_approve_server` confere o hash, grava a decisão no registo de auditoria ANTES (`lsp.server.approve`, com o
  comando e as definições; sem auditoria não aprova), guarda-a em `<app_config_dir>/lsp-trusted.json` (0600; nunca no
  projecto) e reconcilia as sessões do projecto (definições → `didChangeConfiguration`; initOptions → reinício). O
  hash (`approval_hash`) junta o projecto, o servidor, o programa encontrado, os campos de arranque, as definições e
  initOptions efectivas e, para um programa DENTRO do projecto, o conteúdo dele: mudou → volta a pedir. Marcadores,
  nomes e extensões não correm nada e não pedem aprovação. O `install` continua só texto, e o «Install» sai quando um
  override troca o `command` (instalaria outro programa). O cliente de um pedido (`tutor_eval::lsp`) e o `codeintel`
  continuam com o registo embutido.
- **UI dos overrides** (`application/overrides.ts`, `ui/config-view.ts`, catálogo `application/override-messages.ts`):
  o registo efectivo entra em uso ao abrir a pasta (`lsp_config` → `useRegistry`, lido também pelo editor, explorador
  e extensões), a paleta tem «LSP: Open User Language Server Settings» (`#lsp-config`, um editor próprio: o ficheiro
  vive fora da pasta; grava por `lsp_user_config_save`, que só escreve esse caminho), «LSP: Open Project Language
  Server Settings» (num separador, com o modelo comentado do `lspconf::PROJECT_TEMPLATE` se não existe) e «LSP: Show
  Effective Language Server Configuration» (`#lsp-effective`); os ficheiros ignorados aparecem em
  `#lsp-config-errors`, e a faixa de servidor em falta lembra os overrides («Configure…»). Comandos: `lsp_config`,
  `lsp_config_file`, `lsp_user_config_save`, `lsp_approve_server`. Testes: `cargo test -p tutor-eval lspconf langreg`,
  `cargo test -p dxtutor-ide lsp::override_tests`, `tests/lsp.overrides.test.ts`, `tests/lsp.notice.test.ts`.
- **`domain/`:** `registry.ts` (o registo, `languageFor`/`languageForName`/`serverOf`), `languages.ts` (o
  `languageId` LSP, só das linguagens com servidor),
  `positions.ts` (offset ↔ `{line, character}` e ponto do rato → offset, com tabs),
  `results.ts` (hover e definição normalizados; `plainMarkdown` limpa o markdown do servidor),
  `paths.ts` (chave do `FS` ↔ caminho absoluto). PURO.
- **`application/lsp-client.ts`:** `lsp_start` uma vez por pasta, `didOpen` uma vez por
  ficheiro (bus `editor:tab`), `didChange` com versões (bus `workspace:changed`), hover,
  definição, e repinta o editor quando chegam diagnósticos do ficheiro aberto.
- **`ui/editor-hooks.ts`:** rato parado → cartão `#lsp-hover`; F12 ou Ctrl+clique → definição (o Ctrl+clique usa o
  PONTO clicado, no `mousedown`: o WebKitGTK não põe o cursor onde se clicou com o Ctrl);
  Shift+F12 → lista de referências; F2 → caixa de rename (`ui/popups.ts`: `#lsp-refs`,
  `#lsp-rename`). Listeners delegados no `document`, sem mexer no `editor.ts`; não publica globais.
- **Completion** (`domain/completion.ts`, `ui/completion-hooks.ts` + `ui/completion-view.ts`, comando
  `lsp_completion`): Ctrl+Espaço, depois de `.` ou com 2+ letras de um nome; ↑/↓, Enter/Tab, Esc
  apanhados na fase de captura (antes do Tab do editor). Aceitar expande o snippet e aplica os
  `additionalTextEdits`. Filtro: prefixo, depois início de palavra (camelCase), sem repetidos.
- **Assinatura** (`domain/signature.ts`, `ui/signature-hooks.ts`, comando `lsp_signature_help`):
  depois de `(`/`,` ou Ctrl+Shift+Espaço, um cartão por cima do cursor com o parâmetro activo a
  negrito; acompanha a escrita e fecha quando o servidor deixa de responder (cursor fora da
  chamada), com Esc ou ao sair. O jdtls traz o signatureHelp DESLIGADO por omissão: o `lsp.rs`
  liga-o nas `initializationOptions` (`init_options`).
- **Code actions** (`domain/code-actions.ts`, menu em `ui/popups.ts`, comandos `lsp_code_action` +
  `lsp_execute_command`): Ctrl+. na selecção ou no cursor; correcções primeiro (a preferida à frente).
  Uma acção com `edit` aplica-se como o rename; um comando executa-se no servidor, que devolve as
  edições por `workspace/applyEdit` (o backend emite-as como `lsp://apply-edit`, a UI aplica-as);
  `java.apply.workspaceEdit` aplica-se localmente. O backend junta ao contexto os diagnósticos das
  LINHAS pedidas e, logo após uma edição, espera (até 2 s) pelos diagnósticos do texto novo.
- **Formatação** (`domain/formatting.ts`, `ui/format-hooks.ts`, comando `lsp_format`): Shift+Alt+F
  no editor formata o documento (ou só a selecção, por `rangeFormatting`) pelo servidor, com o
  cursor entre os mesmos caracteres visíveis. Com o formatador ligado (desktop com pasta), o atalho
  global do «Format Document» do dxtutor (`features/shortcuts.ts`) cede-lhe a tecla
  (`services.lspFormat`, LSP P5) e só corre quando não há servidor ou ele não formata o documento. O kotlin-language-server (ktfmt) não
  formata selecções: a UI avisa e não mexe no texto.
- **Símbolos do ficheiro** (`domain/symbols.ts`, `ui/symbol-hooks.ts` + `showSymbolPicker` em
  `ui/popups.ts`, comando `lsp_document_symbols`): Ctrl+Shift+O no editor, ou «Go to Symbol in Editor…»
  na paleta (o menu Go sai no `boot5`, por isso não há item de menu), abre `#lsp-symbols` com um campo de filtro;
  ↑/↓ e Enter levam ao nome do símbolo. A árvore `DocumentSymbol` (ou a lista `SymbolInformation`)
  é achatada com a profundidade. Os mesmos símbolos dão o **Outline** das linguagens que o
  `file_outline` não cobre (Java, Kotlin, C#, C++, Swift, SQL…): porta `desktopPorts.outline`
  (`OutlineDesktop`, definida no `features/explorer.ts`, registada pelo `lsp/index.ts`), com a cache
  por conteúdo do explorador; sem resposta do servidor fica a extracção local `symbols()`.
  GOTCHA-arranque: o Outline foi o primeiro a pedir em PARALELO com a abertura do ficheiro, e
  apanhou uma corrida antiga — o pedido saía antes do `initialize` do servidor e do `didOpen`, e o
  jdtls respondia vazio ao completion/signatureHelp a sessão inteira (o kotlin-language-server
  perdia as referências). Agora o backend só usa uma sessão do mapa depois de `initialized`
  (`Session::initialized`, `wait_initialized`) e o cliente espera pelo `lsp_start`/`didOpen` em curso.
  O `initialize` tem 180 s (`INIT_BUDGET`: a JVM do jdtls sob carga levou 39 s; um servidor que morre falha logo) e quem
  espera recebe um ERRO se a sessão não acabou o handshake — nunca a usa a meio (2026-11-27: o `didOpen` antes do
  `initialized` deixava o jdtls sem projecto, sem diagnósticos).
- **Símbolos da pasta** (`domain/workspace-symbols.ts`, `ui/workspace-symbol-hooks.ts` +
  `showWorkspaceSymbolPicker`, comando `lsp_workspace_symbols(root, query)`): Ctrl+T (no editor, ou
  fora de campos de texto e do terminal) ou «Go to Symbol in Workspace…» na paleta abre `#lsp-wsymbols`;
  cada tecla (pausa de 150 ms) pergunta o `workspace/symbol` a CADA servidor que já corre na pasta
  (em paralelo, até 5 s cada; não arranca servidores — sem nenhum, o cartão diz para abrir um
  ficheiro). GOTCHAs medidos: o jdtls só devolve TIPOS sem `java.symbols.includeSourceMethodDeclarations`
  (ligado no `init_options`) e nada a uma consulta vazia; o kotlin-language-server manda só o URI
  (sem linha) e `containerName: "null"` — abrir um desses abre o ficheiro e procura a posição pelo
  `documentSymbol` (`locateInFile`).
- **Hierarquia de tipos** (`domain/type-hierarchy.ts`, `ui/type-hierarchy-hooks.ts` + `showTypeHierarchy`,
  comandos `lsp_prepare_type_hierarchy` + `lsp_type_hierarchy`): Shift+Alt+T no editor (ou «Show Type
  Hierarchy» na paleta) abre `#lsp-types` junto ao cursor: o tipo no topo e os subtipos por baixo (Tab troca
  para os supertipos), carregados a pedido ao abrir cada nó; ←/→ fecham/abrem, Enter abre o tipo. Cada
  `TypeHierarchyItem` volta ao servidor TAL COMO VEIO (o jdtls põe lá um `data`). A sessão guarda as
  capacidades que o servidor anunciou (`Session::server_caps`, `server_supports`): o kotlin-language-server
  não anuncia `typeHierarchyProvider` (e responde com erro) → `supported: false` e o editor diz que o
  servidor não a tem. Os tipos fora da pasta (ex. `jdt://` do JDK) mostram-se mas não se abrem.
- **Pedidos do servidor ao cliente:** o `id` pode ser número ou TEXTO (o jdtls usa texto); o
  `dispatch` responde a ambos. Sem resposta ao `workspace/configuration`, o jdtls bloqueava.
- **Sincronização:** antes de QUALQUER pedido o cliente envia o texto actual (`didChange`), se mudou
  — o `didChange` normal só sai 180 ms depois da última tecla. Um rename que volta `null` (o jdtls
  logo após uma edição) é perguntado mais duas vezes.
- **Rename:** o cliente aplica a `WorkspaceEdit` (`changes` ou `documentChanges`; `domain/edits.ts`)
  aos ficheiros da pasta pelo `writeFile` (o autosave leva-as ao disco), envia `didChange` dos que o
  servidor tem abertos e conta o que salta (fora da pasta, operações de ficheiro).
- **Servidor em falta:** sem servidor instalado o backend não abre sessão nem dá erro; o cliente
  pergunta `lsp_server_status` (uma vez por linguagem; diz também onde o encontrou: `foundAt`, `managed`) e o
  editor mostra uma faixa (`#lsp-missing`, `domain/server-status.ts`) com o servidor que falta e as maneiras de o
  instalar, reposta a cada desenho da vista pelo evento `editor:file-view` do bus; «Check again» volta a procurar
  (depois de uma instalação à mão); «Dismiss» fecha-a para essa linguagem na sessão.
- **Instalar a partir das receitas (LSP P3, `tutor_eval::lspinstall`, `commands/lsp_install.rs`):** cada servidor tem
  `recipes` no registo (npm, pip, pipx, go, cargo, dotnet, gem, rustup, brew, apt, github; `langreg::validate` reprova
  um gestor desconhecido, uma release sem `sha256` ou com um URL que não seja `https://github.com/<o>/<r>/releases/download/…`,
  um pacote que pareça uma opção). O BACKEND constrói o comando (`lsp_install_plan`, só leitura, como o `git_clone_plan`):
  só das receitas do registo de confiança (embutido + `lsp.json` do utilizador; as de um `.dxtutor/lsp.json` nunca, nem
  as do embutido quando o `lsp.json` troca o programa — `withheld`), com os gestores achados no PATH da shell de login. A
  UI nunca compõe nem envia um comando: mostra o do plano no diálogo partilhado, audita (`lsp.install`; sem auditoria não
  corre) e corre-o num terminal de tarefa com o `cwd`/`env` do plano; uma release vai por `lsp_install_download(path,
  id da maneira)`, que descarrega o ficheiro fixado, confere o SHA-256 ANTES de desempacotar (não confere → nada
  instalado, o que lá estava fica) e desempacota em `<app_local_data_dir>/lsp-servers/<servidor>`. Os gestores do
  utilizador instalam também lá (npm `--global --prefix`, venv, `GOBIN`, `--root`, `--tool-path`, `PIPX_*`,
  `--install-dir`); o `resolve_server` procura lá primeiro (depois do `envOverride`), por isso o servidor arranca sem
  reiniciar. apt e brew só se mostram (o apt pede sudo: o dxtutor nunca os corre). Um servidor instalado assim arranca
  com o `GEM_PATH`/`DOTNET_ROOT` de que precisa (`lspinstall::launch_env`). Testes: `cargo test -p tutor-eval langreg
  lspinstall` (gestores falsos num PATH temporário, servidor HTTP falso para o checksum) e `tests/lsp.install.test.ts`.
- **Sem servidor de linguagem (LSP P5, `lsp/fallback.ts`; browser e app):**
  - **Gramáticas do dxtutor:** `languages/grammars/` (Python/MagicPython, Go, Java, Shell, Makefile e Dockerfile, 291 199
    bytes, cada uma no seu pedaço do Vite) — o ficheiro EXACTO do VS Code (tag 1.148.0), fixado por sha256 no
    `manifest.json`, licenças em `THIRD-PARTY-NOTICES.md`; `npm run grammars:verify` descarrega e confere
    (`grammars:check` só os ficheiros). O `paintEd` pergunta primeiro ao `vsxHighlight` (uma extensão ganha), depois ao
    `application/fallback-highlight.ts`: `import()` por gramática e realce INCREMENTAL (HTML e estado do tokenizador por
    linha; ≤ 300 linhas por pintura, o resto em pedaços e repinta) — o tokenizador custa ~0,25 ms/linha. Gramática nova =
    entrada no manifesto + linha no `infrastructure/grammars.ts` + teste num excerto real. De fora: C# e Swift (o «lite»
    não os percebe), C++ (678 KB), CSS (`(?xi)`); Ruby, Lua, Dart e C funcionam mas ficaram de fora (conjunto pequeno).
  - **Tokenizador** (`ext/domain/textmate.ts`, também para as extensões): cada linha vai com o seu `\n` (os tokens são
    cortados no fim da linha) e o `$` do Oniguruma é «antes do `\n` final»; o `\G` só é verdadeiro na âncora (onde
    acabou o `begin` da regra aberta, nessa linha; repõe-se ao fechar), por duas variantes compiladas (ancorada com a
    flag `y`, e com o `\G` falso a partir da posição seguinte). Antes, uma regra que acaba em `\n` ou `(?!\G)` nunca
    fechava (o comentário do Java/Perl pintava o resto do ficheiro). Uma correspondência vazia que muda o estado já não
    salta um carácter.
  - **Palavras:** sem sugestões do servidor (ou sem servidor/pasta), os ganchos do completion pedem as palavras dos ficheiros
    abertos (`application/word-completion.ts`, `domain/words.ts`): a mesma lista e teclas, com a linha `.lsp-c-note`;
    nunca misturadas com as do servidor; não abre sozinha em Markdown/sem linguagem.
  - **Comentários:** `blockComment` no registo (`[abre, fecha]`, `langreg::validate`). Ctrl+Shift+A/Shift+Alt+A no editor de
    um ficheiro = Toggle Block Comment (`domain/comments.ts`, como o VS Code; fora do editor continua o assistente); o
    Ctrl+/ de uma linguagem sem `lineComment` comenta as linhas num bloco. A language-configuration de uma extensão ganha.
  - **Formatar:** o `formatDoc` usa o `domain/safe-format.ts`: espaços no fim, re-indentação no estilo do próprio ficheiro,
    quebra final; nunca reescreve código; não mexe onde o espaço é sintaxe (Markdown, Makefile, shell, YAML, Haskell,
    `.diff`); o aviso diz o que fez. GOTCHA-ordem: o listener do atalho global regista-se antes do do servidor no mesmo nó
    e corriam os dois; agora, com o formatador do servidor ligado, o global cede-lhe (`services.lspFormat`).
- Os diagnósticos já chegavam ao Problems e ao gutter pelo `features/panel`. O backend usa a pasta
  aberta como raiz de reserva de um ficheiro sem marcador de projecto (o SQL não tem nenhum).
- **Recursos (LSP P6, `src-tauri/src/lsp/lifecycle.rs`, módulo filho do `lsp.rs`):** um servidor pára com
  `shutdown` (só depois do `initialize`) + `exit`, espera 2 s + 1 s e depois é morto com o seu grupo de processos
  (`process_group(0)`); é SEMPRE recolhido (no Linux o `waitid(WNOWAIT)` vê a saída sem recolher, para o
  `kill(-pgid)` não apanhar um pid reutilizado). Pára ao fechar/trocar de pasta (`lsp_folder_closed`, pelo
  `dx:workspace`), ao sair (`RunEvent::Exit` → `shutdown_all`), nos reinícios do P2 (o antigo sai do mapa já e pára
  antes de a thread arrancar o novo) e com «Stop»/«Restart». Um servidor que morre sozinho sai do mapa pela thread
  do stdout dele. `didClose` pelo bus `editor:tab-closed` e por um ficheiro aberto que desaparece do `FS`
  (`workspace:changed`). Sem ficheiros abertos e sem uso durante `idleMinutes` pára (reaper de 30 s); no máximo
  `maxServers` (pára o LRU sem ficheiros; nunca um com ficheiros: `lsp://limit`). Os `resources` só vêm do `lsp.json`
  do utilizador (`lspconf::Resources`; num projecto é erro). GOTCHA-arranque continua fechado: o reaper decide e o
  `get_or_start` entrega/toca o `last_used` com o lock do mapa, e um lock por chave (`start_lock`) faz com que
  pedidos em corrida esperem pelo mesmo arranque em vez de lançar cada um o seu processo. O stderr e o
  `window/logMessage` (≤ info) vão mascarados (`tutor_protect`) para um anel por servidor (500 linhas/256 KiB) com os
  eventos do ciclo de vida: `lsp://log` → canal «Language servers» do Output (o painel junta o `lsp_server_log`
  pelo `seq`); a paleta «LSP: Show Running Language Servers» lista os vivos (`lsp_servers`, memória do `/proc`).
  Uma chave de sessão leva `\0`: nunca num atributo HTML (vira U+FFFD) — a lista usa o índice.
  Testes: `cargo test -p dxtutor-ide --lib lifecycle` (servidor falso em Python), `tests/lsp.resources.test.ts`,
  `tests/panel.lsp-log.test.ts` e o passo `lspResources` do auto-teste.
- **Testes:** `lsp.domain.test.ts`, `lsp.client.test.ts`, `lsp.editor-hooks.test.ts`, `lsp.symbols.test.ts`, `lsp.workspace-symbols.test.ts`, `lsp.type-hierarchy.test.ts`, e o passo
  `lsp-java`/`lsp-kotlin` do auto-teste desktop (`DXTUTOR_SELFTEST`, Xvfb), que conduz o editor real.
  GOTCHA: o backend procura o `jdtls` no PATH e em `$HOME/.local/share/jdtls/bin`; sem servidor não
  abre sessão (sem erro). Correndo o auto-teste com um HOME temporário, põe essa pasta no PATH
  (`PATH="$HOME/.local/share/jdtls/bin:$PATH" HOME=/tmp/… DXTUTOR_SELFTEST=…`) — senão o passo
  `lsp-java` diz que o servidor não foi encontrado (e verifica que o editor mostra o aviso).
## Studio de arquitectura de sistema (`ui-app/src/features/arch/`, ADR-0007)

Feature NOVA e tipada (governada por A7/A8), separada do Studio do catálogo cloud
(`features/studio.ts`, que continua a alimentar os geradores e o «Generate backlog»).
Desenha diagramas de arquitectura interna: painéis comparativos (até 2), grupos
tracejados aninhados com pílula, cartões com ícone (Tabler, `ui/icons.ts`, gerado) e
mini-bloco de código, setas por estilo (controlo/dados/opcional) com protocolo e rótulo.

```
features/arch/
  domain/          types, design (ops, toArchitecture, parseDesign retrocompatível),
                   geometry (cartões, grupos que crescem, painéis, pílulas), routing
                   (setas que nunca atravessam cartões, rótulos livres), autolayout
                   (camadas, recursivo por grupo), files (.arch.json, Mermaid de um .md). PURO.
  application/     ports.ts + studio.ts (caso de uso: edição, largadas, validação,
                   scaffold, exportar/importar, propostas do agente).
  ui/              view.ts (DOM/SVG), export.ts (SVG autónomo, PNG), table.ts (acções),
                   actions.ts (listener delegado, chave __archActionHandler__), icons.ts.
  infrastructure/  tauri.ts (comandos + evento) e legacy-bridge.ts (ÚNICO com window).
  index.ts         raiz de composição; quem abre o separador importa `openArch`.
```

- **O modelo e as regras são do Rust:** `crates/tutor-eval/src/arch.rs` (Kind de eventos e
  de sistema, `groups`, `views`, `source`; regras com testes) e `arch/mermaid.rs` (ida e
  volta exacta via linhas `%% dxt:`). Nunca validar nem fazer parse de Mermaid no cliente.
- **Comandos:** `arch_validate`, `arch_scaffold(_preview)`, `arch_export_mermaid`,
  `arch_import_mermaid`, `arch_save_export` (escreve SÓ dentro da pasta do projecto, só
  svg/png/mmd/md/json) — em `commands/agent.rs`. Evento `arch://proposal`.
- **Harness:** a ferramenta do agente `arch_propose` (só leitura, `src-tauri/src/agent.rs`)
  valida e mostra a proposta por cima do desenho actual; só muda com «Accept». Entra no
  conjunto de ferramentas versão 4 (`StartSpec.host_tools_v4`): sessões antigas retomam
  sem ela. Desde o conjunto 9, só nas sessões de arquitectura (`StartSpec.architecture`: o
  Studio aberto ou o primeiro pedido fala de arquitectura — `codev/domain/session-kind.ts`).
- **Sem dados de demonstração:** o desenho nasce vazio; a referência «Docker vs Kubernetes»
  vive só em `ui-app/tests/fixtures/arch-reference.ts` (testes e e2e).
- **Testes:** `cargo test -p tutor-eval` (regras, Mermaid, fixtures do Delonix),
  `ui-app/tests/arch.*.test.ts` e os e2e `ui-app/e2e/arch*.e2e.ts` (o `arch-recreate` recria
  a referência só pela UI e verifica que nenhuma seta atravessa um cartão). GOTCHA-e2e:
  várias sessões partilham `ui-app/dist` e a porta 4179 — para verificar, construir para
  uma pasta própria e servir noutra porta (ou `CI=1`).

## Escrever código: pares, aspas e indentação (`ui-app/src/features/editing/`, 2026-12-02)

Feature tipada (A7/A8). `domain/auto-edit.ts` (puro: texto + selecção → a edição, ou `null` e a tecla segue) fecha
`()`/`[]`/`{}` e as aspas da linguagem (nunca o `'` no Rust; nunca depois de uma letra, de `\` ou a fechar uma string
aberta na linha), passa por cima do fecho que está à frente, envolve a selecção, indenta no Enter (um nível depois de
um opener ou do `:` do Python/YAML; `{|}` abre o bloco), põe o `}` no nível do `{` dele, indenta várias linhas com
Tab/Shift+Tab e apaga um par vazio ou um nível com o Backspace. A unidade é a do ficheiro (`detectIndent` do
`lsp/domain/safe-format.ts`); sem indentação, tabs no Go/Makefile, a do curso no Learning Track, senão 4 espaços.
`ui/keys.ts::autoEditKey` é chamado no `keydown` da vista do ficheiro (`editor.ts`) e do Learning Track (`learn.ts`),
depois dos atalhos deles; aplica pelo `insertText` (o Ctrl+Z e o `input` de sempre). GOTCHA: o AltGr chega como
Ctrl+Alt no WebKitGTK (o `{` de um teclado português) — só Ctrl ou só Alt é atalho. A textarea do Learning Track tem
o `data-path` do ficheiro do exercício (sem ele o completion por palavras não sabia a linguagem e só abria com
Ctrl+Espaço); sem servidor, as sugestões juntam às palavras dos ficheiros as palavras-chave da linguagem
(`lsp/domain/keywords.ts`, kind 14). Testes: `tests/editing.test.ts`, `tests/learn.frameworks.test.ts`, os de
`lsp.fallback-*` e o passo `editing` do auto-teste (o `insertText` real, o cursor, a gravação e o Ctrl+Z).

## Comentários de linha para o Co-Dev (`ui-app/src/features/comments/`)

Feature nova e tipada (governada por A7/A8), ao estilo do «Start discussion» do Antigravity: com o
ponteiro no editor, um botão na margem da linha abre uma caixa por baixo dela; «Add Comment to Chat»
(ou Ctrl+Enter) põe o comentário no compositor do Co-Dev como um chip com o código dessas linhas,
pelo `codev.ask` partilhado (`intent: "chat"`, `send: false`, contexto `kind: "comment"`) — juntam-se
vários e o humano escreve o pedido. Uma selecção que contém a linha alarga o comentário a ela toda.

```
features/comments/
  domain/comment.ts          linhas (offset/ponteiro → linha), intervalo pela selecção, rótulo e o
                             contexto para o agente. PURO.
  application/               ports.ts (EditorPort, AskPort) + line-comments.ts (abrir/descartar/juntar).
  ui/                        view.ts (botão e caixa DENTRO da .ed-wrap, fora do #ed-gut/#ed-hl que o
                             paintEd redesenha — e longe dos cliques de breakpoint da margem),
                             hooks.ts (rato, teclado, acções `comments:*` no despachante partilhado),
                             messages.ts (en/ptAO: o `.ed` está no TR_SKIP do motor de tradução).
  infrastructure/editor.ts   a textarea `#ed-ta` e a raiz do workspaceStore (sem window).
  index.ts                   raiz de composição (corre no browser e na app).
```

Não comenta por cima de uma proposta do Co-Dev (os números de linha não seriam os do ficheiro).
Testes: `tests/comments.domain.test.ts` (domínio + caso de uso) e `tests/comments.editor.test.ts`
(no editor real do harness: posição do botão, caixa, Ctrl+Enter/Esc/lixo, o pedido ao `codev.ask`).

**Fase 8 (Orca/Cursor/T3 só como referência, 2026-12-06): comentar linhas de um diff e arrastar para o compositor.**
- **Num diff:** o painel do turno (`#td-side`, a tabela `.td-patch`) e o separador de diferenças (`features/diff.ts`,
  a `.diff`) marcam o diff (`data-dc-path`, `data-dc-src`: o turno ou o rótulo do separador) e cada linha de código
  (`data-dc="add|antiga|nova"`, o código em `.td-code`/`.dc-code`; os cabeçalhos `@@` não têm marca). A feature lê isso
  (`ui/diff-view.ts`), o caso de uso `application/diff-comments.ts` guarda o intervalo (Shift+clique noutra linha do mesmo
  diff alarga a partir da linha onde abriu) e o domínio puro `domain/diff-comment.ts` faz o chip (`main.rs:+2–3`, ou
  `−n` só com removidas) e o texto: onde (as linhas da versão nova; só removidas, as de antes), o diff escolhido e até 3
  linhas de cada lado (`AROUND`), o comentário. O botão `#dc-btn` é fixo no ecrã por cima da linha (os dois diffs rolam
  em contentores diferentes; rolar esconde-o) e a caixa `#dc-box` entra NO FLUXO logo a seguir à última linha escolhida
  (uma `tr` com `colspan` na tabela). Acções `comments:diff-*` no despachante partilhado; outro separador fecha-a.
- **Arrastar:** cada linha do explorador é `draggable` e leva o tipo próprio `application/x-dxtutor-path` (`app/drag.ts`:
  a chave e se é pasta; o `text/plain` é o caminho relativo); a `#ag-compose` só aceita esse tipo ou ficheiros do
  sistema (estes vão ao `readFiles`, como o «+»). A chave passa a relativa pelo `ComposerHost.shortPath` e o
  `mentionOf` (uma pasta acaba em `/`, a raiz é `./`); no pedido, as pastas vão numa linha à parte («Pastas
  mencionadas») e o texto dos ficheiros não mudou. Os listeners ficam na `#ag-compose` (sobrevive às remontagens; cada
  avaliação troca os da anterior). Nenhum golden mudou (o explorador e os diffs não entram neles).
- Testes: `tests/comments.diff.test.ts` (domínio, caso de uso e as duas vistas reais), o caso «largar» de
  `tests/codev.composer.test.ts` e o de `tests/explorer.u4c.test.ts`.

## Segurança do próprio dxtutor (S1–S5, `docs/v2/AUDIT-security.md`)

O plano S1–S5 (pedido do dono, 2026-12-04: nem injecção de código nem ataques pelo dxtutor, e o código do Co-Dev sempre
dentro do OWASP Top 10). Regras do S1, todas no Rust e com testes:
- **Nada do repositório dá permissões sozinho.** `.dxtutor/permissions.json`: as `deny` valem sempre, as `allow` só com o
  ficheiro confiado (`trust::is_trusted`, tipo `permissions` no `codev_agent_trust`; gravar as regras no painel confia-as
  tal como gravadas; confiar aplica-as já às sessões abertas). O «permitir sempre» grava no `folder-permissions.json` do
  utilizador (ao lado do `trusted.json`, por pasta), NUNCA no repositório (`Rules::remember(folder_file, root, regra)`).
- **A confiança é SHA-256** (`trust::fingerprint`, `sha256:…`); uma gravada com o FNV antigo pede confiança outra vez.
- **Sem sandbox do sistema** (`Policy::sandboxed = false`: macOS, Windows, sem bubblewrap), um comando que lê fora do
  projecto (`Assessment::reads_outside`: caminho num argumento, no valor de uma opção, num `<`, num `cd`; `printenv`/`env`)
  pergunta em todos os modos, sem «permitir sempre».
- **O git do IDE não corre comandos do `.git/config` de uma pasta recebida:** `tutor_eval::git::harden_process_env` no
  `main` (`core.fsmonitor=false`, `core.pager=cat` por `GIT_CONFIG_COUNT`; o PTY do humano tira-os) e `--no-ext-diff
  --no-textconv` em cada diff/show com patch (um `diff.external` vazio parte o `git diff`). Diff novo do IDE = com as duas.
- **Dependências (S2):** uma vulnerabilidade publicada bloqueia o PR e põe o develop a vermelho no dia em que sai (o
  `security.yml` corre também todos os dias). Uma excepção no `deny.toml` leva o id, o motivo e a data de revisão; nunca
  se baixa o `--audit-level`. Actions novas entram fixadas por SHA (com a versão em comentário); cargo no CI com
  `--locked`; um segredo vai só para o passo que o usa, nunca para um passo que corre código do PR (`npm ci`, build).
- **O código do Co-Dev segue o OWASP Top 10:2025 (S3).** O núcleo do prompt leva `context::SECURITY_RULES` (curto: vai em
  cada pedido) e o prompt da issue a secção «Segurança (obrigatória)»; o detalhe por categoria é a skill embutida
  `secure-coding` (o teste exige A01–A10). O revisor do Co-Dev devolve sempre a lista `security` no `review_verdict`
  (`[]` quando nada), com ficheiro e linhas do candidato verificados; um achado `high` fecha a porta (`gate`, código
  `security`) e pára a autonomia, mesmo com todos os critérios cumpridos. Mudar o texto do prompt não pede versão nova
  do conjunto (grava-se com a sessão); mudar a descrição de uma ferramenta do Co-Dev pede.
- **A análise de segurança obrigatória do candidato (S4a, `tutor_eval::secscan`).** Cada revisão corre-a depois do secret
  scan e ANTES do revisor: regras próprias (A04/A05/A08…, por linguagem) só nas linhas que o candidato ACRESCENTA (fora de
  testes e comentários), o ruff `S`, o gosec e o semgrep (só com o `.semgrep.yml` do projecto) quando estão instalados, e
  as vulnerabilidades dos pacotes que ele acrescenta ou actualiza (lock do candidato menos o da base: cargo-audit,
  `npm audit --package-lock-only` ou trivy). Um verificador de dependências em falta ou que falha é um achado ALTO
  (`sca-not-installed`/`sca-failed`), nunca verde. Grava-se em `integration_reviews.security` (migração 24); a porta
  (condição das verificações) diz `security` com os altos não aceites, ou `security_missing` numa revisão de antes.
  Aceitar um risco (`codev_review_accept_risk`): só uma pessoa, com motivo, Tech Lead/Arquitecto/PO quando o `team.json`
  tem pessoas, um achado da última revisão, ≤ 30 dias, auditado (`review.risk.accept`) antes e com o resultado, na tabela
  dos riscos do IaC (tipo `security`); a porta lê os aceites quando é perguntada (expira → volta a bloquear). A autonomia
  nunca aceita: pára (`security`) e espera que uma pessoa aceite e peça a revisão outra vez. A chave de um achado é
  estável (regra, ficheiro, sha256 do texto da linha). Testes: `cargo test -p tutor-eval secscan`, `-p tutor-board
  integration`, `-p dxtutor-ide codev_review codev_autonomy`, `tests/integration.test.ts`.
- **O Co-Dev vê os achados enquanto escreve e não fecha uma issue com um alto (S4b, `src-tauri/src/codev_security.rs`).**
  O `Agent::advisor` (de todas as sessões) passa as linhas que um `write`/`edit`/`edit_lines` pôs no ficheiro
  (`secscan::call_lines`) pelas nossas regras e junta os achados ao resultado da chamada (só regras: tem de ser
  instantâneo). Numa sessão de issue, a porta do `finish_issue` (`FlowState::finish_gate`, `FinishIssue::gate`; fora da
  descrição e do esquema — nenhuma versão nova do conjunto) analisa o trabalho como está — commits do ramo, o que não
  está commitado e os ficheiros novos que o git não ignora (`secscan::worktree_snapshot`, índice privado) — desde onde
  saiu do ramo da pasta do projecto (`worktree_base`), com as regras e os SAST instalados, SEM as dependências
  (`scan_code`: o que não se verifica precisa de uma pessoa, na porta de integração). Um alto que nenhum risco aceite
  cobre retém-no: nada se grava, a issue não anda e o modelo recebe os achados (um falso positivo vai ao humano por
  `ask_human`). Fora de um repositório a análise não corre e di-lo. Testes: `cargo test -p tutor-eval secscan`,
  `-p tutor-agent -- finish advisor`, `-p dxtutor-ide codev_security an_issue_session_is_held`.
- **Os comandos só trabalham nas pastas que a pessoa abriu (S5, `src-tauri/src/grants.rs`).** O Rust guarda a lista
  (`<config da app>/granted-folders.json`, 0600; a página nunca a escreve): entra uma pasta escolhida no diálogo de
  pastas do sistema (`pick_folder`), dada na linha de comandos, ou confirmada no diálogo NATIVO que o `load_workspace` (e
  o `git_clone_plan`/`project_new_plan`, para a pasta onde se cria) mostra para qualquer outra; uma recusa não se repete
  na execução, uma pergunta de cada vez, e o auto-teste (`DXTUTOR_SELFTEST`) não pergunta nem guarda a lista. O `grants::guarded` à volta do
  `generate_handler!` corre ANTES de cada comando: `root`/`workspace` dentro de uma pasta aberta (ligações resolvidas;
  `null` = sem pasta, `""` recusado), os caminhos livres de `read_text_file`/`list_dir`/`run_path`/`read_folder_sources`
  também, e o `git_clone`/`project_new` só criam dentro de uma. Recusa = `FOLDER_NOT_OPENED: …`. Comando novo com uma
  pasta ou um caminho livre: o argumento chama-se `root` (ou entra no `PATH_COMMANDS`) — nunca um nome que o guarda não
  conhece. O terminal, o `exec` e o `run_shell` continuam a ser a shell da pessoa (a barreira contra um script é o CSP).
  Testes: `cargo test -p dxtutor-ide grants::`.
- **O que o repositório põe à frente do agente é lido antes de ser confiado (`tutor_agent::integrity`, 2026-12-06).**
  Cada ficheiro das skills (`.dxtutor/skills/<pasta>/`, todos) e dos comandos (`.dxtutor/commands/*.md`) do projecto, e o
  `hooks.json`/`mcp.json` com os scripts do projecto que nomeiam, passam por regras fixas, linha a linha: injecção
  (ignorar instruções, esconder da pessoa, agir sem perguntar, caracteres invisíveis — sempre alto —, comentários
  HTML), segredos e dados pessoais (`~/.ssh`, `~/.aws`, keychain, `printenv`, `$…_TOKEN`, `.env`, browsers), rede (envios,
  sockets, `scp`, webhooks/paste, `curl … | sh`), destrutivos (`rm -rf ~`, `push --force`, `destroy`, `dd`) e código
  escondido (`base64 -d | sh`, `eval(atob(…))`). Segredo + rede no mesmo item = `exfiltration` (alto); um ficheiro que
  não se lê (ligação, binário, > 256 KB, > 64 ficheiros) é alto. O excerpto é mascarado. Nenhum modelo decide.
  Uma skill ou comando com um alto fica RETIDO (`extensions::skills`/`commands` com o `trust::default_store()`: fora do
  índice, da ferramenta `skill` e do `/nome`, que avisa) até a pessoa confiar (chaves `skill:<pasta>`/`command:<nome>`,
  impressão de TODOS os ficheiros). A impressão dos hooks/MCP cobre os scripts nomeados (`integrity::config_bundle`; sem
  scripts é a do ficheiro, como antes — as confianças antigas continuam). `codev_agent_trust(root, kind, ask {reason,
  fingerprint})` → `codev_agent::trust_reviewed`: motivo obrigatório com um alto (`REASON_REQUIRED`), só o que foi revisto
  (`CHANGED`), auditado antes e com o resultado (`codev`/`trust.<tipo>`; sem auditoria não confia). UI: `ExtensionsStatus.
  integrity`, linhas no «Co-Dev run» (`integrityRows`, `ui/integrity-messages.ts`), o diálogo partilhado com os achados
  (`integrityApproval`), e o `/comandos` lista os retidos e nunca oferece confiar num hooks/MCP com um alto. Fora: VSIX
  (nenhum código deles corre nem chega ao modelo) e uma opinião do modelo. Testes: `cargo test -p tutor-agent
  integrity:: trust::`, `cargo test -p dxtutor-ide --lib a_skill_with_a_high`, `tests/codev.harness.test.ts`,
  `tests/codev.agent-chat.test.ts`.
- Um ref vindo de fora passa por `git::ref_arg_ok` (nunca uma opção) e leva `--`. O browser só abre `https:` (ou `http:`
  desta máquina), sem shell (`commands/vault.rs::open_browser`). Ids de aprovação: `crypto.randomUUID()`. Texto do
  modelo no chat: sempre por `esc`.

## Aprovação e auditoria partilhadas (r23 F1, `docs/v2/AUDIT-r23.md`)

Tudo o que muda algo fora do editor (push, reset, apply, deploy, sync, exec, delete) pede aprovação com
o comando EXACTO e vai para o registo de auditoria.

- **`app/approval.ts`** — o único diálogo para isso (`requestApproval(pedido)` → decisão; não corre nada).
  Título, comando, onde corre, motivo obrigatório e palavra a escrever opcionais. Uma feature declara na
  sua porta um `approve(pedido)` com a mesma forma (tipagem estrutural, sem importar `app/` na aplicação)
  e a composição liga-o. Nada de `window.confirm` novo; o Ops já migrou, os outros migram nas suas fases.
- **`audit_record`** (`board.rs`, cliente `platform/tauri/audit.ts`) — a mesma tabela do registo do
  Co-Dev, origem `ide` (`tool` = feature, `call` = acção, `path` = onde). Quem e quando decide-os o
  backend; os segredos mascaram-se no Rust. A aprovação que não se consegue auditar não corre.

## Protecção de dados (r23 F4a, `crates/tutor-protect`, `ui-app/src/features/protect/`)

Nenhum segredo sai da máquina, e a regra vive no Rust:
- **Redacção antes de QUALQUER pedido a um modelo** (X02): `tutor_protect::redact::guard_json`/`guard_body` no último passo
  do `tutor-llm` (chat, tutor), do agente (`tutor-agent`, Anthropic e OpenAI, uma vez antes das tentativas) e do
  `llm.rs`. A redacção saiu do `tutor-agent` (que a reexporta como `redact`). Junta às regras os valores secretos dos
  `.env` da pasta aberta (`protect_learn`, ao abrir a pasta). Cada pedido que perdeu segredos chega à UI pelo evento
  `protect://redacted` (contagem na barra de estado, `#st-protect`, e uma linha no registo de auditoria).
- **Secret scan antes de CADA commit da app** (X03): `tutor_protect::scan::guard_commit` corre no backend, em cada sítio
  que comita: o `exec` quando é `git commit` (o pane, Ctrl+Enter, o quadro, o amend), o merge/Composer/lanes do
  `gitwork`, `git::commit`, as regras de arquitectura e o bash do agente (âmbito = todas as mudanças; o agente não tem
  excepção). As regras próprias correm SEMPRE; o gitleaks, se estiver instalado, junta as dele no índice (`tool:
  gitleaks + built-in` — medido: o gitleaks 8.30 não apanha `postgres://u:p@h`, por isso nunca as substitui); ficheiros
  proibidos (`.env`, `.tfstate`, chaves). Bloqueado, devolve `SECRET_SCAN_BLOCKED:{relatório}` (pré-visualizações MASCARADAS). Na UI,
  `services.protect.guard(f)` (o commit do desktop, o Composer e as lanes) mostra os achados no diálogo partilhado; passar
  exige motivo, auditado ANTES de `secret_scan_allow` (um commit, 2 min) e com o resultado. Um commit que o humano
  faz no seu terminal só passa por aqui com o hook de pre-commit: «Protect: Install the Pre-commit Hook…» (paleta,
  `services.protect.installHook`) mostra o ficheiro e o texto exactos no diálogo partilhado; `protect_hook_install`
  audita no Rust antes de escrever e nunca substitui um hook alheio (`tutor_protect::hook`, pasta pelo
  `git rev-parse --git-path hooks`). O hook corre `dxt secret-scan --staged` (`crates/tutor-cli`, o mesmo `scan`);
  sem o `dxt` no PATH bloqueia e diz porquê. Teste ponta a ponta: `cargo test -p tutor-cli --test secret_scan`.
- **Dados pessoais como marcadores** (pedido do dono de 2026-12-04, `tutor_protect::pii`): no mesmo `guard_json`/
  `guard_body`, DEPOIS da redacção, cada email, telefone, IBAN, cartão, NIF/BI de Angola e CPF/CNPJ do Brasil passa a um
  marcador estável `{{PII_<TIPO>_<n>_<4 hex da execução>}}`; o que o modelo responde volta com os valores nesta máquina:
  `tutor_agent::provider::restoring` (texto e chamadas de ferramentas, no stream — um marcador cortado espera pelo pedaço
  seguinte — e na resposta final; os blocos `thinking` assinados ficam como vieram e nunca se pseudonimizam), o
  `Deltas` do `tutor-llm` (chat, tutor, gateway) e o `llm.rs`. O mapa vive só na memória do processo (nunca no disco,
  no registo da sessão nem na auditoria); o evento `protect://pseudonymized` leva só os tipos dos valores NOVOS. Só o que
  se valida: IBAN (mod 97 + comprimento do país), cartão (Luhn + emissor), CPF/CNPJ (dígitos de controlo), BI
  (`\d{9}[A-Z]{2}\d{3}`), email (sem `example.*`, `git@`, `*.png`…); o NIF e um telefone sem `+` só ao lado da palavra
  («NIF», «tel», «telefone»…), e depois em toda a execução. Os segredos continuam mascarados para sempre. Testes:
  `cargo test -p tutor-protect pii redact`, `-p tutor-agent --test anthropic_stream personal`, `-p tutor-llm
  the_assistant_answer`, `tests/protect.test.ts`.
- **Máscara** (X04): o PTY (`tutor_protect::stream::Masker`) e a saída do depurador. Uma shell interactiva mascara
  pedaço a pedaço (o eco não pode esperar: um segredo partido entre duas leituras pode passar); uma TAREFA (`pty_spawn`
  com `command`) retém o fim de uma linha que pode ser o início de um segredo até à leitura seguinte e despeja o resto
  no fim — uma linha que acaba em `:` (um pedido, `Password:`) mostra-se logo.
- **IaC no editor** (P03/C03): `tutor_eval::iacfind` (regras próprias sobre `.tf`: um argumento com nome de segredo a
  partir de `var.`/literal é erro — fica no state e no plano —; variável secreta sem `sensitive`) entra no scan do
  Problems (`dxtutor-iac`). O tflint/checkov/trivy entram na pipeline da F4b.
- Testes: `cargo test -p tutor-protect` (os critérios de aceitação: pedido redigido, commit com `postgres://u:p@h`
  bloqueado), `cargo test -p tutor-eval iacfind` (`password = var.x` é erro), `tests/protect.test.ts` e o passo `protect` do
  auto-teste.

## Pipeline de IaC, plano revisto, drift e estado (r23 F4b, `tutor_eval::iac`, `features/ops`)

O separador IaC do Ops tem Pipeline · Plano · Segurança e política · Drift · Estado. As regras vivem no Rust
(`crates/tutor-eval/src/iac.rs`, ferramentas pela fábrica `shellenv::command` que o `commands/iac.rs` injecta):
- **Etapas:** init → fmt → validate → regras internas (`iacfind`) → tflint → checkov → trivy → segredos guardados no
  estado (`state pull`, só os nomes) → plan → drift → conftest (se houver `policy/`) → infracost. Cada uma `ok`/`failed`/
  `not_installed` (com a dica; NUNCA verde)/`not_connected` (infracost sem chave)/`skipped`; evento `iac://stage`.
- **Uma etapa falhada bloqueia o apply, no Rust:** o plano fica em `app_local_data_dir/iac-plans/<sha256>.bin` (0600, um
  dia) com o hash da configuração; `iac_apply_command` só devolve `… apply -input=false <esse ficheiro>` se a corrida não
  bloqueou, o ficheiro é o revisto e a configuração não mudou. A UI aprova, audita, corre num terminal e audita o código
  de saída. O antigo `iacApply` (que re-planeava: `plan -out=tfplan && apply tfplan`) saiu.
- **Achados com chave estável** (fonte, regra, ficheiro e o texto da linha ou o recurso): aceitar o risco pede motivo,
  dura 30 dias (migração 10 do Project, `iac_accepted`) e vai primeiro para o registo de auditoria (`iac_risk_accept`, no
  Rust); revogar expira-o. O drift ignorado usa o mesmo mecanismo (`drift:<dir>:<endereço>`).
- **Drift:** verificado de 6 em 6 horas enquanto a pasta está aberta (e à mão); reverter = pipeline dirigido
  (`-target`); escrever no código = Co-Dev; quem o mudou = «not connected» (precisa de uma fonte como o CloudTrail).
- **Estado:** endereços, ids, backend, serial, lock e cópia (só no backend local); force-unlock aprovado; `moved` e
  `import` são rascunhos que o Co-Dev escreve nos `.tf`. O editor nunca abre um `.tfstate` (o carregador do workspace
  salta-o, `read_text_file`/`write_text_file`/`write_file` recusam-no, o `openPath` avisa).
- O plano ganhou módulo, motivo do replace, atributos que o forçam, raio de impacto (do `configuration` do `show -json`;
  um módulo conta como um todo), argumentos write-only e custo (infracost).
- **O infracost nunca é interactivo** (o 2.x sem credenciais abre um login no browser, ou um código de dispositivo, e
  espera): sem chave (`INFRACOST_API_KEY`/…, o `token.json` do `infracost auth login` ou o `api_key` do `credentials.yml`
  do HOME que o comando recebe) a etapa é `not_connected` e o infracost NÃO corre (`infracost_signed_in`); com chave corre
  sem stdin, sem `DISPLAY`/`WAYLAND_DISPLAY`/D-Bus/`XDG_RUNTIME_DIR`/`XDG_CURRENT_DESKTOP`, `BROWSER=false`, fluxo de
  dispositivo, no seu grupo de processos, morto a um pedido de login (→ `not_connected`) ou aos 180 s (→ `failed`).
  GOTCHA (medido): o Xvfb NÃO chega — com `DISPLAY=:99` o `xdg-open` pediu ao `systemd --user` da sessão, pelo
  `$XDG_RUNTIME_DIR/bus`, e o browser abriu no ecrã real do utilizador. Correr o infracost à mão só sem essas variáveis.
- GOTCHA: o ficheiro do plano guarda os valores (segredos incluídos) — por isso 0600 e apagado ao fim de um dia; o JSON
  do plano para conftest/infracost vive numa pasta temporária apagada no fim da corrida.
- **Charts do Helm (NOTAS-r23 ponto 4):** uma pasta com `Chart.yaml` e sem `.tf` é um chart (`chart_of`/`has_tf`; com os
  dois manda o Terraform) e corre OUTRAS etapas — `lint` → `template` → `checkov` → `trivy` → `conftest` (`ORDER_HELM`);
  o `PipelineRun.kind` diz qual dos dois correu. O `helm template` é o plano que se lê (objectos e o template de cada um,
  pelo `# Source:`) e não há ficheiro de plano nem `apply`: aplicar um chart é o deploy guiado. Medido: o `trivy config`
  desenha o chart ele mesmo e aponta a linha real do template (argumentos iguais aos do Terraform); o `checkov
  --framework helm` desenha para uma pasta sua e devolve `/<chart>/templates/…` com as linhas do desenho (o prefixo
  tira-se, `fix_chart_paths`); o `conftest` recebe o YAML desenhado, não o chart; o `helm lint` lê-se da saída
  (`parse_helm_lint`: `[ERROR]`/`[WARNING]` com as linhas indentadas a seguir no mesmo achado, `[INFO]` não é achado) e o
  código de saída dele não é de fiar. Um `template` que falha bloqueia e deixa os scanners `skipped`; dependências não
  vendoradas dão a dica `helm dependency build`. O Terragrunt continua fora do pipeline.
  GOTCHA-pastas: `ops::iac_dirs` é a lista do PIPELINE (charts incluídos; é a dela que o painel Infra faz linhas) e
  `ops::tf_dirs` é só o Terraform — quem pergunta por `.tf` usa o segundo (o portão de drift do deploy: um chart não tem
  estado, e com o `iac_dirs` um projecto só com chart ficava «não ligado» e BLOQUEAVA a produção).
- Testes: `cargo test -p tutor-eval iac::` (parsers dos scanners, raio de impacto, e um pipeline real com o `tofu`:
  apply do ficheiro revisto, bloqueio, aceitação, segredo no estado; `real_pipeline_with_a_helm_chart` e
  `a_chart_that_does_not_render_fails` com um chart real), `cargo test -p tutor-board accepted_risks`,
  `tests/ops.test.ts` e o passo `iac` do auto-teste.

## O gateway de IA da organização (`tutor_llm::gateway`, `src-tauri/src/llm_policy.rs`, `platform/desktop/gateway.ts`)

O dxtutor pode ser cliente do gateway de IA da organização (a ideia do LiteLLM, sem ele: um serviço na rede, como o
`seiva-ai-gateway`). A política decide-se e aplica-se no Rust, em CADA caminho que chama um modelo — o Co-Dev e o seu
revisor (`codev_agent::make_provider`, `codev_review::reviewer_for`, a autonomia), o `llm_chat`, o
`assistant_chat_stream` e o estudo (`request_hint`/`plan`/`fix` caem no `OfflineProvider`). Uma chamada recusada nunca
chega à rede. Regras (`Policy::load`/`check`, com testes):
- **O ficheiro da organização manda:** `/etc/dxtutor/llm.json` (macOS `/Library/Application Support/dxtutor/`, Windows
  `%ProgramData%\dxtutor\`), `{require_gateway, allow_local, gateway: {url, api}}`. Um ficheiro estragado recusa tudo
  (gateway exigido, sem gateway, sem locais).
- **O `.dxtutor/llm.json` do projecto só aperta;** o URL dele só vale depois de confiado (`/comandos`, tipo `llm`) — um
  repositório não pode desviar o código para um gateway seu. Gateway: sistema > projecto confiado > o da pessoa
  (`gatewayUrl`/`gatewayApi` do `providers.json`).
- **Com o gateway exigido**, só passa o fornecedor `gateway` e, se `allow_local` (omissão: sim), o Ollama num
  endereço desta máquina. URL: `https`, ou `http` só para loopback; sem credenciais, query nem fragmento.
- **O fornecedor `gateway`** fala a API Anthropic (`/v1/messages`, `x-api-key`) ou OpenAI (`/v1/chat/completions`,
  Bearer, `max_tokens`); o modelo é a ROTA do gateway (obrigatória, nunca adivinhada); sem betas, sem fallbacks do
  servidor, sem o workspace da Anthropic. A chave é `llm:gateway` no keychain, ou `DXTUTOR_GATEWAY_KEY`.
- `llm_policy_status(root)` (só leitura) devolve a política e lembra a pasta aberta para os caminhos que não recebem
  uma; a UI chama-o no arranque e no `dx:workspace` (`platform/desktop/llm.ts`).
- **UI (fase B, só desktop):** o `PROV.gateway` só existe quando a política tem um gateway (nunca no browser: nenhum
  golden muda); o `loadCfg` corre antes dele, por isso a rota, o ligado e o activo guardados repõem-se no
  `syncGatewayProv`. Com o gateway exigido, o activo passa a um fornecedor permitido e os outros dizem «bloqueado
  pela política». As Definições ganham a secção do gateway (`platform/desktop/gateway.ts`, puro: o aviso, o URL/API
  da pessoa — fechados quando vêm da organização ou do projecto — e as rotas); o cartão «Gateway» guarda a chave como
  os outros. As rotas vêm de `llm_gateway_routes` (o `GET /v1/models` do gateway, no backend; a chave nunca chega à
  página) e aparecem também na lista de modelos do compositor (`localModels("gateway")`).
- Testes: `cargo test -p tutor-llm gateway`, `cargo test -p dxtutor-ide llm_policy gateway keys::` (servidores locais
  verificam o caminho, os cabeçalhos e a rota em cada API), `tests/desktop.gateway.test.ts` e o caso do gateway em
  `tests/codev.composer.test.ts`.

## Keychain e Vault (r23 F4c1, `crates/tutor-platform`, `ui-app/src/features/vault/`)

O token do Vault e as chaves de API dos modelos vivem no keychain do sistema (`tutor_protect::keychain`, reexportado
como `tutor_platform::keychain`; está no `tutor-protect` porque o `tutor-llm` também o usa; crate
`keyring` 3 com o Secret Service sobre D-Bus — precisa de `libdbus-1-dev` para compilar e de um GNOME Keyring/KWallet a
correr). Nenhum comando os devolve à UI. Regras (no Rust, com testes):
- **Entrar:** OIDC (`auth_url` → o Rust abre o browser → volta a `127.0.0.1:8250/oidc/callback`, o mesmo do CLI do
  Vault; o papel tem de o ter em `allowed_redirect_uris`) ou um token colado (verificado com `lookup-self`). Os dois vão
  para o keychain (conta `vault:<addr>#<namespace>`). Sair revoga e apaga.
- **Ambientes pelo caminho:** um segmento `local`/`dev`, `staging`/`qa`, `production`/`prod` diz o ambiente. Os
  metadados KV saem para todos (versões, datas, custom metadata); os NOMES das chaves só para `local`; os VALORES só
  para `local` (`vault_reveal_local`, auditado no Rust antes de ler, legível 20 s por `vault_reveal_read`, depois
  esquecido; o valor entra na redacção). Um caminho sem ambiente é tratado como não-local.
- **Mudar um valor** é no terminal: `vault kv patch -mount=… caminho chave=-` lê o stdin. O `pty_spawn` ganhou
  `vault: {addr, namespace?, lease?}`: o Rust põe `VAULT_ADDR`/`VAULT_NAMESPACE`/`VAULT_TOKEN` no ambiente (o token
  nunca atravessa o IPC) e aprende-o para a máscara do terminal.
- **Credenciais dinâmicas** (`<mount>/creds/<role>`): a UI recebe o lease (id, TTL, nomes dos campos); os valores
  ficam no backend até um terminal aberto com o lease os receber como `VAULT_DYN_*`; o lease é revogado quando esse
  terminal acaba (evento `vault://lease-revoked`) ou à mão.
- **Chaves dos modelos:** `keys.rs` guarda em `llm:<provider>`; uma chave ainda no `keys.json` passa para o keychain na
  primeira leitura (e sai do ficheiro). Sem keychain, fica no `keys.json` (0600), como antes. O mesmo para o
  `~/.config/dxtutor/providers.json` do assistente e do TUI (`tutor_llm::chat::load_config`/`save_config`, mesmas contas
  `llm:claude`/`llm:codex`/`llm:gemini`): uma chave no ficheiro passa para o keychain sem substituir uma que lá esteja,
  gravar põe-nas no keychain (uma apagada sai dele) e o ficheiro fica sem chaves.
- GOTCHA-keychain: o serviço é `dxtutor`, ou `DXTUTOR_KEYCHAIN_SERVICE` — o auto-teste usa um seu (o HOME temporário
  não isola o keychain, que é da sessão D-Bus). GOTCHA-dev: `vault server -dev` escreve `~/.vault-token`; os testes
  correm-no com um HOME temporário.
- Testes: `cargo test -p tutor-platform` (keychain real com serviço próprio; Vault real em modo dev: token, metadados,
  recusa de produção/staging, revelar local, renovar, sair; OIDC e credenciais dinâmicas com um servidor falso),
  `cargo test -p dxtutor-ide keys`, `tests/vault.test.ts` e o passo `vault` do auto-teste.

## Deploy guiado (r23 F4c2, `tutor_platform::deploy`, `ui-app/src/features/deploy/`)

Staging e produção só se mudam pelo deploy guiado: o «Promote» e o «Redeploy» do Infra abrem-no (`services.deploy`).
Oito passos — Destino, Identidade, Segredos, Verificações, Estratégia, Aprovar, Rollout, Registo. Regras (no Rust):
- **Segredos só pelo Vault** (decisão do dono, 2026-11-26): os `Secret` do `deploy/k8s` NÃO são aplicados — o cluster
  lê-os do Vault (Vault Secrets Operator). O Infra já não aceita valores de staging/produção (as colunas dizem
  «Vault»); a verificação vê só nomes (`kubectl get secret … -o name`) e metadados do Vault.
- **O que bloqueia** (`deploy::blockers`): uma verificação falhada sempre; em produção, «not installed»/«not
  connected» também, salvo excepção com motivo — nunca para o segundo aprovador nem para staging (`NOT_WAIVABLE`: sem
  `gh` ou sem PR aprovado, a produção fica fechada). O rollout verifica outra vez (excepções, HEAD, manifestos, plano com
  ≤ 30 min). Produção: motivo e `production` escrito (verificados no Rust) e um **segundo aprovador** = PR fundido com
  o commit aprovado por outra pessoa (`gh`).
- Verificações: version (HEAD limpo), sbom (syft), signature (cosign + política em `.dxtutor/deploy.json`), vulns
  (trivy/grype), secrets, secret-check (`dx-secret-check`: «not available» até a imagem existir), drift (IaC do
  ambiente: `iac::drift`), admission (`apply --dry-run=server`), slo («not connected»), window (janelas UTC), migrations,
  staging (produção: saudável e com esta versão) e approver.
- Rollout (rolling, ou o canary abaixo; blue-green depois): namespace, `apply -f -` sem os Secrets, anotação
  `dxtutor.io/version`, `rollout status`; linhas pelo `deploy://output`. Auditado antes e com o resultado; registo na
  base do Project (migração 11, `deploys`), que alimenta a coluna «environments» do ciclo de vida do commit (F3).
- Testes: `cargo test -p tutor-platform deploy` (kubectl e gh falsos por scripts, repositório git real),
  `cargo test -p tutor-board deploy_records`, `tests/deploy.test.ts`, `tests/infra.r5c1.test.ts` e o passo `deploy` do
  auto-teste (kubeconfig temporário vazio: nunca os clusters do utilizador).

### Canary por pods (NOTAS-r23 ponto 4, `tutor_platform::deploy::canary`)

O passo «Estratégia» a sério. Sem service mesh (nem Argo Rollouts nem Flagger: seriam dependências novas no cluster), o
Kubernetes simples só divide por NÚMERO DE PODS — um Deployment à parte `<nome>-dxt-canary` com os mesmos rótulos de
pod, atrás do Service que já serve o workload. Regras, todas no Rust:
- **A fatia é a alcançada, nunca a pedida** (1 pod ao lado de 3 são 25%, e é isso que se diz); tem de ficar ABAIXO de
  metade dos pods (`MAX_SHARE`), por isso com um só pod estável não há canary. Fatias oferecidas: 10, 25, 50%.
- **O estável não é tocado:** começar só aplica o canary, por isso abortar não repõe nada (`remove`: apaga e acabou, sem
  `undo`). Promover é o rollout normal e só depois o canary sai; se o rollout FALHAR o canary fica (está a servir a sua
  fatia). A UI nunca compõe um comando: o `plan` e o `analyse` dão-lhos (`abort_commands` incluído).
- **Recusas com motivo** (`Refusal`): `no-stable`, `no-service`, `share-too-big`, `other-namespace`, `name-taken`,
  `bad-manifest`. O que não é Deployment (ConfigMap, Ingress) só sai na promoção.
- **A análise é um conselho:** pods (prontos, reinícios) e a taxa de erro do canary só se o projecto declarar
  `canaryErrors`/`canaryTotal` no `.dxtutor/slo.json` — senão lê o serviço todo e DIZ que é o serviço todo. Em produção
  um ponto sem dados prende a promoção (excepção com motivo); em staging avisa. `may_promote` decide.
- **O cluster é a verdade:** encontram-se pelo rótulo `dxtutor.io/canary=<12 hex da versão>` (sobrevive a fechar a IDE).
  Começar/promover/abortar: diálogo partilhado + auditoria antes e com o resultado.
- GOTCHA-ETXTBSY (medido aqui, 1 em ~10 corridas de `cargo test -p tutor-platform`): num binário de teste com várias
  threads, escrever um executável falso e correr-se logo dá «Text file busy» — o `fork` de outra thread herda o
  descritor de escrita ainda aberto e o `execve` recusa enquanto esse filho viver. Todo o programa falso dos testes
  do workspace se escreve com o `tutor_testkit::write_exec` — crate `crates/tutor-testkit`, só `[dev-dependencies]`
  (nada dele entra na app): escreve o corpo num ficheiro temporário e manda o `cp` criar o destino, para que este
  processo nunca tenha um descritor de escrita aberto para o ficheiro que vai correr (um `rename` ou uma ligação dura
  não servem: trazem o inode do temporário, e o descritor com ele). Nunca `fs::write` + `chmod` para um falso.
- Comandos: `deploy_canary_plan`/`_start`/`_status`/`_promote`/`_abort` (367). Testes: `cargo test -p tutor-platform
  deploy::canary` (cluster falso: a aceitação de 1 pod em 4, cada recusa, o veredicto, o abort), `tests/deploy.test.ts`
  e o passo `deploy` do auto-teste (sem cluster: o plano bloqueado, começar recusado SEM auditoria, promover recusado
  por não haver canary, e o abort auditado antes de tentar).

### Credenciais curtas do Vault para o cluster (NOTAS-r23 ponto 4, `tutor_platform::deploy::creds`)

Um ambiente que declara `environments.<env>.kubeCreds {mount, role}` no `.dxtutor/deploy.json` deixa de usar o
kubeconfig da pessoa: o deploy corre com um token que o motor de segredos do Kubernetes do Vault emite
(`<mount>/creds/<role>`). Regras, todas no Rust (`creds.rs`):
- **O token NUNCA vai em argv** (o `/proc/<pid>/cmdline` é legível por todos): vai num kubeconfig temporário 0600 (o do
  `tempfile`), com o cluster e o CA da pessoa (`kubectl config view --minify --flatten`, que embute um ficheiro de CA) e
  um utilizador novo com o token — a credencial dela nunca entra no ficheiro. O contexto mantém o nome. Medido: o
  `kubectl` 1.36 lê um kubeconfig em JSON.
- **O que se MOSTRA não é o que CORRE:** `Target.run_kubeconfig` (`#[serde(skip)]`: a UI não o pode pôr) é o ficheiro
  com que `kubectl()` corre; `shown_kubectl()` continua a dizer o kubeconfig da pessoa, nos comandos do plano que ela
  aprova e em cada `$ …` do rollout. Mexer aqui = usar `kube_args_run` para correr e `kube_args` para mostrar.
- **Todas as chamadas ao cluster do deploy usam a credencial**, as verificações incluídas (um `--dry-run=server` que
  passa com uma identidade e um `apply` com outra é o buraco que isto fecha) e o canary (`plan`/`start`/`remove`).
  FORA: a verificação de staging de um deploy de produção (outro cluster — o `run_kubeconfig` é limpo ao construir esse
  alvo; nunca o deixes passar por um `..target.clone()`) e as leituras de conselho do canary chamadas de fora
  (`deploy_canary_status` → `found`/`analyse`); o `found` DENTRO do `remove` corre com ela, é a mesma operação.
- **Um lease por operação, revogado no `Drop`** (e o ficheiro apagado), mesmo quando a operação falha a meio.
- **A verificação `credentials` vive no passo da Identidade** (`STEP_GATES` na UI), não nas Verificações, e **não é
  dispensável**: sem `kubeCreds` fica `skipped`; o Vault não emitir, ou o cluster recusar o token (`Unauthorized`/`401`/
  `forbidden`), é `failed` e bloqueia — cair no kubeconfig do humano em silêncio é o que isto evita. Um cluster que não
  consegue confirmar (Kubernetes antigo, sem rota) fica verde com o motivo escrito.
- Nenhum comando novo (367). Testes: `cargo test -p tutor-platform deploy` (Vault e `kubectl` falsos: o ficheiro que o
  `kubectl` recebeu, o modo 600, apagado no fim, o lease revogado, as recusas), `tests/deploy.test.ts` e o passo
  `deploy` do auto-teste (declarado sem Vault: `failed`, bloqueia, e o rollout recusado no Rust mesmo com excepção).

## Runbooks, fontes de dados e evidências (r23 F5a, `tutor_platform::runbook`/`policy`/`sources`, `features/ops`)

- **Runbooks como código** em `runbooks/*.md`: `## n. título [check|action|decision]`, um bloco de comando, `expect:`
  (entre crases ou `/regex/` verifica-se contra a saída; prosa julga-a a pessoa, com nota). Editar o ficheiro muda os
  passos. O separador Ops tem a secção Runbooks (correr passo a passo, uma execução por «New run»).
- **A regra (no Rust, `runbook::may_run`):** um `check` só corre se cada comando for só de leitura
  (`policy::read_only`: o classificador do agente `tutor_agent::permissions::assess` comando a comando, mais os verbos de
  leitura de kubectl/aws/gcloud/az/tofu/gh/helm/docker/vault/argocd/curl GET/psql SELECT; nada de `>` para ficheiros nem
  de verbos que leiam segredos — `kubectl get secret -o yaml`, `vault kv get`, `get-secret-value`…) — senão
  `not_read_only`; uma `action` só com aprovação e motivo (auditada no Rust antes) e com o ambiente do Vault só para esse
  passo; uma `decision` regista palavras. GOTCHA: o classificador do agente vê «deploy» em `kubectl get deploy` e chama-lhe
  perigoso — por isso a decisão é comando a comando, com os verbos de leitura de infra primeiro.
- Cada passo fica na base do Project (migração 12, `runbook_runs`): comando, saída mascarada, código, resultado contra a
  expectativa, quem e quando. «✦ Ask Co-Dev» comenta a saída e sugere o passo seguinte (não corre nada).
- **Fontes de dados** (`sources_status`): CI/CD pelo `gh` (só leitura); custo, métricas/logs e inventário «not connected»
  com como ligar — nunca um número estimado.
- **Evidências ISO/IEC 27001:2022** (`audit_export_evidence`, botão «Export evidence» do Ops): escreve
  `docs/audit/evidence-AAAA-MM.md` DENTRO do projecto a partir das linhas reais do registo (origem `ide`), dos deploys e
  das execuções de runbooks, por controlo (A.8.32, A.8.9, A.5.17/A.8.12, A.8.13, A.5.24–A.5.27) e as «não mapeadas»;
  gerador puro em `tutor_board::project::evidence`. A exportação vai ao registo.
- Decisões do dono (2026-11-26): incidentes são registos locais (on-call e alertas «not connected» até haver fonte);
  catálogo/scorecards, GitOps, custo e inventário adiados; F5 em duas partes (F5b: fila, revisão de PR, incidentes).
- Testes: `cargo test -p tutor-platform runbook sources`, `cargo test -p tutor-board runbook_runs`, `tests/ops.test.ts` e
  o passo `runbook` do auto-teste.

## A actividade Platform: a fila, a revisão de PR e os incidentes (r23 F5b, `tutor_platform::queue`/`review`, `features/ops`)

Vista «Platform» da feature `ops` (`VIEW.platform`, paleta «Platform: …»; serviço `application/platform-service.ts`,
vista `ui/platform-view.ts`, acções `pf:*` no despachante partilhado):
- **A minha fila** (`queue_items`): itens calculados do estado real — revisões pedidas pelo `gh`
  (`review-requested:@me`) com a regra do CODEOWNERS, achados de IaC bloqueantes em `.tf` que a pessoa mudou nos últimos
  90 dias (`git log --author` + `iacfind`, menos os riscos aceites), runbooks com `schedule:` sem execução completa no
  prazo, incidentes que comanda, o seu último deploy falhado num ambiente. Cada item diz porque é seu e tem UMA acção. Só
  passa a «feito» quando `queue_verify` o prova contra o estado (gravado com a prova); «passar» exige destinatário e
  motivo (vista Team, auditado). «Medido neste workspace» = só contagens locais. O on-call fica «not connected».
- **Revisão de PR de infra** (`pr_infra_review`): o diff (mascarado) e «Before you merge» — ci (`statusCheckRollup`),
  plan/policy/cost (o pipeline de IaC numa worktree temporária da cabeça do PR, `git fetch origin pull/N/head`, removida
  no fim), window, rollback (migrações), incidentes locais semelhantes, capacity/error budget/on-call «not connected»;
  cada uma com a fonte. `pr_review_submit`: o PR tem de ser o revisto (mesma cabeça); aprovar com uma verificação a
  falhar exige motivo (no Rust), que vai para o PR; auditado antes e com o resultado.
- **Incidentes locais** (migração 13: `incidents`, `incident_events`, `queue_events`; decisão §5 Q9): abrir (INC-n),
  evidência, verificações feitas e NÃO feitas (com porquê), mitigar, resolver (com resumo), «a causa principal estava
  certa?» (uma vez; precisão do Co-Dev). A confiança nunca passa de «low» sem uma fonte de métricas. O Co-Dev ordena
  causas (proposta) e escreve o rascunho do postmortem em `docs/postmortems/INC-n.md` (proposta no editor).
- GOTCHA: as leituras (fila, lista, um incidente, a revisão) não se bloqueiam umas às outras — abrir um incidente
  enquanto a lista carrega era ignorado; só as acções que mudam algo vão uma de cada vez.
- Testes: `cargo test -p tutor-platform queue review`, `cargo test -p tutor-board incidents`, `tests/platform.test.ts` e
  o passo `platform` do auto-teste.

## Fonte de métricas (NOTAS-r23 ponto 3, `tutor_platform::metrics`)

O Prometheus do projecto, só lido (`GET /api/v1/…`). Desbloqueia o portão `slo` do deploy, as verificações `capacity` e
`error-budget` da revisão de PR e a confiança dos incidentes (decisões do dono, 2026-11-26):
- **Configuração no projecto:** `.dxtutor/metrics.json` (`prometheus.url` e `auth`: `none`, `keychain` — o token em
  `metrics:<url>`, posto pelo Ops com `metrics_token_set` —, ou `vault` — `addr`/`mount`/`path`/`field`, lido no backend por
  `vault::credential`; nenhum comando o devolve e entra na redacção) e `.dxtutor/slo.json` (por serviço: `objective` em
  percentagem, `window`, `errors` e `total` em PromQL com `$window`, `deployments`).
- **Orçamento:** `1 − taxa_de_erro ÷ (1 − objectivo)` na janela; a queima é a taxa da última hora sobre a permitida. Sem
  pedidos, nenhum número (`remaining: null`, «no requests»). Capacidade = pedidos ÷ alocável do kube-state-metrics
  (`capacity.maxPercent`, 85 por omissão); sem essas séries diz que não o encontra.
- **Deploy:** orçamento gasto → produção `failed`, mas DISPENSÁVEL com motivo (`FAILED_WAIVABLE`, a única falha que se
  dispensa); staging → `warning` (estado novo: amarelo, nunca bloqueia). Consulta falhada ou sem pedidos → «not connected».
- **Incidentes:** «Check metrics» (`incident_metrics_check`) regista na cronologia, como verificação feita, a taxa de erro
  de cada SLO na hora antes da abertura e desde 15 min antes dela; com o Prometheus a responder a confiança deixa de estar
  presa em «low».
- GOTCHA-A8: o código da subárvore de uma feature não pode dizer `window` (nem em texto): o orçamento sai como `period`.
- Testes: `cargo test -p tutor-platform metrics` (um Prometheus real quando está no PATH: as consultas inválidas à própria
  API são os erros), `deploy::tests::the_slo_gate_and_its_waiver`, `review::…capacity_and_error_budget_from_metrics`,
  `tests/ops.test.ts`, `tests/platform.test.ts` e o passo `metrics` do auto-teste (Prometheus e Vault dev do runner).

## Fonte de logs (NOTAS-r23 ponto 3(b), `tutor_platform::logs`)

O Loki do projecto, só lido (`GET /loki/api/v1/…`), para a cronologia de um incidente e para o Ops:
- **Configuração:** o campo `loki` do MESMO `.dxtutor/metrics.json` (URL + `auth` `none`/`keychain`/`vault`, o cliente e
  o token da fonte de métricas; a conta do keychain é o URL, por isso o `metrics_token_set` serve os dois).
- **Que streams são de um serviço di-lo o projecto:** no `.dxtutor/slo.json`, ao lado do SLO, `logs` (selector LogQL,
  p.ex. `{app="web"}`; o `load_slos` recusa um que não comece por `{`) e, opcional, `logErrors` (o filtro de linha de um
  erro). **Nada é adivinhado:** um serviço sem selector é reportado como não verificado, com o porquê; sem `logErrors`
  conta-se TODA a linha e a frase di-lo.
- **Incidente:** `incident_logs_check` põe na cronologia, como verificações feitas, quantas linhas cada serviço registou
  na hora antes da abertura e desde 15 min antes dela, as últimas 3 linhas e quais os serviços sem selector.
- **Segredos:** cada linha de log passa pela redacção (`tutor_protect`) e é cortada aos 200 caracteres, numa linha só —
  um log é o sítio mais provável para um segredo aparecer. O token nunca chega à UI.
- **UI:** a fonte `logs` nas Fontes de dados (o `obs` passou a ser só «Métricas») e a secção «Loki» do Ops
  (`features/ops`: `domain/logs.ts`, `logs_status`), com «Check logs» no painel do incidente.
- GOTCHA-A8: o código da subárvore da feature não pode dizer `window` — a janela de contagem é «a última hora»/`period`.
- **GOTCHA-buildinfo (medido no Loki 3.7.11, 2026-12-02):** ao contrário do Prometheus (3.16.0: `{"status":"success",
  "data":{…}}`), o Loki responde ao `/loki/api/v1/status/buildinfo` com o objecto NU — sem o envelope `{status, data}`
  que a API de consultas dele usa. Lê-se pelo `Api::get_body` (o corpo como vem) e aceitam-se as duas formas (um gateway
  à frente pode embrulhar); lido pelo `Api::get`, QUALQUER Loki a sério aparecia como «não ligado». O Loki falso dos
  testes dizia o envelope — foi essa suposição que o servidor real desmentiu.
- Testes: `cargo test -p tutor-platform logs::` (Loki falso: as consultas enviadas, a ordem das linhas, o segredo que
  não sai, o selector recusado, o Loki que não responde), `tests/ops.test.ts`, `tests/platform.test.ts` e o passo `logs`
  do auto-teste (com `DXTUTOR_SELFTEST_LOKI` lê a sério — provado a 2026-12-02 contra o Loki 3.7.11: versão, 148
  linhas da última hora e a cronologia do incidente; sem ele prova que um endereço que não serve `/loki/api/v1` nunca
  é dado como ligado).

## Novo projecto: os templates do Delonix (`crates/tutor-scaffold`, `ui-app/src/features/newproject/`)

O mesmo princípio do `delonix init -t`, com os mesmos templates: **13** (Rust, Go, Node.js, FastAPI, Django, NestJS,
Next.js, Laravel, nginx, Apache httpd, HAProxy, Odoo, WordPress), cada um um projecto completo (código, testes,
Dockerfile, compose, CI, ADRs, runbooks, dotfiles).
- **Fonte:** `templates/projects/` é uma CÓPIA de `bins/delonix/templates` do Delonix, feita por
  `scripts/sync-delonix-templates.sh` (lê o `origin/develop` do checkout do Delonix com `git archive`; o commit fica em
  `templates/projects/SOURCE`). Não se editam aqui: muda-se no Delonix e corre-se o script.
- **Regras no Rust** (`tutor-scaffold`, as do `scaffold.rs` do Delonix): nome = etiqueta DNS; versão simples dentro do
  `versions=` do `template.meta`; tokens `__NAME__`/`__MODULE__`/`__PORT__`/`__TLS_PORT__`/`__TEMPLATE_VERSION__`/
  `__DISTROLESS_REGISTRY__` nos conteúdos e nos caminhos; `.env.tmpl` → `.env` 0600 com `__SECRET_<NOME>__` aleatório
  (o mesmo nome, o mesmo valor) e `{random32}`; pasta nova ou vazia; lockfile pelo gestor de pacotes se existir;
  `git init` em `main` e commit `chore: scaffold`. O `build.rs` embute os ficheiros (com o bit de execução). Um template
  novo vindo do Delonix precisa de uma linha no `CATALOG` (o teste `every_template_has_a_catalog_row…` reprova-o).
- **Comandos** (`commands/scaffold.rs`): `project_templates`, `project_new_plan` (o que vai acontecer; não escreve) e
  `project_new` (cria, auditado no projecto novo antes e com o resultado).
- **Fases e dependências (2026-12-02):** `project_new` instala as dependências com o comando do backend
  (`tutor_scaffold::install_command`: `cargo fetch`, `go mod download`, `uv sync`, `pnpm install`, `composer install …`;
  escreve o lockfile, que entra no primeiro commit), mostrado no diálogo de aprovação; com `install: false` só gera o
  lockfile, como antes. Cada fase (`files`, `secrets`, `install`, `git`; a UI junta `open`) vai por `scaffold://progress`
  e a saída da instalação por `scaffold://output`; corre no seu grupo de processos (o `killpg` aos 15 min leva os filhos,
  que seguravam os pipes). Passo `newproject` do auto-teste (o último: abre o projecto novo como workspace). O certificado local (`tls/`) dos templates
  com HTTPS não é gerado: o resumo diz como.
- **UI** (`features/newproject`, governada por A7/A8): um modal como o do Learning Track (Linguagens, Frameworks,
  Servidores web, Aplicações), o formulário (nome, pasta, versão), o diálogo de aprovação partilhado e a pasta aberta
  logo como workspace. Entradas: Boas-vindas › Começar › «Novo projecto…», File › New Project…, paleta «File: New Project…».
- Testes: `cargo test -p tutor-scaffold` (nenhum token sobra em nenhum template, segredos, modos, git), `cargo test -p
  dxtutor-ide scaffold`, `tests/newproject.test.ts`.

## A sandbox do sistema para o que o Co-Dev corre (H1, `tutor_agent::os_sandbox`)

O `bash`, o `run_tests`/`lint` e os hooks do projecto correm dentro do bubblewrap (Linux), montado pelo
`codev_agent::session_sandbox` para a pasta em que a sessão trabalha (a worktree, na fase 3 do Multi Co-Dev):
- todo o disco só de leitura; graváveis: a pasta do projecto, uma `/tmp` privada, as pastas git de uma worktree e as
  caches das toolchains (`~/.cache`, `~/.cargo/registry`, `~/go/pkg`, `~/.npm`…). Dentro do projecto, `.git/hooks`,
  `.git/config` e `.dxtutor/` ficam só de leitura (`.dxtutor/memory/` é do agente);
- a `/tmp` é um `tmpfs` da sandbox: para a política (`permissions::assess_sandboxed`), um ficheiro de rascunho lá
  (`mkdir -p /tmp/x`, `> /tmp/out`) não é «fora do projecto» — menos a pasta do proxy (`/tmp/.dxtutor-net`); sem
  sandbox, ou com `unsandboxed: true`, a `/tmp` é da pessoa e pergunta como antes;
- credenciais escondidas (`~/.ssh`, `~/.aws`, `~/.kube`, `~/.config/gh`, o `keys.json` do IDE, o `XDG_RUNTIME_DIR` com o
  bus do keychain, `.netrc`, `.git-credentials`, `.npmrc`…) e variáveis com cara de credencial removidas do ambiente;
- **rede desligada** (`--unshare-net`, só loopback) e PID próprio, morto com o IDE.
- **`.dxtutor/sandbox.json`** (`{enabled, network: "off"|"on", writable: []}`): apertar vale sempre; afrouxar (rede ligada,
  desligar, pasta fora do projecto) só depois de o humano confiar no ficheiro (`/comandos`, tipo `sandbox`, como hooks e MCP).
- **Sair da sandbox** para um comando: `bash` com `unsandboxed: true` (conjunto 12) — a política pede SEMPRE ao humano
  (todos os modos, sem «permitir sempre»; em Auto sem humano é recusado). Uma falha que cheira a sandbox (rede, disco só de
  leitura) volta ao modelo com a pista (`os_sandbox::hint`).
- Sem bubblewrap (macOS, Windows, kernel sem user namespaces) os comandos correm como antes e a sessão DIZ que não há
  sandbox.
- **H1b — lista de domínios** (`tutor_agent::net_proxy`): `"network": "allowlist"` + `"allowDomains": ["pypi.org",
  "*.crates.io"]` (confiado). A sessão corre FORA da sandbox um proxy HTTP/CONNECT num socket Unix (só esses domínios,
  portas 80/443; regista o que recusa); a pasta do socket é montada em `/tmp/.dxtutor-net` e o próprio binário do IDE,
  em modo ponte (`DXTUTOR_NET_BRIDGE`, `net_proxy::bridge_main` no `main`), escuta `127.0.0.1:3128` lá dentro antes de
  correr o comando, que recebe `HTTP(S)_PROXY`. O resto continua sem rede. O `bash` diz ao modelo os domínios recusados.
- **Servidores MCP** correm também na sandbox (`mcp::connect_all_in`), com a mesma rede do projecto.
- Testes: `cargo test -p tutor-agent os_sandbox net_proxy mcp::` (os testes reais — escrita, segredos, rede, a lista
  de domínios pelo proxy e um servidor MCP — correm com o bwrap desta máquina e saltam sem ele),
  `a_command_outside_the_sandbox_is_always_the_humans`, `tests/codev.agent-chat.test.ts` (H1).

## Workspace com projectos (H2, `tutor_agent::workspace`, `app/workspace-projects.ts`)

O workspace é a pasta aberta; os projectos são as pastas com manifesto (`Cargo.toml`, `package.json`, `go.mod`,
`pyproject.toml`, `pom.xml`, `*.csproj`, `*.tf`…) até DOIS níveis (`apps/*`, `crates/*`, `services/*`; fixtures e
pastas de build saltam), ou o que o `.dxtutor/workspace.json` diz (`projects: [{path, name?, test?, lint?}]`,
`exclude: []`, `detect: false`). Cada projecto traz os seus comandos de teste e lint. Uma pasta vazia é um projecto.
- **Projecto actual** (`app/workspace-projects.ts`, comando `workspace_projects`): carregado ao abrir a pasta,
  lembrado por pasta; com mais de um, o `#st-project` na barra de estado mostra-o e um clique escolhe outro.
- **Project por projecto:** a raiz do store passa a ser a pasta do projecto actual (o da raiz é o mesmo de antes —
  nenhum dado muda de sítio); escolher outro recarrega o quadro. O `/project` cria-o no projecto actual a partir do
  rascunho do workspace (`project_create_from_backlog` com `draft_root`, que tem de conter a pasta do projecto).
- **Co-Dev com fronteiras:** uma conversa nova abre no projecto actual (`StartSpec.project`, gravado no
  `SessionMeta.project`): `run_tests`/`lint` são os do projecto, corridos na pasta dele (`cd '<p>' && …`); as
  instruções do projecto (AGENTS.md/CLAUDE.md da pasta) juntam-se às da raiz; o system prompt lista os projectos do
  workspace (só com mais de um, no máximo 15); um pedido do chat só muda ficheiros do projecto sem perguntar (âmbito
  `<p>/**`; fora dele a política pergunta sempre — RF-G03). Uma issue usa o âmbito dela.
- **Duas raízes por sessão:** os caminhos (âmbito, change sets, reservas, git, papéis, regras) são do workspace
  (`Session.project_root`); a base do Project e o registo de auditoria são os do projecto (`Session.board_root`,
  `codev_agent::board_root`). O prompt da issue, o plano da sprint, a verificação de âmbito e as worktrees recebem as duas;
  a issue diz o seu projecto (`IssueRun.project`) e a mesma chave noutro projecto é outra issue (o ramo de uma nunca serve
  a outra). O painel «Rever e integrar», a autonomia e os pull requests recebem as duas no `Place {root, board}`
  (`src-tauri/src/place.rs`; os comandos levam `project`, a pasta relativa, e os eventos também): git, regras do
  arquitecto, secret scan e a evidência do revisor são do repositório inteiro; Project, auditoria, delegações e PR são do
  projecto; as verificações obrigatórias correm na pasta do projecto dentro da worktree do candidato, e a ref e a
  worktree do candidato e a worktree do Co-Dev (fase 3) chamam-se `Place::git_name` (a chave, com um hash do projecto
  quando não é o do topo do repositório; uma worktree antiga só com a chave continua a ser do seu projecto —
  `codev_worktree::worktree_name`; dois ramos derivados iguais distinguem-se pela pasta). Delegar, aprovar funcionalmente,
  Ready e Done pedem o sim de cada `team.json` que defina pessoas (`roles::each_team`/`require_on_issue`: o do projecto
  nunca afrouxa o do workspace; o `project_apply` recebe a pasta aberta em `workspace`). **A issue é a mesma seja qual for
  a pasta aberta** (o workspace ou o projecto sozinho): o nome, o candidato (`Place::git_dir`, o topo do repositório), as
  equipas, as regras do arquitecto (as de CADA pasta, do topo até ao projecto — `place::governing`), a máscara dos `.env` e as
  reservas de ficheiros (`codev_agent::claim_scope`) vêm do repositório, nunca da pasta aberta. As regras e
  ADRs do projecto são protegidas como as do workspace (`roles::approvers_in`, a sandbox), e os `.env` dessas pastas entram
  no filtro de segredos (`Place::learn`). Quem guarda uma worktree (sessão aberta em qualquer pasta dela, trabalho por
  commitar em qualquer sítio dela) também não depende da pasta aberta. Fora de um repositório git manda a pasta aberta; um
  repositório dentro de outro (submódulo, mesmo declarado no `.dxtutor/workspace.json`) aberto sozinho é OUTRO repositório:
  nome, candidato, equipas, regras e reservas são os dele. Uma pasta só conta como repositório se o git a aceitar
  (`place::is_repo`). Na UI a issue é uma referência
  (`integration/domain/issue-ref.ts`: `DX-1` ou `DX-1@apps/web`, lida como «DX-1 (apps/web)»);
  na faixa, `key` é o nome da worktree e `issue` a chave.
  O registo exportado e as evidências da raiz juntam os dos projectos do workspace (`board::workspace_roots`:
  nunca os de outro repositório que esteja dentro, salvo declarado) e cada linha diz o seu (`AuditEntry.project`); o Source Control junta
  da mesma forma os change sets (`DX-1 (apps/web)`).
- Testes: `cargo test -p tutor-agent workspace::`, `cargo test -p dxtutor-ide a_session_in_a_project`,
  `tests/workspace-projects.test.ts` (inclui o adaptador do Co-Dev a mandar `backlog` e `project` ao backend),
  `cargo test -p dxtutor-ide place:: codev_review codev_autonomy roles::` e `tests/integration.ipc.test.ts`.

## Ler a web (H5a, `tutor_agent::tools::web`, conjunto 15)

`web_fetch` (`url`, `offset`) lê uma página do próprio IDE (não da sandbox dos comandos) e devolve texto: o HTML sem
scripts nem estilos, com títulos, listas, ligações e código; 20 000 caracteres por chamada; só tipos de texto. Quem
pode ser lido decide-o a política (`Policy::web_verdict`), antes do modo plano e sem pedido do humano (é investigação):
- um domínio da lista CONFIADA do projecto (`.dxtutor/sandbox.json`, `network: "allowlist"` + `allowDomains`, a mesma
  da H1b; passa pelo `session_sandbox` para `Policy.web_domains`) ou de uma regra `web_fetch:<domínio>` (ou `web_fetch`
  sozinho) lê-se logo; outro pergunta, com «permitir sempre» para esse domínio; `web_fetch:<domínio>` em `deny` recusa;
- esta máquina e a rede interna (`localhost`, privados, link-local — o serviço de metadados de uma cloud —, `.local`,
  `.internal`, um nome sem ponto) pergunta SEMPRE, como perigoso e sem «sempre».
Na ferramenta, o que a política não vê: um URL com um segredo que a redacção conhece é recusado; um nome público que
resolve para um endereço interno é recusado e a ligação só vai aos endereços verificados (o `resolver` do ureq); um
redireccionamento não é seguido (o URL novo é outra chamada, decidida de novo); credenciais no URL nunca. Não é «só
leitura» para o loop, para que os sub-agentes (só ferramentas de leitura e sem política) nunca cheguem à rede. Testes:
`cargo test -p tutor-agent tools::web permissions::`.

### Pesquisar na web (H7, a ferramenta do servidor da Anthropic)

A pessoa liga-a no «+» do compositor («Pesquisa na web», `dx2.webSearch`, desligada por omissão) e vale para as
conversas NOVAS: o `StartSpec.web_search` só conta com o fornecedor `claude` (a chave da pessoa; nunca pelo gateway da
organização) e fica gravado na sessão (âmbito `web_search`, `SessionMeta::has_web_search` — nunca o `has_scope`, que dá
todos os âmbitos às sessões de antes do conjunto 9); uma retoma mantém-no (faz parte do prefixo do pedido). Nenhuma
versão nova do conjunto de ferramentas: as ferramentas do cliente não mudam.
- **O pedido** leva, depois das ferramentas do cliente, `{"type": "web_search_20250305", "name": "web_search",
  "max_uses": 5}` (`anthropic::WEB_SEARCH_TOOL`, `codev_agent::WEB_SEARCHES_PER_REQUEST`). A variante BÁSICA de
  propósito: as de filtragem dinâmica (`_20260209` e seguintes) correm num contentor de execução de código cujo id teria de
  passar pelos `pause_turn` e pelos turnos; esta não precisa de nada além do pedido. Sem beta.
- **O servidor corre a pesquisa**: os blocos `server_tool_use`/`web_search_tool_result` ficam no histórico TAL COMO
  VIERAM (o acumulador do SSE guarda os tipos que não conhece) e um `pause_turn` retoma como sempre. A UI vê cada
  pesquisa como uma ferramenta (`agent::web_search_events`: `tool_start` com a `query`, `tool_result` com «N resultados» e
  «título — endereço», ou o `error_code`); nada corre no IDE.
- **A redacção e os marcadores de dados pessoais não tocam** nos resultados nem nas citações deles
  (`redact::server_web_block`: `web_search_tool_result`, `web_search_result_location`): vêm do servidor, voltam a ele, e
  mudar um `encrypted_content`/`encrypted_index` estraga a conversa. O que o modelo escreve na pesquisa já vai com os
  marcadores (o e-mail real nunca chega ao motor de pesquisa).
- **Custo:** `usage.server_tool_use.web_search_requests` → `Usage.web_search_requests`, US$ 0,01 cada por cima dos
  tokens (`cost::WEB_SEARCH_USD`, `pricing.ts::WEB_SEARCH_USD`); o medidor das corridas sem janela conta-as.
- Testes: `cargo test -p tutor-agent web_search a_web_search`, `cargo test -p tutor-protect web_search`,
  `cargo test -p dxtutor-ide --lib web_search_is_the_persons`, `tests/codev.composer.test.ts` (H7),
  `tests/workspace-projects.test.ts`, `tests/codev.agent-chat.test.ts`.
- **Contra a API real** (`tests/anthropic_real.rs`, ignorado; gasta crédito, só a pedido): `DXTUTOR_REAL_ANTHROPIC=1
  cargo test -p tutor-agent --test anthropic_real -- --ignored --nocapture --test-threads=1` — a chave vem do
  `ANTHROPIC_API_KEY` ou do keychain (`llm:claude`). O loop verdadeiro com o provedor verdadeiro: a pesquisa web, uma
  ferramenta diferida encontrada, carregada e chamada, e o limiar de 800k aceite. Medido a 2026-12-15 com o
  `claude-opus-5-5`: os três passam, ~US$ 0,09 (a pesquisa ~US$ 0,08). Que o servidor compacta MESMO aos 800k não se
  prova aqui (seria uma conversa de 800k tokens).

## Compactação para todos os fornecedores (H5b, `tutor_agent::agent`, `/compact`)

O Claude compacta no servidor (beta `compact-2026-01-12`); os outros (Codex, Gemini, Ollama) compactam no CLIENTE:
quando o último pedido passou de `AgentConfig.client_compaction_at` tokens (`codev_agent::client_compaction_at`: Ollama
80k, os outros 150k; Claude `None`), antes do pedido seguinte o próprio modelo resume o início da conversa (um pedido
sem stream para a UI) e o aviso «contexto compactado» aparece. O histórico continua só a crescer: o resumo vai no bloco
`dxtutor_compaction` (`{summary, keep_from}`), o primeiro da resposta que respondeu ao pedido compactado, e cada pedido
seguinte envia o resumo como mensagem da pessoa e o histórico a partir de `keep_from` (`request_view`); o bloco nunca
chega a um fornecedor. O corte (`compaction_cut`) mantém a última mensagem da pessoa, ou a última chamada com os seus
resultados (um resultado segue a sua chamada); um resumo novo é feito sobre a vista do anterior (cumulativo). O
`/compact` (comando do IDE, tratado no `send`, nunca expandido) resume tudo já; no Claude diz que o servidor o faz.
Testes: `cargo test -p tutor-agent --test agent_loop` (`…compacted_on_the_client…`, `compact_now_…`).
- **Contexto longo (H7):** no «+» do compositor, só com o Claude num modelo de 1M (`codev_agent::million_context`:
  Fable/Mythos, Haiku ≥ 5, Opus/Sonnet ≥ 4.6; a UI repete a regra em `run-state.ts::millionContext`, que também dá o
  `contextWindow`), «Contexto longo (1M)» (LS `dx2.longContext`) faz as conversas NOVAS compactarem perto dos 800k tokens
  (`LONG_CONTEXT_COMPACT_AT`, o `trigger` `input_tokens` do `compact_20260112`; mínimo 50k) em vez dos 150k do servidor.
  É da pessoa (cada pedido custa mais) e grava-se com a sessão (âmbito `long_context`): uma retoma mantém-no; um
  modelo de 200K nunca o recebe (recusaria o pedido antes). Testes: `cargo test -p tutor-agent
  a_long_context_session`, `cargo test -p dxtutor-ide --lib long_context million`, `tests/codev.composer.test.ts`,
  `tests/codev.harness.test.ts`.

## Imagens na conversa (H5c, `tutor_agent::types::Image`, conjunto 16)

Uma imagem (PNG, JPEG, GIF, WebP — o tipo lê-se dos bytes, `Image::sniff`) entra MEDIDA (≤ 3,75 MB: `MAX_IMAGE_BYTES`;
sem redimensionar) e o histórico nunca a muda depois. Chega por dois caminhos:
- **O `read`** (conjunto 16, a descrição di-lo; o 15 continua a dizer «binário») devolve-a dentro do `tool_result` da
  chamada (`ToolOutput.images` → `ToolResult.images` → conteúdo em blocos: o texto e cada `image` base64).
- **O compositor**: colar uma captura ou anexar um ficheiro de imagem dá um chip; as imagens seguem À PARTE do texto
  (`host.send(q, images)` → `handlePrompt` → `codevEngine.chat` → `agentChat.send` → `gateway.send(…, images)` →
  `codev_agent_send` com `images`), no máximo 8 por mensagem; o backend volta a verificar cada uma (`images_in`). Com o
  Co-Dev a trabalhar esperam (a fila só guarda texto); um `/comando` não as leva; sem o agente v2 a mensagem segue sem
  elas e um aviso di-lo. Textos em `ui/image-messages.ts`.
- **Fornecedores:** o Claude recebe os blocos tal como estão; no Chat Completions (Codex, Gemini) uma mensagem `tool` só
  leva texto, por isso as imagens dos resultados seguem numa mensagem `user` logo a seguir (`image_url` com data URL); o
  Ollama nativo recebe-as em `images` (fora da estimativa do `num_ctx`).
- **A redacção nunca toca nos bytes de uma imagem** (`mask_json_count` salta o `data` de uma fonte base64, os data URLs
  e o `images` do Ollama): mudá-los estragava a imagem. O que uma captura MOSTRA não é redigido.
Testes: `cargo test -p tutor-agent types:: openai:: --test flow`, `cargo test -p tutor-protect redact`,
`tests/codev.composer.test.ts`, `tests/codev.agent-chat.test.ts`.

## Hooks completos (H5d, `tutor_agent::hooks`, `.dxtutor/hooks.json`, só com confiança)

- **`pre_tool` corre ANTES de o humano ser perguntado** (antes corria depois da aprovação), para cada chamada válida.
  Exit 2 ou `{"decision":"deny"}` no stdout bloqueia (o humano nem é perguntado; uma escrita em hunks é rejeitada);
  `{"decision":"ask","reason"}` obriga a perguntar, em qualquer modo; `{"decision":"allow"}` dispensa uma pergunta
  vulgar. O conselho segue no `PendingCall.hook` (`HookAdvice`) e o `Policy::decide` aplica-o DEPOIS das regras:
  nunca dispensa uma pergunta perigosa nem desfaz uma recusa (deny, modo plano, sem pedido, issue terminada).
- **`session_start`** (`{event, source: "new"|"resume"}`): o stdout entra como nota do operador no primeiro pedido
  (`Session.notes`); falhas são avisos de arranque.
- **`prompt_submit`** (`{event, prompt}`): exit 2 recusa o pedido antes de tudo (nem a issue começa, nem o modelo é
  chamado: um aviso e o fim do turno); com exit 0, o stdout segue como nota do operador logo a seguir ao pedido. O
  `/compact` não passa por ele.
- **H7, os eventos que faltavam (paridade com o Claude Desktop):** `subagent_stop` (`match` sobre o papel do `task`;
  exit 2 junta o stderr ao relatório que o modelo recebe), `pre_compact` (`trigger` `auto`/`manual`; o stdout junta-se às
  instruções do resumo do cliente — o que tem de sobreviver —, exit 2 recusa o `/compact` e adia a automática: o pedido
  segue sem ela), `notification` (o Co-Dev espera pela pessoa: blocos para rever, uma decisão, uma pergunta) e
  `session_end` (a conversa fecha). Estes dois não decidem nada e correm numa thread à parte (nunca atrasam a pergunta).
Testes: `cargo test -p tutor-agent hooks:: permissions:: --test agent_loop`, `cargo test -p dxtutor-ide
session_start_and_prompt_submit_hooks`.

## MCP por HTTP (H5e, `tutor_agent::mcp`)

Um servidor do `mcp.json` (do utilizador, ou do projecto com confiança) é local (`command`, stdio, dentro da sandbox)
ou remoto (`url` + `headers`, o transporte «Streamable HTTP»), nunca os dois (`load_config` recusa). Remoto: cada
mensagem é um `POST` (`Accept: application/json, text/event-stream`, `MCP-Protocol-Version`); a resposta vem em JSON
ou SSE (`sse_messages` lê até à resposta, um pedido do servidor pelo meio é recusado); a sessão segue no
`Mcp-Session-Id` e fecha-se com um `DELETE` quando o cliente sai. Só `https`, ou `http` para esta máquina
(`url_allowed`). `${env:NOME}` nos cabeçalhos lê-se do ambiente do IDE; uma variável em falta é erro, nunca um
cabeçalho vazio. A ligação é do IDE, fora da sandbox dos comandos. Sem OAuth por agora. Testes: `cargo test -p
tutor-agent mcp::` (um servidor HTTP falso: sessão, SSE, cabeçalhos, `DELETE`).

## O que é da pessoa, para todos os projectos (H7, `tutor_agent::context::user_dir`)

Como o `~/.claude` do Claude Code: a pasta da pessoa (`DXTUTOR_USER_DIR`, senão `~/.config/dxtutor`, a do
`trusted.json`) tem `AGENTS.md`/`CLAUDE.md` (instruções), `memory/*.md` (memória), `skills/<nome>/SKILL.md` e
`commands/<nome>.md`. As instruções e a memória entram num bloco do system prompt ANTES das do projecto («Instruções da
pessoa»; as do projecto prevalecem quando chocam, nenhuma sobre a segurança); as skills e os comandos ficam abaixo dos
do projecto e acima dos do IDE (o mesmo nome: projecto › pessoa › IDE; `Skill.user`/`Command.user`). São da pessoa: um
repositório não as escreve, por isso não passam pela confiança nem pela análise de integridade. Nenhuma versão nova do
conjunto (o prompt grava-se com a sessão). Os testes unitários do `tutor-agent` não vêem a pasta (`cfg!(test)`); os
outros usam as variantes `_with` (`system_prompt_with`, `all_skills_with`, `skills_index_with`, `all_commands_with`).
Testes: `cargo test -p tutor-agent the_persons_`.
- **Conjunto 24 (`TOOLSET_VERSION` 24):** o `task` ganha `agent` — um agente do projecto (`.dxtutor/agents/<nome>.md`)
  ou da pessoa (`<pasta da pessoa>/agents/`), com `description`, `tools` (só das de leitura: `read`, `glob`, `grep`,
  `git_status`, `git_diff`; sem a chave, todas) e o corpo como prompt; o índice vai no system prompt («Agentes»). Um
  agente do projecto passa pela análise de integridade como uma skill (`agent:<nome>`, retido com um achado alto até
  a pessoa confiar). A ferramenta `memory` (`tutor_agent::tools::memory`, no fim do conjunto) lê (`list`, `read`) e
  muda (`save`, `delete`) a memória da PESSOA (`memory/<nome>.md`, ≤ 4 KB, ≤ 40): gravar e apagar perguntam sempre
  (todos os modos, sem «permitir sempre», como a `ide`), e um texto com um segredo ou um achado alto da integridade é
  recusado — um repositório não planta uma ordem duradoura pelo modelo. A memória do projecto continua a ser um
  ficheiro (`write`, pelo editor). Testes: `cargo test -p tutor-agent memory:: agents_are toolset_24
  saving_the_persons`, `tests/codev.harness.test.ts`.

## Sub-agentes que escrevem (H5f, `tutor_agent::tools::subwork`, conjunto 17)

O `task` ganha o papel `implementer`: o sub-agente trabalha numa worktree git temporária feita de uma FOTOGRAFIA do
projecto como está (HEAD + mudanças por commitar + ficheiros novos que o git não ignora, com um índice privado: o
índice e o stash do humano não mudam), só com `read`/`glob`/`grep`/`edit`/`write`/`git_status`/`git_diff` — nada corre
comandos sem um humano. No fim, o que mudou volta como patch (`git diff --binary` contra a fotografia), guardado em
`<git dir>/dxtutor/patches/task-<ms>.patch` (o `.git` lê-se de dentro da sandbox), e a worktree sai. O projecto NÃO
muda: o Co-Dev aplica o patch com `git apply` (pede aprovação) ou refaz com `edit`. Os outros papéis continuam só de
leitura. Testes: `cargo test -p tutor-agent subwork --test flow`.

## O Co-Dev sem janela (H6a, `src-tauri/src/headless.rs`)

`dxtutor-ide agent -p "<pedido>"` (ou o pedido no stdin) corre o Co-Dev sem abrir a janela — para scripts e CI — com o
MESMO harness (`codev_agent::start`/`send`: ferramentas, política e regras do projecto, sandbox, hooks e MCP confiados, a
base do Project e a auditoria do IDE, as sessões gravadas — `--resume <id>` continua uma, e o IDE abre-a). O `main.rs`
decide antes do `run()`. Ninguém está ao teclado: um plano aprovado segue; o resto que a política pergunte é recusado com
o motivo (o turno continua sem isso) e uma `ask_human` é respondida uma vez com «decide tu». Modo `auto` por omissão (uma
pergunta perigosa continua a perguntar — e é recusada). `--cwd`, `--provider`, `--model`, `--effort`, `--mode`,
`--output text|json|stream-json` (`stream-json`: cada `AgentEvent` numa linha e no fim `{type: "result"}`). Saída: 0
terminou; 1 não correu (sem chave, sem pasta, erro do fornecedor); 2 uso; 3 parou antes (limite, recusa, cancelado).
Chaves e base como a app: `DXTUTOR_CONFIG_DIR`/`DXTUTOR_DATA_DIR` ou as pastas XDG de `ao.ngolacloud.dxtutor-ide`.
Os comandos de teste e lint são os do projecto da raiz do workspace. `--plan` = só leitura (o modo plano, e aqui nem um
plano é aprovado).
- **Limites:** `--max-cost USD` e `--max-requests N` param a corrida (`cost_limit`/`request_limit`, código 3). O custo
  (`tutor_agent::cost::Meter`) conta os sub-agentes (o `task` dá o total do seu turno) e é sempre dito no stderr.
- **H6b — `dxtutor-ide agent review [--base REF] [--post N]` (`src-tauri/src/headless/review.rs`):** revê as mudanças do
  ramo desde a base (`base...HEAD`; por omissão `origin/HEAD`, `origin/develop`, `origin/main` ou `main`) e responde com
  `## Summary` / `## Findings` (`**high|medium|low** path:line — …`) / `## Verdict`; `--post N` comenta-a no PR N pelo `gh`.
  Um revisor ENXUTO, não uma sessão Co-Dev: só `read`/`glob`/`grep` (sem shell, MCP nem sub-agentes), as instruções do
  projecto, as regras do arquitecto já verificadas, o diff (60 KB, o código antes da documentação, sem lock files nem
  snapshots) e effort `low`. Por omissão US$ 0,50 e 12 pedidos: a 60% do custo, ou a 2 pedidos do limite, deixa de ler e
  responde com o que tem (o comentário diz «Incomplete»), em vez de falhar; o comentário diz sempre o que gastou. O
  workflow `.github/workflows/codev-review.yml` SÓ corre a pedido (a label `codev-review` no PR, que ele tira no fim, ou à
  mão), nunca num push; modelo, effort e limites são variáveis do repositório (`CODEV_REVIEW_*`). ACONSELHADORA (nunca
  bloqueia), só com o segredo `ANTHROPIC_API_KEY`.
- **H6c — agentes agendados (`src-tauri/src/schedule.rs`): `dxtutor-ide agent schedule add --name N --when
  hourly|daily@HH:MM|weekly@Mon@HH:MM --cwd DIR -p "…" [--write]` / `list` / `run <id>` / `remove <id>`.** O agendamento é
  da PESSOA (no `schedules.json` da config da app), nunca de um ficheiro do projecto — um repositório nunca põe um agente
  a correr sozinho. Instala-se como um timer do `systemd --user` (`dxtutor-agent-<id>.timer`, `Persistent=true`) que chama
  `agent schedule run <id>` deste binário; só as formas de `when` acima chegam ao `OnCalendar=` (`on_calendar`). Só de
  leitura por omissão (modo plano); `--write` = modo `auto`, com o que a política perguntar recusado. Cada execução fica
  em `<data>/schedules/<id>/<hora>.json`, vai para a auditoria como qualquer sessão, e um `notify-send` (se existir) diz
  como acabou. `DXTUTOR_SYSTEMCTL` aponta outro `systemctl` (os testes).
Testes: `cargo test -p dxtutor-ide headless schedule` e `--test headless_agent` (o binário real contra um Ollama falso:
escreve, recusa o `rm -rf`, responde, código 0; a revisão não muda nada e é comentada no PR por um `gh` falso; um agendamento
instala o timer num `systemctl` falso, corre só de leitura, guarda a execução, notifica e sai).

## MCP remoto com OAuth e descrições fixadas (`tutor_agent::mcp`, `src-tauri/src/codev_mcp.rs`)

O cliente MCP fala stdio (servidor local, na sandbox H1) e Streamable HTTP (`{"url": "https://…/mcp", "headers"?,
"oauth"?: {"clientId"?, "scopes"?}}`): POST com `Accept: application/json, text/event-stream`, resposta JSON ou SSE,
`Mcp-Session-Id` e `MCP-Protocol-Version` em cada pedido, DELETE ao fechar. As regras são do Rust, com testes:
- **URL** (`mcp::url_allowed`): `https`, ou `http` só para esta máquina (`localhost`, qualquer IP de loopback); nunca
  credenciais no URL (vão em `headers` com `${env:NOME}`). Um servidor remoto liga-se a partir do IDE, fora da sandbox
  dos comandos; o de um `.dxtutor/mcp.json` só conta com o ficheiro confiado (a regra de sempre).
- **OAuth** (`mcp::oauth`, a especificação de autorização do MCP 2025-06-18): um 401 com `WWW-Authenticate: Bearer
  resource_metadata=…` → RFC 9728 → RFC 8414 (com a descoberta OIDC como alternativa, nas duas posições do caminho) →
  RFC 7591 quando não há `clientId` (cliente público, um registo por entrada: a porta do redireccionamento muda) →
  código de autorização com PKCE S256, `state` verificado, `resource` (RFC 8707) e o browser a voltar a
  `http://127.0.0.1:<porta>/callback`. Cada endereço descoberto passa pelo `url_allowed`; um servidor de autorização
  que anuncia métodos PKCE sem S256, um `issuer` diferente ou metadados de recurso doutra origem são recusados. Os
  tokens (acesso e renovação, com o `token_endpoint`/`client_id` de que a renovação precisa) vão para o keychain
  (`tutor_protect::keychain`, conta `mcp:<url canónico>`), nunca para um ficheiro nem para a UI; renovam-se antes de
  expirar e num 401 (uma vez). Falhando, o servidor «precisa de entrar» (`mcp::NEEDS_SIGN_IN` no erro,
  `AuthState::NeedsSignIn`) e as ferramentas dele ficam de fora — o browser NUNCA abre a meio de um turno. Um servidor
  com o seu próprio `Authorization` nos `headers` não usa OAuth. Um erro só leva o `error`/`error_description` do
  servidor, nunca um token.
- **Entrar é do humano:** `codev_mcp_sign_in` (abre o browser pelo `open_browser` do Vault, espera 3 min),
  `codev_mcp_sign_out` — os dois no registo de auditoria (`record_ide_audit`, feature `mcp`) antes e com o resultado;
  sem auditoria não correm. Uma sessão em que o servidor estava ligado apanha o token novo no 401 seguinte (relê o
  keychain); um servidor que não ligou entra na próxima conversa.
- **Descrições fixadas** (`mcp::pins`, a defesa contra o «rug pull»): na primeira ligação de um servidor fixa-se o
  SHA-256 do nome, da descrição e do `inputSchema` (JSON canónico) de cada ferramenta; depois, uma ferramenta mudada
  ou nova NÃO chega ao modelo (`connect_all_with` com `pins`) e fica em `pending` com a definição nova; uma que
  desaparece sai. O servidor conhece-se pelo nome e por onde corre (URL ou linha de comando). O ficheiro é
  `~/.config/dxtutor/mcp-pins.json`, ao lado do `trusted.json` (`pins::beside`), nunca no projecto.
  `codev_mcp_approve_tool` só aprova a definição que o humano viu (o hash; se mudou outra vez, recusa) e é auditado.
  Vale para as sessões novas: uma retoma usa as definições gravadas e uma ferramenta retida fica sem ligação.
- **UI** (só desktop; nenhum golden mudou): o `ExtensionsStatus` traz `mcpDetails` (transporte, URL, estado da
  entrada, ferramentas à espera com a definição antiga e a nova); o separador «Co-Dev run» desenha uma linha só para
  os servidores remotos ou com ferramentas à espera (`ui/harness-view.ts::mcpRows`, catálogo `ui/mcp-messages.ts`),
  com «Sign in»/«Sign out» e «Review changes», que abre o diálogo de aprovação partilhado com o antes e o depois
  (`application/harness.ts::mcpApproval`); o `/comandos` diz quais precisam de atenção.
- Testes: `cargo test -p tutor-agent mcp::` (um servidor MCP HTTP falso e um servidor de autorização falso: 401 →
  descoberta → registo → PKCE verificado → renovação → «precisa de entrar»; uma descrição mudada retida até ser
  aprovada, em HTTP e em stdio; as regras do URL), `cargo test -p dxtutor-ide codev_mcp`, `tests/codev.harness.test.ts`
  e o caso MCP de `tests/codev.agent-chat.test.ts`.


### A elicitação MCP (H7, `tutor_agent::mcp::elicit`, `src-tauri/src/codev_elicit.rs`)

Um servidor MCP pode pedir à PESSOA alguns valores a meio de uma chamada (`elicitation/create` `{message,
requestedSchema}` → `{action: accept|decline|cancel, content?}`, especificação 2025-06-18).
- **Só com quem responda:** o cliente declara a capacidade `elicitation` no `initialize` só com um `Elicitor`
  (`McpClient::connect_full`, `ConnectOptions.elicitor`; a app desktop dá-o em `StartSpec.elicitor`). O agente sem
  janela e a medição não o têm: o pedido continua «não suportado».
- **As regras são do Rust** (`elicit::parse`/`validate`, puras): só um objecto plano de campos de texto (formatos
  `email`/`uri`/`date`/`date-time`, comprimentos), número/inteiro (mínimo/máximo), sim/não, escolha (`enum` com
  `enumNames`, ou `oneOf` de `{const, title}`) e lista de escolhas (`type: array` com `items.enum` ou `items.anyOf`,
  `minItems`/`maxItems` — a escolha múltipla da especificação 2025-11-25, que o `server-everything` de referência já
  pede; no formulário, caixas de marcar); ≤ 20 campos, mensagem ≤ 2000. Um esquema fora disto responde `-32602`. Uma resposta aceite tem de caber
  no formulário (tipos, obrigatórios, limites, escolhas, nenhum campo a mais); se não cabe nunca é enviada (`cancel`).
- **Transportes:** em stdio, no ciclo do pedido (o tempo da pessoa não conta para o limite da chamada); em HTTP, a
  pergunta chega no fluxo SSE da chamada e é respondida LOGO, num POST à parte com os cabeçalhos da ligação (o servidor
  espera pela resposta antes de acabar o fluxo); numa resposta JSON, depois dela.
- **Na app** (`codev_elicit`): o `elicitor` da sessão emite `codev-agent://elicit` `{session, request, server, message,
  fields}` e espera ≤ 10 min (nada = `cancel`); `codev_agent_elicit_reply(root, request, action, content)` (o comando
  392) valida a resposta outra vez — recusada, o motivo volta ao formulário, que fica aberto — e grava a decisão no
  registo de auditoria (`mcp`/`elicit.<acção>`: o servidor e os NOMES dos campos, nunca os valores). Cancelar ou fechar
  a sessão cancela os formulários dela. Na UI (`codev/domain/elicit.ts`, `application/elicit.ts`,
  `ui/elicit-view.ts`): o diálogo `#mcp-elicit`, um de cada vez, a mensagem do servidor como texto, «Enviar»,
  «Recusar», Esc = Cancelar, e a nota de que o que se envia vai só para esse servidor (nunca palavras-passe).
- Testes: `cargo test -p tutor-agent mcp::` (o módulo puro; um servidor stdio e um HTTP que perguntam a meio da
  chamada), `cargo test -p dxtutor-ide --lib codev_elicit`, `tests/codev.elicit.test.ts`. **Contra um servidor real**
  (o `@modelcontextprotocol/server-everything`, sem modelo nem crédito: prompts, recursos, `/mcp__…`, `@mcp:…`, `/mcp`,
  e as duas ferramentas que pedem elicitação, com todos os tipos de campo): `npm i @modelcontextprotocol/server-everything`
  numa pasta à parte e `DXTUTOR_REAL_MCP_EVERYTHING=<pasta>/node_modules/.bin/mcp-server-everything cargo test -p
  tutor-agent --test mcp_real -- --ignored --nocapture`.
### Prompts e recursos MCP (H7, `tutor_agent::mcp::catalog`)

Como no Claude Code, sem ferramentas novas para o modelo (o conjunto não muda): o `initialize` guarda as capacidades
(`McpClient.caps`) e um servidor só de prompts/recursos (sem `tools`) também liga; a sessão guarda os clientes por nome
(`ConnectOptions.clients` → `Session.mcp_clients`). Um **prompt** é um comando da pessoa: `/mcp__<servidor>__<prompt>
args` manda o texto do `prompts/get` (os argumentos pela ordem das palavras, o último fica com o resto; um obrigatório
em falta é dito e nada vai ao modelo). Um **recurso** é anexado pela pessoa: `@mcp:<servidor>:<uri>` na mensagem junta
o texto do `resources/read` num bloco `<mcp-resource>` marcado como dados (≤ 20 000 caracteres, ≤ 5 por mensagem; um
binário é nomeado, não mostrado). `/mcp` (tratado no anfitrião, como o `/compact`) lista os dois. Testes: `cargo test
-p tutor-agent mcp::catalog`, `cargo test -p dxtutor-ide --lib mcp_prompts_and_resources`.

### Ferramentas MCP carregadas a pedido (H7, a procura de ferramentas do servidor da Anthropic)

Uma sessão NOVA com o fornecedor `claude` que liga `DEFER_MCP_TOOLS_AT` (10) ou mais ferramentas MCP difere-as: todas as
definições continuam a ir em cada pedido, mas com `defer_loading: true`, e o pedido ganha, depois das ferramentas do
cliente, `{"type": "tool_search_tool_bm25_20251119", "name": "tool_search_tool_bm25"}` (`anthropic::TOOL_SEARCH_TOOL`;
GA, sem beta). O modelo procura em linguagem natural, o servidor carrega as que encontrou e a chamada a uma delas é um
`tool_use` como outro qualquer (corre no IDE, pela política de sempre). Regras:
- A decisão fica gravada (âmbito `deferred_tools`, `SessionMeta::has_deferred_tools` — nunca o `has_scope`); uma retoma
  mantém-na mesmo que o servidor anuncie agora menos ferramentas (o prefixo do pedido não muda). Menos de 10, outro
  fornecedor, ou uma sessão que não diferiu ao começar: tudo carregado, como antes. Nenhuma versão nova do conjunto.
- As ferramentas do próprio Co-Dev nunca são diferidas (são as mais usadas, e um pedido com tudo diferido é recusado); a
  ferramenta de procura só vai quando há alguma diferida.
- Os blocos `server_tool_use`/`tool_search_tool_result` ficam no histórico tal como vieram; nenhum `tool_result` responde
  a um `srvtoolu_…`. A UI vê cada procura como a ferramenta `tool_search` (`agent::server_tool_events`: a `query`, depois
  «N ferramentas: a, b» ou o `error_code`). A redacção e os marcadores de dados pessoais não tocam no resultado
  (`redact::server_tool_block`). A procura não é cobrada à parte; as definições carregadas contam como entrada.
- Testes: `cargo test -p tutor-agent deferred a_deferred_tool`, `cargo test -p tutor-protect tool_search`,
  `cargo test -p dxtutor-ide --lib many_mcp_tools` (um servidor MCP falso com 10 e com 9 ferramentas),
  `tests/codev.agent-chat.test.ts`; contra a API real, o `tests/anthropic_real.rs` (ver «Pesquisar na web»).

## Os plugins da pessoa (H7, `tutor_agent::plugins`, `src-tauri/src/codev_plugins.rs`)

Um plugin no formato do Claude Code (`.claude-plugin/plugin.json`, `skills/<s>/SKILL.md`, `commands/<c>.md`,
`agents/<a>.md`) instala-se na pasta da pessoa (`~/.config/dxtutor/plugins/<nome>`, `DXTUTOR_USER_DIR`) e serve todos os
projectos. O que traz tem o nome dele à frente (`/plugin:comando`, as skills e os agentes `plugin:nome`) e entra por
baixo do projecto e do que é da pessoa (`extensions::all_*_with`); os agentes só com ferramentas de leitura (os nomes do
Claude Code, `Read`/`Grep`, lêem-se sem maiúsculas). Hooks, MCP, `bin/` e o resto NUNCA carregam (o `contents.ignored`
di-lo). Regras, no Rust:
- **Instalar é a confiança:** `codev_plugin_fetch(root, source, path?, gitRef?)` clona (`https://` ou `dono/repo`, sem
  credenciais; `git clone --depth 1 --no-recurse-submodules [--branch <ref>]`; um ref nunca é uma opção) para `app_local_data_dir/plugin-staging` e devolve o
  manifesto, o conteúdo e o relatório de integridade dos ficheiros que CARREGAM (`integrity::plugin_report`, as regras
  da S1; uma ligação ou um ficheiro por ler é alto) — ou, num marketplace (`.claude-plugin/marketplace.json`), a lista
  com as origens do Claude Code (`codev_plugins::offer_of`): uma pasta do próprio repositório, `url`, `github` (`repo`)
  e `git-subdir` (`url` + `path` + `ref`); um `sha` fixado não se cumpre (instala-se o que se reviu), um `command` ou uma
  pasta fora do repositório não se buscam (`supported: false`). Medido com o `anthropics/claude-plugins-official`: as
  200 entradas lêem-se e os plugins locais carregam; a S1 dá «alto» a 6 deles por frases que parecem injecção
  (`<system>` num caminho, «you are now attempting») — instalá-los pede motivo, como deve
  (`DXTUTOR_REAL_MARKETPLACE=<pasta> cargo test -p dxtutor-ide --lib real_marketplace -- --ignored --nocapture`). `codev_plugin_install(root, staging, fingerprint, reason?)` só instala os ficheiros
  revistos (a cópia sem ligações tem de dar a mesma impressão), um alto pede motivo, e grava a impressão em
  `~/.config/dxtutor/plugins.json`. Um plugin cujos ficheiros mudaram depois deixa de carregar (`plugins::active`) até
  ser instalado outra vez. `codev_plugin_remove`. Buscar, instalar e remover vão ao registo de auditoria antes e com o
  resultado (`plugins`/`plugin.*`); sem auditoria nada corre.
- **UI** (só desktop): a secção «Plugins» do separador «Co-Dev run» (`ui/harness-view.ts::pluginsSection`, catálogo
  `ui/plugin-messages.ts`), o diálogo de aprovação partilhado com o que carrega, o que fica de fora e os achados
  (`application/harness.ts::pluginApproval`).
- Testes: `cargo test -p tutor-agent plugins::`, `cargo test -p dxtutor-ide --lib codev_plugins`,
  `tests/codev.plugins.test.ts`. **Na app real** (rede, sem modelo): o passo `plugins` do auto-teste, com
  `DXTUTOR_SELFTEST_PLUGINS=1` (o marketplace oficial) e `DXTUTOR_USER_DIR=<pasta temporária>` (sem ela salta: nunca
  instala na pasta da pessoa) — busca o marketplace, o primeiro plugin local com uma skill e sem achados altos, instala-o
  com a impressão revista, vê a skill `plugin:nome` no Co-Dev e remove-o (medido a 2026-12-14: 200 ofertas, o
  `champion-kit`).

## A ferramenta `ide` e as skills do IDE (H3/H4, `src-tauri/src/ide_tool.rs`, `ide_tool/ops.rs`, `tutor_agent::extensions`)

Decisão D4: o Co-Dev chega ao que o IDE sabe por UMA ferramenta, `ide`, com `action` e `args`, decidida no Rust. Uma
ferramenta por acção custaria dezenas de definições em cada pedido e mudaria o prefixo sempre que uma acção nascesse.
- **Conjunto 13 (H3), só leituras:** `workspace.projects`, `project.board`, `project.issue` (o Project nunca é criado
  por uma leitura), `git.refs`, `git.log`, `gh.prs`, `gh.runs`, `deps.report`, `codebase.map`, `arch.conformance`,
  `slo.status`. Uma sessão do 13 retoma com esta ferramenta byte a byte (`IdeTool { ops: false }`, `DESCRIPTION_13`;
  `StartSpec.host_tools_v13` só para `toolset == 13`, o `host_tools_v14` toma-lhe o lugar a partir do 14).
- **Conjunto 14 (H4), Platform/SRE/DevOps, cada acção com o seu NÍVEL (`ops::ACTIONS`, decidido no Rust):**
  - *leitura* (corre logo): `runbook.list`/`show`, `incident.list`/`show`, `queue.items`, `sources.status`,
    `iac.dirs`, `kube.state`/`history` — sempre com o kubeconfig do humano, nunca um que o modelo indique (um
    kubeconfig pode correr um programa pelo `exec`);
  - *revisto*: `runbook.check` corre um passo `check` (a regra do runbook: só comandos de leitura) logo só quando o
    runbook é o revisto — no git, igual ao HEAD, a última mudança num ramo remoto, não uma ligação (`ops::reviewed`);
    senão pergunta (o modelo pode tê-lo escrito). Fica nas execuções do runbook com o actor `Co-Dev (<pessoa>)`;
  - *acção* (pergunta SEMPRE, em todos os modos, sem «permitir sempre», e vai para o registo com a acção e os
    argumentos): `incident.open`/`add`/`metrics`, `iac.plan` e `deploy.plan` (o `plan` corre programas do projecto
    — um `data "external"` — com as credenciais do humano);
  - *humana* (`ops::HUMAN`, a resposta diz onde no IDE): passos `action`/`decision`, mitigar/resolver, `iac apply`,
    rollout, aprovar um PR, Vault, mudar o cluster.
  O loop pergunta à ferramenta POR CHAMADA (`Tool::read_only_for`, que o paralelismo também usa) e o
  `permissions::decide` pergunta ao humano por qualquer `ide` que não seja leitura (`ide_action_reason`).
- **Skills embutidas** (`extensions::BUILTIN_SKILLS`, sempre no índice do system prompt; um
  `.dxtutor/skills/<nome>/SKILL.md` com o mesmo nome substitui-as): `workspace`, `project-board`, `source-control`,
  `dependencies`, `architecture`, `codebase-onboarding`, `sre-slo` e, do 14, `incidents`, `runbooks`,
  `platform-queue`, `iac-pipeline`, `kubernetes-ops`, `guided-deploy` — cada uma diz que acções usar e o que nunca
  fazer sem o humano. O postmortem é um `write` em `docs/postmortems/INC-n.md` (proposta revista no editor).
- Testes: `cargo test -p dxtutor-ide ide_tool backlog_tools_enter` (a aceitação da H4: um incidente do fixture aberto,
  métricas tentadas, os `check` do runbook corridos e gravados, a cronologia), `cargo test -p tutor-agent extensions::
  permissions::`.

## Medir o harness do Co-Dev (H0, `src-tauri/src/eval.rs`, `evals/`)

`cargo run -p dxtutor-ide --example codev-eval -- run` corre o conjunto de tarefas reais (`evals/tasks/`, ≥ 30, Rust,
Python, JavaScript, Go e DevOps/Platform, só com a biblioteca padrão) com o MESMO harness do IDE (`codev_agent::start`/
`send`, modo Auto, sem humano: o plano é aprovado, o resto que a política pergunte é recusado, uma pergunta é respondida
uma vez com «decide tu»), e escreve em `evals/results/` a taxa de resolvidas, tokens, custo e tempo por tarefa. Cada
fase do `docs/v2/AUDIT-harness.md` mede-se contra a última linha de base. `verify` (sem modelo) prova cada tarefa: por
resolver falha a verificação, com a solução de referência passa — uma tarefa nova só entra com o `verify` verde. Ver
`evals/README.md`. H8: as tarefas difíceis (`--category multi-file,debug,ambiguous`: várias pastas, só o sintoma, a
especificação nos `docs/`) e o subcomando `claude-code`, que corre as MESMAS tarefas no Claude Code (`claude -p`, só as
definições do projecto; `eval::claude_code`, provado com um `claude` falso) — os dois gastam crédito: só com o OK do dono.

## Boas-vindas e walkthroughs (`ui-app/src/features/welcome/`, r23 F6)

Feature tipada e em camadas (governada por A7/A8), no lugar do antigo `features/welcome.ts`: Start (New File,
Open File, Open Folder, **Clone Git Repository…**, Connect to, PairCode) · Recent (o `dx-recent` real; no browser,
nenhuma pasta) · Walkthroughs (Get started, Build — os antigos cartões —, Co-Dev, Project, PairCode, Quality,
Learning Track; sem Cloud) e «Show welcome page on startup» (lido pelo `boot`, `domain/progress.ts`).

- Cada passo de um walkthrough nomeia uma ACÇÃO (`domain/walkthroughs.ts`); a tabela `STEP` do `index.ts` liga-a
  ao ponto de entrada da feature dona. Nada de código em texto (o `WEL.run` do protótipo fazia eval).
- O Clone: o backend constrói o comando (`git_clone_plan` → `git -C <pasta> clone -- <url> <nome>`, a mesma
  validação do `git_clone`: sem URL com ar de opção, sem `ext::`), o diálogo partilhado aprova-o, o
  `audit_record` regista-o antes de correr (sem auditoria não corre) e com o resultado, e a pasta nova abre-se.
- O Project avalia depois desta feature: lê-se por `services.project`. Os comandos «Help: Welcome» e
  «Help: Walkthroughs» estão no `app/commands.ts`.
- Testes: `tests/welcome.test.ts`, `tests/welcome.wiring.test.ts`, `e2e/welcome.e2e.ts` (a aceitação: uma pasta
  recente abre esse workspace) e o passo `clone` do auto-teste desktop (clone real por `file://`).

## Notas para a documentação oficial (`docs/notes/NOTAS.md`)

A base da documentação oficial do dxtutor-ide, acção a acção: o que faz, onde está, como usar, o fluxo por
dentro, dicas e limites. **É gerada, não se edita à mão.** Cada feature descreve as suas acções em
`features/<f>/notes.ts` (tipos em `app/notes/types.ts`, registo em `app/notes/registry.ts`, gerador
`app/notes/render.ts`); `npm run docs:notes` regenera o ficheiro.

- Ao acrescentar ou mudar uma acção (botão, atalho, comando da paleta, `data-action`), actualiza a nota da
  feature no MESMO commit e corre `npm run docs:notes`. O `tests/notes.docs.test.ts` (corre no `ui:test`)
  reprova: o ficheiro desactualizado, uma acção da tabela do codereview sem nota, uma acção nova da barra do
  editor sem nota, e um comando `cmd:` citado que já não existe.
- Uma feature que passa a ter notas entra no `NOTES` do registo (e o teste passa a cobrir a sua tabela de
  acções). O `PENDING` (acções da barra ainda sem nota) só encolhe.
- As notas escrevem-se em português de Angola (pré-AO90), para o utilizador final; os identificadores
  técnicos ficam no `covers` e no «Fluxo».

### O golden é a rede de segurança — nunca o actualizes para passar

`ui-app/tests/codev.golden.test.ts`, `codereview.golden.test.ts`,
`scm.golden.test.ts`, `debug.golden.test.ts`, `board.golden.test.ts`,
`visualizer.golden.test.ts` e `infra.golden.test.ts` comparam o markup renderizado contra snapshots (`__snapshots__/`). O harness (`ui-app/tests/harness.ts`) **strippa exactamente**
`onclick`/`onchange`/`oninput`/`data-action`/`data-on` antes de comparar — logo
todo o payload de uma acção viaja em `data-on` (um `data-*` à medida vazaria para o
snapshot e partia-o). Desde a U6b do ADR-0004 o `golden()` também passa o markup pelo motor de
tradução para inglês (`trNode`, `LOCALE='en'`, respeitando o `TR_SKIP`): os goldens mostram o que o
utilizador vê em inglês, e um texto que passa a `t("chave")` deixa-os iguais. Um diff de golden = **o código mudou de comportamento visual**:
corrige o código, não o snapshot. Só se regenera um golden com decisão deliberada e
registada (mudança de UI aprovada), nunca para «fazer passar».

## Desempenho: a thread da UI nunca espera (P1, 2026-11-26)

O IDE tem de ser leve e nunca travar a máquina. Regras medidas (amostragem da thread principal de 50 em 50 ms):
- **Comandos `async`** (A10 acima). Um comando síncrono que toque no disco, na base, no keychain, na rede ou num processo
  congela a janela.
- **SQLite** (`tutor_board::project::tune`): WAL, `synchronous=NORMAL` (um commit não faz `fsync`; um crash pode perder os
  últimos commits, nunca corromper a base), `busy_timeout` de 5 s; cada comando abre a sua ligação (barato), as
  migrações correm uma vez por processo e, depois, cada abertura só recusa uma base mais nova (`schema::refuse_newer`).
- **Ambiente da shell de login** (`shellenv::get`, `bash -ilc env`: 0,4 s, segundos com carga) aquecido numa thread no
  `setup`.
- **Keychain**: o `keys_status` lê-o fora da thread da UI; a configuração antiga só é lida para os fornecedores que lá têm
  campo.
- **Abrir uma pasta (P2):** a página guarda ~1 MB por MB de texto carregado. O `workspace::load` não entra nas pastas que
  o git ignora por inteiro (`git ls-files --others --ignored --directory`; um `.env` ignorado e um ficheiro versionado
  ficam) e pára aos 48 MB (`LoadPolicy::max_total`), além dos 4000 ficheiros de 768 KB. O HEAD dos alterados vem de um só
  `git cat-file --batch` (`platform/desktop/git-batch.ts`). O auto-teste é um chunk à parte (`import()` no `bridge.ts`).
- **Vigilância (P3):** o passo `perf` do auto-teste (último antes do `csp`) lê a app e a página pelo `/proc` e falha
  acima dos limites (`LIMIT` no `perfProbe`): a thread da UI da app responde ao `app_info` (síncrono) enquanto a pasta é
  relida, a página não pára, uma `perf-out/` de 80 MB ignorada pelo `.git/info/exclude` não entra nem a faz crescer, CPU
  em repouso e memória privada no fim. Um limite só sobe com a medição que o justifica, nas notas. O `lsp-java`/`lsp-kotlin`
  falham sem diagnósticos (antes registavam `null` e passavam).
- **Memória devolvida:** o glibc guarda o que uma thread liberta na arena dela; depois do `load_workspace` (dezenas de
  MB passageiros) o `crate::trim_soon()` chama o `malloc_trim(0)` 3 s depois (medido: 152 → 108 MB com este repositório).
- **Não redesenhar o que não mudou (P4, 2026-12-01).** O que pesa na thread da UI é o DOM, não o cálculo: o editor
  recriava a margem e o realce inteiros a cada tecla (0,3–1,1 s por tecla num ficheiro de 3366 linhas; o realce em si
  50–100 ms). O `paintEd` leva ao DOM só as linhas que mudaram (`patchRows`; cada linha continua a ser o filho de índice
  `n` da `#ed-gut`/`#ed-hl`), tira as marcas postas por cima (`clearMarks`: `bp`, `dbg-cur`, `.dv-inline`, `.el`,
  `.bl-inline`) para o `paintEdFull`/`annotateLine` as voltarem a pôr, e guarda o realce de cada linha (`hlCached`):
  49–82 ms por tecla. Uma marca nova posta numa linha depois da pintura entra no `clearMarks`. O mesmo no Commit Graph
  (um clique muda só a linha e o painel). Mede-se na app real com um passo temporário do auto-teste sob Xvfb (o
  `perf` dá os limites que ficam); prova-se com um teste que a vista parcial é igual a uma pintura de raiz
  (`tests/editor.patch.test.ts`).
- **Só as linhas à vista levam o realce (P4b, 2026-12-01).** Num ficheiro com mais de 400 linhas o `paintEd` desenha
  com conteúdo só as linhas à vista e 80 de cada lado (`drawRange`, pelo `scrollTop` do `#ebody`) e a mais larga (a
  largura da `.ed-wrap` é a dela); as outras existem, vazias, com as mesmas classes — cada linha continua a ser o filho
  de índice `n`, por isso quem marca linhas (breakpoints, depurador, Error Lens, blame, comentários) não mudou. O
  scroll só ACRESCENTA: as linhas que entram (30 de margem) ganham o conteúdo num só parse, antes das marcas que já lá
  estejam; a pintura seguinte do mesmo ficheiro mantém as que já tinham conteúdo (`keptRows`; esvaziá-las a cada tecla
  custava tanto como desenhá-las). Sem layout (jsdom, separador escondido) desenha tudo. Medido na app (debug, sob
  carga, A/B intercalado, medianas): abrir o `editor.ts` (3366 linhas) 1022→585, 1558→740 e 630→516 ms em três
  sessões; teclar igual; um salto para uma zona ainda por desenhar custa 60–110 ms uma vez (era ~15 ms).
- Medidas e método em `docs/v2/NOTAS-desempenho.md`.

## Regras ao mexer aqui

1. **UI e comportamento congelados** em todo o trabalho de refactor: zero diff de
   golden, zero mudança de markup, não mover lógica para Rust (fica para sessão
   própria), não renomear comandos públicos, não actualizar dependências.
2. **Cada commit deixa a app corrível.** Sem big-bang; estrangula a feature por fases.
3. Bugs encontrados **reportam-se**, não se corrigem dentro do refactor.
4. Antes de commitar refactor não-trivial: `ui:build` + `ui:test` + `arch:check`
   verdes. Ver as skills `extract-feature`, `add-port-adapter`, `ui-golden-check`.

## Referências

- `docs/architecture/ADR-0002-codev-clean-architecture.md` — a decisão e as 6 fases.
- `docs/architecture/ADR-0005-learning-track-plugins.md` — plugins de curso, 10 linguagens, VS Code.
- `docs/architecture/ADR-0006-ide-real.md` — o fim dos dados de demonstração e cada feature no backend real (R0–R6).
- `docs/architecture/ADR-0007-studio-arquitectura-sistema.md` — o Studio de arquitectura de sistema (painéis, grupos, setas, Mermaid, o agente propõe).
- `docs/architecture/ADR-0008-cursos-no-devcontainer.md` — a avaliação dos cursos no devcontainer do curso (`dxtutor-grade`), nada embutido na IDE.
- `docs/architecture/README.md` — o índice dos ADRs, a ordem e a definição de «pronto».
- `docs/architecture/ADR-0009-harness-do-projecto.md` — `/adr`, a verificação por caminhos, as lições, os hooks.
- `docs/architecture/ADR-0010-ia-pela-conta-da-pessoa.md` — o ACP como motor do Co-Dev com a conta da pessoa.
- `docs/architecture/ADR-0011`…`ADR-0016` — UI limpa, backend limpo, segurança residual, Project/colaboração,
  Platform/SRE, depurador Python/Go.
- `docs/plugins/README.md` — guia para quem escreve cursos (em inglês, para contribuidores).
- `docs/architecture/ARCHITECTURE.md` — visão geral; §6 (CSP) liga a migração dos
  `onclick` inline ao endurecimento de `script-src 'unsafe-inline'`.
- `docs/architecture/IPC-MATRIX.md` / `MIGRATION.md` — backend (comandos Tauri).
- Contratos de sessão em `.claude/sessions/` (ver protocolo de sessão).
