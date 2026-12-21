/* ═════════ feature `ops` — legacy bridge (A9) ═════════
   O ÚNICO ficheiro da feature `ops` que toca em `window`: a pasta aberta (DXR), para onde o pane Infra
   aponta o kubectl (ENVS: kubeconfig, contexto, namespace, ligado ou não), correr um comando num
   terminal de tarefa e os avisos. Tudo lido NO ACTO. A paleta vem do registo (U7p19). */

import { toast } from "../../../core";
import { services } from "../../../app/services"; /* U7p19: a paleta no acto pelo registo (o Ops avalia antes dela) */
import type { KubeTarget } from "../domain/types";
import type { PalCfg } from "../../palette";

interface Globals {
  DXR?: { root?: string | null };
  ENVS?: { kube?: string; ctx?: string; ns?: string; k8sOn?: boolean };
  runTask: (cmd: string) => unknown;
  openPath: (p: string, line?: number) => void;
  ROOT?: string;
  FS?: Record<string, { content: string; orig?: string }>;
  openTab: (t: { id: string; title: string; kind: string }) => void;
}
const G = window as unknown as Globals;

export const root = (): string | null => G.DXR?.root ?? null;
/** O kubeconfig/contexto/namespace do pane Infra, quando o cluster está ligado lá. */
export const kubeTarget = (): KubeTarget | null => {
  const e = G.ENVS;
  return e && e.k8sOn && e.ctx ? { kubeconfig: (e.kube || "").trim(), context: e.ctx, namespace: (e.ns || "default").trim() || "default" } : null;
};
/** Corre num terminal de tarefa; resolve com o código de saída quando o terminal o dá (PTY real). */
export const runInTerminal = (cmd: string): Promise<number> | void => {
  const r = G.runTask(cmd);
  return r && typeof (r as Promise<unknown>).then === "function" ? (r as Promise<unknown>).then((c) => (typeof c === "number" ? c : -1)) : undefined;
};
/** r23 F5a: um ficheiro que o backend acabou de escrever na pasta (as evidências) entra no editor tal como está no
 *  disco (sem alterações por gravar) e abre-se. */
export const showFile = (rel: string, content: string): void => {
  const key = (G.ROOT ?? "") + rel;
  if (G.FS) G.FS[key] = { content, orig: content };
  G.openPath(key, 1);
};
/** Abre um ficheiro do projecto (relativo à pasta aberta) numa linha. */
export const openFile = (rel: string, line: number): void => G.openPath((G.ROOT ?? "") + rel, line);
export const textPrompt = (ph: string, initial = ""): Promise<string | null> =>
  new Promise((res) => {
    let done = false;
    services.palette!.open(initial, { ph, verb: "OK", text: (q) => { done = true; res(q); } } as PalCfg);
    const watch = setInterval(() => { const pal = document.getElementById("pal"); if (done) { clearInterval(watch); return; } if (!pal || !pal.classList.contains("show")) { clearInterval(watch); res(null); } }, 300);
  });
export const notify = (m: string): void => toast(m);
export const openTab = (kind: string, title: string): void => G.openTab({ id: kind, title, kind });
