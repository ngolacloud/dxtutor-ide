import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, tabs as tabsApi, workspaceApi, store, toastSpy } from "./harness";

/* A1 — PairCode sharing (docs/v2/UI-AUDIT.md, items 1–2). The filter is on what is SENT:
   private files never reach the guest (snapshot, sync, view, tabs), .env and keys are always
   private, the host makes a tab or a folder private with a right-click, the guest mirrors
   only the shared tabs, and the tab bar says what is shared. A minimal channel stands in for
   the Tauri PairCode commands (pair_host/join/send) and events (pair-status/pair-msg). */

type Listener = (e: { payload: unknown }) => void;
let w: Window & Record<string, any>;
let PAIR: any; // a sessão da cadeia do bootApp (`services.pair`, U7p27)
let L: Record<string, Listener>;
let sent: Array<Record<string, any>>;

const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const last = (t: string) => [...sent].reverse().find((m) => m.t === t);
const status = (state: string) => L["pair-status"]({ payload: { state } });
const msg = (m: Record<string, unknown>) => L["pair-msg"]({ payload: JSON.stringify(m) });

beforeEach(async () => {
  vi.useFakeTimers();
  w = (await bootApp()) as Window & Record<string, any>;
  L = {};
  sent = [];
  w.__PAIRSIM__ = {
    T: { event: { listen: (n: string, f: Listener) => { L[n] = f; return Promise.resolve(); } } },
    inv: async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === "pair_host") return "dxp_token";
      if (cmd === "pair_join") return "Walter";
      if (cmd === "pair_send") sent.push(JSON.parse(String(args?.msg)));
      return null;
    },
    R: { user: "ana", name: "proj", root: null, git: false, disk: {}, info: {}, errors: [] },
    media: () => null,
  };
  await import("../src/pair.ts");
  PAIR = (await import("../src/app/services")).services.pair!;
});
afterEach(() => vi.useRealTimers());

it("its clocks run only during a session", async () => {
  const rest = vi.getTimerCount();
  PAIR.ui.start();
  await flush();
  status("connected");
  expect(vi.getTimerCount()).toBeGreaterThanOrEqual(rest + 2);
  status("ended");
  await flush();
  vi.advanceTimersByTime(10_000); // os avisos no ecrã saem
  expect(vi.getTimerCount()).toBeLessThanOrEqual(rest);
});

describe("the host shares everything but its private files", () => {
  it("never sends .env or key files, and a tab made private leaves the guest", async () => {
    const R = store().workspaceStore.root as string;
    store().workspaceStore.files[R + ".env"] = { content: "API_KEY=s3cret", orig: null };
    store().workspaceStore.files[R + "deploy/id_ed25519"] = { content: "KEY", orig: null };
    store().workspaceStore.files[R + "notes/plan.md"] = { content: "# plan", orig: null };
    PAIR.ui.start();
    await flush();
    status("connected");
    await flush();
    const snap = last("snap")!;
    expect(Object.keys(snap.files)).toContain(R + "notes/plan.md");
    expect(Object.keys(snap.files)).not.toContain(R + ".env");
    expect(Object.keys(snap.files)).not.toContain(R + "deploy/id_ed25519");
    expect(JSON.stringify(sent)).not.toContain("s3cret");

    // the host opens the note: it is a shared tab, marked, and the guest is told
    tabsApi().openPath(R + "notes/plan.md");
    vi.advanceTimersByTime(250);
    await flush();
    expect(last("tabs")!.tabs).toContain(R + "notes/plan.md");
    const tab = [...document.querySelectorAll("#tabs .tab")].find((t) => t.textContent!.includes("plan.md")) as HTMLElement;
    expect(tab.classList.contains("pair-shared")).toBe(true);
    expect(document.querySelector("#tabs .pair-legend")!.textContent).toMatch(/Shared with .* · 1 tab$/);

    // right-click → private: removed from the guest, from its tabs, and from the view it follows
    tab.dispatchEvent(new w.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    await flush();
    expect(last("files")!.del).toEqual([R + "notes/plan.md"]);
    expect(last("tabs")!.tabs).not.toContain(R + "notes/plan.md");
    vi.advanceTimersByTime(250);
    await flush();
    expect(last("view")!.path).toBeNull();
    const again = [...document.querySelectorAll("#tabs .tab")].find((t) => t.textContent!.includes("plan.md")) as HTMLElement;
    expect(again.classList.contains("pair-private")).toBe(true);
    expect(document.querySelector("#tabs .pair-legend")!.textContent).toMatch(/· 0 tabs$/);

    // edits to a private file are never synced
    store().workspaceStore.files[R + "notes/plan.md"].content = "# secret plan";
    workspaceApi().refresh(true);
    vi.advanceTimersByTime(200);
    await flush();
    expect(JSON.stringify(sent)).not.toContain("secret plan");
  });

  it("a guest driving cannot write private paths on the host", async () => {
    const R = store().workspaceStore.root as string;
    PAIR.ui.start();
    await flush();
    status("connected");
    await flush();
    msg({ t: "ctl", driver: "guest" }); // the host only accepts this back from a driving guest
    PAIR.driver = "guest";
    msg({ t: "files", set: { [R + ".env"]: "API_KEY=x" }, del: [] });
    await flush();
    expect(store().workspaceStore.files[R + ".env"]).toBeUndefined();
  });
});

describe("the guest mirrors only the shared tabs", () => {
  it("opens the host's shared tabs and closes a tab whose file stops being shared", async () => {
    const R = store().workspaceStore.root as string;
    await PAIR.ui.tab("join");
    (document.getElementById("pair-in") as HTMLTextAreaElement).value = "dxp_token";
    await PAIR.ui.join();
    status("connected");
    await flush();
    msg({ t: "hello", name: "Walter" });
    msg({ t: "snap", name: "proj", branch: "main", files: { [R + "a.rs"]: "a", [R + "b.rs"]: "b" }, orig: {}, driver: "host", view: null });
    await flush();
    msg({ t: "tabs", tabs: [R + "a.rs", R + "b.rs", R + "../etc/passwd"] });
    await flush();
    const titles = () => [...document.querySelectorAll("#tabs .tab .nm")].map((n) => n.textContent);
    expect(titles()).toEqual(["a.rs", "b.rs"]);
    expect(document.querySelector("#tabs .pair-legend")!.textContent).toMatch(/Shared by Walter · 2 tabs$/);
    msg({ t: "files", set: {}, del: [R + "b.rs"] });
    await flush();
    expect(titles()).toEqual(["a.rs"]);
  });

  it("every Source Control operation of the guest stops, and says whose machine the git is on", async () => {
    const R = store().workspaceStore.root as string;
    const { desktopPorts } = await import("../src/app/desktop");
    const { gitMerge, commitGit, commit, checkout, gfStart, gfFinish } = await import("../src/features/scm");
    const ran: string[] = [];
    const op = (name: string) => (): never => { ran.push(name); return null as never; };
    desktopPorts.scm = { commit: op("commit"), checkout: op("checkout"), gitMerge: op("gitMerge"), gfStart: op("gfStart"), gfFinish: op("gfFinish") };
    try {
      await PAIR.ui.tab("join");
      (document.getElementById("pair-in") as HTMLTextAreaElement).value = "dxp_token";
      await PAIR.ui.join();
      status("connected");
      await flush();
      msg({ t: "hello", name: "Walter" });
      msg({ t: "snap", name: "proj", branch: "main", files: { [R + "a.rs"]: "a" }, orig: {}, driver: "guest", view: null });
      await flush();
      const said = toastSpy();
      // all of them left `window` (the merge lost the old guard that way, in U7p3)
      const results = [commit("m"), commitGit("m"), checkout("main"), gitMerge("main"), gfStart("feature", "x"), gfFinish()];
      expect(results.some(Boolean)).toBe(false);
      expect(said).toHaveBeenCalledTimes(6);
      expect(new Set(said.mock.calls.flat()).size).toBe(1);
      expect(said.mock.calls[0][0]).toContain("Walter");
      expect(ran).toEqual([]);
      // the session ends: the port is asked again
      status("ended");
      await flush();
      gitMerge("main");
      expect(ran).toEqual(["gitMerge"]);
    } finally { delete desktopPorts.scm; }
  });

  it("drops a message that is not the protocol's, whole (ADR-0011 C3f)", async () => {
    const R = store().workspaceStore.root as string;
    await PAIR.ui.tab("join");
    (document.getElementById("pair-in") as HTMLTextAreaElement).value = "dxp_token";
    await PAIR.ui.join();
    status("connected");
    await flush();
    msg({ t: "snap", name: "proj", branch: "main", files: { [R + "a.rs"]: "a" }, orig: {}, driver: "host" });
    await flush();
    const said: string[] = [];
    const { services } = await import("../src/app/services"); // U7p20: o `log` saiu do window
    services.shell!.log = (_src: string, m: string) => { said.push(m); };
    // one file whose content is not text: nothing of the sync applies (before, "b.rs" became an object in the editor)
    msg({ t: "files", set: { [R + "a.rs"]: "changed", [R + "b.rs"]: { evil: 1 } }, del: [] });
    // a terminal line that is not text, and a frame that is not an image
    msg({ t: "term", text: { toString: "x" } });
    msg({ t: "vf", d: "javascript:alert(1)" });
    L["pair-msg"]({ payload: "not json" });
    await flush();
    expect(store().workspaceStore.files[R + "a.rs"].content).toBe("a");
    expect(store().workspaceStore.files[R + "b.rs"]).toBeUndefined();
    expect(said.filter((l) => /not a PairCode message/.test(l)).length).toBe(4);
  });
});

describe("the call lives in the side bar", () => {
  it("with no room in the side bar, the status item offers to show the call", async () => {
    PAIR.ui.start();
    await flush();
    status("connected");
    msg({ t: "hello", name: "Ana" });
    await flush();
    vi.advanceTimersByTime(800);
    // jsdom has no layout: the side bar has no size, as if it were hidden
    expect(document.getElementById("pair-dock")!.style.display).toBe("none");
    expect(document.getElementById("st-pair")!.textContent).toContain("show call");
    expect(document.documentElement.style.getPropertyValue("--pair-dock-h")).toBe("0px");
  });
});

describe("the shared terminal (ADR-0011 U7p23: through the terminal's port, not the window)", () => {
  const enter = (v: string) => {
    const c = document.getElementById("cmd") as HTMLInputElement;
    c.value = v;
    c.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  };
  const ran = (v: string) => [...document.querySelectorAll("#term .line")].some((l) => l.textContent === v);

  it("while the guest drives, the host's Enter runs nothing and the guest's command runs", async () => {
    const { newInput } = await import("../src/features/terminal");
    newInput();
    PAIR.ui.start();
    await flush();
    status("connected");
    await flush();
    enter("echo from-host-driving");
    expect(ran("from-host-driving")).toBe(true);
    PAIR.driver = "guest";
    enter("echo from-host-blocked");
    expect(ran("from-host-blocked")).toBe(false);
    msg({ t: "cmd", line: "echo from-guest" });
    await flush();
    expect(ran("from-guest")).toBe(true);
  });
});
