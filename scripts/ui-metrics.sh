#!/usr/bin/env bash
# Métricas da migração da ui-app para Clean Architecture (ADR-0004, U0).
#
# Cada métrica tem um baseline que SÓ PODE DESCER: se uma mudança a faz subir, falha; se a
# faz descer, avisa para baixar o baseline aqui (para a melhoria não se perder). Estática,
# sem dependências — só bash/grep, como o arch-check.
#
#   bash scripts/ui-metrics.sh        (também corre no `npm run arch:check`)
set -uo pipefail
cd "$(dirname "$0")/.."

UI=ui-app
SRC="$UI/src"
fail=0

# nome | baseline (2026-11-23, HEAD 3ea370d) | alvo | valor actual
declare -a ROWS
metric() { ROWS+=("$1|$2|$3|$4"); }

count() { wc -l | tr -d ' '; }

metric "tags <script> no index.html (U1)" 1 1 \
  "$(grep -c '<script' "$UI/index.html")"
metric "ficheiros com // @ts-nocheck (U4)" 0 0 \
  "$(grep -rlE '^// @ts-nocheck' "$SRC" | count)"
# nomes publicados em Object.assign(window, { … }) — mede o que o monólito ainda resolve
# por global; mover uma função de módulo não muda o número (U4), deixar de a publicar sim
published_names() {
  local total=0 f n
  for f in $(grep -rl 'Object\.assign(window' "$SRC" --include=*.ts); do
    n=$(sed -E 's#//.*$##' "$f" | tr '\n' ' ' | grep -oE 'Object\.assign\(window, *\{[^}]*\}' \
      | grep -oE '[{,][[:space:]]*[A-Za-z_$][A-Za-z0-9_$]*' | count)
    total=$((total + n))
  done
  echo "$total"
}
# globais publicadas no window, nas duas sintaxes (window.X = … e os nomes em
# Object.assign(window, {…})): mover uma função de módulo pode trocar de sintaxe sem mudar
# o número; deixar de a publicar (o consumidor importa) é que baixa (U3/U4/U7)
window_assigns() { grep -rhoE 'window\.[A-Za-z_$][A-Za-z0-9_$]*[[:space:]]*=[^=]' "$SRC" --include=*.ts | count; }
# (U7p, correcção da medida) as duas formas que a contagem não via: (1) as superfícies `publish({ … })` das
# pontes das features, que fazem `Object.assign(window, surface)` com uma variável (o painel fica de fora: o seu
# `publish` escreve no `DXR` e as escritas no window contam pela regra seguinte); (2) as escritas por uma fachada
# do window (`const G = window as …; G.X = …`)
surface_names() {
  local total=0 f n
  for f in $(grep -rlE '\bpublish\(\{' "$SRC" --include=*.ts | grep -v '/features/panel/'); do
    n=$(sed -E 's#//.*$##' "$f" | tr '\n' ' ' | grep -oE '\bpublish\(\{[^}]*\}' \
      | grep -oE '[{,][[:space:]]*[A-Za-z_$][A-Za-z0-9_$]*' | count)
    total=$((total + n))
  done
  echo "$total"
}
facade_writes() {
  local total=0 f x facs
  for f in $(grep -rlE '= *\(?(window|globalThis) +as\b' "$SRC" --include=*.ts); do
    facs=$(sed -E 's#//.*$##' "$f" | grep -oE '(const|let|var) +[A-Za-z_$][A-Za-z0-9_$]* *= *\(?(window|globalThis) +as\b' \
      | sed -E 's/(const|let|var) +([A-Za-z_$][A-Za-z0-9_$]*).*/\2/' | sort -u)
    for x in $facs; do
      total=$((total + $(sed -E 's#//.*$##' "$f" | grep -oE "(^|[^A-Za-z0-9_\$.])$x\.[A-Za-z_\$][A-Za-z0-9_\$]*[[:space:]]*=[^=>]" | count)))
    done
  done
  echo "$total"
}
# baseline subida UMA vez, de propósito, no início da U7p (119 → 291): a medida antiga não via as superfícies nem as
# fachadas (ADR-0004, «U7p — correcção da medida»). Daqui para a frente só desce.
# U7p7 (2026-12-15): a superfície `publish({…})` da feature `ext` e o `window.EXS` saíram (158 → 135).
# U7p15 (2026-12-21): as 14 funções da superfície do `board` saíram (109 → 92, medido depois da U7p14 entrar
# na develop; 14 da superfície e 3 falsos
# positivos da medida que as mesmas edições levaram: um `window.X=f` dentro de um comentário e dois `it.X =`
# contados como fachada porque o `dx` do terminal declarava `const it=(window as …)`).
# U7p17 (2026-12-21): a navegação de painéis do shell (`goPane`, `toggleSide`, `togglePanel`, `setPanelTab`) saiu
# (88 → 84); fica o `log`, com leitores por nome livre em dezenas de ficheiros (fatia própria).
# U7p18 (2026-12-21): o estado do quadro (`BL`, `STAGES`) saiu (84 → 82) e o `features/board.ts` deixou de
# publicar seja o que for (saiu da lista A9_ALLOW).
# U7p16a (2026-12-21): o `gitInit`, o `changes`, o `commitGit` e o `renderScmPane` saíram da superfície do scm
# (92 → 88, medido com a U7p15 já na develop; sozinha dava 109 → 105).
# U7p8 (2026-12-15): o `hlLine` da syntax e o `checkpoint` saíram (135 → 133).
# U7p9 (2026-12-15): o `openIssue` das tasks e o `openDiff` do diff saíram (133 → 131).
# U7p10 (2026-12-16): o `openLesson` e o `nextLesson` do Learning Track saíram (131 → 129).
# U7p11 (2026-12-16): o `LIVE_OK` (três escritas, nenhum leitor) saiu (129 → 126).
# U7p12 (2026-12-16): o `buildExplorer`, o `symbols` e o `fIcon` do explorador saíram (126 → 123).
# U7p13 (2026-12-16): a equipa do harness (`AGENTS`) saiu (123 → 122).
# C1 do ADR-0011 (2026-12-16): a medida no develop 94507284 já dava 120 com o baseline em 122; o baseline acompanha-a.
# U7p14 (2026-12-21): o editor e o prompt do terminal pelo registo, e cinco nomes sem leitor, saíram (120 → 109).
# U7p20 (2026-12-22): o `log` do canal Output saiu (81 → 80) e o `features/shell.ts` deixou de publicar.
# U7p16b (2026-12-22): o `commit`, o `checkout`, o `gfStart`, o `gfFinish`, o `stOf` e o `openGraph` do scm saíram (80 → 74).
# U7p21 (2026-12-22): o `openTab`, o `openPath`, o `tabOf` e o `show` dos separadores saíram (74 → 70).
# U7p22 (2026-12-22): o `writeFile`, o `refresh`, o `extOf` e o `short` do workspace saíram, e o `cur` que ele escrevia lê-se do store (70 → 65).
# U7p23 (2026-12-22): o `run`, o `runTask` e o `promptHTML` do terminal saíram; o PairCode decora por `shareTerminal` (65 → 61).
# U7p24 (2026-12-22): os onze nomes do Co-Dev saíram (61 → 46: a contagem via também os valores `codevEngine.x` da publicação).
# U7p25 (2026-12-22): o estado do git, o `ENVS`, o `hoodCmd` e o `boot7` saíram, e as pontes deixaram de ter `publish` (46 → 35).
# U7p26a (2026-12-23): a paleta, os menus, os registos de vistas, o `LS`, o desenho do Studio, o amostrador, o `use`/`connected`/`save` e o i18n saíram (35 → 21).
# U7p26b (2026-12-23): os seis shims de estado saíram, e a língua (21 → 16).
# U7p27 (2026-12-23): as bases do boot, os passos do arranque e a sessão PairCode saíram (16 → 1). Fica o `DXR`, da camada desktop
# (o porquê está no ADR-0011, U7p27): o alvo passa a 1.
metric "globais publicadas no window (U3/U4/U7)" 1 1 \
  "$(( $(window_assigns) + $(published_names) + $(surface_names) + $(facade_writes) ))"
# só atributos de verdade (o valor abre com aspas, escapadas ou não): a prosa — p.ex. o achado da
# revisão «<img src=x onerror=…>» — não conta (U5e)
metric "handlers inline on*=\"…\" (U5)" 0 0 \
  "$(grep -rhoE '[[:space:]]on(click|dblclick|change|input|keydown|keyup|submit|mousedown|mouseup|contextmenu|blur|focus|dragstart|dragover|dragleave|drop|load|error)=\\?["'"'"']' "$SRC" "$UI/index.html" | count)"
# ADR-0012 B6: atributos `style="…"` no markup que a app desenha. A 0, o CSP passa a `style-src 'self'`. Um valor fixo é
# uma classe (da feature, ou `u-*` do app/styles/util.css); um calculado põe-se no elemento (`el.style.x = …`, que o CSP
# deixa). B6a (2026-12-21): o Studio de arquitectura (338 → 291). O pane e o grafo do scm à GitLens (2026-12-22): 291 → 281.
# B6b (2026-12-22): o pane Testing e o separador «Tests» redesenhados, sem estilos no markup (281 → 261).
# 2026-12-22: a Team, o PairCode, o Studio e o changelog (261 → 199; 9 já tinham saído sem baixar o limite).
# B6c (2026-12-22): o resto das vistas sem golden (199 → 124, e 123 com o Studio redesenhado); ficam as que têm golden, o depurador e o #toast.
# B6d (2026-12-23): as extensões (109 → 99; 14 já tinham saído sem baixar o limite). B6e (2026-12-23): o Code review e o «Under the hood» (99 → 84). B6f: o quadro (84 → 73). B6g: a Infra (73 → 57). B6h: o Co-Dev (57 → 37). B6i: o visualizador (37 → 27). B6j: o Source Control (27 → 6). B6k (2026-12-24): o depurador e um comentário (6 → 1); o que fica é a página de prova que o auto-teste serve numa moldura, não a interface.
metric "atributos style=\"…\" no markup (B6)" 1 0 \
  "$({ grep -rhoE '[ `]style="' "$SRC" --include=*.ts; grep -oE ' style="' "$UI/index.html"; } | count)"
# o CSP da app desktop sem 'unsafe-inline' no script-src (U5e): os handlers inline voltariam a ser precisos
metric "script-src com 'unsafe-inline' no CSP (U5)" 0 0 \
  "$(grep -oE "script-src[^;]*'unsafe-inline'" src-tauri/tauri.conf.json | count)"
# …nem no style-src (ADR-0012 B7): um estilo do markup ou um `<style>` criado em execução voltariam a ser precisos
metric "style-src com 'unsafe-inline' no CSP (B7)" 0 0 \
  "$(grep -oE "style-src[^;]*'unsafe-inline'" src-tauri/tauri.conf.json | count)"
# pares de texto do motor de tradução (features/i18n.ts, PAIRS): os textos novos nascem com chave (U6b) — o motor
# só encolhe, à medida que os textos passam a catálogos e os pares deixam de ter quem os use
# ADR-0011 C2a (2026-12-16): os 258 pares cujos dois textos já não estão em nenhum código, index.html, Rust,
# curso, registo ou template (só no motor ou num catálogo) saíram para tests/fixtures/i18n-pruned-pairs.json (927 → 669).
# ADR-0011 C2b: os 38 do quadro, do backlog, das releases e dos relatórios do Project passaram ao catálogo PROJECT_VIEW_MESSAGES (669 → 631).
# ADR-0011 C2c: os 50 das Definições, do Gestor de missões, dos modos e da entrada do Co-Dev passaram ao catálogo CODEV_SETTINGS_MESSAGES (631 → 581).
# ADR-0011 C2d: os 40 rótulos da barra de menus passaram ao catálogo MENUS_MESSAGES; 11 pares saem do motor (581 → 570), os
# outros 29 ficam porque o mesmo texto ainda aparece noutro código (o boot, o index.html, outras features).
# ADR-0011 C2e: a paleta e o arranque passaram ao catálogo LABELS_MESSAGES; 81 pares saem do motor (570 → 489), incluindo os
# da barra de menus que só estes dois ficheiros ainda usavam.
# ADR-0011 C2f: a medida só via os pares separados por «], [» na mesma linha; os 131 dos PAIRS.push (um por linha) não
# contavam, por isso os 489 da C2e eram 620. O Co-Dev passou aos catálogos CODEV_COMPOSER_MESSAGES e CODEV_CHAT_VIEW_MESSAGES
# e 86 pares saem do motor (620 → 534).
# ADR-0011 C2g1: a equipa (com o router de modelos), o Learning Track e o guia do gitflow lêem os catálogos; 47 pares saem (534 → 487).
# ADR-0011 C2g2: o «Co-Dev run», as barras dos blocos no editor, a Infra, a stack, o Studio e o Explorador; 25 pares saem (487 → 462).
# ADR-0011 C2g4b: a moldura (o index.html), a paleta, o editor, a conta, o terminal emulado e os avisos do git; 39 pares saem (249 → 210).
# ADR-0011 C2g4c: o Project (as colunas de cada método, as vistas, os painéis e os avisos); 28 pares saem (210 → 182).
# ADR-0011 C2g4e: as últimas palavras soltas fora do quadro antigo; 15 pares saem (182 → 167).
# ADR-0011 C2g4g: os nomes dos papéis do Co-Dev; 5 pares saem (167 → 162).
# ADR-0011 C2h: o motor saiu (162 → 0). A medida passa a contar quem o chamasse, em toda a UI.
metric "chamadas a um motor de tradução (U6)" 0 0 \
  "$(grep -rhoE '\b(trText|trNode|trAttrs)\(' "$SRC" --include=*.ts | count)"
metric "invoke cru inv(\"…\") fora de platform/ (U2)" 0 0 \
  "$(grep -rhoE '\binv\("' "$SRC" --include=*.ts --exclude-dir=platform | count)"

# informativas (não falham): crescem durante a U3 e vão a 0 na U7
declare -a INFO
info() { INFO+=("$1|$2|$3"); }
# os shims de estado que ainda vão ao window (ownedGlobal, U3): os que outras sessões lêem; os outros já são
# ownedValue (U7i). Desde o fecho da U7 é uma métrica que só desce (era informativa)
metric "shims de estado no window (ownedGlobal, U3→U7)" 0 0 \
  "$(grep -rhoE '= ownedGlobal<' "$SRC" --include=*.ts | count)"

printf '\n== Métricas da migração da ui-app (ADR-0004) ==\n'
printf '  %-46s %8s %8s %6s\n' "métrica" "actual" "baseline" "alvo"
for r in "${ROWS[@]}"; do
  IFS='|' read -r name base target now <<<"$r"
  if [ "$now" -gt "$base" ]; then
    printf '  \033[31m%-46s %8s %8s %6s  ✗ subiu\033[0m\n' "$name" "$now" "$base" "$target"
    fail=1
  elif [ "$now" -lt "$base" ]; then
    printf '  \033[32m%-46s %8s %8s %6s  ↓ baixa o baseline em scripts/ui-metrics.sh\033[0m\n' "$name" "$now" "$base" "$target"
  else
    printf '  %-46s %8s %8s %6s\n' "$name" "$now" "$base" "$target"
  fi
done

for r in "${INFO[@]}"; do
  IFS='|' read -r name target now <<<"$r"
  printf '  %-46s %8s %8s %6s  (informativa)\n' "$name" "$now" "—" "$target"
done

if [ "$fail" -ne 0 ]; then
  printf '\n\033[31mui-metrics: uma métrica subiu — a migração não pode recuar (ADR-0004)\033[0m\n'
  exit 1
fi
printf '\n\033[32mui-metrics: nenhuma métrica subiu\033[0m\n'
