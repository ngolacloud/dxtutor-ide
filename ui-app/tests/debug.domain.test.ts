import { describe, expect, it } from "vitest";
import { bpKey, bpLine, bpPath } from "../src/features/debug/domain/breakpoints";
import { makeOutputCleaner } from "../src/features/debug/domain/output";

/* Testes unitários do domínio PURO da feature Run and Debug (ADR-0002, Fase 2): só
 * dados→dados, sem harness nem `window`. Os geradores das sessões simuladas
 * (lexer-trace/crash-trace/launch) saíram com elas (ADR-0006, R1c2); fica a regra das
 * chaves de breakpoint. */

describe("domain/breakpoints — chaves path:line", () => {
  it("bpKey junta; bpLine/bpPath desfazem (caminho com ':' no meio é raro, mas o nº fica no fim)", () => {
    expect(bpKey("a/b/lib.rs", 10)).toBe("a/b/lib.rs:10");
    expect(bpLine("a/b/lib.rs:10")).toBe("10");
    expect(bpPath("a/b/lib.rs:10")).toBe("a/b/lib.rs");
  });

  it("um caminho com ':' no meio mantém-se inteiro (o nº é só o segmento final)", () => {
    expect(bpPath(bpKey("C:/src/lib.rs", 3))).toBe("C:/src/lib.rs");
    expect(bpLine(bpKey("C:/src/lib.rs", 3))).toBe("3");
  });
});

import { cargoBins, cargoTargets, fsKeyFor, relOf } from "../src/features/debug/domain/session";

describe("domain/session — que programa depurar e onde o gdb parou (ADR-0006, R4)", () => {
  it("cargoBins: os [[bin]], senão o nome do pacote", () => {
    expect(cargoBins('[package]\nname = "app"\nversion = "0.1.0"\n')).toEqual(["app"]);
    expect(cargoBins('[package]\nname = "app"\n\n[[bin]]\nname = "srv"\npath = "src/srv.rs"\n\n[[bin]]\nname = "cli"\n')).toEqual(["srv", "cli"]);
    expect(cargoBins('[workspace]\nmembers = ["a"]\n')).toEqual([]);
  });

  it("cargoTargets: num workspace, só os crates com src/main.rs ou [[bin]] (as bibliotecas não correm)", () => {
    const tomls = { "Cargo.toml": '[workspace]\nmembers = ["crates/*"]\n', "crates/app/Cargo.toml": '[package]\nname = "app"\n', "crates/lib/Cargo.toml": '[package]\nname = "lib"\n', "crates/tool/Cargo.toml": '[package]\nname = "tool"\n[[bin]]\nname = "tool-cli"\n' };
    const has = (rel: string) => rel === "crates/app/src/main.rs";
    expect(cargoTargets(tomls, has)).toEqual(["app", "tool-cli"]);
  });

  it("fsKeyFor: o caminho do gdb → a chave do editor; fora da pasta não abre", () => {
    expect(fsKeyFor("/proj/src/main.rs", "/proj", "dxtutor/")).toBe("dxtutor/src/main.rs");
    expect(fsKeyFor("/proj/src/main.rs", "/proj/", "dxtutor/")).toBe("dxtutor/src/main.rs");
    expect(fsKeyFor("src/main.rs", "/proj", "dxtutor/")).toBe("dxtutor/src/main.rs");
    expect(fsKeyFor("/rustc/abc/library/core/src/panic.rs", "/proj", "dxtutor/")).toBe(null);
    expect(fsKeyFor("", "/proj", "dxtutor/")).toBe(null);
    expect(relOf("dxtutor/src/main.rs", "dxtutor/")).toBe("src/main.rs");
  });
});

describe("domain/output — a saída do programa chega limpa", () => {
  const ESC = "\u001b";

  it("tira as cores e o título que o programa escreve (o que se via como `[39m[0m`)", () => {
    const c = makeOutputCleaner();
    expect(c.push(`${ESC}[32mok${ESC}[39m${ESC}[0m\n`)).toBe("ok\n");
    expect(c.push(`${ESC}]0;um título\u0007feito\n`)).toBe("feito\n");
    expect(c.push(`${ESC}[?25lsem cursor${ESC}[?25h`)).toBe("sem cursor");
  });

  it("deixa passar o texto do programa, incluindo um panic", () => {
    const c = makeOutputCleaner();
    const panic = "thread 'main' panicked at src/lib.rs:4:5:\nassertion failed\n";
    expect(c.push(`${ESC}[31m${panic}${ESC}[0m`)).toBe(panic);
  });

  it("uma sequência partida entre dois pedaços não deixa lixo (era o bug)", () => {
    const c = makeOutputCleaner();
    // o adaptador corta a meio de `ESC[31m`
    expect(c.push(`a${ESC}[3`)).toBe("a");
    expect(c.push("1mb")).toBe("b");
    // e a meio de um OSC
    expect(c.push(`c${ESC}]0;tí`)).toBe("c");
    expect(c.push("tulo\u0007d")).toBe("d");
  });

  it("um ESC solto no fim não fica preso para sempre", () => {
    const c = makeOutputCleaner();
    expect(c.push(`x${ESC}`)).toBe("x");
    expect(c.push("y".repeat(300))).toBe("y".repeat(300));
  });

  it("outra sessão não herda o que ficou por fechar", () => {
    const c = makeOutputCleaner();
    expect(c.push(`a${ESC}[3`)).toBe("a");
    c.reset();
    expect(c.push("1mb")).toBe("1mb");
  });
});
