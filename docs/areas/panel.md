# Painel inferior real

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/panel/`, PTY, Problems, Output, Services). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Oitava feature: painel inferior real (`ui-app/src/features/panel/`)

Não é uma extracção do monólito: é a feature NOVA que, **só na app desktop**, substitui a
demo do painel inferior por dados reais do workspace (sessão `develop-painel-inferior`).
Nasceu tipada e em camadas (governada por A7/A8):

```
features/panel/
  domain/          types.ts, shell-integration.ts (OSC 633/OSC 7), links.ts (ficheiro:linha,
                   URLs), problems.ts (agrupar/filtrar/juntar LSP), naming.ts. PURO.
  application/     ports.ts + terminals.ts (instâncias, grupos de divisão, tarefas com código
                   de saída real, histórico de comandos), problems-service.ts (scan em voo
                   único + debounce), output.ts (canais).
  ui/              terminal-view.ts (xterm.js), problems/output/services/assistant-view.ts,
                   actions.ts (chave __panelActionHandler__).
  infrastructure/  tauri.ts (pty_*, problems_scan, ports_list, eventos) + legacy-bridge.ts
                   (ÚNICO com window: DXR/FS; publica DXR.term, termOwnsKey,
                   diagnostics/drawProblems/drawStack reais).
  index.ts         raiz de composição; só arranca com `isDesktop()`.
```

Backend: `pty.rs` (várias sessões por id, UTF-8 inteiro entre leituras, código de saída),
`shell_integration.rs` (bash `--init-file` com marcador `PS0`; zsh `ZDOTDIR`), `shellenv.rs`
(ambiente da shell de login, para os checkers verem o node do nvm/cargo do rustup),
`problems.rs` (cargo check/tsc/go vet/ruff/eslint → Problem; eslint segue o script `lint`
do `package.json`), `ports.rs` (`/proc/net/tcp`), `commands/panel.rs`.
Particularidades: (1) não entra no harness de goldens — o caminho do browser/testes continua
a demo e os goldens ficam intactos; a rede é `tests/panel.{domain,application}.test.ts` +
o passo `panel` do auto-teste desktop (`platform/desktop/selftest.ts`: PTY real, /dev/pts,
integração de shell, scan); (2) `runInTerm` (`platform/desktop/terminal.ts`) delega em `DXR.term.runTask` (tarefas num PTY); o terminal de
linha `#term` fica para o terminal partilhado do PairCode; (3) `features/shortcuts.ts` chama
`termOwnsKey(e)` nos atalhos globais — com o foco no xterm, as teclas são da shell excepto
a lista curta de `isAppKey` (estilo `commandsToSkipShell` do VS Code).

**O terminal como o do sistema (2026-12-31).** Regras:
- **A saída** vai pelo `Channel` de cada terminal (`on_data` do `pty_spawn`), em lotes de 5 ms. A vista acusa o que o xterm já
  desenhou (`pty_ack`); com mais de 384 Ki por desenhar o backend deixa de ler o programa até descer dos 96 Ki. Uma página que
  não responde atrasa o programa, nunca o pára (`FLOW_STALL`, 1 s).
- **As teclas** entram numa fila por terminal, escrita por uma thread: a ordem fica e a thread da UI não espera por um programa
  que não lê. O `pty_write` continua síncrono, só para manter a ordem de chegada.
- **De quem é cada tecla** decide-se só em `domain/keys.ts` (`terminalKey`). No macOS a IDE fica com as do Cmd e o Ctrl é da
  shell. A Option escreve os caracteres do teclado; «Option Key as Meta», no menu ▾, muda-o.
- **No macOS as shells são de login** (como no Terminal), e o histórico do zsh fica no ficheiro da pessoa.
- **A altura do painel** é de `features/panel-size.ts` (régua, duplo clique, setas); maximizado é a classe `panel-max` do body.
- **«Abrir no terminal do sistema»** (`src-tauri/src/system_terminal.rs`): só a pasta aberta ou uma dentro dela, programa de uma
  lista fixa e a pasta como um argumento, sem shell.
- Um terminal fechado desliga o seu `ResizeObserver`; o programa recebe a medida só quando ela muda e fica 60 ms.

**Problems, Output e Services (2026-12-23).** Tudo assenta na mesma margem (`--gut`), a posição de um problema fica à direita e a
ferramenta diz-se com o código («cargo check · E0308»). A tabela das portas cabe sempre: é o comando que encurta. O «Down» do
Compose só existe com serviços a correr. Os textos e os nomes dos separadores vêm de `ui/views-messages.ts` (`nameTabs` no
`index.ts`: os separadores nascem no `index.html` e no arranque, antes e depois do painel).
