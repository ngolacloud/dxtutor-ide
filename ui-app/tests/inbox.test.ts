// A caixa «Precisa de ti» (fase 6): o domínio (o que entra, a ordem, os ids que mudam quando volta a acontecer, o
// texto da notificação), o caso de uso (o que já estava não notifica, só com a janela sem foco e a preferência
// ligada, juntar o que chega quase junto, abrir e tirar da lista), a vista e a cadeia real com os donos falsos.
import { afterEach, expect, test } from "vitest";
import { arrivals, buildInbox, notification, QUIET_INBOX_MS, since, type CodevSource, type InboxInput } from "../src/features/inbox/domain/inbox";
import { makeInbox, COALESCE_MS, type InboxDeps } from "../src/features/inbox/application/inbox-service";
import { makeInboxView, reasonOf } from "../src/features/inbox/ui/view";
import { tauriNotifier } from "../src/features/inbox/infrastructure/tauri";
import { translator } from "../src/app/i18n";
import { INBOX_MESSAGES } from "../src/features/inbox/ui/messages";
import type { AgentRun } from "../src/features/agents/domain/agents";
import { bootApp } from "./harness";

const t = translator(INBOX_MESSAGES);
const NOW = 1_800_000_000_000;

const codev = (o: Partial<CodevSource> & { id: number }): CodevSource => ({ issue: null, request: "", state: "idle", selected: false, ended: null, ...o });
const agent = (o: Partial<AgentRun> & { id: string }): AgentRun => ({ agent: "claude-code", label: "Claude Code", cwd: "/p", worktree: null, startedAt: NOW - 60_000, lastOutputAt: NOW, exitedAt: null, code: null, ...o });
const input = (o: Partial<InboxInput>): InboxInput => ({ codev: [], agents: [], worktrees: [], stops: [], now: NOW, seen: new Map(), ...o });

test("what waits comes first; a finished turn or a quiet agent only until it is seen", () => {
  const items = buildInbox(input({
    codev: [
      codev({ id: 1, issue: "DX-1", state: "done", ended: NOW - 1000 }),
      codev({ id: 2, request: "fix the login\nmore", state: "waiting", asks: "review" }),
      codev({ id: 3, issue: "DX-3", state: "waiting" }), // sem `asks`: conta como uma decisão
      codev({ id: 4, state: "done", ended: NOW - 5, selected: true }), // à vista: vista
      codev({ id: 5, state: "working" }),
    ],
    agents: [
      agent({ id: "a", exitedAt: NOW - 10, code: 2 }),
      agent({ id: "b", lastOutputAt: NOW - QUIET_INBOX_MS }),
      agent({ id: "c", lastOutputAt: NOW - 6000 }), // calado na faixa, ainda não aqui
    ],
    worktrees: [{ id: "codev:DX-9", title: "DX-9", error: "branch in use", attempt: 2 }],
    stops: [{ ref: "DX-7@apps/web", label: "DX-7 (apps/web)", text: "A criterion is not met", at: NOW - 50 }],
  }));
  expect(items.map((i) => [i.kind, i.title])).toEqual([
    ["decision", "Co-Dev · DX-3"],
    ["review", "fix the login"],
    ["worktree", "DX-9"],
    ["autonomy", "DX-7 (apps/web)"],
    ["failed", "Claude Code"],
    ["quiet", "Claude Code"],
    ["finished", "Co-Dev · DX-1"],
  ]);
  expect(items.map((i) => i.id)).toEqual([
    "decision:codev:3", "review:codev:2", "worktree:codev:DX-9:2", `autonomy:DX-7@apps/web:${NOW - 50}`,
    `exit:agent:a:${NOW - 10}`, `quiet:agent:b:${NOW - QUIET_INBOX_MS}`, `turn:codev:1:${NOW - 1000}`,
  ]);
  expect(items.filter((i) => !i.dismissable).map((i) => i.kind)).toEqual(["decision", "review"]);
  // vistos: o turno e o agente saem; outro turno volta com outro id
  const seen = new Map([["codev:1", NOW], ["agent:a", NOW], ["agent:b", NOW]]);
  const after = buildInbox(input({ codev: [codev({ id: 1, state: "done", ended: NOW - 1000 })], agents: [agent({ id: "a", exitedAt: NOW - 10 })], seen }));
  expect(after).toEqual([]);
  const again = buildInbox(input({ codev: [codev({ id: 1, issue: "DX-1", state: "failed", ended: NOW + 10 })], seen, now: NOW + 20 }));
  expect(again.map((i) => [i.id, i.kind])).toEqual([[`turn:codev:1:${NOW + 10}`, "failed"]]);
});

test("arrivals, the notification text and the age", () => {
  const items = buildInbox(input({ codev: [codev({ id: 1, issue: "DX-1", state: "waiting" }), codev({ id: 2, issue: "DX-2", state: "done", ended: NOW })] }));
  expect(arrivals(new Set(["decision:codev:1"]), items).map((i) => i.id)).toEqual([`turn:codev:2:${NOW}`]);
  const reason = (i: (typeof items)[number]) => reasonOf(t, i);
  expect(notification([items[1]], reason, (n) => t("many", { n }))).toEqual({ title: "Co-Dev · DX-2", body: "Finished" });
  expect(notification([items[1], items[0]], reason, (n) => t("many", { n }))).toEqual({
    title: "2 things need you",
    body: "Co-Dev · DX-1 — Waits for your decision\nCo-Dev · DX-2 — Finished",
  });
  expect(notification([], reason, String)).toBeNull();
  expect(reasonOf(t, { id: "x", kind: "worktree", title: "DX-9", detail: "branch in use", target: "worktree:x", dismissable: true })).toBe("The worktree was not created: branch in use");
  expect([since(NOW - 30_000, NOW), since(NOW - 240_000, NOW), since(NOW - 7_200_000, NOW), since(NOW - 2 * 86_400_000, NOW)]).toEqual(["", "4m", "2h", "2d"]);
});

/** Um caso de uso com donos, foco e relógio falsos. */
function harness() {
  const state = {
    codev: [] as CodevSource[],
    agents: [] as AgentRun[],
    worktrees: [] as Array<{ id: string; title: string; error: string; attempt: number }>,
    stops: [] as Array<{ ref: string; label: string; text: string; at: number }>,
    focused: false,
    notifyOn: true,
    now: NOW,
  };
  const calls: string[] = [];
  const shown: Array<[string, string]> = [];
  const timers: Array<[number, () => void]> = [];
  const deps: InboxDeps = {
    sources: { codev: () => state.codev, agents: () => state.agents, worktrees: () => state.worktrees, stops: () => state.stops, onChange: () => () => {} },
    actions: {
      showCodev: (id) => calls.push(`codev ${id}`),
      openAgent: (id) => calls.push(`agent ${id}`),
      showWorktrees: () => calls.push("worktrees"),
      retryWorktree: (id) => calls.push(`retry ${id}`),
      cancelWorktree: (id) => calls.push(`cancel ${id}`),
      openIntegration: (ref) => calls.push(`integration ${ref}`),
      clearStop: (ref) => {
        calls.push(`clear ${ref}`);
        state.stops = state.stops.filter((s) => s.ref !== ref);
      },
    },
    focus: { focused: () => state.focused },
    notifier: { notify: async (title, body) => { shown.push([title, body]); return true; } },
    settings: { notifyOn: () => state.notifyOn, setNotify: (on) => { state.notifyOn = on; } },
    copy: { reason: (i) => reasonOf(t, i), many: (n) => t("many", { n }) },
    now: () => state.now,
    later: (ms, f) => void timers.push([ms, f]),
  };
  const inbox = makeInbox(deps);
  const fire = () => timers.splice(0).forEach(([, f]) => f());
  return { state, calls, shown, timers, fire, inbox };
}

test("what already waited when the app opened does not notify; what arrives does, once, with the window in the background", () => {
  const h = harness();
  h.state.codev = [codev({ id: 1, issue: "DX-1", state: "waiting" })];
  h.inbox.refresh();
  expect(h.inbox.count()).toBe(1);
  expect(h.timers).toEqual([]);
  // chegam duas quase juntas: uma notificação
  h.state.codev = [...h.state.codev, codev({ id: 2, issue: "DX-2", state: "waiting", asks: "review" })];
  h.inbox.refresh();
  h.state.worktrees = [{ id: "codev:DX-9", title: "DX-9", error: "branch in use", attempt: 1 }];
  h.inbox.refresh();
  expect(h.timers.map(([ms]) => ms)).toEqual([COALESCE_MS]);
  h.fire();
  expect(h.shown).toEqual([["2 things need you", "Co-Dev · DX-2 — Changes to review\nDX-9 — The worktree was not created: branch in use"]]);
  // o mesmo outra vez não volta a notificar
  h.inbox.refresh();
  expect(h.timers).toEqual([]);
});

test("no notification with the window focused, with the preference off, or for what no longer waits", () => {
  const h = harness();
  h.inbox.refresh();
  h.state.focused = true;
  h.state.codev = [codev({ id: 1, state: "waiting" })];
  h.inbox.refresh();
  expect(h.timers).toEqual([]);
  h.state.focused = false;
  h.state.notifyOn = false;
  h.state.codev = [...h.state.codev, codev({ id: 2, state: "waiting" })];
  h.inbox.refresh();
  expect(h.timers).toEqual([]);
  h.state.notifyOn = true;
  h.state.codev = [...h.state.codev, codev({ id: 3, state: "waiting" })];
  h.inbox.refresh();
  // decidiu-se antes do tempo de juntar: nada a dizer
  h.state.codev = h.state.codev.filter((c) => c.id !== 3);
  h.inbox.refresh();
  h.fire();
  expect(h.shown).toEqual([]);
  // a pessoa voltou à janela antes do tempo
  h.state.codev = [...h.state.codev, codev({ id: 4, state: "waiting" })];
  h.inbox.refresh();
  h.state.focused = true;
  h.fire();
  expect(h.shown).toEqual([]);
});

test("opening asks the owner; a decision cannot be dismissed; the rest leaves the list", () => {
  const h = harness();
  h.state.codev = [codev({ id: 1, issue: "DX-1", state: "waiting" }), codev({ id: 2, issue: "DX-2", state: "done", ended: NOW - 10 })];
  h.state.agents = [agent({ id: "t1", exitedAt: NOW - 5, code: 0 })];
  h.state.worktrees = [{ id: "agent:claude-code-1", title: "Claude Code", error: "x", attempt: 1 }];
  h.state.stops = [{ ref: "DX-7", label: "DX-7", text: "stopped", at: NOW - 1 }];
  h.inbox.refresh();
  const ids = () => h.inbox.items().map((i) => i.id);
  h.inbox.dismiss("decision:codev:1");
  expect(ids()).toContain("decision:codev:1");
  h.inbox.open(`turn:codev:2:${NOW - 10}`);
  h.inbox.open(`exit:agent:t1:${NOW - 5}`);
  h.inbox.open("worktree:agent:claude-code-1:1");
  h.inbox.open(`autonomy:DX-7:${NOW - 1}`);
  h.inbox.retry("worktree:agent:claude-code-1:1");
  h.inbox.cancel("worktree:agent:claude-code-1:1");
  expect(h.calls).toEqual(["codev 2", "agent t1", "worktrees", "integration DX-7", "retry agent:claude-code-1", "cancel agent:claude-code-1"]);
  // o turno e o agente foram vistos; a worktree e a paragem continuam até a pessoa as tirar
  expect(ids()).toEqual(["decision:codev:1", "worktree:agent:claude-code-1:1", `autonomy:DX-7:${NOW - 1}`]);
  h.inbox.dismiss("worktree:agent:claude-code-1:1");
  h.inbox.dismiss(`autonomy:DX-7:${NOW - 1}`);
  expect(h.calls.at(-1)).toBe("clear DX-7");
  expect(ids()).toEqual(["decision:codev:1"]);
});

test("the conversation in view is seen, and «clear finished» leaves what still blocks", () => {
  const h = harness();
  h.state.codev = [codev({ id: 1, state: "done", ended: NOW - 10, selected: true })];
  h.inbox.refresh();
  expect(h.inbox.count()).toBe(0);
  // trocou para outra: o turno já visto não volta
  h.state.codev = [codev({ id: 1, state: "done", ended: NOW - 10 }), codev({ id: 2, state: "failed", ended: NOW - 3 }), codev({ id: 3, state: "waiting", asks: "review" })];
  h.state.agents = [agent({ id: "q", lastOutputAt: NOW - QUIET_INBOX_MS - 1 })];
  h.inbox.refresh();
  expect(h.inbox.items().map((i) => i.kind)).toEqual(["review", "failed", "quiet"]);
  h.inbox.clearRead();
  expect(h.inbox.items().map((i) => i.kind)).toEqual(["review"]);
});

test("the view: the counter before the ctx, hidden when nothing waits, the list and the preference", () => {
  document.body.innerHTML = '<div class="status"><span id="st-ctx">ctx</span></div>';
  const h = harness();
  const view = makeInboxView(h.inbox, t, () => NOW + 300_000);
  h.inbox.refresh();
  view.draw();
  const item = document.getElementById("st-inbox")!;
  expect(item.nextElementSibling?.id).toBe("st-ctx");
  expect(item.style.display).toBe("none");
  h.state.codev = [codev({ id: 1, issue: "DX-1", state: "waiting" }), codev({ id: 2, issue: "DX-2", state: "done", ended: NOW })];
  h.inbox.refresh();
  view.draw();
  expect(item.style.display).toBe("");
  expect(item.textContent?.trim()).toBe("2");
  expect(item.classList.contains("ib-hot")).toBe(true);
  view.toggle();
  const rows = [...document.querySelectorAll("#inbox-pop .ib-row")];
  expect(rows.map((r) => r.querySelector(".ib-title")?.textContent)).toEqual(["Co-Dev · DX-1", "Co-Dev · DX-2"]);
  expect(rows[0].querySelector(".ib-why")?.textContent).toBe("Waits for your decision · 5m ago");
  expect(rows[0].querySelector('[data-action="inbox:dismiss"]')).toBeNull();
  expect(rows[1].querySelector('[data-action="inbox:dismiss"]')).not.toBeNull();
  expect(document.querySelector<HTMLInputElement>('#inbox-pop [data-action="inbox:notify"]')?.checked).toBe(true);
  view.close();
  expect(document.getElementById("inbox-pop")).toBeNull();
});

test("the notifier asks notify_desktop only in the app", async () => {
  const calls: Array<[string, unknown]> = [];
  const inv = (async (cmd: string, args?: unknown) => { calls.push([cmd, args]); return true; }) as never;
  expect(await tauriNotifier(inv, () => true).notify("Co-Dev · DX-1", "Waits for your decision")).toBe(true);
  expect(await tauriNotifier(inv, () => false).notify("x", "y")).toBe(false);
  expect(calls).toEqual([["notify_desktop", { title: "Co-Dev · DX-1", body: "Waits for your decision" }]]);
});

let W: (Window & { __TAURI__?: unknown }) | null = null;
afterEach(() => {
  if (W) delete W.__TAURI__;
  W = null;
});

test("in the app chain: the actions have an owner, the owners are read in the act, and opening reaches them", async () => {
  W = (await bootApp()) as unknown as Window & { __TAURI__?: unknown };
  const M = await import("../src/features/inbox/index");
  const { hasAction } = await import("../src/app/actions");
  const { services } = await import("../src/app/services");
  for (const a of ["toggle", "close", "open", "dismiss", "retry", "cancel", "clear", "notify"]) expect(hasAction(`inbox:${a}`)).toBe(true);
  const opened: string[] = [];
  services.integration = {
    open: (key, project) => opened.push(`${key}|${project ?? ""}`),
    stops: () => [{ ref: "DX-7@apps/web", label: "DX-7 (apps/web)", code: "not_met", text: "A criterion is not met: a person decides.", at: NOW }],
    clearStop: () => {},
    onChange: () => () => {},
  };
  if (!document.getElementById("st-ctx")) document.body.insertAdjacentHTML("beforeend", '<span id="st-ctx"></span>');
  M.inbox.refresh();
  M.inboxView.draw();
  const item = document.getElementById("st-inbox")!;
  expect(item.textContent?.trim()).toBe("1");
  item.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const open = document.querySelector<HTMLElement>('#inbox-pop [data-action="inbox:open"]')!;
  expect(open.textContent).toBe("Open");
  open.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(opened).toEqual(["DX-7|apps/web"]);
  expect(document.getElementById("inbox-pop")).toBeNull();
  delete services.integration;
});
