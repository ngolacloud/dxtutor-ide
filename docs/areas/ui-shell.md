# A moldura da UI: camada desktop, acções, atalhos, barra de título, layout, ícones, CSS, textos e serviços

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`platform/desktop/`, `app/actions.ts`, atalhos e zoom, `features/titlebar`/`layout`, ícones, CSS por feature, i18n, `app/services.ts`). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## A escala visual (`app/styles/theme.css`, 2026-12-22)

A UI tinha nove raios, meios píxeis na letra (10,5; 11,5; 12,5) e 56 títulos em maiúsculas espaçadas. Agora há uma escala
só, em tokens, e o `tests/visual-scale.test.ts` reprova um número solto:

- **Raios:** `--r-ctl` (4, controlos e etiquetas), `--r-card` (6, cartões), `--r-pop` (8, janelas, menus e o composer),
  `--r-pill` (contadores e interruptores, mais nada). Até 3 px (marcas dentro de texto) fica o número.
- **Letra:** `--fs-xs` 10, `--fs-sm` 11, `--fs-md` 12, `--fs-base` 13, `--fs-lg` 15, `--fs-xl` 17, `--fs-2xl` 22. O editor, o
  terminal, o diff, o LSP e os comentários de linha ficam de fora: a letra deles bate com a grelha do código.
- **Títulos sem maiúsculas.** A hierarquia faz-se com tamanho, peso e cor. Os catálogos têm títulos que começam por
  minúscula: a regra `::first-letter` do `base.css` põe a primeira letra grande (uma classe de título nova entra lá).
- **Espaço** (2026-12-22): `--gut` (16) é a margem lateral de um painel e `--row-h` (26) a altura de uma linha de lista. O texto, os
  grupos, as linhas, os campos e os botões de uma barra lateral alinham todos no `--gut`; uma peça nova não inventa outra margem.
  As distâncias são múltiplos de 4 px.
- **Acento plano:** `--accent-grad` é a cor `--accent` sem gradiente e as sombras `--sh-acc`/`--sh-card` são discretas; um tema
  só redefine as cores.
- **Estados vazios:** centrados no espaço que ocupam (a entrada do Co-Dev, o editor sem separadores, o Studio e o painel
  inferior), com um título e uma frase que diz o que aparece ali ou o que fazer a seguir. Texto em catálogo. Nas árvores
  das barras laterais ficam alinhados com as linhas.
- **Definições** (`codev/ui/settings-view.ts`): uma categoria de cada vez, uma linha por opção. Uma opção nova entra numa
  categoria, com uma frase que diz o que faz; `openSettings("models")` abre na certa. Os atalhos vêm por tema
  (`codev/domain/shortcut-groups.ts`, pelo prefixo do comando). Em «Models» cada fornecedor é uma linha (modelo, estado,
  interruptor) que se abre; o que está aberto sobrevive a um redesenho. Golden regenerado de propósito em 2026-12-23.
- **Foco do teclado** comum no `base.css`, com `:where` (peso zero): uma feature pode afiná-lo, nunca tirá-lo.

## A moldura à maneira do VS Code (2026-12-29)

Pedido do dono, com as capturas do VS Code ao lado. A ordem, as medidas e os sítios são os dele; os ícones continuam nossos
(ver «Os ícones da interface») e as cores são as do tema.

- **Barra de actividade:** Explorer, Search, Source Control, Run and Debug, Remote Explorer, Extensions, Testing; depois as do
  dxtutor (Co-Dev, Sessions, Tasks, Project, Studio, Infra, Learning Track); ao fundo a conta e a engrenagem. O activo é um
  quadrado com fundo. O que não cabe na altura vai para o «…» (`fitActivity`, `features/shell.ts`): a vista aberta e o fundo nunca.
- **A engrenagem** abre um menu (`features/manage-menu.ts`), não um painel; o Ctrl+, abre as Definições. Uma linha nova chama uma
  acção que já existe. A conta saiu da barra de título.
- **Barra de estado:** letra da interface, uma só cor, sem fundos. Azul só dentro de um dev container. Um item sem texto não
  ocupa espaço (`.si:empty`): quem acrescenta um item deixa-o vazio quando nada tem a dizer, sem `display`. O contador de
  problemas desenha-se só pelo `app/status-problems.ts`. O `#st-sync` lê as refs do Commit Graph quando o ramo ou o commit mudam.
- **Barra de título:** «Personalizar o layout…», barra lateral, painel, Co-Dev; ligado, o ícone enche a zona que mostra
  (`.on-part`). A lupa só aparece quando a caixa de comandos não cabe.
- **Remote Explorer** (`features/remote.ts`): SSH e, do runtime ligado, os contentores e os volumes (porta `desktopPorts.runtime`,
  `platform/desktop/infra.ts`: `ps -a` e `volume ls` em JSON). Só lê; um contentor a correr abre um terminal (`exec -it`). Sem
  runtime ligado, «Ligar» usa o mesmo `rtConnect` do Infra. Teste: `tests/remote.r6c.test.ts` e o passo `containers`.
- **Tema «VS Code escuro»** (2026-12-29, pedido do dono; opcional, o de origem continua a ser o «Grafite laranja»): as cores do
  `2026-dark.json` do VS Code, código incluído. O golden das Definições foi regravado de propósito, só pela opção nova. Um
  contorno com a cor do acento escreve-se com `color-mix` sobre `var(--accent)`, nunca com o laranja à mão; o acento como texto
  é `var(--accent-ink,var(--accent))`. Testes: `tests/theme.dark-contrast.test.ts` e o passo `themeVscode` (um terminal já aberto).
- **GOTCHA:** `.spacer{flex:1}` é da barra de estado; noutra barra um `.spacer` estica o próprio botão.
- Testes: `tests/frame-bars.test.ts`, o «…» no `e2e/layout.e2e.ts`, o rodapé no `e2e/scm-git.e2e.ts`, o passo `frameBars`.

## Os painéis laterais (2026-12-22)

- **Só o que serve agora:** um filtro sem nada para filtrar, uma escolha com uma só opção e uma contagem a zero não aparecem
  (Tasks sem issues ou com um sprint, «Project knowledge» vazio, «Checkpoints 0», o «Replace all» sem resultados).
- **Em palavras:** o painel Co-Dev diz «whole project», «src, crates +5», «2 open · 1 done» (`codev/ui/pane-view.ts`); os
  padrões completos ficam na dica desse texto. O golden `#pane-codev` foi regravado por esta mudança.
- **O controlo segmentado (`.seg`) é neutro:** o laranja fica para a acção principal, não para dizer o que está escolhido.

## A camada desktop (`ui-app/src/platform/desktop/`, ADR-0004 U4h)

O que só existe na app Tauri (pastas no disco, autosave, terminal e git reais, modelos reais,
docker/kubectl) vive em `platform/desktop/`: `context.ts` (os clientes IPC, o objecto `R` =
`window.DXR`, processos `sh`/`git`/`stream`, a fila `enqueue`/`idle`, e os serviços tardios
`ctx.flushSave`/`ctx.syncGit`/`ctx.envFor`/`ctx.runInTerm`/… que cada módulo preenche) e um
módulo por área com um `install<Área>(ctx)` (terminal, workspace, git, llm, agent-tasks,
infra, remote, ext; o `demos` saiu na R3a do ADR-0006) + `selftest.ts`. O `bridge.ts` é só a composição: sai no browser, cria o
contexto, instala os módulos pela ordem das antigas secções (a ordem dos efeitos no eval
importa) e corre o arranque. Regra ao mexer: um módulo usa os serviços de outro SEMPRE por
`ctx.x(...)` no acto (nunca capturado no install), e nada de nomes soltos que resolvam para
um global por acaso. A U4h1 só mudou o código de sítio; a partir da U4h2 cada decoração
`window.X = …` passa a uma PORTA definida pela feature dona (`application/ports.ts`) e
registada em `app/desktop.ts` (`desktopPorts.<feature>`): o dono consulta-a no acto, nas
versões que publica, e a porta recebe a versão simulada como último argumento. Já migrado:
`scm` (commit/checkout/gitMerge/gfFinish — U4h2), `terminal` (run/termExec/promptHTML — U4h3), `stack` (dxRun/dxStop/drawStack) e `infra`
(rtConnect/k8sConnect/dxDeploy/VIEW.observe) — U4h4, `codev` (updateAgentUI/testProv/provState/
VIEW.settings/runMission) e `board` (runSprint) — U4h5a. O `SAMPLE` é estado que o
desktop configura (não uma decoração; o `LIVE_OK`, nunca lido, saiu na U7p11). `explorer` (syncTree), `welcome` (VIEW.welcome), `changelog`
(clLog/clShow) e `ext` (loadJSZip) — U4h5b. Ficam como CONTRIBUIÇÕES do desktop (não portas):
os itens do menu File, as entradas da paleta e o Ctrl+O — dissolvem-se quando as features
registarem os seus comandos (U7).

## A página com a janela fora da vista (`src-tauri/src/awake.rs`, 2026-12-27)

No macOS, com o ecrã apagado ou outra janela por cima, o WebKit larga a asserção do processo da página e o sistema
suspende-o cerca de 1 s depois da última chamada da app. A página que se viu há pouco tem 8 minutos de tolerância (o WebKit
regista `timeout: 480 sec`); a que nunca se viu (a app aberta com o ecrã apagado), nenhuma. Um evento (`emit`) é uma chamada
e acorda a página; a **resposta de um comando não**. O trabalho parava aí: o pedido ao agente acabava, o programa chegava
ao breakpoint, e a página só o sabia quando a pessoa voltava à janela.

- **`awake::hold()`** conta trabalho a decorrer; enquanto há um, a app chama a página (`eval`) de meio em meio segundo, e mais
  2 s depois do último (a página recebe a resposta e começa o que vem a seguir). Em repouso a thread espera numa condição,
  sem temporizador, e a página dorme. Os 2 s são menos do que qualquer leitura periódica da página (o Observe, de 3 em 3 s).
- **Quem o toma:** o turno (`codev_agent_send`, `agents_acp_prompt`, `assistant_chat_stream`, `llm_chat`), os comandos dele
  (`exec`) e o depurador enquanto constrói, lança ou deixa correr o programa. Uma sessão parada num breakpoint não o toma:
  espera pela pessoa (e quando é o Co-Dev que a conduz, o turno dele já o tem). Um comando novo do género toma-o também, e
  entra na lista do teste `the_work_takes_a_hold`.
- **Os agentes agendados não precisam:** correm num processo à parte (`agent schedule run`, pelo `systemd --user` ou pelo launchd), sem página.
- **O terminal e o RUN não o tomam:** um servidor de desenvolvimento corre horas. A saída deles chega por eventos.
- **O `background_throttling(Disabled)` do Tauri não serve:** desliga a suspensão também em repouso, e com o ecrã apagado não a
  evitou (2026-12-23). A janela do auto-teste deixou de o usar: tem a mesma política da app, e uma retenção a corrida toda.
- **Medido** (macOS 26.5, trabalho de 4 s, janela escondida). Antes: com a janela nunca vista, o macOS suspendeu a página 8 s
  depois de a app abrir e ela não voltou em 9 min; com a janela a voltar aos 8 s, a resposta de um comando chegou 3,7 s atrasada e
  a do turno 3,6 s, ou seja, só quando a janela voltou. Um WKWebView mínimo, visto e depois escondido, parou aos 8 min e assim
  ficou 330 s, até a app o chamar. Depois: 11 ms o comando, 0,2 s o turno e 0,2 s o depurador; em repouso a página esteve parada 9,7 s.
- Testes: `cargo test -p dxtutor-ide --lib awake`; o passo `pageAwake`. Só com `--only pageAwake` a janela nunca se mostra e o
  repouso é julgado; numa corrida com mais passos só se prova que o trabalho chega a tempo.
- Ver no sistema: `/usr/bin/log show --last 5m --predicate 'process=="runningboardd" && eventMessage CONTAINS "Suspending task"'`.

## Acções delegadas partilhadas (`ui-app/src/app/actions.ts`, ADR-0004 U5)

Os módulos sem despachante próprio emitem `data-action="dono:nome"` (+ `data-on`, o único payload —
os goldens tiram exactamente `data-action`/`data-on`) e registam a tabela com `registerActions`. O
despachante é o PRIMEIRO listener do document (primeiro import do `main.ts`) e imita o handler
inline: corre os antepassados com acção pela ordem da borbulha, `c.stop()` = `event.stopPropagation()`,
cede a um `el.onclick = f` posterior e a controlos desactivados. As acções chamam as funções
publicadas no acto (`callGlobal`) — não troques por ligações locais sem ver se alguém decora a
publicada. Handlers inline novos não: a métrica U5 do `ui-metrics.sh` está em 0, e desde a U5e o
CSP da app (`script-src 'self'`, sem `'unsafe-inline'`) bloqueava-os de qualquer forma. O passo `csp`
do auto-teste desktop prova-o na app real.

**Estilos (ADR-0012 B6 e B7).** O `style-src` do CSP é só `'self'`: um `style="…"` no markup, um `setAttribute("style", …)`
e um `<style>` criado em execução não têm efeito. Um valor fixo é uma classe; um calculado viaja em `data-sty-*`
(`app/drawn-styles.ts`) ou põe-se por `el.style.x`; uma folha que só se sabe em execução cria-se com o `adoptStyle`
(`app/adopted-styles.ts`). **GOTCHA:** o xterm cria `<style>` e escreve atributos de estilo; abre-se sempre com o
`openTerminal`, senão perde as cores e as medidas (os testes no jsdom não o vêem; vê-o o passo `terminalStyles`).
O `vite preview` dos e2e serve a página com o CSP do `tauri.conf.json`.

## O Studio do catálogo (`features/studio.ts`, 2026-12-23)

O catálogo é um selector com o nome inteiro de cada fornecedor e uma lista de uma linha por tecnologia (a variante, «PostgreSQL»
em «Amazon RDS», em cinzento). Abre nas aplicações: sem uma não há o que construir. Um desenho vazio diz só o primeiro passo, com
«Connect», «Clear design» e «Generate backlog» desligados e sem o erro da validação. Há uma só acção laranja.

## Atalhos e zoom (`features/shortcuts.ts`, `app/zoom.ts`, `platform/desktop/zoom.ts`)

- **Cada tecla anunciada faz o que o seu comando faz.** O e2e `e2e/shortcuts.e2e.ts` lê as teclas da paleta (`CMD`) e
  dos menus (`MENUS`), corre o comando numa página limpa (o `localStorage` também: os breakpoints ficam lá), abre-a
  outra vez, carrega na tecla e compara o que se vê; uma tecla sem efeito também falha. Tecla nova num menu ou na paleta
  = este e2e verde (`CI=1 npx playwright test -c ui-app/e2e/playwright.config.ts shortcuts`).
- **Uma só tabela (2026-12-31):** cada tecla da app tem uma linha em `app/shortcut-table.ts` (as teclas, o tema e o sítio
  onde valem); saem dela a lista das Definições e a página `reference/shortcuts` do site, nas duas línguas. O
  `tests/shortcut-table.test.ts` reprova duas acções com a mesma tecla no mesmo sítio, uma tecla da paleta ou de um menu
  que falte, a página do site por actualizar, uma tecla sem dono e dois listeners com a mesma tecla.
- **Ctrl+W, Ctrl+Tab (2026-12-31):** o Ctrl/⌘+W fecha o separador à vista; sem nenhum, fecha a janela (`services.frame.close`:
  o Auto Save grava primeiro), mas nunca com a tecla presa. No menu Window do macOS o «Fechar» do sistema, que traz sempre
  o ⌘W, deu lugar a um item nosso com ⇧⌘W. Ctrl+Tab e Ctrl+Shift+Tab mudam de separador, com Control também no Mac.
- **Ctrl+Alt não é Ctrl:** um listener de Ctrl+letra exclui o `altKey` (o Ctrl+Alt+P do PairCode abria também a paleta).
- **A paleta inteira corre num teste:** `tests/palette.run.test.ts` arranca a app do browser e corre cada comando; um que
  rebente, ou que não mude nem diga nada, falha.
- **Ctrl+L** abre ou fecha a conversa do Co-Dev (`toggleChat`, `features/codev.ts`); com o foco num terminal real a
  tecla é da shell (limpa o ecrã), como no VS Code.
- **Zoom da janela, só no desktop** (como o VS Code): Ctrl+= / Ctrl++ / Ctrl+- / Ctrl+0 (e o teclado numérico) e
  Ctrl+roda do rato; níveis −5…+8, factor 1,2^nível, guardado em `dx-zoom`; `plugin:webview|set_webview_zoom` (permissão
  `core:webview:allow-set-webview-zoom` na capability). Fora dos 100 %, o `#st-zoom` da barra de estado mostra a
  percentagem e um clique repõe. Com Alt a tecla não conta (o AltGr chega como Ctrl+Alt).

- **Anular e refazer** (`app/edit-history.ts`, 2026-12-01): o WebKitGTK da app no Linux NÃO liga Ctrl+Z/Ctrl+Shift+Z/
  Ctrl+Y ao anular nativo (medido com teclas X reais: nada acontecia). O editor guarda o histórico de cada ficheiro (o
  texto do FICHEIRO, em diferenças; escrever seguido sem pausa de 1 s nem Enter é um passo) e trata as três teclas e o
  menu Edit; sobrevive à troca de separador, e uma mudança feita por outro caminho (disco, Co-Dev, rename) apanha-se na
  pintura seguinte e também se anula. O Ctrl+Z do último bloco do Co-Dev continua primeiro. Nos outros campos de texto,
  o `shortcuts.ts` manda as teclas ao `execCommand('undo'|'redo')`. Testes: `tests/edit-history.test.ts`.

## A barra de título é nossa (`ui-app/src/features/titlebar/`, 2026-12-01)

A app corre **sem a moldura do sistema** (`decorations: false` no `tauri.conf.json`), como o Antigravity e o
VS Code: os controlos da janela são da IDE. Feature nova e tipada (A7/A8, está em `FEATURES`):

```
features/titlebar/
  domain/controls.ts       os três controlos e a sua ordem, o ícone/título de cada um (o do meio troca com o
                           estado), que parte da barra arrasta, o clique duplo, as 8 arestas e as classes das
                           pegas. PURO.
  application/             ports.ts (FramePort/FrameView) + frame-controls.ts (minimizar, maximizar, fechar,
                           arrastar, redimensionar; o estado «maximizada» pergunta-se SEMPRE à janela).
  ui/                      view.ts (o grupo nasce na `.tb-right` e as pegas na `.app`), actions.ts
                           (`win:*` no despachante partilhado + o rato), messages.ts (en/ptAO).
  infrastructure/frame.ts  a porta sobre o cliente IPC.
  index.ts                 composição; no browser `mount()` não faz nada e nenhum botão aparece.
```

- **O cliente IPC é `platform/tauri/frame.ts`** e é o ÚNICO sítio que nomeia os comandos do plugin de janela do
  Tauri (`minimize`, `toggle_maximize`, `is_maximized`, `close`, `start_dragging`, `start_resize_dragging`, com
  `label: null`). Tem de ser fora da subárvore: o A8 reprova a palavra `window` em qualquer ficheiro da feature
  que não seja o bridge — nos nomes dos comandos E no texto das mensagens (o `close` em inglês é «Close», não
  «Close window»). Não são comandos nossos: não entram na matriz de IPC (ficam 357).
- **Permissões** em `src-tauri/capabilities/default.json` (o `core:window:allow-start-resize-dragging` é novo; as
  outras já lá estavam, sem ninguém as usar). O `src-tauri/gen/schemas/capabilities.json` é gerado pelo build.
- **Redimensionar não depende do gestor de janelas dar arestas:** oito pegas finas (`.rz-grip`, 3 px nas arestas e
  8 px nos cantos) chamam o comando de redimensionar com a direcção; maximizada, as pegas saem.
- Um `mousedown` na barra arrasta a janela, menos onde o alvo (ou um antepassado até à barra) é um botão ou um
  campo — os menus, a caixa de comandos e os interruptores de layout continuam a ser cliques. `detail >= 2`
  (clique duplo) maximiza/restaura, como o `data-tauri-drag-region` do Tauri faz.
- Um erro da janela (uma permissão em falta) vai para um aviso: nunca um botão que não faz nada em silêncio.
- **Medido na app real** (2026-12-01, passo temporário do auto-teste sob Xvfb, depois removido): `frameless`, os
  três botões pela ordem, 8 pegas, os ícones desenhados, e as cinco chamadas à janela aceites (`is_maximized`,
  `toggle_maximize`, `start_dragging`, `start_resize_dragging`) sem erro de permissão. GOTCHA-Xvfb: sem gestor de
  janelas o `is_maximized` responde sempre `true` e o maximizar/mover/redimensionar não acontecem — o pedido chega,
  não há quem o execute; essa parte vê-se na máquina do dono, não no auto-teste.
- Os três `win-dot` decorativos (os pontos à macOS do protótipo) saíram do `index.html`. Nenhum golden mudou (a
  moldura não entra neles). Testes: `tests/titlebar.test.ts` (domínio, caso de uso com uma janela falsa, e a
  feature na cadeia real com o IPC falso: botões, arrasto, pegas, e no browser nada).
- Em fila, da mesma decisão do dono: os controlos de layout na barra («Customize Layout…», painéis, pesquisa), o
  diálogo «Customize Layout» (visibilidades, posição da barra lateral, alinhamento do painel, Full Screen/Zen/
  Centered, repor) e os Codicons nas barras.

## Personalizar o layout (`ui-app/src/features/layout/`, 2026-12-01)

A fase seguinte da mesma decisão: os controlos de layout na barra de título e o diálogo «Customize Layout».
Feature nova e tipada (A7/A8, está em `FEATURES`), a correr no browser e na app:

```
features/layout/
  domain/layout.ts        o estado (visibilidades da moldura, lado da barra lateral, caixa de comandos,
                          centrado, Zen), os valores por omissão, a leitura do que estava guardado, as
                          classes `lay-*` e as linhas do diálogo. PURO.
  application/            ports.ts (ShellPort/FullscreenPort/StorePort/LayoutViewPort) + layout-service.ts.
  ui/                     controls.ts (os dois botões da barra), dialog.ts (o `#lay`), actions.ts
                          (`layout:*` + Escape + Ctrl+Alt+B), messages.ts (en/ptAO).
  infrastructure/shell.ts a shell, o armazenamento local e o ecrã inteiro (janela da app, ou a API da página).
  index.ts                composição, `services.layout`, as entradas da paleta e do menu View.
  styles.css              as regras das classes e o diálogo (entra DEPOIS do shell.css — é a camada que
                          modifica a moldura; a ordem está em `app/styles.ts`).
```

- **Duas verdades, não:** a barra lateral primária, a secundária (o painel do Co-Dev) e o painel inferior
  continuam a ser as larguras que a `features/shell` guarda (`--side-w`/`--agent-w`/`--panel-h`), com os seus
  interruptores e atalhos; o diálogo LÊ-AS no acto e alterna-as onde vivem. O ecrã inteiro pergunta-se à janela.
  Só o que é novo (barra de menus, barra de actividade, barra de estado, lado da barra lateral, posição da caixa
  de comandos, centrado, Zen) é estado desta feature, guardado em `dx-layout` — **menos o Zen**, que nunca volta
  guardado (uma app a abrir em Zen esconderia tudo sem explicação).
- **Os nomes da moldura (2026-12-23):** as vistas da barra lateral, os menus de topo e as pastas do menu Ficheiro vêm de
  `features/shell.messages.ts`; os botões do painel inferior, de `panel/ui/toolbar-messages.ts`. O código continua a procurar um
  menu pelo nome em inglês (`MENUS.find(m => m.t === "File")`): só o que se lê muda.
  O mesmo vale para os itens: o rótulo no código fica, o que se lê vem de `features/menu-items.messages.ts` (na janela e na
  barra do macOS). Um item novo com rótulo literal entra em `MENU_ITEM_KEYS`; sem isso aparece igual nas duas línguas.
- **O tema claro (2026-12-23)** redefine em `features/theme.ts` todas as cores de texto, incluindo as do código (`--syn-*`), que no
  `theme.css` são para fundo escuro. Cada uma tem pelo menos 4,5:1 nos fundos da app (`tests/theme.contrast.test.ts`). Uma cor
  escrita à mão numa regra não muda com o tema: usa um token.
- **Janelas pequenas (2026-12-23):** no painel inferior as acções (`.panel-tools`) ficam sempre inteiras à direita e são os
  separadores que passam por baixo delas. Uma fila que só desliza na horizontal escreve-se `overflow:auto hidden`: com
  `overflow-x:auto` sozinho o eixo vertical também passa a `auto` e aparece uma barra de scroll ao lado
  (`tests/narrow-window.test.ts`).
- **A paleta de comandos (2026-12-23)** mostra uma só língua (`features/palette.commands.ts`): o rótulo com que um comando se
  regista em `CMD` não muda, porque há código que o procura. Um comando novo registado em inglês precisa do título em
  `COMMAND_PT`. A procura vale nas duas línguas e ordena por relevância; sem pesquisa vêm os cinco últimos usados
  (`dx2.cmdRecent`) e depois todos por ordem alfabética.
- **A moldura passou a ter medidas variáveis:** `--act-w` (barra de actividade), `--status-h` (barra de estado) e
  `--title-h` no `shell.css`; esconder uma barra é pôr a variável a `0px` e `display:none`. O `#rsz-side` lê o
  `--act-w`.
- **Barra lateral à direita:** ela e a secundária trocam de lado (como no VS Code) por `grid-column` explícito, e o
  arrasto dos separadores inverte-se — o `mkRz` da shell aceita o `inv` como FUNÇÃO e pergunta
  `services.layout?.sidebarRight()` no momento em que se agarra.
- **GOTCHA-grelha (corrigido a 2026-12-01, bug do #148): um painel escondido deixa de ser item da grelha.** A
  moldura é uma grelha CSS e o layout esconde partes com `display:none` — com colocação AUTOMÁTICA, cada parte
  escondida empurra as outras uma coluna. Medido no Chromium sobre a UI construída (1440×900): o Zen deixava o
  editor a **0 px** (faixas `0 0 1fr 0`, o editor caía na primeira; o corpo a 132 px), esconder a barra de
  actividade punha o editor a **250 px** (a largura da barra lateral), e a barra lateral à direita empilhava os
  quatro painéis em quatro linhas (editor 762×**290**, corpo a 0) porque a colocação esparsa salta de linha quando
  a coluna vem antes do cursor. Por isso **cada painel tem coluna E linha explícitas** (`.mid>.activity|.side|
  .edit|.agent` no `shell.css`; o layout troca-as com a barra à direita e o Zen dá a faixa toda ao editor). Nenhum
  teste sem motor de desenho vê isto — o jsdom não faz layout: a rede é o `e2e/layout.e2e.ts`, que mede a caixa do
  editor em cada combinação de classes `lay-*` e reprova um editor colapsado.
- **F11 e Ctrl+K Z** ficam nos atalhos globais (`features/shortcuts.ts`), que perguntam por nós no acto: o F11 é o
  «step into» quando há sessão de depuração (`dbgActive()`, novo export da `features/debug`) e o ecrã inteiro
  quando não há. O Ctrl+Alt+B (barra lateral secundária) é da feature. O F11 entrou no `ELSEWHERE` do
  `e2e/shortcuts.e2e.ts` (como o zoom: é da janela da app, e o headless não prova o ecrã inteiro do browser), e o
  `seen()` desse e2e passou a olhar para as classes `lay-*` — sem isso, o Ctrl+K Z parecia uma tecla sem efeito.
- **O alinhamento do painel inferior** (centro, justificado, esquerda, direita — o «Panel Alignment» do VS Code; linha na
  Posição do diálogo e quatro comandos da paleta) é estado da feature (`panel` no `dx-layout`, classes
  `lay-panel-justify`/`-left`/`-right`; o centro não tem classe e não muda nada). **Nenhum nó sai do sítio:** com uma
  dessas classes a `.edit` passa a `display:contents` e os filhos dela (separadores, migalhas, `.ebody`, `#panel`)
  entram na grelha da `.mid`, que ganha as mesmas quatro linhas; o painel atravessa as colunas do alinhamento e a barra
  lateral que ele cobre (e o seu `#rsz-*`) acaba por cima dele. Com a barra lateral à direita as colunas trocam e
  «esquerda» cobre o Co-Dev. O jsdom não faz grelhas: a geometria mediu-se no Chromium (as seis combinações) e o
  `tests/layout.test.ts` fixa as colunas lidas do CSS. Nada no código mede a `.edit` (verificado antes de lhe tirar a
  caixa). Barra de actividade secundária não existe no dxtutor (a lateral secundária é o painel do Co-Dev): não se
  inventou uma opção que não faz nada.
  Em Zen o alinhamento não conta (as regras levam `body:not(.lay-zen)`): a `.edit` fica com a caixa dela e o Zen
  dá-lhe a faixa toda, como sem alinhamento. O `e2e/layout.e2e.ts` mede também as seis combinações e o Zen com cada
  alinhamento.
- As entradas da paleta e do menu View são da feature (o padrão do zoom: `CMD.push` + redefinir o `items` do View
  e redesenhar a menubar), não do `app/commands.ts`. O `tests/notes.docs.test.ts` passou a aceitar o rótulo de um
  comando vindo do catálogo da feature (antes só olhava para os literais do `commands.ts`/`boot-steps.ts`).
- Nenhum golden mudou. Testes: `tests/layout.test.ts` (domínio, caso de uso com portas falsas, e a feature na
  cadeia real: os botões pela ordem, o diálogo, as classes, o lado da barra lateral, o Ctrl+Alt+B, a paleta e o
  menu). **Medido na app real** (passo temporário do auto-teste sob Xvfb, removido): os dois botões, o diálogo com
  as 11 linhas (12 com o alinhamento do painel), uma visibilidade a aplicar-se (a barra de estado sai do ecrã), repor, e as permissões
  `set_fullscreen`/`is_fullscreen` aceites.

## Os ícones da interface, medidos (`ui-app/src/boot.ts`, `scripts/icon-audit.mjs`, 2026-12-01)

Decisão do dono (a terceira parte do pedido do Antigravity): **os ícones ficam os nossos** — os Codicons do
VS Code são **CC BY 4.0**, não MIT como se pensava (no `microsoft/vscode-codicons` o `LICENSE` é CC BY 4.0 e só o
`LICENSE-CODE` é MIT), e trocar o conjunto por uma licença com obrigação de atribuição não se justificava. Em vez
da troca, afinaram-se os que estavam medidos fora de tom. **Nada de gosto: tudo medido no motor de desenho**
(`npm run icons:check` → `scripts/icon-audit.mjs`, Chromium pelo Playwright; o `getBBox` do próprio `<svg>`, que
conta os `transform` dos filhos).

O que a medição encontrou e ficou corrigido:
- **`class="fill"` não preenchia nada.** O `base.css` só tinha `svg.ico.fill` (a classe no `<svg>`), e a tabela de
  ícones põe `class="fill"` no CAMINHO: as 9 formas marcadas herdavam o `fill:none` do svg e desenhavam-se em
  CONTORNO (`sparkle`, `folder`, `folderOpen`, `dots`, `python`, `rust`, `broadcast`). Regra nova:
  `svg.ico .fill{fill:currentColor;stroke:none}`.
- **O buraco do `rust` era pintado com `--bg-side`** (`.ic-hole`): certo na barra lateral, errado em todo o resto.
  Agora é um buraco a sério — subcaminho com `fill-rule="evenodd"` — e o `.ic-hole` deixou de existir.
- **O `folder` desenhava fora do viewBox** (a aresta de baixo ia a x = −0,6, 15 de largura): `h-13` → `h-11.8`, e
  fica 1,6..14,4 como o `folderOpen`.
- **Descentrados**: `collapse` (6,75 / 6,5), `sparkle` (cy 7), `python` (cx 4,8 — só estava desenhada METADE da
  marca; a outra é a mesma forma rodada 180°), `rust` e `cloud`. Centrados por `translate` (ou pelos y absolutos,
  no `sparkle`).
- **O traço desenhado ia de 0,93 px (barra de estado, 13 px) a 1,58 px (cartão do Code review, 22 px)** — 70% de
  diferença no mesmo conjunto, porque só dois contextos ajustavam o `stroke-width`. Agora cada contexto que muda o
  tamanho ajusta-o para o traço VISÍVEL ficar nos ~1,15 px da base: 22 px → 0,84 · 15 px → 1,23 · 14 px → 1,31 ·
  13 px → 1,42.

Regras que ficam:
- **`npm run icons:check`** reprova um ícone cortado pelo viewBox, descentrado (centro a mais de 0,8 de (8,8)) ou
  fora do tamanho de tom (±28% da mediana, 11,6). `chev`, `close`, `win-close`, `win-min` e `dots` estão na lista
  `THIN`: são estreitos por natureza, como no VS Code.
- `tests/icons.test.ts` guarda o que se prova sem motor de desenho: a regra do `fill`, nenhum `.ic-hole`, nenhuma
  coordenada absoluta fora de [−0,5; 16,5] e o traço por tamanho.
- **Nenhum golden mudou**: os 7 snapshots que mostram ícones não contêm nenhum dos corrigidos (medido antes de
  mexer — `folder`, `collapse`, `python`, `rust`, `cloud` e `sparkle` não aparecem em nenhum), e o resto da
  afinação é CSS, que não entra nos snapshots.
- O conjunto `.cc-ico` do compositor (17/18 px, pesos 1,2–1,7) é outro e ficou como estava: foi afinado à mão para
  dar ênfase ao botão de enviar.

## CSS por feature (`ui-app/src/app/styles.ts`, ADR-0004 U6a)

Não há `public/styles.css` (partiu-se na U6a). Os tokens estão em `app/styles/theme.css`, a base partilhada
(reset, controlos, `.mini`/`.btn`/`.inp`/`.tag`/`.pcard`/`.tbl`/`.scm-row`, diálogo) em `app/styles/base.css`,
a moldura (barra de título, menus, actividade, painel lateral e inferior, barra de estado) em
`features/shell.css`, e cada feature no seu ficheiro (`features/<f>/styles.css` ou `features/<f>.css`).
Uma regra nova vai para o ficheiro do dono. O `src/app/styles.ts` lista-os pela ORDEM DA CASCATA: só conta
quando duas regras com a mesma especificidade em ficheiros diferentes disputam a mesma propriedade do mesmo
elemento. Um ramo que ainda edite o `public/styles.css` dá conflito modificado/apagado ao juntar-se:
mantém-se o apagado e as regras novas vão para o ficheiro do dono.

**Nada de `style="…"` novo no markup** (ADR-0012 B6; a métrica do `ui-metrics.sh` só desce): um valor fixo é uma classe
da feature, ou uma `u-*` do `app/styles/util.css` quando é o afinar de um só elemento; um valor calculado põe-se no
elemento depois de o desenhar (`el.style.x = …`, ou um `data-sty-bg|fg|w|c` no markup e o `applyDrawnStyles(host)` do
`app/drawn-styles.ts` logo a seguir ao `innerHTML`); num SVG, o `cursor` é um atributo de apresentação. Para provar que uma
conversão não muda nada, comparam-se no Chromium os estilos calculados de cada elemento, antes e depois.

## Textos por chave (`ui-app/src/app/i18n.ts`, ADR-0004 U6b)

Texto novo da interface nasce com chave: um catálogo tipado por feature (`en` + `ptAO`, dados puros — p.ex.
`features/scm/ui/messages.ts`) e `const t = translator(CATÁLOGO)` no módulo que desenha. Não há outro caminho:
o motor que traduzia a página depois de desenhada saiu na C2h do ADR-0011, por isso um texto escrito à mão no código
aparece sempre nessa língua. Mudar de língua recarrega a interface (U6c lote 3). O `tests/i18n.catalogs.test.ts`
verifica a estrutura de todos os catálogos (as mesmas chaves e os mesmos parâmetros, nada vazio) e o passo `noEngine` do
auto-teste prova na app que nada muda um texto já desenhado. O `features/i18n.ts` só guarda e muda a língua, e escreve as
teclas do macOS. Parâmetros entram tal e qual — escapa-os (`esc`) se forem para HTML.
Texto emitido por `domain/`/`application/` não importa o `translator` (lê o `window`): o motor recebe uma porta
`copy(chave)` declarada no seu `ports.ts`, com o catálogo em `application/messages.ts`, e a composição injecta
`translator(CATÁLOGO)` (é assim no quadro e na infra). Catálogos de texto NOVO (sem par no motor) ficam num
ficheiro à parte (p.ex. `git-messages.ts`): o teste verifica-lhes só a estrutura.

### O texto que nasce no Rust (`crates/tutor-text`, ADR-0023)

O que o backend diz à pessoa no momento (a razão de uma aprovação, um aviso, um erro) sai já na língua da interface, inglês
por omissão. A página diz a língua uma vez, antes de qualquer outro pedido (`ui_language_set`, no arranque do `bridge.ts`), e
mostra o texto como vem.

- Cada área tem um catálogo `text.rs` com `tutor_text::texts!`: uma função por texto, inglês e português lado a lado. Um
  texto sem uma das línguas não compila. Cada catálogo passa pelo `tutor_text::check` num teste (parâmetros iguais, nenhum
  português do lado inglês). Já lá estão as permissões (`tutor_agent::permissions::text`), o turno, os checkpoints e os erros do
  provedor (`tutor_agent::text`) e a sessão do Co-Dev (`codev_agent/text.rs`), e a actividade e as regras do Project (`tutor_board::project::said`, gravadas
  como código: `docs/areas/project.md`), os outros erros dele (`tutor_board::project::text`) e os comandos do quadro, os papéis e as regras do
  arquitecto (`board/text.rs`, `tutor_agent::text`). As worktrees têm o seu (`tutor_eval::gitwork::text`); a revisão, a autonomia, o
  pull request e a análise de segurança estão no `codev_review/text.rs`; os agentes da conta, o MCP, os plugins e os agendados no
  `agents/text.rs`; os hooks e o cliente MCP no `tutor_agent::text`. Correr, medir e avaliar código fica no `tutor_eval::text` (o avaliador no
  contentor recebe a língua em `DXTUTOR_LANG`), o resto do git no `gitwork::text`, as dicas no `tutor_llm::text`, e os servidores de
  linguagem e o PairCode no `text.rs` de cada um. As notas que só o modelo lê ficam de fora.
- Nenhum código decide pelo texto: compara um código (o «bloqueada» do registo usa `permissions::text::is_no_request`; a
  medição pergunta `codev_agent::unsandboxed`). A excepção é o cartão «sem chave» (`provider-errors.ts`), que ainda reconhece a frase:
  muda-se dos dois lados.
- O A13 do `arch:check` reprova um texto português novo fora dos catálogos, com ou sem acentos (`scripts/rust-pt.sh`; `--list` mostra
  os que há). Um texto para a pessoa vai para o `text.rs` da área. O `scripts/rust-pt-allow.txt` só encolhe: `*` nos ficheiros que
  só falam com o modelo, o número exacto nos outros. Prova-se com `bash scripts/rust-pt.test.sh`.
- Um teste em português usa `tutor_text::with(Lang::PtAo, …)`, só na thread dele; nunca o `set`, que é do processo inteiro.
- Testes: `cargo test -p tutor-text`, `cargo test -p tutor-agent the_reasons_come_in`, passos `backendLanguage` e `acpTools` do auto-teste.

## Globais e o registo de serviços (`ui-app/src/app/services.ts`, ADR-0004 U7)

Função ou estado de outro módulo lê-se por **import**, não pelo `window`; nada de `Object.assign(window, …)` novo
(a métrica U7 do `ui-metrics.sh` só desce e o A9 do `arch-check` reprova um ficheiro novo que publique). O que
ainda fica no `window`, e que sessão o desbloqueia, está no ADR-0004 («U7 — fecho»). A ordem de avaliação do `main.ts` conta: um import puxa a avaliação do
dono para mais cedo e troca a ordem dos efeitos. Se o dono avalia DEPOIS do leitor, o dono regista a sua API em
`services` (tipada por `import type`, que não muda a ordem) e o leitor chama-a no acto (`services.team!.isHuman(…)`),
nunca ao avaliar. Nos testes, o módulo vem fresco da cadeia do `bootApp` (`M = await import(…)` depois dele), não do
`window`. Antes de despublicar um nome, procura também os acessos dinâmicos (`callGlobal("x")`, `globalCalls`,
`window[nome]`) e os testes de outras sessões que o troquem.

### O terminal saiu do `window` (U7p23, 2026-12-22)

O `run`, o `runTask` e o `promptHTML` são exports do `features/terminal.ts`; as pontes correm um comando pelo
`services.terminal!.runTask(cmd)`, que só leva o comando (com pasta, ambiente ou Vault é o `DXR.term.runTask`). A ordem é
**PairCode → desktop → emulado**: o PairCode regista-se no `shareTerminal({ run, promptHTML })` e recebe em `next` a versão
de baixo. No e2e, o que chegou ao terminal lê-se no `pty_spawn` do backend falso, nunca trocando a função.

### O workspace saiu do `window`, e a guarda das fachadas (U7p22, 2026-12-22)

O `writeFile`, o `refresh`, o `extOf` e o `short` importam-se do `features/workspace.ts` (quem avalia depois dele) ou
lêem-se no acto pelo `services.workspace`. Nos testes, `workspaceApi()` do `harness.ts` dá essa API.

**`tests/window-facades.test.ts` guarda o que o `tsc` não vê:** arranca a app e confirma que cada nome lido do `window`
(fachada, cast, `callGlobal`, `declare global`) existe lá. O `FROM_OUTSIDE` é só para o que vem do Tauri, do browser ou de
uma biblioteca; o `KNOWN_BROKEN` são defeitos já anotados e só encolhe. Um nome que falte corrige-se no leitor (lição L29).

### Os separadores saíram do `window` (U7p21, 2026-12-22)

O `openTab`, o `openPath`, o `tabOf` e o `show` importam-se do `features/tabs.ts` (quem avalia depois dele) ou lêem-se no
acto pelo `services.tabs` (as pontes, a equipa, o Learning Track). **O `show` exportado é o composto com a barra de
acções** (Explain, Code review, Debug, RUN, Under the hood); o de dentro do ficheiro só desenha e não se exporta — com ele
a barra desapareceria sem erro. Nos testes, `tabs()` do `harness.ts` dá essa API, e é lá que se troca (`vi.spyOn(tabs(),
"openPath")`); no e2e abre-se um ficheiro pela paleta (`openFile` do `e2e/open-file.ts`).

O `tsc` não acusou quem os lia por `callGlobal`, por uma fachada na própria linha (`board.ts`), por `(G.openPath as …)(…)`
(o grafo) ou como opcional (lsp, runner, project, arch, jump): o `tabs.no-window.test.ts` carrega em cada um.

### A navegação de painéis saiu do `window` (U7p17, 2026-12-21)

O `goPane`, o `toggleSide`, o `togglePanel` e o `setPanelTab` são da `features/shell.ts` e já **não** estão no
`window`. Quem precisa deles escolhe pela ordem de avaliação do `main.ts` (o shell é o 74.º):

- **avalia depois** → `import { goPane } from "./shell"` (o `app/commands.ts`, o `app/boot-steps.ts`, os atalhos, as
  boas-vindas, o `pair.ts`, as pontes do painel, do runner e do salto, e a camada desktop);
- **avalia antes** → `services.shell!.goPane(…)`, **no acto** (o `run.ts`, o `stack.ts`, o `learn.ts`, o `scm.ts`, o
  `infra.ts` e as pontes do debug, do scm, do Co-Dev, da infra, do quadro, do testing e do codebase).

O `log` (o canal Output) saiu na U7p20 e o shell já não publica nada. Importa-se SEMPRE do `core.ts`, avalie-se antes ou
depois: é ele que o lê no acto no `services.shell`, e é aí que um teste o troca (`vi.spyOn(services.shell!, "log")`).

**GOTCHA-log-calado:** o `say` do `pair.ts` e o do `platform/desktop/context.ts` chamam o `log` dentro de um `try/catch`
vazio: um `log` que deixe de existir não dá erro, as mensagens é que desaparecem. O passo `outputDoor` prova-o na app.

**GOTCHA-porta-trocável:** o `app/chrome-actions.ts` resolve os quatro pelo **registo**, não por import, mesmo
avaliando depois. É de propósito: é o despachante partilhado dos botões da moldura, e é o `services.shell` que o
`tests/app.actions.test.ts` troca para ver que botão chamou o quê. Trocá-lo por imports torna o teste impossível de
escrever sem mexer no módulo.

**GOTCHA-duas-fachadas (lição L20):** o `features/shortcuts.ts` tinha **duas** fachadas do `window` no mesmo
ficheiro — o `G` no topo e o `KW` setenta linhas abaixo, cada uma com a sua declaração do `goPane`. Uma fachada
declara os campos que quer, por isso o `tsc` nunca acusa um campo cujo global já saiu: antes de tirar um nome,
`grep -n "window as" <ficheiro>` e revê **todas**. Quem apanhou o descuido foi um teste de comportamento
(`lsp.fallback-editor`, Ctrl+Shift+A), e o passo `paneNav` do auto-teste prova agora os três caminhos na app real.

## A porta da paleta (`features/palette.ts`, ADR-0011 U7p19, 2026-12-21)

A paleta é a porta de quinze módulos: o campo de texto do «novo ficheiro»/«nova pasta», a lista de ramos, o nome de
uma gitflow, o assistente, o endereço do Vault, a tarefa do RUN, o agente externo, o ramo de onde parte uma worktree,
o salto, as boas-vindas, o depurador, o Ops e o projecto do workspace. **Já não está no `window`.** Quem a abre:

- **por import** — quem avalia DEPOIS dela (posição 71 do `main.ts`): os atalhos, o explorador, o `app/commands.ts`
  (os comandos e os menus), as pontes das boas-vindas, do Vault, do deploy, do runner, dos agentes, das worktrees e do
  salto, e o auto-teste. `import { palette } from "…/palette"`.
- **pelo registo, no acto** — quem avalia ANTES: as pontes do depurador (42), do scm (45), do Co-Dev (50), do Ops (55)
  e do quadro (64), e o `app/workspace-projects.ts` (qualquer uma delas o puxa). `services.palette!.open(pre, cfg)`.
- O resíduo de uma feature continua a passar pela PONTE dela (`features/scm.ts` chama o `palette` que a sua ponte
  exporta), que por sua vez resolve pelo registo: a feature tem uma porta só.

**GOTCHA-porta-trocável:** o despachante da moldura (`app/chrome-actions.ts`) lê pelo registo mesmo avaliando depois,
porque é a porta que o `app.actions.test.ts` troca para gravar as chamadas dos botões fixos.

**GOTCHA-teste-com-paleta-real:** um teste que fazia `w.palette = …` já não intercepta nada. Ou troca
`services.palette` (só vale para quem lê pelo registo), ou — melhor — usa a paleta REAL depois do `bootApp`: escreve
em `#pal-in`, corre `palDraw()` e escolhe com `palRun(i)` (lista: `PITEMS`, ou os `.pi` do `#pal-list`). É o que o
amend do `scm.git-extras` e o ponto de partida das worktrees fazem.

**GOTCHA-guarda-do-overlay:** as pontes que devolviam `null` quando não havia `window.palette` passam a olhar para o
overlay (`if (!document.getElementById("pal"))`): o que pode faltar numa página é a moldura, não a função.

Prova na app real: passo `paletteDoor` do auto-teste (o import, a tecla Ctrl+Shift+P, o registo pela equipa, o botão
da moldura, o Escape a fechar e o nome fora do `window`).

## A barra de menus é texto por chave (ADR-0011 C2d, 2026-12-21)

Os 40 rótulos do `buildMenus` (`app/commands.ts`) vêm do catálogo `app/menus-messages.ts` (`tmn("chave")`); os que são
iguais nas duas línguas (Explorer, Source Control, Testing, Co-Dev, Terminal, Run Project…, Run Tests) ficam literais,
porque não há nada para traduzir. Mudar de língua **recarrega a interface** (decisão do dono, U6c), por isso o
`buildMenus` desenha sempre na língua certa e não é preciso reconstruir a barra ao trocar.

**GOTCHA-menus-do-desktop:** o `buildMenus` faz `MENUS.length = 0` e põe a barra do BROWSER (File, Edit, Selection,
View, Go, Run, Co-Dev, Terminal, Help). No desktop a barra é outra (File, Edit, View, Run, Co-Dev, Project, Pair,
Help): quem chamar `buildMenus` para inspeccionar tem de guardar o `MENUS` de antes e repô-lo — é o que o passo
`menuTexts` do auto-teste faz, e a sua asserção `restored` prova-o.

**A paleta e o arranque (C2e):** os rótulos do `CMD`, da barra de actividade e dos menus que o arranque monta vêm do
`app/labels-messages.ts` (`tlb("chave")`). **Um rótulo não identifica um comando**: muda com a língua. Quem quer correr
o que um comando faz chama a função; quem tem mesmo de o encontrar compara com `tlb("chave")`. O passo `paletteTexts`
do auto-teste prova que todos chegam à paleta e que se encontram pelo texto que se vê.

**O compositor do Co-Dev (C2f):** o `domain/composer.ts` só tem identificadores; o texto de uma acção do «/» é o
`act_<id>` do `codev/ui/composer-messages.ts`, o de um modo o `mode_<id>`, o de um modelo o `model_<desc>` (`composerText`).
Uma acção nova no `SLASH_ACTIONS` só compila com o seu `act_<id>`. Um comando com um nome por língua
(`/plan` e `/plano`) entra no `COMMAND_NAMES`: a lista vem do `slashActions(língua)` e o `namedCommand` aceita os dois sempre. **Um módulo que desenha ao avaliar** (o `codev.ts` monta
o compositor assim) importa o `features/i18n` primeiro: é ele que lê a língua guardada. Passo `composerTexts`.

**Tabelas de rótulos lidas ao desenhar (C2g1):** o `RIGHTS`, os templates `HT` e o `LT_BADGE` têm `get`s que lêem o
catálogo no acto; um valor calculado ao avaliar o módulo ficava na língua em que a página abriu. O que vai para o modelo
(`agentSys`) e para o `harness.toml` não passa pelo catálogo. Passo `featureTexts`, `tests/i18n.features.test.ts`.

## Janelas pequenas: nenhum painel por cima de outro (2026-12-22)

Relatório do dono (app macOS a ~1650×1040 e menos): o Co-Dev passava por cima do editor, o Explain tapava a conversa,
o compositor caía em cima do painel inferior, as boas-vindas ficavam com uma ou duas palavras por linha e a barra de
título mostrava os menus duas vezes.

- **A causa principal:** a coluna do editor era `1fr` (= `minmax(auto,1fr)`) e a `.edit` não tinha colunas — a faixa
  implícita `auto` deixava o filho mais largo (as boas-vindas, uma linha de código) alargar o editor para lá da coluna
  dele, por baixo do Co-Dev. Agora a `.mid` usa `minmax(0,1fr)` e a `.edit` `grid-template-columns:minmax(0,1fr)`.
- **Larguras pedidas vs. desenhadas:** `--side-w`/`--agent-w` continuam a ser o que a pessoa pediu (arrasto,
  interruptores, `services.layout`); a grelha desenha `--side-x`/`--agent-x` = essas larguras limitadas a uma
  fracção da janela (`max(170px,20vw)` e `max(300px,30vw)`). O `#rsz-*` e a barra lateral à direita usam os `-x`. O
  `mkRz` aceita o painel (`'.mid>.side'`) e parte da largura À VISTA.
- **Dentro do editor** a `.ebody` é um contentor de consulta (`container:ebody/inline-size`): o minimapa sai abaixo
  de 560 px, o Explain (`--cr-x`) e o diff do turno (`--td-x`) ficam a no máximo 60% do editor, o cabeçalho do Explain
  passa os controlos para a linha de baixo num painel estreito, e as boas-vindas passam a uma coluna pela largura do
  EDITOR (680 px), não da janela.
- **O compositor do Co-Dev** fica numa linha a qualquer largura (o modelo com reticências); abaixo de 330 px o esforço,
  o «/» e o mapa de agentes saem da barra (o «/» escreve-se). Os separadores do painel inferior deslizam em vez de
  ficarem cortados.
- **Menus duas vezes:** o `buildMenubar` passou a limpar a barra (o arranque desenhava-a por cima da que o zoom do
  desktop já tinha desenhado). `tests/menus.test.ts` prova-o.
- **macOS nativo:** `src-tauri/tauri.macos.conf.json` (o Tauri junta-o ao `tauri.conf.json` só no macOS; os arrays
  são substituídos, por isso a janela repete-se inteira) dá a moldura do sistema com a barra por cima
  (`titleBarStyle: Overlay`, título escondido, semáforos em 14,19). A porta `FramePort.nativeControls()` diz que os
  controlos são do sistema e a vista só põe `body.frame-native` (78 px à esquerda para os semáforos, barra de 38 px,
  menus a 13 px; os semáforos não seguem o zoom, por isso os 78 e os 38 px dividem-se por `--zoom`, que o
  `platform/desktop/zoom.ts` põe) — sem os nossos três botões nem as pegas. Linux e Windows ficam como estavam (`decorations: false`).
- Bordas mais calmas: o painel inferior e o cabeçalho do Co-Dev passaram de `--border` para `--seam`.
- **Provas:** `tests/window-fit.test.ts` (as regras, lidas do CSS), `e2e/layout.e2e.ts` (1024×700, 1280×800 e
  1650×1040: as quatro colunas encostam-se sem se sobrepor e nada do editor passa para o Co-Dev), e a app real no
  macOS a 1440×900 e 1022×699 (boas-vindas, ficheiro aberto, Explain, Run and Debug). Nenhum golden mudou: a
  mudança é CSS, a moldura e o `buildMenubar` (os goldens não os desenham).
- **Uma vista pinta só o seu separador (2026-12-22):** o `host` de um `VIEW.<kind>` é sempre o `#ebody`, que nunca sai
  do documento. Quem o guarda para pintar mais tarde pergunta ao `tabHostLive(host, kind, id?)` (`app/tab-host.ts`), não
  ao `isConnected`: senão escreve por cima do ficheiro aberto entretanto (lição L28, `tests/tab-host.test.ts`).

## As teclas no macOS (`app/keys.ts`, 2026-12-23)

Os textos escrevem-se com «Ctrl+…», uma só vez. Num Mac, o `markKeys` do `features/i18n.ts` passa-os por `keyLabels`: «Ctrl+Shift+P»
aparece «⇧⌘P». Ficam com ⌃ as que o sistema guarda para si (⌘`, ⌘Tab, ⌘Espaço, ⇧⌘3 a 6) e o Ctrl+C e Ctrl+D do terminal.
**GOTCHA:** com Option, o Mac entrega outro carácter (⌥⇧F chega como «Ï»): um atalho com Alt compara com `isLetter`, não com `e.key`; e um atalho
novo aceita `metaKey` além de `ctrlKey`, senão a etiqueta mente.

## Os menus da app na barra de menus do macOS (2026-12-22)

No macOS os menus vivem na barra do sistema. `features/native-menus.ts` traduz o MESMO `MENUS` que a barra da janela
desenha num menu nativo e entrega-o ao `platform/tauri/native-menu.ts` (o `Menu` do `@tauri-apps/api/menu`, carregado
só lá e só no macOS; a permissão é a `core:menu:default`, dentro do `core:default`). Quando fica posto, o `body` ganha
`native-menus` e a barra da janela sai. No browser, no Linux e no Windows nada muda.

- **O plano é puro** (`planNativeMenus`, `tests/native-menus.test.ts`): o menu da app primeiro (Acerca, Serviços,
  Ocultar, Ocultar outras, Mostrar tudo, Sair), depois os nossos pela ordem, o Window do sistema (Minimizar, Zoom, Ecrã
  inteiro, Fechar) antes do Help. O Edit leva no fim Cortar/Copiar/Colar/Seleccionar tudo DO SISTEMA: sem eles o ⌘C/⌘V
  não chegam aos campos do WKWebView; um item nosso do Edit com a tecla de um deles (o «Select all», Ctrl+A) sai, para
  não aparecer duas vezes. Os textos vêm dos mesmos catálogos que os da barra da janela (`menuItemLabel`).
- **Reconstrói-se** sempre que a barra da janela se redesenha (o `buildMenubar` chama `scheduleNativeMenus`), com 80 ms
  de pausa (o arranque redesenha-a meia dúzia de vezes); o menu anterior é libertado.
- **Os vistos e as listas seguem o estado.** A barra do macOS não pergunta à app ao abrir um menu, e o ⌘B só muda o
  `--side-w` no estilo do body. Por isso o plano refaz-se quando mudam o `style`/`class` do body (as larguras da shell, as
  `lay-*`) ou os stores, pelo bus (`agent:mode`, `layout:theme`, `workspace:changed`, `editor:tab`, `editor:tab-closed`), e o
  menu só se troca quando a `planSignature` (textos, teclas, vistos) mudou. Um item com `on` cujo estado não passe por aqui
  precisa do seu evento no `watchState`. `tests/native-menus.ticks.test.ts`.
- **GOTCHA-visto-do-sistema:** o macOS troca sozinho o visto do item clicado (o `Toggle` do muda): escolher outro modo
  deixava dois com visto, e escolher o actual tirava-lho. Depois de um clique num item com visto, o menu repõe-se sempre.
- **GOTCHA-mesmo-texto:** dois planos podem ver-se iguais e apontar para sítios diferentes (o «main.rs» de outro projecto no
  Open recent). Os itens nativos chamam a acção por uma tabela que se renova mesmo quando o menu não se troca.
- **Teclas:** `Ctrl+X` passa a `CmdOrCtrl+X` (⌘ no menu); um acorde («Ctrl+K V») não existe num menu nativo e fica sem
  tecla; ⌘A/⌘C/⌘V/⌘X são dos itens do sistema. O WKWebView dá a tecla primeiro à página, e os atalhos tratam ⌘ como Ctrl
  e fazem `preventDefault` — o item do menu só corre com a tecla que a página não quis (nunca as duas vezes). Visto na
  app real (2026-12-22): ⌘B alterna a barra lateral UMA vez (o item «Sidebar» tem ⌘B), ⌘⇧P abre a paleta, e o
  View → Command palette… da barra do macOS abre-a.
- GOTCHA: o «Barra de menus» do «Customize Layout» não muda nada no macOS (a barra da janela já não está lá).

## A linha do caminho (2026-12-22)

Só um separador com caminho (ficheiro, diff) tem a linha do caminho e as acções do editor. Nos outros o `show` põe
`no-crumbs` na `.mid`, o `--crumb-h` passa a 0 e o conteúdo começa por baixo do separador: «dxtutor › Settings» repetia o
título. As três grelhas (a `.edit` e as do `layout/styles.css`) lêem o `--crumb-h`. A linha fica na grelha com altura 0,
porque um `display:none` punha o conteúdo na faixa dela.

**Separadores e páginas de ferramenta (2026-12-23):** cada `kind` com `VIEW` tem o seu ícone no `tabIc` (o de ficheiro é só
dos ficheiros; `tests/tabs.test.ts` reprova uma vista nova sem ícone). O `drawTabs` põe o separador activo à vista duas
vezes: logo e no frame seguinte, porque a largura dos títulos ainda muda depois de desenhados (as teclas do macOS, o tipo de letra) e o × ficava fora da
barra. Vault, Deploy, Dependências e Onboarding usam a página do Ops: a mesma margem, o título e a frase por baixo.

O cabeçalho de um painel lateral (`.side-hd`) tem sempre 42 px, com ou sem botões: o título não salta ao trocar de painel.

## A ajuda dentro da app (`ui-app/src/features/help/`, 2026-12-31)

O separador «Help» (menu Help e paleta) mostra as notas das features (`features/<f>/notes.ts` e `notes.en.ts`), as mesmas de
que sai a documentação do site: procura, um tema com as acções dele, todas as dicas e uma dica por dia.

- As notas carregam-se num `import()` (`infrastructure/legacy-bridge.ts`), só quando o separador abre. Nenhum módulo do
  arranque pode importar `app/notes/registry` nem um `notes.ts`: voltavam ao pacote principal.
- `app/notes/registry.en.ts` é o par inglês do registo; o `tests/help.test.ts` reprova uma feature ou uma acção que esteja
  só num deles. Uma feature nova com notas entra nos dois.
- As dicas vêm do campo `tips` das notas: nenhuma se escreve só para a ajuda.
- Ao escrever só se redesenha a coluna dos resultados: a caixa fica com o cursor.
- O «About» diz a versão da barra de estado (`currentBuild`, `app/build-info.ts`).
