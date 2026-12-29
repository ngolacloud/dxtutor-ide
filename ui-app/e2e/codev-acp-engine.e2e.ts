/* ═══════════ ADR-0010 A2 — the Co-Dev conversation on an agent of the person's account (ACP) ═══════════
   The real app in a real browser, in desktop mode, against a scripted backend: a fake `window.__TAURI__` answers the
   boot's IPC and plays the ACP host (`agents_detect`, `agents_acp_*`, `acp://event`) as `acp_host.rs` emits it — the
   agent's text, a tool, a permission request, a write that comes as a hunk, and the end of the turn. Proves: the
   «experimental» switch puts the installed ACP agents in the model menu; the chip says «· your account»; the start asks
   with the exact command; the permission is the conversation's «Allow», answered with the agent's «once» option; the
   write is decided in the editor and the decision goes back to the run; the conversation says it is not a dxtutor cost.
   Texts are matched in both languages: the browser runs the i18n layer (en by default). */
import { test, expect, type Page } from "@playwright/test";
import { waitForFile } from "./open-file";

const LIB = "fn greet() -> &'static str {\n    \"hi\"\n}\n";

function fakeBackend(lib: string): void {
  type Handler = (e: { payload: unknown }) => void;
  const listeners: Record<string, Handler[]> = {};
  const files: Record<string, string> = { "src/lib.rs": lib };
  const calls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
  const emit = (event: string, payload: unknown) => (listeners[event] || []).forEach((h) => h({ payload }));
  const acp = (o: Record<string, unknown>) => emit("acp://event", { run: "run-1", ...o });
  const update = (u: unknown) => acp({ kind: "update", update: u });
  let replied: ((v: unknown) => void) | null = null;
  let permitted: ((option: string | null) => void) | null = null;
  let reviewed: ((d: Array<{ hunk: string; accept: boolean }>) => void) | null = null;
  const NEW = "    \"hello\"\n";

  async function turn(): Promise<string> {
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "I will change the greeting." } });
    update({ sessionUpdate: "tool_call", toolCallId: "t1", kind: "edit", title: "Edit src/lib.rs", status: "pending" });
    const choice = (name: string, title: string, description: string, type: string, options: string[][], hints: Record<string, string>) => [
      { name, title, description, required: false, hints, kind: { type, options } },
      { name: `${name}_custom`, title: "Other", required: false, kind: { type: "text" } },
    ];
    await new Promise<unknown>((r) => {
      replied = r;
      emit("codev-agent://elicit", {
        session: "codev-acp:run-1", request: "el-1", server: "Gemini CLI", message: "Please answer the following questions.",
        fields: [
          ...choice("question_0", "Tone", "How should the greeting sound?", "choice", [["Warm", "Warm (recommended)"], ["Formal", "Formal"]], { Warm: "Short and friendly, as the rest of the app", Formal: "For a business audience" }),
          ...choice("question_1", "Languages", "Which languages should it cover?", "multiChoice", [["en", "English"], ["pt", "Portuguese"], ["fr", "French"]], { pt: "The team's own language" }),
        ],
      });
    });
    const option = await new Promise<string | null>((r) => {
      permitted = r;
      acp({
        kind: "permission",
        request: "perm-1",
        toolCall: { toolCallId: "t2", kind: "execute", title: "cargo test", rawInput: { command: "cd /proj && cargo test --workspace\nfor f in src/*.rs; do\n  echo \"$f\"\ndone", description: "Run the tests and list the sources" } },
        options: [
          { optionId: "always", name: "Always", kind: "allow_always" },
          { optionId: "y", name: "Allow", kind: "allow_once" },
          { optionId: "n", name: "Reject", kind: "reject_once" },
        ],
      });
    });
    const hunk = (e: unknown) => acp({ kind: "hunk", event: e });
    hunk({ kind: "hunk_start", hunk: "w1:1", call: "w1", path: "src/lib.rs", op: "replace", range: { start: 2, end: 2 }, base: "ab", old: "    \"hi\"\n" });
    hunk({ kind: "hunk_chunk", hunk: "w1:1", text: NEW });
    hunk({ kind: "hunk_end", hunk: "w1:1", text: NEW, lines: { added: 1, removed: 1 } });
    hunk({ kind: "hunk_review", call: "w1", hunks: ["w1:1"], reason: "the agent writes src/lib.rs" });
    const d = await new Promise<Array<{ hunk: string; accept: boolean }>>((r) => (reviewed = r));
    if (d.some((x) => x.accept)) {
      files["src/lib.rs"] = files["src/lib.rs"].replace("    \"hi\"\n", NEW);
      hunk({ kind: "hunk_applied", hunk: "w1:1", provisional: false, fingerprint: "cd" });
    } else hunk({ kind: "hunk_rejected", hunk: "w1:1", by: "human", reason: "no" });
    update({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" });
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: option === "y" ? " Done, tests allowed." : " Done." } });
    return "end_turn";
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
      case "write_file":
        files[String(args.rel ?? args.path)] = String(args.content ?? "");
        return null;
      case "get_providers_config":
        return {};
      case "list_providers":
        return [];
      case "keys_status":
        return {};
      case "agents_detect":
        return [
          { id: "gemini-cli", label: "Gemini CLI", program: "gemini", found: "/usr/bin/gemini", install: "npm i -g @google/gemini-cli", acp: { program: "gemini", args: ["--acp"], found: "/usr/bin/gemini", install: "npm i -g @google/gemini-cli" } },
          { id: "codex", label: "Codex", program: "codex", found: null, install: "npm i -g codex", acp: { program: "codex-acp", args: [], found: null, install: "npm i -g codex-acp" } },
        ];
      case "audit_record":
        return null;
      case "agents_acp_start":
        return { run: "run-1", agent: args.agent, label: "Gemini CLI", command: args.command, root: args.root };
      case "agents_acp_prompt":
        return turn();
      case "codev_agent_elicit_reply":
        replied?.(args);
        return true;
      case "agents_acp_permission":
        permitted?.((args.option as string | null) ?? null);
        return null;
      case "agents_acp_review":
        reviewed?.(args.decisions as Array<{ hunk: string; accept: boolean }>);
        return null;
      case "agents_acp_turn_diff":
        return { checkpoint: 1, tree: "a".repeat(40), files: [{ path: "src/lib.rs", status: "M", added: 1, removed: 1 }], more: 0 };
      case "agents_acp_turn_file":
        return { patch: "@@ -1,3 +1,3 @@\n pub fn greet() -> &'static str {\n-    \"hi\"\n+    \"hello\"\n }\n", before: "hi", after: "hello", binary: false, truncated: false };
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
  // the «experimental» switch of Settings, already on
  localStorage.setItem("dx2.codevAcp", "true");
}

type Fake = { __fake: { calls: Array<{ cmd: string; args: Record<string, unknown> }>; files: Record<string, string> } };
const callsOf = (page: Page, cmd: string) =>
  page.evaluate((c) => (window as unknown as Fake).__fake.calls.filter((x) => x.cmd === c).map((x) => x.args), cmd);

async function boot(page: Page): Promise<void> {
  await page.addInitScript(fakeBackend, LIB);
  await page.goto("/index.html");
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
  await waitForFile(page, "src/lib.rs");
}

test("a Co-Dev conversation runs on the agent of the person's account: start approved, permission once, the write reviewed in the editor", async ({ page }) => {
  await boot(page);
  // the model menu: the installed ACP agent under «Your account (experimental)»; the one not installed is not offered
  await page.locator("#cc-model").click();
  await expect(page.locator("#cc-pop")).toContainText(/Your account \(experimental\)|A tua conta \(experimental\)/);
  await expect(page.locator('[data-action="cc-account"][data-on="gemini-cli"]')).toBeVisible();
  await expect(page.locator('[data-action="cc-account"][data-on="codex"]')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("acp-menu.png") });
  await page.locator('[data-action="cc-account"][data-on="gemini-cli"]').click();
  await expect(page.locator("#cc-model")).toHaveText(/Gemini CLI · (your account|a tua conta)/);

  const input = page.locator("#ag-input");
  await input.click();
  await input.fill("change the greeting to hello");
  await input.press("Enter");

  // the start: the exact command of the catalogue, in the open folder; audited before it runs
  await expect(page.locator("#approval .appr-cmd")).toHaveText("/usr/bin/gemini --acp");
  await page.locator("#approval #appr-ok").click();
  await expect.poll(async () => (await callsOf(page, "agents_acp_start")).map((a) => `${a.agent} ${a.command}`)).toEqual(["gemini-cli /usr/bin/gemini --acp"]);
  const audits = await callsOf(page, "audit_record");
  expect(audits.map((a) => (a.entry as Record<string, unknown>).action)).toContain("agents.acp.start");

  // the agent's text, and the note that it runs on the person's plan
  await expect(page.locator("#ag-msgs")).toContainText("I will change the greeting.");
  await expect(page.locator("#ag-msgs")).toContainText(/not as a dxtutor cost|não como custo do dxtutor/);

  // the agent's questions: a card in the conversation — one choice, several, and nothing sent before an answer
  const card = page.locator("#ag-msgs .agent-question");
  await expect(card.locator(".aq-block")).toHaveCount(2);
  const send = card.locator(".aq-foot .gb.pri");
  await expect(send).toBeDisabled();
  await card.getByRole("radio", { name: /Warm/ }).click();
  await card.getByRole("checkbox", { name: /English/ }).click();
  await card.getByRole("checkbox", { name: /Portuguese/ }).click();
  await page.screenshot({ path: test.info().outputPath("acp-questions.png") });
  await send.click();
  await expect.poll(async () => (await callsOf(page, "codev_agent_elicit_reply")).map((a) => [a.action, a.content])).toEqual([["accept", { question_0: "Warm", question_1: ["en", "pt"] }]]);
  await expect(card).toHaveClass(/done/);

  // the permission: the conversation's «Allow», answered with the «once» option (never «always»)
  const allow = page.locator("#ag-msgs .gate .gb.pri");
  await expect(allow).toBeVisible();
  // it reads as a question, with the command whole and on its own lines
  await expect(page.locator("#ag-msgs .tool.asking .ask-t")).toContainText("Gemini CLI");
  await expect(page.locator("#ag-msgs .tool.asking .ask-t")).toBeInViewport();
  await expect(allow).toBeInViewport();
  await expect(page.locator("#ag-msgs .tool.asking .ask-b")).toHaveText(/cargo test --workspace\nfor f in/);
  await page.screenshot({ path: test.info().outputPath("acp-permission.png") });
  await allow.click();
  await expect(page.locator("#ag-msgs .tool.asking")).toHaveCount(0);
  await expect.poll(async () => (await callsOf(page, "agents_acp_permission")).map((a) => a.option)).toEqual(["y"]);

  // the write is a hunk in the editor: nothing on disk before the decision; Accept sends it back to the run
  const accept = page.locator('.hk-bar [data-action="hunk-accept"]');
  await expect(accept).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Fake).__fake.files["src/lib.rs"])).toBe(LIB);
  await page.screenshot({ path: test.info().outputPath("acp-hunk.png") });
  await accept.click();
  await expect.poll(async () => (await callsOf(page, "agents_acp_review")).map((a) => a.decisions)).toEqual([[{ hunk: "w1:1", accept: true }]]);
  await expect(page.locator("#ag-msgs")).toContainText("Done, tests allowed.");
  expect(await page.evaluate(() => (window as unknown as Fake).__fake.files["src/lib.rs"])).toContain('"hello"');
  // A2e: what the turn changed, at the end of its reply; the diff opens beside the editor, asked to the same run
  await expect(page.locator("#ag-msgs .td-sum")).toContainText(/(1 file changed|1 ficheiro alterado) \+1 −1/);
  await page.locator("#ag-msgs .td-open").click();
  await expect(page.locator("#td-side .td-sub")).toHaveText(/start of turn 1|início do turno 1/);
  await expect(page.locator("#td-side .td-r-add .td-code")).toHaveText('    "hello"');
  expect((await callsOf(page, "agents_acp_turn_file")).map((a) => `${a.run} ${a.checkpoint} ${a.path}`)).toEqual(["run-1 1 src/lib.rs"]);
  // the agent v2 never started
  expect(await callsOf(page, "codev_agent_start")).toEqual([]);
  await page.screenshot({ path: test.info().outputPath("acp-done.png") });
});

test("choosing a model again leaves the agent of the account: the chip shows the model", async ({ page }) => {
  await boot(page);
  await page.locator("#cc-model").click();
  await page.locator('[data-action="cc-account"][data-on="gemini-cli"]').click();
  await expect(page.locator("#cc-model")).toHaveText(/your account|a tua conta/);
  await page.locator("#cc-model").click();
  await page.locator('[data-action="cc-model"]').first().click();
  await expect(page.locator("#cc-model")).not.toHaveText(/your account|a tua conta/);
  expect(await page.evaluate(() => localStorage.getItem("dx2.codevEngine"))).toBeNull();
});

test("ADR-0010 A8: an ACP agent started from «+ Agent» talks in the Co-Dev chat, with no other chat or tab", async ({ page }) => {
  await boot(page);
  // the switch of Settings off: choosing the agent here turns it on
  await page.evaluate(() => localStorage.removeItem("dx2.codevAcp"));
  const tabs = await page.locator("#tabs .tab").count();
  await page.locator('#ag-agents [data-action="agents:start"]').click();
  await page.locator("#pal-list .pi", { hasText: "Gemini CLI" }).click();
  const where = page.locator("#pal-list .pi", { hasText: /In the Co-Dev chat|No chat do Co-Dev/ });
  await expect(where).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("acp-where.png") });
  await where.click();
  await expect(page.locator("#cc-model")).toHaveText(/Gemini CLI · (your account|a tua conta)/);
  await expect(page.locator("#ag-input")).toBeFocused();
  expect(await page.locator("#tabs .tab").count()).toBe(tabs);
  expect(await callsOf(page, "agents_acp_start")).toEqual([]);

  // the first request starts it, with the exact command, and it answers in the same conversation
  await page.locator("#ag-input").fill("change the greeting to hello");
  await page.locator("#ag-input").press("Enter");
  await expect(page.locator("#approval .appr-cmd")).toHaveText("/usr/bin/gemini --acp");
  await page.locator("#approval #appr-ok").click();
  await expect(page.locator("#ag-msgs")).toContainText("I will change the greeting.");
  expect(await page.locator("#tabs .tab").count()).toBe(tabs);
  await page.screenshot({ path: test.info().outputPath("acp-in-codev.png") });
});
