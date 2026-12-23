/* ═══════════ A5 — Project: Kanban, Scrum, XP or Scrum + XP (docs/v2/UI-AUDIT.md, item 5) ═══════════
   The real app in desktop mode against a scripted backend: a fake `window.__TAURI__` answers
   the desktop boot and plays the project store (`project_load/apply/issue/reports`) with the
   rule that matters here — the WIP limit, refused with `{code, overridable}` like the Rust
   store. The rules themselves are tested in Rust (tutor-board); this proves the UI: the
   Project activity, creating issues, moving a card by dragging it, the issue panel, the
   override that asks for a reason and retries with it, and reports that say what they need. */
import { answer } from "./ask";
import { test, expect, type Page } from "@playwright/test";

function fakeBackend(): void {
  type Handler = (e: { payload: unknown }) => void;
  const listeners: Record<string, Handler[]> = {};
  const pairSent: Array<Record<string, unknown>> = [];
  const emit = (event: string, payload: unknown) => (listeners[event] || []).forEach((h) => h({ payload }));
  const calls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
  const now = Date.now();
  const P = {
    root: "/proj", keyPrefix: "PRJ", method: "kanban", iterDays: 14, wip: { progress: 1 } as Record<string, number>,
    dor: [] as string[], dod: [] as string[], issues: [] as Array<Record<string, unknown>>, sprints: [], releases: [], retro: [], inbox: [] as Array<Record<string, unknown>>,
  };
  const activity: Record<string, Array<Record<string, unknown>>> = {};
  let seq = 0;
  const log = (key: string, kind: string, from: string | null, to: string | null, note = "") =>
    (activity[key] ||= []).unshift({ at: Date.now(), actor: "e2e", kind, from, to, note });
  const snapshot = () => JSON.parse(JSON.stringify(P));
  const STATES = ["todo", "progress", "review", "accept", "done"];
  function apply(op: Record<string, unknown>): unknown {
    switch (op.op) {
      case "create_issue": {
        const key = `PRJ-${++seq}`;
        P.issues.push({ key, title: op.title, kind: "story", priority: "medium", points: null, assignee: "", pair: "", epic: "", cos: "standard", blocked: null, rank: seq, state: "todo", sprint: null, ready: false, description: "", branch: null, acceptance: [], dodDone: [], links: [], changeSets: 0, created: now, updated: now, since: now });
        log(key, "created", null, "todo");
        return snapshot();
      }
      case "move": {
        const i = P.issues.find((x) => x.key === op.key)!;
        const to = String(op.to);
        const n = P.issues.filter((x) => x.state === to && x.key !== op.key).length;
        const limit = P.wip[to];
        const step = Math.abs(STATES.indexOf(to) - STATES.indexOf(String(i.state))) > 1;
        if (!op.reason && step) throw { code: "step", message: `${op.key} só anda um passo de cada vez`, overridable: true };
        if (!op.reason && limit !== undefined && n >= limit) throw { code: "wip", message: `o limite de WIP de «${to}» é ${limit} e já há ${n}`, overridable: true };
        log(String(op.key), op.reason ? "override" : "moved", String(i.state), to, op.reason ? `excepção (wip): ${op.reason}` : "");
        i.state = to;
        i.since = Date.now();
        return snapshot();
      }
      case "update_issue": {
        const { op: _op, key, ...patch } = op;
        Object.assign(P.issues.find((x) => x.key === key)!, patch);
        return snapshot();
      }
      case "propose":
        P.inbox.push({ id: P.inbox.length + 1, title: op.title, kind: op.kind ?? "story", points: op.points ?? null, source: op.source, detail: op.detail ?? "", created: now });
        return snapshot();
      default:
        return snapshot();
    }
  }
  const invoke = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    calls.push({ cmd, args });
    switch (cmd) {
      case "app_info":
        return { version: "e2e", os: "linux", home: "/home/e2e", openAtStart: "/proj" };
      case "exec":
        return String(args.program) === "git" ? { code: 128, stdout: "", stderr: "not a git repository" } : { code: 0, stdout: "e2e\n", stderr: "" };
      case "load_workspace":
        return { root: "/proj", name: "proj", files: [{ path: "README.md", content: "# proj\n" }], skipped: 0, truncated: false };
      case "get_providers_config":
        return { anthropicKey: "sk-e2e" };
      case "list_providers":
        return [];
      case "project_peek": // the folder has a Project once something is in it
        return snapshot().issues.length ? snapshot() : null;
      // PairCode: the guest «Ana» is played by the test through `__fake.peer`
      case "pair_host":
        setTimeout(() => {
          emit("pair-status", { state: "connected", peer: "guest" });
          emit("pair-msg", JSON.stringify({ t: "hello", name: "Ana", rtc: false }));
        }, 100);
        return "dxp_e2e_token";
      case "pair_send":
        pairSent.push(JSON.parse(String(args.msg)));
        return null;
      case "project_load":
        return snapshot();
      case "project_apply":
        return apply(args.op as Record<string, unknown>);
      // ADR-0014 P5: a file with one issue less than the board and another mandatory check
      case "project_import_preview":
        return { path: ".dxtutor/board.json", hash: "v1", issues: 1, sprints: 0, added: [], changed: [], removed: ["PRJ-1"], settingsChanged: true, planningChanged: false, checks: [{ name: "tests", command: "make check" }], guidedOff: false, approvals: [], same: false };
      case "project_export":
        return { path: ".dxtutor/board.json", issues: 1, masked: 0 };
      case "project_import":
        return { project: { ...(snapshot() as object), issues: [] }, backup: "/data/board-backups/proj-1.json" };
      case "project_issue":
        // RF-B08: PRJ-2 had Co-Dev turns and an accepted block
        return String(args.key) === "PRJ-2"
          ? {
              activity: activity["PRJ-2"] ?? [],
              changeSets: [{ session: "", call: "c1", hunk: "c1:1", path: "src/iter.rs", start: 12, end: 14, added: 3, removed: 1, decidedBy: "human", decidedAt: 1 }],
              usage: { turns: 2, sessions: 1, models: ["claude-sonnet-5-5"], tokensIn: 5400, tokensOut: 900, costUsd: 0.12, unpriced: 0 },
            }
          : { activity: activity[String(args.key)] ?? [], changeSets: [] };
      case "project_reports":
        return { cycle: [], cycleMedian: null, cycleP85: null, throughput: [], cfd: [], burndown: null, velocity: [] };
      // RF-A05: the repository against the architect's rules — one violation in PRJ-2's file
      case "arch_conformance":
        return [{ rule: "library:moment", message: "forbidden library: moment", path: "src/iter.rs", line: 13 }];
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
        return () => undefined;
      },
    },
  };
  w.__fake = { calls, pairSent, peer: (m: unknown) => emit("pair-msg", JSON.stringify(m)) };
}

async function boot(page: Page): Promise<void> {
  await page.addInitScript(fakeBackend);
  await page.goto("/index.html");
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
  await page.waitForFunction(() => Object.keys((window as unknown as { FS: Record<string, unknown> }).FS).some((k) => k.endsWith("README.md")));
}

const sent = (page: Page, op: string) =>
  page.evaluate((op) => (window as unknown as { __fake: { calls: Array<{ cmd: string; args: { op?: { op?: string } } }> } }).__fake.calls.filter((c) => c.cmd === "project_apply" && c.args.op?.op === op).map((c) => c.args.op), op);

/** Opens a folded section of the issue panel (they start with a one-line summary). */
async function openSection(page: Page, id: string): Promise<void> {
  const s = page.locator(`.pj-issue details[data-sec="${id}"]`);
  if (!(await s.evaluate((d) => (d as HTMLDetailsElement).open))) await s.locator("> summary").click();
}

test("the Project activity: create, drag a card one step, the issue panel and the WIP override", async ({ page }) => {
  await boot(page);
  await page.locator('#activity .act[title="Project"]').click();
  await expect(page.locator(".pj-empty")).toContainText(/No issues yet|Ainda não há issues/);

  const add = page.locator('.pj-new [data-action="pj-new"]').first();
  await add.fill("Tokenize numbers");
  await add.press("Enter");
  await expect(page.locator(".pj-card")).toHaveCount(1);
  await add.fill("Fix moved iterator");
  await add.press("Enter");
  await expect(page.locator(".pj-card")).toHaveCount(2);
  const heads = await page.locator(".pj-colhead span:first-child").allTextContents();
  expect(heads.length).toBe(5);

  // drag the first card to the next column (one step)
  const cols = page.locator(".pj-cols:not(.pj-heads) .pj-col");
  await page.locator('.pj-card[data-on="PRJ-1"]').dragTo(cols.nth(1));
  await expect(cols.nth(1).locator('.pj-card[data-on="PRJ-1"]')).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath("a5-board.png") });

  // the second one hits the WIP limit (1): the store refuses, the UI asks for a reason and retries
  await page.locator('.pj-card[data-on="PRJ-2"]').dragTo(cols.nth(1));
  await answer(page, "ok", "production is down");
  await expect(cols.nth(1).locator(".pj-card")).toHaveCount(2);
  await expect(page.locator(".pj-colhead.over")).toHaveCount(1);
  const moves = await sent(page, "move");
  expect(moves.at(-2)).toEqual({ op: "move", key: "PRJ-2", to: "progress" });
  expect(moves.at(-1)).toEqual({ op: "move", key: "PRJ-2", to: "progress", reason: "production is down" });

  // the issue panel shows the override in the activity
  await page.locator('.pj-card[data-on="PRJ-2"]').click();
  await expect(page.locator(".pj-issue")).toBeVisible();
  await expect(page.locator(".pj-issue .pj-act").first()).toContainText("production is down");
  // ADR-0014 P4a: the Studio component is a field of the issue, stored in its own column
  await openSection(page, "props");
  const component = page.locator('.pj-issue [data-action="pj-field"][data-on="component"]');
  await component.fill("orders-api");
  await component.press("Tab");
  await expect.poll(() => sent(page, "update_issue")).toEqual([{ op: "update_issue", key: "PRJ-2", component: "orders-api" }]);
  await openSection(page, "dev");
  // RF-B08: what Co-Dev used on it, and its change set opens the diff
  await expect(page.locator(".pj-issue .pj-usage")).toContainText("2 turns in 1 session");
  await expect(page.locator(".pj-issue .pj-usage")).toContainText("5.4k in / 900 out tokens · $0.12");
  // RF-A05: the rules broken in the files Co-Dev changed for it, and Problems filtered by them
  await expect(page.locator('.pj-issue [data-action="pj-drift-open"]')).toContainText("src/iter.rs:13 forbidden library: moment");
  await page.screenshot({ path: test.info().outputPath("a5-issue.png") });
  await page.locator('.pj-issue [data-action="pj-drift-problems"]').click();
  await expect(page.locator('.ptab.on[data-pt="problems"]')).toHaveCount(1);
  await expect(page.locator(".pt-scope")).toContainText("Issue PRJ-2");
  await page.locator('.pj-issue [data-action="pj-diff"][data-on="src/iter.rs"]').click();
  await expect(page.locator(".tab.active")).toContainText("iter.rs");
});

test("the Tasks pane lists the Project's issues and opens them there", async ({ page }) => {
  await boot(page);
  await page.locator('#activity .act[data-pane="tasks"]').click();
  await expect(page.locator("#pane-tasks")).toContainText(/No tasks yet|Ainda não há/);
  await page.locator('#activity .act[title="Project"]').click();
  const add = page.locator('.pj-new [data-action="pj-new"]').first();
  await add.fill("Tokenize numbers");
  await add.press("Enter");
  await expect(page.locator(".pj-card")).toHaveCount(1);
  // the Project opens as a tab and the side bar stays on Tasks (a second click on its icon would fold it)
  const row = page.locator('#pane-tasks .tk-row[data-on="PRJ-1"]');
  await expect(row).toContainText("Tokenize numbers");
  await row.click();
  await expect(page.locator(".pj-issue")).toBeVisible();
  // ADR-0014 P4b2: «New issue» of the pane creates it in the Project
  await page.locator('#pane-tasks [data-action="tasks:newIssue"]').first().click();
  await page.locator("#pal-in").fill("fix: moved iterator");
  await page.locator("#pal-in").press("Enter");
  await expect(page.locator('#pane-tasks .tk-row[data-on="PRJ-2"]')).toContainText("moved iterator");
  expect((await sent(page, "create_issue")).at(-1)).toEqual({ op: "create_issue", title: "moved iterator", kind: "bug" });
});

test("reports without history say what they need; Studio proposals wait in the inbox", async ({ page }) => {
  await boot(page);
  await page.locator('#activity .act[title="Project"]').click();
  await page.locator('.pj-tab[data-on="reports"]').click();
  await expect(page.locator(".pj-reports")).toContainText(/Needs at least two days of history|Precisa de pelo menos dois dias/);
  await expect(page.locator(".pj-reports svg")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("a5-reports.png") });

  // a proposal through the inbox registry (as the Studio's «Generate backlog» sends them)
  await page.evaluate(async () => {
    const w = window as unknown as { __TAURI__: { core: { invoke: (c: string, a: unknown) => Promise<unknown> } } };
    await w.__TAURI__.core.invoke("project_apply", { root: "/proj", op: { op: "propose", title: "API gateway", kind: "story", points: 5, source: "studio" } });
  });
  await page.locator('.pj-tab[data-on="board"]').click();
  await page.locator('.pj-tab[data-on="backlog"]').click();
  await page.locator('.pj-tab[data-on="board"]').click();
  await page.evaluate(() => document.dispatchEvent(new CustomEvent("dx:workspace", { detail: { root: "/proj" } })));
  await expect(page.locator('.pj-tab[data-on="backlog"] .pj-count')).toHaveText("1");
  await page.locator('.pj-tab[data-on="backlog"]').click();
  await expect(page.locator(".pj-inbox")).toContainText("API gateway");
});

test("ADR-0014 P5: the Project file — what an import takes away is read before it happens", async ({ page }) => {
  await boot(page);
  await page.locator('#activity .act[title="Project"]').click();
  const add = page.locator('.pj-new [data-action="pj-new"]').first();
  await add.fill("Tokenize numbers");
  await add.press("Enter");
  await expect(page.locator(".pj-card")).toHaveCount(1);
  const did = (cmd: string) => page.evaluate((cmd) => (window as unknown as { __fake: { calls: Array<{ cmd: string; args: unknown }> } }).__fake.calls.filter((c) => c.cmd === cmd).map((c) => c.args), cmd);

  await page.locator('[data-action="pj-view"][data-on="settings"]').click();
  await page.locator('[data-action="pj-board-export"]').click();
  await expect(page.locator("#approval")).toContainText(".dxtutor/board.json");
  await page.locator("#appr-ok").click();
  await expect.poll(() => did("project_export")).toHaveLength(1);

  await page.locator('[data-action="pj-board-import"]').click();
  await expect(page.locator("#approval .appr-list li").first()).toContainText("PRJ-1");
  await expect(page.locator("#approval .appr-list")).toContainText("make check");
  await page.screenshot({ path: test.info().outputPath("p5-import.png") });
  await page.locator("#appr-no").click();
  expect(await did("project_import")).toHaveLength(0);
  await page.locator('[data-action="pj-board-import"]').click();
  await page.locator("#appr-ok").click();
  await expect.poll(() => did("project_import")).toEqual([expect.objectContaining({ root: "/proj", hash: "v1" })]);
  await page.screenshot({ path: test.info().outputPath("p5-settings.png"), fullPage: true });
  await page.locator('[data-action="pj-view"][data-on="board"]').click();
  await expect(page.locator(".pj-card")).toHaveCount(0);
});

/* ADR-0018 G5b: planning poker. Alone the card is the estimate; over PairCode nobody's card leaves before both voted. */
test("planning poker: alone, then a hidden vote with the PairCode guest", async ({ page }) => {
  type Fake = { pairSent: Array<Record<string, unknown>>; peer(m: unknown): void };
  const votes = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.pairSent.filter((m) => m.t === "poker"));
  const peer = (m: Record<string, unknown>) => page.evaluate((x) => (window as unknown as { __fake: Fake }).__fake.peer(x), m);
  await boot(page);
  await page.locator('#activity .act[title="Project"]').click();
  const add = page.locator('.pj-new [data-action="pj-new"]').first();
  await add.fill("Pay by card");
  await add.press("Enter");
  await page.locator(".pj-card").click();
  await openSection(page, "props");
  const dialog = page.locator("#pj-poker");
  const card = (c: string) => dialog.locator(`.pj-pk-card[data-on="${c}"]`);
  const save = dialog.locator('[data-action="pj-poker-save"]');

  await page.locator('.pj-issue [data-action="pj-poker"]').click();
  await expect(save).toBeDisabled();
  await card("5").click();
  await expect(card("5")).toBeFocused();
  await save.click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => sent(page, "update_issue")).toEqual([{ op: "update_issue", key: "PRJ-1", points: 5 }]);
  expect(await votes()).toEqual([]);

  await page.evaluate(() => (window as unknown as { PAIR: { ui: { start(): void } } }).PAIR.ui.start());
  await page.waitForFunction(() => (window as unknown as { PAIR: { state: string; peerName: string } }).PAIR.peerName === "Ana");
  await page.locator('.pj-issue [data-action="pj-poker"]').click();
  await card("3").click();
  await expect(dialog.locator(".pj-pk-st")).toContainText("Ana");
  const [open, voted, ...rest] = await votes();
  expect(open).toMatchObject({ k: "open", key: "PRJ-1", title: "Pay by card" });
  expect(voted).toEqual({ t: "poker", k: "voted", id: open.id });
  expect(rest).toEqual([]);
  await page.screenshot({ path: test.info().outputPath("g5b-waiting.png") });

  await peer({ t: "poker", k: "voted", id: open.id });
  await expect.poll(async () => (await votes()).at(-1)).toEqual({ t: "poker", k: "value", id: open.id, v: "3" });
  await peer({ t: "poker", k: "value", id: open.id, v: "8" });
  await expect(dialog.locator(".pj-pk-vote b")).toHaveText(["3", "8"]);
  await expect(save).toBeDisabled();
  await page.screenshot({ path: test.info().outputPath("g5b-revealed.png") });
  await card("8").click();
  await save.click();
  await expect.poll(async () => (await votes()).at(-1)).toEqual({ t: "poker", k: "close", id: open.id, points: 8 });
  await expect.poll(async () => (await sent(page, "update_issue")).at(-1)).toEqual({ op: "update_issue", key: "PRJ-1", points: 8 });
});
