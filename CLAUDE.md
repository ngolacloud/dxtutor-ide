# CLAUDE.md — dxtutor IDE

Desktop IDE (Tauri 2 + Rust) para o protótipo Co-Dev. Este ficheiro é o harness
de arquitectura: o mapa das camadas, a regra de dependências, os invariantes que
não podem regredir, e os comandos para os verificar. Lê isto antes de tocar nas
features em Clean Architecture (`ui-app/src/features/codev/`,
`ui-app/src/features/codereview/`) ou de extrair uma feature nova.

## Como se trabalha: `/adr` (ADR-0009, 2026-12-16)

O trabalho que falta está na fila `docs/architecture/PENDENTES.md` e nos ADRs (`docs/architecture/README.md`: a definição de «pronto» —
testes automáticos, passo do auto-teste na app real fora do ecrã, e2e quando há UI, checklist ao vivo do dono quando
precisa de conta/crédito/hardware). A skill `/adr [n]` (`.claude/skills/adr/SKILL.md`) leva um ADR até lá, uma fatia
por PR para a `develop`, numa worktree própria, sem trailers de IA e sem merge. Os ADR-0001…0008 são histórico.

## Comandos (correr da raiz)

> `node`/`npm` são via **nvm** nesta máquina:
> `export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"` antes de `npm …`.

| Objectivo | Comando |
|---|---|
| **Typecheck + build da UI** | `npm run ui:build` (`tsc --noEmit` + `vite build`) |
| **Testes unitários + golden** | `npm run ui:test` (vitest) |
| **Lint de arquitectura** | `npm run arch:check` (`scripts/arch-check.sh`) |
| **Dependências sem vulnerabilidades** | `cargo deny --locked check advisories sources` + `npm audit --audit-level=high` (o `security.yml`) |
| App completa (embute a UI em compile-time) | `npm run dev` / `npm run build` |
| **Guarda dos comandos do Claude Code** | `bash scripts/claude-guard.test.sh` (o hook do `.claude/settings.json` recusa `rm -rf` em `.worktrees/`, `git stash` sem nome, atribuição a IA e `push` forçado, e pergunta antes dos scripts `prod-*`; ADR-0009 H9.5) |
| **Auto-teste na app real, fora do ecrã** | `sh scripts/selftest.sh [--only passo,passo]` (veredicto do JSON: 0 passou, 1 falhou, 3 um passo pedido não correu; ADR-0009 H9.4) |
| **Só o que a mudança pede** | `scripts/verify.sh` (`--plan` mostra, `--base REF`, `--e2e`, `--clean`; ADR-0009 H9.3) |

O `ui:test` usa no máximo 6 workers (`ui-app/vitest.config.ts`, medido em 2026-12-03): com ~21 o 1.º `bootApp` de
cada ficheiro passava de ~1 s para 11–20 s e dava falhas por tempo limite com a máquina carregada; mais workers só
disputam a CPU. Para outro número, `npm run ui:test -- --maxWorkers=N`.

O Tauri embute `ui-app/dist` em **compile-time** (`beforeBuildCommand` corre
`ui:build`): para ver uma mudança de UI na app, é preciso `ui:build` **e** rebuild
do binário. O binário fica em `<repo>/target/debug/` (não em `src-tauri/target/`).

## Invariantes (verificados por `arch:check`, não podem regredir)

`scripts/arch-check.sh` é a porta de CI leve (estática, sem compilar, sem
dependências — só `bash`/`awk`/`grep`). Verifica:

- **A1–A3** — os 469 comandos Tauri registados em `generate_handler!` batem certo
  com os `#[tauri::command]` por ficheiro e com a matriz `docs/architecture/IPC-MATRIX.md` (1:1).
- **A4–A5** — a cadeia de build aponta para a UI oficial única (`../ui-app/dist`);
  nenhuma config referencia `ui/` ou `ui-next/`. **Nunca** trocar `frontendDist`
  para `ui-next`.
- **A6** — baseline de `@ts-nocheck` (**directiva** `// @ts-nocheck`, não a palavra
  em prosa): **0 ficheiros** desde a U4j5b do ADR-0004 (era 11). Nenhum ficheiro da UI
  pode voltar a ter a directiva: código novo nasce tipado.
- **A9** — só os ficheiros da lista `A9_ALLOW` publicam no `window` (`Object.assign(window, …)`, `window.X = …`,
  uma superfície `publish({ … })` das pontes ou uma escrita por fachada `const G = window as …; G.X = …` — fecho da
  U7 do ADR-0004, medida corrigida na U7p). Código novo não publica: lê por import, pelo store de `app/store`
  ou pelo registo `app/services.ts`. A lista só encolhe — um ficheiro que deixa de publicar sai dela (o A9
  falha até sair). As métricas «globais publicadas» e «shims de estado» do `ui-metrics.sh` também só descem.
- **A10** — só os comandos da lista `SYNC_ALLOW` são síncronos. No Tauri um `#[tauri::command]` sem `async` corre
  na thread da UI: enquanto dura, a janela não responde (medido em 2026-11-26: o `fsync` do SQLite e as leituras do
  keychain no arranque deram «not responding» com a máquina carregada). Comando novo nasce `async` (o trabalho bloqueante
  vai num `spawn_blocking` quando é longo). Ficam síncronos só os que dependem da ORDEM de chegada (teclas e tamanho do
  terminal, mensagens a um agente/par/assistente em curso, gravações com debounce) e os puros e baratos.
- **A11** — o CSP é a barreira entre um script e a shell da pessoa (o terminal, o `exec` e o `run_shell`): o
  `script-src` e o `style-src` são só `'self'` (nenhum estilo no markup nem `<style>` criado em execução: ADR-0012 B7), o `frame-src` só desta máquina e o IPC só na janela `main` (sem `remote`). O passo `csp` do
  auto-teste prova-o na app (inline, `eval`, `new Function`, `blob:`, `data:`, `javascript:` — nenhum corre). ADR-0013 S6.5.
- **A12** — a página não corre `git` pelo `exec`: o git da UI vai pelos comandos `git_*` (as regras no backend) e o
  `exec` recusa-o (`GIT_VIA_EXEC`) fora do auto-teste. ADR-0012 B3.
- **A13** — nenhum texto português novo no Rust fora dos catálogos (`tutor_text::texts!`, no `text.rs` da área), com ou sem acentos: o
  que a pessoa lê sai na língua da interface. A lista `scripts/rust-pt-allow.txt` (quase só texto do modelo) só encolhe. ADR-0023 T8.
- **A7–A8** — fronteiras da Clean Architecture das features extraídas (abaixo).
  A var `FEATURES` do `arch-check.sh` lista quais governam (hoje `codev`, `ext`,
  `codereview`, `scm`, `debug`, `board`, `visualizer`, `infra`, `panel`, `learn`, `arch`, `testing`, `lsp`, `project`, `hood` — o «Under the hood» e o traço reais da A8 — `ops` — o separador Ops da A9 —, `codebase` — Dependencies e Onboarding da A10 —, `comments`, `welcome` — a página de boas-vindas da r23 F6 — `protect` — a protecção de dados da r23 F4a — `vault` — o Vault da r23 F4c — `deploy` — o deploy guiado da r23 F4c2 — e `integration` — o painel «Rever e integrar» da fase 4 do Multi Co-Dev — `editing` — pares, aspas e indentação ao escrever —, `agents` — as CLIs de agentes de outros em terminais do dxtutor —, `sessions` — a barra lateral projecto → checkout → conversa/agente —, `preview` — a pré-visualização localhost —, `inbox` — a caixa «Precisa de ti» —, `costs` — o custo e a qualidade dos agentes —, `workflow` — o desenho que os agentes seguem (ADR-0022) —, `schedules` — o painel dos agentes agendados —, `jump` — a paleta de salto (Ctrl+Shift+J) —, `help` — a ajuda dentro da app — e `explorer-menu` — o botão direito numa pasta do explorador, com o fluxo do projecto: backlog pelo Co-Dev, Project, conversa, testes, lint, RUN, terminal); cada nova
  extracção acrescenta-se lá. A `arch` (Studio de arquitectura de sistema, separador «Architecture»)
  é uma feature nova e tipada, separada do Studio do catálogo cloud (`features/studio.ts`). Nota: desde a U4i do ADR-0004 nenhuma
  feature tem `@ts-nocheck` (os resíduos `infra.ts`/`visualizer.ts` e o interpretador `vzRun`
  foram tipados), o `boot.ts` também (U4j1) e, por fim, o `app.ts` (U4j5b), que depois se dividiu
  em `app/commands.ts` (CMD/menus) e `app/boot-steps.ts` (boot, boot3–boot6) e deixou de existir (U4j5c).

## Arquitectura da feature Co-Dev (`ui-app/src/features/codev/`)

Piloto de Clean Architecture (ADR-0002). A feature está extraída do monólito
(`app.ts`/`v5.ts`/`v6.ts`) em camadas com fronteiras tipadas e verificadas:

```
features/codev/
  domain/          tipos, policy (approvalFor), composer, project-commands, agent-events,
                   provider-errors, pricing.
                   PURO: sem DOM, sem window, sem Tauri, sem importar de fora.
  application/     casos de uso: ports.ts + live-chat / agent-chat / tool-executor.
                   Deps injectadas por argumento; sem HTML. Cancelamento por AbortSignal.
  ui/              chat-view.ts (dono do DOM/markup) + actions.ts (1 listener
                   delegado no document: data-action + data-on, sem onclick inline).
  infrastructure/  legacy-bridge.ts — ÚNICO ficheiro que toca window.* (tipado).
  index.ts         raiz de composição: liga adapters (bridge) ↔ ui ↔ casos de uso.
features/codev.ts  RESÍDUO strangler (fora da subárvore): publica os shims window.*
                   que app.ts/board.ts ainda resolvem por global. Transitório.
```

### A regra de dependências (o centro não conhece a borda)

```
         domain  ←  application  ←  ui
            ↑            ↑           ↑
            └──────── index.ts ──────┘   (composição)
                         ↓
                 infrastructure (window)
```

- **`domain/` não importa `application/`, `ui/` nem `infrastructure/`.**
  Verificado por **A7** (reprova qualquer especificador de import com um segmento
  `application|ui|infrastructure`).
- **Só `infrastructure/legacy-bridge.ts` toca em `window`.** Todo o resto da
  subárvore (`domain/`/`application/`/`ui/`/`index.ts`) lê o mundo por imports do
  bridge ou por deps injectadas. Verificado por **A8** (`window` como código — pós
  strip de comentários — em qualquer outro ficheiro = falha).
- **Propostas de ficheiro inteiro revêem-se no editor** (2026-11-26): quem só tem o ficheiro novo inteiro (o
  `write_file` do chat antigo em Manual/Assistido, o painel Explain / Code review) chama `proposeInEditor`
  (`codev/index.ts`, em `services.proposals`). `domain/proposal.ts` tira do diff os blocos (só as linhas que mudam)
  e `application/local-proposals.ts` dá-os à MESMA revisão de hunks do agente v2 como sessão `local:` — o `review`
  da composição encaminha essas sessões para lá em vez do backend; no fim só os aceites são escritos. **W2 (2026-12-14):** o
  chat antigo (`doTool`, browser e modelos sem ferramentas) escreve SEMPRE por aqui, em todos os modos; onde o modo não
  pergunta, `propose(…, {auto: true})` aplica os blocos à vista, sem barra — nunca o ficheiro inteiro por fora do editor. O
  `hunk_applied` aceita `before` (o texto de antes, para o Ctrl+Z, quando quem escreve já o tem).
- O resíduo `features/codev.ts` é a excepção explícita: é o monólito a ser
  estrangulado, publica os shims e **não** é governado por A7/A8. Desaparece quando
  os consumidores (app.ts/board.ts) migrarem (passo 6 do ADR: trocar `window.FS`
  por comandos Tauri).

## Áreas (`docs/areas/`, ADR-0009 H9.6)

O que é só de uma área vive em `docs/areas/<área>.md`. **Antes de mexer numa área, lê o ficheiro dela** (as regras,
os GOTCHA e os testes que a provam estão lá); o que vale para o repositório inteiro fica neste ficheiro. Um comando
Tauri novo, uma acção que muda algo fora do editor ou código que toca segredos lê também a `security.md` (S1–S5, aprovação
e auditoria).

| Área | Lê quando mexes em |
|---|---|
| [Co-Dev: o editor, a especificação, a porta guiada, o depurador e os tokens](docs/areas/codev.md) | o agente v2 do Co-Dev (`features/codev`, `codev_agent`, `tutor_agent`): E1–E4b, /debug, /pricing, diff do turno, tokens, mensagens a meio do turno, mapa de agentes |
| [Explain · Code review · Under the hood](docs/areas/codereview.md) | `features/codereview/`, o painel `#cr-side` |
| [Source Control, git real e IA nas acções git](docs/areas/scm.md) | `features/scm/`, `tutor_eval::gitwork`, mensagens de commit e pull requests |
| [Run and Debug, o depurador real e o rr](docs/areas/debug.md) | `features/debug/`, `dapc`, `dbgtools`, `rr` |
| [Quadro Tasks: backlog, sprints e kanban](docs/areas/board.md) | `features/board/` (o painel Tasks e o quadro do browser, não o Project) |
| [Multi Co-Dev: plano paralelo, sessões, worktrees, porta de integração e autonomia](docs/areas/multi-codev.md) | várias sessões Co-Dev, worktrees por issue, revisor, porta de integração, autonomia e PRs |
| [Project: /backlog, /project, métodos e métricas](docs/areas/project.md) | `tutor_board::project`, métodos (Scrum/XP/Kanban), relatórios e insights |
| [Visualize execution](docs/areas/visualizer.md) | `features/visualizer/` |
| [Infra: o painel do projecto aberto](docs/areas/infra.md) | `features/infra/`, `infra_overview`, ambientes |
| [Painel inferior real](docs/areas/panel.md) | `features/panel/`, PTY, Problems, Output, Services |
| [A moldura da UI: camada desktop, acções, atalhos, barra de título, layout, ícones, CSS, textos e serviços](docs/areas/ui-shell.md) | `platform/desktop/`, `app/actions.ts`, atalhos e zoom, `features/titlebar`/`layout`, ícones, CSS por feature, i18n, `app/services.ts`, `features/help` |
| [RUN: correr o projecto](docs/areas/runner.md) | `tutor_eval::runplan`, `features/runner/`, Run log |
| [Agentes externos, Sessions, pré-visualização, quotas, worktrees, «Precisa de ti», agendados e salto](docs/areas/agents-sessions.md) | `features/agents`, `sessions`, `preview`, `quota`, `worktrees`, `inbox`, `schedules`, `jump`; ACP |
| [Learning Track e plugins de curso](docs/areas/learn.md) | `features/learn/`, `crates/tutor-plugins`, `courses/`, avaliação no devcontainer |
| [Extensões VS Code (contribuições declarativas)](docs/areas/ext.md) | `features/ext/`, VSIX, Open VSX |
| [Testing real](docs/areas/testing.md) | `features/testing/`, separador «Tests» |
| [O editor ligado ao servidor de linguagem](docs/areas/lsp.md) | `features/lsp/`, `lsp.rs`, registo de linguagens, overrides, receitas |
| [Studio de arquitectura de sistema](docs/areas/arch-studio.md) | `features/arch/`, `tutor_eval::arch` |
| [Escrever código e comentários de linha](docs/areas/editing-comments.md) | `features/editing/`, `features/comments/` |
| [Segurança do dxtutor, aprovação e auditoria, protecção de dados](docs/areas/security.md) | S1–S5, `app/approval.ts`, `audit_record`, `tutor_protect` |
| [Ops e Platform: IaC, Vault, deploy guiado, runbooks, incidentes, métricas e logs](docs/areas/ops.md) | `tutor_eval::iac`, `tutor_platform`, `features/ops`/`vault`/`deploy` |
| [Novo projecto (templates do Delonix)](docs/areas/newproject.md) | `crates/tutor-scaffold`, `features/newproject/` |
| [O harness do Co-Dev: gateway, sandbox, workspace, web, browser, compactação, imagens, hooks, MCP, plugins, `ide`, sem janela e medição](docs/areas/harness.md) | `tutor_agent` (sandbox, browser, MCP, hooks, plugins), `llm_policy`, `headless`, `ide_tool`, `evals/` |
| [Boas-vindas e walkthroughs](docs/areas/welcome.md) | `features/welcome/` |

## Notas para a documentação oficial (`docs/notes/NOTAS.md`)

A base da documentação oficial do dxtutor-ide, acção a acção: o que faz, onde está, como usar, o fluxo por
dentro, dicas e limites. **É gerada, não se edita à mão.** Cada feature descreve as suas acções em
`features/<f>/notes.ts` (tipos em `app/notes/types.ts`, registo em `app/notes/registry.ts`, gerador
`app/notes/render.ts`); `npm run docs:notes` regenera o ficheiro.

- Ao acrescentar ou mudar uma acção (botão, atalho, comando da paleta, `data-action`), actualiza a nota da
  feature no MESMO commit e corre `npm run docs:notes`. O `tests/notes.docs.test.ts` (corre no `ui:test`)
  reprova: o ficheiro desactualizado, uma acção da tabela do codereview sem nota, uma acção nova da barra do
  editor sem nota, e um comando `cmd:` citado que já não existe.
- Uma feature que passa a ter notas entra no `NOTES` do registo (e o teste passa a cobrir a sua tabela de
  acções). O `PENDING` (acções da barra ainda sem nota) só encolhe.
- As notas escrevem-se em português de Angola (pré-AO90), para o utilizador final; os identificadores
  técnicos ficam no `covers` e no «Fluxo».
- **Duas línguas, inglês por omissão (2026-12-31).** Cada `notes.ts` tem o par `notes.en.ts` (só o texto) e muda no MESMO
  commit: o teste reprova uma acção, um passo ou uma data sem par. O site (`docs/site`) tem o inglês na raiz e o português
  em `/pt/`, com o mesmo caminho nas duas; uma página nova ou mudada escreve-se nas duas, com as imagens da app em
  inglês em `public/img/en/`. Um endereço que muda entra no `scripts/redirects.mjs`.

### O golden é a rede de segurança — nunca o actualizes para passar

`ui-app/tests/codev.golden.test.ts`, `codereview.golden.test.ts`,
`scm.golden.test.ts`, `debug.golden.test.ts`, `board.golden.test.ts`,
`visualizer.golden.test.ts` e `infra.golden.test.ts` comparam o markup renderizado contra snapshots (`__snapshots__/`). O harness (`ui-app/tests/harness.ts`) **strippa exactamente**
`onclick`/`onchange`/`oninput`/`data-action`/`data-on` antes de comparar — logo
todo o payload de uma acção viaja em `data-on` (um `data-*` à medida vazaria para o
snapshot e partia-o). Os testes correm com a interface em inglês e os textos vêm dos
catálogos: os goldens mostram o que o utilizador vê em inglês (o motor que traduzia o markup saiu na C2h do
ADR-0011). Um diff de golden = **o código mudou de comportamento visual**:
corrige o código, não o snapshot. Só se regenera um golden com decisão deliberada e
registada (mudança de UI aprovada), nunca para «fazer passar».

## Desempenho: a thread da UI nunca espera (P1, 2026-11-26)

O IDE tem de ser leve e nunca travar a máquina. Regras medidas (amostragem da thread principal de 50 em 50 ms):
- **Comandos `async`** (A10 acima). Um comando síncrono que toque no disco, na base, no keychain, na rede ou num processo
  congela a janela.
- **SQLite** (`tutor_board::project::tune`): WAL, `synchronous=NORMAL` (um commit não faz `fsync`; um crash pode perder os
  últimos commits, nunca corromper a base), `busy_timeout` de 5 s; cada comando abre a sua ligação (barato), as
  migrações correm uma vez por processo e, depois, cada abertura só recusa uma base mais nova (`schema::refuse_newer`).
  Vários comandos abrem a base ao mesmo tempo no arranque: a passagem a WAL repete-se enquanto estiver ocupada (o SQLite
  recusa-a logo, sem o `busy_timeout`), cada migração relê a versão já com o lock de escrita, e uma transacção que lê antes
  de escrever abre-se `Immediate` (senão dá `database is locked` em 1 ms) — `crates/tutor-board/tests/first_open.rs`.
  Quem ABRE espera até 60 s (`OPEN_WAIT`): num disco saturado o SQLite faz `fsync` com a base trancada ao passar a WAL e ao
  fechar a última ligação (`tests/first_open_slow_disk.rs`, ADR-0012 B8).
- **Ambiente da shell de login** (`shellenv::get`, `bash -ilc env`: 0,4 s, segundos com carga) aquecido numa thread no
  `setup`.
- **Keychain**: o `keys_status` lê-o fora da thread da UI; a configuração antiga só é lida para os fornecedores que lá têm
  campo.
- **Abrir uma pasta (P2):** a página guarda ~1 MB por MB de texto carregado. O `workspace::load` não entra nas pastas que
  o git ignora por inteiro (`git ls-files --others --ignored --directory`; um `.env` ignorado e um ficheiro versionado
  ficam) e pára aos 48 MB (`LoadPolicy::max_total`), além dos 4000 ficheiros de 768 KB. O HEAD dos alterados vem de um só
  `git cat-file --batch`, que o backend corre (`git_head_texts`, `tutor_eval::gitwork::opened`; ADR-0012). O auto-teste é um chunk à parte (`import()` no `bridge.ts`).
- **Vigilância (P3):** o passo `perf` do auto-teste (último antes do `csp`) lê a app e a página pelo `/proc` e falha
  acima dos limites (`LIMIT` no `perfProbe`): a thread da UI da app responde ao `app_info` (síncrono) enquanto a pasta é
  relida, a página não pára, uma `perf-out/` de 80 MB ignorada pelo `.git/info/exclude` não entra nem a faz crescer, CPU
  em repouso e memória privada no fim. Um limite só sobe com a medição que o justifica, nas notas. O `lsp-java`/`lsp-kotlin`
  falham sem diagnósticos (antes registavam `null` e passavam).
- **A página só fica acordada com trabalho a decorrer** (`src-tauri/src/awake.rs`, 2026-12-27): no macOS a página de uma
  janela que ninguém vê é suspensa, e a RESPOSTA de um comando não a acorda (um evento acorda). Um comando que trabalha
  para a página enquanto a pessoa está longe (um turno, o programa depurado, um comando de um turno) toma um `awake::hold()`
  enquanto dura; em repouso não corre nada. Pormenores e medições em [ui-shell](docs/areas/ui-shell.md).
- **Memória devolvida:** o glibc guarda o que uma thread liberta na arena dela; depois do `load_workspace` (dezenas de
  MB passageiros) o `crate::trim_soon()` chama o `malloc_trim(0)` 3 s depois (medido: 152 → 108 MB com este repositório).
- **Não redesenhar o que não mudou (P4, 2026-12-01).** O que pesa na thread da UI é o DOM, não o cálculo: o editor
  recriava a margem e o realce inteiros a cada tecla (0,3–1,1 s por tecla num ficheiro de 3366 linhas; o realce em si
  50–100 ms). O `paintEd` leva ao DOM só as linhas que mudaram (`patchRows`; cada linha continua a ser o filho de índice
  `n` da `#ed-gut`/`#ed-hl`), tira as marcas postas por cima (`clearMarks`: `bp`, `dbg-cur`, `.dv-inline`, `.el`,
  `.bl-inline`) para o `paintEdFull`/`annotateLine` as voltarem a pôr, e guarda o realce de cada linha (`hlCached`):
  49–82 ms por tecla. Uma marca nova posta numa linha depois da pintura entra no `clearMarks`. O mesmo no Commit Graph
  (um clique muda só a linha e o painel). Mede-se na app real com um passo temporário do auto-teste sob Xvfb (o
  `perf` dá os limites que ficam); prova-se com um teste que a vista parcial é igual a uma pintura de raiz
  (`tests/editor.patch.test.ts`).
- **Só as linhas à vista levam o realce (P4b, 2026-12-01).** Num ficheiro com mais de 400 linhas o `paintEd` desenha
  com conteúdo só as linhas à vista e 80 de cada lado (`drawRange`, pelo `scrollTop` do `#ebody`) e a mais larga (a
  largura da `.ed-wrap` é a dela); as outras existem, vazias, com as mesmas classes — cada linha continua a ser o filho
  de índice `n`, por isso quem marca linhas (breakpoints, depurador, Error Lens, blame, comentários) não mudou. O
  scroll só ACRESCENTA: as linhas que entram (30 de margem) ganham o conteúdo num só parse, antes das marcas que já lá
  estejam; a pintura seguinte do mesmo ficheiro mantém as que já tinham conteúdo (`keptRows`; esvaziá-las a cada tecla
  custava tanto como desenhá-las). Sem layout (jsdom, separador escondido) desenha tudo. Medido na app (debug, sob
  carga, A/B intercalado, medianas): abrir o `editor.ts` (3366 linhas) 1022→585, 1558→740 e 630→516 ms em três
  sessões; teclar igual; um salto para uma zona ainda por desenhar custa 60–110 ms uma vez (era ~15 ms).
- Medidas e método em `docs/v2/NOTAS-desempenho.md`.

## Regras ao mexer aqui

1. **UI e comportamento congelados** em todo o trabalho de refactor: zero diff de
   golden, zero mudança de markup, não mover lógica para Rust (fica para sessão
   própria), não renomear comandos públicos, não actualizar dependências.
2. **Cada commit deixa a app corrível.** Sem big-bang; estrangula a feature por fases.
3. Bugs encontrados **reportam-se**, não se corrigem dentro do refactor.
4. Antes de commitar refactor não-trivial: `ui:build` + `ui:test` + `arch:check`
   verdes. Ver as skills `extract-feature`, `add-port-adapter`, `ui-golden-check`.

## Referências

- `docs/architecture/ADR-0002-codev-clean-architecture.md` — a decisão e as 6 fases.
- `docs/architecture/ADR-0005-learning-track-plugins.md` — plugins de curso, 10 linguagens, VS Code.
- `docs/architecture/ADR-0006-ide-real.md` — o fim dos dados de demonstração e cada feature no backend real (R0–R6).
- `docs/architecture/ADR-0007-studio-arquitectura-sistema.md` — o Studio de arquitectura de sistema (painéis, grupos, setas, Mermaid, o agente propõe).
- `docs/architecture/ADR-0008-cursos-no-devcontainer.md` — a avaliação dos cursos no devcontainer do curso (`dxtutor-grade`), nada embutido na IDE.
- `docs/architecture/PENDENTES.md` — a fila única do que falta: o que se começa já, o que espera pelo dono, o que está travado.
- `docs/architecture/ADR-0017`…`ADR-0019` — o Co-Dev abre o projecto; as lacunas da UI; os cursos em lições.
- `docs/architecture/ADR-0021-equipa-de-codevs.md` — a equipa de Co-Devs: o revisor que encontra defeitos, o orquestrador da sprint.
- `docs/architecture/README.md` — o índice dos ADRs, a ordem e a definição de «pronto».
- `docs/architecture/ADR-0009-harness-do-projecto.md` — `/adr`, a verificação por caminhos, as lições, os hooks.
- `docs/architecture/ADR-0010-ia-pela-conta-da-pessoa.md` — o ACP como motor do Co-Dev com a conta da pessoa.
- `docs/architecture/ADR-0011`…`ADR-0016` — UI limpa, backend limpo, segurança residual, Project/colaboração,
  Platform/SRE, depurador Python/Go.
- `docs/architecture/ADR-0022-workflow-visual-de-agentes.md` — o workflow desenhado que os agentes seguem.
- `docs/plugins/README.md` — guia para quem escreve cursos (em inglês, para contribuidores).
- `docs/architecture/ARCHITECTURE.md` — visão geral; §6 (CSP) o `script-src` e o `style-src`
  só com `'self'`.
- `docs/architecture/IPC-MATRIX.md` / `MIGRATION.md` — backend (comandos Tauri).
- Contratos de sessão em `.claude/sessions/` (ver protocolo de sessão).
