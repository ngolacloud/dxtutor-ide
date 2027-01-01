/* ═════════ feature `integration` — ui: o painel «Rever e integrar» de uma issue (Multi Co-Dev, fase 4) ═════════
   Dono do DOM de `#ig-panel` (um diálogo por cima de tudo): as três condições da porta, cada uma com a sua
   evidência — as verificações (comando, exit, tempo, o fim da saída mascarado), as regras de arquitectura, o
   veredicto do revisor critério a critério (com ficheiros e linhas, testes, saída) e a aprovação funcional —, e
   porque é que «Integrar» está desligado. Os botões passam pelo despachante partilhado (`integration:*`,
   `data-on` = a issue). Não toca no `window` (regra A8). */

import { esc } from "../../../core";
import { blockers, canIntegrate, checkRows, conditions, evidenceText, personReviews, secLabel, securityRows, short, type Condition, type ConditionId, type ReviewerChoice, type ReviewFinding, type ReviewState, type SecurityFinding } from "../domain/types";
import { INTEGRATION_MESSAGES, type IntegrationKey } from "../application/messages";

export type T = (k: IntegrationKey, p?: Record<string, string | number>) => string;

export const PANEL_ID = "ig-panel";

const PREFIX: Record<ConditionId, string> = { checks: "ck_", reviewer: "rv_", functional: "fn_" };
const TITLE: Record<ConditionId, IntegrationKey> = { checks: "condChecks", reviewer: "condReviewer", functional: "condFunctional" };

/** A frase de uma condição, a partir do código do Rust. */
export function conditionText(t: T, id: ConditionId, c: Condition, s: ReviewState): string {
  const key = `${PREFIX[id]}${c.code}`;
  // an unknown code (a newer backend) is said as it is, never as «ok»
  if (!Object.prototype.hasOwnProperty.call(INTEGRATION_MESSAGES.en, key)) return t("unknown", { code: c.code });
  return t(key as IntegrationKey, { items: c.items.join(", "), by: c.items[0] ?? "?", why: c.items[1] ?? "", tree: s.review ? short(s.review.tree) : "?" });
}

const btn = (action: string, key: string, label: string, title: string, opts: { disabled?: boolean; cls?: string } = {}): string =>
  `<button class="mini${opts.cls ? ` ${opts.cls}` : ""}" data-action="integration:${action}" data-on="${esc(key)}" title="${esc(title)}"${opts.disabled ? " disabled" : ""}>${esc(label)}</button>`;

/** E4b: o nome de um achado da especificação; um código que o painel não conhece mostra-se tal e qual. */
function specLabel(t: T, code: string): string {
  const k = `sp_${code}`;
  const known = ["sp_REQUIREMENT_MISSING", "sp_CODE_NOT_RECORDED", "sp_UNTRACED", "sp_SPEC_ERROR"] as const;
  const hit = known.find((x) => x === k);
  return hit ? t(hit) : code;
}

function checksBody(t: T, s: ReviewState, running: boolean, key: string, busy: boolean): string {
  const rows = checkRows(s)
    .map(({ name, command, run }) => {
      const st = run
        ? run.timedOut
          ? t("checkTimedOut")
          : t("checkExit", { code: run.exit ?? "?", secs: (run.ms / 1000).toFixed(1) })
        : running
          ? t("checkRunning")
          : t("checkPending");
      const cls = run ? (run.passed ? "ok" : "bad") : "wait";
      const tail = run && run.tail ? `<details><summary>${esc(name)}</summary><pre class="ig-tail notr">${esc(run.tail)}</pre></details>` : "";
      return `<li class="ig-run ${cls}"><span class="ig-mark">${run ? (run.passed ? "✓" : "✕") : "·"}</span><b class="notr">${esc(name)}</b> <code class="notr">${esc(command)}</code> <span class="ig-dim">${esc(st)}</span>${tail}</li>`;
    })
    .join("");
  const r = s.review;
  const arch = r && r.arch.length
    ? `<ul class="ig-arch">${r.arch.map((a) => `<li><code class="notr">${esc(a.path)}${a.line ? `:${a.line}` : ""}</code> ${esc(a.rule)} — ${esc(a.message)}</li>`).join("")}</ul>`
    : "";
  const spec = r && r.spec.length
    ? `<ul class="ig-arch ig-spec">${r.spec.map((f) => `<li><code class="notr">${esc(f.subject)}</code> ${esc(specLabel(t, f.code))} — <span class="notr">${esc(f.detail)}</span></li>`).join("")}</ul>`
    : "";
  const scan = r && r.scanFindings ? `<p class="ig-warn">${esc(t("scanFindings", { n: r.scanFindings }))}</p>` : "";
  return (rows ? `<ul class="ig-runs">${rows}</ul>` : "") + arch + spec + scan + analysisBody(t, s, key, busy);
}

/** S4a: the enforced security analysis of the candidate — the tools (a missing dependency checker is a high
 *  finding, never green) and the findings; a blocking one can be accepted by a person, with a reason. */
function analysisBody(t: T, s: ReviewState, key: string, busy: boolean): string {
  const scan = s.review?.security;
  if (!scan) return "";
  const sev = (x: string): string => (x === "high" ? t("sev_high") : x === "medium" ? t("sev_medium") : x === "low" ? t("sev_low") : x);
  const tool = (x: string): string =>
    x === "ran" ? t("tool_ran") : x === "not_installed" ? t("tool_not_installed") : x === "failed" ? t("tool_failed") : x === "skipped" ? t("tool_skipped") : x;
  const tools = scan.tools.length
    ? `<p class="ig-dim">${esc(t("secTools"))}: ${scan.tools
        .map((x) => `<span class="ig-tool ${x.status === "ran" ? "ok" : x.required ? "bad" : "wait"}" title="${esc(x.detail)}"><span class="notr">${esc(x.name)}</span> ${esc(tool(x.status))}</span>`)
        .join(" · ")}</p>`
    : "";
  const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
  const rows = securityRows(s)
    .map(({ f, blocks, accepted }) => {
      const act = accepted
        ? `<div class="ig-dim">${esc(t("secAccepted", { actor: accepted.actor, until: day(accepted.expires), reason: accepted.reason }))} ${btn("risk-revoke", `${key}|${accepted.id}`, t("secRevoke"), t("secRevokeTitle"), { disabled: busy })}</div>`
        : blocks
          ? btn("risk-accept", `${key}|${f.key}`, t("secAccept"), t("secAcceptTitle"), { disabled: busy })
          : "";
      return `<tr class="${blocks ? "bad" : "ok"}"><td>${esc(sev(f.severity))}</td><td class="notr">${esc(f.category)}</td><td><code class="notr">${esc(secLabel(f))}</code><div>${esc(f.message)}</div>${f.fix ? `<div class="ig-dim">${esc(f.fix)}</div>` : ""}${act}</td></tr>`;
    })
    .join("");
  const days = rows.includes("integration:risk-accept")
    ? `<label class="ig-dim">${esc(t("secDays"))} <select name="ig-risk-days">${[7, 14, 30].map((n) => `<option value="${n}"${n === 30 ? " selected" : ""}>${esc(t("secDaysN", { n }))}</option>`).join("")}</select></label>`
    : "";
  return (
    `<h4 class="ig-sec">${esc(t("secScan"))}</h4><p class="ig-dim">${esc(t("secScanned", { files: scan.files, lines: scan.lines }))}</p>${tools}` +
    (rows
      ? `<table class="ig-verdict ig-security"><tr><th>${esc(t("severity"))}</th><th>OWASP</th><th>${esc(t("weakness"))}</th></tr>${rows}</table>${days}`
      : `<p class="ig-dim">${esc(t("secNone"))}</p>`)
  );
}

/** S3: what the reviewer found reading the diff against the OWASP Top 10 (a `high` one blocks the gate). */
function securityBody(t: T, found: SecurityFinding[]): string {
  const sev = (x: string): string => (x === "high" ? t("sev_high") : x === "medium" ? t("sev_medium") : x === "low" ? t("sev_low") : x);
  const rows = found
    .map(
      (f) =>
        `<tr class="${f.severity === "high" ? "bad" : "ok"}"><td>${esc(sev(f.severity))}</td><td class="notr">${esc(f.category)}</td><td><code class="notr">${esc(f.file)}:${esc(f.lines)}</code><div>${esc(f.issue)}</div>${f.fix ? `<div class="ig-dim">${esc(f.fix)}</div>` : ""}</td></tr>`,
    )
    .join("");
  return `<h4 class="ig-sec">${esc(t("security"))}</h4>` + (rows
    ? `<table class="ig-verdict ig-security"><tr><th>${esc(t("severity"))}</th><th>OWASP</th><th>${esc(t("weakness"))}</th></tr>${rows}</table>`
    : `<p class="ig-dim">${esc(t("securityNone"))}</p>`);
}

/** R1: the bugs, gaps, missing tests and design problems the reviewer found (a `high` one blocks the gate), the
 *  serious ones first; a verdict kept before R1 says that nobody looked. */
function findingsBody(t: T, found: ReviewFinding[] | null): string {
  const head = `<h4 class="ig-sec">${esc(t("findings"))}</h4>`;
  if (!found) return `${head}<p class="ig-dim">${esc(t("findingsOld"))}</p>`;
  if (!found.length) return `${head}<p class="ig-dim">${esc(t("findingsNone"))}</p>`;
  const sev = (x: string): string => (x === "high" ? t("sev_high") : x === "medium" ? t("sev_medium") : x === "low" ? t("sev_low") : x);
  const kind = (x: string): string => (x === "bug" ? t("kind_bug") : x === "gap" ? t("kind_gap") : x === "test" ? t("kind_test") : x === "design" ? t("kind_design") : x);
  const rank = (x: string): number => (x === "high" ? 0 : x === "medium" ? 1 : 2);
  const rows = [...found]
    .sort((a, b) => rank(a.severity) - rank(b.severity))
    .map(
      (f) =>
        `<tr class="${f.severity === "high" ? "bad" : "ok"}"><td>${esc(sev(f.severity))}</td><td>${esc(kind(f.kind))}</td><td><code class="notr">${esc(f.file)}:${esc(f.lines)}</code><div>${esc(f.issue)}</div>${f.scenario ? `<div>${esc(t("scenario", { text: f.scenario }))}</div>` : ""}${f.fix ? `<div class="ig-dim">${esc(f.fix)}</div>` : ""}</td></tr>`,
    )
    .join("");
  return `${head}<table class="ig-verdict ig-security ig-findings"><tr><th>${esc(t("severity"))}</th><th>${esc(t("kind"))}</th><th>${esc(t("finding"))}</th></tr>${rows}</table>`;
}

/** R2: para onde vai o que o revisor encontrou — os graves voltam ao Co-Dev, os outros abrem issues. */
function followUpBody(t: T, s: ReviewState, key: string, busy: boolean): string {
  const f = s.followUp;
  if (!f) return "";
  const last = f.rounds >= f.limit;
  const back = !f.serious || s.review?.state !== "reviewed"
    ? ""
    : f.returned
      ? `<span class="ig-dim">${esc(t("sentBack", { round: Math.min(f.rounds, f.limit), limit: f.limit }))}</span>`
      : btn("return", key, t("sendBack"), last ? t("sendBackLast", { limit: f.limit }) : t("sendBackTitle", { round: f.rounds + 1, limit: f.limit }), { disabled: busy || s.running });
  const left = f.others.filter((o) => !o.key).length;
  const keys = [...new Set(f.others.flatMap((o) => (o.key ? [o.key] : [])))];
  const open = left ? btn("issues", key, t("openIssues", { n: left }), t("openIssuesTitle"), { disabled: busy }) : "";
  const have = keys.length ? `<span class="ig-dim">${esc(t("findingIssues", { keys: keys.join(", ") }))}</span>` : "";
  return back || open || have ? `<div class="ig-auto-row ig-follow">${back}${open}${have}</div>` : "";
}

/** R3: o interruptor do revisor — o do projecto e o da sprint da issue, com quem o desligou e porquê. */
function switchBody(t: T, s: ReviewState, key: string, busy: boolean): string {
  const { project, sprint } = s.reviewer;
  const say = (c: ReviewerChoice | null): string => (c && !c.on ? t("swOffBy", { by: c.by, day: new Date(c.at).toISOString().slice(0, 10), why: c.reason }) : t("swOn"));
  const act = (scope: string, to: string, label: string, title: string): string => btn("reviewer", `${key}|${scope}:${to}`, label, title, { disabled: busy || s.running });
  const flip = (scope: string, on: boolean): string => act(scope, on ? "off" : "on", on ? t("swTurnOff") : t("swTurnOn"), on ? t("swTurnOffTitle") : t("swTurnOnTitle"));
  const row = (where: string, text: string, buttons: string): string => `<div class="ig-auto-row ig-switch"><span>${esc(where)}</span> <span class="ig-dim">${esc(text)}</span>${buttons}</div>`;
  return (
    row(t("swProject"), say(project), flip("project", project?.on ?? true)) +
    (sprint
      ? row(t("swSprint", { name: sprint.name }), sprint.own ? say(sprint.own) : t("swFollows"), flip("sprint", sprint.own?.on ?? s.reviewer.on) + (sprint.own ? act("sprint", "follow", t("swFollow"), t("swFollowTitle")) : ""))
      : "")
  );
}

/** R3: com o revisor desligado, a alteração que uma pessoa revê (o diff exacto e os critérios) e os dois botões. */
function personBody(t: T, s: ReviewState, key: string, busy: boolean): string {
  if (!s.review || !personReviews(s)) return "";
  const criteria = s.criteria.map((c) => `<li>${esc(c)}</li>`).join("");
  return (
    `<p class="ig-summary">${esc(t("prHow"))}</p><p><code class="notr">git diff ${esc(short(s.review.tips.base))} ${esc(short(s.review.candidate))}</code></p><ol class="ig-criteria">${criteria}</ol>` +
    `<div class="ig-auto-row">${btn("person-approve", key, t("prApprove"), t("prApproveTip"), { disabled: busy })}${btn("person-refuse", key, t("prRefuse"), t("prRefuseTip"), { disabled: busy })}</div>`
  );
}

function reviewerBody(t: T, s: ReviewState, key: string, busy: boolean): string {
  return switchBody(t, s, key, busy) + personBody(t, s, key, busy) + verdictBody(t, s, key, busy);
}

function verdictBody(t: T, s: ReviewState, key: string, busy: boolean): string {
  const v = s.review?.verdict;
  if (!v) return "";
  const status = (x: string): string => (x === "met" ? t("st_met") : x === "not_met" ? t("st_not_met") : t("st_unclear"));
  const rows = v.criteria
    .map(
      (c) =>
        `<tr class="${c.status === "met" ? "ok" : "bad"}"><td>${c.index}</td><td>${esc(c.text)}</td><td>${esc(status(c.status))}</td><td>${c.evidence
          .map((e) => `<div class="notr">${esc(evidenceText(e))}</div>`)
          .join("")}${c.note ? `<div class="ig-dim">${esc(c.note)}</div>` : ""}</td></tr>`,
    )
    .join("");
  const by = t("verdictBy", { overall: status(v.overall), model: s.review?.reviewer ?? "?", tokens: (s.review?.tokensIn ?? 0) + (s.review?.tokensOut ?? 0) });
  return `<p class="ig-summary">${esc(v.summary)}</p><table class="ig-verdict"><tr><th>#</th><th>${esc(t("criterion"))}</th><th>${esc(t("status"))}</th><th>${esc(t("evidence"))}</th></tr>${rows}</table>${findingsBody(t, v.findings)}${securityBody(t, v.security)}${followUpBody(t, s, key, busy)}<div class="ig-dim">${esc(by)}</div>`;
}

export interface PanelModel {
  /** a referência da issue (`domain/issue-ref.ts`): o `data-on` dos botões */
  key: string;
  /** o que a pessoa lê, quando não é a chave (`DX-1 (apps/web)`) */
  label?: string;
  state: ReviewState | null;
  error: string | null;
  stage: string | null;
  busy: boolean;
  detected: string | null;
  /** Multi Co-Dev, fase 5: a secção «Autonomia e pull request», já desenhada (`ui/autonomy-view.ts`) */
  extra?: string;
}

/** O markup do painel (puro sobre o modelo). */
export function renderPanel(t: T, m: PanelModel): string {
  const s = m.state;
  const head = `<div class="ig-head"><h2>${esc(t("title", { key: m.label ?? m.key }))}</h2>${s?.title ? `<span class="ig-name">${esc(s.title)}</span>` : ""}<span class="ig-sp"></span>${btn("refresh", m.key, "⟳", t("refresh"))}${btn("close", m.key, "✕", t("close"))}</div>`;
  if (!s) return `<div class="ig-box">${head}${m.error ? `<p class="ig-err">${esc(m.error)}</p>` : `<p class="ig-dim">…</p>`}</div>`;
  const running = s.running || !!m.stage;
  const tips = s.tips
    ? `<p class="ig-rule">${esc(t("rule", { branch: s.tips.branch, target: s.tips.target }))} <span class="ig-dim notr">${esc(s.tips.branch)} ${esc(short(s.tips.head))} → ${esc(s.tips.target)} ${esc(short(s.tips.base))} · ${esc(t("ahead", { n: s.ahead, target: s.tips.target }))}</span></p>`
    : `<p class="ig-err">${esc(t("noTips", { why: s.tipsError ?? "?" }))}</p>`;
  const dirty = s.uncommitted.length ? `<p class="ig-warn">${esc(t("uncommitted", { files: s.uncommitted.slice(0, 6).join(", ") + (s.uncommitted.length > 6 ? " …" : "") }))}</p>` : "";
  const stage = m.stage ? `<p class="ig-stage">${esc(m.stage)}</p>` : "";
  const sections = conditions(s.gate)
    .map(({ id, c }) => {
      const body = id === "checks" ? checksBody(t, s, running, m.key, m.busy) : id === "reviewer" ? reviewerBody(t, s, m.key, m.busy) : "";
      const fix =
        id === "checks" && c.code === "none_set"
          ? m.detected
            ? btn("detected", m.key, t("useDetected", { cmd: m.detected }), t("useDetected", { cmd: m.detected }), { disabled: m.busy })
            : `<p class="ig-dim">${esc(t("noDetected"))}</p>`
          : "";
      return `<section class="ig-cond ${c.ok ? "ok" : "bad"}" data-cond="${id}"><h3><span class="ig-mark">${c.ok ? "✓" : "✕"}</span>${esc(t(id === "reviewer" && !s.reviewer.on ? "condPerson" : TITLE[id]))}</h3><p class="ig-why">${esc(conditionText(t, id, c, s))}</p>${body}${fix}</section>`;
    })
    .join("");
  const can = canIntegrate(s);
  const why = can ? "" : `<span class="ig-dim">${esc(t("whyDisabled"))} ${esc(blockers(s).map(({ id, c }) => conditionText(t, id, c, s)).join(" · "))}</span>`;
  const target = s.tips?.target ?? "?";
  const foot =
    `<div class="ig-foot">${why}<span class="ig-sp"></span>` +
    (running ? btn("cancel", m.key, t("cancel"), t("cancel")) : "") +
    btn("request", m.key, t("request"), s.requestBlocked ?? t(s.reviewer.on ? "requestTitle" : "requestTitlePerson", { target }), { disabled: !s.request || running || m.busy }) +
    btn("integrate", m.key, t("integrate"), can ? t("integrateTitle", { target }) : t("whyDisabled"), { disabled: !can || m.busy, cls: "pri" }) +
    `</div>`;
  const blocked = s.requestBlocked && !running ? `<p class="ig-dim">${esc(s.requestBlocked)}</p>` : "";
  return `<div class="ig-box">${head}${tips}${dirty}${stage}${sections}${blocked}${m.extra ?? ""}${foot}</div>`;
}

/** Mostra (ou actualiza) o painel; `null` fecha-o. */
export function showPanel(html: string | null): void {
  let host = document.getElementById(PANEL_ID);
  if (html === null) {
    host?.remove();
    return;
  }
  if (!host) {
    host = document.createElement("div");
    host.id = PANEL_ID;
    host.className = "ig-overlay";
    host.setAttribute("role", "dialog");
    host.setAttribute("aria-modal", "true");
    document.body.appendChild(host);
  }
  // keep the open <details> (a check's output) open across a refresh
  const open = new Set([...host.querySelectorAll("details[open] summary")].map((x) => x.textContent ?? ""));
  // and what the delegation editor has chosen (phase 5): a refresh never undoes a choice in progress
  const ticked = new Set([...host.querySelectorAll<HTMLInputElement>("input[type=checkbox][name]:checked")].map((i) => `${i.name}=${i.value}`));
  const picked = new Map([...host.querySelectorAll<HTMLSelectElement>("select[name]")].map((x) => [x.name, x.value] as const));
  host.innerHTML = html;
  host.querySelectorAll("details").forEach((d) => {
    if (open.has(d.querySelector("summary")?.textContent ?? "")) d.open = true;
  });
  host.querySelectorAll<HTMLInputElement>("input[type=checkbox][name]").forEach((i) => {
    if (ticked.has(`${i.name}=${i.value}`)) i.checked = true;
  });
  host.querySelectorAll<HTMLSelectElement>("select[name]").forEach((x) => {
    const v = picked.get(x.name);
    if (v !== undefined && [...x.options].some((o) => o.value === v && !o.disabled)) x.value = v;
  });
}
