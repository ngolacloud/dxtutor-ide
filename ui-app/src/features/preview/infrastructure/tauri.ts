/* ═════════ feature `preview` — adaptadores Tauri ═════════
   As portas em escuta (`ports_list`, o mesmo do Services) e o browser do sistema (pelo `exec`, como o painel). Sem
   `window` (o cliente tipado é que o toca, fora da subárvore). */

import { invoke, isDesktop, type Invoker } from "../../../platform/tauri/core";
import { parsePreviewUrl, type SeenPort } from "../domain/url";
import type { ExternalPort, PortsPort } from "../application/ports";

export const desktop = (): boolean => isDesktop();

export const tauriPorts = (inv: Invoker = invoke): PortsPort => ({
  list: (root) => inv<SeenPort[]>("ports_list", { root }),
});

/** Abre no browser do sistema só um endereço que a pré-visualização aceita (localhost/127.0.0.1). No Windows sem o
 *  `cmd`: um `&` da query seria lido pela shell. */
export const tauriExternal = (os: () => string, inv: Invoker = invoke): ExternalPort => ({
  open: (url) => {
    const r = parsePreviewUrl(url);
    if (!r.ok) return;
    const o = os();
    const [program, args]: [string, string[]] =
      o === "windows" ? ["rundll32", ["url.dll,FileProtocolHandler", r.value.url]] : o === "macos" ? ["open", [r.value.url]] : ["xdg-open", [r.value.url]];
    void inv<unknown>("exec", { program, args, cwd: null, env: null, stdin: null, timeoutMs: 15000 }).catch(() => undefined);
  },
});
