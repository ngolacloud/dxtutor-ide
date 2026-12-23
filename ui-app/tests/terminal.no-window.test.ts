import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";

/* ADR-0011, U7p23: o `run`, o `runTask` e o `promptHTML` saíram do window, e o PairCode decora o terminal por uma porta
   (`shareTerminal`) em vez de os reescrever. */
type Terminal = typeof import("../src/features/terminal");
let w: any;
let T: Terminal;
let services: typeof import("../src/app/services").services;
const lines = () => [...document.querySelectorAll("#term .line:not(#inputwrap)")].map((l) => l.textContent ?? "");
const enter = (v: string) => {
  const c = document.getElementById("cmd") as HTMLInputElement;
  c.value = v;
  c.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
};
beforeEach(async () => {
  w = await bootApp();
  T = await import("../src/features/terminal");
  ({ services } = await import("../src/app/services"));
  T.newInput();
});
afterEach(() => { vi.restoreAllMocks(); });

describe("o terminal fora do window", () => {
  it("nenhum dos três nomes lá está", () => {
    expect(["run", "runTask", "promptHTML"].filter((n) => w[n] !== undefined)).toEqual([]);
  });

  it("runTask abre o painel do terminal e corre o comando (partido desde a U7p17)", () => {
    const panel = vi.spyOn(services.shell!, "setPanelTab");
    T.runTask("echo ola");
    expect(panel).toHaveBeenCalledWith("terminal");
    expect(lines().some((l) => l.endsWith("echo ola"))).toBe(true);
  });

  it("as pontes do Testing, do Codebase, do Ops e do Vault correm pelo registo", async () => {
    const run = vi.spyOn(services.terminal!, "runTask").mockResolvedValue(7);
    const [testing, codebase, ops, vault] = await Promise.all([
      import("../src/features/testing/infrastructure/legacy-bridge"), import("../src/features/codebase/infrastructure/legacy-bridge"),
      import("../src/features/ops/infrastructure/legacy-bridge"), import("../src/features/vault/infrastructure/legacy-bridge"),
    ]);
    testing.runTask("a");
    codebase.runInTerminal("b");
    await expect(ops.runInTerminal("c")).resolves.toBe(7);
    await expect(vault.runInTerminal("d", { addr: "x", namespace: null }, "l")).resolves.toBe(7);
    expect(run.mock.calls.map((c) => c[0])).toEqual(["a", "b", "c", "d"]);
  });
});

describe("a porta do PairCode por cima da do desktop", () => {
  it("o Enter e o prompt passam pela partilha, que recebe a versão desktop e decide", async () => {
    const { desktopPorts } = await import("../src/app/desktop");
    const real = vi.fn();
    desktopPorts.terminal = { run: real, termExec: vi.fn(), promptHTML: () => "real$" };
    let blocked = true;
    T.shareTerminal({ run: (raw, next) => (blocked ? "blocked" : next(raw)), promptHTML: (next) => "par:" + next() });
    expect(T.promptHTML()).toBe("par:real$");
    enter("ls");
    expect(real).not.toHaveBeenCalled();
    blocked = false;
    enter("ls");
    expect(real).toHaveBeenCalledTimes(1);
    expect(real.mock.calls[0][0]).toBe("ls");
    desktopPorts.terminal = undefined;
  });
});
