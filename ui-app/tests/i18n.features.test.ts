// ADR-0011 C2g1/C2g2: a equipa, o Learning Track, o guia do gitflow e o «Co-Dev run» nascem na língua da interface, sem passar pelo motor de
// tradução (lê-se o markup tal como a feature o escreve). O que vai para o modelo e para o `harness.toml` não muda.
import { beforeEach, describe, expect, it } from "vitest";
import { bootApp, store } from "./harness";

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
  it("o nome e o papel seguem a língua da interface; o pedido ao modelo, o avatar e o harness.toml não mudam", async () => {
    const { AGENTS, agentSys } = await import("../src/features/team");
    const { agentStore } = await import("../src/app/store/agent");
    agentStore.persona = "arq";
    const seen = (l: string) => { store().layoutStore.locale = l; return { names: [AGENTS.arq.n, AGENTS.db.n, AGENTS.ops.n, AGENTS.db.d], av: Object.values(AGENTS).map((a) => a.av).join(""), sys: agentSys() }; };
    const en = seen("en"), pt = seen("ptAO");
    expect(en.names).toEqual(["Architect", "Database", "Platform", "Schema, migrations and indexes"]);
    expect(pt.names).toEqual(["Arquitecto", "Base de dados", "Plataforma", "Esquema, migrações e índices"]);
    expect(en.av).toBe(pt.av);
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
