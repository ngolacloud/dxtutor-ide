import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SHORTCUTS, clashes, shortcutList, type ShortcutDef } from "../src/app/shortcut-table";
import { SHORTCUT_MESSAGES } from "../src/app/shortcut-messages";
import { bootApp, store, tabs } from "./harness";

/* A tabela dos atalhos (`app/shortcut-table.ts`): completa, sem duas acções na mesma tecla, e verdadeira — cada tecla do
   editor e da app é de um só listener. Que cada tecla faz o que o seu comando faz prova-se no `e2e/shortcuts.e2e.ts`. */
type Listener = { fn: EventListener; from: string };
const claims: string[] = [];
let menuKeys: string[] = [];

/** Embrulha cada listener de teclado: quem chama `preventDefault` ficou com a tecla. */
function spyListeners(): void {
  const add = EventTarget.prototype.addEventListener;
  vi.spyOn(EventTarget.prototype, "addEventListener").mockImplementation(function (this: EventTarget, type: string, fn: unknown, o?: unknown) {
    if (type !== "keydown" || typeof fn !== "function") return add.call(this, type, fn as EventListener, o as boolean);
    const from = (new Error().stack ?? "").split("\n").map((l) => /src\/([\w/.-]+\.ts)/.exec(l)?.[1]).find(Boolean) ?? "?";
    const l: Listener = { fn: fn as EventListener, from };
    return add.call(this, type, (e: Event) => {
      const native = Event.prototype.preventDefault;
      e.preventDefault = () => { if (!claims.includes(l.from)) claims.push(l.from); native.call(e); };
      l.fn(e);
    }, o as boolean);
  });
}

const press = (label: string, target: EventTarget): string[] => {
  claims.length = 0;
  for (const part of label.split(" ")) {
    const bits = part.split("+"), key = bits.pop()!, shift = bits.includes("Shift");
    const named: Record<string, [string, string]> = { Space: [" ", "Space"], "`": ["`", "Backquote"] };
    const [k, code] = named[key] ?? [key.length === 1 && !shift ? key.toLowerCase() : key, /^[A-Z]$/.test(key) ? "Key" + key : /^\d$/.test(key) ? "Digit" + key : key];
    claims.length = 0; // de um acorde conta a segunda tecla
    target.dispatchEvent(new KeyboardEvent("keydown", { key: k, code, ctrlKey: bits.includes("Ctrl"), shiftKey: shift, altKey: bits.includes("Alt"), bubbles: true, cancelable: true }));
  }
  return [...claims];
};

beforeAll(async () => {
  spyListeners();
  await bootApp();
  document.body.insertAdjacentHTML("beforeend", '<span id="st-chord"></span>'); // o boot6 cria-o; o harness não o corre
  document.execCommand = () => true; // o jsdom não o tem
  await import("../src/features/layout/index");
  const none = async (): Promise<null> => null, on = (): boolean => true;
  const { bindEditorHooks } = await import("../src/features/lsp/ui/editor-hooks");
  const { bindCompletionHooks } = await import("../src/features/lsp/ui/completion-hooks");
  const { bindSignatureHooks } = await import("../src/features/lsp/ui/signature-hooks");
  const { bindSymbolHooks } = await import("../src/features/lsp/ui/symbol-hooks");
  const { bindWorkspaceSymbolHooks } = await import("../src/features/lsp/ui/workspace-symbol-hooks");
  const { bindTypeHierarchyHooks } = await import("../src/features/lsp/ui/type-hierarchy-hooks");
  const say = (): void => undefined;
  bindEditorHooks({ hoverAt: async () => [], definitionAt: async () => undefined, referencesAt: none, prepareRenameAt: none, renameAt: none, openReference: say, codeActionsAt: none, applyCodeAction: async () => undefined, enabled: on });
  bindCompletionHooks({ completionAt: none, enabled: on, wordsAt: () => null } as never);
  bindSignatureHooks({ signatureHelpAt: none, enabled: on });
  bindSymbolHooks({ currentFileKey: () => null, symbolsFor: none, open: say, notify: say, enabled: on });
  bindWorkspaceSymbolHooks({ workspaceSymbolsFor: none, openWorkspaceSymbol: async () => undefined, enabled: on });
  bindTypeHierarchyHooks({ typeHierarchyAt: none, typeHierarchyChildren: async () => [], openType: say, notify: say, enabled: on });
  type Item = { k?: string; sub?: Item[] };
  const keys = (items: Item[]): string[] => items.flatMap((i) => [i.k ?? "", ...keys(i.sub ?? [])]);
  (await import("../src/app/commands")).buildMenus();
  menuKeys = store().MENUS.flatMap((m) => keys(m.items as Item[])).filter(Boolean);
}, 30_000);
afterEach(() => { claims.length = 0; });

describe("a tabela dos atalhos", () => {
  const known = new Set(SHORTCUTS.flatMap((s) => s.keys));

  it("nenhuma tecla é de duas acções no mesmo sítio, e o teste vê uma que o fosse", () => {
    expect(clashes()).toEqual([]);
    const twice: ShortcutDef[] = [SHORTCUTS[0], { id: "find" as never, keys: ["Ctrl+P"], topic: "go", where: "editor" }];
    expect(clashes(twice)).toHaveLength(1);
    expect(new Set(SHORTCUTS.map((s) => s.id)).size).toBe(SHORTCUTS.length);
  });

  it("cada tecla anunciada pela paleta, por um menu ou pelo código das features está na tabela", () => {
    const src = ["app/commands.ts", "app/boot-steps.ts", "features/lsp/index.ts", "features/layout/index.ts", "features/tabs.ts", "features/visualizer.ts", "features/jump/index.ts", "features/runner/index.ts", "platform/desktop/workspace.ts"]
      .map((f) => readFileSync(resolve(__dirname, "../src", f), "utf-8")).join("\n");
    const written = [...src.matchAll(/['"]((?:(?:Ctrl|Shift|Alt)\+)+[^'"\s]+(?: [A-Z])?|F\d{1,2})['"]/g)].map((m) => m[1]);
    const announced = [...new Set([...store().CMD.map((c) => c[1]).filter(Boolean), ...menuKeys, ...written])];
    expect(announced.length).toBeGreaterThan(35);
    expect(announced.filter((k) => !known.has(k))).toEqual([]);
  });

  it("a lista das Definições traz a tabela inteira na app, e a página do site também, nas duas línguas", () => {
    const list = shortcutList(store().CMD, true, (id) => SHORTCUT_MESSAGES.en[id]);
    expect(list.slice(0, SHORTCUTS.length).map((s) => s.id)).toEqual(SHORTCUTS.map((s) => s.id));
    expect(shortcutList([["Ext: X", "Ctrl+Alt+X", () => undefined]], false, String).at(-1)).toEqual({ id: "Ext: X", label: "Ext: X", key: "Ctrl+Alt+X" });
    expect(shortcutList([], false, String).some((s) => s.id === "openFolder")).toBe(false);
    for (const [file, texts] of [["reference/shortcuts.md", SHORTCUT_MESSAGES.en], ["pt/reference/shortcuts.md", SHORTCUT_MESSAGES.ptAO]] as const) {
      const rows = readFileSync(resolve(__dirname, "../../docs/site", file), "utf-8").split("\n").filter((l) => l.includes("<kbd>") && l.startsWith("|"));
      const kbd = (k: string): string => k.split(" ").flatMap((c) => c.split("+")).map((x) => `<kbd>${x === "`" ? "&#96;" : x}</kbd>`).join(" ");
      const want = SHORTCUTS.map((s) => `| ${texts[s.id]} | ${s.keys.map(kbd).join(file.startsWith("pt") ? " ou " : " or ")} |`);
      expect([...rows].sort(), file).toEqual([...want].sort());
    }
  });
});

describe("os listeners do teclado", () => {
  it("cada tecla da app e do editor tem um dono, e só um", async () => {
    const file = Object.keys(store().workspaceStore.files).find((p) => p.endsWith(".rs"))!;
    const twice: string[] = [], orphans: string[] = [];
    /* os donos destas só existem com o Tauri (e o Ctrl+A é do campo): aqui ninguém pode ficar com elas. O Ctrl+Alt+P do
       PairCode abria também a paleta */
    const native = new Set(["openFolder", "zoomIn", "zoomOut", "zoomReset", "newTerminal", "splitTerminal", "selectAll", "pairCode"]);
    for (const s of SHORTCUTS.filter((x) => ["app", "editor", "text"].includes(x.where))) {
      for (const key of s.keys) {
        tabs().openPath(file);
        const ta = document.querySelector<HTMLTextAreaElement>("#ed-ta")!;
        const spots: EventTarget[] = s.where === "app" ? (s.except === "editor" ? [document.body] : [document.body, ta]) : [ta];
        const owners = spots.map((t) => press(key, t));
        if (native.has(s.id)) { owners.filter((o) => o.length).forEach((o) => twice.push(`${key} (${s.id}): ${o.join(" + ")}`)); continue; }
        owners.filter((o) => o.length > 1).forEach((o) => twice.push(`${key} (${s.id}): ${o.join(" + ")}`));
        if (owners.every((o) => !o.length)) orphans.push(`${key} (${s.id})`);
        document.querySelector<HTMLElement>("#pal.show")?.classList.remove("show");
      }
    }
    expect(twice).toEqual([]);
    expect(orphans).toEqual([]);
  });

  it("Ctrl+W fecha o separador; sem nenhum, a janela — mas não com a tecla presa", async () => {
    const { services } = await import("../src/app/services");
    const close = vi.fn(async () => undefined);
    services.frame = { close };
    const all = store().editorStore;
    all.tabs.slice().forEach((t) => services.tabs!.closeTab(t.id));
    const [a, b] = Object.keys(store().workspaceStore.files).filter((p) => p.endsWith(".rs"));
    tabs().openPath(a); tabs().openPath(b);
    const [first, second] = all.tabs.map((t) => t.id);
    press("Ctrl+Tab", document.body); expect(all.currentTabId).toBe(first);
    press("Ctrl+Shift+Tab", document.body); expect(all.currentTabId).toBe(second);
    press("Ctrl+W", document.body); expect(all.tabs.map((t) => t.id)).toEqual([first]);
    press("Ctrl+W", document.body); expect(all.tabs).toEqual([]);
    expect(close).not.toHaveBeenCalled();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "w", ctrlKey: true, repeat: true, bubbles: true, cancelable: true }));
    expect(close).not.toHaveBeenCalled();
    press("Ctrl+W", document.body); expect(close).toHaveBeenCalledTimes(1);
    delete services.frame;
  });
});
