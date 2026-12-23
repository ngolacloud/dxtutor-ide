/* Fase 3 do chat: o diff de um turno — o domínio (resumo, linhas do patch, formas), a linha no cartão e o painel
   ao lado do editor. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";
import { debugCall, debugResult, type DebugStep } from "../src/features/codev/domain/debug-steps";
import { parseTurnFile, patchRows, summarizeTurn, validTurnDiff, type TurnDiffInfo } from "../src/features/codev/domain/turn-diff";
import { parseAgentEvent } from "../src/features/codev/domain/agent-events";

const info: TurnDiffInfo = {
  checkpoint: 4,
  tree: "a".repeat(40),
  files: [
    { path: "src/cart.rs", status: "M", added: 3, removed: 1 },
    { path: "src/<new>.rs", status: "A", added: 10, removed: 0 },
    { path: "logo.png", status: "A", added: null, removed: null },
  ],
  more: 0,
};

const PATCH = `diff --git a/src/cart.rs b/src/cart.rs
index 1..2 100644
--- a/src/cart.rs
+++ b/src/cart.rs
@@ -10,4 +10,6 @@ fn total() {
     let a = 1;
-    a
+    let b = 2;
+    a + b
+    // <done>
 }
\\ No newline at end of file
`;

describe("o domínio", () => {
  it("o resumo conta os ficheiros, os listados e os de fora, e as linhas (os binários não têm)", () => {
    expect(summarizeTurn(info)).toEqual({ files: 3, added: 13, removed: 1 });
    expect(summarizeTurn({ ...info, more: 5 }).files).toBe(8);
  });

  it("as linhas de um patch, sem os cabeçalhos do git, com o número de cada lado", () => {
    expect(patchRows(PATCH)).toEqual([
      { kind: "hunk", text: "@@ -10,4 +10,6 @@ fn total() {" },
      { kind: "ctx", text: "    let a = 1;", old: 10, line: 10 },
      { kind: "del", text: "    a", line: 11 },
      { kind: "add", text: "    let b = 2;", line: 11 },
      { kind: "add", text: "    a + b", line: 12 },
      { kind: "add", text: "    // <done>", line: 13 },
      { kind: "ctx", text: "}", old: 12, line: 14 },
      { kind: "note", text: "No newline at end of file" },
    ]);
    expect(patchRows("diff --git a/x b/x\nBinary files a/x and b/x differ\n")).toEqual([{ kind: "note", text: "Binary files a/x and b/x differ" }]);
    expect(patchRows("")).toEqual([]);
  });

  it("o evento e o ficheiro só passam com a forma certa", () => {
    expect(validTurnDiff({ kind: "turn_diff", ...info })).toBe(true);
    expect(validTurnDiff({ kind: "turn_diff", ...info, files: [{ path: 1, status: "M", added: 1, removed: 0 }] })).toBe(false);
    expect(parseAgentEvent({ session: "S1", event: { kind: "turn_diff", ...info } })?.event.kind).toBe("turn_diff");
    expect(parseAgentEvent({ session: "S1", event: { kind: "turn_diff", checkpoint: 1, files: [], more: 0 } })).toBeNull();
    expect(parseTurnFile({ patch: "p", before: "a", after: null, binary: false, truncated: true })).toEqual({ patch: "p", before: "a", after: null, binary: false, truncated: true });
    expect(parseTurnFile({ before: "a" })).toBeNull();
  });
});

describe("a vista", () => {
  beforeEach(async () => {
    await bootApp();
  });
  afterEach(() => {
    document.getElementById("ag-msgs")?.replaceChildren();
    document.getElementById("td-side")?.remove();
  });

  it("a linha no fim do cartão: os ficheiros, +/−, e «Open diff»", async () => {
    const { presenter } = await import("../src/features/codev/ui/chat-view");
    const card = presenter.thinking("co-dev");
    const opened: string[] = [];
    presenter.turnDiff!(card, info, () => opened.push("open"));
    const line = document.querySelector(".td-sum")!;
    expect(line.textContent).toBe("3 files changed +13 −1 · Open diff");
    (line.querySelector(".td-open") as HTMLElement).click();
    expect(opened).toEqual(["open"]);
    presenter.turnDiff!(card, { ...info, files: [info.files[0]] }, () => undefined);
    expect([...document.querySelectorAll(".td-sum")].map((l) => l.textContent)).toContain("1 file changed +3 −1 · Open diff");
  });

  it("fica depois das ferramentas e dos avisos do turno, não logo a seguir ao texto", async () => {
    const { presenter } = await import("../src/features/codev/ui/chat-view");
    const card = presenter.thinking("co-dev");
    presenter.agentNote!(card, "notice", "um aviso");
    presenter.turnDiff!(card, info, () => undefined);
    const bub = document.querySelector("#ag-msgs .td-sum")!.parentElement!;
    expect(bub.className).toBe("bub");
    expect([...bub.children].map((x) => x.className).slice(-3)).toEqual(["tools", "agent-notes", "td-sum"]);
  });

  it("o painel ao lado do editor: a lista, o patch do escolhido (texto, nunca HTML), lado a lado e fechar", async () => {
    const { makeTurnDiffPanel } = await import("../src/features/codev/ui/turn-diff-panel");
    const host = document.createElement("div");
    host.className = "ebody";
    host.innerHTML = '<div id="ebody-test"></div>';
    document.body.append(host);
    // the panel lives in the parent of #ebody (the harness may already have one: use ours)
    const real = document.getElementById("ebody");
    const ebody = real ?? Object.assign(document.createElement("div"), { id: "ebody" });
    if (!real) host.append(ebody);
    const parent = ebody.parentElement!;
    const asked: string[] = [];
    const side: Array<[string, string, string, string]> = [];
    const panel = makeTurnDiffPanel({
      file: async (s, cp, tree, path) => {
        asked.push(`${s} ${cp} ${tree.slice(0, 4)} ${path}`);
        if (path === "logo.png") return { patch: "Binary files a/logo.png and b/logo.png differ", before: null, after: null, binary: true, truncated: false };
        return { patch: PATCH, before: "old", after: "new", binary: false, truncated: path === "src/<new>.rs" };
      },
      sideBySide: (p, b, a, l) => side.push([p, b, a, l]),
    });
    panel.open("S1", info);
    const el = document.getElementById("td-side")!;
    expect(parent.classList.contains("td-split")).toBe(true);
    expect(el.querySelector(".td-hd")!.textContent).toContain("Co-Dev turn3 files changed+13−1");
    expect([...el.querySelectorAll(".td-file")].map((b) => b.textContent)).toEqual(["Msrc/cart.rs+3−1", "Asrc/<new>.rs+10−0", "Alogo.pngbinary"]);
    // the first file is shown at once
    await vi.waitFor(() => expect(el.querySelector(".td-patch")).not.toBeNull());
    expect(asked).toEqual(["S1 4 aaaa src/cart.rs"]);
    const code = [...el.querySelectorAll(".td-r-add .td-code")].map((c) => c.innerHTML);
    expect(code).toContain("    // &lt;done&gt;");
    expect(el.querySelector(".td-file.on")!.textContent).toContain("src/cart.rs");
    (el.querySelector(".td-side-by-side") as HTMLElement).click();
    expect(side).toEqual([["src/cart.rs", "old", "new", "Co-Dev turn (checkpoint 4)"]]);
    // another file: truncated says so
    (el.querySelectorAll(".td-file")[1] as HTMLElement).click();
    await vi.waitFor(() => expect(el.querySelector(".td-fpath")!.textContent).toBe("src/<new>.rs"));
    expect(el.textContent).toContain("The diff is longer than the IDE shows here");
    // a binary file: no lines, no side by side
    (el.querySelectorAll(".td-file")[2] as HTMLElement).click();
    await vi.waitFor(() => expect(el.textContent).toContain("A binary file"));
    expect(el.querySelector(".td-side-by-side")).toBeNull();
    // close: the panel goes and the editor gets its width back
    (el.querySelector(".td-x") as HTMLElement).click();
    expect(document.getElementById("td-side")).toBeNull();
    expect(parent.classList.contains("td-split")).toBe(false);
    host.remove();
  });

  it("ADR-0020 L2: com passos de depuração, a linha conta-os e o painel mostra-os dobrados (texto, nunca HTML)", async () => {
    const { presenter } = await import("../src/features/codev/ui/chat-view");
    const { makeTurnDiffPanel } = await import("../src/features/codev/ui/turn-diff-panel");
    const steps: DebugStep[] = [
      { id: "1", action: "start t::evicts", outcome: "Stopped (breakpoint): t at src/a.rs:4", error: false },
      { id: "2", action: "eval c.cap", outcome: "(usize) <b>2</b>", before: "(usize) 7", error: false },
      { id: "3", action: "step out", outcome: "`step` failed: busy", error: true },
    ];
    presenter.turnDiff!(presenter.thinking("co-dev"), info, () => undefined, steps);
    expect([...document.querySelectorAll(".td-sum")].at(-1)!.textContent).toBe("3 files changed +13 −1 · 3 debugging steps · Open diff");
    const panel = makeTurnDiffPanel({ file: async () => ({ patch: PATCH, before: "", after: "", binary: false, truncated: false }), sideBySide: () => undefined });
    panel.open("S1", info, steps);
    const box = document.querySelector("#td-side .td-dbg") as HTMLDetailsElement;
    expect(box.open).toBe(false);
    expect(box.querySelector("summary")!.textContent).toBe("3 debugging steps");
    expect([...box.querySelectorAll("li")].map((l) => [...l.children].map((c) => c.textContent))).toEqual([
      ["start t::evicts", "Stopped (breakpoint): t at src/a.rs:4"], ["eval c.cap", "(usize) <b>2</b>", "the run before: (usize) 7"], ["step out", "`step` failed: busy"],
    ]);
    expect(box.querySelectorAll(".td-err")).toHaveLength(1);
    /* a turn without them shows nothing new */
    panel.open("S1", info);
    expect(document.querySelector("#td-side .td-dbg")).toBeNull();
    panel.close();
  });

  it("ADR-0010 A2e: um agente da conta não tem checkpoints — o painel diz o turno", async () => {
    const { makeTurnDiffPanel } = await import("../src/features/codev/ui/turn-diff-panel");
    const side: string[] = [];
    const panel = makeTurnDiffPanel({
      file: async () => ({ patch: PATCH, before: "old", after: "new", binary: false, truncated: false }),
      sideBySide: (_p, _b, _a, l) => side.push(l),
    });
    panel.open("codev-acp:acp-1", info);
    const el = document.getElementById("td-side")!;
    expect(el.querySelector(".td-sub")!.textContent).toBe("From the start of turn 4 to its end");
    await vi.waitFor(() => expect(el.querySelector(".td-side-by-side")).not.toBeNull());
    (el.querySelector(".td-side-by-side") as HTMLElement).click();
    expect(side).toEqual(["Co-Dev turn 4"]);
    panel.open("S1", info);
    expect(document.querySelector("#td-side .td-sub")!.textContent).toBe("From checkpoint 4 to the end of the turn");
    panel.close();
  });

  it("um pedido que chega depois de outro ficheiro escolhido não pinta", async () => {
    const { makeTurnDiffPanel } = await import("../src/features/codev/ui/turn-diff-panel");
    const real = document.getElementById("ebody");
    const host = document.createElement("div");
    if (!real) host.append(Object.assign(document.createElement("div"), { id: "ebody" }));
    document.body.append(host);
    const waits: Array<() => void> = [];
    const panel = makeTurnDiffPanel({
      file: (_s, _c, _t, path) =>
        new Promise((ok) => waits.push(() => ok({ patch: `@@ -1 +1 @@\n+${path}\n`, before: "", after: "", binary: false, truncated: false }))),
      sideBySide: () => undefined,
    });
    panel.open("S1", info);
    const el = document.getElementById("td-side")!;
    (el.querySelectorAll(".td-file")[1] as HTMLElement).click();
    waits[1]();
    await vi.waitFor(() => expect(el.querySelector(".td-fpath")?.textContent).toBe("src/<new>.rs"));
    waits[0](); // the first file's answer arrives late
    await new Promise((r) => setTimeout(r, 0));
    expect(el.querySelector(".td-fpath")?.textContent).toBe("src/<new>.rs");
    panel.close();
    host.remove();
  });
});

describe("ADR-0020 L2: os passos de depuração de um turno", () => {
  it("cada chamada dá um passo com o que respondeu; o `state` não conta", () => {
    let s = debugCall([], "0", { action: "state" });
    expect(s).toEqual([]);
    s = debugCall(s, "1", { action: "break", file: "src/a.rs", line: 4, condition: "n > 1" });
    s = debugResult(s, "1", "No debugging session: `start` one.\nBreakpoints: src/a.rs:4", false);
    s = debugCall(s, "2", { action: "start", test: "t::evicts" });
    s = debugResult(s, "2", "Stopped (breakpoint): t at src/a.rs:4\nThis is run 2 of the same program.", false);
    s = debugCall(s, "3", { action: "eval", expression: "c.cap" });
    s = debugResult(s, "3", "Stopped (breakpoint): t at src/a.rs:4\n= (usize) $1 = 2\nThe run before gave: (usize) 7", false);
    s = debugCall(s, "4", { action: "continue" });
    s = debugResult(s, "4", "The program ended (exit code 0).\nThe run before ended with: panic: left != right", false);
    s = debugCall(s, "5", { action: "step" });
    s = debugResult(s, "5", "`step` failed: no debugging session\nNo debugging session: `start` one.", true);
    expect(s.map(({ id: _id, ...x }) => x)).toEqual([
      { action: "break src/a.rs:4 if n > 1", outcome: "", error: false },
      { action: "start t::evicts", outcome: "Stopped (breakpoint): t at src/a.rs:4", error: false },
      { action: "eval c.cap", outcome: "(usize) $1 = 2", before: "(usize) 7", error: false },
      { action: "continue", outcome: "The program ended (exit code 0).", before: "panic: left != right", error: false },
      { action: "step over", outcome: "`step` failed: no debugging session", error: true },
    ]);
  });
});
