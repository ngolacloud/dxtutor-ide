# Quadro Tasks: backlog, sprints e kanban

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/board/` (o quadro antigo, não o Project)). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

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

## A API do quadro saiu do `window` (U7p15, 2026-12-21)

As 14 funções que o `features/board.ts` publicava (`mkIssue`, `openBoard`, `setStage`, `autoTest`, `rejectIssue`,
`dropIssue`, `newIssue`, `genBacklog`, `genBacklogIssues`, `runIssue`, `delegate`, `runSprint`, `approveIssue`,
`renderBoardView`) são **exports** do módulo. Só o **estado** continua publicado: `publish({ BL, STAGES })`.

- **Quem avalia DEPOIS do quadro** (a ordem é a do `main.ts`: o quadro é o 65.º) **importa-as**: `app/commands.ts`,
  `app/boot-steps.ts`, a ponte das boas-vindas, o auto-teste. Um import de um módulo já avaliado não muda a ordem.
- **Quem avalia ANTES** chama `services.board` **no acto**: as tarefas (49), a ponte do Co-Dev (51), o Studio (61),
  a equipa (60). Nunca por import — puxava a avaliação do quadro para mais cedo.
- **`runIssue`/`delegate`/`runSprint`/`approveIssue` exportam-se COMPOSTAS** com as políticas da U4g3
  (`runIssueCosted`/`delegateOwned`/`runSprintGuarded`/`approveExplained`), que é o que o `window` publicava. Quem
  precisa da versão base pede-a ao motor (`board/application/board-engine.ts`), não ao módulo.
- **GOTCHA-porta-trocável:** os pontos de entrada que o markup de OUTRAS features usa — `board:openBoard`,
  `board:runSprint` e o largar de `board:col` — resolvem a API **no acto pelo `services.board`**, não pela função
  local. É de propósito: era o `window` que dava esse ponto de troca, e é lá que o `tests/app.actions-wiring.test.ts`
  a substitui para ver que argumentos lhe chegam. Quem mexer nesses três handlers e os ligar à função local parte
  esse teste.
- Os `decoratedRunIssue`/`decoratedApproveIssue`/`decoratedDelegate`/`decoratedRunSprint` da ponte **saíram**: liam
  `window.X` no acto porque o monólito (app.ts/v5/v6) decorava estes nomes, e desde a U4g3 as políticas compõem-se
  no `features/board.ts` e mais ninguém decora. As arestas internas chamam as compostas directamente.
- **Os testes** lêem o módulo, não o `window`: `BMod = await import("../src/features/board")` depois do `bootApp()`
  (`board.golden`, `board.persist`, `team.r3c`). O `w.BL` continua a valer enquanto o estado for publicado.

### O estado do quadro saiu do `window` (U7p18, 2026-12-21)

O `BL` (o backlog) e o `STAGES` já não estão no `window`: são exports do `features/board.ts` e entradas do
`services.board`. O `BL` é um **objecto que o módulo muta** — quem o importa vê sempre o backlog a sério, é a mesma
referência que o `publish({ BL, STAGES })` punha no `window`.

- **Importam** (avaliam depois do quadro, 64): o `features/shell.ts` (o contador de issues à espera de validação, no
  badge do Tasks) e o auto-teste.
- **Lêem pelo registo, no acto** (avaliam antes): o `features/tasks.ts` (48), a ponte do Co-Dev (50) e o
  `features/team.ts` (59).
- **A ponte do quadro também lê pelo registo**, não por import: é o resíduo que importa a ponte, e um import ao
  contrário fechava o ciclo.

Com isto o `features/board.ts` **não publica nada** e saiu da lista `A9_ALLOW` do `arch-check.sh`; a função
`publish` da ponte desapareceu.

**GOTCHA-owner-nulo:** o «devolver a issue» (`tasks:giveBack`) escrevia `owner = null` através de uma fachada solta
que declarava `owner: string | null`. O domínio diz `owner?: string`, e sem a fachada o `tsc` recusa: passa a
`delete it.owner`. É equivalente, porque o `toBacklogDto` nunca guardou nenhum dos dois
(`v !== undefined && v !== null`) e os filtros comparam `=== "you"`.

## O painel Tasks lê o Project (ADR-0014 P4b1, 2026-12-23)

O painel tem duas fontes até à P4b4: as issues do **Project** em cima e as do **quadro antigo** (`BL`, `tasks.sqlite3`)
por baixo, com esse nome. Sem Project na pasta, ou com um vazio, o painel é o de sempre.

- **Quem lê é a feature `project`** (`application/task-feed.ts`, `domain/task-list.ts`), por `services.project.tasks()`;
  quem desenha é o `features/tasks.ts` (`projectTasks`). O clique vai a `services.project.openIssue(key)`.
- **GOTCHA — ler não pode criar:** o `project_load` insere o Project se ele não existir. O painel abre-se em qualquer
  pasta, por isso lê pelo `project_peek` (`ProjectStore::read`), que devolve `null`.
- **GOTCHA — nunca pôr issues do Project no `BL`:** o `board_save` grava o `BL` inteiro no `tasks.sqlite3`, e as issues
  ficavam em dois sítios. São duas listas até à migração (P4b3).
- **Quando relê:** depois de cada operação do Project na janela, ao mudar de pasta ou de projecto do workspace, e ao
  desenhar o painel se a última leitura tem mais de 2 s (o Co-Dev e a porta de integração movem issues no backend). Só
  redesenha se a lista mudou, senão o desenho e a leitura chamavam-se um ao outro.
- **As issues antigas passam para o Project (P4b3):** o `moveOldBoard` (`features/board.ts`) pede-o ao backend quando o
  `board_load` trouxe issues e os projectos da pasta já se conhecem (`workspaceProjects.ready`); não arranca com uma issue a
  correr nem com uma mudança por gravar, e enquanto dura nada se grava. O backend (`project::legacy`) lê do disco, confere e
  marca a pasta. **GOTCHA:** numa pasta marcada o `board_save` recusa: o `BL` só volta a ter issues em memória.
- **Criar vai para o Project (P4b2):** o motor do quadro tem a porta `project` (`ProjectPort`), disponível só na app
  desktop com pasta. A «Nova issue» chama `services.project.createIssue`; o «Gerar backlog» sem agente manda propostas
  (`projectInbox`) e tira do `BL` as que lá chegaram **só se chegaram todas** — senão ficam no quadro, para nenhuma se
  perder. O `mkIssue` continua a criar no `BL`: é a fábrica do auto-teste e do browser.
- **O «Quadro»** abre o Project com agente (sempre) e sem agente, excepto quando o quadro antigo ainda tem issues.
- Testes: `tests/tasks.project.test.ts`, passo `tasksProject` do auto-teste, `e2e/project.e2e.ts`.
