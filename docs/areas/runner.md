# RUN: correr o projecto

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`tutor_eval::runplan`, `features/runner/`, Run log). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## RUN: correr o projecto como ele diz que corre (`tutor_eval::runplan`, 2026-12-01)

Decisões do dono: Ctrl+R e Ctrl+F5 = RUN; F5 = depurador quando há um alvo depurável, senão o RUN; Shift+F5 pára.
Na primeira vez o RUN mostra as maneiras detectadas (a recomendada à frente) e lembra a escolha por pasta; o
`.dxtutor/run.json` do projecto pode fixá-la para a equipa. Os logs vão ao vivo para o terminal de tarefa e para um
separador «Run log» (níveis, serviços, modo dev/debug). Fases: R1 detecção · R2 o RUN e as teclas · R3 o «Run log» ·
R4 integração.
- **R1 — o que corre (só leitura, regras no Rust):** `run_plan(root)` devolve cada maneira, com o comando EXACTO, a
  paragem, os comandos de logs por serviço, as portas, a ferramenta em falta e uma impressão digital
  (`fingerprint`: o comando + o texto do projecto que decide o que faz — a receita do Makefile, o script, a entrada do
  `run.json`; o R2 pede aprovação na 1.ª vez e quando ela muda). Ordem: `run.json` › devcontainer (a melhor maneira da
  raiz dentro da sessão, `container::session_run_line`) › Compose (Delonix primeiro num projecto Delonix — Delonixfile, manifesto ou o `.delonixignore`
  que todos os templates trazem —, senão Docker e Podman; só os motores instalados) › manifesto Delonix (`delonix build -t <img> -f Delonixfile .` só das
  imagens com o nome de um contentor/aplicação/stack, + `delonix stack apply -f delonix-manifest.yaml`; `kind:
  Container`, `Stack` e `Application`) › Makefile (`dev`/`run`/`start`/`serve`/`up`/`watch`, com o `##`) ›
  `package.json` (`dev`/`start:dev`/`start`/`serve`/`preview`, gestor pelo lockfile) › `cargo run [-p]`, `go run`,
  Django/FastAPI/`python3 main.py`. As ferramentas procuram-se no PATH da shell de login. Medido com os 13 templates e
  com `delonix init`: `docker compose config`, `delonix compose config`, `delonix stack validate` e `make -n` aceitam
  os comandos. Testes: `cargo test -p tutor-eval runplan`.
- **R2 — o RUN e as teclas (`features/runner/`, A7/A8; `app/run-keys.ts`):** as teclas, os menus, a barra do editor e
  a paleta chamam as MESMAS funções (`runProject`, `runOrDebug`, `stopRunOrDebug`), que lêem `services.runner` no acto;
  sem ele (browser, ou sem pasta) fica o de antes (o `dxRun` do Studio, o depurador). O F5 depura quando há sessão,
  binário Cargo na raiz ou `CMakeLists.txt` (`dbgHasTarget`). O Ctrl+R era o «recarregar» do webview (a página
  perdia o estado). Escolha: a da pessoa (`run-choice:<raiz>`) › a `default` do `run.json` › a única › pergunta na
  paleta. A aprovação partilhada mostra o comando, a pasta e o texto que o define, e só volta quando a impressão
  digital muda (`run-trust:<raiz>`, LS); CADA arranque vai à auditoria (`run.start`), e sem auditoria não corre. Uma
  configuração do devcontainer levanta a sessão primeiro, com as `forwardPorts` publicadas (`session_up_with_ports`).
  Corre num terminal de tarefa `RUN · <rótulo>` (interactivo) sem esperar pelo fim; um destacado (Compose/Delonix)
  fica «de pé» até ao Stop. Parar = `DXR.term.stopTask(rótulo)` (Ctrl+C no PTY, 8 s, depois mata) + o `stop` do plano
  num terminal `… · stop`. Testes: `tests/runner.test.ts`, `cargo test -p tutor-eval runplan forwarded`,
  `cargo test -p dxtutor-ide devcontainer`.
- **R3 — o «Run log»** (`domain/log.ts`, `application/run-log.ts`, `ui/log-view.ts`, `styles.css`): o separador do
  painel nasce no primeiro RUN (só desktop: nenhum golden muda). Entra a saída do terminal da tarefa (`runTask` com
  `onData`: o PTY entrega os pedaços ao xterm E ao registo) e, num destacado de pé, os `logs -f` de cada serviço do
  plano (`DXR.streamCmd`, `cd '<pasta>' && …`, mortos no Stop). Linhas limpas (CSI/OSC fora; o `\r` de uma barra de
  progresso fica com o último estado), o prefixo `serviço | ` só na saída de um Compose/Delonix, o nível pela linha
  (JSON/pino, logfmt, `[INFO]`, `ERROR:`, pânico, traceback, `error[E…]`), continuações herdam-no. 10 000 linhas no
  registo, 2 000 no documento; a vista ACRESCENTA nós e só redesenha tudo quando a corrida ou os filtros mudam; o
  campo do filtro nunca é redesenhado. Modo debug por pasta (`run-dev:<raiz>`): `DEV_ENV` por cima das variáveis do
  plano, reinicia o que corre e vai na linha da auditoria. O Compose corre em primeiro plano (`up --build`): os serviços
  chegam prefixados na saída da tarefa; o plano dá-lhe `COMPOSE_PROGRESS=plain` (no terminal, o progresso redesenha o
  ecrã e cada quadro seria uma linha). Testes: `tests/runner.log.test.ts`, `cargo test -p tutor-eval runplan`.
- **R4 — integração** (`domain/summary.ts`; no painel `domain/run-card.ts`, `ui/run-card-view.ts`): o runner guarda a
  última corrida da pasta (`last()`, esquecida ao trocar de pasta) e resume-a com as contagens do registo (`byService`:
  erros e avisos por serviço, que saem com as linhas que caem da cabeça) em `services.runner.summary()`; o painel lê-o
  no acto e põe o cartão «Run» no topo do Services (estado, comando, pasta, serviços → `showLog({service, level})` abre
  o Run log filtrado, as portas do plano em escuta ou não, Stop/Run). O `#st-run` (só desktop, antes do `#st-tests`):
  «▶ Run» parado (corre), «● rótulo» a correr, «✖ rótulo (código)» quando saiu mal (130 não conta) — os dois abrem o
  Run log. Barra e cartão acompanham no máximo 3×/s; o painel só redesenha com o Services à vista
  (`services.panel.redrawServices`). O passo `run` do auto-teste corre um Makefile real numa pasta temporária: Ctrl+R,
  aprovação, níveis, filtro, ligação, barra, cartão, modo debug e Shift+F5. Testes: `tests/runner.card.test.ts`.

**O Run log ficava vazio com a janela tapada (2026-12-22).** O desenho do separador ia só por `requestAnimationFrame`, que
o WebKit pausa com a janela atrás de outra (no macOS); o pedido ficava pendente, o `raf` nunca voltava a 0 e o separador
não desenhava mais nada nessa corrida, embora o registo contasse as linhas (o cartão do Services dizia «1 erro, 1 aviso»).
Medido: o passo `run` do auto-teste a seguir ao `debugR23` falhou 2 em 2 com «no output in the Run log»; com um
temporizador de reserva de 250 ms (o primeiro que chegar anula o outro) passa.
