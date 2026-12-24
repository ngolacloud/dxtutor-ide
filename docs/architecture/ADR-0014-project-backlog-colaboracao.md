# ADR-0014 — Project, backlog e colaboração (um só backlog, exportar, PairCode)

- **Estado:** aceite em âmbito (2026-12-16); em curso desde 2026-12-17 — as fatias seguintes detalham-se quando chegar a vez
- **Data:** 2026-12-16
- **Decisor:** responsável do projecto
- **Relacionado:** `docs/v2/QUESTIONS.md` (Q3 fases 2–5, Q6, Q7), `docs/v2/RF-CODEV-STREAM.md` (L239–240, L289–291),
  `docs/v2/RF-DELONIX-PLANO.md` (L325, L344), `docs/v2/NOTAS-r23.md` §4 (L248), `docs/v2/AUDIT-harness-2.md` (L111)

## Contexto

O Project (`board.sqlite3`) é o backlog a sério; o quadro Tasks antigo (`tasks.sqlite3`, `board_load`/`board_save`,
`src-tauri/src/board.rs` ~L1161) ainda existe ao lado. A Q3 (fases 2–5) decidiu juntá-los: ligação automática dos
commits pelo ramo, ficheiros e testes por issue a partir dos commits ligados, a coluna «componente» vinda do Studio, e
um só backlog. A Q7 deixou a exportação para `.dxtutor/board.json` para depois; a Q6 (onde vivem os desenhos dos
Studios: ficheiro do projecto ou SQLite) respondeu-se em 2026-12-24 (P1). Ficaram também: os comentários do Co-Dev ancorados às
linhas do diff de um PR, os `ltAsk`/`agentStory` e os limites I8 do RF-CODEV-STREAM, os fluxos de vários agentes do
AUDIT-harness-2, e a validação do PairCode em duas máquinas.

## Decisão

1. Um só backlog: o quadro Tasks passa a ser uma vista sobre o Project e o `tasks.sqlite3` sai (com a migração dos dados
   que lá estejam, e os comandos fora da `IPC-MATRIX.md`).
2. A exportação/importação do Project para um ficheiro versionado (`.dxtutor/board.json`), reversível.
3. A Q6 decide-se no início da fatia que a toca (recomendação: `.dxtutor/` no projecto; aceite pelo dono em 2026-12-24).

## Fatias (a detalhar quando começar)

| Id | O quê | Estado |
|---|---|---|
| P1 | Q6, decidida pelo dono em 2026-12-24: os desenhos dos Studios vivem em `.dxtutor/`, versionados com o código. O do catálogo já lá estava (`studio.json`); o de arquitectura passa a `arch.json`. O que só estava no computador abre com um aviso e passa ao ficheiro na primeira alteração; o que muda no disco troca o desenho; um ficheiro que não se lê (conflito de merge) nunca é escrito por cima. A app passa a carregar `.dxtutor/` mesmo que o git a ignore: antes, dava o ficheiro por inexistente e a primeira edição escrevia-lhe por cima | feita (#597, 2026-12-24): ui:test 2774/2774, nenhum golden mudou; `cargo test -p dxtutor-ide workspace::` 11/11; auto-teste na app real (macOS): `ui`, `studio`, `archFile` (novo), `archRules` e `csp` PASS; e2e `arch*`, `boot`, `acceptance`, `csp` e `layout` 14/14; ao vivo: não se aplica |
| P2 | Q3 fase 2: os commits da app ligam-se às issues pelo ramo (`project_link_head`) | feita (#339, 2026-12-17) |
| P3 | Q3 fase 3: o prompt da issue lista os ficheiros dos commits ligados | feita (#345, 2026-12-17) |
| P2b | Os commits do Co-Dev numa worktree, do Composer e das lanes também se ligam | feita (#355, 2026-12-18) |
| P4a | Q3 fase 4: a coluna «componente» na issue (`issues.component`, migração 25): o `/backlog` grava-a, o painel edita-a, o prompt leva-a; as issues que já existiam trazem-na da descrição | feita (#403, 2026-12-21): `tutor-board` 161/161 (a migração 25 e a coluna no `/backlog`), ui:test 2177/2177, e2e `project` 2/2, auto-teste `project`, `projectLinkHead` e `codevProject` PASS numa base isolada |
| P4b1 | Q3 fase 5, ler: o painel Tasks lista as issues do Project, por estado e com os nomes do método, e um clique abre-as lá; o contador do ícone soma as que estão à espera de validação. A leitura nunca cria o Project (`project_peek`; o `project_load` cria-o). As issues do `tasks.sqlite3` ficam por baixo, como «Quadro antigo», e nada se copia de um lado para o outro | em PR (2026-12-23): `tests/tasks.project.test.ts`, `tutor-board` (`reading_the_project_of_a_folder_never_creates_it`), passo `tasksProject` do auto-teste e caso novo no e2e `project` (os dois escritos em macOS e por correr) |
| P4b2 | Escrever: «Nova issue» (painel, quadro e paleta) cria no Project; o «Gerar backlog» do Studio sem agente manda só propostas à caixa de entrada, com o contexto do desenho, e deixa de as duplicar no quadro antigo (se alguma falhar, ficam lá todas); o «Quadro» abre o Project também sem agente, a não ser que o antigo ainda tenha issues. O estado, o dono e o Co-Dev de uma issue mudam-se no Project, onde o clique a abre; os das antigas continuam no quadro antigo até à P4b3 | em PR (2026-12-23): `tests/board.project.test.ts`, `tests/tasks.project.test.ts`, passo `tasksProject` do auto-teste e e2e `project` (os dois por correr em macOS) |
| P4b3 | Migrar: ao abrir a pasta, as issues do `tasks.sqlite3` passam uma vez para o Project (o do projecto actual), numa transacção que relê cada uma e desfaz tudo se alguma ficou diferente. Título igual a uma issue que já lá está: não se duplica, ganha um comentário. Nenhuma fica Ready nem num sprint; a actividade é `imported`, que o tempo de ciclo ignora. A tabela `legacy_moved` (migração 26) marca a pasta; o ficheiro antigo só se lê e fica no disco com o que não tem lugar no Project (resultados dos testes, tokens, modelo). Se falhar, um aviso diz porquê e o quadro antigo fica como estava | em PR (2026-12-23): `tutor-board` (`project::legacy`, 4 testes), `tests/tasks.project.test.ts`, passo `board` do auto-teste (por correr em macOS) |
| P4b4 | Tirar: saem o `board_load`/`board_save` e a gravação do quadro na página, que passa a ser só memória (o browser e o auto-teste). O `BoardStore` fica, só para ler o `tasks.sqlite3` das pastas que ainda não passaram. O «Gerar backlog» com propostas que não chegaram di-lo e deixa os componentes planeados, para gerar de novo | em PR (2026-12-23), depois da P4b3: `tests/tasks.project.test.ts`, `tests/board.project.test.ts`, passo `board` do auto-teste (por correr em macOS). A passagem na app real prova-se com o passo `board` da P4b3, porque aqui já não há quem escreva um quadro antigo |
| P5 | Q7: exportar e importar o Project em `.dxtutor/board.json`, ida e volta sem perdas | em PR #513 (ui:test 2413/2413; tutor-board 173/173; passo `projectBoardFile` PASS no macOS; e2e no CI) |
| P6 | Comentários do Co-Dev ancorados às linhas do diff de um PR (a revisão de PR de infra): cada um por baixo da sua linha; os que não têm linha no diff ficam à parte; só os que a pessoa inclui entram no texto da revisão, pela aprovação de sempre | em PR (2026-12-23): testes do domínio, do serviço e da vista (`ops.pr-comments.test.ts`); falta vê-lo com um PR a sério e um modelo |
| P6b | Publicar esses comentários presos às linhas no GitHub (`gh api …/pulls/N/reviews`), com o pedido exacto na aprovação | em PR (2026-12-23): `review::submission` e `post` com um `gh` falso, `ops.pr-comments.test.ts`; falta publicar num PR a sério |
| P7a | `ltAsk`: «Perguntar ao Tutor» responde com o modelo em uso, de qualquer fornecedor (só o Claude respondia; com outro via-se a introdução do passo), pelo `codev.ask`, com o enunciado, o código e a avaliação falhada | em PR (2026-12-23): testes do domínio e da cadeia real (`learn.tutor.test.ts`); falta vê-lo na app com um curso instalado e um modelo |
| P7b | O `agentStory` sai: uma issue só chega ao Co-Dev pelo Project, com o prompt exacto e só se estiver Ready (`agentIssue`). O quadro antigo, que no desktop está sempre vazio desde a P4b4, deixa de correr issues: Delegar e Sprint dizem-no e não mexem na issue nem no git (o Sprint, sem agente, percorria a mesma issue sem fim). Saem as portas, os textos e os selectores que só o runner usava | em PR (2026-12-23): ui:test 2777/2777 sem golden mudado; auto-teste completo PASSOU no macOS (130 de 139 passos; os outros 9 saltaram-se por falta de ferramentas ou de sistema), com o passo novo `projectWork` e o `board`; e2e 11/11 (Project, arranque, língua, aceitação); checklist ao vivo não se aplica: nenhum modelo corre |
| P7c | Os limites I8, a parte das pastas sem git: o que um comando do Co-Dev escreve num projecto antes do `git init` também se revê no editor | em PR (2026-12-23): `cargo test -p tutor-agent bash_review` e o anfitrião ACP com um agente falso; ficheiros apagados, binários e mais de 30 de uma vez continuam como o comando os deixou |
| P8 | Validação do PairCode em duas máquinas | por fazer (**dono**) |

## Critério de pronto

Um só backlog (sem `tasks.sqlite3`), exportação ida e volta sem perdas, e a validação do PairCode escrita com a data.

## Validação ao vivo

- [ ] PairCode em duas máquinas na mesma rede: abrir, editar a dois, terminal partilhado, sair (o dono, com uma segunda
      máquina).

## Riscos

Perder dados ao tirar o `tasks.sqlite3`: a migração lê, copia, confere e só depois deixa de ler o antigo (que fica no
disco).
