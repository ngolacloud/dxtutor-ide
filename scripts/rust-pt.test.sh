#!/usr/bin/env bash
# Prova o scripts/rust-pt.sh (ADR-0023 T8): cada caso é um ficheiro Rust; diz se a porta o devia apanhar.
set -u
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/src-tauri/src" "$tmp/crates/a/src"
pass=0
fail=0
ok() { if [ "$2" = "$3" ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FALHOU: $1 (esperado: $2; saiu: $3)"; fi; }

check() { # nome, sim|nao, código
  printf '%s\n' "$3" > "$tmp/src-tauri/src/x.rs"
  if [ -n "$(bash "$here/rust-pt.sh" --list "$tmp")" ]; then ok "$1" "$2" sim; else ok "$1" "$2" nao; fi
}

check "com acentos" sim 'fn f() { bail!("não há ligação"); }'
check "sem acentos" sim 'fn f() { bail!("excedeu o tempo limite ({}s), foi terminado"); }'
check "duas palavras sem acentos" sim 'fn f() -> String { format!("{a} passaram, {b} falharam") }'
check "em várias linhas" sim $'const A: &str = "could not\n   abrir o ficheiro da pasta";'
check "cru" sim 'const A: &str = r#"o ficheiro "x" falhou"#;'
check "depois de um carácter que é uma aspa" sim $'fn f() { if c == \'"\' { bail!("pasta vazia do projecto") } }'
check "depois de um módulo de testes" sim $'#[cfg(test)]\nmod tests {\n  fn a() { let x = "}"; }\n}\nfn f() { bail!("falta o ficheiro"); }'
check "inglês" nao 'fn f() { bail!("no such file: it is not in the folder"); }'
check "inglês com «»" nao 'fn f() { bail!("no issue is called «{k}»"); }'
check "endereço" nao 'const U: &str = "see https://github.com/a/b";'
check "linha de comandos" nao 'const C: &str = "rustc x.rs -o /tmp/a && /tmp/a";'
check "O grande" nao 'const C: &str = "O(n log n)";'
check "comentário" nao $'// o ficheiro não existe\n/* a pasta "não" existe */\n/// "não há nada"\nfn f() {}'
check "testes" nao $'#[cfg(test)]\nmod tests {\n  #[test]\n  fn a() { assert_eq!(x, "não há {"); }\n}'
check "um teste só" nao $'#[cfg(all(test, unix))]\nfn a() {\n  f("não há");\n}'
rm "$tmp/src-tauri/src/x.rs"

# um catálogo fica de fora; um text.rs que não é catálogo, não
printf 'tutor_text::texts! {\n a() { en: "no", pt: "não há" }\n}\n' > "$tmp/crates/a/src/text.rs"
ok "catálogo" nao "$([ -n "$(bash "$here/rust-pt.sh" --list "$tmp")" ] && echo sim || echo nao)"
printf 'pub fn a() -> &str { "não há" }\n' > "$tmp/crates/a/src/text.rs"
ok "text.rs sem a macro" sim "$([ -n "$(bash "$here/rust-pt.sh" --list "$tmp")" ] && echo sim || echo nao)"

printf 'pub mod text {\n  tutor_text::texts! {\n    a(n) { en: "no {n}", pt: "não há {n}" }\n  }\n}\n' > "$tmp/crates/a/src/text.rs"
ok "catálogo dentro de outro módulo" nao "$([ -n "$(bash "$here/rust-pt.sh" --list "$tmp")" ] && echo sim || echo nao)"
printf 'fn b() { bail!("falta o ficheiro"); }\n' >> "$tmp/crates/a/src/text.rs"
ok "texto depois do catálogo" sim "$([ -n "$(bash "$here/rust-pt.sh" --list "$tmp")" ] && echo sim || echo nao)"
printf 'pub fn a() -> &str { "não há" }\n' > "$tmp/crates/a/src/text.rs"

# a lista: a mais reprova, a menos também (só encolhe)
cp "$here/rust-pt.sh" "$here/rust-pt.awk" "$tmp/"
gate() { printf '%s\n' "$1" > "$tmp/rust-pt-allow.txt"; if bash "$tmp/rust-pt.sh" "$tmp" > /dev/null; then echo passa; else echo reprova; fi; }
ok "na lista com o número certo" passa "$(gate 'crates/a/src/text.rs 1')"
ok "na lista sem número" passa "$(gate 'crates/a/src/text.rs *')"
ok "fora da lista" reprova "$(gate '# nada')"
ok "a lista diz mais do que há" reprova "$(gate 'crates/a/src/text.rs 2')"
ok "na lista um ficheiro sem português" reprova "$(gate $'crates/a/src/text.rs 1\ncrates/a/src/b.rs 1')"

echo "rust-pt.test: $pass passaram, $fail falharam"
[ "$fail" -eq 0 ]
