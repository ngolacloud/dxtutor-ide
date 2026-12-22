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

# selftest-store.py: the dev app's stores, read before and after the run, into the «webStore» step (never the values).
mkstore() { python3 -I -c '
import sqlite3, sys
c = sqlite3.connect(sys.argv[1]); c.execute("CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB NOT NULL ON CONFLICT FAIL)")
c.execute("INSERT INTO ItemTable VALUES (?, ?)", (sys.argv[2], sys.argv[3].encode("utf-16-le"))); c.commit()' "$@"; }
mkdir -p "$W/st/a"; mkstore "$W/st/a/localstorage.sqlite3" dx2.dx-last-folder /home/ana/work/alpha
mkstore "$W/st/a/localstorage.sqlite3" dx2.other x
export DXTUTOR_SELFTEST_STORES="$W/st/*/localstorage.sqlite3"
mkdir -p "$W/data"; export DXTUTOR_SELFTEST_DATA_DIRS="$W/data"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
grep -qF alpha "$W/before.json" && ko "snapshot guarda o valor (só o hash)" "$(cat "$W/before.json")" || ok "snapshot guarda só o hash do valor"
store_check() { printf '%s' "$2" > "$W/r.json"; python3 -I scripts/selftest-store.py check "$W/before.json" "$W/r.json"
  out=$(python3 scripts/selftest-verdict.py "$W/r.json" "" 2>&1); rc=$?
  if [ "$rc" = "$3" ] && printf '%s' "$out$(cat "$W/r.json")" | grep -qF -- "$4"; then ok "$1"; else ko "$1 (código $rc)" "$out"; fi; }
store_check "store igual → o passo diz «unchanged» → 0" '{"errors":[],"stepErrors":{},"steps":{"webStore":{"webStore":"ephemeral"}}}' 0 "unchanged"
mkstore "$W/st/a/localstorage.sqlite3" dx2.other y
store_check "outra chave mudou (não vigiada) → 0" '{"errors":[],"stepErrors":{},"steps":{"webStore":{"webStore":"ephemeral"}}}' 0 "unchanged"
mkstore "$W/st/a/localstorage.sqlite3" "dx2.dbgcfg:/tmp/tmp.selftest" '{}'
store_check "um dbgcfg:<pasta> novo → FAIL → 1" '{"errors":[],"stepErrors":{},"steps":{"webStore":{"webStore":"ephemeral"}}}' 1 "dx2.dbgcfg:/tmp/tmp.selftest appeared"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
store_check "passo skipped → não mexe" '{"errors":[],"stepErrors":{},"steps":{"webStore":"skipped"}}' 0 '"skipped"'
mkstore "$W/st/a/localstorage.sqlite3" dx2.dx-last-folder /tmp/tmp.selftest
store_check "dx-last-folder mudou → FAIL webStore → 1" '{"errors":[],"stepErrors":{},"steps":{"webStore":{"webStore":"ephemeral"}}}' 1 "dx2.dx-last-folder changed"
mkdir -p "$W/st/b"; mkstore "$W/st/b/localstorage.sqlite3" dx2.cfg '{}'
store_check "um store novo durante a corrida → FAIL → 1" '{"errors":[],"stepErrors":{},"steps":{"webStore":{"webStore":"ephemeral"}}}' 1 "a new store appeared"
export DXTUTOR_SELFTEST_STORES="$W/nada/*.sqlite3"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
store_check "sem stores nesta máquina → diz-se → 0" '{"errors":[],"stepErrors":{},"steps":{"webStore":{"webStore":"ephemeral"}}}' 0 "none on this machine"
rm -f "$W/before.json"
store_check "sem leitura de antes → FAIL (nada o prova) → 1" '{"errors":[],"stepErrors":{},"steps":{"webStore":{"webStore":"ephemeral"}}}' 1 "nothing was read before the run"
# the person's local data (the Project base): the «dataDir» step — its schema and its rows for temporary folders
mkbase() { python3 -I -c '
import sqlite3, sys
c = sqlite3.connect(sys.argv[1])
c.execute("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)")
c.execute("CREATE TABLE IF NOT EXISTS projects (root TEXT PRIMARY KEY, name TEXT)")
c.execute("INSERT INTO schema_version VALUES (?)", (int(sys.argv[2]),))
if len(sys.argv) > 3: c.execute("INSERT INTO projects VALUES (?, ?)", (sys.argv[3], "p"))
c.commit()' "$@"; }
rm -f "$W/data/board.sqlite3"; mkbase "$W/data/board.sqlite3" 24 /home/ana/work/alpha
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
D='{"errors":[],"stepErrors":{},"steps":{"dataDir":{"own":true}}}'
store_check "base igual → «dataDir» diz «unchanged» → 0" "$D" 0 "schema 24 · 0 rows for temporary folders): unchanged"
mkbase "$W/data/board.sqlite3" 24 /home/ana/work/beta
store_check "a pessoa trabalha noutra pasta real → 0" "$D" 0 "unchanged"
mkbase "$W/data/board.sqlite3" 24 /tmp/tmp.selftest
store_check "um projecto numa pasta temporária → FAIL → 1" "$D" 1 "0 rows for temporary folders → schema 24 · 1 rows"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
mkbase "$W/data/board.sqlite3" 25
store_check "a base migrou para um schema novo → FAIL → 1" "$D" 1 "→ schema 25"
store_check "dataDir skipped → não mexe" '{"errors":[],"stepErrors":{},"steps":{"dataDir":"skipped"}}' 0 '"skipped"'
rm -f "$W/before.json"
store_check "dataDir sem leitura de antes → FAIL → 1" "$D" 1 "nothing was read before the run"
# the person's config folder: the «configDir» step
mkdir -p "$W/conf"; export DXTUTOR_SELFTEST_CONFIG_DIRS="$W/conf"
printf '{"servers":{}}' > "$W/conf/lsp.json"; printf '{"version":1,"folders":["/home/ana/work/alpha"]}' > "$W/conf/granted-folders.json"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
C='{"errors":[],"stepErrors":{},"steps":{"configDir":{"own":true}}}'
store_check "config igual → «configDir» diz «unchanged» → 0" "$C" 0 "2 file(s) read before and after: unchanged"
grep -qF alpha "$W/before.json" && ko "snapshot da config guarda caminhos ou valores" "$(cat "$W/before.json")" || ok "snapshot da config guarda só hashes e contagens"
printf '{"version":1,"folders":["/home/ana/work/alpha","/home/ana/work/beta"]}' > "$W/conf/granted-folders.json"
store_check "a pessoa autorizou outra pasta real → 0" "$C" 0 "unchanged"
printf '{"version":1,"folders":["/home/ana/work/alpha","/tmp/tmp.selftest"]}' > "$W/conf/granted-folders.json"
store_check "uma pasta temporária nas autorizadas → FAIL → 1" "$C" 1 "0 temporary folders → 1 temporary folders"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
printf '{"servers":{"x":{}}}' > "$W/conf/lsp.json"
store_check "o lsp.json mudou → FAIL → 1" "$C" 1 "lsp.json changed"
printf '{}' > "$W/conf/llm-policy.json"
store_check "um ficheiro de config novo → FAIL → 1" "$C" 1 "llm-policy.json appeared"
unset DXTUTOR_SELFTEST_STORES DXTUTOR_SELFTEST_DATA_DIRS DXTUTOR_SELFTEST_CONFIG_DIRS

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
