// The interactive lessons of the Learning Track: the course's texts in the IDE's language, the reader's blocks, the programs
// that run through `learn_run`, and the aids of a challenge. The lessons of the real Rust course are the content.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";
import rust from "../src/content/courses/rust.json";
import go from "../src/content/courses/go.json";
import { fromEmbedded } from "../src/features/learn/domain/course-adapter";
import { cleanError, codeText, forbidden, localizeBlock, localizeCourse, pick, readingMinutes, sections, type Block, type BlockIn } from "../src/features/learn/domain/lesson";
import { makeLessons } from "../src/features/learn/application/lesson-session";
import { lessonHtml, memoryHtml, type LessonView } from "../src/features/learn/ui/lesson-view";
import { LESSON_MESSAGES } from "../src/features/learn/ui/lesson-messages";
import type { Course, Step } from "../src/features/learn/domain/types";

const COURSE: Course = fromEmbedded(rust as never, "rust");
/** The units of the course that have a lesson. */
const PILOT = localizeCourse(COURSE, "en").units.filter((u) => u.steps.some((s) => s.blocks?.length)).map((u) => u.id);
const units = (lang: "en" | "ptAO") => localizeCourse(COURSE, lang).units.filter((u) => PILOT.includes(u.id));
const lesson = (id: string, lang: "en" | "ptAO" = "en"): Step => units(lang).find((u) => u.id === id)!.steps[0];

describe("the texts in the IDE's language", () => {
  it("a text without Portuguese shows the English", () => {
    expect(pick("only", "ptAO")).toBe("only");
    expect(pick({ en: "a", pt: "" }, "ptAO")).toBe("a");
    expect(pick({ en: "a", pt: "b" }, "ptAO")).toBe("b");
    expect(pick({ en: "a", pt: "b" }, "en")).toBe("a");
  });

  it("the unit, the step, every block, the hints and the solution's reason change language; the code does not", () => {
    const en = units("en");
    const pt = units("ptAO");
    expect(PILOT).toEqual(expect.arrayContaining(["u1-hello", "u5-functions", "u6-ownership", "u9-error-handling"]));
    expect(en.map((u) => u.id)).toEqual(PILOT);
    en.forEach((u, i) => {
      expect(pt[i].title).not.toBe(u.title);
      expect(pt[i].intro).not.toBe(u.intro);
      u.steps.forEach((s, k) => {
        const p = pt[i].steps[k];
        expect(p.title).not.toBe(s.title);
        if (s.kind === "challenge") {
          expect(p.instructions).not.toBe(s.instructions);
          expect(p.gabarito!.justification).not.toBe(s.gabarito!.justification);
          expect(p.hintTexts!.length).toBe(s.hintTexts!.length);
          expect([p.starter, p.gabarito!.solution]).toEqual([s.starter, s.gabarito!.solution]);
        } else s.blocks!.forEach((b, j) => "code" in b && expect((p.blocks![j] as { code: string }).code).toBe(b.code));
      });
    });
  });

  it("the course's presentation changes language too", () => {
    const pt = localizeCourse(COURSE, "ptAO");
    expect(localizeCourse(COURSE, "en").overview).toBe(COURSE.overview);
    for (const k of ["title", "summary", "overview"] as const) expect(pt[k], k).not.toBe(COURSE[k]);
    expect(pt.overview).toContain("## O que é o Rust");
  });

  it("a unit without Portuguese is the same in both languages", () => {
    /* every unit of the Rust course has its Portuguese now: this one is made without it */
    const en = { ...COURSE.units[0], pt: undefined, steps: [] };
    const u = localizeCourse({ ...COURSE, units: [en] }, "ptAO").units[0];
    expect([u.title, u.intro]).toEqual([en.title, en.intro]);
  });

  it("every unit of the Rust course opens with a lesson", () => {
    expect(PILOT).toEqual(COURSE.units.map((u) => u.id));
  });

  it("the Go units u1–u14 and udb1–udb6 open with a lesson, in both languages, and the rest keep their concepts", () => {
    const course = fromEmbedded(go as never, "go");
    const en = localizeCourse(course, "en");
    const pt = localizeCourse(course, "ptAO");
    const withLesson = en.units.filter((u) => u.steps[0].blocks?.length).map((u) => u.id);
    expect(withLesson).toEqual(["u1-hello", "u2-variables", "u3-control-flow", "u4-loops", "u5-functions",
      "u6-structs", "u7-interfaces", "u8-slices-maps", "u9-errors", "u10-concurrency",
      "udb1-connect-query", "udb2-transactions", "udb3-wal-pool", "udb4-n-plus-one", "udb5-pagination", "udb6-indexes",
      "u11-goroutines-waitgroup", "u12-channels", "u13-select-timeouts", "u14-shared-state"]);
    expect(pt.title).not.toBe(en.title);
    for (const id of withLesson) {
      const [u, p] = [en.units.find((x) => x.id === id)!, pt.units.find((x) => x.id === id)!];
      expect(p.title, id).not.toBe(u.title);
      expect(u.steps.filter((s) => s.kind === "challenge"), id).toHaveLength(3);
      expect(u.steps.some((s) => s.kind === "drill"), id).toBe(false);
    }
  });
});

describe("the lesson's shape", () => {
  it("what a challenge forbids counts in the code, not in a comment", () => {
    expect(forbidden("let a = b.clone();", [".clone()"])).toBe(".clone()");
    expect(forbidden("let a = b; // no .clone()", [".clone()"])).toBeNull();
    expect(forbidden('let u = "http://x"; a.clone()', [".clone()"])).toBe(".clone()");
    /* the same cases as tutor_core::lesson */
    for (const fine of [
      "let b = a; /* a.clone() /* nested */ .clone() */",
      'println!("no .clone() here");',
      'let t = r#"a "quoted" .clone()"#;',
      "let q = '\"'; // .clone()",
      "let e = '\\''; let u = '\\u{22}'; // .clone()",
    ])
      expect(forbidden(fine, [".clone()"]), fine).toBeNull();
    for (const used of [
      "let q = '\"'; let b = a.clone(); let r = '\"';",
      "fn f<'a>(x: &'a str) -> String { x.clone() }",
      'let t = r#"x"#; a.clone()',
      'let t = br"x"; a.clone()',
      "/* note */ a.clone()",
    ])
      expect(forbidden(used, [".clone()"]), used).toBe(".clone()");
  });

  it("has an index of its sections and a reading time", () => {
    const s = lesson("u6-ownership", "ptAO");
    expect(sections(s.blocks!).map((x) => x.title)).toContain("Porque é que o nome antigo deixa de servir");
    expect(readingMinutes(s.blocks!)).toBeGreaterThan(3);
    expect(readingMinutes([])).toBe(1);
  });

  it("code loses the newlines the TOML puts around it, not its indentation", () => {
    expect(codeText("\nfn main() {\n    x\n}\n")).toBe("fn main() {\n    x\n}");
  });

  it("the compiler's error comes without colours or cargo's own lines", () => {
    const raw = "\u001b[1m   Compiling student v0.1.0 (/tmp/x)\u001b[0m\n\u001b[31merror[E0382]\u001b[0m: borrow of moved value\n --> src/main.rs:4\nerror: could not compile `student` (bin) due to 1 previous error\n";
    expect(cleanError(raw)).toBe("error[E0382]: borrow of moved value\n --> src/main.rs:4");
  });
});

const view = (state: Partial<LessonView["state"]> = {}, canRun = true, over: Partial<LessonView> = {}): LessonView => {
  const st = { code: {}, runs: {}, answers: {}, frames: {}, fixed: {}, hints: 0, ...state };
  return {
    state: st, canRun, canExplain: false,
    codeOf: (b) => st.code[b.id] ?? ("code" in b ? b.code ?? "" : ""),
    t: (k, p) => LESSON_MESSAGES.en[k].replace(/\{(\w+)\}/g, (a, n) => String(p?.[n] ?? a)),
    esc: (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    md: (s) => MD(s), hl: (l) => l.replace(/&/g, "&amp;").replace(/</g, "&lt;"), ...over,
  };
};
let MD: (s: string) => string = (s) => `<p>${s}</p>`;

describe("the reader of the pilot units", () => {
  beforeEach(async () => {
    await bootApp();
    MD = (await import("../src/core")).mdFull;
  });

  for (const lang of ["en", "ptAO"] as const)
    for (const id of PILOT)
      it(`draws ${id} in ${lang} with well-formed markup`, () => {
        const s = lesson(id, lang);
        for (const canRun of [true, false]) {
          const html = lessonHtml(view({}, canRun), s.title, s.intro, s.blocks!);
          const el = document.createElement("div");
          el.innerHTML = html;
          const shape = (h: string) => h.replace(/ (hidden|disabled)(?=[ >])/g, "").replace(/=""/g, "");
          // the parser changed nothing: no tag left open, none crossing another (a `*` inside code does that)
          expect((el.innerHTML.match(/<[a-z]/g) ?? []).length).toBe((shape(html).match(/<[a-z]/g) ?? []).length);
          for (const inner of el.querySelectorAll("p, li, td, .lb-opt span")) expect(inner.textContent).not.toMatch(/\*\*|`|undefined/);
          expect(el.querySelectorAll("[data-lesson-block]").length).toBe(s.blocks!.length);
        }
      });
});

describe("the blocks", () => {
  const block = (b: BlockIn): Block => localizeBlock(b, "en");
  const html = (b: Block, v: LessonView) => {
    const el = document.createElement("div");
    el.innerHTML = lessonHtml(v, "T", "", [b]);
    return el;
  };
  const FAIL = block({ kind: "fail", id: "f", code: "let x;", error: "E0382", note: "read it", fixed: "let y;" });

  it("a failing program says so; how to read the error comes after seeing it, and an error is not hidden", () => {
    expect(html(FAIL, view()).textContent).toMatch(/Does not work: E0382/);
    expect(html(FAIL, view()).textContent).not.toMatch(/read it/);
    const el = html(FAIL, view({ runs: { f: { phase: "done", ok: false, stdout: "", error: "error[E0382] <here>" } } }));
    expect(el.querySelector(".lb-out.bad pre")!.textContent).toBe("error[E0382] <here>");
    expect(el.textContent).toMatch(/How to read it.*read it/s);
  });

  it("without a backend nothing runs: the course's proven output shows, and so does the reading of the error", () => {
    const run = block({ kind: "run", id: "r", code: "x", output: "42\n" });
    const el = html(run, view({}, false));
    expect(el.querySelector('[data-action="lb-run"]')).toBeNull();
    expect(el.querySelector("textarea")).toBeNull();
    expect(el.querySelector(".lb-out pre")!.textContent).toBe("42");
    expect(html(FAIL, view({}, false)).textContent).toMatch(/read it/);
  });

  it("an old course image is explained, not shown raw", () => {
    const el = html(FAIL, view({ runs: { f: { phase: "failed", why: "evaluation failed: GRADER_TOO_OLD: BAD_REQUEST: x" } } }));
    expect(el.querySelector(".lb-out")!.textContent).toMatch(/older evaluator/);
  });

  it("a question only explains itself once answered right", () => {
    const ask = block({ kind: "ask", id: "a", question: "Which?", options: ["one", "two"], answer: 1, why: "because" });
    expect(html(ask, view()).textContent).not.toMatch(/because/);
    expect(html(ask, view({ answers: { a: 0 } })).textContent).toMatch(/Not quite/);
    expect(html(ask, view({ answers: { a: 0 } })).textContent).not.toMatch(/because/);
    expect(html(ask, view({ answers: { a: 1 } })).textContent).toMatch(/Right.*because/s);
  });

  it("the memory shows where each variable points, and what moved or was freed points nowhere", () => {
    const el = document.createElement("div");
    el.innerHTML = memoryHtml(view(), { line: 1, note: "", stack: [{ name: "a", state: "moved", to: "t" }, { name: "b", value: "len 5", to: "t" }, { name: "c", state: "dropped" }], heap: [{ id: "t", value: "milho" }] });
    const slots = [...el.querySelectorAll(".lb-slot")].map((s) => s.textContent);
    expect(slots).toEqual(["amoved", "blen 5→ t", "cfreed"]);
    expect(el.querySelector(".lb-cell")!.textContent).toBe("tmilho");
  });

  it("the trace marks the line of its step", () => {
    const tr = lesson("u6-ownership").blocks!.find((b) => b.kind === "trace")!;
    const at = (i: number) => html(tr, view({ frames: { [tr.id]: i } }));
    expect(at(1).querySelector(".lb-l.on i")!.textContent).toBe("3");
    expect(at(0).querySelector<HTMLButtonElement>('[data-action="lb-frame"]')!.disabled).toBe(true);
    expect(at(3).querySelector(".lb-n")!.textContent).toBe("Step 4 of 4");
  });
});

describe("makeLessons (the use case)", () => {
  const b: Block = { kind: "fail", id: "f", code: "bad", error: "E", note: "n", fixed: "good" };
  const setup = (available = true) => {
    const waits: Array<(v: { ok: boolean; stdout: string; stderr: string }) => void> = [];
    const runProgram = vi.fn((_s: string, _c: string, _l: string) => new Promise<{ ok: boolean; stdout: string; stderr: string }>((ok) => waits.push(ok)));
    const changed = vi.fn();
    return { L: makeLessons({ gw: { available: () => available, runProgram }, changed }), runProgram, changed, waits };
  };

  it("runs what the learner wrote, and only once at a time", async () => {
    const { L, runProgram, waits } = setup();
    L.edit("s", b, "mine");
    const p = L.run("s", b, "rust");
    void L.run("s", b, "rust");
    expect(runProgram.mock.calls).toEqual([["s", "mine", "rust"]]);
    waits[0]({ ok: false, stdout: "", stderr: "   Compiling x\nerror: no" });
    await p;
    expect(L.state("s").runs.f).toEqual({ phase: "done", ok: false, stdout: "", error: "error: no" });
  });

  it("a result that arrives after the program changed is thrown away", async () => {
    const { L, waits } = setup();
    const p = L.run("s", b, "rust");
    L.toggleFixed("s", b);
    expect(L.codeOf("s", b)).toBe("good");
    waits[0]({ ok: false, stdout: "", stderr: "old" });
    await p;
    expect(L.state("s").runs.f).toBeUndefined();
    L.toggleFixed("s", b);
    expect(L.codeOf("s", b)).toBe("bad");
  });

  it("writing in a program forgets what ran before, and what was still running", async () => {
    const { L, waits } = setup();
    const p = L.run("s", b, "rust");
    waits[0]({ ok: false, stdout: "", stderr: "error: no" });
    await p;
    L.edit("s", b, "bad");
    expect(L.state("s").runs.f).toBeDefined();
    L.edit("s", b, "mine");
    expect(L.state("s").runs.f).toBeUndefined();
    const q = L.run("s", b, "rust");
    L.edit("s", b, "mine too");
    waits[1]({ ok: true, stdout: "old", stderr: "" });
    await q;
    expect(L.state("s").runs.f).toBeUndefined();
  });

  it("resetting gives the course's program back; nothing runs without a backend", async () => {
    const { L, runProgram } = setup(false);
    L.edit("s", b, "mine");
    L.reset("s", b);
    expect(L.codeOf("s", b)).toBe("bad");
    await L.run("s", b, "rust");
    expect(runProgram).not.toHaveBeenCalled();
  });

  it("a failure to run says why, and the block can run again", async () => {
    const L = makeLessons({ gw: { available: () => true, runProgram: async () => Promise.reject(new Error("no docker")) }, changed: () => undefined });
    await L.run("s", b, "rust");
    expect(L.state("s").runs.f).toEqual({ phase: "failed", why: "no docker" });
  });
});

/* eslint-disable @typescript-eslint/no-explicit-any */
let w: any;
let LM: any;
let calls: Array<[string, any]>;
const dtoStep = (s: any) => ({ ...s, lineComments: s.line_comments ?? [], placeholderPolicy: "shown", body: s.body ?? "", prompt: "", target: "", explanation: "", instructions: s.instructions ?? "", entry: s.entry ?? "", starter: s.starter ?? "", gabarito: undefined, tests: undefined });
const DTO = () => {
  const c = rust as any;
  return { id: "rust-beginner", language: "rust", category: "language", subject: "", title: c.title, level: "", summary: c.summary, overview: "", units: c.units.filter((u: any) => PILOT.includes(u.id)).map((u: any) => ({ ...u, concepts: "", steps: u.steps.map(dtoStep) })) };
};
const PLUGIN = [{ entry: { id: "rust", name: "Rust", version: "2.1.0", source: "x" }, manifest: { language: { id: "rust", name: "Rust", icon: "", extension: "rs", indent: "4" } }, error: null }];
let answer: (cmd: string, a: any) => unknown;

describe("the lesson in the Learning Track", () => {
  beforeEach(async () => {
    w = await bootApp();
    calls = [];
    answer = (cmd) => (cmd === "learn_run" ? { ok: true, stdout: "1500 1500\n", stderr: "" } : undefined);
    w.__TAURI__ = { core: { invoke: async (cmd: string, args: any) => {
      calls.push([cmd, args]);
      if (cmd === "plugin_list") return PLUGIN;
      if (cmd === "list_courses") return [{ id: "rust-beginner", language: "rust", category: "language", subject: "", title: "Rust", level: "", summary: "s" }];
      if (cmd === "get_course") return DTO();
      const r = answer(cmd, args);
      if (r === undefined) throw new Error("unexpected " + cmd);
      if (r instanceof Error) throw r;
      return r;
    } } };
    LM = await import("../src/features/learn");
    LM.course();
    Object.assign(LM.LTS, { lang: null, levels: [], cur: null, done: {} });
    LM.ltOnboard(1);
    await vi.waitFor(() => expect(calls.some(([c]) => c === "get_course")).toBe(true));
    LM.LTS.lang = "rust";
    LM.LTS.levels = ["intermediate"];
    await vi.waitFor(() => expect(LM.course().units.length).toBe(PILOT.length));
    document.getElementById("onb")!.classList.remove("show");
  });
  afterEach(() => {
    delete w.__TAURI__;
    w.LOCALE = "en";
    document.getElementById("onb")?.remove();
  });
  const at = (sel: string) => document.querySelector<HTMLElement>(sel)!;
  const click = (el: Element) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

  it("opens in a full-width reader, with its index, and «Continue» finishes it", () => {
    LM.ltOpen("c6-ownership");
    expect(at(".lt-read-only")).toBeTruthy();
    expect(document.getElementById("ed-ta")).toBeNull();
    expect(at(".lb header h2").textContent).toBe("One value, one owner");
    expect(document.querySelectorAll(".lb-toc button").length).toBeGreaterThan(4);
    click(at("#lt-go"));
    expect(LM.ltDone("c6-ownership")).toBe(true);
    expect(LM.LTS.cur).toBe("ch6-two-copies");
  });

  it("runs the learner's version of a program and redraws only its block", async () => {
    LM.ltOpen("c6-ownership");
    const other = at("#lb-move").firstElementChild;
    const ta = at("#lb-copy-run textarea") as HTMLTextAreaElement;
    ta.value = "fn main() {}";
    ta.dispatchEvent(new window.Event("input", { bubbles: true }));
    expect(document.contains(ta)).toBe(true);
    expect(at("#lb-copy-run .lb-hl").textContent).toBe("1fn main() {}");
    expect(at('#lb-copy-run [data-action="lb-reset"]').hidden).toBe(false);
    click(at('#lb-copy-run [data-action="lb-run"]'));
    await vi.waitFor(() => expect(at("#lb-copy-run .lb-out.ok pre")?.textContent).toBe("1500 1500"));
    expect(calls).toContainEqual(["learn_run", { stepId: "c6-ownership", code: "fn main() {}", language: "rust" }]);
    expect(at("#lb-move").firstElementChild).toBe(other);
  });

  it("the keyboard walks the memory without losing its place", () => {
    LM.ltOpen("c6-ownership");
    const next = () => [...document.querySelectorAll<HTMLElement>('#lb-move [data-action="lb-frame"]')][1];
    next().focus();
    click(next());
    expect(at("#lb-move .lb-n").textContent).toBe("Step 2 of 4");
    expect(document.activeElement).toBe(next());
    expect(at("#lb-move .lb-slot.moved b").textContent).toBe("shelf");
  });

  it("follows the IDE's language", () => {
    w.LOCALE = "ptAO";
    LM.ltOpen("c6-ownership");
    expect(at(".lb header h2").textContent).toBe("Um valor, um dono");
    expect(at(".lb-toc").textContent).toContain("Nesta lição");
    expect(at("#lb-move .lb-mem h4").textContent).toBe("Pilha");
  });

  it("a challenge shows what it asks, what it does not accept and its hints one at a time", async () => {
    LM.LTS.done["rust:c6-ownership"] = 1;
    LM.LTS.done["rust:ch6-two-copies"] = 1;
    LM.ltOpen("ch6-stamp");
    expect(at(".lt-kind").textContent).toContain("Complete");
    expect(at(".lb-aids").textContent).toContain("Not allowed here: clone to_owned to_string");
    expect(document.querySelectorAll(".lb-aids .hint").length).toBe(0);
    click(at('[data-action="lb-hint"]'));
    expect(document.querySelectorAll(".lb-aids .hint").length).toBe(1);
    click(at('[data-action="lb-hint"]'));
    expect(document.querySelector('[data-action="lb-hint"]')).toBeNull();

    answer = (cmd) => (cmd === "submit_step" ? new Error("ANSWER_FORBIDDEN: .clone()") : undefined);
    click(at("#lt-go"));
    await vi.waitFor(() => expect(at(".lt-card.bad")?.textContent).toContain("does not accept .clone()"));
    expect(LM.ltDone("ch6-stamp")).toBe(false);
  });

  it("the solution's reason comes in the IDE's language, only after passing", async () => {
    w.LOCALE = "ptAO";
    LM.LTS.done["rust:c6-ownership"] = 1;
    LM.ltOpen("ch6-two-copies");
    expect(at("#lt-res").textContent).not.toContain("porque sim");
    answer = (cmd) => (cmd === "submit_step" ? { correctness: { passed: true, summary: "", raw: "" }, gabarito: { solution: "x", time: "O(n)", space: "O(n)", justification: "because", justification_pt: "porque sim" } } : undefined);
    click(at("#lt-go"));
    await vi.waitFor(() => expect(at("#lt-res").textContent).toContain("porque sim"));
  });
});
