/* ═══════════ feature `debug` — ui: o markup do pane «Run and Debug» ═══════════
   As peças do pane (`#pane-debug`) que servem os DOIS motores (gdb/MI e DAP): o bloco de
   arranque, o cabeçalho da sessão com o estado, a barra de controlos, o cartão de onde parou,
   as variáveis locais, a pilha do gdb e a lista de breakpoints. O que é só do DAP continua em
   `dap-view.ts`, e o que é da barra flutuante e da consola em `dbgx-view.ts`.

   Saiu do resíduo `features/debug.ts` com a mudança visual de 2026-12-20 (o pane passou a ter
   a mesma linguagem do resto da IDE): ícones em vez dos glifos `▶ ↷ ↓ ■`, estado com ponto,
   `.sec-empty` só para vazios de verdade, nenhum estilo inline, e TODOS os textos por chave
   (o pane era bilingue por acidente). Markup só: sem DOM, sem `window`; textos do catálogo
   (`t`/`tx`), o resto escapado (`esc`). Acções: data-action + data-on (ui/actions.ts). */

import { esc } from "../../../core";
import { bpKind, type BpMeta } from "../domain/dap";
import { TOOL_KEYS } from "../domain/caps";
import type { Frame, Session, Stop, Var } from "../domain/session";
import type { T } from "./dap-view";
import { bpLabel } from "./dap-view";
import { icon, type TX } from "./dbgx-view";

/** O que o pane oferece quando não há sessão (a app desktop sabe anexar e depurar um teste). */
export function startBlock(t: T, tx: TX, o: { desktop: boolean; timeTravel: boolean }): string {
  const more = o.desktop
    ? `<div class="dbg-start-more"><button class="btn ghost" data-action="attach">${esc(t("attach"))}</button>`
      + `<button class="btn ghost" data-action="dbg-test">${esc(tx("debugTest"))}</button>`
      + (o.timeTravel ? `<button class="btn ghost" data-action="dbg-record-test">${esc(tx("recordTest"))}</button>` : "")
      + "</div>"
    : "";
  return `<div class="dbg-start"><button class="btn" data-action="start">${icon("cont", 13)}${esc(t("startDebug"))}</button>${more}</div>`;
}

/** O cabeçalho da sessão: o ponto do estado, o programa, o estado por extenso e o motor. */
export function sessionHead(t: T, s: Session, dap: boolean): string {
  const state = t(s.status === "stopped" ? "stateStopped" : s.status === "running" ? "stateRunning" : "stateStarting");
  const engine = dap ? t("engineDap", { adapter: s.adapter || "lldb-dap" }) : t("engineGdb");
  return `<div class="dbg-ses"><span class="pdot st-${s.status}" title="${esc(state)}"></span>`
    + `<b class="nm notr">${esc(s.program.split("/").pop() || s.program)}</b>`
    + `<span class="dbg-state">${esc(state)}</span>`
    + `<span class="dbg-engine notr">${esc(engine)}</span></div>`;
}

/** A barra de controlos, com os mesmos ícones e nomes da barra flutuante (`dbgx-view`). */
export function controlBar(tx: TX, s: Session, extras: string, dapButtons: string): string {
  const stopped = s.status === "stopped";
  const btn = (action: string, k: "cont" | "over" | "into", cls = ""): string =>
    `<button${cls ? ` class="${cls}"` : ""} title="${esc(`${tx(`tb-${k}`)} (${TOOL_KEYS[k]})`)}" data-action="${action}"${stopped ? "" : " disabled"}>${icon(k)}</button>`;
  return `<div class="dbg-ctl">${btn("continue", "cont", "pri")}${btn("step", "over")}${btn("step-into", "into")}${dapButtons}`
    + `<span class="sep"></span><button class="red" title="${esc(`${tx("tb-stop")} (${TOOL_KEYS.stop})`)}" data-action="stop">${icon("stop")}</button>${extras}</div>`;
}

/** Onde a execução parou: a razão, a função e o ficheiro:linha — um clique volta à linha. */
export function stopCard(t: T, st: Stop, dap: boolean, cost = ""): string {
  const file = (st.file || "").split("/").pop() || "";
  /* o frame 0 no DAP, o ficheiro:linha no gdb — as duas acções já existem (ui/actions.ts) */
  const act = dap ? 'data-action="frame" data-on="0"' : `data-action="open-frame" data-on="${esc(st.file)}:${st.line}"`;
  return `<div class="dbg-at" ${act} title="${esc(t("goToLine"))}">`
    + `<div class="h"><span class="k">${esc(t("stoppedAt"))}</span><span class="tag notr">${esc(st.reason)}</span></div>`
    + `<div class="b"><span class="fn notr">${esc(st.func || "?")}</span><span class="at notr">${esc(file)}:${st.line}</span></div>${cost}</div>`;
}

/** As variáveis locais da sessão gdb (o DAP tem a árvore de `dap-view`). */
export function localsBlock(t: T, locals: Var[]): string {
  const rows = locals.map((v) => `<div class="dv"><span class="k notr">${esc(v.name)}</span><span class="v notr">${esc(v.value)}</span></div>`).join("");
  return `<div class="scm-grp">${esc(t("variables"))}<span class="cnt">${locals.length}</span></div>`
    + (rows || `<div class="sec-empty">${esc(t("noLocals"))}</div>`);
}

/** A pilha da sessão gdb: a função à esquerda, o ficheiro:linha à direita (cabe no pane). */
export function gdbStackBlock(t: T, stack: Frame[]): string {
  const rows = stack.map((f, i) => `<div class="dv fr${i ? "" : " top"}" data-action="open-frame" data-on="${esc(f.file)}:${f.line}">`
    + `<span class="k notr">${esc(f.func)}</span><span class="v notr">${esc((f.file || "").split("/").pop() || "")}:${f.line}</span></div>`).join("");
  return `<div class="scm-grp">${esc(t("callStack"))}<span class="cnt">${stack.length}</span></div>${rows}`;
}

export interface BpRow { key: string; file: string; line: string; meta?: BpMeta }

/** A lista de breakpoints: o ponto diz o tipo, e o × remove (sempre visível, é a acção da linha). */
export function bpList(t: T, tx: TX, rows: BpRow[], groups = ""): string {
  const dot = (m?: BpMeta): string => {
    if (!m) return "";
    const k = bpKind(m);
    return " k-" + (k === "log" ? "log" : k === "plain" ? "plain" : "cond");
  };
  const list = rows.map((r) => `<div class="scm-row${r.meta && !r.meta.enabled ? " bp-off" : ""}" data-action="open-bp" data-on="${esc(r.key)}">`
    + `<span class="bpd${dot(r.meta)}"></span><span class="nm notr">${esc(r.file)}</span><span class="pth">${esc(t("atLine", { n: r.line }))}</span>`
    + `${bpLabel(t, r.meta, tx)}<span class="ra on"><button title="${esc(t("bpRemove"))}" data-action="bp-del" data-on="${esc(r.key)}">×</button></span></div>`).join("");
  /* o {key} do texto é o nosso `<kbd>F9</kbd>`: por isso o texto não leva `esc` */
  return `<div class="scm-grp">${esc(t("breakpoints"))}<span class="cnt">${rows.length}</span></div>${groups}`
    + (list || `<div class="sec-empty">${t("noBreakpoints", { key: "<kbd>F9</kbd>" })}</div>`);
}

/** A última mensagem do motor (um erro, o que falta instalar, como correu a construção). */
export const paneMessage = (text: string): string => `<div class="dbg-msg notr">${esc(text)}</div>`;

/** Uma secção que se abre e fecha: o título (o texto do `.scm-grp`) passa a botão; fechada, o corpo não se desenha. */
export function foldSection(id: string, html: string, closed: boolean, title: string): string {
  const m = /^<div class="scm-grp">([^<]*)/.exec(html);
  if (!m) return html;
  const end = html.indexOf("</div>") + 6;
  const head = html.slice(m[0].length, end), body = html.slice(end);
  return `<div class="dsec${closed ? " shut" : ""}"><div class="scm-grp"><button class="dsec-t" data-action="dbg-sec" data-on="${id}" aria-expanded="${!closed}" title="${esc(title)}">${icon("chev", 12)}<span>${m[1]}</span></button>${head}${closed ? "" : body}</div>`;
}

/** Uma nota do estado (a arrancar, à espera de parar) — não é um vazio, não leva `.sec-empty`. */
export const paneNote = (text: string): string => `<div class="dbg-note">${esc(text)}</div>`;
