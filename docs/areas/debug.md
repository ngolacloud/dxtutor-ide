# Run and Debug, o depurador real e o rr

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/debug/`, `dapc`, `dbgtools`, `rr`). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Quarta feature extraída: Run and Debug (`ui-app/src/features/debug/`)

Quarta aplicação do procedimento `extract-feature` (ADR-0002, Fases 0–4 concluídas).
Mesmas camadas e regra de dependências:

```
features/debug/
  domain/          breakpoints.ts (bpKey/bpLine/bpPath). PURO.
  application/     ports.ts + debug-engine.ts (makeDebugEngine: startDebug/dbgStep/dbgStop/
                   toggleBp, deps injectadas; store/editor/shell/view/notifier).
  ui/              actions.ts (1 listener delegado: data-action + data-on; chave própria).
  infrastructure/  legacy-bridge.ts — ÚNICO ficheiro que toca window.*.
features/debug.ts  RESÍDUO strangler + raiz de composição: DONO do estado (BPS, window-
                   backed) e do DOM (drawDbg/refreshDbg/renderDebugPane); compõe o motor
                   com os adaptadores do bridge, tem a tabela ACTIONS, e re-publica os shims
                   window.* (keydown/menus de v6 + a fachada dbgBreaks que o editor lê).
```

Governada pelas mesmas A7/A8 (está em `FEATURES`). Como o scm, o markup vive no
resíduo `features/debug.ts` e `ui/` só tem `actions.ts`. **Depuração real (ADR-0006, R4;
as sessões simuladas saíram na R1c2):** o motor é o gdb do backend (`debug_*`, adaptador
`infrastructure/tauri.ts`). F5 escolhe o programa (num projecto/workspace Cargo, `cargo
build` e o binário em `target/debug/` — `domain/session.ts::cargoTargets`; noutro, o
caminho do executável), lança o gdb, põe os breakpoints do gutter e corre; parado, o pane
mostra onde, as variáveis locais e a pilha, o editor pinta a linha (`dbgCurrent`), e
Continue/Step over (F10)/Step into (F11)/Stop (Shift+F5) seguem para o gdb. Sem gdb, di-lo
(com o que instalar). **GOTCHA-gdb-a-correr:** a sessão gdb é sequencial (um mutex por sessão, e o MI
não aceita comandos com o inferior a correr), por isso um breakpoint posto com o programa a correr NÃO
vai já — fica em `pendingGdb` e entra na paragem seguinte (`flushGdb`, chamado no `applyStop`), com um
aviso à pessoa; tirá-lo antes disso tira-o da fila, e o fim do programa esvazia-a. Numa sessão DAP o
ficheiro vai já (`setBreakpoints`), como sempre. Nunca chamar `debug_break` com a sessão a correr: o
comando bloquearia uma thread do runtime até o programa parar. Os containers `#pane-debug`/`#pc-dbg` nascem no `boot6` (no `app/boot-steps.ts`
desde a U4j5c; o arranque não corre no harness) e são reproduzidos como fixtures no golden.
Rede de segurança em `tests/debug.golden.test.ts` (goldens do pane/assistente sem sessão e
com breakpoints, a sessão real com IPC falso — construir, lançar, breakpoints, parar,
variáveis, passo, fim —, sem gdb, sem binários, erro do gdb, e o dispatch dos breakpoints)
e `tests/debug.domain.test.ts` (domínio puro).

### O pane na linguagem visual da IDE (2026-12-20)

O markup do pane saiu do resíduo para **`ui/pane-view.ts`** (puro: sem DOM, sem `window`; o `debug.ts` prepara
os dados e compõe). O que mudou, e porquê:

- **Ícones, não glifos.** Os controlos eram `▶ ↷ ↓ ■` (e `⤴ ⏸` no DAP) em texto; passam a ser os MESMOS
  ícones e nomes da barra flutuante (`dbgx-view.ts::icon`, `DBGX_MESSAGES` `tb-*` + `TOOL_KEYS` no título),
  com o continuar a verde e o parar a vermelho. Um controlo novo acrescenta-se ao `P` do `dbgx-view` — não
  se escreve um caractere no markup.
- **A sessão tem cabeçalho** (`.dbg-ses`): ponto do estado (`pdot st-stopped|st-running|st-starting`), o
  programa, o estado por extenso e o motor. O `.dbg-engine` ficou lá: é o que o passo `debug` do auto-teste lê.
- **`.sec-empty` só para vazios de verdade.** Onde o programa parou é conteúdo, num cartão (`.dbg-at`) que
  leva de volta à linha (`frame 0` no DAP, `open-frame` no gdb); «a arrancar»/«à espera» é uma nota
  (`.dbg-note`); a mensagem do motor é um aviso (`.dbg-msg`, com as mudanças de linha).
- **Nenhum estilo inline**: o `style="white-space:pre-wrap"` e o `style="display:flex"` do `×` de cada
  breakpoint viraram CSS (`.dbg-msg`, `.scm-row .ra.on`) — um `style` no markup vaza para o golden.
- **Todos os textos por chave.** O pane era bilingue por acidente (`"Parado em"`, `"Sem variáveis locais
  neste ponto."` em português; `"Variables"`, `"Call stack"`, `"Breakpoints"`, `"Start debugging (F5)"` e os
  títulos dos botões em inglês, com o resto já no catálogo). Entraram em `DAP_MESSAGES` (en + ptAO), e o
  «O programa terminou…» do motor em `DEBUG_ENGINE_MESSAGES` (`exited`/`exitedCode`).

GOTCHA-texto-na-língua: um teste ou um passo do auto-teste que procure a frase em português passa a falhar
quando ela nasce de uma chave (o `LOCALE` nasce `en`). O `selftest` do `debug` aceita as duas línguas; o
golden assere a inglesa.

Os três goldens do pane foram regenerados DE PROPÓSITO (a mudança visual é o pedido do dono, 2026-12-20) e
juntou-se o `pane-stopped-gdb`, que faltava — o pane parado não tinha rede. O `tests/debug.pane.test.ts`
prova o que o golden não prova: as acções nos elementos certos, os botões desligados fora de uma paragem,
nenhum `style=` de volta, e nenhum texto à mão (o `t` dos testes devolve a chave).

### O F5 no macOS e o assistente como no protótipo (2026-12-22)

Pedido do dono: «o modo Debug não está a funcionar, o RUN não está a funcionar, o estilo do modo debug não está igual ao
protótipo».

- **O `lldb-dap` do macOS não se encontrava.** Vem com as Command Line Tools (`xcrun -f lldb-dap` →
  `/Library/Developer/CommandLineTools/usr/bin/lldb-dap`) e com cada Xcode, mas o `/usr/bin` só tem o atalho do `lldb`, não
  o do `lldb-dap`, e o Mac não tem gdb: o `debug_capabilities` dizia `available: false`, o pane só mandava correr o
  `xcode-select --install` (já instalado) e o F5 num projecto Cargo ficava parado no depurador. `dbgtools::apple_dirs`
  acrescenta (só no macOS) as Command Line Tools e os `/Applications/Xcode*.app` aos sítios onde se procura. Medido nesta
  máquina: os passos `debug` e `debugR23` do auto-teste passaram de «sem adaptador» a PASS (sessão DAP real, breakpoint,
  variáveis, passo, fim; o teste LRU que falha, run to cursor). Teste: `cargo test -p tutor-eval dbgtools`.
- **O F5 sem depurador nenhum corre o projecto.** `dbgHasTarget` responde «não» quando o host disse que não há nem
  `lldb-dap` nem gdb: o F5 deixa de ficar num beco e faz o RUN (a decisão do dono de 2026-12-01: F5 = depurar quando há o
  que depurar, senão RUN).
- **O auto-teste no macOS:** o `mktemp -d` dá `/var/folders/…`, mas a raiz aberta chega canónica (`/private/var/…`), e o
  passo `run` falhava com «the temporary folder did not open» sem nada estar partido. As pastas temporárias dos passos
  passam por `pwd -P`.
- **O «Debug assistant» (#pc-dbg) na disposição do protótipo.** Era um cartão `.dbg-empty` com onde parou. Passa a ter,
  como o protótipo, o diário da sessão à esquerda (`.dbg-feed`: a faixa «Agora em…» e uma entrada por acontecimento —
  começou, a correr, parou, excepção/panic, fim — com a etiqueta colorida pelo tipo e a hora) e, à direita, a sessão, as
  variáveis do ponto e os próximos passos (`.dbg-p`: Continuar, Step over, Step into, Perguntar ao Co-Dev, Parar, com as
  teclas). O diário nasce das mudanças da sessão REAL (`domain/feed.ts::feedStep`), nunca de hipóteses inventadas; acabada
  a sessão, fica à vista com «começar outra». Markup em `ui/assist-view.ts`, textos `DAP_MESSAGES` (en + ptAO).
  Goldens regenerados DE PROPÓSITO: `feed-no-session` (o texto já não diz só «gdb» e ganhou o botão de começar) e
  `pane-no-session`/`pane-breakpoints` (a introdução diz «lldb-dap ou gdb»). Testes: `tests/debug.feed.test.ts`; o passo
  `debug` do auto-teste prova o diário numa sessão DAP real (começou, parou, os passos ligados e o fim).
- **Um projecto que não compila (relato do dono: «o debug ainda não funciona no meu projecto»).** O F5 compila antes de
  depurar; quando a compilação falhava, o erro ia só para o pane lateral «Run and Debug» e o assistente de baixo ficava
  igual — o F5 parecia não fazer nada. Agora o assistente mostra «A compilação falhou», cada erro como uma entrada que abre
  a linha no editor (`domain/build-errors.ts::parseBuildErrors`: o formato longo e o curto do rustc, o do gcc/clang/go; os
  avisos e as notas das bibliotecas ficam de fora), a saída do compilador e os próximos passos (pedir ao Co-Dev para
  corrigir, tentar de novo, limpar). Só a mensagem `buildFailed`/`buildFailedCmd` do motor conta
  (`splitBuildMessage`). Testes: `tests/debug.build.test.ts`; o passo `debug` do auto-teste parte o `main.rs`, carrega
  em F5 e exige o erro em `dbgself/src/main.rs:2`, sem sessão.
- **As Locals vazias e as «3 variables in scope» (relato do dono, no ping).** Um passo a partir do `return` pára na
  chaveta que fecha o `main`: aí o `lldb-dap` já não tem variáveis locais (o `args` saiu de cena; medido com o mesmo
  binário, fora da app: `Locals` → `[]` na linha 58, `[args]` na 17). A árvore estava certa; o diário contava, quando não
  havia locais, os GRUPOS (Locals, Globals, Registers) — `vars: locals.length || scopes.length`. Agora conta só as locais e,
  sem nenhuma, diz-o (`feedAtNoVars`); e um grupo aberto sem filhos mostra «Sem variáveis locais neste ponto» (ou «—»
  nos outros grupos) em vez de ficar vazio. Testes: `tests/debug.feed.test.ts`, `tests/debug.dap.test.ts`.

### O Co-Dev conduz esta sessão (ADR-0020 L1)

Os pedidos da ferramenta `debugger` do Co-Dev (`codev-agent://debug`) chegam ao `debug.ts`, que os passa um de cada vez
ao `engine.agentAct` (`application/agent-driver.ts`) e responde com `codev_agent_debug_reply`. O driver usa as MESMAS
funções dos botões (o breakpoint entra no gutter e na base, o `start` usa o `launchSession` com o alvo pelo id ou o teste
pelo nome — `domain/agent.ts::pickTarget`/`pickTestByName`, nunca a paleta —, e pára no panic), por isso a pessoa vê
cada passo; o pane diz «Co-Dev is driving this session — last: …» (`Session.agent`, só quando o Co-Dev agiu: os goldens
sem ele não mudam). GOTCHA-busy: com outra operação a correr (`guarded`), o pedido volta com «busy» em vez de esperar —
o clique da pessoa e o do agente nunca se cruzam. O estado que volta tem os caminhos relativos à pasta
(`agentState`). A mensagem do pane (um erro de construção, «o programa terminou») vai com ele: o motor guarda a última
(`lastMsg`, por cima do `store.setMessage`).

L2: o motor guarda a sessão que o Co-Dev lançou (`agent-driver.ts`); um `start` do mesmo programa fecha essa, e só essa,
e relança. Só os breakpoints que ele pôs seguem a linha quando o código muda: os da pessoa ficam na linha onde os pôs.
O passo `codevDebugCycle` do auto-teste faz o ciclo na LRU, do valor errado ao código 0.
- **As anomalias chegam ao Co-Dev (2026-12-22):** quando é ele a conduzir, a resposta da ferramenta `debugger` traz as anomalias de
  recursos medidas nesta sessão (`AgentState.anomalies`, as frases do `findingText`) com o pedido de as ligar ao código e sugerir
  uma optimização. O que cresce a cada volta diz-se uma vez (`memGrowth`), não uma vez por volta.

L3: «Co-Dev, investiga daqui» (`dbg-investigate`: a paragem, o separador do depurador e o cartão do panic) entrega a sessão
da pessoa (`engine.investigate` → `agent.handOver`) e abre um `/debug` pelo registo `codevAsk.investigate`. A partir daí o
Co-Dev pode relançar esse mesmo programa (`launchedBy`), e só esse. GOTCHA: no auto-teste o agente troca-se com
`registerInvestigator` (devolve o anterior, para o repor), senão o clique corria um turno do modelo. Passo `codevInvestigate`.

### O depurador interactivo (ADR-0020 L4)

- **O valor ao passar o rato:** o cartão é o do `lsp` (`#lsp-hover`); o `debug.ts` regista em `app/hover-value.ts` quem sabe o
  valor (`engine.hoverValue`), e o `lsp/index.ts` passa-o aos ganchos (`valueAt`). Só nomes e campos (`domain/hover.ts`).
- **Mudar uma variável:** `debug_set_variable` (`dapc::set_variable`; só com `supportsSetVariable`, nunca numa reprodução).
  O «✎» e o duplo clique abrem o campo na linha (`ui/var-edit.ts`); depois relê-se o frame inteiro.
- **Restart** (`rebuilt`): o `launchedBy` diz que teste ou alvo lançou a sessão; reconstrói-o antes de lançar. Com o programa a
  correr, espera que a operação em curso acabe (`busy`) — antes disso o `guarded` engolia o relançamento.
- GOTCHA: a seguir a uma paragem o editor desloca-se até à linha, e um deslocamento fecha o cartão. O passo
  `debugInteractive` espera meio segundo antes de mexer o rato.

### Depurador real da r23 F2a (`features/debug/`, `tutor_eval::dapc`)

O que o adaptador sabe fazer vem do `initialize` (`dapc::SessionCaps` no `LaunchInfo.caps`) e o que o host
sabe fazer do `debug_capabilities` (adaptador; `timeTravel` com o motivo: Linux, rr, gdb, `perf_event_paranoid`
≤ 1), perguntado uma vez ao abrir a pasta. A barra flutuante (`ui/toolbar.ts`, `#dbg-tb`, arrastável) mostra só
os controlos que funcionam (`domain/caps.ts::toolbarFor`) e lista os outros com o motivo; o lldb-dap não tem
`restartFrame` nem `stepBack`, por isso «Restart frame» e andar para trás ficam escondidos até ao rr (F2b).
Regras:
- Comandos novos: `debug_run_to` (breakpoint temporário + continue), `debug_restart_frame`, `debug_data_breakpoints`
  (`dataBreakpointInfo` + `setDataBreakpoints`; o lldb-dap pára com `reason: "breakpoint"` e `description: "watchpoint N"`),
  `debug_read_memory`, `debug_exception_filters` (só os que o adaptador oferece; o panic do Rust continua a ser o
  breakpoint de função `rust_panic`) e `debug_test_targets` (`tutor_eval::testbins`: `cargo test --no-run
  --message-format=json` + `--list --format terse`; lança com `--exact <teste> --nocapture`). `debug_launch` ganhou `args`
  e `debug_evaluate` o `context` (`repl` na consola: o lldb responde `(int) $0 = 3`).
- A consola diz «may run code»: o DAP não garante avaliação sem efeitos (decisão Q5 do AUDIT-r23). As definições
  de excepção são o panic e os filtros do adaptador; «`Err` por `?`» não existe.
- Triggered e grupos: o DAP não os tem; o cliente só envia um breakpoint com `trigger` depois de o programa parar
  no trigger (`armed`, por sessão) e não envia os de um grupo desligado (`bpActive`). Guardam-se na base do
  Project (migração 9: `breakpoints.trigger_on`, `grp`); o resto das definições (watches, grupos desligados, Just My
  Code, filtros, histórico da consola) no LS por pasta (`dbgcfg:<root>`).
- Parado numa biblioteca (um panic pára no `rust_panic`), o Just My Code selecciona o primeiro frame do projecto; o
  `dbgCurrent` e as inline values seguem o frame seleccionado. O pânico lê-se da saída do programa
  (`domain/exception.ts`) e o cartão `#dbg-exc` vive na `.ed-wrap` por baixo da linha. O Co-Dev recebe os
  contextos `frame` e `panic` (decisão Q3).
- GOTCHA-ordem: o `dx:workspace` do debug pergunta as capacidades num `setTimeout(0)` — o quadro carrega primeiro
  (`board.persist.test`) — e a sessão gdb não faz chamadas novas (`debug.golden.test` fixa a sequência).
- Testes: `cargo test -p tutor-eval dapc testbins dap::` (sessões reais com o lldb-dap e um projecto Cargo real),
  `tests/debug.r23.test.ts` e o passo `debugR23` do auto-teste (o teste da cache LRU do brief falha no depurador, a
  correcção `pop_front`, run to cursor, e passa).

### O F5 encontra o depurador e o programa (D1, `tutor_eval::dbgtools`/`dbgtargets`)

- **O depurador** procura-se no PATH da shell de login (o `setup` dá-o: `dbgtools::set_search_path(lsp::login_path)`;
  a app aberta pelo lançador não via o `lldb-dap` do swiftly nem o de `~/.local/bin`), em nomes com versão
  (`lldb-dap-18`, o do Ubuntu) e em `/usr/lib/llvm-*/bin`, `~/.local/share/swiftly/bin` e no LLVM do Homebrew; o gdb e o
  rr pelo mesmo PATH. O `debug_capabilities` diz onde os encontrou (`adapterPath`, `gdbPath`) e o que instala os que
  faltam neste sistema (`install`, pelo `/etc/os-release`: apt/dnf/pacman/zypper, `xcode-select` no macOS). O painel
  mostra-o (`ui/tools-view.ts`: os comandos com «Copiar» — o dxtutor nunca corre um `sudo` — e «Verificar de novo», que
  pergunta outra vez ao host); só com o gdb diz o que o lldb-dap acrescenta.
- **O programa:** `debug_targets(root)` lista o que se pode depurar — os binários e exemplos de cada pacote Cargo da pasta
  (`cargo metadata --no-deps`, até 2 níveis: workspaces, subpastas, `CARGO_TARGET_DIR`), os pacotes `main` de cada
  módulo Go (`go list`, construídos com `-gcflags=all=-N -l` para `app_local_data_dir/debug-bin/<hash>`) ou, sem nada
  disso, os executáveis ELF/Mach-O da pasta. Um só = esse; vários = a pessoa escolhe; nenhum = pergunta o caminho a dizer
  que não encontrou nada. `debug_build(root, id)` constrói pelo id com o comando do backend (a UI nunca manda um), no
  ambiente da shell de login. Python e Go: a secção seguinte.
- Testes: `cargo test -p tutor-eval dbgtools dbgtargets` (um workspace Cargo real), `tests/debug.find.test.ts`,
  `tests/debug.golden.test.ts` (a sessão real agora lista e constrói pelo backend).

### Python e Go (ADR-0016 D1–D3, ADR-0020 L5, `tutor_eval::dbglang`)

- **A linguagem sai do programa** (`language_of`): `python:<pytest|unittest>` ou um `.py` é Python; um binário com a marca do
  Go é Go; o resto vai para o lldb-dap. O `dapc::launch_any` escolhe o adaptador: o debugpy fala por stdio, o dlv liga-se
  de volta a uma porta nossa (`spawn_connecting`, `--client-addr`).
- **O debugpy:** o do projecto (`.venv`/`venv`), senão o de `~/.local/share/dxtutor/debugpy`. Sem ele, o erro traz o comando
  que o instala; o dxtutor não o corre. O `debug_capabilities(root)` depende da pasta (`python`, `go`): pergunta-se outra vez
  quando ela muda. Como corre ao ABRIR a pasta, só olha para os ficheiros do venv: nunca corre o `python` da pasta (podia vir
  com um repositório de outra pessoa). Esse só corre quando a pessoa ou o Co-Dev lança ou lista os testes.
- **Os testes** (`testbins`): `TestBinary.args` é um molde com `{test}`. Um módulo que não carrega ou um pacote que não compila
  vem em `error` e diz-se; os outros continuam a listar-se. O mesmo nome em dois pacotes pede `pacote::Teste`.
- **Uma falha pára por omissão** (`stop_on_failure`; a caixa do painel desliga-o), e o texto vem do `exceptionInfo`. O «Just My Code» salta o `site-packages`,
  o venv e a biblioteca do Go.
- **Passar o rato em Python** lê um campo do `__dict__` do objecto (`pythonField`): `a.b` podia ser uma `property`, que corre
  código. O objecto não se abre no cartão pela mesma razão; escrevê-lo usa o `__repr__` dele, como no painel.
- **O F5** só escolhe estes programas quando o depurador deles existe; com um `Cargo.toml` na pasta ou um Django
  (`manage.py`) nada muda.
- GOTCHA: a marca do Go está escrita ao contrário no `go_mark()`, senão o nosso próprio binário passava por Go.
- GOTCHA: a pasta pode ser um link (`/tmp` no macOS) e os adaptadores devolvem o caminho real: o `Folder` traduz.
- GOTCHA do auto-teste: a corrida tem um HOME só dela; o `selftest.sh` liga lá o venv do debugpy. Com o ecrã do Mac
  apagado a janela conta como tapada e o macOS suspende o processo da página ~1 s depois da última chamada da app: um passo
  que só espera nunca continuava, sem erro. O `keep_page_awake` (`lib.rs`, só no auto-teste) chama-a de meio em meio
  segundo; o `backgroundThrottling` do Tauri não o evita (medido em 2026-12-23).
- Testes: `cargo test -p tutor-eval --lib dbglang testbins dbgtargets dapc`, `tests/debug.languages.test.ts`, os passos
  `debugPython` e `debugGo`. Sem debugpy ou dlv, os testes reais saltam.

### Gravar e reproduzir da r23 F2b (`tutor_eval::rr`, `dapc::DapSession::replay`)

O rr grava (`rr record --bind-to-cpu=<primeiro núcleo P>`: num Intel híbrido o contador de saltos que o rr usa só
existe na PMU `cpu_core`; o rr < 5.9 não conhece o Meteor Lake) e serve a gravação (`rr replay -s 0`); o gdb em
modo DAP (`gdb -i dap -x <rr gdbinit>`, `attach {program, target}`) conduz a reprodução pelo mesmo `dapc`. O
`debug_capabilities` faz uma gravação de teste uma vez por execução (`rr::probe`): sem ela, `rr-cannot-record`
com as palavras do rr. Medido no spike e nos testes reais (`dapc::tests::real_replay_with_rr`):
- O gdb 15 em DAP NÃO tem `stepBack`/`reverseContinue`: andar para trás é a consola (`reverse-next`, `-step`,
  `-finish`, `-continue`); a posição é o `when`/`when-ticks` do rr; o `seek-ticks` do rr precisa de
  `extended-remote` (o `attach` do DAP liga com `target remote`), por isso viajar é um breakpoint temporário no
  sítio da paragem (frame 0) — ou, para uma escrita, o watchpoint no endereço (`*(0x… as *mut usize)`), porque um
  watchpoint pára a meio da linha — até o momento bater.
- GOTCHA-ticks: os ticks do rr são POR THREAD (medido: recuar até antes da thread do teste salta de 1179 para
  118907). Um momento é `(evento, ticks)`: o evento é global e, dentro dele, só corre uma thread.
- GOTCHA-SIGPIPE: o `rr replay` escreve a saída do programa reproduzido no SEU stdout; fechar esse pipe mata o rr
  no primeiro `printf` («Remote connection closed»). O `ReplayServer` drena-o sempre e manda as linhas à consola.
- O panic: o gdb só resolve `__rustc::rust_panic` (o lldb `rust_panic`); o «parar em panic» envia os dois.
- Um watchpoint (`watch -l`) vigia o ENDEREÇO: antes da função começar e depois de sair, outro código usa-o; as
  consultas contam uma escrita enquanto o frame dono da variável está na pilha (a escrita pode estar num método
  chamado: `c.order` muda dentro de `VecDeque::push_back` via `&mut self`) e param quando ele sai; nunca dão
  `continue` no fim da gravação (fecha a ligação do rr). Só pára quando o valor MUDA. O valor lê-se por `print *$N` (o `&expr` guardado), porque onde se escreve o nome
  pode não existir (`self` em vez de `c`). Para trás, a paragem mostra o valor de antes: as mudanças registam-se
  no caminho para a frente.
- A reprodução começa, para o humano, em `main` (um breakpoint-guarda); no fim, `continue` fica no fim.
- Um erro numa consulta ou viagem não fecha a reprodução (`guarded(…, keep)`).
- Testes: `cargo test -p tutor-eval -- rr:: dapc::`, `tests/debug.rr.test.ts` e o passo `debugRR` do auto-teste.

### O que o programa gasta, e as anomalias (2026-12-22, pedido do dono)

O F5 conta o que se passou e o que custou. O `debug_usage` (`tutor_eval::procusage`) lê o processo que o adaptador disse
(`systemProcessId` do evento `process`): no macOS o `proc_pid_rusage` v6 (CPU, `phys_footprint`, disco, energia, memória no
Neural Engine) e o tempo de GPU no registo de E/S (`ioreg`, `AGXDeviceUserClient`, ~22 ms); no Linux o `/proc/<pid>` e os
contadores DRM do `fdinfo` (GPU, e NPU pelos drivers `accel`). Só este processo, sem os filhos.
- **Nada é estimado.** O que o sistema não conta fica `null` e o pane di-lo («not measured here»); um contentor, um pod e uma
  gravação não se medem (o pid não é desta máquina), e a sessão gdb também não. É a memória que o processo ocupa, não a contagem
  de cada `malloc`.
- **Quando se lê:** de 400 em 400 ms só com o programa a CORRER e uma vez em cada paragem (`application/resource-meter.ts`);
  parado não há temporizador. A leitura a correr só muda `.ru-box` (`view.usage`), não o pane. Uma leitura que chega depois da
  paragem é deitada fora; uma que falha não dá custo nenhum a esse troço nem ao seguinte.
- **Troços e anomalias** (`domain/usage.ts`, puro): o tempo é o que o programa correu. Cada paragem leva o custo desde a
  anterior. As anomalias (memória que só cresce, alocação grande, um núcleo cheio, muito disco, GPU cheia, à espera) têm os
  limites em `LIMITS`; a mesma do mesmo sítio diz-se uma vez. Um limite só muda com um caso real que o justifique.
- **O Co-Dev sugere, a pessoa decide:** a anomalia aparece sozinha (no pane e no diário) com a evidência e um conselho fixo; o
  pedido ao modelo (`dbg-optimise` → `askOptimise`) é um clique, porque gasta o crédito da pessoa.
- **O pane:** secções que se fecham (`foldSection`, guardado em `dbgsec`; as excepções nascem fechadas), a função antes do
  ficheiro na pilha, e a descrição da paragem só quando não é um breakpoint nem um passo.
- **Goldens regenerados de propósito** (mudança de UI pedida pelo dono): `pane-no-session`, `pane-breakpoints` e
  `pane-stopped-gdb`. Testes: `tests/debug.usage.test.ts`, `cargo test -p tutor-eval procusage`, e o
  `real_session_with_lldb_dap` lê o processo real parado.

**Painéis estreitos (2026-12-23).** O assistente (`#pc-dbg`) decide pela largura DELE (`@container pcdbg`), não pela da janela:
abaixo de 620 px a coluna da sessão passa para baixo do diário, abaixo de 420 px a etiqueta fica por cima do texto. Na barra
lateral os títulos das secções nunca quebram nem centram. O separador escolhido do painel inferior entra sempre todo à vista.
Com menos de 215 px, o «Começar a depurar (F5)» usa letra e margens menores, para não partir em duas linhas.
