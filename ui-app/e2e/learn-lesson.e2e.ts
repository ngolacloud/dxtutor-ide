/* ═══════════ Learning Track — an interactive lesson ═══════════
   The real app in desktop mode against a scripted backend: the lesson opens in the reader in the IDE's language, the program
   the learner changed is the one that runs, the text under the caret is the highlighted one, and the memory goes step by step. */
import { test, expect, type Page } from "@playwright/test";

function fakeBackend(locale: string): void {
  const calls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
  const invoke = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    calls.push({ cmd, args });
    switch (cmd) {
      case "app_info": return { version: "e2e", os: "linux", home: "/home/e2e", openAtStart: null };
      case "exec": return { code: 128, stdout: "", stderr: "" };
      case "get_providers_config": return { anthropicKey: "sk-e2e" };
      case "list_providers": case "plugin_list": case "list_courses": return [];
      case "learn_run": return String(args.code).includes("clone")
        ? { ok: true, stdout: "milho and milho\n", stderr: "" }
        : { ok: false, stdout: "", stderr: "   Compiling student v0.1.0\nerror[E0382]: borrow of moved value: `shelf`\n" };
      default: return null;
    }
  };
  const w = window as unknown as Record<string, unknown>;
  w.__TAURI__ = { core: { invoke }, event: { listen: async () => () => undefined } };
  w.__fake = { calls };
  try {
    localStorage.setItem("dx2.locale", JSON.stringify(locale));
    localStorage.setItem("dx2.lt3", JSON.stringify({ lang: "rust", levels: ["basic", "intermediate", "advanced"], done: {}, open: {}, show: {}, cur: "c6-ownership" }));
  } catch { /* sem storage */ }
}

async function open(page: Page, locale: string): Promise<void> {
  await page.addInitScript(fakeBackend, locale);
  await page.goto("/index.html");
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
  await page.evaluate(() => (window as unknown as { openLesson(): void }).openLesson());
  await expect(page.locator(".lb header h2")).toBeVisible();
}

test("a lesson: the error, the learner's fix, the memory step by step", async ({ page }) => {
  await open(page, "ptAO");
  await expect(page.locator(".lb header h2")).toHaveText("Um valor, um dono");
  const block = page.locator("#lb-use-after-move");
  await block.scrollIntoViewIfNeeded();
  await block.locator('[data-action="lb-run"]').click();
  await expect(block.locator(".lb-out.bad pre")).toHaveText("error[E0382]: borrow of moved value: `shelf`");
  await expect(block.locator(".lb-note")).toContainText("moved here");

  const ta = block.locator("textarea");
  await ta.fill('fn main() {\n    let shelf = String::from("milho");\n    let bag = shelf.clone();\n    println!("{shelf} and {bag}");\n}');
  await expect(block.locator(".lb-hl")).toContainText("shelf.clone()");
  // the transparent text and the highlighted one are on the same grid: same line height, same first column
  const off = await block.evaluate((el) => {
    const t = el.querySelector("textarea")!;
    const first = el.querySelector<HTMLElement>(".lb-hl .lb-l code")!;
    const cs = getComputedStyle(t);
    return {
      x: Math.abs(t.getBoundingClientRect().left + parseFloat(cs.paddingLeft) - first.getBoundingClientRect().left),
      y: Math.abs(t.getBoundingClientRect().top + parseFloat(cs.paddingTop) - first.parentElement!.getBoundingClientRect().top),
      h: Math.abs(t.getBoundingClientRect().height - el.querySelector<HTMLElement>(".lb-hl")!.getBoundingClientRect().height),
      same: cs.fontSize === getComputedStyle(first).fontSize && cs.lineHeight === getComputedStyle(first).lineHeight && cs.fontFamily === getComputedStyle(first).fontFamily,
    };
  });
  expect(off.same).toBe(true);
  expect(Math.max(off.x, off.y, off.h)).toBeLessThan(1.5);
  await block.locator('[data-action="lb-run"]').click();
  await expect(block.locator(".lb-out.ok pre")).toHaveText("milho and milho");
  const ran = await page.evaluate(() => (window as unknown as { __fake: { calls: Array<{ cmd: string; args: { code?: string } }> } }).__fake.calls.filter((c) => c.cmd === "learn_run").map((c) => c.args.code ?? ""));
  expect(ran.length).toBe(2);
  expect(ran[1]).toContain("shelf.clone()");

  const mem = page.locator("#lb-move");
  await mem.locator('[data-action="lb-frame"]').nth(1).click();
  await expect(mem.locator(".lb-slot.moved b")).toHaveText("shelf");
  await expect(mem.locator(".lb-mem h4").first()).toHaveText("Pilha");
  // nothing in the reader is wider than it
  expect(await page.evaluate(() => { const r = document.getElementById("lt-res")!; return r.scrollWidth - r.clientWidth; })).toBeLessThanOrEqual(1);
});

test("the same lesson in English", async ({ page }) => {
  await open(page, "en");
  await expect(page.locator(".lb header h2")).toHaveText("One value, one owner");
  await expect(page.locator("#lb-move .lb-mem h4").first()).toHaveText("Stack");
});
