// A vista dos recursos das worktrees (fase 10b): o domínio (a forma do backend, a ordem, o que impede remover, o que
// pode ser limpo), o caso de uso com um backend e um humano falsos (remover e adormecer mostram o comando exacto e só
// correm aprovados; o que o Rust devolve chega à frase) e a cadeia real (a paleta, o modal, remover pelo diálogo de
// aprovação partilhado e o IPC falso).
import { afterEach, expect, test } from "vitest";
import { canSleep, fmtBytes, idleDays, ordered, parseOverview, removeBlocks, stale, totals } from "../src/features/worktrees/domain/resources";
import { makeResources, nameOf } from "../src/features/worktrees/application/resources-service";
import { renderResources } from "../src/features/worktrees/ui/resources-view";
import { translator } from "../src/app/i18n";
import { RESOURCES_MESSAGES } from "../src/features/worktrees/application/resources-messages";
import { bootApp } from "./harness";

const t = translator(RESOURCES_MESSAGES);
const DAY = 86_400_000;
const NOW = 100 * DAY;

const ITEM = (over: Record<string, unknown> = {}) => ({
  path: "/data/worktrees/abc/DX-1", branch: "dx-1", head: "0123456789abcdef", main: false, locked: false, prunable: false,
  dirty: 0, lastCommitMs: NOW - 20 * DAY, lastChangeMs: NOW - 30 * DAY, size: { bytes: 5 * 1024 * 1024, files: 40, partial: false },
  kind: "codev", key: "DX-1", issue: "DX-1", project: null, session: null, processes: [],
  remove: "git -C /w/app worktree remove -- /data/worktrees/abc/DX-1", ...over,
});
const OVERVIEW = {
  measured: true,
  items: [
    ITEM({ path: "/w/app", branch: "main", main: true, kind: "main", key: null, issue: null, remove: null, size: { bytes: 1000, files: 3, partial: false }, lastChangeMs: NOW }),
    ITEM(),
    ITEM({
      path: "/data/agent-worktrees/abc/claude-1", branch: "agent/claude-1", kind: "agent", key: "claude-1", issue: null, size: { bytes: 900 * 1024 * 1024, files: 9, partial: true },
      processes: [{ pid: 42, start: 7, command: "claude --resume", rssKb: 2048 }], remove: "git -C /w/app worktree remove -- /data/agent-worktrees/abc/claude-1",
    }),
    ITEM({ path: "/tmp/mine", branch: null, kind: "other", key: null, issue: null, dirty: 2, remove: "git -C /w/app worktree remove -- /tmp/mine" }),
  ],
};

test("the backend's shape, the order, what blocks a removal and what can be cleaned up", () => {
  const o = parseOverview(OVERVIEW)!;
  expect(ordered(o.items).map((i) => i.kind)).toEqual(["main", "agent", "codev", "other"]);
  const [main, codev, agent, other] = o.items;
  expect(removeBlocks(main)).toEqual(["main"]);
  expect(removeBlocks(codev)).toEqual([]);
  expect(removeBlocks(agent)).toEqual(["processes"]);
  expect(removeBlocks(other)).toEqual(["dirty"]);
  expect(removeBlocks({ ...codev, session: "s1" })).toEqual(["session"]);
  expect(canSleep(agent) && !canSleep(codev) && !canSleep(main)).toBe(true);
  expect(idleDays(codev, NOW)).toBe(20);
  expect(stale(codev, NOW) && !stale(other, NOW) && !stale(agent, NOW) && !stale(main, NOW)).toBe(true);
  expect(stale(codev, NOW - 10 * DAY)).toBe(false);
  expect(totals(o.items)).toMatchObject({ processes: 1, rssKb: 2048, partial: true });
  expect(fmtBytes(512)).toBe("512 B");
  expect(fmtBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  expect(fmtBytes(900 * 1024 * 1024)).toBe("900 MB");
  expect(nameOf(other)).toBe("mine");
  expect(nameOf(codev)).toBe("DX-1");
  expect(parseOverview({ items: [{ path: 1 }] })!.items).toEqual([]);
  expect(parseOverview(null)).toBeNull();
});

function fake(approve = true, removeAnswer: unknown = { removed: true, dirty: [] }) {
  const calls: unknown[][] = [];
  const asked: { title: string; command: string; list?: { items: string[]; note?: string } }[] = [];
  const svc = makeResources({
    backend: {
      available: () => true,
      overview: async (root) => (calls.push(["overview", root]), OVERVIEW),
      remove: async (root, path, command, at) => (calls.push(["remove", root, path, command, at]), removeAnswer),
      sleep: async (root, path, targets) => (calls.push(["sleep", root, path, targets]), { stopped: [42], remaining: [], skipped: [] }),
    },
    workspace: { root: () => "/w/app" },
    human: { approve: async (r) => (asked.push(r), { approved: approve, decidedAt: 77 }) },
    copy: t,
  });
  return { svc, calls, asked };
}

test("remove and sleep show the exact command and run only when approved", async () => {
  const f = fake();
  await f.svc.refresh();
  expect(await f.svc.remove("/data/worktrees/abc/DX-1")).toEqual({ ok: true, message: "Removed: DX-1 (its branch stays)" });
  expect(f.asked[0]).toMatchObject({ title: "Remove the worktree DX-1", command: "git -C /w/app worktree remove -- /data/worktrees/abc/DX-1" });
  expect(f.asked[0].list?.note).toBe("The folder (5.0 MB) goes; the branch dx-1 stays.");
  expect(f.calls[1]).toEqual(["remove", "/w/app", "/data/worktrees/abc/DX-1", "git -C /w/app worktree remove -- /data/worktrees/abc/DX-1", 77]);
  // the blocked ones never reach the dialog
  expect(await f.svc.remove("/tmp/mine")).toEqual({ ok: false, error: t("bDirty") });
  expect(await f.svc.remove("/w/app")).toEqual({ ok: false, error: t("bMain") });
  expect(f.asked.length).toBe(1);

  expect(await f.svc.sleep("/data/agent-worktrees/abc/claude-1")).toEqual({ ok: true, message: "Asleep: 1 processes stopped in claude-1" });
  expect(f.asked[1].command).toBe("kill -TERM 42  # claude --resume");
  expect(f.asked[1].list?.items).toEqual(["42  claude --resume  (2.0 MB)"]);
  expect(f.calls.find((c) => c[0] === "sleep")).toEqual(["sleep", "/w/app", "/data/agent-worktrees/abc/claude-1", [{ pid: 42, start: 7 }]]);
  expect(await f.svc.sleep("/data/worktrees/abc/DX-1")).toMatchObject({ ok: false }); // nothing runs there

  const no = fake(false);
  await no.svc.refresh();
  expect(await no.svc.remove("/data/worktrees/abc/DX-1")).toMatchObject({ ok: false, cancelled: true });
  expect(no.calls.map((c) => c[0])).toEqual(["overview"]);

  const kept = fake(true, { removed: false, dirty: ["a.txt"] });
  await kept.svc.refresh();
  expect(await kept.svc.remove("/data/worktrees/abc/DX-1")).toEqual({ ok: false, error: "Kept: DX-1 has uncommitted changes (a.txt)" });
});

test("the view: the totals, whose each one is, the reason a button is off", () => {
  document.body.innerHTML = `<div>${renderResources(parseOverview(OVERVIEW), t, NOW)}</div>`;
  expect(document.querySelector(".wt-res-sum")?.textContent).toContain("4 worktrees · at least ");
  expect(document.querySelector(".wt-res-sum")?.textContent).toContain("1 processes · 2.0 MB in memory");
  const items = [...document.querySelectorAll(".wt-res-item")];
  expect(items.map((i) => i.getAttribute("data-path"))).toEqual(["/w/app", "/data/agent-worktrees/abc/claude-1", "/data/worktrees/abc/DX-1", "/tmp/mine"]);
  expect(items[0].querySelector("[data-action]")).toBeNull(); // the main one has no buttons
  const agent = items[1];
  expect((agent.querySelector("[data-action='worktrees:res-remove']") as HTMLButtonElement).disabled).toBe(true);
  expect(agent.querySelector(".wt-why")?.textContent).toBe(t("bProcesses"));
  expect((agent.querySelector("[data-action='worktrees:res-sleep']") as HTMLButtonElement).disabled).toBe(false);
  expect(agent.textContent).toContain("claude --resume");
  const codev = items[2];
  expect(codev.querySelector(".wt-stale")).not.toBeNull();
  expect(codev.textContent).toContain("issue DX-1");
  expect(codev.textContent).toContain("20 days without activity");
  expect(items[3].textContent).toContain("detached at 0123456789");
  document.body.innerHTML = renderResources(null, t, NOW);
  expect(document.body.textContent).toContain(t("measuring"));
});

let W: (Window & { __TAURI__?: unknown; DXR?: unknown }) | null = null;
afterEach(() => {
  if (W) {
    delete W.__TAURI__;
    delete W.DXR;
  }
  W = null;
});

test("in the app chain: the palette, the modal and removing through the approval dialog and the IPC", async () => {
  W = (await bootApp()) as unknown as Window & { __TAURI__?: unknown; DXR?: unknown };
  const M = await import("../src/features/worktrees/index");
  const { hasAction } = await import("../src/app/actions");
  expect(["res-refresh", "res-close", "res-remove", "res-sleep"].every((a) => hasAction(`worktrees:${a}`))).toBe(true);
  const labels = ((W as unknown as { CMD: [string][] }).CMD ?? []).map((c) => c[0]);
  expect(labels).toContain("Worktrees: Manage Worktrees…");
  expect(await M.openResources()).toBe(false); // no browser
  const calls: [string, Record<string, unknown> | undefined][] = [];
  W.__TAURI__ = {
    core: {
      invoke: async (cmd: string, args?: Record<string, unknown>) => {
        calls.push([cmd, args]);
        return cmd === "worktrees_overview" ? OVERVIEW : { removed: true, dirty: [] };
      },
    },
  };
  W.DXR = { root: "/w/app" };
  expect(await M.openResources()).toBe(true);
  const modal = document.getElementById("wt-res")!;
  expect(modal.querySelectorAll(".wt-res-item").length).toBe(4);
  (modal.querySelector("[data-action='worktrees:res-remove'][data-on='/data/worktrees/abc/DX-1']") as HTMLElement)
    .dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 0));
  const dlg = document.getElementById("approval")!;
  expect(dlg.textContent).toContain("git -C /w/app worktree remove -- /data/worktrees/abc/DX-1");
  (dlg.querySelector("#appr-ok") as HTMLButtonElement).click();
  for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0));
  const rm = calls.find((c) => c[0] === "worktree_remove")!;
  expect(rm[1]).toMatchObject({ root: "/w/app", path: "/data/worktrees/abc/DX-1", command: "git -C /w/app worktree remove -- /data/worktrees/abc/DX-1" });
  expect(typeof rm[1]?.decidedAt).toBe("number");
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(modal.classList.contains("show")).toBe(false);
});
