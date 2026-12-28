import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, golden, workspaceApi, gitState, store } from "./harness";

/* Rede de segurança (Fase 0 da extracção da feature backlog/sprints/kanban) para
 * `ui-app/src/features/board.ts`, via o harness que carrega a cadeia real de
 * módulos. Goldens do markup de `renderBoardView` em dois estados — backlog vazio
 * (empty state) e backlog povoado (um cartão por ramo de `cardH`: cada stage, tipo
 * fix/feature, com/sem resultados de teste, nota, ramo, merge e modelo) — e
 * caracterização do MOTOR a extrair: o PRODUTOR `genBacklogIssues` (decompõe o
 * design do Studio em issues/sprints) e a fábrica `mkIssue` (ids/defaults).
 * ANTES de mover qualquer um destes para `features/board/{domain,application}/`.
 *
 * A partir daqui, diff de golden = regressão (corrige o código, nunca o snapshot
 * — ver skill ui-golden-check). A caracterização do produtor fixa a decomposição
 * EXACTA (que issues, que agente/pts/sprint/testes/caminhos por tipo de componente)
 * para que a extracção do domínio/aplicação se prove byte-a-byte idêntica.
 *
 * Determinismo: o relógio é FIXADO (`setSystemTime`) antes de `bootApp` (padrão do
 * scm/debug.golden); embora o markup do board não interpole tempo, o `gitInit()`
 * do harness carimba `Date.now()` no DAG. Timers falsos só para neutralizar o
 * polling de arranque. Tudo o que `board.ts` precisa (BL/STAGES/AGENTS/PROV/RUN,
 * o design-semente `SD`, o catálogo `TECH` e os geradores) vive na cadeia do
 * harness — ao contrário do debug, não são precisos fixtures de v6/boot. */

let w: any;
let STORE: any, ES: any, ES_A: any; // eslint-disable-line @typescript-eslint/no-explicit-any — os stores da cadeia do bootApp (U7i)
let TMod: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo da cadeia do bootApp (U7h)
let services: typeof import("../src/app/services").services;
let BMod: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo do quadro: as funções saíram do window (U7p15)

/** Projecção serializável de uma issue: os campos que a LÓGICA DO BOARD decide
 *  (agente/pts/sprint/stage/testes) + os caminhos que `gen()` constrói. O CONTEÚDO
 *  dos ficheiros é dos geradores do monólito (fora do âmbito) — pinamos só os
 *  caminhos, que são lógica do produtor. As `tests[].fn` são predicados (corridos
 *  no autoTest), não os invocamos — guardamos só os nomes. */
function projectIssue(it: any): any {
  return {
    id: it.id, agent: it.agent, type: it.type, pts: it.pts, stage: it.stage,
    sprint: it.sprint, node: it.node ?? null, infra: !!it.infra, custom: !!it.custom,
    title: it.title, note: it.note,
  };
}

/** Constrói, por campos explícitos (sem passar por mkIssue, para controlar ids e
 *  cobrir todos os ramos), um backlog que exercita cada caminho de `cardH`. */
function seedRichBoard(): void {
  BMod.BL.issues = [
    { id: "DX-1", type: "feature", pts: 3, stage: "backlog", attempts: 0, res: null, note: "", model: null, branch: null, agent: "be", sprint: 0 },
    { id: "DX-2", type: "fix", pts: 2, stage: "dev", attempts: 1, res: [{ n: "a::x", ok: false }], note: "failed in test: a::x", model: "claude", branch: "fix/dx-2-corrige", agent: "fe", sprint: 0 },
    { id: "DX-3", type: "feature", pts: 5, stage: "test", attempts: 0, res: null, note: "", model: "gemini", branch: "feature/dx-3-skeleton", agent: "be", sprint: 1 },
    { id: "DX-4", type: "feature", pts: 2, stage: "func", attempts: 0, res: [{ n: "t::a", ok: true }, { n: "t::b", ok: true }], note: "passed on attempt 1", model: "codex", branch: "feature/dx-4-web", agent: "fe", sprint: 1 },
    { id: "DX-5", type: "feature", pts: 3, stage: "done", attempts: 0, res: [{ n: "t::ok", ok: true }], note: "", model: "claude", branch: "feature/dx-5", merged: "a1b2c3d", agent: "db", sprint: 0 },
  ];
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  // U7p18: o `BL` saiu do `window` — cada `bootApp` reimporta a cadeia e o `board.ts` cria um `BL` fresco, que
  // este ficheiro lê pelo módulo (`BMod.BL`). Já não há nada a repor no `window` entre testes.
  w = await bootApp();
  TMod = await import("../src/features/team");
  // U7p15: mkIssue/delegate/genBacklogIssues/renderBoardView são exports do módulo, já não globais
  BMod = await import("../src/features/board");
  ({ services } = await import("../src/app/services"));
  STORE = await import("../src/app/store");
  ES = STORE.editorStore;
  ES_A = STORE.agentStore;
  ES_A.run.active = false;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("golden de DOM — Quadro (renderBoardView)", () => {
  it("backlog vazio: empty state (desenhar no Studio / gerar)", () => {
    expect(BMod.BL.issues).toEqual([]);
    const host = document.createElement("div");
    BMod.renderBoardView(null, host);
    expect(golden(host)).toMatchSnapshot("board-empty");
  });

  it("backlog povoado (view=Tudo): um cartão por ramo de cardH", () => {
    seedRichBoard();
    BMod.BL.view = -1;
    const host = document.createElement("div");
    BMod.renderBoardView(null, host);
    expect(golden(host)).toMatchSnapshot("board-all");
  });

  it("backlog povoado filtrado por Sprint 1 (view=0)", () => {
    seedRichBoard();
    BMod.BL.view = 0;
    const host = document.createElement("div");
    BMod.renderBoardView(null, host);
    expect(golden(host)).toMatchSnapshot("board-sprint0");
  });
});

describe("dispatch delegado (data-action) — Fase 4", () => {
  // O golden strippa onclick E data-action/data-on, logo NÃO prova que o listener
  // delegado dispara. Estes testes disparam cliques reais (via document, onde o
  // listener vive) e observam o efeito. Evitam o caminho que chama autoTest, porque
  // `sleep` nunca é publicado no window (BUG pré-existente — ver handoff): só o runner
  // completo lhe toca; delegate-custom/approve/view/reject não.
  const click = (el: Element) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  function renderInto(): HTMLElement {
    const host = document.createElement("div"); host.id = "board-host"; document.body.appendChild(host);
    BMod.renderBoardView(null, host); return host;
  }

  it("view: clicar «Sprint 1» muda BL.view e re-renderiza", () => {
    seedRichBoard(); BMod.BL.view = -1; const host = renderInto();
    const btn = host.querySelector('[data-action="view"][data-on="0"]')!;
    expect(btn).toBeTruthy();
    click(btn);
    expect(BMod.BL.view).toBe(0);
  });

  /* ADR-0014 P7b: quem entrega uma issue ao Co-Dev é o Project; este quadro di-lo e não mexe em nada, haja agente ou não */
  it("delegate: mesmo com agente, diz que não corre aqui — sem ramo, sem commit, a issue onde estava", async () => {
    const it = BMod.mkIssue({ title: "Lista de encomendas", agent: "be", sprint: 0, stage: "todo" });
    vi.spyOn(services.codev!, "agentAvailable").mockReturnValue(true);
    const before = gitState().GIT.order.length, branch = gitState().gitStore.branch;
    try {
      BMod.BL.view = -1; const host = renderInto();
      click(host.querySelector(`[data-action="delegate"][data-on="${it.id}"]`)!);
      await vi.waitFor(() => expect(document.getElementById("ag-msgs")!.textContent).toMatch(/There is no agent available/));
      expect([it.stage, it.branch ?? null, gitState().GIT.order.length, gitState().gitStore.branch]).toEqual(["todo", null, before, branch]);
    } finally { vi.restoreAllMocks(); }
  });

  it("run-sprint: di-lo uma vez e acaba (percorrer issues que não mudam de coluna não acabava)", async () => {
    document.getElementById("ag-msgs")!.innerHTML = "";
    BMod.BL.issues.length = 0;
    const a = BMod.mkIssue({ title: "um", agent: "be", sprint: 0, stage: "backlog" }), b = BMod.mkIssue({ title: "dois", agent: "fe", sprint: 0, stage: "todo" });
    await BMod.runSprint(0);
    expect(document.getElementById("ag-msgs")!.textContent!.match(/There is no agent available/g)).toHaveLength(1);
    expect([a.stage, b.stage]).toEqual(["todo", "todo"]);
  });

  it("entrar em Teste sem um comando de testes devolve a issue, com o porquê — um lint não é um teste", async () => {
    const it = BMod.mkIssue({ title: "sem testes", agent: "be", sprint: 0, stage: "dev" });
    const exec = vi.fn(async () => ({ ok: true }));
    w.DXR = { root: "/proj", git: true, projectCmd: (k: string) => (k === "lint" ? { cmd: "npm run lint" } : null), exec };
    try {
      await BMod.dropIssue(it.id, "test");
      expect([it.stage, it.note]).toEqual(["dev", "no project tests"]);
      expect(exec).not.toHaveBeenCalled();
    } finally { delete w.DXR; }
  });

  /* 2026-12-22: one board — with the agent, the folder's board is the Project's (what `/backlog` + `/project` fill) */
  it("com agente, o Quadro abre o Project e o «Gerar backlog» nunca pára no desenho (vem da pasta)", async () => {
    const openProject = vi.fn();
    const prev = services.project;
    services.project = { ...(prev ?? {}), openProject } as typeof services.project;
    const prompt = vi.fn();
    vi.spyOn(services.codev!, "agentAvailable").mockReturnValue(true);
    vi.spyOn(services.codev!, "handlePrompt").mockImplementation(prompt);
    const nodes = store().designStore.current.nodes;
    try {
      BMod.openBoard();
      expect(openProject).toHaveBeenCalledWith("board");
      // a design with no application (the «no application to build» error): the backlog from the folder alone
      store().designStore.current.nodes = [{ id: "db1", n: "db", tech: "postgres", st: "plan", x: 0, y: 0 }];
      await BMod.genBacklog();
      expect(prompt).toHaveBeenCalledWith("/backlog from the code of this folder");
    } finally {
      store().designStore.current.nodes = nodes;
      services.project = prev;
      vi.restoreAllMocks();
    }
  });

  it("delegate: sem agente (browser), di-lo e não mexe na issue", async () => {
    const it = BMod.mkIssue({ title: "sem agente", agent: "be", sprint: 0, stage: "todo" });
    await BMod.delegate(it.id);
    expect(it.stage).toBe("todo");
    expect(document.getElementById("ag-msgs")!.textContent).toMatch(/There is no agent available/);
  });

  it("approve: clicar «Validar» numa issue func já revista → done (gfFinish + setStage)", () => {
    const it = BMod.mkIssue({ title: "val", agent: "be", sprint: 0, stage: "func", res: [{ n: "t", ok: true }] });
    // O harness por omissão pede a revisão do diff antes de validar (HARN.review). Desde a
    // U4g3 do ADR-0004 essa política é composta pelo board.ts e entra no harness de testes
    // (antes vivia no v5.ts, fora dele) — a issue tem de estar revista, como na app real.
    it.reviewed = true;
    BMod.BL.view = -1; const host = renderInto();
    const btn = host.querySelector(`[data-action="approve"][data-on="${it.id}"]`)!;
    expect(btn).toBeTruthy();
    click(btn);
    expect(it.stage).toBe("done");
  });
});

describe("políticas compostas pelo board (ADR-0004, U4g3)", () => {
  const click = (el: Element) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  function renderInto(): HTMLElement {
    const host = document.createElement("div"); host.id = "board-host"; document.body.appendChild(host);
    BMod.renderBoardView(null, host); return host;
  }

  it("revisão antes de validar: «Validar» sem revisão abre a revisão e a issue fica em func", () => {
    const it = BMod.mkIssue({ title: "rev", agent: "be", sprint: 0, stage: "func", res: [{ n: "t", ok: true }] });
    expect(TMod.HARN.review).toBe(true);
    BMod.BL.view = -1; const host = renderInto();
    click(host.querySelector(`[data-action="approve"][data-on="${it.id}"]`)!);
    expect(it.stage).toBe("func");
    expect(it.reviewed).toBe(true);
    expect(ES.tabs.some((t: any) => t.id === "review" && t.issue === it.id)).toBe(true);
  });

  it("dono humano: delegar uma issue tua não a move", async () => {
    const it = BMod.mkIssue({ title: "mine", agent: "lead", sprint: 0, stage: "todo", custom: true });
    it.owner = "you";
    const { services } = await import("../src/app/services"); // a da cadeia do bootApp (U7p9)
    services.tasks = { openIssue: () => {} }; // a vista de issue não interessa aqui
    BMod.BL.view = -1; const host = renderInto();
    click(host.querySelector(`[data-action="delegate"][data-on="${it.id}"]`)!);
    expect(it.stage).toBe("todo");
  });
});

describe("caracterização do motor — produtor Studio→backlog (a extrair)", () => {
  it("genBacklogIssues: uma issue por componente planeado (sem código: o contexto vai na nota)", () => {
    // O seed deixa os 8 componentes do design em estado `plan`. Decompomos todos.
    const plan = store().designStore.current.nodes.filter((n: any) => n.st === "plan");
    expect(plan.length).toBe(8);
    const made = BMod.genBacklogIssues(plan);
    expect(made.map(projectIssue)).toMatchSnapshot("genBacklogIssues-seed");
  });

  it("mkIssue: ids sequenciais (DX-seq) e defaults da fábrica", () => {
    const a = BMod.mkIssue({ title: "primeira", agent: "be" });
    const b = BMod.mkIssue({ title: "segunda", agent: "fe", type: "fix", pts: 8, stage: "todo" });
    expect(projectIssue(a)).toMatchSnapshot("mkIssue-default");
    expect(projectIssue(b)).toMatchSnapshot("mkIssue-override");
    expect(a.id).toBe("DX-11");
    expect(b.id).toBe("DX-12");
    expect(BMod.BL.issues.length).toBe(2);
  });
});

describe("o que o quadro acrescenta ao corpo base (ADR-0012 B6f)", () => {
  it("uma issue tua leva o «Y» e o sprint à direita", () => {
    seedRichBoard();
    BMod.BL.issues[0].owner = "you";
    const host = document.createElement("div");
    document.body.appendChild(host);
    STORE.VIEW.board({}, host);
    const who = host.querySelector(".kc-m")!;
    expect(who.querySelector(".av")!.textContent).toBe("Y");
    expect(who.querySelector(".tag")!.textContent).toBe("S1");
    host.remove();
  });

  it("validar com o harness «explain» pede a explicação, com o título da issue por baixo", () => {
    seedRichBoard();
    const h = TMod.HARN, prev = { ...h };
    Object.assign(h, { explain: true, review: false });
    try {
      BMod.BL.issues[3].title = "The issue's title";
      BMod.approveIssue("DX-4");
      const ps = [...document.querySelectorAll("p")].filter((p) => p.textContent === "The issue's title");
      expect(ps).toHaveLength(1);
    } finally { Object.assign(h, prev); }
  });
});
