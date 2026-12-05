// As quotas dos fornecedores na barra de estado (fase 4b): o domínio (o que se aceita do backend, a janela que
// repôs, a que vai para a barra, quanto falta), o caso de uso (uma leitura de cada vez, a falha que mantém o que se
// sabia), a vista (o item antes do `ctx`, escondido sem números, o popover) e a cadeia real com um IPC falso.
import { afterEach, expect, test } from "vitest";
import { elapsed, headline, ordered, parseSnapshots, untilReset, usedNow, windowKind, type QuotaSnapshot } from "../src/features/quota/domain/quota";
import { makeQuota } from "../src/features/quota/application/quota-service";
import { makeQuotaView } from "../src/features/quota/ui/view";
import { translator } from "../src/app/i18n";
import { QUOTA_MESSAGES } from "../src/features/quota/ui/messages";
import { bootApp } from "./harness";

const t = translator(QUOTA_MESSAGES);
const NOW = 1_800_000_000;

const RAW = [
  { source: "claude", origin: "headers", readAt: NOW - 30, limited: false, plan: null, windows: [
    { id: "requests", minutes: null, limit: 50, remaining: 45, usedPercent: 10, resetsAt: NOW + 20 },
    { id: "input_tokens", minutes: null, limit: 40000, remaining: 8000, usedPercent: 80, resetsAt: NOW + 50 },
    { id: "tokens", minutes: null, limit: null, remaining: null, usedPercent: null, resetsAt: null }, // sem números: fora
  ] },
  { source: "codex-cli", origin: "session", readAt: NOW - 600, limited: false, plan: "plus", windows: [
    { id: "primary", minutes: 300, limit: null, remaining: null, usedPercent: 92.5, resetsAt: NOW + 7500 },
    { id: "secondary", minutes: 10080, limit: null, remaining: null, usedPercent: 40, resetsAt: NOW + 3 * 86400 + 3600 },
  ] },
  { source: "", windows: [{ id: "x", usedPercent: 1 }] },
  "junk",
];

test("only what has a shape comes in; a window past its reset has reset", () => {
  const s = parseSnapshots(RAW);
  expect(s.map((x) => x.source)).toEqual(["claude", "codex-cli"]);
  expect(s[0].windows.map((w) => w.id)).toEqual(["requests", "input_tokens"]);
  expect(s[1]).toMatchObject({ origin: "session", plan: "plus" });
  expect(parseSnapshots(null)).toEqual([]);
  expect(usedNow(s[0].windows[0], NOW)).toEqual({ used: 10, reset: false });
  expect(usedNow(s[0].windows[0], NOW + 20)).toEqual({ used: 0, reset: true });
  expect(windowKind(s[1].windows[0])).toBe("h5");
  expect(windowKind(s[1].windows[1])).toBe("week");
  expect(windowKind({ ...s[1].windows[0], minutes: 120 })).toBe("hours");
  expect(windowKind(s[0].windows[1])).toBe("input_tokens");
});

test("the status bar shows the active provider's tightest window; a 429 not yet reset wins", () => {
  const s = parseSnapshots(RAW);
  expect(headline(s, "claude", NOW)).toMatchObject({ source: "claude", used: 80, limited: false });
  expect(headline(s, "ollama", NOW)).toMatchObject({ source: "codex-cli", used: 92.5 }); // sem números do activo: a mais gasta
  expect(headline(s, "claude", NOW + 60)).toMatchObject({ source: "claude", used: 0 }); // as duas janelas repuseram
  const limited: QuotaSnapshot[] = [{ ...s[0], limited: true }, s[1]];
  expect(headline(limited, "codex", NOW)).toMatchObject({ source: "claude", limited: true });
  expect(headline([], "claude", NOW)).toBeNull();
  expect(ordered(s, "codex-cli").map((x) => x.source)).toEqual(["codex-cli", "claude"]);
});

test("how long until it resets, and how long since it was read", () => {
  expect(untilReset(NOW + 59, NOW)).toBe("1m");
  expect(untilReset(NOW + 45 * 60, NOW)).toBe("45m");
  expect(untilReset(NOW + 2 * 3600 + 5 * 60, NOW)).toBe("2h05");
  expect(untilReset(NOW + 3 * 86400 + 4 * 3600, NOW)).toBe("3d4h");
  expect(untilReset(NOW, NOW)).toBeNull();
  expect(untilReset(null, NOW)).toBeNull();
  expect(elapsed(NOW - 30, NOW)).toBe("<1m");
  expect(elapsed(NOW - 600, NOW)).toBe("10m");
});

test("one read at a time; a request during a read repeats once; a failure keeps what was known", async () => {
  let n = 0;
  let fail = false;
  let release: () => void = () => {};
  const svc = makeQuota({
    source: {
      read: () => new Promise((res, rej) => {
        n++;
        release = () => (fail ? rej(new Error("x")) : res(parseSnapshots(RAW)));
      }),
    },
    now: () => NOW,
  });
  let changes = 0;
  svc.onChange(() => changes++);
  const a = svc.refresh();
  void svc.refresh();
  void svc.refresh();
  expect(n).toBe(1);
  release();
  await new Promise((r) => setTimeout(r, 0));
  expect(n).toBe(2); // a repetição, uma só
  release();
  await a;
  expect(svc.snapshots()).toHaveLength(2);
  fail = true;
  const b = svc.refresh();
  release();
  await b;
  expect(svc.snapshots()).toHaveLength(2);
  expect(changes).toBe(3);
});

function bar(): void {
  document.body.innerHTML = `<div id="sb"><button class="si opt" id="st-ctx"></button><button id="st-mode"></button></div>`;
}

test("the item sits before ctx, hidden without numbers; the popover lists every source", async () => {
  bar();
  let data: unknown[] = [];
  const svc = makeQuota({ source: { read: async () => parseSnapshots(data) }, now: () => NOW });
  let active = "claude";
  const view = makeQuotaView(svc, t, () => active);
  view.draw();
  const item = document.getElementById("st-quota")!;
  expect(item.nextElementSibling?.id).toBe("st-ctx");
  expect(item.style.display).toBe("none");
  data = RAW;
  await svc.refresh();
  view.draw();
  expect(item.style.display).toBe("");
  expect(item.textContent?.trim()).toBe("80% · 1m");
  expect(item.classList.contains("qt-warn")).toBe(true);
  expect(item.title).toContain("Claude (API key) — Input tokens: 80% used");
  expect(item.getAttribute("data-action")).toBe("quota:toggle");
  active = "codex";
  view.draw();
  expect(item.textContent?.trim()).toBe("92.5% · 2h05"); // sem números do activo

  view.toggle();
  const pop = document.getElementById("quota-pop")!;
  const heads = [...pop.querySelectorAll(".qt-src h4")].map((h) => h.textContent);
  expect(heads).toEqual(["Claude (API key)", "Codex CLI plan plan plus"]);
  expect(pop.textContent).toContain("5-hour limit");
  expect(pop.textContent).toContain("Weekly limit");
  expect(pop.textContent).toContain("8000 of 40000 left");
  expect(pop.textContent).toContain("Read 10m ago from the Codex CLI's newest session on this machine.");
  expect(pop.textContent).toContain("not reported");
  view.toggle();
  expect(document.getElementById("quota-pop")).toBeNull();
});

test("a limit reached says so in red", async () => {
  bar();
  const svc = makeQuota({ source: { read: async () => parseSnapshots([{ ...(RAW[0] as object), limited: true }]) }, now: () => NOW });
  const view = makeQuotaView(svc, t, () => "claude");
  await svc.refresh();
  view.draw();
  const item = document.getElementById("st-quota")!;
  expect(item.textContent?.trim()).toBe("limit · 1m");
  expect(item.classList.contains("qt-hot")).toBe(true);
  view.toggle();
  expect(document.querySelector("#quota-pop .qt-limited")?.textContent).toBe(t("limited"));
});

let W: (Window & { __TAURI__?: unknown }) | null = null;
afterEach(() => {
  if (W) delete W.__TAURI__;
  W = null;
});

test("in the app chain: the actions have an owner and the item reads quota_status", async () => {
  W = (await bootApp()) as unknown as Window & { __TAURI__?: unknown };
  const M = await import("../src/features/quota/index");
  const { hasAction } = await import("../src/app/actions");
  expect(hasAction("quota:toggle")).toBe(true);
  expect(hasAction("quota:close")).toBe(true);
  const calls: string[] = [];
  W.__TAURI__ = { core: { invoke: async (cmd: string) => { calls.push(cmd); return RAW; } } };
  await M.quota.refresh();
  M.quotaView.draw();
  expect(calls).toEqual(["quota_status"]);
  const item = document.getElementById("st-quota");
  expect(item?.nextElementSibling?.id).toBe("st-ctx");
  item!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(document.getElementById("quota-pop")).not.toBeNull();
  M.quotaView.close();
});
