/* ADR-0017 D3: o Co-Dev nunca responde sem ferramentas em silêncio. O domínio (a acção de cada razão, uma vez por
   conversa, «o ficheiro não existe»), a vista (a razão, o botão, o escape) e, com a app arrancada no browser, a razão
   dita uma vez antes da resposta e o `/backlog`, `/project`… que dizem porque não correm aqui. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { engineFix, isMissingFileError, makeNoticeOnce, parseEngineReason, reasonFor } from "../src/features/codev/domain/engine-reason";
import { CODEV_ENGINE_REASON_MESSAGES } from "../src/features/codev/ui/engine-reason-messages";
import { engineReasonHtml, projectNeedsBacklogHtml, projectsHomeHtml } from "../src/features/codev/ui/engine-reason-view";
import { translator } from "../src/app/i18n";
import { bootApp, store } from "./harness";

const t = translator(CODEV_ENGINE_REASON_MESSAGES);

describe("engine reason: domínio", () => {
  it("cada razão tem a acção que a resolve; o browser não tem nenhuma", () => {
    expect(engineFix("provider")).toBe("pickModel");
    expect(engineFix("tools")).toBe("pickModel");
    expect(engineFix("legacy")).toBe("useAgent");
    expect(engineFix("folder")).toBe("openFolder");
    expect(engineFix("browser")).toBeNull();
    expect(parseEngineReason("legacy")).toBe("legacy");
    expect(parseEngineReason("rm -rf")).toBeNull();
  });

  it("ADR-0010: sem pasta e com um agente da conta, só se pede a pasta (nada pelo modelo com chave)", () => {
    expect(reasonFor("folder", "claude-code")).toBe("accountFolder");
    expect(reasonFor("folder", null)).toBe("folder"); // the keyed agent: it may still create the project
    expect(reasonFor("browser", "claude-code")).toBe("browser");
    expect(reasonFor("provider", "claude-code")).toBe("provider");
    expect(engineFix("accountFolder")).toBe("openFolder");
    expect(parseEngineReason("accountFolder")).toBe("accountFolder");
  });

  it("diz-se uma vez por razão, e a nova conversa volta a dizer", () => {
    const n = makeNoticeOnce();
    expect(n.first("provider")).toBe(true);
    expect(n.first("provider")).toBe(false);
    expect(n.first("tools")).toBe(true);
    n.reset();
    expect(n.first("provider")).toBe(true);
  });

  it("só «não existe» quer dizer que o rascunho do backlog falta", () => {
    expect(isMissingFileError("cannot read `/p/.dxtutor/backlog.json`: No such file or directory (os error 2)")).toBe(true);
    expect(isMissingFileError("The system cannot find the file specified. (os error 2)")).toBe(true);
    expect(isMissingFileError("`/etc/x` is outside the folders you opened")).toBe(false);
    expect(isMissingFileError("Permission denied (os error 13)")).toBe(false);
  });

  it("os catálogos têm as mesmas chaves nas duas línguas", () => {
    expect(Object.keys(CODEV_ENGINE_REASON_MESSAGES.ptAO)).toEqual(Object.keys(CODEV_ENGINE_REASON_MESSAGES.en));
  });
});

describe("engine reason: vista", () => {
  it("a razão com o botão que a resolve, e os parâmetros escapados", () => {
    const h = engineReasonHtml(t, "provider", { provider: "<Mistral>", command: "/backlog" });
    expect(h).toContain("<b>/backlog</b> runs in the Co-Dev with tools.");
    expect(h).toContain("&lt;Mistral&gt;");
    expect(h).not.toContain("<Mistral>");
    expect(h).toContain('data-action="engine-fix" data-on="provider"');
    expect(h).toContain("Choose a model");
    expect(engineReasonHtml(t, "browser")).not.toContain("data-action");
    expect(engineReasonHtml(t, "legacy")).toContain("Use the agent");
    expect(engineReasonHtml(t, "folder")).toContain("Open Folder…");
    const a = engineReasonHtml(t, "accountFolder", { command: "/backlog" });
    expect(a).toContain("the agent of your account");
    expect(a).toContain('data-action="engine-fix" data-on="accountFolder"');
    expect(a).toContain("Open Folder…");
    expect(engineReasonHtml(t, "tools", { model: "gemma2:2b" })).toContain("<b>gemma2:2b</b> does not call tools");
  });

  it("o /project sem backlog escreve o /backlog no compositor; a pasta dos projectos diz se está autorizada", () => {
    const b = projectNeedsBacklogHtml(t, ".dxtutor/backlog.json");
    expect(b).toContain("<code>.dxtutor/backlog.json</code>");
    expect(b).toContain('data-action="engine-prefill" data-on="/backlog "');
    const h = projectsHomeHtml(t, { path: "/home/a/<P>", granted: true, chosen: true });
    expect(h).toContain("<code>/home/a/&lt;P&gt;</code>");
    expect(h).toContain("allowed");
    expect(h).toContain('data-action="engine-home-reset"');
    const d = projectsHomeHtml(t, { path: "/home/a/Projects", granted: false, chosen: false });
    expect(d).toContain("asks on the first project");
    expect(d).not.toContain("engine-home-reset");
    expect(projectsHomeHtml(t, null)).toContain("the default (~/Projects");
  });
});

describe("engine reason: na app, no browser", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the window of the harness' app
  let w: any;
  beforeEach(async () => {
    vi.useFakeTimers();
    w = await bootApp();
    store().agentStore.provider = "claude";
    (await import("../src/app/store")).agentStore.providers.claude.on = true;
    store().agentStore.sampler = vi.fn(async () => ({ text: "resposta" }));
  });
  afterEach(() => vi.useRealTimers());

  const reasons = (): Element[] => [...document.querySelectorAll("#ag-msgs .cdv-engine-reason")];

  it("a razão diz-se uma vez por conversa, a seguir à mensagem e antes da resposta", async () => {
    const p = (await import("../src/features/codev")).handlePrompt("explica este ficheiro");
    await vi.runAllTimersAsync();
    await p;
    expect(reasons()).toHaveLength(1);
    expect(reasons()[0].textContent).toContain("browser preview");
    const msgs = document.getElementById("ag-msgs")!.textContent!;
    expect(msgs.indexOf("explica este ficheiro")).toBeLessThan(msgs.indexOf("browser preview"));
    expect(msgs.split("explica este ficheiro")).toHaveLength(2); // the message is shown once
    expect(store().agentStore.sampler).toHaveBeenCalledTimes(1);

    const q = (await import("../src/features/codev")).handlePrompt("e agora?");
    await vi.runAllTimersAsync();
    await q;
    expect(reasons()).toHaveLength(1);
  });

  it("o /backlog e o /debug dizem que correm no agente e a razão (no browser, sem botão)", async () => {
    (await import("../src/features/codev")).handlePrompt("/backlog uma loja");
    (await import("../src/features/codev")).handlePrompt("/debug o total");
    await vi.runAllTimersAsync();
    const r = reasons().map((e) => e.textContent);
    expect(r[0]).toContain("/backlog runs in the Co-Dev with tools.");
    expect(r[1]).toContain("/debug runs in the Co-Dev with tools.");
    expect(r[0]).toContain("browser preview");
    expect(document.querySelector('#ag-msgs [data-action="engine-fix"]')).toBeNull();
    expect(document.getElementById("ag-msgs")!.textContent).not.toContain("need the desktop app");
  });

  it("sem pasta na app, o /reverse pede que a abras e não cria nenhuma; o /spec continua a poder criá-la", async () => {
    const { agentGateway } = await import("../src/features/codev/infrastructure/agent-gateway");
    const { autoProjectGateway } = await import("../src/features/codev/infrastructure/auto-project");
    const missing = vi.spyOn(agentGateway, "missing").mockReturnValue("folder");
    const intent = vi.spyOn(autoProjectGateway, "intent").mockResolvedValue({ project: true, name: "p", source: "guess" });
    const create = vi.spyOn(autoProjectGateway, "create").mockRejectedValue(new Error("nada se cria no teste"));
    try {
      const { handlePrompt } = await import("../src/features/codev");
      handlePrompt("/reverse a facturação");
      await vi.runAllTimersAsync();
      expect(create).not.toHaveBeenCalled();
      expect(intent).not.toHaveBeenCalled();
      expect(reasons()).toHaveLength(1);
      expect(reasons()[0].textContent).toContain("/reverse runs in the Co-Dev with tools.");
      expect(reasons()[0].querySelector('[data-action="engine-fix"][data-on="folder"]')).not.toBeNull();
      expect(store().agentStore.sampler).not.toHaveBeenCalled();
      handlePrompt("/spec uma loja");
      await vi.runAllTimersAsync();
      expect(create).toHaveBeenCalledTimes(1);
    } finally {
      missing.mockRestore(); intent.mockRestore(); create.mockRestore();
    }
  });

  it("the commands with two names reach the same place with either one", async () => {
    const all = ["/plan pages", "/plano páginas", "/revert", "/reverter", "/resume", "/retomar", "/commands", "/comandos"];
    const { handlePrompt } = await import("../src/features/codev");
    for (const q of all) handlePrompt(q);
    await vi.runAllTimersAsync();
    const r = reasons().map((e) => e.textContent);
    expect(r).toHaveLength(all.length);
    all.forEach((q, i) => expect(r[i]).toContain(`${q.split(" ")[0]} runs in the Co-Dev with tools.`));
    expect(store().agentStore.sampler).not.toHaveBeenCalled();
  });
});
