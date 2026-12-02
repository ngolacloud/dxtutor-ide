/* ═════════ feature `infra` — caso de uso: o Co-Dev no painel do projecto aberto (I4) ═════════
   Cada «✦» do painel vira um pedido ao Co-Dev pelo `codev.ask` partilhado, com o contexto que o painel tem à mão:
   o projecto (o `infra_overview`), um ambiente, um workload, o RUN. Perguntar (`explain`) segue logo e não muda nada;
   propor um ficheiro que falta (`change`) fica no compositor para a pessoa enviar, e o que o Co-Dev escrever é revisto
   no editor antes de entrar. Sem Co-Dev, nada acontece. Sem DOM. */

import { envText, overviewText, proposalPath, runText, workloadText, type Proposal } from "../domain/codev";
import type { EnvName } from "../domain/project-panel";
import type { ProjectPanelState } from "./project-panel";
import type { InfraCodevKey } from "../../infra-codev-messages";

/** O pedido, na forma do `codev.ask` (features/codev/domain/ask.ts), sem o importar. */
export interface InfraAsk {
  intent: "explain" | "change";
  text: string;
  context: { kind: "problem" | "file"; label: string; text: string; path?: string }[];
  send: boolean;
}
export interface InfraAssistPorts {
  codev: { available(): boolean; ask(r: InfraAsk): void };
  copy(k: InfraCodevKey, p?: Record<string, string | number>): string;
  /** o nome da pasta aberta (o rótulo do contexto) */
  name(root: string): string;
}
export interface RunFacts { label: string; command: string; cwd: string; status: string; code: number | null; errors: number; warnings: number }

export function makeInfraAssist(p: InfraAssistPorts) {
  const project = (s: ProjectPanelState): InfraAsk["context"][number] | null =>
    s.root && s.overview ? { kind: "problem", label: `infra · ${p.name(s.root)}`, text: overviewText(s.overview, s.targets) } : null;
  const ok = (s: ProjectPanelState): boolean => p.codev.available() && !!s.root && !!s.overview;

  return {
    available: (): boolean => p.codev.available(),
    /** «✦ Review the infrastructure»: o que falta ou é arriscado, sem mudar nada */
    askProject(s: ProjectPanelState): boolean {
      const c = project(s);
      if (!ok(s) || !c) return false;
      p.codev.ask({ intent: "explain", text: p.copy("askProject"), context: [c], send: true });
      return true;
    },
    /** o «✦» de um ambiente: o que está mal nele (lê o cluster pela ferramenta `ide`, só leitura) */
    askEnv(s: ProjectPanelState, env: EnvName): boolean {
      const t = s.targets[env];
      if (!ok(s) || !t.ctx || !t.ns) return false;
      const target = `${t.ctx}/${t.ns}`;
      p.codev.ask({ intent: "explain", text: p.copy("askEnv", { env, target }), context: [{ kind: "problem", label: `${env} · ${target}`, text: envText(env, t, s.envs[env], s.overview) }, project(s)!], send: true });
      return true;
    },
    /** o «✦» de um workload que caiu ou não está pronto */
    askWorkload(s: ProjectPanelState, env: EnvName, name: string): boolean {
      const t = s.targets[env];
      if (!ok(s) || !t.ctx || !t.ns) return false;
      const text = workloadText(env, t, s.envs[env].st, s.overview, name);
      if (!text) return false;
      const target = `${t.ctx}/${t.ns}`;
      p.codev.ask({ intent: "explain", text: p.copy("askWorkload", { name, env, target }), context: [{ kind: "problem", label: `${name} · ${env}`, text }], send: true });
      return true;
    },
    /** o «✦» do RUN que saiu mal: o comando, o código e o excerto do Run log */
    askRun(run: RunFacts | null, excerpt: string): boolean {
      if (!p.codev.available() || !run) return false;
      p.codev.ask({ intent: "explain", text: p.copy("askRun"), context: [{ kind: "problem", label: `RUN · ${run.label}`, text: runText(run, excerpt) }], send: true });
      return true;
    },
    /** «✦ Propose…»: o Co-Dev escreve o que falta; o pedido fica no compositor e a escrita é revista no editor */
    propose(s: ProjectPanelState, what: Proposal): boolean {
      const c = project(s);
      if (!ok(s) || !c) return false;
      const path = proposalPath(what, s.overview);
      p.codev.ask({ intent: "change", text: p.copy(what, { path }), context: [{ ...c, path }], send: false });
      return true;
    },
  };
}

export type InfraAssist = ReturnType<typeof makeInfraAssist>;
