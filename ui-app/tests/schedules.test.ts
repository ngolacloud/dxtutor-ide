// O painel dos agentes agendados (fase 10a): o domínio (a forma do que o backend devolve, o `when`, os modelos), o caso
// de uso com um backend e um humano falsos (o plano aprovado é o acrescentado, com o mesmo `created`; recusar não corre
// nada; pausar não pergunta; o erro do Rust volta tal e qual) e a cadeia real (a paleta, o modal, acrescentar pelo IPC
// falso com o diálogo de aprovação partilhado).
import { afterEach, expect, test } from "vitest";
import { normTime, ordered, parsePlan, parseStatus, partsOf, templateOf, TEMPLATES, validName, whenOf } from "../src/features/schedules/domain/schedules";
import { formError, makeSchedules, whenText } from "../src/features/schedules/application/schedules-service";
import type { Approval } from "../src/features/schedules/application/ports";
import { renderPanel, emptyForm, formOf } from "../src/features/schedules/ui/view";
import { translator } from "../src/app/i18n";
import { SCHEDULES_MESSAGES } from "../src/features/schedules/application/messages";
import { bootApp, store } from "./harness";

const t = translator(SCHEDULES_MESSAGES);

const SCHED = (over: Record<string, unknown> = {}) => ({
  id: "nightly-65f0", name: "nightly", when: "daily@07:30", cwd: "/w/app", prompt: "Review yesterday\nmore", write: false,
  provider: null, model: null, effort: null, created: 0x65f0, paused: false, ...over,
});
const STATUS = {
  available: true,
  reason: null,
  items: [
    { schedule: SCHED({ id: "p-1", name: "p", paused: true }), state: "paused", timer: { nextMs: null, lastMs: 1_000 }, runs: [] },
    {
      schedule: SCHED(), state: "scheduled", timer: { nextMs: 2_000_000, lastMs: 1_000_000 },
      runCommands: ["launchctl kickstart gui/501/dxtutor-agent-nightly-65f0"], removeCommands: ["launchctl bootout x", "rm x.plist"],
      runs: [{ at: 1000, outcome: "done", result: "ok [secret]", requests: 3, costUsd: 0.0123, refused: ["bash: rm"] }],
    },
    { schedule: SCHED({ id: "r-1", name: "r" }), state: "running", timer: { nextMs: 9, lastMs: null }, runs: [] },
  ],
};
const PLAN = {
  schedule: SCHED({ created: 1234 }), files: [{ name: "a.service", text: "[Service]\nExecStart=x\n" }, { name: "a.timer", text: "[Timer]\nOnCalendar=*-*-* 07:30:00\n" }],
  commands: ["write a.service", "write a.timer", "systemctl --user daemon-reload", "systemctl --user enable --now dxtutor-agent-nightly-4d2.timer"],
};

test("the backend's shape, the `when` the Rust takes, names and the templates", () => {
  const s = parseStatus(STATUS)!;
  expect(s.items[1]).toMatchObject({ state: "scheduled", next: 2_000_000, last: 1_000_000, runs: [{ costUsd: 0.0123, refused: ["bash: rm"] }] });
  expect(ordered(s.items).map((i) => i.state)).toEqual(["running", "scheduled", "paused"]);
  expect(parseStatus({ items: [{ schedule: { id: 1 } }] })!.items).toEqual([]);
  expect(parseStatus(null)).toBeNull();
  expect(parsePlan(PLAN)!.schedule.created).toBe(1234);
  expect(normTime("7:05")).toBe("07:05");
  expect(normTime("24:00")).toBeNull();
  expect(whenOf({ kind: "weekly", day: "Fri", time: "16:00" })).toBe("weekly@Fri@16:00");
  expect(whenOf({ kind: "daily", day: "Mon", time: "x" })).toBeNull();
  expect(whenOf({ kind: "hourly", day: "Mon", time: "" })).toBe("hourly");
  expect(partsOf("weekly@Mon@8:00")).toEqual({ kind: "weekly", day: "Mon", time: "08:00" });
  expect(partsOf("weekly@Funday@8:00")).toBeNull();
  expect(validName("a_b-1") && !validName("a b") && !validName("x".repeat(41))).toBe(true);
  for (const tpl of TEMPLATES) {
    expect(validName(tpl.name)).toBe(true);
    expect(partsOf(tpl.when)).not.toBeNull();
    expect(tpl.write).toBe(false);
  }
  expect(whenText("daily@07:30", t)).toBe("every day at 07:30");
  expect(whenText("weekly@Mon@08:00", t)).toBe("every Monday at 08:00");
  expect(formError({ name: "a b", when: "hourly", prompt: "x", write: false }, t)).toBe(t("badName"));
  expect(formError({ name: "a", when: "hourly", prompt: " ", write: false }, t)).toBe(t("noPrompt"));
});

function fake(approve = true) {
  const calls: unknown[][] = [];
  const asked: Approval[] = [];
  let fail = "";
  const svc = makeSchedules({
    backend: {
      available: () => true,
      status: async () => (calls.push(["status"]), STATUS),
      plan: async (root, input) => (calls.push(["plan", root, input]), PLAN),
      add: async (root, input, created) => {
        calls.push(["add", root, input, created]);
        if (fail) throw fail;
        return PLAN.schedule;
      },
      remove: async (id) => calls.push(["remove", id]),
      pause: async (id, p) => (calls.push(["pause", id, p]), SCHED({ paused: p })),
      run: async (id) => (calls.push(["run", id]), SCHED()),
    },
    workspace: { root: () => "/w/app" },
    human: { approve: async (r) => (asked.push(r), { approved: approve }) },
    copy: t,
  });
  return { svc, calls, asked, failWith: (e: string) => (fail = e) };
}

test("adding shows the exact plan and installs the approved one; refusing runs nothing", async () => {
  const f = fake();
  const r = await f.svc.add({ name: " nightly ", when: "daily@07:30", prompt: "Review yesterday", write: false });
  expect(r).toEqual({ ok: true, message: "Scheduled: nightly" });
  expect(f.calls[0]).toEqual(["plan", "/w/app", { name: "nightly", when: "daily@07:30", prompt: "Review yesterday", write: false }]);
  expect(f.calls[1]).toEqual(["add", "/w/app", { name: "nightly", when: "daily@07:30", prompt: "Review yesterday", write: false }, 1234]);
  expect(f.asked[0]).toMatchObject({ title: "Schedule «nightly» (every day at 07:30, read-only)", command: PLAN.commands.join("\n"), scope: "/w/app", destructive: false });
  expect(f.asked[0].list?.items).toEqual(["a.service", "a.timer"]);
  expect(f.asked[0].list?.note).toContain("OnCalendar=*-*-* 07:30:00");
  f.failWith("a schedule named nightly exists: remove it first");
  expect(await f.svc.add({ name: "nightly", when: "hourly", prompt: "x", write: true })).toEqual({ ok: false, error: "a schedule named nightly exists: remove it first" });
  expect(f.asked[1]).toMatchObject({ destructive: false, reasonRequired: false }); // o plano devolvido diz write: false
  expect(await f.svc.add({ name: "bad name", when: "hourly", prompt: "x", write: false })).toEqual({ ok: false, error: t("badName") });

  const no = fake(false);
  expect(await no.svc.add({ name: "n", when: "hourly", prompt: "x", write: false })).toMatchObject({ ok: false, cancelled: true });
  expect(no.calls.map((c) => c[0])).toEqual(["plan"]);
});

test("remove and run ask; pause and resume do not; each one rereads the state", async () => {
  const f = fake();
  await f.svc.refresh();
  expect(await f.svc.run("nightly-65f0")).toEqual({ ok: true, message: "Started: nightly" });
  expect(f.asked[0]).toMatchObject({ title: "Run «nightly» now (read-only)", destructive: false });
  expect(f.asked[0].command).toBe("launchctl kickstart gui/501/dxtutor-agent-nightly-65f0\n# Review yesterday");
  expect(await f.svc.remove("nightly-65f0")).toMatchObject({ ok: true });
  expect(f.asked[1]).toMatchObject({ destructive: true, command: "launchctl bootout x\nrm x.plist" });
  expect(await f.svc.pause("p-1", false)).toEqual({ ok: true, message: "Resumed: p" });
  expect(f.asked.length).toBe(2);
  expect(f.calls.filter((c) => c[0] !== "status")).toEqual([["run", "nightly-65f0"], ["remove", "nightly-65f0"], ["pause", "p-1", false]]);
  expect(f.calls.filter((c) => c[0] === "status").length).toBe(4);
  expect(await f.svc.run("nope")).toMatchObject({ ok: false });
});

test("the panel: state, times, last runs, and the buttons each state allows", () => {
  document.body.innerHTML = `<div id="host">${renderPanel(parseStatus(STATUS), emptyForm(), "/w/app", t)}</div>`;
  const names = [...document.querySelectorAll(".sc-item .sc-name")].map((n) => n.textContent);
  expect(names).toEqual(["r", "nightly", "p"]);
  const running = document.querySelector(".sc-st-running")!;
  expect((running.querySelector("[data-action='schedules:run']") as HTMLButtonElement).disabled).toBe(true);
  const paused = document.querySelector(".sc-st-paused")!;
  expect(paused.querySelector("[data-action='schedules:resume']")).not.toBeNull();
  const run = document.querySelector(".sc-o-done")!;
  expect(run.textContent).toContain("3 requests");
  expect(run.textContent).toContain("US$ 0.01");
  expect(run.textContent).toContain("refused: bash: rm");
  expect(document.querySelectorAll("[data-action='schedules:template']").length).toBe(TEMPLATES.length);
  // sem systemd: o aviso e nenhum botão que mude algo
  document.body.innerHTML = renderPanel({ ...parseStatus(STATUS)!, available: false, reason: "no user bus" }, formOf(templateOf("flaky-tests")!), "/w/app", t);
  expect(document.querySelector(".sc-warn")?.textContent).toContain("no user bus");
  expect([...document.querySelectorAll<HTMLButtonElement>("[data-action='schedules:remove'],[data-action='schedules:add']")].every((b) => b.disabled)).toBe(true);
  expect((document.getElementById("sc-name") as HTMLInputElement).value).toBe("flaky-tests");
  // sem pasta: a lista, mas não o formulário
  document.body.innerHTML = renderPanel(parseStatus({ available: true, items: [] }), emptyForm(), null, t);
  expect(document.querySelector(".sc-empty")).not.toBeNull();
  expect(document.getElementById("sc-name")).toBeNull();
});

let W: (Window & { __TAURI__?: unknown; DXR?: unknown }) | null = null;
afterEach(() => {
  if (W) {
    delete W.__TAURI__;
    delete W.DXR;
  }
  W = null;
});

test("in the app chain: the palette, the modal, a template added through the approval dialog and the IPC", async () => {
  W = (await bootApp()) as unknown as Window & { __TAURI__?: unknown; DXR?: unknown };
  const M = await import("../src/features/schedules/index");
  const { hasAction } = await import("../src/app/actions");
  expect(["add", "run", "pause", "resume", "remove", "template", "close"].every((a) => hasAction(`schedules:${a}`))).toBe(true);
  const labels = store().CMD.map((c) => c[0]);
  expect(labels).toContain("Agents: Scheduled Agents…");
  expect(await M.openSchedules()).toBe(false); // no browser
  const calls: [string, Record<string, unknown> | undefined][] = [];
  W.__TAURI__ = {
    core: {
      invoke: async (cmd: string, args?: Record<string, unknown>) => {
        calls.push([cmd, args]);
        if (cmd === "schedules_status") return STATUS;
        if (cmd === "schedule_plan") return PLAN;
        return PLAN.schedule;
      },
    },
  };
  W.DXR = { root: "/w/app" };
  expect(await M.openSchedules()).toBe(true);
  const modal = document.getElementById("sched")!;
  expect(modal.classList.contains("show")).toBe(true);
  expect(modal.querySelectorAll(".sc-item").length).toBe(3);
  const click = (sel: string) => (modal.querySelector(sel) as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true }));
  click("[data-action='schedules:template'][data-on='review-yesterday']");
  expect((document.getElementById("sc-name") as HTMLInputElement).value).toBe("review-yesterday");
  click("[data-action='schedules:add']");
  await new Promise((r) => setTimeout(r, 0));
  const dlg = document.getElementById("approval")!;
  expect(dlg.textContent).toContain("systemctl --user enable --now dxtutor-agent-nightly-4d2.timer");
  (dlg.querySelector("#appr-ok") as HTMLButtonElement).click();
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
  const add = calls.find((c) => c[0] === "schedule_add")!;
  expect(add[1]).toMatchObject({ root: "/w/app", created: 1234, input: { name: "review-yesterday", when: "daily@07:30", write: false } });
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(modal.classList.contains("show")).toBe(false);
});
