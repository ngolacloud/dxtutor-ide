// Bug 8 of docs/v2/RF-DELONIX-PLANO.md §2 (RF-S03): typing in the editor repainted it with the base
// painter (`paintEd`), which leaves out what `paintEdFull` adds on top — breakpoints, the line the
// debugger stopped on, the inline values and the inline diagnostics — so they vanished at every key
// until something else repainted. In the real editor of the harness.
import { beforeEach, expect, it } from "vitest";
import { bootApp, tabs, store } from "./harness";

let w: any; // eslint-disable-line @typescript-eslint/no-explicit-any — the harness window
let ED: NonNullable<typeof import("../src/app/services").services.editor>; // o editor da cadeia do bootApp (U7p14)
let DM: typeof import("../src/features/debug");

beforeEach(async () => {
  w = await bootApp();
  ED = (await import("../src/app/services")).services.editor!;
  DM = await import("../src/features/debug");
  store().LS.set("bps6", []); // the breakpoints are kept in LS, which outlives a test in this jsdom
});

it("a breakpoint stays in the margin while the human types", () => {
  const p = store().workspaceStore.root + "crates/lexer/src/lib.rs";
  tabs().openPath(p);
  DM.toggleBp(p, 2);
  ED.paintEd(p); // the published painter (the full one)
  const gut = (): Element[] => [...document.getElementById("ed-gut")!.children];
  expect(gut()[1].classList.contains("bp")).toBe(true);
  const ta = document.getElementById("ed-ta") as HTMLTextAreaElement;
  ta.value = ta.value + "\n// typed";
  ta.dispatchEvent(new Event("input"));
  expect(gut()[1].classList.contains("bp")).toBe(true);
  expect(gut().filter((g) => g.classList.contains("bp"))).toHaveLength(1);
});
