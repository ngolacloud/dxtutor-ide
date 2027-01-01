# Lições do harness

Os erros que já se cometeram a trabalhar neste repositório, e como não os repetir. Cada secção diz o que aconteceu, a
regra que ficou e como se verifica. A skill `/adr` lê este ficheiro antes de cada fatia (ADR-0009, decisão 4); quem
aprende um erro novo que outra sessão repetiria acrescenta-o aqui, no mesmo commit.

Formato (conferido por `ui-app/tests/harness.lessons.test.ts`): `## L<n> — título`, com os parágrafos
`**Aconteceu:**`, `**Regra:**` e `**Verifica-se:**`, por esta ordem. Os números seguem-se e nunca se reutilizam.

## L1 — O checkout principal é partilhado

**Aconteceu:** várias sessões trabalham ao mesmo tempo no checkout principal (na `develop` ou noutro ramo, com trabalho
por commitar). Um `pull`, um `stash` ou um `merge` feito lá misturou-se com o trabalho de outra sessão; um
`merge --ff-only` avançou o ramo que outra sessão tinha posto lá, não a `develop`.

**Regra:** trabalha-se sempre numa worktree própria (`git worktree add .worktrees/<fatia> -b <ramo> origin/develop`). No
checkout principal nunca se faz `pull`, `stash`, `reset`, `commit` nem `merge`. O stash é partilhado por todas as
worktrees: nada de `git stash` sem nome.

**Verifica-se:** `git -C <checkout principal> status` não muda por causa do teu trabalho; o hook da H9.5 recusa
`git stash` sem `-m`.

## L2 — O `rm -rf` com glob apagou um checkout

**Aconteceu:** a 2026-10-06 um `rm -rf` com glob numa pasta de worktrees seguiu uma ligação simbólica com barra no fim e
apagou um checkout inteiro.

**Regra:** uma worktree remove-se com `git worktree remove <caminho>`, uma de cada vez, nunca com `rm -rf`. Antes de
apagar ou sobrepor, olha-se para o alvo.

**Verifica-se:** o hook da H9.5 recusa `rm -rf` em `.worktrees/`.

## L3 — O alvo do cargo partilhado fica velho entre worktrees

**Aconteceu:** três worktrees com o mesmo `CARGO_TARGET_DIR`: o artefacto de um crate compilado noutra worktree foi
tomado como fresco e o build falhou com um `unresolved import` que o código do commit não tinha. Pior seria um teste a
passar com código que não é o do commit. Noutra vez, um `git worktree add` falhado deixou as verificações a correr na
pasta de outra sessão.

**Regra:** depois de trocar de worktree, `cargo clean -p <crates tocados>` antes de confiar num resultado. Os comandos
começam com `cd "$W" || exit 1`; `git worktree prune` antes de criar uma worktree. Uma compilação cargo de cada vez.

**Verifica-se:** um erro de compilação que não bate certo com o diff desaparece depois do `cargo clean -p`; se não
desaparece, é do código.

## L4 — O e2e testou o servidor de outra sessão

**Aconteceu:** o Playwright serve a UI numa porta fixa e, fora do CI, reutiliza um servidor que já lá esteja. Um e2e
local testou o `vite preview` de outra sessão, com outra árvore.

**Regra:** o e2e de verificação corre sempre com `CI=1` (nunca reutiliza; uma porta ocupada falha). Ocupada, copia-se a
configuração com outra porta na worktree; nunca se mata o servidor de outra sessão.

**Verifica-se:** o comando tem `CI=1`; o resultado vem do `ui-app/dist` da tua worktree.

## L5 — O auto-teste abriu janelas no ecrã da pessoa

**Aconteceu:** com o `WAYLAND_DISPLAY` definido, o GTK escolheu o Wayland em vez do Xvfb e as janelas do auto-teste
abriram no ecrã real da pessoa, com tamanhos diferentes de corrida para corrida.

**Regra:** o auto-teste corre só fora do ecrã: `env -u WAYLAND_DISPLAY GDK_BACKEND=x11 xvfb-run -a sh
scripts/selftest.sh` (com `DXTUTOR_SELFTEST_ONLY=<passos>` para só alguns).

**Verifica-se:** nenhuma janela aparece; o veredicto é o JSON do relatório (`"errors": []`, `"stepErrors": {}`), não o
fim do log.

## L6 — Um golden regenerado esconde uma regressão

**Aconteceu:** os goldens comparam o markup desenhado. Regenerá-los para «fazer passar» apaga a prova de que a UI mudou.

**Regra:** um diff de golden é um defeito do código, corrige-se o código. Só se regenera um golden com uma decisão do dono
escrita no PR (uma mudança de UI aprovada).

**Verifica-se:** `git diff --stat -- ui-app/tests/__snapshots__` vazio, salvo decisão escrita.

## L7 — Atribuição de IA nos commits e nos PRs

**Aconteceu:** o harness lembra de pôr `Co-Authored-By: Claude …` nos commits e «Generated with …» nos PRs; o dono
proibiu-o (2026-09-24).

**Regra:** nenhum trailer nem linha de atribuição a IA em commits, PRs ou issues.

**Verifica-se:** `git log -1 --format=%B` sem `Co-Authored-By: Claude`; o hook da H9.5 recusa-o.

## L8 — Um merge com uma verificação a falhar

**Aconteceu:** um PR entrou com o check do Rust a falhar, porque o código de saída do `gh pr checks` (1 também quando
está pendente) e o `pipefail` enganaram quem o lia.

**Regra:** só se faz merge com o pedido do dono («faz merge do #N»), e decide-se pelo JSON
(`gh pr checks <N> --json bucket`: todos `pass`), nunca pelo código de saída nem pelo texto.

**Verifica-se:** o JSON antes do merge; depois, `git merge-base --is-ancestor <commit> origin/develop`.

## L9 — Um PR empilhado nunca chegou à develop

**Aconteceu:** um PR aberto sobre o ramo de outro foi fundido nesse ramo um minuto depois de o primeiro entrar na
`develop`; o GitHub não o redireccionou e o trabalho ficou num ramo morto.

**Regra:** cada PR sai da `develop` e vai para a `develop`. Se tiver de ser empilhado, redirecciona-se
(`gh pr edit N --base develop`) antes de alguém o fundir.

**Verifica-se:** `gh pr view N --json baseRefName` diz `develop`.

## L10 — Um reset de estado que parecia redundante

**Aconteceu:** o harness dos testes da UI reavalia os módulos por teste, mas o `window` do jsdom persiste; uma escrita
como `window.cur = null` (sem efeito na app real) era o reset entre testes. Tirá-la deixou um teste herdar o separador do
anterior.

**Regra:** ao tirar ou mudar de sítio uma escrita num global com dono, o reset fica no store dono
(`x.set(inicial)` logo a seguir ao `ownedGlobal(…)`).

**Verifica-se:** o ficheiro de testes passa sozinho e no conjunto (`npm run ui:test`).

## L11 — O `ui:test` com tempo esgotado não era tempo curto

**Aconteceu:** os «Hook timed out» do `ui:test` vinham de ~21 workers a disputar a CPU (o primeiro `bootApp` de cada
ficheiro passava de ~1 s a 11–20 s), não de um tempo limite curto.

**Regra:** antes de subir um tempo limite, mede-se o arranque por ficheiro. O `vitest.config.ts` usa no máximo 6
workers.

**Verifica-se:** `npm run ui:test` verde com a máquina carregada; um tempo limite novo vem com a medição.

## L12 — O `grep` da shell não é o grep

**Aconteceu:** na shell interactiva desta máquina o `grep` é um wrapper do ugrep com `--ignore-files`, que esconde
ficheiros: uma contagem deu 7 em vez de 8.

**Regra:** contagens para métricas e linhas de base fazem-se com `/usr/bin/grep` ou dentro de um script `bash`.

**Verifica-se:** o número bate com o que o `arch-check.sh`/`ui-metrics.sh` dá.

## L13 — Uma falha do ambiente parecia uma regressão

**Aconteceu:** o perfil da shell passou a ter sintaxe só de bash e todo o `sh -lc` morreu com «Bad substitution»; um
teste que corre suites por `sh -lc` falhou. Noutra vez, a base SQLite da app (partilhada pela máquina) foi migrada por
um ramo mais novo e o passo `project` do auto-teste recusou-a («the project database is newer»).

**Regra:** antes de corrigir, confirma-se que a falha é do código: corre-se o mesmo na `develop`. Uma falha do ambiente
diz-se ao dono; não se mexe no perfil nem se apaga a base da pessoa.

**Verifica-se:** o mesmo teste na `develop`, na mesma máquina.

## L14 — A lentidão da UI eram redesenhos inteiros

**Aconteceu:** um clique no Commit Graph redesenhava 272 KB de HTML até 5 vezes (0,2–0,5 s cada); o IPC era 2 ms.

**Regra:** mede-se antes de corrigir (um passo temporário do auto-teste, nunca commitado) e confia-se só em medianas A/B
intercaladas. A correcção muda só a parte que mudou, com um teste que prova que a vista parcial é igual à inteira.

**Verifica-se:** a medição antes e depois no PR; os goldens iguais.

## L15 — Uma actualização de dependência que parte a app real

**Aconteceu:** o Tauri 2.13 passou nos testes mas falhou o passo `preview` do auto-teste 3 em 3 vezes (e um arranque
pendurou); a 2.12 passa 3 em 3.

**Regra:** uma actualização do Tauri, do wry ou do webkit só entra com o auto-teste inteiro fora do ecrã, A/B contra a
`develop`. As actualizações bloqueadas e o porquê estão no `dependabot.yml`.

**Verifica-se:** o auto-teste A/B no PR.

## L16 — Publicar o que já estava publicado

**Aconteceu:** pediu-se para publicar oito cursos; os dezoito já estavam publicados e iguais.

**Regra:** antes de publicar um curso compara-se a árvore publicada com `courses/<id>`; igual, não se publica. Nunca se
sobe a versão só para voltar a publicar.

**Verifica-se:** `git fetch` do repositório do curso e `FETCH_HEAD^{tree}` contra `origin/develop:courses/<id>`.

## L17 — Um job que nunca arrancou não é um erro do código

**Aconteceu:** o build do macOS da v0.8.0 foi cancelado três vezes sem runner atribuído (nenhum passo correu); repetir
não mudou nada.

**Regra:** um job cancelado sem `runner_name` e sem passos é capacidade ou faturação do GitHub: repete-se uma vez e
depois diz-se ao dono. Um release fica em rascunho até o dono o publicar.

**Verifica-se:** `gh api repos/<repo>/actions/runs/<id>/jobs` (o `runner_name` vazio).

## L18 — O `[^\n]` do grep não é «tudo menos o fim de linha»

**Aconteceu:** ao escrever a regra A11 do `arch-check.sh` (ADR-0013 S6.5), o primeiro padrão usava `[^\n]` para «o
resto da linha»; no GNU grep isso é «nem `\` nem `n`» e a regra não apanhava o que devia. O wrapper do grep da shell
interactiva (L12) escondia a diferença; só a mutação corrida com o `/usr/bin/grep` a mostrou.

**Regra:** num padrão de grep o resto da linha é `.*` (o grep já trabalha linha a linha); uma regra nova do
`arch-check.sh` prova-se pela mutação (estraga-se o ficheiro de propósito e a regra tem de falhar), com
`/usr/bin/grep`.

**Verifica-se:** a regra falha na mutação e passa no ficheiro verdadeiro, as duas vezes com o `/usr/bin/grep`.

## L19 — O inventário de leitores de um global não pode excluir o ponto

**Aconteceu:** na U7p15 (as funções do quadro saem do `window`), o inventário dos leitores usou
`grep -E "(^|[^A-Za-z0-9_$.])<nome>"` para só apanhar o nome LIVRE e não um campo de outro objecto. O ponto na
classe negada também excluiu `w.mkIssue` — a forma como os testes lêem um global depois do `bootApp` — e dois
ficheiros de teste (`board.persist`, `team.r3c`) ficaram de fora do plano. O `tsc` passou (são `any`) e só o
`ui:test` inteiro os apanhou, com `TypeError: w.mkIssue is not a function`.

**Regra:** um global migra-se com DOIS inventários, não um: o do nome livre (com o ponto excluído) e o das leituras
por objecto — `window.<nome>`, `<fachada>.<nome>` e `w.<nome>` nos testes e no e2e, mais `callGlobal("<nome>"` e
`globalCalls(…, [… "<nome>" …])`. Antes do commit, o `ui:test` INTEIRO (um subconjunto de ficheiros não chega) e o
`tsc`, porque nos testes o `w` é `any` e não acusa nada.

**Verifica-se:** `grep -rn "\.<nome>\b" ui-app/src ui-app/tests ui-app/e2e` sem resultados fora do módulo dono, e
`npm run ui:test` verde.

## L20 — Um ficheiro pode ter DUAS fachadas do `window`

**Aconteceu:** na U7p17 (a navegação de painéis sai do `window`), o inventário procurou `G.<nome>` — o nome que a
convenção dá à fachada — e trocou os três `G.goPane` do `features/shortcuts.ts`. O ficheiro tinha uma SEGUNDA
fachada, `KW`, declarada 70 linhas abaixo, com o `goPane`, o `setPanelTab`, o `toggleSide` e o `togglePanel` dela;
esses ficaram a ler um `window` já sem os nomes. O `tsc` passou (a fachada declara os campos, e eles continuavam a
existir no tipo) e o `arch:check` também; quem acusou foi um teste de comportamento —
`lsp.fallback-editor`, «fora do editor, Ctrl+Shift+A continua a abrir o assistente», com o pane em `explorer` em vez
de `codev`.

**Regra:** o inventário de um global não procura pelo nome da fachada, procura pelas fachadas: num ficheiro, todas as
declarações `window as` primeiro (`grep -n "window as"`), e só depois o nome do global em cada uma. Uma fachada
declara os campos que quer, por isso o `tsc` NUNCA acusa um campo que já saiu do `window` — a prova é um teste que
exerce o comportamento, não a compilação.

**Verifica-se:** `grep -c "window as" <ficheiro>` dá o número de fachadas a rever, e `npm run ui:test` verde.

## L21 — «database is locked» no auto-teste: mede antes de acusar o ramo

**Aconteceu:** a provar a U7p18 com a U7p17 por cima, o `selftest.sh --only paneNav,board,team,project,ui,panel`
deu `project: FAIL: database is locked` e o passo `board` degradado (`persisted: null`, `reloaded: null`). A
leitura imediata — «o par de fatias partiu o Project» — estava errada: `--only board` sozinho passa, `--only
project` sozinho passa, o par falhou com a máquina a `load average` 17–23 (duas outras sessões a correr `cargo test
-j4 --workspace`), e com a carga a ~14 o MESMO par passou duas vezes, tal como a árvore de controlo (a fatia
anterior, reconstruída). Cada corrida tem o seu `XDG_DATA_HOME` e o `pgrep dxtutor-ide` estava vazio, logo não havia
base partilhada nem instância pendurada. O erro cai na PRIMEIRA abertura da base da corrida (o `pc.load` é a
primeira linha do passo, e o `board` tropeça no `tasks.sqlite3`, também novo); outra sessão mediu, com quatro
threads a chamar `ProjectStore::open` numa base nova, pelo menos uma falha em 35 de 40 rondas, sempre em ≤ 1 ms —
portanto é a abertura e não o `busy_timeout` de 5 s a esgotar-se. A carga só muda quem chega primeiro; a correcção
é do backend da primeira abertura, não da fatia.

**Corrigido em parte** no #418: a recusa imediata (≤ 1 ms) e as migrações repetidas acabaram, e o passo `board` passou a
falhar quando o quadro não fica gravado. Com a máquina muito carregada (carga 38, disco saturado) o passo `project` ainda
falhou uma vez em três corridas simultâneas. **O resto era a B8 do ADR-0012:** aí sim, os 5 s esgotavam-se, porque o
SQLite faz `fsync` com a base trancada ao passar a WAL e ao fechar a última ligação. Provou-se sem saturar a máquina, com
um VFS de teste cujo `xSync` dorme (`crates/tutor-board/tests/first_open_slow_disk.rs`); a abertura espera agora 60 s.

**Regra:** um FAIL de base de dados no auto-teste prova-se antes de se chamar regressão: olha-se a carga
(`/proc/loadavg`) e os processos (`pgrep -a -f 'dxtutor-ide|Xvfb|cargo'`), corre-se o passo sozinho, o par outra
vez, e o mesmo par numa árvore de controlo já provada. Só é defeito da fatia se o par falhar com a máquina calma e
a controlo passar. E o veredicto lê-se no relatório, não no fim do log: aquela corrida tinha `"errors": []` e
`"stepErrors": {}` com `"project": "FAIL: database is locked"` DENTRO do valor do passo, e o `board` ao lado nem
falhou — devolveu `persisted: null`, porque o quadro antigo engole o erro da base. Um passo que devolve nulos onde
antes devolvia valores é o mesmo defeito a passar sem levantar a mão.

**Verifica-se:** `cut -d' ' -f1-3 /proc/loadavg` antes de cada corrida de prova; o par repetido com a carga baixa
(`--only board,project`) em VERDICTO: PASSOU na árvore da fatia e na de controlo; e os VALORES dos passos lidos no
`report.json` (`persisted`, `reloaded`, as asserções do passo), não só o `errors`/`stepErrors`.

## L22 — Um `grep` ao output de uma prova esconde o veredicto dela

**Aconteceu:** na C2d (os rótulos dos menus passam a catálogo) o passo novo do auto-teste lia a língua com uma
fachada do window (`const w = window as …; w.LOCALE = loc;`) para reconstruir a barra nas duas línguas. Duas escritas
por fachada contam na métrica «globais publicadas» do `ui-metrics.sh` (desde a correcção da medida da U7p), que
passou de 88 para 90. Localmente não vi: corri o `npm run arch:check` filtrado por `grep -E 'pares de texto|nenhuma
métrica'`, para só ver a métrica da fatia, e a linha vermelha das globais ficou de fora do filtro. O CI apanhou-o com
«uma métrica subiu — a migração não pode recuar» e o PR ficou vermelho com tudo verde «em casa».

**Regra:** a prova corre-se INTEIRA e lê-se o veredicto, não um `grep` do que se espera ver. Nos comandos que
terminam com uma linha de veredicto (`arch-check: TODAS AS VERIFICAÇÕES VERDES`, `ui-metrics: nenhuma métrica
subiu`, `VEREDICTO:` do auto-teste), ou se mostra o fim do output (`| tail -16`) ou se usa o código de saída —
filtrar por uma métrica só serve para OLHAR um número, nunca para dar a fatia por provada. E um passo do auto-teste
é código da UI como outro qualquer: não escreve no `window`, nem por fachada, nem «só para o teste».

**Verifica-se:** `npm run arch:check | tail -16` (as oito métricas e as duas linhas de veredicto) antes de cada
commit, e `echo $?` quando o output é longo.

## L23 — No macOS a pasta temporária fica gravável dentro da sandbox

**Aconteceu:** os testes reais da sandbox criavam o «fora do projecto» (a HOME falsa, a pasta onde uma escrita tem de
falhar) com `tempfile::tempdir()`. No bubblewrap a `/tmp` é privada e o teste prova a fuga; no Seatbelt (macOS) o
`TMPDIR` (`/private/var/folders/…`) é da pessoa e tem de ser gravável (compiladores, `npm`), por isso a «fuga» passava
e o teste falhava — ou, pior, um teste que só verifica o sucesso passaria sem provar nada.

**Regra:** um teste da sandbox que precisa de uma pasta que a sandbox NÃO deixa gravar cria-a fora das pastas
temporárias (`os_sandbox::tests::outside_tmp`, no `target/` do build no macOS). O perfil Seatbelt prova-se também em
texto puro (`the_seatbelt_profile_…`), que corre em todos os sistemas.

**Verifica-se:** `cargo test -p tutor-agent --lib os_sandbox -- --nocapture` no macOS não imprime `skipped` e passa.

## L24 — Um browser sem janela só se prova com o browser verdadeiro

**Aconteceu:** a ferramenta `browser` (H8) tinha os testes unitários verdes (as moradas, as acções, as teclas, o
`snapshot`, o protocolo com um browser falso em memória) e falhava em quatro sítios no primeiro teste com o Chromium a
sério: a regra `--host-resolver-rules=MAP * ~NOTFOUND` também apanha os IP literais, por isso bloqueava o próprio
`127.0.0.1`; o Chrome recusa a porta 1 (`ERR_UNSAFE_PORT`) antes de se ligar; um `confirm` da página deixava o
`Input.dispatchMouseEvent` à espera do fim do diálogo, e o clique esgotava os 20 s; o `mouseWheel` do protocolo
espera por quadros que um browser sem ecrã nunca desenha. Além disso, um `frameStartedLoading` antigo na fila fazia
esperar 30 s por uma carga que já tinha acabado.

**Regra:** o que fala com um programa de fora (um browser, um servidor de linguagem, um depurador) só fica pronto com
um teste contra o programa verdadeiro, que se salta só quando ele não existe na máquina e o diz (`SKIPPED`). Os
eventos que respondem a uma acção esquecem-se antes de ela começar, e um diálogo que bloqueia a página responde-se
quando chega, não depois da chamada.

**Verifica-se:** `cargo test -p tutor-agent --lib browser -- --nocapture` com um Chromium (`DXTUTOR_BROWSER`), pelo
pipe e pela porta (`DXTUTOR_BROWSER_PORT=1`): nenhum passo demora mais de 1 s, nenhum processo nem perfil fica.

## L25 — No macOS o `/var` é `/private/var`, e o `lldb-dap` não está no PATH

**Aconteceu:** (2026-12-22) no Mac do dono o passo `run` do auto-teste falhava com «the temporary folder did not
open» sem o RUN estar partido: o `mktemp -d` dá `/var/folders/…` e a raiz aberta chega canónica (`/private/var/…`), por
isso o `R.root === tmp` nunca era verdade. E o depurador dizia «sem adaptador DAP» com as Command Line Tools instaladas:
o `lldb-dap` vive em `/Library/Developer/CommandLineTools/usr/bin`, o `/usr/bin` só tem o atalho do `lldb`.

**Regra:** uma pasta temporária que se compara com a raiz aberta passa por `pwd -P`
(`cd "$(mktemp -d)" && pwd -P`). Uma ferramenta que no Linux está no PATH procura-se no macOS também onde a Apple a
põe (Command Line Tools e `Xcode*.app`), não só no PATH da shell de login.

**Verifica-se:** `sh scripts/selftest.sh --only debug,debugR23,run` num Mac (o veredicto e os valores dos passos).

## L26 — O auto-teste escrevia no localStorage da app de desenvolvimento do dono

**Aconteceu:** em 2026-12-22, todas as corridas de um `target/debug/dxtutor-ide` sem bundle (o `tauri dev` do dono e cada
`scripts/selftest.sh`) partilhavam o mesmo store do WebKit (no macOS `~/Library/WebKit/dxtutor-ide/WebsiteData/…`). Um
auto-teste deixou lá a sua pasta temporária como `dx-last-folder`, oito pastas temporárias no `dx-recent` e a sua
config de modelos: a app do dono reabriu uma pasta que já não existia (o Co-Dev ficou sem pasta) ou o projecto do
auto-teste (o agente do dono correu `cargo build` no `dbgself/`).

**Regra:** uma corrida de teste nunca escreve o estado de quem a corre. A janela do auto-teste nasce com um store
só em memória (`incognito`, `main_window` no `src-tauri/src/lib.rs`; a janela tem `create: false` no
`tauri.conf.json`) e começa vazia: um passo que precise de estado põe-no ele próprio. A base do Project e os outros dados locais (worktrees, planos de
IaC, builds do depurador, servidores de linguagem geridos) vão para uma pasta da corrida: o `selftest.sh` dá
`DXTUTOR_DATA_DIR`, e TODO o código lê a pasta pelo `crate::local_data_dir`, nunca pelo `app_local_data_dir` (uma
corrida de um ramo mais novo migrou a base do dono para um schema que a app dele recusava). A pasta de configuração
também (`DXTUTOR_CONFIG_DIR`, `crate::config_dir`, nunca o `app_config_dir`): a política dos modelos, os overrides e
a confiança do LSP, as definições do agente. O keychain do sistema também: um serviço da corrida
(`DXTUTOR_KEYCHAIN_SERVICE=dxtutor-selftest-…`, esvaziado no fim) e o seu `providers.json` (`DXTUTOR_PROVIDERS_CONFIG`),
senão uma chave no ficheiro da pessoa mudava-se para o serviço da corrida e perdia-se. Os passos com modelos só chegam a
um modelo local. E o HOME: o `selftest.sh` dá um da corrida (`DXTUTOR_SELFTEST_HOME`), para o `~/.config/dxtutor`
(sessões do Co-Dev, confiança, MCP, permissões, plugins), a cache da integração da shell e o que as ferramentas lá
guardam; as ferramentas (`.cargo`, `.rustup`, `go`, `.nvm`, `.local/bin`…) e, no macOS, o `Library/Keychains` ficam
ligados (sem o keychain ligado o `security` recusa gravar), e a identidade do git é a da corrida. (O `data_store_identifier` por
corrida só existe no macOS 14+ e deixava um store no disco por corrida.)

**Verifica-se:** o passo `webStore` do auto-teste (o store é `ephemeral` e o `dx-recent` só tem a pasta desta corrida) e,
de fora, o `scripts/selftest-store.py`: lê os hashes de `dx-last-folder`, `dx-recent`, `cfg`, `codevEngine`,
`codevAcp` e de cada `dbgcfg:`/`run-dev:<pasta>` dos stores da app de desenvolvimento antes e depois da corrida, e reprova o passo se uma definição mudou ou se uma pasta DESTA corrida (as
dela, `DXTUTOR_SELFTEST_RUN_FOLDERS`, e as temporárias que nasceram durante ela) entrou nas pastas guardadas. Não se
compara o valor das chaves de pastas: em 2026-12-22 o auto-teste de outra sessão, com um binário sem este isolamento,
correu ao mesmo tempo e escreveu-as
(`scripts/selftest.test.sh` prova-o com stores de exemplo). Outra sessão com a app de desenvolvimento aberta a mudar
uma definição ao mesmo tempo também o reprova: corre-se outra vez. O passo `dataDir` faz o mesmo à base: a pasta
é a da corrida (`DXTUTOR_DATA_DIR`) e o `board.sqlite3` nasce lá; de fora, a base da pessoa fica com o mesmo schema e
sem linhas para as pastas temporárias desta corrida (as que nasceram durante ela; a app da pessoa ainda escreve nas
pastas temporárias antigas que reabriu, e isso não é desta corrida). Não o tamanho nem o mtime: a app da pessoa, aberta ao mesmo tempo,
escreve-a para as pastas dela (medido: mudou em 2 minutos sem nenhum auto-teste). O passo `configDir` faz o mesmo à
configuração: cada JSON da pasta da pessoa com o mesmo hash, e as pastas autorizadas sem pastas temporárias novas. O passo `keychain`: as entradas `dxtutor` da pessoa
(conta e data, nunca o valor; só no macOS, pelo `security dump-keychain`) e o `providers.json` dela iguais, e o serviço
da corrida vazio. O passo `home`: o HOME da app e o de um comando que ela corre são os da corrida, com a identidade do
git; de fora, cada ficheiro do `~/.config/dxtutor` da pessoa com o mesmo hash, e nenhuma sessão desta corrida lá (as
sessões comparam-se assim porque outro dxtutor aberto escreve as suas).

## L27 — Um `tauri.<plataforma>.conf.json` substitui a lista inteira de janelas

**Aconteceu:** em 2026-12-22 o `develop` juntou o #455 (a janela principal com `"create": false`, criada no `setup`
pelo `main_window`) e o #458 (o `tauri.macos.conf.json`, com os semáforos do macOS sobre a barra). O ficheiro do macOS
trazia a sua própria lista `windows`, sem o `"label": "main"` nem o `"create": false`: o Tauri junta as configs por
JSON Merge Patch, e uma lista substitui-se inteira. No macOS a janela nascia da config e o `setup` criava-a outra vez:
a app saía logo ao arrancar («a webview with label `main` already exists»), e cada auto-teste saía sem relatório.

**Regra:** a janela de um `tauri.<plataforma>.conf.json` repete todos os campos da do `tauri.conf.json` (o `label` e o
`create: false` incluídos) e muda só o que é da plataforma.

**Verifica-se:** `cargo test -p dxtutor-ide --test window_config` (cada config deixa a janela `main` ao `setup` e tem
todos os campos da base); o passo `open` do auto-teste no macOS.

## L28 — O `#ebody` nunca sai do documento: `isConnected` não diz se o separador está à vista

**Aconteceu:** em 2026-12-22 os passos `debug`, `debugR23` e `extensions` falhavam na corrida longa do auto-teste
(`null is not an object (evaluating 't.querySelectorAll')`) e passavam sozinhos. O `show` desenha todos os separadores
no mesmo `#ebody`; doze vistas (o grafo, as boas-vindas, o Project, o Ops, o Vault…) guardavam-no e, quando uma leitura
chegava ou o projecto mudava, pintavam-no se `host.isConnected` — sempre verdade. Com um ficheiro aberto entretanto,
a vista escrevia por cima do editor: o separador dizia «ficheiro» sem editor, e a pintura seguinte rebentava. Medido:
era a página de boas-vindas, no passo `board`, pelo `dx:workspace` que o #455 lhe tinha ligado. Não era
só do auto-teste: quem abria um ficheiro depois do Commit Graph perdia o editor à primeira mudança no projecto.

**Regra:** uma vista que pinta o seu separador mais tarde pergunta ao `tabHostLive(host, kind, id?)`
(`app/tab-host.ts`), nunca ao `host.isConnected`. O `paintEdFull` não faz nada sem o editor no ecrã (um diff também tem
`path`).

**Verifica-se:** `ui-app/tests/tab-host.test.ts`; e o auto-teste, depois de cada passo, regista um erro no passo que
deixou um separador de ficheiro sem editor — o culpado, não o passo seguinte que tropeça nele.

## L29 — Tirar um nome do `window` parte em silêncio quem o lê por uma fachada

**Aconteceu:** em 2026-12-22, na U7p22 do ADR-0011, viu-se que quatro leitores estavam partidos na `develop` havia
fatias: o `runTask` (os botões que correm um comando no terminal), a escolha do servidor da pré-visualização, abrir uma
unidade do Learning Track e o registo do bloqueio do harness. Liam o nome por `const G = window as unknown as {…}`: o
`tsc` acredita na fachada, e nenhum teste fazia o gesto. Na U7p24 e na U7p26a o
mesmo aconteceu com nomes livres: um `declare global` ou um `declare const` (o `MENUS`, em três módulos) promete ao `tsc`
uma global que já não existe.

**Regra:** ao tirar um nome do `window`, a procura é pelo NOME em todas as fachadas, casts e declarações, não pelos erros
do `tsc`; as declarações saem com o nome. Um leitor que a guarda aponte corrige-se; não se acrescenta à lista do que vem de fora.

**Verifica-se:** `ui-app/tests/window-facades.test.ts` arranca a app e confirma cada nome lido do `window`.

## L30 — Um passo que espera por uma pessoa leva o relatório inteiro do auto-teste

**Aconteceu:** em 2026-12-22 o auto-teste inteiro parou no `llmLoop`, num Mac com o Ollama. O modelo local, a quem se
pediu a lista dos ficheiros, pediu também `run_command` (`ls -la`); a app mostrou o cartão «permitir / recusar» e ninguém
respondeu. A app só escreve o relatório no fim: 14 minutos parada e nem um resultado. Sem um modelo na máquina os passos
`llm*` saltam, e nunca se via.

**Regra:** num passo com um modelo a sério, o que ele pedir à pessoa é recusado e fica no resultado (`unattended`), e o
modelo tem um limite (3 min). Qualquer passo que não acabe em 10 min falha (`STEP_LIMIT_MS`) e o seguinte começa.

**Verifica-se:** `denied` no resultado do `llmLoop` e do `llmStreamTools`; para ver onde uma corrida está,
`DXTUTOR_SELFTEST_PROGRESS=ficheiro`.

## L31 — No macOS, com o ecrã bloqueado, a página da app pára ao fim de uns 10 s

**Aconteceu:** na noite de 2026-12-22 os auto-testes de várias sessões ficavam presos em passos ao acaso, sem relatório.
O ecrã estava bloqueado: o WebKit suspende a página de uma janela que ninguém vê. Uma corrida de menos de 10 s
passava, uma maior nunca acabava, e parecia um defeito do passo.

**Regra:** quem trabalha para a página toma um `awake::hold()` enquanto dura (`src-tauri/src/awake.rs`); o auto-teste toma um a
corrida toda e a app da pessoa só com trabalho a decorrer. A resposta de um comando não acorda a página, um evento acorda. E sem
ecrã não há frames: a página do auto-teste dá por chegada uma frame que não vem em 100 ms (`platform/desktop/frames.ts`); o
`acpAuth` esperava por uma para sempre.

**Verifica-se:** `sh scripts/selftest.sh --only pageAwake` (a página dorme em repouso e recebe o trabalho a tempo, com a janela
escondida).

## L32 — Uma dependência com «backend por omissão» pode ser um substituto de teste

**Aconteceu:** o `keyring` só tinha a funcionalidade do Linux. No macOS compilava, aceitava as chaves dos modelos e o
token do Vault, respondia «ok» e não guardava nada; e a chave que estava no `providers.json` era apagada de lá. O teste
que o apanhava (`the_os_keychain_keeps_and_forgets`) só corria no CI, em Linux.

**Regra:** quem guarda um segredo lê-o de volta antes de dizer «guardado», e só depois se apaga a outra cópia. Um teste
que falha sempre numa máquina e nunca no CI investiga-se antes de se chamar instável.

**Verifica-se:** `cargo test -p tutor-protect --lib keychain` e o passo `keychain` do auto-teste, no macOS.

## L33 — O auto-teste correu o binário de outra sessão

**Aconteceu:** em 2026-12-22, na U7p25, a worktree ligou o `target` à pasta partilhada `.worktrees/.target`, como a skill
diz. Outra sessão compilou lá a seguir, e o `./target/debug/dxtutor-ide` passou a ser a app dela: três passos «não
correram», porque aquele binário não os tinha. Com passos em comum, o resultado passava com o código errado. Na mesma
noite, o passo `panel` deixou de acabar com o ecrã do Mac bloqueado, também na fatia anterior, onde tinha passado antes.

**Regra:** com outras sessões a compilar, a worktree tem o seu próprio `target` (no macOS,
`cp -c -R <worktree anterior>/target target` não ocupa espaço). Um passo que não acaba compara-se com o binário da fatia
anterior antes de se culpar o código, em grupos pequenos e com tempo limite.

**Verifica-se:** o relatório traz o passo novo da fatia; `readlink target` não aponta para uma pasta partilhada.

## L34 — O WebKit continua a dar um nome que já saiu do `window`

**Aconteceu:** em 2026-12-23, na U7p27, o `toast` saiu do `window` e os testes no jsdom confirmavam-no, mas na app real o
`window.toast` continuava lá: um elemento com `id="toast"` é, no browser, uma propriedade do `window`.

**Regra:** «já não está no `window`» prova-se com o tipo: um `Element` não conta. Um leitor antigo de um nome que é também um
`id` não dá `undefined`; dá o elemento, e só falha quando se chama.

**Verifica-se:** o passo `baseDoor` do auto-teste.

## L35 — Um «FAIL:» dentro do valor de um passo passava no veredicto

**Aconteceu:** em 2026-12-22, num Mac, o auto-teste inteiro deu «PASSOU» com `settingsAsk: "FAIL: settings not gated"`
dentro do `lspOverrides`. O veredicto só olhava para os passos cujo valor inteiro começa por «FAIL». A barreira estava
certa: o passo contava com o `sqls` instalado, e sem um programa que exista não há aprovação a pedir.

**Regra:** um «FAIL:» em qualquer valor de um passo reprova a corrida. Um passo que precisa de um servidor usa um programa
que existe sempre (o `sh`), ou salta-se e di-lo.

**Verifica-se:** `bash scripts/selftest.test.sh`; `sh scripts/selftest.sh --only lspOverrides` numa máquina sem o `sqls`.

## L36 — O primeiro erro do servidor de linguagem pode ser de passagem

**Aconteceu:** em 2026-12-23, num Mac, o auto-teste inteiro reprovou o `lsp-java`: o passo aceitou, ao fim de 0,5 s, o
«Util cannot be resolved» que o jdtls publica enquanto ainda lê a pasta. Sozinho, o passo lia aos 3 s o erro certo e passava.

**Regra:** um passo que espera por um diagnóstico espera pelo que o ficheiro tem de propósito (a linha), não pelo primeiro.

**Verifica-se:** `sh scripts/selftest.sh --only lsp-java,lsp-kotlin`, e a corrida inteira.

## L37 — Um motor que corrige textos por trás esconde os que faltam

**Aconteceu:** em 2026-12-23, ao tirar o motor de tradução, os testes e a leitura do código davam a lista por fechada, e o
auto-teste em português ainda achou quatro palavras que só ele traduzia («Pair», «Run», «running», «▶ 1 services»). Achou-as
o próprio motor, posto só a observar na app real, sem mudar nada. O passo `usages` também só esperava o texto inglês.

**Regra:** antes de tirar uma peça que actua sobre tudo, mede-se na app real o que ela ainda faria, nas duas línguas. Dois
auto-testes completos correm um a seguir ao outro: ao mesmo tempo, os dois saíram sem escrever o relatório.

**Verifica-se:** o passo `noEngine` e a corrida inteira do auto-teste em `en` e em `ptAO`.

## L38 — Uma biblioteca também escreve estilos, e só a app real o mostra

**Aconteceu:** em 2026-12-24, com o `style-src 'self'`, os testes e os e2e no Chromium passavam, mas no terminal da app real as
cores RGB desapareciam: o xterm cria `<style>` e escreve atributos de estilo, e a opção dele que devia desviar isso
(`documentOverride`) não chega à fábrica das linhas. O terminal só existe no desktop, por isso mais nada o via.

**Regra:** ao apertar o CSP, procura-se no código das dependências o que elas escrevem, e o passo do auto-teste mede o
resultado (a cor calculada), não só a ausência de violações.

**Verifica-se:** os passos `terminalStyles` e `csp`.

## L39 — Um `ui:build` que falha calado deixa o auto-teste a provar a página anterior

**Aconteceu:** em 2026-12-25, na O7a, a saída do `ui:build` ia para `/dev/null`; o `tsc` falhou, a app embutiu o `dist` anterior e
o auto-teste deu PASSOU sem nada do passo novo. Viu-se por o relatório não trazer os valores novos.

**Regra:** cada etapa pára a seguinte quando falha (`set -e`, ou `|| exit 1` com o registo à vista), e lêem-se no relatório os
valores que a fatia acrescentou, não só o veredicto.

**Verifica-se:** `grep -rl "<texto novo do passo>" ui-app/dist` antes do `cargo build`.

## L40 — Um projecto gerado só está provado quando corre

**Aconteceu:** em 2026-12-25, a O7a foi para a `develop` com o golden path do Go provado pela estrutura (ficheiros, tokens, o plano do
deploy). Ao correr os passos do fluxo, o `make vuln` falhava: nenhum projecto criado publicaria a primeira imagem.

**Regra:** um modelo prova-se a gerar o projecto e a correr nele o que o fluxo dele corre, sem o `.env` (o git não o leva), e a
arrancar a imagem com as restrições do manifesto. E outra vez com o `.env` gerado, que é o que a pessoa tem na máquina: na O7c
um teste do Laravel só falhava com ele. As dependências mudam sem commits nossos: repete-se a cada sincronização.

**Verifica-se:** os passos de `templates/golden/<template>/check.yml` num projecto gerado, e `docker build -f Dockerfile.prod`.

## L41 — No macOS, os testes do Co-Dev param à espera do keychain depois de recompilar

**Aconteceu:** em 2026-12-31, na W1, o `cargo test -p dxtutor-ide --lib` ficou 10 minutos parado em 18 testes do
`codev_agent`, com a máquina livre. O `start` lê a configuração dos modelos, que lê o keychain; o binário recompilado é
outro para o macOS, que pede à pessoa autorização para ler as chaves dela, e ninguém respondia.

**Regra:** os testes também correm com o serviço da corrida, como o auto-teste: `DXTUTOR_KEYCHAIN_SERVICE=dxtutor-selftest
cargo test -p dxtutor-ide --lib`. Não pedem nada e não tocam nas chaves da pessoa. Com
`DXTUTOR_PROVIDERS_CONFIG=<pasta temporária>/providers.json` também não lêem a configuração dela. Nunca se responde ao
pedido pela pessoa.

**Verifica-se:** a corrida acaba em menos de um minuto; numa parada, `sample <pid>` mostra o `OsStore::get`.
