# ADR-0016 — O depurador para Python e Go (debugpy, Delve) e os extras do depurador

- **Estado:** em curso; D1, D2 e D3 feitas com a L5 do [0020](ADR-0020-codev-conduz-o-f5.md) (2026-12-23); D4–D7 por fazer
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
| D1 | Python com o `debugpy` (encontrar, lançar, testes do pytest/unittest pelo nome) | feita ([#542](https://github.com/ngolacloud/dxtutor-ide/pull/542), 2026-12-23; provas na linha da L5 do 0020). Prova ao vivo do dono feita (2026-12-23) |
| D2 | Go com o `dlv dap` (os alvos do `go list` já construídos com `-N -l`; testes pelo nome) | feita ([#542](https://github.com/ngolacloud/dxtutor-ide/pull/542), 2026-12-23; provas na linha da L5 do 0020). Prova ao vivo do dono feita (2026-12-23) |
| D3 | O `/debug` do Co-Dev nas duas | feita ([#542](https://github.com/ngolacloud/dxtutor-ide/pull/542), 2026-12-23): pela ferramenta `debugger`, a sessão que a pessoa vê |
| D4 | Watches fixos no código e «condition insights» | por fazer |
| D5 | Parallel Stacks, vistas de deque, layout de memória e heap | por fazer |
| D6 | Com o rr: valores previstos, cadeia de causas, «reconstruir e reproduzir até ao passo n» | por fazer |
| D7 | Anexar a um processo ou a um contentor; js-debug e java-debug (vinham do `UI-AUDIT.md`) | por fazer |

## O que a D1–D3 decidem

- **O `debugpy` do projecto primeiro** (`.venv`/`venv`), depois o do dxtutor (`~/.local/share/dxtutor/debugpy`, um venv só
  dele). O adaptador corre num Python e o programa noutro: o do projecto não precisa de ter o `debugpy`.
- **Abrir uma pasta nunca corre o Python dela:** saber se há `debugpy` lê só os ficheiros do venv.
- **O dxtutor não instala nada:** sem o depurador, diz o comando que o instala.
- **Uma falha pára por omissão**, também numa sessão da pessoa (a caixa do painel desliga-o): em Python a excepção que ninguém apanha (e a asserção do teste),
  em Go o panic. É o que o F5 já fazia com o panic do Rust.
- **Os testes escolhem-se pelo nome:** pytest quando o projecto o tem, senão unittest; em Go, `go test -c` sem optimização.

## Critério de pronto

Uma sessão real em cada linguagem no auto-teste (o mesmo padrão do `debugR23`: um teste que falha, a paragem, o valor
errado, a correcção, passa).

## Validação ao vivo

Não precisa de conta. Precisa do `debugpy` e do `dlv` instalados na máquina do auto-teste.

## Riscos

O `debugpy` e o `dlv` diferirem do `lldb-dap` no que anunciam: as capacidades vêm do `initialize` (`SessionCaps`), e a
barra mostra só o que funciona.
