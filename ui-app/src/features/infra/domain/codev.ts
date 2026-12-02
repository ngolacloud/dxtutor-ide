/* ═════════ feature `infra` — domínio: o Co-Dev no painel do projecto aberto (I4) ═════════
   O contexto que cada «✦» do painel leva ao Co-Dev — o que o projecto declara, um ambiente com o que o cluster disse
   dele, um workload, o RUN — e o que lhe falta, que o Co-Dev pode propor (ficheiros revistos no editor antes de
   entrarem). Só dados, em texto de máquina (o pedido em si vem do catálogo da composição). PURO. */

import type { EnvState } from "./types";
import type { InfraOverview, Missing } from "./overview";
import { ENV_NAMES, workloadRows, type EnvName, type Target, type Targets, type WorkloadRow } from "./project-panel";

/** O que o Co-Dev pode propor quando falta ao projecto (a fonte de métricas não: precisa de um URL que só a pessoa sabe). */
export const PROPOSALS = ["devcontainer", "compose", "manifests", "environments", "runbooks", "slo"] as const;
export type Proposal = (typeof PROPOSALS)[number];
export const isProposal = (v: string): v is Proposal => (PROPOSALS as readonly string[]).includes(v);

/** O que falta e se pode propor, pela ordem do painel. */
export const proposals = (o: InfraOverview | null): Proposal[] =>
  PROPOSALS.filter((p) => (o?.missing ?? []).includes(p as Missing));

/** O ficheiro (ou a pasta) que cada proposta escreve — o caminho que o pedido nomeia. */
export function proposalPath(p: Proposal, o: InfraOverview | null): string {
  switch (p) {
    case "devcontainer": return ".devcontainer/devcontainer.json";
    case "compose": return "compose.yaml";
    case "manifests": return o?.deployManifests || "deploy/k8s";
    case "environments": return ".dxtutor/deploy.json";
    case "runbooks": return "runbooks/";
    case "slo": return ".dxtutor/slo.json";
  }
}

const list = (xs: string[]): string => (xs.length ? xs.join(", ") : "-");

/** O que o projecto declara, para o Co-Dev ler de uma vez (o resumo do `infra_overview`). */
export function overviewText(o: InfraOverview, targets?: Targets): string {
  const lines: string[] = [];
  lines.push(`tools on the PATH: ${list(o.tools.filter((t) => t.path).map((t) => t.name))}; missing: ${list(o.tools.filter((t) => !t.path).map((t) => t.name))}`);
  lines.push(`dev container: ${o.devcontainer ?? "-"}`);
  for (const c of o.compose) lines.push(`compose ${c.path}: services ${list(c.services)}; ports ${list(c.ports.map(String))}`);
  if (!o.compose.length) lines.push("compose: -");
  for (const m of o.manifests) lines.push(`manifests ${m.dir} (${m.kind}${m.deploy ? ", applied by the guided deploy" : ""}): ${list(m.resources.map((r) => `${r.kind}/${r.name}${r.namespace ? ` ns=${r.namespace}` : ""}`))}`);
  if (!o.manifests.length) lines.push(`manifests: - (the guided deploy applies ${o.deployManifests})`);
  lines.push(`IaC folders: ${list(o.iac)}`);
  for (const e of o.environments) lines.push(`environment ${e.name}: iac ${e.iac ?? "-"}${e.iac && !e.iacFound ? " (missing)" : ""}; vault ${e.vaultPath ?? "-"}`);
  if (!o.environments.length) lines.push("environments: - (no .dxtutor/deploy.json)");
  if (targets) for (const e of ENV_NAMES) lines.push(`${e} target: ${targets[e].ctx && targets[e].ns ? `context ${targets[e].ctx}, namespace ${targets[e].ns}` : "not chosen"}`);
  lines.push(`runbooks: ${list(o.runbooks.map((r) => `${r.path} (${r.steps} steps${r.schedule ? `, ${r.schedule}` : ""})`))}`);
  lines.push(`SLOs: ${list(o.slos.map((s) => `${s.name} ${s.objective}%/${s.period}`))}`);
  lines.push(`metrics source: ${o.metrics ?? "-"}`);
  if (o.missing.length) lines.push(`missing: ${o.missing.join(", ")}`);
  if (o.problems.length) lines.push(`not read: ${o.problems.join(", ")}`);
  return lines.join("\n");
}

const rowText = (w: WorkloadRow): string => {
  if (!w.live) return `${w.name}: not deployed`;
  const d = w.live;
  return `${w.name}: ${d.ready}/${d.rep} ready, status ${d.status}${d.restarts ? `, ${d.restarts} restarts` : ""}${d.err ? `, ${d.err}` : ""}${w.declared ? "" : " (not in the project's manifests)"}`;
};

/** Um ambiente: para onde aponta e o que o cluster disse de cada workload (o que o painel mostra). */
export function envText(env: EnvName, t: Target, read: { st: EnvState | null; error: string; done: boolean }, o: InfraOverview | null): string {
  const head = `environment ${env}: context ${t.ctx}, namespace ${t.ns}`;
  if (read.error) return `${head}\nthe cluster did not answer: ${read.error}`;
  if (!read.done) return `${head}\nnot read yet`;
  const rows = workloadRows(o, read.st);
  return [head, ...(rows.length ? rows.map(rowText) : ["nothing deployed"])].join("\n");
}

/** Um workload de um ambiente (o «✦» da linha). null = o painel já não o mostra. */
export function workloadText(env: EnvName, t: Target, st: EnvState | null, o: InfraOverview | null, name: string): string | null {
  const w = workloadRows(o, st).find((r) => r.name === name);
  return w ? `environment ${env}: context ${t.ctx}, namespace ${t.ns}\n${rowText(w)}` : null;
}

/** Um ambiente com algo para perguntar: um workload que caiu ou não está pronto, ou o cluster que não respondeu. */
export function envNeedsLook(read: { st: EnvState | null; error: string; done: boolean }): boolean {
  if (read.error) return true;
  return !!read.st?.deps.some((d) => d.status === "crash" || d.ready < d.rep);
}

/** O RUN que saiu mal (ou com erros): o comando, o código e o excerto do Run log. */
export function runText(r: { label: string; command: string; cwd: string; status: string; code: number | null; errors: number; warnings: number }, excerpt: string): string {
  return `RUN ${r.label}: \`${r.command}\` in ${r.cwd}\nstatus ${r.status}${r.code !== null ? ` (exit ${r.code})` : ""} · ${r.errors} errors · ${r.warnings} warnings${excerpt ? `\n\n${excerpt}` : ""}`;
}
