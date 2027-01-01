# Project: /backlog, /project, métodos e métricas

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`tutor_board::project`, métodos (Scrum/XP/Kanban), relatórios e insights). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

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

## O quadro (`ui/view.ts`, 2026-12-22)

- **A barra:** procura e filtros à esquerda (o que se vê), «Group by» num controlo segmentado à direita (como se vê) e o
  «Sync commits» discreto. Cada grupo quebra inteiro. Sem issues não há barra nem contagem: só o passo seguinte, ao centro.
- **O cartão marca só o que foge ao normal:** a prioridade média e os «0 dias» não aparecem; o tipo está no ícone, sem
  risca lateral. Os textos novos nascem no `ui/board-messages.ts` (o `view-messages.ts` só tem os que vieram do motor).

## O backlog, o planeamento e os relatórios (2026-12-23)

- O nome da secção (`.pj-sec`) é o texto em destaque; os números ao lado ficam em cinzento. Só os botões que decidem são laranja.
- «ready» aparece só numa issue em To Do: depois disso já não decide nada. As etiquetas são um fundo leve, sem moldura, e num
  cartão estreito passam para a linha de baixo.
- Os gráficos vão dois a dois; uma barra tem no máximo 32 unidades e, no Velocity, o feito é verde como na legenda (`legendRow`).

## O painel da issue (`ui/issue-view.ts`, 2026-12-22)

- **Ao lado do quadro, nunca por cima:** o `.pj` é um contentor CSS (`pj`). Até 1200 px com o painel aberto as colunas
  empilham-se (o nome vem do `data-label`; uma coluna vazia continua a aceitar um cartão largado); até 600 px o painel
  ocupa o separador e fechá-lo devolve o quadro.
- **Do que importa para o que raramente se lê:** estado, título e passo seguinte; descrição; critérios; processo; e o
  resto em secções recolhidas (`fold`), cada uma com um resumo de uma linha e uma frase de contexto. Um campo novo entra
  numa secção, não solto no painel.
- **Um critério aparece uma só vez**, com a resposta e a prova do Co-Dev juntas pelo TEXTO (`domain/criteria.ts`), nunca
  pela posição; uma resposta a um critério que mudou fica à parte.
- **As secções guardam o estado entre pinturas** (`data-sec` + `data-was`, em `makeProjectView`), por issue: uma secção
  nova precisa de um `data-sec` único.
- Testes: `tests/project.issue-panel.test.ts`, `tests/project.test.ts`, `e2e/project.e2e.ts` e `e2e/acceptance.e2e.ts`.

## Os testes ao entrar em Testing (`src-tauri/src/issue_tests.rs`, 2026-12-22)

- Um `move` da pessoa para `accept` chama o `project_test_issue` (`projectService.move`, depois de gravar o editor): as
  verificações obrigatórias do Project ou o comando detectado correm onde o ramo da issue está aberto. Passou = fica;
  falhou ou **não há testes** = `TestsRun` com `passed: false` (Em curso; à segunda, bloqueada); tempo esgotado ou ramo
  não aberto = volta a Review com o motivo, porque nada se sabe dos testes. Uma excepção com motivo ao mover não salta os testes.
- Quem a mover entretanto fica com o que escolheu, menos em Done: aí o resultado conta na mesma.
- A porta de integração leva a issue a `accept` pelo store, com as suas próprias verificações: não passa por aqui.
- Provas: `issue_tests::tests`, `tests/project.test.ts`, passo `projectTesting` do auto-teste.

## Os commits ligados às issues (ADR-0014, Q3 fases 2 e 3)

- **Pelo ramo** (`project_link_head(root)`, `board.rs`): depois de cada commit do desktop (`scmDesktop.commit`: o pane,
  Ctrl+Enter, os auto-commits) a UI manda só a pasta; o Rust lê o `HEAD` e o ramo e liga o commit às issues que o
  assunto nomeia, às que o nome do ramo nomeia (`feature/DXT-12-…`, qualquer caixa) e à que tem esse ramo registado.
  **Um commit nunca cria o Project** (`ProjectStore::link_commits_if_project` lê primeiro; sem Project, `None`). O
  `Commit.branch` é opcional: o «Sync commits» liga só pelo assunto, como antes. Os commits dos outros caminhos ligam-se
  pela mesma regra (P2b do ADR-0014): o «Commit» da faixa do Co-Dev numa worktree (`codev_worktree::commit` →
  `board::link_commit`, com o ramo da worktree) e o Composer e as lanes (`project_link_head(root, lane)`: com uma lane,
  o Rust lê a ponta e o ramo dela em vez do `HEAD`).
- **Os ficheiros da issue** (`gitwork::commit_files_under`, `git show --name-only --relative`): o prompt da issue lista,
  depois dos change sets do Co-Dev, os ficheiros que os commits ligados mudaram de facto, relativos ao projecto e só
  os dele (no workspace H2); fora de um repositório, ou com um commit desconhecido, nada. Os testes por issue já vinham
  dos commits ligados (o Process).
- **O componente do Studio** (P4a, Q3 fase 4): `issues.component` (migração 25, que copiou a linha «Componente do
  Studio: …» das descrições antigas e as deixou como estavam). Preenche-o o `/backlog` (`DraftIssue.component`) ou o
  campo «Component» do painel (`update_issue`); vai no bloco «Ligações da issue» do prompt. É um nome livre: o desenho
  vive fora do Project (Q6).
- Testes: `cargo test -p tutor-board` (ramo, ramo registado, assunto, sem Project), `cargo test -p dxtutor-ide --lib
  board:: issue_prompt` (repositórios reais), `cargo test -p tutor-eval gitwork::`, `tests/project.test.ts` e o passo
  `projectLinkHead` do auto-teste.

## Cada método muda as regras, e o Co-Dev segue-as (Project, Board B)

As regras vivem no Rust: `tutor_board::project::methods` (puro: defaults por método, a mudança de método,
`is_test_change`) e o `move_check`/`capacity_rule`/`tdd_gap` do `project/mod.rs`. Toda a regra é ultrapassável com
um motivo, gravado como `override` («excepção (código): motivo») na actividade da issue.
- **O que a actividade diz é código, não frase** (ADR-0023 T4): `project/said.rs` (`Said`, os textos en/pt ao lado). O `log`
  recebe um `Said` (ou texto simples, para o que uma pessoa escreveu e o que não tem língua); a coluna `activity.said`
  (migração 27) guarda os códigos em JSON e a `note` a frase em inglês, para uma app antiga; o `detail` diz a nota na
  língua da interface. Um nome de `Said` fica gravado: nunca se muda, só se acrescentam. Código nenhum lê a nota: um teste
  que falhou é `Activity::failed_tests` (que ainda reconhece as notas antigas em português). As recusas das regras são os
  mesmos `Said` (`Broken`). Testes: `cargo test -p tutor-board said::`, `the_activity_is_read_`, `the_reports_count_`, e o
  passo `project` do auto-teste.
- **O que falta para Ready também é código** (ADR-0023 T5): `project/lack.rs` (`Lack`). `Issue.missing`, `LeftOut.missing` e o `notReady` do
  `/project` chegam à página como `{code, what, text}`; quem decide compara o `code` (`approval`, `dorItem`…), nunca o `text`.
  Os outros erros do store estão em `project/text.rs`, e os dos comandos (com as recusas por papel) em `src-tauri/src/board/text.rs`.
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
  como a `dod_done`): entra na prontidão (`Lack::DorItem`) e na saída de To Do.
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

## A sprint na barra de estado, o Daily e a «Team & pairs» (ADR-0018 G5a, 2026-12-23)

- `tutor_board::project::team` (só leitura, puro sobre o Project e o registo de actividade): `sprint_now` e `compute`. Os
  comandos `project_sprint` e `project_team` usam o `read`, que **nunca cria um Project**: a barra de estado pergunta em
  cada pasta aberta.
- Uma issue é do responsável e do par que tem AGORA. O histórico de pares não existe na base: contam-se issues
  partilhadas, e a vista di-lo. Sem responsável fica num grupo sem nome, nunca com quem moveu o cartão.
- O período é da UI (`domain/team.ts::spanStart`, no fuso da pessoa): desde o último dia útil, ou 7 dias.
- `#st-sprint` (`ui/sprint-status.ts`) só existe com uma sprint a decorrer. Relê-se com o Project, ao mudar de pasta e
  quando a janela volta (os dias que faltam mudam de um dia para o outro).
- Testes: `cargo test -p tutor-board project::team`, `tests/project.team.test.ts`, passo `projectTeam` do auto-teste.

## O planning poker (ADR-0018 G5b, 2026-12-23)

- **O segredo é a ordem das mensagens** (`application/poker.ts`): `voted` diz só «já votei»; o `value` sai quando os DOIS
  votaram. Um `value` que chega antes do meu voto não se guarda. Votar outra vez é uma ronda nova (`id`), e uma mensagem de
  outra ronda não conta.
- O anfitrião tem o Project: só ele abre a votação e grava (`update_issue`, com as regras da capacidade). O convidado vota no
  `#pj-poker`, um modal fora do separador, e só recebe o `topicOf` (título, descrição cortada, critérios).
- As mensagens `poker` passam pelo `parsePeerMsg`, com limites de tamanho; a ponte é o `pairState` (`pokerOut`/`onPoker`/`changed`).
- As issues parecidas (`domain/poker.ts::similar`) são uma referência, não uma regra. A dois só aparecem depois dos votos.
- Testes: `tests/project.poker.test.ts`, `tests/pair.protocol.test.ts`, `e2e/project.e2e.ts`, passo `projectPoker` do auto-teste e o
  passo `poker` do `scripts/pairtest.sh` (duas instâncias reais).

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

## O Project num ficheiro: `.dxtutor/board.json` (ADR-0014 P5)

- `tutor_board::project::portable` lê as colunas das tabelas pelo esquema: uma coluna nova vai sozinha; uma TABELA nova tem
  de entrar em `TABLES` (vai no ficheiro) ou em `LOCAL_TABLES` (fica nesta máquina), senão um teste falha. Uma coluna
  com JSON entra no `JSON_COLUMNS`.
- O ficheiro não é de confiança: o `parse` verifica-o inteiro antes de tocar em nada, e o que ele decide (verificações
  obrigatórias, porta guiada, aprovações funcionais) aparece no diálogo. Um campo novo com esse peso entra no `ImportPreview`.
- Importar SUBSTITUI o Project numa transacção e só na versão que a pessoa viu; o de agora fica em `board-backups/`, na
  pasta de dados. O `board_file.rs` mascara os segredos à saída e nunca segue uma ligação para fora da pasta.
- Testes: `portable_tests.rs`, `board_file::tests`, `tests/project.board-file.test.ts`, passo `projectBoardFile` do auto-teste.

## O id estável da issue (ADR-0022 W1, `tutor_board::project::uid`)

- `issues.uid` (migração 31): 10 caracteres de base32 de Crockford, aleatórios, feitos uma vez no `insert_issue` e nunca
  recalculados. A chave é o nome das pessoas e pode mudar; o id não. As issues de antes ganham-no da chave e da data em que
  nasceram (`of_before`): duas máquinas com o mesmo `board.json` chegam ao mesmo id. Um ficheiro com um id inválido ou
  repetido é recusado.
- Vai no `board.json`, na auditoria (`audit.issue_uid`; as linhas de antes ficam sem ele), na sessão gravada, na worktree e
  na última linha dos commits que a app faz para a issue (`Issue: SHOP-12 k7f3q9x2ma`, `board::with_issue_line`); o prompt da
  issue pede-a ao modelo para os que ele faz. O painel mostra-o ao lado da chave enquanto a issue está em actividade.
- **O ponto da situação** (`board::situation`) faz-se do que está gravado: estado, plano aprovado, tarefas do último turno,
  ficheiros, commits, última corrida de testes, revisor e critérios por confirmar. Vai no prompt de uma issue já começada
  (outra sessão, outro motor) e numa nota ao retomar. É dado, nunca pedido.
- Testes: `cargo test -p tutor-board uid portable schema`, `cargo test -p dxtutor-ide --lib situation`, passo `issueResume`.
