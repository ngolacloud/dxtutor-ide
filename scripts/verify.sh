#!/usr/bin/env bash
# verify.sh — escolhe e corre as verificações pelos caminhos que mudaram (ADR-0009 H9.3).
#
#   scripts/verify.sh [--plan] [--base REF] [--e2e] [--clean]
#
#   --plan    só mostra o que correria (uma verificação por linha: «rótulo<TAB>comando»), sem correr nada.
#   --base    a base da comparação (por omissão origin/develop, senão develop, senão main). Conta o que mudou desde o
#             merge-base com a base: os commits, as alterações por commitar e os ficheiros novos que o git não ignora.
#   --e2e     junta o e2e (CI=1: nunca reutiliza o servidor de outra sessão) quando a UI mudou.
#   --clean   antes do cargo, `cargo clean -p` de cada pacote mudado (o alvo partilhado entre worktrees fica velho).
#
# Corre uma verificação de cada vez (uma compilação cargo de cada vez), continua depois de uma falha e acaba com o
# resumo; sai com 1 se alguma falhou. O mesmo script serve a pessoa, a skill /adr e o CI.
set -uo pipefail

PLAN=0; E2E=0; CLEAN=0; BASE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --plan) PLAN=1 ;;
    --e2e) E2E=1 ;;
    --clean) CLEAN=1 ;;
    --base) shift; BASE="${1:-}"; [ -n "$BASE" ] || { echo "verify: --base precisa de uma ref" >&2; exit 2; } ;;
    --base=*) BASE="${1#--base=}" ;;
    -h|--help) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "verify: opção desconhecida: $1" >&2; exit 2 ;;
  esac
  shift
done

ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "verify: não é um repositório git" >&2; exit 2; }
cd "$ROOT" || exit 2

if [ -z "$BASE" ]; then
  for r in origin/develop develop main; do
    if git rev-parse -q --verify "$r^{commit}" >/dev/null; then BASE=$r; break; fi
  done
fi
git rev-parse -q --verify "$BASE^{commit}" >/dev/null || { echo "verify: a base «$BASE» não existe" >&2; exit 2; }
FROM=$(git merge-base "$BASE" HEAD) || { echo "verify: sem merge-base com $BASE" >&2; exit 2; }

CHANGED=$( { git diff --name-only "$FROM"; git ls-files --others --exclude-standard; } | LC_ALL=C sort -u )

# ── as regras: caminho → verificações ───────────────────────────────────────────────────────────────────────────────
ui=0; ui_src=0; docs=0; rust_ws=0; tauri=0; verify_script=0; rust_pt=0
crates=(); courses=()
add_unique() { local -n arr=$1; local v=$2 x; for x in "${arr[@]}"; do [ "$x" = "$v" ] && return; done; arr+=("$v"); }

while IFS= read -r f; do
  [ -n "$f" ] || continue
  case "$f" in
    ui-app/src/*) ui=1; ui_src=1 ;;
    ui-app/*|package.json|package-lock.json|eslint.config.js|languages/*) ui=1 ;;
    crates/*/*)
      d=${f#crates/}; d=${d%%/*}
      if [ -f "crates/$d/Cargo.toml" ]; then
        name=$(sed -n 's/^name *= *"\(.*\)".*/\1/p' "crates/$d/Cargo.toml" | head -1)
        [ -n "$name" ] && add_unique crates "$name"
      fi ;;
    src-tauri/*) tauri=1 ;;
    Cargo.toml|Cargo.lock|rust-toolchain*|deny.toml|.cargo/*) rust_ws=1 ;;
    courses/*/*) c=${f#courses/}; c=${c%%/*}; add_unique courses "$c" ;;
    scripts/verify.sh|scripts/verify.test.sh) verify_script=1 ;;
    scripts/rust-pt*) rust_pt=1 ;;
    docs/*|CLAUDE.md|AGENTS.md|README.md) docs=1 ;;
  esac
done <<< "$CHANGED"

PLANNED=()
plan() { PLANNED+=("$1"$'\t'"$2"); }

plan "arch:check" "npm run arch:check"
if [ "$ui" = 1 ]; then
  [ "$ui_src" = 1 ] && plan "lint" "npm run lint"
  plan "format:check" "npm run format:check"
  plan "ui:build" "npm run ui:build"
  plan "ui:test" "npm run ui:test"
  [ "$E2E" = 1 ] && plan "e2e" "CI=1 npm run ui:e2e"
elif [ "$docs" = 1 ]; then
  # Só documentos: os testes que os lêem (o ui:test inteiro já os corre quando a UI mudou).
  doc_tests=()
  for t in tests/notes.docs.test.ts tests/harness.lessons.test.ts tests/harness.areas.test.ts; do
    [ -f "ui-app/$t" ] && doc_tests+=("$t")
  done
  [ ${#doc_tests[@]} -gt 0 ] && plan "docs" "npx vitest run --config ui-app/vitest.config.ts ${doc_tests[*]}"
fi

rust_any=0
if [ "$rust_ws" = 1 ] || [ ${#crates[@]} -gt 0 ] || [ "$tauri" = 1 ]; then rust_any=1; fi
if [ "$rust_any" = 1 ]; then
  plan "cargo fmt" "cargo fmt --all -- --check"
  if [ "$CLEAN" = 1 ]; then
    pk=""; for c in "${crates[@]}"; do pk="$pk -p $c"; done; [ "$tauri" = 1 ] && pk="$pk -p dxtutor-ide"
    [ -n "$pk" ] && plan "cargo clean" "cargo clean -q$pk"
  fi
  if [ "$rust_ws" = 1 ]; then
    plan "cargo clippy" "cargo clippy --locked --workspace --all-targets"
    plan "cargo test" "cargo test --locked --workspace"
  else
    for c in "${crates[@]}"; do
      plan "clippy $c" "cargo clippy --locked -p $c --all-targets"
      plan "test $c" "cargo test --locked -p $c"
    done
    if [ "$tauri" = 1 ]; then
      plan "clippy dxtutor-ide" "cargo clippy --locked -p dxtutor-ide --all-targets"
      plan "test dxtutor-ide" "cargo test --locked -p dxtutor-ide --lib"
    fi
    # Quem depende de um crate mudado tem de continuar a compilar (os testes dele ficam para o CI).
    [ ${#crates[@]} -gt 0 ] && plan "cargo check" "cargo check --locked --workspace --all-targets"
  fi
fi

for c in "${courses[@]}"; do
  [ -f "courses/$c/dxtutor-plugin.json" ] && plan "course $c" "cargo run -q --locked -p tutor-cli --bin dxt -- plugin test courses/$c"
done
[ "$verify_script" = 1 ] && plan "verify.test" "bash scripts/verify.test.sh"
[ "$rust_pt" = 1 ] && plan "rust-pt.test" "bash scripts/rust-pt.test.sh"

if [ "$PLAN" = 1 ]; then
  printf '%s\n' "${PLANNED[@]}"
  exit 0
fi

# ── correr ───────────────────────────────────────────────────────────────────────────────────────────────────────
if ! command -v npm >/dev/null 2>&1 && [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh" >/dev/null
fi

echo "verify: base $BASE ($(git rev-parse --short "$FROM")), $(printf '%s\n' "$CHANGED" | grep -c . ) ficheiros mudados"
results=(); failed=0
for line in "${PLANNED[@]}"; do
  label=${line%%$'\t'*}; cmd=${line#*$'\t'}
  echo; echo "── $label: $cmd"
  start=$(date +%s)
  if bash -c "$cmd"; then st=ok; else st=FALHOU; failed=1; fi
  results+=("$(printf '%-7s %-22s %4ss  %s' "$st" "$label" "$(( $(date +%s) - start ))" "$cmd")")
done

echo; echo "── resumo"
printf '%s\n' "${results[@]}"
exit $failed
