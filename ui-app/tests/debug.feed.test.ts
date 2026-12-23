/* O diário do «Debug assistant» (#pc-dbg, 2026-12-22): nasce das mudanças da sessão real, uma entrada por
   acontecimento, e a vista com sessão tem o diário à esquerda e a sessão/variáveis/próximos passos à direita. */
import { describe, expect, it } from "vitest";
import { feedMark, feedPush, feedStep } from "../src/features/debug/domain/feed";
import type { Session } from "../src/features/debug/domain/session";
import { assistEmpty, assistEnded, assistSession } from "../src/features/debug/ui/assist-view";

const ses = (o: Partial<Session> = {}): Session => ({
  id: "dbg-1", program: "/w/target/debug/app", status: "starting", stop: null, locals: [], stack: [], engine: "dap", adapter: "lldb-dap", ...o,
});
const stopAt = (line: number, reason = "breakpoint") => ({ stopped: true, reason, func: "app::main", file: "/w/src/main.rs", line, exited: false, exitCode: null });
const t = (k: string, p?: Record<string, string | number>) => k + (p ? JSON.stringify(p) : "");

describe("domain/feed — o diário da sessão", () => {
  it("começar, correr, parar, a mesma paragem não repete, outra paragem, fim", () => {
    let feed = feedPush([], feedStep(null, ses(), 1, ""));
    expect(feed.map((e) => e.key)).toEqual(["feedStart"]);
    expect(feed[0].params).toMatchObject({ program: "app", engine: "lldb-dap" });
    let mark = feedMark(ses());
    feed = feedPush(feed, feedStep(mark, ses({ status: "running" }), 2, ""));
    mark = feedMark(ses({ status: "running" }));
    const s1 = ses({ status: "stopped", stop: stopAt(3), locals: [{ name: "x", value: "1" }] });
    feed = feedPush(feed, feedStep(mark, s1, 3, ""));
    mark = feedMark(s1);
    expect(feedStep(mark, s1, 4, "")).toBeNull();
    const s2 = ses({ status: "stopped", stop: stopAt(5, "signal SIGABRT") });
    feed = feedPush(feed, feedStep(mark, s2, 5, ""));
    feed = feedPush(feed, feedStep(feedMark(s2), null, 6, "The program ended with code 0."));
    expect(feed.map((e) => `${e.kind}:${e.key}`)).toEqual(["look:feedStart", "run:feedRunning", "stop:feedAt", "evidence:feedPanic", "ok:feedEnded"]);
    expect(feed[2].params).toMatchObject({ func: "app::main", at: "main.rs:3", vars: 1 });
  });

  it("numa chaveta de fecho não há variáveis: o diário não conta os grupos Locals/Globals/Registers (2026-12-22)", () => {
    const end = ses({ status: "stopped", stop: stopAt(58, "step"), locals: [], scopes: [{ name: "Locals", value: "", type: "", reference: 1, changed: false, path: "m.Locals" }, { name: "Globals", value: "", type: "", reference: 2, changed: false, path: "m.Globals" }, { name: "Registers", value: "", type: "", reference: 3, changed: false, path: "m.Registers" }] });
    const e = feedStep(feedMark(ses({ status: "running" })), end, 1, "")!;
    expect(e.key).toBe("feedAtNoVars");
    expect(e.params.vars).toBe(0);
  });

  it("sem sessão antes nem depois, nada; o diário guarda só as últimas", () => {
    expect(feedStep(null, null, 1, "x")).toBeNull();
    let feed = feedPush([], null);
    for (let i = 0; i < 5; i++) feed = feedPush(feed, { kind: "run", key: "feedRunning", params: {}, at: i }, 3);
    expect(feed.map((e) => e.at)).toEqual([2, 3, 4]);
  });
});

describe("ui/assist-view — a disposição do protótipo", () => {
  it("sem sessão: o cartão e o botão de começar", () => {
    const h = assistEmpty(t as never, "<svg></svg>");
    expect(h).toContain('class="dbg-empty"');
    expect(h).toContain('data-action="start"');
  });

  it("parado: a faixa «agora», o diário, as variáveis e os próximos passos ligados", () => {
    const s = ses({ status: "stopped", stop: stopAt(3), locals: [{ name: "answer", value: "42" }], stops: 1 });
    const feed = [feedStep(null, s, 1000, "")!];
    const h = assistSession(t as never, t as never, s, feed, { codev: true, now: 2000, wall: Date.UTC(2026, 0, 1, 12, 0, 0) });
    expect(h).toMatch(/class="dbg dbg-live"><div class="dbg-feed"[^>]*><div class="dbg-focus">/);
    expect(h).toContain('<div class="df look">');
    expect(h).toContain("answer");
    for (const a of ["continue", "step", "step-into", "ask-explain", "stop"]) expect(h).toContain(`data-action="${a}"`);
    expect(h).not.toMatch(/disabled/);
    expect(h).not.toMatch(/style=/);
    /* ADR-0020 L3: «investiga daqui» só quando há um agente que pegue na sessão */
    expect(h).not.toContain("dbg-investigate");
    expect(assistSession(t as never, t as never, s, feed, { codev: true, investigate: true, now: 2000, wall: 0 })).toContain('data-action="dbg-investigate"');
    expect(assistSession(t as never, t as never, ses({ status: "running" }), [], { codev: true, investigate: true, now: 0, wall: 0 })).not.toContain("dbg-investigate");
  });

  it("a correr: os passos ficam desligados, o parar não", () => {
    const h = assistSession(t as never, t as never, ses({ status: "running" }), [], { codev: true, now: 0, wall: 0 });
    expect((h.match(/ disabled/g) || []).length).toBe(3);
    expect(h).not.toContain("ask-explain");
  });

  it("acabada: o diário fica, com começar outra e limpar; o painel só retoma o #pc-dbg sem `.dbg-live`", () => {
    const feed = [feedStep(feedMark(ses()), null, 1, "The program ended with code 0.")!];
    const h = assistEnded(t as never, feed, { now: 1, wall: 0 });
    expect(h).toContain("dbg-live");
    expect(h).toContain('<div class="df ok">');
    expect(h).toContain('data-action="start"');
    expect(h).toContain('data-action="dbg-feed-clear"');
    expect(assistEmpty(t as never, "")).not.toContain("dbg-live");
  });
});
