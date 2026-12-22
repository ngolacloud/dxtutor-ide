// ADR-0010 C1: os agentes ACP nas Definições — o estado de cada um (domínio), testar, entrar, instalar e escolher o
// modelo com fakes (aprovar e auditar antes de correr; o que se diz quando o terminal acaba) e o ecrã.
import { expect, test } from "vitest";
import type { AgentCli } from "../src/features/agents/domain/agents";
import { installSteps, ownLine, setupOrder, setupState, withChoice, type AgentCheck, type AgentTest, type Recipe } from "../src/features/agents/domain/setup";
import { makeAgents } from "../src/features/agents/application/agents-service";
import { makeSetup } from "../src/features/agents/application/setup-service";
import type { AgentsBackend } from "../src/features/agents/application/ports";
import { configHtml, ownFormHtml } from "../src/features/agents/ui/config-view";
import { CONFIG_MESSAGES, type ConfigKey } from "../src/features/agents/ui/config-messages";
import { AGENTS_MESSAGES, type AgentsKey } from "../src/features/agents/ui/messages";
import { translator } from "../src/app/i18n";
import { bootApp } from "./harness";

const t = translator(AGENTS_MESSAGES), ct = translator(CONFIG_MESSAGES);
const copy = (k: string, p?: Record<string, string | number>): string => (k in CONFIG_MESSAGES.en ? ct(k as ConfigKey, p) : t(k as AgentsKey, p));
const npm: Recipe = { source: "https://vendor.example/install", needs: "npm", available: true };
const gemini = (o: Partial<AgentCli> = {}): AgentCli => ({
  id: "gemini-cli", label: "Gemini CLI", program: "gemini", found: "/bin/gemini", install: "npm install -g g", recipe: npm, login: [],
  acp: { program: "gemini", args: ["--acp"], found: "/bin/gemini", install: "npm install -g g", recipe: npm }, ...o,
});
const codex = (cli: string | null, acp: string | null): AgentCli => ({
  id: "codex-cli", label: "Codex CLI", program: "codex", found: cli, install: "npm install -g codex", recipe: npm, login: ["login"],
  acp: { program: "codex-acp", args: [], found: acp, install: "npm install -g codex-acp", recipe: { ...npm, node: 22 } },
});
const own = (found: string | null = "/bin/mine"): AgentCli => ({
  id: "own-mine", label: "Mine", program: "mine", found, install: "", own: true, login: [], acp: { program: "mine", args: ["--acp"], found, install: "" },
});
const tested = (o: Partial<AgentTest> = {}): AgentTest => ({ agent: "gemini-cli", name: "Gemini", version: "1", signedIn: null, opened: true, message: null, methods: [], options: [], ...o });
const checked = (signedIn: boolean | null): AgentCheck => ({ agent: "x", version: "1.2", signedIn });

test("the state comes from what was found, asked and tested; the test counts more than what the program says", () => {
  const g = gemini();
  expect(setupState(gemini({ found: null, acp: { ...g.acp!, found: null } }))).toBe("missing");
  expect(setupState(codex("/bin/codex", null))).toBe("adapter");
  expect(setupState(codex(null, null))).toBe("missing");
  expect(setupState(codex(null, "/bin/codex-acp"))).toBe("installed");
  expect(setupState(g)).toBe("installed");
  expect(setupState(g, { check: checked(true) })).toBe("ready");
  expect(setupState(g, { check: checked(false) })).toBe("signIn");
  expect(setupState(g, { test: tested() })).toBe("ready");
  expect(setupState(g, { check: checked(false), test: tested({ signedIn: true }) })).toBe("ready");
  expect(setupState(g, { check: checked(false), test: tested() })).toBe("signIn");
  expect(setupState(g, { check: checked(true), test: tested({ signedIn: false, opened: false }) })).toBe("signIn");
  expect(setupState(g, { check: checked(true), error: "exited" })).toBe("failed");
});

test("what is missing to install: the program first, then its adapter, never the same line twice", () => {
  expect(installSteps(codex(null, null)).map((s) => s.part)).toEqual(["cli", "acp"]);
  expect(installSteps(codex("/bin/codex", null)).map((s) => s.program)).toEqual(["codex-acp"]);
  expect(installSteps(gemini({ found: null, acp: { ...gemini().acp!, found: null } })).map((s) => s.part)).toEqual(["cli"]);
  expect(installSteps(gemini())).toEqual([]);
  const aider: AgentCli = { id: "aider", label: "Aider", program: "aider", found: "/bin/aider", install: "x" };
  expect(setupOrder([codex(null, null), aider, gemini()]).map((c) => c.id)).toEqual(["gemini-cli", "codex-cli"]);
  expect(withChoice({ model: "a", effort: "b" }, "model", "")).toEqual({ effort: "b" });
  expect(withChoice({}, "model", "a")).toEqual({ model: "a" });
});

function world(o: { clis?: AgentCli[]; root?: string | null; approve?: boolean; auditFails?: boolean; ownFails?: boolean; test?: AgentTest | Error; saveFails?: boolean } = {}) {
  let clis = o.clis ?? [gemini()];
  const log: string[] = [], toasts: string[] = [], shown: string[] = [];
  const audits: Record<string, unknown>[] = [];
  let onExit: (id: string, code: number) => void = () => {};
  const audit = { record: async (_r: string, e: Record<string, unknown>) => { if (o.auditFails) throw new Error("read-only"); audits.push(e); } };
  const workspace = { root: () => (o.root === undefined ? "/p" : o.root) };
  const notifier = { toast: (m: string) => { toasts.push(m); } };
  const agents = makeAgents({
    backend: {
      available: () => true,
      detect: async () => clis.map((c) => ({ ...c })),
      spawn: async (r: { agent: string; login?: string }) => { log.push(`login ${r.agent} ${r.login}`); return ""; },
      install: async (r: { agent: string; part: string; command: string }) => { log.push(`install ${r.agent} ${r.part} ${r.command}`); },
      worktrees: async () => [],
    } as unknown as AgentsBackend,
    pty: { write: async () => {}, resize: async () => {}, kill: async () => true, onData: () => {}, onExit: (cb) => { onExit = cb; } },
    human: { approve: async (r) => { log.push(`approve ${r.command} | ${r.scope}`); return { approved: o.approve ?? true, reason: "", decidedAt: 7 }; } },
    audit, workspace, notifier, copy,
  } as unknown as Parameters<typeof makeAgents>[0]);
  const setup = makeSetup({
    backend: {
      available: () => true,
      check: async (id) => ({ ...checked(null), agent: id }),
      test: async (id, command) => { log.push(`test ${id} ${command}`); if (o.test instanceof Error) throw o.test; return o.test ?? tested(); },
      saveOwn: async (x, command) => {
        const line = [`/bin/${x.program}`, ...x.args].join(" ");
        log.push(`own ${x.label} ${command ?? "?"}`);
        if (command && o.ownFails) throw new Error("the command changed");
        if (command) clis = [...clis, own()];
        return { id: "own-mine", command: line, saved: !!command };
      },
      removeOwn: async (id) => { log.push(`forget ${id}`); clis = clis.filter((c) => c.id !== id); },
      saveOptions: async (id, options) => { if (o.saveFails) throw new Error("disk full"); log.push(`save ${id} ${JSON.stringify(options)}`); },
    },
    agents, human: { approve: async (r: { command: string }) => { log.push(`approve ${r.command}`); return { approved: o.approve ?? true, reason: "", decidedAt: 9 }; } },
    audit, workspace, notifier, copy, show: (r) => { shown.push(r.label); },
  } as unknown as Parameters<typeof makeSetup>[0]);
  return { setup, log, toasts, shown, audits, install: (next: AgentCli[]) => { clis = next; }, exit: (code: number) => { const r = agents.runs()[0]; onExit(r.id, code); } };
}
const settle = async (): Promise<void> => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };

test("a connection test runs the line on the screen, audited before and with its outcome; without the audit it does not run", async () => {
  const w = world();
  expect(w.setup.rows()).toBeNull();
  await w.setup.refresh();
  expect(w.setup.rows()![0].state).toBe("installed");
  await w.setup.test("gemini-cli");
  expect(w.log).toEqual(["test gemini-cli /bin/gemini --acp"]);
  expect(w.setup.rows()![0]).toMatchObject({ state: "ready", testing: false });
  expect(w.audits.map((a) => [a.action, a.outcome])).toEqual([["agents.acp.test", undefined], ["agents.acp.test", "ok"]]);

  const bad = world({ test: new Error("the agent exited") });
  await bad.setup.refresh();
  await bad.setup.test("gemini-cli");
  expect(bad.setup.rows()![0]).toMatchObject({ state: "failed", known: { error: "the agent exited" } });
  expect(bad.audits.at(-1)).toMatchObject({ outcome: "failed" });

  const mute = world({ auditFails: true });
  await mute.setup.refresh();
  await mute.setup.test("gemini-cli");
  expect(mute.log).toEqual([]);
  expect(mute.setup.rows()![0].testing).toBe(false);
  const closed = world({ root: null });
  await closed.setup.refresh();
  await closed.setup.test("gemini-cli");
  expect([closed.log, closed.toasts]).toEqual([[], [t("needFolder")]]);
});

test("installing: the vendor's line approved and audited, in a terminal; at its end it says whether the program is there", async () => {
  const w = world({ clis: [codex(null, null)] });
  await w.setup.refresh();
  await w.setup.install("codex-cli", "cli");
  expect(w.log).toEqual(["approve npm install -g codex | https://vendor.example/install", "install codex-cli cli npm install -g codex"]);
  expect(w.shown).toEqual([ct("installTab", { program: "codex" })]);
  expect(w.setup.rows()![0].busy).toBe(true);
  await w.setup.install("codex-cli", "cli"); // já a correr
  expect(w.log.length).toBe(2);
  w.install([codex("/bin/codex", null)]);
  w.exit(0);
  await settle();
  expect(w.toasts).toEqual([ct("cfgInstalled", { program: "codex" })]);
  expect(w.setup.rows()![0]).toMatchObject({ state: "adapter", busy: false });
  expect(w.audits.map((a) => [a.action, a.outcome])).toEqual([["agents.install", undefined], ["agents.install", "ok"]]);

  for (const [code, key] of [[0, "cfgNotFound"], [1, "cfgInstallFailed"]] as const) {
    const f = world({ clis: [codex(null, null)] });
    await f.setup.refresh();
    await f.setup.install("codex-cli", "cli");
    f.exit(code);
    await settle();
    expect(f.toasts).toEqual([ct(key, { program: "codex", code })]);
  }
});

test("a refused, unaudited or impossible installation runs nothing", async () => {
  const no = world({ clis: [codex(null, null)], approve: false });
  await no.setup.refresh();
  await no.setup.install("codex-cli", "cli");
  expect(no.log.some((l) => l.startsWith("install"))).toBe(false);
  expect(no.audits).toMatchObject([{ action: "agents.install", approved: false }]);
  const mute = world({ clis: [codex(null, null)], auditFails: true });
  await mute.setup.refresh();
  await mute.setup.install("codex-cli", "cli");
  expect(mute.log.some((l) => l.startsWith("install"))).toBe(false);
  const without = world({ clis: [{ ...codex(null, null), recipe: { ...npm, available: false } }] });
  await without.setup.refresh();
  await without.setup.install("codex-cli", "cli");
  expect([without.log, without.toasts]).toEqual([[], [ct("installUnavailable", { program: "codex", needs: "npm" })]]);
});

test("after a sign-in what was known is asked again; a choice is kept only when it was saved", async () => {
  const w = world({ test: tested({ signedIn: false, opened: false }) });
  await w.setup.refresh();
  await w.setup.test("gemini-cli");
  expect(w.setup.rows()![0].state).toBe("signIn");
  await w.setup.signIn("gemini-cli");
  expect(w.log).toContain("login gemini-cli /bin/gemini");
  w.exit(0);
  await settle();
  expect(w.setup.rows()![0].state).toBe("installed");
  expect(w.toasts).toEqual([]);
  await w.setup.choose("gemini-cli", "model", "pro");
  expect(w.setup.rows()![0].cli.chosen).toEqual({ model: "pro" });
  expect(w.log.at(-1)).toBe('save gemini-cli {"model":"pro"}');
  const f = world({ saveFails: true });
  await f.setup.refresh();
  await f.setup.choose("gemini-cli", "model", "pro");
  expect(f.setup.rows()![0].cli.chosen ?? {}).toEqual({});
  expect(f.toasts[0]).toContain("disk full");
});

test("the screen: the exact lines, what to do in each state, and nothing the vendor says becomes markup", async () => {
  await bootApp();
  const el = document.createElement("div");
  const row = (cli: AgentCli, known = {}) => ({ cli, known, state: setupState(cli, known), testing: false, busy: false });
  const options = [{ id: "model", name: "Model", category: "model", current: "a", values: [{ value: "a", name: "<b>A</b>" }, { value: "b", name: "B" }] }];
  el.innerHTML = configHtml([row(gemini({ chosen: { model: "b" } }), { test: tested({ options }) }), row(codex(null, null))], true, ct);
  expect(el.querySelector('[data-agent="gemini-cli"] code')!.textContent).toBe("/bin/gemini --acp");
  const select = el.querySelector<HTMLSelectElement>("select")!;
  expect([select.value, select.options.length, select.querySelector("b")]).toEqual(["b", 3, null]);
  expect([...el.querySelectorAll('[data-agent="codex-cli"] .agx-inst code')].map((c) => c.textContent)).toEqual(["npm install -g codex", "npm install -g codex-acp"]);
  expect(el.querySelectorAll('[data-action="agents:cfg-install"]:not([disabled])').length).toBe(2);
  // uma escolha que o agente já não oferece continua à vista
  el.innerHTML = configHtml([row(gemini({ chosen: { model: "old" } }), { test: tested({ options }) })], true, ct);
  expect(el.querySelector<HTMLSelectElement>("select")!.selectedOptions[0].textContent).toBe(ct("cfgGone", { value: "old" }));
  // precisa de entrar: «Entrar» primeiro
  el.innerHTML = configHtml([row(gemini(), { check: checked(false) })], true, ct);
  expect([...el.querySelectorAll(".agx-top button")].map((b) => b.getAttribute("data-action"))).toEqual(["agents:cfg-login", "agents:cfg-test"]);
  // sem pasta não há auditoria: nada que corra um programa
  el.innerHTML = configHtml([row(gemini()), row(codex(null, null))], false, ct);
  expect(el.querySelectorAll(".agx-row button:not([disabled])").length).toBe(0);
  expect(el.textContent).toContain(ct("cfgNeedFolder"));
});

test("C3: an agent of the person: the backend's exact line approved, audited, kept; its own line is what the test runs", async () => {
  expect(ownLine("  mine   --acp  x ")).toEqual({ program: "mine", args: ["--acp", "x"] });
  expect(ownLine("   ")).toBeNull();
  const w = world({ clis: [] });
  await w.setup.refresh();
  expect(await w.setup.addOwn(" Mine ", "mine --acp")).toBe(true);
  expect(w.log).toEqual(["own Mine ?", "approve /bin/mine --acp", "own Mine /bin/mine --acp"]);
  expect(w.audits.map((a) => [a.action, a.command, a.approved, a.outcome])).toEqual([["agents.own.add", "/bin/mine --acp", true, undefined], ["agents.own.add", "/bin/mine --acp", true, "ok"]]);
  expect(w.setup.rows()!.map((r) => [r.cli.id, r.state])).toEqual([["own-mine", "installed"]]);
  await w.setup.test("own-mine");
  expect(w.log.at(-1)).toBe("test own-mine /bin/mine --acp");
  await w.setup.removeOwn("own-mine");
  expect(w.setup.rows()).toEqual([]);
  expect(w.audits.filter((a) => a.action === "agents.own.remove").map((a) => a.outcome)).toEqual([undefined, "ok"]);
});

test("C3: refused, unaudited, incomplete or without a folder, nothing is kept; the catalogue's are never removed", async () => {
  const no = world({ clis: [], approve: false });
  expect(await no.setup.addOwn("Mine", "mine --acp")).toBe(false);
  expect([no.log.length, no.audits.map((a) => a.approved)]).toEqual([2, [false]]);
  const mute = world({ clis: [], auditFails: true });
  expect(await mute.setup.addOwn("Mine", "mine")).toBe(false);
  expect(mute.log).toEqual(["own Mine ?", "approve /bin/mine"]);
  const changed = world({ clis: [], ownFails: true });
  expect(await changed.setup.addOwn("Mine", "mine")).toBe(false);
  expect(changed.audits.at(-1)).toMatchObject({ outcome: "failed" });
  expect(changed.toasts[0]).toContain("the command changed");
  for (const [w, name, line, said] of [[world(), "", "mine", ct("ownIncomplete")], [world(), "Mine", " ", ct("ownIncomplete")], [world({ root: null }), "Mine", "mine", t("needFolder")]] as const) {
    expect(await w.setup.addOwn(name, line)).toBe(false);
    expect([w.log, w.toasts]).toEqual([[], [said]]);
  }
  const g = world();
  await g.setup.refresh();
  await g.setup.removeOwn("gemini-cli");
  expect(g.log).toEqual([]);
});

test("C3: the screen: an agent of the person has «Remove» and no installation, also when its program is gone", async () => {
  await bootApp();
  const el = document.createElement("div");
  const row = (cli: AgentCli) => ({ cli, known: {}, state: setupState(cli), testing: false, busy: false });
  el.innerHTML = configHtml([row(own()), row(own(null)), row(gemini())], true, ct) + ownFormHtml(ct);
  expect(installSteps(own(null))).toEqual([]);
  expect(el.querySelectorAll('[data-agent="own-mine"] [data-action="agents:cfg-own-remove"]').length).toBe(2);
  expect(el.querySelector('[data-agent="gemini-cli"] [data-action="agents:cfg-own-remove"]')).toBeNull();
  expect(el.querySelector('[data-action="agents:cfg-install"]')).toBeNull();
  expect(el.querySelector(".st-missing")!.textContent).toContain(ct("ownMissing"));
  expect(el.querySelectorAll("#agx-own-name, #agx-own-line, [data-action=\"agents:cfg-own-add\"]").length).toBe(3);
});

test("Gemini and Antigravity each say which Google account they are for, and name the other", async () => {
  await bootApp();
  const el = document.createElement("div");
  const g = gemini();
  const agy = gemini({ id: "antigravity-cli", label: "Antigravity CLI", program: "agy", acp: { ...g.acp!, program: "agy", args: ["acp"] } });
  for (const known of [g, agy]) {
    el.innerHTML = configHtml([{ cli: known, known: {}, state: "missing", testing: false, busy: false }], true, ct);
    const note = el.querySelector(".agx-note")!.textContent!;
    expect(note).toMatch(/AI Pro/);
    expect(note).toMatch(/Code Assist/);
    expect(note).toContain(known === g ? "Antigravity CLI" : "Gemini CLI");
  }
});
