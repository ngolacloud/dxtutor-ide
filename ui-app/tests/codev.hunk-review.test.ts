import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeHunkReview } from "../src/features/codev/application/hunk-review";
import type { AgentEvent } from "../src/features/codev/domain/agent-events";
import { bootApp, tabs, store } from "./harness";

/* Live hunks (docs/v2/RF-CODEV-STREAM.md §8). First the use case with fakes: typing pace,
   following the hunk, decisions sent after the autosave, reload after apply, the chat bar
   settled. Then the real editor: the textarea shows the proposal, an edit outside the hunk
   reaches the real file, an edit on it is refused, Accept/Reject live on the hunk's bar. */

const start = (hunk: string, path: string, line: number, old: string): AgentEvent => ({
  kind: "hunk_start",
  hunk,
  call: hunk.split(":")[0],
  path,
  op: "replace",
  range: { start: line, end: line },
  base: "ab",
  old,
});

function fakes() {
  const log: string[] = [];
  let tick: (() => void) | null = null;
  let current: string | null = null;
  const real: Record<string, string> = { "src/a.rs": "one\ntwo\nthree\n" };
  const deps = {
    review: vi.fn(async (_s: string, call: string, d: unknown) => void log.push(`review ${call} ${JSON.stringify(d)}`)),
    flush: vi.fn(async () => void log.push("flush")),
    reloadFromDisk: vi.fn(async () => void log.push("reload")),
    editor: {
      repaint: (p: string) => log.push(`repaint ${p}`),
      open: (p: string) => {
        current = p;
        log.push(`open ${p}`);
      },
      current: () => current,
      reveal: (l: number) => log.push(`reveal ${l}`),
      openNew: (p: string) => {
        current = p;
        log.push(`openNew ${p}`);
      },
    },
    every: (_ms: number, f: () => void) => {
      tick = f;
      return () => (tick = null);
    },
    pace: () => 40,
    notify: (m: string) => log.push(`notify ${m}`),
    cancel: vi.fn(),
  };
  const r = makeHunkReview(deps);
  r.readFrom((p) => real[p] ?? null);
  return { r, deps, log, tickNow: () => tick?.(), ticking: () => tick !== null };
}

describe("the live-hunk use case", () => {
  it("opens the hunk's file, types at the pace and stops ticking when done", () => {
    const { r, log, tickNow, ticking } = fakes();
    r.sink.event("s", start("c:1", "src/a.rs", 2, "two\n"));
    expect(log).toContain("open src/a.rs");
    r.sink.event("s", { kind: "hunk_chunk", hunk: "c:1", text: "TWO, now longer" });
    expect(ticking()).toBe(true);
    tickNow(); // 40 chars/s × 50 ms = 2 chars
    expect(r.state().hunks[0].shown).toBe(2);
    expect(log.some((l) => l.startsWith("reveal"))).toBe(true);
    r.faster();
    r.sink.event("s", { kind: "hunk_end", hunk: "c:1", text: "TWO, now longer\n", lines: { added: 1, removed: 1 } });
    r.faster();
    expect(ticking()).toBe(false);
  });

  it("stops following when the human scrolls away, and comes back on request", () => {
    const { r, log } = fakes();
    r.sink.event("s", start("c:1", "src/a.rs", 2, "two\n"));
    r.sink.event("s", { kind: "hunk_chunk", hunk: "c:1", text: "x" });
    r.stopFollowing();
    expect(r.following()).toBe(false);
    log.length = 0;
    r.backToCodev();
    expect(r.following()).toBe(true);
    expect(log.some((l) => l.startsWith("reveal"))).toBe(true);
  });

  it("goes to the next block when Co-Dev starts writing it, even if the human had scrolled away from the one before", () => {
    const { r, log, tickNow } = fakes();
    r.sink.event("s", start("c:1", "src/a.rs", 1, "one\n"));
    r.sink.event("s", { kind: "hunk_end", hunk: "c:1", text: "1\n", lines: { added: 1, removed: 1 } });
    r.stopFollowing();
    r.sink.event("s", start("c:2", "src/a.rs", 3, "three\n"));
    // it waits for its turn: the first is still being typed
    expect(r.following()).toBe(false);
    log.length = 0;
    tickNow();
    expect(r.following()).toBe(true);
    // one\n(old) 1(new) two three(old) → the empty line being written
    expect(log).toContain("reveal 4");
  });

  it("«Next block» points at the block, which may already be on screen; a worktree's goes to its own tab", () => {
    const { r, deps, log } = fakes();
    const editor = deps.editor as typeof deps.editor & { mark?: (h: string) => void; elsewhere?: (s: string, h: Array<{ id: string }>) => boolean };
    editor.mark = (h) => log.push(`mark ${h}`);
    editor.elsewhere = (s, h) => log.push(`elsewhere ${s} ${h.map((x) => x.id)}`) > 0;
    r.sink.event("s", start("c:1", "src/a.rs", 1, "one\n"));
    r.sink.event("s", start("c:2", "src/a.rs", 3, "three\n"));
    r.sink.event("s", { kind: "hunk_review", call: "c", hunks: ["c:1", "c:2"], reason: "Assistido" });
    r.decide("c:1", true);
    log.length = 0;
    expect(r.next("c:1")).toBe(true);
    expect(log).toContain("mark c:2");
    r.setHidden(() => true);
    log.length = 0;
    expect(r.next("c:1")).toBe(true);
    expect(log).toEqual(["elsewhere s c:2"]);
  });

  it("sends the review once every hunk has a choice, after saving the editor", async () => {
    const { r, deps, log } = fakes();
    r.sink.event("s", start("c:1", "src/a.rs", 1, "one\n"));
    r.sink.event("s", start("c:2", "src/a.rs", 3, "three\n"));
    r.sink.event("s", { kind: "hunk_review", call: "c", hunks: ["c:1", "c:2"], reason: "Assistido" });
    r.decide("c:1", true);
    expect(deps.review).not.toHaveBeenCalled();
    r.decide("c:2", false);
    await vi.waitFor(() => expect(deps.review).toHaveBeenCalledOnce());
    expect(log.indexOf("flush")).toBeLessThan(log.findIndex((l) => l.startsWith("review")));
    expect(deps.review.mock.calls[0][2]).toEqual([
      { hunk: "c:1", accept: true },
      { hunk: "c:2", accept: false, reason: "rejeitado no editor" },
    ]);
  });

  it("a choice that leaves blocks of the change undecided takes the human to the next one, in its file (2026-12-22)", () => {
    // a change with blocks in two files: accepting the first sent nothing and the other block was out of sight —
    // the Accept looked like it did nothing
    const { r, deps, log } = fakes();
    r.sink.event("s", start("c:1", "src/a.rs", 1, "one\n"));
    r.sink.event("s", start("c:2", "src/b.rs", 1, ""));
    r.sink.event("s", { kind: "hunk_review", call: "c", hunks: ["c:1", "c:2"], reason: "Assistido" });
    r.readFrom((p) => ({ "src/a.rs": "one\ntwo\nthree\n", "src/b.rs": "x\n" })[p] ?? null);
    deps.editor.open("src/a.rs"); // the human is looking at the first block
    log.length = 0;
    r.decide("c:1", true);
    expect(deps.review).not.toHaveBeenCalled();
    expect(log).toContain("open src/b.rs");
    expect(log.some((l) => l.startsWith("reveal "))).toBe(true);
    // «Next block» does the same; once all are decided there is nothing to go to
    log.length = 0;
    r.next("c:1");
    expect(log.filter((l) => l.startsWith("open")).length).toBe(0); // already there
    expect(log.some((l) => l.startsWith("reveal "))).toBe(true);
    r.decide("c:2", true);
    log.length = 0;
    r.next("c:1");
    expect(log).toEqual([]);
  });

  it("«Next block» with no block left that the editor can draw says so, and the rest is decided at once (2026-12-22)", async () => {
    // the owner's report: the bar said «2 more blocks to decide» and «Next block» did nothing — those blocks' old
    // lines were no longer in the file, so they had no place in the editor and the change could never be sent
    const { r, deps, log } = fakes();
    r.sink.event("s", start("c:1", "src/a.rs", 1, "one\n"));
    r.sink.event("s", start("c:2", "src/a.rs", 2, "gone\n"));
    r.sink.event("s", start("c:3", "src/a.rs", 3, "also gone\n"));
    r.sink.event("s", { kind: "hunk_review", call: "c", hunks: ["c:1", "c:2", "c:3"], reason: "Assistido" });
    r.decide("c:1", true);
    log.length = 0;
    expect(r.next("c:1")).toBe(false);
    expect(log.filter((l) => l.startsWith("reveal") || l.startsWith("open"))).toEqual([]);
    expect(deps.review).not.toHaveBeenCalled();
    r.decideRest("c:1", false);
    await vi.waitFor(() => expect(deps.review).toHaveBeenCalled());
    // the one already decided keeps its choice; only the rest is rejected
    expect((deps.review.mock.calls[0][2] as Array<{ hunk: string; accept: boolean }>).map((d) => [d.hunk, d.accept])).toEqual([["c:1", true], ["c:2", false], ["c:3", false]]);
  });

  it("reloads the file after a hunk is applied and settles the chat bar", async () => {
    const { r, deps } = fakes();
    const labels: string[] = [];
    r.sink.event("s", start("c:1", "src/a.rs", 1, "one\n"));
    r.sink.event("s", { kind: "hunk_review", call: "c", hunks: ["c:1"], reason: "Manual" });
    r.sink.onSettled("c", (l) => labels.push(l));
    r.sink.decideAll("c", true);
    r.sink.event("s", { kind: "hunk_applied", hunk: "c:1", provisional: false, fingerprint: "f" });
    await vi.waitFor(() => expect(deps.reloadFromDisk).toHaveBeenCalled());
    expect(labels).toEqual(["✓ 1 alteração(ões) aplicada(s)"]);
  });

  it("W3: a new file is followed live in its own tab, as it is typed, and never opened as a file before it exists", () => {
    const { r, log, tickNow } = fakes();
    r.sink.event("s", { kind: "hunk_start", hunk: "w:1", call: "w", path: "src/new.rs", op: "create", range: { start: 1, end: 0 }, base: null, old: "" });
    expect(log).toContain("openNew src/new.rs");
    expect(log.some((l) => l.startsWith("open "))).toBe(false);
    r.sink.event("s", { kind: "hunk_chunk", hunk: "w:1", text: "fn x() {}\nfn y() {}\n" });
    tickNow();
    tickNow();
    // what the tab shows: only what was typed so far, on the line being written
    const v = r.view("src/new.rs", "")!;
    expect(v.text.startsWith("fn x")).toBe(true);
    expect(v.text.length).toBeLessThan("fn x() {}\nfn y() {}\n".length);
    expect(v.lines.some((l) => l.kind === "new" && l.writing)).toBe(true);
    expect(log).toContain("repaint src/new.rs");
    // the tab is not opened again on every tick: it is the one on screen
    expect(log.filter((l) => l === "openNew src/new.rs")).toHaveLength(1);
    r.sink.event("s", { kind: "hunk_end", hunk: "w:1", text: "fn x() {}\n", lines: { added: 1, removed: 0 } });
    r.sink.open("src/new.rs");
    expect(log.filter((l) => l.startsWith("open "))).toEqual([]);
  });

  it("W3: once a new file is applied and reloaded, its tab is redrawn (it becomes the file)", async () => {
    const { r, log, deps } = fakes();
    r.sink.event("s", { kind: "hunk_start", hunk: "w:1", call: "w", path: "src/new.rs", op: "create", range: { start: 1, end: 0 }, base: null, old: "" });
    r.sink.event("s", { kind: "hunk_end", hunk: "w:1", text: "fn x() {}\n", lines: { added: 1, removed: 0 } });
    r.sink.event("s", { kind: "hunk_applied", hunk: "w:1", provisional: false, fingerprint: "f" });
    await vi.waitFor(() => expect(deps.reloadFromDisk).toHaveBeenCalled());
    await vi.waitFor(() => expect(log.lastIndexOf("repaint src/new.rs")).toBeGreaterThan(log.indexOf("reload")));
    expect(r.view("src/new.rs", "")).toBeNull();
  });

  it("Esc-stop goes to the turn's cancel", () => {
    const { r, deps } = fakes();
    r.stop();
    expect(deps.cancel).toHaveBeenCalled();
  });
});

describe("the real editor draws the proposal", () => {
  let w: Window & Record<string, any>;
  beforeEach(async () => {
    vi.useFakeTimers();
    w = (await bootApp()) as Window & Record<string, any>;
  });
  afterEach(() => vi.useRealTimers());

  it("shows the hunk in the textarea, maps edits outside it and refuses edits on it", async () => {
    const key = Object.keys(store().workspaceStore.files).find((k: string) => k.endsWith("/lib.rs"))!;
    const rel = key.slice(store().workspaceStore.root.length);
    tabs().openPath(key);
    const original: string = store().workspaceStore.files[key].content;
    const lines = original.split("\n");
    const target = lines.findIndex((l) => l.trim().length > 0);
    const { hunkReview } = await import("../src/features/codev/index");
    hunkReview.sink.event("s", start("c:1", rel, target + 1, lines[target] + "\n"));
    hunkReview.sink.event("s", { kind: "hunk_chunk", hunk: "c:1", text: "// proposed by Co-Dev\n" });
    hunkReview.faster();
    hunkReview.sink.event("s", { kind: "hunk_review", call: "c", hunks: ["c:1"], reason: "Manual" });

    const ta = document.getElementById("ed-ta") as HTMLTextAreaElement;
    expect(ta.value).toContain("// proposed by Co-Dev");
    expect(store().workspaceStore.files[key].content).toBe(original); // I1: the file is untouched
    expect(document.querySelectorAll("#ed-hl .l.hk-new").length).toBe(1);
    expect(document.querySelectorAll("#ed-hl .l.hk-old").length).toBe(1);
    const bar = document.querySelector(".hk-bar")!;
    expect(bar.querySelector('[data-action="hunk-accept"]')).not.toBeNull();

    // an edit on the last line (outside the hunk) reaches the real file
    ta.value = ta.value + "// human";
    ta.dispatchEvent(new window.Event("input"));
    expect(store().workspaceStore.files[key].content).toBe(original + "// human");

    // an edit on the proposed line is refused and the view is restored
    const before = ta.value;
    ta.value = ta.value.replace("// proposed by Co-Dev", "// changed");
    ta.dispatchEvent(new window.Event("input"));
    expect(ta.value).toBe(before);
    expect(store().workspaceStore.files[key].content).toBe(original + "// human");

    // choosing on the bar records the decision
    // (the bar is redrawn on every paint: query it again)
    (document.querySelector('.hk-bar [data-action="hunk-reject"]') as HTMLElement).dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(hunkReview.state().hunks[0].choice).toBe("reject");

    // once settled, the editor shows the plain file again
    hunkReview.sink.event("s", { kind: "hunk_rejected", hunk: "c:1", by: "human", reason: "no" });
    expect(document.querySelectorAll("#ed-hl .l.hk-new").length).toBe(0);
    expect((document.getElementById("ed-ta") as HTMLTextAreaElement).value).toBe(original + "// human");
  });

  it("a change with several blocks: the bar offers all at once, then says how many are left and goes to the next", async () => {
    const key = Object.keys(store().workspaceStore.files).find((k: string) => k.endsWith("/lib.rs"))!;
    const rel = key.slice(store().workspaceStore.root.length);
    tabs().openPath(key);
    const lines = (store().workspaceStore.files[key].content as string).split("\n");
    const full = lines.map((l, i) => [l, i] as const).filter(([l]) => l.trim().length > 0).map(([, i]) => i);
    const [a, b] = [full[0], full[full.length - 1]];
    const { hunkReview } = await import("../src/features/codev/index");
    for (const [id, line] of [["m:1", a], ["m:2", b]] as const) {
      hunkReview.sink.event("s", start(id, rel, line + 1, lines[line] + "\n"));
      hunkReview.sink.event("s", { kind: "hunk_chunk", hunk: id, text: "// new " + id + "\n" });
    }
    hunkReview.faster();
    hunkReview.sink.event("s", { kind: "hunk_review", call: "m", hunks: ["m:1", "m:2"], reason: "Assistido" });
    const click = (sel: string): void =>
      (document.querySelector(sel) as HTMLElement).dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

    const all = document.querySelectorAll('.hk-bar [data-action="hunk-accept-all"]');
    expect(all.length).toBe(2);
    expect(all[0].textContent).toMatch(/\(2\)/);
    expect((all[0] as HTMLElement).dataset.on).toBe("m");

    click('.hk-bar [data-action="hunk-accept"][data-on="m:1"]');
    expect(hunkReview.state().hunks.find((h) => h.id === "m:1")!.choice).toBe("accept");
    // the decided block says one is left and offers to go there; the other has no «all» any more (one left)
    expect(document.querySelector('.hk-bar [data-action="hunk-next"]')).not.toBeNull();
    // and the rest can be decided from here even if it cannot be shown
    expect(document.querySelector('.hk-bar [data-action="hunk-reject-rest"][data-on="m:1"]')).not.toBeNull();
    expect(document.querySelectorAll('.hk-bar [data-action="hunk-accept-all"]').length).toBe(0);

    click('.hk-bar [data-action="hunk-reject"][data-on="m:2"]');
    expect(hunkReview.state().hunks.find((h) => h.id === "m:2")!.choice).toBe("reject");
    expect(document.querySelector('.hk-bar [data-action="hunk-next"]')).toBeNull();
  });

  it("a refresh with the file on screen keeps the editor, the proposed lines and the caret (2026-12-26)", async () => {
    const key = Object.keys(store().workspaceStore.files).find((k: string) => k.endsWith("/lib.rs"))!;
    const rel = key.slice(store().workspaceStore.root.length);
    tabs().openPath(key);
    const f = store().workspaceStore.files[key];
    const lines = (f.content as string).split("\n");
    const target = lines.findIndex((l) => l.trim().length > 0);
    const { hunkReview } = await import("../src/features/codev/index");
    const { refresh } = await import("../src/features/workspace");
    hunkReview.sink.event("s", start("k:1", rel, target + 1, lines[target] + "\n"));
    hunkReview.sink.event("s", { kind: "hunk_chunk", hunk: "k:1", text: "// proposed here\n" });
    hunkReview.faster();
    const ta = document.getElementById("ed-ta") as HTMLTextAreaElement;
    const at = ta.value.length - 1;
    ta.setSelectionRange(at, at);
    const before = ta.value;
    // the file as read back from disk: a line more at the end
    store().workspaceStore.files[key] = { ...f, content: f.content + "// from disk\n" };
    refresh(false, true);
    expect(document.getElementById("ed-ta")).toBe(ta);
    expect(ta.value).toBe(before + "// from disk\n");
    expect(ta.selectionStart).toBe(at);
    // what is typed next goes to the file read back, not to the one the editor was opened with
    ta.value += "// typed after";
    ta.dispatchEvent(new window.Event("input"));
    expect(store().workspaceStore.files[key].content).toBe(f.content + "// from disk\n// typed after");
    hunkReview.sink.event("s", { kind: "hunk_rejected", hunk: "k:1", by: "human", reason: "x" });
  });

  it("«Accept all» on the bar decides every block of the change", async () => {
    const key = Object.keys(store().workspaceStore.files).find((k: string) => k.endsWith("/lib.rs"))!;
    const rel = key.slice(store().workspaceStore.root.length);
    tabs().openPath(key);
    const lines = (store().workspaceStore.files[key].content as string).split("\n");
    const full = lines.map((l, i) => [l, i] as const).filter(([l]) => l.trim().length > 0).map(([, i]) => i);
    const { hunkReview } = await import("../src/features/codev/index");
    for (const [id, line] of [["n:1", full[0]], ["n:2", full[full.length - 1]]] as const) {
      hunkReview.sink.event("s", start(id, rel, line + 1, lines[line] + "\n"));
      hunkReview.sink.event("s", { kind: "hunk_chunk", hunk: id, text: "// new " + id + "\n" });
    }
    hunkReview.faster();
    hunkReview.sink.event("s", { kind: "hunk_review", call: "n", hunks: ["n:1", "n:2"], reason: "Assistido" });
    (document.querySelector('.hk-bar [data-action="hunk-accept-all"]') as HTMLElement).dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(hunkReview.state().hunks.filter((h) => h.call === "n").map((h) => h.choice)).toEqual(["accept", "accept"]);
  });

  it("W3: each block of a review says why, in the model's own words (never translated)", async () => {
    const key = Object.keys(store().workspaceStore.files).find((k: string) => k.endsWith("/lib.rs"))!;
    const rel = key.slice(store().workspaceStore.root.length);
    tabs().openPath(key);
    const lines = (store().workspaceStore.files[key].content as string).split("\n");
    const target = lines.findIndex((l) => l.trim().length > 0);
    const { hunkReview } = await import("../src/features/codev/index");
    hunkReview.sink.event("s", start("y:1", rel, target + 1, lines[target] + "\n"));
    hunkReview.sink.event("s", { kind: "hunk_chunk", hunk: "y:1", text: "// guarded\n" });
    hunkReview.faster();
    const why = "The cache evicts the newest entry: pop_front keeps the oldest out.";
    hunkReview.sink.event("s", { kind: "hunk_review", call: "y", hunks: ["y:1"], reason: "Manual", why });
    const tag = document.querySelector(".hk-bar .hk-why") as HTMLElement;
    expect(tag.textContent).toBe(why);
    expect(tag.title).toBe(why);
    expect(tag.classList.contains("notr")).toBe(true);
    hunkReview.sink.event("s", { kind: "hunk_rejected", hunk: "y:1", by: "human", reason: "no" });
  });

  it("W3: a worktree session's blocks are decided block by block in their own tab, over the worktree's file", async () => {
    const { hunkReview, openWtReview } = await import("../src/features/codev/index");
    const ref = { key: "DX-2", branch: "feature/dx-2-pay", path: "/wt/DX-2", dir: "/wt/DX-2" };
    const ev = (e: AgentEvent) => hunkReview.sink.event("wt-1", e);
    ev(start("k:1", "src/pay.rs", 2, "b\n"));
    ev({ kind: "hunk_chunk", hunk: "k:1", text: "B\n" });
    ev({ kind: "hunk_end", hunk: "k:1", text: "B\n", lines: { added: 1, removed: 1 } });
    ev({ kind: "hunk_start", hunk: "k:2", call: "k", path: "src/pay.rs", op: "replace", range: { start: 3, end: 3 }, base: "ab", old: "c\n" });
    ev({ kind: "hunk_end", hunk: "k:2", text: "C\n", lines: { added: 1, removed: 1 } });
    ev({ kind: "hunk_review", call: "k", hunks: ["k:1", "k:2"], reason: "Manual", why: "Upper case for the ledger." });
    openWtReview("wt-1", ref, "src/pay.rs", { abs: "/wt/DX-2/src/pay.rs", now: "a\nb\nc\n" });
    const prop = document.querySelector(".cdv-prop")!;
    expect(prop).not.toBeNull();
    expect([...prop.querySelectorAll(".ed-hl .l.hk-old")].map((n) => n.textContent)).toEqual(["b", "c"]);
    expect([...prop.querySelectorAll(".ed-hl .l.hk-new")].map((n) => n.textContent)).toEqual(["B", "C"]);
    expect(prop.querySelectorAll(".hk-bar [data-action='hunk-accept']")).toHaveLength(2);
    expect(prop.querySelector(".hk-bar .hk-why")!.textContent).toBe("Upper case for the ledger.");
    // the project's own file is never touched by another tree's blocks
    expect(Object.keys(store().workspaceStore.files).some((k: string) => k.endsWith("/src/pay.rs"))).toBe(false);

    (prop.querySelector(".hk-bar [data-action='hunk-accept']") as HTMLElement).dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(hunkReview.overlayOf("wt-1").hunks.find((h) => h.id === "k:1")!.choice).toBe("accept");
    vi.advanceTimersByTime(60);
    expect(document.querySelector(".cdv-prop .hk-bar .hk-state")!.textContent).toContain("accepted");
    ev({ kind: "hunk_rejected", hunk: "k:1", by: "human", reason: "x" });
    ev({ kind: "hunk_rejected", hunk: "k:2", by: "human", reason: "x" });
    vi.advanceTimersByTime(60);
    expect(document.querySelector(".cdv-prop")).toBeNull();
    expect(document.querySelector(".cdv-prop-gone")).not.toBeNull();
  });

  it("W3: a new file grows live in its own tab, with the bars, and becomes the file once accepted", async () => {
    const { hunkReview } = await import("../src/features/codev/index");
    const rel = "src/fresh.rs";
    const key = store().workspaceStore.root + rel;
    expect(store().workspaceStore.files[key]).toBeUndefined();
    hunkReview.sink.event("s", { kind: "hunk_start", hunk: "n:1", call: "n", path: rel, op: "create", range: { start: 1, end: 0 }, base: null, old: "" });
    hunkReview.sink.event("s", { kind: "hunk_chunk", hunk: "n:1", text: "fn fresh() {}\n// second line\n" });
    vi.advanceTimersByTime(200); // a few ticks of typing
    const tab = document.querySelector(".cdv-prop");
    expect(tab).not.toBeNull();
    expect(store().workspaceStore.files[key]).toBeUndefined(); // I1: nothing on disk, nothing in the editor's files
    const typed = [...document.querySelectorAll(".cdv-prop .ed-hl .l.hk-new")].map((n) => n.textContent).join("\n");
    expect(typed.length).toBeGreaterThan(0);
    expect("fn fresh() {}\n// second line".startsWith(typed.replace(/ $/, ""))).toBe(true);
    expect(document.querySelector(".cdv-prop .ed-hl .l.hk-writing")).not.toBeNull();
    expect(document.querySelector(".cdv-prop .hk-bar [data-action='hunk-pause']")).not.toBeNull();

    hunkReview.faster();
    hunkReview.sink.event("s", { kind: "hunk_end", hunk: "n:1", text: "fn fresh() {}\n// second line\n", lines: { added: 2, removed: 0 } });
    hunkReview.sink.event("s", { kind: "hunk_review", call: "n", hunks: ["n:1"], reason: "Manual" });
    expect(document.querySelectorAll(".cdv-prop .ed-hl .l.hk-new")).toHaveLength(2);
    expect(document.querySelector(".cdv-prop .hk-bar [data-action='hunk-accept']")).not.toBeNull();

    // accepted: the backend wrote it, the reload brought it into the editor — the tab becomes the file's
    store().workspaceStore.files[key] = { content: "fn fresh() {}\n// second line\n", orig: null };
    hunkReview.sink.event("s", { kind: "hunk_applied", hunk: "n:1", provisional: false, fingerprint: "f" });
    await vi.waitFor(() => expect(document.querySelector(".cdv-prop")).toBeNull());
    expect((document.getElementById("ed-ta") as HTMLTextAreaElement).dataset.path).toBe(key);
  });
});
