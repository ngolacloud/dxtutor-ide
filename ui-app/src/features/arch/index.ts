/* ═════════ feature `arch` — raiz de composição (Studio de arquitectura de sistema) ═════════
   Liga os adaptadores (gateway Tauri + bridge do window) ao caso de uso e à vista, regista
   o separador `VIEW.arch` e instala o listener delegado. Quem abre o Studio importa
   `openArch` (app.ts: menu «Project» e paleta de comandos) — não há global no window.

   É uma feature NOVA, separada do Studio do catálogo cloud (features/studio.ts), que
   continua a alimentar os geradores e o «Generate backlog». A base é o canvas de eventos
   do antigo ui-next (removido em e2a89b3), agora tipado e em camadas. */

import { VIEW } from "../../app/store/registry";
import { bus } from "../../app/bus";
import { translator } from "../../app/i18n";
import { ARCH_ENGINE_MESSAGES } from "./application/messages";
import { makeArchStudio } from "./application/studio";
import { makeRulesEditor } from "./application/rules";
import type { Repaint } from "./application/ports";
import { makeArchView } from "./ui/view";
import { bindActions } from "./ui/actions";
import { archActions } from "./ui/table";
import { t } from "./ui/messages";
import { tauriArchGateway, tauriProposals, tauriRulesGateway } from "./infrastructure/tauri";
import { designStore, files, openTab, project, themeVars, workspace } from "./infrastructure/legacy-bridge";
import { THEME_VARS, makeRenderer } from "./ui/export";

const copy = translator(ARCH_ENGINE_MESSAGES);
let view: ReturnType<typeof makeArchView> | null = null;
const studio = makeArchStudio({
  gateway: tauriArchGateway,
  store: designStore,
  project,
  workspace,
  copy,
  renderer: makeRenderer(() => themeVars(THEME_VARS)),
  files,
  repaint: (scope: Repaint) => view?.repaint(scope),
});
/* F5.2/F5.5: o painel «Rules» — as regras do arquitecto e os ADR */
const rules = makeRulesEditor({ copy, gateway: tauriRulesGateway, workspace, design: () => studio.state().design, repaint: () => view?.repaint("all") });
view = makeArchView({ studio, rules, root: workspace.root, savesToProject: () => tauriArchGateway.available() && !!workspace.root() });

/* o ficheiro do desenho mudou por fora (um `git pull`, outro ramo, o editor), ou abriu-se outra pasta */
bus.on("workspace:changed", () => studio.syncFile());

VIEW.arch = (_t, host) => view!.mount(host);

bindActions(archActions(studio, workspace.prompt, rules));

/* Propostas do agente do Co-Dev (ferramenta `arch_propose`, F6): abrem o Studio com a
   proposta por cima do desenho actual. Só no desktop. */
tauriProposals.subscribe((p) => {
  studio.receiveProposal(p);
  openArch();
});

/** Abre (ou foca) o separador do Studio de arquitectura. */
export function openArch(): void {
  openTab({ id: "arch", title: t("title"), kind: "arch" });
}

/** Para testes e para o harness (F6): o caso de uso composto. */
export const archStudio = studio;
/** Para testes: o painel «Rules» composto. */
export const archRules = rules;
