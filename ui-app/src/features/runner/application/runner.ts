/* ═════════ feature `runner` — caso de uso: o RUN (R2) ═════════
   Ctrl+R / Ctrl+F5 (e o F5 sem nada para depurar): pergunta ao backend como o projecto corre (`run_plan`), escolhe
   (a da pessoa › a da equipa › a única › pergunta), pede aprovação da primeira vez que um comando corre — ou quando o
   texto que o define mudou —, regista-o na auditoria, levanta o devcontainer se for preciso, e corre-o num terminal de
   tarefa (interactivo: Ctrl+C funciona). Parar = Ctrl+C no terminal e, num destacado (Compose, Delonix), o comando de
   paragem do plano. Sem DOM, sem window. */

import { absCwd, chooseConfig, excerptLines, isTrusted, ordered, parsePlan, taskLabel, trust, type RunConfig, type RunPlan } from "../domain/plan";
import { auditedCommand, runEnv, shq } from "../domain/log";
import type { Running, RunnerDeps } from "./ports";

const message = (e: unknown): string => (e instanceof Error ? e.message : typeof e === "string" ? e : String(e));

export function makeRunner(deps: RunnerDeps) {
  const { copy, notifier, terminal } = deps;
  let current: Running | null = null;
  /** a última corrida desta pasta, a correr ou já acabada (o cartão do Services e a barra de estado, R4) */
  let last: Running | null = null;
  let busy = false;
  const listeners = new Set<() => void>();
  const emit = (): void => listeners.forEach((f) => f());

  async function load(root: string): Promise<RunPlan | null> {
    try {
      const plan = parsePlan(await deps.plan.plan(root));
      if (!plan) throw new Error(copy("badResponse"));
      for (const n of plan.notes) terminal.log(n, true);
      return plan;
    } catch (e: unknown) {
      notifier.toast(copy("planFailed", { error: message(e) }));
      return null;
    }
  }

  async function pick(plan: RunPlan, title: string): Promise<RunConfig | null> {
    const list = ordered(plan);
    const id = await deps.picker.choose(title, list.map((c) => ({
      id: c.id,
      label: c.label + (c.id === plan.recommended ? ` · ${copy("recommended")}` : ""),
      detail: c.missing ? copy("missingTool", { tool: c.missing.tool }) : `${c.cwd === "." ? "" : c.cwd + " · "}${c.command}`,
    })));
    return list.find((c) => c.id === id) ?? null;
  }

  /** A aprovação (só da 1.ª vez para esta impressão digital) e a linha de auditoria; false = não corre. */
  async function authorize(root: string, c: RunConfig, dev: boolean): Promise<boolean> {
    const scope = copy("scope", { dir: absCwd(root, c.cwd) });
    const trusted = deps.memory.trusted(root);
    let decision = { approved: true, reason: "", decidedAt: Date.now() };
    if (!isTrusted(trusted, c)) {
      decision = await deps.human.approve({
        title: copy("approveTitle", { label: c.label }),
        command: c.command,
        scope,
        ...(c.definedBy ? { list: { heading: copy("definedBy", { file: c.definedBy.file }), items: excerptLines(c.definedBy.excerpt), note: copy("approveNote") } } : {}),
      });
    }
    try {
      await deps.audit.record(root, { action: "run.start", command: auditedCommand(c.command, dev), scope, approved: decision.approved, reason: decision.reason || undefined, outcome: decision.approved ? "sent" : undefined, decidedAt: decision.decidedAt });
    } catch (e: unknown) {
      notifier.toast(copy("auditFailed", { error: message(e) }));
      return false;
    }
    if (!decision.approved) return false;
    if (!isTrusted(trusted, c)) deps.memory.setTrusted(root, trust(trusted, c));
    return true;
  }

  async function start(root: string, c: RunConfig): Promise<void> {
    if (c.missing) {
      notifier.toast(copy("missing", { tool: c.missing.tool, hint: c.missing.hint }));
      terminal.log(copy("missing", { tool: c.missing.tool, hint: c.missing.hint }), true);
      return;
    }
    const label = taskLabel(c);
    if (current && current.root === root) {
      // O mesmo a correr: mostra-o (outro por cima era um segundo servidor na mesma porta). Um destacado corre outra
      // vez (`up` é idempotente e reconstrói o que mudou); outro qualquer pára primeiro.
      if (current.label !== label) await stop();
      else if (!c.detached && terminal.focusTask(label)) { deps.reveal(); notifier.toast(copy("alreadyRunning", { label: c.label })); return; }
    }
    const dev = deps.memory.dev(root);
    if (!(await authorize(root, c, dev))) return;
    if (current) { stopLogs(current); current = null; }
    await deps.workspace.flush();
    if (c.needsDevcontainer) {
      notifier.toast(copy("devcontainerUp"));
      terminal.log(copy("devcontainerUp"));
      const up = await deps.devcontainer.up(root).catch((e: unknown) => ({ ok: false, ran: "", stderr: message(e) }));
      if (!up.ok) {
        terminal.log(`${up.ran}\n${up.stderr}`.trim(), true);
        notifier.toast(copy("devcontainerFailed", { error: up.stderr.trim().split("\n").pop() || "?" }));
        return;
      }
    }
    terminal.log(copy("starting", { label: c.label, command: c.command }));
    const run: Running = { root, config: c, label, exit: null, since: Date.now(), dev, procs: [] };
    const cwd = absCwd(root, c.cwd);
    current = run;
    last = run;
    emit();
    deps.log.begin({ label: c.label, cwd, dev, prefixed: c.kind === "compose" || c.kind === "delonix" });
    // Não espera pelo fim (um servidor corre até alguém o parar): o fim chega quando chegar.
    void terminal.runTask(c.command, { label, cwd, env: runEnv(c.env, dev), onData: (d) => { if (current === run) deps.log.chunk(d); } })
      .then((code) => finished(run, code));
    deps.reveal();
  }

  /** Um destacado de pé: segue os registos de cada serviço (`logs -f`), cada linha com o serviço. */
  function followLogs(run: Running): void {
    const cwd = absCwd(run.root, run.config.cwd);
    for (const src of run.config.logs) {
      void deps.procs.stream(`cd ${shq(cwd)} && ${src.command}`, {
        line: (text, err) => { if (current === run) deps.log.line(text, { service: src.service, err }); },
        onId: (id) => { if (current === run) run.procs.push(id); else void deps.procs.kill(id); },
      }).then((code) => {
        if (current === run) deps.log.line(copy("logsEnded", { service: src.service, code }), { service: src.service, err: code !== 0 });
      }).catch((e: unknown) => { if (current === run) deps.log.line(message(e), { service: src.service, err: true }); });
    }
  }
  function stopLogs(run: Running): void {
    for (const id of run.procs.splice(0)) void deps.procs.kill(id);
  }

  function finished(run: Running, code: number): void {
    if (current !== run) return;
    const c = run.config;
    // Destacado (`compose up -d`, `stack apply`): o comando volta quando os serviços estão de pé, e ficam de pé.
    if (c.detached && code === 0) {
      notifier.toast(copy("up", { label: c.label }));
      deps.log.status("up", 0);
      followLogs(run);
      return;
    }
    run.exit = code;
    current = null;
    emit();
    deps.log.status("exited", code);
    if (code !== 0 && code !== 130) notifier.toast(copy("exited", { label: c.label, code }));
  }

  async function stop(): Promise<boolean> {
    const run = current;
    if (!run) return false;
    current = null;
    emit();
    stopLogs(run);
    await terminal.stopTask(run.label);
    deps.log.status("stopped");
    const s = run.config.stop;
    if (s) {
      terminal.log(copy("stopping", { command: s }));
      deps.log.line(copy("stopping", { command: s }));
      const code = await terminal.runTask(s, { label: `${run.label} · stop`, cwd: absCwd(run.root, run.config.cwd), env: runEnv(run.config.env, run.dev), onData: (d) => deps.log.chunk(d) });
      deps.log.status("stopped", code);
      if (code !== 0) notifier.toast(copy("stopFailed", { command: s, code }));
    }
    return true;
  }

  async function guarded(f: (root: string) => Promise<void>): Promise<void> {
    if (busy) return;
    const root = deps.workspace.root();
    if (!deps.plan.available() || !root) { notifier.toast(copy("openFolder")); return; }
    busy = true;
    try { await f(root); } finally { busy = false; }
  }

  return {
    /** há RUN aqui (app desktop com pasta)? */
    available: (): boolean => deps.plan.available() && !!deps.workspace.root(),
    running: (): Running | null => current,
    last: (): Running | null => last,
    onChange(f: () => void): () => void { listeners.add(f); return () => listeners.delete(f); },
    /** RUN: a escolha lembrada (ou a fixada, ou a única) corre logo; senão pergunta e lembra. */
    run: (): Promise<void> => guarded(async (root) => {
      const plan = await load(root);
      if (!plan) return;
      const ch = chooseConfig(plan, deps.memory.choice(root));
      if ("none" in ch) { notifier.toast(copy("nothing")); return; }
      let c: RunConfig | null;
      if ("config" in ch) c = ch.config;
      else {
        c = await pick(plan, copy("pickFirst"));
        if (c) deps.memory.setChoice(root, c.id);
      }
      if (c) await start(root, c);
    }),
    /** «Run: Select Configuration…»: escolhe, lembra para esta pasta e corre. */
    select: (): Promise<void> => guarded(async (root) => {
      const plan = await load(root);
      if (!plan) return;
      if (!plan.configs.length) { notifier.toast(copy("nothing")); return; }
      const c = await pick(plan, copy("pick"));
      if (!c) return;
      deps.memory.setChoice(root, c.id);
      await start(root, c);
    }),
    stop,
    /** o modo dev/debug desta pasta (as variáveis do `DEV_ENV`); o que corre volta a arrancar com ele */
    dev: (): boolean => { const r = deps.workspace.root(); return !!r && deps.memory.dev(r); },
    toggleDev: (): Promise<void> => guarded(async (root) => {
      const on = !deps.memory.dev(root);
      deps.memory.setDev(root, on);
      deps.log.setDev(on);
      notifier.toast(copy(on ? "devOn" : "devOff"));
      const run = current;
      if (run && run.root === root) { await stop(); await start(root, run.config); }
    }),
    /** corre outra vez o que correu por último nesta pasta (o «↻» do Run log) */
    rerun: (): Promise<void> => guarded(async (root) => {
      const plan = await load(root);
      const id = current?.config.id ?? deps.memory.choice(root);
      const c = plan?.configs.find((x) => x.id === id);
      if (!c) { if (plan) notifier.toast(copy("nothing")); return; }
      if (current) await stop();
      await start(root, c);
    }),
    /** mostra o terminal da corrida (é interactivo) */
    focusTerminal: (): boolean => (current ? terminal.focusTask(current.label) : false),
    /** a pasta mudou: o que corria era da outra (o terminal continua; o RUN esquece-o) */
    folderChanged(): void {
      const root = deps.workspace.root();
      if (last && last.root !== root) last = null;
      if (current && current.root !== root) current = null;
      emit();
    },
  };
}

export type Runner = ReturnType<typeof makeRunner>;
