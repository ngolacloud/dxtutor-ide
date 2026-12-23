// Every tab is drawn in the same `#ebody`, which never leaves the document: a view that kept it and painted later (a git
// read that arrived, the workspace that changed) wrote over the file the human had opened meanwhile. The tab said «file»
// with no editor under it, and the next paint of the editor threw (`#ed-hl` is null) — the self-test's `debug`,
// `debugR23` and `extensions` steps failed that way in a long run (2026-12-22).
import { beforeEach, expect, it } from "vitest";
import { bootApp, tabs, store } from "./harness";

let w: any; // eslint-disable-line @typescript-eslint/no-explicit-any — the harness window
let S: typeof import("../src/app/store");
let file = "";

beforeEach(async () => {
  w = await bootApp();
  S = await import("../src/app/store");
  file = store().workspaceStore.root + "crates/lexer/src/lib.rs";
});

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 20));
const editorOf = (): string | undefined => (document.getElementById("ed-ta") as HTMLTextAreaElement | null)?.dataset.path;

it("the commit graph does not paint over the file opened after it", async () => {
  tabs().openTab({ id: "graph", title: "Commit Graph", kind: "graph" });
  expect(document.querySelector("#ebody .gl-main")).not.toBeNull();
  tabs().openPath(file);
  S.bus.emit("workspace:changed", { fromEditor: false, force: false });
  await settle();
  expect(editorOf()).toBe(file);
});

it("the welcome page does not paint over the file, and still repaints while it is the tab", async () => {
  (await import("../src/features/welcome")).openWelcome();
  const page = document.querySelector("#ebody")!.firstElementChild;
  document.dispatchEvent(new CustomEvent("dx:workspace"));
  expect(document.querySelector("#ebody")!.firstElementChild).not.toBe(page);
  tabs().openPath(file);
  document.dispatchEvent(new CustomEvent("dx:workspace"));
  await settle();
  expect(editorOf()).toBe(file);
});

it("a tab with a path and no editor (a diff) can be asked to paint: nothing to do, no error", async () => {
  const ED = (await import("../src/app/services")).services.editor!;
  tabs().openTab({ id: "diff:x", title: "lib.rs", kind: "diff", path: file, a: "a", b: "b" });
  expect(document.getElementById("ed-hl")).toBeNull();
  expect(() => ED.paintEd(file)).not.toThrow();
});

it("tabHostLive: the shared body only for the tab on screen, any other host while it is in the document", async () => {
  const { tabHostLive } = await import("../src/app/tab-host");
  const body = document.getElementById("ebody")!, own = document.createElement("div");
  tabs().openPath(file);
  expect(tabHostLive(body, "file")).toBe(true);
  expect(tabHostLive(body, "graph")).toBe(false);
  expect(tabHostLive(body, "file", "another-tab")).toBe(false);
  expect(tabHostLive(null, "file")).toBe(false);
  expect(tabHostLive(own, "graph")).toBe(false);
  document.body.appendChild(own);
  expect(tabHostLive(own, "graph")).toBe(true);
  own.remove();
});
