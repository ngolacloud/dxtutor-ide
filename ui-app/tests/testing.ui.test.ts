import { beforeAll, describe, expect, it } from "vitest";
import { asFilter, barFractions, detailTone, liveGroupOf, liveGroups, matchesFilter, passRate, shortName } from "../src/features/testing/domain/detail";
import { newRun, feed, finish } from "../src/features/testing/domain/live";
import { renderLive } from "../src/features/testing/ui/live-view";
import { renderTesting } from "../src/features/testing/ui/testing-view";
import { segBar } from "../src/features/testing/ui/bits";
import { LIVE_MESSAGES } from "../src/features/testing/ui/live-messages";
import { PANE_MESSAGES } from "../src/features/testing/ui/pane-messages";
import { bindActions } from "../src/features/testing/ui/actions";
import { bootApp } from "./harness";

/* O redesenho do Testing (2026-12-22): as regras puras da apresentação (o tom das linhas do detalhe, as fracções
 * da barra, os grupos e o filtro) e o que as vistas desenham: a barra segmentada acessível, os filtros, a faixa
 * «agora», as falhas que abrem e fecham, o cartão de resumo do pane, o teclado nas linhas — e nada de `style=`. */

const t = (k: keyof typeof LIVE_MESSAGES.en, p?: Record<string, string | number>) => (p ? LIVE_MESSAGES.en[k].replace(/\{(\w+)\}/g, (_, n) => String(p[n])) : LIVE_MESSAGES.en[k]);
const ui = (o: Partial<{ filter: "all" | "failed" | "passed" | "skipped"; log: boolean; closed: Set<number> }> = {}) => ({ filter: "all" as const, log: false, closed: new Set<number>(), ...o });

beforeAll(async () => { await bootApp(); }); // o `svg()` dos ícones é do arranque

describe("domínio — a apresentação", () => {
  it("o tom das linhas do detalhe: esperado, obtido, erro e sítio", () => {
    expect(detailTone("- Expected")).toBe("want");
    expect(detailTone("+ Received")).toBe("got");
    expect(detailTone("  left: 1")).toBe("got");
    expect(detailTone("  right: 2")).toBe("want");
    expect(detailTone("E       assert 3 == 4")).toBe("err");
    expect(detailTone("thread 'tests::x' panicked at src/lib.rs:31:9:")).toBe("err");
    expect(detailTone("    at src/sum.test.ts:8:12")).toBe("loc");
    expect(detailTone("---------- separator")).toBe("");
    expect(detailTone("plain text")).toBe("");
  });
  it("as fracções da barra: sobre o total quando se sabe, senão sobre o feito", () => {
    expect(barFractions({ pass: 1, fail: 1, skip: 0, total: 4 })).toEqual({ pass: 0.25, fail: 0.25, skip: 0, rest: 0.5, done: 0.5 });
    expect(barFractions({ pass: 3, fail: 1, skip: 0 })).toMatchObject({ pass: 0.75, fail: 0.25, rest: 0, done: 1 });
    expect(barFractions({ pass: 0, fail: 0, skip: 0 })).toMatchObject({ rest: 1, done: 0 });
    expect(passRate(3, 1)).toBe(75);
    expect(passRate(0, 0)).toBe(null);
  });
  it("o filtro e os grupos", () => {
    expect(asFilter("failed")).toBe("failed");
    expect(asFilter("x")).toBe("all");
    expect(matchesFilter("failed", "fail") && matchesFilter("failed", "failed")).toBe(true);
    expect(matchesFilter("passed", "failed")).toBe(false);
    expect(matchesFilter("skipped", "ignored")).toBe(true);
    expect(liveGroupOf({ name: "tests::lex_ab", suite: null })).toBe("tests");
    expect(liveGroupOf({ name: "TestSum", suite: null })).toBe("");
    expect(shortName("tests::lex_ab", "tests")).toBe("lex_ab");
    const r = newRun("cargo test", "t", 0);
    ["running 3 tests", "test a::x ... ok", "test b::y ... FAILED", "test a::z ... ignored"].forEach((l) => feed(r, l));
    expect(liveGroups(r.cases).map((g) => [g.group, g.idx, g.pass, g.fail, g.skip])).toEqual([["a", [0, 2], 1, 0, 1], ["b", [1], 0, 1, 0]]);
  });
});

describe("a barra segmentada", () => {
  it("é um progressbar com o valor; os segmentos são atributos do SVG (sem style=)", () => {
    const h = segBar({ pass: 1, fail: 1, skip: 0, total: 4, label: "Progress" });
    expect(h).toContain('role="progressbar"');
    expect(h).toContain('aria-valuenow="50"');
    expect(h).toContain('class="s-pass"');
    expect(h).toContain('class="s-fail"');
    expect(h).not.toContain("style=");
  });
  it("indeterminada quando não se sabe quantos há e nada acabou; o brilho só a correr", () => {
    expect(segBar({ pass: 0, fail: 0, skip: 0, indeterminate: true, running: true, label: "x" })).toContain("s-ind");
    expect(segBar({ pass: 1, fail: 0, skip: 0, total: 2, running: true, label: "x" })).toContain("s-shim");
    expect(segBar({ pass: 1, fail: 0, skip: 0, label: "x" })).not.toContain("s-shim");
  });
});

describe("o separador «Tests» redesenhado", () => {
  const failed = () => {
    const r = newRun("cargo test", "Tests", 0);
    ["running 3 tests", "test a::x ... ok", "test a::y ... FAILED", "test b::z ... ignored", "", "failures:", "", "---- a::y stdout ----", "thread 'a::y' panicked at src/lib.rs:9:5:", "  left: 1", " right: 2", "", "failures:"].forEach((l) => feed(r, l));
    finish(r, 101, 2000);
    return r;
  };
  it("a correr: a faixa «agora», a linha fantasma com o teste em curso e a barra animada", () => {
    const r = newRun("cargo test", "Tests", 0);
    ["running 2 tests", "test a::x ... ok"].forEach((l) => feed(r, l));
    r.now = "a::slow";
    const h = document.createElement("div");
    h.innerHTML = renderLive(r, ui(), t, 1000);
    expect(h.querySelector(".tl-now .tl-now-name")!.textContent).toBe("a::slow");
    expect(h.querySelector(".tl-ghost")!.textContent).toContain("a::slow");
    expect(h.querySelector(".tx-bar.is-run")!.getAttribute("aria-valuenow")).toBe("50");
    expect(h.querySelector(".tl-pct")!.textContent).toBe("50%");
  });
  it("acabada: grupos com a mini-barra, a falha aberta com o esperado/obtido realçado, e fechada pelo toggle", () => {
    const r = failed();
    const h = document.createElement("div");
    h.innerHTML = renderLive(r, ui(), t, 2000);
    expect([...h.querySelectorAll(".tl-gname")].map((e) => e.textContent)).toEqual(["a", "b"]);
    expect(h.querySelectorAll(".tl-grp .tx-bar").length).toBe(2);
    expect(h.querySelector(".tl-fail .dl-got")!.textContent).toContain("left: 1");
    expect(h.querySelector(".tl-fail .dl-want")!.textContent).toContain("right: 2");
    expect(h.querySelector(".tl-loc")!.textContent).toContain("src/lib.rs:9");
    const tog = h.querySelector('[data-action="live:toggle"]')!;
    expect(tog.getAttribute("aria-expanded")).toBe("true");
    h.innerHTML = renderLive(r, ui({ closed: new Set([1]) }), t, 2000);
    expect(h.querySelector(".tl-fail")).toBe(null);
    expect(h.querySelector('[data-action="live:toggle"]')!.getAttribute("aria-expanded")).toBe("false");
  });
  it("os filtros: passaram e ignorados, com as contagens; sem `style=` no markup", () => {
    const r = failed();
    const h = document.createElement("div");
    h.innerHTML = renderLive(r, ui({ filter: "passed" }), t, 2000);
    expect([...h.querySelectorAll(".tl-row")].map((e) => e.className)).toEqual(["tl-row pass"]);
    expect(h.querySelector('[data-action="live:filter"][data-on="passed"]')!.getAttribute("aria-pressed")).toBe("true");
    h.innerHTML = renderLive(r, ui({ filter: "skipped" }), t, 2000);
    expect([...h.querySelectorAll(".tl-row")].map((e) => e.className)).toEqual(["tl-row skip"]);
    expect(h.innerHTML).not.toContain("style=");
  });
});

describe("o pane «Testing» redesenhado", () => {
  const items = [
    { name: "soma", path: "tests::soma", file: "src/lib.rs", line: 3, ignored: false, lang: "rust" },
    { name: "falha", path: "tests::falha", file: "src/lib.rs", line: 9, ignored: false, lang: "rust" },
    { name: "outro", path: "tests::outro", file: "src/b.rs", line: 2, ignored: false, lang: "rust" },
  ];
  const state = (states: Record<string, { status: "passed" | "failed" | "running" | "idle"; output?: string }>, running = false) =>
    ({ root: "/p", items, loaded: true, loading: false, running, states, suite: null, error: null });
  it("o cartão de resumo: o veredicto, a barra, as pastilhas e os filtros; o teste a correr realçado", () => {
    const h = document.createElement("div");
    h.innerHTML = renderTesting({ open: true, projectCmd: null, state: state({ "src/lib.rs::tests::soma": { status: "passed" }, "src/lib.rs::tests::falha": { status: "failed", output: "  left: 1\n right: 2" }, "src/b.rs::tests::outro": { status: "running" } }, true) });
    expect(h.querySelector(".tx-summary.v-run .tx-verdict")!.textContent).toBe(PANE_MESSAGES.en.vRunning);
    expect(h.querySelector(".tx-summary .tx-bar")!.getAttribute("aria-valuenow")).toBe("67");
    expect(h.querySelector(".tx-row.is-running .nm")!.textContent).toBe("outro");
    expect(h.querySelector(".tx-out.is-fail .dl-got")).not.toBe(null);
    expect(h.querySelectorAll(".tx-file .tx-bar").length).toBe(2);
    expect(h.innerHTML).not.toContain("style=");
  });
  it("o filtro «Falharam» só mostra as falhas (e os ficheiros que as têm)", () => {
    const h = document.createElement("div");
    h.innerHTML = renderTesting({ open: true, projectCmd: null, filter: "failed", state: state({ "src/lib.rs::tests::soma": { status: "passed" }, "src/lib.rs::tests::falha": { status: "failed" } }) });
    expect([...h.querySelectorAll(".tx-row .nm")].map((e) => e.textContent)).toEqual(["falha"]);
    expect(h.querySelectorAll(".tx-file").length).toBe(1);
    expect(h.querySelector(".tx-summary .tx-verdict")!.textContent).toBe("1 of 3 failing");
  });
  it("teclado: Enter numa linha com role=button é o clique dela", () => {
    const seen: string[] = [];
    bindActions({ "open-test": { on: "click", run: (e) => seen.push(e.on) } });
    const h = document.createElement("div");
    h.innerHTML = renderTesting({ open: true, projectCmd: null, state: state({}) });
    document.body.appendChild(h);
    h.querySelector<HTMLElement>(".tx-row")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    h.querySelector<HTMLElement>('.tx-row [data-action="run-test"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(seen).toEqual(["src/lib.rs::tests::soma"]);
    h.remove();
  });
});
