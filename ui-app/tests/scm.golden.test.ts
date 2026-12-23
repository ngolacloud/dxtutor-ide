import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, golden, gitState, store } from "./harness";

/* Rede de segurança (Fase 0 da extracção da feature Source Control + motor git)
 * para `ui-app/src/features/scm.ts`, via o harness que carrega a cadeia real de
 * módulos. Goldens do markup de `renderScmPane` (#pane-scm) em quatro estados —
 * develop semeado, com ficheiro em stage, ramo feature/, ramo main — +
 * caracterização do MOTOR puro a extrair: `graphLayout` (atribuição de lanes do
 * DAG), `changes`/`stOf` (estado da árvore de trabalho), `isFlow` (política
 * gitflow) e `authorOf`. ANTES de mover qualquer um destes para
 * `features/scm/{domain,application}/`.
 *
 * A partir daqui, diff de golden = regressão (corrige o código, nunca o snapshot
 * — ver skill ui-golden-check). As caracterizações do motor fixam a saída EXACTA
 * (lanes, colunas, pais, estado por ficheiro, ordem) para que a extracção do
 * domínio/aplicação se prove byte-a-byte idêntica.
 *
 * Determinismo: o relógio é FIXADO (`setSystemTime`) antes de `bootApp`, porque
 * o harness chama `gitInit()` (que carimba `Date.now()` em cada commit do DAG
 * semeado) e `renderScmPane` mostra `rel(c.t)` (tempo relativo) no `title` dos
 * commits — ambos passam a ser estáveis. O workspace é a fixture `sample-workspace`,
 * que deixa três ficheiros sujos deterministas
 * (styles.css M, assistant.ts M, theme.css U). Timers falsos só para neutralizar
 * o polling de arranque (não há relógio a caracterizar).
 *
 * Chamamos `renderScmPane`/`graphLayout`/`changes`/`stOf`/`isFlow`/`authorOf`/
 * `checkout`/`gfStart` DIRECTAMENTE por global: o motor vive em scm.ts (inversão
 * de direcção já feita), o harness exclui v5/v6, logo não há shims a interferir —
 * são as funções a extrair. `gitInit` corre no `bootApp`, depois da fixture,
 * pelo que o DAG está semeado e `BRANCH === 'develop'` à entrada. */

let w: any;
let SCMM: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo da cadeia do bootApp (U7p3)

/** Carimba o pane recém-renderizado e devolve o golden strippado. */
function paneGolden(): string {
  return golden(document.getElementById("pane-scm")!);
}

beforeEach(async () => {
  vi.useFakeTimers();
  // Relógio fixo ANTES do boot: gitInit() e rel() ficam deterministas.
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  w = await bootApp();
  SCMM = await import("../src/features/scm");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("golden de DOM — Source Control (renderScmPane)", () => {
  it("develop semeado (gitflow em develop, ficheiros sujos do seed)", () => {
    expect(gitState().gitStore.branch).toBe("develop");
    SCMM.renderScmPane();
    expect(paneGolden()).toMatchSnapshot();
  });

  it("com ficheiro em stage (grupo Staged + botão «staged»)", () => {
    const first = SCMM.changes()[0];
    expect(first).toBeTruthy();
    SCMM.stage(first); // alterna STAGED e re-renderiza o pane
    expect(paneGolden()).toMatchSnapshot();
  });

  it("ramo feature/ (próximo passo gitflow = finalizar feature)", () => {
    SCMM.gfStart("feature", "demo");
    expect(gitState().gitStore.branch).toBe("feature/demo");
    SCMM.renderScmPane();
    expect(paneGolden()).toMatchSnapshot();
  });

  it("ramo main (próximo passo gitflow = só releases/hotfixes)", () => {
    SCMM.checkout("main");
    expect(gitState().gitStore.branch).toBe("main");
    SCMM.renderScmPane();
    expect(paneGolden()).toMatchSnapshot();
  });
});

describe("caracterização do motor — graphLayout (atribuição de lanes a extrair)", () => {
  it("layout do DAG semeado: rows/col/pl/idx/max fixos", () => {
    const lay = SCMM.graphLayout();
    expect(lay.rows.length).toBe(gitState().GIT.order.length);
    expect(lay).toMatchSnapshot();
  });

  it("primeira row tem coluna 0 e cada row referencia um commit do DAG", () => {
    const lay = SCMM.graphLayout();
    for (const r of lay.rows) {
      expect(gitState().GIT.c[r.h]).toBeTruthy();
      expect(typeof r.col).toBe("number");
      expect(Array.isArray(r.pl)).toBe(true);
    }
    expect(lay.max).toBeGreaterThanOrEqual(1);
  });
});

describe("caracterização do motor — árvore de trabalho (changes/stOf)", () => {
  it("changes() do workspace semeado: lista ordenada e estável", () => {
    expect(SCMM.changes()).toMatchSnapshot();
  });

  it("stOf: '' limpo, 'M' modificado, 'U' novo, '' para /learn/ e ausente", () => {
    store().workspaceStore.files["x/limpo.ts"] = { content: "a", orig: "a" };
    store().workspaceStore.files["x/mod.ts"] = { content: "b", orig: "a" };
    store().workspaceStore.files["x/novo.ts"] = { content: "c", orig: null };
    store().workspaceStore.files["x/learn/p.ts"] = { content: "d", orig: null }; // guarda /learn/
    expect(SCMM.stOf("x/limpo.ts")).toBe("");
    expect(SCMM.stOf("x/mod.ts")).toBe("M");
    expect(SCMM.stOf("x/novo.ts")).toBe("U");
    expect(SCMM.stOf("x/learn/p.ts")).toBe("");
    expect(SCMM.stOf("x/ausente.ts")).toBe("");
  });

  it("changes() só inclui caminhos com estado e exclui /learn/", () => {
    store().workspaceStore.files["x/mod.ts"] = { content: "b", orig: "a" };
    store().workspaceStore.files["x/learn/p.ts"] = { content: "d", orig: null };
    const ch = SCMM.changes();
    expect(ch).toContain("x/mod.ts");
    expect(ch).not.toContain("x/learn/p.ts");
  });
});

describe("caracterização do motor — política gitflow (isFlow) e autores (authorOf)", () => {
  it("isFlow: feature/fix/hotfix/release são gitflow; develop/main/feat não", () => {
    expect(SCMM.isFlow("feature/x")).toBe(true);
    expect(SCMM.isFlow("fix/x")).toBe(true);
    expect(SCMM.isFlow("hotfix/x")).toBe(true);
    expect(SCMM.isFlow("release/0.3.0")).toBe(true);
    expect(SCMM.isFlow("develop")).toBe(false);
    expect(SCMM.isFlow("main")).toBe(false);
    expect(SCMM.isFlow("feat/learning-paths")).toBe(false); // feat/ não é feature/
  });

  it("authorOf: 'w' é You; desconhecido devolve o próprio nome; agente conhecido vem de AGENTS", async () => {
    expect(SCMM.authorOf("w")).toEqual({ n: "You", col: "#8a8f9c" });
    expect(SCMM.authorOf("")).toEqual({ n: "You", col: "#8a8f9c" });
    expect(SCMM.authorOf("convidado")).toEqual({ n: "convidado", col: "#8a8f9c" });
    const { AGENTS } = await import("../src/features/team"); // a equipa da cadeia do bootApp (U7p13: já não está no window)
    const agentKey = Object.keys(AGENTS)[0];
    expect(SCMM.authorOf(agentKey)).toEqual({ n: AGENTS[agentKey].n, col: AGENTS[agentKey].col });
  });
});
