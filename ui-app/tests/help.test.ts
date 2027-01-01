import { beforeEach, describe, expect, it, vi } from "vitest";
import { allTips, fromNotes, onlineUrl, searchHelp, tipOfDay } from "../src/features/help/domain/help";
import { NOTES } from "../src/app/notes/registry";
import { NOTES_EN } from "../src/app/notes/registry.en";
import { bootApp, store } from "./harness";

const pt = fromNotes(NOTES), en = fromNotes(NOTES_EN);

describe("a ajuda: o domínio", () => {
  it("os dois registos têm as mesmas features e as mesmas acções, pela mesma ordem", () => {
    const shape = (fs: typeof pt): string[] => fs.flatMap((f) => [f.id, ...f.actions.map((a) => `${f.id}#${a.key}`)]);
    expect(shape(en)).toEqual(shape(pt));
  });
  it("procura sem acentos nem maiúsculas, com todas as palavras, e o título primeiro", () => {
    const f = fromNotes([{ id: "x", title: "Painel", summary: "", actions: [
      { key: "a", title: "Outra coisa", where: ["menu"], what: "Muda as definições", howTo: [] },
      { key: "b", title: "Definições da app", where: ["menu"], what: "Abre", howTo: [] },
    ] }]);
    expect(searchHelp(f, "DEFINICOES").map((h) => h.action.key)).toEqual(["b", "a"]);
    expect(searchHelp(f, "definicoes abre").map((h) => h.action.key)).toEqual(["b"]);
    expect(searchHelp(f, "definicoes inexistente")).toEqual([]);
    expect(searchHelp(f, "  ")).toEqual([]);
  });
  it("as dicas são as das notas, e a do dia é a mesma o dia inteiro", () => {
    const tips = allTips(en), day = 86_400_000;
    expect(tips.length).toBe(NOTES_EN.flatMap((f) => f.actions.flatMap((a) => a.tips ?? [])).length);
    expect(tipOfDay(tips, 20 * day)).toBe(tipOfDay(tips, 20 * day + day - 1));
    expect(tipOfDay(tips, 21 * day)).not.toBe(tipOfDay(tips, 20 * day));
    expect(tipOfDay(tips, 20 * day, 1)).toBe(tipOfDay(tips, 21 * day));
    expect(tipOfDay([], 0)).toBeNull();
  });
  it("os endereços: inglês na raiz, português em /pt/", () => {
    expect(onlineUrl("en")).toBe("https://ngolacloud.github.io/dxtutor-ide/");
    expect(onlineUrl("ptAO", "runner")).toBe("https://ngolacloud.github.io/dxtutor-ide/pt/reference/actions/runner");
  });
});

describe("a ajuda: o separador", () => {
  beforeEach(async () => { await bootApp(); });
  const run = (label: string): void => { store().CMD.find((c) => c[0] === label)![2](); };
  const $ = <T extends HTMLElement>(s: string): T => document.querySelector<T>(s)!;

  it("«Search the documentation…» abre com o cursor na pesquisa; escrever mostra resultados, Enter abre o primeiro", async () => {
    run("Help: Search the documentation…");
    expect(document.activeElement?.id).toBe("hp-q");
    await vi.waitFor(() => expect($(".hp-tip")).not.toBeNull());
    const q = $<HTMLInputElement>("#hp-q");
    expect(document.activeElement).toBe(q); // as notas chegaram e o cursor ficou
    q.value = "breakpoint"; q.dispatchEvent(new Event("input", { bubbles: true }));
    expect(document.querySelectorAll(".hp-hit").length).toBeGreaterThan(1);
    expect($("#hp-q")).toBe(q); // a caixa não se redesenha a cada letra
    q.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect($(".hp-act[open] .hp-body ol")).not.toBeNull();
    expect(document.querySelectorAll(".hp-nav.on")).toHaveLength(1);
    expect($("#hp-main").innerHTML).not.toMatch(/ style=| on[a-z]+=/);
  });
  it("sem resultados di-lo, com o que se escreveu escapado", async () => {
    run("Help: Search the documentation…");
    await vi.waitFor(() => expect($(".hp-tip")).not.toBeNull());
    const q = $<HTMLInputElement>("#hp-q");
    q.value = "<b>zzz</b>"; q.dispatchEvent(new Event("input", { bubbles: true }));
    expect($("#hp-main").textContent).toContain("<b>zzz</b>");
    expect($("#hp-main b")).toBeNull();
  });
  it("«Tips» lista as dicas, e a documentação abre fora na página certa", async () => {
    run("Help: Tips");
    await vi.waitFor(() => expect(document.querySelectorAll(".hp-tips li").length).toBe(allTips(en).length));
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    $('.hp-nav[data-on="runner"]').click();
    $('[data-action="help:online"]').click();
    expect(open).toHaveBeenCalledWith("https://ngolacloud.github.io/dxtutor-ide/reference/actions/runner", "_blank", "noopener");
    open.mockRestore();
  });
  it("em português lê as notas portuguesas", async () => {
    store().layoutStore.locale = "ptAO";
    run("Help: Tips");
    await vi.waitFor(() => expect($(".hp-main h2").textContent).toBe("Dicas"));
    expect($('.hp-nav[data-on="titlebar"]').textContent).toBe(NOTES.find((f) => f.id === "titlebar")!.title);
    store().layoutStore.locale = "en";
  });
  it("o menu Help tem as entradas, e «Check for updates» só quando a app o sabe fazer", async () => {
    const { buildMenus } = await import("../src/app/commands");
    const { services } = await import("../src/app/services");
    buildMenus();
    const labels = (): string[] => store().MENUS.find((m) => m.t === "Help")!.items!.filter((i) => i.l).map((i) => i.l!);
    expect(labels()).toEqual(["Welcome", "Walkthroughs", "Search the documentation…", "Tips", "Keyboard shortcuts", "Online documentation", "About"]);
    services.update = { check: () => undefined };
    expect(labels()).toContain("Check for updates");
    delete services.update;
  });
});
