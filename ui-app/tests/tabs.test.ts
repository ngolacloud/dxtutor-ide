// U4b (ADR-0004): separadores do editor em features/tabs.ts, com a lista TB com dono.
import { beforeEach, expect, it, vi } from "vitest";
import { bootApp, tabs as tabsApi, store } from "./harness";

let w: Window & Record<string, any>;
let STORE: any, ES: any, ES_A: any; // eslint-disable-line @typescript-eslint/no-explicit-any — os stores da cadeia do bootApp (U7i)
let TM: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo da cadeia do bootApp (U7e)
const $ = (s: string) => document.querySelector(s) as HTMLElement;
const titles = () => Array.from(document.querySelectorAll("#tabs .tab .nm")).map((e) => e.textContent);

beforeEach(async () => {
  w = (await bootApp()) as Window & Record<string, any>;
  TM = await import("../src/features/tabs");
  STORE = await import("../src/app/store");
  ES = STORE.editorStore;
  ES_A = STORE.agentStore;
  ES.tabs = []; // começa sem separadores (o boot não corre no harness)
  tabsApi().show(null);
});

it("a lista de separadores tem dono: o editorStore.tabs, já sem o TB no window (U7i)", async () => {
  const { editorStore } = await import("../src/app/store/editor");
  expect("TB" in w).toBe(false);
  editorStore.tabs = [{ id: "x", title: "x", kind: "welcome" }]; // reatribuição como no arranque
  expect(editorStore.tabs[0].id).toBe("x");
});

it("a linha do caminho só existe para ficheiros e diffs: noutro separador sai e o conteúdo sobe", () => {
  const p = Object.keys(store().workspaceStore.files).find((k: string) => k.endsWith("/lib.rs"))!;
  const mid = $(".mid"), api = tabsApi();
  api.openTab({ id: "@w", title: "Welcome", kind: "welcome" });
  expect(mid.classList.contains("no-crumbs")).toBe(true);
  expect($("#breadcrumbs").textContent).toBe("");
  api.openPath(p);
  expect(mid.classList.contains("no-crumbs")).toBe(false);
  expect(document.querySelector("#breadcrumbs .crumb.cur")?.textContent).toBe("lib.rs");
});

it("openPath abre e activa; o ecrã vazio volta quando se fecha o último", () => {
  const p = Object.keys(store().workspaceStore.files).find((k: string) => k.endsWith("/lib.rs"))!;
  tabsApi().openPath(p);
  expect(store().editorStore.currentTabId).toBe(p);
  expect(titles()).toEqual(["lib.rs"]);
  expect($("#tabs .tab.active .nm").textContent).toBe("lib.rs");
  expect($("#breadcrumbs").textContent).toContain("lib.rs");
  TM.closeTab(p);
  expect(store().editorStore.currentTabId).toBe(null);
  expect(titles()).toEqual([]);
  expect($("#ebody .empty").textContent).toContain("dxtutor IDE");
  expect([...document.querySelectorAll("#ebody .ed-start span")].map((e) => e.textContent)).toEqual(["Go to file", "Show all commands", "Talk to Co-Dev", "Open the terminal"]);
});

it("fechar o activo passa ao anterior; stepTab percorre em ciclo; ficheiro inexistente avisa", () => {
  const files = Object.keys(store().workspaceStore.files).filter((k: string) => k.endsWith(".rs")).slice(0, 3);
  files.forEach((p: string) => tabsApi().openPath(p));
  expect(store().editorStore.currentTabId).toBe(files[2]);
  TM.stepTab(1); // do último volta ao primeiro
  expect(store().editorStore.currentTabId).toBe(files[0]);
  TM.stepTab(-1);
  expect(store().editorStore.currentTabId).toBe(files[2]);
  TM.closeTab(files[2]);
  expect(store().editorStore.currentTabId).toBe(files[1]);
  TM.closeTab("nao-existe"); // sem efeito
  expect(ES.tabs.length).toBe(2);
  tabsApi().openPath("dxtutor/nao/existe.rs");
  expect(ES.tabs.length).toBe(2);
});

it("mudar de separador emite editor:tab no bus", async () => {
  const { bus } = await import("../src/app/bus");
  const seen: Array<string | null> = [];
  bus.on("editor:tab", (p) => seen.push(p.id));
  const [a, b] = Object.keys(store().workspaceStore.files).filter((k: string) => k.endsWith(".rs")).slice(0, 2);
  tabsApi().openPath(a);
  tabsApi().openPath(b);
  TM.setActive(a);
  expect(seen).toEqual([a, b, a]);
});

it("fechar um separador emite editor:tab-closed com a chave do ficheiro (o didClose do LSP P6)", async () => {
  const { bus } = await import("../src/app/bus");
  const seen: Array<{ id: string; path: string | null }> = [];
  bus.on("editor:tab-closed", (p) => seen.push(p));
  const [a, b] = Object.keys(store().workspaceStore.files).filter((k: string) => k.endsWith(".rs")).slice(0, 2);
  tabsApi().openPath(a);
  tabsApi().openPath(b);
  ES.tabs.push({ id: "welcome", title: "Welcome", kind: "welcome" });
  TM.closeTab(a);
  TM.closeTab("welcome");
  TM.closeTab("nao-existe"); // sem efeito, sem evento
  expect(seen).toEqual([
    { id: a, path: a },
    { id: "welcome", path: null },
  ]);
});

it("cada ferramenta tem o seu ícone no separador; o de ficheiro fica para os ficheiros (2026-12-23)", async () => {
  const { VIEW } = await import("../src/app/store/registry");
  const icon = (kind: string): string => TM.tabIc({ id: kind, title: kind, kind });
  const generic = icon("um-tipo-que-nao-existe");
  const without = Object.keys(VIEW).filter((k) => k !== "file" && icon(k) === generic);
  expect(without).toEqual([]);
});

it("o separador activo volta a ser posto à vista depois de os títulos serem traduzidos (2026-12-23)", async () => {
  const seen = vi.fn();
  const proto = Element.prototype as unknown as { scrollIntoView?: unknown };
  const before = proto.scrollIntoView;
  proto.scrollIntoView = seen;
  try {
    TM.openTab({ id: "welcome", title: "Welcome", kind: "welcome" });
    const now = seen.mock.calls.length;
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(now).toBeGreaterThan(0);
    expect(seen.mock.calls.length).toBeGreaterThan(now);
  } finally {
    proto.scrollIntoView = before;
  }
});
