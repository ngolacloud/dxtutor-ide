import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bootApp, store, tabs } from "./harness";

/* ADR-0011, U7p26b: os seis últimos estados que o store também publicava no window por um acessor (o separador activo, os
   ficheiros, a raiz, o fornecedor, o painel lateral e a língua). Cada um com os leitores que liam por fachada. */
let w: any;
beforeEach(async () => { w = await bootApp(); });
afterEach(() => { localStorage.clear(); });
const bridge = (f: string) => import(`../src/features/${f}/infrastructure/legacy-bridge.ts`);

describe("os seis estados com dono fora do window", () => {
  it("nenhum lá está, nem depois de mudarem", () => {
    const { editorStore, layoutStore, agentStore } = store();
    editorStore.currentTabId = "x"; layoutStore.pane = "scm"; layoutStore.locale = "ptAO"; agentStore.provider = "gemini";
    expect(["cur", "FS", "ROOT", "ACTIVE", "PANE", "LOCALE"].filter((n) => w[n] !== undefined)).toEqual([]);
  });

  it("um ficheiro que se abre é o separador actual da revisão, do depurador, do Under the hood e das extensões", async () => {
    const { workspaceStore } = store();
    const key = workspaceStore.root + "src/novo.rs";
    workspaceStore.files[key] = { content: "fn novo() {}\n", orig: null };
    tabs().openPath(key);
    const [review, debug, hood, ext] = await Promise.all(["codereview", "debug", "hood", "ext"].map(bridge));
    expect([review.tabOf(review.currentTabId())?.path, debug.currentTab()?.path, hood.currentFile()?.path, store().editorStore.tabs.find((t) => t.id === ext.cur())?.path]).toEqual([key, key, key, key]);
    expect(debug.content(key)).toBe("fn novo() {}\n");
  });

  it("mudar de vista na barra lateral muda o painel para todos os que o lêem", async () => {
    const [debug, testing, board] = await Promise.all(["debug", "testing", "board"].map(bridge));
    (await import("../src/features/shell")).goPane("search");
    expect([store().layoutStore.pane, debug.pane(), testing.activePane(), board.pane()]).toEqual(["search", "search", "search", "search"]);
  });

  it("a língua do store é a dos textos com chave", async () => {
    const { currentLocale } = await import("../src/app/i18n");
    expect(currentLocale()).toBe("en");
    store().layoutStore.locale = "ptAO";
    expect(currentLocale()).toBe("ptAO");
  });
});
