import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, golden, gitState } from "./harness";

/* ADR-0006, R1d — sem git simulado. O harness liga o espelho com o histórico da fixture
 * (tests/fixtures/sample-history.ts, `REPO = true`); aqui desliga-se para provar o que a
 * app faz SEM repositório git real (o browser, ou o desktop sem pasta / com pasta sem git):
 * o modelo nasce vazio, o pane diz-o, e nada muda o git em memória. E prova-se a ligação do
 * gitflow às versões publicadas (no desktop, as decoradas com git real pelo bridge.ts). */

let w: any;
let SCMM: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo da cadeia do bootApp (U7p3)

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  w = await bootApp();
  SCMM = await import("../src/features/scm");
});

afterEach(() => {
  delete w.DXR;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Sem repositório: desliga o espelho e repõe o modelo vazio (o que a app tem ao arrancar). */
function noRepo(): void {
  w.REPO = false;
  SCMM.gitInit();
}

const click = (el: Element) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

describe("sem repositório git", () => {
  it("gitInit deixa o modelo vazio: sem commits, ramos, tags nem ramo actual", () => {
    noRepo();
    expect(gitState().GIT.order).toEqual([]);
    expect(gitState().GIT.refs).toEqual({});
    expect(gitState().GIT.tags).toEqual({});
    expect(gitState().gitStore.branch).toBe("");
    expect(gitState().COMMITS).toEqual([]);
    expect(w.BRANCHES).toBeUndefined(); // a lista fixa de ramos saiu
  });

  it("golden: no browser, o pane diz que não há repositório (sem lista de ramos/commits)", () => {
    noRepo();
    SCMM.renderScmPane();
    expect(golden(document.getElementById("pane-scm")!)).toMatchSnapshot("pane-no-repo-browser");
  });

  it("golden + dispatch: no desktop com pasta sem git, o pane oferece `git init`", () => {
    noRepo();
    const gitInit = vi.fn();
    w.DXR = { root: "/tmp/proj", git: false, gitInit };
    SCMM.renderScmPane();
    expect(golden(document.getElementById("pane-scm")!)).toMatchSnapshot("pane-no-repo-folder");
    click(document.querySelector('#pane-scm [data-action="git-init"]')!);
    expect(gitInit).toHaveBeenCalledTimes(1);
  });

  it("commit/checkout/merge/gitflow recusam com aviso e não inventam commits nem ramos", () => {
    noRepo();
    const toast = vi.spyOn(w, "toast");
    expect(SCMM.commitGit("feat: x")).toBe(null);
    expect(SCMM.commit("feat: x")).toBe(null);
    expect(SCMM.checkout("develop")).toBe(false);
    expect(SCMM.checkout("feature/x", true)).toBe(false);
    expect(SCMM.gitMerge("develop")).toBe(null);
    expect(SCMM.gfStart("feature", "x")).toBe("");
    expect(SCMM.gfFinish("feature/x")).toBe(null);
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/No git repository/));
    expect(gitState().GIT.order).toEqual([]);
    expect(gitState().GIT.refs).toEqual({});
    expect(gitState().gitStore.branch).toBe("");
  });

  it("no desktop, quem diz se há repo é DXR.git (o REPO dos testes não conta)", () => {
    w.REPO = true;
    w.DXR = { root: "/tmp/proj", git: false };
    expect(SCMM.checkout("main")).toBe(false); // pasta sem git: recusa, apesar do REPO
    w.DXR.git = true;
    w.REPO = false;
    expect(SCMM.checkout("main")).toBe(true); // repo real aberto: o espelho muda de ramo
  });

  it("terminal emulado: `git` responde como o git real fora de um repositório", async () => {
    noRepo();
    const before = document.querySelectorAll("#term .line").length;
    expect((await import("../src/features/termgit")).gitCmd(["status"], "git status")).toEqual({ ok: false });
    const lines = [...document.querySelectorAll("#term .line")].slice(before).map((d) => d.textContent || "");
    expect(lines.join("\n")).toMatch(/fatal: not a git repository/);
  });

  it("o changelog do browser não inventa commits (o desktop usa git_log)", async () => {
    expect(await (await import("../src/features/changelog")).clLog()).toEqual([]);
    expect(await (await import("../src/features/changelog")).clShow("1a2b3c4")).toBe("");
  });
});

describe("com repositório (espelho da fixture)", () => {
  it("terminal emulado: `git push` já não finge um push", async () => {
    expect((await import("../src/features/termgit")).gitCmd(["push"], "git push")).toEqual({ ok: false });
  });

  it("gfStart muda de ramo pelo checkout PUBLICADO (no desktop, o decorado com git real)", async () => {
    const decorated = vi.fn(() => true);
    (await import("../src/app/services")).services.scm!.checkout = decorated; // U7p16b: era `window.checkout`
    expect(SCMM.gfStart("feature", "Exportar relatório")).toBe("feature/exportar-relatorio");
    expect(decorated).toHaveBeenCalledWith("feature/exportar-relatorio", true);
  });

  it("gfFinish faz checkout e merge pelas versões PUBLICADAS", async () => {
    const b = SCMM.gfStart("feature", "fim");
    const co = vi.fn(() => true), merge = vi.fn(() => ({ h: "abc1234", m: "Merge" }));
    const { services } = await import("../src/app/services"); // o checkout (U7p16b) e o merge (U7p3) publicados vêm do registo
    services.scm!.checkout = co; services.scm!.gitMerge = merge as never;
    expect(SCMM.gfFinish(b)).toEqual({ h: "abc1234", m: "Merge" });
    expect(co).toHaveBeenCalledWith("develop", undefined);
    expect(merge).toHaveBeenCalledWith(b, undefined);
  });
});
