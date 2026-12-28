/* ═══════════ The editor goes where Co-Dev is (2026-12-26) ═══════════
   The owner's report: «Next block» did nothing, and when the agent began to write further down the editor did not go
   there. In a real browser (jsdom has no layout), on a long file: a block already on screen is pointed at; the change
   that starts while the file is read back from disk is followed; and so is each block after a human scroll. */
import { test, expect, type Page } from "@playwright/test";
import { waitForFile } from "./open-file";

const LIB = Array.from({ length: 600 }, (_, i) => `let v${i + 1} = ${i};`).join("\n") + "\n";

/** Runs in the page before any script: the fake desktop backend. */
function fakeBackend(lib: string): void {
  type Handler = (e: { payload: unknown }) => void;
  const listeners: Record<string, Handler[]> = {};
  const files: Record<string, string> = { "src/lib.rs": lib };
  const calls: Array<{ cmd: string; args: unknown }> = [];
  const emit = (event: string, payload: unknown) => (listeners[event] || []).forEach((h) => h({ payload }));
  const agent = (session: string, event: unknown) => emit("codev-agent://event", { session, event });
  const later = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let reviewed: ((d: Array<{ hunk: string; accept: boolean; reason?: string }>) => void) | null = null;
  const NEW_LINE = "    while let Some(_c) = chars.iter().next() {\n";

  async function turn(session: string): Promise<void> {
    const L = (n: number) => files["src/lib.rs"].split("\n")[n - 1] + "\n";
    const SHORT = "    // a comment that takes a while to write\n    let x = 1;\n";
    const write = (hunk: string, n: number, TEXT = SHORT) => {
      agent(session, { kind: "hunk_start", hunk, call: hunk[0], path: "src/lib.rs", op: "replace", range: { start: n, end: n }, base: "ab", old: L(n) });
      agent(session, { kind: "hunk_chunk", hunk, text: TEXT });
      agent(session, { kind: "hunk_end", hunk, text: TEXT, lines: { added: 2, removed: 1 } });
    };
    const decision = () => new Promise((r) => (reviewed = r as typeof reviewed));
    // two blocks close to each other, both on screen
    write("a:1", 10);
    write("a:2", 14);
    agent(session, { kind: "hunk_review", call: "a", hunks: ["a:1", "a:2"], reason: "r" });
    await decision();
    // applied, and the next change starts at once, far below, while the file is still being read back from disk
    const ls = files["src/lib.rs"].split("\n");
    ls.splice(13, 1, ...SHORT.trimEnd().split("\n"));
    ls.splice(9, 1, ...SHORT.trimEnd().split("\n"));
    files["src/lib.rs"] = ls.join("\n");
    for (const hunk of ["a:1", "a:2"]) agent(session, { kind: "hunk_applied", hunk, provisional: false, fingerprint: "cd" });
    // long enough for the human to scroll away in the middle of it
    write("b:1", 300, "    // one more line of a longer block\n".repeat(3));
    write("b:2", 560);
    agent(session, { kind: "hunk_review", call: "b", hunks: ["b:1", "b:2"], reason: "r" });
    await decision();
    agent(session, { kind: "done", outcome: { type: "done", truncated: false } });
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
        // a real disk takes a while: the next block is already being followed when the editor is built again at the
        // top (read back at once, the version with the defect passed)
        if (calls.some((c) => c.cmd === "codev_agent_send")) await later(400);
        return { root: "/proj", name: "proj", files: Object.entries(files).map(([path, content]) => ({ path, content })), skipped: 0, truncated: false };
      case "write_file":
        files[String(args.rel ?? args.path)] = String(args.content ?? "");
        return null;
      case "get_providers_config":
        return { anthropicKey: "sk-e2e" };
      case "list_providers":
        return [];
      case "codev_agent_start":
        return "S1";
      case "codev_agent_send":
        void turn(String(args.sessionId));
        return null;
      case "codev_agent_review":
        reviewed?.(args.decisions as Array<{ hunk: string; accept: boolean }>);
        return null;
      case "keys_status":
        return {};
      case "list_symbols":
        return [{ name: "count", kind: "function", file: "src/lib.rs", line: 1, col: 4 }];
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
  w.__fake = { calls, files };
}

async function boot(page: Page): Promise<void> {
  await page.addInitScript(fakeBackend, LIB);
  await page.goto("/index.html");
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
  // the desktop boot opened the fake folder
  await waitForFile(page, "src/lib.rs");
}

async function askCodev(page: Page, text: string): Promise<void> {
  const input = page.locator("#ag-input");
  await input.click();
  await input.fill(text);
  await input.press("Enter");
}

const top = (page: Page) => page.evaluate(() => document.getElementById("ebody")!.scrollTop);

test("Next block points at the next one, and the editor follows each block Co-Dev writes", async ({ page }) => {
  test.setTimeout(60_000); // the typing is paced for a human to read
  await boot(page);
  await askCodev(page, "muda");
  const bar = (id: string) => page.locator(`.hk-bar[data-hunk="${id}"]`);

  // both blocks fit on screen: the click cannot scroll, so the next one is pointed at
  await bar("a:1").locator('[data-action="hunk-accept"]').click();
  await expect(bar("a:2")).toHaveClass(/hk-here/);
  await bar("a:1").locator('[data-action="hunk-next"]').click();
  await expect(bar("a:2")).toHaveClass(/hk-pulse/);
  await expect(bar("a:2")).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath("next-block.png") });

  // decided: the file is read back (the editor starts at the top) and the new change is written far below
  await bar("a:2").locator('[data-action="hunk-accept"]').click();
  await page.waitForFunction(() => document.getElementById("ebody")!.scrollTop > 5000);
  // from here on, every frame: reading the file back must not pass by the top, nor build the editor again
  await page.evaluate(() => {
    const w = window as unknown as { __min: number; __ta: Element | null };
    w.__min = Infinity;
    w.__ta = document.getElementById("ed-ta");
    const look = () => { w.__min = Math.min(w.__min, document.getElementById("ebody")!.scrollTop); requestAnimationFrame(look); };
    look();
  });
  await expect(page.locator("#ed-ta")).toHaveValue(/let v9 = 8;\n    \/\/ a comment/); // read back
  await page.waitForTimeout(300);
  await expect(page.locator("#ed-hl .l.hk-writing")).toBeInViewport();
  expect(await page.evaluate(() => (window as unknown as { __min: number }).__min)).toBeGreaterThan(5000);
  expect(await page.evaluate(() => (window as unknown as { __ta: Element }).__ta === document.getElementById("ed-ta"))).toBe(true);
  await expect(page.locator("#hk-back")).toHaveCount(0);

  // the human looks elsewhere: this block is left alone, the next one is followed again
  const box = (await page.locator("#ebody").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -3000);
  await expect(page.locator("#hk-back")).toBeVisible();
  await expect.poll(() => top(page), { timeout: 25_000 }).toBeGreaterThan(11000);
  await expect(page.locator("#hk-back")).toHaveCount(0);

  // from the first to the next, far away
  await page.locator('.hk-bar[data-hunk="b:2"] [data-action="hunk-accept"]').click();
  await expect(bar("b:1")).toBeInViewport();
  await expect(bar("b:1")).toHaveClass(/hk-here/);
});
