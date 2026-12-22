// A página das Definições: uma categoria de cada vez, que sobrevive a um redesenho, e os textos na língua certa.
import { settingsPageHtml } from "../src/features/codev/ui/settings-view";
import { beforeEach, describe, expect, it } from "vitest";
import { bootApp } from "./harness";

const w = window as unknown as { LOCALE: string; VIEW: Record<string, (t: unknown, h: HTMLElement) => void> };
let C: typeof import("../src/features/codev");
const host = (): HTMLElement => document.querySelector<HTMLElement>("#ebody")!;
const shown = (): string[] => [...host().querySelectorAll<HTMLElement>(".set-cat")].filter((s) => !s.hidden).map((s) => s.dataset.cat!);
const nav = (cat: string): void => host().querySelector<HTMLElement>(`.set-nav [data-on="${cat}"]`)!.click();

beforeEach(async () => {
  await bootApp();
  C = await import("../src/features/codev");
  w.LOCALE = "en";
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
  it("em português os textos da página saem em português", () => {
    w.LOCALE = "ptAO";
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
