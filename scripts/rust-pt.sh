#!/usr/bin/env bash
# rust-pt.sh — nenhum texto português novo no Rust fora dos catálogos (A13 do arch-check.sh, ADR-0023 T8).
#
# Uso: scripts/rust-pt.sh [--list] [raiz]
#   sem opções: compara com scripts/rust-pt-allow.txt; 0 = bate certo, 1 = há diferenças (uma por linha)
#   --list: mostra todos os textos portugueses encontrados, «ficheiro:linha: texto»
#
# Ficam de fora os catálogos (um text.rs com `tutor_text::texts!`), os testes e os crates que só falam português por
# decisão (o `dxt`, a TUI) ou que não chegam ao ecrã.
set -u
export LC_ALL=C # em bytes: o mesmo resultado em qualquer máquina
here=$(cd "$(dirname "$0")" && pwd)
list=0
[ "${1:-}" = "--list" ] && { list=1; shift; }
cd "${1:-$here/..}" || exit 2

sources() {
  find src-tauri/src crates/*/src -name '*.rs' 2>/dev/null |
    grep -vE '(^|/|_)tests?\.rs$|/tests/|^crates/tutor-(cli|tui|testkit|text)/' | sort |
    while IFS= read -r f; do
      case "$f" in */text.rs) grep -q 'tutor_text::texts!' "$f" && continue ;; esac
      printf '%s\n' "$f"
    done
}
found=$(sources | tr '\n' '\0' | xargs -0 awk -f "$here/rust-pt.awk")
if [ "$list" = 1 ]; then printf '%s\n' "$found" | grep . ; exit 0; fi

# A lista: «ficheiro número» (o número exacto de textos; só desce) ou «ficheiro *» (só texto do modelo, ou termos que o
# código lê: o número não conta).
printf '%s\n' "$found" | awk -v allow="$here/rust-pt-allow.txt" '
  BEGIN {
    while ((r = (getline l < allow)) > 0) {
      sub(/#.*/, "", l)
      if (split(l, a, " ") >= 2) max[a[1]] = a[2]
    }
    if (r < 0) { print "sem a lista " allow; exit 1 }
  }
  NF { f = $0; sub(/:.*/, "", f); n[f]++; txt[f] = txt[f] "\n    " $0 }
  END {
    for (f in n) {
      if (max[f] == "*") continue
      if (n[f] > max[f] + 0) { printf "%s: %d textos em português, a lista aceita %d:%s\n", f, n[f], max[f] + 0, txt[f]; bad = 1 }
    }
    for (f in max) {
      if (!(f in n)) { printf "%s: já não tem português, tira-o da lista\n", f; bad = 1 }
      else if (max[f] != "*" && n[f] < max[f] + 0) { printf "%s: a lista diz %d e são %d, baixa o número\n", f, max[f], n[f]; bad = 1 }
    }
    exit bad
  }'
