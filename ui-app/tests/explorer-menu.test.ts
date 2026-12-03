// The explorer's right-click on a folder: the project's development flow on a project folder (backlog from the code,
// Project board, a Co-Dev conversation, tests/lint, RUN, a terminal), the file actions on any folder.
import { beforeEach, expect, test, vi } from "vitest";
import "../src/app/actions";
import {
  absolute,
  backlogRequest,
  folderMenu,
  prefixOf,
  relOf,
  type Item,
} from "../src/features/explorer-menu/domain/menu";
import { makeFolderMenu } from "../src/features/explorer-menu/application/folder-menu";
import type { MenuPorts } from "../src/features/explorer-menu/application/ports";
import { bindMenuHooks } from "../src/features/explorer-menu/ui/hooks";
import { translator } from "../src/app/i18n";
import { EXPLORER_MENU_MESSAGES } from "../src/features/explorer-menu/ui/messages";

const PROJECTS = [
  { name: "shop", path: ".", test: null, lint: null },
  { name: "web", path: "apps/web", test: "pnpm test", lint: "pnpm run lint" },
  { name: "orders", path: "services/orders", test: "cargo test", lint: null },
];
const ids = (items: Item[]): string[] => items.map((i) => (i === "sep" ? "—" : i.id));

test("a folder's path in the workspace, from the tree row's key", () => {
  expect(relOf("shop", "shop/")).toBe(".");
  expect(relOf("shop/apps/web", "shop/")).toBe("apps/web");
  expect(relOf("shop/apps/web/", "shop")).toBe("apps/web");
  expect(relOf("other/x", "shop/")).toBeNull();
  expect(absolute("/w/shop/", "apps/web")).toBe("/w/shop/apps/web");
  expect(absolute("/w/shop", ".")).toBe("/w/shop");
  expect(prefixOf(".")).toBe("");
  expect(prefixOf("apps/web")).toBe("apps/web/");
});

test("a project folder carries its development flow; another folder only the file actions", () => {
  const base = { several: true, current: false, desktop: true, runner: true };
  expect(ids(folderMenu({ ...base, rel: "apps/web", project: PROJECTS[1] }))).toEqual([
    "backlog",
    "board",
    "codev",
    "select",
    "—",
    "test",
    "lint",
    "—",
    "newFile",
    "newFolder",
    "terminal",
    "—",
    "copyPath",
    "copyRel",
  ]);
  expect(
    folderMenu({ ...base, rel: "apps/web", project: PROJECTS[1] }).find(
      (i) => i !== "sep" && i.id === "test",
    ),
  ).toEqual({ id: "test", detail: "pnpm test" });
  // the root project: no tests declared, the RUN; already current → no «work in this project»
  expect(ids(folderMenu({ ...base, current: true, rel: ".", project: PROJECTS[0] }))).toEqual([
    "backlog",
    "board",
    "codev",
    "—",
    "run",
    "—",
    "newFile",
    "newFolder",
    "terminal",
    "—",
    "copyPath",
    "copyRel",
  ]);
  expect(ids(folderMenu({ ...base, rel: "apps/web/src", project: null }))).toEqual([
    "newFile",
    "newFolder",
    "terminal",
    "—",
    "copyPath",
    "copyRel",
  ]);
  // the browser: no project flow, no terminal
  expect(ids(folderMenu({ ...base, desktop: false, rel: "apps/web", project: PROJECTS[1] }))).toEqual([
    "newFile",
    "newFolder",
    "—",
    "copyPath",
    "copyRel",
  ]);
});

test("the backlog is delegated to Co-Dev as /backlog over the whole project", () => {
  expect(backlogRequest(PROJECTS[1])).toMatch(
    /^\/backlog from the whole code of the project web \(folder apps\/web\/\): read all of it/,
  );
  expect(backlogRequest(PROJECTS[0])).toMatch(/^\/backlog from the whole code of this folder: /);
  expect(backlogRequest(PROJECTS[1])).toContain(
    "every feature it already implements and what is missing or broken",
  );
});

function fakes() {
  let current = ".";
  const calls: string[] = [];
  const ports: MenuPorts = {
    workspace: {
      root: () => "/w/shop",
      rootKey: () => "shop/",
      projects: () => PROJECTS,
      currentPath: () => current,
      select: (p) => {
        current = p;
        calls.push(`select ${p}`);
      },
    },
    codev: {
      send: (q) => calls.push(`send ${q.split(":")[0]}`),
      newConversation: () => calls.push(`conversation in ${current}`),
    },
    board: { open: () => calls.push(`board of ${current}`) },
    terminal: {
      open: (cwd) => calls.push(`terminal ${cwd}`),
      run: (cmd, cwd, label) => calls.push(`run ${cmd} in ${cwd} (${label})`),
    },
    runner: { available: () => true, run: () => calls.push("RUN") },
    files: { newFile: (p) => calls.push(`newFile ${p}`), newFolder: (p) => calls.push(`newFolder ${p}`) },
    copy: async (t) => void calls.push(`copy ${t}`),
    toast: (m) => calls.push(`toast ${m}`),
    desktop: () => true,
  };
  return { ports, calls, current: () => current };
}

test("each entry does its thing, in the project it was opened on", async () => {
  const f = fakes();
  const menu = makeFolderMenu(f.ports, (t) => `copied ${t}`);
  const web = menu.target("shop/apps/web")!;
  await menu.run(web, "backlog");
  expect(f.calls.splice(0)).toEqual([
    "select apps/web",
    "send /backlog from the whole code of the project web (folder apps/web/)",
  ]);
  await menu.run(web, "board");
  await menu.run(web, "codev");
  await menu.run(web, "test");
  await menu.run(web, "lint");
  await menu.run(web, "terminal");
  await menu.run(web, "newFile");
  await menu.run(web, "copyRel");
  await menu.run(web, "copyPath");
  expect(f.calls).toEqual([
    "select apps/web",
    "board of apps/web",
    "select apps/web",
    "conversation in apps/web",
    "run pnpm test in /w/shop/apps/web (Tests: web)",
    "run pnpm run lint in /w/shop/apps/web (Lint: web)",
    "terminal /w/shop/apps/web",
    "newFile apps/web/",
    "copy apps/web",
    "toast copied apps/web",
    "copy /w/shop/apps/web",
    "toast copied /w/shop/apps/web",
  ]);
  expect(menu.target("elsewhere/x")).toBeNull();
  expect(ids(menu.target("shop/apps/web/src")!.items)).not.toContain("backlog");
});

beforeEach(() => {
  document.body.innerHTML =
    '<div id="exp-sections"><div class="row" data-dpath="shop/apps/web"><span class="nm">web</span></div><div class="row" data-path="shop/README.md">README.md</div></div>';
});

test("the right-click on a project row opens the menu; a click on an entry runs it and closes it", async () => {
  const f = fakes();
  const menu = makeFolderMenu(f.ports, (t) => t);
  const off = bindMenuHooks(menu, translator(EXPLORER_MENU_MESSAGES));
  const row = document.querySelector<HTMLElement>(".row[data-dpath] .nm")!;
  const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 30, clientY: 40 });
  row.dispatchEvent(ev);
  expect(ev.defaultPrevented).toBe(true);
  const m = document.getElementById("exp-menu")!;
  expect(m.querySelector(".ov-title")!.textContent).toBe("Project web");
  expect([...m.querySelectorAll('[role="menuitem"]')].map((e) => e.textContent)).toContain(
    "Create backlog with Co-Dev…",
  );
  expect(m.querySelector('[data-on="test"] .key')!.textContent).toBe("pnpm test");
  expect(document.activeElement).toBe(m.querySelector('[data-on="backlog"]'));
  // ↓ then Enter runs the second entry
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await Promise.resolve();
  expect(f.calls).toEqual(["select apps/web", "board of apps/web"]);
  expect(document.getElementById("exp-menu")).toBeNull();
  // a click on an entry (the shared dispatcher)
  row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  (document.querySelector('#exp-menu [data-on="terminal"]') as HTMLElement).click();
  await Promise.resolve();
  expect(f.calls.at(-1)).toBe("terminal /w/shop/apps/web");
  expect(document.getElementById("exp-menu")).toBeNull();
  // Esc and a click elsewhere close it
  row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(document.getElementById("exp-menu")).toBeNull();
  row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  expect(document.getElementById("exp-menu")).toBeNull();
  off();
});

test("a file row keeps the default menu, and PairCode's right-click wins when it took the event", () => {
  const f = fakes();
  const off = bindMenuHooks(
    makeFolderMenu(f.ports, (t) => t),
    translator(EXPLORER_MENU_MESSAGES),
  );
  const file = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  document.querySelector(".row[data-path]")!.dispatchEvent(file);
  expect(file.defaultPrevented).toBe(false);
  const pair = vi.fn((e: Event) => e.preventDefault());
  const row = document.querySelector(".row[data-dpath]")!;
  row.addEventListener("contextmenu", pair);
  row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  expect(pair).toHaveBeenCalled();
  expect(document.getElementById("exp-menu")).toBeNull();
  off();
});
