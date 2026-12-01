// P4 (2026-12-01): o editor só leva ao DOM as linhas que mudaram. Depois de cada edição, a margem e o realce têm de
// ficar iguais aos de uma pintura de raiz (o separador desenhado outra vez), e as linhas que não mudaram são os
// mesmos elementos de antes (não foram recriadas).
import { beforeEach, describe, expect, it } from "vitest";
import { bootApp } from "./harness";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let w: any;
const KEY = () => w.ROOT + "crates/lexer/src/lib.rs";
const ta = () => document.getElementById("ed-ta") as HTMLTextAreaElement;
const gut = () => document.getElementById("ed-gut")!;
const hl = () => document.getElementById("ed-hl")!;

/** escreve como o utilizador: o texto novo na textarea e o evento `input` */
function type(next: string): void {
  ta().value = next;
  ta().dispatchEvent(new Event("input", { bubbles: true }));
}

/** o que uma pintura de raiz desenharia agora: o separador desenhado outra vez (elementos novos) */
function fromScratch(): { gut: string; hl: string } {
  const before = { gut: gut().innerHTML, hl: hl().innerHTML };
  w.show(w.cur);
  const after = { gut: gut().innerHTML, hl: hl().innerHTML };
  expect(before).toEqual(after);
  return after;
}

beforeEach(async () => {
  w = await bootApp();
  w.LS.set("bps6", []); // the breakpoints are kept in LS, which outlives a test in this jsdom
  w.openPath(KEY());
});

describe("o editor pinta só as linhas que mudaram", () => {
  it("mudar uma letra troca só essa linha; as outras são os mesmos elementos", () => {
    const lines = ta().value.split("\n");
    expect(lines.length).toBeGreaterThan(5);
    const first = hl().children[0], last = hl().children[lines.length - 1], g0 = gut().children[0];
    lines[2] = lines[2] + " // x";
    type(lines.join("\n"));
    expect(hl().children[0]).toBe(first);
    expect(hl().children[lines.length - 1]).toBe(last);
    expect(gut().children[0]).toBe(g0);
    expect(hl().children[2].textContent).toContain("// x");
    fromScratch();
  });

  it("acrescentar, apagar e colar muitas linhas dá o mesmo que pintar de raiz", () => {
    const base = ta().value.split("\n");
    type([...base.slice(0, 3), "let novo = 1;", ...base.slice(3)].join("\n"));
    expect(gut().children).toHaveLength(base.length + 1);
    fromScratch();
    type([...base.slice(0, 1), ...base.slice(4)].join("\n"));
    expect(gut().children).toHaveLength(base.length - 3);
    fromScratch();
    type([...base, ...Array.from({ length: 200 }, (_, i) => `fn f${i}() {}`)].join("\n"));
    expect(hl().children).toHaveLength(base.length + 200);
    fromScratch();
    type("");
    expect(hl().children).toHaveLength(1);
    fromScratch();
  });

  it("as marcas por cima das linhas (breakpoints) seguem o estado depois de uma edição", async () => {
    const { toggleBp } = await import("../src/features/debug");
    toggleBp(KEY(), 2);
    w.paintEd(KEY());
    expect(gut().children[1].classList.contains("bp")).toBe(true);
    const lines = ta().value.split("\n");
    type([...lines.slice(0, 5), "// nova", ...lines.slice(5)].join("\n"));
    w.paintEd(KEY());
    expect([...gut().querySelectorAll(".bp")].map((e) => e.textContent)).toEqual(["2"]);
    toggleBp(KEY(), 2);
    w.paintEd(KEY());
    expect(gut().querySelectorAll(".bp")).toHaveLength(0);
    expect(gut().children[1].hasAttribute("class")).toBe(false);
    fromScratch();
  });
});
