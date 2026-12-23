/* ═══════════ feature `debug` — application: a sessão de depuração (ADR-0002, Fase 3) ═══════════
   Puros face ao mundo: recebem as capacidades por portas (`DebugDeps`) e dependem só de
   `domain/`. Sem DOM, sem `window`, sem Tauri.

   ADR-0006, R4 — depuração real pelo gdb do backend. «Start debugging» (F5): escolhe o programa
   (num projecto Cargo, `cargo build` e o binário em `target/debug/`, perguntando qual se houver
   vários; noutro projecto, o caminho do executável), lança o gdb na pasta, põe os breakpoints
   do gutter e corre. Quando pára, a vista abre o ficheiro na linha e mostra as variáveis locais
   e a pilha que o gdb dá; Continue/Step over/Step into/Stop seguem para o gdb. Um breakpoint
   acrescentado durante a sessão vai para o gdb assim que ele esteja parado. Sem gdb, di-lo (com
   o que instalar); nada é simulado. Uma operação de cada vez (o gdb é sequencial). */

import { makeResourceMeter } from "./resource-meter";
import { makeAgentDriver } from "./agent-driver";
import { launchedBy } from "../domain/agent-runs";
import { hoverExpression, hoverText, pythonField } from "../domain/hover";
import { bpKey, bpLine, bpPath } from "../domain/breakpoints";
import { cargoTargets, fsKeyFor, relOf, type Session, type Stop } from "../domain/session";
import { bpActive, isPlain, sessionMarkdown, specsFor, type BpMeta, type VarNode, type Watch } from "../domain/dap";
import { timeTravelWhy, type HostCaps } from "../domain/caps";
import { firstUserFrame, isUserFrame } from "../domain/frames";
import { failureAt, isPanicStop, panicText, parsePanic } from "../domain/exception";
import { makeOutputCleaner } from "../domain/output";
import { historyStep, remember, testArgs, testErrors, testPicks, type ConsoleLine, type TestPick } from "../domain/console";
import { addMark, expressionOf, writeMarks } from "../domain/replay";
import type { AttachTarget, DebugDeps, DebugEngine, DebugSettings, DebugTarget } from "./ports";
import { ptCopy } from "./messages";

/** O que dizer quando não há motor de depuração no sistema. */

export function makeDebugEngine(deps: DebugDeps): DebugEngine {
  const { dbg, workspace, editor, shell, picker, view, notifier } = deps;
  /* ADR-0020 L1: the last message shown, for the Co-Dev's `debugger` (a build error, «the program ended…») */
  let lastMsg = "";
  const store = { ...deps.store, setMessage: (m: string): void => { lastMsg = m; deps.store.setMessage(m); } };
  let busy = false;
  /* ADR-0020 L2: how the last program ended, for the Co-Dev to compare two runs */
  let lastExit: number | null = null;
  /* A7: what a DAP session adds — watches and output last across sessions */
  const meta = deps.bpMeta ?? new Map<string, BpMeta>();
  const say = deps.say ?? ((k: string) => k);
  const copy = deps.copy ?? ptCopy;
  const watches: Watch[] = [];
  const output: string[] = [];
  /* as sequências do terminal saem à entrada: ver domain/output.ts */
  const outClean = makeOutputCleaner();
  /* the expanded variables: by path (stable across stops — the adapter renumbers the references
     at every stop) and, for the view, by the current stop's references */
  const openPaths = new Set<string>();
  const expanded = new Set<number>();
  let stopOnPanic = false;
  let outT: ReturnType<typeof setTimeout> | undefined;
  /* r23 F2: what the host can do (asked once), the console, the settings kept per project */
  let hostCaps: HostCaps | null = null;
  let hostP: Promise<HostCaps | null> | null = null;
  const consoleLines: ConsoleLine[] = [];
  let history: string[] = [];
  let histIdx = 0;
  const groupsOff = new Set<string>();
  /** the triggers hit in this session (`path:line`): the breakpoints waiting on them are armed */
  const armed = new Set<string>();
  /** gdb: os breakpoints postos com o programa a correr, à espera da paragem seguinte (`flushGdb`) */
  const pendingGdb = new Set<string>();
  let jmc = true;
  const libOpen = new Set<number>();
  const excFilters = new Set<string>();
  let settingsRoot: string | null = null;
  const clock = deps.clock ?? (() => Date.now());
  let resumedAt: number | null = null;
  /* o que o programa gasta: lido só enquanto corre e em cada paragem (application/resource-meter.ts) */
  const meter = makeResourceMeter({ dbg, clock, changed: (fresh) => (fresh || !view.usage ? view.refresh() : view.usage()) });
  /** «Debug Test…» stops on panic for that session only (the human's setting is left as it was) */
  let panicThisSession = false;
  dbg.onOutput?.((id, category, text) => {
    const s = store.session();
    if (!s || s.id !== id || category === "telemetry") return;
    const clean = outClean.push(text);
    if (clean) output.push(clean);
    if (output.length > 400) output.splice(0, output.length - 400);
    /* r23 F2: the adapter can deliver the panic's message after the stop: read it when it comes */
    if (s.status === "stopped" && !s.panic && isPanicStop([s.stop?.func ?? "", ...s.stack.map((f) => f.func)])) {
      const p = parsePanic(output.join(""));
      if (p) store.setSession({ ...s, panic: p });
    }
    clearTimeout(outT);
    outT = setTimeout(() => view.refresh(), 120);
  });
  const isDap = (s: Session | null): boolean => !!s && s.engine === "dap" && !!dbg.variables;

  /** The host's capabilities: asked once, kept (null without the command or on failure). */
  function host(fresh = false): Promise<HostCaps | null> {
    if (fresh) hostP = null;
    if (!hostP) hostP = (dbg.capabilities ? Promise.resolve().then(() => dbg.capabilities!(workspace.root())).catch(() => null) : Promise.resolve(null)).then((h) => { hostCaps = h; return h; });
    return hostP;
  }

  /* the settings of the open folder: read when it changes, written when one changes */
  function settings(): void {
    const root = workspace.root();
    if (!deps.settings || !root || root === settingsRoot) return;
    settingsRoot = root;
    const k = deps.settings.load(root);
    if (!k) return;
    watches.splice(0, watches.length, ...k.watches.map((expr) => ({ expr })));
    groupsOff.clear(); k.groupsOff.forEach((g) => groupsOff.add(g));
    jmc = k.jmc; stopOnPanic = k.stopOnPanic;
    excFilters.clear(); k.exceptionFilters.forEach((f) => excFilters.add(f));
    history = k.history.slice(); histIdx = history.length;
  }
  function keep(): void {
    const root = workspace.root();
    if (!deps.settings || !root) return;
    const k: DebugSettings = { watches: watches.map((w) => w.expr), groupsOff: [...groupsOff], jmc, stopOnPanic, exceptionFilters: [...excFilters], history };
    deps.settings.save(root, k);
  }

  const fail = (e: unknown): void => { store.setMessage(copy("failed", { error: e instanceof Error ? e.message : String(e) })); };

  /** O programa a depurar: num projecto (ou workspace) Cargo, constrói-o e usa o binário em
   *  target/debug/; noutro, pergunta pelo executável. */
  async function chooseProgram(root: string): Promise<string | null> {
    /* D1: the backend lists what can be debugged (Cargo workspaces and subfolders, Go, executables) and builds it */
    const listed = dbg.targets ? await dbg.targets(root).catch(() => null) : null;
    if (listed) return chooseTarget(root, listed);
    const pre = workspace.fsRoot(), tomls: Record<string, string> = {};
    for (const k of workspace.keys()) if (k.startsWith(pre) && /(^|\/)Cargo\.toml$/.test(k) && !/\/target\//.test(k)) tomls[k.slice(pre.length)] = workspace.content(k) || "";
    if (workspace.content(pre + "Cargo.toml") != null) {
      const bins = cargoTargets(tomls, (rel) => workspace.content(pre + rel) != null);
      if (!bins.length) { store.setMessage(copy("noBins")); return null; }
      const bin = bins.length > 1 ? await picker.choose(copy("whichBin"), bins) : bins[0] ?? null;
      if (!bin) return null;
      store.setMessage("A construir com «cargo build»…"); view.refresh();
      const b = await workspace.exec("cargo build");
      if (!b.ok) { store.setMessage(copy("buildFailed", { out: b.out.slice(-2000) })); return null; }
      return root.replace(/\/$/, "") + "/target/debug/" + bin;
    }
    const p = await picker.ask(copy("exePath"));
    if (!p || !p.trim()) return null;
    return p.trim().startsWith("/") ? p.trim() : root.replace(/\/$/, "") + "/" + p.trim();
  }

  async function chooseTarget(root: string, ts: DebugTarget[]): Promise<string | null> {
    if (!ts.length) {
      const p = await picker.ask(copy("exePathNone"));
      if (!p || !p.trim()) return null;
      return p.trim().startsWith("/") ? p.trim() : root.replace(/\/$/, "") + "/" + p.trim();
    }
    let t: DebugTarget | undefined = ts[0];
    if (ts.length > 1) {
      const label = await picker.choose(copy("whichProgram"), ts.map((x) => x.label));
      t = ts.find((x) => x.label === label);
    }
    return t && (await buildTarget(root, t)) ? t.program : null;
  }

  /** Builds a target (when it has a build); `false`: it failed, and the pane says why. */
  async function buildTarget(root: string, t: DebugTarget): Promise<boolean> {
    if (!t.build || !dbg.build) return true;
    const cmd = t.build.join(" ");
    store.setMessage(copy("building", { cmd })); view.refresh();
    const b = await dbg.build(root, t.id);
    if (!b.ok) { store.setMessage(copy("buildFailedCmd", { cmd, out: b.out.slice(-2000) })); view.refresh(); }
    return b.ok;
  }

  /** Depois de cada paragem: o programa saiu, ou mostra onde parou com as variáveis e a pilha. */
  async function applyStop(id: string, st: Stop): Promise<void> {
    const s = store.session();
    if (!s || s.id !== id) return;
    if (st.exited || !st.stopped) {
      meter.end();
      await dbg.stop(id).catch(() => undefined);
      pendingGdb.clear();
      lastExit = st.exited ? st.exitCode : null;
      store.setSession(null);
      store.setMessage(st.exited ? (st.exitCode != null ? copy("exitedCode", { code: st.exitCode }) : copy("exited")) : copy("notStopped", { reason: st.reason || copy("noReason") }));
      view.refresh();
      return;
    }
    const [locals, stack] = await Promise.all([dbg.locals(id).catch(() => []), dbg.stack(id).catch(() => []), meter.stopped({ func: st.func, file: st.file, line: st.line })]);
    const root = workspace.root() || "";
    /* r23 F2: the time the program ran, a panic read from its output, and — with Just My Code —
       the first frame of the human's code when it stopped inside a library (a panic stops in std) */
    const perfMs = resumedAt != null ? Math.max(0, clock() - resumedAt) : undefined;
    resumedAt = null;
    const own = firstUserFrame(stack.map((f) => f.file), root);
    const user = jmc && !isUserFrame(st.file, root) ? own : 0;
    const sel = user > 0 ? user : 0;
    const where = stack[Math.max(own, 0)] ?? st, base = root.replace(/\/$/, "") + "/";
    const panic = failureAt(st, s.language, { file: where.file.startsWith(base) ? where.file.slice(base.length) : where.file, line: where.line })
      ?? (isPanicStop([st.func, ...stack.map((f) => f.func)]) ? parsePanic(output.join("")) : null);
    store.setSession({ ...s, status: "stopped", stop: st, locals, stack, frame: sel, children: {}, perfMs, stops: (s.stops ?? 0) + 1, panic, memory: null });
    if (isDap(s)) await loadFrame(id, sel);
    store.setMessage(st.reason === "end-of-recording" ? say("replayEnd") : "");
    await replayMark(id, panic ? "panic" : "stop", `${st.func}${st.line ? ` · ${st.file.split("/").pop()}:${st.line}` : ""}`);
    await arm(id, st);
    await flushGdb(id);
    const f = stack[sel], at = f && sel > 0 ? f : { file: st.file, line: st.line };
    const key = fsKeyFor(at.file, root, workspace.fsRoot());
    if (key && workspace.content(key) != null) editor.openPath(key, at.line);
    view.refresh();
  }

  /** r23 F2b: in a replay, where it is now, and a mark there for the timeline. */
  async function replayMark(id: string, kind: "stop" | "panic" | "write", label: string): Promise<void> {
    const s = store.session();
    if (!s || s.id !== id || !s.replay || !dbg.position) return;
    const position = await dbg.position(id).catch(() => null);
    if (!position) return;
    /* where it really stopped (frame 0: a breakpoint there brings it back), and a write's location */
    const at = s.stop ?? s.stack[0];
    const marks = addMark(s.replay.marks, { event: position.event, ticks: position.ticks, kind, file: at?.file ?? "", line: at?.line ?? 0, label, ...(s.stop?.watch ? { watch: s.stop.watch } : {}) });
    const cur = store.session();
    if (cur && cur.id === id && cur.replay) store.setSession({ ...cur, replay: { ...cur.replay, position, marks } });
  }

  /** gdb: os breakpoints que esperavam pela paragem entram agora (ver `toggleBp`). Um que a pessoa
   *  entretanto tirou do gutter não entra. Só o caminho gdb enche a fila, por isso numa sessão DAP
   *  isto não faz nada. */
  async function flushGdb(id: string): Promise<void> {
    const waiting = [...pendingGdb];
    pendingGdb.clear();
    for (const k of waiting) {
      if (!store.breakpoints().has(k)) continue;
      await dbg.breakAt(id, relOf(bpPath(k), workspace.fsRoot()), +bpLine(k)).catch(fail);
    }
  }

  /** A stop on a breakpoint arms the ones that wait for it (sent to the adapter from now on). */
  async function arm(id: string, st: Stop): Promise<void> {
    const key = fsKeyFor(st.file, workspace.root() || "", workspace.fsRoot());
    if (!key || !st.line) return;
    const k = bpKey(key, st.line);
    if (armed.has(k) || !store.breakpoints().has(k)) return;
    const waiting = [...meta.entries()].filter(([, m]) => m.trigger === k).map(([b]) => bpPath(b));
    armed.add(k);
    for (const file of new Set(waiting)) await sendFile(id, file).catch(() => undefined);
  }

  /** One operation at a time; an error ends the session — unless `keep` (r23 F2b: a query or a
   *  travel in a replay that fails leaves the replay where it was, stopped, with the message). */
  async function guarded(f: () => Promise<void>, keep = false): Promise<void> {
    if (busy) return;
    busy = true;
    try { await f(); } catch (e) {
      fail(e);
      const s = store.session();
      if (s && keep) store.setSession({ ...s, status: "stopped" });
      else if (s) { meter.end(); await dbg.stop(s.id).catch(() => undefined); store.setSession(null); }
      view.refresh();
    } finally { busy = false; }
  }

  async function startDebug(): Promise<void> {
    store.hydrate(); settings();
    const s0 = store.session();
    if (s0 && s0.status === "stopped") return dbgContinue();
    if (s0) return;
    shell.goPane("debug");
    const root = workspace.root();
    if (!root) { store.setMessage(copy("openFolder")); view.refresh(); return; }
    await guarded(async () => {
      if (!(await dbg.available(root))) {
        /* D1: ask the host again (it may have been installed since) — the pane shows what to install */
        const h = dbg.capabilities ? await host(true) : null;
        store.setMessage(copy(h ? "noDebugger" : "noGdb")); view.refresh(); return;
      }
      const program = await chooseProgram(root);
      if (!program) { view.refresh(); return; }
      await launchSession(program, [], root);
    });
  }

  /** Launches `program` (with `args`, in `cwd`), sends the breakpoints and the exception settings,
   *  and runs to the first stop. Called inside `guarded`. */
  async function launchSession(program: string, args: string[], cwd: string, panic = false, trace?: string, test?: string): Promise<void> {
    panicThisSession = panic;
    const id = deps.newId();
    armed.clear(); pendingGdb.clear(); libOpen.clear(); consoleLines.length = 0;
    store.setSession({ id, program, status: "starting", stop: null, locals: [], stack: [], args, cwd, stops: 0, panicOnStart: panic, ...(test ? { test } : {}), ...(trace ? { replay: { trace, position: null, marks: [] } } : {}) }); store.setMessage(""); view.refresh();
    const folder = workspace.root(), away = folder && folder !== cwd ? folder : undefined;
    /* r23 F2b: a recording is replayed (rr + gdb) instead of launched */
    const info = await (trace && dbg.replay ? dbg.replay(id, trace, program, cwd) : away ? dbg.launch(id, program, cwd, args, away) : args.length ? dbg.launch(id, program, cwd, args) : dbg.launch(id, program, cwd));
    const engine = info && info.engine === "dap" ? "dap" : "gdb";
    store.setSession({ ...store.session()!, engine, adapter: info ? info.adapter : "gdb", caps: info ? info.caps ?? null : null, ...(info?.language ? { language: info.language } : {}) });
    /* L5: Python and Go stop where they fail, as their debuggers do; the box in the pane turns it off */
    if (info?.language && info.language !== "native") panicThisSession = true;
    meter.begin(id, { attached: false, off: engine !== "dap" ? "gdb" : trace ? "remote" : null });
    output.length = 0; outClean.reset();
    if (engine === "dap" && dbg.setBreakpoints) {
      for (const file of filesWithBreakpoints()) await sendFile(id, file);
      if ((stopOnPanic || panicThisSession) && dbg.stopOnPanic) await dbg.stopOnPanic(id, true).catch(() => false);
      const offered = new Set((info && info.caps?.exceptionFilters.map((f) => f.filter)) ?? []);
      const on = [...excFilters].filter((f) => offered.has(f));
      if (on.length && dbg.exceptionFilters) await dbg.exceptionFilters(id, on).catch(() => []);
    } else {
      for (const b of store.breakpoints()) await dbg.breakAt(id, relOf(bpPath(b), workspace.fsRoot()), +bpLine(b));
    }
    const s = store.session()!; store.setSession({ ...s, status: "running" }); view.refresh();
    resumedAt = clock(); meter.running();
    await applyStop(id, await dbg.run(id));
  }

  async function resume(f: (id: string) => Promise<Stop>, keep = false): Promise<void> {
    const s = store.session();
    if (!s || s.status !== "stopped") { notifier.toast(copy(s ? "waitStop" : "noSessionF5")); return; }
    await guarded(async () => { store.setSession({ ...s, status: "running" }); view.refresh(); resumedAt = clock(); meter.running(); await applyStop(s.id, await f(s.id)); }, keep);
  }

  const dbgContinue = (): Promise<void> => resume((id) => dbg.cont(id));
  const dbgStep = (into = false): Promise<void> => resume((id) => dbg.step(id, into));

  async function dbgStop(): Promise<void> {
    const s = store.session();
    if (!s) { notifier.toast(copy("noSession")); return; }
    meter.end();
    await dbg.stop(s.id).catch(() => undefined);
    store.setSession(null); store.setMessage(copy("ended")); view.refresh();
  }

  function toggleBp(p: string, l: number): void {
    store.hydrate();
    const BPS = store.breakpoints(), k = bpKey(p, l), adding = !BPS.has(k);
    if (adding) BPS.add(k); else BPS.delete(k);
    store.save(); view.refresh();
    const t = editor.currentTab(); if (t && t.path === p) editor.paintEd(p);
    /* durante a sessão, um breakpoint novo vai já para o gdb — parado; com o programa a correr o
       gdb não o aceita (a sessão é sequencial), por isso fica à espera da paragem seguinte em vez de
       se perder em silêncio. Tirar um precisa do número do gdb: fica para a próxima sessão. */
    if (!adding) { meta.delete(k); pendingGdb.delete(k); }
    void persist(p);
    const s = store.session();
    if (isDap(s) && dbg.setBreakpoints) void sendFile(s!.id, p).catch(fail);
    else if (adding && s) {
      if (s.status === "stopped") void dbg.breakAt(s.id, relOf(p, workspace.fsRoot()), l).catch(fail);
      else { pendingGdb.add(k); notifier.toast(copy("bpWaitsForStop")); }
    }
  }

  /* ───── A7: what a DAP session adds ───── */

  /** The files (FS keys) with breakpoints, enabled or not. */
  function filesWithBreakpoints(): string[] {
    return [...new Set([...store.breakpoints(), ...meta.keys()].map(bpPath))];
  }
  /** The breakpoint lines of a file (enabled ones in the Set, disabled ones only in the meta). */
  function linesOf(file: string): number[] {
    return [...new Set([...store.breakpoints(), ...meta.keys()].filter((k) => bpPath(k) === file).map((k) => +bpLine(k)))];
  }
  /** Sends a file's breakpoints (with their meta) to a live DAP session. */
  async function sendFile(id: string, file: string): Promise<void> {
    if (!dbg.setBreakpoints) return;
    const specs = specsFor(linesOf(file), (line) => {
      const k = bpKey(file, line), m = meta.get(k) ?? (store.breakpoints().has(k) ? undefined : { enabled: false });
      return m && !bpActive(m, groupsOff, armed) ? { ...m, enabled: false } : m;
    });
    await dbg.setBreakpoints(id, relOf(file, workspace.fsRoot()), specs);
  }
  /** Keeps a file's breakpoints in the project database (desktop). */
  async function persist(file: string): Promise<void> {
    const root = workspace.root();
    if (!deps.project || !root) return;
    const list = linesOf(file).map((line) => {
      const k = bpKey(file, line), m = meta.get(k);
      return { file: relOf(file, workspace.fsRoot()), line, condition: m?.condition, hitCondition: m?.hitCondition, logMessage: m?.logMessage, enabled: m ? m.enabled : store.breakpoints().has(k), ...(m?.trigger ? { trigger: relOf(m.trigger, workspace.fsRoot()) } : {}), ...(m?.group ? { group: m.group } : {}) };
    });
    await deps.project.save(root, relOf(file, workspace.fsRoot()), list).catch(() => undefined);
  }

  /** The scopes of a frame, its locals expanded, and the watches evaluated in it. */
  async function loadFrame(id: string, level: number): Promise<void> {
    const s = store.session();
    if (!s || s.id !== id || !dbg.variables) return;
    expanded.clear();
    const [threads, scopes] = await Promise.all([dbg.threads ? dbg.threads(id).catch(() => []) : Promise.resolve([]), dbg.variables(id, level).catch(() => [] as VarNode[])]);
    const children: Record<number, VarNode[]> = {};
    const locals = scopes.find((x) => /local/i.test(x.name)) ?? scopes[0];
    if (locals) openPaths.add(locals.path);
    /* re-open what was open at the previous stop (same paths), a few levels deep */
    const open = async (nodes: VarNode[], depth: number): Promise<void> => {
      for (const n of nodes) {
        if (n.reference <= 0 || !openPaths.has(n.path) || depth > 4) continue;
        children[n.reference] = await dbg.variables!(id, level, n.reference).catch(() => []);
        expanded.add(n.reference);
        await open(children[n.reference], depth + 1);
      }
    };
    await open(scopes, 0);
    await evalWatches(id, level);
    const cur = store.session();
    if (cur && cur.id === id) store.setSession({ ...cur, frame: level, threads, scopes, children });
  }
  async function evalWatches(id: string, level: number): Promise<void> {
    if (!dbg.evaluate) return;
    for (const w of watches) {
      try { const r = await dbg.evaluate(id, w.expr, level); w.changed = w.value !== undefined && w.value !== r.value; w.value = r.value; w.error = undefined; }
      catch (e) { w.error = e instanceof Error ? e.message : String(e); w.value = undefined; }
    }
  }
  const stopped = (): Session | null => { const s = store.session(); return s && s.status === "stopped" ? s : null; };

  async function toggleVar(reference: number): Promise<void> {
    const s = stopped();
    if (!s || !dbg.variables) return;
    const all = [...(s.scopes ?? []), ...Object.values(s.children ?? {}).flat()];
    const node = all.find((n) => n.reference === reference);
    if (expanded.has(reference)) { expanded.delete(reference); if (node) openPaths.delete(node.path); view.refresh(); return; }
    expanded.add(reference);
    if (node) openPaths.add(node.path);
    if (!s.children?.[reference]) {
      const kids = await dbg.variables(s.id, s.frame ?? 0, reference).catch(() => []);
      const cur = store.session();
      if (cur && cur.id === s.id) store.setSession({ ...cur, children: { ...(cur.children ?? {}), [reference]: kids } });
    }
    view.refresh();
  }
  async function selectFrame(level: number): Promise<void> {
    const s = stopped();
    if (!s) return;
    const f = s.stack[level];
    const key = f ? fsKeyFor(f.file, workspace.root() || "", workspace.fsRoot()) : null;
    if (key && workspace.content(key) != null) editor.openPath(key, f!.line);
    if (isDap(s)) { await loadFrame(s.id, level); } else store.setSession({ ...s, frame: level });
    view.refresh();
  }
  async function selectThread(id: number): Promise<void> {
    const s = stopped();
    if (!s || !isDap(s)) return;
    const stack = await dbg.stack(s.id, id).catch(() => [] as typeof s.stack);
    store.setSession({ ...s, stack });
    await loadFrame(s.id, 0);
    view.refresh();
  }
  async function addWatch(expr: string): Promise<void> {
    const e = expr.trim();
    if (!e || watches.some((w) => w.expr === e)) return;
    watches.push({ expr: e }); keep();
    const s = stopped();
    if (s && isDap(s)) await evalWatches(s.id, s.frame ?? 0);
    view.refresh();
  }
  function removeWatch(i: number): void { watches.splice(i, 1); keep(); view.refresh(); }

  async function setStopOnPanic(on: boolean): Promise<void> {
    stopOnPanic = on; panicThisSession = false; keep();
    const s = store.session();
    if (isDap(s) && dbg.stopOnPanic) {
      const found = await dbg.stopOnPanic(s!.id, on).catch(() => false);
      if (on && !found) notifier.toast(say("panicNotFound"));
    }
    view.refresh();
  }

  async function editBreakpoint(key: string, m: BpMeta): Promise<void> {
    store.hydrate();
    if (isPlain(m)) meta.delete(key); else meta.set(key, { ...m });
    if (m.enabled) store.breakpoints().add(key); else store.breakpoints().delete(key);
    store.save();
    const file = bpPath(key);
    await persist(file);
    const s = store.session();
    if (isDap(s)) await sendFile(s!.id, file).catch(fail);
    else if (s && !isPlain(m)) notifier.toast(say("needsDap"));
    const t = editor.currentTab(); if (t && t.path === file) editor.paintEd(file);
    view.refresh();
  }

  async function removeBreakpoint(key: string): Promise<void> {
    store.hydrate();
    meta.delete(key);
    store.breakpoints().delete(key);
    store.save();
    const file = bpPath(key);
    await persist(file);
    const s = store.session();
    if (isDap(s)) await sendFile(s!.id, file).catch(fail);
    const t = editor.currentTab(); if (t && t.path === file) editor.paintEd(file);
    view.refresh();
  }

  async function loadKept(): Promise<void> {
    const root = workspace.root();
    if (!deps.project || !root) return;
    store.hydrate();
    const list = await deps.project.load(root).catch(() => []);
    for (const b of list) {
      const key = bpKey(workspace.fsRoot() + b.file, b.line);
      const m: BpMeta = { condition: b.condition ?? undefined, hitCondition: b.hitCondition ?? undefined, logMessage: b.logMessage ?? undefined, enabled: b.enabled, ...(b.trigger ? { trigger: workspace.fsRoot() + b.trigger } : {}), ...(b.group ? { group: b.group } : {}) };
      if (b.enabled) store.breakpoints().add(key);
      if (!isPlain(m)) meta.set(key, m);
    }
    if (list.length) { store.save(); view.refresh(); const t = editor.currentTab(); if (t && t.path) editor.paintEd(t.path); }
  }

  /** The variables of the selected frame for the snapshot and Co-Dev (the expanded locals, else the flat locals). */
  function frameVars(s: Session): VarNode[] {
    const loc = s.scopes?.find((x) => /local/i.test(x.name)) ?? s.scopes?.[0];
    const kids = loc ? s.children?.[loc.reference] : undefined;
    return kids ?? s.locals.map((v) => ({ name: v.name, value: v.value, type: "", reference: 0, changed: false, path: v.name }));
  }
  function markdownOf(s: Session): string {
    return sessionMarkdown({ program: s.program, stop: s.stop!, stack: s.stack, vars: frameVars(s), watches, output });
  }

  function askCodev(kind: "explain" | "test"): void {
    const s = stopped();
    if (!s || !s.stop || !deps.codev?.available()) { notifier.toast(say("needsStop")); return; }
    const key = fsKeyFor(s.stop.file, workspace.root() || "", workspace.fsRoot());
    const ctx = [{ kind: "frame" as const, label: `${s.stop.func} · ${s.stop.file.split("/").pop()}:${s.stop.line}`, text: markdownOf(s), ...(key ? { path: relOf(key, workspace.fsRoot()) } : {}) }];
    if (kind === "explain") deps.codev.ask({ intent: "explain", text: say("askExplainStop"), context: ctx, send: true });
    else deps.codev.ask({ intent: "change", text: say("askTestFromStop"), context: ctx, send: true });
  }

  async function snapshot(): Promise<void> {
    const s = stopped(), root = workspace.root();
    if (!s || !s.stop || !root || !deps.project) { notifier.toast(say("needsStop")); return; }
    const issues = await deps.project.issues(root).catch(() => []);
    const none = say("noIssue");
    const pick = await picker.choose(say("snapshotPick"), [none, ...issues.map((i) => `${i.key} — ${i.title}`)]);
    if (pick === null) return;
    const issue = pick === none ? null : pick.split(" — ")[0];
    const title = `Debug: ${s.stop.func} at ${s.stop.file.split("/").pop()}:${s.stop.line}`;
    await deps.project.snapshot(root, s.id, issue, title, markdownOf(s)).then(
      () => notifier.toast(issue ? say("snapshotSavedIssue", { issue }) : say("snapshotSaved")),
      (e) => fail(e),
    );
  }

  /* ───── A10: attach to a running process ───── */
  async function attach(): Promise<void> {
    store.hydrate();
    if (store.session()) { notifier.toast(say("attachBusy")); return; }
    const root = workspace.root();
    if (!dbg.attach || !dbg.attachTargets) { notifier.toast(say("needsDap")); return; }
    const kt = deps.kubeTarget?.() ?? null;
    const kinds: Array<[AttachTarget["kind"], string]> = [["local", say("attachLocal")], ["docker", say("attachDocker")], ["podman", say("attachPodman")], ...(kt ? [["kubectl", say("attachPod", { c: kt.context, n: kt.namespace })] as [AttachTarget["kind"], string]] : [])];
    const kindLabel = await picker.choose(say("attachKindPh"), kinds.map((k) => k[1]));
    if (kindLabel === null) return;
    const kind = kinds.find((k) => k[1] === kindLabel)![0];
    const target: AttachTarget = { kind, name: "", context: kt?.context ?? "", namespace: kt?.namespace ?? "", kubeconfig: kt?.kubeconfig ?? "" };
    if (kind !== "local") {
      const places = await dbg.attachTargets(target).catch((e) => ({ ok: false, places: [], processes: [], adapter: null, notes: String(e) }));
      if (!places.ok || !places.places.length) { notifier.toast(places.notes || say("attachNothing")); return; }
      const name = await picker.choose(say(kind === "kubectl" ? "attachPodPh" : "attachContainerPh"), places.places);
      if (name === null) return;
      target.name = name;
    }
    const inside = await dbg.attachTargets(target).catch((e) => ({ ok: false, places: [], processes: [], adapter: null, notes: String(e) }));
    if (!inside.ok) { notifier.toast(inside.notes); return; }
    if (!inside.adapter) { store.setMessage(inside.notes || say("attachNoAdapter")); view.refresh(); return; }
    const labels = inside.processes.map((p) => `${p.pid} · ${p.command}`);
    const pickP = await picker.choose(say("attachProcPh"), labels);
    if (pickP === null) return;
    const pid = Number(pickP.split(" · ")[0]);
    let remoteRoot: string | null = null;
    if (kind !== "local") {
      const r = await picker.ask(say("attachRemoteRootPh"));
      if (r === null) return;
      remoteRoot = r.trim() || null;
    }
    const id = deps.newId();
    const program = `${kind === "local" ? "" : `${target.name}:`}${pickP.split(" · ").slice(1).join(" · ").split(" ")[0]} (pid ${pid})`;
    store.setSession({ id, program, status: "starting", stop: null, locals: [], stack: [] }); store.setMessage(""); view.refresh();
    await guarded(async () => {
      const info = await dbg.attach!(id, target, pid, inside.adapter, root, remoteRoot);
      store.setSession({ ...store.session()!, engine: "dap", adapter: info.adapter });
      meter.begin(id, { attached: true, off: kind === "local" ? null : "remote" });
      output.length = 0; outClean.reset();
      for (const file of filesWithBreakpoints()) await sendFile(id, file);
      if (stopOnPanic && dbg.stopOnPanic) await dbg.stopOnPanic(id, true).catch(() => false);
      const s = store.session()!; store.setSession({ ...s, status: "running" }); view.refresh();
      meter.running();
      await applyStop(id, await dbg.run(id));
    });
  }

  const dbgStepOut = (): Promise<void> => { const s = store.session(); if (!isDap(s)) { notifier.toast(say("needsDap")); return Promise.resolve(); } return resume((id) => dbg.step(id, false, "out")); };
  async function dbgPause(): Promise<void> {
    const s = store.session();
    if (!s || s.status !== "running" || !isDap(s) || !dbg.pause) return;
    await dbg.pause(s.id).catch(fail);
  }

  /* ───── r23 F2 ───── */

  const needStopped = (): Session | null => { const s = stopped(); if (!s) notifier.toast(copy(store.session() ? "waitStop" : "noSessionF5")); return s; };

  async function restart(): Promise<void> {
    const s = store.session();
    if (!s) return startDebug();
    if (s.status === "starting") return;
    if (s.replay) return travelStart();
    await dbg.stop(s.id).catch(() => undefined);
    store.setSession(null);
    const root = workspace.root();
    if (!root) return;
    /* it was running: the operation in flight ends with the session it was waiting for */
    for (let i = 0; busy && i < 150; i++) await new Promise((r) => setTimeout(r, 20));
    await guarded(async () => {
      const program = await rebuilt(s, root);
      if (program) await launchSession(program, s.args ?? [], s.cwd ?? root, !!s.panicOnStart, undefined, s.test);
    });
  }

  /** ADR-0020 L4: Restart runs the code as it is now — the test's binaries or the target are built again first. The
   *  program to launch, or `null` (it does not build, or the test is gone: the pane says so). What the IDE does not
   *  know how to build (a path given by hand) is launched as it is. */
  async function rebuilt(s: Session, root: string): Promise<string | null> {
    const targets = dbg.targets ? await dbg.targets(root).catch(() => [] as DebugTarget[]) : [];
    const how = launchedBy(s, targets, root);
    if (how?.test && dbg.testTargets) {
      store.setMessage(say("buildingTests")); view.refresh();
      let picks: TestPick[];
      try { picks = testPicks(await dbg.testTargets(root)).filter((p) => p.name === how.test); }
      catch (e) { store.setMessage(e instanceof Error ? e.message : String(e)); view.refresh(); return null; }
      const pick = picks.find((p) => p.binary.executable === s.program) ?? picks.find((p) => (p.binary.cwd || root) === s.cwd);
      if (!pick) { store.setMessage(say("restartTestGone", { test: how.test })); view.refresh(); return null; }
      return pick.binary.executable;
    }
    const t = targets.find((x) => x.id === how?.target);
    return t && !(await buildTarget(root, t)) ? null : s.program;
  }

  async function runToCursor(path: string, line: number): Promise<void> {
    const s = needStopped();
    if (!s) return;
    if (!isDap(s) || !dbg.runTo) { notifier.toast(say("needsDap")); return; }
    if (!path || line < 1) return;
    await resume((id) => dbg.runTo!(id, relOf(path, workspace.fsRoot()), line));
  }

  async function restartFrame(): Promise<void> {
    const s = needStopped();
    if (!s) return;
    if (!s.caps?.restartFrame || !dbg.restartFrame) { notifier.toast(say(isDap(s) ? "rframe-adapter" : "needs-dap", { adapter: s.adapter ?? "" })); return; }
    const level = s.frame ?? 0;
    await resume((id) => dbg.restartFrame!(id, level));
  }

  /** Time travel needs a recording (rr): without one, say what is missing. */
  async function noTimeTravel(): Promise<void> {
    const h = await host();
    const w = timeTravelWhy(h);
    notifier.toast(say(w.why, w.params));
  }
  /* r23 F2b: in a replay, backwards through rr; live, say what is missing */
  function backwards(kind: "next" | "continue"): Promise<void> {
    const s = store.session();
    if (!s || !s.replay || !dbg.reverse) return noTimeTravel();
    return resume((id) => dbg.reverse!(id, kind));
  }
  const stepBack = (): Promise<void> => backwards("next");
  const reverseContinue = (): Promise<void> => backwards("continue");

  async function consoleEval(expr: string): Promise<void> {
    const e = expr.trim();
    if (!e) return;
    history = remember(history, e); histIdx = history.length; keep();
    consoleLines.push({ kind: "in", text: e });
    const s = stopped();
    if (!s || !isDap(s) || !dbg.evaluate) consoleLines.push({ kind: "err", text: say(s ? "needsDap" : "needsStop") });
    else {
      try { const r = await dbg.evaluate(s.id, e, s.frame ?? 0, "repl"); consoleLines.push({ kind: "out", text: r.value }); }
      catch (err) { consoleLines.push({ kind: "err", text: err instanceof Error ? err.message : String(err) }); }
    }
    if (consoleLines.length > 300) consoleLines.splice(0, consoleLines.length - 300);
    view.refresh();
  }
  function consoleHistory(dir: -1 | 1): string { const r = historyStep(history, histIdx, dir); histIdx = r.idx; return r.text; }
  function consoleClear(): void { consoleLines.length = 0; view.refresh(); }

  /** Builds the tests and asks which one (null: none, or the human gave up). Inside `guarded`. */
  async function pickTest(root: string): Promise<TestPick | null> {
    if (!(await dbg.available(root))) { store.setMessage(copy("noGdb")); view.refresh(); return null; }
    store.setMessage(say("buildingTests")); view.refresh();
    let bins;
    try { bins = await dbg.testTargets!(root); } catch (e) { store.setMessage(e instanceof Error ? e.message : String(e)); view.refresh(); return null; }
    const picks = testPicks(bins), odd = testErrors(bins);
    store.setMessage("");
    if (odd.length) notifier.toast(odd[0]!.split("\n")[0]!);
    if (!picks.length) { store.setMessage(say("noTests")); view.refresh(); return null; }
    const label = await picker.choose(say("whichTest"), picks.map((p) => p.label));
    const pick = picks.find((p) => p.label === label) ?? null;
    if (!pick) view.refresh();
    return pick;
  }

  /** The common checks of «Debug Test» and «Record and Replay Test»: the folder, nothing running. */
  function testRoot(): string | null {
    store.hydrate(); settings();
    if (store.session()) { notifier.toast(say("attachBusy")); return null; }
    shell.goPane("debug");
    const root = workspace.root();
    if (!root) { store.setMessage(copy("openFolder")); view.refresh(); return null; }
    if (!dbg.testTargets) { notifier.toast(say("needsDap")); return null; }
    return root;
  }

  async function debugTest(): Promise<void> {
    const root = testRoot();
    if (!root) return;
    await guarded(async () => {
      const pick = await pickTest(root);
      /* a failing test panics: stop there (this session only; the setting stays as the human left it) */
      if (pick) await launchSession(pick.binary.executable, testArgs(pick), pick.binary.cwd || root, true, undefined, pick.name);
    });
  }

  /* ───── r23 F2b: record and replay (rr) ───── */

  /** Can this host record? Otherwise say why (and stop). */
  async function canRecord(): Promise<boolean> {
    const h = await host();
    if (h?.timeTravel.available && dbg.record && dbg.replay) return true;
    await noTimeTravel();
    return false;
  }

  /** Records `program args` with rr, then replays the recording to its first stop. Inside `guarded`. */
  async function recordAndReplay(program: string, args: string[], cwd: string, panic: boolean, test?: string): Promise<void> {
    store.setMessage(say("recording")); view.refresh();
    let rec;
    try { rec = await dbg.record!(deps.newId(), program, args, cwd); } catch (e) { store.setMessage(e instanceof Error ? e.message : String(e)); view.refresh(); return; }
    store.setMessage(say("replaying")); view.refresh();
    await launchSession(program, args, cwd, panic, rec.trace, test);
  }

  async function recordTest(): Promise<void> {
    const root = testRoot();
    if (!root || !(await canRecord())) return;
    await guarded(async () => {
      const pick = await pickTest(root);
      if (pick) await recordAndReplay(pick.binary.executable, testArgs(pick), pick.binary.cwd || root, true, pick.name);
    });
  }

  /** The live session's program, run again under rr and replayed (the panic card's «replay this run»). */
  async function replayThisRun(): Promise<void> {
    const s = store.session(), root = workspace.root();
    if (!s || !root || s.replay) return;
    if (!(await canRecord())) return;
    await dbg.stop(s.id).catch(() => undefined);
    store.setSession(null);
    await guarded(() => recordAndReplay(s.program, s.args ?? [], s.cwd ?? root, !!s.panicOnStart || stopOnPanic, s.test));
  }

  const replaying = (): Session | null => { const s = stopped(); if (!s || !s.replay) { notifier.toast(say("needsReplay")); return null; } return s; };

  async function travelTo(index: number): Promise<void> {
    const s = replaying();
    const m = s?.replay?.marks[index];
    if (!s || !m || !dbg.travel) return;
    await resume((id) => dbg.travel!(id, m.event, m.ticks, m.file, m.line, m.watch), true);
  }
  async function travelStart(): Promise<void> {
    const s = replaying();
    const p = s?.replay?.position;
    if (!s || !p || !dbg.travel) return;
    await resume((id) => dbg.travel!(id, p.startEvent, p.startTicks, "", 0), true);
  }

  async function originOf(pathOrExpression: string, isPath: boolean): Promise<void> {
    const s = replaying();
    if (!s || !dbg.lastWrite) return;
    let expr: string | null = pathOrExpression.trim();
    if (isPath) {
      const scope = (s.scopes ?? []).find((sc) => pathOrExpression.startsWith(sc.path + "."));
      expr = scope ? expressionOf(pathOrExpression, scope.path) : null;
    }
    if (!expr) return;
    const e = expr;
    await resume((id) => dbg.lastWrite!(id, s.frame ?? 0, e), true);
    const cur = store.session();
    if (cur && cur.id === s.id && cur.stop) await replayMark(s.id, "write", cur.stop.description || e);
    view.refresh();
  }

  async function changesOf(expression: string): Promise<void> {
    const s = replaying(), e = expression.trim();
    if (!s || !e || !dbg.writes) return;
    await guarded(async () => {
      store.setMessage(say("searching", { e })); view.refresh();
      const hits = await dbg.writes!(s.id, s.frame ?? 0, e, 50);
      const cur = store.session();
      if (!cur || cur.id !== s.id || !cur.replay) return;
      let marks = cur.replay.marks.filter((m) => m.kind !== "write");
      for (const m of writeMarks(e, hits)) marks = addMark(marks, m);
      store.setSession({ ...cur, replay: { ...cur.replay, marks, query: { expression: e, hits } } });
      store.setMessage(hits.length ? "" : say("writesNone", { e }));
      view.refresh();
    }, true);
  }

  async function setExceptionFilter(filter: string, on: boolean): Promise<void> {
    if (filter === "rust_panic") return setStopOnPanic(on);
    if (on) excFilters.add(filter); else excFilters.delete(filter);
    keep();
    const s = store.session();
    if (isDap(s) && dbg.exceptionFilters) {
      const offered = new Set(s!.caps?.exceptionFilters.map((f) => f.filter) ?? []);
      await dbg.exceptionFilters(s!.id, [...excFilters].filter((f) => offered.has(f))).catch(fail);
    }
    view.refresh();
  }

  /** The container (a scope or a parent variable) a variable was listed in. */
  function parentOf(s: Session, reference: number, name: string): number | null {
    for (const [p, kids] of Object.entries(s.children ?? {})) if (kids.some((k) => k.reference === reference && k.name === name)) return +p;
    return null;
  }
  function nodeByPath(s: Session, path: string): { node: VarNode; parent: number | null } | null {
    for (const [p, kids] of Object.entries(s.children ?? {})) { const n = kids.find((k) => k.path === path); if (n) return { node: n, parent: +p }; }
    return null;
  }

  async function addDataBreakpoint(reference: number, name: string): Promise<void> {
    const s = needStopped();
    if (!s) return;
    if (!s.caps?.dataBreakpoints || !dbg.dataBreakpoints) { notifier.toast(say("noDataBps")); return; }
    void reference;
    const found = Object.values(s.children ?? {}).flat().find((k) => k.name === name && k.reference === reference);
    const parent = found ? parentOf(s, reference, name) : null;
    try {
      const list = await dbg.dataBreakpoints(s.id, { frame: s.frame ?? 0, reference: parent, name }, null);
      const cur = store.session(); if (cur && cur.id === s.id) store.setSession({ ...cur, dataBps: list });
      const added = list[list.length - 1];
      if (added && !added.verified) notifier.toast(added.message || say("dataBpNotSet"));
    } catch (e) { notifier.toast(e instanceof Error ? e.message : String(e)); }
    view.refresh();
  }
  async function removeDataBreakpoint(dataId: string): Promise<void> {
    const s = store.session();
    if (!s || !dbg.dataBreakpoints) return;
    const list = await dbg.dataBreakpoints(s.id, null, dataId).catch(() => (s.dataBps ?? []).filter((d) => d.dataId !== dataId));
    const cur = store.session(); if (cur && cur.id === s.id) store.setSession({ ...cur, dataBps: list });
    view.refresh();
  }

  async function viewMemory(path: string): Promise<void> {
    const s = needStopped();
    if (!s) return;
    const hit = nodeByPath(s, path);
    const ref = hit?.node.memoryReference;
    if (!s.caps?.readMemory || !dbg.readMemory || !ref) { notifier.toast(say("noMemory")); return; }
    try {
      const m = await dbg.readMemory(s.id, ref, 0, 128);
      const cur = store.session(); if (cur && cur.id === s.id) store.setSession({ ...cur, memory: { name: hit!.node.name, ...m } });
    } catch (e) { notifier.toast(e instanceof Error ? e.message : String(e)); }
    view.refresh();
  }
  /* ───── ADR-0020 L4: change a variable; the value under the mouse ───── */

  async function setVariable(path: string, value: string): Promise<void> {
    const s = needStopped();
    if (!s) return;
    const hit = nodeByPath(s, path), level = s.frame ?? 0;
    if (!hit || hit.parent == null || !s.caps?.setVariable || !dbg.setVariable || s.replay) { notifier.toast(say("noSetVar")); view.refresh(); return; }
    if (busy) { view.refresh(); return; }
    busy = true;
    try {
      await dbg.setVariable(s.id, hit.parent, hit.node.name, value);
      /* everything that shows values reads them again: the tree, the watches, the inline values, the summary */
      const locals = level === 0 ? await dbg.locals(s.id).catch(() => s.locals) : s.locals;
      const cur = store.session();
      if (cur && cur.id === s.id) { store.setSession({ ...cur, locals }); await loadFrame(s.id, level); }
    } catch (e) { notifier.toast(say("setVarFailed", { name: hit.node.name, error: e instanceof Error ? e.message : String(e) })); }
    finally { busy = false; }
    view.refresh();
  }

  async function hoverValue(path: string, text: string, offset: number): Promise<{ text: string; func: string } | null> {
    const s = stopped(), level = s?.frame ?? 0, f = s?.stack[level];
    if (!s || !f || !isDap(s) || !dbg.evaluate || busy || fsKeyFor(f.file, workspace.root() || "", workspace.fsRoot()) !== path) return null;
    const py = s.language === "python", at = hoverExpression(text, offset, py);
    if (!at) return null;
    const kidsOf = (n: VarNode): Promise<VarNode[]> => (n.reference > 0 && dbg.variables ? dbg.variables(s.id, level, n.reference).catch(() => []) : Promise.resolve([]));
    let node: VarNode | null = await dbg.evaluate(s.id, py ? pythonField(at.parts) : at.expression, level, "hover").catch(() => null);
    if (!node && !py && at.parts.length > 1) {
      /* a field through a reference (`self.order`): the adapter wants `->`; the tree follows it by name */
      node = await dbg.evaluate(s.id, at.parts[0]!, level, "hover").catch(() => null);
      for (const name of at.parts.slice(1)) node = node ? (await kidsOf(node)).find((k) => k.name === name) ?? null : null;
    }
    if (!node) return null;
    /* in Python the value is the object written out; opening it would read its properties, which is code */
    const kids = py ? [] : await kidsOf(node), now = stopped();
    if (!now || now.id !== s.id || now.stop !== s.stop) return null; // it went on meanwhile
    return { text: hoverText(at.expression, node, kids), func: f.func };
  }

  function closeMemory(): void { const s = store.session(); if (s) store.setSession({ ...s, memory: null }); view.refresh(); }

  async function setTrigger(key: string, trigger: string | null): Promise<void> {
    store.hydrate();
    const cur: BpMeta = { ...(meta.get(key) ?? { enabled: true }) };
    if (trigger && trigger !== key) cur.trigger = trigger; else delete cur.trigger;
    await editBreakpoint(key, { ...cur, enabled: true });
  }
  async function setGroup(key: string, group: string | null): Promise<void> {
    store.hydrate();
    const cur: BpMeta = { ...(meta.get(key) ?? { enabled: true }) };
    if (group && group.trim()) cur.group = group.trim(); else delete cur.group;
    await editBreakpoint(key, { ...cur, enabled: cur.enabled !== false });
  }
  async function toggleGroup(name: string): Promise<void> {
    if (groupsOff.has(name)) groupsOff.delete(name); else groupsOff.add(name);
    keep();
    const s = store.session();
    if (isDap(s)) for (const [k, m] of meta) if (m.group === name) await sendFile(s!.id, bpPath(k)).catch(fail);
    const t = editor.currentTab(); if (t && t.path) editor.paintEd(t.path);
    view.refresh();
  }
  function toggleJmc(): void { jmc = !jmc; libOpen.clear(); keep(); view.refresh(); }
  function openLibFrames(from: number): void { if (libOpen.has(from)) libOpen.delete(from); else libOpen.add(from); view.refresh(); }

  function askPanic(): void {
    const s = stopped();
    if (!s || !s.panic || !deps.codev?.available()) { notifier.toast(say("needsStop")); return; }
    const p = s.panic;
    deps.codev.ask({ intent: "explain", text: say("askPanic"), send: true, context: [
      { kind: "panic", label: `${p.file.split("/").pop()}:${p.line}`, text: panicText(p), path: p.file },
      { kind: "frame", label: `${s.stop?.func ?? "?"}`, text: markdownOf(s) },
    ] });
  }
  /** A anomalia `i` com os números que a provam, o sítio onde o troço acabou e, parado, o frame. */
  function askOptimise(i: number): void {
    const f = meter.state().meter?.findings[i];
    if (!f || !deps.finding || !deps.codev?.available()) return;
    const w = deps.finding(f), s = stopped(), at = f.to ?? f.from;
    const key = at ? fsKeyFor(at.file, workspace.root() || "", workspace.fsRoot()) : null;
    const where = (p: typeof at | undefined): string => (p ? `${p.func} (${p.file}:${p.line})` : "-");
    const raw = Object.entries(f.n).map(([k, v]) => `- ${k}: ${Math.round(v)}`).join("\n");
    deps.codev.ask({ intent: "change", text: say("askOptimise", { what: `${w.title} — ${w.evidence}` }), send: true, context: [
      { kind: "problem", label: w.title, text: `${say("evidence")}\n${w.evidence}\n- from: ${where(f.from)}\n- to: ${where(f.to)}\n${raw}`, ...(key ? { path: relOf(key, workspace.fsRoot()) } : {}) },
      ...(s?.stop ? [{ kind: "frame" as const, label: s.stop.func || "?", text: markdownOf(s) }] : []),
    ] });
  }
  /* ADR-0020 L3: «Co-Dev, investigate from here» — the live session, not a picture of it. The request says only where it
     stopped: the values and the panic's text reach the model by `state`, marked as the program's data. */
  let investigating = false;
  async function investigate(): Promise<void> {
    const s = stopped(), root = workspace.root(), who = deps.codev?.investigator;
    if (!s || !s.stop || !root || !who?.available()) { notifier.toast(say("needsStop")); return; }
    if (investigating) { notifier.toast(say("investigateBusy")); return; }
    investigating = true;
    try {
      const at = s.stack.find((f) => isUserFrame(f.file, root)) ?? s.stop;
      const where = s.panic ?? at, base = root.replace(/\/$/, "") + "/";
      const file = where.file.startsWith(base) ? where.file.slice(base.length) : where.file;
      if (!(await agent.handOver())) { notifier.toast(say("needsStop")); return; }
      await who.start("/debug " + say(s.panic ? "investigatePanic" : "investigateStop", { func: at.func, at: `${file}:${where.line}` }));
    } catch (e) { fail(e); } finally { investigating = false; }
  }
  function copyPanic(): void {
    const s = stopped();
    if (!s || !s.panic) return;
    deps.clipboard?.(panicText(s.panic) + "\n\n" + markdownOf(s));
    notifier.toast(say("copied"));
  }

  /* ADR-0020 L1: the Co-Dev drives this session through the same functions as the person's buttons */
  const agent = makeAgentDriver({
    session: () => store.session(), setSession: (s) => store.setSession(s), breakpoints: () => store.breakpoints(), meta,
    hydrate: () => { store.hydrate(); settings(); }, dbg, workspace, goPane: () => shell.goPane("debug"), refresh: () => view.refresh(),
    message: () => lastMsg, output: () => output.join(""), busy: () => busy, anomalies: () => (deps.finding ? (meter.state().meter?.findings ?? []).map((f) => { const w = deps.finding!(f); return `${w.title}: ${w.evidence}`; }) : []), exitCode: () => lastExit, wait: (ms) => new Promise((r) => setTimeout(r, ms)), guarded: (f) => guarded(f),
    launch: (program, args, cwd, panic, test) => { lastMsg = ""; lastExit = null; return launchSession(program, args, cwd, panic, undefined, test); },
    frameVars: (s) => frameVars(s),
    evaluate: async (expr) => {
      const s = stopped();
      if (!s || !isDap(s) || !dbg.evaluate) return { error: say(s ? "needsDap" : "needsStop") };
      consoleLines.push({ kind: "in", text: expr });
      try { const r = await dbg.evaluate(s.id, expr, s.frame ?? 0, "repl"); consoleLines.push({ kind: "out", text: r.value }); view.refresh(); return { value: r.value }; }
      catch (err) { const m = err instanceof Error ? err.message : String(err); consoleLines.push({ kind: "err", text: m }); view.refresh(); return { error: m }; }
    },
    toggleBp: (p, l) => toggleBp(p, l), editBreakpoint: (k, m) => editBreakpoint(k, m), removeBreakpoint: (k) => removeBreakpoint(k),
    cont: () => dbgContinue(), step: (k) => (k === "out" ? dbgStepOut() : dbgStep(k === "into")),
    selectFrame: (l) => selectFrame(l), stop: () => dbgStop(),
  });

  return {
    agentAct: (r) => agent.act(r),
    startDebug, dbgContinue, dbgStep, dbgStop, toggleBp,
    dbgStepOut, dbgPause, toggleVar, selectFrame, selectThread, addWatch, removeWatch, setStopOnPanic, editBreakpoint, removeBreakpoint, loadKept, askCodev, snapshot, attach,
    restart, runToCursor, restartFrame, stepBack, reverseContinue, consoleEval, consoleHistory, consoleClear, debugTest, setExceptionFilter,
    addDataBreakpoint, removeDataBreakpoint, viewMemory, setVariable, hoverValue, closeMemory, setTrigger, setGroup, toggleGroup, toggleJmc, openLibFrames, askPanic, askOptimise, investigate, copyPanic, host,
    recordTest, replayThisRun, travelTo, travelStart, originOf, changesOf,
    extra: () => ({ watches, output, stopOnPanic: stopOnPanic || (panicThisSession && !!store.session()), expanded, host: hostCaps, console: consoleLines, groupsOff, jmc, libOpen, exceptionFilters: excFilters, meter: meter.state().meter, meterOff: meter.state().off }),
  };
}
