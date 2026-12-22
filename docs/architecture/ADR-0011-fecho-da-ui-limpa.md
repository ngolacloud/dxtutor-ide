# ADR-0011 — O fecho da UI limpa (textos por chave, globais, tipos)

- **Estado:** aceite em âmbito (2026-12-16); em curso desde 2026-12-17 — as fatias seguintes detalham-se quando chegar a vez
- **Data:** 2026-12-16
- **Decisor:** responsável do projecto
- **Relacionado:** ADR-0004 (fechado a 2026-12-16; a U6 e a U7p passaram para aqui), `docs/v2/UI-AUDIT.md`,
  `docs/architecture/MIGRATION.md` (etapas 5 e 6), `scripts/ui-metrics.sh`, `scripts/arch-check.sh` (A9)

## Contexto

O ADR-0004 tirou o monólito da UI (nenhum `@ts-nocheck`, nenhum handler inline, CSP sem `'unsafe-inline'` nos
scripts), mas deixou três restos que as outras sessões bloqueavam e que agora estão paradas. Medido no `develop`
94507284 (2026-12-16, `scripts/ui-metrics.sh`): **927** pares no motor de tradução (`features/i18n.ts`, `PAIRS`),
**120** globais publicadas no `window` (o baseline ainda diz 122), **7** shims de estado; e, do lint, **201** avisos do
eslint e **97** `any` fora das pontes. As lacunas da UI ainda abertas estão no `UI-AUDIT.md` (secções L133–135,
L176–177, L206–209, L246–249, L289–291, L326–331, L375–380, L447–450).

## Decisão

1. Texto novo e texto migrado vivem em catálogos tipados por feature (`translator`); o motor de pares só encolhe, até
   sair (a U6 do ADR-0004 continua com as mesmas regras e testes).
2. As globais saem pela tabela «U7 — fecho» do ADR-0004 (dono a dono, por import ou `app/services.ts`); o baseline do
   `ui-metrics.sh` e a lista `A9_ALLOW` só descem, e descem no mesmo PR que tira o nome.
3. Os `any` saem das features (ficam só nas pontes `legacy-bridge.ts`), e os avisos do eslint vão a zero com a regra
   passada a erro no fim.
4. Nenhum golden muda: estas fatias não mudam o que se vê.

## Fatias (a detalhar quando começar; cada uma com as quatro provas do README)

| Id | O quê | Estado |
|---|---|---|
| C1 | Baixar o baseline das globais 122 → 120 (já medido) | feita (#328, 2026-12-17) |
| C2a | Os 258 pares do motor que nada usa saem (927 → 669; ficam na fixture `i18n-pruned-pairs.json`) | feita (#336, 2026-12-17) |
| C2b | U6 no Project: os 38 pares do quadro, do backlog, das releases e dos relatórios passam ao catálogo `project/ui/view-messages.ts` (669 → 631) | feita (2026-12-18) |
| C2c | U6 no Co-Dev: os textos das Definições, da tabela da autonomia, do Gestor de missões, dos modos e da entrada passam ao catálogo `codev/ui/settings-messages.ts` (63 chaves); 50 pares saem do motor (631 → 581), os outros 13 ficam porque outras vistas ainda os usam | feita (#402, 2026-12-21): ui:test 2178/2178, zero diff de golden; e2e `locale` 1/1 (o arranque e as Definições em pt-AO); auto-teste `ui`, `providers`, `account` e `acpEngine` PASS. A língua guardada passa a ler-se quando o `i18n.ts` avalia: um texto por chave desenhado no arranque saía em inglês com a IDE em pt-AO |
| C2d | U6 na barra de menus: os 40 rótulos do `buildMenus` (`app/commands.ts`) passam ao catálogo `app/menus-messages.ts`; 11 pares saem do motor (581 → 570) e os outros 29 ficam porque o mesmo texto ainda aparece noutro código (o `boot.ts`, o `index.html`, outras features). Os rótulos iguais nas duas línguas (Explorer, Source Control, Testing, Co-Dev, Terminal, Run Project…, Run Tests) ficam literais | feita (#417, 2026-12-21): ui:test 2185/2185, zero diff de golden; passo `menuTexts` — os 40 rótulos saem do catálogo na língua da interface, o «Explorer» fica literal e a barra do desktop é reposta — PASS, mais `ui`/`open`/`explorerMenu`; e2e locale/boot/welcome/layout 10/10 |
| U7p14 | O editor (`paintEd`, `gotoLine`, `stPos`, `selText`) e o prompt do terminal (`termRefreshPrompt`) lêem-se pelo registo `services.editor`/`services.terminal` ou por import; o `rel` das pontes do scm e da infra vem do core; `blame`, `esc`, `complete`, `hd` e `waiting` já não tinham leitores no `window`. O `app/globals.ts` desaparece e o `features/editor.ts` deixa de publicar (saem os dois da lista do A9): globais publicadas 120 → 109 | feita (#406, 2026-12-21; ui:test 2176/2176 sem diff de golden; e2e boot, debug, scm, lsp-fallback, learn-lesson, hood-real, layout, shortcuts, codev-hunks; auto-teste isolado `ui,open,editing,outline,undo,terminal,terminalUI,termgit,scm,checkpoint,debug,codereview` PASSOU) |
| U7p15 | O quadro: as 14 FUNÇÕES da superfície `publish({ … })` do `features/board.ts` saem do `window` (exports para quem avalia depois, registo `services.board` para quem avalia antes); ficam o `BL` e o `STAGES` (o estado, fatia seguinte). Globais publicadas 109 → 92 | feita (#405, 2026-12-21): ui:test 2183/2183, zero diff de golden; passos `board`, `team`, `studio`, `project` PASS; e2e locale/boot/welcome/acceptance 9/9; medido com a develop 355f83d8 no ramo |
| U7p16a | O Source Control: `gitInit`, `changes`, `commitGit` e `renderScmPane` saem do `window` (exports; o `changes` também no `services.scm`, que a ponte do Code review lê no acto). Globais publicadas 92 → 88 (com a U7p15 na develop; sozinha dava 109 → 105) | feita (#408, 2026-12-21): ui:test 2183/2183, zero diff de golden; passos `commit`, `gitflow`, `scm`, `scmPaneButtons`, `gitExtras`, `termgit`, `board` PASS; e2e scm-git/paircode/boot/locale 10/10 |
| U7p19 | A paleta de comandos: a `palette` sai do `window` — import para quem avalia depois dela (atalhos, explorador, comandos e menus, pontes das boas-vindas, do Vault, do deploy, do runner, dos agentes, das worktrees e do salto, auto-teste) e `services.palette` para quem avalia antes (pontes do depurador, do scm, do Co-Dev, do Ops e do quadro, os projectos do workspace e o despachante da moldura). O `features/palette.ts` sai do `A9_ALLOW`. Globais publicadas 88 → 87 | feita (#416, 2026-12-21): ui:test 2183/2183, zero diff de golden; passo `paletteDoor` com os três caminhos de leitura e o Escape PASS, mais `open`/`autosave`/`commit`/`gitflow`/`gitExtras`/`scmPaneButtons`/`explorerMenu`/`team`/`ui`; e2e boot/shortcuts/welcome/locale/a10-gaps/ops/project 16/16 |
| U7p17 | A navegação de painéis do shell: `goPane`, `toggleSide`, `togglePanel` e `setPanelTab` saem do `window` (import para quem avalia depois do shell, `services.shell` para quem avalia antes e para o despachante da moldura); fica o `log`. Globais publicadas 88 → 84 | feita (#414, 2026-12-21): ui:test 2183/2183, zero diff de golden; passo NOVO e permanente `paneNav` PASS, com `ui`, `panel`, `infraProject` e `termgit`; e2e boot/shortcuts/layout/welcome/paircode/locale/debug 15/15 |
| U7p18 | O ESTADO do quadro: `BL` e `STAGES` saem do `window` (import para o shell e o auto-teste; `services.board` para as tarefas, a equipa, a ponte do Co-Dev e a própria ponte do quadro, que o resíduo importa). O `features/board.ts` deixa de publicar e sai do `A9_ALLOW`. Globais publicadas 84 → 82 | feita (#415, 2026-12-21): ui:test 2183/2183, zero diff de golden; passo `board` com os dois caminhos de leitura provados — `badgeFromImport`, `inTasksPaneFromRegistry` — mais `team`, `project`, `studio` PASS; e2e acceptance/boot/locale/project/harness/agent-map 10/10 |
| C3a | Os avisos do eslint nas features em camadas, fora das pontes (onde o `any` é permitido) e do interpretador do `visualizer`: 0 (201 → 182 no total); a convenção `_` do perímetro estrito vale em toda a UI | feita (#362, 2026-12-18) |
| C3b | O resíduo `features/learn.ts` tipado pelo domínio (`Course`/`Unit`/`Step`, `Tab`): 29 avisos → 0 (182 → 153 no total) | feita (#364, 2026-12-18) |
| C3c | O `features/tasks.ts` tipado pelo domínio do quadro (`Backlog`/`Issue`/`TestResult`, `Tab`): 21 avisos → 0 (153 → 132 no total) | feita (#367, 2026-12-18) |
| C3d | O `features/studio.ts` com os tipos do catálogo e do desenho (`StudioNode`/`Design`, `TechInfo`, `KindInfo`, `CloudInfo`): 13 avisos → 0 (132 → 119 no total) | feita (#371, 2026-12-18) |
| C3e | O resíduo `features/codev.ts` sem `any`: os checkpoints com tipo (`Checkpoint`), os provedores, a equipa e o desenho pelos tipos da ponte, e o `backlog()` da ponte tipado: 10 avisos → 0, e 1 da ponte (119 → 108 no total) | feita (2026-12-18) |
| C3f | O protocolo do PairCode tipado e validado à porta (`app/pair-protocol.ts`: `parsePeerMsg`, uma mensagem fora da forma vai fora inteira) e o `pair.ts` sem os seus `any`: 14 avisos → 1 (o contrato global `VIEW`, que outros ficheiros lêem) e 108 → 95 no total; o `pairtest.sh`, partido desde a S5, volta a correr | feita (2026-12-19) |
| C3g | O `features/team.ts` tipado (o template e o harness do projecto com tipo, a revisão de uma issue pela ponta tipada do `BL`, as decisões pelo `Decision`; dois ternários soltos passam a `if`) e as regex do `features/stack.ts` com os espaços contados (`/^ {4}\S/`, a mesma regex; o `stack.compose.test.ts` novo fixa o que o `composeServices` tira e passa com o código antigo e o novo): 14 avisos → 0 e 95 → 81 no total | feita (2026-12-19) |
| C3h | A camada desktop (`platform/desktop`) sem os seus avisos: o que o `docker`/`podman` dizem de um contentor, de uma imagem e de um serviço do Compose com tipo (`ContainerRow`/`ImageRow`/`ComposeRow`), os itens do menu File como `MenuItem`, os cartões dos provedores como elementos do DOM, dois ternários soltos e duas atribuições inúteis fora, o `\x1b` do `ansi` com a razão: 15 avisos → 0 (ficam os 5 das declarações globais do `types.ts`, lidas pela app inteira — fatia à parte) e 81 → 66 no total | feita (2026-12-19) |
| C3i | Os globais do `core.ts` com o tipo do dono (`GIT` → `GitState` do scm, `BL` → `Backlog` do quadro, `ENVS` → `Envs` da infra, `SD` → o `Design` do Studio, por `import type`, que não muda a ordem de avaliação; o `cfg` da paleta `unknown`): o `tsc` não encontrou nenhum uso fora dos tipos; o `editor.ts` chama o `oninput` como a linha do comentário em bloco já fazia, o temporizador com o seu tipo e o espaço de largura zero do comentário como `*\/`; o `tutor.ts` lê as unidades e os passos pelo tipo do `services.learn`: 15 avisos → 0 e 66 → 51 no total | feita (2026-12-19) |
| C3j | Tudo o que não é `no-explicit-any`: o interpretador do visualizador (`const` onde nada reatribui, o `return comp(…)` que diz ao eslint que o `case` não continua, dois `if (…) {}` sem efeito e valores iniciais que nunca se liam fora; as sentinelas U+0000/U+0001 do `fmt` ficam, com o motivo ao lado da regex) — os 20 goldens do visualizador iguais —, o `catch` sem variável onde não se usava, dois ternários soltos como `if`/`else`, o espaço de largura zero dos comentários do `diff.ts`/`explorer.ts` como `*\/`, o `<\/script>` de um template literal (a mesma string) e a declaração vazia de `Window` da infra: 51 → 26 avisos, todos `no-explicit-any` (as fachadas das pontes e os globais do desktop) | feita (2026-12-19) |
| C3k | Os `any` fora das pontes e das declarações globais: a árvore do explorador com o seu tipo (`TreeNode` do `boot.ts`, lido pelo `renderLevel` e pelo «Collapse All»), as marcas da tradução guardadas nos nós (`TrEl`/`TrText` do `i18n.ts`), os itens da paleta (`PalItem`), os comandos do terminal emulado por nome e as linhas do Infra pelo tipo que o motor já dá (`StackItem`, `K8sState`, `EnvState`): 26 → 15 avisos, todos das fachadas `G` das pontes, do contrato `VIEW` do `pair.ts` e das declarações globais do `platform/desktop/types.ts` | feita (2026-12-19) |
| C3l | As declarações globais sem `any`: o `LS.get` genérico (`<T>(k, d?: T) => T`; o `loadTeam` diz o que o `team3` guarda), o sampler devolve `SampleOutput` (o texto e o que o provedor junta), a ferramenta do chat antigo recebe o `input` como `Record<string, unknown>` (o `run_command` lê o `command` dele), o `updateAgentUI` com `unknown[]`; o `VIEW` global do `pair.ts` sai — o `visualizer.ts` e o `pair.ts` lêem o do `app/store/registry` por import (o mesmo objecto, já avaliado no primeiro import do `main.ts`), com o tipo `ViewRenderer`: 26 → 20 avisos no `develop` (com a C3k, 15 → 9), os que restam são as fachadas `G` das pontes | feita (2026-12-20) |
| U7p20 | O `log` do canal Output sai do `window`: o `log` do `core.ts`, que toda a gente importa, lê-o no acto no `services.shell`. Havia mais quatro leitores por nome livre (`pair.ts`, `platform/desktop/context.ts`, `features/studio.ts`, `features/team.ts`), e nos dois primeiros um `try/catch` vazio teria calado a falta: passam a importá-lo. O `features/shell.ts` deixa de publicar e sai do `A9_ALLOW`. Globais publicadas 81 → 80 | feita (#470, 2026-12-22): ui:test 2267/2267, zero diff de golden; arch:check e lint sem erros; passo novo `outputDoor` PASS no macOS, com `ui`, `panel`, `paletteDoor`, `team` e `board`; e2e pelo CI do PR (a máquina não tem Chromium) |
| U7p16b | O resto do scm: `commit`, `checkout`, `gfStart`, `gfFinish`, `stOf` e `openGraph` saem do `window` (import das versões publicadas, ou `services.scm` no acto). Quatro leitores procuravam-nos por nome ou como opcional e teriam ficado mudos: «To develop» e «Finish» do Commit Graph, o botão do grafo nos cartões do quadro e o «criar ramo» do Project. O `globalCalls` do `app/actions.ts` ficou sem uso e saiu. Globais publicadas 80 → 74 | feita (#483, 2026-12-22): ui:test 2320/2320 (o `scm.no-window` carrega nos quatro), zero diff de golden; auto-teste na app real: `scmDoor` PASS, com `scm`, `scmPaneButtons`, `commit`, `gitflow`, `gitExtras`, `undo`, `graph`, `termgit`, `checkpoint`, `board` e `project`; e2e `scm-git` adaptado, corre no CI |
| U7p21 | Os separadores (`features/tabs.ts`): `openTab`, `openPath`, `tabOf` e o `show` composto saem do `window` (import, ou `services.tabs` no acto). O `show` que o ficheiro exportava era o simples, sem a barra de acções: passa a exportar-se o composto. Leitores que o `tsc` não via: `callGlobal` (diff, problemas, equipa, tarefas), uma fachada na própria linha (`board.ts`), um cast (o grafo) e os opcionais das pontes. Globais publicadas 74 → 70; o `features/tabs.ts` sai do A9 | feita (#490, 2026-12-22); ui:test 2361/2361 (o `tabs.no-window` carrega em cada leitor), zero diff de golden; auto-teste na app real: `tabsDoor` PASS, com 25 passos vizinhos; nove e2e abrem os ficheiros pela interface e correm no CI |
| U7p22 | O workspace (`features/workspace.ts`): `writeFile`, `refresh`, `extOf`, `short` saem do `window` (import, ou `services.workspace` no acto). O bloqueio do harness (`codev.ts`) lia o `short` e o `log` por uma fachada: o `log` já lá não estava desde a U7p20 e o bloqueio rebentava ao registar-se; passa ao registo. Guarda nova, `window-facades.test.ts`: todo o nome que o código lê do `window` tem de lá estar com a app arrancada. Encontrou quatro leitores partidos por fatias anteriores (`KNOWN_BROKEN`: o `runTask` da U7p17, a escolha da pré-visualização da U7p19, as unidades do Learning Track da U7g e um `sleep` que ninguém chama), por corrigir à parte. Globais publicadas 70 → 65; o `features/workspace.ts` sai do A9 | em PR; ui:test 2366/2366, zero diff de golden; auto-teste na app real: `workspaceDoor` PASS, com 20 passos vizinhos; e2e no CI |
| U7p23 | O terminal (`features/terminal.ts`): `run`, `runTask` e o `promptHTML`, que o PairCode decora e passa a porta | por fazer |
| U7p24 | O Co-Dev (`features/codev.ts`): `user`, `card`, `ask`, `handlePrompt`, `liveChat`, `focusAgent`, `PROV`, `updateAgentUI`, `setMode`, `codevAgentStory`, `codevAgentAvailable` | por fazer |
| U7p25 | As superfícies das pontes que restam: codereview, debug, infra, visualizer, testing, panel | por fazer |
| U7p26 | A base: `RP`, `VIEW`, `LS`, `use`, `connected`, `save`, `CMD`, `MENUS`, `SD`, `ENVS`, `LOCALE` e os 7 shims de estado passam a ler-se pelos stores | por fazer |
| U7p27 | O fecho: o que fica (`$`, `$$`, `DXR`, os `boot`…`boot6` dinâmicos) com o porquê escrito, e o `A9_ALLOW` no mínimo | por fazer |
| C2e | U6: a paleta e os comandos (`app/commands.ts`, `app/boot-steps.ts`): os rótulos passam ao catálogo `app/labels-messages.ts`; 81 pares saem do motor (570 → 489), incluindo os da barra de menus que só estes ficheiros ainda usavam. Nenhum comando se procura já pelo rótulo em português: a pesquisa da paleta passa a ser feita no texto que se vê. Dois comandos do Run que nunca tiveram par («Projectos e comandos…», «Testes do projecto») ganham o inglês. Fica por decidir: a paleta mostra «Help: Welcome» duas vezes (já era assim) | em PR (ramo `refactor/c2e-palette-texts`): ui:test 2405/2405, zero diff de golden; passo `paletteTexts` PASS, mais `ui`/`menuTexts`/`paneNav`/`open`/`explorerMenu`/`csp`; e2e na CI do PR |
| C2f | U6: o Co-Dev (`ui/composer.ts`, `domain/composer.ts`, `ui/chat-view.ts`, `application/agent-chat.ts`, `features/codev.ts`) | por fazer |
| C2g | U6: o Source Control, o quadro, a equipa e o resto das features, do maior número de pares para o menor (medir no início) | por fazer |
| C2h | U6: os pares sem texto literal no código (medir se algum uso é composto, com o método da C2a) e o motor de tradução sai | por fazer |
| C4 | `no-explicit-any` e as outras regras do eslint a erro. Os 9 avisos que restam são as fachadas `G` das pontes: só saem com a U7p | por fazer (depois da U7p27) |

### Como se tira uma global (o que já custou erros)

- Procurar por TODAS as fachadas do ficheiro (`grep -n "window as"`), não por `G.<nome>` (lição L20), e pelas leituras
  por objecto nos testes e no e2e (`w.<nome>`, lição L19).
- Quem avalia DEPOIS do dono no `main.ts` importa; quem avalia ANTES lê no acto pelo `app/services.ts`. Um `import type`
  não muda a ordem.
- O `app/chrome-actions.ts` lê sempre pelo registo: é a porta que o `tests/app.actions.test.ts` troca.
- Um ficheiro que deixa de publicar sai do `A9_ALLOW` no mesmo commit, e o número da métrica desce com ele.
- O auto-teste também não escreve no `window`: conta na métrica (lição L22).

## Critério de pronto

`PAIRS` vazio e o motor fora; globais e shims no mínimo que a tabela justifica (cada um com o porquê escrito); 0 `any`
fora das pontes; 0 avisos do eslint. As lacunas do `UI-AUDIT.md` são funcionalidades novas e passaram para o ADR-0018.

## Validação ao vivo

Não precisa de conta. A prova 2 é o auto-teste inteiro fora do ecrã nas duas línguas (en, ptAO) no fim do ADR.

## Riscos

Uma global lida por um e2e ou por código dinâmico (`callGlobal`, `window[nome]`): procurar os acessos por literal antes
de a tirar (o método da U7).
