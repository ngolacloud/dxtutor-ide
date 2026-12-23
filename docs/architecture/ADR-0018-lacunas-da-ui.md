# ADR-0018 — As funcionalidades que o levantamento da UI deixou por fazer

- **Estado:** proposto (2026-12-21); o âmbito vem do `UI-AUDIT.md`, a ordem é uma proposta que o dono confirma
- **Data:** 2026-12-21
- **Decisor:** responsável do projecto
- **Relacionado:** `docs/v2/UI-AUDIT.md` (as secções «Por fazer»), ADR-0011 (de onde saem), ADR-0016 (o depurador)

## Contexto

O ADR-0011 acabava com a linha «as lacunas abertas do `UI-AUDIT.md`». São funcionalidades novas, não limpeza: não cabem
num ADR cuja regra é não mudar o que se vê. Em 2026-12-21 procurou-se cada uma no código. Já estavam feitas e ficam de
fora: a ligação automática dos commits às issues (#339, #355), as worktrees por Co-Dev, o SLO pelo Prometheus, o infracost,
o `pip-audit` e arrastar para o Co-Dev.

## Decisão

Uma fatia por funcionalidade, cada uma com as quatro provas. Uma fonte de dados que não existe não se inventa: diz-se o
que falta. As regras vivem no Rust; a UI nunca compõe um comando que corre.

## Fatias

| Id | O quê | Estado |
|---|---|---|
| G1 | Compositor do Co-Dev: anexar `@symbol`, `@test`, `@issue`, `@commit` e `@terminal` (HARNESS-04) | em PR #516 |
| G2 | Quem usa esta função, por cima dela no editor, com o `symbol_relations` que o backend já tem (SCM-02). Fica no FIM da linha que a define, e não por cima: a textarea do editor não deixa abrir espaço entre duas linhas. Só Rust, por nome (`file_usages`) | em PR (`feat/adr18-g2-usages`, 2026-12-22) |
| G3 | Commit Graph: arrastar um ramo para merge ou rebase, com a aprovação do costume (SCM-03). A pesquisa e o filtro já existiam desde a r23 | em PR #531 |
| G4 | `git bisect` assistido, com o comando de teste do projecto | em PR (2026-12-23): «Git: Find the Commit That Broke a Test (bisect)…», numa worktree temporária; as pontas testam-se primeiro e um commit que não corre salta-se. ui:test 2419/2419; cargo test do `tutor-eval` e da app; passo `bisect` PASS; checklist ao vivo não se aplica (`docs/areas/scm.md`) |
| G5a | Project: a sprint na barra de estado, as vistas Daily e Team & pairs (PROJ-05, PROJ-06) | em PR (2026-12-23): `tutor_board::project::team`, só leitura e sem migração. ui:test 2416/2416; cargo test do `tutor-board` e da app; passo `projectTeam` PASS; checklist ao vivo não se aplica (`docs/areas/project.md`) |
| G5b | Project: o planning poker (PROJ-05) | em PR (2026-12-23). Decisão do dono (2026-12-23): vota-se pelo PairCode, com os votos escondidos até todos votarem; sozinho, a pessoa estima e vê as issues parecidas. A carta só sai da máquina depois de os dois votarem. ui:test 2674/2674; e2e `project` e `paircode` 6/6; passo `projectPoker` PASS; `scripts/pairtest.sh` com duas instâncias reais PASS; checklist ao vivo não se aplica (`docs/areas/project.md`) |
| G6 | Cobertura dos testes: `cargo llvm-cov`, `c8`, `coverage.py`, `go test -cover` (TEST-03) | em PR (`feat/g6-coverage`); tutor-eval 413/413 com o `go` real e substitutos do jest, vitest e coverage.py; ui:test 2408/2408 sem diff de golden; e2e `testing` alargado (corre no CI) e o ecrã visto num browser; passo `testRuns` do auto-teste escrito e por correr. O `c8` não entra: os runners de JS trazem a cobertura deles |
| G7 | Testes: `cargo nextest`, etiquetas, os artefactos do Playwright, e a repetição pelo vigia de ficheiros do backend (TEST-02) | em PR (duas: ferramentas e vigia de ficheiros): tutor-eval 422/422, com o Playwright 1.66 real (sem browser); ui:test 2414/2414 sem diff de golden; e2e `testing` alargado (corre no CI) e o ecrã visto num browser; o passo `testRuns` do auto-teste vê o runner e a recusa do `test_artifact`, por correr; o nextest e o `pytest -m` só com texto de exemplo |
| G8 | Latências dos benchmarks: `criterion`, `go test -bench`, `k6` | em PR (`feat/g8-benchmarks`); tutor-eval 418/418, com o `go` e o criterion 0.5 reais; ui:test 2411/2411 sem diff de golden; e2e `testing` alargado (corre no CI) e o ecrã visto num browser; o passo `testRuns` do auto-teste vê o script do k6 e está por correr; o k6 só com a documentação |
| G9a | «Under the hood (real)»: os tokens e a árvore sintáctica ligados às linhas, em Rust (`proc_macro2` + `syn`) e Python (`tokenize` + `ast`) (VIZ-03) | em PR (2026-12-23): `tutor-eval syntax` 5/5, `hood.test.ts`, passo `hoodSyntax` do auto-teste |
| G9b | O bytecode da JVM (`javap -c`), por linha e por método, do ficheiro Java no ecrã | em PR (2026-12-23): `tutor_eval::jvm`, comando `hood_java_bytecode`. Só Java: o Kotlin não foi provado, por falta do `kotlinc`. `cargo test -p tutor-eval -p dxtutor-ide` verde, com um JDK real; ui:test 2645/2645; e2e `hood-real` 2/2; passo `hoodJava` PASS; checklist ao vivo não se aplica (`docs/areas/codereview.md`) |
| G9c | Visualizador: a linha temporal das threads (VIZ-04) | em PR (2026-12-23): «Threads over time» no traço de execução, Python e Rust. ui:test 2409/2409; cargo test do `tutor-eval` e da app; os `trace_*` reais na máquina e no Docker; passo `traceThreads` PASS; checklist ao vivo não se aplica (`docs/areas/codereview.md`) |
| G9d | Visualizador: o heap real (VIZ-03) | em PR (2026-12-23): o cartão «Heap» no traço de execução, Python e Rust; o traço do Rust deixa de perder as variáveis com referências e valores movidos. ui:test 2412/2412; cargo test do `tutor-eval` e da app 981/981; os `trace_*` reais na máquina e no Docker; passo `traceHeap` PASS; checklist ao vivo não se aplica (`docs/areas/codereview.md`) |
| G10 | Flame graph com o `perf` | por fazer (**dono**: autorizar o `perf` na máquina) |
| G11 | Logs ao vivo das clouds; Pulumi, CDK e o `what-if` do Azure (OPS-02) | por fazer (**dono**: contas reais) |

## Critério de pronto

As secções «Por fazer» do `UI-AUDIT.md` vazias ou com a razão escrita.

## Validação ao vivo

A G10 e a G11 precisam de máquina ou de conta.

- [ ] G8 com um `k6` real contra um serviço local.
- [ ] G6 com as ferramentas reais que não estão instaladas: `cargo llvm-cov`, `coverage.py` e `@vitest/coverage-v8`.

## Riscos

Refazer o que já existe: cada fatia começa por procurar no código, porque o levantamento é de Novembro.
