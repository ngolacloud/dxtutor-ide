// 2026-12-22: o F5 compila antes de depurar; quando a compilação falha, o «Debug assistant» mostra os erros
// (cada um abre a linha) em vez de ficar igual, como se o F5 não tivesse feito nada.
import { describe, expect, it } from "vitest";
import { parseBuildErrors, splitBuildMessage } from "../src/features/debug/domain/build-errors";
import { assistBuildFailed } from "../src/features/debug/ui/assist-view";

/* a forma da saída do `cargo build` num projecto com dois erros (a nota com o `-->` da biblioteca não é um erro) */
const CARGO = `   Compiling ping v0.1.0
warning: unused import: \`std::io\`
 --> src/main.rs:2:5
  |
2 | use std::io;
  |     ^^^^^^^
error: 5 positional arguments in format string, but there are 4 arguments
   --> src/lib.rs:150:10
    |
150 |         "{} {} {} {} {}",
    = note: for information about formatting flags, visit https://doc.rust-lang.org/std/fmt/index.html

error[E0599]: no variant, associated function, or constant named \`from_str\` found for enum \`std::net::SocketAddr\` in the current scope
   --> src/lib.rs:59:32
    |
 59 |         let addr = SocketAddr::from_str(addr)?;
note: if you're trying to build a new \`std::net::SocketAddr\` consider using one of the following associated functions:
   --> /toolchain/lib/rustlib/src/rust/library/core/src/net/socket_addr.rs:172:5
help: trait \`FromStr\` which provides \`from_str\` is implemented but not in scope; perhaps you want to import it

For more information about this error, try \`rustc --explain E0599\`.
error: could not compile \`ping\` (lib) due to 2 previous errors`;

describe("os erros da compilação do F5", () => {
  it("lê o formato longo do rustc: os dois erros, sem o aviso, a nota da biblioteca nem o resumo", () => {
    const e = parseBuildErrors(CARGO);
    expect(e.map((x) => `${x.file}:${x.line}:${x.col}`)).toEqual(["src/lib.rs:150:10", "src/lib.rs:59:32"]);
    expect(e[1].msg).toMatch(/^no variant, associated function/);
  });

  it("lê o formato curto do rustc e o do gcc/go, e deixa os avisos de fora", () => {
    const out = [
      "src/lib.rs:150:10: error: 5 positional arguments in format string, but there are 4 arguments",
      "src/main.rs:2:5: warning: unused import",
      "main.c:7:3: error: expected ';' before '}' token",
      "./main.go:5:2: undefined: x",
      "src/lib.rs:150:10: error: 5 positional arguments in format string, but there are 4 arguments",
    ].join("\n");
    expect(parseBuildErrors(out)).toEqual([
      { file: "src/lib.rs", line: 150, col: 10, msg: "5 positional arguments in format string, but there are 4 arguments" },
      { file: "main.c", line: 7, col: 3, msg: "expected ';' before '}' token" },
      { file: "./main.go", line: 5, col: 2, msg: "undefined: x" },
    ]);
  });

  it("só a mensagem de compilação falhada do motor conta (em inglês e em português)", () => {
    expect(splitBuildMessage("«cargo build» failed — fix the errors and try again:\nerror: x")).toEqual({ head: "«cargo build» failed — fix the errors and try again:", out: "error: x" });
    expect(splitBuildMessage("O «go build» falhou — corrige os erros e tenta de novo:\nmain.go:1:1: x")?.out).toBe("main.go:1:1: x");
    expect(splitBuildMessage("A construir com «cargo build»…")).toBeNull();
    expect(splitBuildMessage("lldb-dap exited\nsomething else")).toBeNull();
  });

  it("o assistente mostra cada erro com o sítio para abrir, a saída e o que fazer", () => {
    const t = ((k: string, p?: Record<string, unknown>) => (p && "n" in p ? `${k}:${p.n}` : k)) as never;
    const h = assistBuildFailed(t, "«cargo build» failed — fix the errors and try again:", CARGO, parseBuildErrors(CARGO), true);
    expect(h).toContain('class="dbg dbg-live"'); /* o painel inferior não o reescreve */
    expect(h.match(/data-action="open-frame" data-on="src\/lib\.rs:150"/g)).toHaveLength(1);
    expect(h).toContain('data-on="src/lib.rs:59"');
    expect(h).toContain("buildErrorsN:2");
    expect(h).toContain('<pre class="dbg-out notr">');
    expect(h).toContain('data-action="dbg-build-fix"');
    expect(h).toContain('data-action="start"');
    expect(assistBuildFailed(t, "x", "boom", [], false)).not.toContain("dbg-build-fix");
    expect(h).not.toMatch(/style="/);
  });
});
