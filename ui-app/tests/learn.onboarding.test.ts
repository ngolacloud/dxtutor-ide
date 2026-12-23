// Learning Track no harness (cadeia real de módulos): no browser o selector mostra as 10 linguagens oficiais desactivadas
// (os cursos são plugins da app de desktop, ADR-0008 F4); com um backend falso, o curso instalado abre-se, um oficial por
// instalar instala-se pelo id, e a leitura dos conceitos aparece quando a unidade a traz.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";
import { plugin, rustCourse, serve, type Backend } from "./learn-backend";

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
  it("no browser, as 10 linguagens oficiais aparecem desactivadas: os cursos instalam-se na app de desktop", () => {
    LM.ltOnboard(1);
    const cards = [...document.querySelectorAll<HTMLButtonElement>("#onb .onb-langs:not(.onb-fw) .onb-lang")];
    expect(cards.map(c => c.querySelector("b")!.textContent)).toEqual(["Rust", "Go", "Python", "TypeScript", "Java", "Kotlin", "Swift", "C#", "C++", "SQL"]);
    expect(cards.filter(c => !c.disabled)).toEqual([]);
    for (const c of cards) expect(c.querySelector(".tag")!.textContent).toBe("In the desktop app");
  });

  it("no browser, o painel de plugins remete para a app desktop", () => {
    LM.ltOnboard(1);
    expect(document.querySelector("#onb .onb-plug")!.textContent).toMatch(/desktop app/);
    expect(document.querySelector("#onb-src")).toBeNull();
  });
});

describe("no desktop: um curso instalado abre-se, um oficial por instalar instala-se", () => {
  let b: Backend;
  beforeEach(async () => {
    vi.useRealTimers();
    b = serve(w, [rustCourse()], [plugin("rust", "Rust")]);
    LM.ltOnboard(1);
    await vi.waitFor(() => expect(b.calls.some(([c]) => c === "get_course")).toBe(true));
    LM.ltOnboard(1);
  });
  afterEach(() => {
    delete w.__TAURI__;
  });

  it("o Rust instalado diz «Available»; os outros oficiais oferecem «Install»", () => {
    const cards = [...document.querySelectorAll<HTMLButtonElement>("#onb .onb-langs:not(.onb-fw) .onb-lang")];
    expect(cards[0].dataset.action).toBe("lt-pick");
    expect(cards[0].querySelector(".tag")!.textContent).toBe("Available");
    for (const c of cards.slice(1)) {
      expect(c.disabled).toBe(false);
      expect(c.dataset.action).toBe("lt-get");
      expect(c.querySelector(".tag")!.textContent).toBe("Install");
    }
  });

  it("de onde vêm os cursos diz-se uma vez, e um curso por instalar é só o nome e o botão", () => {
    const box = document.querySelector("#onb .onb-box")!;
    expect(box.textContent!.match(/official GitHub repository/g)).toHaveLength(1);
    expect(box.querySelectorAll(".onb-lang.get small")).toHaveLength(0);
  });

  it("fecha-se pelo botão, pelo Escape e fora da caixa, mesmo sem linguagem escolhida", () => {
    const onb = document.getElementById("onb")!;
    LM.LTS.lang = null;
    for (const close of [
      () => onb.querySelector<HTMLButtonElement>('[data-action="learn:close"]')!.click(),
      () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })),
      () => onb.click(),
    ]) {
      LM.ltOnboard(1);
      expect(onb.classList.contains("show")).toBe(true);
      close();
      expect(onb.classList.contains("show")).toBe(false);
    }
  });

  it("redesenhar a lista (um curso a instalar) não a leva ao topo", () => {
    document.querySelector("#onb .onb-box")!.scrollTop = 240;
    LM.ltOnboard(1);
    expect(document.querySelector("#onb .onb-box")!.scrollTop).toBe(240);
  });

  it("clicar num cartão disponível (data-action) passa ao passo do nível", () => {
    document.querySelector<HTMLButtonElement>('#onb [data-action="lt-pick"][data-on="rust"]')!.click();
    expect(LM.ONB.lang).toBe("rust");
    expect(document.querySelector("#onb h2")!.textContent).toBe("What's your level?");
  });

  it("«Install» instala o curso oficial pelo id e o cartão passa a «Available»", async () => {
    const go = { ...rustCourse(), id: "go-beginner", language: "go", title: "Go" };
    b.answer = (cmd, a) => {
      if (cmd !== "plugin_install") return undefined;
      expect(a).toEqual({ source: "go" });
      serve(w, [rustCourse(), go], [plugin("rust", "Rust"), plugin("go", "Go", "2.2.0", "go")]).calls = b.calls;
      const p = plugin("go", "Go", "2.2.0", "go");
      return { entry: p.entry, language: p.manifest.language, category: "language", subject: null, courseIds: ["go-beginner"], replaced: null, warnings: [], notes: [] };
    };
    document.querySelector<HTMLButtonElement>('#onb [data-action="lt-get"][data-on="go"]')!.click();
    await vi.waitFor(() => expect(document.querySelector('#onb [data-action="lt-pick"][data-on="go"]')).not.toBeNull());
    expect(document.querySelector("#onb .onb-plug")!.textContent).toMatch(/Installed Go 2\.2\.0/);
  });
});

describe("leitura: apresentação do curso e conceitos do tópico", () => {
  /** The Rust course with its second unit teaching by a «Concepts» text instead of a lesson. */
  function course() {
    const c = rustCourse();
    const u = c.units[1];
    u.concepts = "## Ownership\n\nEvery value has **one** owner.";
    for (const s of u.steps) delete s.lesson;
    return c;
  }
  beforeEach(async () => {
    vi.useRealTimers();
    const b = serve(w, [course()], [plugin("rust", "Rust")]);
    LM.ltOnboard(1);
    await vi.waitFor(() => expect(b.calls.some(([c]) => c === "get_course")).toBe(true));
    document.getElementById("onb")?.remove();
    Object.assign(LM.LTS, { lang: "rust", levels: ["basic", "intermediate"], done: {} });
    await vi.waitFor(() => expect(LM.course().units.length).toBe(2));
  });
  afterEach(() => {
    delete w.__TAURI__;
  });

  function openStep(id: string, title: string): HTMLElement {
    LM.ltOpen(id);
    const host = document.createElement("div");
    document.body.appendChild(host);
    LM.renderLtView({ id: "lt", title, path: LM.ltPath(LM.ltFind(id).s) }, host);
    return host;
  }
  const card = (key: string) => document.querySelector<HTMLButtonElement>(`#lt-res [data-action="lt-read"][data-on="${key}"]`)?.closest(".lt-read") ?? null;
  const conceptUnit = () => LM.course().units[1];

  it("no 1.º passo de uma unidade com conceitos abrem os conceitos; o botão fecha/abre", () => {
    const unit = conceptUnit();
    const host = openStep(unit.steps[0].id, `${unit.steps[0].id}.rs`);
    expect(card(unit.id)!.textContent).toMatch(/Concepts: /);
    expect(card(unit.id)!.querySelector(".lt-read-b")).not.toBeNull();
    card(unit.id)!.querySelector<HTMLButtonElement>("[data-action]")!.click();
    expect(card(unit.id)!.querySelector(".lt-read-b")).toBeNull();
    host.remove();
  });

  it("o markup do passo fecha as etiquetas (regressão do codemod U6c: «UUnder the hood/button>»)", () => {
    const unit = conceptUnit();
    const host = openStep(unit.steps[0].id, `${unit.steps[0].id}.rs`);
    // A barra é do `host`; o painel do passo (#lt-res) é o primeiro do documento.
    expect(host.querySelector('[data-action="learn:hood"]')!.textContent).toBe("Under the hood");
    const res = document.getElementById("lt-res")!;
    expect(res.querySelector('[data-action="learn:ask"]')!.textContent).toBe("Ask the Tutor");
    for (const el of [host, res]) expect(el.textContent).not.toMatch(/\/(button|h3|span|p)>/);
    host.remove();
  });

  it("num passo seguinte a apresentação já não aparece e os conceitos ficam fechados", () => {
    const unit = conceptUnit();
    LM.LTS.done[`rust:${unit.steps[0].id}`] = 1;
    const host = openStep(unit.steps[1].id, `${unit.steps[1].id}.rs`);
    expect(card("__overview")).toBeNull();
    expect(card(unit.id)!.querySelector(".lt-read-b")).toBeNull();
    host.remove();
  });

  it("num curso que abre com uma lição, a apresentação vem antes dela (e fecha-se)", () => {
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
