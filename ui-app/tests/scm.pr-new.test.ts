import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, tabs as tabsApi, store } from "./harness";
import { blocked, chosenBase, defaultTitle, fileRow, type PrDraft, type PrOpened, type PrPlan } from "../src/features/scm/domain/pr-new";
import { makePrNew, type PrNewPort } from "../src/features/scm/application/pr-new";
import { renderPrNew } from "../src/features/scm/ui/pr-new-view";

/* UI phase 7b — «Create pull request» from the Source Control: the base (the remote's default or a stack on another pull
 * request), the title and body (drafted by the cheap model on request), and «Create»: planned again, approved with the
 * exact commands, audited before and with the result, run through the secret-scan guard. Pure domain, the use case with
 * fake ports, the view, and the real module chain with a fake IPC. */

function plan(o: Partial<PrPlan> = {}): PrPlan {
  return {
    branch: "feature/top", head: "c".repeat(40), remote: "origin", base: "feature/base",
    bases: [{ branch: "main", kind: "default", pr: null, ahead: 2 }, { branch: "feature/base", kind: "stack", pr: 12, ahead: 1 }],
    commits: [{ hash: "c".repeat(40), short: "ccccccc", subject: "feat: c on top of b" }], total: 1, files: ["A\tc.rs"], uncommitted: 0,
    existing: null, gh: { installed: true, version: "gh version 2.80.0", signedIn: true, notes: "" },
    commands: ["git push", "git branch --set-upstream-to", "gh pr create"], display: "git push …\ngh pr create --base 'feature/base' …",
    ...o,
  };
}
const OPENED: PrOpened = { number: 77, url: "https://github.com/o/r/pull/77", base: "feature/base", branch: "feature/top", head: "c".repeat(40), masked: 0, allowed: null };
const DRAFT: PrDraft = { title: "feat: add c", body: "## Summary\n- adds c", provider: "claude", model: "claude-haiku-5-5", commits: 1, cut: false, template: false, inputTokens: 1200, outputTokens: 80, costUsd: 0.0009 };

describe("domain", () => {
  it("starts with the subject of a single commit; with several, nothing", () => {
    expect(defaultTitle(plan())).toBe("feat: c on top of b");
    expect(defaultTitle(plan({ total: 2, commits: [...plan().commits, { hash: "d", short: "d", subject: "x" }] }))).toBe("");
  });

  it("says why «Create» cannot go, in order", () => {
    expect(blocked(plan(), "t", true)).toBe("prBusy");
    expect(blocked(null, "t", false)).toBe("prNoPlan");
    expect(blocked(plan({ existing: { number: 9, url: "u", title: "t", head: "feature/top", base: "main", draft: false } }), "t", false)).toBe("prExisting");
    expect(blocked(plan({ gh: { installed: false, version: "", signedIn: false, notes: "" } }), "t", false)).toBe("prGhMissing");
    expect(blocked(plan({ gh: { installed: true, version: "v", signedIn: false, notes: "" } }), "t", false)).toBe("prGhSignedOut");
    expect(blocked(plan(), "  ", false)).toBe("prNoTitle");
    expect(blocked(plan(), "Add c", false)).toBeNull();
  });

  it("names the chosen base and the file rows", () => {
    expect(chosenBase(plan())).toMatchObject({ kind: "stack", pr: 12 });
    expect(fileRow("M\tsrc/a.rs")).toEqual({ status: "M", path: "src/a.rs" });
    expect(fileRow("R100\told.rs\tnew.rs")).toEqual({ status: "R", path: "new.rs" });
  });
});

function fake(o: { plan?: (base: string | null, title: string) => PrPlan; create?: () => Promise<PrOpened>; approve?: boolean; auditFails?: boolean; model?: { provider: string; model: string } | null } = {}) {
  const calls: string[] = [], approvals: Array<{ title: string; command: string; scope?: string }> = [], audited: Array<Record<string, unknown>> = [], toasts: string[] = [];
  let created: unknown[] | null = null, guarded = 0, tabs = 0, changed = 0;
  const git: PrNewPort = {
    plan: async (_r, base, title) => { calls.push(`plan:${base}:${title}`); return (o.plan ?? (() => plan()))(base, title); },
    create: async (...a) => { calls.push("create"); created = a; return (o.create ?? (async () => OPENED))(); },
    draft: async (_r, base, provider, model) => { calls.push(`draft:${base}:${provider}:${model}`); return DRAFT; },
  };
  const x = makePrNew({
    git, root: () => "/w",
    model: () => (o.model === undefined ? { provider: "claude", model: "claude-opus-5-5" } : o.model),
    human: {
      approve: async (r) => { calls.push("approve"); approvals.push(r); return { approved: o.approve ?? true, reason: "", decidedAt: 1 }; },
      toast: (m) => toasts.push(m),
    },
    audit: { record: async (_r, e) => { calls.push(`audit:${(e as { outcome?: string }).outcome ?? "-"}`); audited.push(e as Record<string, unknown>); if (o.auditFails) throw new Error("no audit"); } },
    guard: async (f) => { guarded++; return f(); },
    openTab: () => { tabs++; },
    changed: async () => { changed++; },
    say: (k, p) => (p ? `${k} ${JSON.stringify(p)}` : k),
  });
  return { x, calls, approvals, audited, toasts, created: () => created, guarded: () => guarded, tabs: () => tabs, changed: () => changed };
}

describe("the use case", () => {
  it("opens the tab on the suggested base with the single commit's subject", async () => {
    const f = fake();
    await f.x.open();
    expect(f.tabs()).toBe(1);
    expect(f.calls).toEqual(["plan:null:"]);
    expect(f.x.state()).toMatchObject({ base: "feature/base", title: "feat: c on top of b", loading: false, error: null });
  });

  it("a slower, older plan never paints over a newer one", async () => {
    const waiting: Array<() => void> = [];
    const x = makePrNew({
      git: {
        plan: (_r, base) => new Promise<PrPlan>((res) => { const p = plan({ base: base ?? "feature/base" }); if (base === null) waiting.push(() => res(p)); else res(p); }),
        create: async () => OPENED, draft: async () => DRAFT,
      },
      root: () => "/w", model: () => null, human: { approve: async () => ({ approved: false, reason: "", decidedAt: 1 }), toast: () => undefined },
      audit: { record: async () => undefined }, guard: (f) => f(), openTab: () => undefined, changed: async () => undefined, say: (k) => k,
    });
    const first = x.load(); // base null: waits
    await x.setBase("main"); // answers at once
    expect(x.state().base).toBe("main");
    waiting.forEach((r) => r());
    await first;
    expect(x.state().base).toBe("main");
    expect(x.state().plan?.base).toBe("main");
  });

  it("✦ fills the title and body with the Co-Dev's provider and says what it used", async () => {
    const f = fake();
    await f.x.open();
    expect(await f.x.draftWithAi()).toBe(true);
    expect(f.calls).toContain("draft:feature/base:claude:claude-opus-5-5");
    expect(f.x.state()).toMatchObject({ title: "feat: add c", body: "## Summary\n- adds c", busy: null });
    expect(f.toasts[0]).toContain("prDrafted");
    expect(f.toasts[0]).toContain("claude-haiku-5-5");
    const none = fake({ model: null });
    await none.x.open();
    expect(await none.x.draftWithAi()).toBe(false);
    expect(none.toasts).toEqual(["aiNoModel"]);
  });

  it("«Create»: plans again with the final title, approves the exact commands, audits before and after, through the guard", async () => {
    const f = fake();
    await f.x.open();
    f.x.setTitle("Add c"); f.x.setBody("body"); f.x.setDraft(true);
    expect(await f.x.create()).toBe(true);
    expect(f.calls.slice(1, 6)).toEqual(["plan:feature/base:Add c", "approve", "audit:sent", "create", "audit:ok"]);
    expect(f.approvals[0]).toMatchObject({ title: expect.stringContaining("prApproveDraft"), command: plan().display });
    expect(f.audited[0]).toMatchObject({ action: "git.pr.create", command: plan().display, approved: true, outcome: "sent" });
    expect(f.created()).toEqual(["/w", "feature/base", "Add c", "body", true, plan().display]);
    expect(f.guarded()).toBe(1);
    expect(f.x.state().opened?.number).toBe(77);
    expect(f.toasts.at(-1)).toContain("prOpened");
    expect(f.changed()).toBe(1);
  });

  it("refused approval, a failed audit, or a pull request already open: nothing is pushed", async () => {
    const no = fake({ approve: false });
    await no.x.open();
    expect(await no.x.create()).toBe(false);
    expect(no.calls).not.toContain("create");
    expect(no.audited[0]).toMatchObject({ approved: false });
    expect(no.audited[0]!.outcome).toBeUndefined();

    const noAudit = fake({ auditFails: true });
    await noAudit.x.open();
    expect(await noAudit.x.create()).toBe(false);
    expect(noAudit.calls).not.toContain("create");
    expect(noAudit.toasts.at(-1)).toContain("notAudited");

    const existing = fake({ plan: () => plan({ existing: { number: 9, url: "u", title: "t", head: "feature/top", base: "main", draft: false } }) });
    await existing.x.open();
    expect(await existing.x.create()).toBe(false);
    expect(existing.calls).not.toContain("approve");
    expect(existing.toasts[0]).toContain("prExisting");

    const noTitle = fake({ plan: () => plan({ total: 2 }) });
    await noTitle.x.open();
    expect(noTitle.x.state().title).toBe("");
    expect(await noTitle.x.create()).toBe(false);
    expect(noTitle.toasts[0]).toBe('prNoTitle {"n":0}');
  });

  it("a backend refusal is audited as failed and shown", async () => {
    const f = fake({ create: async () => { throw new Error("the commands changed since they were approved\nmore"); } });
    await f.x.open();
    expect(await f.x.create()).toBe(false);
    expect(f.audited.map((a) => a.outcome)).toEqual(["sent", "failed"]);
    expect(f.x.state().error).toContain("changed since");
    expect(f.toasts.at(-1)).toBe('prFailed {"e":"the commands changed since they were approved"}');
  });
});

describe("the view", () => {
  const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}${JSON.stringify(p)}` : k);
  const st = (o: Record<string, unknown> = {}) => ({ plan: plan(), base: "feature/base", title: "", body: "", draft: false, loading: false, busy: null, error: null, opened: null, ...o }) as never;

  it("shows the bases, the stack note, the commits and the files, and why «Create» is off", () => {
    const d = document.createElement("div");
    d.innerHTML = renderPrNew(t, st(), true);
    const opts = [...d.querySelectorAll<HTMLOptionElement>('[data-action="gx-pr-base"] option')];
    expect(opts.map((o) => [o.value, o.selected])).toEqual([["main", false], ["feature/base", true]]);
    expect(d.textContent).toContain('prStackNote{"n":12,"k":1,"b":"feature/base"}');
    expect(d.textContent).toContain("feat: c on top of b");
    expect(d.querySelector(".pr-st-A")).not.toBeNull();
    const btn = d.querySelector<HTMLButtonElement>('[data-action="gx-pr-create"]')!;
    expect(btn.disabled).toBe(true);
    expect(btn.title).toContain("prNoTitle");
    expect(d.querySelector('[data-action="gx-pr-ai"]')).not.toBeNull();
    d.innerHTML = renderPrNew(t, st({ title: "Add c" }), false);
    expect(d.querySelector<HTMLButtonElement>('[data-action="gx-pr-create"]')!.disabled).toBe(false);
    expect(d.querySelector('[data-action="gx-pr-ai"]')).toBeNull();
  });

  it("an open pull request replaces the form; text is escaped", () => {
    const d = document.createElement("div");
    d.innerHTML = renderPrNew(t, st({ plan: plan({ existing: { number: 9, url: "https://x/9", title: "<b>x</b>", head: "feature/top", base: "main", draft: false } }) }), true);
    expect(d.querySelector('[data-action="gx-pr-create"]')).toBeNull();
    expect(d.querySelector('[data-action="gx-lp-open"]')!.getAttribute("data-on")).toBe("https://x/9");
    expect(d.innerHTML).not.toContain("<b>x</b>");
    d.innerHTML = renderPrNew(t, st({ plan: null, error: "no remote" }), true);
    expect(d.textContent).toContain("no remote");
  });
});

/* the real chain: the palette entry, the tab, and the base select asking the backend again */
let w: any;
let ipc: Array<[string, Record<string, unknown>]>;
beforeEach(async () => {
  w = await bootApp();
  ipc = [];
  w.DXR = { root: "/proj", git: true, flush: () => undefined, idle: async () => undefined, reloadDisk: async () => undefined, syncGit: async () => undefined };
  w.REPO = true;
  w.__TAURI__ = { core: { invoke: async (cmd: string, args: Record<string, unknown>) => {
    ipc.push([cmd, args]);
    if (cmd === "git_pr_plan") return plan({ base: (args.base as string | null) ?? "feature/base" });
    throw new Error("unexpected command: " + cmd);
  } } };
});
afterEach(() => { delete w.__TAURI__; delete w.DXR; delete w.REPO; });

describe("wiring", () => {
  it("the palette opens the tab, which plans the branch; choosing a base plans again", async () => {
    expect(store().CMD.some((c: unknown[]) => c[0] === "Git: Create Pull Request…")).toBe(true);
    const host = document.createElement("div");
    document.body.appendChild(host);
    tabsApi().openTab = (tab: { kind: string }) => { store().VIEW[tab.kind]({}, host); };
    const { prNew } = await import("../src/features/scm/extras");
    await prNew.open();
    await vi.waitFor(() => expect(host.textContent).toContain("feat: c on top of b"));
    expect(ipc[0]).toEqual(["git_pr_plan", { root: "/proj", base: null, title: "", draft: false }]);
    const sel = host.querySelector<HTMLSelectElement>('[data-action="gx-pr-base"]')!;
    sel.value = "main";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(ipc.at(-1)).toEqual(["git_pr_plan", { root: "/proj", base: "main", title: "feat: c on top of b", draft: false }]));
    host.remove();
  });
});
