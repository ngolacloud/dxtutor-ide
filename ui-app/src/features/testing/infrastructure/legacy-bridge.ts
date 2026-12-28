/* ═════════ feature `testing` — legacy bridge (ADR-0006, R2a) ═════════
   O ÚNICO ficheiro da feature `testing` que toca em `window`. Lê a pasta aberta e o comando
   de testes detectado (`window.DXR`, a parte desktop — `platform/desktop/`), e resolve no
   acto as funções do monólito que a feature chama (abrir ficheiro, correr no terminal,
   pane activo). Tudo é lido NO ACTO (a feature avalia antes de `app.ts` publicar). */

import { editorStore } from "../../../app/store/editor";
import { services } from "../../../app/services";
import { workspaceStore } from "../../../app/store/workspace";
import { layoutStore } from "../../../app/store/layout";

interface Dxr {
  info?: { os?: string };
  root?: string | null; projectCmd?: (kind: "test" | "lint") => { cmd: string; trusted?: boolean } | null; flush?: () => void; idle?: () => Promise<unknown>;
  streamCmd?: (line: string, o: { line: (l: string, err?: boolean) => void; onId?: (id: string) => void }) => Promise<number>;
  killCmd?: (id: string) => Promise<boolean>;
}
/** Os globais do monólito/desktop que a feature lê, tipados (sem `any`). */
interface Globals {
  DXR?: Dxr;
  setPanelTab?: (pt: string, nofocus?: boolean) => void;
}
const G = window as unknown as Globals;
const dxr = (): Dxr | undefined => G.DXR;

/** A pasta aberta no desktop (null sem pasta e no browser). */
export const root = (): string | null => dxr()?.root ?? null;
export const os = (): string => dxr()?.info?.os ?? "linux";
/** O comando de testes detectado no projecto aberto (null se nenhum). */
export const projectTestCmd = (): string | null => dxr()?.projectCmd?.("test")?.cmd ?? null;

/** `cmd` é o comando da convenção do ecossistema (`trusted`), e não um que o projecto escreveu? */
export const isDetected = (cmd: string): boolean => { const c = dxr()?.projectCmd?.("test"); return !!c?.trusted && c.cmd === cmd; };

/** Grava o editor no disco (autosave do desktop) e espera pela fila de escrita. */
export const save = async (): Promise<void> => { const d = dxr(); d?.flush?.(); await d?.idle?.(); };

/** Abre o ficheiro `rel` (relativo à pasta) na linha `line`: o FS do monólito usa
 *  chaves `ROOT + caminho relativo`. */
export const openFile = (rel: string, line: number): void => services.tabs!.openPath(workspaceStore.root + rel, line);
/** Corre um comando num terminal de tarefa (no desktop, um PTY real). */
export const runTask = (cmd: string): void => { services.terminal!.runTask(cmd); };
/** O ficheiro activo no editor, relativo à pasta (A6, «Write a missing test»); null sem ficheiro do projecto. */
export const currentFile = (): { path: string; text: string } | null => {
  const t = editorStore.tabs.find((x) => x.id === editorStore.currentTabId);
  const p = t ? (typeof t.path === "string" ? t.path : t.id) : "";
  const f = p ? workspaceStore.files[p] : undefined;
  return f && workspaceStore.root && p.startsWith(workspaceStore.root) ? { path: p.slice(workspaceStore.root.length), text: f.content } : null;
};
/** O pane lateral activo (para só redesenhar quando o Testing está à vista). */
export const activePane = (): string => layoutStore.pane;

/* ───── o runner ao vivo do painel «Tests» ───── */
/** Corre uma linha na pasta aberta com a saída linha a linha (desktop); sem o serviço, rejeita. */
export const streamCmd = (line: string, o: { line: (l: string) => void; onId: (id: string) => void }): Promise<number> => {
  const d = dxr();
  if (!d?.streamCmd) return Promise.reject(new Error("streaming is only available in the desktop app"));
  return d.streamCmd(line, { line: (l) => o.line(l), onId: o.onId });
};
export const killCmd = (id: string): Promise<boolean> => dxr()?.killCmd?.(id) ?? Promise.resolve(false);
/** Mostra um separador do painel inferior (abre o painel se estiver fechado). */
export const setPanelTab = (pt: string): void => { services.shell?.setPanelTab(pt, true); };
/** Os ficheiros do workspace (chave do FS → texto), para encontrar onde um teste está definido. */
export const workspaceFiles = (): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(workspaceStore.files ?? {})) if (v && workspaceStore.root && k.startsWith(workspaceStore.root)) out[k] = v.content;
  return out;
};
/** A chave do FS de um caminho que a saída dos testes cita (relativo à pasta, ou absoluto dentro dela). */
export const keyOf = (file: string): string | null => {
  const root = dxr()?.root ?? "", pre = workspaceStore.root ?? "";
  const rel = root && file.startsWith(root + "/") ? file.slice(root.length + 1) : file.replace(/^\.\//, "");
  if (workspaceStore.files?.[pre + rel]) return pre + rel;
  return Object.keys(workspaceStore.files ?? {}).find((k) => k.startsWith(pre) && k.endsWith("/" + rel)) ?? null;
};
/** Abre uma chave do FS numa linha. */
export const openKey = (key: string, line: number): void => services.tabs!.openPath(key, line);

/** Acrescenta um comando à paleta (se ainda não existe). */
export { addCommand as addPaletteCommand } from "../../../app/store/commands";
