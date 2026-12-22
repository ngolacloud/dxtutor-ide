// feature `lsp` — quem usa cada função (ADR-0018 G2): onde fica cada nota, quando se pede a conta, o clique e a lista.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { placeUsages, usesOf, type FnUsage } from "../src/features/lsp/domain/usages";
import { makeUsages, type UsagesDeps } from "../src/features/lsp/application/usages";
import { LSP_USAGES_MESSAGES } from "../src/features/lsp/application/usages-messages";
import { bindUsagesHooks } from "../src/features/lsp/ui/usages-hooks";
import { translator } from "../src/app/i18n";
import { bootApp, tabs, workspaceApi } from "./harness";

const u = (name: string, line: number, uses = 1, definitions = 1): FnUsage => ({ name, kind: "function", line, uses, definitions });
const lines = (p: { line: number; usage: FnUsage }[]): string[] => p.map((x) => `${x.usage.name}:${x.line}`);

describe("onde fica cada conta", () => {
  it("segue a função quando o texto muda, e distingue duas com o mesmo nome", () => {
    const got = [u("a", 1), u("new", 3), u("new", 6)];
    const text = ["// nova linha", "pub async fn a() {}", "impl A {", "  pub(crate) fn new() {}", "}", "impl B {", "  fn new<T>() {}", "}"];
    expect(lines(placeUsages(got, text))).toEqual(["a:2", "new:4", "new:7"]);
  });
  it("uma função apagada perde a nota; com uma a mais, só fica a que continua na linha dela", () => {
    expect(placeUsages([u("a", 1)], ["let fna = 1;"])).toEqual([]);
    expect(lines(placeUsages([u("a", 2)], ["// fn a() num exemplo", "fn a() {}"]))).toEqual(["a:2"]);
  });
  it("os usos são as ocorrências que não definem o nome", () => {
    const at = (file: string, line: number) => ({ file, line, col: 4 });
    expect(usesOf({ definitions: [at("a.rs", 1)], references: [at("a.rs", 1), at("a.rs", 9), at("b.rs", 1)] })).toEqual([at("a.rs", 9), at("b.rs", 1)]);
  });
});

describe("o pedido", () => {
  const setup = (over: Partial<UsagesDeps> = {}) => {
    const state = { key: "p/a.rs" as string | null, text: "fn a() {}\nfn b() {}", root: "/disk" as string | null, on: true };
    const timers: (() => void)[] = [], said: string[] = [];
    const usages = vi.fn(async (): Promise<FnUsage[]> => [u("a", 1, 3), u("b", 2, 0)]);
    const redraw = vi.fn();
    const s = makeUsages({
      port: { usages, relations: async () => ({ definitions: [{ file: "a.rs", line: 1, col: 4 }], references: [{ file: "a.rs", line: 1, col: 4 }, { file: "a.rs", line: 2, col: 4 }] }) },
      workspace: { diskRoot: () => state.root, virtualPrefix: () => "p/", fileKeyOfTab: () => null, currentFileKey: () => state.key, text: () => state.text },
      redraw, notify: (m) => said.push(m), copy: translator(LSP_USAGES_MESSAGES),
      later: (_ms, f) => { timers.push(f); return () => void timers.splice(timers.indexOf(f), 1); },
      pref: { get: () => state.on, set: (v) => { state.on = v; } },
      ...over,
    });
    return { s, state, timers, said, usages, redraw, notes: () => s.notes("p/a.rs", state.text.split("\n")).map((n) => `${n.line} ${n.text}`) };
  };

  it("várias teclas dão um só pedido, com o texto do ecrã e o caminho do disco", async () => {
    const x = setup();
    x.s.schedule(); x.s.schedule(); x.s.schedule();
    expect(x.timers).toHaveLength(1);
    x.timers[0]();
    await vi.waitFor(() => expect(x.redraw).toHaveBeenCalledTimes(1));
    expect(x.usages.mock.calls).toEqual([["/disk", "/disk/a.rs", x.state.text]]);
    expect(x.notes()).toEqual(["1 3 uses", "2 no uses found"]);
    expect(x.s.functionAt(2)).toBe("b");
    expect(x.s.functionAt(3)).toBeNull();
  });
  it("com o nome repetido diz que a conta é do nome", async () => {
    const x = setup();
    x.usages.mockResolvedValue([u("a", 1, 12, 3)]);
    await x.s.refresh();
    expect(x.notes()).toEqual(["1 12 uses of this name · 3 definitions"]);
  });
  it("não pede nada fora de Rust, sem pasta ou desligado; e um erro não avisa", async () => {
    const x = setup();
    for (const patch of [{ key: "p/a.py" }, { key: null }, { root: null }, { on: false }]) {
      Object.assign(x.state, { key: "p/a.rs", root: "/disk", on: true }, patch);
      await x.s.refresh();
    }
    expect(x.usages).not.toHaveBeenCalled();
    Object.assign(x.state, { key: "p/a.rs", root: "/disk", on: true });
    x.usages.mockRejectedValue(new Error("x"));
    await x.s.refresh();
    expect(x.said).toEqual([]);
  });
  it("uma resposta que não é uma lista não fica guardada: o editor lê as notas em cada pintura", async () => {
    const x = setup();
    x.usages.mockResolvedValue(null as unknown as FnUsage[]);
    await x.s.refresh();
    expect(x.notes()).toEqual([]);
    expect(x.redraw).not.toHaveBeenCalled();
  });
  it("a resposta de um pedido antigo não substitui a do novo", async () => {
    const x = setup(), waiting: ((v: FnUsage[]) => void)[] = [];
    x.usages.mockImplementation(() => new Promise((r) => { waiting.push(r); }));
    const first = x.s.refresh(), second = x.s.refresh();
    waiting[1]([u("a", 1, 2)]);
    waiting[0]([u("a", 1, 99)]);
    await Promise.all([first, second]);
    expect(x.notes()).toEqual(["1 2 uses"]);
  });
  it("desligar tira as notas; outra pasta não herda as da anterior", async () => {
    const x = setup();
    await x.s.refresh();
    x.s.toggle();
    expect(x.notes()).toEqual([]);
    x.s.toggle();
    await vi.waitFor(() => expect(x.notes()).toHaveLength(2));
    x.state.root = "/other";
    expect(x.notes()).toEqual([]);
  });
  it("a lista traz os usos com a linha de cada um", async () => {
    expect(await setup().s.list("a")).toEqual([{ key: "p/a.rs", label: "a.rs", line: 2, character: 3, preview: "fn b() {}" }]);
  });
});

describe("no editor", () => {
  const W = window as unknown as { ROOT: string };
  beforeEach(async () => { await bootApp(); });
  afterEach(() => { document.getElementById("lsp-refs")?.remove(); });

  it("a nota fica na linha da função, sai e volta com a pintura, e o clique na textarea abre a lista", async () => {
    const { lineLens } = await import("../src/app/line-lens"); // o módulo da app que o bootApp acabou de carregar
    const key = `${W.ROOT}src/x.rs`;
    lineLens.set((p, ls) => (p === key ? placeUsages([u("a", 1, 2)], ls).map((x) => ({ line: x.line, text: "2 uses", id: x.usage.name })) : []));
    workspaceApi().writeFile(key, "fn a() {}\nfn b() {}\n");
    tabs().openPath(key);
    const notes = (): string[] => [...document.querySelectorAll("#ed-hl .us-inline")].map((n) => `${[...n.parentElement!.parentElement!.children].indexOf(n.parentElement!) + 1} ${n.textContent}`);
    expect(notes()).toEqual(["1 2 uses"]);
    const ta = document.getElementById("ed-ta") as HTMLTextAreaElement;
    ta.value = "\nfn a() {}\nfn b() {}\n";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    expect(notes()).toEqual(["2 2 uses"]);
    lineLens.redraw();
    expect(notes()).toEqual(["2 2 uses"]);

    const opened: string[] = [], refs = [{ key, label: "src/x.rs", line: 2, character: 3, preview: "fn b() {}" }];
    let under: Element[] = [];
    const palette = bindUsagesHooks({
      list: async (s) => { opened.push(s); return refs; }, functionAt: (l) => (l === 2 ? "a" : null),
      open: (r) => opened.push(`open ${r.line}`), noFunction: () => opened.push("none"), at: () => under,
    });
    ta.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(opened).toEqual([]); // um clique no texto continua a ser só um clique
    under = [ta, document.querySelector("#ed-hl .us-inline")!];
    ta.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => expect(document.querySelector("#lsp-refs .lsp-ref")).not.toBeNull());
    document.querySelector<HTMLElement>("#lsp-refs .lsp-ref")!.click();
    expect(opened).toEqual(["a", "open 2"]);
    ta.setSelectionRange(0, 0);
    palette();
    expect(opened.at(-1)).toBe("none");
    ta.setSelectionRange(3, 3);
    palette();
    expect(opened.at(-1)).toBe("a");
  });
});
