// A página das Definições: uma categoria de cada vez, que sobrevive a um redesenho, e os textos na língua certa.
import { groupShortcuts } from "../src/features/codev/domain/shortcut-groups";
import { settingsPageHtml } from "../src/features/codev/ui/settings-view";
import { beforeEach, describe, expect, it } from "vitest";
import { bootApp, store } from "./harness";

const w = window as unknown as { PROV: Record<string, { ep: string }>; VIEW: Record<string, (t: unknown, h: HTMLElement) => void> };
let C: typeof import("../src/features/codev");
const host = (): HTMLElement => document.querySelector<HTMLElement>("#ebody")!;
const shown = (): string[] => [...host().querySelectorAll<HTMLElement>(".set-cat")].filter((s) => !s.hidden).map((s) => s.dataset.cat!);
const nav = (cat: string): void => host().querySelector<HTMLElement>(`.set-nav [data-on="${cat}"]`)!.click();

beforeEach(async () => {
  await bootApp();
  C = await import("../src/features/codev");
  store().layoutStore.locale = "en";
});

describe("Definições", () => {
  it("abre na primeira categoria e mostra só a escolhida", () => {
    C.openSettings();
    expect(shown()).toEqual(["general"]);
    nav("models");
    expect(shown()).toEqual(["models"]);
    expect(host().querySelector('.set-nav [aria-current="page"]')!.textContent).toBe("Models");
  });
  it("abre na categoria pedida; um evento de clique não conta como categoria", () => {
    C.openSettings("models");
    expect(shown()).toEqual(["models"]);
    C.openSettings(new MouseEvent("click"));
    expect(shown()).toEqual(["general"]);
  });
  it("ligar e desligar um fornecedor não muda de categoria", () => {
    C.openSettings("models");
    const sw = (): HTMLElement => host().querySelector<HTMLElement>('[data-action="toggle-prov"][data-on="gemini"]')!;
    const before = sw().getAttribute("aria-checked");
    sw().click();
    expect(sw().getAttribute("aria-checked")).not.toBe(before);
    expect(shown()).toEqual(["models"]);
    sw().click();
    // ligá-lo abre-o; desligá-lo fecha-o
    const body = (): HTMLElement => sw().closest(".set-prov")!.querySelector<HTMLElement>(".set-body")!;
    expect(body().hidden).toBe(sw().getAttribute("aria-checked") !== "true");
  });
  it("cada fornecedor é uma linha que se abre, e fica aberta depois de um redesenho", () => {
    C.openSettings("models");
    const card = (): HTMLElement => host().querySelector<HTMLElement>('[data-action="set-prov-open"][data-on="claude"]')!.closest<HTMLElement>(".set-prov")!;
    const body = (): HTMLElement => card().querySelector<HTMLElement>(".set-body")!;
    expect(body().hidden).toBe(true);
    card().querySelector<HTMLElement>(".set-open")!.click();
    expect(body().hidden).toBe(false);
    C.openSettings("models");
    expect(body().hidden).toBe(false);
    expect(card().querySelector(".set-open")!.getAttribute("aria-expanded")).toBe("true");
    const model = card().querySelector<HTMLInputElement>('[data-action="set-prov-model"]')!, was = model.value;
    model.value = "outro-modelo";
    model.dispatchEvent(new Event("change", { bubbles: true }));
    expect(card().querySelector(".set-model")!.textContent).toBe("outro-modelo");
    model.value = was;
    model.dispatchEvent(new Event("change", { bubbles: true }));
    card().querySelector<HTMLElement>(".set-open")!.click();
    expect(body().hidden).toBe(true);
  });
  it("mudar o modo marca o novo e fica no Co-Dev", () => {
    C.openSettings("codev");
    const mode = (id: string): HTMLElement => host().querySelector<HTMLElement>(`.set-mode[data-on="${id}"]`)!;
    mode("manual").click();
    expect(mode("manual").getAttribute("aria-checked")).toBe("true");
    expect(host().querySelectorAll('.set-mode[aria-checked="true"]').length).toBe(1);
    expect(shown()).toEqual(["codev"]);
  });
  it("sem a app desktop não há a categoria dos agentes da conta", () => {
    C.openSettings("agents");
    expect(host().querySelector('.set-nav [data-on="agents"]')).toBeNull();
    expect(shown()).toEqual(["general"]);
  });
  it("a pesquisa dos atalhos deixa só os que correspondem, e diz quando não há nenhum", () => {
    C.openSettings("shortcuts");
    const find = host().querySelector<HTMLInputElement>(".set-find")!;
    const rows = (): number => [...host().querySelectorAll<HTMLElement>(".set-keys .rowline")].filter((r) => !r.hidden).length;
    const type = (v: string): void => { find.value = v; find.dispatchEvent(new Event("input", { bubbles: true })); };
    const all = rows();
    type("ctrl+,");
    expect(rows()).toBeGreaterThan(0);
    expect(rows()).toBeLessThan(all);
    type("zzzz");
    expect(rows()).toBe(0);
    expect(host().querySelector<HTMLElement>('[data-cat="shortcuts"] .set-note')!.hidden).toBe(false);
  });
  it("os atalhos vêm por tema, sem repetir o tema em cada nome, e a pesquisa esconde os temas vazios", () => {
    C.openSettings("shortcuts");
    const groups = (): string[] => [...host().querySelectorAll<HTMLElement>(".set-kgrp")].filter((g) => !g.hidden).map((g) => g.querySelector("h2")!.textContent!);
    expect(groups()).toEqual(["Go to", "View", "Co-Dev", "Editor", "Run and debug", "General"]);
    const names = [...host().querySelectorAll(".set-keys .rowline > span:first-child")].map((e) => e.textContent!);
    expect(names).toContain("Toggle sidebar");
    expect(names.filter((n) => /^(View|Ver|Debug|Run|Co-Dev): /.test(n))).toEqual([]);
    const find = host().querySelector<HTMLInputElement>(".set-find")!;
    find.value = "view: toggle sidebar"; // o nome completo da paleta
    find.dispatchEvent(new Event("input", { bubbles: true }));
    expect(groups()).toEqual(["View"]);
  });
  it("o endereço do servidor fica gravado ao mudar; vazio volta ao de origem, e só o mudado se grava", async () => {
    const { loadCfg } = await import("../src/app/store/config");
    const cfg = (): Record<string, { ep?: string }> => JSON.parse(localStorage.getItem("dx2.cfg")!).prov;
    C.openSettings("models");
    const input = host().querySelector<HTMLInputElement>('input[data-action="set-prov-ep"][data-on="ollama"]')!;
    const was = input.value;
    const change = (v: string): void => { input.value = v; input.dispatchEvent(new Event("change", { bubbles: true })); };
    change(" http://10.0.0.5:11434 ");
    expect(cfg().ollama.ep).toBe("http://10.0.0.5:11434");
    expect(cfg().claude.ep).toBeUndefined();
    (await import("../src/app/store")).agentStore.providers.ollama.ep = was; // como num arranque novo
    loadCfg();
    expect((await import("../src/app/store")).agentStore.providers.ollama.ep).toBe("http://10.0.0.5:11434");
    change("");
    expect(input.value).toBe(was);
    expect(cfg().ollama.ep).toBeUndefined();
  });
  it("em português os textos da página saem em português", () => {
    store().layoutStore.locale = "ptAO";
    C.openSettings("models");
    expect(host().querySelector(".set-nav")!.textContent).toContain("Atalhos");
    expect(host().querySelector('[data-cat="models"]')!.textContent).toContain("Endereço do servidor");
  });
});

it("na app desktop, «Agentes» tem o interruptor e, num host só dele, a configuração de cada agente", () => {
  const h = document.createElement("div");
  h.innerHTML = settingsPageHtml(((k: string) => k) as never, {
    cat: "agents", desktop: true, locales: [], themes: [], providers: [], modes: [], policy: [], roles: [], shortcuts: [],
  });
  const agents = h.querySelector('.set-cat[data-cat="agents"]')!;
  expect(agents.hasAttribute("hidden")).toBe(false);
  expect(agents.querySelector(".cdv-acp-engine-host + .cdv-agents-config-host")).not.toBeNull();
});

describe("os atalhos por tema (puro)", () => {
  it("escolhe o tema pelo nome registado, tira o prefixo traduzido e junta os repetidos", () => {
    const s = (id: string, key: string, label = id) => ({ id, label, key });
    expect(groupShortcuts([
      s("Debug: Stop", "Shift+F5"), s("Run: Stop", "Shift+F5"), s("Ver: Pesquisa", "Ctrl+Shift+F", "View: Search"), s("Go: Jump To…", "Ctrl+Shift+J"), s("PairCode: Host a session", "Ctrl+Alt+P"),
    ]).map((g) => [g.group, g.rows.map((r) => r.label)])).toEqual([["go", ["Jump To…"]], ["view", ["Search"]], ["run", ["Stop"]], ["general", ["PairCode: Host a session"]]]);
  });
});
