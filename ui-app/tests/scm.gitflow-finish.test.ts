import { describe, expect, it, vi } from "vitest";
import { finishPlan } from "../src/features/scm/domain/gitflow";
import { finishBranch, type FinishDeps } from "../src/features/scm/application/gitflow-finish";
import { SCM_ENGINE_MESSAGES } from "../src/features/scm/application/messages";
import { fixedCopy } from "../src/app/i18n-copy";

const all = (b: string): boolean => ["main", "develop", "feature/x", "release/1-2-0"].includes(b);
function deps(o: Partial<FinishDeps> = {}) {
  const toast = vi.fn(), record = vi.fn(async () => undefined), finish = vi.fn(() => ({ h: "pending", m: "", done: Promise.resolve(true) }));
  const d: FinishDeps = {
    root: () => "/p", branch: () => "feature/x", exists: all, finish, approve: vi.fn(async () => ({ approved: true, reason: "", decidedAt: 1 })),
    audit: { record }, toast, copy: fixedCopy(SCM_ENGINE_MESSAGES.en), ...o,
  };
  return { d, toast, record, finish };
}

describe("acabar um ramo de gitflow", () => {
  it("o plano: uma feature entra no develop; uma release no main com a tag e depois no develop", () => {
    expect(finishPlan("feature/x", all).commands).toEqual(["git checkout develop", "git merge --no-ff feature/x", "git branch -d feature/x"]);
    expect(finishPlan("release/1-2-0", all)).toMatchObject({ into: ["main", "develop"], tag: "v1-2-0", missing: null });
    expect(finishPlan("hotfix/1", (b) => b !== "main").into).toEqual(["master", "develop"]);
    expect(finishPlan("feature/x", (b) => b !== "develop").missing).toBe("develop");
  });
  it("pergunta com os comandos, corre, e só diz o resultado quando o git acabou", async () => {
    let end!: (ok: boolean) => void;
    const { d, toast, record } = deps({ finish: () => ({ h: "pending", m: "", done: new Promise((r) => { end = r; }) }) });
    const going = finishBranch(d);
    await vi.waitFor(() => expect(end).toBeDefined());
    expect(d.approve).toHaveBeenCalledWith(expect.objectContaining({ title: "Merge feature/x into develop and delete feature/x", destructive: true }));
    expect(toast).not.toHaveBeenCalled();
    end(true);
    expect(await going).toBe(true);
    expect(toast).toHaveBeenCalledWith("feature/x merged into develop and deleted");
    expect(record.mock.calls.map((c) => (c as unknown as [string, { outcome?: string }])[1].outcome)).toEqual(["sent", "ok"]);
  });
  it("um passo que falhou não se anuncia como feito", async () => {
    const { d, toast } = deps({ finish: () => ({ h: "pending", m: "", done: Promise.resolve(false) }) });
    expect(await finishBranch(d)).toBe(false);
    expect(toast).not.toHaveBeenCalled(); // quem parou já disse porquê
  });
  it("sem develop, fora de um ramo de gitflow, ou recusado: não corre nada", async () => {
    for (const o of [{ exists: (b: string) => b !== "develop" }, { branch: () => "main" }]) {
      const { d, toast, finish } = deps(o);
      expect(await finishBranch(d)).toBe(false);
      expect(d.approve).not.toHaveBeenCalled(); expect(finish).not.toHaveBeenCalled(); expect(toast).toHaveBeenCalledTimes(1);
    }
    const { d, finish } = deps({ approve: async () => ({ approved: false, reason: "", decidedAt: 1 }) });
    expect(await finishBranch(d)).toBe(false);
    expect(finish).not.toHaveBeenCalled();
  });
});
