/* ═════════ feature `panel`: legacy bridge (ADR-0002) ═════════
   O ÚNICO ficheiro da subárvore `features/panel/` autorizado a ler ou escrever
   `window.*` (A8 do arch-check). Lê o workspace aberto pelo `bridge.ts` (DXR: raiz,
   nome, SO, HOME, envFor), o `FS` em memória, o estado do compose (STACK) e do PairCode;
   chama as acções do monólito (openPath, setPanelTab, togglePanel, focusAgent, dxRun…);
   e PUBLICA o que o resto da IDE resolve por global:
     • `DXR.term` — tarefas num PTY real (o `runInTerm` do bridge delega aqui);
     • `termOwnsKey` — os atalhos globais de app.ts/v6.ts deixam as teclas à shell;
     • `diagnostics`/`drawProblems` — com uma pasta real aberta, o Problems verdadeiro.
   Acessores lêem `window` NO ACTO (o bridge.ts abre a pasta de forma assíncrona). */

import { codevAsk } from "../../../app/codev-ask";
import { esc, svg, toast } from "../../../core";
import type { Problem } from "../domain/types";
import type { RunCard } from "../domain/run-card";
import { services } from "../../../app/services";
import { setProblemsOverride } from "../../diagnostics";
import { setDrawStackOverride, stackCount, stackState, dxRun, dxStop } from "../../stack";
import { agSend } from "../../codev";
import { setPanelTab as shellSetPanelTab, togglePanel as shellTogglePanel, togglePanelMax } from "../../shell";
import { maximizePanel, onPanelMax, panelMaximized } from "../../panel-size";
import { CMD } from "../../../app/commands";
import { workspaceStore } from "../../../app/store/workspace";
import { pairState } from "../../../app/pair-state";
import { dxr } from "../../../app/dxr";

export { esc, svg, toast, togglePanelMax, onPanelMax, panelMaximized };
export const addCommand = (label: string, run: () => void): void => { CMD.push([label, "", run]); };


/** O contrato que o `bridge.ts` consome em `DXR.term`. */
export interface TermApi {
  runTask(line: string, o?: { env?: Record<string, string>; cwd?: string; label?: string; vault?: { addr: string; namespace?: string | null; lease?: string | null }; onData?: (data: string) => void }): Promise<number>;
  log(channel: string, text: string, err?: boolean): void;
  /** Pára a tarefa a correr com este rótulo (o RUN, R2): Ctrl+C, como quem carrega nas teclas, e, se não sair
   *  em `graceMs`, mata-a. `false` quando não há nenhuma a correr. */
  stopTask(label: string, graceMs?: number): Promise<boolean>;
  /** Mostra o terminal da tarefa com este rótulo (`false` se já não existe). */
  focusTask(label: string): boolean;
  /** Abre um terminal novo nesta pasta e mostra-o (o «Open in Terminal» do explorador). */
  open(cwd: string): void;
  /** Inspecção para o selftest do bridge (estado real, sem DOM). */
  inspect(): TermInspect;
}

export interface TermInspect {
  terminals: { id: string; kind: string; label: string | null; shell: string; process: string | null; cwd: string | null; exited: number | null }[];
  failures: { command: string; exitCode: number; output: string }[];
  problems: number;
  scanning: boolean;
  scanned: boolean;
  create(cwd?: string): string;
  write(id: string, data: string): void;
  kill(id: string): void;
  text(id: string): string;
}

export const root = (): string | null => dxr()?.root ?? null;
export const rootName = (): string | null => dxr()?.name ?? null;
export const os = (): string => dxr()?.info?.os ?? "linux";
export const home = (): string | null => dxr()?.info?.home ?? null;
export const extraEnv = (): Record<string, string> => {
  try {
    return dxr()?.envFor?.() ?? {};
  } catch {
    return {};
  }
};

const fsKey = (rel: string): string => String(workspaceStore.root ?? "") + rel;
export const hasFile = (rel: string): boolean => !!workspaceStore.files && !!workspaceStore.files[fsKey(rel)];
export const openFile = (rel: string, line?: number): void => {
  maximizePanel(false); // quem segue uma ligação quer ver o ficheiro, mesmo que já fosse o separador activo
  try {
    services.tabs!.openPath(fsKey(rel), line);
  } catch {
    toast(`Cannot open ${rel}`);
  }
};

export const setPanelTab = (pt: string, nofocus = true): void => shellSetPanelTab(pt, nofocus);
export const togglePanel = (): void => shellTogglePanel();
export const panelHidden = (): boolean =>
  getComputedStyle(document.body).getPropertyValue("--panel-h").trim() === "0px" ||
  getComputedStyle(document.documentElement).getPropertyValue("--panel-h").trim() === "0px";

/** Envia `text` ao Co-Dev como se o humano o tivesse escrito e carregado Enter: passa
 *  pelo compositor (`agSend` → submit), que respeita a fila quando já há uma execução. */
export function askCodev(text: string): void {
  // codev.ask (A2.4): the one entry point; the old path stays for builds without it
  if (codevAsk.available()) {
    void codevAsk.ask({ intent: "fix", text, context: [], send: true });
    return;
  }
  try {
    services.codev!.focusAgent(true);
  } catch {
    /* sem Co-Dev */
  }
  const ta = document.getElementById("ag-input") as HTMLTextAreaElement | null;
  if (ta) {
    ta.value = text;
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    agSend();
  } else if (services.codev) services.codev.handlePrompt(text);
  else toast("Co-Dev is not available");
}

/* ───── compose (o estado STACK é do resíduo features/stack.ts, decorado pelo bridge) ───── */
export interface StackRow {
  name: string;
  src: string;
  url: string;
  state: string;
}
export const stack = (): StackRow[] | null => (stackState() as StackRow[] | null) ?? null;
export const composeFile = (): string | null =>
  ["docker-compose.yml", "docker-compose.yaml", "compose.yaml", "compose.yml"].find((f) => hasFile(f)) ?? null;
export const readStack = async (): Promise<void> => {
  await dxr()?.readStack?.();
};
export const composeUp = (): void => void dxRun();
export const composeDown = (): void => void dxStop();

/** Regista uma falha do painel onde o selftest do bridge a vê (DXR.errors). */
export const reportError = (where: string, e: unknown): void => {
  const msg = `panel ${where}: ${e instanceof Error ? `${e.message}\n${e.stack ?? ""}` : String(e)}`;
  const errs = dxr()?.errors;
  if (errs) errs.push(msg);
  console.error(msg);
};

/* ───── o RUN (features/runner, que avalia depois; lido no acto) ───── */
export const runCard = (): RunCard | null => services.runner?.summary() ?? null;
/** Abre o endereço num separador de pré-visualização (features/preview); sem ela, false. */
export const previewOpen = (url: string): boolean => services.preview?.open(url) ?? false;
export const runShowLog = (service: string | null, level: "error" | "warn" | null): void => services.runner?.showLog({ service, level });
export const runStart = (): void => { void services.runner?.run(); };
export const runStop = (): void => { void services.runner?.stop(); };

export const pairLive = (): boolean => pairState.view() !== null;

/* ───── publicação ───── */

export interface Published {
  term: TermApi;
  ownsKey: (e: KeyboardEvent) => boolean;
  problems: () => Problem[];
  drawProblems: () => void;
  /** O Services real é dono do #pc-services (o drawStack do resíduo escrevia lá a demo). */
  drawServices: () => void;
  /** Mostra o canal «Language servers» do Output (a lista de servidores de linguagem, LSP P6). */
  showLspLog: () => void;
  /** Os terminais abertos, o activo primeiro (a menção «@terminal» do Co-Dev). */
  terminals: () => Array<{ label: string; text(): string; selection(): string }>;
  /** O Services volta a desenhar-se se estiver à vista (o cartão do RUN mudou, R4). */
  redrawServices: () => void;
}

/** Instala as fachadas reais. As versões do monólito continuam a servir quando não há
 *  pasta real aberta (workspace de exemplo / browser). */
export function expose(p: Published): void {
  const R = dxr();
  if (R) R.term = p.term;
  /* desde a U7p6 do ADR-0004 nada disto vai ao window: o atalho do terminal pelo registo, os problemas e o desenho dos
     serviços pelos ganchos dos donos (features/diagnostics.ts e features/stack.ts) */
  services.panel = { termOwnsKey: p.ownsKey, showLspLog: p.showLspLog, redrawServices: p.redrawServices, terminals: p.terminals };
  setProblemsOverride({
    diagnostics: (base) => (root() ? p.problems().map((x) => ({ p: fsKey(x.file), line: x.line, sev: x.severity === "error" ? "e" : "w", msg: x.message })) : base()),
    drawProblems: (base) => { if (!root()) base(); else p.drawProblems(); },
  });
  setDrawStackOverride(function () {
    const rows = stack();
    const st = document.getElementById("st-stack");
    if (st) {
      st.textContent = rows ? stackCount(rows.length) : "";
      st.style.display = rows ? "" : "none";
    }
    p.drawServices();
  });
}
