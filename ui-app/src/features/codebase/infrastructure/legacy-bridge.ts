/* ═════════ feature `codebase` — legacy bridge (A10) ═════════
   O ÚNICO ficheiro da feature que toca em `window`: a pasta aberta (DXR), correr num terminal de tarefa,
   abrir um ficheiro do projecto, ir ao pane Testing, abrir um separador, confirmar e avisar. No acto. */
import { toast } from "../../../core";
import { askConfirm } from "../../../app/ask";
import { services } from "../../../app/services";
import { workspaceStore } from "../../../app/store/workspace";

interface Globals {
  DXR?: { root?: string | null };
}
const G = window as unknown as Globals;

export const root = (): string | null => G.DXR?.root ?? null;
export const runInTerminal = (cmd: string): void => { services.terminal!.runTask(cmd); };
export const openRel = (rel: string): void => services.tabs!.openPath(workspaceStore.root + rel);
export const showTests = (): void => { services.shell!.goPane("test"); };
export const openTab = (kind: string, title: string): void => services.tabs!.openTab({ id: kind, title, kind });
export const confirmBox = askConfirm;
export const notify = (m: string): void => toast(m);
