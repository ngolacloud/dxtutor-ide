// Learning Track no harness (cadeia real de módulos, protótipo de browser = sem Tauri):
// o selector mostra as 10 linguagens oficiais, o painel de plugins diz que a instalação é
// no desktop, o dispatch delegado (data-action) escolhe a linguagem, e a leitura dos
// conceitos aparece quando a unidade a traz.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";

let w: any;
let LM: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo da cadeia do bootApp (U7e)

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  w = await bootApp();
  LM = await import("../src/features/learn");
  LM.LTS.lang = null;
  LM.LTS.levels = [];
  LM.LTS.cur = null;
});

afterEach(() => {
  document.getElementById("onb")?.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("selector de linguagens", () => {
  it("mostra as 10 linguagens oficiais; Rust e Go disponíveis, o resto «Coming soon»", () => {
    LM.ltOnboard(1);
    const cards = [...document.querySelectorAll<HTMLButtonElement>("#onb .onb-langs:not(.onb-fw) .onb-lang")];
    expect(cards.map(c => c.querySelector("b")!.textContent)).toEqual(["Rust", "Go", "Python", "TypeScript", "Java", "Kotlin", "Swift", "C#", "C++", "SQL"]);
    const live = cards.filter(c => !c.disabled).map(c => c.dataset.on);
    expect(live).toEqual(["rust", "go"]);
    expect(cards[2].querySelector(".tag")!.textContent).toBe("Coming soon");
  });

  it("no browser, o painel de plugins remete para a app desktop", () => {
    LM.ltOnboard(1);
    expect(document.querySelector("#onb .onb-plug")!.textContent).toMatch(/desktop app/);
    expect(document.querySelector("#onb-src")).toBeNull();
  });

  it("clicar num cartão disponível (data-action) passa ao passo do nível", () => {
    LM.ltOnboard(1);
    document.querySelector<HTMLButtonElement>('#onb [data-action="lt-pick"][data-on="go"]')!.click();
    expect(LM.ONB.lang).toBe("go");
    expect(document.querySelector("#onb h2")!.textContent).toBe("What's your level?");
  });
});

describe("leitura: apresentação do curso e conceitos do tópico", () => {
  function openStep(id: string, title: string): HTMLElement {
    LM.ltOpen(id);
    const host = document.createElement("div");
    document.body.appendChild(host);
    LM.renderLtView({ id: "lt", title, path: LM.ltPath(LM.ltFind(id).s) }, host);
    return host;
  }
  const card = (key: string) => document.querySelector<HTMLButtonElement>(`#lt-res [data-action="lt-read"][data-on="${key}"]`)?.closest(".lt-read") ?? null;

  it("todas as unidades embutidas (Rust e Go) trazem texto de conceitos, e cada curso a sua apresentação", () => {
    for (const lang of ["rust", "go"]) {
      LM.LTS.lang = lang;
      expect(LM.course().overview.length, `${lang}.overview`).toBeGreaterThan(500);
      // a lesson carries the unit's text itself
      for (const u of LM.course().units.filter((x: any) => !x.steps[0].blocks)) expect(u.concepts.length, `${lang}:${u.id}`).toBeGreaterThan(1000);
    }
  });

  /** The first Go unit that still teaches with a «Concepts» text (the first ones open with a lesson). */
  function conceptUnit() {
    LM.LTS.lang = "go";
    LM.LTS.levels = ["basic", "intermediate", "advanced"];
    return LM.course().units.find((x: any) => !x.steps[0].blocks);
  }

  it("no 1.º passo de uma unidade com conceitos abrem os conceitos; o botão fecha/abre", () => {
    const unit = conceptUnit();
    const host = openStep(unit.steps[0].id, `${unit.steps[0].id}.go`);
    expect(card(unit.id)!.textContent).toMatch(/Concepts: /);
    expect(card(unit.id)!.querySelector(".lt-read-b")).not.toBeNull();
    card(unit.id)!.querySelector<HTMLButtonElement>("[data-action]")!.click();
    expect(card(unit.id)!.querySelector(".lt-read-b")).toBeNull();
    host.remove();
  });

  it("o markup do passo fecha as etiquetas (regressão do codemod U6c: «UUnder the hood/button>»)", () => {
    const unit = conceptUnit();
    const host = openStep(unit.steps[0].id, `${unit.steps[0].id}.go`);
    // A barra é do `host`; o painel do passo (#lt-res) é o primeiro do documento.
    expect(host.querySelector('[data-action="learn:hood"]')!.textContent).toBe("Under the hood");
    const res = document.getElementById("lt-res")!;
    expect(res.querySelector('[data-action="learn:ask"]')!.textContent).toBe("Ask the Tutor");
    for (const el of [host, res]) expect(el.textContent).not.toMatch(/\/(button|h3|span|p)>/);
    host.remove();
  });

  it("num passo seguinte a apresentação já não aparece e os conceitos ficam fechados", () => {
    const unit = conceptUnit();
    LM.LTS.done[`go:${unit.steps[0].id}`] = 1;
    const host = openStep(unit.steps[1].id, `${unit.steps[1].id}.go`);
    expect(card("__overview")).toBeNull();
    expect(card(unit.id)!.querySelector(".lt-read-b")).toBeNull();
    host.remove();
  });

  it("num curso que abre com uma lição, a apresentação vem antes dela (e fecha-se)", () => {
    LM.course(); // hidrata o LTS antes de o mudar (o que os testes anteriores gravaram)
    LM.LTS.lang = "rust";
    LM.LTS.levels = ["basic"];
    const unit = LM.course().units[0];
    const host = openStep(unit.steps[0].id, `${unit.steps[0].id}.rs`);
    expect(card("__overview")!.textContent).toMatch(/About Rust/);
    expect(card(unit.id)).toBeNull();
    expect(document.querySelector("#lt-res .lt-read + article.lb")).not.toBeNull();
    card("__overview")!.querySelector<HTMLButtonElement>("[data-action]")!.click();
    expect(card("__overview")!.querySelector(".lt-read-b")).toBeNull();
    host.remove();
  });
});

describe("pane do Learning Track sem curso carregado", () => {
  it("dispatch delegado: «Choose what to learn» abre o selector (data-action lt-onboard)", async () => {
    let pane = document.getElementById("pane-tutor");
    const created = !pane;
    if (!pane) {
      pane = document.createElement("div");
      pane.id = "pane-tutor";
      document.body.appendChild(pane);
    }
    LM.course(); // hidrata o LTS (preguiçoso) antes de o mudar, senão a hidratação sobrepõe-no
    LM.LTS.lang = "no-such-course";
    (await import("../src/features/tutor")).renderTutorPane();
    expect(pane.textContent).toContain("is loading or is no longer installed");
    expect(document.getElementById("onb")).toBeNull();
    pane.querySelector<HTMLButtonElement>('[data-action="lt-onboard"]')!.click();
    expect(document.getElementById("onb")).not.toBeNull();
    if (created) pane.remove();
  });
});
