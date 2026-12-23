import { beforeEach, describe, expect, it } from "vitest";
import { bootApp } from "./harness";
import { applyDrawnStyles } from "../src/app/drawn-styles";
import { renderCompare, renderHistory, renderRebase, renderReview, renderSide, renderUndo } from "../src/features/scm/ui/git-views";
import { renderComposer } from "../src/features/scm/ui/composer-view";
import { renderLaunchpad } from "../src/features/scm/ui/launchpad-view";
import { renderMerge3 } from "../src/features/scm/ui/merge3-view";
import type { ExtrasState, HistoryState, RebaseState } from "../src/features/scm/application/git-extras";

/* ADR-0012 B6j: o que o Source Control desenha não leva `style="…"`. O golden do pane não tem nenhum destes casos: os
 * erros de cada vista, os stashes, as worktrees, o «desfazer», o rebase, a história de um ficheiro e o gráfico. */

const NOW = 1_800_000_000, HOUR = 3600;
const t = ((k: string) => k) as never;
const commit = (n: number) => ({ hash: `h${n}`, short: `h${n}`, subject: `commit ${n}`, author: "Ana", time: NOW - n * HOUR, parents: 1 });
const line = (n: number, c: string, time: number) => ({ line: n, commit: c, author: "Ana", time, summary: `line ${n}` });
const history = (over: Partial<HistoryState> = {}): HistoryState => ({
  path: "src/a.rs", range: null, commits: [commit(1), commit(2)], loading: false, error: "", selected: null, diff: "", diffLoading: false,
  blame: { path: "src/a.rs", uncommitted: 1, authors: [{ author: "Ana", lines: 3, share: 75, last: NOW - HOUR }, { author: "Rui", lines: 1, share: 25, last: NOW - 9 * HOUR }],
    lines: [line(1, "h9", NOW - 9 * HOUR), line(2, "h5", NOW - 5 * HOUR), line(3, "h1", NOW - HOUR), line(4, "", 0)] },
  ...over,
});
const rebase = (over: Partial<RebaseState> = {}): RebaseState => ({
  onto: "main", plan: { onto: "main", commits: [commit(2), commit(1)], dirty: false, published: false, branch: "feature/a" },
  steps: [{ hash: "h2", action: "pick" }, { hash: "h1", action: "pick" }] as RebaseState["steps"], loading: false, running: false, error: "", ...over,
});
const side = { stashes: [{ index: 0, message: "a stash with a long name that must not be cut", time: NOW - HOUR }],
  worktrees: [{ path: "/w", head: "h1", branch: "main", locked: false, prunable: false, current: true }, { path: "/w2", head: "h2", branch: "feature/a", locked: false, prunable: false, current: false }],
  sideLoaded: true, sideError: "side failed", history: null, compare: null, rebase: null, text: null, review: null, changeSets: [], busy: null } as ExtrasState;

const draw = (html: string, id = ""): HTMLElement => {
  const h = document.body.appendChild(document.createElement("div"));
  h.id = id;
  h.innerHTML = html;
  applyDrawnStyles(h);
  return h;
};
/** os elementos com um atributo de estilo que não veio de um valor calculado (`data-sty-*`) */
const styled = (h: Element): string[] => [...h.querySelectorAll("[style]")].filter((e) => ![...e.attributes].some((a) => a.name.startsWith("data-sty-"))).map((e) => e.outerHTML.slice(0, 90));

describe("o Source Control sem estilos no markup", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  it("o pane: stashes, worktrees, o erro e o «desfazer»", () => {
    const h = draw(renderSide(t, side, true, NOW * 1000) + renderUndo(t, [{ id: 7, label: "commit: before the rebase", at: (NOW - HOUR) * 1000 }], false, NOW * 1000), "pane-scm");
    expect(h.textContent).toContain("side failed");
    expect(h.querySelector('[data-action="gx-undo"]')).not.toBeNull();
    expect(styled(h)).toEqual([]);
  });

  it("os erros da história, da comparação, do rebase, da revisão, do Composer, do Launchpad e do merge", () => {
    const all = [
      renderHistory(t, history({ error: "E history", commits: [] }), false, NOW * 1000),
      renderCompare(t, { base: "main", target: "b", result: null, loading: false, error: "E compare" }, NOW * 1000),
      renderRebase(t, rebase({ plan: null, error: "E plan" })),
      renderRebase(t, rebase({ error: "E run" })),
      renderReview(t, { mode: "worktree", base: "", target: "", files: [], groups: [], open: null, diffs: {}, reviewed: [], loading: false, error: "E review" }, false),
      renderComposer(t, { files: [], drafts: [], excluded: [], loading: false, busy: false, error: "E composer", done: [] }, { canAsk: false, lanes: false, branches: [], current: "main", problem: () => null }),
      renderLaunchpad(t, { status: null, review: null, mine: null, loading: false, error: "E launchpad" }),
      renderMerge3(t, { merge: { merging: true, message: "Merge b", conflicts: [], output: "" }, files: [], selected: null, stages: {}, draft: {}, check: null, busy: null, error: "E merge" }, false, () => []),
    ].map((x) => draw(x));
    for (const [i, e] of ["history", "compare", "plan", "run", "review", "composer", "launchpad", "merge"].entries()) expect(all[i].textContent).toContain("E " + e);
    expect(all.flatMap(styled)).toEqual([]);
  });

  it("a história de um ficheiro, montada como na app: as barras de cada autor e a idade de cada bloco", async () => {
    await bootApp();
    const { VIEW } = await import("../src/app/store/registry");
    const { gitExtras } = await import("../src/features/scm/extras");
    gitExtras.state().history = history();
    const h = document.body.appendChild(document.createElement("div"));
    VIEW["git-history"]({} as Parameters<typeof VIEW.graph>[0], h);
    expect([...h.querySelectorAll<HTMLElement>(".gx-meter>div")].map((e) => e.style.width)).toEqual(["75%", "25%"]);
    const heat = [...h.querySelectorAll<HTMLElement>(".gx-blk")].map((e) => Number(e.style.getPropertyValue("--gx-heat")));
    expect(heat).toHaveLength(4);
    expect(heat[0]).toBe(0);
    expect(heat).toEqual([...heat].sort((a, b) => a - b));
    expect(styled(h)).toEqual([]);
  });

  it("o gráfico: a largura do desenho, a altura das colunas e as que a pesquisa encontra", async () => {
    await bootApp();
    const { VIEW } = await import("../src/app/store/registry");
    const { graphScreen } = await import("../src/features/scm/graph-screen");
    const { GIT } = await import("../src/app/store/git");
    const h = document.body.appendChild(document.createElement("div"));
    graphScreen.setQuery(GIT.c[GIT.order[0]].m.split(" ")[0]);
    VIEW.graph({ id: "graph", kind: "graph" } as Parameters<typeof VIEW.graph>[0], h);
    expect(h.querySelector<HTMLElement>(".gl-scroll")!.style.getPropertyValue("--gw")).toMatch(/^\d+px$/);
    const tall = (sel: string): number[] => [...h.querySelectorAll<HTMLElement>(sel)].map((e) => parseInt(e.style.height, 10));
    expect(Math.max(...tall(".gl-mbar>span"))).toBe(100);
    expect(Math.max(...tall(".gl-mbar>i"))).toBeGreaterThan(0);
    expect(styled(h)).toEqual([]);
  });
});
