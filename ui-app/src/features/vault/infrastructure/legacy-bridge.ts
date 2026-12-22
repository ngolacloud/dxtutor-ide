/* ═════════ feature `vault` — a ponte legada (r23 F4c) ═════════
   O ÚNICO ficheiro da subárvore que toca em `window` (A8): a pasta aberta (DXR), um terminal de tarefa
   (com o Vault que o backend põe no ambiente), os separadores e o LS onde
   fica para onde o IDE aponta (endereço, namespace, mounts — nunca o token). Tudo lido NO ACTO. */
import { services } from "../../../app/services";
import { toast } from "../../../core";
import { palette } from "../../palette";
import type { VaultTarget } from "../domain/types";

interface Globals {
  DXR?: { root?: string | null };
}
const G = window as unknown as Globals;
const LS_KEY = "dx-vault-target";

export const root = (): string | null => G.DXR?.root ?? null;
/* NOTA (pré-existente, preservado; ADR-0011 U7p23): o `runTask` só leva o comando — o endereço, a sessão e a lease do Vault
   nunca chegaram ao terminal, apesar do que o tipo da fachada dizia. Quem os aceita é o `DXR.term.runTask`. */
export const runInTerminal = (cmd: string, _vault: { addr: string; namespace: string | null; lease?: string | null }, _label: string): Promise<number> | void => {
  const r = services.terminal!.runTask(cmd);
  return r && typeof (r as Promise<unknown>).then === "function" ? (r as Promise<unknown>).then((c) => (typeof c === "number" ? c : -1)) : undefined;
};
export const textPrompt = (ph: string, initial = ""): Promise<string | null> =>
  new Promise((res) => {
    let done = false;
    palette(initial, { ph, verb: "OK", text: (q) => { done = true; res(q); } });
    const watch = setInterval(() => { const pal = document.getElementById("pal"); if (done) { clearInterval(watch); return; } if (!pal || !pal.classList.contains("show")) { clearInterval(watch); res(null); } }, 300);
  });
export const notify = (m: string): void => toast(m);
export const openTab = (kind: string, title: string): void => services.tabs!.openTab({ id: kind, title, kind });
export const loadTarget = (): Partial<VaultTarget> | null => {
  try { const v = window.localStorage.getItem(LS_KEY); return v ? (JSON.parse(v) as Partial<VaultTarget>) : null; } catch { return null; }
};
export const saveTarget = (t: VaultTarget): void => {
  try { window.localStorage.setItem(LS_KEY, JSON.stringify(t)); } catch { /* sem LS: fica só nesta sessão */ }
};
