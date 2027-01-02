/* ADR-0024 N5: o arranque do projecto — o cartão das cinco condições e o que cada botão faz. */
import { beforeEach, describe, expect, it } from "vitest";
import { makeStart, type StartPorts } from "../src/features/codev/application/start";
import { makePhases } from "../src/features/codev/application/phases";
import { asStanding } from "../src/features/codev/domain/phase";
import { asFromTemplate, asStart, START_STEPS, type Start } from "../src/features/codev/domain/start";
import { startAsks, startHtml } from "../src/features/codev/ui/start-view";
import { CODEV_START_MESSAGES } from "../src/features/codev/ui/start-messages";
import { translator } from "../src/app/i18n";

const t = translator(CODEV_START_MESSAGES);
const checks = [{ name: "test", command: "cargo test" }];
const at = (more: Partial<Start> = {}): Start => ({ missing: [...START_STEPS], decisions: [], templates: [], skeleton: null, checks: [], failed: null, rules: false, ...more });
const buttons = (s: Start): string[] => {
  const box = document.createElement("div");
  box.innerHTML = startHtml(t, s);
  return [...box.querySelectorAll<HTMLElement>('[data-action="project-start"]')].map((b) => b.dataset.on!);
};

describe("o cartão", () => {
  it("estreita a resposta do Rust; sem nada em falta não há arranque", () => {
    expect(asStanding({ phase: "build", issues: 3, start: { missing: ["passed", "stack", "x"], checks } })?.start).toEqual(at({ missing: ["stack", "passed"], checks }));
    expect(asStart({ missing: [] })).toBeNull();
    expect(asStanding({ phase: "build", issues: 3 })).not.toHaveProperty("start");
  });

  it("mostra as cinco condições e só os botões da primeira que falta", () => {
    expect(buttons(at())).toEqual(["propose", "again"]);
    expect(buttons(at({ decisions: [{ id: "ADR-1", title: "Stack", path: "docs/adr/0001-stack.md" }] }))).toEqual(["accept:docs/adr/0001-stack.md", "propose", "again"]);
    const skeleton = at({ missing: ["skeleton", "checks", "commit", "passed"] });
    expect(buttons({ ...skeleton, templates: [{ id: "rust", name: "Rust" }] })).toEqual(["template:rust", "issue", "again"]);
    expect(buttons({ ...skeleton, skeleton: "P-9" })).toEqual(["work:P-9", "again"]);
    expect(buttons(at({ missing: ["checks", "commit", "passed"], checks }))).toEqual(["checks", "again"]);
    expect(buttons(at({ missing: ["commit", "passed"], checks }))).toEqual(["commit", "again"]);
    expect(buttons(at({ missing: ["passed"], checks }))).toEqual(["run", "again"]);
    const box = document.createElement("div");
    box.innerHTML = startHtml(t, at({ missing: ["commit", "passed"] }));
    expect([...box.querySelectorAll("li")].map((l) => l.textContent!.trim()[0]).join("")).toBe("✓✓✓○○");
  });

  it("a saída de uma verificação e o título de uma decisão são texto, nunca markup", () => {
    const html = startHtml(t, at({ missing: ["passed"], checks, failed: { name: "test", tail: "<img src=x onerror=1>" } }));
    expect(html).toContain("&lt;img");
    expect(html).not.toContain("<img");
    expect(startHtml(t, at({ decisions: [{ id: "ADR-1", title: "<b>x", path: 'a"b.md' }] }))).not.toMatch(/<b>x|a"b/);
  });

  it("sem regras de arquitectura, di-lo", () => {
    expect(startHtml(t, at())).toContain("no architecture rules");
    expect(startHtml(t, at({ rules: true }))).not.toContain("no architecture rules");
  });

  it("enquanto corre não há botões", () => {
    expect(startHtml(t, at({ missing: ["passed"], checks }), "run")).not.toContain("<button");
  });

  it("aparece no lugar da proposta de fase", async () => {
    const seen: string[] = [];
    const timers: Array<() => void> = [];
    const p = makePhases({
      root: () => "/p", read: async () => asStanding({ phase: "build", issues: 1, start: { missing: ["stack"] } }), quiet: () => false,
      show: () => void seen.push("phase"), showStart: (s) => void seen.push("start " + s.missing.join()), clear: () => undefined,
      start: () => undefined, moved: () => undefined, later: (f) => void timers.push(f),
    });
    p.refresh();
    timers.forEach((f) => f());
    await new Promise((r) => setTimeout(r));
    expect(seen).toEqual(["start stack"]);
  });
});

describe("os botões", () => {
  let log: string[], now: Start | null, yes: boolean, root: string, ports: StartPorts;
  const asked: string[] = [];
  beforeEach(() => {
    log = []; yes = true; root = "/p"; now = at({ missing: ["passed"], checks }); asked.length = 0;
    const did = (s: string): void => void log.push(s);
    ports = {
      root: () => root, read: async () => now, quiet: () => false,
      approve: async (a) => { asked.push(a.command); return { approved: yes }; },
      accept: async (_r, p) => did("accept " + p),
      template: async (_r, id, write) => { did(`template ${id} ${write}`); return asFromTemplate({ writes: ["Cargo.toml"], keeps: ["README.md"], install: "cargo fetch", problem: write ? "no cargo" : null }); },
      issue: async () => "P-9", saveChecks: async (_r, c) => did("save " + c[0].command), run: async (_r, c) => { did("run " + c[0].command); return true; },
      propose: () => did("propose"), workOn: (k) => did("work " + k), openScm: () => did("scm"), flush: async () => undefined, reload: async () => undefined,
      busy: (w) => { if (w) did("busy " + w); }, refresh: () => did("refresh"),
      say: { moved: () => did("moved"), failed: (e) => did("failed " + e), over: () => did("over"), problem: (x) => did("problem " + x) },
      text: startAsks(t),
    };
  });

  it("nada se escreve nem corre sem o sim da pessoa, que vê os comandos", async () => {
    yes = false;
    const s = makeStart(ports);
    for (const on of ["run", "checks", "accept:docs/adr/1.md", "template:rust"]) await s.run(on);
    expect(log.filter((l) => l !== "refresh")).toEqual(["template rust false"]);
    expect(asked[0]).toBe("cargo test");
    expect(asked[3]).toContain("cargo fetch");
  });

  it("corre o aprovado e diz quando o arranque acabou", async () => {
    await makeStart(ports).run("run");
    expect(log).toEqual(["busy run", "run cargo test", "over", "refresh"]);
    log.length = 0;
    await makeStart(ports).run("template:rust");
    expect(log).toEqual(["template rust false", "busy template", "template rust true", "problem no cargo", "refresh"]);
    log.length = 0;
    await makeStart(ports).run("issue");
    expect(log).toEqual(["work P-9", "refresh"]);
  });

  it("uma pasta trocada durante a pergunta não recebe nada; um erro diz-se", async () => {
    ports.approve = async () => { root = "/outra"; return { approved: true }; };
    await makeStart(ports).run("run");
    expect(log).toEqual([]);
    root = "/p";
    ports.read = async () => { throw new Error("sem git"); };
    await makeStart(ports).run("run");
    expect(log).toEqual(["failed sem git", "refresh"]);
  });

  it("uma acção de cada vez, e nenhuma quando o arranque já acabou", async () => {
    const s = makeStart(ports);
    await Promise.all([s.run("run"), s.run("run")]);
    expect(log.filter((l) => l.startsWith("run"))).toHaveLength(1);
    now = null; log.length = 0;
    await s.run("run");
    expect(log).toEqual(["moved", "refresh"]);
  });
});
