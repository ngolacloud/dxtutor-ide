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
| G1 | Compositor do Co-Dev: anexar `@symbol`, `@test`, `@issue`, `@commit` e `@terminal` (HARNESS-04) | por fazer |
| G2 | Quem usa esta função, por cima dela no editor, com o `symbol_relations` que o backend já tem (SCM-02) | por fazer |
| G3 | Commit Graph: procurar e filtrar; arrastar um ramo para merge ou rebase, com a aprovação do costume (SCM-03). Medir primeiro o que o `scm/graph-screen.ts` já faz | por fazer |
| G4 | `git bisect` assistido, com o comando de teste do projecto | por fazer |
| G5 | Project: a sprint na barra de estado, as vistas Daily e Team & pairs, o planning poker (PROJ-05, PROJ-06) | por fazer |
| G6 | Cobertura dos testes: `cargo llvm-cov`, `c8`, `coverage.py`, `go test -cover` (TEST-03) | por fazer |
| G7 | Testes: `cargo nextest`, etiquetas, os artefactos do Playwright, e a repetição pelo vigia de ficheiros do backend (TEST-02) | por fazer |
| G8 | Latências dos benchmarks: `criterion`, `go test -bench`, `k6` | por fazer |
| G9a | «Under the hood (real)»: os tokens e a árvore sintáctica ligados às linhas, em Rust (`proc_macro2` + `syn`) e Python (`tokenize` + `ast`) (VIZ-03) | em PR (2026-12-23): `tutor-eval syntax` 5/5, `hood.test.ts`, passo `hoodSyntax` do auto-teste |
| G9b | O bytecode da JVM (`javap -c`) — provar numa máquina com um JDK | por fazer |
| G9c | Visualizador: a linha temporal das threads (VIZ-04) | em PR (2026-12-23): «Threads over time» no traço de execução, Python e Rust. ui:test 2409/2409; cargo test do `tutor-eval` e da app; os `trace_*` reais na máquina e no Docker; passo `traceThreads` PASS; checklist ao vivo não se aplica (`docs/areas/codereview.md`) |
| G9d | Visualizador: o heap real (VIZ-03) | em PR (2026-12-23): o cartão «Heap» no traço de execução, Python e Rust; o traço do Rust deixa de perder as variáveis com referências e valores movidos. ui:test 2412/2412; cargo test do `tutor-eval` e da app 981/981; os `trace_*` reais na máquina e no Docker; passo `traceHeap` PASS; checklist ao vivo não se aplica (`docs/areas/codereview.md`) |
| G10 | Flame graph com o `perf` | por fazer (**dono**: autorizar o `perf` na máquina) |
| G11 | Logs ao vivo das clouds; Pulumi, CDK e o `what-if` do Azure (OPS-02) | por fazer (**dono**: contas reais) |

## Critério de pronto

As secções «Por fazer» do `UI-AUDIT.md` vazias ou com a razão escrita.

## Validação ao vivo

Só a G10 e a G11 precisam de máquina ou de conta.

## Riscos

Refazer o que já existe: cada fatia começa por procurar no código, porque o levantamento é de Novembro.
