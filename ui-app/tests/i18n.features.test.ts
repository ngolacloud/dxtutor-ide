// ADR-0011 C2g1/C2g2: a equipa, o Learning Track, o guia do gitflow e o «Co-Dev run» nascem na língua da interface, sem passar pelo motor de
// tradução (lê-se o markup tal como a feature o escreve). O que vai para o modelo e para o `harness.toml` não muda.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { plugin, rustCourse, serve } from "./learn-backend";
import { bootApp, store, tabs, toastSpy } from "./harness";

type W = Window & { LOCALE: string; RP: Record<string, () => void>; FS: Record<string, { content: string }>; ROOT: string };
let w: W;
beforeEach(async () => { w = (await bootApp()) as unknown as W; });

const team = async (locale: string): Promise<string> => {
  store().layoutStore.locale = locale;
  const { services } = await import("../src/app/services");
  const { VIEW } = await import("../src/app/store");
  expect(services.team).toBeTruthy();
  const host = document.createElement("div");
  VIEW.team({ id: "team", title: "", kind: "team" }, host);
  return host.textContent ?? "";
};

describe("Team & harness", () => {
  const PAIRS = [
    ["Writing code", "Escrever código"], ["Pair programming", "Programação a pares"], ["Re-apply", "Voltar a aplicar"],
    ["The harness is the project's contract", "O harness é o contrato do projecto"], ["you decide", "decides tu"],
    ["Explain the change in your own words", "Explicar a alteração pelas tuas palavras"], ["Decisions", "Decisões"],
    ["Data modelling", "Modelação de dados"], ["Reasoning ×5", "Raciocínio ×5"], ["threshold", "limiar"],
  ];
  it("em inglês e em português, cada texto só na sua língua", async () => {
    const en = await team("en"), pt = await team("ptAO");
    for (const [e, p] of PAIRS) {
      expect(en).toContain(e); expect(en).not.toContain(p);
      expect(pt).toContain(p); expect(pt).not.toContain(e);
    }
  });
  it("o prompt do assistente não depende da língua da interface", async () => {
    const { agentSys } = await import("../src/features/team");
    store().layoutStore.locale = "en"; const en = agentSys();
    store().layoutStore.locale = "ptAO"; expect(agentSys()).toBe(en);
  });
});

describe("os papéis do Co-Dev (C2g4g)", () => {
  const ROLES = { en: ["Planner", "Coder", "Reviewer", "Judge", "Private / offline"], ptAO: ["Planeador", "Programador", "Revisor", "Juiz", "Privado / offline"] };
  it("nas Definições, o texto e o rótulo do leitor de ecrã na língua da interface; na conversa, quem fala", async () => {
    const { renderSettingsPage, openSettings, who } = await import("../src/features/codev");
    openSettings("models");
    for (const loc of ["en", "ptAO"] as const) {
      store().layoutStore.locale = loc;
      const host = document.createElement("div");
      renderSettingsPage(null, host);
      const selects = [...host.querySelectorAll('[data-action="set-route"]')];
      expect(selects.map((x) => x.getAttribute("aria-label"))).toEqual(ROLES[loc]);
      for (const r of ROLES[loc]) expect(host.textContent).toContain(r);
      expect(who("plan")).toMatch(loc === "en" ? /^planner · / : /^planeador · /);
    }
  });
});

describe("Learning Track", () => {
  const levels = async (locale: string): Promise<string> => {
    store().layoutStore.locale = locale;
    const LM = await import("../src/features/learn");
    LM.ltOnboard(2);
    return document.getElementById("onb")!.textContent ?? "";
  };
  it("os níveis e as etiquetas dos passos na língua da interface", async () => {
    const LM = await import("../src/features/learn");
    expect(await levels("en")).toContain("Deep dives, performance and the tricky corners.");
    expect(LM.LT_BADGE.drill).toBe("DRILL");
    expect(LM.stars(5)).toContain("Challenge 2/5");
    expect(await levels("ptAO")).toContain("Aprofundamento, desempenho e os cantos difíceis.");
    expect(LM.LT_BADGE.drill).toBe("TREINO");
    expect(LM.stars(5)).toContain("Desafio 2/5");
  });
});

describe("Source Control: o guia do gitflow", () => {
  const pane = (locale: string): string => { store().layoutStore.locale = locale; store().RP.scm(); return document.getElementById("pane-scm")!.textContent ?? ""; };
  it("o próximo passo na língua da interface", () => {
    const en = pane("en"), pt = pane("ptAO");
    expect(en).toMatch(/Start feature…|Finish (feature|release)|Start hotfix…/);
    expect(pt).toMatch(/Iniciar feature…|Finalizar (feature|release)|Iniciar hotfix…/);
    expect(en).not.toMatch(/Iniciar|Finalizar|criado a partir|commitado/);
  });
});

describe("Co-Dev run (C2g2)", () => {
  it("o separador inteiro na língua da interface: secções, vazios, permissões e confiança", async () => {
    const { renderHarness } = await import("../src/features/codev/ui/harness-view");
    const { initialRun } = await import("../src/features/codev/domain/run-state");
    const rules = { allow: ["edit"], deny: [] };
    const st = {
      available: true, checkpoints: [{ id: 3, label: "x", created: 0, conversation: true }],
      run: { ...initialRun(), running: true, subagents: [{ id: "a", role: "reviewer", description: "d", state: "done" }] },
      permissions: { project: rules, user: rules, folder: rules, projectTrusted: false, projectFile: "p.json", userFile: "u", folderFile: "f" },
      extensions: { hooks: { present: true, trusted: false }, mcp: { present: false, trusted: false }, mcpServers: [], commands: [], skills: [] },
    } as unknown as Parameters<typeof renderHarness>[0];
    const text = (l: string): string => { store().layoutStore.locale = l; const d = document.createElement("div"); d.innerHTML = renderHarness(st, "m", 7_200_000); return d.textContent ?? ""; };
    const en = text("en"), pt = text("ptAO");
    const pairs = [["Last turn", "Último turno"], ["No plan yet", "Ainda não há plano"], ["2 h ago", "há 2 h"], ["Rewind to here", "Voltar até aqui"], ["done", "concluído"],
      ["This project's rules", "As regras deste projecto"], ["Deny wins over allow", "Recusar ganha a permitir"], ["Your rules for every project", "As tuas regras para todos os projectos"],
      ["trust them only if you know", "confia neles só se conheceres"], ["none — add", "nenhum — acrescenta"], ["do not count until you trust them", "só contam quando confiares nelas"]];
    for (const [e, p] of pairs) {
      expect(en).toContain(e); expect(en).not.toContain(p);
      expect(pt).toContain(p); expect(pt).not.toContain(e);
    }
  });
});

describe("Studio de arquitectura (C2g3)", () => {
  it("a barra, o catálogo, os inspectores e a legenda na língua da interface; o texto da pessoa não muda", async () => {
    const { VIEW } = await import("../src/app/store");
    const { archStudio } = await import("../src/features/arch");
    const see = (locale: string): string => {
      store().layoutStore.locale = locale;
      document.body.innerHTML = "<div id=h></div>";
      const host = document.getElementById("h")!;
      VIEW.arch({ id: "arch", title: "", kind: "arch" }, host);
      let text = host.innerHTML;
      for (const act of [() => archStudio.select({ t: "node", id: "nome" }), () => archStudio.select({ t: "edge", i: 0 }), () => archStudio.select(null), () => archStudio.toggleIo(), () => archStudio.toggleIo()]) { act(); text += host.innerHTML; }
      return text;
    };
    store().layoutStore.locale = "en";
    document.body.innerHTML = "<div id=h></div>";
    VIEW.arch({ id: "arch", title: "", kind: "arch" }, document.getElementById("h")!);
    archStudio.add("cli", "Nome");
    archStudio.add("daemon", "Validation");
    archStudio.toggleLinking();
    archStudio.linkClick("nome"); archStudio.linkClick("validation");
    archStudio.updateConnection(0, { style: "depends" });
    const en = see("en"), pt = see("ptAO");
    for (const [e, p] of [["⤳ Connect", "⤳ Ligar"], ["＋ Group", "＋ Grupo"], [">System<", ">Sistema<"], ["Delete component", "Apagar componente"], ["Depends on (static)", "Depende de (estática)"],
      ["Delete connection", "Apagar ligação"], [">Validation</h3>", ">Validação</h3>"], ["Import Mermaid", "Importar Mermaid"], [">depends on<", ">depende de<"], ["no folder open", "nenhuma pasta aberta"]]) {
      expect(en).toContain(e); expect(en).not.toContain(p);
      expect(pt).toContain(p); expect(pt).not.toContain(e);
    }
    for (const text of [en, pt]) { expect(text).toContain(">Nome</text>"); expect(text).toContain(">Validation</text>"); }
  });
});

describe("assistentes, terminal emulado e pesquisa (C2g4a)", () => {
  it("o nome e o papel seguem a língua da interface; o pedido ao modelo e o harness.toml não mudam", async () => {
    const { AGENTS, agentSys } = await import("../src/features/team");
    const { agentStore } = await import("../src/app/store/agent");
    agentStore.persona = "arq";
    const seen = (l: string) => { store().layoutStore.locale = l; return { names: [AGENTS.arq.n, AGENTS.db.n, AGENTS.ops.n, AGENTS.db.d, AGENTS.be.d, AGENTS.ops.d], av: Object.values(AGENTS).map((a) => a.av).join(""), sys: agentSys() }; };
    const en = seen("en"), pt = seen("ptAO");
    expect(en.names).toEqual(["Architect", "Database", "Platform", "Schema, migrations and indexes", "Services, APIs and backend logic", "Infra, CI/CD and deploy"]);
    expect(pt.names).toEqual(["Arquitecto", "Base de dados", "Plataforma", "Esquema, migrações e índices", "Serviços, APIs e lógica do backend", "Infra, CI/CD e deploy"]);
    expect([en.av, pt.av]).toEqual(["CABDFQPT", "CABBFQPT"]); // a «Database» é «D»; a «Base de dados», «B»
    expect(en.sys).toBe(pt.sys);
    expect(en.sys).toContain("És o assistente «Arquitecto» (Requisitos, arquitectura, ADRs e backlog)");
    expect(en.sys).toContain("Co-Dev, Arquitecto, Backend, Base de dados, Frontend, QA, Plataforma, Tutor");
    agentStore.persona = "lead";
  });
  it("aplicar um template repõe os escopos e deixa o nome intacto", async () => {
    const { AGENTS } = await import("../src/features/team");
    const b = document.createElement("button"); b.dataset.action = "team:applyTemplate"; b.dataset.on = "pair"; document.body.append(b);
    store().layoutStore.locale = "en";
    AGENTS.db.paths = ["zzz/**"];
    b.click(); b.remove();
    expect(AGENTS.db.n).toBe("Database");
    expect(AGENTS.db.paths).not.toContain("zzz/**");
  });
});

// C2g4b: a moldura vem do `index.html` em inglês e o arranque escreve-a na língua guardada, sem o motor
describe("a moldura", () => {
  it("cada dica e cada texto existe no index.html em inglês e passa à outra língua", async () => {
    const { applyFrameTexts } = await import("../src/app/frame-texts");
    const { FRAME_MESSAGES } = await import("../src/app/frame-messages");
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const page = new DOMParser().parseFromString(readFileSync(resolve(__dirname, "../index.html"), "utf8"), "text/html");
    const before = page.body.innerHTML;
    store().layoutStore.locale = "en"; applyFrameTexts(page);
    expect(page.body.innerHTML).toBe(before);
    store().layoutStore.locale = "ptAO"; applyFrameTexts(page);
    const title = (sel: string) => page.querySelector(sel)?.getAttribute("title");
    const P = FRAME_MESSAGES.ptAO;
    expect([title("#tgl-side"), title("#tgl-agent"), title("#ag-model"), title("#st-pos"), title("#st-bell")])
      .toEqual([P.toggleSidebar, P.codevPanel, P.chooseModel, P.goToLine, P.notifications]);
    expect(page.querySelector(".cmd-center")!.textContent).toContain(P.commandCentre);
    expect(page.querySelector("#ag-runctl")!.textContent).toMatch(/pausar[\s\S]*parar[\s\S]*registo/);
    store().layoutStore.locale = "en"; applyFrameTexts(page);
    expect(page.body.innerHTML).toBe(before);
  });
  it("o tempo relativo", async () => {
    const { rel } = await import("../src/core");
    const at = Date.now() - 5 * 60000;
    store().layoutStore.locale = "en"; expect(rel(at)).toBe("5 min ago");
    store().layoutStore.locale = "ptAO"; expect(rel(at)).toBe("há 5 min");
  });
});

// C2g4c: o Project era só inglês, com umas palavras soltas que o motor traduzia
describe("Project", () => {
  const NOW = Date.UTC(2026, 10, 24, 12), DAY = 86_400_000;
  const issue = (key: string, state: string, over: Record<string, unknown> = {}) => ({ key, title: key, kind: "story", priority: "medium", points: 3, assignee: "", pair: "", epic: "E", cos: "standard", blocked: null, rank: 0, state, sprint: null, ready: false, missing: [], dorDone: [], dodDone: [], criteria: [], links: [], comments: [], ...over });
  const tab = async (locale: string, method: string, view: string): Promise<string> => {
    store().layoutStore.locale = locale;
    const { parseProject } = await import("../src/features/project/domain/types");
    const { renderProject } = await import("../src/features/project/ui/view");
    const project = parseProject({
      root: "/p", keyPrefix: "P", method, iterDays: 14, wip: {}, dor: [], dod: [], releases: [{ version: "1.0", date: NOW, goal: "g", epic: "E" }], retro: [], checks: [],
      issues: [issue("P-1", "progress", { sprint: "S1" }), issue("P-2", "todo"), issue("P-3", "todo", { ready: true })],
      sprints: [{ id: "S1", name: "S", goal: "", start: NOW - DAY, end: NOW + 7 * DAY, state: "active", capacity: 10 }, { id: "S2", name: "T", goal: "", start: NOW, end: NOW + DAY, state: "planned", capacity: 5 }],
      inbox: [{ id: 1, title: "x", kind: "story", points: 1, source: "studio", detail: "", created: NOW }],
    });
    expect(project).toBeTruthy();
    const d = document.createElement("div");
    d.innerHTML = renderProject({ status: "ready", project, view, swim: "none", filters: { q: "", quick: [], me: "" }, selected: null, detail: null, reports: null, error: null, prompt: null } as never, NOW);
    return [...d.querySelectorAll("[title],[placeholder]")].map((e) => `${e.getAttribute("title") ?? ""} ${e.getAttribute("placeholder") ?? ""}`).join("\n") + "\n" + (d.textContent ?? "");
  };
  const CASES: [string, string, string[], string[]][] = [
    ["scrum", "board", ["To Do", "In Review", "Testing", "Reports", "7 days left", "0 of 3 points done"], ["Por fazer", "Em revisão", "Em teste", "Relatórios", "faltam 7 dias", "0 de 3 pontos feitos"]],
    ["xp", "board", ["Pairing (TDD)", "Acceptance tests", "Short iterations"], ["Pares (TDD)", "Testes de aceitação", "Iterações curtas"]],
    ["kanban", "board", ["Continuous flow", "Ready"], ["Fluxo contínuo", "Pronta"]],
    ["scrum", "backlog", ["Inbox", "Accept", "Dismiss", "Move up", "issues · ranked", "active · 3 pts of 10"], ["Caixa de entrada", "Aceitar", "Descartar", "Subir", "issues · por ordem", "activa · 3 pts de 10"]],
    ["scrum", "planning", ["New sprint", "3 points planned of 10 capacity", "Candidates", "Add to T", "not ready", "Back to the backlog"], ["Nova sprint", "3 pontos planeados de 10 de capacidade", "Candidatas", "Juntar a T", "não pronta", "Voltar ao backlog"]],
    ["xp", "planning", ["New iteration"], ["Nova iteração"]],
    ["scrum", "releases", ["E · 0/3 done", "Epic it delivers (optional)"], ["E · 0/3 feitas", "Épico que entrega (opcional)"]],
    ["scrum", "retro", ["Actions"], ["Acções"]],
    ["scrum", "settings", ["Iteration length (days)", "WIP limit · In Progress", "no limit", "Save"], ["Duração da iteração (dias)", "Limite de WIP · Em curso", "sem limite", "Guardar"]],
  ];
  it.each(CASES)("%s · %s na língua da interface", async (method, view, en, pt) => {
    const e = await tab("en", method, view), p = await tab("ptAO", method, view);
    for (const x of en) { expect(e).toContain(x); expect(p).not.toContain(x); }
    for (const x of pt) { expect(p).toContain(x); expect(e).not.toContain(x); }
  });
});

// C2g4d: as regras do Code review e o «Under the hood» eram só ingleses; os analisadores, só portugueses
describe("Code review e Under the hood", () => {
  const FILES: Record<string, string> = {
    "a/load.rs": 'fn f() { for t in it.clone() {} x.unwrap(); }\nconst Q: &str = "SELECT id FROM t WHERE a = ? LIMIT 5";',
    "a/w.ts": "const v: any = 1;\nel.innerHTML = `${v}`;\nawait invoke<string>('x');\nconst c = '#ff0000';",
    "a/s.sql": "CREATE TABLE x (\n  y_id INT REFERENCES y(id)\n);\nSELECT * FROM x WHERE y_id = 1",
    "a/Dockerfile": "FROM rust:latest\nCOPY src src\nRUN cargo build",
    "a/docker-compose.yml": "services:\n  web:\n    image: a\n    depends_on:\n      - db\n  db:\n    image: b\n",
    "deploy/k8s/a.yaml": "kind: Deployment\n---\nkind: Secret\nstringData:\n  a: b",
    "a/x.txt": "x",
  };
  it("cada frase só na sua língua", async () => {
    const CR = await import("../src/features/codereview");
    const { RULE_MESSAGES } = await import("../src/features/codereview/application/rule-messages");
    const { workspaceStore } = await import("../src/app/store/workspace");
    const files = workspaceStore.files;
    for (const [k, content] of Object.entries(FILES)) files[k] = { content } as never;
    const all = (locale: string) => {
      store().layoutStore.locale = locale;
      const out: Record<string, string> = {};
      for (const k of Object.keys(FILES)) { const h = document.createElement("div"); CR.renderHoodView({ path: k }, h); out[k] = h.innerHTML; }
      return { hood: out, found: Object.keys(FILES).flatMap((k) => CR.reviewFindings(k)) };
    };
    const en = all("en"), pt = all("ptAO");
    expect(en.found.length).toBeGreaterThanOrEqual(13);
    expect(pt.found.map((f) => [f.l, f.sev])).toEqual(en.found.map((f) => [f.l, f.sev]));
    const plain = (s: string) => s.replace(/\{\w+\}.*/, "");
    for (const [i, f] of en.found.entries()) expect([f.t, f.why]).not.toEqual([pt.found[i].t, pt.found[i].why]);
    expect(Object.values(RULE_MESSAGES.ptAO).some((x) => pt.found[0].t.startsWith(plain(x)))).toBe(true);
    for (const [k, e, p] of [
      ["a/load.rs", "Compiler pipeline", "As fases do compilador"], ["a/load.rs", "Query plan", "Plano da consulta"], ["a/w.ts", "Build &amp; runtime", "Build e execução"],
      ["a/s.sql", "no index on x(y_id)", "sem índice em x(y_id)"], ["a/Dockerfile", "base layer", "camada de base"], ["a/docker-compose.yml", "Start order", "Ordem de arranque"], ["a/x.txt", "No deeper view", "Ainda não há uma vista"],
    ]) {
      expect(en.hood[k]).toContain(e); expect(en.hood[k]).not.toContain(p);
      expect(pt.hood[k]).toContain(p); expect(pt.hood[k]).not.toContain(e);
    }
  });
});

// ADR-0011 C2h: o quadro antigo, que ainda dependia do motor de tradução, e os dois motivos fixos que o backend manda.
describe("sem o motor de tradução", () => {
  it("o quadro (as colunas, os botões, os testes de um cartão) e as recusas dele, nas duas línguas", async () => {
    const B = await import("../src/features/board");
    const { toastSpy } = await import("./harness");
    const toasts = toastSpy();
    const it1 = B.mkIssue({ title: "Orders", agent: "be", sprint: 0, stage: "todo", res: [{ n: "a", ok: true }] });
    const board = (locale: string) => {
      store().layoutStore.locale = locale;
      const host = document.createElement("div");
      B.renderBoardView(null, host);
      void B.dropIssue(it1.id, "done");
      return host.textContent! + " " + toasts.mock.calls.at(-1)![0];
    };
    const en = board("en"), pt = board("ptAO");
    for (const [e, p] of [
      ["To do", "A fazer"], ["In development", "Em desenvolvimento"], ["Automatic test", "Teste automático"], ["Functional validation", "Validação funcional"],
      ["Done", "Concluído"], ["All", "Tudo"], ["Delegate to Backend", "Delegar a Backend"], ["1/1 tests", "1/1 testes"],
      ["It only moves to Done after", "Só passa a Concluído depois"],
    ]) {
      expect(en).toContain(e); expect(en).not.toContain(p);
      expect(pt).toContain(p); expect(pt).not.toContain(e);
    }
  });

  it("as palavras soltas que só o motor traduzia: a stack de pé, o menu Pair e o Run da barra de estado", async () => {
    const { stackCount } = await import("../src/features/stack");
    const { translator } = await import("../src/app/i18n");
    const { SHELL_MESSAGES } = await import("../src/features/shell.messages");
    const { RUN_MESSAGES } = await import("../src/features/runner/ui/messages");
    const words = (locale: string) => { store().layoutStore.locale = locale; return [stackCount(2), translator(SHELL_MESSAGES)("menu_Pair"), translator(RUN_MESSAGES)("stRun")]; };
    expect(words("en")).toEqual(["▶ 2 services", "Pair", "Run"]);
    expect(words("ptAO")).toEqual(["▶ 2 serviços", "Par", "Executar"]);
  });

  it("um texto já desenhado não muda, em nenhuma das línguas", async () => {
    const { services } = await import("../src/app/services");
    for (const locale of ["en", "ptAO"]) {
      store().layoutStore.locale = locale;
      const d = document.createElement("div");
      d.innerHTML = '<b title="Actualizar">Tarefas</b><i title="Refresh">Tasks</i>';
      const before = d.innerHTML;
      services.i18n!.markKeys(d);
      expect(d.innerHTML).toBe(before);
    }
  });
});

describe("textos que ficavam em inglês com a interface em português (2026-12-27)", () => {
  it("o aviso do tecto de autonomia e o título do separador da equipa", async () => {
    const { setMode } = await import("../src/features/codev");
    const { HARN, openTeam } = await import("../src/features/team");
    const toasts = toastSpy();
    HARN.ceiling = "assist";
    for (const [locale, notice, title] of [
      ["en", "This project's harness caps autonomy at Assisted", "Team & harness"],
      ["ptAO", "O harness deste projecto limita a autonomia a Assistido", "Equipa e harness"],
    ]) {
      store().layoutStore.locale = locale;
      setMode("auto");
      expect(toasts).toHaveBeenLastCalledWith(notice);
      tabs().closeTab("team");
      openTeam();
      expect(tabs().tabOf("team")!.title).toBe(title);
    }
  });

  it("o aviso ao mudar de modo", async () => {
    const { setMode } = await import("../src/features/codev");
    const { HARN } = await import("../src/features/team");
    const toasts = toastSpy();
    HARN.ceiling = "auto";
    for (const [locale, assist, manual] of [["en", "Assisted mode", "Manual mode"], ["ptAO", "Modo Assistido", "Modo Manual"]]) {
      store().layoutStore.locale = locale;
      setMode("assist");
      expect(toasts).toHaveBeenLastCalledWith(assist);
      setMode("manual");
      expect(toasts).toHaveBeenLastCalledWith(manual);
    }
  });

  it("o painel dos plugins de curso", async () => {
    const LM = await import("../src/features/learn");
    const panel = (): string => { LM.ltOnboard(1); return document.querySelector("#onb .onb-plug")!.textContent!; };
    store().layoutStore.locale = "ptAO";
    const b = serve(w as never, [rustCourse()], [plugin("rust", "Rust")]);
    try {
      LM.ltOnboard(1);
      await vi.waitFor(() => expect(b.calls.some(([c]) => c === "get_course")).toBe(true));
      const pt = panel();
      for (const p of ["Plugins de curso", "Instalar", "Qualquer pessoa pode publicar um curso: cria um com dxt plugin new"]) expect(pt).toContain(p);
      expect(pt).not.toMatch(/Course plugins|Install\b|Anyone/);
      store().layoutStore.locale = "en";
      const en = panel();
      for (const e of ["Course plugins", "Install", "Anyone can publish a course: create one with dxt plugin new and push it to GitHub."]) expect(en).toContain(e);
    } finally {
      delete (w as unknown as Record<string, unknown>).__TAURI__;
      store().layoutStore.locale = "ptAO";
      expect(panel()).toContain("Na app de desktop instalam-se mais linguagens"); // no browser
      document.getElementById("onb")?.remove();
    }
  });
});
