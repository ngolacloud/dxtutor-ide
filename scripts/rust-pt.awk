# rust-pt.awk — os textos em português nos ficheiros Rust (A13 do arch-check.sh, ADR-0023 T8).
#
# Uso: LC_ALL=C awk -f scripts/rust-pt.awk ficheiro.rs …   → uma linha «ficheiro:linha: texto» por literal.
#
# Lê os literais ("…", r"…", r#"…"#, também em várias linhas) fora dos comentários, dos módulos `#[cfg(test)]` e dos
# catálogos (`texts! { … }`). Um texto
# é português se tem um acento português, ou se, com duas palavras ou mais, tem mais palavras portuguesas do que
# inglesas: as frases sem acentos («foi terminado») também contam. Trabalha em bytes (LC_ALL=C), igual no gawk, no mawk e
# no awk do macOS.

BEGIN {
  n = split("o os um uma do da dos das no na nos nas ao aos pelo pela de em que se foi ser para com sem sobre mais menos tempo limite linha linhas valor ficheiro ficheiros pasta projecto testes teste falta vazio vazia passo excedeu terminado terminou falhou falharam passaram segundos abre usa corre criar ler escrever abrir correr arrancar apagar gravar guardar escreve muda ramo pedido pausa retomada cortado cortada curso este esta isto", w, " ")
  for (i = 1; i <= n; i++) PT[w[i]] = 1
  n = split("the is are of to and a an in not for with this that it its was be has have on at from or by no such cannot could", w, " ")
  for (i = 1; i <= n; i++) EN[w[i]] = 1
  # ã õ ç á é í ó ú â ê ô à e as maiúsculas: em UTF-8, C3 e mais um byte
  ACC = "\303[\200\201\202\203\207\211\212\215\223\224\225\232\240\241\242\243\247\251\252\255\263\264\265\272]"
}

function portuguese(s,   t, k, m, i, p, e, c) {
  if (s ~ ACC) return 1
  if (s !~ / /) return 0
  t = tolower(s)
  gsub(/\\[nrt"\\]/, " ", t); gsub(/\{[^{}]*\}/, " ", t)
  gsub(/[^ ]*[a-z0-9][.\/][a-z0-9][^ ]*/, " ", t)          # endereços e caminhos
  gsub(/o\([^)]*\)/, " ", t)                             # O(n log n)
  gsub(/(^| )--?[a-z][a-z0-9-]*/, " ", t)                # opções da linha de comandos
  gsub(/[^a-z0-9_]+/, " ", t)
  m = split(t, k, " "); p = e = c = 0
  for (i = 1; i <= m; i++) { if (k[i] ~ /^[a-z]+$/) c++; if (k[i] in PT) p++; if (k[i] in EN) e++ }
  return c >= 2 && p > e
}

function said(s) {
  if (!skip && portuguese(s)) { 
    gsub(/[ \t\n]+/, " ", s)
    if (length(s) > 110) { s = substr(s, 1, 110); sub(/[\300-\377][\200-\277]*$/, "", s); s = s "…" }   # sem meio carácter
    printf "%s:%d: %s\n", FILENAME, at, s
  }
}

FNR == 1 { mode = 0; depth = 0; skip = 0; cfg = 0; buf = ""; hashes = "" }

{
  line = $0; i = 1; L = length(line)
  if (mode == 0 && line ~ /^[ \t]*#\[cfg\((all\()?test/) cfg = 1
  else if (mode == 0 && cfg && line ~ /^[ \t]*(pub(\([a-z]+\))? )?(mod|fn|impl)[ \t(]/ && line !~ /;[ \t]*$/ && !skip) { skip = 1; base = depth; opened = 0; cfg = 0 }
  else if (mode == 0 && cfg && line !~ /^[ \t]*(#\[|\/\/|$)/) cfg = 0
  # um catálogo: o bloco `texts! { … }` tem as duas línguas, em qualquer ficheiro
  if (mode == 0 && !skip && line ~ /^[ \t]*(tutor_text::)?texts![ \t]*\{/) { skip = 1; base = depth; opened = 0 }
  while (i <= L) {
    c = substr(line, i, 1)
    if (mode == 1) {                                   # "…"
      if (c == "\\") { if (i == L) { cont = 1; i++; continue } buf = buf substr(line, i, 2); i += 2; continue }
      if (c == "\"") { said(buf); mode = 0; i++; continue }
      buf = buf c; i++; continue
    }
    if (mode == 2) {                                   # r#"…"#
      if (c == "\"" && substr(line, i + 1, length(hashes)) == hashes) { said(buf); mode = 0; i += 1 + length(hashes); continue }
      buf = buf c; i++; continue
    }
    if (mode > 2) {                                    # /* … */ (podem aninhar)
      d = substr(line, i, 2)
      if (d == "*/") { mode = (mode == 3) ? 0 : mode - 1; i += 2 } else if (d == "/*") { mode++; i += 2 } else i++
      continue
    }
    if (c == "/") {
      d = substr(line, i, 2)
      if (d == "//") break
      if (d == "/*") { mode = 3; i += 2; continue }
    }
    if (c == "r" && match(substr(line, i), /^r#*"/) && (i == 1 || substr(line, i - 1, 1) !~ /[A-Za-z0-9_]/ || (substr(line, i - 1, 1) == "b"))) {
      hashes = substr(line, i + 1, RLENGTH - 2); mode = 2; buf = ""; at = FNR; i += RLENGTH; continue
    }
    if (c == "\"") { mode = 1; buf = ""; at = FNR; i++; continue }
    if (c == "'") {                                    # um carácter ('"', '{', '\'') ou uma lifetime ('a)
      rest = substr(line, i)
      if (match(rest, /^'\\[^']*'/) || match(rest, /^'\\''/)) { if (substr(rest, 1, 4) == "'\\''") RLENGTH = 4; i += RLENGTH; continue }
      if (match(rest, /^'[^'][\200-\277]*'/)) { i += RLENGTH; continue }
      i++; continue
    }
    if (c == "{") { depth++; if (skip) opened = 1 }
    else if (c == "}") { depth--; if (skip && opened && depth <= base) skip = 0 }
    i++
  }
  if (mode == 1 || mode == 2) buf = buf (cont ? "" : " ")
  cont = 0
}
