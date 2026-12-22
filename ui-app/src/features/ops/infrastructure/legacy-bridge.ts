/* ═════════ feature `ops` — legacy bridge (A9) ═════════
   O ÚNICO ficheiro da feature `ops` que toca em `window`: a pasta aberta (DXR), para onde o pane Infra
   aponta o kubectl (ENVS: kubeconfig, contexto, namespace, ligado ou não), correr um comando num
   terminal de tarefa e os avisos. Tudo lido NO ACTO. A paleta vem do registo (U7p19). */

import { toast } from "../../../core";
import { services } from "../../../app/services"; /* U7p19: a paleta no acto pelo registo (o Ops avalia antes dela) */
import type { KubeTarget } from "../domain/types";
import type { PalCfg } from "../../palette";
import { ENVS } from "../../infra";
import { workspaceStore } from "../../../app/store/workspace";

interface Globals {
  DXR?: { root?: string | null };
}
const G = window as unknown as Globals;

export const root = (): string | null => G.DXR?.root ?? null;
/** O kubeconfig/contexto/namespace do pane Infra, quando o cluster está ligado lá. */
export const kubeTarget = (): KubeTarget | null => {
  const e = ENVS;
  return e.k8sOn && e.ctx ? { kubeconfig: (e.kube || "").trim(), context: e.ctx, namespace: (e.ns || "default").trim() || "default" } : null;
};
/** Corre num terminal de tarefa; resolve com o código de saída quando o terminal o dá (PTY real). */
export const runInTerminal = (cmd: string): Promise<number> | void => {
  const r = services.terminal!.runTask(cmd);
  return r && typeof (r as Promise<unknown>).then === "function" ? (r as Promise<unknown>).then((c) => (typeof c === "number" ? c : -1)) : undefined;
};
/** r23 F5a: um ficheiro que o backend acabou de escrever na pasta (as evidências) entra no editor tal como está no
 *  disco (sem alterações por gravar) e abre-se. */
export const showFile = (rel: string, content: string): void => {
  const key = (workspaceStore.root ?? "") + rel;
  if (workspaceStore.files) workspaceStore.files[key] = { content, orig: content };
  services.tabs!.openPath(key, 1);
};
/** Abre um ficheiro do projecto (relativo à pasta aberta) numa linha. */
export const openFile = (rel: string, line: number): void => services.tabs!.openPath((workspaceStore.root ?? "") + rel, line);
export const textPrompt = (ph: string, initial = ""): Promise<string | null> =>
  new Promise((res) => {
    let done = false;
    services.palette!.open(initial, { ph, verb: "OK", text: (q) => { done = true; res(q); } } as PalCfg);
    const watch = setInterval(() => { const pal = document.getElementById("pal"); if (done) { clearInterval(watch); return; } if (!pal || !pal.classList.contains("show")) { clearInterval(watch); res(null); } }, 300);
  });
export const notify = (m: string): void => toast(m);
export const openTab = (kind: string, title: string): void => services.tabs!.openTab({ id: kind, title, kind });
