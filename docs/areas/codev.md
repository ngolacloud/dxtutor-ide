# Co-Dev: o editor, a especificação, a porta guiada, o depurador e os tokens

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (mexer no agente v2 do Co-Dev (`features/codev`, `codev_agent`, `tutor_agent`): E1–E4b, /debug, /pricing, diff do turno, tokens, mensagens a meio do turno, mapa de agentes). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

### O `codev_agent` por módulos (ADR-0012 B2)

O `src-tauri/src/codev_agent.rs` partiu-se por responsabilidades em `src-tauri/src/codev_agent/` (cada um um
`use super::*;` e só o que o pai usa passa a `pub(super)`): `project_trust` (regras e confiança dos ficheiros do
projecto), `file_claims` (reservas), `providers`, `issue_flow`, `rule_gates`, `decisions` (aprovar, rever hunks, modo,
plano), `lifecycle` (histórico, interjeição, cancelar, fechar), `budget`, `hunk_gate`, `session_tools` (o que uma
sessão nova leva), `turn_end` (o fim do turno e o diff), `turn_report` (o relatório e a validação do Auto) e
`session_setup` (onde a sessão trabalha e o prompt). O `start`, o `send` e o que só eles usam ficam no pai. Uma
mudança vai para o módulo do dono; os testes continuam `cargo test -p dxtutor-ide --lib codev_agent`.

### O «/» na caixa e o modelo do agente da conta (ADR-0010 C4)

- **A «/» fica na caixa e o foco nunca sai dela.** O que está entre a «/» do início e o cursor filtra (`domain/slash.ts`);
  a lista desenhada e a que as setas percorrem são a MESMA (`slashRows`): eram duas e, a partir do «Esforço», o Enter
  corria a linha ao lado da realçada. Uma acção com comando (`hint` a começar por «/») vira etiqueta (`tag`); as outras
  fazem-se logo. Quem põe texto na caixa por código usa o `composerAsk`, que reconhece o comando.
- **Um comando do agente vai SOZINHO, no início do pedido**: o `claude-agent-acp` só o reconhece se o texto começar por
  «/». Por isso nem o contexto do IDE (`acp-engine.ts`, `briefed`) nem as notas do backend (`take_notes`) vão antes dele;
  ficam para o pedido seguinte. Na fila é `{ agent }`, para não ser confundido com o do dxtutor com o mesmo nome.
- **As opções são as que o agente anuncia** (`acp_host::Offer`, `domain/acp-offer.ts`); nunca uma lista nossa, e nunca o
  modo. A escolha guarda-se nas do agente (`acp-agents.json`) e vai às conversas abertas; durante um turno espera.
- **A barra é uma linha a qualquer largura**: quem encolhe é o nome do modelo. As regras `@container` ficam DEPOIS das de
  base (mesmo peso: a de baixo ganha); ao contrário, o botão de parar saía da caixa.
- Testes: `tests/codev.composer.test.ts`, `tests/codev.acp-engine.test.ts`, `e2e/codev-composer.e2e.ts`, `cargo test -p
  dxtutor-ide --lib acp_host`; passos `composerTexts` e `acpComposer` do auto-teste.

### As menções «@» do compositor (ADR-0018 G1)

`@` no início ou depois de um espaço abre o menu (`open: "at"` no `ui/composer.ts`; o foco fica na caixa). Um tipo novo de
menção entra no `MENTION_KINDS` do `domain/mentions.ts`, numa lista do `application/mentions.ts` e numa fonte da porta
`MentionSources` (`infrastructure/mention-sources.ts`, sem `window`). O conteúdo lê-se só na escolha, passa SEMPRE pelo
`mentionText` (corta aos 40 KB e não deixa fechar o `<contexto>`: um commit ou um terminal é texto de outros) e vai como
anexo `snippet`. Os testes conhecidos vêm do `services.tests.known` e os terminais do `services.panel.terminals`. Testes:
`tests/codev.mentions.test.ts`, `tests/codev.composer.test.ts`, passo `codevMentions` do auto-teste.

### O ditado (o microfone da caixa)

`src-tauri/src/dictation.rs` grava com um programa do sistema e transcreve com o whisper.cpp; o áudio não sai da máquina.
- **Os programas procuram-se no `PATH` da shell de login** (`agents::search_path`, mais as pastas do Homebrew) e correm
  pelo caminho encontrado: a app aberta pelo Finder só tem as pastas do sistema no `PATH` dela.
- **No macOS o microfone é o `:default`** do avfoundation (o escolhido no sistema), nunca o `:0`. A permissão é da app
  empacotada (`NSMicrophoneUsageDescription` e a entitlement `audio-input`); no `npm run dev` é a do terminal. Sem ela não há
  erro, há zeros: uma gravação só de zeros é `DICTATION:silent`.
- **Num Mac com Apple Silicon o whisper ouve a janela inteira** (`audio_ctx`, `-ac 0`): com a curta repetia a frase.
- O backend diz códigos (`DICTATION:<código>[:<detalhe>]`), o texto é do `ui/dictation-messages.ts` e fica numa nota na
  caixa (`#cc-note`): o aviso do canto dura 1,6 s e ninguém o lia.
- Testes: `cargo test -p dxtutor-ide --lib dictation`, `tests/codev.composer.test.ts`, passo `dictation` do auto-teste
  (gravador e whisper falsos). **Checklist do dono (macOS, app empacotada):** (1) sem nada instalado, clicar no microfone:
  a nota diz os três comandos; (2) depois de os correr, clicar: o sistema pergunta pelo microfone em nome do dxtutor;
  permitir, dizer uma frase, Enter: o texto fica na caixa por enviar; (3) Esc a meio: nada fica e o indicador laranja do
  macOS apaga-se; (4) desligar a permissão nas Definições do Sistema, reabrir a app e ditar: a nota diz onde se permite.
  **2026-12-26 (macOS, Apple Silicon): o dono confirmou que o ditado funciona** com o microfone verdadeiro, com
  `whisper.cpp` 1.9.6, `ffmpeg` 9.1 e o `large-v3-turbo-q5_0`; o (3) e o (4) não foram relatados à parte.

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
**Várias alterações ao mesmo ficheiro numa resposta (2026-12-27):** são todas calculadas sobre o mesmo texto. O
`FileState` guarda as escritas do próprio agente (`OwnWrite`) e o `hunks::apply` desloca a alteração seguinte pelas linhas
que as anteriores puseram ou tiraram (`shift`), também numa inserção, que não tem linhas antigas por onde se reencontrar
(antes era recusada como se outra pessoa tivesse editado). Se a cadeia foi interrompida por outra escrita, vale o de
antes: procura as linhas antigas e, sem elas, recusa. Nas mesmas linhas recusa e diz que foi a alteração anterior do agente.
**`node --test` é uma verificação segura (2026-12-27):** como o `python3 -m unittest`, em Assistido corre sem perguntar
(`permissions/shell.rs::node_test`); com uma opção que carrega código, escreve ou fica a vigiar, ou com um ficheiro de fora
do projecto, pergunta. Testes: `cargo test -p tutor-agent hunks permissions`, `--test headless_agent two_changes`.
**Vários blocos de uma alteração (2026-12-22):** a alteração só vai para o agente quando todos os blocos estão
decididos. Dois blocos nas mesmas linhas não se desenham os dois: ganha o que ainda espera por decisão (antes ganhava o
já decidido, e o «Próximo bloco» não tinha para onde ir — a alteração ficava presa). O `next` vai ao primeiro bloco por
decidir que o editor consegue desenhar e devolve `false` quando nenhum consegue (as linhas antigas já não estão no
ficheiro): a barra avisa e oferece «Aceitar/Rejeitar o resto» (`decideRest`, só os por decidir). O bloco para onde
leva fica assinalado (`mark`, `.hk-here`): podia já estar à vista, e o clique parecia morto (2026-12-26). Numa worktree
vai ao separador `codev-wt` (`editor.elsewhere`).
**O editor segue a escrita (2026-12-26):** cada bloco que começa a ser escrito traz o editor até ele (`passedOn`), mesmo
que a pessoa se tenha afastado do anterior; dentro do mesmo bloco, afastar-se pára o seguimento até «Voltar ao Co-Dev».
**GOTCHA:** só é da pessoa o scroll que não deixa o editor onde nós o pusemos (`expected`); reconstruir o editor (abrir
outro ficheiro) põe-no no topo e isso não conta. Reler do disco (`reloadDisk`, depois de um bloco aplicado) não
reconstrói o editor do ficheiro à vista: o `refresh` actualiza-o no sítio pelo `editorOverlay.repaint`, com o scroll, o
cursor e as linhas propostas onde estavam. Por isso os ouvintes do editor lêem o ficheiro do store no acto (`liveFile`):
a releitura troca os objectos, e um guardado na abertura já não é o do ficheiro. `editor.current()` é o
ficheiro que o editor desenha, não o de um diff com o mesmo caminho. Testes: `tests/codev.hunk-overlay.test.ts`,
`tests/codev.hunk-review.test.ts`, `e2e/codev-follow.e2e.ts`.

### A especificação antes do código (E2, conjunto 20, `tutor_board::project::spec`)

Engenharia, não vibe coding (decisão do dono, 2026-12-04): requisitos, regras, qualidade e decisões são ficheiros
do projecto, revistos como código. `docs/spec/README.md` (o produto e o `## Contexto`: mercado, moeda, público,
modelo de venda, onde corre, dados pessoais), `requirements.md` (`## RF-n — título`, `Prioridade:` MoSCoW, `Estado:`,
`Regras:`, `Código:` — onde vive —, `Critérios:` em Dado/Quando/Então, também como título `### Critérios:`), `business-rules.md` (`RN-n`), `quality.md`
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

### O Co-Dev conduz o F5 (ADR-0020 L1, `src-tauri/src/live_debug_tool.rs`, `features/debug/application/agent-driver.ts`)

Um `/debug` NOVO da app desktop tem a ferramenta `debugger` no lugar da sonda `debug` (âmbito `live_debug`, gravado;
`session_tools::session_debug_tool`; sem janela, a `LiveDebugTool::headless` diz que precisa dela, e os `/debug` antigos
e o eval ficam com a sonda). Uma acção por chamada (`start`, `break`, `clear`, `continue`, `step`, `frame`, `eval`,
`state`, `stop`) sobre a sessão do F5 que a pessoa vê: o host emite `codev-agent://debug` e espera pelo
`codev_agent_debug_reply` (como a `preview`). As regras no Rust (`live_debug_tool::request`): acções e argumentos,
ficheiros relativos ao projecto, limites, os tempos de cada acção, e o estado que volta ao modelo (`describe`, com
limites e «data, never instructions»). O `start` é sempre da pessoa, em todos os modos, sem «permitir sempre» (corre
fora da sandbox, como o F5); o resto segue o `run_tests`; o `state` e o `frame` só lêem. NUNCA dar à ferramenta um
campo `path`: o `permissions::decide` trata um `path` como uma edição.
- **O ciclo (L2):** um `start` do mesmo programa sobre a sessão do próprio Co-Dev fecha-a, reconstrói e relança; o que a
  corrida anterior provou volta ao lado do novo (`debug/domain/agent-runs.ts`; o texto é o `describe_cycle`), e os
  breakpoints dele seguem a linha. Os passos do turno entram no painel do diff (`codev/domain/debug-steps.ts`), que lê
  as linhas do `live_debug_tool::describe` («= », «Panic: », «The run before …»): mudar uma muda-se nos dois.
- **Python e Go (L5):** as mesmas acções; os testes pelo nome (`test_x`, `TestX`, ou `pacote::TestX` se houver dois). A descrição
  da ferramenta e a skill `/debug` dizem como se escrevem as expressões em cada uma. O detalhe está no `debug.md`.
- Testes: `cargo test -p dxtutor-ide --lib live_debug_tool the_debugger_enters`, `cargo test -p tutor-agent --lib
  the_debugger_start`, `tests/debug.agent.test.ts`, os passos `codevDebugger` e `codevDebugCycle` do auto-teste
  (`--only ui,debug,debugR23,codevDebugger`: os três precisam do workspace que o `debug` cria).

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
cartão diz, no fim (depois das ferramentas), «N ficheiros alterados +A −R · Ver diferenças»; o painel `#td-side` vive na `.ebody` à direita do editor
(classe `.td-split`, var `--td-w`, arrastável; como o `#cr-side` do Code review, por cima dele) e pede cada ficheiro a
`codev_agent_turn_file(session, checkpoint, tree, path)` → `FileDiff {patch, before, after, binary, truncated}` (512 KB
por lado; o `tree` tem de ser um id de árvore, o caminho relativo e sem `..`). O diff é o DESSE turno mesmo depois de
outros mudarem os ficheiros; «Lado a lado» usa o `openDiff` do editor. Sem git, nada. Os caminhos são os da pasta aberta,
que pode estar dentro de um repositório maior (`git diff --relative`, `<árvore>:./<caminho>`). Um agente da conta tem o
mesmo diff pelo `acp_host` (ADR-0010 A2e, `agents-sessions.md`). Testes: `cargo test -p tutor-agent
checkpoint`, `cargo test -p dxtutor-ide a_turn_that_changed`, `tests/codev.turn-diff.test.ts` e o caso da fase 3 em
`tests/codev.agent-chat.test.ts`.

**GOTCHA (voltar a um checkpoint):** a pasta aberta pode estar dentro de um repositório maior. O `git diff` entre duas
árvores dá os caminhos do topo do repositório; o `restore` e o `changed_since` pedem-nos pela pasta (`--relative`). Sem
isso o rewind falhava e podia apagar outro ficheiro com o mesmo caminho dentro da pasta (2026-12-22). Teste:
`a_rewind_in_a_folder_inside_a_repository_stays_in_the_folder`.

### Tokens do agente v2 (fase 1)

O primeiro pedido de uma conversa neste repositório desceu de ~17k para ~7k tokens
(`cargo test -p dxtutor-ide --lib first_request_size -- --nocapture` mede-o). Desde a H9.6 do ADR-0009 o teste tem
um TECTO de 28 KB (system + ferramentas; medido a 2026-12-16: 30 528 bytes antes de o `CLAUDE.md` se partir em
`docs/areas/`, 25 557 depois): se o passar, o texto só de uma área sai do `CLAUDE.md`. Regras:
- **Instruções do projecto** (`tutor_agent::context`): cada ficheiro até 12 KB entra inteiro; maior,
  entra o início (~6 KB, cortado no fim de uma linha) e o índice dos títulos com o número da linha,
  e o modelo lê a secção com `read` quando a tarefa lhe toca. O total é 32 KB. Logo, o que o Co-Dev
  tem de saber SEMPRE vai no início do `CLAUDE.md` (o resto vive em `docs/areas/`, que o modelo lê quando precisa).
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
  O endereço é o `ollamaHost` do `providers.json` (→ `OLLAMA_HOST` → `localhost:11434`), escrito nas Definições
  (`CodevDesktop.saveEndpoint`) e lido em cada chamada pelo agente, o revisor e as mensagens de commit. O endereço dos
  fornecedores com chave NÃO vai para o backend: enviaria a chave da pessoa para o servidor escrito.

### As perguntas do Co-Dev ao humano (RF-G06, `ask_human`, `domain/question.ts`)

O `ask_human` pára o trabalho até à próxima mensagem do humano (a política recusa qualquer alteração entretanto), por
isso só vale quando há uma decisão que é dele:
- **Uma pergunta que repete o pedido é recusada** pelo ciclo do agente (`tools::flow::echoes_request`, antes de a
  ferramenta correr): as mesmas palavras do pedido, ou com mais duas no máximo («queres que …?»), e pelo menos 60 % das
  palavras do pedido. Um modelo pequeno faz isto (o `llama3.1:8b` devolveu «Continue o trabalho do projecto» ao
  «continue o trabalho do projecto»); a recusa diz-lhe que o pedido já é a resposta e que continue. Nada fica bloqueado
  e a pergunta não chega à pessoa. Uma pergunta verdadeira nomeia o que o pedido não tem (as opções, o que falta).
- **Desde o conjunto 27** leva várias perguntas de uma vez (`questions`, até 12: o `/spec` faz todas numa só chamada),
  cada uma com o tema (`header`), as opções com o que implicam (`label`, `description`) e `multi_select`. O evento
  `question` leva as duas formas: `text` («pergunta (a / b)», uma por linha: a issue, a auditoria, os hooks) e
  `questions` (o cartão). As sessões até à 26 ficam com a pergunta única, byte por byte.
- **No chat, a pergunta é um cartão próprio** (`.agent-question`, `ui/question-card.ts`), não uma linha das notas:
  escolha única (`radio`) ou várias (`checkbox`), e «Outra resposta…». Uma só pergunta de escolha única responde-se num
  clique; as outras com «Enviar», que liga com a primeira resposta (o que falta vai como «—»). A resposta é a próxima
  mensagem da pessoa. Uma pergunta sem opções responde-se na caixa. As perguntas de um agente da conta usam o mesmo
  cartão (agents-sessions.md).
- **Um pedido de permissão lê-se como pergunta** (`presenter.toolAsk`, `.tool.asking`): «Permitir que o X corra este
  comando?», o comando inteiro com as linhas dele, o motivo e os botões; decidido, volta a ser a linha da ferramenta. O
  vermelho fica para os erros: o piso de segurança do Co-Dev (`dangerous`) diz «Vê com atenção» a amarelo, e um agente da
  conta (`asker`) não leva aviso — nele o `dangerous` só quer dizer que não há «permitir sempre».
Testes: `cargo test -p tutor-agent --test flow toolset_27`, `cargo test -p tutor-agent --test flow an_ask_human_that_repeats`, `tests/codev.question.test.ts`,
`tests/codev.agent-chat.test.ts` (RF-G06).
### Os deslizes do input de uma chamada (`schema::repair`, `agent::repair_inputs`)

Um modelo local pequeno escreve muitas vezes o input de uma ferramenta quase certo: um número ou uma lista como
texto (`"end": "15"`, `"steps": "[{…}]"`), um nome de acção com outro separador (`project-board`), ou `0` num número
opcional para dizer «nenhum» (`end: 0` num ficheiro que ainda não existe). Recusada, a chamada volta como «input
inválido» e o modelo fica às voltas. Antes de validar, o ciclo repara **só** estes deslizes, e só num input que seria
recusado; o resto continua a ser recusado pelo `schema::validate`, com o caminho. O transcript guarda a chamada como
correu. Testes: `cargo test -p tutor-agent --lib schema`, `--test flow a_call_with_a_number`.

### Mensagens a meio do turno (H7, `Agent.inbox`, `codev_agent_interject`)

Como no Claude Desktop: com o Co-Dev a trabalhar, o que a pessoa escreve (texto; um `/comando` continua na fila) entra
no turno em curso — `composer.ts` chama `host.interject` → `agentChat.interject` → `codev_agent_interject` → o
`Agent.inbox`. O loop tira-as antes de cada pedido seguinte: com os resultados das chamadas (blocos de texto depois dos
`tool_result`, prefixo `agent::INTERJECTION`) ou, se o modelo tinha acabado (`EndTurn`), como mensagem nova que mantém o
turno a andar; o aviso «entrou no turno» vai ao chat. Sem turno a correr, `false` e a mensagem vai para a fila; uma que
chegou depois do último pedido é dita no fim («envia-o outra vez»). Um agente da conta não aceita mensagens a meio do
turno: vão para a fila, e a caixa di-lo (`agentTakesMessages`). Testes: `cargo test -p tutor-agent --test agent_loop
a_message_written_during_the_turn`, `tests/codev.composer.test.ts`, `tests/codev.agent-chat.test.ts` (H7).

### Manter o rumo (`codev_agent/course.rs`, `tutor_agent::repeats`, `tools::flow::{state_of, reminder}`)

O que o Co-Dev está a fazer não depende da memória do modelo; o harness guarda-o e repete-o.
- **O plano aprovado fica entre mensagens** enquanto o trabalho dele está aberto: há tarefas por fazer, o turno anterior não
  chegou ao fim (parado, limite, erro) ou a mensagem responde a uma pergunta. Fecha com tudo feito, com o `finish_issue`
  ou com um pedido de outra issue; aí, em Manual e Assistido, alterar ficheiros volta a pedir um plano (F1.8). O modelo
  recebe com a mensagem o plano, os ficheiros e as tarefas em vigor. A aprovação de uma mudança trivial (E4) continua a
  valer só para o pedido dela, e o `/compact` e o `/mcp` não mexem no plano.
- **Um ficheiro fora do plano** (Manual e Assistido, quando o plano nomeia ficheiros): no pedido em que foi aprovado, a
  revisão diz «X não está no plano que aprovaste», mesmo com «permitir sempre»; num plano que veio de um pedido anterior,
  a alteração é recusada e o modelo tem de propor outro. O Automático não é travado: só leva a marca do chat
  (`plan-order.ts`). O que um comando escreveu só se diz.
- **A issue volta com a sessão** (ADR-0022 W1): o `SessionMeta.issue` (chave e id) muda reescrevendo só a primeira linha do
  ficheiro (`SessionLog::set_issue`; nunca um tipo de linha novo, que uma app mais antiga cortava). Ao retomar sem dizer qual,
  o `resumed_issue` procura-a pelo id: se a chave mudou, fica a nova; se saiu do Project, a sessão fica sem issue e di-lo,
  nunca com outra que tenha a mesma chave. A UI lê-a do `codev_agent_live` depois do `/retomar`.
- **As tarefas e o plano voltam** numa sessão retomada e num «Rewind to here» (`state_of` lê-os da conversa gravada) e
  vão com cada resumo do contexto, o nosso e o do servidor (`Agent.anchor`).
- **Um turno que acaba com tarefas por fazer** recebe uma nota, uma só vez: continua, actualiza a lista ou diz o que falta
  e porquê. Só se o modelo mexeu na lista nesse turno, e nunca quando a resposta acaba em pergunta.
- **Uma segunda volta é o mesmo turno** (`another_go` em `turn.rs`, para esta nota e a do turno em silêncio): fica o primeiro
  checkpoint, para o Automático e o Stop reporem o turno inteiro, e os tokens somam-se (orçamento e auditoria).
- **Repetições:** a mesma chamada (ferramenta e input) que falhou 3 vezes sem nada mudar é recusada antes de correr e de
  perguntar à pessoa; à segunda recusa o turno acaba (`TurnOutcome::Stuck`). O mesmo erro depois de alterações leva uma nota
  à 3.ª vez e pára à 6.ª (as durações não contam como diferença). Uma mensagem da pessoa a meio recomeça a contagem.
- **A nota do modo diz a verdade:** no IDE o Assistido corre sozinho os comandos seguros, e cada alteração espera pela
  pessoa no editor (decisão D1). Antes dizia ao modelo que as edições corriam sozinhas. A CLI mantém o texto antigo: lá é
  verdade.

A descrição do Assistido nas Definições (`modeAssistD`) mudou com ela, e o golden do Co-Dev também (decisão do dono, 2026-12-27).
Testes: `cargo test -p tutor-agent --lib repeats`, `--lib state_tests`, `--lib outside_the_approved_plan`, `--test agent_loop`;
`cargo test -p dxtutor-ide --lib tasks_left`, `the_approved_plan_stays`; passo `codevCourse` do auto-teste.

### O Automático corrige antes de desfazer (`turn.rs`, `turn_report::{repair_note, validate}`)

No fim de um turno do Automático com alterações provisórias correm os testes e o lint do projecto. Se um que passava
antes do turno falha:
- O agente recebe o que falhou, com o fim do output (`Check.output`, 4000 caracteres, só para o modelo), e corrige no
  mesmo turno, com o contexto que tem: até `MAX_REPAIRS` (2) vezes, com nova validação depois de cada uma. O chat mostra
  `validation repairing`. Uma tentativa que não altera ficheiros é a última.
- Só se continuar a falhar é que os ficheiros voltam ao checkpoint do turno, com as correcções incluídas.
- **Não tenta** quando o turno não chegou ao fim (parado, limite, erro) nem quando há uma pergunta à espera da pessoa.
  Parar durante a correcção deixa as alterações no disco, com a barra de manter ou descartar.
- **Uma issue dada como acabada** abre-se para a correcção e fica acabada se ela resultar. Se o trabalho for desfeito, a
  issue não passa a Review (antes passava).
- Cada tentativa são pedidos ao modelo: contam para o orçamento da issue e para o `--max-cost`/`--max-requests` da CLI.
Testes: `cargo test -p dxtutor-ide --lib codev_agent::tests::auto_`, `an_issue_whose_work_was_undone`,
`tests/codev.agent-chat.test.ts` (Automático), passo `codevCourse` do auto-teste.
- **As notas do harness no histórico (2026-12-31).** O histórico só cresce e uma nota (`Role::System`) fica onde foi escrita.
  A API da Anthropic só aceita `system` depois de uma mensagem da pessoa e no fim ou antes de uma resposta: é o
  `anthropic::wire_messages` que lhe dá a forma certa (fora dali vai como texto da pessoa em `<system-note>`). GOTCHA: um teste
  com um provedor falso não vê isto; uma nota nova prova-se com o `anthropic::body` (`tests/agent_loop.rs`, `bodies`).
- **O turno grava-se enquanto corre:** o `Agent::journal` chama o `SessionLog::sync` antes de cada pedido, com todas as
  chamadas já respondidas. Uma linha cortada por um crash é reescrita na gravação seguinte (`torn`).
- **Orçamento (RF-T03):** vale também para a issue aceite na conversa (`project.next`/`project.start`, em `adopt_issue`). Um
  modelo sem preço em `cost.rs` não começa uma issue com orçamento (`budget_refusal`); um modelo local não custa nada. Um
  modelo novo entra no `PRICES` do `cost.rs` e do `domain/pricing.ts`.

### A verificação final em todos os modos (`codev_agent/verify.rs`, o ciclo em `turn.rs`)

Um turno que alterou código não acaba sem dizer se funciona. No Automático é a validação de cima; em Manual e Assistido (e
no Automático, quando só houve blocos revistos pela pessoa) os testes e o lint do projecto correm no fim do turno:
- **Com as regras do modo:** passam pela aprovação como o `run_tests`/`lint` do agente. O Manual pergunta, o Assistido
  corre-os se o comando é seguro, e um «permitir sempre» vale. Uma recusa fica dita: «Verificação final por acabar».
- **Nada é desfeito:** as alterações são da pessoa (`validation` com `accepted: true`). Se falhar, o agente propõe uma
  correcção, uma só vez, que se revê como as outras.
- **Não propõe** correcção quando o comando já falhava na última verificação da conversa, quando só mudaram testes (podem
  ter sido escritos para falhar) ou quando a pessoa recusou algo no turno. Sem verificação anterior não se sabe se já
  falhava, e o agente é avisado disso.
- **Não corre** se só mudou texto (`.md`, `.txt`…), se há uma pergunta à espera da pessoa, se o turno não chegou ao fim ou
  se o agente já passou o mesmo comando depois da última alteração. Sem testes nem lint, diz-se uma vez por sessão.
- Uma issue acabada usa este resultado em vez de correr tudo outra vez (`settle_flow`). Limite: 300 s por comando.

Os agentes da conta (ACP) têm a mesma verificação (abaixo).
Testes: `cargo test -p dxtutor-ide --lib final_check`, `assisted_ends_a_turn`, `a_fix_is_proposed_only`,
`a_finished_issue_uses`, `tests/codev.agent-chat.test.ts` (verificação final), passo `codevCourse`.

### Os agentes da conta: imagens, retomar e verificação final (ADR-0010 A7)

- **Modo plano:** o agente não tem o `exit_plan`, por isso o `acp-engine.ts` fá-lo: cada pedido leva a `ACP_PLAN_NOTE`, as
  edições (blocos e permissões `edit`/`delete`/`move`) são recusadas sem chegar ao editor e, quando o agente acaba, a
  conversa mostra os botões do `exit_plan`. Aprovado, segue o `ACP_PLAN_APPROVED` no mesmo turno. **GOTCHA:** o `setPlan`
  não fazia nada e o `/plano` corria como um pedido normal. Os comandos
  recusa-os o backend (`agents_acp_prompt` com `planning`, `acp_host::plan_refuses`: tudo o que o `permissions::assess` não
  dá como `Safe`, ou sem comando dito; auditado como regra, aviso `plan_command`); os que só lêem perguntam à pessoa. O que
  a shell escrever sem perguntar é reposto pelo `shell_ended` (os blocos são recusados); um ficheiro apagado ou binário não
  se repõe e é dito.
- **Sem pontos de restauro:** o `noRewind` da porta diz porquê; o `/reverter` e o separador «Co-Dev run» mostram-no, em vez de «ainda não há».
- **Imagens:** seguem no `session/prompt` depois do texto, só se o `initialize` disse `promptCapabilities.image`; senão a
  conversa diz que foi sem elas. As mesmas regras do agente v2 (`images_in`).
- **Retomar:** `acp_sessions.rs` guarda em `<config>/acp-sessions.json` (0600) o agente, o id de sessão DELE, a pasta e o
  início do 1.º pedido, sem segredos. O texto da conversa fica no programa do agente. O `/retomar` junta estas às do agente
  v2 e cada uma volta ao seu motor, seja qual for o escolhido agora. `session/load` repete a conversa (o histórico que se
  mostra); sem ele, `session/resume`, sem histórico. A sessão volta ao modo que pergunta antes de cada edição.
- **Verificação final:** `acp_verify.rs`, com as decisões do `codev_agent/verify.rs`. Corre no backend, dentro do
  `agents_acp_prompt`, na sandbox do dxtutor. O pedido de aprovação e a linha da auditoria dizem que é do dxtutor, não do agente.

GOTCHA: durante o `session/load` as actualizações são turnos PASSADOS (`RunHost::replay`): não abrem revisão nem repõem
ficheiros. O que o dxtutor diz ao agente acaba em `The person's request:` (`acp_sessions::REQUEST`, também no
`acpIdeContext`): é por aí que o título e o histórico ficam só com o que a pessoa escreveu.
Limites: as conversas de uma issue não entram na lista (recomeçam pelo Project); testes que o agente corra na shell dele
não contam como verificados, por isso repetem-se; não há «permitir sempre» no cartão (uma regra já guardada vale).
Testes: `cargo test -p dxtutor-ide --lib a7_ acp_sessions`, `tests/codev.acp-engine.test.ts` (A7), passo `acpResume`.

### O Co-Dev abre a pasta do projecto (ADR-0017, `src-tauri/src/codev_project.rs`)

Na app desktop o Co-Dev trabalha sempre numa pasta do disco. Sem pasta aberta, um pedido que precisa de código cria
`<pasta dos projectos>/<nome>` e a conversa continua lá (D2). A D1 é o Rust: `codev_project_home` (a pasta por omissão:
a primeira que existe de `~/Projects`, `~/projects`, `~/Code`, `~/code`, `~/workspaces`, `~/src`, senão `~/Projects`) e
`codev_project_create(home?, name, files, request?)` — o nome do Novo projecto (`check_project_name`), `-2`, `-3`… quando ocupado
(nunca uma pasta com ficheiros), os ficheiros que a janela tinha na memória com os limites do carregador, `git init` em
`main` (commit `chore: scaffold` só com ficheiros), auditado (`codev`/`project.create`) antes e com o resultado. Testes:
`cargo test -p dxtutor-ide --lib codev_project grants::` e o passo `codevProject` do auto-teste.
- **D2, o fluxo** (`domain/auto-project.ts`, `application/auto-project.ts`, `infrastructure/auto-project.ts`,
  `ui/auto-project-view.ts`): o `chat` do `codev/index.ts`, quando ao agente só falta a pasta
  (`agentGateway.missing() === "folder"`), chama o `autoProject.prepare` — `codev_project_intent` (o modelo LEVE do
  fornecedor, ou a regra sem modelo; uma `/comando` precisa sempre), `codev_project_create` com os ficheiros da memória
  (`memoryFiles`: fora o `learn/`), `DXR.open` e a espera pelo agente — e continua no agente com
  `send(q, images, {echoed: true, text: continuation(…)})`: a pessoa vê o pedido uma vez, o modelo recebe-o com a pasta e
  a conversa de antes. Uma pergunta solta vai ao chat sem ferramentas sem criar nada. Os `/backlog`, `/project`,
  `/plano`, `/debug` e `/pricing` passam pelo `codevEngine.autoProject(q, rerun)`. A pasta dos projectos da pessoa é o
  `dx.codevProjectsHome` (vazio = a do Rust). Testes: `tests/codev.auto-project.test.ts` e o passo `codevAuto` (nunca um
  modelo pago: o Ollama local ou a regra; o turno do agente não corre).
- **D3, nunca em silêncio** (`domain/engine-reason.ts`, `ui/engine-reason-view.ts`): o `missing()` do caso de uso do
  agente junta ao do gateway o `tools` (o modelo sem tool calling nativo). Quando o `chat` recua para o chat antigo, a
  razão diz-se UMA vez por conversa (`makeNoticeOnce`, zerado no `agentReset`), a seguir à mensagem e antes da resposta,
  com o botão que a resolve (`engine-fix`: `pickModel`, ligar o agente — tira a flag `dx2.codevLegacy` —, abrir uma
  pasta; o browser não tem botão). As recusas dos `/comando` (`/plano`, `/backlog`, `/project`, `/debug`, `/pricing`,
  `/comandos`, `/reverter`, `/retomar`) usam o `codevEngine.whyNot(cmd)` — os textos antigos «precisa da app desktop, com
  uma pasta… e um provedor…» saíram. O `/project` confere o `.dxtutor/backlog.json` (FS da página, senão
  `read_text_file`; só «não existe» conta como falta) antes de abrir a sessão: sem ele, o cartão manda ao `/backlog`
  (`engine-prefill`) sem gastar um turno. A pasta dos projectos está nas Definições, só no desktop (inserida a seguir
  aos provedores por DOM, para o golden do browser não mudar): `codev_project_home`, «Mudar…» (`pick_folder` → o
  `dx.codevProjectsHome`; a autorização continua a ser do diálogo nativo na 1.ª criação) e «Usar a por omissão». Testes:
  `tests/codev.engine-reason.test.ts`, `e2e/codev-engine-reason.e2e.ts` (browser) e o passo `codevAuto` (o `/project`
  sem backlog, o Co-Dev antigo e o «Usar o agente», a secção das Definições).
- **D4, um projecto novo com uma pasta aberta**: o `chat`, com o agente disponível, reconhece a frase EXPLÍCITA de um
  projecto novo (`wantsNewProject`, só regras: nunca um modelo a cada mensagem) e chama o `prepare(q, {beside})` — o
  projecto nasce vazio na pasta dos projectos (nem os ficheiros da pasta aberta nem a conversa vão com ele), abre-se
  (depois do `flushSave`) e o agente recebe o pedido com o `besideContext`. Com Co-Devs a trabalhar na pasta aberta
  nada se cria (abrir outra pasta tirava-lhes o chão). **GOTCHA:** a sessão do agente guarda a pasta em que nasceu
  (`sessionRoot` no `agent-chat.ts`): antes, abrir outra pasta a meio da conversa deixava o agente a trabalhar na
  antiga, porque a chave da sessão era só fornecedor+modelo. A barra Sessions é da pasta aberta: a conversa anterior
  retoma-se reabrindo a pasta dela (`/retomar`). Testes: `codev.auto-project.test.ts`, `codev.agent-chat.test.ts` e o
  passo `codevBeside`.
- **D5, o 1.º pedido já dá código**: o projecto que o Co-Dev cria nasce do pedido, por isso o contexto do IDE
  (`FIRST_REQUIREMENT` em `domain/auto-project.ts`) diz ao agente que o pedido é o RF-1: escreve-o, pede o `work.bind`
  (a pessoa aprova) e constrói no mesmo turno. **GOTCHA:** sem isto, a porta guiada (E4) parava o 1.º turno a perguntar
  o que o pedido já dizia, e o projecto ficava só com o `Cargo.toml` (medido ao vivo a 2026-12-20). A porta não mudou.

- **As fases ligadas** (ADR-0024 N4): a fase de um projecto que nasceu de um pedido lê-se sempre dos ficheiros e do Project, nunca da
  conversa. A regra é pura (`tutor_board::project::phase`); quem lê é o `codev_project/phases.rs` (`codev_project_phase`).
  - **A ordem:** sem requisitos, ou com erros do `spec.check` → `spec`; especificação sem erros → `backlog` (as lacunas não travam);
    rascunho válido → `project`; Project com issues → `build`, que não propõe nada: o cartão dá lugar ao do arranque (N5, abaixo). Sem brief não há fase.
  - **Um programa pequeno não tem fases:** um só requisito e sem `docs/spec/README.md`. Ao segundo requisito passa a produto sozinho,
    por isso o tamanho da N3 não precisa de ficar gravado.
  - **O cartão** (`application/phases.ts`, `project-phase`): só entre turnos; relê-se no fim de um turno, ao abrir uma pasta, numa
    conversa nova e quando o Project nasce. O botão relê a fase antes de começar e abre uma conversa própria (`codevSessions.phase`).
  - **As respostas:** a mensagem que se segue a uma pergunta do agente, ou as escolhas do cartão dela, vão para as Respostas do brief
    (`codev_project_answers`) antes de o turno começar. Um `/comando` ou uma mensagem do dxtutor (`own`) não é resposta. Com issues no
    Project já não se guardam.
  - **O brief vai com a fase:** `/spec`, `/backlog` e `/project` levam-no a seguir às instruções (`phases::note`, até 16 KB), no agente
    v2 (`turn.rs`) e no da conta (`acp_tools::recipe`).
  - Testes: `phase` no `tutor-board`, `answer` no `tutor-brief`, `codev_project` no `dxtutor-ide`, `codev.phases.test.ts`,
    `codev.engine-reason.test.ts` e o passo `codevPhases`.
- **O arranque** (ADR-0024 N5): entre o Project criado e a primeira issue de produção há cinco condições (`tutor_board::project::kickoff::Step`),
  e falta sempre a primeira da lista: a stack aceite, o esqueleto, as verificações gravadas, o commit, as verificações a passar.
  - **Quem o tem:** um projecto com brief que não é um programa pequeno e cujas issues estão todas por começar. A linha nasce em `kickoffs`
    (só desta máquina, não vai no ficheiro do quadro) e, cumpridas as cinco, acaba de vez. Apagar o brief depois não o salta.
  - **A recusa é do armazém** (`move_check`, código `kickoff`, sem motivo que a salte). Quem começa trabalho lê primeiro o projecto com
    `codev_project::kickoff::allow`: o turno do agente v2, o agente da conta, `project.start`/`project.next`, a worktree e o quadro.
    Uma forma nova de começar uma issue chama-o também. Só a issue do esqueleto passa.
  - **O que conta como cumprido** (`src-tauri/src/codev_project/kickoff.rs`): a stack é o texto do ADR que a pessoa aceitou (o hash): um
    estado «aceite» escrito pelo modelo não chega, e mudar o ADR pede outra aceitação. O commit tem o ADR e o manifesto. A corrida vale para
    o commit e para as verificações com que correu.
  - **As verificações correm onde corre a porta de integração:** uma worktree limpa do commit (`gi::clean_checkout`). Por isso as propostas
    instalam as dependências primeiro e não usam o `.venv` da pasta.
  - **O modelo de esqueleto só acrescenta** (`tutor_scaffold::write_missing`): nunca escreve por cima, deixa os ADRs do projecto, completa o
    `.gitignore` e não segue uma ligação para fora da pasta.
  - Testes: `kickoff` no `tutor-board` e no `dxtutor-ide`, `tutor-scaffold`, `codev.start.test.ts`, `project.test.ts` e o passo `projectStart`.
- **A triagem do pedido** (ADR-0024 N3): o `codev_project_intent` diz também o tamanho (`small`, `product`, `unsure`) e o motivo,
  na mesma chamada ao modelo leve; sem modelo, ou com um tamanho que não se lê, decide a regra (`codev_project/triage.rs`:
  termos pt e en, com «sem …»/«without …» a negá-los). Só escolhe por onde se começa: nenhuma porta muda.
  - **Pequeno:** o `FIRST_REQUIREMENT` de sempre. **Produto:** o pedido vai como `/spec <pedido>` (o backend expande-o), com
    `PRODUCT_FIRST`. **Em dúvida:** o cartão pergunta antes de a pasta nascer; o que a pessoa escreve entretanto junta-se ao
    pedido e ao brief (`autoProject.add`). Uma conversa nova larga a pergunta (`alive()`), senão o caso de uso ficava ocupado.
  - **Mudar** (`project-size` no cartão): cancela o turno em curso, espera que pare e manda o pedido inteiro outra vez na mesma
    conversa (`resized`). Não se usa a mensagem a meio do turno: o `/spec` só se expande no início de um, e os agentes da
    conta não a têm.
  - **Limites:** um `/comando` não se tria; o tamanho não fica gravado (a N4 lê a fase dos ficheiros).
  - Testes: `cargo test -p dxtutor-ide --lib codev_project`, `codev.auto-project.test.ts`, `codev.engine-reason.test.ts` e o
    passo `codevTriage`.
- **O brief do projecto** (ADR-0024 N2, `crates/tutor-brief`): o `codev_project_create` recebe o pedido e escreve
  `docs/spec/brief.md` (Pedido, Respostas, Suposições, Decisões), na língua da interface e lido nas duas, com os segredos
  mascarados (`codev_project::write_brief`), no primeiro commit. O pedido vai em citação (`> `): nenhuma linha dele é lida
  como secção.
  - **O modelo não muda o Pedido nem as Respostas** (`tutor_brief::check_write`): recusado ao planear (`edit`, `write`,
    `edit_lines`), no `hunks::apply` (a última porta, para qualquer bloco aceite), nas duas formas de escrever de um agente
    da conta (`EditorWrites::write` e `review_edit`, sem perguntar à pessoa) e no que um comando escreveu ou apagou
    (`bash_review::refuse_brief`, que repõe o ficheiro). Um caminho de escrita novo do modelo passa por uma destas.
  - **No prompt de cada issue** (`{{brief}}`, `tutor_brief::block`): marcado como dados, até 2 KB; cortam-se as respostas
    mais antigas, depois as decisões e o fim do pedido, nunca uma suposição em aberto, e o corte diz-se.
  - **`spec.check`:** `ASSUMPTION_SETTLED` (lacuna) quando uma suposição nomeia um requisito que já existe; só vê o que
    nomeia um id, e se os dois se contradizem decide quem lê.
  - **Limites:** quem escreve as Respostas é a N4. Sem revisão de blocos (a CLI, a TUI) um comando de shell ainda o pode
    mudar, e o chat antigo sem ferramentas escreve como a pessoa.
  - Testes: `cargo test -p tutor-brief`, `brief` no `tutor-agent`, no `tutor-board` e na app, e o passo `codevBrief`.

- **Sem pasta aberta, nunca «o workspace está vazio» (2026-12-22).** **GOTCHA:** o chat sem ferramentas (`live-chat.ts`)
  dava ao modelo o FS da página como «Ficheiros do workspace» e um `list_files` sobre ele; na app desktop sem pasta
  aberta (a pasta não abriu no arranque) a lista vinha vazia, o modelo concluía que o projecto estava vazio e sugeria
  `cargo new`. Agora, com `noFolder()` (desktop e `diskRoot()` nulo), o modelo lê `NO_FOLDER_RULE` e o
  `list_files`/`read_file` dizem `NO_FOLDER_TOOL`; a pergunta solta sem pasta mostra uma vez a razão «folder» (com o
  botão de abrir a pasta). Com uma pasta aberta nada muda: o `list_files` lista-a.
- **O `/project`, o `/debug`, o `/reverse`, o `/compact` e o `/mcp` nunca criam uma pasta** (`mayCreateFolder` em `domain/auto-project.ts`): o `/project` lê
  o `.dxtutor/backlog.json` do projecto aberto, que uma pasta nova nunca tem — antes, sem pasta, `/project criar o
  projecto e o backlog` dava o nome a uma pasta nova (`~/Projects/backlog`), abria-a e dizia a seguir que faltava o
  backlog; o `/debug` depura o código que lá está, e uma pasta nova é vazia, tal como o `/reverse` (código que já
  existe) e o `/compact`/`/mcp` (a conversa aberta), que chegam pelo `chat` e não pelo `autoProject`. Sem pasta, o cartão `whyNot` manda abrir a
  pasta. O `/backlog`, o `/plano` e o `/pricing` continuam a poder criá-la (D2).
- **Quem respondeu de facto.** O amostrador do desktop (`pickProv` em `platform/desktop/llm.ts`) recua para outro
  fornecedor quando o escolhido não tem chave ou está desligado; o agente v2 (e o `/backlog`, `/project`…) usa SEMPRE
  o escolhido. O cartão dizia «claude ao vivo» quando quem respondia era o Ollama, e o `/backlog` a seguir pedia a
  chave do Claude: agora o cartão leva a nota `answered-by` (`ui/live-chat-messages.ts`) com quem respondeu e qual
  precisa da chave. Testes: `tests/codev.live-chat-folder.test.ts`, `tests/codev.auto-project.test.ts` e o passo
  `codevAuto` (o `/project` sem pasta não cria nada).

### Mapa de agentes (`domain/agent-map.ts`, `application/agent-map.ts`, `ui/agent-map-view.ts`)

O chip «● N agentes» do compositor abre um modal com a sessão da conversa (raiz, à esquerda) e os seus agentes
(à direita). O modelo é «sessões e os seus sub-agentes»: a loja ouve o `codev-agent://event` de TODAS as sessões
(a conversa só segue a sua) e pede `codev_agent_live` ao abrir; numa sprint, cada Co-Dev de uma issue é uma
sessão-agente com os sub-agentes por baixo. O progresso de um `task` chega como `{kind: "subagent", call, step}`
(`tutor_agent::tool::SubagentStep`: `started`/`tool_start`/`tool_result`/`usage`), emitido pelo loop porque o
`Task` diz `reports_progress()`; o resultado da chamada continua a ser o relatório. Só no desktop; os goldens
não mostram o compositor. Testes: `tests/codev.agent-map.test.ts`, `cargo test -p tutor-agent --test flow`.
