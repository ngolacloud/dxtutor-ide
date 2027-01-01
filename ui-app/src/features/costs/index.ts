/* ═════════ feature `costs` — raiz de composição ═════════
   «Agentes: custo e qualidade» (só na app desktop): o que cada agente e modelo gastou no projecto aberto, quanto do
   trabalho saiu bem à primeira e o que os números sugerem mudar. O backend mede e conta (`agent_turns.rs`,
   `project::turns`); aqui lê-se quando o separador abre, quando se muda o período e no fim de cada volta. */
import { VIEW } from "../../app/store/registry";
import { tabHostLive } from "../../app/tab-host";
import { bus } from "../../app/bus";
import { currentLocale, translator } from "../../app/i18n";
import { services } from "../../app/services";
import { registerActions } from "../../app/actions";
import { applyDrawnStyles } from "../../app/drawn-styles";
import { makeCosts } from "./application/costs-service";
import { PERIODS } from "./domain/costs";
import * as B from "./infrastructure/legacy-bridge";
import { desktop, readCosts } from "./infrastructure/tauri";
import { COSTS_MESSAGES } from "./ui/messages";
import { renderCosts } from "./ui/view";

const KIND = "agent-costs";
const costsT = translator(COSTS_MESSAGES);
let host: HTMLElement | null = null;

export const costs = makeCosts({ read: (root, since) => readCosts(root, since), root: B.root, now: () => Date.now() }, () => { if (tabHostLive(host, KIND)) draw(); });

function draw(): void {
  host!.innerHTML = renderCosts(
    {
      t: costsT,
      name: (id) => (id === "co-dev" ? "Co-Dev" : (B.agentName(id) ?? id)),
      date: (ms) => new Date(ms).toLocaleDateString(currentLocale() === "ptAO" ? "pt-AO" : "en-GB", { day: "numeric", month: "short", year: "numeric" }),
    },
    costs.state(),
    desktop(),
  );
  applyDrawnStyles(host);
}

VIEW[KIND] = (_t, h) => { host = h; draw(); if (desktop()) void costs.refresh(); };

/** Abre o separador. */
export const openCosts = (): void => B.openTab(costsT("tab"));

services.costs = { open: openCosts };
registerActions({
  "costs:period": { click: (c) => { const p = PERIODS.find((x) => String(x) === c.on); if (p) void costs.setPeriod(p); } },
  "costs:refresh": { click: () => { void costs.refresh(); } },
  "costs:settings": { click: () => B.openSettings("cost") },
});
bus.on("agent:run", (p) => { if (!p.active && desktop() && tabHostLive(host, KIND)) void costs.refresh(); });
