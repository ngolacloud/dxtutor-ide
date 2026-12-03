// D1: o F5 encontra o programa (o backend lista e constrói: Cargo em subpastas e workspaces, Go, executáveis) e, sem
// depurador, o painel diz o que instalar neste sistema.
import { describe, expect, it } from "vitest";
import { makeDebugEngine } from "../src/features/debug/application/debug-engine";
import type { DebugPort, DebugTarget } from "../src/features/debug/application/ports";
import { toolsNotice, type HostCaps } from "../src/features/debug/domain/caps";
import type { Session } from "../src/features/debug/domain/session";
import { toolsNoticeHtml } from "../src/features/debug/ui/tools-view";
import { DEBUG_TOOLS_MESSAGES, type DebugToolsKey } from "../src/features/debug/ui/tools-messages";
import { tauriDebug } from "../src/features/debug/infrastructure/tauri";

const T = (id: string, label: string, program: string, build: string[] | null = ["cargo", "build", "-p", label]): DebugTarget => ({ id, kind: "cargo", label, program, cwd: "/root", build });
const HOST = (o: Partial<HostCaps> = {}): HostCaps => ({ available: false, adapter: null, engine: null, note: "", timeTravel: { available: false, reason: "no-rr", perfEventParanoid: 1 }, ...o });

function harness(o: { targets?: DebugTarget[] | Error; build?: { ok: boolean; out: string }; available?: boolean; picks?: Array<string | null>; typed?: string | null; host?: () => HostCaps } = {}) {
  const calls: Array<[string, unknown[]]> = [];
  const messages: string[] = [];
  let session: Session | null = null;
  let hostAsked = 0;
  const picks = [...(o.picks ?? [])];
  const asked: string[] = [];
  const chosen: string[][] = [];
  const dbg: DebugPort = {
    available: async () => o.available ?? true,
    capabilities: async () => { hostAsked++; return (o.host ?? (() => HOST()))(); },
    targets: async (root) => { calls.push(["targets", [root]]); if (o.targets instanceof Error) throw o.targets; return o.targets ?? []; },
    build: async (root, id) => { calls.push(["build", [root, id]]); return o.build ?? { ok: true, out: "" }; },
    launch: async (...a) => { calls.push(["launch", a]); },
    breakAt: async () => 1,
    run: async () => ({ stopped: false, reason: "exited", func: "", file: "", line: 0, exited: true, exitCode: 0 }),
    cont: async () => ({ stopped: false, reason: "", func: "", file: "", line: 0, exited: true, exitCode: 0 }),
    step: async () => ({ stopped: false, reason: "", func: "", file: "", line: 0, exited: true, exitCode: 0 }),
    locals: async () => [],
    stack: async () => [],
    stop: async () => undefined,
  };
  const engine = makeDebugEngine({
    store: { session: () => session, setSession: (s) => { session = s; }, breakpoints: () => new Set(), hydrate: () => undefined, save: () => undefined, setMessage: (m) => messages.push(m) },
    dbg,
    workspace: { root: () => "/root", fsRoot: () => "/R/", content: () => null, keys: () => [], exec: async () => { calls.push(["exec", []]); return { ok: true, out: "" }; } },
    editor: { currentTab: () => null, openPath: () => undefined, paintEd: () => undefined },
    shell: { goPane: () => undefined, setPanelTab: () => undefined },
    picker: { choose: async (title, items) => { chosen.push([title, ...items]); return picks.shift() ?? null; }, ask: async (title) => { asked.push(title); return o.typed ?? null; } },
    view: { refresh: () => undefined },
    notifier: { toast: () => undefined },
    newId: () => "S1",
    copy: (k, p) => (p ? `${k}:${Object.values(p).join("|")}` : k),
  });
  return { engine, calls, messages, asked, chosen, hostAsked: () => hostAsked };
}
const launched = (calls: Array<[string, unknown[]]>) => calls.filter((c) => c[0] === "launch").map((c) => c[1][1]);

describe("o F5 encontra o programa (D1)", () => {
  it("um só programa: o backend constrói-o pelo id e o depurador lança o executável dele", async () => {
    const h = harness({ targets: [T("cargo:crates/app/Cargo.toml:app", "app · crates/app", "/tmp/tgt/debug/app")] });
    await h.engine.startDebug();
    expect(h.calls.map((c) => c[0])).toEqual(["targets", "build", "launch"]);
    expect(h.calls[1][1]).toEqual(["/root", "cargo:crates/app/Cargo.toml:app"]);
    expect(launched(h.calls)).toEqual(["/tmp/tgt/debug/app"]);
    expect(h.messages).toContain("building:cargo build -p app · crates/app");
  });

  it("vários: a pessoa escolhe pelo nome; cancelar não constrói nada", async () => {
    const ts = [T("a", "server", "/t/server"), T("b", "./cmd/cli", "/t/cli", null)];
    const h = harness({ targets: ts, picks: ["./cmd/cli"] });
    await h.engine.startDebug();
    expect(h.chosen).toEqual([["whichProgram", "server", "./cmd/cli"]]);
    expect(h.calls.map((c) => c[0])).toEqual(["targets", "launch"]); // um executável já feito não se constrói
    expect(launched(h.calls)).toEqual(["/t/cli"]);

    const c = harness({ targets: ts, picks: [null] });
    await c.engine.startDebug();
    expect(c.calls.map((x) => x[0])).toEqual(["targets"]);
  });

  it("um build que falha diz o comando e o fim da saída, e não lança", async () => {
    const h = harness({ targets: [T("a", "app", "/t/app")], build: { ok: false, out: "error[E0425]: cannot find value `x`" } });
    await h.engine.startDebug();
    expect(launched(h.calls)).toEqual([]);
    expect(h.messages.pop()).toBe("buildFailedCmd:cargo build -p app|error[E0425]: cannot find value `x`");
  });

  it("nada para depurar na pasta: pergunta o caminho, a dizer que não encontrou nada", async () => {
    const h = harness({ targets: [], typed: "out/prog" });
    await h.engine.startDebug();
    expect(h.asked).toEqual(["exePathNone"]);
    expect(launched(h.calls)).toEqual(["/root/out/prog"]);
  });

  it("sem depurador: pergunta outra vez ao host (pode ter sido instalado) e diz para ver o aviso", async () => {
    const h = harness({ available: false });
    await h.engine.host();
    await h.engine.startDebug();
    expect(h.hostAsked()).toBe(2);
    expect(h.messages.pop()).toBe("noDebugger");
    expect(h.calls).toEqual([]);
  });
});

describe("o aviso de depurador em falta (D1)", () => {
  const t = (k: DebugToolsKey) => DEBUG_TOOLS_MESSAGES.en[k];
  const apt = [{ tool: "lldb-dap", manager: "apt", command: "sudo apt install lldb" }, { tool: "gdb", manager: "apt", command: "sudo apt install gdb" }];

  it("com o lldb-dap não há aviso; sem host (browser) também não", () => {
    expect(toolsNotice(HOST({ available: true, adapter: "lldb-dap", adapterPath: "/x/lldb-dap-18" }))).toBe(null);
    expect(toolsNotice(null)).toBe(null);
  });

  it("sem nenhum: os dois comandos deste sistema, com «Copy» e «Check again»", () => {
    const n = toolsNotice(HOST({ install: apt }))!;
    expect(n.level).toBe("none");
    const el = document.createElement("div");
    el.innerHTML = toolsNoticeHtml(t, n);
    expect(el.querySelector("b")!.textContent).toBe("No debugger found");
    expect([...el.querySelectorAll(".dbg-inst code")].map((c) => c.textContent)).toEqual(["sudo apt install lldb", "sudo apt install gdb"]);
    expect([...el.querySelectorAll('[data-action="dbg-copy-cmd"]')].map((b) => b.getAttribute("data-on"))).toEqual(["sudo apt install lldb", "sudo apt install gdb"]);
    expect(el.querySelector('[data-action="dbg-recheck"]')).toBeTruthy();
  });

  it("só com o gdb: diz o que o lldb-dap acrescenta e só o comando dele", () => {
    const n = toolsNotice(HOST({ engine: "gdb", gdbPath: "/usr/bin/gdb", install: apt.slice(0, 1) }))!;
    expect(n).toEqual({ level: "gdb-only", hints: apt.slice(0, 1) });
    expect(toolsNoticeHtml(t, n)).toContain("lldb-dap not found: sessions use gdb");
  });

  it("um sistema sem gestor conhecido: diz o nome do pacote", () => {
    const html = toolsNoticeHtml(t, toolsNotice(HOST())!);
    expect(html).toContain("the package is usually called lldb");
  });
});

describe("o adaptador Tauri (D1)", () => {
  it("pede os programas e o build pelo id; no browser não há programas", async () => {
    const seen: Array<[string, unknown]> = [];
    const inv = (async (cmd: string, a: unknown) => { seen.push([cmd, a]); return cmd === "debug_targets" ? [] : { ok: true, out: "" }; }) as never;
    const d = tauriDebug(inv, () => true);
    await d.targets!("/p");
    await d.build!("/p", "go:example.com/x");
    expect(seen).toEqual([["debug_targets", { root: "/p" }], ["debug_build", { root: "/p", id: "go:example.com/x" }]]);
    expect(await tauriDebug(inv, () => false).targets!("/p")).toEqual([]);
  });
});
