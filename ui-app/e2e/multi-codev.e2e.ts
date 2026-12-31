/* ═══════════ Multi Co-Dev, phase 2 — several Co-Dev sessions, the scope check and the functional approval ═══════════
   The real app in desktop mode against a scripted backend: the project store with three Ready issues
   (DX-1 on `src/a/**`, DX-2 on `src/b/**`, DX-3 on `src/**`) and Co-Dev's agent, whose turns write a
   live hunk in the issue's folder and wait for the human's decision. The scope check
   (`project_scope_overlap`) answers like the Rust rule: DX-3 overlaps whatever runs. Proves: a second
   issue opens a second session (the first keeps running), the «Co-Devs» strip switches the chat and
   the hunks in the editor, a decision goes to its own session, an overlapping issue is refused with the
   files, and the functional approval is recorded with its note.

   Phase 3 (`{ worktrees: true }`): the folder is a git repository, so a second issue gets its own worktree
   after the shared approval dialog (the exact command), starts even when it overlaps (the claims decide),
   its hunks are decided in a tab of their own, named after the branch, and never over the main tree's file, and
   the strip shows the branch and, after it closes, the worktree left without a session. */
import { answer } from "./ask";
import { test, expect, type Page } from "@playwright/test";
import { openFile, waitForFile } from "./open-file";

function fakeBackend(opts?: { worktrees?: boolean; twoBlocks?: boolean }): void {
  type Handler = (e: { payload: unknown }) => void;
  const listeners: Record<string, Handler[]> = {};
  const files: Record<string, string> = { "src/a/cart.rs": "pub fn cart() {}\n", "src/b/pay.rs": "pub fn pay() {}\n" };
  const far = "let last = 0;\n";
  if (opts?.twoBlocks) files["src/b/pay.rs"] += "// filler\n".repeat(200) + far;
  const calls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
  const emit = (event: string, payload: unknown) => (listeners[event] || []).forEach((h) => h({ payload }));
  const agent = (session: string, event: unknown) => emit("codev-agent://event", { session, event });
  const now = Date.now();
  const issue = (key: string, title: string, scope: string) => ({
    key, uid: `k7f3q9x2m${key.slice(3)}`, title, kind: "story", priority: "medium", points: 2, assignee: "e2e", pair: "", epic: "", cos: "standard", blocked: null, rank: Number(key.slice(3)), state: "todo", sprint: null, ready: true, description: "", branch: null,
    acceptance: [{ text: `Given ${title} When it runs Then it works`, done: false }], dodDone: [], links: [], changeSets: 0, created: now, updated: now, since: now,
    storyAs: "a", storyWant: "b", storySo: "c", scope: [scope], deps: [], readyBy: "e2e", attempts: 0, criteriaReport: null, templateVersion: null, missing: [], budgetUsd: null, spentUsd: 0, functional: null as unknown,
  });
  const P = {
    root: "/proj", keyPrefix: "DX", method: "kanban", iterDays: 14, wip: {}, dor: [], dod: [], checks: [],
    issues: [issue("DX-1", "Cart", "src/a/**"), issue("DX-2", "Pay", "src/b/**"), issue("DX-3", "Everything", "src/**")], sprints: [], releases: [], retro: [], inbox: [],
  };
  const snapshot = () => JSON.parse(JSON.stringify(P));
  const fileOf: Record<string, string> = { "DX-1": "src/a/cart.rs", "DX-2": "src/b/pay.rs" };
  let sessions = 0;
  const issueOf: Record<string, string> = {};
  // ADR-0022 W1: what each session was saved with, as the backend keeps it in the session's file
  const savedIssue: Record<string, string | null> = {};
  // phase 3: the worktrees the fake repository has, and the sessions open in them
  const wts: Record<string, { branch: string; session: string | null }> = {};
  const branchOf: Record<string, string> = { "DX-1": "feature/dx-1-cart", "DX-2": "feature/dx-2-pay", "DX-3": "feature/dx-3-everything" };
  const open = new Set<string>();
  const wtInfo = (key: string) => ({
    key, path: `/data/wt/${key}`, dir: `/data/wt/${key}`, branch: wts[key].branch, head: "abc12345", prunable: false, dirty: [],
    changed: fileOf[key] ? [{ path: fileOf[key], status: "M" }] : [], session: wts[key].session && open.has(wts[key].session!) ? wts[key].session : null,
    remove: `git -C /proj worktree remove -- /data/wt/${key}`,
  });
  function turn(session: string, text: string): void {
    const key = /Issue (DX-\d)/.exec(text)?.[1] ?? "";
    issueOf[session] = key;
    const path = fileOf[key];
    agent(session, { kind: "stream", event: { type: "message_start", model: "claude-opus-5-5" } });
    agent(session, { kind: "stream", event: { type: "text_delta", index: 0, text: `Working on ${key} in ${path}.` } });
    if (!path) return;
    const old = files[path].split("\n")[0] + "\n";
    const second = !!opts?.twoBlocks && key === "DX-2";
    agent(session, { kind: "hunk_start", hunk: `${key}:1`, call: `call-${key}`, path, op: "replace", range: { start: 1, end: 1 }, base: "ab", old });
    agent(session, { kind: "hunk_chunk", hunk: `${key}:1`, text: old.replace("{}", "{ /* done */ }") });
    agent(session, { kind: "hunk_end", hunk: `${key}:1`, text: old.replace("{}", "{ /* done */ }"), lines: { added: 1, removed: 1 } });
    if (second) {
      agent(session, { kind: "hunk_start", hunk: `${key}:2`, call: `call-${key}`, path, op: "replace", range: { start: 202, end: 202 }, base: "ab", old: far });
      agent(session, { kind: "hunk_chunk", hunk: `${key}:2`, text: "let last = 1;\n" });
      agent(session, { kind: "hunk_end", hunk: `${key}:2`, text: "let last = 1;\n", lines: { added: 1, removed: 1 } });
    }
    agent(session, { kind: "hunk_review", call: `call-${key}`, hunks: second ? [`${key}:1`, `${key}:2`] : [`${key}:1`], reason: "Assisted mode: you accept each change in the editor" });
  }
  const invoke = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    calls.push({ cmd, args });
    switch (cmd) {
      case "app_info":
        return { version: "e2e", os: "linux", home: "/home/e2e", configDir: "/home/e2e/.config/dxtutor", openAtStart: "/proj" };
      case "exec": {
        const program = String(args.program);
        if (program === "whoami") return { code: 0, stdout: "e2e\n", stderr: "" };
        if (program === "hostname") return { code: 0, stdout: "host\n", stderr: "" };
        return { code: 128, stdout: "", stderr: "not a git repository" };
      }
      case "load_workspace":
        return { root: "/proj", name: "proj", files: Object.entries(files).map(([path, content]) => ({ path, content })), skipped: 0, truncated: false };
      case "get_providers_config":
        return { anthropicKey: "sk-e2e" };
      case "list_providers":
        return [];
      case "keys_status":
        return {};
      case "project_load":
        return snapshot();
      case "project_apply": {
        const op = args.op as Record<string, unknown>;
        const i = P.issues.find((x) => x.key === op.key);
        if (op.op === "approve_functional" && i) i.functional = { by: "e2e", at: Date.now(), note: op.note ?? "" };
        return snapshot();
      }
      case "project_issue":
        return { activity: [], changeSets: [], reports: [] };
      case "project_reports":
        return { cycle: [], cycleMedian: null, cycleP85: null, throughput: [], cfd: [], burndown: null, velocity: [] };
      case "project_issue_prompt":
        return { text: `# Issue ${String(args.key)}\nDo it.`, lang: "en", source: "builtin", version: "tpl-v1", tokens: 12 };
      // the Rust rule, scripted: DX-3 (src/**) overlaps whatever runs
      case "project_scope_overlap": {
        const key = String(args.key);
        const running = args.running as string[];
        return {
          overlaps: key === "DX-3" ? running.map((b) => ({ a: key, b, paths: [fileOf[b]], total: 1, globs: [["src/**", P.issues.find((x) => x.key === b)!.scope[0]]] })) : [],
          files: 2,
        };
      }
      case "codev_agent_start": {
        if (args.resume) {
          open.add(String(args.resume));
          return args.resume;
        }
        const id = `S${++sessions}`;
        open.add(id);
        const key = args.issue as string | null;
        savedIssue[id] = key;
        if (args.worktree && key && wts[key]) wts[key].session = id;
        return id;
      }
      case "codev_agent_close":
        open.delete(String(args.sessionId));
        return true;
      case "codev_agent_sessions":
        return Object.keys(savedIssue).map((id) => ({ id, title: "work", messages: 2, model: "m", created: 1, updated: 1, issue: savedIssue[id] }));
      case "codev_agent_live":
        return [...open].map((id) => ({ id, root: "/proj", board: "/proj", model: "m", issue: savedIssue[id] ?? null, busy: false, opened: 1, worktree: null, branch: null }));
      case "codev_agent_history":
        return [{ role: "user", text: "earlier request", tools: [] }];
      case "codev_worktree_plan": {
        const key = String(args.key);
        if (!opts?.worktrees) return { available: false, reason: "not a git repository", key, branch: "", path: "", exists: false, newBranch: false, base: null, command: "" };
        const exists = !!wts[key];
        return { available: true, reason: null, key, branch: branchOf[key], path: `/data/wt/${key}`, exists, newBranch: !exists, base: exists ? null : "abc12345", command: exists ? "" : `git -C /proj worktree add -b ${branchOf[key]} -- /data/wt/${key} abc12345` };
      }
      case "codev_worktree_create": {
        const key = String(args.key);
        wts[key] = { branch: branchOf[key], session: null };
        return wtInfo(key);
      }
      case "codev_worktrees":
        return Object.keys(wts).map(wtInfo);
      case "codev_worktree_file": {
        const path = String(args.path);
        return { path, abs: `/data/wt/${String(args.key)}/${path}`, branch: branchOf[String(args.key)], before: files[path] ?? null, now: files[path] ?? null };
      }
      case "codev_claims":
        return [];
      case "codev_agent_send":
        setTimeout(() => turn(String(args.sessionId), String(args.text)), 30);
        return null;
      default:
        return null;
    }
  };
  const w = window as unknown as Record<string, unknown>;
  w.__TAURI__ = {
    core: { invoke },
    event: {
      listen: async (event: string, h: Handler) => {
        (listeners[event] ||= []).push(h);
        return () => (listeners[event] = (listeners[event] || []).filter((x) => x !== h));
      },
    },
  };
  w.__fake = { calls, done: (session: string) => agent(session, { kind: "done", outcome: { type: "done", truncated: false }, usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }) };
}

async function boot(page: Page, opts: { worktrees?: boolean; twoBlocks?: boolean } = {}): Promise<void> {
  await page.addInitScript(fakeBackend, opts);
  await page.goto("/index.html");
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
  await waitForFile(page, "src/a/cart.rs");
}

const calls = (page: Page, cmd: string) =>
  page.evaluate((cmd) => (window as unknown as { __fake: { calls: Array<{ cmd: string; args: Record<string, unknown> }> } }).__fake.calls.filter((c) => c.cmd === cmd).map((c) => c.args), cmd);

async function work(page: Page, key: string): Promise<void> {
  // the hunk opened its file in the editor: back to the Project tab
  await page.locator('#activity .act[title="Project"]').click();
  await page.locator(`.pj-card[data-on="${key}"]`).click();
  await expect(page.locator(".pj-issue")).toContainText(key);
  await page.locator('.pj-issue [data-action="pj-work"]').click();
}

test("two Co-Devs at once: a session per issue, the strip switches the chat and the hunks, an overlap is refused", async ({ page }) => {
  await boot(page);
  await page.locator('#activity .act[title="Project"]').click();

  // 1. DX-1 goes to Co-Dev: one session, no strip (as before)
  await work(page, "DX-1");
  await expect(page.locator("#ag-msgs")).toContainText("Working on DX-1");
  await expect(page.locator("#ag-codevs")).toHaveCount(0);
  await expect(page.locator(".hk-bar [data-action='hunk-accept']")).toHaveCount(1);

  // 2. DX-2: checked against DX-1, no overlap → a second session; DX-1 keeps running
  await work(page, "DX-2");
  await expect.poll(async () => (await calls(page, "project_scope_overlap")).length).toBe(1);
  expect((await calls(page, "project_scope_overlap"))[0]).toEqual({ root: "/proj", key: "DX-2", running: ["DX-1"] });
  await expect(page.locator("#ag-msgs")).toContainText("Working on DX-2");
  await expect(page.locator("#ag-msgs")).not.toContainText("Working on DX-1");
  await expect(page.locator("#ag-codevs .cdv-card")).toHaveCount(2);
  await expect(page.locator("#ag-codevs .cdv-card.sel")).toContainText("Co-Dev · DX-2");
  // DX-1 waits for the human's decision on its hunk, in the background
  await expect(page.locator("#ag-codevs .cdv-card", { hasText: "DX-1" })).toHaveClass(/st-decision/);
  expect(await calls(page, "codev_agent_close")).toEqual([]);
  // the editor shows DX-2's hunk only
  await expect(page.locator(".tab.active")).toContainText("pay.rs");
  await expect(page.locator(".hk-bar [data-action='hunk-accept']")).toHaveCount(1);
  await expect(page.locator(".hk-bar [data-action='hunk-accept']")).toHaveAttribute("data-on", "DX-2:1");
  await page.screenshot({ path: test.info().outputPath("multi-codev-strip.png") });

  // 3. the strip shows DX-1's chat and its hunk; the decision goes to DX-1's session
  await page.locator("#ag-codevs .cdv-card", { hasText: "DX-1" }).locator(".cdv-pick").click();
  await expect(page.locator("#ag-msgs")).toContainText("Working on DX-1");
  await expect(page.locator("#ag-msgs")).not.toContainText("Working on DX-2");
  await expect(page.locator(".tab.active")).toContainText("cart.rs");
  await page.locator(".hk-bar [data-action='hunk-accept'][data-on='DX-1:1']").click();
  await expect.poll(async () => (await calls(page, "codev_agent_review")).length).toBe(1);
  expect((await calls(page, "codev_agent_review"))[0]).toMatchObject({ sessionId: "S1", call: "call-DX-1", decisions: [{ hunk: "DX-1:1", accept: true }] });

  // 4. DX-3 (src/**) overlaps both: refused with the files, no third session
  await work(page, "DX-3");
  expect(await answer(page, "no")).toContain("src/a/cart.rs");
  await expect(page.locator("#toast")).toContainText(/DX-3/);
  expect((await calls(page, "codev_agent_start")).length).toBe(2);
  await expect(page.locator("#ag-codevs .cdv-card")).toHaveCount(2);

  // 5. closing DX-2's Co-Dev ends its session; the strip goes with one session left
  await page.locator("#ag-codevs .cdv-card", { hasText: "DX-2" }).locator(".cdv-x").click();
  await expect.poll(async () => (await calls(page, "codev_agent_close")).map((a) => a.sessionId)).toEqual(["S2"]);
  await expect(page.locator("#ag-codevs")).toHaveCount(0);
});

test("phase 3: a second Co-Dev gets its own worktree (approved), starts despite an overlap, and its hunks stay out of the main tree's file", async ({ page }) => {
  await boot(page, { worktrees: true });
  await page.locator('#activity .act[title="Project"]').click();

  // 1. DX-1 alone: the main tree, no approval, no strip (as before)
  await work(page, "DX-1");
  await expect(page.locator("#ag-msgs")).toContainText("Working on DX-1");
  await expect(page.locator("#approval")).toHaveCount(0);
  await expect(page.locator("#ag-codevs")).toHaveCount(0);
  await expect(page.locator(".hk-bar [data-action='hunk-accept']")).toHaveCount(1);
  expect((await calls(page, "codev_agent_start"))[0].worktree).toBeUndefined();

  // 2. DX-2 with DX-1 open: the shared approval dialog shows the exact command; approved, it works in its worktree
  await work(page, "DX-2");
  await expect(page.locator("#approval .appr-cmd")).toHaveText("git -C /proj worktree add -b feature/dx-2-pay -- /data/wt/DX-2 abc12345");
  await page.locator("#approval #appr-ok").click();
  await expect.poll(async () => (await calls(page, "codev_worktree_create")).length).toBe(1);
  expect((await calls(page, "codev_worktree_create"))[0]).toMatchObject({ root: "/proj", key: "DX-2", command: "git -C /proj worktree add -b feature/dx-2-pay -- /data/wt/DX-2 abc12345" });
  await expect.poll(async () => (await calls(page, "codev_agent_start")).length).toBe(2);
  expect((await calls(page, "codev_agent_start"))[1]).toMatchObject({ issue: "DX-2", worktree: true });
  await expect(page.locator("#ag-msgs")).toContainText("Working on DX-2");
  await expect(page.locator("#ag-codevs .cdv-card.sel .cdv-wt")).toHaveText("⎇ feature/dx-2-pay");
  // its hunks are another tree's: the review bar names the branch and (W3) they are decided in the worktree's own tab
  await expect(page.locator("#ag-msgs .hk-where")).toContainText("feature/dx-2-pay");
  await expect(page.locator(".tab.active")).toContainText("pay.rs · feature/dx-2-pay");
  await expect(page.locator(".hk-bar [data-action='hunk-accept']")).toHaveCount(1);
  // E1: the session in view is followed live — the file it is writing is read once and shown read-only
  await expect.poll(async () => (await calls(page, "codev_worktree_file")).length).toBe(1);
  expect((await calls(page, "codev_worktree_file"))[0]).toEqual({ root: "/proj", key: "DX-2", path: "src/b/pay.rs" });
  // the main tree's file at the same path is not the one it writes: opened, it shows the text on disk and no bar
  await openFile(page, "src/b/pay.rs");
  await expect(page.locator(".tab.active")).not.toContainText("feature/dx-2-pay");
  await expect(page.locator("#ed-ta")).toHaveValue("pub fn pay() {}\n");
  await expect(page.locator(".hk-bar")).toHaveCount(0);
  await page.locator("#ag-msgs .hk-gate .gb").nth(2).click();
  await expect.poll(async () => (await calls(page, "codev_worktree_file")).length).toBe(2);
  expect((await calls(page, "codev_worktree_file"))[1]).toEqual({ root: "/proj", key: "DX-2", path: "src/b/pay.rs" });
  await expect(page.locator(".tab.active")).toContainText("pay.rs");
  await page.screenshot({ path: test.info().outputPath("multi-codev-worktree.png") });

  // 3. DX-3 overlaps both: no refusal any more — approved, it starts in its own worktree; the human is told the claims decide
  await work(page, "DX-3");
  await page.locator("#approval #appr-ok").click();
  await expect.poll(async () => (await calls(page, "codev_agent_start")).length).toBe(3);
  await expect(page.locator("#ag-codevs .cdv-card:not(.st-kept)")).toHaveCount(3);

  // 4. closing DX-2's Co-Dev: its session ends; its worktree is listed without a session
  await page.locator("#ag-codevs .cdv-card", { hasText: "DX-2" }).locator(".cdv-x").click();
  await expect.poll(async () => (await calls(page, "codev_agent_close")).map((a) => a.sessionId)).toContain("S2");
  await expect(page.locator("#ag-codevs .cdv-card.st-kept")).toContainText("DX-2");
});

test("/resume brings the conversation back to its issue, not to the one of the conversation before it (ADR-0022 W1)", async ({ page }) => {
  await boot(page);
  await work(page, "DX-1");
  await expect(page.locator("#ag-msgs")).toContainText("Working on DX-1");
  // the turn ends and the conversation closes (as when the app closes)
  await page.evaluate(() => (window as unknown as { __fake: { done(s: string): void } }).__fake.done("S1"));
  await expect(page.locator("#cc-send.stop")).toHaveCount(0);
  await page.locator('[data-action="chrome:newChat"]').first().click();
  await expect.poll(async () => (await calls(page, "codev_agent_close")).length).toBe(1);
  await page.locator("#ag-input").fill("/resume");
  await page.locator("#ag-input").press("Enter"); // the command becomes a chip
  await page.locator("#ag-input").press("Enter");
  const line = page.locator("#ag-msgs .gate .gb", { hasText: "DX-1 · work" });
  await line.click();
  await expect(page.locator("#ag-msgs")).toContainText("Conversation resumed on issue DX-1");
  await page.locator("#ag-input").fill("go on");
  await page.locator("#ag-input").press("Enter");
  await expect.poll(async () => (await calls(page, "codev_agent_send")).length).toBe(2);
  expect((await calls(page, "codev_agent_send"))[1]).toMatchObject({ sessionId: "S1", origin: { kind: "issue", issue: "DX-1" } });
});

test("the functional approval is recorded on the issue with its note", async ({ page }) => {
  await boot(page);
  await page.locator('#activity .act[title="Project"]').click();
  await page.locator('.pj-card[data-on="DX-1"]').click();
  const review = page.locator('.pj-issue details[data-sec="review"]');
  if (!(await review.evaluate((d) => (d as HTMLDetailsElement).open))) await review.locator("> summary").click();
  await page.locator('.pj-issue [data-action="pj-functional-approve"]').click();
  await answer(page, "ok", "tried it on staging");
  await expect.poll(async () => (await calls(page, "project_apply")).map((a) => a.op)).toContainEqual({ op: "approve_functional", key: "DX-1", note: "tried it on staging" });
  await expect(page.locator(".pj-issue .pj-functional")).toContainText("tried it on staging");
  await expect(page.locator('.pj-issue [data-action="pj-functional-revoke"]')).toBeVisible();
});

test("«Next block» in a worktree's review goes to the block in that same tab (2026-12-26)", async ({ page }) => {
  await boot(page, { worktrees: true, twoBlocks: true });
  await page.locator('#activity .act[title="Project"]').click();
  await work(page, "DX-1");
  await expect(page.locator("#ag-msgs")).toContainText("Working on DX-1");
  await expect(page.locator(".hk-bar [data-action='hunk-accept']")).toHaveCount(1);
  await work(page, "DX-2");
  await page.locator("#approval #appr-ok").click();
  const bar = (n: number) => page.locator(`.hk-bar[data-hunk="DX-2:${n}"]`);
  await expect(page.locator(".tab.active")).toContainText("pay.rs · feature/dx-2-pay");
  await bar(1).locator('[data-action="hunk-accept"]').click();
  await expect(bar(2)).toBeInViewport();
  await page.evaluate(() => { document.getElementById("ebody")!.scrollTop = 0; });
  await expect(bar(2)).not.toBeInViewport();
  await bar(1).locator('[data-action="hunk-next"]').click();
  await expect(bar(2)).toBeInViewport();
  await expect(bar(2)).toHaveClass(/hk-here/);
  await expect(page.locator(".tab.active")).toContainText("pay.rs · feature/dx-2-pay");
});
