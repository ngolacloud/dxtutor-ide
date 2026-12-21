#!/usr/bin/env bash
# verify.test.sh — prova as regras do scripts/verify.sh (ADR-0009 H9.3) com repositórios git falsos, só com --plan:
# nada se compila nem se corre. Cada caso: uma árvore, uma mudança, e as verificações que o plano tem (ou não tem).
set -uo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/verify.sh"
WORK=$(mktemp -d "${TMPDIR:-/tmp}/verify-test.XXXXXX")
trap 'rm -rf -- "$WORK"' EXIT
fails=0; n=0

git_q() { git -c user.name=t -c user.email=t@example.invalid -c init.defaultBranch=main "$@" >/dev/null 2>&1; }

# Uma árvore base com um commit em main e um ramo «work» onde cada caso muda coisas.
new_repo() {
  local d="$WORK/$1"
  mkdir -p "$d" && cd "$d" || exit 1
  git_q init
  mkdir -p crates/alpha/src crates/beta-dir/src src-tauri/src ui-app/src ui-app/tests courses/go docs
  printf '[package]\nname = "tutor-alpha"\nversion = "0.1.0"\n' > crates/alpha/Cargo.toml
  printf '[package]\nname = "tutor-beta"\nversion = "0.1.0"\n' > crates/beta-dir/Cargo.toml
  echo '{}' > courses/go/dxtutor-plugin.json
  echo 'x' > ui-app/tests/notes.docs.test.ts
  echo 'x' > ui-app/tests/harness.lessons.test.ts
  for f in crates/alpha/src/lib.rs crates/beta-dir/src/lib.rs src-tauri/src/main.rs ui-app/src/main.ts \
           docs/a.md Cargo.toml package.json courses/go/x.toml README.md; do echo base > "$f"; done
  git_q add -A && git_q commit -m base && git_q checkout -b work
}

plan_of() { bash "$SCRIPT" --plan --base main "$@" 2>&1; }

check() { # check <nome> <plano> <+presente|-ausente>...
  local name=$1 plan=$2; shift 2
  n=$((n + 1))
  local ok=1 want
  for want in "$@"; do
    local s=${want:1}
    case "$want" in
      +*) printf '%s\n' "$plan" | grep -qF -- "$s" || { echo "  falta «$s»"; ok=0; } ;;
      -*) printf '%s\n' "$plan" | grep -qF -- "$s" && { echo "  sobra «$s»"; ok=0; } ;;
    esac
  done
  if [ $ok = 1 ]; then echo "ok   $name"; else echo "FAIL $name"; printf '%s\n' "$plan" | sed 's/^/     | /'; fails=$((fails + 1)); fi
}

# 1. Nada mudou: só o arch:check.
new_repo none
check "sem mudanças → só arch:check" "$(plan_of)" "+arch:check" "-ui:build" "-cargo" "-docs"

# 2. Um ficheiro da UI (por commitar): lint, formato, build, testes; nenhum cargo.
new_repo ui; echo y >> ui-app/src/main.ts
check "ui-app/src → ui" "$(plan_of)" "+npm run lint" "+npm run format:check" "+npm run ui:build" "+npm run ui:test" "-cargo" "-CI=1"

# 3. Um teste da UI (não é src): sem o lint (o eslint só cobre ui-app/src).
new_repo uitest; echo y >> ui-app/tests/notes.docs.test.ts; git_q commit -am t
check "ui-app/tests → ui sem lint" "$(plan_of)" "+npm run ui:test" "-npm run lint"

# 4. --e2e junta o e2e com CI=1.
new_repo e2e; echo y >> ui-app/src/main.ts
check "--e2e → CI=1 npm run ui:e2e" "$(plan_of --e2e)" "+CI=1 npm run ui:e2e"

# 5. Um crate: o nome do pacote vem do Cargo.toml (a pasta beta-dir é o pacote tutor-beta), mais o check da workspace.
new_repo crate; echo y >> crates/beta-dir/src/lib.rs; git_q commit -am c
check "crates/<pasta> → cargo test -p <pacote>" "$(plan_of)" \
  "+cargo fmt --all -- --check" "+cargo test --locked -p tutor-beta" "+cargo clippy --locked -p tutor-beta" \
  "+cargo check --locked --workspace" "-tutor-alpha" "-dxtutor-ide" "-ui:build"

# 6. Dois crates, cada um uma vez.
new_repo crates2; echo y >> crates/alpha/src/lib.rs; echo y >> crates/alpha/Cargo.toml; echo y >> crates/beta-dir/src/lib.rs
p=$(plan_of)
check "dois crates → os dois" "$p" "+test tutor-alpha" "+test tutor-beta"
n=$((n + 1))
if [ "$(printf '%s\n' "$p" | grep -c 'cargo test --locked -p tutor-alpha')" = 1 ]; then echo "ok   um crate com dois ficheiros corre uma vez"
else echo "FAIL um crate com dois ficheiros corre uma vez"; fails=$((fails + 1)); fi

# 7. src-tauri: os testes da lib do dxtutor-ide.
new_repo tauri; echo y >> src-tauri/src/main.rs
check "src-tauri → dxtutor-ide --lib" "$(plan_of)" "+cargo test --locked -p dxtutor-ide --lib" "-cargo check --locked --workspace"

# 8. O Cargo.toml da raiz (ou o lock): a workspace inteira, não pacote a pacote.
new_repo ws; echo y >> Cargo.toml; echo y >> crates/alpha/src/lib.rs
check "Cargo.toml da raiz → workspace" "$(plan_of)" "+cargo test --locked --workspace" "+cargo clippy --locked --workspace" "-test tutor-alpha"

# 9. Um curso: o dxt plugin test desse curso.
new_repo course; echo y >> courses/go/x.toml; git_q commit -am g
check "courses/<id> → dxt plugin test" "$(plan_of)" "+plugin test courses/go" "-ui:build"

# 10. Só documentos: os testes que os lêem, sem a UI inteira nem cargo.
new_repo docs; echo y >> docs/a.md
check "só docs → testes dos docs" "$(plan_of)" "+tests/notes.docs.test.ts" "+tests/harness.lessons.test.ts" "-ui:build" "-cargo"

# 11. Docs com UI: o ui:test já os cobre, nada de verificação «docs» à parte.
new_repo docsui; echo y >> docs/a.md; echo y >> ui-app/src/main.ts
check "docs + ui → sem passo docs à parte" "$(plan_of)" "+npm run ui:test" "-vitest run --config"

# 12. Ficheiro novo por adicionar conta (o git não o ignora).
new_repo untracked; echo y > crates/alpha/src/new.rs
check "ficheiro novo por adicionar conta" "$(plan_of)" "+test tutor-alpha"

# 13. Um ficheiro que o .gitignore ignora não conta.
new_repo ignored; printf 'crates/alpha/target/\n' > .gitignore; git_q add .gitignore; git_q commit -m gi
mkdir -p crates/alpha/target; echo y > crates/alpha/target/junk
check "ficheiro ignorado não conta" "$(plan_of)" "-tutor-alpha"

# 14. --clean: cargo clean -p dos pacotes mudados antes de compilar.
new_repo clean; echo y >> crates/alpha/src/lib.rs; echo y >> src-tauri/src/main.rs
check "--clean → cargo clean -p" "$(plan_of --clean)" "+cargo clean -q -p tutor-alpha -p dxtutor-ide"

# 15. Mudar o próprio verify corre este teste.
new_repo self; mkdir -p scripts; echo y > scripts/verify.sh
check "scripts/verify.sh → verify.test" "$(plan_of)" "+bash scripts/verify.test.sh"

# 16. A base conta desde o merge-base: um commit novo em main não entra no plano do ramo.
new_repo mergebase; echo y >> crates/alpha/src/lib.rs; git_q commit -am w
git_q checkout main; echo z >> src-tauri/src/main.rs; git_q commit -am m; git_q checkout work
check "só o que o ramo mudou desde o merge-base" "$(plan_of)" "+tutor-alpha" "-dxtutor-ide"

# 17. Erros de uso.
new_repo usage
n=$((n + 1))
bash "$SCRIPT" --plan --base nao-existe >/dev/null 2>&1; rc=$?
if [ $rc = 2 ]; then echo "ok   base inexistente → código 2"; else echo "FAIL base inexistente → $rc"; fails=$((fails + 1)); fi
n=$((n + 1))
bash "$SCRIPT" --nada >/dev/null 2>&1; rc=$?
if [ $rc = 2 ]; then echo "ok   opção desconhecida → código 2"; else echo "FAIL opção desconhecida → $rc"; fails=$((fails + 1)); fi

echo
echo "$((n - fails))/$n"
[ $fails = 0 ]
