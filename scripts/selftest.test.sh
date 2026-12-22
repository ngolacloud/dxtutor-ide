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
verdict "FAIL: dentro do valor de um passo → 1" '{"errors":[],"stepErrors":{},"steps":{"lspOverrides":{"approved":true,"asks":[{"settings":"FAIL: settings not gated"}]}}}' "" 1 "FAIL     lspOverrides (asks[0].settings): FAIL: settings not gated"
verdict "um texto que só fala de FAIL não falha → 0" '{"errors":[],"stepErrors":{},"steps":{"testRuns":{"out":"test a ... FAILED","n":[1,null]}}}' "" 0 "VEREDICTO: PASSOU"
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
mkdir -p "$W/data" "$W/user"; export DXTUTOR_SELFTEST_DATA_DIRS="$W/data" DXTUTOR_SELFTEST_USER_DIRS="$W/user"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
grep -qF alpha "$W/before.json" && ko "snapshot guarda o valor (só o hash)" "$(cat "$W/before.json")" || ok "snapshot guarda só o hash do valor"
store_check() { printf '%s' "$2" > "$W/r.json"; python3 -I scripts/selftest-store.py check "$W/before.json" "$W/r.json"
  out=$(python3 scripts/selftest-verdict.py "$W/r.json" "" 2>&1); rc=$?
  if [ "$rc" = "$3" ] && printf '%s' "$out$(cat "$W/r.json")" | grep -qF -- "$4"; then ok "$1"; else ko "$1 (código $rc)" "$out"; fi; }
store_check "store igual → o passo diz «unchanged» → 0" '{"errors":[],"stepErrors":{},"steps":{"webStore":{"webStore":"ephemeral"}}}' 0 "unchanged"
mkstore "$W/st/a/localstorage.sqlite3" dx2.other y
store_check "outra chave mudou (não vigiada) → 0" '{"errors":[],"stepErrors":{},"steps":{"webStore":{"webStore":"ephemeral"}}}' 0 "unchanged"
S='{"errors":[],"stepErrors":{},"steps":{"webStore":{"webStore":"ephemeral"}}}'
mkdir -p "$W/run" "$W/elsewhere"; export DXTUTOR_SELFTEST_RUN_FOLDERS="$W/run"
mkstore "$W/st/a/localstorage.sqlite3" "dx2.dbgcfg:$W/run" '{}'
store_check "um dbgcfg:<pasta desta corrida> → FAIL → 1" "$S" 1 "this run's folder(s) in the dev app's folders"
mkstore "$W/st/a/localstorage.sqlite3" "dx2.dbgcfg:$W/run" '{}'
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
store_check "passo skipped → não mexe" '{"errors":[],"stepErrors":{},"steps":{"webStore":"skipped"}}' 0 '"skipped"'
python3 -I -c 'import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); c.execute("DELETE FROM ItemTable WHERE key LIKE ?", ("dx2.dbgcfg:%",)); c.commit()' "$W/st/a/localstorage.sqlite3"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
mkstore "$W/st/a/localstorage.sqlite3" dx2.dx-last-folder "\"$W/elsewhere\""
mkstore "$W/st/a/localstorage.sqlite3" dx2.dx-recent "[\"$W/elsewhere\",\"/home/ana/work/alpha\"]"
store_check "outra app reabriu uma pasta temporária de antes (não desta corrida) → 0" "$S" 0 "none of this run's folders"
mkstore "$W/st/a/localstorage.sqlite3" dx2.dx-recent "[\"$W/run\",\"/home/ana/work/alpha\"]"
store_check "a pasta desta corrida no dx-recent → FAIL → 1" "$S" 1 "this run's folder(s) in the dev app's folders ($W/run)"
mkstore "$W/st/a/localstorage.sqlite3" dx2.dx-recent "[\"/home/ana/work/alpha\"]"
mkstore "$W/st/a/localstorage.sqlite3" dx2.codevEngine claude-code
store_check "o motor do Co-Dev mudou → FAIL → 1" "$S" 1 "dx2.codevEngine appeared"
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
mkdir -p "$W/old"; mkbase "$W/data/board.sqlite3" 24 "$W/old"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
grep -qF "$W/old" "$W/before.json" && ko "snapshot da base guarda os caminhos" "$(cat "$W/before.json")" || ok "snapshot da base guarda só hashes das pastas"
D='{"errors":[],"stepErrors":{},"steps":{"dataDir":{"own":true}}}'
store_check "base igual → «dataDir» diz «unchanged» → 0" "$D" 0 "same schema (24), no rows for this run's folders"
mkbase "$W/data/board.sqlite3" 24 /home/ana/work/beta
store_check "a pessoa trabalha noutra pasta real → 0" "$D" 0 "no rows for this run's folders"
mkdir -p "$W/older"; touch -t 202001010000 "$W/older"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
mkbase "$W/data/board.sqlite3" 24 "$W/older"
store_check "linhas novas numa pasta temporária de antes da corrida (a app da pessoa) → 0" "$D" 0 "no rows for this run's folders"
mkdir -p "$W/run1"; mkbase "$W/data/board.sqlite3" 24 "$W/run1"
store_check "um projecto numa pasta temporária desta corrida → FAIL → 1" "$D" 1 "rows for 1 temporary folder(s) of this run"
mkbase "$W/data/board.sqlite3" 24 "$W/gone-during-run"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
mkbase "$W/data/board.sqlite3" 25
store_check "a base migrou para um schema novo → FAIL → 1" "$D" 1 "schema 24 → 25"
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
printf '{"version":1,"folders":["/home/ana/work/alpha","%s"]}' "$W/elsewhere" > "$W/conf/granted-folders.json"
store_check "uma pasta temporária de antes da corrida autorizada (pela app da pessoa) → 0" "$C" 0 "none of this run's folders granted"
printf '{"version":1,"folders":["/home/ana/work/alpha","%s"]}' "$W/run" > "$W/conf/granted-folders.json"
store_check "a pasta desta corrida nas autorizadas → FAIL → 1" "$C" 1 "this run's folder(s) granted"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
printf '{"servers":{"x":{}}}' > "$W/conf/lsp.json"
store_check "o lsp.json mudou → FAIL → 1" "$C" 1 "lsp.json changed"
printf '{}' > "$W/conf/llm-policy.json"
store_check "um ficheiro de config novo → FAIL → 1" "$C" 1 "llm-policy.json appeared"
# the OS keychain: the «keychain» step (a fake `security dump-keychain`; never a value in it)
item() { printf 'keychain: "/Users/ana/Library/Keychains/login.keychain-db"\nclass: "genp"\nattributes:\n    "acct"<blob>="%s"\n    "mdat"<timedate>=0x3230  "%s"\n    "svce"<blob>="%s"\n' "$1" "$2" "$3"; }
{ item llm:claude 20261201Z dxtutor; item other 20261201Z elsewhere; } > "$W/dump.txt"
printf '{"anthropic_key":""}' > "$W/providers.json"
export DXTUTOR_SELFTEST_KEYCHAIN_DUMP="$W/dump.txt" DXTUTOR_SELFTEST_PROVIDERS_FILE="$W/providers.json" DXTUTOR_SELFTEST_KEYCHAIN_RUN=dxtutor-selftest-tmp.x
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
K='{"errors":[],"stepErrors":{},"steps":{"keychain":{"own":true}}}'
store_check "keychain igual → «keychain» diz «unchanged» → 0" "$K" 0 "1 «dxtutor» entr(ies) unchanged; providers.json unchanged; the run's service empty"
grep -qF llm:claude "$W/before.json" && ko "snapshot do keychain guarda as contas" "$(cat "$W/before.json")" || ok "snapshot do keychain guarda só um hash"
{ item llm:claude 20261222Z dxtutor; item other 20261201Z elsewhere; } > "$W/dump.txt"
store_check "uma chave do dxtutor regravada → FAIL → 1" "$K" 1 "the «dxtutor» entries changed (1 → 1)"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
{ item llm:claude 20261222Z dxtutor; item vault:x 20261222Z dxtutor-selftest-tmp.x; } > "$W/dump.txt"
store_check "o serviço da corrida ficou com entradas → FAIL → 1" "$K" 1 "still has 1 entr(ies)"
{ item llm:claude 20261222Z dxtutor; } > "$W/dump.txt"
printf '{"anthropic_key":"","model":"x"}' > "$W/providers.json"
store_check "o providers.json da pessoa mudou → FAIL → 1" "$K" 1 "providers.json changed"
out=$(python3 -I scripts/selftest-store.py clear-keychain dxtutor 2>&1); rc=$?
[ "$rc" = 2 ] && printf '%s' "$out" | grep -qF "not touched" && ok "clear-keychain recusa o serviço da pessoa → 2" || ko "clear-keychain dxtutor ($rc)" "$out"
unset DXTUTOR_SELFTEST_KEYCHAIN_DUMP DXTUTOR_SELFTEST_PROVIDERS_FILE DXTUTOR_SELFTEST_KEYCHAIN_RUN
# the person's ~/.config/dxtutor: the «home» step — every file by its hash, the sessions by whether this run is in one
H='{"errors":[],"stepErrors":{},"steps":{"home":{"own":true}}}'
mkdir -p "$W/user/sessions/a"; printf '{"allow":["Bash(ls)"]}' > "$W/user/permissions.json"; printf '{"root":"/home/ana/work/alpha"}' > "$W/user/sessions/a/meta.json"
python3 -I scripts/selftest-store.py snapshot "$W/before.json"
grep -qF 'Bash(ls)' "$W/before.json" && ko "snapshot do HOME guarda o conteúdo" "$(cat "$W/before.json")" || ok "snapshot do HOME guarda só hashes"
store_check "HOME igual → «home» diz «unchanged» → 0" "$H" 0 "2 file(s) of ~/.config/dxtutor read before and after: unchanged"
mkdir -p "$W/user/sessions/b"; printf '{"root":"/home/ana/work/beta"}' > "$W/user/sessions/b/meta.json"
store_check "uma sessão nova de outra pasta (outra app aberta) → 0" "$H" 0 "no session of this run"
mkdir -p "$W/user/sessions/c"; printf '{"root":"%s"}' "$W/run" > "$W/user/sessions/c/meta.json"
store_check "uma sessão desta corrida no HOME da pessoa → FAIL → 1" "$H" 1 "a session of this run"
rm -rf "$W/user/sessions/c"; printf '{"allow":["Bash(rm)"]}' > "$W/user/permissions.json"
store_check "as permissões da pessoa mudaram → FAIL → 1" "$H" 1 "permissions.json changed"
printf '{"allow":["Bash(ls)"]}' > "$W/user/permissions.json"; printf '{}' > "$W/user/trusted.json"
store_check "um trusted.json novo → FAIL → 1" "$H" 1 "trusted.json appeared"
store_check "passo home skipped → não mexe" '{"errors":[],"stepErrors":{},"steps":{"home":"skipped"}}' 0 '"skipped"'
unset DXTUTOR_SELFTEST_STORES DXTUTOR_SELFTEST_DATA_DIRS DXTUTOR_SELFTEST_CONFIG_DIRS DXTUTOR_SELFTEST_RUN_FOLDERS DXTUTOR_SELFTEST_USER_DIRS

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
