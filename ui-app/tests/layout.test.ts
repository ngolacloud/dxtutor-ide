// feature `layout`: as regras puras da disposição, o caso de uso com portas falsas, e a feature ligada na
// cadeia real de módulos (os botões da barra de título, o diálogo, as classes na página e o Ctrl+Alt+B).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";
import {
  ALL_CLASSES, classesFor, DEFAULTS, defaults, isDefault, PANEL_ALIGNMENTS, panelInFrame, parseLayout, sections,
  toggled, withPanelAlign, withQuick, withSide,
} from "../src/features/layout/domain/layout";
import { makeLayout } from "../src/features/layout/application/layout-service";
import type { LayoutDeps } from "../src/features/layout/application/ports";

/* eslint-disable @typescript-eslint/no-explicit-any */
let w: any;

const click = (el: Element | null): void => void el?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
const key = (k: string, o: KeyboardEventInit = {}): void =>
  void document.body.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...o }));
const cls = (): string[] => Array.from(document.body.classList).filter((c) => c.startsWith("lay-")).sort();

afterEach(() => {
  document.getElementById("lay")?.remove();
  document.getElementById("tgl-search")?.remove();
  document.getElementById("tgl-layout")?.remove();
  for (const c of ALL_CLASSES) document.body.classList.remove(c);
  vi.restoreAllMocks();
});

describe("domínio: a disposição", () => {
  it("o estado guardado lê-se com cuidado, e o Zen nunca volta guardado", () => {
    expect(parseLayout(null)).toEqual(DEFAULTS);
    expect(parseLayout("lixo")).toEqual(DEFAULTS);
    expect(parseLayout({ menubar: false, side: "right", quick: "center", zen: true, centered: 1 })).toEqual({
      ...DEFAULTS, menubar: false, side: "right", quick: "center", zen: false,
    });
    /* uma posição do painel desconhecida cai no centro */
    expect(parseLayout({ panelAlign: "diagonal" }).panelAlign).toBe("center");
    expect(parseLayout({ panelAlign: "left" }).panelAlign).toBe("left");
  });

  it("cada escolha tem a sua classe, e por omissão não há nenhuma", () => {
    expect(classesFor(defaults())).toEqual([]);
    expect(isDefault(defaults())).toBe(true);
    const s = withQuick(withSide(toggled(toggled(defaults(), "menubar"), "centered"), "right"), "center");
    expect(classesFor(s).sort()).toEqual(["lay-centered", "lay-no-menubar", "lay-quick-center", "lay-side-right"]);
    expect(isDefault(s)).toBe(false);
    for (const c of classesFor(s)) expect(ALL_CLASSES).toContain(c);
  });

  it("o painel: quatro posições, e só a justificada sai da zona do editor", () => {
    expect([...PANEL_ALIGNMENTS]).toEqual(["center", "justify", "left", "right"]);
    expect(DEFAULTS.panelAlign).toBe("center");
    expect(classesFor(withPanelAlign(defaults(), "center"))).toEqual([]);
    expect(classesFor(withPanelAlign(defaults(), "left"))).toEqual(["lay-panel-left"]);
    expect(classesFor(withPanelAlign(defaults(), "justify"))).toEqual(["lay-panel-justify"]);
    for (const a of PANEL_ALIGNMENTS) {
      for (const c of classesFor(withPanelAlign(defaults(), a))) expect(ALL_CLASSES).toContain(c);
      expect(panelInFrame(a)).toBe(a === "justify");
    }
    expect(isDefault(withPanelAlign(defaults(), "right"))).toBe(false);
  });

  it("o diálogo mostra o que é nosso e o que é da shell, e desliga o que não funciona", () => {
    const live = { sidebar: true, secondary: false, panel: true, fullscreen: false };
    const secs = sections(defaults(), live, false);
    expect(secs.map((s) => s.id)).toEqual(["visible", "position", "modes"]);
    const rows = secs.flatMap((s) => s.rows);
    expect(rows.find((r) => r.id === "sidebar")).toMatchObject({ on: true, key: "Ctrl+B" });
    expect(rows.find((r) => r.id === "secondary")).toMatchObject({ on: false, key: "Ctrl+Alt+B" });
    expect(rows.find((r) => r.id === "panelAlign")).toMatchObject({ kind: "choice", value: "center" });
    /* sem janela (browser sem API de ecrã inteiro) o interruptor aparece desligado, não a mentir */
    expect(rows.find((r) => r.id === "fullscreen")).toMatchObject({ disabled: true });

    const zen = sections(toggled(defaults(), "zen"), live, true);
    const zenRows = zen.flatMap((s) => s.rows);
    expect(zenRows.filter((r) => r.disabled).map((r) => r.id).sort())
      .toEqual(["activity", "centered", "menubar", "panel", "panelAlign", "secondary", "side", "sidebar", "status"]);
    expect(zenRows.find((r) => r.id === "zen")!.disabled).toBe(false);
  });
});

describe("caso de uso: a disposição", () => {
  const deps = (over: Partial<LayoutDeps> = {}) => {
    const applied: string[][] = [];
    const placed: boolean[] = [];
    const written: unknown[] = [];
    const shell = {
      sidebarOpen: vi.fn(() => true), toggleSidebar: vi.fn(),
      panelOpen: vi.fn(() => false), togglePanel: vi.fn(),
      secondaryOpen: vi.fn(() => true), toggleSecondary: vi.fn(),
      openSearch: vi.fn(), refreshMenubar: vi.fn(),
    };
    const full = { on: false, available: vi.fn(() => true), isOn: vi.fn(async () => full.on), set: vi.fn(async (v: boolean) => { full.on = v; }) };
    const d: LayoutDeps = {
      shell,
      fullscreen: full,
      store: { read: () => null, write: (s) => void written.push(s) },
      view: { apply: (c) => void applied.push([...c]), placePanel: (f) => void placed.push(f) },
      notifier: { toast: vi.fn() },
      ...over,
    };
    return { d, applied, placed, written, shell, full };
  };

  it("arranca com o que estava guardado, sem gravar outra vez", async () => {
    const { d, applied, written } = deps({ store: { read: () => ({ side: "right", status: false }), write: () => {} } });
    const l = makeLayout(d);
    await l.start();
    expect(applied[0].sort()).toEqual(["lay-no-status", "lay-side-right"]);
    expect(written).toEqual([]);
    expect(l.sidebarRight()).toBe(true);
  });

  it("um interruptor nosso aplica e grava; repor volta ao início", async () => {
    const { d, applied, written, shell } = deps();
    const l = makeLayout(d);
    await l.start();
    l.toggle("menubar");
    expect(applied.at(-1)).toEqual(["lay-no-menubar"]);
    expect(written.at(-1)).toMatchObject({ menubar: false });
    expect(shell.refreshMenubar).toHaveBeenCalled();
    expect(l.canReset()).toBe(true);
    l.reset();
    expect(applied.at(-1)).toEqual([]);
    expect(l.canReset()).toBe(false);
  });

  it("as partes da shell alternam-se onde vivem e leem-se no acto", async () => {
    const { d, shell, written } = deps();
    const l = makeLayout(d);
    await l.start();
    l.toggleShell("sidebar");
    l.toggleShell("panel");
    l.toggleShell("secondary");
    expect(shell.toggleSidebar).toHaveBeenCalledOnce();
    expect(shell.togglePanel).toHaveBeenCalledOnce();
    expect(shell.toggleSecondary).toHaveBeenCalledOnce();
    /* não são nossas: nada se grava por causa delas */
    expect(written).toEqual([]);
    expect(l.live()).toMatchObject({ sidebar: true, panel: false, secondary: true });
  });

  it("o painel justificado sai da zona do editor; as outras posições ficam", async () => {
    const { d, placed, applied, written } = deps();
    const l = makeLayout(d);
    await l.start();
    expect(placed).toEqual([false]); // o arranque põe-no onde o estado diz
    l.setPanelAlign("justify");
    expect(placed.at(-1)).toBe(true);
    expect(applied.at(-1)).toEqual(["lay-panel-justify"]);
    expect(written.at(-1)).toMatchObject({ panelAlign: "justify" });
    l.setPanelAlign("left");
    expect(placed.at(-1)).toBe(false);
    expect(applied.at(-1)).toEqual(["lay-panel-left"]);
    l.setPanelAlign("left"); // igual: não repete trabalho
    expect(placed.length).toBe(3);
    expect(l.panelAlign()).toBe("left");
  });

  it("entrar em Zen pede ecrã inteiro e sair devolve-o", async () => {
    const { d, full } = deps();
    const l = makeLayout(d);
    await l.start();
    l.toggle("zen");
    await Promise.resolve();
    expect(full.set).toHaveBeenLastCalledWith(true);
    l.toggle("zen");
    await Promise.resolve();
    expect(full.set).toHaveBeenLastCalledWith(false);
  });

  it("sem ecrã inteiro possível, ninguém o pede", async () => {
    const { d, full } = deps();
    full.available.mockReturnValue(false);
    const l = makeLayout(d);
    await l.start();
    await l.toggleFullscreen();
    expect(full.set).not.toHaveBeenCalled();
    expect(l.fullscreenAvailable()).toBe(false);
  });
});

describe("a feature ligada", () => {
  beforeEach(async () => {
    w = await bootApp();
  });
  const load = async (): Promise<any> => await import("../src/features/layout/index");

  it("a barra de título ganha a pesquisa e o «Personalizar o layout…», pela ordem", async () => {
    await load();
    const ids = Array.from(document.querySelectorAll(".tb-right > *")).map((e) => e.id || e.className);
    expect(ids.indexOf("tgl-search")).toBe(0);
    expect(ids.indexOf("tgl-layout")).toBe(ids.indexOf("tgl-agent") + 1);
    expect(document.getElementById("tgl-layout")!.innerHTML).toContain("<svg");
  });

  it("o diálogo abre, alterna uma visibilidade e fecha com Escape", async () => {
    await load();
    click(document.getElementById("tgl-layout"));
    const dlg = document.getElementById("lay")!;
    expect(dlg.classList.contains("show")).toBe(true);
    expect(dlg.querySelectorAll(".lay-row").length).toBe(12);

    click(dlg.querySelector('[data-action="layout:toggle"][data-on="status"]'));
    expect(cls()).toEqual(["lay-no-status"]);
    expect(dlg.querySelector('[data-action="layout:toggle"][data-on="status"]')!.classList.contains("on")).toBe(false);

    key("Escape");
    expect(dlg.classList.contains("show")).toBe(false);
    click(document.querySelector('[data-action="layout:reset"]'));
  });

  it("o lado da barra lateral muda a página e o `services.layout` di-lo aos redimensionadores", async () => {
    const M = await load();
    const { services } = await import("../src/app/services");
    click(document.getElementById("tgl-layout"));
    const sel = document.querySelector('[data-action="layout:choose"][data-on="side"]') as HTMLSelectElement;
    sel.value = "right";
    sel.dispatchEvent(new window.Event("change", { bubbles: true }));
    expect(cls()).toContain("lay-side-right");
    expect(services.layout!.sidebarRight()).toBe(true);
    expect(M.sidebarRight()).toBe(true);
    M.layout.reset();
  });

  it("justificado, o nó do painel passa à moldura e volta; o Ctrl+J continua a fechá-lo", async () => {
    const M = await load();
    const panel = document.getElementById("panel")!;
    const edit = document.querySelector(".edit")!;
    const app = document.querySelector(".app")!;
    expect(panel.parentElement).toBe(edit);

    M.layout.setPanelAlign("justify");
    expect(panel.parentElement).toBe(app);
    expect(panel.nextElementSibling).toBe(document.querySelector(".status"));
    expect(cls()).toEqual(["lay-panel-justify"]);

    M.layout.setPanelAlign("right");
    expect(panel.parentElement).toBe(edit);
    expect(edit.lastElementChild).toBe(panel); // a grelha coloca por ordem: o painel é o último
    expect(cls()).toEqual(["lay-panel-right"]);

    /* a medida do painel é sempre a `--panel-h`, por isso fechar funciona em qualquer posição */
    const size = (): string => getComputedStyle(document.body).getPropertyValue("--panel-h").trim();
    expect(size()).not.toBe("0px");
    w.togglePanel();
    expect(size()).toBe("0px");
    w.togglePanel();

    M.layout.reset();
    expect(panel.parentElement).toBe(edit);
    expect(cls()).toEqual([]);
  });

  it("Ctrl+Alt+B alterna a barra lateral secundária", async () => {
    await load();
    /* a largura efectiva, como a shell a lê (o valor inline pode estar vazio ao arrancar) */
    const width = (): string => getComputedStyle(document.body).getPropertyValue("--agent-w").trim();
    expect(width()).not.toBe("0px");
    key("b", { ctrlKey: true, altKey: true });
    expect(width()).toBe("0px");
    key("b", { ctrlKey: true, altKey: true });
    expect(width()).not.toBe("0px");
  });

  it("as entradas da paleta e do menu View estão lá, e o Zen anda pelo Ctrl+K Z", async () => {
    const M = await load();
    const labels = (w.CMD as Array<[string, string, () => void]>).map((c) => c[0]);
    expect(labels).toContain("View: Customize Layout…");
    expect(labels).toContain("View: Toggle Zen Mode");
    expect(labels).toContain("View: Align Panel to the Full Width");
    expect(labels).toContain("View: Align Panel Left");
    const zen = (w.CMD as Array<[string, string, () => void]>).find((c) => c[0] === "View: Toggle Zen Mode")!;
    expect(zen[1]).toBe("Ctrl+K Z");
    const view = (w.MENUS as Array<{ t: string; items?: Array<{ l?: string }> }>).find((m) => m.t === "View")!;
    expect((view.items ?? []).map((i) => i.l)).toContain("Zen Mode");

    zen[2]();
    expect(cls()).toContain("lay-zen");
    M.layout.reset();
    expect(cls()).toEqual([]);
  });
});
