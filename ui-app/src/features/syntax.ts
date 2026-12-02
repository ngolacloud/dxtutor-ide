/* ═════════ dxtutor IDE — feature: realce de sintaxe ═════════
   Feature-folha da reestruturação por funcionalidade. Consome o `core` tipado
   por import real e detém o realce de uma linha (`hlLine`) que vivia no monólito
   `app.ts`. É quase-pura: só depende de `esc` (dono do core), por isso tipa-se a
   sério — SEM `@ts-nocheck`. O regex de palavras-chave (`KW`) é módulo-local;
   ninguém fora daqui o usa.

   Shim transitório: publica `hlLine` no `window` porque o residual invoca-o por
   nome livre — o editor (`paintEd`), a vista de diff, o `cat` do terminal e o
   outline em `app.ts`, mais `v5.ts`/`v6.ts`, resolvem-no como global. GOTCHA C:
   mover a def REMOVE a def de topo do monólito, por isso a entrada `hlLine` saiu
   também do `Object.assign(window,…)` do `app.ts` (senão ReferenceError travava
   o chunk). */

import { esc, type CodeHl } from "../core";

/** Palavras-chave (Rust/TS/SQL) realçadas como `kw`; usado só por `hlLine`. */
const KW =
  /^(?:pub|fn|let|mut|for|in|if|else|while|loop|match|return|use|mod|impl|trait|struct|enum|type|const|static|self|Self|crate|async|await|export|import|from|function|class|interface|extends|new|var|void|null|true|false|as|CREATE|TABLE|INDEX|ON|NOT|NULL|PRIMARY|KEY|REFERENCES|DELETE|CASCADE|SELECT|FROM|WHERE|ORDER|BY|DESC|ASC|LIMIT|INSERT|INTO|VALUES|TEXT|INTEGER|UNIQUE|DEFAULT|AND|OR)$/;

/** As palavras-chave de cada linguagem dos cursos que o `KW` comum não tem (`func` no Go, `def` no Python). */
const LANG_KW: Record<string, ReadonlySet<string>> = Object.fromEntries(
  Object.entries({
    go: "package func var type struct interface map chan go defer select case switch default range break continue fallthrough goto nil",
    py: "def class None True False elif pass lambda with yield try except finally raise not and or is del global nonlocal assert while break continue",
    java: "package class interface extends implements public private protected static final abstract void int long double float boolean char byte short this super new throw throws try catch finally switch case default break continue record var instanceof null",
    kt: "package fun val var class object interface data sealed open override private public internal companion when is in null this super try catch finally throw break continue suspend",
    cs: "namespace using class struct interface record public private protected internal static readonly void int long double float bool string char var new this base null try catch finally throw switch case default break continue async await foreach",
    cpp: "include namespace using class struct public private protected template typename virtual override void int long double float bool char auto const constexpr static nullptr this new delete try catch throw switch case default break continue std",
    swift: "import func var let class struct enum protocol extension init self Self guard switch case default break continue nil throws throw try catch do public private internal static some any async await",
    sh: "if then else elif fi for while do done case esac function in return local export echo",
  }).flatMap(([ext, words]) => {
    const set = new Set(words.split(" "));
    const exts = ext === "cpp" ? ["cpp", "cc", "cxx", "hpp", "hh", "h", "c"] : ext === "kt" ? ["kt", "kts"] : ext === "py" ? ["py", "pyi"] : ext === "sh" ? ["sh", "bash", "zsh"] : [ext];
    return exts.map((e) => [e, set] as const);
  }),
);
const isKw = (w: string, ext: string): boolean => KW.test(w) || !!LANG_KW[ext]?.has(w);

/* Que comentários e strings cada linguagem tem. O realce é por linha, mas um comentário de bloco atravessa linhas:
   quem desenha um ficheiro pergunta `blockStarts` e passa a cada linha se ela começa dentro de um (2026-12-01: o
   corpo de um comentário de bloco com várias linhas era realçado como código — as palavras com maiúscula como tipos, o texto
   entre crases como strings). */
const C_BLOCK = new Set(
  "ts tsx js jsx mjs cjs mts cts rs go java c h cc cpp cxx hpp hh cs css scss less kt kts swift sql php dart scala groovy gradle proto zig jsonc tf hcl".split(
    " ",
  ),
);
const ML_BLOCK = new Set("html htm xml svg vue svelte xhtml".split(" "));
const HASH = new Set(
  "py pyi rb toml r pl pm conf ini cfg env mk makefile dockerfile containerfile nix ex exs cmake ps1 tf hcl gitignore dockerignore".split(
    " ",
  ),
);
/** aqui um `#` só abre um comentário no início da linha ou depois de um espaço (`${#arr}`, `url: a#b`) */
const HASH_WS = new Set("sh bash zsh fish yaml yml".split(" "));
const DASH = new Set("sql lua hs elm ada".split(" "));

type Block = readonly [open: string, close: string];
const blockOf = (ext: string): Block | null =>
  C_BLOCK.has(ext) ? ["/*", "*/"] : ML_BLOCK.has(ext) ? ["<!--", "-->"] : null;
/** `'…'` é uma string nas linguagens de código (no Rust só um carácter: `'a` é um lifetime) */
const squote = (ext: string): "str" | "char" | null =>
  ext === "rs"
    ? "char"
    : C_BLOCK.has(ext) || HASH.has(ext) || HASH_WS.has(ext) || DASH.has(ext)
      ? "str"
      : null;
/** uma extensão que o realce não conhece fica com as regras de antes (todos os comentários) */
const known = (ext: string): boolean =>
  C_BLOCK.has(ext) || ML_BLOCK.has(ext) || HASH.has(ext) || HASH_WS.has(ext) || DASH.has(ext);

const ID = "[\\p{L}_][\\p{L}\\p{N}_]*";
const RE = new Map<string, RegExp>();
/** o tokenizador de uma linguagem: comentário | string | número | macro | chamada | nome */
function tokenizer(ext: string): RegExp {
  let re = RE.get(ext);
  if (re) return re;
  const any = !known(ext),
    cm: string[] = [];
  if (C_BLOCK.has(ext) || any) cm.push("\\/\\/.*$", "\\/\\*.*?(?:\\*\\/|$)");
  if (ML_BLOCK.has(ext) || any) cm.push("<!--.*?(?:-->|$)");
  if (HASH.has(ext)) cm.push("#.*$");
  else if (HASH_WS.has(ext)) cm.push("(?:^|\\s)#.*$");
  else if (any) cm.push("#\\s.*$");
  if (DASH.has(ext)) cm.push("--.*$");
  else if (any) cm.push("--\\s.*$");
  const str = ['"(?:\\\\.|[^"\\\\])*"', "`[^`]*`"];
  const q = squote(ext);
  if (q === "str") str.push("'(?:\\\\.|[^'\\\\])*'");
  if (q === "char") str.push("'(?:\\\\.|[^'\\\\])'");
  re = new RegExp(
    `(${cm.join("|")})|(${str.join("|")})|(\\b\\d[\\d_.]*\\b|#[0-9a-fA-F]{3,8}\\b)|(${ID}!)|(${ID})(?=\\()|([\\p{L}_][\\p{L}\\p{N}_-]*)`,
    "gu",
  );
  RE.set(ext, re);
  return re;
}

/** O código de uma linha (fora de um comentário de bloco que venha de trás). */
function hlCode(s: string, ext: string): string {
  const re = tokenizer(ext);
  re.lastIndex = 0;
  let out = "",
    i = 0,
    m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    out += esc(s.slice(i, m.index));
    const x = esc(m[0]);
    if (m[1]) out += `<span class="cm">${x}</span>`;
    else if (m[2]) out += `<span class="str">${x}</span>`;
    else if (m[3]) out += `<span class="num">${x}</span>`;
    else if (m[4]) out += `<span class="mac">${x}</span>`;
    else if (m[5]) out += `<span class="${isKw(m[5], ext) ? "kw" : "fn"}">${x}</span>`;
    else
      out += isKw(m[6], ext)
        ? `<span class="kw">${x}</span>`
        : /^\p{Lu}\p{Ll}/u.test(m[6])
          ? `<span class="ty">${x}</span>`
          : x;
    i = m.index + m[0].length;
  }
  return out + esc(s.slice(i));
}

/** Realça uma linha `s` da linguagem `ext`, devolvendo HTML com spans de classe. `inBlock`: a linha começa dentro de
 *  um comentário de bloco aberto numa linha anterior (`blockStarts`). */
function hlLine(s: string, ext: string, inBlock = false): string {
  if (ext === "md") {
    if (/^#/.test(s)) return `<span class="kw">${esc(s)}</span>`;
    return esc(s)
      .replace(/`[^`]+`/g, (m) => `<span class="str">${m}</span>`)
      .replace(/\*\*[^*]+\*\*/g, (m) => `<span class="ty">${m}</span>`);
  }
  const b = inBlock ? blockOf(ext) : null;
  if (!b) return hlCode(s, ext);
  const e = s.indexOf(b[1]);
  if (e < 0) return s ? `<span class="cm">${esc(s)}</span>` : "";
  const end = e + b[1].length;
  return `<span class="cm">${esc(s.slice(0, end))}</span>` + hlCode(s.slice(end), ext);
}

/** Uma linha termina dentro de um comentário de bloco? (`inside`: começou dentro de um.) Salta as strings e o
 *  comentário de linha, para que `"src/*.ts"` ou `// a /* b` não abram nada. */
function endsInside(s: string, inside: boolean, b: Block, ext: string): boolean {
  const [open, close] = b;
  let i = 0;
  if (inside) {
    const e = s.indexOf(close);
    if (e < 0) return true;
    i = e + close.length;
  }
  if (s.indexOf(open, i) < 0) return false;
  const code = open === "/*",
    q = squote(ext);
  while (i < s.length) {
    if (s.startsWith(open, i)) {
      const e = s.indexOf(close, i + open.length);
      if (e < 0) return true;
      i = e + close.length;
      continue;
    }
    const c = s[i];
    if (code && c === "/" && s[i + 1] === "/") return false;
    if (code && (c === '"' || c === "`" || (c === "'" && q === "str"))) {
      let j = i + 1;
      while (j < s.length && s[j] !== c) j += s[j] === "\\" ? 2 : 1;
      if (j >= s.length) return false;
      i = j + 1;
      continue;
    }
    if (code && c === "'" && q === "char") {
      const m = /^'(?:\\.|[^'\\])'/.exec(s.slice(i, i + 4));
      i += m ? m[0].length : 1;
      continue;
    }
    i++;
  }
  return false;
}

/** Para cada linha, se começa dentro de um comentário de bloco (1) ou não (0). Só as linhas com o marcador são
 *  analisadas; as outras custam um `indexOf`. */
export function blockStarts(lines: readonly string[], ext: string): Uint8Array {
  const out = new Uint8Array(lines.length);
  const b = blockOf(ext);
  if (!b) return out;
  let inside = false;
  for (let i = 0; i < lines.length; i++) {
    out[i] = inside ? 1 : 0;
    inside = endsInside(lines[i], inside, b, ext);
  }
  return out;
}

/** As linhas de um texto, cada uma realçada com o estado das anteriores. */
export function hlLines(lines: readonly string[], ext: string): string[] {
  const bs = blockStarts(lines, ext);
  return lines.map((l, i) => hlLine(l, ext, bs[i] === 1));
}

export { hlLine };

/** A extensão de uma língua de cerca de markdown (```rust → rs); uma desconhecida é ela própria (```go, ```sql). */
const LANG_EXT: Record<string, string> = { rust: "rs", typescript: "ts", javascript: "js", python: "py", golang: "go", kotlin: "kt", csharp: "cs", "c#": "cs", "c++": "cpp", shell: "sh", bash: "sh", zsh: "sh", yaml: "yml", markdown: "md", docker: "dockerfile" };
export const extOfLang = (lang: string): string => LANG_EXT[lang] || lang;
/** Cercas sem língua ou de texto (saídas, diagramas, moradas): ficam como estão. */
const PLAIN = new Set(["", "text", "txt", "plain", "plaintext", "output", "console", "diff"]);

/** O realce dos blocos de código de um texto em markdown (`mdFull(s, fenceHl)`): a língua da cerca escolhe as regras,
 *  e os comentários de bloco seguem de linha em linha. */
export const fenceHl: CodeHl = (code, lang) =>
  PLAIN.has(lang) ? esc(code) : hlLines(code.split("\n"), extOfLang(lang)).join("\n");

/* ── publicação transitória no window (shim para o residual) ──
   paintEd/diff/cat/outline (app.ts) e v5.ts/v6.ts resolvem hlLine por nome livre. */
window.hlLine = hlLine;
