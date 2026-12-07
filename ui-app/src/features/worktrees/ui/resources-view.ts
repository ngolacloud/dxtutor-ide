/* ═════════ feature `worktrees` — ui: a vista dos recursos (fase 10b) ═════════
   Um modal (`#wt-res`, criado à primeira abertura: fora dos goldens) com cada worktree do repositório aberto — de
   quem é, ramo, issue ou sessão, tamanho, alterações, última actividade, processos — e os botões «Adormecer…» e
   «Remover…» (desligados com o motivo quando não se pode). Só DOM; acções por `data-action`. */
import { esc } from "../../../core";
import { branchName, canSleep, fmtBytes, idleDays, ordered, removeBlocks, rssKb, stale, totals, type Item, type Overview } from "../domain/resources";
import { BLOCK_KEY, nameOf } from "../application/resources-service";
import type { ResourcesKey } from "../application/resources-messages";

type T = (key: ResourcesKey, params?: Record<string, string | number>) => string;

const KIND: Record<Item["kind"], ResourcesKey> = { main: "kMain", codev: "kCodev", agent: "kAgent", other: "kOther" };

function row(i: Item, t: T, now: number): string {
  const p = esc(i.path);
  const days = idleDays(i, now);
  const tags = [
    `<span class="tag wt-k-${i.kind}">${esc(t(KIND[i.kind]))}</span>`,
    i.prunable ? `<span class="tag wt-warn">${esc(t("gone"))}</span>` : "",
    i.locked ? `<span class="tag">${esc(t("locked"))}</span>` : "",
    stale(i, now) ? `<span class="tag wt-stale">${esc(t("stale"))}</span>` : "",
  ].join("");
  const facts = [
    i.prunable ? "" : esc(i.size.partial ? t("atLeast", { size: fmtBytes(i.size.bytes) }) : t("size", { size: fmtBytes(i.size.bytes) })),
    i.prunable ? "" : esc(t("files", { n: i.size.files })),
    i.prunable ? "" : esc(i.dirty ? t("dirty", { n: i.dirty }) : t("clean")),
    esc(days === null ? t("unknownIdle") : days === 0 ? t("today") : t("idle", { n: days })),
  ].filter(Boolean).join(" · ");
  const who = [
    i.issue ? esc(t("issue", { issue: i.project ? `${i.issue} (${i.project})` : i.issue })) : "",
    i.session ? `<b>${esc(t("session"))}</b>` : "",
  ].filter(Boolean).join(" · ");
  const procs = i.processes.length
    ? `<details class="wt-procs"><summary>${esc(t("procs", { n: i.processes.length, mem: fmtBytes(rssKb(i) * 1024) }))}</summary><ul>${
      i.processes.map((x) => `<li><code>${x.pid}</code> ${esc(x.command)} <span class="wt-dim">${esc(fmtBytes(x.rssKb * 1024))}</span></li>`).join("")}</ul></details>`
    : `<div class="wt-dim">${esc(t("noProcs"))}</div>`;
  const block = removeBlocks(i)[0];
  const sleepBtn = i.main ? "" : `<button class="mini" data-action="worktrees:res-sleep" data-on="${p}"${canSleep(i) ? "" : " disabled"}>${esc(t("sleep"))}</button>`;
  const removeBtn = i.main ? "" : `<button class="mini danger" data-action="worktrees:res-remove" data-on="${p}"${block ? ` disabled title="${esc(t(BLOCK_KEY[block]))}"` : ""}>${esc(t("remove"))}</button>`;
  const why = !i.main && block ? `<div class="wt-dim wt-why">${esc(t(BLOCK_KEY[block]))}</div>` : "";
  const br = branchName(i.branch) ?? t("detached", { head: i.head.slice(0, 10) });
  return `<li class="wt-res-item wt-res-${i.kind}" data-path="${p}">
<div class="wt-res-h"><b class="wt-res-n">${esc(nameOf(i))}</b>${tags}<span class="wt-res-br">${esc(br)}</span></div>
<div class="wt-dim wt-repo">${p}</div>
${who ? `<div class="wt-res-who">${who}</div>` : ""}
<div class="wt-res-f">${facts}</div>
${procs}${why}
${i.main ? "" : `<div class="wt-res-a">${sleepBtn}${removeBtn}</div>`}
</li>`;
}

export function renderResources(o: Overview | null, t: T, now: number, error = ""): string {
  const head = `<div class="wt-res-top"><h2 id="wt-res-title">${esc(t("title"))}</h2><button class="mini" data-action="worktrees:res-refresh">${esc(t("refresh"))}</button></div>
<p class="wt-dim">${esc(t("intro"))}</p>`;
  let body = `<p class="wt-dim">${esc(t("measuring"))}</p>`;
  if (o) {
    const s = totals(o.items);
    const sum = [
      esc(t("total", { n: o.items.length, size: s.partial ? t("atLeast", { size: fmtBytes(s.bytes) }) : fmtBytes(s.bytes) })),
      o.measured ? esc(t("totalProcs", { n: s.processes, mem: fmtBytes(s.rssKb * 1024) })) : esc(t("notMeasured")),
    ].join(" · ");
    body = `<p class="wt-res-sum">${sum}</p><ul class="wt-res-list">${ordered(o.items).map((i) => row(i, t, now)).join("")}</ul>`;
  }
  return `<div class="dlg-box wt-res-box" role="dialog" aria-labelledby="wt-res-title">${head}${body}
<div class="dlg-err" id="wt-res-err">${esc(error)}</div>
<div class="dlg-f"><button class="mini" data-action="worktrees:res-close">${esc(t("close"))}</button></div></div>`;
}

/** O modal, criado à primeira abertura. */
export function resourcesHost(onBackdrop: () => void): HTMLElement {
  let o = document.getElementById("wt-res");
  if (!o) {
    o = document.createElement("div");
    o.id = "wt-res";
    document.body.appendChild(o);
    o.addEventListener("click", (e) => {
      if (e.target === o) onBackdrop();
    });
  }
  return o;
}
