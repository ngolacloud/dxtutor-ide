/* ═══════════ The Co-Dev writing box: the «/» menu, the command as a tag, the agent's model and effort ═══════════
   The real app in a real browser, in desktop mode, against a scripted backend: a fake `window.__TAURI__` answers the
   boot's IPC and plays an ACP agent whose session offers a model, an effort that depends on it and its own commands
   (`agents_acp_options`, `acp://event`), as `acp_host.rs` does. The turn stays open until the test ends it, so the stop
   button can be measured. Proves: «/» stays in the box and the list follows what is typed; the arrows reach every row
   and keep it in sight; Enter puts the command in the box as a tag that Backspace takes out; the agent's command goes
   to the agent as written; the model and the effort come from the agent, are saved for it and set in the open session;
   an agent that offers none shows none; and at every width of the panel the send/stop button stays inside the box. */
import { test, expect, type Page } from "@playwright/test";
import { waitForFile } from "./open-file";

function fakeBackend(offers: boolean): void {
  type Handler = (e: { payload: unknown }) => void;
  const listeners: Record<string, Handler[]> = {};
  const calls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
  const emit = (event: string, payload: unknown) => (listeners[event] || []).forEach((h) => h({ payload }));
  const now: Record<string, string> = { model: "opus", effort: "high" };
  let chosen: Record<string, string> = {};
  let end: ((r: string) => void) | null = null;
  const opt = (id: string, name: string, category: string, values: string[][]) => ({
    id, name, category, current: now[id], values: values.map(([value, n, description]) => ({ value, name: n, ...(description ? { description } : {}) })),
  });
  const offer = (refused: unknown[] = []) => ({
    refused,
    options: !offers ? [] : [
      opt("model", "Model", "model", [["opus", "Opus", "For complex work"], ["haiku", "Haiku", "Fastest"]]),
      // the small model has no effort: its option disappears
      ...(now.model === "haiku" ? [] : [opt("effort", "Effort", "thought_level", [["low", "Low"], ["high", "High"], ["max", "Max"]])]),
    ],
    commands: !offers ? [] : [
      { name: "debug", description: "The agent's own debug" },
      { name: "security-review", description: "Reviews the changes on the branch", hint: "what to look at" },
    ],
  });
  const invoke = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    calls.push({ cmd, args });
    switch (cmd) {
      case "app_info":
        return { version: "e2e", os: "linux", home: "/home/e2e", configDir: "/home/e2e/.config/dxtutor", openAtStart: "/proj" };
      case "exec":
        return args.program === "whoami" || args.program === "hostname" ? { code: 0, stdout: "e2e\n", stderr: "" } : { code: 128, stdout: "", stderr: "not a git repository" };
      case "load_workspace":
        return { root: "/proj", name: "proj", files: [{ path: "src/lib.rs", content: "fn a() {}\n" }], skipped: 0, truncated: false };
      case "get_providers_config":
      case "keys_status":
        return {};
      case "list_providers":
        return [];
      case "agents_detect":
        return [{ id: "claude-code", label: "Claude Code", program: "claude", found: "/usr/bin/claude", install: "x", chosen: { ...chosen }, acp: { program: "claude-agent-acp", args: [], found: "/usr/bin/claude-agent-acp", install: "x" } }];
      case "agents_options_save":
        chosen = { ...(args.options as Record<string, string>) };
        return null;
      case "agents_acp_start":
        Object.assign(now, chosen);
        setTimeout(() => emit("acp://event", { run: "run-1", kind: "offer", offer: offer() }), 0);
        return { run: "run-1", agent: args.agent, label: "Claude Code", command: args.command, root: args.root };
      case "agents_acp_options":
        Object.assign(now, args.options);
        return offer();
      case "agents_acp_prompt":
        return new Promise((r) => (end = r));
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
  w.__fake = { calls, end: () => end?.("end_turn") };
  localStorage.setItem("dx2.codevAcp", "true");
  if (!localStorage.getItem("dx2.codevEngine")) localStorage.setItem("dx2.codevEngine", "claude-code");
}

type Fake = { __fake: { calls: Array<{ cmd: string; args: Record<string, unknown> }>; end(): void } };
const callsOf = (page: Page, cmd: string) =>
  page.evaluate((c) => (window as unknown as Fake).__fake.calls.filter((x) => x.cmd === c).map((x) => x.args), cmd);
const endTurn = (page: Page) => page.evaluate(() => (window as unknown as Fake).__fake.end());

async function boot(page: Page, offers = true): Promise<void> {
  await page.addInitScript(fakeBackend, offers);
  await page.goto("/index.html");
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
  await waitForFile(page, "src/lib.rs");
  await expect(page.locator("#cc-model")).toContainText("Claude Code");
}
async function firstTurn(page: Page, text: string): Promise<void> {
  await page.locator("#ag-input").fill(text);
  await page.locator("#ag-input").press("Enter");
  await page.locator("#approval #appr-ok").click();
  await expect(page.locator("#cc-send")).toHaveClass(/stop/);
  // an account agent takes no message in the middle of a turn: the box says it is queued
  await expect(page.locator("#ag-input")).toHaveAttribute("placeholder", "Queue another message…");
}

const rows = (page: Page) => page.locator("#cc-pop .cc-it");
const chip = (page: Page) => page.locator("#cc-model");

test("«/»: the list follows what is typed, the arrows reach every row in sight, and the command is a tag in the box", async ({ page }) => {
  await boot(page, false);
  const input = page.locator("#ag-input");
  await input.click();
  await page.keyboard.type("/");
  await expect(input).toHaveValue("/");
  await expect(input).toBeFocused();
  const n = await rows(page).count();
  expect(n).toBeGreaterThan(15);
  // an agent that announces no effort: no «Effort» row to choose
  await expect(page.locator('#cc-pop [data-on="effort"]')).toHaveCount(0);
  for (let i = 0; i < n; i++) {
    const s = await page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>("#cc-pop .cc-it")];
      const at = all.findIndex((x) => x.classList.contains("sel"));
      const a = all[at].getBoundingClientRect(), l = document.querySelector("#cc-pop .cc-list")!.getBoundingClientRect();
      return { at, seen: a.top >= l.top - 1 && a.bottom <= l.bottom + 1 };
    });
    expect(s).toEqual({ at: i, seen: true });
    await page.keyboard.press("ArrowDown");
  }
  await page.keyboard.type("deb");
  await expect(rows(page).first()).toHaveClass(/sel/);
  await page.screenshot({ path: test.info().outputPath("slash-menu.png") });
  await page.keyboard.press("Tab");
  await expect(page.locator("#cc-tag b")).toHaveText("/debug");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("");
  await page.keyboard.type("the ping stops");
  await page.screenshot({ path: test.info().outputPath("slash-tag.png") });
  await page.keyboard.press("Home");
  await page.keyboard.press("Backspace");
  await expect(page.locator("#cc-tag")).toBeHidden();
  await expect(input).toHaveValue("the ping stops");
  // Esc closes the list and leaves what was typed
  await input.fill("");
  await page.keyboard.type("/te");
  await page.keyboard.press("Escape");
  await expect(page.locator("#cc-pop")).toBeHidden();
  await expect(input).toHaveValue("/te");
  // a click picks too, and the command runs only when it is sent
  await input.fill("");
  await page.locator("#cc-slash").click();
  await page.locator('#cc-pop [data-on="lint"]').click();
  await expect(page.locator("#cc-tag b")).toHaveText("/lint");
  await expect(page.locator("#ag-msgs .m.user")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page.locator("#ag-msgs .m.user").last()).toContainText("/lint");
  await expect(page.locator("#cc-tag")).toBeHidden();
});

test("the agent's model and effort: chosen before and during a conversation, saved for it; its commands go to it as written", async ({ page }) => {
  await boot(page);
  await expect(chip(page)).toHaveText(/Claude Code · (your account|a tua conta)/);
  await firstTurn(page, "hello");
  await expect(chip(page)).toHaveText("Claude Code · Opus High");
  // during a turn: seen and saved at once, set in the session before the next message
  await chip(page).click();
  await expect(page.locator('#cc-pop [data-action="cc-opt"]')).toHaveCount(5);
  await page.screenshot({ path: test.info().outputPath("agent-model-menu.png") });
  await page.locator('#cc-pop [data-on="effort|max"]').click();
  await expect(chip(page)).toHaveText("Claude Code · Opus Max");
  await expect.poll(() => callsOf(page, "agents_options_save")).toEqual([{ agent: "claude-code", options: { effort: "max" } }]);
  const set = async () => (await callsOf(page, "agents_acp_options")).map((a) => a.options).filter((o) => Object.keys(o as object).length);
  expect(await set()).toEqual([]);
  await page.keyboard.press("Escape");
  await endTurn(page);
  await expect(page.locator("#cc-send")).not.toHaveClass(/stop/);
  // the agent's own «/debug», not dxtutor's: two rows, the second is the agent's
  await page.locator("#ag-input").click();
  await page.keyboard.type("/debug");
  await expect(rows(page)).toHaveCount(2);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator("#cc-tag b")).toHaveText("/debug");
  await page.keyboard.type("now");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await callsOf(page, "agents_acp_prompt")).map((a) => a.text).at(-1)).toBe("/debug now");
  expect(await set()).toEqual([{ effort: "max" }]);
  await endTurn(page);
  await expect(page.locator("#cc-send")).not.toHaveClass(/stop/);
  // idle: at once; the small model has no effort, and its row goes away
  await chip(page).click();
  await page.locator('#cc-pop [data-on="model|haiku"]').click();
  await expect.poll(set).toEqual([{ effort: "max" }, { model: "haiku" }]);
  await expect(chip(page)).toHaveText("Claude Code · Haiku");
  // remembered for this agent when the app opens again
  await page.reload();
  await waitForFile(page, "src/lib.rs");
  await expect(chip(page)).toHaveText("Claude Code · Haiku");
});

test("an agent that announces no options shows no selector", async ({ page }) => {
  await boot(page, false);
  await firstTurn(page, "hello");
  await chip(page).click();
  await expect(page.locator("#cc-pop")).toBeVisible();
  await expect(page.locator('#cc-pop [data-action="cc-opt"]')).toHaveCount(0);
  await expect(page.locator("#cc-pop")).toContainText(/Claude Code does not let you choose|não deixa escolher/);
});

test("at every width of the panel the bar is one line and the stop button stays inside the box", async ({ page }) => {
  await boot(page);
  await firstTurn(page, "hello");
  await expect(chip(page)).toHaveText("Claude Code · Opus High");
  for (const w of [240, 260, 280, 300, 320, 340, 356, 380, 400, 420, 440, 460, 480, 500, 520, 560, 600, 700]) {
    await page.evaluate((x) => document.documentElement.style.setProperty("--agent-w", x + "px"), w);
    const m = await page.evaluate(() => {
      const box = document.getElementById("cc")!.getBoundingClientRect(), send = document.getElementById("cc-send")!.getBoundingClientRect();
      const mid = (e: Element) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
      const seen = [...document.querySelectorAll(".cc-bar > *")].filter((e) => e.getBoundingClientRect().width > 0 && !e.classList.contains("cc-sp"));
      const rights = seen.map((e) => e.getBoundingClientRect());
      return {
        room: box.right - send.right,
        oneLine: seen.every((e) => Math.abs(mid(e) - (send.top + send.height / 2)) < 3),
        overlap: rights.some((r, i) => i > 0 && r.left < rights[i - 1].right - 1),
        model: document.getElementById("cc-model")!.getBoundingClientRect().width,
      };
    });
    expect(m.room, `width ${w}`).toBeGreaterThanOrEqual(4);
    expect(m.room, `width ${w}`).toBeLessThan(20);
    expect({ w, oneLine: m.oneLine, overlap: m.overlap }).toEqual({ w, oneLine: true, overlap: false });
    expect(m.model, `the model still shows at ${w}`).toBeGreaterThan(24);
    if (w === 300 || w === 380 || w === 460) await page.locator("#cc").screenshot({ path: test.info().outputPath(`bar-${w}.png`) });
  }
});
