import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { vi } from "vitest";
import { TR_SKIP } from "../src/features/i18n/skip";
import { applySampleWorkspace } from "./fixtures/sample-workspace";
import { applySampleHistory } from "./fixtures/sample-history";
import { applySampleDesign } from "./fixtures/sample-design";

// A ordem de arranque vem do src/main.ts (o ponto de entrada único — ADR-0004, U1),
// até app/boot-steps.ts inclusive (o antigo app.ts — ADR-0004, U4j5c): uma só fonte de verdade, em vez de uma cópia da lista aqui.
// startup/bridge/pair/panel ficam de fora (o v5/v6 já não existem — ADR-0004, U4g7): nada no que os goldens caracterizam
// depende deles, e trazê-los juntaria a cadeia de arranque completa (temporizadores,
// ponte Tauri) sem necessidade para caracterizar o comportamento actual.
const MAIN_TS = readFileSync(resolve(__dirname, "../src/main.ts"), "utf-8");
const ALL_MODULES = [...MAIN_TS.matchAll(/^import "\.\/([^"]+)";$/gm)].map((m) =>
  m[1] === "app/store" ? "../src/app/store/index.ts" : `../src/${m[1]}.ts`,
);
const MODULE_CHAIN = ALL_MODULES.slice(0, ALL_MODULES.indexOf("../src/app/boot-steps.ts") + 1);
if (MODULE_CHAIN.length < 30 || MODULE_CHAIN[0] !== "../src/app/styles.ts" || MODULE_CHAIN[1] !== "../src/app/actions.ts" || MODULE_CHAIN[2] !== "../src/app/store/index.ts" || MODULE_CHAIN[3] !== "../src/boot.ts" || MODULE_CHAIN.at(-1) !== "../src/app/boot-steps.ts") {
  throw new Error(`harness: a ordem lida do main.ts não é a esperada (${MODULE_CHAIN.length} módulos)`);
}

const INDEX_HTML = readFileSync(resolve(__dirname, "../index.html"), "utf-8");
const BODY = INDEX_HTML.match(/<body>([\s\S]*)<\/body>/)?.[1] ?? "";

/** Repõe o esqueleto HTML real e reimporta a cadeia de módulos do zero, para
 * que cada teste arranque com um estado do Co-Dev limpo (FS, MISSIONS, DECS,
 * CKPT, RUN, ...), tal como aconteceria num refresh da página. */
/** Os separadores da cadeia do último `bootApp` (`services.tabs`): já não vão ao `window` (ADR-0011, U7p21). É por aqui
 *  que um teste abre um ficheiro ou troca o `openPath`/`openTab`/`show` que as features lêem no acto. */
type TabsApi = NonNullable<typeof import("../src/app/services").services.tabs>;
let TABS: TabsApi | undefined;
export const tabs = (): TabsApi => TABS!;

/** O mesmo para o workspace (`services.workspace`: `writeFile`, `refresh`, `extOf`, `short`), fora do `window` desde a U7p22. */
type WorkspaceApi = NonNullable<typeof import("../src/app/services").services.workspace>;
let WORKSPACE: WorkspaceApi | undefined;
export const workspaceApi = (): WorkspaceApi => WORKSPACE!;

/** O estado do git da cadeia (`app/store/git`): o modelo, o stage, os commits, o ramo e o autor, fora do `window` desde a U7p25. */
type GitApi = typeof import("../src/app/store/git");
let GITS: GitApi | undefined;
export const gitState = (): GitApi => GITS!;

/** Os stores da cadeia (`app/store`): a paleta (`CMD`), os menus, os painéis (`RP`), as vistas (`VIEW`), o `LS`, o desenho do
 *  Studio e o agente, fora do `window` desde a U7p26a. */
type StoreApi = typeof import("../src/app/store");
let STORE: StoreApi | undefined;
export const store = (): StoreApi => STORE!;
let TR_NODE: ((n: Node) => void) | undefined;

export async function bootApp(): Promise<typeof window> {
  vi.resetModules();
  document.open();
  document.write(`<!doctype html><html><head></head><body>${BODY}</body></html>`);
  document.close();
  for (const mod of MODULE_CHAIN) {
    await import(/* @vite-ignore */ mod);
  }
  const w = window as any;
  (await import("../src/features/workspace")).resetWorkspace();
  STORE = await import("../src/app/store");
  applySampleWorkspace(STORE.workspaceStore); // o projecto-exemplo é dado de teste (ADR-0006, R1a)
  // U7p16a: o `gitInit` é um export do scm, já não um global
  (await import("../src/features/scm")).gitInit();
  GITS = await import("../src/app/store/git");
  applySampleHistory(w, STORE.workspaceStore.files, GITS); // o histórico do projecto-exemplo + espelho ligado, como se a pasta fosse um repo (ADR-0006, R1d)
  applySampleDesign(STORE.designStore); // o desenho do Studio do projecto-exemplo é dado de teste (ADR-0006, R6a)
  const { services } = await import("../src/app/services");
  ({ tabs: TABS, workspace: WORKSPACE } = services);
  TR_NODE = services.i18n!.trNode;
  return window;
}

/* Regra de stripping dos goldens (Fase 0 do prompt de refactor): só estes
 * atributos são removidos antes de comparar — onclick/onchange/oninput (ligam
 * a window.* por nome livre, mudam na Fase 4 para data-action) e data-action/
 * data-on (os parâmetros de acção já planeados para a Fase 4). `data-ic`
 * (nome do ícone, consumido por hydrate()) NÃO é um parâmetro de acção e por
 * isso fica — nada mais é normalizado. */
const STRIPPED_ATTRS = ["onclick", "onchange", "oninput", "data-action", "data-on"];

/** O markup como o utilizador o vê em inglês (ADR-0004, U6b — decisão do dono): o clone passa pelo motor de
 *  tradução (`trNode`) com a língua `en`, como na app depois do `i18nBoot`, salvo se um antepassado estiver no
 *  `TR_SKIP` (o motor também não o traduziria). Assim, um texto que passa a `t("chave")` deixa os goldens iguais
 *  — e o golden prova que o inglês da chave é o que o motor produzia. */
export function golden(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  for (const node of [clone, ...Array.from(clone.querySelectorAll("*"))]) {
    for (const attr of STRIPPED_ATTRS) node.removeAttribute(attr);
  }
  if (STORE && TR_NODE && !el.parentElement?.closest(TR_SKIP)) {
    const { layoutStore } = STORE, prev = layoutStore.locale;
    layoutStore.locale = "en";
    try { TR_NODE(clone); } finally { layoutStore.locale = prev; }
  }
  return clone.innerHTML;
}

/** Os avisos que a app mostra: um espião chamado com cada texto escrito no `#toast` (o `toast` saiu do window na U7p27, e quem
 *  o chama importa-o do `core`). Pede-se depois do `bootApp`, que faz o DOM de novo. */
export function toastSpy() {
  const spy = vi.fn<(m: string) => void>(), bar = document.getElementById("toast")!;
  const text = Object.getOwnPropertyDescriptor(Node.prototype, "textContent")!;
  Object.defineProperty(bar, "textContent", {
    configurable: true,
    get() { return text.get!.call(bar); },
    set(m: string) { spy(m); text.set!.call(bar, m); },
  });
  return spy;
}
