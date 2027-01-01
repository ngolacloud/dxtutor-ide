// O workflow que os agentes seguem (ADR-0022): mudar um passo sem partir as ligações, o desenho, e o que se grava —
// só o que a pessoa tem à vista, nunca uma proposta que ela não aceitou.
import { describe, expect, it, vi } from "vitest";
import { addAfter, BOX, layout, mainPath, parseProposal, removeStep, setKind, type Loaded, type Workflow, type WorkflowFile } from "../src/features/workflow/domain/workflow";
import { makeWorkflow } from "../src/features/workflow/application/workflow-service";
import { renderWorkflow } from "../src/features/workflow/ui/view";
import { WORKFLOW_MESSAGES } from "../src/features/workflow/ui/messages";
import { translator } from "../src/app/i18n";
import { workflowCommand } from "../src/features/codev/domain/workflow-command";
import { acpScopes } from "../src/features/codev/domain/acp-engine";

const flow = (id = "feature"): Workflow => ({
  id, name: id, kinds: id === "feature" ? ["story"] : ["bug"],
  steps: [{ id: "code", kind: "code", title: "Code" }, { id: "verify", kind: "verify", title: "Checks", returns: 2 }, { id: "review", kind: "review", title: "Review" }, { id: "end", kind: "end", title: "End" }],
  links: [{ from: "code", to: "verify", on: "success" }, { from: "verify", to: "review", on: "success" }, { from: "review", to: "end", on: "success" }, { from: "verify", to: "code", on: "rejected" }, { from: "review", to: "code", on: "rejected" }],
});
const file = (): WorkflowFile => ({ version: 1, default: "feature", workflows: [flow(), flow("bug")] });
const loaded = (o: Partial<Loaded> = {}): Loaded => ({ file: file(), hash: null, on: false, problems: [], simulations: [], templates: file(), error: null, ...o });
const ids = (w: Workflow): string[] => mainPath(w).map((s) => s.id);
const t = translator(WORKFLOW_MESSAGES);

describe("workflow", () => {
  it("juntar e tirar um passo mantém o caminho inteiro e as recusas no código", () => {
    const more = addAfter(flow(), "review", "person", "Approve");
    expect(ids(more)).toEqual(["code", "verify", "review", "person-1", "end"]);
    expect(more.links).toContainEqual({ from: "person-1", to: "code", on: "rejected" });
    expect(ids(addAfter(more, "person-1", "person", "Again"))).toContain("person-2");
    const back = removeStep(more, "person-1");
    expect(ids(back)).toEqual(ids(flow()));
    expect(new Set(back.links.map((l) => JSON.stringify(l)))).toEqual(new Set(flow().links.map((l) => JSON.stringify(l))));
    // without the code, a rejection never points at its own step
    const less = removeStep(flow(), "code");
    expect(ids(less)).toEqual(["verify", "review", "end"]);
    expect(less.links.some((l) => l.from === l.to)).toBe(false);
  });

  it("um tipo de issue é de um só workflow", () => {
    expect(setKind(file(), "bug", "story", true).workflows.map((w) => w.kinds)).toEqual([[], ["bug", "story"]]);
  });

  it("o desenho tem cada passo no seu sítio e cada recusa na sua linha", () => {
    const d = layout(flow());
    expect(new Set(d.boxes.map((b) => `${b.x},${b.y}`)).size).toBe(4);
    expect(d.arrows).toHaveLength(5);
    const lanes = d.arrows.filter((a) => a.on === "rejected").map((a) => /V(\d+)H/.exec(a.d)![1]);
    expect(new Set(lanes).size).toBe(2);
    expect(d.boxes.every((b) => b.x + BOX.w <= d.width)).toBe(true);
  });

  it("uma proposta só se grava quando a pessoa a aceita, e descartá-la devolve o que lá estava", async () => {
    const save = vi.fn(async (_r: string, f: WorkflowFile) => loaded({ file: f, hash: "h2", on: true }));
    const w = makeWorkflow({ root: () => "/p", load: async () => loaded({ hash: "h1" }), save }, () => undefined);
    const mine = { ...file(), default: "bug" };
    await w.propose({ file: mine, simulations: [] });
    expect(w.shown()!.default).toBe("bug");
    w.discard();
    expect(w.shown()!.default).toBe("feature");
    expect(save).not.toHaveBeenCalled();
    await w.propose({ file: mine, simulations: [] });
    expect(await w.accept()).toBe(true);
    expect(save).toHaveBeenCalledWith("/p", mine, "h1", true);
    expect(w.state()).toMatchObject({ proposal: null, dirty: false, loaded: { on: true } });
  });

  it("o que o backend recusa fica à vista, por gravar, com a razão", async () => {
    const save = vi.fn(async () => { throw { message: "no review" }; });
    const w = makeWorkflow({ root: () => "/p", load: async () => loaded(), save }, () => undefined);
    await w.refresh();
    w.edit({ ...file(), default: "bug" });
    await w.save(true);
    expect(w.state()).toMatchObject({ dirty: true, error: "no review", draft: { default: "bug" } });
    // reading again does not throw away what was not saved; another folder does
    await w.refresh();
    expect(w.state().draft!.default).toBe("bug");
  });

  it("outra pasta não herda o rascunho da anterior", async () => {
    let root = "/p";
    const w = makeWorkflow({ root: () => root, load: async () => loaded(), save: vi.fn() }, () => undefined);
    await w.refresh();
    w.edit({ ...file(), default: "bug" });
    root = "/q";
    await w.refresh();
    expect(w.state()).toMatchObject({ dirty: false, draft: { default: "feature" } });
  });

  it("a vista diz se está activo, simula, e escapa o que vem do ficheiro", async () => {
    const f = file();
    f.workflows[0].steps[0].title = "<img src=x>";
    const base = { folder: true, busy: false, error: null, draft: f, dirty: false, proposal: null, at: "feature" };
    const el = document.createElement("div");
    const show = (o: object): string => { el.innerHTML = renderWorkflow(t, { ...base, loaded: loaded({ file: f }), ...o } as never, true); return el.textContent!; };
    expect(show({})).toContain("has no workflow yet");
    expect(el.querySelector("img")).toBeNull();
    const sim = { id: "feature", path: [], enters: ["A-1"], waits: 2, stops: ["review"] };
    const on = show({ loaded: loaded({ file: f, hash: "h", on: true, simulations: [sim] }) });
    expect(on).toContain("Active: the agents follow it");
    expect(on).toContain("1 would enter: A-1. 2 would wait for the next time. It stops for you in: Review.");
    expect(show({ dirty: true })).toContain("Save and activate");
    const prop = show({ proposal: { file: f, simulations: [] } });
    expect(prop).toContain("Nothing is written until you accept it");
    expect(el.querySelectorAll("textarea:not([disabled])")).toHaveLength(0);
  });

  it("o /workflow é um comando inteiro e leva a sua ferramenta também ao agente da conta", () => {
    expect([workflowCommand("/workflow for bugs"), workflowCommand("/workflow"), workflowCommand("/workflows")]).toEqual([true, true, false]);
    expect(acpScopes({ workflow: true })).toEqual(["workflow"]);
    expect(parseProposal({ file: { workflows: [] } })).toBeNull();
  });
});
