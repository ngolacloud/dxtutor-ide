/* ═════════ feature `infra` — vista: o painel do projecto aberto (I2, I3) ═════════
   Local (o RUN, as ferramentas no PATH, o dev container, os Compose e os manifestos) e Ambientes (staging e production:
   o contexto e o namespace desta pasta, os workloads que o projecto declara com o que o cluster diz deles, «Deploy…») e
   Entrega e operação (I3: deploys, IaC, runbooks, SLO, incidentes, a fila) e o Co-Dev (I4: os «✦» em cada secção e o
   que falta, que ele propõe).
   Só desenha: as acções são `infra:*` no despachante partilhado. */

import { openFolderButton } from "../../../app/open-folder";
import { svg } from "../../../core";
import type { ProjectPanelState } from "../application/project-panel";
import { ENV_NAMES, ago, declared, delivery, healthOf, workloadRows, type DeployInfo, type EnvName, type Health } from "../domain/project-panel";
import type { InfraProjectKey } from "./project-messages";
import { envNeedsLook, proposalPath, proposals, type Proposal } from "../domain/codev";

type T = (k: InfraProjectKey, p?: Record<string, string | number>) => string;
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

/** O que o painel lê do RUN (o resumo de `services.runner`). */
export interface RunInfo { label: string; status: string; code: number | null; live: boolean; errors: number; warnings: number; ports: number[] }
export interface LocalExtras {
  run: RunInfo | null;
  runAvailable: boolean;
  /** o dev container ligado (null = nenhum) */
  devc: { name: string; image: string } | null;
  /** o motor de contentores do terminal e se está ligado */
  engine: { name: string; on: boolean };
  /** os deploys registados deste projecto (os do deploy guiado; I3) */
  deploys: DeployInfo[];
  now: number;
  /** o Co-Dev está carregado (os pedidos, I4) */
  codev: boolean;
  /** as secções fechadas (`infra:sec`) */
  folded?: string[];
}

/** As ferramentas pela ordem em que interessam a quem trabalha neste painel. */
const TOOL_ORDER = ["docker", "podman", "delonix", "kubectl", "helm", "tofu", "terraform", "gh", "vault"];
const ENGINES = ["docker", "podman"];

const dot = (h: Health | "on" | "off"): string => {
  const c = h === "ok" || h === "on" ? "var(--green)" : h === "bad" ? "var(--red)" : h === "partial" ? "var(--yellow, #d7ba7d)" : "";
  return `<span class="pdot${c ? "" : " off"}"${c ? ` style="background:${c}"` : ""}></span>`;
};
const grp = (title: string, n?: number): string => `<div class="scm-grp">${esc(title)}${n === undefined ? "" : `<span class="cnt">${n}</span>`}</div>`;
const empty = (text: string): string => `<div class="sec-empty">${esc(text)}</div>`;
/** O que o projecto NÃO tem: uma linha só (o nome, porque importa e, com o Co-Dev, «Propose»), não um título, uma frase
 *  e um botão largo — o que existe é que ocupa o painel. A proposta só aparece quando o `infra_overview` diz que falta (I4). */
const absent = (t: T, s: ProjectPanelState, x: { codev: boolean }, label: string, why: string, what?: Proposal): string =>
  `<div class="ip-miss" title="${esc(why)}"><b>${esc(label)}</b><span>${esc(why)}</span>${what && x.codev && proposals(s.overview).includes(what)
    ? `<button class="ip-ask notr" data-action="infra:propose" data-on="${what}" title="${esc(t("propose", { path: proposalPath(what, s.overview) }))} — ${esc(t("proposeTitle"))}">${svg("sparkle")}${esc(t("proposeShort"))}</button>` : ""}</div>`;
/** Uma secção do painel: o título fecha-a e abre-a. */
const section = (x: { folded?: string[] }, id: string, title: string, body: string): string => {
  const off = !!x.folded?.includes(id);
  return `<div class="ip-sec${off ? " off" : ""}"><button class="ip-h" data-action="infra:sec" data-on="${id}" aria-expanded="${!off}">${svg("chev")}<span>${esc(title)}</span></button>${off ? "" : body}</div>`;
};

/** O bloco do RUN (redesenha-se sozinho, 3 vezes por segundo no máximo, enquanto corre). */
export function runBlockHtml(t: T, x: Pick<LocalExtras, "run" | "runAvailable" | "codev">): string {
  const r = x.run;
  if (!r) return `<div id="ip-run">${x.runAvailable ? `<div class="ip-line"><span>${esc(t("runIdle"))}</span><button class="mini pri" data-action="infra:run">${svg("run")}${esc(t("runStart"))}</button></div>` : empty(t("runNone"))}</div>`;
  const failed = r.status === "exited" && r.code !== null && r.code !== 0 && r.code !== 130;
  const state = r.status === "exited" ? t("exited", { code: r.code ?? "?" }) : t(r.status as InfraProjectKey);
  const counts = [r.errors ? `<a class="ip-e" data-action="infra:log" data-on="error">${esc(t("errors", { n: r.errors }))}</a>` : "", r.warnings ? `<a class="ip-w" data-action="infra:log" data-on="warn">${esc(t("warnings", { n: r.warnings }))}</a>` : ""].filter(Boolean).join(" · ");
  return `<div id="ip-run"><div class="scm-row" data-action="infra:log" data-on="" title="${esc(t("runLog"))}">${dot(r.live ? "on" : failed ? "bad" : "off")}<span class="nm notr">${esc(r.label)}</span><span class="pth">${esc(state)}${r.ports.length ? ` · :${r.ports.join(" :")}` : ""}</span></div>`
    + (counts ? `<div class="ip-sub">${counts}</div>` : "")
    + `<div class="ip-acts">${r.live ? `<button class="mini" data-action="infra:stop">${esc(t("runStop"))}</button>` : `<button class="mini pri" data-action="infra:run">${svg("run")}${esc(t("runAgain"))}</button>`}<button class="mini" data-action="infra:log" data-on="">${esc(t("runLog"))}</button>`
    + (x.codev && (failed || r.errors > 0) ? `<button class="mini ip-ask" data-action="infra:ask-run" title="${esc(t("askRunTitle"))}">${svg("sparkle")}${esc(t("askCodev"))}</button>` : "")
    + `</div></div>`;
}

function localHtml(t: T, s: ProjectPanelState, x: LocalExtras): string {
  const o = s.overview!;
  const tools = [...o.tools].sort((a, b) => TOOL_ORDER.indexOf(a.name) - TOOL_ORDER.indexOf(b.name));
  const found = tools.filter((k) => k.path), missing = tools.filter((k) => !k.path).map((k) => k.name);
  const chip = (name: string, path: string): string => {
    if (!ENGINES.includes(name)) return `<span class="ip-chip notr" title="${esc(path)}">${esc(name)}</span>`;
    const on = x.engine.on && x.engine.name === name;
    return `<button class="ip-chip notr${on ? " on" : ""}" data-action="infra:engine" data-on="${esc(name)}" title="${esc(on ? t("engineOn", { name }) : t("engineConnect", { name }))} · ${esc(path)}">${dot(on ? "on" : "off")}${esc(name)}</button>`;
  };
  const toolsHtml = grp(t("tools")) + (found.length ? `<div class="ip-chips">${found.map((k) => chip(k.name, k.path!)).join("")}</div>` : empty(t("toolsNone")))
    + (missing.length ? `<div class="ip-sub">${esc(t("notFound", { list: missing.join(", ") }))}</div>` : "");

  const dc = o.devcontainer
    ? `<div class="scm-row" data-action="infra:open" data-on="${esc(o.devcontainer)}">${dot(x.devc ? "on" : "off")}<span class="nm notr">${esc(o.devcontainer)}</span><span class="pth notr">${x.devc ? esc(`${t("attached")} · ${x.devc.image}`) : ""}</span></div>`
      + `<div class="ip-acts">${x.devc ? `<button class="mini" data-action="dc-detach">${esc(t("detach"))}</button>` : `<button class="mini" data-action="dc-attach">${esc(t("attach"))}</button>`}</div>`
    : "";

  const compose = o.compose.length
    ? o.compose.map((c) => `<div class="scm-row" data-action="infra:open" data-on="${esc(c.path)}" title="${esc(c.services.join(", "))}"><span class="nm notr">${esc(c.path)}</span><span class="pth notr">${esc(t("services", { n: c.services.length }))}${c.ports.length ? " · " + esc(t("ports", { list: c.ports.join(", ") })) : ""}</span></div>`).join("")
    : "";

  const manifests = o.manifests.length
    ? o.manifests.map((m) => `<div class="scm-row" data-action="infra:open" data-on="${esc(m.files[0] ?? "")}" title="${esc(m.files.join("\n"))}"><span class="nm notr">${esc(m.dir)}</span>${m.deploy ? `<span class="tag acc" title="${esc(t("deployTitle", { dir: o.deployManifests }))}">${esc(t("deployTag"))}</span>` : ""}<span class="pth"><span class="notr">${esc(m.kind)}</span> · ${esc(t("resources", { n: m.resources.length }))}</span></div>`).join("")
    : "";

  const have = (label: string, n: number | undefined, rows: string): string => (rows ? grp(label, n) + rows : "");
  const lacks = (dc ? "" : absent(t, s, x, t("devcontainer"), t("noDevcontainer"), "devcontainer"))
    + (compose ? "" : absent(t, s, x, t("compose"), t("noCompose"), "compose"))
    + (manifests ? "" : absent(t, s, x, t("manifests"), t("noManifests"), "manifests"));
  return section(x, "local", t("local"), grp(t("run")) + runBlockHtml(t, x) + toolsHtml
    + have(t("devcontainer"), undefined, dc) + have(t("compose"), o.compose.length, compose) + have(t("manifests"), o.manifests.length, manifests)
    + (lacks ? `<div class="ip-lacks">${lacks}</div>` : ""));
}

function envHtml(t: T, s: ProjectPanelState, env: EnvName, codev: boolean): string {
  const tg = s.targets[env], rd = s.envs[env], label = t(env), h = healthOf(tg, rd), d = declared(s.overview, env);
  const target = `${tg.ctx}/${tg.ns}`;
  const ctxs = s.contexts?.list ?? [];
  const opts = [...new Set([...ctxs, ...(tg.ctx ? [tg.ctx] : [])])];
  const select = `<label><span>${esc(t("context"))}</span><select class="inp notr ip-in" data-action="infra:ctx" data-on="${env}" title="${esc(t("context"))}"><option value=""${tg.ctx ? "" : " selected"}>${esc(t("none"))}</option>${opts.map((c) => `<option value="${esc(c)}"${c === tg.ctx ? " selected" : ""}>${esc(c)}${c === s.contexts?.current ? ` (${esc(t("current"))})` : ""}</option>`).join("")}</select></label>`;
  const ns = `<label><span>${esc(t("namespace"))}</span><input class="inp notr ip-in" value="${esc(tg.ns)}" placeholder="${esc(s.suggestedNs)}" title="${esc(t("namespace"))}" data-action="infra:ns" data-on="${env}"></label>`;
  const tags = d ? [d.vaultPath ? t("vault", { path: d.vaultPath }) : "", d.iac ? t(d.iacFound ? "iac" : "iacMissing", { dir: d.iac }) : ""].filter(Boolean) : [];
  const head = `<div class="ip-env-h">${dot(h)}<b>${esc(label)}</b>${tags.map((x) => `<span class="tag notr">${esc(x)}</span>`).join("")}<span class="sp"></span>${tg.ctx && tg.ns ? `<button class="mini" data-action="infra:env-refresh" data-on="${env}" title="${esc(t("envRefresh", { env: label }))}" aria-label="${esc(t("envRefresh", { env: label }))}">${svg("refresh")}</button><button class="mini" data-action="infra:ops" data-on="${env}" title="${esc(t("opsTitle", { target }))}">${esc(t("ops"))}</button>${codev && rd.done ? `<button class="mini ip-ask${envNeedsLook(rd) ? " hot" : ""}" data-action="infra:ask-env" data-on="${env}" title="${esc(t("askEnvTitle", { env: label }))}" aria-label="${esc(t("askEnvTitle", { env: label }))}">${svg("sparkle")}</button>` : ""}` : ""}<button class="mini${tg.ctx && tg.ns ? " pri" : ""}" data-action="infra:deploy" data-on="${env}" title="${esc(t("deployTitleEnv", { env: label }))}">${esc(t("deploy"))}</button></div>`;
  let body: string;
  if (h === "unset") body = empty(t("unset", { env: label }));
  else if (rd.loading || !rd.done) body = empty(t("reading", { target }));
  else if (rd.error) body = `<div class="sec-empty ip-err notr">${esc(t("readFail", { target, error: rd.error }))}</div>`;
  else {
    const rows = workloadRows(s.overview, rd.st);
    body = (rd.st?.deps.length ? "" : empty(t("empty", { target })))
      + rows.map((w) => w.live
        ? `<div class="scm-row" data-action="infra:observe" data-on="${env}|${esc(w.name)}" title="${esc(t("observe"))}">${dot(w.live.status === "crash" ? "bad" : w.live.ready >= w.live.rep ? "ok" : "partial")}<span class="nm notr">${esc(w.name)}</span><span class="pth notr">${w.live.ready}/${w.live.rep}${w.live.status === "crash" ? " · " + esc(String(w.live.err || "").split(/[\s:(]/)[0]) : ""}${w.declared ? "" : " · " + esc(t("notDeclared"))}</span>${codev && (w.live.status === "crash" || w.live.ready < w.live.rep) ? `<button class="mini ip-ask hot" data-action="infra:ask-workload" data-on="${env}|${esc(w.name)}" title="${esc(t("askWorkloadTitle", { name: w.name }))}" aria-label="${esc(t("askWorkloadTitle", { name: w.name }))}">${svg("sparkle")}</button>` : ""}</div>`
        : `<div class="scm-row ip-dim" style="cursor:default">${dot("off")}<span class="nm notr">${esc(w.name)}</span><span class="pth">${esc(t("notDeployed"))}</span></div>`).join("");
  }
  return `<div class="ip-env">${head}<div class="ip-target">${select}${ns}</div>${body}</div>`;
}

function envsHtml(t: T, s: ProjectPanelState, x: LocalExtras): string {
  const o = s.overview!, codev = x.codev;
  const kubectl = o.tools.some((k) => k.name === "kubectl" && k.path);
  return section(x, "envs", t("envs"), (kubectl ? "" : empty(t("noKubectl")))
    + (s.contexts?.error ? `<div class="sec-empty ip-err notr">${esc(t("contextsFail", { error: s.contexts.error }))}</div>` : "")
    + ENV_NAMES.map((e) => envHtml(t, s, e, codev)).join("")
    + (codev && proposals(o).includes("environments") ? `<div class="ip-lacks">${absent(t, s, x, t("deployFile"), t("noDeployFile"), "environments")}</div>` : "")
    + `<div class="ip-acts"><button class="mini" data-action="infra:envs">${esc(t("envsTab"))}</button></div>`
    + `<div class="ip-sub">${esc(t("readOnly"))}</div>`);
}

const AGO_KEY = { s: "agoS", min: "agoMin", h: "agoH", d: "agoD" } as const;

/** Entrega e operação (I3): o último deploy de cada ambiente, as pastas de IaC, os runbooks, os SLO e a fonte de métricas,
 *  os incidentes abertos e a fila — cada linha leva ao Deploy, ao Ops ou ao Platform. */
function deliveryHtml(t: T, s: ProjectPanelState, x: LocalExtras): string {
  const o = s.overview!, d = delivery(x.deploys, s.incidents?.list ?? null);
  const when = (at: number): string => { const a = ago(at, x.now); return t(AGO_KEY[a.unit], { n: a.n }); };

  const deploys = ENV_NAMES.map((e) => {
    const r = d.lastDeploy[e], label = t(e);
    const info = !r ? t("neverDeployed")
      : r.ok ? t("deployOk", { version: r.version.slice(0, 10), ago: when(r.at), actor: r.actor })
      : t("deployFailed", { version: r.version.slice(0, 10), step: r.failedStep ?? "?", ago: when(r.at) });
    return `<div class="scm-row" data-action="infra:deploy" data-on="${e}" title="${esc(t("deployOpen", { env: label }))}">${dot(!r ? "off" : r.ok ? "ok" : "bad")}<span class="nm">${esc(label)}</span><span class="pth notr">${esc(info)}</span></div>`;
  }).join("");

  const iac = o.iac.length
    ? o.iac.map((dir) => `<div class="scm-row" data-action="infra:iac" data-on="${esc(dir)}" title="${esc(t("iacOpen", { dir }))}"><span class="nm notr">${esc(dir)}</span></div>`).join("")
    : "";

  const runbooks = o.runbooks.length
    ? o.runbooks.map((r) => `<div class="scm-row" data-action="infra:runbook" data-on="${esc(r.path)}" title="${esc(t("runbookOpen"))} · ${esc(r.path)}"><span class="nm notr">${esc(r.title)}</span>${r.schedule ? `<span class="tag notr">${esc(r.schedule)}</span>` : ""}<span class="pth">${esc(t("steps", { n: r.steps }))}</span></div>`).join("")
    : "";

  const metrics = `<div class="ip-sub notr"><a data-action="infra:ops-open" title="${esc(t("metricsOpen"))}">${esc(o.metrics ? t("metrics", { url: o.metrics }) : t("noMetrics"))}</a></div>`;
  const slos = o.slos.length
    ? o.slos.map((v) => `<div class="scm-row" style="cursor:default"><span class="nm notr">${esc(v.name)}</span><span class="pth notr">${esc(t("slo", { objective: v.objective, period: v.period }))}</span></div>`).join("")
    : "";

  const inc = s.incidents;
  const incidents = !inc ? empty(t("incidentsReading"))
    : inc.error ? `<div class="sec-empty ip-err notr">${esc(t("incidentsFail", { error: inc.error }))}</div>`
    : d.openIncidents.length
      ? d.openIncidents.map((i) => `<div class="scm-row" data-action="infra:incident" data-on="${i.id}" title="${esc(t("incidentOpen", { key: i.key }))}">${dot(/1$/.test(i.severity) ? "bad" : "partial")}<span class="nm notr">${esc(i.key)} ${esc(i.title)}</span><span class="tag notr">${esc(i.severity)}</span><span class="pth notr">${esc(i.status)}</span></div>`).join("")
      : empty(t("incidentsNone"));

  const have = (label: string, n: number, rows: string): string => (rows ? grp(label, n) + rows : "");
  const lacks = (iac ? "" : absent(t, s, x, t("iacDirs"), t("noIac")))
    + (runbooks ? "" : absent(t, s, x, t("runbooks"), t("noRunbooks"), "runbooks"))
    + (slos ? "" : absent(t, s, x, t("slos"), t("noSlo"), "slo"));
  return section(x, "delivery", t("delivery"), grp(t("deploys")) + deploys
    + grp(t("incidents"), inc && !inc.error ? d.openIncidents.length : undefined) + incidents
    + have(t("iacDirs"), o.iac.length, iac) + have(t("runbooks"), o.runbooks.length, runbooks) + have(t("slos"), o.slos.length, slos)
    + (lacks ? `<div class="ip-lacks">${lacks}</div>` : "") + metrics
    + `<div class="ip-acts"><button class="mini" data-action="infra:platform" data-on="home" title="${esc(t("queueTitle"))}">${esc(t("queue"))}</button><button class="mini" data-action="infra:platform" data-on="incidents">${esc(t("allIncidents"))}</button><button class="mini" data-action="infra:ops-open" title="${esc(t("opsOpenTitle"))}">${esc(t("opsOpen"))}</button></div>`);
}

/** Co-Dev (I4): o pedido geral («rever a infraestrutura») e o que ele faz com ele. */
function codevHtml(t: T): string {
  return `<div class="ip-foot"><button class="btn ghost ip-ask" data-action="infra:ask-project" title="${esc(t("askProjectTitle"))}">${svg("sparkle")}${esc(t("askProject"))}</button><div class="ip-sub">${esc(t("codevHelp"))}</div></div>`;
}

/** O corpo do painel (por baixo do cabeçalho). */
export function projectPanelHtml(t: T, s: ProjectPanelState, x: LocalExtras): string {
  if (!s.root) return `<div class="sections">${empty(t("noFolder"))}${openFolderButton()}</div>`;
  if (!s.overview) return `<div class="sections">${s.loading ? empty(t("loading")) : `<div class="sec-empty ip-err notr">${esc(t("unreadable", { error: s.error || "?" }))}</div>`}</div>`;
  const problems = s.overview.problems.length ? `<div class="ip-sub notr" title="${esc(s.overview.problems.join("\n"))}">${esc(t("problems", { list: s.overview.problems.slice(0, 3).join(", ") + (s.overview.problems.length > 3 ? "…" : "") }))}</div>` : "";
  return `<div class="sections ip">${localHtml(t, s, x)}${envsHtml(t, s, x)}${deliveryHtml(t, s, x)}${x.codev ? codevHtml(t) : ""}${problems}</div>`;
}
