import { describe, expect, it, vi } from "vitest";
import { makeBoardEngine } from "../src/features/board/application/board-engine";
import type { BoardDeps } from "../src/features/board/application/ports";
import type { Backlog, Design } from "../src/features/board/domain/types";

/* Backlog fase 1 (docs/v2/QUESTIONS.md, Q3): cada issue pertence a um projecto. As entradas da
 * interface que criam issues (nova issue, gerar backlog do Studio) recusam sem pasta aberta e
 * dizem-no; com pasta, criam como antes. O `mkIssue` (a fábrica) fica sem guarda. */

function engineWith(project: string | null, port?: BoardDeps["project"]) {
  const BL: Backlog = { issues: [], seq: 11, mig: 3, adr: 4, view: -1 };
  const D: Design = { nodes: [{ id: "n1", n: "orders", tech: "rust", st: "plan" }], edges: [] } as unknown as Design;
  const toasts: string[] = [], palettes: string[] = [], cards: string[] = [], tabs: string[] = [];
  let typed: ((q: string) => void) | undefined;
  const deps = {
    copy: (k: string) => k,
    store: { backlog: () => BL, design: () => D, saveDesign: () => {}, project: () => project },
    catalog: { tech: () => ({ rust: { n: "Rust", kind: "app" } }), isApp: () => true, appDir: () => "orders" },
    generators: { validateDesign: () => [] },
    directory: { agents: () => ({ lead: { n: "Lead" }, arq: { n: "Arq" }, be: { n: "Be" }, ops: { n: "Ops" }, qa: { n: "Qa" } }) },
    runctl: { active: () => false },
    chat: { focusAgent: () => {}, card: (_l: string, h: string) => (cards.push(h), { tools: null, bd: null }) },
    notifier: { toast: (m: string) => toasts.push(m), log: () => {} },
    view: { rerender: () => {} },
    nav: { openTab: (t: { id: string }) => tabs.push(t.id), palette: (_pre: string, cfg: { verb?: string; text?: (q: string) => void }) => { palettes.push(cfg.verb || ""); typed = cfg.text; } },
    project: port,
  } as unknown as BoardDeps;
  return { engine: makeBoardEngine(deps), BL, D, toasts, palettes, cards, tabs, type: (q: string) => typed!(q) };
}

describe("o quadro não cria issues soltas", () => {
  it("sem pasta de projecto, «Nova issue» e «Gerar backlog» recusam e dizem porquê", () => {
    const { engine, BL, toasts, palettes } = engineWith(null);
    engine.newIssue();
    engine.genBacklog();
    expect(palettes).toEqual([]);
    expect(BL.issues).toEqual([]);
    expect(toasts).toEqual(["needsProject", "needsProject"]);
  });

  it("com a pasta aberta, criam como antes", () => {
    const { engine, BL, toasts, palettes } = engineWith("/w/shop");
    engine.newIssue();
    expect(palettes).toEqual(["createIssue"]);
    engine.genBacklog();
    expect(BL.issues.map((i) => i.title)).toEqual(["ADR: orders", "orders: serviço (Rust)", "Artefactos de execução: compose, variáveis de ambiente e Kubernetes", "Teste de fumo da stack a correr"]);
    expect(toasts).toEqual([]);
  });

  it("a fábrica não tem guarda (o harness e o auto-teste usam-na directamente)", () => {
    const { engine, BL } = engineWith(null);
    engine.mkIssue({ title: "x", agent: "be" });
    expect(BL.issues.length).toBe(1);
  });
});

/* ADR-0014 P4b2: in the desktop app the new issues are born in the folder's Project, never in the old board. */
describe("com um Project, as issues novas nascem lá", () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const port = (over: Partial<NonNullable<BoardDeps["project"]>> = {}) => ({
    available: () => true,
    create: vi.fn(async () => "PRJ-1" as string | null),
    propose: vi.fn(async (items: unknown[]) => items.length),
    openInbox: vi.fn(),
    ...over,
  });

  it("«Nova issue» cria no Project, com o tipo do prefixo, e diz a chave", async () => {
    const p = port(), e = engineWith("/w/shop", p);
    e.engine.newIssue(); e.type("fix: o total sem IVA");
    e.engine.newIssue(); e.type("Pagar com cartão");
    await flush();
    expect(p.create.mock.calls).toEqual([["o total sem IVA", "bug"], ["Pagar com cartão", "story"]]);
    expect(e.BL.issues).toEqual([]);
    expect(e.toasts).toEqual(["issueCreated", "issueCreated"]);
  });

  it("se o Project recusar, não anuncia uma issue que não existe nem a cria no quadro", async () => {
    const e = engineWith("/w/shop", port({ create: async () => null }));
    e.engine.newIssue(); e.type("Pagar");
    await flush();
    expect(e.BL.issues).toEqual([]);
    expect(e.toasts).toEqual([]);
  });

  it("«Gerar backlog» manda propostas, sem as duplicar no quadro, e o que já lá estava fica", async () => {
    const p = port(), e = engineWith("/w/shop", p);
    e.engine.mkIssue({ title: "antiga", agent: "be" });
    await e.engine.genBacklog();
    const sent = p.propose.mock.calls[0][0] as Array<{ title: string; note: string }>;
    expect(sent.map((i) => i.title)).toContain("orders: serviço (Rust)");
    expect(sent.find((i) => i.title.startsWith("orders: serviço"))!.note).toContain("Componente do Studio «orders»");
    expect(e.BL.issues.map((i) => i.title)).toEqual(["antiga"]);
    expect(p.openInbox).toHaveBeenCalledTimes(1);
    expect(e.tabs).toEqual([]); // o quadro antigo não se abre
  });

  it("se nem todas as propostas chegaram, di-lo, os componentes continuam planeados e nada fica no quadro (P4b4)", async () => {
    const p = port({ propose: async () => 1 }), e = engineWith("/w/shop", p);
    await e.engine.genBacklog();
    expect(e.cards.join()).toContain("proposalsFailed");
    expect(e.D.nodes.map((n) => n.st)).toEqual(["plan"]); // can be generated again
    expect(e.BL.issues).toEqual([]);
    expect(e.tabs).toEqual([]);
    expect(p.openInbox).not.toHaveBeenCalled();
    p.propose = vi.fn(async (items: unknown[]) => items.length);
    await e.engine.genBacklog();
    expect(p.propose).toHaveBeenCalledTimes(1);
    expect(e.D.nodes.map((n) => n.st)).toEqual(["wip"]);
  });

  it("sem Project disponível (browser), fica como antes", async () => {
    const p = port({ available: () => false }), e = engineWith("/w/shop", p);
    e.engine.newIssue(); e.type("Pagar");
    await e.engine.genBacklog();
    expect(p.create).not.toHaveBeenCalled();
    expect(p.propose).not.toHaveBeenCalled();
    expect(e.BL.issues.length).toBe(5);
  });
});
