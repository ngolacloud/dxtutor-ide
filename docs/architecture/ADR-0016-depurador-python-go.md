# ADR-0016 — O depurador para Python e Go (debugpy, Delve) e os extras do depurador

- **Estado:** aceite em âmbito (2026-12-16); por começar — as fatias detalham-se quando chegar a vez
- **Data:** 2026-12-16
- **Decisor:** responsável do projecto
- **Relacionado:** `docs/v2/QUESTIONS.md` (Q5), `docs/v2/NOTAS-r23.md` §3–§4 (L249–250), `tutor_eval::dapc`,
  `tutor_eval::dbgtargets`

## Contexto

O depurador fala DAP (`dapc`) com o `lldb-dap` (Rust, C, C++) e o gdb (gravar e reproduzir com o rr). O F5 já encontra
os alvos Go (`go list`) mas ainda não depura Go nem Python: o `dlv` e o `debugpy` ficaram «para uma fase seguinte». A Q5
recomendou um cliente DAP único para todas as linguagens. Ficaram também os extras do brief (watches fixos no código,
«condition insights», Parallel Stacks, vistas de deque, layout de memória, heap) e os do rr (valores previstos, cadeia de
causas, «reconstruir e reproduzir até ao passo n»).

## Decisão

O mesmo `dapc` conduz o `debugpy` (Python) e o `dlv dap` (Go): o F5, os breakpoints, as variáveis, a pilha, o Just My
Code e o Co-Dev (`/debug`) passam a valer nessas linguagens. Os extras entram depois, um por fatia.

## Fatias (a detalhar quando começar)

| Id | O quê | Estado |
|---|---|---|
| D1 | Python com o `debugpy` (encontrar, lançar, testes do pytest/unittest pelo nome) | por fazer (**dono**: instalar o `debugpy`) |
| D2 | Go com o `dlv dap` (os alvos do `go list` já construídos com `-N -l`; testes pelo nome) | por fazer (**dono**: instalar o `dlv`) |
| D3 | O `/debug` do Co-Dev nas duas | por fazer (depois da D1 e da D2) |
| D4 | Watches fixos no código e «condition insights» | por fazer |
| D5 | Parallel Stacks, vistas de deque, layout de memória e heap | por fazer |
| D6 | Com o rr: valores previstos, cadeia de causas, «reconstruir e reproduzir até ao passo n» | por fazer |
| D7 | Anexar a um processo ou a um contentor; js-debug e java-debug (vinham do `UI-AUDIT.md`) | por fazer |

## Critério de pronto

Uma sessão real em cada linguagem no auto-teste (o mesmo padrão do `debugR23`: um teste que falha, a paragem, o valor
errado, a correcção, passa).

## Validação ao vivo

Não precisa de conta. Precisa do `debugpy` e do `dlv` instalados na máquina do auto-teste.

## Riscos

O `debugpy` e o `dlv` diferirem do `lldb-dap` no que anunciam: as capacidades vêm do `initialize` (`SessionCaps`), e a
barra mostra só o que funciona.
