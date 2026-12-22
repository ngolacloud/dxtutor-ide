/* O que o programa depurado gasta: os troços, as anomalias, o ritmo das leituras e o pedido ao Co-Dev (2026-12-22). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cpuShare, fmtBytes, fmtDur, LIMITS, MAX_SAMPLES, meterEnd, meterResume, meterSample, meterStop, newMeter, series, sparkPoints, totals, type Meter, type Usage } from "../src/features/debug/domain/usage";
import { feedCost, feedFindings } from "../src/features/debug/domain/feed";
import { makeResourceMeter, PERIOD } from "../src/features/debug/application/resource-meter";
import { USAGE_MESSAGES } from "../src/features/debug/ui/usage-messages";
import { findingText, type TU } from "../src/features/debug/ui/usage-text";
import { lastFinding, legLine, resourceRows, totalLine } from "../src/features/debug/ui/usage-view";
import { foldSection } from "../src/features/debug/ui/pane-view";

const MB = 1024 * 1024;
const u = (o: Partial<Usage> = {}): Usage => ({ cpuMs: 0, mem: MB, memPeak: MB, diskRead: 0, diskWritten: 0, gpuMs: 0, npuMem: 0, npuMs: null, energyMj: 0, ...o });
const at = (line: number) => ({ func: "main", file: "/p/src/main.rs", line });
const tu: TU = (k, p = {}) => USAGE_MESSAGES.en[k].replace(/\{(\w+)\}/g, (_, n: string) => String(p[n] ?? `{${n}}`));
const kinds = (m: Meter) => m.findings.map((f) => f.kind);

describe("os troços", () => {
  it("cada um conta só o que correu entre duas paragens; parado não conta", () => {
    let m = meterStop(meterResume(newMeter(), 1000), 1200, u({ cpuMs: 100, mem: 4 * MB }), at(3));
    expect(m.legs[0]).toMatchObject({ from: null, to: at(3), ms: 200, cpuMs: 100, mem: 4 * MB });
    /* 10 s parado a ler variáveis */
    m = meterStop(meterResume(m, 11_200), 11_300, u({ cpuMs: 150, mem: 3 * MB, diskRead: 10 }), at(4));
    expect(m.legs[1]).toMatchObject({ from: at(3), to: at(4), ms: 100, cpuMs: 50, mem: -MB, disk: 10 });
    expect(m.ran).toBe(300);
  });
  it("uma leitura que falhou não inventa um custo, nem no troço seguinte", () => {
    let m = meterStop(meterResume(newMeter(), 0), 100, null, at(3));
    expect(m.legs).toEqual([]);
    m = meterStop(meterResume(m, 200), 300, u({ cpuMs: 9000 }), at(4));
    expect(m.legs).toEqual([]);
    expect(m.findings).toEqual([]);
  });
  it("anexado, o que o processo gastou antes não é desta sessão", () => {
    const m = meterStop(meterSample(meterResume(newMeter(true), 0), 100, u({ cpuMs: 90_000, mem: 900 * MB })), 200, u({ cpuMs: 90_010, mem: 900 * MB }), at(3));
    expect(m.legs[0]).toMatchObject({ cpuMs: 10, mem: 0 });
    expect(totals(m)).toMatchObject({ cpuMs: 10 });
    expect(kinds(m)).toEqual([]);
  });
  it("o fim conta até à última leitura", () => {
    const m = meterEnd(meterSample(meterResume(newMeter(), 0), 400, u({ cpuMs: 380, memPeak: 7 * MB })), 500);
    expect(m.legs[0]).toMatchObject({ to: null, ms: 400, cpuMs: 380 });
    expect(totals(m)).toMatchObject({ ms: 500, peak: 7 * MB });
    expect(totals(newMeter())).toBeNull();
  });
  it("as leituras não crescem sem fim", () => {
    let m = meterResume(newMeter(), 0);
    for (let i = 1; i < 2000; i++) m = meterSample(m, i * 400, u({ cpuMs: i }));
    expect(m.samples.length).toBeLessThanOrEqual(MAX_SAMPLES);
    expect(totals(m)!.cpuMs).toBe(1999);
  });
});

describe("as anomalias", () => {
  const leg = (ms: number, o: Partial<Usage>) => meterStop(meterResume(newMeter(), 0), ms, u(o), at(3));
  it("um programa normal não dá nenhuma", () => expect(kinds(leg(300, { cpuMs: 200, mem: 12 * MB, diskRead: MB }))).toEqual([]));
  it("uma alocação grande, um núcleo cheio, muito disco, a GPU cheia", () => {
    expect(kinds(leg(300, { mem: LIMITS.jump }))).toEqual(["memJump"]);
    expect(kinds(leg(3000, { cpuMs: 2900 }))).toEqual(["cpuHot"]);
    expect(kinds(leg(300, { cpuMs: 100, diskWritten: LIMITS.disk }))).toEqual(["diskHeavy"]);
    expect(kinds(leg(3000, { cpuMs: 400, gpuMs: 2950 }))).toEqual(["gpuHot"]);
  });
  it("à espera só se diz no fim do troço", () => {
    const running = meterSample(meterResume(newMeter(), 0), 5000, u({ cpuMs: 3 }));
    expect(kinds(running)).toEqual([]);
    expect(kinds(meterStop(running, 5100, u({ cpuMs: 3 }), at(4)))).toEqual(["waiting"]);
  });
  it("a memória que só sobe aparece com o programa a correr, uma só vez", () => {
    let m = meterResume(newMeter(), 0);
    for (let i = 1; i <= 12; i++) m = meterSample(m, i * 400, u({ mem: i * 10 * MB, cpuMs: i * 100 }));
    expect(kinds(m)).toEqual(["memGrowth"]);
    expect(m.findings[0].n.mem).toBe(120 * MB);
    /* a que sobe e desce não */
    let ok = meterResume(newMeter(), 0);
    for (let i = 1; i <= 12; i++) ok = meterSample(ok, i * 400, u({ mem: (i % 2 ? 90 : 20) * MB, cpuMs: i * 100 }));
    expect(kinds(ok)).toEqual([]);
  });
  it("o mesmo breakpoint cada vez com mais memória", () => {
    let m = newMeter();
    for (let i = 0; i < 5; i++) m = meterStop(meterResume(m, i * 100), i * 100 + 20, u({ mem: (10 + i * 3) * MB }), at(7));
    expect(kinds(m)).toEqual(["memGrowth"]);
    /* 40 MB por volta: a 1.ª é uma alocação grande; depois é a mesma fuga, dita uma vez */
    let big = newMeter();
    for (let i = 0; i < 7; i++) big = meterStop(meterResume(big, i * 100), i * 100 + 20, u({ mem: (10 + i * 40) * MB }), at(7));
    expect(kinds(big)).toEqual(["memJump", "memGrowth"]);
    expect(lastFinding(tu, big, true)).toContain("1 more in the Debug assistant");
    expect(findingText(tu, m.findings[0]).evidence).toBe("+12 MB over 5 stops at main (main.rs:7), higher each time.");
  });
});

describe("as séries e a vista", () => {
  const m = meterStop(meterSample(meterResume(newMeter(), 0), 500, u({ cpuMs: 250, mem: 2 * MB })), 1000, u({ cpuMs: 750, mem: 5 * MB, memPeak: 9 * MB, diskRead: 4096, gpuMs: null }), at(3));
  it("CPU em % de um núcleo, memória em bytes, null para o que não se mede", () => {
    expect(series(m, "cpu")!.points.map((p) => p.v)).toEqual([50, 100]);
    expect(series(m, "mem")).toMatchObject({ now: 5 * MB, max: 9 * MB });
    expect(series(m, "gpu")).toBeNull();
    expect(sparkPoints(series(m, "cpu")!, 100, 20)).toEqual([[0, 10], [100, 0]]);
  });
  it("dois passos quase juntos não dão um ritmo absurdo", () => {
    const s = meterStop(meterResume(m, 2000), 2001, u({ cpuMs: 760, mem: 5 * MB }), at(4));
    expect(series(s, "cpu")!.max).toBe(100);
    expect(cpuShare(s.legs[1])).toBeNull();
    expect(legLine(tu, s.legs[1])).toContain("CPU 10 ms");
  });
  it("diz o que não se usou e o que não se mede, sem estilos no markup", () => {
    const d = document.createElement("div"); d.innerHTML = resourceRows(tu, m, null);
    const text = (k: string) => d.querySelector(`[data-res="${k}"]`)!.textContent;
    expect(text("cpu")).toBe("CPU100%750 ms total");
    expect(text("gpu")).toContain("not measured here");
    expect(text("npu")).toContain("not used");
    expect(d.innerHTML).not.toContain("style=");
    expect(resourceRows(tu, null, "gdb")).toContain("lldb-dap");
    expect(resourceRows(tu, null, "remote")).toContain("container");
    expect(totalLine(tu, m)).toContain("memory peak 9 MB");
    expect(totalLine(tu, null)).toBe("");
  });
  it("a anomalia oferece o Co-Dev só quando existe, e o diário recebe-a com o custo da paragem", () => {
    const h = meterStop(meterResume(newMeter(), 0), 3000, u({ cpuMs: 2900 }), at(3));
    expect(lastFinding(tu, h, true)).toContain('data-action="dbg-optimise" data-on="0"');
    expect(lastFinding(tu, h, false)).not.toContain("dbg-optimise");
    expect(feedFindings(0, h, 1)).toHaveLength(1);
    expect(feedFindings(1, h, 1)).toHaveLength(0);
    const e = { kind: "stop" as const, key: "feedAt", params: {}, at: 1 };
    expect(feedCost(e, h)!.leg).toBe(h.legs[0]);
    expect(feedCost(e, meterResume(h, 1))!.leg).toBeUndefined();
  });
  it("os números lêem-se", () => {
    expect([0, 1023, 1536, 48.2 * MB, 230 * MB].map(fmtBytes)).toEqual(["0 B", "1023 B", "1.5 KB", "48.2 MB", "230 MB"]);
    expect([0.2, 120, 3210, 75_000].map(fmtDur)).toEqual(["<1 ms", "120 ms", "3.2 s", "1 min 15 s"]);
  });
  it("uma secção fechada guarda o título, a contagem e larga o corpo", () => {
    const html = '<div class="scm-grp">Watch<span class="cnt">2</span></div><p>corpo</p>';
    expect(foldSection("watch", html, true, "")).not.toContain("corpo");
    expect(foldSection("watch", html, true, "")).toContain('<span class="cnt">2</span>');
    expect(foldSection("watch", html, false, "")).toContain("corpo");
  });
});

describe("o ritmo das leituras", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const make = (usage?: (id: string) => Promise<Usage | null>) => makeResourceMeter({ dbg: { usage } as never, clock: () => Date.now(), changed: () => undefined });
  it("lê a correr, pára na paragem e no fim", async () => {
    const read = vi.fn(async () => u({ cpuMs: 1 })), r = make(read);
    r.begin("s", { attached: false, off: null }); r.running();
    await vi.advanceTimersByTimeAsync(PERIOD * 3);
    expect(read).toHaveBeenCalledTimes(3);
    await r.stopped(at(3));
    await vi.advanceTimersByTimeAsync(PERIOD * 5);
    expect(read).toHaveBeenCalledTimes(4);
    r.running(); r.end();
    await vi.advanceTimersByTimeAsync(PERIOD * 5);
    expect(read).toHaveBeenCalledTimes(4);
    expect(r.state().meter!.legs[0].to).toEqual(at(3));
  });
  it("uma leitura que chega depois da paragem é deitada fora", async () => {
    let free: (x: Usage) => void = () => undefined;
    const read = vi.fn().mockImplementationOnce(() => new Promise((ok) => { free = ok; })).mockResolvedValue(u({ cpuMs: 5 }));
    const r = make(read as never);
    r.begin("s", { attached: false, off: null }); r.running();
    await vi.advanceTimersByTimeAsync(PERIOD);
    await r.stopped(at(3));
    free(u({ cpuMs: 99_999 }));
    await vi.advanceTimersByTimeAsync(PERIOD);
    expect(r.state().meter!.samples.map((s) => s.u.cpuMs)).toEqual([5]);
  });
  it("gdb, contentores e processos de fora dizem porque não se medem; um erro não estraga a depuração", async () => {
    const g = make(); g.begin("s", { attached: false, off: null }); expect(g.state()).toEqual({ meter: null, off: "gdb" });
    const c = make(async () => null); c.begin("s", { attached: true, off: null }); c.running(); await c.stopped(at(3)); expect(c.state().off).toBe("remote");
    const e = make(async () => { throw new Error("gone"); }); e.begin("s", { attached: false, off: null }); e.running(); await e.stopped(at(3)); expect(e.state().meter!.legs).toEqual([]);
  });
});
