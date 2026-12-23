import type { MetricsOverview } from "../src/features/ops/domain/metrics";
import { budgetLine, capacityLine } from "../src/features/ops/domain/metrics";
import type { LogsOverview } from "../src/features/ops/domain/logs";
import { serviceLine } from "../src/features/ops/domain/logs";
import { describe, expect, it, vi } from "vitest";
import { driftDue, driftKey, eventsFor, findingLabel, forceUnlock, importDraft, isAddress, kubeCmd, movedDraft, planText, podTrouble, q, securityFindings, servicePort, DRIFT_EVERY_MS, STAGES_HELM } from "../src/features/ops/domain/commands";
import { makeOps } from "../src/features/ops/application/ops-service";
import type { ApprovalRequest, OpsPort } from "../src/features/ops/application/ports";
import type { AcceptedRisk, IacFinding, IacPlan, IacState, KubeTarget, PipelineRun, Runbook, Stage } from "../src/features/ops/domain/types";
import { renderOps } from "../src/features/ops/ui/ops-view";

/* A9 (docs/v2/UI-AUDIT.md item 10): DevOps em só leitura — o plano de IaC como diff, o namespace do
 * Kubernetes do pane Infra, as CLIs de cloud — e toda a mudança como um comando mostrado por inteiro,
 * aprovado e corrido num terminal. */

const T: KubeTarget = { kubeconfig: "/home/u/.kube/my config", context: "kind-dev", namespace: "shop" };

describe("domínio: os comandos exactos", () => {
  it("aspas de shell e o kubeconfig/contexto/namespace sempre explícitos", () => {
    expect(q("web-1")).toBe("web-1");
    expect(q("it's")).toBe(`'it'\\''s'`);
    expect(kubeCmd.undo(T, "web", 2)).toBe("kubectl --kubeconfig '/home/u/.kube/my config' --context kind-dev -n shop rollout undo deploy/web --to-revision=2");
    expect(kubeCmd.logs({ ...T, kubeconfig: "" }, "deploy", "web")).toBe("kubectl --context kind-dev -n shop logs -f deploy/web --tail=200");
    expect(kubeCmd.portForward({ ...T, kubeconfig: "" }, "web", 8080, "80")).toBe("kubectl --context kind-dev -n shop port-forward svc/web 8080:80");
    expect(kubeCmd.exec({ ...T, kubeconfig: "" }, "db-0")).toBe("kubectl --context kind-dev -n shop exec -it db-0 -- sh");
    expect(forceUnlock("tofu", "infra/prod", "a1b2-c3")).toBe("cd infra/prod && tofu force-unlock -force a1b2-c3");
    expect(forceUnlock("terraform", ".", "x y")).toBe("terraform force-unlock -force 'x y'");
    expect(servicePort(["80→8080/TCP"])).toBe("80");
  });

  it("um pod com problemas, os eventos de um objecto e o plano em texto", () => {
    expect(podTrouble({ name: "a", phase: "Running", ready: "1/1", restarts: 0, node: "", created: "", reason: null })).toBe(false);
    expect(podTrouble({ name: "b", phase: "Running", ready: "0/1", restarts: 6, node: "", created: "", reason: "CrashLoopBackOff" })).toBe(true);
    expect(eventsFor([{ kind: "Warning", reason: "BackOff", object: "pod/b", message: "x", count: 2, last: "" }, { kind: "Normal", reason: "Pulled", object: "pod/a", message: "y", count: 1, last: "" }], "pod/b")).toHaveLength(1);
    const txt = planText({ ok: true, tool: "tofu", dir: "infra", refreshOnly: false, add: 1, change: 1, destroy: 0, notes: "", drift: [], changes: [{ address: "aws_s3_bucket.logs", action: "update", reason: "x", dependents: ["aws_cloudfront.cdn"], writeOnly: ["password_wo"], attrs: [{ name: "versioning", before: "false", after: "true", unknown: false, sensitive: false }] }] });
    expect(txt).toContain("+1 ~1 -0");
    expect(txt).toContain("versioning: false → true");
    expect(txt).toContain("blast radius: aws_cloudfront.cdn");
    expect(txt).toContain("write-only: password_wo");
  });

  it("r23 F4b: rascunhos import/moved, endereços, achados de segurança e quando o drift volta a ser verificado", () => {
    expect(importDraft("aws_s3_bucket.logs", "my-logs")).toBe('import {\n  to = aws_s3_bucket.logs\n  id = "my-logs"\n}\n');
    expect(movedDraft("aws_s3_bucket.a", "module.s3.aws_s3_bucket.a")).toBe("moved {\n  from = aws_s3_bucket.a\n  to   = module.s3.aws_s3_bucket.a\n}\n");
    for (const ok of ["aws_s3_bucket.logs", "module.a.aws_x.y[0]", 'module.a["k"].data.aws_x.y', "terraform_data.c"]) expect(isAddress(ok), ok).toBe(true);
    for (const bad of ["logs", "-destroy", "a.b; rm -rf /", ""]) expect(isAddress(bad), bad).toBe(false);
    expect(driftKey("infra", "aws_s3_bucket.logs")).toBe("drift:infra:aws_s3_bucket.logs");
    expect(driftDue(null, 5)).toBe(true);
    expect(driftDue(1000, 1000 + DRIFT_EVERY_MS - 1)).toBe(false);
    expect(driftDue(1000, 1000 + DRIFT_EVERY_MS)).toBe(true);
    expect(securityFindings(RUN_BLOCKED).map((f) => `${f.source}:${f.accepted}`)).toEqual(["built-in:false", "checkov:true", "tflint:false"]);
    expect(findingLabel(SECRET)).toBe("built-in secret-argument · infra/main.tf:7");
  });
});

const RUNBOOK: Runbook = {
  path: "runbooks/latency.md", title: "orders-api latency", about: ["Owner: Orders"], schedule: null, problems: [],
  steps: [
    { n: 1, title: "List the pods", kind: "check", command: "kubectl get pods", expect: "`Running`", refused: null },
    { n: 2, title: "Sync", kind: "action", command: "argocd app sync shop", expect: "Synced and Healthy", refused: null },
    { n: 3, title: "Page the db team?", kind: "decision", command: "", expect: "decided", refused: null },
    { n: 4, title: "Restart", kind: "check", command: "kubectl rollout restart deploy/web", expect: "", refused: "not_read_only: `kubectl rollout restart deploy/web` is not on the read-only allowlist" },
  ],
};
const SECRET: IacFinding = { source: "built-in", rule: "secret-argument", file: "infra/main.tf", line: 7, severity: "error", message: "`password` takes a secret from `var.db`", resource: null, key: "built-in:secret-argument:infra/main.tf:abc", accepted: false };
const stage = (id: string, status: Stage["status"], findings: IacFinding[] = [], extra: Partial<Stage> = {}): Stage => ({ id, status, summary: status, detail: "", hint: null, command: `${id} cmd`, findings, ms: 10, ...extra });
const RUN_BLOCKED: PipelineRun = {
  id: "a".repeat(64), kind: "terraform", tool: "tofu", dir: "infra", target: null, blocked: true, blockers: ["rules"], notes: "",
  plan: null,
  stages: [
    stage("init", "ok"), stage("fmt", "ok", [{ ...SECRET, source: "fmt", rule: "fmt", key: "fmt:1" }]),
    stage("rules", "failed", [SECRET]),
    stage("tflint", "ok", [{ ...SECRET, source: "tflint", rule: "terraform_unused_declarations", severity: "warning", key: "tflint:1" }]),
    stage("checkov", "ok", [{ ...SECRET, source: "checkov", rule: "CKV_AWS_18", resource: "aws_s3_bucket.logs", key: "checkov:1", accepted: true }]),
    stage("trivy", "not_installed", [], { hint: "Install Trivy" }),
  ],
};

const PLAN: IacPlan = { ok: true, tool: "tofu", dir: "infra", refreshOnly: false, add: 1, change: 0, destroy: 0, notes: "", drift: [], changes: [{ address: "terraform_data.web", action: "create", dependents: ["terraform_data.b"], writeOnly: [], monthlyCost: null, attrs: [{ name: "input", before: null, after: '{"image":"nginx"}', unknown: false, sensitive: false }, { name: "id", before: null, after: null, unknown: true, sensitive: false }] }] };
const DRIFT = { address: "aws_s3_bucket.logs", action: "update" as const, attrs: [{ name: "acl", before: '"private"', after: '"public-read"', unknown: false, sensitive: false }] };
const RUN_OK = (dir: string, target: string | null, plan: IacPlan = PLAN): PipelineRun => ({
  id: "b".repeat(64), kind: "terraform", tool: "tofu", dir, target, blocked: false, blockers: [], notes: "", plan: { ...plan, dir },
  stages: [stage("init", "ok"), stage("rules", "ok"), stage("tflint", "not_installed", [], { hint: "Install TFLint: curl …" }), stage("plan", "ok"), stage("drift", "ok"), stage("infracost", "not_installed", [], { hint: "Install infracost" })],
});
/* NOTAS-r23 point 4: a Helm chart run — no plan, no apply; the render is what the human reads. */
const RUN_CHART: PipelineRun = {
  id: "", kind: "helm", tool: "helm", dir: "deploy/chart", target: null, blocked: false, blockers: [], plan: null,
  notes: "a chart has no plan to apply: the guided deploy applies what it renders.",
  stages: [
    stage("lint", "ok"), stage("template", "ok", [], { summary: "2 objects", detail: "Deployment/dxtutor-web \u2190 templates/deployment.yaml" }),
    stage("checkov", "ok"),
    stage("trivy", "ok", [{ ...SECRET, source: "trivy", rule: "KSV-0001", file: "deploy/chart/templates/deployment.yaml", line: 17, severity: "warning", message: "privileged container", key: "trivy:ksv1" }]),
    stage("conftest", "ok"),
  ],
};

const STATE: IacState = { ok: true, tool: "tofu", dir: "infra", backend: "local", serial: 4, lineage: "lin-1", lockReadable: true, backupSerial: 3, notes: "", lock: { id: "lock-9", who: "ana@laptop", operation: "OperationTypeApply", created: "2026-11-26T10:00:00Z" }, resources: [{ address: "terraform_data.web", kind: "terraform_data", mode: "managed", module: null, id: "id-1", sensitive: ["input"] }] };

function fakes(target: KubeTarget | null = T) {
  const ran: string[] = [];
  const confirms: ApprovalRequest[] = [];
  let answer = true;
  const texts: Array<string | null> = [];
  const asked: Array<{ intent: string; context: Array<{ text: string }> }> = [];
  const toasts: string[] = [];
  const audited: Array<{ action: string; command: string; scope: string; approved: boolean; outcome?: string }> = [];
  let auditFails = false;
  let exit: number | null = null;
  const opened: string[] = [];
  const ticks: Array<() => void> = [];
  const pipelines: Array<{ dir: string; target: string | null }> = [];
  let nextRun: (dir: string, target: string | null) => PipelineRun = RUN_OK;
  let applyRefusal: string | null = null;
  let stageListener: ((e: { root: string; dir: string; stage: Stage }) => void) | null = null;
  let risks: AcceptedRisk[] = [];
  const accepted: Array<{ key: string; kind: string; label: string; reason: string }> = [];
  const stepCalls: Array<{ n: number; runId: string; approval: { reason: string } | null; vault: unknown }> = [];
  const judged: Array<{ id: number; matched: boolean; note: string }> = [];
  const shown: string[] = [];
  const tokens: string[] = [];
  const secrets: Array<string | null> = [];
  let metricsNow: MetricsOverview = { configured: false, url: null, auth: null, connected: false, version: null, notes: "not connected", hint: null, budgets: [], budgetErrors: [], capacity: null, capacityNotes: "" };
  let logsNow: LogsOverview = { configured: false, url: null, auth: null, connected: false, version: null, notes: "not connected", hint: null, services: [] };
  let evidenceFails = false;
  const port: OpsPort = {
    iacDirs: async () => [".", "infra"],
    iacPlan: async (_r, dir, refreshOnly) => ({ ...PLAN, dir, refreshOnly }),
    kubeState: async (t) => ({ ok: true, context: t.context, namespace: t.namespace, notes: "", pods: [{ name: "web-1", phase: "Running", ready: "0/1", restarts: 6, node: "n1", created: "", reason: "CrashLoopBackOff" }], services: [{ name: "web", kind: "ClusterIP", clusterIp: "10.0.0.5", ports: ["80→8080/TCP"] }], deployments: [{ name: "web", ready: "0/1", images: ["web:1.1"], revision: "2" }], events: [{ kind: "Warning", reason: "BackOff", object: "pod/web-1", message: "Back-off restarting failed container", count: 9, last: "" }] }),
    kubeHistory: vi.fn(async () => [{ revision: 2, replicaSet: "web-b", images: ["web:1.1"], created: "", replicas: 1 }, { revision: 1, replicaSet: "web-a", images: ["web:1.0"], created: "", replicas: 0 }]),
    cloudStatus: async () => [{ provider: "aws", installed: false, version: "", account: null, notes: "Install the AWS CLI v2" }, { provider: "gcloud", installed: true, version: "500.0.0", account: "shop-prod (ana@x)", notes: "" }, { provider: "az", installed: false, version: "", account: null, notes: "Install the Azure CLI" }],
    cloudInventory: async (p) => ({ ok: true, provider: p, commands: ["gcloud run services list --format=json"], notes: "", resources: [{ provider: p, kind: "run", name: "api", region: "europe-west1", status: "ready" }] }),
    pipeline: async (root, dir, target) => {
      pipelines.push({ dir, target });
      stageListener?.({ root, dir, stage: stage("init", "running") });
      stageListener?.({ root: "/other", dir, stage: stage("fmt", "running") });
      return nextRun(dir, target);
    },
    onStage: (f) => { stageListener = f; },
    applyCommand: async (_r, dir, id) => {
      if (applyRefusal) throw new Error(applyRefusal);
      return { command: `cd ${dir} && tofu apply -input=false '/data/iac-plans/${id}.bin'`, planFile: `/data/iac-plans/${id}.bin`, tool: "tofu", dir, destroy: 0 };
    },
    iacState: async (_r, dir) => ({ ...STATE, dir }),
    risks: async () => risks,
    acceptRisk: async (_r, a) => { accepted.push(a); const r = { id: risks.length + 1, key: a.key, kind: a.kind, label: a.label, reason: a.reason, actor: "ana", at: 1, expires: 30 * 864e5 }; risks = [r, ...risks]; return r; },
    revokeRisk: async (_r, id) => { risks = risks.filter((r) => r.id !== id); return true; },
    runbooks: async () => [RUNBOOK],
    runStep: async (_r, path, n, runId, approval, vault) => {
      stepCalls.push({ n, runId, approval, vault });
      const s = RUNBOOK.steps.find((x) => x.n === n)!;
      if (s.refused) throw new Error(s.refused);
      return { id: 100 + n, runId, path, runbook: RUNBOOK.title, n, title: s.title, kind: s.kind, command: s.command, exitCode: 0, output: n === 1 ? "web-1 Running" : "pool 41 %", expect: s.expect, matched: n === 1 ? true : null, note: approval?.reason ?? null, actor: "ana", at: 1, ms: 12 };
    },
    decide: async (_r, path, n, runId, note) => ({ id: 200 + n, runId, path, runbook: RUNBOOK.title, n, title: "page?", kind: "decision", command: "", exitCode: null, output: "", expect: "", matched: null, note, actor: "ana", at: 1, ms: 0 }),
    judge: async (_r, id, matched, note) => { judged.push({ id, matched, note }); return true; },
    runs: async () => [],
    sources: async () => [{ kind: "cicd", connected: true, via: "gh as ana, read-only (runs, pull requests)", notes: "", hint: null }, { kind: "cost", connected: false, via: null, notes: "not connected", hint: "A read-only cost source…" }, { kind: "logs", connected: false, via: null, notes: "not connected", hint: "Add loki to .dxtutor/metrics.json…" }],
    exportEvidence: async () => { if (evidenceFails) throw new Error("db locked"); return { path: "docs/audit/evidence-2026-11.md", content: "# Evidence export — proj\n" }; },
    metrics: async () => metricsNow,
    metricsTokenSet: async (_r, url, token) => { tokens.push(`set ${url} ${token}`); },
    metricsTokenClear: async (_r, url) => { tokens.push(`clear ${url}`); },
    logs: async () => logsNow,
  };
  const o = makeOps({
    ops: port,
    world: {
      root: () => "/proj", kubeTarget: () => target,
      runInTerminal: (c) => { ran.push(c); return exit === null ? undefined : Promise.resolve(exit); },
      openFile: (f, l) => opened.push(`${f}:${l}`), now: () => 7_000, every: (_ms, f) => { ticks.push(f); return () => { ticks.length = 0; }; },
      showFile: (rel, content) => shown.push(`${rel}|${content}`), vault: () => ({ addr: "http://127.0.0.1:8200", namespace: null }),
    },
    human: { approve: async (r) => { confirms.push(r); return { approved: answer, reason: answer && r.reasonRequired ? "fixture bucket, not public" : "", decidedAt: 1 }; }, text: async () => texts.shift() ?? null, toast: (m) => toasts.push(m), secret: async () => secrets.shift() ?? null },
    audit: { record: async (e) => { if (auditFails) throw new Error("db locked"); audited.push(e); } },
    codev: { available: () => true, ask: (r) => asked.push(r) },
    say: (k, p) => (p ? `${k} ${JSON.stringify(p)}` : k),
  });
  return {
    o, ran, confirms, texts, asked, toasts, port, audited, opened, ticks, pipelines, accepted, stepCalls, judged, shown, tokens, secrets, breakEvidence: () => { evidenceFails = true; },
    metricsAre: (m: MetricsOverview) => { metricsNow = m; },
    logsAre: (g: LogsOverview) => { logsNow = g; },
    refuse: () => { answer = false; }, breakAudit: () => { auditFails = true; }, exitWith: (c: number) => { exit = c; },
    runs: (f: (dir: string, target: string | null) => PipelineRun) => { nextRun = f; }, refuseApply: (m: string) => { applyRefusal = m; },
  };
}

describe("o serviço", () => {
  it("r23 F4b: corre o pipeline na pasta escolhida e aplica o plano REVISTO com o comando do backend, aprovado e auditado com o resultado", async () => {
    const f = fakes();
    await f.o.refresh();
    expect(f.o.state().iac.dirs).toEqual([".", "infra"]);
    f.o.selectDir("infra");
    await f.o.runPipeline();
    expect(f.pipelines).toEqual([{ dir: "infra", target: null }]);
    const r = f.o.state().iac.run!;
    expect(r.plan?.changes[0].address).toBe("terraform_data.web");
    f.exitWith(0);
    await f.o.applyRun();
    expect(f.confirms[0]).toMatchObject({ command: `cd infra && tofu apply -input=false '/data/iac-plans/${"b".repeat(64)}.bin'`, scope: 'scopeIac {"dir":"infra","tool":"tofu"}', destructive: false });
    expect(f.ran).toEqual([f.confirms[0].command]);
    await vi.waitFor(() => expect(f.audited.map((a) => `${a.action}:${a.approved}:${a.outcome}`)).toEqual(["iac.apply:true:sent", "iac.apply:true:ok"]));
    expect(f.o.state().iac.applied).toEqual({ id: "b".repeat(64), code: 0 });
    f.o.askPlan("explain");
    expect(f.asked[0].context[0].text).toContain("create terraform_data.web");
    expect(f.asked[0].context[0].text).toContain("blast radius: terraform_data.b");
  });

  it("r23 F4b: um plano bloqueado não se aplica, e a recusa do backend chega ao humano sem nada correr", async () => {
    const f = fakes();
    await f.o.refresh();
    f.runs(() => RUN_BLOCKED);
    await f.o.runPipeline();
    await f.o.applyRun();
    expect(f.confirms).toEqual([]);
    f.runs((d, t) => RUN_OK(d, t));
    await f.o.runPipeline();
    f.refuseApply("the configuration changed after this plan: run the pipeline again");
    await f.o.applyRun();
    expect(f.toasts.at(-1)).toContain("applyRefused");
    expect(f.toasts.at(-1)).toContain("configuration changed");
    expect(f.confirms).toEqual([]);
    expect(f.ran).toEqual([]);
  });

  it("r23 F4b: os eventos de etapa de OUTRA pasta não entram; o drift agenda-se de 6 em 6 horas e avisa", async () => {
    const f = fakes();
    await f.o.refresh();
    expect(f.ticks).toHaveLength(1);
    const p = f.o.runPipeline();
    expect(f.o.state().iac.live?.map((s) => s.id)).toEqual(["init"]);
    await p;
    expect(f.o.state().iac.live).toBeNull();
    (f.port as { iacPlan: OpsPort["iacPlan"] }).iacPlan = async (_r, dir, refreshOnly) => ({ ...PLAN, dir, refreshOnly, changes: [], drift: [DRIFT] });
    f.ticks[0]();
    await vi.waitFor(() => expect(f.toasts.at(-1)).toContain("driftFound"));
    expect(f.o.state().iac.drift.at).toBe(7_000);
    expect(f.o.drifted()[0].address).toBe("aws_s3_bucket.logs");
    f.o.workspaceChanged();
    expect(f.ticks).toHaveLength(0);
    expect(f.o.state().iac.dirs).toBeNull();
  });

  it("r23 F4b: aceitar um risco pede um motivo, guarda-o no backend e marca o achado; revogar volta a bloquear", async () => {
    const f = fakes();
    await f.o.refresh();
    f.runs(() => RUN_BLOCKED);
    await f.o.runPipeline();
    await f.o.acceptFinding(SECRET.key);
    expect(f.confirms[0]).toMatchObject({ title: `acceptWhat {"what":"${findingLabel(SECRET)}"}`, reasonRequired: true });
    expect(f.accepted[0]).toEqual({ key: SECRET.key, kind: "finding", label: findingLabel(SECRET), reason: "fixture bucket, not public" });
    expect(f.o.state().iac.staleRisks).toBe(true);
    expect(f.o.security().find((x) => x.key === SECRET.key)?.accepted).toBe(true);
    expect(f.o.state().iac.risks[0].key).toBe(SECRET.key);
    await f.o.revokeRisk(f.o.state().iac.risks[0].id);
    expect(f.o.security().find((x) => x.key === SECRET.key)?.accepted).toBe(false);
    f.o.openFinding(SECRET.key);
    expect(f.opened).toEqual(["infra/main.tf:7"]);
    f.o.fixFinding(SECRET.key);
    expect(f.asked.at(-1)).toMatchObject({ intent: "change", context: [{ kind: "problem", path: "infra/main.tf" }] });
    f.refuse();
    await f.o.acceptFinding("checkov:1");
    expect(f.accepted).toHaveLength(1); // cancelled: nothing kept
  });

  it("r23 F4b: o drift — reverter é um pipeline dirigido, escrever no código vai ao Co-Dev, ignorar pede um motivo", async () => {
    const f = fakes();
    await f.o.refresh();
    f.o.selectDir("infra");
    (f.port as { iacPlan: OpsPort["iacPlan"] }).iacPlan = async (_r, dir, refreshOnly) => ({ ...PLAN, dir, refreshOnly, changes: [], drift: [DRIFT] });
    await f.o.checkDrift();
    f.o.driftRevert("aws_s3_bucket.logs");
    await vi.waitFor(() => expect(f.pipelines).toEqual([{ dir: "infra", target: "aws_s3_bucket.logs" }]));
    f.o.driftToCode("aws_s3_bucket.logs");
    expect(f.asked.at(-1)?.context[0].text).toContain('acl: "private" → "public-read"');
    await f.o.driftIgnore("aws_s3_bucket.logs");
    expect(f.accepted.at(-1)).toMatchObject({ key: "drift:infra:aws_s3_bucket.logs", kind: "drift" });
  });

  it("r23 F4b: o estado — força o desbloqueio com aprovação e o nome da pasta; mover e importar vão ao Co-Dev como blocos", async () => {
    const f = fakes();
    await f.o.refresh();
    f.o.selectDir("infra");
    f.o.setTab("state");
    await vi.waitFor(() => expect(f.o.state().iac.state.data?.serial).toBe(4));
    f.o.unlock();
    await vi.waitFor(() => expect(f.ran).toEqual(["cd infra && tofu force-unlock -force lock-9"]));
    expect(f.confirms[0]).toMatchObject({ destructive: true, confirmText: "infra" });
    f.texts.push("module.app.terraform_data.web");
    await f.o.moveResource("terraform_data.web");
    expect(f.asked.at(-1)?.context[0].text).toBe(movedDraft("terraform_data.web", "module.app.terraform_data.web"));
    f.texts.push("not an address");
    await f.o.moveResource("terraform_data.web");
    expect(f.toasts.at(-1)).toBe("badAddress");
    f.texts.push("aws_s3_bucket.logs", "my-logs");
    await f.o.importResource();
    expect(f.asked.at(-1)?.context[0].text).toBe(importDraft("aws_s3_bucket.logs", "my-logs"));
  });

  it("o Kubernetes: lê o namespace do pane Infra; ler logs corre logo; mudar pede aprovação", async () => {
    const f = fakes();
    await f.o.refresh();
    expect(f.o.state().kube.state?.pods[0].reason).toBe("CrashLoopBackOff");
    f.o.kubeAction("logs-pod", "web-1");
    expect(f.ran[0]).toContain("logs -f web-1");
    expect(f.confirms).toEqual([]);
    await f.o.history("web");
    expect(f.o.state().kube.history?.revisions.map((r) => r.revision)).toEqual([2, 1]);
    f.o.kubeAction("undo", "web", "1");
    await vi.waitFor(() => expect(f.ran).toHaveLength(2));
    expect(f.confirms[0].scope).toBe('scopeKube {"c":"kind-dev","n":"shop"}');
    expect(f.ran.at(-1)).toBe("kubectl --kubeconfig '/home/u/.kube/my config' --context kind-dev -n shop rollout undo deploy/web --to-revision=1");
    f.texts.push("3");
    await f.o.scale("web");
    expect(f.ran.at(-1)).toContain("scale deploy/web --replicas=3");
    f.texts.push("-1");
    await f.o.scale("web");
    expect(f.toasts.at(-1)).toBe("badReplicas");
    f.texts.push("18080");
    await f.o.portForward("web");
    expect(f.ran.at(-1)).toContain("port-forward svc/web 18080:80");
    f.o.askPod("web-1");
    expect(f.asked[0].context[0].text).toContain("Back-off restarting");
    f.o.kubeAction("delete-pod", "web-1");
    await vi.waitFor(() => expect(f.ran.at(-1)).toContain("delete pod web-1"));
    expect(f.confirms.at(-1)).toMatchObject({ destructive: true, confirmText: "web-1" });
    expect(f.audited.map((a) => `${a.action}:${a.approved}`)).toEqual(["kube.undo:true", "kube.scale:true", "kube.port-forward:true", "kube.delete-pod:true"]);
    expect(f.audited[0].scope).toBe('scopeKube {"c":"kind-dev","n":"shop"}');
  });

  it("uma aprovação que o registo de auditoria não guarda não corre", async () => {
    const f = fakes();
    await f.o.refresh();
    f.breakAudit();
    f.o.kubeAction("restart", "web");
    await vi.waitFor(() => expect(f.toasts.at(-1)).toContain("notAudited"));
    expect(f.ran).toEqual([]);
  });

  it("um apply que destrói pede o nome da pasta escrito; recusado, nada corre (e a recusa vai para o registo)", async () => {
    const f = fakes();
    f.o.selectDir("infra");
    (f.port as { applyCommand: OpsPort["applyCommand"] }).applyCommand = async (_r, dir, id) => ({ command: `cd ${dir} && tofu apply -input=false /p/${id}.bin`, planFile: "", tool: "tofu", dir, destroy: 1 });
    await f.o.runPipeline();
    f.refuse();
    await f.o.applyRun();
    expect(f.confirms[0]).toMatchObject({ destructive: true, confirmText: "infra" });
    expect(f.ran).toEqual([]);
    await vi.waitFor(() => expect(f.audited.map((a) => `${a.action}:${a.approved}`)).toEqual(["iac.apply:false"]));
  });

  it("sem cluster ligado no pane Infra, não lê nada", async () => {
    const f = fakes(null);
    await f.o.refresh();
    expect(f.o.state().kube.target).toBeNull();
    expect(f.o.state().kube.state).toBeNull();
  });

  it("a cloud: o estado das CLIs e o inventário só de leitura", async () => {
    const f = fakes();
    await f.o.refresh();
    await f.o.inventory("gcloud");
    expect(f.o.state().cloud.inventory.gcloud.resources[0].name).toBe("api");
  });
});

describe("a vista", () => {
  it("a cloud é uma linha por CLI, com os comandos em letra de código e sem HTML do backend", async () => {
    const f = fakes();
    await f.o.refresh();
    const st = f.o.state();
    const aws = st.cloud.status!.find((c) => !c.installed)!;
    aws.notes = "Run `aws configure` <img src=x>";
    const host = document.createElement("div");
    host.innerHTML = renderOps(((k: string) => k) as never, st, true, true);
    const row = [...host.querySelectorAll(".ops-card")].find((c) => c.querySelector("b")!.textContent === aws.provider)!;
    expect(row.querySelector("code")!.textContent).toBe("aws configure");
    expect(row.querySelector("img")).toBeNull();
    expect(row.querySelector('[data-action="ops-inventory"]')).toBeNull();
    expect(host.querySelector(".ops-more")!.textContent).toContain("pipelineDetail");
  });

  it("desenha o plano com atributos, os pods com problemas e as acções, e as CLIs", async () => {
    const f = fakes();
    await f.o.refresh();
    await f.o.runPipeline();
    f.o.setTab("plan");
    f.o.toggleResource("terraform_data.web");
    await f.o.history("web");
    const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${Object.values(p).join(",")}` : k);
    const host = document.createElement("div");
    host.innerHTML = renderOps(t as never, f.o.state(), true, true);
    expect(host.querySelector(".ops-res.a-create")?.textContent).toContain("terraform_data.web");
    expect(host.querySelectorAll(".ops-attr")).toHaveLength(2);
    expect(host.textContent).toContain("knownAfter");
    expect(host.querySelector(".ops-row.bad .ops-why")?.textContent).toBe("CrashLoopBackOff");
    expect(host.querySelector('[data-action="ops-undo"][data-on="web|1"]')).not.toBeNull();
    expect(host.querySelector('[data-action="ops-undo"][data-on="web|2"]')).toBeNull(); // the current revision
    expect(host.querySelector('[data-action="ops-inventory"][data-on="gcloud"]')).not.toBeNull();
    expect(host.querySelector('[data-action="ops-inventory"][data-on="aws"]')).toBeNull();
    expect(renderOps(t as never, f.o.state(), true, false)).toContain("needDesktop");
  });

  it("NOTAS-r23 ponto 4: um chart do Helm corre as suas etapas, não oferece «apply» e os achados apontam para o template", async () => {
    const f = fakes();
    await f.o.refresh();
    const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${Object.values(p).join(",")}` : k);
    const host = document.createElement("div");
    const draw = (): void => { host.innerHTML = renderOps(t as never, f.o.state(), true, true); };
    f.runs(() => RUN_CHART);
    await f.o.runPipeline();
    draw();
    expect([...host.querySelectorAll(".ops-stage b")].map((b) => b.textContent)).toEqual([...STAGES_HELM]);
    // nada a aplicar: o veredicto di-lo e não há botão de apply
    expect(host.querySelector(".ops-verdict")?.textContent).toBe("chartOk");
    expect(host.querySelector('[data-action="ops-apply"]')).toBeNull();
    // o plano é o que o helm desenhou (está na etapa `template`), por isso o separador do plano não finge um
    f.o.setTab("plan");
    draw();
    expect(host.textContent).toContain("noPlanYet");
    f.o.setTab("security");
    draw();
    const loc = host.querySelector(".ops-finding .ops-loc");
    expect(loc?.textContent).toBe("deploy/chart/templates/deployment.yaml:17");
    expect(host.querySelector(".ops-finding")?.classList.contains("bad")).toBe(false);
    // a faixa dos scanners (as etapas com estado) inclui o `lint` do chart
    expect([...host.querySelectorAll(".ops-chip")].filter((c) => /\bs-/.test(c.className)).map((c) => c.textContent?.split(" ·")[0]))
      .toEqual(["lint", "checkov", "trivy", "conftest"]);
  });

  it("ADR-0015 O5: uma unidade do Terragrunt mostra as etapas do Terraform e oferece o apply do plano revisto; sem ele, só diz o que instalar", async () => {
    const f = fakes();
    await f.o.refresh();
    const t = (k: string) => k;
    const host = document.createElement("div");
    const draw = (): void => { host.innerHTML = renderOps(t as never, f.o.state(), true, true); };
    f.runs((dir, target) => ({ ...RUN_OK(dir, target), kind: "terragrunt", tool: "terragrunt" }));
    await f.o.runPipeline();
    draw();
    expect(host.querySelector('[data-action="ops-apply"]')).not.toBeNull();
    f.runs((dir, target) => ({ ...RUN_OK(dir, target), id: "", kind: "terragrunt", tool: "", stages: [], plan: null, blocked: true, blockers: ["init"], notes: "Install Terragrunt" }));
    await f.o.runPipeline();
    draw();
    expect(host.textContent).toContain("Install Terragrunt");
    expect(host.querySelector('[data-action="ops-apply"]')).toBeNull();
  });

  it("r23 F4b: as etapas «não instalado» com a dica, nunca verdes; o veredicto bloqueado; achados, drift e estado nos seus separadores", async () => {
    const f = fakes();
    await f.o.refresh();
    const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${Object.values(p).join(",")}` : k);
    const host = document.createElement("div");
    const draw = (): void => { host.innerHTML = renderOps(t as never, f.o.state(), true, true); };
    f.runs(() => RUN_BLOCKED);
    await f.o.runPipeline();
    draw();
    const trivy = host.querySelector(".ops-stage.s-not_installed");
    expect(trivy?.textContent).toContain("stNotInstalled");
    expect(trivy?.textContent).toContain("Install Trivy");
    expect(host.querySelector(".ops-stage.s-ok .ops-st")?.textContent).toBe("stOk");
    expect(host.querySelector(".ops-verdict.bad")?.textContent).toBe("blocked:rules");
    expect(host.querySelector('[data-action="ops-apply"]')).toBeNull();
    expect(host.querySelector('[data-action="ops-tab"][data-on="security"] .ops-badge')?.textContent).toBe("1");
    f.o.setTab("security");
    draw();
    expect([...host.querySelectorAll(".ops-finding")].map((r) => r.classList.contains("bad"))).toEqual([true, false, false]);
    expect(host.querySelector('[data-action="ops-accept"]')?.getAttribute("data-on")).toBe(SECRET.key);
    expect(host.querySelector(".ops-chip.s-not_installed")?.textContent).toContain("trivy");
    f.runs((d, tg) => RUN_OK(d, tg));
    await f.o.runPipeline();
    draw();
    expect(host.querySelector(".ops-verdict.ok")?.textContent).toBe("readyToApply:1");
    expect(host.querySelector('[data-action="ops-apply"]')).not.toBeNull();
    f.o.setTab("plan");
    draw();
    expect(host.querySelector(".ops-blast")?.textContent).toBe("blast:1");
    expect(host.textContent).toContain("costNotInstalled");
    (f.port as { iacPlan: OpsPort["iacPlan"] }).iacPlan = async (_r, dir, refreshOnly) => ({ ...PLAN, dir, refreshOnly, changes: [], drift: [DRIFT] });
    await f.o.checkDrift();
    f.o.setTab("drift");
    draw();
    expect(host.textContent).toContain("driftWho");
    expect(host.querySelector('[data-action="ops-drift-revert"]')?.getAttribute("data-on")).toBe("aws_s3_bucket.logs");
    f.o.setTab("state");
    await vi.waitFor(() => expect(f.o.state().iac.state.data).not.toBeNull());
    draw();
    expect(host.querySelector('[data-action="ops-unlock"]')).not.toBeNull();
    expect(host.textContent).toContain("sensitiveIn:input");
    expect(host.textContent).not.toContain("id-1-secret");
  });

  it("r23 F5a: os runbooks, as fontes «não ligadas» e o botão das evidências", async () => {
    const f = fakes();
    await f.o.refresh();
    const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${Object.values(p).join(",")}` : k);
    const host = document.createElement("div");
    host.innerHTML = renderOps(t as never, f.o.state(), true, true);
    const steps = host.querySelectorAll(".ops-rb .ops-step");
    expect(steps).toHaveLength(4);
    expect(steps[3].classList.contains("s-refused")).toBe(true);
    expect(steps[3].querySelector('[data-action="ops-rb-run"]')).toBeNull();
    expect(steps[3].textContent).toContain("not_read_only");
    expect(host.querySelector('[data-action="ops-evidence"]')).not.toBeNull();
    expect(host.textContent).toContain("srcNotConnected");
    expect(host.textContent).toContain("gh as ana, read-only");
  });
});

describe("r23 F5a: runbooks como código", () => {
  it("uma verificação corre sem perguntar; uma acção só com aprovação e motivo, com o Vault só nesse passo; uma decisão regista as palavras", async () => {
    const f = fakes();
    await f.o.refresh();
    await f.o.runStep(1);
    expect(f.confirms).toHaveLength(0);
    expect(f.stepCalls[0]).toMatchObject({ n: 1, runId: "run-7000", approval: null, vault: null });
    expect(f.o.state().rb.results[1].matched).toBe(true);
    await f.o.runStep(2);
    expect(f.confirms[0]).toMatchObject({ reasonRequired: true, command: expect.stringContaining("argocd app sync shop") });
    expect(f.confirms[0].command).toContain("rbVaultEnv");
    expect(f.stepCalls[1]).toMatchObject({ n: 2, runId: "run-7000", approval: { reason: "fixture bucket, not public" }, vault: { addr: "http://127.0.0.1:8200", namespace: null } });
    f.texts.push("yes, the pool was full");
    await f.o.judge(2, true);
    expect(f.judged[0]).toEqual({ id: 102, matched: true, note: "yes, the pool was full" });
    expect(f.o.state().rb.results[2].matched).toBe(true);
    f.texts.push("no: the pool recovered");
    await f.o.runStep(3);
    expect(f.o.state().rb.results[3].note).toBe("no: the pool recovered");
    await f.o.runStep(4);
    expect(f.toasts.at(-1)).toContain("not_read_only");
    f.o.askStep(1);
    expect(f.asked.at(-1)?.context[0].text).toContain("web-1 Running");
    expect(f.asked.at(-1)?.context[0].text).toContain("next: step 2 [action] Sync");
    f.o.newRun();
    expect(f.o.state().rb.results).toEqual({});
  });

  it("uma acção recusada no diálogo não corre", async () => {
    const f = fakes({ approve: false } as never);
    await f.o.refresh();
    f.refuse();
    await f.o.runStep(2);
    expect(f.stepCalls).toHaveLength(0);
  });

  it("exportar evidências escreve o ficheiro dentro do projecto e abre-o; uma falha diz-se", async () => {
    const f = fakes();
    await f.o.refresh();
    await f.o.exportEvidence();
    expect(f.shown).toEqual(["docs/audit/evidence-2026-11.md|# Evidence export — proj\n"]);
    expect(f.toasts.at(-1)).toContain("evidenceDone");
    f.breakEvidence();
    await f.o.exportEvidence();
    expect(f.toasts.at(-1)).toContain("evidenceFailed");
  });
});


describe("NOTAS-r23 ponto 3: a fonte de métricas no Ops", () => {
  const LIVE: MetricsOverview = {
    configured: true, url: "http://prom:9090", auth: "keychain", connected: true, version: "3.16.0", notes: "", hint: null,
    budgets: [
      { service: "web", objective: 99.9, period: "30d", errorRatio: 0.0003, remaining: 0.7, burn1h: 0.4, exhausted: false, queries: [], notes: "" },
      { service: "api", objective: 99, period: "30d", errorRatio: 0.02, remaining: -1, burn1h: 3.2, exhausted: true, queries: [], notes: "" },
      { service: "idle", objective: 99, period: "7d", errorRatio: null, remaining: null, burn1h: null, exhausted: false, queries: [], notes: "no requests in the last 7d" },
    ],
    budgetErrors: ["batch: Prometheus answered 400: parse error"],
    capacity: { cpu: { requested: 3.8, allocatable: 4, percent: 95 }, memory: { requested: 4e9, allocatable: 16e9, percent: 25 }, maxPercent: 85, over: true, queries: [] },
    capacityNotes: "",
  };
  it("as linhas do orçamento e da capacidade dizem o mesmo que o backend", () => {
    expect(budgetLine(LIVE.budgets[0])).toBe("web: 70% of the 30d budget left (burn 0.4× in the last hour)");
    expect(budgetLine(LIVE.budgets[1])).toBe("api: 100% of the 30d budget overspent (burn 3.2× in the last hour)");
    expect(budgetLine(LIVE.budgets[2])).toBe("idle: no requests in the last 7d");
    expect(capacityLine(LIVE.capacity!)).toBe("CPU 95% · memory 25% of the allocatable requested (limit 85%)");
  });
  it("o token vai para o keychain por um campo escondido; apagar também; e a vista mostra orçamentos e capacidade", async () => {
    const f = fakes();
    f.metricsAre(LIVE);
    await f.o.refresh();
    f.secrets.push("s3cr3t-read");
    await f.o.setMetricsToken();
    f.secrets.push(null);
    await f.o.setMetricsToken();
    await f.o.clearMetricsToken();
    expect(f.tokens).toEqual(["set http://prom:9090 s3cr3t-read", "clear http://prom:9090"]);
    expect(f.toasts).toEqual(["metricsTokenSaved", "metricsTokenCleared"]);
    expect(JSON.stringify(f.o.state())).not.toContain("s3cr3t");
    const host = document.createElement("div");
    const t = (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k);
    host.innerHTML = renderOps(t as never, f.o.state(), true, true);
    const text = host.textContent ?? "";
    expect(text).toContain("web: 70% of the 30d budget left");
    expect(text).toContain("api: 100% of the 30d budget overspent");
    expect(text).toContain("batch: Prometheus answered 400");
    expect(text).toContain("CPU 95%");
    expect(host.querySelector('[data-action="ops-metrics-token"]')).not.toBeNull();
    // auth none: no token buttons; not connected: why and how
    f.metricsAre({ ...LIVE, auth: "none", connected: false, notes: "http://prom:9090 is not reachable", hint: "check the URL", budgets: [], budgetErrors: [], capacity: null });
    await f.o.loadSources();
    host.innerHTML = renderOps(t as never, f.o.state(), true, true);
    expect(host.querySelector('[data-action="ops-metrics-token"]')).toBeNull();
    expect(host.textContent).toContain("is not reachable");
    // not configured: nothing beyond the source row
    f.metricsAre({ ...LIVE, configured: false, url: null, auth: null, connected: false });
    await f.o.loadSources();
    host.innerHTML = renderOps(t as never, f.o.state(), true, true);
    expect(host.querySelector('[data-action="ops-metrics-reload"]')).toBeNull();
  });
});

/* NOTAS-r23 ponto 3(b): a fonte de logs (Loki) — o que o Ops mostra, e o que ela RECUSA adivinhar */
describe("NOTAS-r23 ponto 3(b): a fonte de logs no Ops", () => {
  const LIVE: LogsOverview = {
    configured: true, url: "http://loki:3100", auth: "keychain", connected: true, version: "3.5.1", notes: "", hint: null,
    services: [
      { service: "web", selector: '{app="web"}', errorFilter: '|= "level=error"', lastHour: 12, notes: "" },
      { service: "api", selector: '{app="api"}', errorFilter: null, lastHour: 4310, notes: "" },
      { service: "quiet", selector: '{app="quiet"}', errorFilter: null, lastHour: null, notes: "no lines in the last hour" },
      { service: "batch", selector: null, errorFilter: null, lastHour: null, notes: "no log selector in .dxtutor/slo.json" },
    ],
  };
  it("a linha de cada serviço diz o mesmo que o backend, e o que não sabe não o inventa", () => {
    expect(serviceLine(LIVE.services[0])).toBe('web: 12 error lines in the last hour · {app="web"} |= "level=error"');
    expect(serviceLine(LIVE.services[1])).toBe('api: 4310 lines in the last hour · {app="api"}');
    expect(serviceLine(LIVE.services[2])).toBe('quiet: no lines in the last hour · {app="quiet"}');
    expect(serviceLine(LIVE.services[3])).toBe("batch: no log selector in .dxtutor/slo.json");
  });
  const draw = (st: unknown): string => {
    const host = document.createElement("div");
    const t = (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k);
    host.innerHTML = renderOps(t as never, st as never, true, true);
    return host.textContent ?? "";
  };
  it("o Ops mostra o Loki, a versão, cada selector — e a fonte `logs` na lista", async () => {
    const f = fakes();
    f.logsAre(LIVE);
    await f.o.refresh();
    const text = draw(f.o.state());
    expect(text).toContain("http://loki:3100");
    expect(text).toContain("3.5.1");
    expect(text).toContain('web: 12 error lines in the last hour · {app="web"} |= "level=error"');
    expect(text).toContain("logsEveryLine");
    expect(text).toContain("batch: no log selector in .dxtutor/slo.json");
    expect(text).toContain("srcLogs");
  });
  it("o token do Loki vai para o keychain na conta do URL dele (o mesmo comando das métricas)", async () => {
    const f = fakes();
    f.logsAre(LIVE);
    await f.o.refresh();
    f.secrets.push("loki-read-token");
    await f.o.setLogsToken();
    await f.o.clearLogsToken();
    expect(f.tokens).toEqual(["set http://loki:3100 loki-read-token", "clear http://loki:3100"]);
    expect(JSON.stringify(f.o.state())).not.toContain("loki-read-token");
  });
  it("sem selectores diz o que acrescentar ao slo.json; sem Loki não desenha a secção", async () => {
    const f = fakes();
    f.logsAre({ ...LIVE, services: [LIVE.services[3]] });
    await f.o.refresh();
    expect(draw(f.o.state())).toContain("logsNoSelectors");
    const g = fakes();
    g.logsAre({ configured: false, url: null, auth: null, connected: false, version: null, notes: "not connected", hint: null, services: [] });
    await g.o.refresh();
    expect(draw(g.o.state())).not.toContain("logsTitle");
  });
  it("Loki configurado mas sem responder: diz porque não, e não finge números", async () => {
    const f = fakes();
    f.logsAre({ ...LIVE, connected: false, version: null, notes: "http://loki:3100 is not reachable", hint: "check the URL", services: [] });
    await f.o.refresh();
    const text = draw(f.o.state());
    expect(text).toContain("http://loki:3100 is not reachable");
    expect(text).toContain("check the URL");
    expect(text).not.toContain("error lines in the last hour");
  });
});
