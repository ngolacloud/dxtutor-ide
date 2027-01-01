/* ═════════ dxtutor IDE — Co-Dev: legacy bridge (ADR-0002, Phase 1) ═════════
   The ONLY file in the Co-Dev feature allowed to read or write `window.*`.
   `features/codev.ts` imports everything it needs from here instead of using
   free global identifiers, so it can be type-checked strictly like core.ts.

   Every accessor below reads `window` at CALL time, never at import time:
   features evaluate before `app.ts` publishes its globals (`Object.assign
   (window, {...})` runs at the end of `app.ts`'s own top-level code, after
   every imported feature module — including this one — has finished
   evaluating). Capturing a value eagerly here (`const x = window.x`) would
   freeze on `undefined`. Functions and getters are safe because they are
   only invoked after boot completes.

   From `window` it reads only the `DXR`, typed by `app/dxr.ts`: no `any` in this file (ADR-0011, C4). */

import { S, prov, provState, show, toast, log, writeFile, rerender, hhmm } from "../../../core";
import type { Prov } from "../../../core";
import { NO_TUNING, parseTuning, type Tuning } from "../domain/tuning";
import { askConfirm, askText } from "../../../app/ask";
import { agentStore, editorStore, layoutStore } from "../../../app/store";

export type { Prov };
export { prov, provState, show, toast, log, writeFile, rerender, hhmm };

import type { RealRun } from "../application/ports";
import type { VerifyCommand, VerifyKind } from "../domain/project-commands";
/* donos que avaliam depois desta ponte: lidos pelo registo, no acto (ADR-0004, U7h) */
import { services } from "../../../app/services";
import { bus } from "../../../app/bus";
import { diffStat } from "../../diff/domain/diff";
import { THEMES, setTheme as setThemeImpl } from "../../theme";
import { note as noteImpl } from "../../notifications";
import type { PalCfg } from "../../palette";
import { gitStore } from "../../../app/store/git";
import { RP } from "../../../app/store/registry";
import { designStore } from "../../../app/store/design";
import { CMD } from "../../../app/store/commands";
import { save as saveConfig } from "../../../app/store/config";
import { workspaceStore } from "../../../app/store/workspace";
import { dxr } from "../../../app/dxr";


/* ───── mutable primitives owned elsewhere (get/set facade, mirrors core's `S`) ───── */
export const monolith = {
  get mode(): string { return S.MODE; },
  set mode(v: string) { S.MODE = v; },
  get threshold(): number { return S.THRESH; },
  set threshold(v: number) { S.THRESH = v; },
  get currentTabId(): string | null { return editorStore.currentTabId; },
  get pane(): string { return layoutStore.pane; },
  get activeProvider(): string { return agentStore.provider; },
  set activeProvider(v: string) { agentStore.provider = v; },
  get contextEnabled(): boolean { return agentStore.contextEnabled; },
  set contextEnabled(v: boolean) { agentStore.contextEnabled = v; },
  get theme(): string { return layoutStore.theme; },
  get activeAgent(): string { return agentStore.persona; },
  set author(v: string) { gitStore.author = v; },
};

/** Claude-ao-vivo sampler; `null` when no live backend is wired for this view. */
export interface SampleMsg { role: string; content?: unknown }
export interface SampleOpts { tools?: unknown[]; signal?: AbortSignal | null; onText?: (x: { text: string }) => void; cache?: boolean }
export interface SampleResult { text?: string; [k: string]: unknown }
export const sample = (): ((input: string | SampleMsg[], o?: SampleOpts) => Promise<SampleResult>) | null => agentStore.sampler;

/* ───── read-only containers owned by other modules (fresh getter, never aliased at import time) ───── */
export const providers = (): Record<string, Prov> => prov();
export const chat = (): { role: string; content: string }[] => agentStore.chat;
export const agents = (): Record<string, { n: string; d: string; col: string; paths: string[] }> => services.team!.AGENTS;
export const backlog = (): { issues: Array<{ stage: string }> } => services.board!.BL;
export const stages = (): Array<[string, string]> => services.board!.STAGES;
export const studioDesign = (): { nodes: Array<{ st: string }> } => designStore.current;
export const themes = (): Record<string, Record<string, string>> => THEMES;
export const modes = (): Record<string, { l: string; d: string }> => services.codev!.MODES;
export const commands = (): Array<[string, string, () => unknown]> => CMD;
export const usage = (): Record<string, { calls: number; tok: number }> => agentStore.usage;
export const panes = (): Record<string, () => void> => RP;
export const files = (): Record<string, { content: string; orig: string | null }> => workspaceStore.files;
export const danger = (): RegExp => services.codev!.DANGER;
export const safe = (): RegExp => services.codev!.SAFE;
export const stopSignal = (): unknown => services.codev!.STOP;

export const root = (): string => workspaceStore.root;
/** Caminho absoluto da pasta real aberta no desktop (`null` no protótipo). */
export const diskRoot = (): string | null => dxr()?.root ?? null;
/** ADR-0017: abre uma pasta como workspace (`DXR.open`); `false` sem desktop ou quando não abriu. */
export const openFolder = async (path: string): Promise<boolean> =>
  !!(await dxr()?.open?.(path));
/** ADR-0017: a pasta dos projectos que a pessoa escolheu (`null` = a por omissão do Rust). */
export const projectsHome = (): string | null => {
  try {
    const h = localStorage.getItem("dx.codevProjectsHome");
    return h && h.trim() ? h.trim() : null;
  } catch {
    return null;
  }
};
/** ADR-0017 D3: o diálogo nativo de escolher pasta e abri-la (`DXR.open` sem caminho); `false` cancelado ou sem desktop. */
export const pickAndOpenFolder = async (): Promise<boolean> =>
  !!(await dxr()?.open?.());
/** ADR-0017 D3: muda a pasta dos projectos (`null` volta à por omissão). A autorização é do Rust: o diálogo nativo
 *  pergunta por ela na 1.ª criação lá dentro. */
export const setProjectsHome = (path: string | null): void => {
  try {
    if (path && path.trim()) localStorage.setItem("dx.codevProjectsHome", path.trim());
    else localStorage.removeItem("dx.codevProjectsHome");
  } catch {
    /* armazenamento indisponível: fica a por omissão */
  }
};
/** Grava o que o editor tem (autosave do desktop) e espera que a escrita termine, para o
 *  backend ler o mesmo que o humano vê. No protótipo não há disco: não faz nada. */
export const flushSave = async (): Promise<void> => {
  const d = dxr();
  d?.flush?.();
  await d?.idle?.();
};
/** Relê o disco para o editor (o agente v2 escreve ficheiros directamente). */
export const reloadDisk = (): Promise<void> =>
  dxr()?.reloadDisk?.() ?? Promise.resolve();
/** Harness v2 do Co-Dev (agente Rust). O antigo fica atrás desta flag até a v2 ser
 *  validada: `localStorage["dx2.codevLegacy"] = "true"` volta ao harness antigo. */
/** O esforço escolhido no compositor (por omissão `high`); só vai ao Claude. */
export const effort = (): string => {
  try {
    return localStorage.getItem("dx2.effort") ?? "high";
  } catch {
    return "high";
  }
};
export const setEffort = (v: string): void => {
  try {
    localStorage.setItem("dx2.effort", v);
  } catch {
    /* armazenamento indisponível: vale só nesta execução do compositor */
  }
};

/** O assistente da conversa (features/team.ts): escolher e redesenhar o `#pill-agent`. */
export const pickPersona = (): void => services.team?.pickAgent();
export const refreshPersona = (): void => services.team?.agentPill();

/** A língua do ditado guardada (`dx2.dictationLang`); `null` = por escolher. */
/** RF-S02: the editor's writing pace (`slow`/`normal`/`fast`/`instant`), kept between runs. */
export const writePace = (): string | null => {
  try {
    return localStorage.getItem("dx2.writePace");
  } catch {
    return null;
  }
};
export const setWritePace = (v: string): void => {
  try {
    localStorage.setItem("dx2.writePace", v);
  } catch {
    /* armazenamento indisponível: vale só nesta execução */
  }
};
/** H7: a long-context Claude conversation (`dx2.longContext`): the new conversations compact near 800k tokens. */
export const longContext = (): boolean => {
  try {
    return localStorage.getItem("dx2.longContext") === "true";
  } catch {
    return false;
  }
};
export const setLongContext = (on: boolean): void => {
  try {
    localStorage.setItem("dx2.longContext", on ? "true" : "false");
  } catch {
    /* armazenamento indisponível: vale só nesta execução */
  }
};
/** The read-only sub-agents (explorer, tester, architect) on the provider's light model (`dx2.lightSubagents`); on by
 *  default, like the person chose nothing yet. */
export const lightSubagents = (): boolean => {
  try {
    return localStorage.getItem("dx2.lightSubagents") !== "false";
  } catch {
    return true;
  }
};
export const setLightSubagents = (on: boolean): void => {
  try {
    localStorage.setItem("dx2.lightSubagents", on ? "true" : "false");
  } catch {
    /* armazenamento indisponível: vale só nesta execução */
  }
};
/** Os parâmetros de custo e desempenho das conversas novas (`dx2.tuning`, `domain/tuning.ts`). */
export const tuning = (): Tuning => {
  try {
    return parseTuning(localStorage.getItem("dx2.tuning"));
  } catch {
    return NO_TUNING;
  }
};
export const setTuning = (t: Tuning): void => {
  try {
    localStorage.setItem("dx2.tuning", JSON.stringify(t));
  } catch {
    /* armazenamento indisponível: vale só nesta execução */
  }
};
export const dictationLang = (): string | null => {
  try {
    return localStorage.getItem("dx2.dictationLang");
  } catch {
    return null;
  }
};
export const setDictationLang = (v: string): void => {
  try {
    localStorage.setItem("dx2.dictationLang", v);
  } catch {
    /* armazenamento indisponível: vale só nesta execução */
  }
};

/** O reconhecimento de voz do motor web (Chromium/Safari; o WebKitGTK não o tem). */
export const speechRecognition = (): unknown => {
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/** H7: the person turned Anthropic's web search on for the Co-Dev (off by default); it counts for the conversations that
 *  start after the change — a running one keeps what it started with (the tool is part of the request prefix). */
export const webSearch = (): boolean => {
  try {
    return localStorage.getItem("dx2.webSearch") === "true";
  } catch {
    return false;
  }
};
export const setWebSearch = (on: boolean): void => {
  try {
    localStorage.setItem("dx2.webSearch", on ? "true" : "false");
  } catch {
    /* armazenamento indisponível: vale só nesta execução */
  }
};

export const agentV2Enabled = (): boolean => {
  try {
    return localStorage.getItem("dx2.codevLegacy") !== "true";
  } catch {
    return true;
  }
};
/** ADR-0010 A2 (decisão 3): o interruptor «experimental» das Definições — sem ele o compositor não oferece os agentes
 *  da conta da pessoa e nenhuma conversa corre neles. */
export const acpEngineOn = (): boolean => {
  try {
    return localStorage.getItem("dx2.codevAcp") === "true";
  } catch {
    return false;
  }
};
export const setAcpEngineOn = (on: boolean): void => {
  try {
    if (on) localStorage.setItem("dx2.codevAcp", "true");
    else {
      localStorage.removeItem("dx2.codevAcp");
      localStorage.removeItem("dx2.codevEngine");
      localStorage.removeItem("dx2.codevPlanEngine");
      localStorage.removeItem("dx2.codevIssueEngine");
      localStorage.removeItem("dx2.codevReviewEngine");
    }
  } catch {
    /* armazenamento indisponível: vale só nesta execução */
  }
  bus.emit("agent:account", { id: codevEngine() });
};
/** ADR-0010 A2: o agente da conta da pessoa escolhido no compositor (`""`: o agente v2 com o modelo escolhido). */
export const codevEngine = (): string => {
  try {
    return acpEngineOn() ? (localStorage.getItem("dx2.codevEngine") ?? "") : "";
  } catch {
    return "";
  }
};
/** ADR-0010 C4: o que cada agente da conta anunciou na última sessão (o modelo, o esforço, os comandos): o compositor
 *  mostra-o antes de haver uma. As escolhas da pessoa não estão aqui: ficam na configuração dos agentes. */
export const acpOffers = (): string | null => {
  try {
    return localStorage.getItem("dx2.codevAcpOffers");
  } catch {
    return null;
  }
};
export const setAcpOffers = (json: string): void => {
  try {
    localStorage.setItem("dx2.codevAcpOffers", json);
  } catch {
    /* armazenamento indisponível ou cheio: vale só nesta execução */
  }
};
export const setCodevEngine = (id: string): void => {
  try {
    if (id) localStorage.setItem("dx2.codevEngine", id);
    else localStorage.removeItem("dx2.codevEngine");
  } catch {
    /* armazenamento indisponível */
  }
  bus.emit("agent:account", { id: codevEngine() });
};
/** ADR-0010 G1: quem faz o papel do Planner (o modo Plano e o `/plano`): `""` o mesmo da conversa, `"model"` o modelo
 *  com chave, senão um agente da conta. Só vale com o interruptor ligado. */
export const planEngine = (): string => {
  try {
    return acpEngineOn() ? (localStorage.getItem("dx2.codevPlanEngine") ?? "") : "";
  } catch {
    return "";
  }
};
export const setPlanEngine = (v: string): void => {
  try {
    if (v) localStorage.setItem("dx2.codevPlanEngine", v);
    else localStorage.removeItem("dx2.codevPlanEngine");
  } catch {
    /* armazenamento indisponível */
  }
};
/** ADR-0010 G2a: o agente da conta que faz o papel Issues (`""`: o modelo com chave). Só com o interruptor ligado. */
export const issueEngine = (): string => {
  try {
    return acpEngineOn() ? (localStorage.getItem("dx2.codevIssueEngine") ?? "") : "";
  } catch {
    return "";
  }
};
export const setIssueEngine = (v: string): void => {
  try {
    if (v) localStorage.setItem("dx2.codevIssueEngine", v);
    else localStorage.removeItem("dx2.codevIssueEngine");
  } catch {
    /* armazenamento indisponível */
  }
};
/** ADR-0010 G2c: o agente da conta que faz o papel Revisor (`""`: o modelo com chave). Só com o interruptor ligado. */
export const reviewEngine = (): string => {
  try {
    return acpEngineOn() ? (localStorage.getItem("dx2.codevReviewEngine") ?? "") : "";
  } catch {
    return "";
  }
};
export const setReviewEngine = (v: string): void => {
  try {
    if (v) localStorage.setItem("dx2.codevReviewEngine", v);
    else localStorage.removeItem("dx2.codevReviewEngine");
  } catch {
    /* armazenamento indisponível */
  }
};
/** ADR-0017 D3: «Usar o agente» — desliga o Co-Dev antigo (a flag `dx2.codevLegacy`). */
export const enableAgentV2 = (): void => {
  try {
    localStorage.removeItem("dx2.codevLegacy");
  } catch {
    /* armazenamento indisponível: nada a desligar */
  }
};

/* ───── run control (mutable object owned by codev.ts's own engine today, but published
   by app.ts; mutated in place through properties, never reassigned here) ───── */
export interface RunState {
  active: boolean;
  paused: boolean;
  stop: boolean;
  pend: (() => void) | null;
  label: string;
  /** The label to show again once the decision the run waits for is taken. */
  resume?: string;
  t0: number;
  abort: AbortController | null;
  M: { files: Set<string> } | null;
}
export const run = (): RunState => agentStore.run as unknown as RunState;

/* ───── tabs ───── */
/** O Studio de arquitectura está aberto (um separador `arch`)? Uma conversa nova começa então
 *  como sessão de arquitectura (conjunto 9: só essas levam `arch_propose`). */
export const studioOpen = (): boolean => editorStore.tabs.some((t) => t.kind === "arch" || t.id === "arch");
export interface CodevTab { id: string; title?: string; kind?: string; path?: string }
export const tabOf = (id: string | null): CodevTab | undefined => services.tabs!.tabOf(id);
/* Rest-tuple forwarding below (openTab/openDiff/openPath/...): calling `fn(a)` must reach
   the monolith as exactly one argument, not `fn(a, undefined)` — some callees branch on
   `arguments.length`, and the Phase 0 characterization tests assert exact call arity. */
export const openTab = (...args: [t: Partial<CodevTab> & { id: string }, act?: boolean]): void => services.tabs!.openTab(...args);
export const closeTab = (id: string): void => services.tabs!.closeTab(id);
export const openDiff = (...args: [p: string, a?: string, b?: string, label?: string]): void => services.diff!.openDiff(...args);
export const openPath = (...args: [p: string, line?: number]): void => services.tabs!.openPath(...args);
/** A yes/no question to the human (the harness: rewind, trust). */
export const confirm = askConfirm;
export const prompt = askText;

/* ───── workspace / diagnostics / tests ───── */
export const shortPath = (p: string): string => services.workspace!.short(p);
export const normalizePath = (p: string): string => services.workspace!.norm(p);
export const fIcon = (p: string): string => services.explorer!.fIcon(p);
export const fileDiffStat = (a: string | null, b: string): { add: number; del: number } => diffStat(a, b);
export const termExec = (v: string): { ok: boolean; sum?: string } | undefined => services.terminal!.termExec(v) as { ok: boolean; sum?: string } | undefined;
/** Desktop com pasta real: corre o comando a sério (bridge `DXR.exec`) — o `ok` vem do
 *  exit code. `null` no protótipo/sem pasta, onde vale o terminal simulado. */
export const realExec = (): ((cmd: string) => Promise<RealRun>) | null => {
  const d = dxr();
  return d?.root && d.exec ? (cmd) => d.exec!(cmd) : null;
};
/** O comando de testes/lint detectado do projecto aberto (`null` sem pasta real). */
export const projectCommand = (kind: VerifyKind): VerifyCommand | null => {
  const d = dxr();
  return (d?.root && d.projectCmd?.(kind)) || null;
};

/* ───── SCM / checkpoints ───── */
export const restoreCkpt = (...args: [id: number, silent?: boolean]): void => services.checkpoint!.restoreCkpt(...args);

/* ───── team / harness ───── */
export const harnessCheck = (p: string): void => services.team!.harnessCheck(p);
/** Regista tokens gastos no contador de uso do provedor (`window.use`, app/store/agent.ts). */
export const recordUsage = (p: string, tok: number): void => agentStore.recordUsage(p, tok);
export const harnessCmd = (c: string): void => services.team!.harnessCmd(c);
export const agentSys = (): string => services.team!.agentSys();
export const openTeam = (): void => services.team!.openTeam();
export const openBoard = (): void => services.board!.openBoard();
export const openStudio = (): void => services.studio!.openStudio();

/* ───── misc monolith helpers ───── */
export const connected = (): string[] => agentStore.connectedProviders();
export const speakerLabel = (role: string): string => services.codev!.who(role);
export const trackUsage = (providerKey: string, tok: number): void => agentStore.recordUsage(providerKey, tok);
export const save = (): void => saveConfig();
export const setTheme = (n: string): void => setThemeImpl(n);
export const provFor = (role: string): string => services.codev!.provFor(role);
export const setPanelTab = (...args: [pt: string, nofocus?: boolean]): void => services.shell!.setPanelTab(...args);
export const goToPane = (p: string): void => services.shell!.goPane(p);
/* U7p19: a paleta no acto pelo registo (o Co-Dev avalia antes dela) */
export const palette = (...args: [pre?: string, cfg?: unknown]): void => services.palette!.open(args[0] ?? "", args[1] as PalCfg | undefined);
export const getVar = (k: string): string => services.shell!.getVar(k);
export const setVar = (k: string, v: string): void => services.shell!.setVar(k, v);
export const note = (m: string): void => noteImpl(m);
export const badges = (): void => services.shell!.badges();
export const refresh = (...args: [fromEd?: boolean, force?: boolean]): unknown => services.workspace!.refresh(...args);
export const isDesktop = (): boolean => !!window.__TAURI__;
export const delegateIsolated = (): ((writes: [string, string][]) => Promise<{ status: string; patch?: string; error?: string }>) | undefined =>
  dxr()?.delegate;
