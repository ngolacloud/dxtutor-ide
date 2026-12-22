// P4 (2026-12-01): o editor só leva ao DOM as linhas que mudaram. Depois de cada edição, a margem e o realce têm de
// ficar iguais aos de uma pintura de raiz (o separador desenhado outra vez), e as linhas que não mudaram são os
// mesmos elementos de antes (não foram recriadas).
import { beforeEach, describe, expect, it } from "vitest";
import { bootApp, tabs, store } from "./harness";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let w: any;
let ED: NonNullable<typeof import("../src/app/services").services.editor>; // o editor da cadeia do bootApp (U7p14)
const KEY = () => store().workspaceStore.root + "crates/lexer/src/lib.rs";
const ta = () => document.getElementById("ed-ta") as HTMLTextAreaElement;
const gut = () => document.getElementById("ed-gut")!;
const hl = () => document.getElementById("ed-hl")!;

/** escreve como o utilizador: o texto novo na textarea e o evento `input` */
function type(next: string): void {
  ta().value = next;
  ta().dispatchEvent(new Event("input", { bubbles: true }));
}

/** o que uma pintura de raiz desenharia agora: o separador desenhado outra vez (elementos novos). O `show` põe o
 *  scroll a 0; quem o volta a pôr (`back`) dispara o scroll, que só acrescenta linhas: por isso pinta-se outra vez ali. */
function fromScratch(back?: () => void): { gut: string; hl: string } {
  const before = { gut: gut().innerHTML, hl: hl().innerHTML };
  tabs().show(store().editorStore.currentTabId);
  if (back) {
    back();
    ED.paintEd(ta().dataset.path!);
  }
  const after = { gut: gut().innerHTML, hl: hl().innerHTML };
  expect(before).toEqual(after);
  return after;
}

beforeEach(async () => {
  w = await bootApp();
  ED = (await import("../src/app/services")).services.editor!;
  store().LS.set("bps6", []); // the breakpoints are kept in LS, which outlives a test in this jsdom
  tabs().openPath(KEY());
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
    ED.paintEd(KEY());
    expect(gut().children[1].classList.contains("bp")).toBe(true);
    const lines = ta().value.split("\n");
    type([...lines.slice(0, 5), "// nova", ...lines.slice(5)].join("\n"));
    ED.paintEd(KEY());
    expect([...gut().querySelectorAll(".bp")].map((e) => e.textContent)).toEqual(["2"]);
    toggleBp(KEY(), 2);
    ED.paintEd(KEY());
    expect(gut().querySelectorAll(".bp")).toHaveLength(0);
    expect(gut().children[1].hasAttribute("class")).toBe(false);
    fromScratch();
  });
});

// P4b: num ficheiro grande só as linhas à vista (e uma margem de 80) levam o realce; as outras ficam vazias, com as
// mesmas classes, e cada linha continua a ser o filho de índice n. O scroll só acrescenta conteúdo. O jsdom não tem layout: a altura e o scroll do
// #ebody são postos à mão.
describe("num ficheiro grande, só as linhas à vista levam o realce", () => {
  const BIG = () => store().workspaceStore.root + "big.rs";
  let top = 0;
  const scrollTo = (y: number) => { top = y; document.getElementById("ebody")!.dispatchEvent(new Event("scroll")); };
  const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
  const filled = () => [...hl().children].map((r, i) => (r.textContent ? i : -1)).filter((i) => i >= 0);

  beforeEach(() => {
    const lines = Array.from({ length: 1000 }, (_, i) => `let v${i} = ${i};`);
    lines[900] = "// " + "x".repeat(300); // a mais larga
    store().workspaceStore.files[BIG()] = { content: lines.join("\n"), orig: lines.join("\n") };
    const sc = document.getElementById("ebody")!;
    top = 0;
    Object.defineProperty(sc, "clientHeight", { configurable: true, get: () => 440 }); // 20 linhas
    Object.defineProperty(sc, "scrollTop", { configurable: true, get: () => top, set: (v: number) => { top = v; } });
    tabs().openPath(BIG());
  });

  it("abre com as primeiras 20 + 80 linhas e a mais larga; as outras existem, vazias", () => {
    expect(hl().children).toHaveLength(1000);
    expect(gut().children).toHaveLength(1000);
    expect(filled()).toEqual([...Array.from({ length: 100 }, (_, i) => i), 900]);
    expect(hl().children[500].outerHTML).toBe('<div class="l"></div>');
    expect(gut().children[0].textContent).toBe("1");
    expect(gut().children[500].textContent).toBe("");
  });

  it("o scroll acrescenta as linhas que entram; as que já estavam ficam (os mesmos elementos)", () => {
    const keep = hl().children[950], first = hl().children[0];
    scrollTo(500 * 22);
    expect(filled()).toEqual([...range(0, 100), ...range(470, 550), 900]);
    expect(hl().children[500].textContent).toBe("let v500 = 500;");
    expect(hl().children[0]).toBe(first);
    expect(hl().children[950]).toBe(keep);
    expect(gut().children[500].textContent).toBe("501");
    // um scroll pequeno, dentro da margem, não mexe em nada
    const row = hl().children[505];
    scrollTo(510 * 22);
    expect(hl().children[505]).toBe(row);
    // cada linha que o scroll desenhou é a de uma pintura completa (sem altura: tudo desenhado)
    const now = { gut: [...gut().children].map((e) => e.outerHTML), hl: [...hl().children].map((e) => e.outerHTML) };
    const sc = document.getElementById("ebody")!;
    Object.defineProperty(sc, "clientHeight", { configurable: true, get: () => 0 });
    ED.paintEd(BIG());
    const full = { gut: [...gut().children].map((e) => e.outerHTML), hl: [...hl().children].map((e) => e.outerHTML) };
    for (const i of [...range(0, 100), ...range(470, 550), 900]) {
      expect(now.hl[i]).toBe(full.hl[i]);
      expect(now.gut[i]).toBe(full.gut[i]);
    }
  });

  it("um breakpoint numa linha fora da vista marca a linha vazia, e segue-a quando aparece", async () => {
    const { toggleBp } = await import("../src/features/debug");
    toggleBp(BIG(), 700);
    ED.paintEd(BIG());
    expect(gut().children[699].classList.contains("bp")).toBe(true);
    expect(gut().children[699].textContent).toBe("");
    scrollTo(690 * 22);
    expect(gut().children[699].textContent).toBe("700");
    expect([...gut().querySelectorAll(".bp")].map((e) => [...gut().children].indexOf(e))).toEqual([699]);
    toggleBp(BIG(), 700);
    ED.paintEd(BIG());
  });

  it("escrever numa linha à vista troca só essa linha", () => {
    scrollTo(300 * 22);
    const lines = ta().value.split("\n"), before = hl().children[299], top0 = hl().children[0];
    lines[310] += " // editado";
    type(lines.join("\n"));
    expect(hl().children[310].textContent).toContain("// editado");
    expect(hl().children[299]).toBe(before);
    // as linhas que o scroll deixou desenhadas continuam (esvaziá-las a cada tecla custava tanto como desenhá-las)
    expect(hl().children[0]).toBe(top0);
    expect(top0.textContent).toBe("let v0 = 0;");
    fromScratch(() => scrollTo(300 * 22));
  });

  it("uma linha nova: as desenhadas depois dela seguem-na, e cada uma é a de uma pintura completa", () => {
    scrollTo(300 * 22);
    const lines = ta().value.split("\n");
    lines.splice(310, 0, "let nova = 1;");
    type(lines.join("\n"));
    const has = filled();
    expect(has).toEqual([...range(0, 100), ...range(220, 400), 901]);
    const now = [...hl().children].map((e) => e.outerHTML);
    const sc = document.getElementById("ebody")!;
    Object.defineProperty(sc, "clientHeight", { configurable: true, get: () => 0 });
    ED.paintEd(BIG());
    const full = [...hl().children].map((e) => e.outerHTML);
    for (const i of has) expect(now[i]).toBe(full[i]);
  });
});
