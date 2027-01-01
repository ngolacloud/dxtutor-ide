import { describe, expect, it, vi, beforeEach } from "vitest";
import { blockers, canIntegrate, checkRows, evidenceText, parseEvent, parseIntegrated, parseState, type ReviewState } from "../src/features/integration/domain/types";
import { boardOf, issueRef, parseRef, refLabel } from "../src/features/integration/domain/issue-ref";
import { makeReviewService } from "../src/features/integration/application/review-service";
import type { ReviewDeps, ReviewGateway } from "../src/features/integration/application/ports";
import { INTEGRATION_MESSAGES, type IntegrationKey } from "../src/features/integration/application/messages";
import { conditionText, renderPanel, showPanel, type T } from "../src/features/integration/ui/panel-view";
import { renderProject } from "../src/features/project/ui/view";
import { parseProject } from "../src/features/project/domain/types";

/* Multi Co-Dev, phase 4: the review panel. The gate itself (the three conditions, stale tips, the exact
   command, the audit) is Rust's — `cargo test -p tutor-board integration`, `-p tutor-eval gitwork::integrate`,
   `-p dxtutor-ide codev_review`. Here: the backend's answers are narrowed so that nothing malformed opens the
   gate, the panel says every condition with its evidence and why «Integrate» is off, and the use case asks
   the shared approval dialog with the backend's command, audits a refusal and never integrates by itself. */

const t: T = (k, p) => {
  const s = INTEGRATION_MESSAGES.en[k];
  return p ? s.replace(/\{(\w+)\}/g, (all, n: string) => (n in p ? String(p[n]) : all)) : s;
};

const TIPS = { target: "main", base: "b".repeat(40), branch: "feature/dx-2-pay", head: "h".repeat(40) };

const review = (over: Record<string, unknown> = {}) => ({
  id: 7,
  key: "DX-2",
  tips: TIPS,
  candidate: "c".repeat(40),
  tree: "e".repeat(40),
  criteria: ["Given a cart When I pay Then it is paid", "Given a payment When the test runs Then it passes"],
  required: [{ name: "tests", command: "cargo test" }],
  checks: [{ name: "tests", command: "cargo test", exit: 0, passed: true, tail: "test result: ok. 3 passed", ms: 4200, timedOut: false }],
  archRules: true,
  arch: [],
  conflicts: [],
  scan: { tool: "built-in", files: 1, findings: [] },
  verdict: {
    overall: "met",
    summary: "Both hold.",
    criteria: [
      { index: 1, text: "Given a cart When I pay Then it is paid", status: "met", evidence: [{ kind: "file", ref: "src/pay.rs", lines: "1-4" }], note: "" },
      { index: 2, text: "Given a payment When the test runs Then it passes", status: "met", evidence: [{ kind: "test", ref: "pays" }, { kind: "output", ref: "tests", detail: "ok" }], note: "" },
    ],
  },
  reviewer: "claude-opus-5-5",
  tokensIn: 900,
  tokensOut: 100,
  state: "reviewed",
  error: null,
  actor: "Ana",
  created: 1,
  updated: 2,
  ...over,
});

const ok = (items: string[] = []) => ({ ok: true, code: "ok", items });
const no = (code: string, items: string[] = []) => ({ ok: false, code, items });

const raw = (over: Record<string, unknown> = {}) => ({
  key: "DX-2",
  title: "Pay by card",
  review: review(),
  running: false,
  tips: TIPS,
  tipsError: null,
  ahead: 2,
  checks: [{ name: "tests", command: "cargo test" }],
  criteria: review().criteria,
  gate: { checks: ok(["tests"]), reviewer: ok(), functional: ok(["Rita"]), ok: true },
  request: "git -C /p merge-tree …",
  requestBlocked: null,
  integrate: "git -C /p merge --ff-only " + "c".repeat(40),
  uncommitted: [],
  session: "S2",
  ...over,
});

const state = (over: Record<string, unknown> = {}): ReviewState => parseState(raw(over))!;

describe("the backend's answers, narrowed", () => {
  it("reads the gate, the review with its evidence, and what each button runs", () => {
    const s = state();
    expect(s.gate.ok).toBe(true);
    expect(s.review!.checks[0]).toMatchObject({ name: "tests", exit: 0, passed: true });
    expect(s.review!.verdict!.criteria[1].evidence.map(evidenceText)).toEqual(["test pays", "output tests — «ok»"]);
    expect(evidenceText({ kind: "file", ref: "src/pay.rs", lines: "1-4", detail: null })).toBe("src/pay.rs:1-4");
    expect(s.review!.scanFindings).toBe(0);
    expect(canIntegrate(s)).toBe(true);
    expect(parseIntegrated({ key: "DX-2", target: "main", commit: "c1", snapshot: 3, state: "done", session: null, worktreeRemoved: true, worktreeKept: [] })!.worktreeRemoved).toBe(true);
    expect(parseEvent({ root: "/p", key: "DX-2", review: 7, stage: "check", name: "tests", index: 0 })!.name).toBe("tests");
    expect(parseEvent({ stage: "x" })).toBeNull();
  });

  it("nothing malformed opens the gate", () => {
    // a gate without conditions: every one false
    const s = parseState(raw({ gate: { ok: true } }))!;
    expect(blockers(s).map((b) => b.id)).toEqual(["checks", "reviewer", "functional"]);
    expect(canIntegrate(s)).toBe(false);
    // the backend gave no command: no integration even with the gate open
    expect(canIntegrate(state({ integrate: null }))).toBe(false);
    // a review running: never
    expect(canIntegrate(state({ running: true }))).toBe(false);
    expect(parseState({ key: "DX-2" })).toBeNull();
    expect(parseState(null)).toBeNull();
  });

  it("the check rows follow the review's checks (or the project's, before a review)", () => {
    expect(checkRows(state()).map((r) => [r.name, r.run?.passed])).toEqual([["tests", true]]);
    expect(checkRows(state({ review: null })).map((r) => [r.name, r.run])).toEqual([["tests", null]]);
  });
});

describe("the panel", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("says every condition, with its evidence, and lets integrate only when all three hold", () => {
    const html = renderPanel(t, { key: "DX-2", state: state(), error: null, stage: null, busy: false, detected: null });
    document.body.innerHTML = html;
    const conds = [...document.querySelectorAll(".ig-cond")];
    expect(conds.map((c) => c.getAttribute("data-cond"))).toEqual(["checks", "reviewer", "functional"]);
    expect(conds.every((c) => c.classList.contains("ok"))).toBe(true);
    expect(conds[0].textContent).toContain("All passed on eeeeeeee: tests");
    expect(conds[0].textContent).toContain("cargo test");
    expect(conds[0].textContent).toContain("exit 0 · 4.2 s");
    expect(conds[1].textContent).toContain("src/pay.rs:1-4");
    expect(conds[1].textContent).toContain("claude-opus-5-5 · 1000 tokens");
    expect(conds[2].textContent).toContain("Recorded by Rita");
    const integrate = document.querySelector('[data-action="integration:integrate"]') as HTMLButtonElement;
    expect(integrate.disabled).toBe(false);
    expect(integrate.getAttribute("data-on")).toBe("DX-2");
  });

  it("with a condition off, Integrate is disabled and the panel says why", () => {
    const s = state({
      gate: { checks: no("stale_head", ["feature/dx-2-pay"]), reviewer: no("stale"), functional: no("criteria_changed", ["Rita"]), ok: false },
      integrate: null,
    });
    document.body.innerHTML = renderPanel(t, { key: "DX-2", state: s, error: null, stage: null, busy: false, detected: null });
    const integrate = document.querySelector('[data-action="integration:integrate"]') as HTMLButtonElement;
    expect(integrate.disabled).toBe(true);
    const foot = document.querySelector(".ig-foot")!.textContent!;
    expect(foot).toContain("Integrate is disabled until all three conditions hold.");
    expect(foot).toContain("feature/dx-2-pay moved since the review");
    expect(foot).toContain("Given by Rita for other acceptance criteria");
    expect(document.querySelectorAll(".ig-cond.bad")).toHaveLength(3);
  });

  it("names failed checks with their output, the conflict files, the reviewer's not met, and an unknown code as unknown", () => {
    const failed = state({
      review: review({ state: "checked", verdict: null, checks: [{ name: "tests", command: "cargo test", exit: 101, passed: false, tail: "test pays ... FAILED", ms: 900, timedOut: false }] }),
      gate: { checks: no("failed", ["tests"]), reviewer: no("skipped"), functional: ok(["Rita"]), ok: false },
      integrate: null,
    });
    document.body.innerHTML = renderPanel(t, { key: "DX-2", state: failed, error: null, stage: null, busy: false, detected: null });
    expect(document.querySelector(".ig-cond[data-cond=checks]")!.textContent).toContain("Failed: tests");
    expect(document.querySelector(".ig-tail")!.textContent).toBe("test pays ... FAILED");
    expect(document.querySelector(".ig-cond[data-cond=reviewer]")!.textContent).toContain("the checks must pass first");
    const s = state();
    expect(conditionText(t, "checks", no("conflict", ["src/cart.rs"]), s)).toContain("src/cart.rs");
    expect(conditionText(t, "reviewer", no("not_met", ["1"]), s)).toBe("Not met: criterion 1.");
    expect(conditionText(t, "checks", no("from_the_future"), s)).toBe("Unknown state (from_the_future).");
    expect(conditionText(t, "functional", { ok: true, code: "brand_new", items: [] }, s)).toBe("Unknown state (brand_new).");
  });

  it("S3: shows the reviewer's security findings, and a high one keeps Integrate off", () => {
    const base = review().verdict;
    const security = [
      { severity: "high", category: "A05", file: "src/pay.rs", lines: "2-3", issue: "the cart id is formatted into the SQL", fix: "bind it" },
      { severity: "low", category: "A09", file: "src/pay.rs", lines: "4", issue: "<b>no</b> audit line" },
    ];
    const st = state({
      review: review({ verdict: { ...base, security } }),
      gate: { checks: ok(["tests"]), reviewer: no("security", ["A05 src/pay.rs:2-3"]), functional: ok(["Rita"]), ok: false },
    });
    expect(st.review!.verdict!.security.map((f) => [f.severity, f.category, f.fix])).toEqual([
      ["high", "A05", "bind it"],
      ["low", "A09", ""],
    ]);
    document.body.innerHTML = renderPanel(t, { key: "DX-2", state: st, error: null, stage: null, busy: false, detected: null });
    const rv = document.querySelector(".ig-cond[data-cond=reviewer]")!;
    expect(rv.textContent).toContain("Blocked by a high security weakness the reviewer found: A05 src/pay.rs:2-3.");
    const rows = [...document.querySelectorAll(".ig-security tr.bad, .ig-security tr.ok")];
    expect(rows.map((r) => r.className)).toEqual(["bad", "ok"]);
    expect(rows[0].textContent).toContain("src/pay.rs:2-3");
    // the model's text is escaped
    expect(document.querySelector(".ig-security b")).toBeNull();
    expect((document.querySelector('[data-action="integration:integrate"]') as HTMLButtonElement).disabled).toBe(true);
    // none found, and a verdict kept before S3 (no list at all)
    expect(state().review!.verdict!.security).toEqual([]);
    document.body.innerHTML = renderPanel(t, { key: "DX-2", state: state(), error: null, stage: null, busy: false, detected: null });
    expect(document.querySelector(".ig-cond[data-cond=reviewer]")!.textContent).toContain("The reviewer found no security weakness in the diff.");
  });

  it("R1: shows the reviewer's defects, the serious first; a high one keeps Integrate off, and an old verdict says nobody looked", () => {
    const base = review().verdict;
    const findings = [
      { severity: "low", kind: "test", file: "src/pay.rs", lines: "4", issue: "<b>no</b> test for a refused card" },
      { severity: "high", kind: "bug", file: "src/pay.rs", lines: "2-3", issue: "it charges twice", scenario: "two clicks: two charges", fix: "check it is unpaid" },
      { severity: "medium", kind: "from_the_future", file: "src/pay.rs", lines: "1", issue: "x" },
    ];
    const show = (s: ReviewState): Element => {
      document.body.innerHTML = renderPanel(t, { key: "DX-2", state: s, error: null, stage: null, busy: false, detected: null });
      return document.querySelector(".ig-cond[data-cond=reviewer]")!;
    };
    const rv = show(
      state({
        review: review({ verdict: { ...base, findings } }),
        gate: { checks: ok(["tests"]), reviewer: no("defects", ["bug src/pay.rs:2-3"]), functional: ok(["Rita"]), ok: false },
      }),
    );
    expect(rv.textContent).toContain("Blocked by a serious defect the reviewer found: bug src/pay.rs:2-3.");
    const rows = [...rv.querySelectorAll(".ig-findings tr.bad, .ig-findings tr.ok")];
    expect(rows.map((r) => [r.className, r.children[0].textContent, r.children[1].textContent])).toEqual([
      ["bad", "high", "bug"],
      ["ok", "medium", "from_the_future"],
      ["ok", "low", "missing test"],
    ]);
    expect(rows[0].textContent).toContain("When it fails: two clicks: two charges");
    expect(rv.querySelector(".ig-findings b")).toBeNull();
    expect((document.querySelector('[data-action="integration:integrate"]') as HTMLButtonElement).disabled).toBe(true);
    expect(show(state({ review: review({ verdict: { ...base, findings: [] } }) })).textContent).toContain("looked for defects in the change and found none");
    // kept before R1: never «none found»
    expect(state().review!.verdict!.findings).toBeNull();
    expect(show(state()).textContent).toContain("before the reviewer looked for defects");
  });

  it("S4a: shows the security analysis — tools and findings —, a blocking finding offers «Accept risk…» and an accepted one «Revoke»", () => {
    const security = {
      files: 2,
      lines: 9,
      tools: [
        { name: "dxtutor rules", status: "ran", required: true, detail: "" },
        { name: "cargo-audit", status: "not_installed", required: true, detail: "install cargo-audit" },
        { name: "semgrep", status: "skipped", required: false, detail: "no .semgrep.yml" },
      ],
      findings: [
        { key: "sec:dxtutor:rs-shell:src/run.rs:aaa", source: "dxtutor", rule: "rs-shell", category: "A05", severity: "medium", file: "src/run.rs", line: 4, message: "a shell", fix: "" },
        { key: "sec:dxtutor:rs-sql:src/db.rs:bbb", source: "dxtutor", rule: "rs-sql", category: "A05", severity: "high", file: "src/db.rs", line: 2, message: "SQL built from text", fix: "bind parameters" },
        { key: "sec:missing:cargo:Cargo.lock", source: "sca", rule: "sca-not-installed", category: "A03", severity: "high", file: "Cargo.lock", line: null, message: "no dependency checker", fix: "install cargo-audit" },
      ],
    };
    const accepted = [{ id: 3, key: "sec:missing:cargo:Cargo.lock", kind: "security", label: "A03 Cargo.lock sca-not-installed", reason: "offline CI", actor: "Rita", at: 1, expires: Date.UTC(2026, 11, 30) }];
    const st = state({
      review: review({ security }),
      accepted,
      gate: { checks: no("security", ["A05 src/db.rs:2 rs-sql"]), reviewer: ok(), functional: ok(["Rita"]), ok: false },
    });
    document.body.innerHTML = renderPanel(t, { key: "DX-2", state: st, error: null, stage: null, busy: false, detected: null });
    const ck = document.querySelector(".ig-cond[data-cond=checks]")!;
    expect(ck.textContent).toContain("High security findings of the analysis, not accepted: A05 src/db.rs:2 rs-sql.");
    expect(ck.textContent).toContain("2 file(s), 9 added line(s) analysed.");
    // a required tool that did not run is red, never green
    expect(ck.querySelector(".ig-tool.bad")!.textContent).toBe("cargo-audit not installed");
    expect(ck.querySelector(".ig-tool.wait")!.textContent).toBe("semgrep skipped");
    const rows = [...ck.querySelectorAll(".ig-security tr.bad, .ig-security tr.ok")];
    // the high ones first; the accepted one no longer blocks
    expect(rows.map((r) => [r.className, r.querySelector("code")!.textContent])).toEqual([
      ["bad", "A05 src/db.rs:2 rs-sql"],
      ["ok", "A03 Cargo.lock sca-not-installed"],
      ["ok", "A05 src/run.rs:4 rs-shell"],
    ]);
    const accept = [...ck.querySelectorAll('[data-action="integration:risk-accept"]')];
    expect(accept.map((b) => b.getAttribute("data-on"))).toEqual(["DX-2|sec:dxtutor:rs-sql:src/db.rs:bbb"]);
    expect(ck.querySelector('[data-action="integration:risk-revoke"]')!.getAttribute("data-on")).toBe("DX-2|3");
    expect(rows[1].textContent).toContain("accepted by Rita until 2026-12-30: offline CI");
    expect(ck.querySelector<HTMLSelectElement>("select[name=ig-risk-days]")!.value).toBe("30");
    expect((document.querySelector('[data-action="integration:integrate"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it("S4a: a review kept before the analysis asks for another, and an unknown tool status is said as it is", () => {
    const st = state({ gate: { checks: no("security_missing"), reviewer: ok(), functional: ok(["Rita"]), ok: false } });
    expect(st.review!.security).toBeNull();
    expect(st.accepted).toEqual([]);
    expect(conditionText(t, "checks", st.gate.checks, st)).toBe("This review has no security analysis (it was kept before it existed): review again.");
    const clean = state({ review: review({ security: { files: 1, lines: 3, tools: [{ name: "x", status: "weird", required: false }], findings: [] } }) });
    document.body.innerHTML = renderPanel(t, { key: "DX-2", state: clean, error: null, stage: null, busy: false, detected: null });
    expect(document.body.textContent).toContain("No finding in the added lines nor in the packages the change adds.");
    expect(document.querySelector(".ig-tool")!.textContent).toBe("x weird");
    expect(document.querySelector('[data-action="integration:risk-accept"]')).toBeNull();
  });

  it("E4b: says how the specification did not follow the change, and an unknown finding as it is", () => {
    const spec = [
      { code: "UNTRACED", subject: "src/pay.rs", detail: "no requirement covers it" },
      { code: "CODE_NOT_RECORDED", subject: "RF-2", detail: "covers none of src/pay.rs" },
      { code: "FROM_THE_FUTURE", subject: "RF-9", detail: "d" },
    ];
    const st = state({
      review: review({ state: "checked", verdict: null, spec }),
      gate: { checks: no("spec", ["src/pay.rs UNTRACED", "RF-2 CODE_NOT_RECORDED"]), reviewer: no("skipped"), functional: ok(["Rita"]), ok: false },
      integrate: null,
    });
    expect(st.review!.spec).toEqual(spec);
    expect(state().review!.spec).toEqual([]);
    document.body.innerHTML = renderPanel(t, { key: "DX-2", state: st, error: null, stage: null, busy: false, detected: null });
    const cond = document.querySelector(".ig-cond[data-cond=checks]")!.textContent!;
    expect(cond).toContain("The specification did not follow the change: src/pay.rs UNTRACED, RF-2 CODE_NOT_RECORDED");
    const rows = [...document.querySelectorAll(".ig-spec li")].map((li) => li.textContent);
    expect(rows[0]).toBe("src/pay.rs production code that no requirement covers — no requirement covers it");
    expect(rows[1]).toContain("RF-2 the requirement's «Code:» does not cover");
    expect(rows[2]).toBe("RF-9 FROM_THE_FUTURE — d");
    expect(document.querySelector("[data-action='integration:integrate']")?.hasAttribute("disabled") ?? true).toBe(true);
  });

  it("without mandatory checks it offers the detected test command; a running review shows its step and Stop", () => {
    const none = state({ review: null, checks: [], gate: { checks: no("none_set"), reviewer: no("no_review"), functional: no("not_recorded"), ok: false }, request: null, requestBlocked: "the project has no mandatory checks", integrate: null });
    document.body.innerHTML = renderPanel(t, { key: "DX-2", state: none, error: null, stage: null, busy: false, detected: "cargo test" });
    expect(document.querySelector('[data-action="integration:detected"]')!.textContent).toBe("Use «cargo test» as the mandatory check");
    expect((document.querySelector('[data-action="integration:request"]') as HTMLButtonElement).disabled).toBe(true);
    const running = state({ running: true, gate: { checks: no("running"), reviewer: no("running"), functional: ok(["Rita"]), ok: false }, integrate: null });
    document.body.innerHTML = renderPanel(t, { key: "DX-2", state: running, error: null, stage: "Running tests…", busy: false, detected: null });
    expect(document.querySelector(".ig-stage")!.textContent).toBe("Running tests…");
    expect(document.querySelector('[data-action="integration:cancel"]')).not.toBeNull();
  });

  it("is one dialog that keeps an opened output open across a refresh, and goes away on close", () => {
    const html = renderPanel(t, { key: "DX-2", state: state(), error: null, stage: null, busy: false, detected: null });
    showPanel(html);
    (document.querySelector("#ig-panel details") as HTMLDetailsElement).open = true;
    showPanel(html);
    expect(document.querySelectorAll("#ig-panel")).toHaveLength(1);
    expect((document.querySelector("#ig-panel details") as HTMLDetailsElement).open).toBe(true);
    showPanel(null);
    expect(document.getElementById("ig-panel")).toBeNull();
  });
});

function harness(over: Partial<ReviewGateway> = {}, approved = true) {
  let current: ReviewState = state();
  const listeners: Array<(e: ReturnType<typeof parseEvent> & object) => void> = [];
  const gateway: ReviewGateway = {
    state: vi.fn(async () => current),
    request: vi.fn(async () => 8),
    cancel: vi.fn(async () => true),
    acceptRisk: vi.fn(async () => ({ id: 9, key: "k", label: "l", reason: "r", actor: "Rita", at: 1, expires: Date.UTC(2026, 11, 31) })),
    revokeRisk: vi.fn(async () => true),
    integrate: vi.fn(async () => ({ key: "DX-2", target: "main", commit: "c".repeat(40), snapshot: 5, state: "done", session: "S2", worktreeRemoved: false, worktreeKept: [] })),
    sendBack: vi.fn(async () => ({ key: "DX-2", round: 1, limit: 2, blocked: false, session: "S2", message: "fix it" })),
    setReviewer: vi.fn(async () => ({ on: false, project: null, sprint: null })),
    personReview: vi.fn(async () => ({ by: "Ana", at: 1, approved: true, note: "" })),
    openIssues: vi.fn(async () => [{ finding: "test src/pay.rs:1", key: "DX-9", created: true }]),
    onEvent: vi.fn(async (f) => {
      listeners.push(f);
      return () => undefined;
    }),
    ...over,
  };
  const notes: string[] = [];
  const deps: ReviewDeps = {
    gateway,
    root: () => "/p",
    approve: vi.fn(async () => ({ approved, reason: approved ? "offline CI, accepted" : "", decidedAt: 42 })),
    audit: vi.fn(async () => undefined),
    guard: vi.fn(<T,>(f: () => Promise<T>) => f()),
    reviewer: () => ({ provider: "claude", model: "claude-opus-5-5", language: "en" }),
    detectedTest: () => "cargo test",
    setChecks: vi.fn(async () => undefined),
    closeSession: vi.fn(() => true),
    tellSession: vi.fn(async () => true),
    workOn: vi.fn(async () => undefined),
    projectChanged: vi.fn(),
    notify: (m) => notes.push(m),
    copy: (k: IntegrationKey, p) => t(k, p),
  };
  return { svc: makeReviewService(deps), deps, gateway, notes, set: (s: ReviewState) => (current = s), emit: (e: unknown) => listeners.forEach((f) => f(parseEvent(e)!)) };
}

describe("the review use case", () => {
  it("requests a review with the backend's exact command, after the human approves it", async () => {
    const h = harness();
    await h.svc.open("DX-2");
    await h.svc.request("DX-2");
    expect(h.deps.approve).toHaveBeenCalledWith(expect.objectContaining({ command: "git -C /p merge-tree …", title: "Review DX-2: merge onto main, run the checks and the reviewer" }));
    expect(h.gateway.request).toHaveBeenCalledWith("/p", "DX-2", "git -C /p merge-tree …", 42, { provider: "claude", model: "claude-opus-5-5", language: "en" });
  });

  it("ADR-0010 G2c: with the Reviewer on an agent of the account, the plan to approve is the one for it and the request names it", async () => {
    const h = harness();
    h.deps.reviewer = () => ({ provider: "claude", model: "claude-opus-5-5", language: "en", account: "claude-code" });
    await h.svc.open("DX-2");
    expect(h.gateway.state).toHaveBeenCalledWith("/p", "DX-2", undefined, "claude-code");
    await h.svc.request("DX-2");
    expect(h.gateway.request).toHaveBeenCalledWith("/p", "DX-2", "git -C /p merge-tree …", 42, expect.objectContaining({ account: "claude-code" }));
  });

  it("ADR-0010 C2: with the Reviewer not ready the person is asked before the plan; closing the question asks for no review", async () => {
    const h = harness();
    await h.svc.open("DX-2");
    const order: string[] = [];
    h.deps.reviewerReady = async () => (order.push("ready"), false);
    await h.svc.request("DX-2");
    expect(h.deps.approve).not.toHaveBeenCalled();
    expect(h.gateway.request).not.toHaveBeenCalled();
    // the answer (another agent, this time) is the one of the plan and of the request
    h.deps.reviewerReady = async () => ((h.deps.reviewer = () => ({ provider: "claude", model: "m", language: "en", account: "opencode" })), true);
    await h.svc.request("DX-2");
    expect(h.gateway.state).toHaveBeenLastCalledWith("/p", "DX-2", undefined, "opencode");
    expect(h.gateway.request).toHaveBeenCalledWith("/p", "DX-2", "git -C /p merge-tree …", 42, expect.objectContaining({ account: "opencode" }));
  });

  it("a refused request or integration runs nothing and is audited", async () => {
    const h = harness({}, false);
    await h.svc.open("DX-2");
    await h.svc.request("DX-2");
    await h.svc.integrate("DX-2");
    expect(h.gateway.request).not.toHaveBeenCalled();
    expect(h.gateway.integrate).not.toHaveBeenCalled();
    expect(h.deps.audit).toHaveBeenCalledWith("/p", expect.objectContaining({ action: "review.request", approved: false, decidedAt: 42 }));
    expect(h.deps.audit).toHaveBeenCalledWith("/p", expect.objectContaining({ action: "review.integrate", approved: false, command: "git -C /p merge --ff-only " + "c".repeat(40) }));
  });

  it("integrates only with the gate open on a fresh read, through the secret-scan guard, then closes the issue's Co-Dev", async () => {
    const h = harness();
    await h.svc.open("DX-2");
    // the gate closed meanwhile (the fresh read): no dialog, nothing runs
    h.set(state({ gate: { checks: no("stale_base", ["main"]), reviewer: no("stale"), functional: ok(["Rita"]), ok: false }, integrate: null }));
    await h.svc.integrate("DX-2");
    expect(h.deps.approve).not.toHaveBeenCalled();
    expect(h.gateway.integrate).not.toHaveBeenCalled();
    h.set(state());
    await h.svc.integrate("DX-2");
    expect(h.deps.approve).toHaveBeenCalledWith(expect.objectContaining({ title: "Integrate DX-2 into main", scope: "branch main · bbbbbbbb → cccccccc" }));
    expect(h.deps.guard).toHaveBeenCalled();
    expect(h.gateway.integrate).toHaveBeenCalledWith("/p", "DX-2", "git -C /p merge --ff-only " + "c".repeat(40), 42);
    expect(h.deps.closeSession).toHaveBeenCalledWith("S2");
    expect(h.deps.projectChanged).toHaveBeenCalled();
    expect(h.notes.at(-1)).toContain("DX-2 integrated into main (cccccccc); the issue is in «done». Undo: snapshot #5.");
  });

  it("a backend refusal is said, and nothing else happens", async () => {
    const h = harness({ integrate: vi.fn(async () => Promise.reject(new Error("the gate does not hold: functional: not_recorded"))) });
    await h.svc.open("DX-2");
    await h.svc.integrate("DX-2");
    expect(h.notes.at(-1)).toBe("the gate does not hold: functional: not_recorded");
    expect(h.deps.closeSession).not.toHaveBeenCalled();
  });

  it("follows a running review's steps and reads the gate again when it is done", async () => {
    const h = harness();
    await h.svc.open("DX-2");
    h.emit({ root: "/p", key: "DX-2", review: 8, stage: "check", name: "tests", index: 0 });
    expect(h.svc.stage("DX-2")).toBe("Running tests…");
    // another folder's review is not ours
    h.emit({ root: "/other", key: "DX-2", review: 9, stage: "reviewer" });
    expect(h.svc.stage("DX-2")).toBe("Running tests…");
    const reads = (h.gateway.state as ReturnType<typeof vi.fn>).mock.calls.length;
    h.emit({ root: "/p", key: "DX-2", review: 8, stage: "done", state: "reviewed" });
    await vi.waitFor(() => expect((h.gateway.state as ReturnType<typeof vi.fn>).mock.calls.length).toBe(reads + 1));
    expect(h.svc.stage("DX-2")).toBeNull();
    expect(h.notes).toContain("Review of DX-2: reviewed.");
  });

  it("S4a: accepts a finding of the last review with the human's reason, and a refusal accepts nothing and is audited", async () => {
    const finding = { key: "sec:dxtutor:rs-sql:src/db.rs:bbb", source: "dxtutor", rule: "rs-sql", category: "A05", severity: "high", file: "src/db.rs", line: 2, message: "SQL built from text", fix: "" };
    const withScan = state({ review: review({ security: { files: 1, lines: 1, tools: [], findings: [finding] } }) });
    const h = harness();
    h.set(withScan);
    await h.svc.open("DX-2");
    await h.svc.acceptRisk("DX-2", finding.key, 14);
    expect(h.deps.approve).toHaveBeenCalledWith(expect.objectContaining({ command: "A05 src/db.rs:2 rs-sql", reasonRequired: true, title: "Accept a security risk in DX-2" }));
    expect(h.gateway.acceptRisk).toHaveBeenCalledWith("/p", "DX-2", finding.key, "offline CI, accepted", 14, 42);
    expect(h.notes).toContain("Risk accepted until 2026-12-31. Request the review again.");
    // a finding the review does not have is not asked about
    await h.svc.acceptRisk("DX-2", "sec:other", 14);
    expect(h.gateway.acceptRisk).toHaveBeenCalledTimes(1);
    await h.svc.revokeRisk("DX-2", 9);
    expect(h.gateway.revokeRisk).toHaveBeenCalledWith("/p", "DX-2", 9, expect.any(Number));

    const r = harness({}, false);
    r.set(withScan);
    await r.svc.open("DX-2");
    await r.svc.acceptRisk("DX-2", finding.key, 30);
    expect(r.gateway.acceptRisk).not.toHaveBeenCalled();
    expect(r.deps.audit).toHaveBeenCalledWith("/p", expect.objectContaining({ action: "review.risk.accept", approved: false, command: "A05 src/db.rs:2 rs-sql" }));
  });

  it("sets the detected test command as the mandatory check on request", async () => {
    const h = harness();
    await h.svc.open("DX-2");
    await h.svc.useDetected("DX-2");
    expect(h.deps.setChecks).toHaveBeenCalledWith([{ name: "tests", command: "cargo test" }], "");
  });
});

describe("an issue of a project of the workspace (H2)", () => {
  it("has its own reference: the key with the project's folder, read back as it was", () => {
    expect(issueRef("DX-2")).toBe("DX-2");
    expect(issueRef("DX-2", "apps/web")).toBe("DX-2@apps/web");
    expect(parseRef("DX-2")).toEqual({ key: "DX-2", project: "" });
    // a folder may have an `@` of its own
    expect(parseRef("DX-2@apps/@web")).toEqual({ key: "DX-2", project: "apps/@web" });
    expect(refLabel("DX-2")).toBe("DX-2");
    expect(refLabel("DX-2@apps/web")).toBe("DX-2 (apps/web)");
    expect(boardOf("/p", "")).toBe("/p");
    expect(boardOf("/p/", "apps/web")).toBe("/p/apps/web");
  });

  it("every request says its project, the dialogs too, and the root's issue with the same key is another", async () => {
    const h = harness();
    await h.svc.open("DX-2@apps/web");
    expect(h.gateway.state).toHaveBeenLastCalledWith("/p", "DX-2", "apps/web");
    expect(h.svc.state("DX-2@apps/web")).not.toBeNull();
    expect(h.svc.state("DX-2")).toBeNull();
    await h.svc.request("DX-2@apps/web");
    expect(h.deps.approve).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Review DX-2 (apps/web): merge onto main, run the checks and the reviewer" }));
    expect(h.gateway.request).toHaveBeenCalledWith("/p", "DX-2", "git -C /p merge-tree …", 42, { provider: "claude", model: "claude-opus-5-5", language: "en" }, "apps/web");
    await h.svc.integrate("DX-2@apps/web");
    expect(h.deps.approve).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Integrate DX-2 (apps/web) into main" }));
    expect(h.gateway.integrate).toHaveBeenCalledWith("/p", "DX-2", "git -C /p merge --ff-only " + "c".repeat(40), 42, "apps/web");
    expect(h.notes.at(-1)).toContain("DX-2 (apps/web) integrated into main");
    await h.svc.cancel("DX-2@apps/web");
    expect(h.gateway.cancel).toHaveBeenCalledWith("/p", "DX-2", "apps/web");
    await h.svc.useDetected("DX-2@apps/web");
    expect(h.deps.setChecks).toHaveBeenCalledWith([{ name: "tests", command: "cargo test" }], "apps/web");
  });

  it("a refusal goes to the audit log of the project, where the issue's rows are", async () => {
    const h = harness({}, false);
    await h.svc.request("DX-2@apps/web");
    await h.svc.integrate("DX-2@apps/web");
    expect(h.deps.audit).toHaveBeenCalledWith("/p/apps/web", expect.objectContaining({ action: "review.request", approved: false }));
    expect(h.deps.audit).toHaveBeenCalledWith("/p/apps/web", expect.objectContaining({ action: "review.integrate", approved: false }));
  });

  it("a running review is told on its own issue, never on the root's with the same key", async () => {
    const h = harness();
    await h.svc.open("DX-2@apps/web");
    h.emit({ root: "/p", project: "apps/web", key: "DX-2", review: 8, stage: "check", name: "tests", index: 0 });
    expect(h.svc.stage("DX-2@apps/web")).toBe("Running tests…");
    expect(h.svc.stage("DX-2")).toBeNull();
    h.emit({ root: "/p", key: "DX-2", review: 9, stage: "reviewer" });
    expect(h.svc.stage("DX-2@apps/web")).toBe("Running tests…");
    h.emit({ root: "/p", project: "apps/web", key: "DX-2", review: 8, stage: "done", state: "reviewed" });
    expect(h.notes).toContain("Review of DX-2 (apps/web): reviewed.");
  });

  it("the panel shows the project and its buttons carry the reference", () => {
    const html = renderPanel(t, { key: "DX-2@apps/web", label: refLabel("DX-2@apps/web"), state: state(), error: null, stage: null, busy: false, detected: null });
    expect(html).toContain("Review &amp; integrate DX-2 (apps/web)");
    expect(html).toContain('data-action="integration:integrate" data-on="DX-2@apps/web"');
  });
});

describe("the Project's issue panel", () => {
  const project = (branch: string | null) =>
    parseProject({
      root: "/shop",
      keyPrefix: "SH",
      method: "kanban",
      iterDays: 14,
      wip: {},
      dor: [],
      dod: [],
      checks: [],
      issues: [{ key: "SH-1", title: "Cart total", kind: "story", priority: "high", points: 5, state: "review", assignee: "Ana", rank: 0, ready: true, acceptance: [{ text: "Given a cart When I add Then it counts", done: true }], dodDone: [], links: [], scope: ["src/cart/**"], deps: [], missing: [], functional: null, branch }],
      sprints: [],
      releases: [],
      retro: [],
      inbox: [],
    })!;

  it("opens «Review & integrate» for an issue with a branch, and says nothing without one", () => {
    const st = (p: ReturnType<typeof project>) => ({ status: "ready", project: p, error: null, view: "board", selected: "SH-1", detail: null, reports: null, filters: { q: "", quick: [], me: "Ana" }, swim: "epic", prompt: null, drift: null, sprintPlan: null, testCommand: "cargo test" }) as unknown as Parameters<typeof renderProject>[0];
    const NOW = Date.UTC(2026, 10, 27, 12);
    const withBranch = renderProject(st(project("feature/sh-1-cart")), NOW);
    expect(withBranch).toContain('data-action="pj-integration"');
    expect(withBranch).toContain("Branch feature/sh-1-cart");
    expect(renderProject(st(project(null)), NOW)).not.toContain('data-action="pj-integration"');
  });
});

describe("R2 (ADR-0021): where the findings go", () => {
  const follow = (over: Record<string, unknown> = {}) => ({ rounds: 0, limit: 2, serious: 1, returned: false, others: [["test src/pay.rs:1", null], ["design src/pay.rs:9", "DX-7"]], ...over });
  const show = (followUp: unknown): HTMLElement => {
    document.body.innerHTML = renderPanel(t, { key: "DX-2", state: state({ followUp }), error: null, stage: null, busy: false, detected: null });
    return document.body;
  };

  it("offers to return the serious ones, says the round, and to open only the issues that are missing", () => {
    const el = show(follow());
    const back = el.querySelector('[data-action="integration:return"]')!;
    expect(back.getAttribute("title")).toContain("round 1 of 2");
    expect(el.querySelector('[data-action="integration:issues"]')!.textContent).toBe("Open 1 issue(s)");
    expect(el.textContent).toContain("Issues of the findings: DX-7");
    // the last round is used: the button says that it blocks
    expect(show(follow({ rounds: 2 })).querySelector('[data-action="integration:return"]')!.getAttribute("title")).toContain("blocked");
  });

  it("already returned, or an answer that does not say: no button", () => {
    expect(show(follow({ returned: true, rounds: 1 })).querySelector('[data-action="integration:return"]')).toBeNull();
    expect(show(follow({ returned: undefined })).querySelector('[data-action="integration:return"]')).toBeNull();
    expect(show(null).querySelector(".ig-follow")).toBeNull();
  });

  it("the open session gets the findings; without one the issue starts again; blocked, neither", async () => {
    const h = harness();
    await h.svc.sendBack("DX-2");
    expect(h.deps.tellSession).toHaveBeenCalledWith("S2", "fix it");
    expect(h.deps.workOn).not.toHaveBeenCalled();
    const none = harness({ sendBack: vi.fn(async () => ({ key: "DX-2", round: 1, limit: 2, blocked: false, session: null, message: "fix it" })) });
    await none.svc.sendBack("DX-2");
    expect(none.deps.workOn).toHaveBeenCalledWith("DX-2");
    const stop = harness({ sendBack: vi.fn(async () => ({ key: "DX-2", round: 3, limit: 2, blocked: true, session: "S2", message: null })) });
    await stop.svc.sendBack("DX-2");
    expect(stop.deps.tellSession).not.toHaveBeenCalled();
    expect(stop.deps.workOn).not.toHaveBeenCalled();
    expect(stop.notes.join()).toContain("DX-2 is blocked");
  });

  it("says which issues it opened", async () => {
    const h = harness();
    await h.svc.openIssues("DX-2");
    expect(h.notes).toContain("Opened DX-9.");
    expect(h.deps.projectChanged).toHaveBeenCalled();
  });
});

describe("ADR-0021 R3: the reviewer's switch, and a person's review", () => {
  const off = { on: false, by: "Rita", at: Date.UTC(2026, 11, 31), reason: "small team" };
  const waiting = (over: Record<string, unknown> = {}) =>
    state({
      reviewer: { on: false, project: off, sprint: { id: "S1", name: "Sprint 1", own: null } },
      review: review({ state: "awaiting_person", verdict: null, reviewer: null }),
      gate: { checks: ok(["tests"]), reviewer: no("awaiting_person"), functional: ok(["Rita"]), ok: false },
      integrate: null,
      ...over,
    });
  const paint = (s: ReviewState) => {
    document.body.innerHTML = renderPanel(t, { key: "DX-2", state: s, error: null, stage: null, busy: false, detected: null });
    return document.querySelector(".ig-cond[data-cond=reviewer]")!;
  };
  const buttons = (e: Element) => [...e.querySelectorAll("[data-action='integration:reviewer']")].map((b) => b.getAttribute("data-on"));

  it("an answer without the switch is a reviewer that is on, and a person's review is read as it is", () => {
    expect(state().reviewer).toEqual({ on: true, project: null, sprint: null });
    expect(state({ review: review({ person: { by: "Rui", at: 3, approved: "yes", note: "" } }) }).review!.person!.approved).toBe(false);
  });

  it("says who turned it off and why, and offers the project's and the sprint's switches", () => {
    const on = paint(state());
    expect(on.querySelector("h3")!.textContent).toContain("The Co-Dev reviewer confirms");
    expect(buttons(on)).toEqual(["DX-2|project:off"]);
    expect(on.querySelector("[data-action='integration:person-approve']")).toBeNull();
    const c = paint(waiting());
    expect(c.querySelector("h3")!.textContent).toContain("A person reviews the change");
    expect(c.textContent).toContain("turned off by Rita on 2026-12-31: small team");
    expect(buttons(c)).toEqual(["DX-2|project:on", "DX-2|sprint:on"]);
    const own = paint(waiting({ reviewer: { on: true, project: off, sprint: { id: "S1", name: "Sprint 1", own: { ...off, on: true } } } }));
    expect(buttons(own)).toEqual(["DX-2|project:on", "DX-2|sprint:off", "DX-2|sprint:follow"]);
  });

  it("a person reviews the exact change against the criteria; the refusal says who and why", () => {
    const c = paint(waiting());
    expect(c.textContent).toContain("git diff bbbbbbbb cccccccc");
    expect([...c.querySelectorAll(".ig-criteria li")]).toHaveLength(2);
    expect(c.querySelector("[data-action='integration:person-approve']")).not.toBeNull();
    const said = paint(waiting({ gate: { checks: ok(["tests"]), reviewer: no("person_refused", ["Rui", "no <test>"]), functional: ok(["Rita"]), ok: false } }));
    expect(said.querySelector(".ig-why")!.textContent).toBe("Rui reviewed the change and did not approve it: no <test>. Fix it on the branch and review again.");
    // failed checks, or a review that does not count any more: nothing to approve
    const failed = paint(waiting({ gate: { checks: no("failed", ["tests"]), reviewer: no("awaiting_person"), functional: ok(["Rita"]), ok: false } }));
    expect(failed.querySelector("[data-action='integration:person-approve']")).toBeNull();
    expect(paint(waiting({ gate: { checks: ok(["tests"]), reviewer: no("turned_on"), functional: ok(["Rita"]), ok: false } })).querySelector("[data-action='integration:person-approve']")).toBeNull();
  });

  it("turning it off asks for a reason; refused in the dialog, nothing changes and it is audited", async () => {
    const h = harness();
    await h.svc.open("DX-2@apps/web");
    await h.svc.setReviewer("DX-2@apps/web", "project", false);
    expect(h.deps.approve).toHaveBeenCalledWith(expect.objectContaining({ title: "Turn the Co-Dev reviewer off: a person reviews in its place", reasonRequired: true }));
    expect(h.gateway.setReviewer).toHaveBeenCalledWith("/p", "DX-2", "project", false, "offline CI, accepted", 42, "apps/web");
    // the issue is in no sprint: there is nothing to switch
    await h.svc.setReviewer("DX-2@apps/web", "sprint", false);
    expect(h.gateway.setReviewer).toHaveBeenCalledTimes(1);
    const r = harness({}, false);
    r.set(waiting());
    await r.svc.open("DX-2");
    await r.svc.setReviewer("DX-2", "sprint", null);
    expect(r.gateway.setReviewer).not.toHaveBeenCalled();
    expect(r.deps.audit).toHaveBeenCalledWith("/p", expect.objectContaining({ action: "review.reviewer", approved: false }));
  });

  it("a person's review goes with the review the panel shows; with nothing waiting, nothing is asked", async () => {
    const h = harness();
    await h.svc.open("DX-2");
    await h.svc.personReview("DX-2", true);
    expect(h.deps.approve).not.toHaveBeenCalled();
    h.set(waiting());
    await h.svc.refresh("DX-2");
    await h.svc.personReview("DX-2", false);
    expect(h.deps.approve).toHaveBeenLastCalledWith(expect.objectContaining({ command: `git diff ${"b".repeat(40)} ${"c".repeat(40)}`, reasonRequired: true }));
    expect(h.gateway.personReview).toHaveBeenLastCalledWith("/p", "DX-2", 7, false, "offline CI, accepted", 42);
    await h.svc.personReview("DX-2", true);
    expect(h.gateway.personReview).toHaveBeenLastCalledWith("/p", "DX-2", 7, true, "offline CI, accepted", 42);
  });

  it("with the reviewer off, asking for a review does not ask which model reviews", async () => {
    const h = harness();
    const ready = vi.fn(async () => false);
    h.deps.reviewerReady = ready;
    h.set(waiting());
    await h.svc.open("DX-2");
    await h.svc.request("DX-2");
    expect(ready).not.toHaveBeenCalled();
    expect(h.gateway.request).toHaveBeenCalled();
    expect(h.deps.approve).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Review DX-2: merge onto main and run the checks, for a person to review" }));
  });
});
