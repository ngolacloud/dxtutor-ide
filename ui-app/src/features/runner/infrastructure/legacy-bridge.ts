/* ═════════ feature `runner` — legacy bridge ═════════
   O ÚNICO ficheiro da feature que toca em `window` (A8): a app desktop (`DXR`: a pasta, gravar, os terminais de
   tarefa do painel), o `LS` e o `CMD` da paleta (a paleta em si vem por import — U7p19). Lido NO ACTO (o desktop e
   o painel avaliam depois). */

import { services } from "../../../app/services";
import { palette } from "../../palette";
import type { MemoryPort, PickerPort, ProcPort, TerminalPort, WorkspacePort } from "../application/ports";
import { linkCandidates } from "../../panel/domain/links";
import { setPanelTab as shellSetPanelTab } from "../../shell";

interface Term {
  runTask: (line: string, o?: { env?: Record<string, string>; cwd?: string; label?: string; onData?: (data: string) => void }) => Promise<number>;
  log: (channel: string, text: string, err?: boolean) => void;
  stopTask?: (label: string) => Promise<boolean>;
  focusTask?: (label: string) => boolean;
}
interface Globals {
  DXR?: {
    root?: string; flush?: () => void; idle?: () => Promise<unknown>; term?: Term; info?: { home?: string };
    streamCmd?: (line: string, o: { line: (l: string, err?: boolean) => void; onId?: (id: string) => void }) => Promise<number>;
    killCmd?: (id: string) => Promise<boolean>;
  };
  FS?: Record<string, unknown>;
  ROOT?: string;
  LS?: { get: <T>(k: string, d: T) => T; set: (k: string, v: unknown) => void };
  CMD?: [string, string, () => unknown][];
}
const G = window as unknown as Globals;

export const desktopApp = (): boolean => !!G.DXR;
export const RUN_CHANNEL = "RUN";

export const workspacePort: WorkspacePort = {
  root: () => G.DXR?.root || null,
  async flush() { G.DXR?.flush?.(); await G.DXR?.idle?.(); },
};

export const terminalPort = (): TerminalPort => {
  const term = (): Term | undefined => G.DXR?.term;
  return {
    runTask: async (line, o) => { const t = term(); if (!t) throw new Error("no terminal"); return t.runTask(line, o); },
    stopTask: async (label) => (await term()?.stopTask?.(label)) ?? false,
    focusTask: (label) => term()?.focusTask?.(label) ?? false,
    log: (text, err) => term()?.log(RUN_CHANNEL, text, err),
  };
};

/** A paleta como lista: resolve com o id escolhido, ou null se fechar sem escolha. */
export const palettePicker: PickerPort = {
  choose: (title, items) => new Promise((res) => {
    let settled = false;
    const done = (v: string | null): void => { if (!settled) { settled = true; res(v); } };
    /* U7p19: a paleta vem por import; o que pode faltar é o overlay da moldura (uma página sem `#pal`) */
    if (!document.getElementById("pal")) { done(null); return; }
    palette("", { ph: title, items: items.map((i) => ({ l: i.label, d: i.detail, run: () => done(i.id) })) });
    const watch = setInterval(() => {
      if (settled) { clearInterval(watch); return; }
      const pal = document.getElementById("pal");
      if (!pal || !pal.classList.contains("show")) { clearInterval(watch); done(null); }
    }, 300);
  }),
};

const key = (k: string, root: string): string => `${k}:${root}`;
export const memoryPort: MemoryPort = {
  choice: (root) => G.LS?.get<string | null>(key("run-choice", root), null) ?? null,
  setChoice: (root, id) => G.LS?.set(key("run-choice", root), id),
  trusted: (root) => { const v = G.LS?.get<unknown>(key("run-trust", root), []); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; },
  setTrusted: (root, fps) => G.LS?.set(key("run-trust", root), fps),
  dev: (root) => G.LS?.get<boolean>(key("run-dev", root), false) === true,
  setDev: (root, on) => G.LS?.set(key("run-dev", root), on),
};

/** Processos sem terminal, linha a linha (`DXR.streamCmd` → `run_shell`/`proc-line`). */
export const procPort: ProcPort = {
  stream: async (line, o) => { const f = G.DXR?.streamCmd; if (!f) throw new Error("no desktop"); return f(line, o); },
  kill: async (id) => (await G.DXR?.killCmd?.(id)) ?? false,
};

export const setPanelTab = (pt: string): void => shellSetPanelTab(pt, true);

/** Abre um `ficheiro:linha` do registo: relativo à pasta do comando, depois à raiz; só ficheiros do workspace. */
export function openLogLink(path: string, line: number | undefined, cwd: string | null): boolean {
  const root = G.DXR?.root, pre = G.ROOT ?? "", fs = G.FS ?? {};
  if (!root) return false;
  const rel = linkCandidates(path, cwd, root, G.DXR?.info?.home ?? null).find((r) => (pre + r) in fs);
  if (!rel) return false;
  services.tabs?.openPath(pre + rel, line);
  return true;
}

/** Acrescenta (ou substitui a acção de) uma entrada da paleta de comandos. */
export function paletteCommand(label: string, keys: string, run: () => void): void {
  const cmd = G.CMD;
  if (!cmd) return;
  const i = cmd.findIndex((c) => c[0] === label);
  if (i >= 0) cmd[i] = [label, keys, run];
  else cmd.push([label, keys, run]);
}
