import { services } from "../../../app/services";
import { agentStore } from "../../../app/store";
import { composeServices as composeServicesImpl } from "../../stack";
import { editorStore } from "../../../app/store/editor";
import { workspaceStore } from "../../../app/store/workspace";
import { dxr } from "../../../app/dxr";
/* ═════════ dxtutor IDE — feature `codereview`: legacy bridge (ADR-0002, Fase 1) ═════════
   O ÚNICO ficheiro da feature `codereview` (Explain · Code review · Under the hood)
   autorizado a ler ou escrever `window.*`. `features/codereview.ts` importa tudo o que
   precisa daqui (em vez de usar nomes globais livres), por isso tipa-se em estrito como
   o `core.ts` — sem `@ts-nocheck` nem `any`.

   Como os bridges do Co-Dev e do `ext`, todos os acessores lêem o `window` NO ACTO da
   chamada, nunca no import: `codereview.ts` avalia ANTES de `app.ts`/`v6.ts` publicarem
   os seus globais (`FS`/`tabOf`/`extOf`/`openTab`/… saem do `Object.assign(window,{…})`
   no fim de `app.ts`, depois de cada feature importada — incluindo esta — já ter
   avaliado). Capturar um valor ansiosamente aqui (`const x = window.x`) congelaria em
   `undefined`. Funções e getters são seguros porque só correm depois do arranque.

   Do `window` só se lê o `DXR`, tipado pelo `app/dxr.ts`: nenhum `any` neste ficheiro (ADR-0011, C4). */


/* ───── ficheiros abertos e separador activo (os stores) ───── */
export const files = (): Record<string, { content: string; orig: string | null }> => workspaceStore.files;
export const currentTabId = (): string | null => editorStore.currentTabId;
export interface ReviewTab { id?: string; title?: string; kind?: string; path?: string }
export const tabOf = (id: string | null): ReviewTab | null => services.tabs!.tabOf(id) ?? null;
export const short = (p: string): string => services.workspace!.short(p);
export const extOf = (p: string): string => services.workspace!.extOf(p);
/* U7p16a: o scm avalia DEPOIS desta feature (46 contra 44), por isso vem pelo registo, no acto */
export const changes = (): string[] => services.scm!.changes();
/* Rest-tuple: `openTab(t)` tem de chegar ao monólito como UM argumento, não
   `openTab(t, undefined)` (a caracterização da Fase 0 fixa a aridade exacta). */
export const openTab = (...args: [t: ReviewTab & { id: string }, act?: boolean]): void => services.tabs!.openTab(...args);
/* Abre um ficheiro (opcionalmente numa linha). Rest-tuple pela mesma razão do
   `openTab`: `openPath(p)` tem de chegar ao monólito como UM argumento, não
   `openPath(p, undefined)`. Consumido pela tabela de acções da Fase 4. */
export const openPath = (...args: [p: string, line?: number]): void => services.tabs!.openPath(...args);

/* ───── agente / conversa (do `features/codev.ts`) ───── */
export const focusAgent = (nofocus?: boolean): void => services.codev!.focusAgent(nofocus);
export const liveChat = (q: string): void => void services.codev!.liveChat(q);

/* ───── diagnósticos (os reais do painel Problems no desktop; tipados em `core.ts`) ───── */
export const diagnostics = (): { p: string; line: number; sev: string; msg: string }[] => services.diagnostics!.diagnostics();

/* ───── símbolos do ficheiro / selecção do editor (tipados em `core.ts`) ───── */
export const symbols = (p: string): Array<{ k: string; n: string; line: number }> => services.explorer!.symbols(p);
export const selText = (): string => services.editor!.selText();
/** A linha (1-based) onde começa a selecção do editor (1 sem editor). */
export const selLine = (): number => {
  const ta = document.getElementById("ed-ta") as HTMLTextAreaElement | null;
  return ta ? ta.value.slice(0, ta.selectionStart).split("\n").length : 1;
};

/* ───── o painel de documento (Explain · Code review) ───── */
/** Realce de uma linha (o `hlLine` do editor, de `features/syntax.ts`). */
export { hlLine } from "../../syntax";
/** Escreve um ficheiro do workspace pelo editor (o autosave do desktop leva-o ao disco). */
export const writeFile = (p: string, content: string): void => services.workspace!.writeFile(p, content);
/** Há um modelo pronto: no desktop, o amostrador real e algum provider ligado; no browser, o Claude ao vivo. */
export const aiReady = (): boolean => {
  if (!agentStore.sampler) return false;
  const P = agentStore.providers;
  return dxr() ? ["claude", "codex", "gemini", "ollama"].some((k) => !!P[k]?.on) : !!P.claude?.on;
};
/** Pede texto ao modelo, sem ferramentas (no desktop: o streaming real `assistant_chat_stream`). */
export const aiStream = async (prompt: string, o: { signal: AbortSignal; onText: (text: string) => void }): Promise<string> => {
  const sample = agentStore.sampler!;
  const r = await sample(prompt, { signal: o.signal, onText: ({ text }) => o.onText(text) });
  return (r && r.text) || "";
};
/** Grava o editor no disco (autosave do desktop) e espera pela fila de escrita. */
export const saveAll = async (): Promise<void> => {
  const d = dxr();
  d?.flush?.();
  await d?.idle?.();
};
/** O comando de testes detectado no projecto aberto (null se nenhum). */
export const projectTestCmd = (): string | null => dxr()?.projectCmd?.("test")?.cmd ?? null;

/* ───── serviços de um docker-compose (dono = `features/stack.ts`; tipado em `core.ts`) ───── */
export interface Svc { name: string; deps: string[]; image?: string; build?: string; port?: string; route?: string; hc?: boolean }
export const composeServices = (): Svc[] | null => composeServicesImpl() as Svc[] | null;

/* ───── a pasta aberta (desktop) e o prefixo das chaves do FS (ADR-0006, R2e2) ───── */
/** A pasta aberta no desktop (null sem pasta e no browser). */
export const desktopRoot = (): string | null => dxr()?.root || null;
/** O prefixo das chaves do `FS` (`ROOT`): `ROOT + caminho relativo` = chave. */
export const fsRoot = (): string => workspaceStore.root;

