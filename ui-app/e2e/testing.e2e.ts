/* ═══════════ A6 — Testing: real runners, per-test results, history (docs/v2/UI-AUDIT.md item 3) ═══════════
   The real app in desktop mode against a scripted backend that answers `test_runners`,
   `test_run` and `test_history` the way `commands/tests.rs` does: a cargo runner (and a Maven
   one whose tool is missing), a run with one pass and one failure, and the kept history.
   Proves the pane draws the runners, the results by suite, the failure detail and the
   history cards, that «Run this test» and «Δ» ask the backend for the right scope, and that
   «Fix with Co-Dev» hands the failure to the agent. */
import { test, expect, type Page } from "@playwright/test";

function fakeBackend(): void {
  type Handler = (e: { payload: unknown }) => void;
  const listeners: Record<string, Handler[]> = {};
  const calls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
  const runs: Array<Record<string, unknown>> = [];
  const result = (name: string, status: string, extra: Record<string, unknown> = {}) => ({ id: `cargo:lexer::${name}`, name, suite: "lexer", file: null, status, durationMs: 4, message: null, output: null, ...extra });
  const invoke = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    calls.push({ cmd, args });
    switch (cmd) {
      case "app_info":
        return { version: "e2e", os: "linux", home: "/home/e2e", openAtStart: "/proj" };
      case "exec":
        return String(args.program) === "git" ? { code: 128, stdout: "", stderr: "" } : { code: 0, stdout: "e2e\n", stderr: "" };
      case "load_workspace":
        return { root: "/proj", name: "proj", files: [{ path: "Cargo.toml", content: "[package]\nname = \"lexer\"\n" }, { path: "src/lib.rs", content: "pub fn lex() {}\n" }], skipped: 0, truncated: false };
      case "get_providers_config":
        return { anthropicKey: "sk-e2e" };
      case "list_providers":
      case "list_tests":
        return [];
      case "test_runners":
        return [
          { id: "cargo:.", kind: "cargo", dir: ".", command: "cargo test", available: true, reason: "", coverageMissing: "", benches: true },
          { id: "maven:java", kind: "maven", dir: "java", command: "mvn test", available: false, reason: "mvn is not installed", coverageMissing: "mvn is not installed" },
          { id: "k6:load/api.js", kind: "k6", dir: "load/api.js", command: "k6 run load/api.js", available: true, reason: "", coverageMissing: "-", benches: true, addresses: ["http://localhost:8080"] },
          { id: "playwright:playwright.config.ts", kind: "playwright", dir: ".", command: "playwright test --config playwright.config.ts", available: true, reason: "", coverageMissing: "-", tags: ["fast", "slow"] },
        ];
      case "test_artifact":
        return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
      case "test_run": {
        const scope = args.scope as { kind: string; name?: string };
        if (String(args.runner).startsWith("playwright:")) {
          const c = { id: "playwright:e2e/a.spec.ts::pays", name: "pays", suite: "e2e/a.spec.ts", file: "e2e/a.spec.ts", line: 5, status: "failed", durationMs: 40, message: "Expected: 2", output: null, artifacts: [{ name: "screenshot", path: "out/s.png", kind: "image" }, { name: "trace", path: "out/trace.zip", kind: "trace" }] };
          return { runner: args.runner, kind: "playwright", command: "playwright test", ran: true, ok: false, durationMs: 40, results: [c], output: "", note: "", coverage: null, benches: [] };
        }
        if (scope.kind === "bench") {
          const k6 = String(args.runner).startsWith("k6:");
          const b = { name: k6 ? "http_req_duration" : "fold/small", suite: k6 ? "load/api.js" : "", ns: k6 ? 12_500_000 : 1.79, low: k6 ? null : 1.7, high: k6 ? null : 1.9, p95: k6 ? 30_000_000 : null, bytes: null, allocs: null, change: k6 ? null : -12.5 };
          return { runner: args.runner, kind: k6 ? "k6" : "cargo", command: "bench", ran: true, ok: true, durationMs: 900, results: [], output: "", note: "", coverage: null, benches: [b] };
        }
        const results = scope.kind === "case"
          ? [result(String(scope.name), "passed")]
          : [result("tests::digits", "passed", { durationMs: 12 }), result("tests::eof", "failed", { durationMs: 230, message: "assertion `left == right` failed\n  left: 3\n right: 4", output: "thread 'tests::eof' panicked at src/lib.rs:20:9" }), result("tests::unicode", "skipped")];
        const p = results.filter((r) => r.status === "passed").length, f = results.filter((r) => r.status === "failed").length;
        runs.unshift({ id: runs.length + 1, at: Date.now(), runner: "cargo:.", command: "cargo test", scope: scope.kind, ok: f === 0, durationMs: 1840, passed: p, failed: f, skipped: results.length - p - f });
        return { runner: "cargo:.", kind: "cargo", command: "cargo test", ran: true, ok: f === 0, durationMs: 1840, results, output: "test result: FAILED. 1 passed; 1 failed", note: "", coverage: scope.kind === "coverage" ? { unit: "lines", covered: 9, total: 12, files: [{ file: "src/lib.rs", covered: 9, total: 12, missed: [[1, 1]] }] } : null };
      }
      case "test_history":
        return {
          runs: runs.length ? [...runs, { id: 0, at: Date.now() - 3_600_000, runner: "cargo:.", command: "cargo test", scope: "all", ok: true, durationMs: 1700, passed: 3, failed: 0, skipped: 0 }] : [],
          cases: runs.length
            ? [
                { caseId: "cargo:lexer::tests::eof", name: "tests::eof", suite: "lexer", recent: "fpf", last: "failed", flips: 2, flaky: true, avgMs: 230, lastMessage: "assertion failed" },
                { caseId: "cargo:lexer::tests::digits", name: "tests::digits", suite: "lexer", recent: "pp", last: "passed", flips: 0, flaky: false, avgMs: 12, lastMessage: null },
              ]
            : [],
        };
      case "codev_agent_start":
        return "S1";
      default:
        return null;
    }
  };
  const w = window as unknown as Record<string, unknown>;
  w.__TAURI__ = { core: { invoke }, event: { listen: async (event: string, h: Handler) => { (listeners[event] ||= []).push(h); return () => undefined; } } };
  w.__fake = { calls, emit: (event: string, payload: unknown) => (listeners[event] ?? []).forEach((h) => h({ payload })) };
}

async function boot(page: Page): Promise<void> {
  await page.addInitScript(fakeBackend);
  await page.goto("/index.html");
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
  await page.waitForFunction(() => Object.keys((window as unknown as { FS: Record<string, unknown> }).FS).some((k) => k.endsWith("src/lib.rs")));
}

const calls = (page: Page, cmd: string) =>
  page.evaluate((cmd) => (window as unknown as { __fake: { calls: Array<{ cmd: string; args: Record<string, unknown> }> } }).__fake.calls.filter((c) => c.cmd === cmd).map((c) => c.args), cmd);

test("the Testing pane: real runners, results by suite, failure detail, history and Co-Dev", async ({ page }) => {
  await boot(page);
  await page.locator('#activity .act[data-pane="test"]').first().click();
  const pane = page.locator("#pane-test");
  await expect(pane.locator(".tr-runner")).toHaveCount(4);
  await expect(pane).toContainText("mvn is not installed");
  await expect(pane).toContainText("No runs kept yet");

  // run all: per-test results by suite, then the history cards
  await pane.locator('[data-action="runner-all"][data-on="cargo:."]').click();
  await expect(pane.locator(".tr-case")).toHaveCount(3);
  await expect(pane.locator(".tr-sum")).toContainText("1 passed");
  await expect(pane.locator(".tr-sum")).toContainText("1 failed");
  await expect(pane.locator(".tr-cards")).toContainText("Pass rate");
  await expect(pane.locator(".tr-cards")).toContainText("eof");
  expect((await calls(page, "test_run")).at(-1)).toEqual({ root: "/proj", runner: "cargo:.", scope: { kind: "all" } });

  // the failure's detail
  await pane.locator('[data-action="case-select"][data-on="cargo:.|cargo:lexer::tests::eof"]').click();
  await expect(pane.locator(".tr-msg")).toContainText("left: 3");
  await expect(pane.locator(".tr-detail .tr-out")).toContainText("src/lib.rs:20:9");
  await page.screenshot({ path: test.info().outputPath("a6-testing.png") });

  // one test on its own, with the name cargo needs
  await pane.locator('[data-action="case-run"][data-on="cargo:.|cargo:lexer::tests::eof"]').click();
  await expect.poll(async () => (await calls(page, "test_run")).at(-1)).toEqual({ root: "/proj", runner: "cargo:.", scope: { kind: "case", name: "tests::eof" } });
  await expect(pane.locator(".tr-sum")).toContainText("2 passed");

  // affected tests: the backend takes the files from git
  await pane.locator('[data-action="runner-changed"][data-on="cargo:."]').click();
  await expect.poll(async () => (await calls(page, "test_run")).at(-1)).toEqual({ root: "/proj", runner: "cargo:.", scope: { kind: "changed", files: [] } });

  // ADR-0018 G6: the coverage, and a file of it opens in the editor
  await pane.locator('[data-action="runner-coverage"][data-on="cargo:."]').click();
  await expect(pane.locator(".tr-cov-hd")).toContainText("75%");
  expect((await calls(page, "test_run")).at(-1)).toEqual({ root: "/proj", runner: "cargo:.", scope: { kind: "coverage" } });
  await page.screenshot({ path: test.info().outputPath("g6-coverage.png") });
  await pane.locator(".tr-cov-row").click();
  await expect(page.locator("#ed-hl")).toContainText("pub fn lex");

  // ADR-0018 G8: the benchmarks; a load test asks first, and refusing it runs nothing
  await pane.locator('[data-action="runner-bench"][data-on="cargo:."]').click();
  await expect(pane.locator(".tr-bench")).toContainText("1.79 ns");
  await expect(pane.locator(".tr-ch")).toContainText("-12.5%");
  const loads = async () => (await calls(page, "test_run")).filter((c) => c.runner === "k6:load/api.js").length;
  await pane.locator('[data-action="runner-bench"][data-on="k6:load/api.js"]').click();
  await expect(page.locator("#approval")).toContainText("http://localhost:8080");
  await page.locator("#appr-no").click();
  await expect.poll(async () => (await calls(page, "audit_record")).length).toBe(1);
  expect(await loads()).toBe(0);
  await pane.locator('[data-action="runner-bench"][data-on="k6:load/api.js"]').click();
  await page.locator("#appr-ok").click();
  await expect(pane).toContainText("p95 30 ms");
  expect(await loads()).toBe(1);
  await page.screenshot({ path: test.info().outputPath("g8-benchmarks.png") });

  // ADR-0018 G7: «Watch» runs the tests of a file somebody else changed on disk
  await pane.locator('[data-action="watch"]').check({ force: true });
  await expect.poll(async () => await calls(page, "test_watch")).toEqual([{ root: "/proj", on: true }]);
  await page.evaluate(() => (window as unknown as { __fake: { emit: (e: string, p: unknown) => void } }).__fake.emit("tests://changed", { root: "/proj", files: ["src/new.rs"] }));
  await expect.poll(async () => (await calls(page, "test_run")).at(-1)).toEqual({ root: "/proj", runner: "cargo:.", scope: { kind: "changed", files: ["src/new.rs"] } });
  await pane.locator('[data-action="watch"]').uncheck({ force: true });

  // ADR-0018 G7: the end-to-end tests by tag, and the screenshot a failure left
  await pane.locator('[data-action="runner-tag"][data-on^="slow|"]').click();
  await expect.poll(async () => (await calls(page, "test_run")).at(-1)).toEqual({ root: "/proj", runner: "playwright:playwright.config.ts", scope: { kind: "tag", name: "slow" } });
  await pane.locator('[data-action="case-select"][data-on^="playwright:"]').click();
  await pane.locator('[data-action="shot-toggle"]').click();
  await expect(pane.locator("img.tr-shot")).toBeVisible();
  expect(await calls(page, "test_artifact")).toEqual([{ root: "/proj", path: "out/s.png" }]);
  await page.screenshot({ path: test.info().outputPath("g7-playwright.png") });

  // «Fix with Co-Dev» sends the failure to the agent
  await pane.locator('[data-action="case-select"][data-on="cargo:.|cargo:lexer::tests::eof"]').click();
  if (!(await pane.locator(".tr-detail").count())) await pane.locator('[data-action="case-select"][data-on="cargo:.|cargo:lexer::tests::eof"]').click();
  await pane.locator('[data-action="ask-failure"][data-on="fix|cargo:.|cargo:lexer::tests::eof"]').click();
  await expect.poll(async () => JSON.stringify(await calls(page, "codev_agent_send"))).toContain("tests::eof");
});
