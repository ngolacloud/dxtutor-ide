import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, store } from "./harness";
import { sampleDesign } from "./fixtures/sample-design";

/* ADR-0006, R6a: o Studio já não abre um desenho semeado. O desenho nasce vazio e é do projecto:
 * com uma pasta aberta, `.dxtutor/studio.json` (versionável); sem pasta, o localStorage (chave
 * `studio4` — a `studio3` guardava o desenho semeado). O harness põe o desenho do projecto-exemplo
 * (tests/fixtures/sample-design.ts); aqui parte-se do que a app tem sem ele. */

let w: any;
let SM: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo da cadeia do bootApp (U7e)
const P = () => store().workspaceStore.root + ".dxtutor/studio.json";

beforeEach(async () => {
  localStorage.clear();
  w = await bootApp();
  SM = await import("../src/features/studio");
});

afterEach(() => {
  delete w.DXR;
  vi.restoreAllMocks();
});

describe("sem pasta (browser)", () => {
  it("sem nada guardado, o desenho é vazio e o canvas di-lo", () => {
    store().designStore.current = SM.loadSD();
    expect(store().designStore.current).toEqual({ nodes: [], edges: [] });
    const host = document.createElement("div"); document.body.appendChild(host);
    store().VIEW.studio({}, host);
    expect(host.textContent).toMatch(/Empty design/);
    expect(host.textContent).not.toMatch(/Orders API|Billing Worker/);
    host.remove();
  });

  it("um componente novo ocupa o primeiro lugar livre a partir da esquerda, sem cair em cima de outro", () => {
    const nodes: { x: number; y: number }[] = [];
    for (let i = 0; i < 16; i++) nodes.push(SM.freeSpot(nodes));
    expect(nodes[0]).toEqual({ x: 24, y: 24 });
    expect(new Set(nodes.map((n) => `${n.x},${n.y}`)).size).toBe(16);
    expect(nodes.every((n) => n.x + 152 <= 760 && n.y + 58 <= 440)).toBe(true);
    expect(SM.freeSpot([{ x: 60, y: 40 }]).x).toBeGreaterThan(200);
    expect(SM.freeSpot(nodes)).toEqual({ x: 24, y: 24 });
  });

  it("vazio: abre nas aplicações, sem erros nem acções que não têm em que agir; com um componente, voltam", () => {
    store().designStore.current = SM.loadSD();
    const host = document.createElement("div"); document.body.appendChild(host);
    store().VIEW.studio({}, host);
    const off = () => ["st-link", "st-clear", "st-gen"].map((id) => (document.getElementById(id) as HTMLButtonElement).disabled);
    expect(host.querySelector<HTMLSelectElement>(".st-cat select")!.value).toBe("app");
    expect(off()).toEqual([true, true, true]);
    expect(host.querySelector(".st-f")).toBeNull();
    const add = host.querySelector<HTMLElement>('[data-action="studio:add"][data-on="rust-axum"]')!;
    expect([add.querySelector(".nm")!.textContent, add.querySelector("small")!.textContent]).toEqual(["Rust", "Axum"]);
    add.click();
    expect(off()).toEqual([false, false, false]);
    expect(document.getElementById("st-empty")!.hidden).toBe(true);
    host.remove();
  });

  it("guarda no localStorage (studio4) e lê de volta; o studio3 antigo (semeado) é ignorado", () => {
    localStorage.setItem("dx2.studio3", JSON.stringify(sampleDesign()));
    expect(SM.loadSD().nodes).toEqual([]);
    store().designStore.current = { nodes: [{ id: "a", tech: "rust-axum", n: "API", x: 10, y: 10, st: "plan" }], edges: [] };
    SM.saveSD();
    expect(SM.loadSD().nodes.map((n: any) => n.n)).toEqual(["API"]);
  });

  it("um desenho guardado com tecnologia desconhecida não abre (fica vazio)", () => {
    localStorage.setItem("dx2.studio4", JSON.stringify({ nodes: [{ id: "a", tech: "nada", n: "x" }], edges: [] }));
    expect(SM.loadSD()).toEqual({ nodes: [], edges: [] });
  });
});

describe("com pasta (desktop)", () => {
  beforeEach(() => { w.DXR = { root: "/proj" }; });

  it("guarda no projecto, em .dxtutor/studio.json (e não no localStorage)", () => {
    store().designStore.current = sampleDesign();
    SM.saveSD();
    expect(JSON.parse(store().workspaceStore.files[P()].content).nodes.length).toBe(8);
    expect(localStorage.getItem("dx2.studio4")).toBe(null);
  });

  it("ao abrir uma pasta, o desenho é o dela; sem studio.json, vazio", () => {
    store().workspaceStore.files[P()] = { content: JSON.stringify({ nodes: [{ id: "w", tech: "go-http", n: "Worker", x: 0, y: 0, st: "ok" }], edges: [] }), orig: null };
    document.dispatchEvent(new window.CustomEvent("dx:workspace", { detail: { root: "/proj" } }));
    expect(store().designStore.current.nodes.map((n: any) => n.n)).toEqual(["Worker"]);
    delete store().workspaceStore.files[P()];
    document.dispatchEvent(new window.CustomEvent("dx:workspace", { detail: { root: "/proj" } }));
    expect(store().designStore.current).toEqual({ nodes: [], edges: [] });
  });

  it("um studio.json inválido abre vazio e diz porquê", async () => {
    store().workspaceStore.files[P()] = { content: "{oops", orig: null };
    const { services } = await import("../src/app/services"); // U7p20: o `log` saiu do window
    const log = vi.spyOn(services.shell!, "log");
    expect(SM.loadSD()).toEqual({ nodes: [], edges: [] });
    expect(log).toHaveBeenCalledWith("studio", expect.stringMatching(/is not a valid design/));
  });

  it("«Clear design» esvazia o desenho e grava-o no projecto", () => {
    const host = document.createElement("div"); document.body.appendChild(host);
    store().VIEW.studio({}, host);
    const btn = [...host.querySelectorAll("button")].find((b) => b.textContent === "Clear design")!;
    btn.click();
    expect(store().designStore.current).toEqual({ nodes: [], edges: [] });
    expect(JSON.parse(store().workspaceStore.files[P()].content)).toEqual({ nodes: [], edges: [] });
    host.remove();
  });
});
