// ADR-0011 C2g1/C2g2: a equipa, o Learning Track, o guia do gitflow e o «Co-Dev run» nascem na língua da interface, sem passar pelo motor de
// tradução (lê-se o markup tal como a feature o escreve). O que vai para o modelo e para o `harness.toml` não muda.
import { beforeEach, describe, expect, it } from "vitest";
import { bootApp } from "./harness";

type W = Window & { LOCALE: string; RP: Record<string, () => void>; FS: Record<string, { content: string }>; ROOT: string };
let w: W;
beforeEach(async () => { w = (await bootApp()) as unknown as W; });

const team = async (locale: string): Promise<string> => {
  w.LOCALE = locale;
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
    w.LOCALE = "en"; const en = agentSys();
    w.LOCALE = "ptAO"; expect(agentSys()).toBe(en);
  });
});

describe("Learning Track", () => {
  const levels = async (locale: string): Promise<string> => {
    w.LOCALE = locale;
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
  const pane = (locale: string): string => { w.LOCALE = locale; w.RP.scm(); return document.getElementById("pane-scm")!.textContent ?? ""; };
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
    const text = (l: string): string => { w.LOCALE = l; const d = document.createElement("div"); d.innerHTML = renderHarness(st, "m", 7_200_000); return d.textContent ?? ""; };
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
