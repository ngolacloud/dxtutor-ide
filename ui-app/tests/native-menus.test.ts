/* Os menus da app na barra de menus do macOS (2026-12-22): o plano é puro e prova-se aqui; a entrega ao Tauri
   (`platform/tauri/native-menu.ts`) só corre na app do macOS e viu-se na app real. */
import { describe, expect, it, vi } from "vitest";
import { acceleratorOf, planNativeMenus, type NativeEntry, type TopMenu } from "../src/features/native-menus";

const texts = (es: NativeEntry[]): string[] => es.map((e) => ("text" in e ? e.text : typeof e.item === "string" ? `<${e.item}>` : "<About>"));
const sub = (es: NativeEntry[], t: string): NativeEntry[] => {
  const e = es.find((x) => "text" in x && x.text === t);
  if (!e || !("items" in e)) throw new Error(`sem submenu ${t}`);
  return e.items;
};

describe("as teclas", () => {
  it("Ctrl passa a ⌘ (CmdOrCtrl); Shift e Alt ficam", () => {
    expect(acceleratorOf("Ctrl+Shift+P")).toBe("CmdOrCtrl+Shift+P");
    expect(acceleratorOf("Ctrl+,")).toBe("CmdOrCtrl+,");
    expect(acceleratorOf("F5")).toBe("F5");
    expect(acceleratorOf("Ctrl+F5")).toBe("CmdOrCtrl+F5");
    expect(acceleratorOf("Shift+Alt+F")).toBe("Shift+Alt+F");
    expect(acceleratorOf("Ctrl+=")).toBe("CmdOrCtrl+=");
  });
  it("um acorde, uma tecla desconhecida ou nenhuma → sem tecla", () => {
    expect(acceleratorOf("Ctrl+K V")).toBeUndefined();
    expect(acceleratorOf("Ctrl+K Z")).toBeUndefined();
    expect(acceleratorOf("Ctrl+Hyper")).toBeUndefined();
    expect(acceleratorOf("Meta+Q+")).toBeUndefined();
    expect(acceleratorOf(undefined)).toBeUndefined();
  });
  it("as do sistema (⌘A/⌘C/⌘V/⌘X) ficam para os itens do sistema", () => {
    for (const k of ["Ctrl+A", "Ctrl+C", "Ctrl+V", "Ctrl+X"]) expect(acceleratorOf(k)).toBeUndefined();
  });
});

describe("o plano", () => {
  const act = vi.fn();
  const menus: TopMenu[] = [
    { t: "File", items: [{ l: "Open Folder…", k: "Ctrl+O", act }, { sep: true }, { sep: true }, { l: "Recent", sub: [{ l: "<b>alpha</b>" }] }, { sep: true }] },
    { t: "Edit", items: [{ l: "Undo", k: "Ctrl+Z", act }, { l: "Select All", k: "Ctrl+A", act }] },
    { t: "View", items: [{ l: "Word wrap", on: true, act }, { l: "Minimap", on: false, act }] },
    { t: "Help", items: [{ l: "About", act }] },
  ];
  const run = vi.fn();
  const plan = planNativeMenus(menus, "dxtutor IDE", run, (s) => (s === "File" ? "Ficheiro" : s));

  it("o menu da app primeiro, os nossos pela ordem, e o Window do sistema antes do Help", () => {
    expect(texts(plan)).toEqual(["dxtutor IDE", "Ficheiro", "Edit", "View", "Window", "Help"]);
    expect(texts(sub(plan, "dxtutor IDE"))).toEqual(["<About>", "<Separator>", "<Services>", "<Separator>", "<Hide>", "<HideOthers>", "<ShowAll>", "<Separator>", "<Quit>"]);
    expect(texts(sub(plan, "Window"))).toEqual(["<Minimize>", "<Maximize>", "<Fullscreen>", "<Separator>", "<CloseWindow>"]);
  });

  it("separadores sem repetições nem nas pontas; texto sem marcação e traduzido; submenus", () => {
    const file = sub(plan, "Ficheiro");
    expect(texts(file)).toEqual(["Open Folder…", "<Separator>", "Recent"]);
    expect(texts(sub(file, "Recent"))).toEqual(["alpha"]);
    expect(file[0]).toMatchObject({ accelerator: "CmdOrCtrl+O" });
  });

  it("o Edit leva Cortar/Copiar/Colar/Seleccionar tudo do sistema (o ⌘C/⌘V dos campos)", () => {
    const ed = sub(plan, "Edit");
    /* o nosso «Select All» (Ctrl+A) sai: ficaria duas vezes, com o do sistema */
    expect(texts(ed)).toEqual(["Undo", "<Separator>", "<Cut>", "<Copy>", "<Paste>", "<SelectAll>"]);
    expect(ed[0]).toMatchObject({ accelerator: "CmdOrCtrl+Z" });
  });

  it("os itens com estado são itens com visto, e clicar corre o item", () => {
    const view = sub(plan, "View");
    expect(view[0]).toMatchObject({ text: "Word wrap", checked: true });
    expect(view[1]).toMatchObject({ text: "Minimap", checked: false });
    (view[0] as { action: () => void }).action();
    expect(run).toHaveBeenCalledWith(menus[2].items[0]);
  });

  it("sem Edit nos nossos, o do sistema entra (o copiar e colar nunca se perdem)", () => {
    const p = planNativeMenus([{ t: "File", items: [] }], "X", run);
    expect(texts(p)).toEqual(["X", "Edit", "File", "Window"]);
  });
});

it("no browser (e fora do macOS) nada vai para o sistema e a barra da janela fica", async () => {
  const { bootApp } = await import("./harness");
  await bootApp();
  await new Promise((r) => setTimeout(r, 120));
  expect(document.body.classList.contains("native-menus")).toBe(false);
});
