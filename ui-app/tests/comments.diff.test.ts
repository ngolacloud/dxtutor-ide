// Fase 8: comentar linhas de um diff para o Co-Dev — o domínio puro, o caso de uso com um `ask` falso, e as duas
// vistas reais (o separador de diferenças do editor e a tabela do painel do turno) pelo rato e pelo teclado.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, store } from "./harness";
import {
  diffCommentContext,
  diffLabel,
  excerpt,
  markOf,
  parseMark,
  whereOf,
  type DiffLine,
  type DiffWords,
} from "../src/features/comments/domain/diff-comment";
import { makeDiffComments } from "../src/features/comments/application/diff-comments";

const WORDS: DiffWords = {
  diffNew: "{path}, lines {range} of the new version ({src})",
  diffOld: "{path}, lines {range} removed from the old version ({src})",
  comment: "Comment",
};
const L = (kind: DiffLine["kind"], old: number | null, neu: number | null, text: string): DiffLine => ({ kind, old, new: neu, text });
const ROWS: DiffLine[] = [
  L("ctx", 1, 1, "fn main() {"),
  L("del", 2, null, "    let x = 1;"),
  L("add", null, 2, "    let x = 2;"),
  L("add", null, 3, "    let y = x * 2;"),
  L("ctx", 3, 4, "    println!(\"{y}\");"),
  L("ctx", 4, 5, "}"),
];

describe("domínio", () => {
  it("lê a marca de uma linha e recusa as que não são de código", () => {
    expect(parseMark("add||12", "x")).toEqual({ kind: "add", old: null, new: 12, text: "x" });
    expect(parseMark("del|7|", "y")).toEqual({ kind: "del", old: 7, new: null, text: "y" });
    expect(parseMark("ctx|3|4", "")).toEqual({ kind: "ctx", old: 3, new: 4, text: "" });
    expect(parseMark(markOf("add", "", 5), "z")?.new).toBe(5);
    for (const bad of [undefined, "", "hunk||", "add|3|", "del||3", "ctx|1|", "add||0", "add||x"]) expect(parseMark(bad, "t")).toBe(null);
  });

  it("onde fica: as linhas novas; só removidas, as de antes", () => {
    expect(whereOf(ROWS.slice(1, 4))).toEqual({ side: "new", range: "2–3" });
    expect(whereOf(ROWS.slice(1, 2))).toEqual({ side: "old", range: "2" });
    expect(diffLabel("src/main.rs", ROWS.slice(2, 4))).toBe("main.rs:+2–3");
    expect(diffLabel("src/main.rs", ROWS.slice(1, 2))).toBe("main.rs:−2");
  });

  it("o excerpto leva até 3 linhas de cada lado, como um diff unificado", () => {
    expect(excerpt(ROWS, 2, 2).split("\n")).toEqual([" fn main() {", "-    let x = 1;", "+    let x = 2;", "+    let y = x * 2;", "     println!(\"{y}\");", " }"]);
  });

  it("o contexto: chip com o rótulo, texto com onde, o diff e o comentário; vazio não dá nada", () => {
    const c = diffCommentContext({ path: "src/main.rs", src: "since cp-1", rows: ROWS, from: 2, to: 3, comment: "  porque *2?  ", words: WORDS })!;
    expect(c.kind).toBe("comment");
    expect(c.path).toBe("src/main.rs");
    expect(c.label).toBe("main.rs:+2–3 · porque *2?");
    expect(c.text).toContain("src/main.rs, lines 2–3 of the new version (since cp-1):\n```diff\n+    let x = 2;\n+    let y = x * 2;\n```");
    expect(c.text).toContain("```diff\n fn main() {\n-    let x = 1;");
    expect(c.text.endsWith("Comment: porque *2?")).toBe(true);
    const old = diffCommentContext({ path: "a.rs", src: "s", rows: ROWS, from: 1, to: 1, comment: "porquê?", words: WORDS })!;
    expect(old.text.startsWith("a.rs, lines 2 removed from the old version (s):")).toBe(true);
    expect(diffCommentContext({ path: "a.rs", src: "s", rows: ROWS, from: 1, to: 1, comment: "   ", words: WORDS })).toBe(null);
    expect(diffCommentContext({ path: "a.rs", src: "s", rows: ROWS, from: 3, to: 9, comment: "x", words: WORDS })).toBe(null);
  });
});

describe("caso de uso", () => {
  const view = { path: "src/main.rs", src: "HEAD", rows: ROWS };
  it("abre, alarga a partir da linha onde abriu (para os dois lados), junta ao chat sem enviar", async () => {
    const ask = { available: () => true, ask: vi.fn(async () => {}) };
    const c = makeDiffComments({ ask, words: () => WORDS });
    expect(c.openAt(view, 3)?.label).toBe("main.rs:+3");
    expect(c.extendTo(5)).toMatchObject({ from: 3, to: 5, label: "main.rs:+3–5" });
    expect(c.extendTo(1)).toMatchObject({ from: 1, to: 3, label: "main.rs:+2–3" });
    expect(await c.add("  ")).toBe(false);
    expect(await c.add("revê")).toBe(true);
    expect(ask.ask).toHaveBeenCalledTimes(1);
    const r = ask.ask.mock.calls[0][0] as { intent: string; send: boolean; context: Array<{ label: string }> };
    expect(r.intent).toBe("chat");
    expect(r.send).toBe(false);
    expect(r.context[0].label).toBe("main.rs:+2–3 · revê");
    expect(c.current()).toBe(null);
  });
  it("sem Co-Dev, ou fora das linhas, não abre", () => {
    const off = makeDiffComments({ ask: { available: () => false, ask: vi.fn() }, words: () => WORDS });
    expect(off.canComment()).toBe(false);
    expect(off.openAt(view, 0)).toBe(null);
    const on = makeDiffComments({ ask: { available: () => true, ask: vi.fn() }, words: () => WORDS });
    expect(on.openAt(view, 6)).toBe(null);
    expect(on.openAt({ ...view, path: "" }, 0)).toBe(null);
    on.openAt(view, 0);
    on.discard();
    expect(on.current()).toBe(null);
  });
});

/* ── nas vistas reais ── */

let w: any;
let ask: ReturnType<typeof vi.fn>;
const move = (el: Element): void => void el.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
const click = (el: Element, shiftKey = false): void =>
  void el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey }));

beforeEach(async () => {
  w = await bootApp();
  const { codevAsk } = await import("../src/app/codev-ask");
  ask = vi.fn(async () => {});
  vi.spyOn(codevAsk, "ask").mockImplementation(ask as never);
  vi.spyOn(codevAsk, "available").mockReturnValue(true);
  await import("../src/features/comments/index");
});
afterEach(() => vi.restoreAllMocks());

describe("separador de diferenças", () => {
  it("o botão segue a linha; clicar abre a caixa por baixo; Shift+clique alarga; Ctrl+Enter junta", async () => {
    const key = store().workspaceStore.root + "src/main.rs";
    (await import("../src/features/diff")).openDiff(key, "a\nb\nc\n", "a\nB\nC\nc\n", "proposta");
    const box = document.querySelector<HTMLElement>(".diff[data-dc-path]")!;
    expect(box.dataset.dcPath).toBe(key);
    const rows = Array.from(box.querySelectorAll<HTMLElement>(".dl[data-dc]"));
    expect(rows.map((r) => r.dataset.dc)).toEqual(["ctx|1|1", "del|2|", "add||2", "add||3", "ctx|3|4", "ctx|4|5"]);
    move(rows[2].querySelector(".dc-code")!);
    const btn = document.querySelector<HTMLButtonElement>("#dc-btn button")!;
    expect(btn.dataset.on).toBe("2");
    click(btn);
    const dc = document.getElementById("dc-box")!;
    expect(dc.closest(".dc-box-row")!.previousElementSibling).toBe(rows[2]);
    expect(dc.querySelector(".cmt-where")!.textContent).toBe("main.rs:+2");
    const input = dc.querySelector<HTMLTextAreaElement>(".cmt-input")!;
    expect(document.activeElement).toBe(input);
    input.value = "porquê maiúsculas?";
    click(rows[3], true); // Shift+clique na linha seguinte alarga
    expect(dc.querySelector(".cmt-where")!.textContent).toBe("main.rs:+2–3");
    expect(dc.closest(".dc-box-row")!.previousElementSibling).toBe(rows[3]);
    expect(input.value).toBe("porquê maiúsculas?");
    expect(rows.filter((r) => r.classList.contains("dc-sel"))).toEqual([rows[2], rows[3]]);
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(ask).toHaveBeenCalledTimes(1);
    const r = ask.mock.calls[0][0];
    expect(r.send).toBe(false);
    expect(r.context[0].path).toBe("src/main.rs"); // relativo à raiz
    expect(r.context[0].text).toContain("+B\n+C");
    expect(r.context[0].text).toContain("(proposta)");
    expect(document.getElementById("dc-box")).toBe(null);
    expect(box.querySelectorAll(".dc-sel")).toHaveLength(0);
  });

  it("Esc fecha sem juntar nada; sem Co-Dev não há botão", async () => {
    (await import("../src/features/diff")).openDiff(store().workspaceStore.root + "x.rs", "a\n", "b\n", "p");
    const row = document.querySelector<HTMLElement>(".dl[data-dc]")!;
    move(row);
    click(document.querySelector("#dc-btn button")!);
    const input = document.querySelector<HTMLTextAreaElement>("#dc-box .cmt-input")!;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(document.getElementById("dc-box")).toBe(null);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("tabela do painel do turno", () => {
  it("lê as linhas marcadas (salta os cabeçalhos dos blocos) e põe a caixa numa linha da tabela", async () => {
    const host = document.createElement("div");
    host.innerHTML = `<table class="td-patch" data-dc-path="src/lib.rs" data-dc-src="since cp-9"><tbody>
<tr class="td-r td-r-hunk"><td class="td-h" colspan="4">@@ -1,2 +1,2 @@</td></tr>
<tr class="td-r td-r-ctx" data-dc="ctx|1|1"><td class="td-ln">1</td><td class="td-ln">1</td><td class="td-mk"></td><td class="td-code">use std::io;</td></tr>
<tr class="td-r td-r-del" data-dc="del|2|"><td class="td-ln">2</td><td class="td-ln"></td><td class="td-mk">−</td><td class="td-code">old()</td></tr>
<tr class="td-r td-r-add" data-dc="add||2"><td class="td-ln"></td><td class="td-ln">2</td><td class="td-mk">+</td><td class="td-code">new()</td></tr>
</tbody></table>`;
    document.body.appendChild(host);
    const rows = Array.from(host.querySelectorAll<HTMLElement>("tr[data-dc]"));
    move(rows[1].querySelector(".td-code")!);
    click(document.querySelector("#dc-btn button")!);
    const holder = document.getElementById("dc-box")!.closest(".dc-box-row") as HTMLTableRowElement;
    expect(holder.tagName).toBe("TR");
    expect(holder.cells[0].colSpan).toBe(4);
    expect(holder.previousElementSibling).toBe(rows[1]);
    expect(document.querySelector("#dc-box .cmt-where")!.textContent).toBe("lib.rs:−2");
    const input = document.querySelector<HTMLTextAreaElement>("#dc-box .cmt-input")!;
    input.value = "porque saiu?";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const add = document.querySelector<HTMLButtonElement>("#dc-box .cmt-add")!;
    expect(add.disabled).toBe(false);
    add.click();
    await new Promise((r) => setTimeout(r, 0));
    const r = ask.mock.calls[0][0];
    expect(r.context[0].text.startsWith("src/lib.rs, lines 2 removed from the old version (since cp-9):\n```diff\n-old()\n```")).toBe(true);
  });
});
