/* ═════════ feature `integration` — raiz de composição (Multi Co-Dev, fase 4) ═════════
   O painel «Rever e integrar» de uma issue, só na app desktop: a faixa «Co-Devs» e o painel da issue no Project
   abrem-no por `services.integration.open(key, project?)` (no acto: esta feature avalia depois delas). O caso de uso recebe o
   backend (`infrastructure/tauri.ts`), o diálogo de aprovação partilhado, o registo de auditoria das recusas, o
   secret scan que pede um motivo (`services.protect.guard`), o Co-Dev (`services.codevReview`: o provedor e o
   modelo do revisor, fechar a sessão da issue) e o Project (gravar as verificações obrigatórias, reler). As regras
   (as três condições, o comando exacto, a auditoria) vivem no Rust. Sem `window` aqui.
   Fase 5: a secção «Autonomia e pull request» do mesmo painel (`application/autonomy-service.ts`): o interruptor
   geral, as delegações, o registo da autonomia e o pull request; os passos da autonomia chegam por evento (avisam
   mesmo com o painel fechado). */
import { registerActions } from "../../app/actions";
import { requestApproval } from "../../app/approval";
import { currentLocale, translator } from "../../app/i18n";
import { services } from "../../app/services";
import { workspaceProjects } from "../../app/workspace-projects";
import { auditClient } from "../../platform/tauri/audit";
import { isDesktop } from "../../platform/tauri/core";
import { projectClient } from "../../platform/tauri/project";
import { boardOf, issueRef, refLabel } from "./domain/issue-ref";
import { makeReviewService } from "./application/review-service";
import { makeAutonomyService } from "./application/autonomy-service";
import { INTEGRATION_MESSAGES, type IntegrationKey } from "./application/messages";
import { AUTONOMY_MESSAGES, type AutonomyKey } from "./application/autonomy-messages";
import { autonomyGateway, reviewGateway } from "./infrastructure/tauri";
import * as B from "./infrastructure/legacy-bridge";
import { renderPanel, showPanel, PANEL_ID } from "./ui/panel-view";
import { readGrantForm, renderAutonomy } from "./ui/autonomy-view";

const t = translator(INTEGRATION_MESSAGES);
const ta = translator(AUTONOMY_MESSAGES);

export const reviews = makeReviewService({
  gateway: reviewGateway,
  root: () => B.root(),
  approve: (r) => requestApproval(r),
  audit: (root, entry) => auditClient().record(root, entry),
  guard: (f) => (services.protect ? services.protect.guard(f) : f()),
  reviewer: () => ({ ...(services.codevReview?.reviewer() ?? {}), language: currentLocale() }),
  reviewerReady: () => services.codevReview?.ready() ?? Promise.resolve(true),
  // the test command of the issue's project: the folder's, or the one the workspace found in it (H2)
  detectedTest: (project) => (project ? (workspaceProjects.list().find((p) => p.path === project)?.test ?? null) : B.detectedTest()),
  setChecks: async (checks, project) => {
    const root = B.root();
    if (!root) throw new Error("no folder");
    await projectClient().apply(boardOf(root, project), { op: "settings", checks }, root);
    services.project?.refresh();
  },
  closeSession: (session) => services.codevReview?.closeSession(session) ?? false,
  tellSession: (session, message) => services.codevReview?.tellSession(session, message) ?? Promise.resolve(false),
  workOn: (key) => services.project?.workOn(key) ?? Promise.resolve(),
  projectChanged: () => services.project?.refresh(),
  notify: (m) => B.notify(m),
  copy: (k: IntegrationKey, p) => t(k, p),
});

export const autonomy = makeAutonomyService({
  gateway: autonomyGateway,
  root: () => B.root(),
  approve: (r) => requestApproval(r),
  audit: (root, entry) => auditClient().record(root, entry),
  guard: (f) => (services.protect ? services.protect.guard(f) : f()),
  reviewer: () => ({ ...(services.codevReview?.reviewer() ?? {}), language: currentLocale() }),
  reviewChanged: (key) => {
    if (reviews.opened() === key) void reviews.refresh(key);
  },
  closeSession: (session) => services.codevReview?.closeSession(session) ?? false,
  tellSession: (session, message) => services.codevReview?.tellSession(session, message) ?? Promise.resolve(false),
  projectChanged: () => services.project?.refresh(),
  notify: (m) => B.notify(m),
  copy: (k: AutonomyKey, p) => ta(k, p),
});

function paint(): void {
  const key = reviews.opened();
  if (!key) return showPanel(null);
  const extra = renderAutonomy(ta, {
    key,
    overview: autonomy.overview(key),
    pr: autonomy.pr(key),
    error: autonomy.error(key),
    busy: autonomy.busy(key),
    audit: (id) => autonomy.audit(id),
    eventText: (code) => autonomy.eventText(code),
  });
  showPanel(
    renderPanel(t, { key, label: refLabel(key), state: reviews.state(key), error: reviews.error(key), stage: reviews.stage(key), busy: reviews.busy(key), detected: reviews.detected(key), extra }),
  );
}
reviews.onChange(paint);
autonomy.onChange(paint);

/** `issue|id` do `data-on` das acções de uma linha. */
const pair = (on: string): [string, number] => {
  const i = on.lastIndexOf("|");
  return [on.slice(0, i), Number(on.slice(i + 1))];
};

registerActions({
  "integration:close": { click: () => reviews.close() },
  "integration:refresh": {
    click: (c) => {
      void reviews.refresh(c.on);
      void autonomy.refresh(c.on);
    },
  },
  "integration:request": { click: (c) => void reviews.request(c.on) },
  "integration:cancel": { click: (c) => void reviews.cancel(c.on) },
  "integration:integrate": { click: (c) => void reviews.integrate(c.on) },
  "integration:detected": { click: (c) => void reviews.useDetected(c.on) },
  // S4a: a security risk accepted (a person, with a reason) or revoked; `data-on` = «issue|finding» / «issue|id»
  "integration:risk-accept": {
    click: (c) => {
      const i = c.on.indexOf("|");
      const sel = (document.getElementById(PANEL_ID) ?? document).querySelector<HTMLSelectElement>("select[name=ig-risk-days]");
      const days = Number(sel?.value ?? 30);
      if (i > 0) void reviews.acceptRisk(c.on.slice(0, i), c.on.slice(i + 1), Number.isFinite(days) ? days : 30);
    },
  },
  "integration:risk-revoke": {
    click: (c) => {
      const [key, id] = pair(c.on);
      if (Number.isFinite(id)) void reviews.revokeRisk(key, id);
    },
  },
  // R2 (ADR-0021): o que o revisor encontrou volta ao Co-Dev, ou abre issues
  "integration:return": { click: (c) => void reviews.sendBack(c.on) },
  "integration:issues": { click: (c) => void reviews.openIssues(c.on) },
  // R3 (ADR-0021): o interruptor do revisor (`data-on` = «issue|project:off», «issue|sprint:follow»…) e a revisão de uma pessoa
  "integration:reviewer": {
    click: (c) => {
      const i = c.on.lastIndexOf("|");
      const [scope, to] = c.on.slice(i + 1).split(":");
      if (i > 0 && (scope === "project" || scope === "sprint")) void reviews.setReviewer(c.on.slice(0, i), scope, to === "follow" ? null : to === "on");
    },
  },
  "integration:person-approve": { click: (c) => void reviews.personReview(c.on, true) },
  "integration:person-refuse": { click: (c) => void reviews.personReview(c.on, false) },
  // Multi Co-Dev, fase 5
  "integration:pr-open": { click: (c) => void autonomy.openPr(c.on) },
  "integration:pause": { click: (c) => void autonomy.pause(c.on) },
  "integration:resume": { click: (c) => void autonomy.resume(c.on) },
  "integration:revoke": {
    click: (c) => {
      const [key, id] = pair(c.on);
      if (Number.isFinite(id)) void autonomy.revoke(key, id);
    },
  },
  "integration:delegate": {
    click: (c) => {
      const f = readGrantForm(document.getElementById(PANEL_ID) ?? document, c.on);
      void autonomy.grant(c.on, f.scope, f.actions, f.hours);
    },
  },
  "integration:audit": {
    click: (c) => {
      const [key, id] = pair(c.on);
      if (Number.isFinite(id)) void autonomy.toggleAudit(key, id);
    },
  },
});

// Esc fecha o painel (o diálogo de aprovação, por cima, apanha o seu Esc primeiro)
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && reviews.opened() && !document.getElementById("approval")) reviews.close();
});

/** Abre o painel de revisão e integração da issue (`project`: o projecto do workspace em que está; H2). */
export function openIntegration(key: string, project?: string): void {
  const ref = issueRef(key, project);
  autonomy.clearStop(ref);
  void reviews.open(ref);
  void autonomy.refresh(ref);
}

if (isDesktop()) {
  services.integration = {
    open: openIntegration,
    // fase 6: as paragens da autonomia que esperam por uma pessoa (a caixa «Precisa de ti»)
    stops: () => autonomy.stops(),
    clearStop: (ref) => autonomy.clearStop(ref),
    onChange: (f) => autonomy.onChange(f),
  };
  // the autonomy's steps are told even with the panel closed
  autonomy.listen();
}
