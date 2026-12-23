/* ═══════════ feature `testing` — application: as corridas dos runners reais (A6, docs/v2/UI-AUDIT.md item 3) ═══════════
   Estado e casos de uso da parte A6 do pane: os runners que o projecto tem de facto
   (`test_runners`), as corridas com resultado por teste (`test_run`: todos, um teste, os
   afectados pelos ficheiros alterados), «Watch» (os afectados a cada gravação), o histórico
   guardado em SQLite (`test_history`) e os pedidos ao Co-Dev (explicar/corrigir uma falha,
   escrever o teste em falta, causa provável de um teste instável). Sem DOM nem `window`.

   Regras (as do serviço da descoberta): uma corrida de cada vez — também contra as corridas
   da descoberta (`busy`); trocar de pasta descarta tudo e o resultado de uma pasta antiga
   nunca pinta a nova; um erro de IPC fica no estado do runner em vez de rebentar. As
   gravações que chegam durante uma corrida esperam por ela. Um ficheiro que a própria corrida volta
   a escrever não a repete sem fim (`echo`). */

import { caseFilter, failureContext, flakyContext, isUnit } from "../domain/runs";
import type { Bench, CaseResult, Coverage, Runner, TestHistory, TestRunReport, TestScope } from "../domain/types";
import type { CodevPort, LoadPort, ResultsPort, RunnersPort, WorkspacePort } from "./ports";
import { ptCopy, type RunsCopy } from "./messages";

export interface RunsState {
  root: string | null;
  runners: Runner[];
  loaded: boolean;
  loading: boolean;
  /** a última corrida de cada runner (correr um teste actualiza só esse resultado nela) */
  reports: Record<string, TestRunReport>;
  /** a última cobertura medida de cada runner e quando: fica até à próxima medição */
  coverage: Record<string, { at: number; cov: Coverage }>;
  /** a última corrida dos benchmarks de cada runner, e as medidas da anterior */
  benches: Record<string, { at: number; rep: TestRunReport; prev: Bench[] | null }>;
  /** a captura aberta: o caminho, a imagem quando chegou, ou porque não */
  shot: { path: string; url?: string; error?: string } | null;
  /** o runner a correr e o quê («all», «changed», «coverage», «@etiqueta» ou o nome do teste); null = nada */
  running: { runner: string; what: string } | null;
  errors: Record<string, string>;
  history: TestHistory | null;
  /** o resultado aberto: `<runner id>|<case id>` */
  selected: string | null;
  watch: boolean;
}

export interface Runs {
  state(): RunsState;
  /** Carrega os runners e o histórico da pasta aberta (no-op se já carregados para ela). */
  ensure(): void;
  reload(): Promise<void>;
  /** Há runners disponíveis (o «Run all» do cabeçalho passa a corrê-los). */
  hasRunners(): boolean;
  runAll(): Promise<void>;
  run(runner: string, scope: TestScope): Promise<void>;
  /** Corre só o teste `<runner id>|<case id>`, com o nome que o runner precisa. */
  runCase(key: string): Promise<void>;
  select(key: string): void;
  /** Mostra (ou esconde) a captura de um teste. */
  showShot(path: string): Promise<void>;
  setWatch(on: boolean): void;
  /** O editor gravou estes ficheiros (relativos à pasta). */
  saved(files: string[]): void;
  /** Mudaram no disco, por quem quer que seja (o Co-Dev, um terminal, o git). */
  changed(root: string, files: string[]): void;
  askFailure(intent: "explain" | "fix", key: string): void;
  askFlaky(caseId: string): void;
  writeMissingTest(): void;
  busy(): boolean;
  subscribe(fn: () => void): () => void;
}

const fresh = (root: string | null): RunsState => ({ root, runners: [], loaded: false, loading: false, reports: {}, coverage: {}, benches: {}, shot: null, running: null, errors: {}, history: null, selected: null, watch: false });
const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const split = (s: string): [string, string] => { const i = s.indexOf("|"); return i < 0 ? [s, ""] : [s.slice(0, i), s.slice(i + 1)]; };

/** Uma gravação do editor chega também pelo disco: até aqui é a mesma. */
const SAME_SAVE = 5000;
/** O disco avisa com atraso: até aqui depois do fim, a mudança ainda pode ser da corrida. */
const LATE = 2000;

export function makeRuns(deps: {
  runners: RunnersPort;
  workspace: WorkspacePort;
  codev: CodevPort;
  /** outra corrida em curso (a descoberta: `run_test`/`run_all_tests`) */
  busy?: () => boolean;
  /** cada corrida terminada (para acender a lista descoberta) */
  onReport?: (rep: TestRunReport) => void;
  /** r23 F3: grava o resultado de uma corrida da suite inteira no commit actual (o ciclo de vida do commit) */
  results?: ResultsPort;
  /** aprovar e auditar um teste de carga (k6); sem ela, não corre */
  load?: LoadPort;
  /** o atraso do «Watch» (juntar as gravações seguidas); injectável nos testes */
  debounce?: (f: () => void, ms: number) => () => void;
  /** os pedidos ao Co-Dev na língua da interface (`./messages`); sem ela, os de antes (português) */
  copy?: RunsCopy;
}): Runs {
  const { runners: port, workspace, codev } = deps;
  const copy = deps.copy ?? ptCopy;
  const debounce = deps.debounce ?? ((f, ms) => { const t = setTimeout(f, ms); return () => clearTimeout(t); });
  let st = fresh(null);
  const subs = new Set<() => void>();
  const emit = (): void => { subs.forEach((f) => f()); };
  let pending = new Set<string>();
  let cancelWatch: (() => void) | null = null;
  /** as gravações do editor, e quando */
  const mine = new Map<string, number>();
  /** o que mudou no disco durante a volta actual do «Watch», e durante a anterior */
  let echo = new Set<string>(), before = new Set<string>();
  let endedAt = 0, batch = false;
  function dropWatch(): void {
    pending = new Set(); echo = new Set(); before = new Set(); mine.clear(); cancelWatch?.(); cancelWatch = null;
  }
  function later(): void {
    cancelWatch?.();
    cancelWatch = debounce(() => { cancelWatch = null; flushWatch(); }, 400);
  }

  function sync(): string | null {
    const root = workspace.root();
    if (root !== st.root) {
      if (st.watch && st.root) void port.watch?.(st.root, false).catch(() => undefined);
      st = fresh(root); dropWatch();
    }
    return root;
  }

  async function loadHistory(root: string): Promise<void> {
    try {
      const h = await port.history(root);
      if (st.root === root) { st.history = h; emit(); }
    } catch {
      if (st.root === root && !st.history) { st.history = { runs: [], cases: [] }; emit(); }
    }
  }

  async function reload(): Promise<void> {
    const root = sync();
    if (!root || st.loading) return;
    st.loading = true; emit();
    try {
      const rs = await port.runners(root);
      if (st.root !== root) return;
      st.runners = rs;
    } catch {
      if (st.root !== root) return;
      st.runners = []; // sem o comando (backend antigo) ou sem runners: o pane fica como antes
    } finally {
      if (st.root === root) { st.loading = false; st.loaded = true; emit(); }
    }
    if (st.root === root && st.runners.length) await loadHistory(root);
  }

  const busy = (): boolean => !!st.running || !!deps.busy?.();

  /** A pessoa vê o comando e os endereços; uma aprovação que não se consegue auditar não corre. */
  async function approveLoad(root: string, r: Runner): Promise<boolean> {
    if (!deps.load) return false;
    const items = r.addresses ?? [];
    const d = await deps.load.approve({
      title: copy("loadTitle"), command: r.command, scope: r.dir,
      list: { heading: copy("loadHeading"), items: items.length ? items : [copy("loadNone")], note: copy("loadNote") },
    });
    try {
      await deps.load.record(root, { action: "k6.run", command: r.command, scope: items.join(", "), approved: d.approved, ...(d.approved ? { outcome: "sent" as const } : {}), decidedAt: d.decidedAt });
    } catch (e) {
      if (st.root === root && d.approved) { st.errors[r.id] = msg(e); emit(); }
      return false;
    }
    return d.approved;
  }

  async function run(id: string, scope: TestScope): Promise<void> {
    const root = sync();
    const r = st.runners.find((x) => x.id === id);
    if (!root || !r || !r.available || busy()) return;
    if (r.kind === "k6") {
      if (scope.kind !== "bench" || !(await approveLoad(root, r)) || st.root !== root || busy()) return;
    }
    st.running = { runner: id, what: scope.kind === "case" ? scope.name : scope.kind === "tag" ? `@${scope.name}` : scope.kind };
    delete st.errors[id];
    st.shot = null; // a corrida volta a escrever as capturas
    emit();
    try {
      await workspace.save?.();
      const rep = await port.run(root, id, scope);
      if (st.root !== root) return;
      if (scope.kind === "bench") {
        const before = st.benches[id];
        st.benches[id] = { at: Date.now(), rep, prev: before?.rep.benches?.length ? before.rep.benches : before?.prev ?? null };
      } else {
        const prev = st.reports[id];
        if (scope.kind === "case" && prev && rep.ran) {
          const byId = new Map(rep.results.map((c) => [c.id, c]));
          const results = prev.results.map((c) => byId.get(c.id) ?? c).concat(rep.results.filter((c) => !prev.results.some((p) => p.id === c.id)));
          st.reports[id] = { ...prev, results };
        } else st.reports[id] = rep;
        if (rep.coverage) st.coverage[id] = { at: Date.now(), cov: rep.coverage };
        deps.onReport?.(rep);
        if ((scope.kind === "all" || scope.kind === "coverage") && rep.ran && deps.results) {
          const n = (s: string) => rep.results.filter((c) => c.status === s).length;
          void deps.results.record(root, { runner: rep.runner, command: rep.command, passed: n("passed"), failed: n("failed"), ignored: n("skipped") }).catch(() => undefined);
        }
      }
    } catch (e) {
      if (st.root !== root) return;
      st.errors[id] = msg(e);
    } finally {
      endedAt = Date.now();
      if (st.root === root) { st.running = null; emit(); }
    }
    if (st.root !== root) return;
    await loadHistory(root);
    if (pending.size && st.watch) flushWatch();
  }

  async function runAll(): Promise<void> {
    for (const r of st.runners.filter((x) => x.available && x.kind !== "k6")) await run(r.id, { kind: "all" });
  }

  function flushWatch(): void {
    if (busy() || batch) return; // a corrida (ou a volta) em curso volta a chamar no fim
    const files = [...pending]; pending = new Set();
    if (!files.length) return;
    const hit = st.runners.filter((r) => r.available && isUnit(r.kind) && (r.dir === "." || files.some((f) => f.startsWith(r.dir + "/"))));
    if (!hit.length) return;
    before = echo; echo = new Set(); batch = true;
    void (async () => {
      try { for (const r of hit) await run(r.id, { kind: "changed", files }); } finally { batch = false; }
      if (pending.size && st.watch) flushWatch();
    })();
  }

  function find(key: string): { rep: TestRunReport; c: CaseResult; r: Runner } | null {
    const [rid, cid] = split(key);
    const rep = st.reports[rid], r = st.runners.find((x) => x.id === rid), c = rep?.results.find((x) => x.id === cid);
    return rep && r && c ? { rep, c, r } : null;
  }

  return {
    state: () => st,
    ensure: () => { sync(); if (st.root && !st.loaded && !st.loading) void reload(); },
    reload,
    hasRunners: () => st.runners.some((r) => r.available),
    runAll,
    run,
    runCase: async (key) => {
      const f = find(key);
      const name = f ? caseFilter(f.r.kind, f.c) : null;
      if (!f || !name) return;
      st.selected = key;
      await run(f.r.id, { kind: "case", name });
    },
    select: (key) => { st.selected = st.selected === key ? null : key; emit(); },
    showShot: async (path) => {
      const root = sync();
      if (!root || !port.artifact) return;
      if (st.shot?.path === path) { st.shot = null; emit(); return; }
      const shot: NonNullable<RunsState["shot"]> = { path };
      st.shot = shot; emit();
      try { shot.url = await port.artifact(root, path); } catch (e) { shot.error = msg(e); }
      if (st.shot === shot) emit();
    },
    setWatch: (on) => { st.watch = on; if (!on) dropWatch(); emit();
      // sem o vigia (browser, pasta grande de mais) ficam as gravações do editor
      if (st.root) void port.watch?.(st.root, on).catch(() => undefined);
    },
    saved: (files) => {
      sync();
      if (!st.watch || !st.root) return;
      files.forEach((f) => { pending.add(f); mine.set(f, Date.now()); });
      later();
    },
    changed: (root, files) => {
      sync();
      if (!st.watch || root !== st.root) return;
      const now = Date.now();
      const during = busy() || batch || now - endedAt < LATE;
      if (!during) { echo = new Set(); before = new Set(); }
      const news = files.filter((f) => now - (mine.get(f) ?? -Infinity) > SAME_SAVE && !(during && before.has(f)));
      if (during) files.forEach((f) => echo.add(f));
      if (!news.length) return;
      news.forEach((f) => pending.add(f));
      later();
    },
    askFailure: (intent, key) => {
      const f = find(key);
      if (!f || !codev.available()) return;
      const ctx = failureContext(f.rep, f.c);
      if (intent === "explain") codev.ask({ intent: "explain", text: copy("explainFailure"), context: [ctx], send: true });
      else codev.ask({ intent: "fix", text: copy("fixFailure", { name: f.c.name, command: f.rep.command }), context: [ctx], send: true });
    },
    askFlaky: (caseId) => {
      const s = st.history?.cases.find((c) => c.caseId === caseId);
      if (!s || !codev.available()) return;
      codev.ask({ intent: "explain", text: copy("explainFlaky"), context: [flakyContext(s)], send: true });
    },
    writeMissingTest: () => {
      if (!codev.available()) return;
      const f = workspace.currentFile?.() ?? null;
      const r = st.runners.find((x) => x.available && isUnit(x.kind));
      const how = r ? copy("how", { kind: r.kind, command: r.command }) : "";
      codev.ask({
        intent: "change",
        text: f ? copy("missingTestFor", { path: f.path, how }) : copy("missingTest", { how }),
        context: f ? [{ kind: "file", label: f.path, text: f.text.slice(0, 12000), path: f.path }] : [],
      });
    },
    busy,
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}
