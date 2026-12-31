/* ═════════ acabar um ramo de gitflow, pedido por uma pessoa (2026-12-31) ═════════
   A paleta, o menu Project, o painel e o grafo passam por aqui: diz o que vai acontecer, pede a aprovação com os comandos
   exactos, e só dá o resultado quando o git acabou. Quem corre é a porta `finish` (o git real na app; o espelho nos
   testes), que pára no primeiro passo que falhar. Sem DOM e sem `window`. */
import type { ApprovalDecision, ApprovalRequest, ScmAuditPort } from "./extras-ports";
import type { MergeResult } from "./ports";
import type { ScmCopy } from "./messages";
import { finishPlan, isFlow } from "../domain/gitflow";

export interface FinishDeps {
  /** a pasta do repositório real, para o registo de auditoria; null sem ele */
  root(): string | null;
  branch(): string;
  exists(b: string): boolean;
  finish(b: string): MergeResult | null;
  approve(r: ApprovalRequest): Promise<ApprovalDecision>;
  audit: ScmAuditPort;
  toast(m: string): void;
  copy: ScmCopy;
}

export async function finishBranch(d: FinishDeps): Promise<boolean> {
  const branch = d.branch();
  if (!isFlow(branch)) { d.toast(d.copy("flowNotOn", { b: branch })); return false; }
  const plan = finishPlan(branch, d.exists), into = plan.into.join(" + ");
  if (plan.missing) { d.toast(d.copy("flowNoTarget", { b: plan.missing, branch })); return false; }
  const command = plan.commands.join("\n"), scope = d.copy("flowScope", { b: branch }), root = d.root();
  const a = await d.approve({ title: d.copy("flowAsk", { branch, into }), command, scope, destructive: true });
  const row = { action: "gitflow_finish", command, scope, approved: a.approved, reason: a.reason, decidedAt: a.decidedAt };
  const record = (outcome?: "sent" | "ok" | "failed"): void => { if (root) void d.audit.record(root, { ...row, outcome }).catch(() => undefined); };
  if (!a.approved) { record(); return false; }
  /* o ramo pode ter mudado com a pergunta aberta: o que se aprovou foi este */
  if (d.branch() !== branch) { d.toast(d.copy("flowMoved", { b: branch })); return false; }
  record("sent");
  const m = d.finish(branch), ok = !!m && (m.done ? await m.done : true);
  record(ok ? "ok" : "failed");
  if (ok) d.toast(d.copy(plan.tag ? "flowDoneTag" : "flowDone", { branch, into, tag: plan.tag ?? "" }));
  return ok;
}
