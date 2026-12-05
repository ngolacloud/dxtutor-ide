/* ═════════ feature `panel` — vista: o cartão do RUN no Services (R4) ═════════
   No topo do Services, quando o RUN correu nesta pasta: o nome, o estado, o comando e onde corre; cada serviço com os
   erros e avisos que o «Run log» contou (um clique abre o registo só com esse serviço); as portas do plano, em escuta
   ou não (com «Abrir»); «Run log» e Parar/Correr. */

import type { PortInfo } from "../domain/types";
import { runPorts, type RunCard } from "../domain/run-card";
import type { RunCardKey } from "./run-card-messages";

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
type T = (k: RunCardKey, p?: Record<string, string | number>) => string;

export function runCardHtml(card: RunCard | null, ports: PortInfo[] | null, t: T): string {
  if (!card) return "";
  const state = card.status === "exited" ? t("exited", { code: card.code ?? "?" }) : t(card.status);
  const failed = card.status === "exited" && card.code !== null && card.code !== 0 && card.code !== 130;
  const tag = `<span class="tag${card.live ? " live" : failed ? " bad" : ""}">${esc(state)}</span>`;
  const counts = (e: number, w: number): string =>
    `${e ? `<span class="sv-run-e">${esc(t("errors", { n: e }))}</span>` : ""}${e && w ? " · " : ""}${w ? `<span class="sv-run-w">${esc(t("warnings", { n: w }))}</span>` : ""}${!e && !w ? `<span class="c">${esc(t("noProblems"))}</span>` : ""}`;
  const head = `<div class="svc-h sv-run-h"><b>${esc(t("title"))}</b><span class="sv-run-l">${esc(card.label)}</span>${tag}${card.dev ? `<span class="tag">${esc(t("dev"))}</span>` : ""}<span class="sp"></span>`
    + `<button class="mini" data-action="sv-run-log" data-on="">${esc(t("log"))}</button> `
    + (card.live ? `<button class="mini" data-action="sv-run-stop">${esc(t("stop"))}</button>` : `<button class="mini pri" data-action="sv-run-start">${esc(t("run"))}</button>`)
    + `</div>`;
  const where = card.cwd === "." ? t("root") : card.cwd;
  const cmd = `<div class="sv-run-cmd"><code title="${esc(card.command)}">${esc(card.command)}</code> <span class="c">${esc(t("in", { dir: where }))}</span> · ${counts(card.errors, card.warnings)}</div>`;
  const svcs = card.services.length
    ? `<table class="tbl sv-tbl sv-run-tbl"><tr><th>${esc(t("services"))}</th><th></th></tr>${card.services.map((s) =>
        `<tr><td><a data-action="sv-run-log" data-on="${esc(s.name)}" title="${esc(t("showService", { service: s.name }))}">${esc(s.name)}</a></td><td>${s.errors ? `<a class="sv-run-e" data-action="sv-run-log" data-on="${esc(s.name)}|error" title="${esc(t("showErrors", { service: s.name }))}">${esc(t("errors", { n: s.errors }))}</a>` : ""}${s.errors && s.warnings ? " · " : ""}${s.warnings ? `<span class="sv-run-w">${esc(t("warnings", { n: s.warnings }))}</span>` : ""}${!s.errors && !s.warnings ? `<span class="c">${esc(t("noProblems"))}</span>` : ""}</td></tr>`).join("")}</table>`
    : "";
  const pp = runPorts(card, ports);
  const portRows = pp.length
    ? `<table class="tbl sv-tbl sv-run-tbl"><tr><th>${esc(t("ports"))}</th><th></th><th></th></tr>${pp.map((p) =>
        `<tr><td class="sv-port"><span class="pdot"${p.listening ? ' style="background:var(--green)"' : ""}></span>${p.port}</td><td class="c">${esc(p.listening === null ? t("reading") : p.listening ? t("listening") : t("notListening"))}</td><td class="sv-act">${p.listening ? `<button class="mini" data-action="sv-preview" data-on="${esc(p.url)}" title="${esc(t("previewTitle"))}">${esc(t("preview"))}</button> <button class="mini" data-action="sv-open" data-on="${esc(p.url)}">${esc(t("open"))}</button>` : ""}</td></tr>`).join("")}</table>`
    : "";
  return `<div class="sv-run" id="sv-run">${head}${cmd}${svcs}${portRows}</div>`;
}
