# Desempenho do dxtutor-ide — notas medidas

Objectivo (do dono, 2026-11-26): o IDE é leve, rápido e seguro, e nunca trava a máquina. Cada mudança traz o antes e
o depois, medidos da mesma forma.

## Como se mede

`sample.py` (a sonda usada nestas notas) amostra de 50 em 50 ms a thread principal da app e a do `WebKitWebProcess`:
livre (à espera de eventos em `poll`) ou ocupada (a correr, ou bloqueada noutra coisa — `futex`, `fsync` com
`jbd2_log_wait_commit`…), e regista a memória (RSS) e o CPU. A app abre, num ecrã virtual (Xvfb) com um HOME novo, um
clone local deste repositório (1134 ficheiros, 22 MB). Para saber quem faz um `fsync`: `strace -f -k -e trace=fsync`.

## P1 — a thread da UI nunca espera (2026-11-26)

A captura do dono: «not responding» no arranque, com a máquina carregada (carga 11–13, outras sessões a compilar).

| Thread principal da app (binário debug) | Antes | Depois |
|---|---|---|
| Espera por `fsync` do SQLite | 0,65 s aos 3,8 s (92 `fsync` em rajada) | nenhuma |
| Maior bloqueio com a janela aberta | 0,65 s | 0,12 s |
| Arranque do GTK/WebKit (antes da janela) | 0,65 s | 0,5 s |
| CPU em repouso (app / página) | 0,2 % / 0,4 % | 0,1 % / 0,1 % |
| Memória (app / página) | 278 / 396 MB | 292 / 402 MB |

Causas e correcções:
- **SQLite em journal clássico:** dois `fsync` por commit, numa ligação nova por comando com a verificação das
  migrações. → WAL, `synchronous=NORMAL`, `busy_timeout` de 5 s, migrações uma vez por processo
  (`tutor_board::project::tune`; teste `tests/sqlite_tuning.rs`).
- **128 comandos síncronos** (correm na thread da UI), ~40 com I/O. → 94 passaram a `async`; ficam 32, da lista
  `SYNC_ALLOW` (A10 do `arch-check`): os que dependem da ordem de chegada e os puros.
- **`keys_status` síncrono no arranque**, antes de a pasta abrir: até ~16 leituras do keychain por D-Bus (5–40 ms cada;
  até 25 s se o Secret Service não responder). → `async`; a configuração antiga só é lida para quem lá tem campo.
- **O ambiente da shell de login** (`bash -ilc env`, 0,4 s; segundos com carga) era pago pelo primeiro comando que o
  pedisse. → aquecido numa thread no arranque.

## P2 — o que uma pasta custa à página (2026-11-26)

Medida nova: a memória PRIVADA de cada processo (`/proc/<pid>/smaps_rollup`, páginas privadas), porque o RSS conta as
bibliotecas do WebKit partilhadas com o resto do sistema. 70 s depois de abrir, binário debug, Xvfb, HOME novo. Entre
corridas iguais há ±20 MB de ruído.

| Página (privada) | Antes | Depois |
|---|---|---|
| Sem pasta | 205 MB | 226 MB (ruído) |
| Este repositório (1113 ficheiros, 16 MB de texto) | 246 MB | 273 MB (ruído: nada é ignorado) |
| Projecto com um `out/` gerado e ignorado (1500 ficheiros, 150 MB) | **358 MB** | **233 MB** |

A página guarda tanto quanto recebe (~1 MB por MB de texto), e o limite era 4000 × 768 KB = 3 GB. Correcções
(`src-tauri/src/workspace.rs`, `LoadPolicy`):
- **As pastas que o git ignora por inteiro não se carregam** (`git ls-files --others --ignored --exclude-standard
  --directory`): build, caches, coverage. O `--directory` só junta uma pasta quando nada nela está versionado, por isso um
  ficheiro versionado nunca desaparece; um ficheiro ignorado solto (o `.env`) continua no editor. Sem repositório ou sem
  git, nada muda.
- **Tecto de 48 MB no total**, além dos 4000 ficheiros de 768 KB: atingido, o resto não se carrega e a abertura di-lo
  («load limit reached»), como o limite de ficheiros.
- **O HEAD dos ficheiros alterados num processo** (`platform/desktop/git-batch.ts`): o `markChanged` pedia um `git show`
  por ficheiro, em série; agora um `git cat-file --batch`. Os tamanhos da resposta são em bytes e o `exec` devolve
  texto: se não baterem (um blob binário), volta ao `git show` por ficheiro. **Desde o ADR-0012 (2026-12-18)** quem corre o
  `cat-file --batch` é o backend (`git_head_texts`, `tutor_eval::gitwork::opened`), que lê os bytes: um blob binário já
  não obriga a voltar ao `git show`, e o `git-batch.ts` saiu.
- **O auto-teste (85 KB) é um chunk à parte**, carregado só com `DXTUTOR_SELFTEST` — o primeiro `import()` dinâmico da
  app (o CSP `script-src 'self'` aceita-o; o auto-teste prova-o ao arrancar).

Medido e deixado como está: o arranque da página em Chromium (perfil do CDP, mapeado pelo sourcemap) gasta ~600 ms de
JavaScript, o mais pesado a `show()` dos separadores (`innerHTML` + layout forçado, 160 ms), o xterm (50 ms) e os cursos
Rust/Go embutidos como literais (~700 KB, ~35 ms). Os ~2 s ocupados no WebKit são sobretudo desenho por software no Xvfb
(sem GPU). Partir mais o pacote dá pouco: o JavaScriptCore guarda o código-fonte de qualquer forma, e o `COURSES` do
Learning Track é lido de forma síncrona.

## P3 — o auto-teste vigia (2026-11-27)

O passo `perf` do auto-teste (`perfProbe` em `platform/desktop/selftest.ts`, o último antes do `csp`) lê a app e a página
pelo `/proc` (o `$PPID` do `sh` é a app; a página é o filho `WebKitWebProcess`) e falha acima de um limite:

| Medida | Limite | Medido (debug, Xvfb) |
|---|---|---|
| A thread da UI da app responde ao `app_info` (síncrono), de 50 em 50 ms durante ≥ 3 s em que a pasta é relida e correm `keys_status`, `workspace_tree`, `list_dir`, `board_load` | 1000 ms | máx. 3 ms (60 pings) |
| A thread da página não pára (atraso de um `setInterval` de 50 ms) | 4000 ms | máx. 2 ms |
| Uma `perf-out/` de 400 ficheiros, 80 MB, ignorada pelo `.git/info/exclude`: ficheiros no editor / crescimento da página | 0 / 30 MB | 0 / 0 MB |
| CPU em repouso, 10 s (app / página) | 5 % | 0–0,1 % / 0,2–0,4 % |
| Memória privada no fim do auto-teste completo (app / página) | 800 / 1200 MB | 152 / 336 MB |

**Prova de que apanha a regressão:** com o `list_dir` de volta a síncrono e 1,5 s lento (mutação temporária, revertida),
o passo falhou: «app UI thread answered in 1485 ms (> 1000)». Os limites deixam folga para uma máquina com outras sessões
a compilar; só sobem com a medição que o justifique, aqui.

O `lsp-java`/`lsp-kotlin` passaram a falhar sem diagnósticos. Antes registavam `null` e passavam: a 2026-11-26 uma corrida
ficou 17 min no `lsp-java` (o jdtls parado, sem CPU, e as respostas a chegar no passo do Kotlin) sem nenhum `FAIL`.
Intermitente (a repetição passou, com e sem a P2, e na `develop`); a causa está por encontrar no LSP.

## A memória da app ao abrir uma pasta, e o jdtls parado (2026-11-27)

**A app crescia ~40 MB ao abrir este repositório, e ficava assim.** Linha temporal da memória privada de 0,5 em 0,5 s: o
salto (120 → 150 MB) é o `load_workspace` (1113 `String`, 16 MB, e o JSON da resposta), antes do scan do Problems. É
memória já libertada que o glibc guarda na arena de cada thread (a P1 pôs o trabalho em threads do `spawn_blocking`):

| App, 45 s depois de abrir o repositório | Memória privada |
|---|---|
| Por omissão | 152 MB |
| `MALLOC_ARENA_MAX=2` / `=1` | 140 / 125 MB |
| **`malloc_trim(0)` 3 s depois do `load_workspace`** (`crate::trim_soon`) | **108–110 MB** |

O trim é dirigido (não muda a disputa entre threads pelo `malloc`, como limitar as arenas) e devolve mais.

**O jdtls parado** (o `lsp-java` de 2026-11-26): o registo do próprio jdtls mostra que o `initialized` nunca chegou. A
JVM, com a máquina em carga ~40, levou 27 s até à primeira linha e mais 12 s a responder ao `initialize`; o cliente
desistiu aos 30 s (60 s desde a LSP P6), não mandou o `initialized`, e os pedidos que esperavam pela sessão usaram-na
assim mesmo — o `didOpen` chegou a um servidor sem projecto: sem diagnósticos, hover nem completion. Correcção
(`lsp.rs`): o `initialize` tem 180 s (um servidor que morre falha logo: o leitor larga o pedido pendente) e quem espera
recebe um erro, nunca uma sessão a meio do handshake. Prova na app real, com um `jdtls` que espera 70 s antes de
arrancar o verdadeiro: na `develop` (`23d016f`) «no diagnostics … in 180 s»; com a correcção, diagnósticos aos 92 s e
o resto do passo verde. Testes: `lsp::lifecycle::tests::a_server_that_dies_while_starting_…` (falhava antes) e
`…a_slow_server_is_handed_out_only_after_its_handshake`.

## O terminal no macOS (2026-12-31)

Passo `terminalFlow` do auto-teste (e `perf`, que passou a medir também no macOS: a app, a página e o processo gráfico do WebKit,
pela `libproc`), num Mac com chip Apple. Binário de desenvolvimento com as bibliotecas da máscara e do JSON optimizadas.

**Um texto grande colado num programa que não lê parava a janela.** O `pty_write` escrevia na thread da UI: 200 kB com o
programa parado 3 s dão 2496 a 2543 ms sem resposta ao `app_info` (cinco corridas); com o programa sem nunca ler, a janela não
voltou (parada mais de 4 minutos, até se fechar a app). Com a fila por terminal: 7 ms, e os 200 000 bytes chegam todos. O passo
falha acima de 1000 ms, se faltar uma linha do `seq 1 400000` ou se o Ctrl+C não parar o `yes`.

O binário antigo e o novo, seguidos, os dois com a página a 60 imagens por segundo (uma corrida de cada, máquina em carga):

| `terminalFlow` | Antes | Depois |
|---|---|---|
| Colar 200 kB num programa que não lê: maior espera da janela | 2530 ms | **7 ms** |
| `seq 1 400000`: tempo; CPU da app e da página | 563 ms; 0,51 e 0,66 s | 474 ms; 0,42 e 0,47 s |
| `yes`: parar com Ctrl+C; memória da página | 83 ms; 438 MB | 85 ms; 399 MB |
| `yes` com a página ocupada: parar; memória da página | 268 ms; 499 MB | 83 ms; 399 MB |
| Eco de uma tecla (mediana) | 8 ms | 8 ms |

Só a primeira linha é uma diferença clara: o `seq` já variou entre 439 e 838 ms com o binário antigo. O `yes` não parava a janela
antes, por isso o limite de saída por desenhar é uma garantia e não um ganho medido.

**Uma janela tapada engana a medida.** Em várias corridas o macOS quase suspendeu a página (3 imagens por segundo, eco de 1 s), com o
binário novo e com o antigo: são números desse estado. Só se comparam corridas com ~60 imagens por segundo.

**`perf` no macOS:** antes, a app responde em 1 ms no pior caso, a página pára 4 ms, em repouso 0,2 % e 0,1 % de CPU, 32 MB na app
e 425 MB na página; depois, com a janela tapada, 69 ms, 968 ms, 0,2 % e 0,4 %, 46 MB e 122 MB (não comparável). Cabem nos limites que o passo já tinha, que ficam iguais.

**WebGL no terminal: experimentado e retirado.** Um ecrã cheio de cores redesenhado 240 vezes, na mesma página quase suspensa (3
imagens por segundo): a página gastou 0,89 e 0,95 s de CPU contra 1,28 e 1,46 com elementos, e o processo gráfico 211 e 215 MB
contra 141 e 149. Menos CPU e mais ~70 MB, e nenhuma medida à velocidade normal: não chega para o pôr. Repetir com a janela à
vista antes de o voltar a considerar.
