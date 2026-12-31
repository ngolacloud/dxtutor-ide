/* ═══════════ Co-Dev — adaptador: o backend ACP para o motor da conversa (ADR-0010 A2) ═══════════
   Os mesmos comandos `agents_acp_*` e o mesmo `acp://event` das Definições (features/agents), e o catálogo
   das CLIs (`agents_detect`): só as que falam ACP e estão instaladas entram no compositor. O comando é a linha do
   catálogo que o backend aceita (`acpCommand`); a UI nunca o compõe de outra forma. */

import { bus } from "../../../app/bus";
import { services } from "../../../app/services";
import { acpCommand, parseAuthRefusal } from "../../agents/domain/acp";
import type { AgentCli } from "../../agents/domain/agents";
import { tauriAcp, tauriAgents, tauriSetup } from "../../agents/infrastructure/tauri";
import type { AcpEngineAgent, AcpEngineBackend } from "../application/acp-engine";
import type { AgentTest } from "../../agents/domain/setup";
import { invoke } from "../../../platform/tauri/core";
import { acpTurnDiff, acpTurnFile } from "../../../platform/tauri/codev-agent";
import * as bridge from "./legacy-bridge";

/** O arranque com issue, worktree e retoma e o diff do turno (A2e) juntam-se aqui ao cliente comum. */
export const acpBackend: AcpEngineBackend = {
  ...tauriAcp(() => !!bridge.diskRoot()),
  // A7: a retoma, as imagens e a verificação final são só do Co-Dev
  start: (root, agent, command, issue, where, resume, tools) =>
    invoke("agents_acp_start", { root, agent, command, issue: issue ?? null, worktree: !!where?.worktree, project: where?.project ?? null, resume: resume ?? null, tools: tools ?? [] }),
  prompt: (run, text, images, checks, planning) => invoke<string>("agents_acp_prompt", { run, text, images: images?.length ? images : null, checks: checks ?? null, planning: !!planning }),
  // com os agentes da conta desligados nas Definições, as conversas deles não se oferecem
  sessions: (root) => (bridge.isDesktop() && bridge.acpEngineOn() ? invoke<unknown>("agents_acp_sessions", { root }) : Promise.resolve([])),
  turnDiff: acpTurnDiff, turnFile: acpTurnFile, options: (run, options) => invoke<unknown>("agents_acp_options", { run, options }),
};

const toAgent = (c: AgentCli): AcpEngineAgent | null =>
  c.acp ? { id: c.id, label: c.label, command: c.acp.found ? acpCommand(c.acp) : null, install: c.acp.install } : null;

let known: AcpEngineAgent[] = [];
let loading: Promise<AcpEngineAgent[]> | null = null;

/** As CLIs que falam ACP (instaladas ou não); a 1.ª chamada pergunta ao backend, as outras lêem o que veio. */
export function acpAgents(force = false): Promise<AcpEngineAgent[]> {
  if (!bridge.isDesktop()) return Promise.resolve([]);
  if (!loading || force)
    loading = tauriAgents(() => true)
      .detect()
      .then((list) => (known = (Array.isArray(list) ? list : []).map(toAgent).filter((a): a is AcpEngineAgent => !!a)))
      .catch(() => (known = []))
      .then((list) => {
        // o nome do agente escolhido só se conhece agora: o compositor e a conversa vazia já se tinham desenhado com o id
        const id = bridge.codevEngine();
        if (id) bus.emit("agent:account", { id });
        return list;
      });
  return loading;
}
/** ADR-0010 C4: as escolhas guardadas de um agente (relidas: as Definições também as mudam) e guardá-las. */
export const acpChosen = async (id: string): Promise<Record<string, string>> =>
  ((await tauriAgents(() => true).detect()).find((c) => c.id === id)?.chosen ?? {});
export const saveAcpChosen = (id: string, chosen: Record<string, string>): Promise<void> => tauriSetup(() => true).saveOptions(id, chosen);
/** ADR-0010 C4: pergunta ao agente o que oferece, sem abrir uma conversa: o teste de ligação auditado das Definições
 *  (nenhum pedido vai ao modelo). `null`: não respondeu (a razão está nas Definições). */
export const acpProbe = (id: string): Promise<AgentTest | null> => services.agents?.probe(id) ?? Promise.resolve(null);
/** O que já se sabe, sem esperar (o compositor desenha-se de forma síncrona). */
export const acpAgentsKnown = (): AcpEngineAgent[] => known;
export const acpAgent = async (id: string): Promise<AcpEngineAgent | null> => (await acpAgents(true)).find((a) => a.id === id) ?? null;
/** ADR-0010 C2: o programa diz se a pessoa entrou (o arranque não espera mais de 4 s por ele: `null`). */
export const acpSignedIn = (id: string): Promise<boolean | null> =>
  Promise.race([
    tauriSetup(() => true).check(id).then((c) => c?.signedIn ?? null, () => null),
    new Promise<null>((r) => setTimeout(() => r(null), 4000)),
  ]);
export const acpAuthMessage = (error: unknown, a: AcpEngineAgent): string | null =>
  parseAuthRefusal(error, { agent: a.id, label: a.label })?.message ?? null;
