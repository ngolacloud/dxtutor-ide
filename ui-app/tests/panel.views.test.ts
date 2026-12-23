import { layoutStore } from "../src/app/store/layout";
import { afterEach, describe, expect, it } from "vitest";
import { renderProblems } from "../src/features/panel/ui/problems-view";
import { renderServices, type ServicesModel } from "../src/features/panel/ui/services-view";
import { PANEL_VIEWS_MESSAGES } from "../src/features/panel/ui/views-messages";
import { ALL } from "../src/features/panel/domain/problems";
import { translator } from "../src/app/i18n";
import type { PortInfo, Problem } from "../src/features/panel/domain/types";

/* O Problems e o Services: uma só margem, textos nas duas línguas e um «Down» que só existe quando há o que parar. */
const t = translator(PANEL_VIEWS_MESSAGES);
const lang = (l: string) => { layoutStore.locale = l; };
afterEach(() => lang("en"));
const el = () => document.createElement("div");
const problem: Problem = { file: "src/main.rs", line: 17, col: 24, severity: "error", message: "mismatched types", code: "E0308", source: "cargo check" };
const problems = (list: Problem[], filter = ALL) => {
  const h = el();
  renderProblems(h, { state: { running: false, error: null, scan: { problems: list, checks: [], skipped: [] }, finishedAt: null } as never, problems: list, filter, collapsed: new Set(), root: "/w", t, chev: "" });
  return h;
};
const port = (p: number, inWorkspace: boolean): PortInfo => ({ port: p, address: "127.0.0.1", pid: 1, process: "x", command: "x", cwd: "/w", inWorkspace });
const model = (o: Partial<ServicesModel> = {}): ServicesModel => ({ ports: [], portsError: null, showAll: false, root: "/w", rootName: "w", home: null, compose: "compose.yaml", stack: [], stackLoading: false, ...o });
const services = (m: ServicesModel) => { const h = el(); renderServices(h, m, t); return h; };

describe("Problems", () => {
  it("cada linha diz a mensagem, a ferramenta com o código e a posição", () => {
    const row = problems([problem]).querySelector(".pb-row")!;
    expect(row.querySelector(".pb-src")!.textContent).toBe("cargo check · E0308");
    expect(row.querySelector(".pb-loc")!.textContent).toBe("Ln 17, Col 24");
  });
  it("em português, vazio e com um filtro que esconde tudo", () => {
    lang("ptAO");
    expect(problems([]).textContent).toContain("Nenhum problema no projecto.");
    expect(problems([problem], { ...ALL, text: "nada" }).textContent).toContain("Sem resultados com o filtro actual (1 escondidos). Limpar o filtro");
  });
});

describe("Services", () => {
  it("«Down» só aparece com serviços a correr", () => {
    expect(services(model()).querySelector('[data-action="sv-down"]')).toBeNull();
    expect(services(model({ stack: [{ name: "api", src: "build", url: "internal", state: "Up" }] })).querySelector('[data-action="sv-down"]')).not.toBeNull();
  });
  it("as outras portas do utilizador contam-se bem, uma ou várias, nas duas línguas", () => {
    expect(services(model({ ports: [port(5432, false)] })).textContent).toContain("Show the 1 other port of your user");
    lang("ptAO");
    expect(services(model({ ports: [port(5432, false), port(6379, false)] })).textContent).toContain("Mostrar as outras 2 portas do teu utilizador");
  });
});
