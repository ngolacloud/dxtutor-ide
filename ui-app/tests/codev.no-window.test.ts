import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";

/* ADR-0011, U7p24: a conversa, o modo e os provedores do Co-Dev saíram do window. Quem avalia depois importa-os; as pontes
   e quem avalia antes chamam `services.codev` no acto, e os provedores são do `agentStore`. */
let w: any;
let C: typeof import("../src/features/codev");
let services: typeof import("../src/app/services").services;
let agentStore: typeof import("../src/app/store").agentStore;
beforeEach(async () => {
  w = await bootApp();
  C = await import("../src/features/codev");
  ({ services } = await import("../src/app/services"));
  ({ agentStore } = await import("../src/app/store"));
});
afterEach(() => { vi.restoreAllMocks(); });

describe("o Co-Dev fora do window", () => {
  it("nenhum dos nomes lá está", () => {
    const names = ["user", "card", "ask", "handlePrompt", "liveChat", "focusAgent", "PROV", "updateAgentUI", "setMode", "codevAgentStory", "codevAgentAvailable"];
    expect(names.filter((n) => w[n] !== undefined)).toEqual([]);
  });

  it("os provedores são um só objecto, e mudar um pinta o cabeçalho", async () => {
    const { prov } = await import("../src/core");
    expect(prov()).toBe(agentStore.providers);
    expect(Object.keys(agentStore.providers)).toEqual(["claude", "gemini", "codex", "ollama"]);
    agentStore.providers.claude.model = "outro-modelo";
    agentStore.providerChanged("claude");
    expect(document.getElementById("ag-model-l")!.textContent).toContain("outro-modelo");
  });

  it("o botão do modo passa pelo tecto do harness do projecto", () => {
    const click = (m: string) => document.querySelector<HTMLElement>(`#modebar [data-on="${m}"]`)!.click();
    agentStore.mode = "manual";
    const ceiling = services.team!.HARN.ceiling;
    try {
      services.team!.HARN.ceiling = "assist";
      click("auto");
      expect(agentStore.mode).toBe("manual");
      click("assist");
      expect(agentStore.mode).toBe("assist");
    } finally { services.team!.HARN.ceiling = ceiling; }
  });

  it("as pontes do quadro, do Code review, do painel, do Project, da paleta de salto e do explorador chamam-no pelo registo", async () => {
    const codev = services.codev!;
    const focus = vi.spyOn(codev, "focusAgent").mockImplementation(() => undefined);
    const prompt = vi.spyOn(codev, "handlePrompt").mockImplementation((() => undefined) as never);
    const live = vi.spyOn(codev, "liveChat").mockImplementation((() => undefined) as never);
    const story = vi.spyOn(codev, "agentStory").mockImplementation((() => null) as never);
    vi.spyOn(codev, "agentAvailable").mockReturnValue(true);
    const [board, review, project, jump, explorer] = await Promise.all([
      import("../src/features/board/infrastructure/legacy-bridge"), import("../src/features/codereview/infrastructure/legacy-bridge"),
      import("../src/features/project/infrastructure/legacy-bridge"), import("../src/features/jump/infrastructure/legacy-bridge"),
      import("../src/features/explorer-menu/infrastructure/legacy-bridge"),
    ]);
    board.focusAgent(); review.focusAgent(true); jump.focusCodev(); explorer.bridge.focusChat();
    expect(focus).toHaveBeenCalledTimes(4);
    board.handlePrompt("/a"); explorer.bridge.sendPrompt("/b");
    expect(prompt.mock.calls.map((c) => c[0])).toEqual(["/a", "/b"]);
    review.liveChat("c");
    expect(live).toHaveBeenCalledWith("c");
    expect([board.agentAvailable(), project.codev.available()]).toEqual([true, true]);
    board.agentStory({ id: "1", title: "t", type: "feature", pts: 1 });
    project.codev.work({ key: "P-1", title: "t", kind: "bug", points: 2, description: "", acceptance: [] } as never, { dod: [] } as never);
    expect(story.mock.calls.map((c) => (c[0] as { id: string }).id)).toEqual(["1", "P-1"]);
    expect(board.provs()).toBe(agentStore.providers);
  });
});
