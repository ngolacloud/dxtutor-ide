# Multi Co-Dev: plano paralelo, sessões, worktrees, porta de integração e autonomia

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (várias sessões Co-Dev, worktrees por issue, revisor, porta de integração, autonomia e PRs). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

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
- **De que issue é** (ADR-0022 W1): o ficheiro `dxtutor-issue`, na pasta git da própria worktree, guarda a chave e o id. Uma
  worktree feita para outra issue que tinha a mesma chave é recusada, com o id dela; uma de antes ganha a marca ao ser usada.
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
`met` a cada critério, com evidência, para esse candidato e esses critérios (ou, desligado, uma pessoa reviu-o); (3) a aprovação funcional existe e foi
dada para os critérios de agora (`issues.functional_criteria`, migração 19). Qualquer mudança de uma ponta, das
verificações ou dos critérios torna a revisão velha (`stale_*`); sem verificações (`none_set`) nunca abre.
- **O candidato** (`tutor_eval::gitwork::integrate`): o ramo da issue fundido na ponta do ramo por omissão — o que a
  pasta do projecto tem em uso — sem tocar em nada (`git merge-tree --write-tree` + `commit-tree`, pais: base e
  cabeça), guardado em `refs/dxtutor/review/<KEY>`; conflito = os ficheiros e nada mais. Destacado numa worktree
  temporária em `app_local_data_dir/integration/<repo>/<KEY>` (removida no fim da revisão, é da app).
- **«Pedir revisão»** (`codev_review_request`, caso de uso `src-tauri/src/codev_review.rs`, com o revisor, a integração e os riscos aceites em `codev_review/`): só o plano aprovado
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
- **O revisor procura defeitos (ADR-0021 R1).** O `review_verdict` exige também `findings` (`[]` quando nada; ≤ 30):
  gravidade, tipo (`bug`, `gap`, `test`, `design`), ficheiro e linhas verificados no candidato, o que está errado, o
  cenário. `high` só num `bug` ou `gap` e com cenário (`integration::review_findings`); fecha a porta (código `defects`),
  pára a autonomia, e o «Process» da issue di-lo (`DEFECT_HIGH`). Os outros só se mostram, no painel e no corpo do PR. Um
  veredicto de antes tem `findings: None`: não bloqueia e o painel diz que ninguém procurou. Esforço alto e 40 passos.
  Testes: `cargo test -p tutor-board integration`, `cargo test -p dxtutor-ide codev_review codev_autonomy`,
  `tests/integration.test.ts` e o passo `reviewFindings` do auto-teste (o `gemini` falso a rever).
- **Os achados têm destino (ADR-0021 R2).** `tutor_board::project::followup` (nunca uma `Op`: a UI não pode dizer que uma
  revisão devolveu uma issue) e `codev_review/followup.rs`. **Devolver** (`codev_review_return`): os `high` (defeitos e
  segurança do revisor) da revisão mais recente, só com o ramo na ponta revista e uma vez por revisão; a issue volta a
  `progress` e o texto vai no próximo pedido (`IssueData.returned`) e, com a sessão aberta, numa mensagem
  (`codev-sessions.tell`: entra no turno ou começa um). `MAX_ROUNDS` = 2; a terceira bloqueia-a; desbloquear ou integrar
  recomeça a conta (`review_returns.cleared`). **Abrir issues** (`codev_review_open_issues`): uma por achado que não é
  `high`, no backlog, sem critérios, com a ligação `found_in` à de origem. O mesmo achado (tipo, ficheiro e as mesmas
  palavras, ou 60% delas com 4 em comum; as linhas não contam) nunca abre duas, nem depois de apagada
  (`finding_issues`). Os textos passam pelo `Redactor` antes de se gravarem. Migração 28; as duas tabelas ficam na
  máquina. GOTCHA: no auto-teste devolve-se pelo comando, porque o botão, sem sessão, começa o Co-Dev com um modelo.
- **O interruptor do revisor e a revisão de uma pessoa (ADR-0021 R3).** `tutor_board::project::reviewer` (nunca uma `Op`) e
  `codev_review/person.rs`, que não recebe um `By`: a autonomia não tem caminho para aqui. **O interruptor**
  (`codev_reviewer_set`, tabela `reviewer_switch`, migração 29, só nesta máquina): por projecto e por sprint, e a escolha da
  sprint ganha; sem escolha está ligado. Desligar pede um motivo; com pessoas no `team.json`, PO ou Tech Lead. **Desligado**, o
  plano a aprovar acaba com a linha `PERSON_LINE`, nenhum modelo corre e a revisão com tudo verde fica em `awaiting_person`.
  **A revisão da pessoa** (`codev_review_person`, `integration_reviews.person`): só da revisão mais recente, com a porta a
  dizer que espera; developer, Tech Lead ou Arquitecto, nunca o `assignee` (sem pessoas, quem está ao teclado). Códigos da
  porta: `awaiting_person`, `person_ok`, `person_refused`, e `turned_on`/`turned_off` quando o interruptor mudou depois da
  revisão (pede-se outra vez). A autonomia pára em `awaiting_person` e segue no gatilho `person_reviewed`. GOTCHA: um agente
  da conta que não arranca não trava o pedido com o revisor desligado. Testes: `cargo test -p tutor-board reviewer
  integration`, `-p dxtutor-ide codev_review codev_autonomy`, `tests/integration.test.ts`, passo `reviewerSwitch`.
- **O revisor num agente da conta (ADR-0010 G2c, `codev_review/account.rs`):** com `account`, o plano aprovado ganha a
  linha do comando exacto do agente e só o `request_on_account` o corre; o agente corre na worktree temporária SÓ de
  leitura (`acp_host::start_reviewer`, `Wires.read_only`: escritas e permissões recusadas pelo anfitrião, auditadas)
  e devolve o veredicto num bloco ```json, verificado pelo MESMO `ReviewVerdictTool`. GOTCHA: a evidência verifica-se
  contra o commit do candidato (objectos git), nunca contra os ficheiros da worktree — um agente que escrevesse lá
  apesar da recusa não muda o que conta. A autonomia (fase 5) nunca usa o agente da conta: ninguém aprova o comando.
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
  porta aberta; `integrate` e `pr` excluem-se), e `follow` (ADR-0021 R2: depois de uma revisão, pedida por quem for, abre as
  issues e devolve os graves; quem fala com a sessão é a UI, e sem sessão aberta pára em `returned_no_session`; só a
  devolução conta para o limite; quem já tinha uma delegação não a ganha), 1–168 h, revogável. Quem pode: `roles::delegation_check` (issue: o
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
