/* ═════════ feature `help` — raiz de composição ═════════
   A ajuda dentro da app: o separador «Help» procura nas notas das features (as mesmas de que sai a documentação online),
   mostra o que cada acção faz, como se usa, as dicas e os limites, e dá a dica do dia. As notas carregam-se quando o
   separador abre (`import()` na ponte): o arranque não as paga. */
import { VIEW } from "../../app/store/registry";
import { tabHostLive } from "../../app/tab-host";
import { currentLocale, translator } from "../../app/i18n";
import { registerActions } from "../../app/actions";
import { pickWalkthrough } from "../welcome/index";
import { makeHelp, type HelpPage } from "./application/help-service";
import { onlineUrl } from "./domain/help";
import * as B from "./infrastructure/legacy-bridge";
import { HELP_MESSAGES } from "./ui/messages";
import { renderHelp, renderMain } from "./ui/view";

const KIND = "help";
const helpT = translator(HELP_MESSAGES);
let host: HTMLElement | null = null;

export const help = makeHelp({ load: () => B.loadNotes(currentLocale()), now: () => Date.now() }, () => { if (tabHostLive(host, KIND)) draw(); });

const box = (): HTMLInputElement | null => host?.querySelector<HTMLInputElement>("#hp-q") ?? null;

function draw(): void {
  /* a caixa pode ter o foco quando as notas chegam: o desenho novo não o tira a quem já está a escrever */
  const old = box(), typing = !!old && old.ownerDocument.activeElement === old;
  host!.innerHTML = renderHelp(helpT, help);
  const q = box()!;
  if (typing) q.focus();
  q.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const first = help.hits()[0];
    if (first) go({ kind: "feature", id: first.feature.id, action: first.action.key });
  });
}

VIEW[KIND] = (_t, h) => { host = h; draw(); void help.load(); };

function go(page: HelpPage): void {
  help.open(page);
  if (page.kind === "feature" && page.action) [...(host?.querySelectorAll<HTMLElement>(".hp-act") ?? [])].find((e) => e.dataset.key === page.action)?.scrollIntoView?.({ block: "start" });
  else host?.querySelector(".hp-main h2")?.scrollIntoView?.({ block: "nearest" });
}

/** Abre a ajuda numa página. */
export function openHelp(page: HelpPage = { kind: "home" }): void {
  B.openTab(helpT("tab"));
  go(page);
}
/** «Help: Search the documentation…»: abre a ajuda com o cursor na pesquisa. */
export function searchHelpDocs(): void {
  openHelp();
  box()?.focus();
}
export const openOnlineDocs = (featureId?: string): void => B.openExternal(onlineUrl(currentLocale(), featureId));

registerActions({
  "help:search": { input: (c) => { help.search(c.value); const m = host?.querySelector("#hp-main"); if (m) m.innerHTML = renderMain(helpT, help); } },
  "help:open": { click: (c) => { const [id, ...key] = c.on.split("#"); go(id ? { kind: "feature", id, action: key.join("#") || undefined } : { kind: "home" }); } },
  "help:tips": { click: () => go({ kind: "tips" }) },
  "help:tip": { click: () => help.nextTip() },
  "help:online": { click: (c) => openOnlineDocs(c.on || undefined) },
  "help:shortcuts": { click: () => B.openShortcuts() },
  "help:walkthroughs": { click: () => pickWalkthrough() },
  "help:retry": { click: () => void help.load() },
});
