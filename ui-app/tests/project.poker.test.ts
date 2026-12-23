import { afterEach, describe, expect, it, vi } from "vitest";
import { parsePeerMsg, type PokerMsg } from "../src/app/pair-protocol";
import { makePoker } from "../src/features/project/application/poker";
import { estimate, revealed, similar, type Round } from "../src/features/project/domain/poker";
import type { Issue } from "../src/features/project/domain/types";
import { drawPoker, renderPoker } from "../src/features/project/ui/poker-view";

/* ADR-0018 G5b — planning poker. The owner's decision: over PairCode, with the votes hidden until both have voted;
 * alone, the person estimates and the similar issues help. Two rounds talk here through the real parser. */

const issue = (over: Partial<Issue> = {}): Issue =>
  ({ key: "P-1", title: "Login with the bank card", description: "why", acceptance: [{ text: "Given a card", done: false }], kind: "story", epic: "", component: "", scope: [], state: "todo", points: null, updated: 0, ...over }) as Issue;

function table() {
  const wire: Array<{ from: string; m: PokerMsg }> = [];
  let live = true, n = 0;
  const saved: Array<[string, number]> = [];
  const ended: Array<[string, number | null]> = [];
  const queue: Array<() => void> = [];
  const side = (me: "host" | "guest", save = async (k: string, p: number) => { saved.push([k, p]); return true; }) => makePoker({
    session: () => (live ? { me, peer: me === "host" ? "Ana" : "Rui" } : null),
    send: (m) => { wire.push({ from: me, m }); const got = parsePeerMsg(JSON.stringify(m)) as PokerMsg; queue.push(() => (me === "host" ? guest : host).receive(got)); },
    save, changed: () => undefined, ended: (k, p) => ended.push([k, p]), newId: () => `r${++n}`,
  });
  const host = side("host"), guest = side("guest");
  const flush = () => { while (queue.length) queue.shift()!(); };
  return { host, guest, wire, saved, ended, flush, drop: () => { live = false; host.sessionChanged(); guest.sessionChanged(); }, values: () => wire.filter((x) => x.m.k === "value").length };
}

describe("two people vote", () => {
  it("no value leaves either machine before both have voted, whoever votes first", () => {
    for (const first of ["host", "guest"] as const) {
      const t = table();
      t.host.open(issue()); t.flush();
      expect(t.guest.round()?.topic).toMatchObject({ key: "P-1", criteria: ["Given a card"] });
      t[first].pick("5"); t.flush();
      expect(t.values()).toBe(0);
      expect(t[first === "host" ? "guest" : "host"].round()).toMatchObject({ peerVoted: true, theirs: null });
      t[first === "host" ? "guest" : "host"].pick("8"); t.flush();
      expect(revealed(t.host.round()!) && revealed(t.guest.round()!)).toBe(true);
      expect([t.host.round()!.mine, t.host.round()!.theirs]).toEqual([t.guest.round()!.theirs, t.guest.round()!.mine]);
    }
  });

  it("both at the same moment still reveal", () => {
    const t = table();
    t.host.open(issue()); t.flush();
    t.host.pick("3"); t.guest.pick("3"); t.flush();
    expect(t.host.round()).toMatchObject({ mine: "3", theirs: "3", final: "3" });
    expect(t.guest.round()).toMatchObject({ mine: "3", theirs: "3" });
    expect(t.values()).toBe(2);
  });

  it("a vote changes until the other one is in, and the last card is the one sent", () => {
    const t = table();
    t.host.open(issue()); t.flush();
    t.host.pick("3"); t.host.pick("13"); t.flush();
    t.guest.pick("5"); t.flush();
    expect(t.guest.round()?.theirs).toBe("13");
    t.guest.pick("1"); t.flush();
    expect(t.guest.round()?.mine).toBe("5");
  });

  it("different votes save nothing until the host chooses; the guest hears the result", async () => {
    const t = table();
    t.host.open(issue()); t.flush(); t.host.pick("3"); t.guest.pick("8"); t.flush();
    await t.host.save(); expect(t.saved).toEqual([]);
    t.guest.pick("8"); await t.guest.save(); expect(t.saved).toEqual([]);
    t.host.pick("5"); await t.host.save(); t.flush();
    expect(t.saved).toEqual([["P-1", 5]]); expect(t.ended).toEqual([["P-1", 5]]);
    expect(t.host.round()).toBeNull(); expect(t.guest.round()).toBeNull();
  });

  it("voting again is a new round: a late card of the old one does not count", () => {
    const t = table();
    t.host.open(issue()); t.flush(); t.host.pick("3"); t.guest.pick("8"); t.flush();
    t.host.again(); t.host.receive({ t: "poker", k: "value", id: "r1", v: "21" }); t.host.receive({ t: "poker", k: "voted", id: "r1" });
    expect(t.host.round()).toMatchObject({ mine: null, peerVoted: false, theirs: null });
    t.flush(); expect(t.guest.round()).toMatchObject({ mine: null, theirs: null });
  });

  it("a value that comes before my vote is not kept; the guest cannot open or end the host's vote", () => {
    const t = table();
    t.host.open(issue()); const id = t.host.round()!.id;
    t.host.receive({ t: "poker", k: "value", id, v: "21" });
    expect(t.host.round()?.theirs).toBeNull();
    t.host.receive({ t: "poker", k: "open", id: "x", key: "P-9", title: "t", description: "", criteria: [] });
    expect(t.host.round()?.topic.key).toBe("P-1");
    t.guest.open(issue()); expect(t.guest.round()).toBeNull();
  });

  it("the guest leaving, or the session dropping, leaves the host to estimate alone", () => {
    const a = table();
    a.host.open(issue()); a.flush(); a.guest.close(); a.flush();
    expect(a.host.round()).toMatchObject({ peer: null, left: "Ana" });
    a.host.pick("5"); expect(estimate(a.host.round()!)).toBe(5);
    const b = table();
    b.host.open(issue()); b.flush(); b.drop();
    expect(b.host.round()?.left).toBe("Ana"); expect(b.guest.round()).toBeNull();
  });

  it("the Project refusing the estimate keeps the vote open", async () => {
    const save = vi.fn(async () => false);
    const p = makePoker({ session: () => null, send: () => undefined, save, changed: () => undefined, ended: () => undefined, newId: () => "r" });
    p.open(issue()); p.pick("?"); await p.save(); expect(save).not.toHaveBeenCalled();
    p.pick("8"); await p.save(); expect(save).toHaveBeenCalledWith("P-1", 8); expect(p.round()).not.toBeNull();
  });
});

describe("the similar issues", () => {
  const done = (key: string, over: Partial<Issue>) => issue({ key, title: "Other", state: "done", points: 3, ...over });
  it("are finished and estimated, by component, files and title; the kind alone is not a likeness", () => {
    const all = [
      issue({ component: "auth", scope: ["src/login.rs"] }),
      done("P-2", { component: "auth" }), done("P-3", { title: "Lógin of the bank" }), done("P-4", {}),
      done("P-5", { component: "auth", points: null }), done("P-6", { component: "auth", state: "review" }), done("P-7", { scope: ["src/login.rs"] }),
    ];
    expect(similar(all, "P-1").map((i) => i.key)).toEqual(["P-3", "P-2", "P-7"]);
    expect(similar(all, "nope")).toEqual([]);
  });
});

describe("the dialog", () => {
  afterEach(() => document.getElementById("pj-poker")?.remove());
  const round = (over: Partial<Round> = {}): Round => ({ id: "r", topic: { key: "P-1", title: "<img src=x>", description: "", criteria: ["<b>c</b>"] }, role: "host", peer: "Ana", mine: "3", peerVoted: false, theirs: null, final: null, left: null, ...over });
  const el = (r: Round, like: Issue[] = []) => { const d = document.createElement("div"); d.innerHTML = renderPoker(r, like); return d; };

  it("never draws the other card, nor the history, before the reveal", () => {
    const d = el(round({ mine: null, peerVoted: true, theirs: "21" }), [issue({ key: "P-2", points: 8 })]);
    expect(d.querySelector(".pj-pk-votes")?.textContent).not.toContain("21");
    expect(d.querySelector(".pj-pk-like")).toBeNull(); expect(d.querySelector("img, li b")).toBeNull();
  });
  it("the host saves; the guest does not", () => {
    const open = { peerVoted: true, theirs: "3" as const, final: "3" as const };
    const save = el(round(open)).querySelector<HTMLButtonElement>('[data-action="pj-poker-save"]')!;
    expect(save.disabled).toBe(false); expect(save.textContent).toContain("3");
    const g = el(round({ ...open, role: "guest" }));
    expect(g.querySelector('[data-action="pj-poker-save"]')).toBeNull(); expect(g.querySelectorAll(".pj-pk-card:not(:disabled)")).toHaveLength(0);
  });
  it("keeps the focus on the card, and Escape closes", () => {
    const close = vi.fn();
    drawPoker(round({ peer: null, mine: null }), [], close);
    (document.querySelector('.pj-pk-card[data-on="5"]') as HTMLElement).focus();
    drawPoker(round({ peer: null, mine: "5" }), [], close);
    expect((document.activeElement as HTMLElement).dataset.on).toBe("5");
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(close).toHaveBeenCalledTimes(1);
    drawPoker(null, [], close); expect(document.querySelector("#pj-poker.show")).toBeNull();
  });
});
