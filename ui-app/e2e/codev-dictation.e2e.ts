/* ═══════════ Dictation in the Co-Dev box ═══════════
   The real app in a real browser, in desktop mode, against a scripted backend that answers `dictation_*` as
   `src-tauri/src/dictation.rs` does. Proves: with nothing installed the box says what is missing, with one command for
   each piece, and stays until closed; with it installed the click records, Enter writes the text in the box without
   sending it, Esc throws the recording away; and a refused microphone says where it is allowed. */
import { test, expect, type Page } from "@playwright/test";
import { waitForFile } from "./open-file";

function fakeBackend(): void {
  const calls: string[] = [];
  const state = { ready: false, recording: false, error: "" };
  const invoke = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    if (cmd.startsWith("dictation_")) calls.push(cmd);
    switch (cmd) {
      case "app_info":
        return { version: "e2e", os: "macos", home: "/home/e2e", configDir: "/home/e2e/.config/dxtutor", openAtStart: "/proj" };
      case "exec":
        return args.program === "whoami" || args.program === "hostname" ? { code: 0, stdout: "e2e\n", stderr: "" } : { code: 128, stdout: "", stderr: "not a git repository" };
      case "load_workspace":
        return { root: "/proj", name: "proj", files: [{ path: "src/lib.rs", content: "fn a() {}\n" }], skipped: 0, truncated: false };
      case "get_providers_config":
      case "keys_status":
        return {};
      case "list_providers":
        return [];
      case "dictation_status":
        return { ready: state.ready, binary: null, model: null, recorder: "ffmpeg", missing: state.ready ? [] : ["whisper", "model", "recorder"], recording: state.recording, device: null, os: "macos" };
      case "dictation_start":
        state.recording = true;
        return null;
      case "dictation_stop":
        state.recording = false;
        if (state.error) throw state.error;
        return "explain this function";
      case "dictation_cancel":
        state.recording = false;
        return null;
      default:
        return null;
    }
  };
  (window as unknown as { __e2e: unknown }).__e2e = { calls, state };
  (window as unknown as { __TAURI__: unknown }).__TAURI__ = { core: { invoke, Channel: class { onmessage: unknown = null; } }, event: { listen: async () => () => undefined } };
}

type Hook = { __e2e: { calls: string[]; state: { ready: boolean; recording: boolean; error: string } } };
const calls = (page: Page) => page.evaluate(() => (window as unknown as Hook).__e2e.calls);
const set = (page: Page, s: Partial<Hook["__e2e"]["state"]>) => page.evaluate((v) => void Object.assign((window as unknown as Hook).__e2e.state, v), s);

test("the microphone: what is missing, the text in the box, Esc, and a refused permission", async ({ page }) => {
  await page.addInitScript(fakeBackend);
  await page.goto("/");
  await waitForFile(page, "src/lib.rs");
  const mic = page.locator("#cc-mic"), box = page.locator("#ag-input"), note = page.locator("#cc-note");

  await mic.click();
  await expect(note.locator("code")).toHaveCount(3);
  await expect(note).toContainText("brew install whisper-cpp");
  await expect(note).toContainText("brew install ffmpeg");
  const inside = await page.evaluate(() => {
    const a = document.querySelector("#cc")!.getBoundingClientRect(), b = document.querySelector("#cc-note")!.getBoundingClientRect();
    return b.left >= a.left && b.right <= a.right && document.querySelector("#cc-note")!.scrollWidth <= document.querySelector("#cc-note")!.clientWidth;
  });
  expect(inside).toBe(true);
  expect(await calls(page)).not.toContain("dictation_start");
  await note.locator('[data-action="cc-note-close"]').click();
  await expect(note).toHaveCount(0);

  await set(page, { ready: true });
  await box.fill("please");
  await mic.click();
  await expect(mic).toHaveClass(/\brec\b/);
  await expect(box).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(box).toHaveValue("please explain this function");
  await expect(mic).not.toHaveClass(/\brec\b/);

  await mic.click();
  await expect(mic).toHaveClass(/\brec\b/);
  await page.keyboard.press("Escape");
  await expect(mic).not.toHaveClass(/\brec\b/);
  expect((await calls(page)).at(-1)).toBe("dictation_cancel");
  await expect(box).toHaveValue("please explain this function");

  await set(page, { error: "DICTATION:silent" });
  await mic.click();
  await expect(mic).toHaveClass(/\brec\b/);
  await mic.click();
  await expect(note).toContainText("Privacy & Security › Microphone");
});
