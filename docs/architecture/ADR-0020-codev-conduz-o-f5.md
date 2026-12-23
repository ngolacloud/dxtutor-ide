# ADR-0020 — O Co-Dev conduz o depurador do F5

- **Estado:** em curso (2026-12-22); L1 (#464), L2 (#484), L3 (#486), L4 (#500) e L5 (#542) feitas; prova ao vivo do dono feita (2026-12-23); falta só ver os passos em «Ver diferenças» (L2)
- **Data:** 2026-12-22
- **Decisor:** responsável do projecto
- **Relacionado:** `docs/areas/debug.md`, `docs/areas/codev.md` (o depurador do Co-Dev, A1), ADR-0016 (Python e Go),
  `src-tauri/src/debug_tool.rs`, `src-tauri/src/live_debug_tool.rs`, `features/debug/`

## Contexto

O dono (2026-12-22): «o modo debug ainda parece muito básico e nada interactivo de verdade, e o Co-Dev como assistente
não consegue guiar um Debug (F5) completo, identificar o problema e corrigir sozinho».

Havia dois depuradores que não falavam um com o outro:

- **O F5** (`features/debug/`): uma sessão DAP real (lldb-dap) ou gdb, com breakpoints, passos, variáveis, pilha,
  watches, consola, logpoints, data breakpoints e o rr. O Co-Dev só recebia uma fotografia em texto de uma paragem
  («Ask Co-Dev about this stop»), e daí não conseguia fazer mais nada na sessão.
- **O `/debug` do Co-Dev** (A1, a ferramenta `debug`): cada chamada era OUTRA corrida, escondida na sandbox — pôr os
  breakpoints, juntar até 3 paragens, terminar o programa. A pessoa não via nada no editor, e o agente não conseguia
  continuar a partir de uma paragem, avançar passo a passo nem relançar depois da correcção.

## Decisão

Uma só sessão de depuração, partilhada: a pessoa e o Co-Dev conduzem a MESMA sessão do F5. Cada acção do agente passa
pelo mesmo motor dos botões, por isso aparece no editor e no pane, e a pessoa pode tomar conta a qualquer momento.

1. **A ferramenta `debugger`** (`live_debug_tool.rs`): uma acção por chamada (`start`, `break`, `clear`, `continue`,
   `step`, `frame`, `eval`, `state`, `stop`). O host pede-a à janela (`codev-agent://debug`) e espera pela resposta
   (`codev_agent_debug_reply`), como a `preview`. As regras ficam no Rust: as acções e os argumentos (um ficheiro é
   relativo ao projecto e nunca sai dele, os tamanhos têm limite), quanto tempo cada acção pode levar (o `start` constrói
   primeiro: 600 s; `continue`/`step`: 180 s; o resto: 30 s), e o que do estado volta ao modelo (com limites, marcado
   como dados).
2. **Na UI** (`application/agent-driver.ts`, `domain/agent.ts`): o pedido corre pelas funções dos botões
   (`toggleBp`/`editBreakpoint`, `launchSession`, `dbgContinue`, `dbgStep`, `selectFrame`, a consola, `dbgStop`). O
   `start` escolhe o alvo pelo id ou o teste pelo nome, SEM a paleta (um nome ambíguo volta com os candidatos), e pára
   também no panic. O pane diz «Co-Dev is driving this session — last: …». Um pedido de cada vez, pela ordem de
   chegada; com a sessão ocupada (a pessoa a agir), o pedido volta a dizê-lo.
3. **Quem tem a ferramenta:** as sessões `/debug` NOVAS da app desktop (âmbito `live_debug`, gravado), no lugar da
   sonda `debug`. Uma retoma mantém a lista de ferramentas; sem janela (o agente headless), a mesma ferramenta diz que
   precisa dela; os `/debug` antigos e os sem janela (o eval) ficam com a sonda na sandbox.
4. **A aprovação:** o F5 corre o programa fora da sandbox. Por isso o `start` é SEMPRE da pessoa (em todos os modos,
   sem «permitir sempre»: `permissions::decide`); as outras acções seguem a regra do `run_tests` (no Manual pergunta, no
   Assistido e no Auto correm, «permitir sempre» serve); o `state` e o `frame` só lêem.
5. **O método do `/debug`** (`extensions::DEBUG_BODY`): com o `debugger`, pôr os breakpoints onde a hipótese diz,
   `start`, ler a paragem, passos, `eval`, dizer numa linha o que vai verificar antes de cada passo, corrigir no editor
   e `start` outra vez depois da correcção.

## Fatias

| Id | O quê | Testes automáticos | Auto-teste na app | e2e | Ao vivo (dono) | Estado |
|---|---|---|---|---|---|---|
| L1 | A ferramenta `debugger` conduz a sessão do F5 (as 9 acções), o pane mostra que é o Co-Dev, o `start` pergunta sempre, o `/debug` novo usa-a | `cargo test -p dxtutor-ide --lib live_debug_tool the_debugger_enters the_debug_tool_enters`, `cargo test -p tutor-agent --lib the_debugger_start extensions::`, `tests/debug.agent.test.ts` | passo `codevDebugger`: os pedidos chegam pelo evento real e correm no lldb-dap real (o breakpoint no gutter, o teste da LRU pelo nome sem a paleta, a paragem com o pane a dizer «Co-Dev», o `eval` na consola, um passo, o panic, o `stop`) | não se aplica: só na app desktop (o evento e o comando são do Tauri) | um `/debug` real com o Claude num projecto com um bug: o Co-Dev põe o breakpoint, lança, encontra o valor errado, corrige e o teste passa — à vista no editor | feita (#464, 2026-12-22; já com a `develop`: `ui:test` 2290/2290, zero diff de golden; `arch:check` verde; os `cargo test` da linha verdes; no macOS, `sh scripts/selftest.sh --only ui,debug,debugR23,codevDebugger` PASSOU, com o `codevDebugger` inteiro no lldb-dap. O passo `debug` tem de ir no `--only`: é ele que cria o membro `dbgself` do workspace, e sem ele o `cargo` recusa-o e a lista de testes não abre). Prova ao vivo do dono feita com a da L5 (2026-12-23: o mesmo ciclo, em Python e em Go) |
| L2 | O ciclo inteiro sem a pessoa a empurrar: depois da correcção, recompilar, `start` outra vez e confirmar que a paragem que estava errada está certa; o diff do turno junta os passos de depuração | `tests/debug.agent.test.ts` («o ciclo inteiro»), `tests/codev.turn-diff.test.ts`, `tests/codev.agent-chat.test.ts`, `cargo test -p dxtutor-ide --lib live_debug_tool` | passo `codevDebugCycle` (`--only ui,debug,debugR23,codevDebugger,codevDebugCycle`): na LRU com o bug lê `c.order.head` = 0, chega ao panic, corrige com uma linha a mais, relança com a sessão aberta, o breakpoint segue a linha, o valor passa a 1 com o de antes ao lado, e a corrida acaba com o código 0 | não se aplica: só na app desktop | um `/debug` real com o Claude: depois da correcção, relança e confirma sem lho pedires; «Ver diferenças» mostra os passos | feita (#484, 2026-12-22; `ui:test` 2343/2343, zero diff de golden; `arch:check` e os `cargo test` da linha verdes; auto-teste PASSOU no macOS com os cinco passos). Relançar e confirmar: prova ao vivo do dono feita com a da L5 (2026-12-23); falta só ver os passos em «Ver diferenças» |
| L3 | Do F5 para o agente: «Co-Dev, investiga daqui» numa paragem ou num panic abre um `/debug` que pega na sessão aberta (não uma fotografia) | `tests/debug.agent.test.ts` («investiga daqui»), `tests/codev.sessions.test.ts`, `tests/debug.feed.test.ts`, `tests/debug.r23.test.ts`, `cargo test -p dxtutor-ide --lib live_debug_tool` | passo `codevInvestigate` (`--only ui,debug,debugR23,codevInvestigate`): a pessoa lança o teste da LRU pela paleta e pára; o botão real entrega a sessão e abre o `/debug` (o pedido fica num registo falso: nenhum turno do modelo corre); o Co-Dev lê o estado e o valor errado, chega ao panic (o cartão tem o botão), corrige e relança por cima da sessão da pessoa; o valor muda e acaba com o código 0 | não se aplica: só na app desktop | parar um F5 teu num bug, carregar em «Co-Dev, investiga daqui» e deixar o Claude encontrar, corrigir e confirmar | feita (#486, 2026-12-22; `ui:test` 2371/2371, zero diff de golden; `arch:check` e os `cargo test` da linha verdes; auto-teste PASSOU no macOS com os seis passos). Prova ao vivo do dono feita (2026-12-22, num projecto com um bug, com o modelo real) |
| L4 | O que falta para o depurador parecer interactivo: o valor ao passar o rato no editor (`evaluate` com `hover`), mudar uma variável (`setVariable`), o Restart com recompilação | `tests/debug.interactive.test.ts`, `tests/lsp.editor-hooks.test.ts`, `cargo test -p tutor-eval --lib dapc` (no lldb-dap real) | passo `debugInteractive` (`--only ui,debug,debugR23,debugInteractive`): parado no teste da LRU, o rato sobre `c` mostra `cap = 2`; o «✎» muda-o para 7 e o rato mostra 7; o código passa a criar a cache com 3 e o botão Recomeçar reconstrói: na mesma linha, `cap = 3` | não se aplica: só na app desktop | num F5 teu: passar o rato num nome, mudar um valor e continuar, corrigir o código e carregar em Recomeçar | feita (#500, 2026-12-22, já com o redesenho do #491: `ui:test` 2413/2413, zero diff de golden; `arch:check` e o `cargo test` da linha verdes; auto-teste PASSOU no macOS com os sete passos do depurador). Prova ao vivo do dono feita (2026-12-22, num projecto com um bug) |
| L5 | Python e Go no F5 e no `debugger` (a D1–D3 do ADR-0016: o `debugpy` e o `dlv`) | `cargo test -p tutor-eval --lib dbglang testbins dbgtargets dapc` (uma sessão real por linguagem no debugpy e no dlv), `tests/debug.languages.test.ts` | passos `debugPython` e `debugGo` (`--only ui,debug,debugPython,debugGo`): em cada linguagem o Co-Dev lança o teste que falha, pára, lê o valor errado (`a` em vez de `b`), corrige, relança, o breakpoint segue a linha, o valor certo aparece e a corrida acaba com o código 0; o programa mostra o cartão da falha | não se aplica: só na app desktop | num projecto Python e num Go com um bug: um `/debug` real com o Claude até o teste passar | feita (#542, 2026-12-23; `ui:test` 2432/2432, zero diff de golden; `arch:check` e os `cargo test` da linha verdes; auto-teste PASSOU no macOS com os seis passos do depurador). Prova ao vivo do dono feita (2026-12-23, num projecto Python e num Go com um bug, com o modelo real) |

## Como a L2 fecha o ciclo

- **Sem acção nova:** um `start` do MESMO teste ou alvo, com a sessão que o próprio Co-Dev abriu, fecha-a, reconstrói e
  relança. Outro programa, ou a sessão da pessoa, continua a ser recusado: o Co-Dev nunca fecha a sessão dela.
- **A confirmação não depende do que o modelo se lembra:** `domain/agent-runs.ts` guarda o que cada corrida provou (os
  valores que o `eval` leu, por função, e como acabou). O `start` seguinte lista-os para os ler outra vez, e o `eval`
  repetido e o fim da corrida voltam com o antes ao lado. Nada se avalia sozinho: um `eval` pode correr código.
- **Os breakpoints do Co-Dev seguem a linha deles** quando a correcção a desloca (o texto da linha, se existir uma só vez
  no ficheiro); uma linha que desapareceu di-lo. Os da pessoa nunca se mexem.
- **O `start` continua a perguntar sempre**, também ao relançar: o que corre fora da sandbox é código que o Co-Dev acabou
  de mudar. O ciclo dá-se sem a pessoa pedir cada passo, mas não sem ela aprovar cada arranque.
- **O diff do turno** (`domain/debug-steps.ts`) mostra os passos dobrados por cima dos ficheiros. Vivem no turno, como o
  próprio diff: uma conversa retomada não os volta a mostrar.

## Como a L3 entrega a sessão

- **A sessão viva, não uma cópia:** o botão marca a sessão como entregue (`agent-driver.ts::handOver`) e abre um `/debug`
  cujo pedido diz só onde parou. Os valores e a mensagem do panic chegam ao modelo pelo `state`, marcados como dados do
  programa, nunca como palavras da pessoa.
- **Depois da correcção pode relançá-la:** a L2 recusa sempre fechar a sessão da pessoa; aqui foi ela que a entregou. O
  `state` diz ao Co-Dev que teste ou alvo a lançou (`agent-runs.ts::launchedBy`), e só um `start` desse mesmo a fecha e
  relança, com a aprovação de sempre. Um processo anexado, uma gravação ou um programa de fora da pasta não se relançam.
- **A conversa à vista nunca se perde:** com uma sessão, uma issue ou um turno a correr, abre-se outra conversa. Um segundo
  clique com a investigação a correr só o diz.
- **O botão só aparece onde funciona:** na app desktop com o agente disponível. «Ask Co-Dev about this stop» fica, para uma
  explicação sem mexer na sessão.

## O que a L4 decide

- **Passar o rato nunca corre código do programa.** `domain/hover.ts` só aceita nomes e campos, até ao nome apontado; uma
  chamada, uma macro, um índice ou um caminho `a::b` não se avaliam. O pedido vai com o contexto `hover` do DAP.
- **Um campo através de uma referência** (`self.order` em Rust) é recusado pelo lldb, que quer `->`: segue-se pela árvore das
  variáveis, nome a nome, que também não corre nada.
- **O valor não espera pelo servidor de linguagem:** aparece primeiro, e a informação dele junta-se por baixo.
- **Mudar uma variável é um acto da pessoa.** A ferramenta `debugger` do Co-Dev não o tem: uma causa prova-se a ler, e um
  valor mudado à mão podia fazer passar uma correcção que não corrige.
- **O Restart ou corre o código de agora ou diz porque não corre:** se não compila, o binário antigo não é lançado. Uma
  gravação (rr) nunca se muda nem se reconstrói.

## Limites da L1 (escritos para a L2–L4)

- Os ficheiros resolvem-se na pasta aberta no IDE. Uma sessão `/debug` numa worktree de issue vê os ficheiros da worktree,
  mas o F5 é da pasta aberta; por agora o `/debug` abre-se na pasta aberta (como já acontecia).
- O `start` não reaproveita uma sessão aberta (a L2 relança a do próprio Co-Dev): diz que está aberta, e o agente pode usá-la (`state`, `step`…) ou
  `stop`. O F5 da pessoa e o do agente são a mesma sessão, nunca duas.
- Só DAP para `eval` e `step out` (o gdb não os tem); no gdb o resto funciona como os botões.

## Riscos

- Um `continue` que nunca pára: a ferramenta desiste aos 180 s e diz que o programa pode continuar a correr (`state`);
  a pessoa pode pausar ou parar no pane.
- A pessoa e o agente ao mesmo tempo: um pedido com o motor ocupado volta com «busy», nunca se cruza com o clique dela.
