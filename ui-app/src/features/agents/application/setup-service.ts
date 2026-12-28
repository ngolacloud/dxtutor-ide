/* ═════════ feature `agents` — caso de uso: configurar os agentes da conta (ADR-0010 C1) ═════════
   O que as Definições fazem com cada agente que fala ACP: ver o estado, experimentar a ligação, instalar (o comando do
   fabricante, aprovado, num terminal à vista), entrar na conta (no programa dele) e escolher o modelo. Tudo o que
   corre um programa vai à auditoria antes e com o resultado; sem ela, não corre. */

import { acpCommand } from "../domain/acp";
import type { AgentCli, AgentRun } from "../domain/agents";
import { ownLine, partFound, setupOrder, setupState, withChoice, type AgentTest, type InstallPart, type Known, type SetupState } from "../domain/setup";
import type { ApprovalPort, AuditPort, Copy, NotifierPort, SetupBackend, WorkspacePort } from "./ports";

export interface SetupDeps {
  backend: SetupBackend;
  /** o caso de uso dos terminais: detectar, instalar e entrar na conta correm lá */
  agents: {
    detect(force?: boolean): Promise<AgentCli[]>;
    install(agent: string, part: InstallPart): Promise<AgentRun | null>;
    signIn(agent: string): Promise<AgentRun | null>;
    onChange(f: () => void): unknown;
  };
  human: ApprovalPort;
  audit: AuditPort;
  workspace: WorkspacePort;
  notifier: NotifierPort;
  copy: Copy;
  /** mostra o terminal onde a instalação ou a entrada corre */
  show(r: AgentRun): void;
  now?: () => number;
}

/** Um agente, como o ecrã o mostra. */
export interface SetupRow {
  cli: AgentCli;
  state: SetupState;
  known: Known;
  /** um teste a correr */
  testing: boolean;
  /** uma instalação ou uma entrada a correr num terminal */
  busy: boolean;
}

export function makeSetup(d: SetupDeps) {
  const now = d.now ?? Date.now;
  let clis: AgentCli[] | null = null;
  const known = new Map<string, Known>();
  const testing = new Set<string>();
  const watched = new Map<string, { run: AgentRun; part: InstallPart | null }>();
  const listeners = new Set<() => void>();
  const emit = (): void => listeners.forEach((f) => f());

  const learn = (id: string, k: Known): void => { known.set(id, k); };

  /** Pergunta aos programas instalados a versão e se a pessoa entrou; cada resposta redesenha. */
  async function check(list: AgentCli[]): Promise<void> {
    await Promise.all(
      list.filter((c) => c.found).map(async (c) => {
        const r = await d.backend.check(c.id).catch(() => null);
        if (r) { learn(c.id, { ...known.get(c.id), check: r }); emit(); }
      }),
    );
  }

  /** Relê o que está instalado e o que cada programa diz (abrir as Definições, «Actualizar»). */
  async function refresh(): Promise<void> {
    if (!d.backend.available()) return;
    clis = await d.agents.detect(true);
    emit();
    await check(setupOrder(clis));
  }

  const cliOf = (id: string): AgentCli | undefined => clis?.find((c) => c.id === id);

  /** Experimenta a ligação: o comando é o que está no ecrã, e nenhum pedido vai ao modelo. */
  async function test(id: string): Promise<void> {
    const root = d.workspace.root();
    if (!root) { d.notifier.toast(d.copy("needFolder")); return; }
    const cli = cliOf(id);
    if (!cli?.acp?.found || testing.has(id)) return;
    const command = acpCommand(cli.acp);
    const entry = { action: "agents.acp.test", command, approved: true, reason: d.copy("cfgTestReason"), decidedAt: now() };
    testing.add(id);
    emit();
    try {
      await d.audit.record(root, entry);
    } catch (e) {
      testing.delete(id);
      d.notifier.toast(d.copy("noAudit", { error: String(e) }));
      emit();
      return;
    }
    const before = known.get(id);
    try {
      const r = await d.backend.test(id, command);
      learn(id, { check: before?.check, test: r });
      void d.audit.record(root, { ...entry, outcome: "ok" }).catch(() => {});
    } catch (e) {
      learn(id, { check: before?.check, error: String(e instanceof Error ? e.message : e) });
      void d.audit.record(root, { ...entry, outcome: "failed", reason: String(e) }).catch(() => {});
    } finally {
      testing.delete(id);
      emit();
    }
  }

  /** ADR-0010 C4: o mesmo teste pedido de fora do ecrã (o compositor do Co-Dev); `null`: não respondeu, e diz-se porquê. */
  async function probe(id: string): Promise<AgentTest | null> {
    clis ??= await d.agents.detect(true);
    known.set(id, { check: known.get(id)?.check });
    await test(id);
    const k = known.get(id);
    const why = k?.error ?? (k?.test && !k.test.opened ? k.test.message : null);
    if (why) d.notifier.toast(why);
    return k?.test?.opened ? k.test : null;
  }

  function watch(id: string, run: AgentRun | null, part: InstallPart | null): void {
    if (!run) return;
    watched.set(id, { run, part });
    d.show(run);
    emit();
  }
  async function install(id: string, part: InstallPart): Promise<void> {
    if (!watched.has(id)) watch(id, await d.agents.install(id, part), part);
  }
  async function signIn(id: string): Promise<void> {
    if (!watched.has(id)) watch(id, await d.agents.signIn(id), null);
  }

  /** O terminal acabou: o que se sabia do agente já não vale; relê-se e diz-se se ficou instalado. */
  async function settled(id: string, w: { run: AgentRun; part: InstallPart | null }): Promise<void> {
    known.delete(id);
    clis = await d.agents.detect(true);
    const cli = cliOf(id);
    if (cli && w.part) {
      const step = w.part === "cli" ? cli.program : (cli.acp?.program ?? cli.program);
      d.notifier.toast(
        partFound(cli, w.part) ? d.copy("cfgInstalled", { program: step })
          : w.run.code === 0 ? d.copy("cfgNotFound", { program: step })
            : d.copy("cfgInstallFailed", { program: step, code: w.run.code ?? -1 }),
      );
    }
    emit();
    if (cli) await check([cli]);
  }
  d.agents.onChange(() => {
    for (const [id, w] of [...watched])
      if (w.run.exitedAt !== null) { watched.delete(id); void settled(id, w); }
  });

  /** A escolha da pessoa para uma opção do agente (`""`: a do agente); vale para as sessões novas. */
  async function choose(id: string, option: string, value: string): Promise<void> {
    const cli = cliOf(id);
    if (!cli) return;
    const chosen = withChoice(cli.chosen ?? {}, option, value);
    try {
      await d.backend.saveOptions(id, chosen);
      cli.chosen = chosen;
    } catch (e) {
      d.notifier.toast(d.copy("cfgNotSaved", { error: String(e) }));
    }
    emit();
  }

  /** C3: acrescenta um agente da pessoa. O backend diz a linha exacta, ela aprova-a, vai à auditoria e só então se
   *  guarda; daí em diante cada arranque volta a pedir a aprovação dessa linha. `true`: ficou guardado. */
  async function addOwn(label: string, line: string): Promise<boolean> {
    const root = d.workspace.root();
    if (!root) { d.notifier.toast(d.copy("needFolder")); return false; }
    const parts = ownLine(line);
    if (!label.trim() || !parts) { d.notifier.toast(d.copy("ownIncomplete")); return false; }
    const o = { label: label.trim(), ...parts };
    let entry: Parameters<AuditPort["record"]>[1] | null = null;
    try {
      const plan = await d.backend.saveOwn(o);
      const decision = await d.human.approve({
        title: d.copy("ownApproveTitle", { label: o.label }),
        command: plan.command,
        scope: d.copy("ownScope"),
        list: { heading: d.copy("ownHeading"), items: [d.copy("ownRisk"), d.copy("ownEach"), d.copy("ownKept")] },
      });
      const e = { action: "agents.own.add", command: plan.command, scope: o.label, approved: decision.approved, reason: decision.reason || d.copy("ownReason"), decidedAt: decision.decidedAt };
      try {
        await d.audit.record(root, e);
      } catch (x) {
        d.notifier.toast(d.copy("noAudit", { error: String(x) }));
        return false;
      }
      if (!decision.approved) return false;
      entry = e;
      await d.backend.saveOwn(o, plan.command);
    } catch (x) {
      const error = String(x instanceof Error ? x.message : x);
      if (entry) void d.audit.record(root, { ...entry, outcome: "failed", reason: error }).catch(() => {});
      d.notifier.toast(d.copy("ownNotAdded", { error }));
      return false;
    }
    void d.audit.record(root, { ...entry, outcome: "ok" }).catch(() => {});
    d.notifier.toast(d.copy("ownAdded", { label: o.label }));
    clis = await d.agents.detect(true);
    emit();
    return true;
  }

  /** C3: esquece um agente da pessoa (o programa fica onde está). */
  async function removeOwn(id: string): Promise<void> {
    const root = d.workspace.root();
    const cli = cliOf(id);
    if (!cli?.own || watched.has(id) || testing.has(id)) return;
    if (!root) { d.notifier.toast(d.copy("needFolder")); return; }
    const entry = { action: "agents.own.remove", command: cli.acp ? acpCommand(cli.acp) : cli.program, scope: cli.label, approved: true, reason: d.copy("ownRemoveReason"), decidedAt: now() };
    try {
      await d.audit.record(root, entry);
    } catch (e) {
      d.notifier.toast(d.copy("noAudit", { error: String(e) }));
      return;
    }
    try {
      await d.backend.removeOwn(id);
      known.delete(id);
      void d.audit.record(root, { ...entry, outcome: "ok" }).catch(() => {});
    } catch (e) {
      void d.audit.record(root, { ...entry, outcome: "failed", reason: String(e) }).catch(() => {});
      d.notifier.toast(d.copy("ownNotRemoved", { error: String(e) }));
    }
    clis = await d.agents.detect(true);
    emit();
  }

  return {
    refresh,
    addOwn,
    removeOwn,
    test,
    install,
    signIn,
    choose,
    probe,
    /** `null`: ainda não se perguntou ao backend */
    rows: (): SetupRow[] | null =>
      clis && setupOrder(clis).map((cli) => {
        const k = known.get(cli.id) ?? {};
        return { cli, known: k, state: setupState(cli, k), testing: testing.has(cli.id), busy: watched.has(cli.id) };
      }),
    onChange: (f: () => void) => { listeners.add(f); return () => listeners.delete(f); },
  };
}

export type Setup = ReturnType<typeof makeSetup>;
