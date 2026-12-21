# ADR-0009 — O harness do projecto: `/adr`, verificação por caminhos e as lições no repositório

- **Estado:** pronto (2026-12-17): as seis fatias feitas (#320–#325) e a skill `/adr` usada nas fatias dos ADR-0010…0015
  (cada PR com as quatro provas)
- **Data:** 2026-12-16
- **Decisor:** responsável do projecto
- **Relacionado:** [README](README.md) (a definição de «pronto»), ADR-0001…0008 (fechados nesta data), `CLAUDE.md`,
  `.claude/skills/`, `scripts/arch-check.sh`, `scripts/selftest.sh`

## Contexto

Os ADR-0001…0008 cumpriram o que decidiram, mas fecharam de maneiras diferentes: uns com a validação ao vivo escrita,
outros com «verificado no desktop» sem data, e dois (0003 e 0004) ficaram abertos com restos que já não eram da sua
área. O trabalho que falta (lacunas, defeitos, a validação ao vivo das funcionalidades de IA, a limpeza do backend)
estava espalhado por `docs/v2/*.md`, pelas notas de fim de fase e pela memória privada de quem trabalhou nele.

O que se aprendeu a errar — a worktree partilhada, o `rm -rf` que apagou um checkout, o alvo do cargo partilhado e
desactualizado, o servidor de e2e de outra sessão, o auto-teste a abrir janelas no ecrã da pessoa, o golden
regenerado para passar, o trailer de IA num commit — vive em memória privada, que só uma sessão lê. Uma sessão nova,
ou outra pessoa, repete-o.

O `CLAUDE.md` tem ~3 300 linhas; o Co-Dev lê o início (~6 KB) e o índice dos títulos, e quem trabalha no repositório
lê tudo. A parte que é regra (comandos, invariantes, o que nunca se faz) mistura-se com a descrição de cada área.

## Decisão

1. **Os ADR-0001…0008 passam a histórico** (2026-12-16). O que faltava em cada um passou para um ADR novo por área
   (0009…0016, tabela no [README](README.md)). Um ADR fechado não se reescreve.
2. **«Pronto» tem quatro provas** (testes automáticos, o passo do auto-teste na app real fora do ecrã, e2e quando há UI,
   a checklist ao vivo do dono quando precisa de conta/crédito/hardware), escritas na tabela de fatias do ADR.
3. **A skill `/adr [n]`** (`.claude/skills/adr/SKILL.md`) leva um ADR até «pronto», uma fatia por PR: lê o ADR e as
   lições, escolhe a próxima fatia, trabalha numa worktree nova a partir de `origin/develop`, verifica, acrescenta o passo
   do auto-teste, abre o PR e actualiza a tabela. Pára para perguntar ao dono quando a fatia precisa de uma decisão, de
   crédito ou de uma conta. Nunca faz merge sem o pedido do dono.
4. **As lições vivem no repositório** (`docs/harness/lessons.md`): cada uma com o que aconteceu, a regra e como se
   verifica. A memória privada guarda só o que é da pessoa (preferências, contas).
5. **A verificação escolhe-se pelos caminhos tocados** (`scripts/verify.sh`): o mesmo script para a pessoa, para a skill
   e para o CI, com `--plan` para ver o que correria.
6. **O `CLAUDE.md` fica com o que é regra** (comandos, invariantes, o que nunca se faz, o mapa das áreas) e a descrição
   de cada área passa para `docs/areas/<área>.md`, ligada do mapa.

## Âmbito

Dentro: o índice, a skill, as lições, o `verify.sh`, os hooks do `.claude/settings.json` que bloqueiam os erros
conhecidos, a divisão do `CLAUDE.md`. Fora: mudar o que as verificações verificam (isso é de cada ADR de área) e o
harness do Co-Dev (o produto; é o ADR-0010 e os seguintes).

## Fatias

| Id | O quê | Testes | App real | e2e | Ao vivo | Estado |
|---|---|---|---|---|---|---|
| H9.1 | Este ADR, o índice com a definição de pronto, os ADR 0010–0016 com o âmbito, o fecho dos 0001–0008, a skill `/adr` | `arch:check`, `ui:test` (o `notes.docs` lê os docs) | não se aplica: só documentos | não se aplica | não se aplica | feita (#320, 2026-12-17) |
| H9.2 | `docs/harness/lessons.md`: as lições da memória privada e das notas de fase, uma por secção (o que aconteceu, a regra, a verificação); a skill lê-as | um teste que confere o formato (título, «Regra:», «Verifica-se:») | não se aplica | não se aplica | não se aplica | feita (#321, 2026-12-17) |
| H9.3 | `scripts/verify.sh [--plan] [--base REF]`: dos caminhos mudados desde a base às verificações (ui → `ui:build`+`ui:test`; `crates/X` → `cargo test -p X`; `src-tauri` → `cargo test -p dxtutor-ide --lib`; comandos Tauri → `arch:check`; `courses/<id>` → `dxt plugin test`), um cargo de cada vez, com o resumo no fim | `scripts/verify.test.sh` com árvores falsas: cada caminho dá a verificação certa | não se aplica | não se aplica | não se aplica | feita (#322, 2026-12-17) |
| H9.4 | `scripts/selftest.sh --only <passos>` (o `DXTUTOR_SELFTEST_ONLY` já existe na app) e o veredicto lido do JSON (`errors`, `stepErrors`), já fora do ecrã (`xvfb-run`, sem `WAYLAND_DISPLAY`, `GDK_BACKEND=x11`); a prova 2 de cada fatia corre só o seu passo | o teste do H9.3 cobre a escolha | o próprio script, corrido com um passo | não se aplica | não se aplica | feita (#323, 2026-12-17) |
| H9.5 | Hooks do `.claude/settings.json` (`scripts/claude-guard.sh`): recusam `rm -rf` em `.worktrees/`, `git stash` sem nome, commits/PRs com trailer de IA, `git push --force` e os scripts `prod-*`; nada mais | `scripts/claude-guard.test.sh` (cada comando recusado e um permitido de cada tipo) | não se aplica | não se aplica | não se aplica | feita (#324, 2026-12-17) |
| H9.6 | O `CLAUDE.md` com ≤ 600 linhas de regra e mapa; a descrição de cada área em `docs/areas/*.md`; o início (os 6 KB do Co-Dev) com o que é SEMPRE preciso | `first_request_size` não sobe; um teste que confere que cada ligação do mapa existe | não se aplica | não se aplica | não se aplica | feita (#325, 2026-12-17) |

## Critério de pronto

As seis fatias feitas, e a skill usada para levar uma fatia de outro ADR até «pronto» sem nenhuma lição repetida.

## Validação ao vivo

Não precisa de conta nem de crédito. A prova é a primeira fatia de outro ADR feita pela skill, com o PR a mostrar as
quatro provas.

## Riscos

- Hooks que recusam de mais e atrapalham: cada recusa diz porquê e qual é o caminho certo; a lista é curta e testada.
- Partir o `CLAUDE.md` mudar o prefixo do Co-Dev neste repositório: medir com o `first_request_size` antes e depois.
