/* ═══════════ Co-Dev — UI: the «Co-Dev run» tab (docs/v2/UI-AUDIT.md item 11, phase A3) ═══════════
   The harness in one tab: the run (context used, plan with the files and lines of each
   step, tasks, sub-agents and their roles, the last turn's report), the session's
   checkpoints with «Rewind to here», the project's permission rules and its MCP servers,
   hooks, commands and skills. Everything comes from the agent's events and the backend;
   with nothing there, each section says why. Buttons carry `data-action` (+ `data-on`). */

import { esc } from "../../../core";
import { applyDrawnStyles } from "../../../app/drawn-styles";
import { tabHostLive } from "../../../app/tab-host";
import type { HarnessState } from "../application/harness";
import { contextPct, contextWindow } from "../domain/run-state";
import { md } from "./chat-view";
import { integrityTrustKind, type IntegrityReport, type McpServerInfo, type TrustKind } from "../domain/agent-events";
import { translator } from "../../../app/i18n";
import { CODEV_MCP_MESSAGES } from "./mcp-messages";
import { CODEV_INTEGRITY_MESSAGES } from "./integrity-messages";
import { CODEV_PLUGIN_MESSAGES } from "./plugin-messages";
import { CODEV_RUN_MESSAGES, CODEV_RUN_NEW_MESSAGES } from "./run-messages";
import { loadsOf } from "../domain/plugins";

const tm = translator(CODEV_MCP_MESSAGES);
const ti = translator(CODEV_INTEGRITY_MESSAGES);
const tp = translator(CODEV_PLUGIN_MESSAGES);
const tr = translator({ en: { ...CODEV_RUN_MESSAGES.en, ...CODEV_RUN_NEW_MESSAGES.en }, ptAO: { ...CODEV_RUN_MESSAGES.ptAO, ...CODEV_RUN_NEW_MESSAGES.ptAO } });

const ago = (ms: number, now: number): string => {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  return m < 1 ? tr("justNow") : m < 60 ? tr("minAgo", { n: m }) : tr("hAgo", { n: Math.round(m / 60) });
};

const sec = (title: string, body: string, extra = ""): string =>
  `<section class="hx-sec"><div class="hx-h"><span>${title}</span>${extra}</div>${body}</section>`;

const empty = (t: string): string => `<div class="hx-empty">${t}</div>`;

function runSection(st: HarnessState, model: string): string {
  const r = st.run;
  const pct = contextPct(r, model);
  const win = contextWindow(model);
  const meter = r.context
    ? `<div class="hx-meter" title="${tr("meterTitle")}"><div class="hx-gauge"><div class="hx-gauge-fill${pct !== null && pct > 80 ? " hot" : ""}" data-sty-w="${pct ?? 0}%"></div></div>
       <span>${win ? tr("meterOf", { n: r.context.input.toLocaleString("en-GB"), win: win.toLocaleString("en-GB"), pct: String(pct) }) : tr("meter", { n: r.context.input.toLocaleString("en-GB") })}</span></div>`
    : empty(tr("meterEmpty"));
  const plan = r.plan
    ? `<div class="hx-md">${md(r.plan.markdown)}</div>${
        r.plan.steps.length
          ? `<ol class="hx-steps">${r.plan.steps
              .map(
                (s) => `<li><span>${esc(s.text)}</span>${s.files
                  .map((f) => `<button class="hx-file" data-action="hx-open" data-on="${esc(f.path)}|${f.start ?? ""}"><code>${esc(f.path)}${f.start ? `:${f.start}${f.end && f.end !== f.start ? "–" + f.end : ""}` : ""}</code></button>`)
                  .join("")}</li>`,
              )
              .join("")}</ol>`
          : ""
      }`
    : empty(tr("noPlan"));
  const todos = r.todos.length
    ? `<ul class="hx-todos">${r.todos.map((t) => `<li class="t-${t.status}"><span class="hx-tick">${t.status === "completed" ? "✓" : t.status === "in_progress" ? "◐" : "○"}</span><span>${esc(t.content)}</span></li>`).join("")}</ul>`
    : empty(tr("tasksEmpty"));
  const subs = r.subagents.length
    ? r.subagents
        .map((a) => `<div class="hx-sub"><span class="hx-role r-${esc(a.role)}">${esc(a.role)}</span><span>${esc(a.description)}</span><span class="hx-state s-${a.state}">${esc(tr(`state_${a.state}`))}</span></div>`)
        .join("")
    : empty(tr("subsEmpty"));
  const report = r.report
    ? `<div class="hx-report"><div class="hx-dim">${esc(r.report.title)}</div><div class="hx-md">${md(r.report.markdown)}</div></div>`
    : empty(tr("reportEmpty"));
  return (
    sec(tr("context"), meter) +
    sec(tr("plan"), plan) +
    sec(tr("tasks"), todos, r.todos.length ? `<span class="hx-dim">${r.todos.filter((t) => t.status === "completed").length}/${r.todos.length}</span>` : "") +
    sec(tr("subagents"), subs) +
    sec(tr("lastTurn"), report)
  );
}

function checkpointsSection(st: HarnessState, now: number): string {
  const list = st.checkpoints.length
    ? [...st.checkpoints]
        .reverse()
        .map(
          (c) => `<div class="hx-cp"><span class="hx-cpid">#${c.id}</span><span class="hx-cpl">${esc(c.label)}</span><span class="hx-dim">${ago(c.created * 1000, now)}</span>
          <button class="hx-btn" data-action="hx-rewind" data-on="${c.id}|0" title="${tr("rewindFilesTitle")}"><span>${tr("rewindFiles")}</span></button>${
            c.conversation
              ? `<button class="hx-btn pri" data-action="hx-rewind" data-on="${c.id}|1" title="${tr("rewindHereTitle")}"><span>${tr("rewindHere")}</span></button>`
              : ""
          }</div>`,
        )
        .join("")
    : empty(st.noRewind ? esc(st.noRewind) : tr("noCheckpoints"));
  return sec(tr("checkpoints"), list);
}

function permissionsSection(st: HarnessState): string {
  const p = st.permissions;
  if (!p) return sec(tr("permissions"), empty(tr("loading")));
  const ta = (name: string, v: string[]) => `<textarea class="hx-ta" name="${name}" rows="5" spellcheck="false">${esc(v.join("\n"))}</textarea>`;
  const codes = (v: string[]) => v.map((r) => `<code>${esc(r)}</code>`).join(" ") || "—";
  const user = p.user.allow.length || p.user.deny.length
    ? `<div class="hx-dim">${tr("userRules")} (${esc(p.userFile ?? "")}): ${tr("allowWord")} ${codes(p.user.allow)} · ${tr("denyWord")} ${codes(p.user.deny)}</div>`
    : "";
  const folder = p.folder.allow.length || p.folder.deny.length
    ? `<div class="hx-dim">${tr("folderRules")} (${esc(p.folderFile ?? "")}, ${tr("neverInRepo")}): ${tr("allowWord")} ${codes(p.folder.allow)}</div>`
    : "";
  const trust = p.project.allow.length && !p.projectTrusted
    ? `<div class="hx-row"><span class="hx-warn">${tr("untrusted")}</span> <button class="hx-btn" data-action="hx-trust" data-on="permissions"><span>${tr("trust")}</span></button></div>`
    : "";
  return sec(
    tr("permissions"),
    `<div class="hx-dim">${tr("rulesIn")} <code>${esc(p.projectFile)}</code> — ${tr("rulesHelp")}</div>
     <div class="hx-form" data-action="hx-perm-form"><label><span>${tr("allow")}</span>${ta("allow", p.project.allow)}</label><label><span>${tr("deny")}</span>${ta("deny", p.project.deny)}</label></div>${trust}
     <button class="hx-btn pri" data-action="hx-perm-save"><span>${tr("saveRules")}</span></button>${folder}${user}`,
  );
}

/** The findings shown per item in the panel (the dialog lists more). */
const MAX_ROWS = 8;

/** S1: one row per project skill, command, hooks or MCP config the integrity scan found something in (or holds
 *  back), with its findings (each opens the file at the line). A skill or command held back has «Review and
 *  trust…»; the hooks and MCP rows above keep their own «Trust», which shows the same findings. */
export function integrityRows(reports: IntegrityReport[]): string {
  const shown = reports.filter((r) => r.findings.length || r.withheld);
  if (!shown.length) return "";
  const rows = shown.map((r) => {
    const high = r.findings.filter((f) => f.severity === "high").length;
    const counts = [high ? `<span class="hx-warn">${esc(ti("high", { n: high }))}</span>` : "", r.findings.length - high ? `<span class="hx-dim">${esc(ti("medium", { n: r.findings.length - high }))}</span>` : ""].filter(Boolean).join(" · ");
    const state = r.trusted
      ? `<span class="hx-ok">${esc(ti("trusted"))}</span>`
      : r.withheld
        ? `<span class="hx-warn">${esc(ti("withheld"))}</span> <button class="hx-btn pri" data-action="hx-trust" data-on="${esc(integrityTrustKind(r))}" title="${esc(ti("trustTitle"))}"><span>${esc(ti("trust"))}</span></button>`
        : "";
    const list = r.findings
      .slice(0, MAX_ROWS)
      .map(
        (f) =>
          `<li class="hx-f hx-f-${f.severity}"><span class="hx-sev">${esc(ti(f.severity === "high" ? "sev_high" : "sev_medium"))}</span> <span class="hx-dim">${esc(ti(`cat_${f.category}`))}</span> <button class="hx-file" data-action="hx-open" data-on="${esc(f.file)}|${f.line || ""}"><code>${esc(f.file)}${f.line ? `:${f.line}` : ""}</code></button> <code class="hx-ex">${esc(f.excerpt)}</code></li>`,
      )
      .join("");
    const more = r.findings.length > MAX_ROWS ? `<li class="hx-dim">${esc(ti("more", { n: r.findings.length - MAX_ROWS }))}</li>` : "";
    return `<div class="hx-row hx-integ"><b>${esc(ti(r.kind))}</b> <code>${esc(r.name)}</code> ${counts} ${state}</div><ul class="hx-findings">${list}${more}</ul>`;
  });
  return `<div class="hx-row"><b>${esc(ti("heading"))}</b></div>${rows.join("")}<div class="hx-dim">${esc(ti("note"))}</div>`;
}

/** One row per MCP server that has something to show: a remote one (its sign-in) or one with tool changes
 *  waiting for approval. A local server with nothing pending adds nothing (the list above names it). */
export function mcpRows(servers: McpServerInfo[]): string {
  const auth = (s: McpServerInfo): string => {
    switch (s.auth) {
      case "signed_in":
        return `<span class="hx-ok">${esc(tm("authSignedIn"))}</span> <button class="hx-btn" data-action="hx-mcp-signout" data-on="${esc(s.name)}"><span>${esc(tm("signOut"))}</span></button>`;
      case "needs_sign_in":
      case "signed_out":
        return `<span class="hx-warn">${esc(tm(s.auth === "needs_sign_in" ? "authNeedsSignIn" : "authSignedOut"))}</span> <button class="hx-btn${s.auth === "needs_sign_in" ? " pri" : ""}" data-action="hx-mcp-signin" data-on="${esc(s.name)}" title="${esc(tm("signInTitle"))}"><span>${esc(tm("signIn"))}</span></button>`;
      case "header":
        return `<span class="hx-dim">${esc(tm("authHeader"))}</span>`;
      default:
        return `<span class="hx-dim">${esc(tm("authNone"))}</span>`;
    }
  };
  return servers
    .filter((s) => s.active && (s.transport === "http" || s.pending.length > 0))
    .map((s) => {
      const head = `<div class="hx-row hx-mcp"><b>MCP</b> <code>${esc(s.name)}</code> <span class="hx-dim">${s.transport === "http" ? `HTTP${s.url ? " · " + esc(s.url) : ""}` : "stdio"}</span>${s.transport === "http" ? " " + auth(s) : ""}</div>`;
      const pend = s.pending.length
        ? `<div class="hx-row hx-mcp-pend"><span class="hx-warn">${esc(tm("pending", { n: s.pending.length }))}</span> ${s.pending
            .map(
              (c) =>
                `<code>${esc(c.tool)}</code>${c.old ? "" : ` <span class="hx-dim">(${esc(tm("newTool"))})</span>`} <button class="hx-btn" data-action="hx-mcp-review" data-on="${esc(s.name)}|${esc(c.tool)}" title="${esc(tm("reviewTitle"))}"><span>${esc(tm("review"))}</span></button>`,
            )
            .join(" ")}</div>`
        : "";
      return head + pend;
    })
    .join("");
}

function extensionsSection(st: HarnessState): string {
  const x = st.extensions;
  if (!x) return sec(tr("mcpHooks"), empty(tr("loading")));
  const trust = (f: { present: boolean; trusted: boolean }, kind: TrustKind) =>
    !f.present ? `<span class="hx-dim">${tr("notDefined")}</span>` : f.trusted ? `<span class="hx-ok">${tr("trusted")}</span>` : `<button class="hx-btn" data-action="hx-trust" data-on="${kind}"><span>${tr("trust")}</span></button>`;
  return sec(
    tr("mcpHooks"),
    `<div class="hx-row"><b>Hooks</b> <code>.dxtutor/hooks.json</code> ${trust(x.hooks, "hooks")}</div>
     <div class="hx-row"><b>${tr("mcpServers")}</b> ${x.mcpServers.length ? x.mcpServers.map((s) => `<code>${esc(s)}</code>`).join(" ") : `<span class="hx-dim">${tr("none")}</span>`} · ${tr("project")} <code>.dxtutor/mcp.json</code> ${trust(x.mcp, "mcp")}</div>${mcpRows(x.mcpDetails ?? [])}
     ${x.sandbox?.present ? `<div class="hx-row"><b>Sandbox</b> <code>.dxtutor/sandbox.json</code> ${trust(x.sandbox, "sandbox")}</div>` : ""}
     ${x.llm?.present ? `<div class="hx-row"><b>${tr("gateway")}</b> <code>.dxtutor/llm.json</code> ${trust(x.llm, "llm")}</div>` : ""}
     <div class="hx-row"><b>${tr("commands")}</b> ${x.commands.length ? x.commands.map((c) => `<code title="${esc(c.description)}">/${esc(c.name)}</code>`).join(" ") : `<span class="hx-dim">${tr("noCommands")} <code>.dxtutor/commands/&lt;name&gt;.md</code></span>`}</div>
     <div class="hx-row"><b>Skills</b> ${x.skills.length ? x.skills.map((k) => `<code title="${esc(k.description)}">${esc(k.name)}</code>`).join(" ") : `<span class="hx-dim">${tr("none")}</span>`}</div>
     <div class="hx-dim">${tr("trustNote")}</div>${integrityRows(x.integrity ?? [])}`,
  );
}

/** H7: the person's plugins — fetch one to review, a marketplace's list, and the installed ones. Only with a backend
 *  that has them (`plugins` read). */
export function pluginsSection(st: HarnessState): string {
  const list = st.plugins;
  if (!list) return "";
  const offers = st.offers
    ? `<div class="hx-row"><b>${esc(tp("offers", { name: st.offers.name || st.offers.source }))}</b></div>${st.offers.plugins
        .map(
          (o, i) =>
            `<div class="hx-row hx-plugin-offer"><code>${esc(o.name)}</code> <span class="hx-dim">${esc(o.description)}</span> ${
              o.supported ? `<button class="hx-btn" data-action="hx-plugin-offer" data-on="${i}"><span>${esc(tp("pick"))}</span></button>` : `<span class="hx-dim">${esc(tp("unsupported"))}</span>`
            }</div>`,
        )
        .join("")}`
    : "";
  const rows = list.plugins.length
    ? list.plugins
        .map((p) => {
          const loads = loadsOf(p.name, p.contents);
          return `<div class="hx-row hx-plugin"><b>${esc(p.name)}</b>${p.version ? ` <span class="hx-dim">${esc(p.version)}</span>` : ""} ${
            p.changed ? `<span class="hx-warn">${esc(tp("changed"))}</span>` : `<span class="hx-ok">${esc(tp("loads", { n: loads.length }))}</span>`
          } <button class="hx-btn" data-action="hx-plugin-remove" data-on="${esc(p.name)}"><span>${esc(tp("remove"))}</span></button></div>
          <div class="hx-row hx-dim">${esc(p.description)}${p.source ? ` · <code>${esc(p.source)}</code>` : ""}</div>${
            loads.length ? `<div class="hx-row">${loads.map((l) => `<code>${esc(l)}</code>`).join(" ")}</div>` : ""
          }${p.contents.ignored.length ? `<div class="hx-row hx-dim">${esc(tp("leftOut", { list: p.contents.ignored.join(", ") }))}</div>` : ""}${
            p.reason ? `<div class="hx-row hx-warn">${esc(tp("installedWith", { reason: p.reason }))}</div>` : ""
          }`;
        })
        .join("")
    : `<div class="hx-row hx-dim">${esc(tp("none"))}</div>`;
  return sec(
    tp("title"),
    `<div class="hx-dim">${esc(tp("intro"))}</div>
     <div class="hx-row"><input class="inp hx-plugin-src" id="hx-plugin-src" placeholder="${esc(tp("placeholder"))}" spellcheck="false"> <button class="hx-btn pri" data-action="hx-plugin-fetch" title="${esc(tp("fetchTitle"))}"><span>${esc(tp("fetch"))}</span></button></div>${offers}${rows}`,
  );
}

export function renderHarness(st: HarnessState, model: string, now: number): string {
  if (!st.available) {
    return `<div class="hx-run"><div class="hx-empty"><b>${tr("run")}</b><p>${tr("needsDesktop")}</p></div></div>`;
  }
  return `<div class="hx-run"><div class="hx-top"><b>${tr("run")}</b>${st.run.running ? `<span class="hx-live">${tr("running")}</span>` : ""}<span class="hx-sp"></span><button class="hx-btn" data-action="hx-refresh"><span>${tr("refresh")}</span></button></div>
    <div class="hx-cols"><div class="hx-col">${runSection(st, model)}</div><div class="hx-col">${checkpointsSection(st, now)}${permissionsSection(st)}${extensionsSection(st)}${pluginsSection(st)}</div></div></div>`;
}

/** Mounts the tab and repaints it on every change while it is on screen. */
export function makeHarnessView(state: () => HarnessState, onChange: (f: () => void) => void, model: () => string, now: () => number) {
  let host: HTMLElement | null = null;
  const paint = (): void => {
    if (!tabHostLive(host, "codev-run")) return;
    // never repaint under a rule or a plugin source being typed (the field would lose its text)
    const a = document.activeElement;
    if (a && host.contains(a) && (a.tagName === "TEXTAREA" || a.tagName === "INPUT")) return;
    host.innerHTML = renderHarness(state(), model(), now());
    applyDrawnStyles(host);
  };
  onChange(paint);
  return {
    mount(h: HTMLElement): void {
      host = h;
      paint();
    },
    paint,
  };
}
