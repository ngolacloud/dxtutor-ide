/* O pane Source Control à GitLens (2026-12-22, features/scm/ui/pane-view.ts): o «+n −n» de cada ficheiro, as cores
   dos autores, as secções que recolhem, «tudo para o stage» e o teclado nas linhas. Os goldens do pane
   (scm.golden.test.ts) fixam o markup; aqui prova-se o comportamento. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";
import { lineDelta } from "../src/features/scm/domain/status";
import { avatarOf, laneClass } from "../src/features/scm/ui/pane-view";

const click = (el: Element) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
const key = (el: Element, k: string) => el.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true }));

describe("domínio e ajudas da vista", () => {
  it("lineDelta: novo conta tudo, modificado conta o que entra e sai, igual dá zero", () => {
    expect(lineDelta(undefined)).toEqual({ add: 0, del: 0 });
    expect(lineDelta({ content: "a\nb\n", orig: null })).toEqual({ add: 2, del: 0 });
    expect(lineDelta({ content: "a\nb\nc", orig: "a\nb\nc" })).toEqual({ add: 0, del: 0 });
    expect(lineDelta({ content: "a\nX\nc\nd", orig: "a\nb\nc" })).toEqual({ add: 2, del: 1 });
    expect(lineDelta({ content: "", orig: "a\nb" })).toEqual({ add: 0, del: 2 });
  });
  it("avatarOf é estável e cai numa das 8 cores; laneClass dá a volta às 7 lanes", () => {
    expect(avatarOf("Ana")).toBe(avatarOf("Ana"));
    for (const n of ["You", "Ana", "codex", ""]) expect(avatarOf(n)).toBeGreaterThanOrEqual(0), expect(avatarOf(n)).toBeLessThan(8);
    expect(laneClass(0)).toBe("ln-0");
    expect(laneClass(9)).toBe("ln-2");
  });
});

describe("o pane", () => {
  let SCMM: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo da cadeia do bootApp
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    await bootApp();
    SCMM = await import("../src/features/scm");
    SCMM.renderScmPane();
  });
  afterEach(() => { vi.useRealTimers(); });
  const pane = () => document.getElementById("pane-scm")!;

  it("uma secção recolhe e volta a abrir (aria-expanded acompanha)", () => {
    const tog = () => pane().querySelector<HTMLElement>('[data-action="scm-sec"][data-on="branches"]')!;
    expect(pane().querySelectorAll(".sc-branch").length).toBeGreaterThan(0);
    click(tog());
    expect(pane().querySelectorAll(".sc-branch")).toHaveLength(0);
    expect(tog().getAttribute("aria-expanded")).toBe("false");
    click(tog());
    expect(pane().querySelectorAll(".sc-branch").length).toBeGreaterThan(0);
    expect(tog().getAttribute("aria-expanded")).toBe("true");
  });

  it("«tudo para o stage» e «tirar tudo» movem todos os ficheiros", () => {
    const n = SCMM.changes().length;
    click(pane().querySelector('[data-action="scm-stage-all"]')!);
    expect(pane().querySelectorAll(".sc-file")).toHaveLength(n);
    expect(pane().querySelector('[data-action="scm-stage-all"]')).toBeNull();
    expect(pane().textContent).toContain("Commit staged to");
    click(pane().querySelector('[data-action="scm-unstage-all"]')!);
    expect(pane().querySelector('[data-action="scm-unstage-all"]')).toBeNull();
    expect(pane().textContent).not.toContain("Commit staged to");
  });

  it("cada ficheiro mostra o selo do estado e o «+n» das linhas", () => {
    const row = pane().querySelector(".sc-file")!;
    expect(row.querySelector(".sc-st")!.textContent).toMatch(/^[MU]$/);
    expect(row.querySelector(".sc-add")!.textContent).toMatch(/^\+\d+$/);
  });

  it("Enter numa linha com foco corre a acção dela; num botão dentro da linha, não", () => {
    const sec = pane().querySelector<HTMLElement>('[data-action="scm-sec"][data-on="commits"]')!;
    key(sec, "Enter"); // um <button>: o browser já o activa; o atalho do teclado ignora-o
    expect(pane().querySelectorAll(".sc-log").length).toBeGreaterThan(0);
    const before = SCMM.changes().filter((p: string) => (window as unknown as { STAGED: Set<string> }).STAGED.has(p)).length;
    const btn = pane().querySelector<HTMLElement>('.sc-file [data-action="stage"]')!;
    key(btn, "Enter");
    expect(SCMM.changes().filter((p: string) => (window as unknown as { STAGED: Set<string> }).STAGED.has(p)).length).toBe(before);
    const main = [...pane().querySelectorAll<HTMLElement>('.sc-branch[role="button"]')].find((r) => r.dataset.on === "main")!;
    main.focus();
    key(main, " ");
    expect((window as unknown as { BRANCH: string }).BRANCH).toBe("main");
  });
});
