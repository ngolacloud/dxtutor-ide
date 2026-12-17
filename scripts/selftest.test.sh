#!/usr/bin/env sh
# selftest.test.sh — prova o veredicto do auto-teste (scripts/selftest-verdict.py) com relatórios de exemplo e as
# opções do selftest.sh que se decidem ANTES de compilar (ADR-0009 H9.4). Não corre a app.
cd "$(dirname "$0")/.." || exit 1
W=$(mktemp -d "${TMPDIR:-/tmp}/selftest-test.XXXXXX")
trap 'rm -rf -- "$W"' EXIT
n=0; fails=0
ok() { n=$((n + 1)); echo "ok   $1"; }
ko() { n=$((n + 1)); fails=$((fails + 1)); echo "FAIL $1"; [ -n "${2:-}" ] && printf '%s\n' "$2" | sed 's/^/     | /'; }

# verdict <nome> <json> <passos|""> <código esperado> [texto que tem de aparecer]
verdict() {
  printf '%s' "$2" > "$W/r.json"
  out=$(python3 scripts/selftest-verdict.py "$W/r.json" "$3" 2>&1); rc=$?
  if [ "$rc" = "$4" ] && { [ -z "${5:-}" ] || printf '%s' "$out" | grep -qF -- "$5"; }; then ok "$1"; else ko "$1 (código $rc)" "$out"; fi
}

verdict "tudo verde → 0" '{"errors":[],"stepErrors":{},"steps":{"ui":{"files":3},"exec":"ok"}}' "" 0 "VEREDICTO: PASSOU"
verdict "passo FAIL → 1" '{"errors":[],"stepErrors":{},"steps":{"ui":"FAIL: no menus","exec":"ok"}}' "" 1 "FAIL     ui"
verdict "stepErrors → 1" '{"errors":["boom"],"stepErrors":{"exec":["boom"]},"steps":{"exec":"ok"}}' "" 1 "ERROS    exec"
verdict "errors fora dos passos → 1" '{"errors":["late"],"stepErrors":{},"steps":{"ui":"ok"}}' "" 1 "fora dos passos"
verdict "sem steps → 1" '{"errors":[]}' "" 1 "não tem «steps»"
verdict "pedido e correu → 0" '{"errors":[],"stepErrors":{},"steps":{"ui":"ok","exec":"skipped"}}' "ui" 0 "PASSOU"
verdict "pedido ficou skipped → 3" '{"errors":[],"stepErrors":{},"steps":{"ui":"ok","exec":"skipped"}}' "ui,exec" 3 "NÃO CORREU exec"
verdict "pedido saltou-se sozinho → 3" '{"errors":[],"stepErrors":{},"steps":{"vault":{"skipped":"no dev Vault"}}}' "vault" 3 "no dev Vault"
verdict "pedido ausente do relatório → 3" '{"errors":[],"stepErrors":{},"steps":{"ui":"ok"}}' "lsp-java" 3 "não está no relatório"
verdict "falha ganha ao incompleto → 1" '{"errors":[],"stepErrors":{},"steps":{"ui":"FAIL: x"}}' "ui,exec" 1 "FALHOU"
verdict "auto-salto não pedido é dito, não falha → 0" '{"errors":[],"stepErrors":{},"steps":{"ui":"ok","plugins":"skipped (DXTUTOR_SELFTEST_PLUGINS)"}}' "" 0 "saltaram-se sozinhos: plugins"

out=$(python3 scripts/selftest-verdict.py "$W/nao-ha.json" "" 2>&1); rc=$?
[ "$rc" = 1 ] && printf '%s' "$out" | grep -qF "não há relatório" && ok "relatório em falta → 1" || ko "relatório em falta ($rc)" "$out"
printf '{nope' > "$W/bad.json"
out=$(python3 scripts/selftest-verdict.py "$W/bad.json" "" 2>&1); rc=$?
[ "$rc" = 1 ] && ok "relatório que não se lê → 1" || ko "relatório que não se lê ($rc)" "$out"

# As opções que se decidem antes de compilar (nada compila nem abre janela).
list=$(sh scripts/selftest.sh --list); rc=$?
if [ "$rc" = 0 ] && printf '%s\n' "$list" | grep -qx ui && printf '%s\n' "$list" | grep -qx exec \
   && [ "$(printf '%s\n' "$list" | grep -cx run)" = 1 ]; then ok "--list dá os passos, sem repetidos"; else ko "--list ($rc)" "$list"; fi
out=$(sh scripts/selftest.sh --only ui,nao-existe-x 2>&1); rc=$?
[ "$rc" = 2 ] && printf '%s' "$out" | grep -qF "nao-existe-x" && ok "--only com passo desconhecido → 2, antes de compilar" || ko "--only desconhecido ($rc)" "$out"
out=$(sh scripts/selftest.sh --nada 2>&1); rc=$?
[ "$rc" = 2 ] && ok "opção desconhecida → 2" || ko "opção desconhecida ($rc)" "$out"
out=$(sh scripts/selftest.sh --only 2>&1); rc=$?
[ "$rc" = 2 ] && ok "--only sem passos → 2" || ko "--only sem passos ($rc)" "$out"
# Fora do ecrã por omissão: sem xvfb-run no PATH, no Linux, recusa em vez de abrir a janela no ecrã da pessoa.
if [ "$(uname -s)" = Linux ]; then
  mkdir -p "$W/bin"; for t in sh sed grep awk tr uname dirname basename cat pwd; do p=$(command -v "$t") && ln -s "$p" "$W/bin/$t"; done
  out=$(env -u DXTUTOR_SELFTEST_OFFSCREEN PATH="$W/bin" sh scripts/selftest.sh --only ui 2>&1); rc=$?
  [ "$rc" = 2 ] && printf '%s' "$out" | grep -qF "xvfb-run" && ok "sem xvfb-run → recusa (nunca no ecrã)" || ko "sem xvfb-run ($rc)" "$out"
fi

echo; echo "$((n - fails))/$n"
[ "$fails" = 0 ]
