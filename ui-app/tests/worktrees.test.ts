// Worktrees prontas a usar (fase 5a): o domínio (a forma do que o backend devolve, o texto do editor), o caso de uso
// com um backend falso (ler, gravar, o erro do Rust), o modal (as listas, o que uma worktree nova receberia, o motivo
// do que fica de fora) e a cadeia real (a paleta, as acções com dono, gravar pelo IPC falso).
import { afterEach, expect, test } from "vitest";
import { lines, parseState, visibleSteps } from "../src/features/worktrees/domain/setup";
import { makeWorktreeSetup } from "../src/features/worktrees/application/setup-service";
import { renderSetup } from "../src/features/worktrees/ui/view";
import { translator } from "../src/app/i18n";
import { WORKTREES_MESSAGES } from "../src/features/worktrees/ui/messages";
import { bootApp } from "./harness";

const t = translator(WORKTREES_MESSAGES);
const STATE = {
  repo: "abc123",
  top: "/w/app",
  setup: { link: ["node_modules"], copy: [".env", "README.md"] },
  steps: [{ kind: "link", path: "node_modules" }, { kind: "exclude", path: "node_modules" }, { kind: "copy", path: ".env" }],
  skipped: [{ kind: "copy", path: "README.md", reason: "not_ignored" }],
};

test("what the backend says, and the editor's text as paths", () => {
  const s = parseState(STATE)!;
  expect(s.setup.copy).toEqual([".env", "README.md"]);
  expect(visibleSteps(s).map((x) => `${x.kind} ${x.path}`)).toEqual(["link node_modules", "copy .env"]);
  expect(parseState({ repo: 1 })).toBeNull();
  expect(parseState(null)).toBeNull();
  expect(lines(" node_modules \n\n# a comment\r\n.venv\n")).toEqual(["node_modules", ".venv"]);
});

test("load and save go to the open repository; a refusal from Rust comes back as it is", async () => {
  const calls: unknown[][] = [];
  let refuse = false;
  const svc = makeWorktreeSetup({
    backend: {
      available: () => true,
      get: async (root) => (calls.push(["get", root]), STATE),
      save: async (root, link, copy) => {
        calls.push(["save", root, link, copy]);
        if (refuse) throw "link: ../x: `..` leaves the repository";
        return { ...STATE, setup: { link, copy } };
      },
    },
    workspace: { root: () => "/w/app" },
  });
  expect(await svc.load()).toMatchObject({ ok: true, state: { top: "/w/app" } });
  const r = await svc.save("node_modules\n", ".env\n# no\n");
  expect(r).toMatchObject({ ok: true, state: { setup: { link: ["node_modules"], copy: [".env"] } } });
  expect(calls[1]).toEqual(["save", "/w/app", ["node_modules"], [".env"]]);
  refuse = true;
  expect(await svc.save("../x", "")).toEqual({ ok: false, error: "link: ../x: `..` leaves the repository" });
  const none = makeWorktreeSetup({ backend: { available: () => false, get: async () => STATE, save: async () => STATE }, workspace: { root: () => "/w" } });
  expect(none.available()).toBe(false);
  expect(await none.load()).toMatchObject({ ok: false });
});

test("the editor shows both lists, what a new worktree would get and why something is left out", () => {
  document.body.innerHTML = `<div id="host">${renderSetup(parseState(STATE)!, t)}</div>`;
  expect((document.getElementById("wt-link") as HTMLTextAreaElement).value).toBe("node_modules");
  expect((document.getElementById("wt-copy") as HTMLTextAreaElement).value).toBe(".env\nREADME.md");
  const now = [...document.querySelectorAll(".wt-now li")].map((l) => l.textContent);
  expect(now).toEqual(["node_modules — link", ".env — copy", "README.md — not done: git does not ignore it (it comes with the checkout)"]);
  expect(document.querySelector("[data-action='worktrees:save']")).not.toBeNull();
  document.body.innerHTML = renderSetup({ ...parseState(STATE)!, steps: [], skipped: [] }, t, "bad");
  expect(document.querySelector(".wt-now")?.textContent).toBe(t("nothing"));
  expect(document.getElementById("wt-err")?.textContent).toBe("bad");
});

let W: (Window & { __TAURI__?: unknown; DXR?: unknown }) | null = null;
afterEach(() => {
  if (W) {
    delete W.__TAURI__;
    delete W.DXR;
  }
  W = null;
});

test("in the app chain: the palette command, the modal and saving through the IPC", async () => {
  W = (await bootApp()) as unknown as Window & { __TAURI__?: unknown; DXR?: unknown };
  const M = await import("../src/features/worktrees/index");
  const { hasAction } = await import("../src/app/actions");
  expect(hasAction("worktrees:save") && hasAction("worktrees:close")).toBe(true);
  const labels = ((W as unknown as { CMD: [string][] }).CMD ?? []).map((c) => c[0]);
  expect(labels).toContain("Worktrees: Configure Setup…");
  expect(await M.openSetup()).toBe(false); // no browser: sem backend nem pasta
  const calls: [string, Record<string, unknown>][] = [];
  W.__TAURI__ = {
    core: {
      invoke: async (cmd: string, args: Record<string, unknown>) => {
        calls.push([cmd, args]);
        return cmd === "worktree_setup_save" ? { ...STATE, setup: { link: args.link, copy: args.copy }, skipped: [] } : STATE;
      },
    },
  };
  W.DXR = { root: "/w/app" };
  expect(await M.openSetup()).toBe(true);
  const modal = document.getElementById("wt-setup")!;
  expect(modal.classList.contains("show")).toBe(true);
  (document.getElementById("wt-copy") as HTMLTextAreaElement).value = ".env\n";
  (modal.querySelector("[data-action='worktrees:save']") as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 0));
  expect(calls.map((c) => c[0])).toEqual(["worktree_setup_get", "worktree_setup_save"]);
  expect(calls[1][1]).toEqual({ root: "/w/app", link: ["node_modules"], copy: [".env"] });
  expect(document.querySelectorAll(".wt-now .wt-skip").length).toBe(0);
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(modal.classList.contains("show")).toBe(false);
});
