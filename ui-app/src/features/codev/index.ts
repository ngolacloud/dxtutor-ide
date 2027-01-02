/* ═══════════ Co-Dev — composition root (ADR-0002, Phase 3) ═══════════
   Wires the adapters (over `infrastructure/legacy-bridge.ts`) and the
   presentation (over `ui/chat-view.ts`) into the application use cases
   (`application/*`). This is the ONE place the layers meet: the use cases stay
   pure (domain + ports only); the bridge stays the only window-toucher; the
   chat view owns the DOM.

   `features/codev.ts` imports the wired engine from here and publishes the
   `window.*` surface the rest of the app (and `features/board.ts`) still calls.
   The decision log is owned here (one source of truth) and re-published onto
   `window` by `codev.ts`. */

import { architectureSession } from "./domain/session-kind";
import { translator as streamTranslator } from "../../app/i18n";
import { CODEV_STREAM_MESSAGES } from "./ui/stream-messages";
const streamText = streamTranslator(CODEV_STREAM_MESSAGES);
import { bus } from "../../app/bus";
import * as bridge from "./infrastructure/legacy-bridge";
import { paceCps } from "./domain/composer";
import { pairState } from "../../app/pair-state";
import { codevUndo } from "../../app/codev-undo";
import { changeSetsSignal } from "../../app/change-sets-signal";
import { parseAgentEvent, type AgentEvent } from "./domain/agent-events";
/** The session id of the hunks mirrored from the PairCode host (RF-S09). */
const MIRROR = "pair-mirror";
import { presenter, gate, beat, user as userBubble, card as chatCard } from "./ui/chat-view";
import { makeDoTool } from "./application/tool-executor";
import { makeLiveChat } from "./application/live-chat";
import { makeAgentChat } from "./application/agent-chat";
import { agentGateway } from "./infrastructure/agent-gateway";
import { makeHunkReview } from "./application/hunk-review";
import { makeHunkOverlayView } from "./ui/hunk-overlay-view";
import { makeProposalTab } from "./ui/proposal-tab";
import { hlLines } from "../syntax";
import { editorOverlay } from "../../app/editor-overlay";
import type { VView } from "./domain/hunk-overlay";
import { makeHarness } from "./application/harness";
import { makeHarnessView } from "./ui/harness-view";
import { makeAgentMapStore } from "./application/agent-map";
import { resumedIssue } from "./domain/agent-map";
import { agentMapGateway } from "./infrastructure/agent-map-gateway";
import { makeAgentMapView } from "./ui/agent-map-view";
import { composerAsk, refreshComposer, setAgentCount } from "./ui/composer";
import { makeCodevSessions } from "./application/codev-sessions";
import { makeSessionView } from "./ui/session-view";
import { makeCodevsView } from "./ui/codevs-view";
import { scopeOverlap } from "./infrastructure/scope-gateway";
import { subscribeBacklogProposals } from "./infrastructure/backlog-gateway";
import { elicitGateway } from "./infrastructure/elicit-gateway";
import { makeElicit } from "./application/elicit";
import { isAcpSession } from "./domain/acp-engine";
import type { ElicitForm } from "./domain/elicit";
import { answerContent, answerPairs, formQuestions, type AnsweredQuestion } from "./domain/question";
import { showElicitForm } from "./ui/elicit-view";
import { ELICIT_MESSAGES } from "./ui/elicit-messages";
import { HUNK_BAR_MESSAGES } from "./ui/hunk-bar-messages";
import { bindBacklogActions } from "./ui/backlog-view";
import { worktreeGateway } from "./infrastructure/worktree-gateway";
import { makeWorktrees } from "./application/worktrees";
import { CODEV_WORKTREE_MESSAGES } from "./application/worktree-messages";
import { branchLabel, type WorktreeRef } from "./domain/worktrees";
import { requestApproval } from "../../app/approval";
import { makeAcpEngine, routedGateway } from "./application/acp-engine";
import { makeAcpOffers } from "./application/acp-offers";
import { acpAgent, acpAgents, acpAgentsKnown, acpAuthMessage, acpBackend, acpChosen, acpProbe, acpSignedIn, saveAcpChosen } from "./infrastructure/acp-gateway";
import { AGENTS_MESSAGES, type AgentsKey } from "../agents/ui/messages";
import { pick as pickOne } from "../agents/infrastructure/legacy-bridge";
import { makeRoleChoice } from "./application/role-choice";
import { CODEV_ACP_MESSAGES, type CodevAcpKey } from "./ui/acp-engine-messages";
import { acpSettingsHtml } from "./ui/acp-engine-view";
import { auditClient } from "../../platform/tauri/audit";
import { VIEW } from "../../app/store/registry";
import type {
  Workspace,
  Terminal,
  Verify,
  ProviderGateway,
  Notifier,
  Harness,
  Clock,
  ChatStore,
  ProviderInfo,
  Sampler,
  ToolHost,
  RuntimeTool,
  AgentImage,
} from "./application/ports";
import type { CommandRules } from "./domain/policy";
import { currentLocale, translator } from "../../app/i18n";
import { makeLocalProposals, type ProposalResult } from "./application/local-proposals";
import { services } from "../../app/services";
import { workspaceProjects } from "../../app/workspace-projects";
import { CODEV_ENGINE_MESSAGES } from "./application/messages";
import { CODEV_CHAT_VIEW_MESSAGES } from "./ui/chat-view-messages";
import { CODEV_IMAGE_MESSAGES } from "./ui/image-messages";

/* os textos dos casos de uso na língua da interface, e a língua em que o modelo responde (i18n dos motores) */
const copy = translator(CODEV_ENGINE_MESSAGES);
const imageCopy = translator(CODEV_IMAGE_MESSAGES);
const replyLanguage = currentLocale;
import type { Decision, Mode } from "./domain/types";
import { makeTurnDiffPanel } from "./ui/turn-diff-panel";
import { makeAside } from "./application/aside";
import { makeAutoProject, type AutoProjectStatus } from "./application/auto-project";
import { autoProjectGateway } from "./infrastructure/auto-project";
import { autoProjectStatus } from "./ui/auto-project-view";
import { CODEV_AUTO_PROJECT_MESSAGES } from "./ui/auto-project-messages";
import { besideContext, continuation, mayCreateFolder, resized, wantsNewProject, type ChosenSize, type CreatedProject } from "./domain/auto-project";
import { CODEV_LIVE_MESSAGES } from "./ui/live-chat-messages";
import { esc } from "../../core";
import { BACKLOG_DRAFT, makeNoticeOnce, parseEngineReason, reasonFor } from "./domain/engine-reason";
import { engineForRole, parsePlanChoice, PLAN_MODEL, reviewerAgent, roleOf } from "./domain/role-engines";
import { backlogCommand } from "./domain/backlog";
import { makePhases } from "./application/phases";
import { CODEV_PHASE_MESSAGES } from "./ui/phase-messages";
import { clearPhase, phaseCommand, showPhase } from "./ui/phase-view";
import { makeStart } from "./application/start";
import { CODEV_START_MESSAGES } from "./ui/start-messages";
import { showStart, startAsks } from "./ui/start-view";
import { CODEV_ENGINE_REASON_MESSAGES } from "./ui/engine-reason-messages";
import { engineReasonHtml, projectNeedsBacklogHtml, projectsHomeHtml } from "./ui/engine-reason-view";

/* fase 3: o diff de um turno, num painel à direita do editor (um só para todas as conversas) */
const turnDiffPanel = makeTurnDiffPanel({
  file: (s, cp, tree, path) => codevGateway.turnFile!(s, cp, tree, path),
  sideBySide: (path, before, after, label) => bridge.openDiff(bridge.root() + path, before, after, label),
});

/* ───── state owned by the composition root (published by codev.ts) ───── */
/** O registo de decisões que a página Team lê (`window.DECS`); sem missões guionadas
 *  (ADR-0006, R1b) fica vazio até a R3 o ligar às decisões reais do agente. */
export const decisions: Decision[] = [];

/* ───── adapters over the legacy bridge ───── */
/* Comandos de verificação detectados da tabela fixa do ecossistema (ex.: `cargo test`)
   contam como seguros no modo Assistido; os escritos por extenso num ficheiro do repo
   (.dxtutor/commands.json, scripts, Makefile) não — são texto arbitrário do repositório. */
const trustedVerify = (c: string): boolean =>
  (["test", "lint"] as const).some((k) => {
    const v = bridge.projectCommand(k);
    return !!v && v.trusted && v.cmd === c;
  });

const rules: CommandRules = {
  isSafe: (c) => bridge.safe().test(c) || trustedVerify(c),
  isDestructive: (c) => bridge.danger().test(c),
};

const workspace: Workspace = {
  files: () => bridge.files(),
  write: (path, content) => bridge.writeFile(path, content),
  diffStat: (old, nw) => bridge.fileDiffStat(old, nw),
  shortPath: (p) => bridge.shortPath(p),
  normalizePath: (p) => bridge.normalizePath(p),
  openDiff: (p, a, b, label) => bridge.openDiff(p, a, b, label),
  openTab: (tab, activate) => bridge.openTab(tab, activate),
  root: () => bridge.root(),
};

const terminal: Terminal = {
  exec: (cmd) => bridge.termExec(cmd),
  realRun: () => bridge.realExec(),
};

const verify: Verify = {
  real: () => !!bridge.realExec(),
  command: (kind) => bridge.projectCommand(kind),
};

const providers: ProviderGateway = {
  providers: () => bridge.providers() as unknown as Record<string, ProviderInfo>,
  connected: () => bridge.connected(),
  activeProvider: () => bridge.monolith.activeProvider,
  provFor: (role) => bridge.provFor(role),
  trackUsage: (key, tok) => bridge.trackUsage(key, tok),
  speakerLabel: (role) => bridge.speakerLabel(role),
  agentSys: () => bridge.agentSys(),
  activeAgentName: () => bridge.agents()[bridge.monolith.activeAgent].n,
  isDesktop: () => bridge.isDesktop(),
  sample: () => bridge.sample() as unknown as Sampler | null,
};

const notifier: Notifier = {
  log: (tag, msg) => bridge.log(tag, msg),
  note: (msg) => bridge.note(msg),
  toast: (msg) => bridge.toast(msg),
};

const harness: Harness = {
  check: (path) => bridge.harnessCheck(path),
  cmd: (cmd) => bridge.harnessCmd(cmd),
  delegate: () => bridge.delegateIsolated(),
};

const chatStore: ChatStore = {
  messages: () => bridge.chat(),
  activeTabPath: () => {
    const t = bridge.tabOf(bridge.monolith.currentTabId);
    const fs = bridge.files();
    return bridge.monolith.contextEnabled && t && t.path && fs[t.path] ? t.path : null;
  },
};

const clock: Clock = {
  now: () => Date.now(),
  beat: (ms, signal) => beat(ms, signal),
};

const mode = (): Mode => bridge.monolith.mode as Mode;
/* ───── wire the use cases ───── */
const doTool = makeDoTool({ workspace, terminal, providers, notifier, presenter, gate, clock, rules, mode, copy,
  /* em Manual/Assistido a edição é revista no editor, bloco a bloco */
  proposals: { propose: (p, content, reason, opts) => proposeInEditor(p, content, reason, opts) } });

const liveT = translator(CODEV_LIVE_MESSAGES);
const liveChat = makeLiveChat({
  replyLanguage,
  workspace,
  providers,
  notifier,
  presenter,
  harness,
  verify,
  chat: chatStore,
  modeLabel: () => bridge.modes()[bridge.monolith.mode].l,
  projectRules: () => {
    const fs = bridge.files();
    const p = bridge.root() + ".dxtutor/regras.md";
    return fs[p] ? fs[p].content : "";
  },
  refresh: () => {
    bridge.refresh();
  },
  tool: doTool,
  noFolder: () => bridge.isDesktop() && !bridge.diskRoot(),
  answeredBy: (used, chosen) => liveT("answeredBy", { used, chosen }),
  unknownError: () => liveT("error"),
});

/* ───── live hunks in the editor (RF-CODEV-STREAM §8) ─────
   Paths in hunk events are relative to the project; the editor's are `ROOT + rel`. */
const relPath = (p: string): string => (p.startsWith(bridge.root()) ? p.slice(bridge.root().length) : p);
let stopTurn: () => void = () => undefined;
let reveal: (line: number) => void = () => undefined;
let mark: (hunk: string) => void = () => undefined;
let showInWorktree: (session: string, hunks: Array<{ id: string; path: string }>) => boolean = () => false;
export const hunkReview = makeHunkReview({
  copy,
  applied: (path, before) => codevUndo.remember(path, before),
  recorded: () => changeSetsSignal.notify(),
  // RF-P03: in a PairCode session the navigator's decisions are refusals
  review: (s, call, d) =>
    localProposals.isLocal(s)
      ? localProposals.review(s, call, d)
      : external.has(s)
      ? external.get(s)!(call, d)
      : s === MIRROR
      ? Promise.reject(new Error("Estes hunks são do Co-Dev do anfitrião: decide-os quem conduz, do lado dele."))
      : agentGateway.review(s, call, pairState.canDrive() ? d : d.map((x) => ({ hunk: x.hunk, accept: false, reason: "na sessão PairCode só quem conduz aceita" }))),
  // RF-A03/A04: the architect's override of a change that breaks the rules (the host's session only)
  override: (s, call, adr) =>
    s === MIRROR
      ? Promise.reject(new Error("Estes hunks são do Co-Dev do anfitrião: o override é do lado dele."))
      : agentGateway.override
        ? agentGateway.override(s, call, adr)
        : Promise.reject(new Error("o override só existe na app desktop")),
  askAdr: (violations) => bridge.prompt(streamText("adrPrompt", { violations }), ""),
  flush: () => bridge.flushSave(),
  reloadFromDisk: () => bridge.reloadDisk(),
  editor: {
    repaint: (rel) => {
      editorOverlay.repaint(bridge.root() + rel);
      repaintNew(rel);
    },
    open: (rel) => bridge.openPath(bridge.root() + rel),
    current: () => {
      const t = bridge.tabOf(bridge.monolith.currentTabId);
      if (!t || !t.path) return null;
      // a diff of the same file also has its path, but the blocks are not drawn there: the file has to be opened
      const ta = document.getElementById("ed-ta");
      return t.kind === "codev-new" || ta?.dataset.path === t.path ? relPath(t.path) : null;
    },
    reveal: (line) => reveal(line),
    mark: (hunk) => mark(hunk),
    elsewhere: (session, hunks) => showInWorktree(session, hunks),
    openNew: (rel) => openNewFile(rel),
  },
  every: (ms, f) => {
    const id = setInterval(f, ms);
    return () => clearInterval(id);
  },
  // RF-S02: the pace the human chose (Lento 20 / Normal 40 / Rápido 120 / Instantâneo)
  pace: () => paceCps(bridge.writePace()),
  notify: (m) => bridge.toast(m),
  cancel: () => stopTurn(),
});
/* Whole-file proposals (the legacy live chat, the Explain / Code review panel) reviewed in the editor
   with the same live hunks as the agent v2: only the changed lines, in place, Accept / Reject each. */
export const localProposals = makeLocalProposals({
  emit: (session, e) => hunkReview.sink.event(session, e),
  read: (rel) => bridge.files()[bridge.root() + rel]?.content ?? null,
  write: (rel, content) => bridge.writeFile(bridge.root() + rel, content),
  flush: () => bridge.flushSave(),
});
/** Review `content` for the file `key` (an editor/FS key) in the editor, block by block. */
export function proposeInEditor(key: string, content: string, reason: string, opts: { auto?: boolean } = {}): Promise<ProposalResult> {
  const pre = bridge.root();
  return localProposals.propose(key.startsWith(pre) ? key.slice(pre.length) : key, content, reason, opts);
}

/* W4: an external agent over the Agent Client Protocol (features/agents) writes through the same live review:
   its hunk events are drawn in the editor and the decisions go back to it, never to the Co-Dev's backend. */
type HunkDecisions = Array<{ hunk: string; accept: boolean; reason?: string }>;
const external = new Map<string, (call: string, d: HunkDecisions) => Promise<void>>();
/** Opens the live review to the session `session` (`acp:<run>`); `review` receives its decisions. */
export function externalHunks(session: string, review: (call: string, d: HunkDecisions) => Promise<void>) {
  external.set(session, review);
  return {
    /** one hunk event as the backend sent it (`AgentEvent` JSON); anything else is ignored */
    event: (raw: unknown) => {
      const ev = parseAgentEvent({ session, event: raw });
      if (ev) hunkReview.sink.event(session, ev.event);
    },
    close: () => {
      external.delete(session);
    },
  };
}
services.proposals = { proposeInEditor, externalHunks };

/* ADR-0010 A2: a conversa pode correr num agente da conta da pessoa (ACP), com o interruptor «experimental» ligado —
   a mesma revisão de blocos (`externalHunks`), o arranque aprovado e auditado. */
const acpT = translator(CODEV_ACP_MESSAGES);
const chatViewT = translator(CODEV_CHAT_VIEW_MESSAGES);
const agentsT = translator(AGENTS_MESSAGES);
const acpAudits = auditClient();
export const acpEngine = makeAcpEngine({
  backend: acpBackend,
  agent: acpAgent,
  approve: (r) => requestApproval(r),
  audit: (root, e) => acpAudits.record(root, { feature: "codev", ...e }),
  hunks: (s, review) => externalHunks(s, review),
  offered: (agent, offer) => acpOffers.learned(agent, offer),
  authRefusal: acpAuthMessage,
  signIn: async (id) => { await services.agents?.signIn(id); },
  checks: () => ({ tests: verify.command("test")?.cmd ?? null, lint: verify.command("lint")?.cmd ?? null, mode: bridge.monolith.mode }),
  copy: (k, p) => (k in CODEV_ACP_MESSAGES.en ? acpT(k as CodevAcpKey, p) : agentsT(k as AgentsKey, p)),
});
/** ADR-0010 C4: o modelo, o esforço e os comandos que cada agente anuncia, e o que a pessoa escolheu. */
const acpOffers = makeAcpOffers({
  load: () => bridge.acpOffers(),
  save: (json) => bridge.setAcpOffers(json),
  chosen: acpChosen,
  saveChosen: saveAcpChosen,
  apply: (agent, choice) => acpEngine.choose(agent, choice),
  changed: () => refreshComposer(),
  failed: (e) => bridge.toast(acpT("notSaved", { error: String(e) })),
});
bus.on("agent:chosen", ({ id, chosen }) => void acpOffers.chosen(id, chosen));
/** O agente da conta escolhido (`null`: o agente v2), só quando ainda está instalado. */
const accountEngine = (): string | null => bridge.codevEngine() || null;
/** O nome que quem escolheu o agente já sabia: a lista dos instalados só chega depois (`useAccount`). */
const chosenLabels = new Map<string, string>();
const accountLabel = (id: string): string => acpAgentsKnown().find((a) => a.id === id)?.label ?? chosenLabels.get(id) ?? id;
/** ADR-0010 G1: o motor de cada arranque pelo papel — o Planner (o `/plano`) pode ter o seu; o Coder é o do chip. */
const installedAccount = (id: string): boolean => acpAgentsKnown().some((a) => a.id === id && !!a.command);
const engineOf = (o?: { mode?: string; planning?: boolean; issue?: boolean }): string | null =>
  engineForRole(roleOf(o ?? {}), accountEngine(), parsePlanChoice(bridge.planEngine()), parsePlanChoice(bridge.issueEngine()));
const acpReady = () => (!bridge.isDesktop() ? "browser" : !bridge.diskRoot() ? "folder" : null);
/** ADR-0010 C2: o agente do papel falta ou precisa de entrar — a pessoa escolhe; nunca se troca calado. */
const roleChoice = makeRoleChoice({
  agents: () => acpAgents(true),
  signedIn: acpSignedIn,
  pick: pickOne,
  signIn: async (id) => { await services.agents?.signIn(id); },
  setup: () => bridge.openTab({ id: "settings", title: chatViewT("settings"), kind: "settings" }),
  keyReady: () => agentGateway.available() && !agentGateway.missing?.(),
  copy: (k, p) => acpT(k, p),
});
const codevGateway = routedGateway(agentGateway, acpEngine, engineOf, acpReady, roleChoice);
/** G2a: uma issue (fora de uma worktree) pode começar sem chave, quando o papel Issues tem um agente da conta pronto. */
const issueOnAccount = (): boolean => engineOf({ issue: true }) !== null && acpReady() === null;
/** O compositor: a secção dos agentes da conta (só com o interruptor ligado, no desktop). */
export const accountChoices = () => {
  if (!bridge.acpEngineOn() || !bridge.isDesktop()) return null;
  if (!acpAgentsKnown().length) void acpAgents();
  const current = bridge.codevEngine();
  return {
    title: acpT("section"),
    hint: acpT("sectionHint"),
    items: acpAgentsKnown()
      .filter((a) => a.command)
      .map((a) => ({ id: a.id, label: a.label, desc: acpT("pickHint") })),
    current,
    chip: current ? acpT("chip", { label: accountLabel(current) }) : null,
    label: current ? accountLabel(current) : "",
    offer: current ? acpOffers.of(current) : null,
  };
};
/** ADR-0010 C4: escolher o modelo ou o esforço do agente da conversa, e perguntar-lhe quais tem (sem abrir uma). */
export const chooseAccountOption = (option: string, value: string): void => {
  const id = accountEngine();
  if (id) void acpOffers.choose(id, option, value);
};
export const askAccountOptions = async (): Promise<void> => {
  const id = accountEngine();
  const r = id ? await acpProbe(id) : null;
  if (id && r) acpOffers.learned(id, { options: r.options });
};
/** O nome do agente da conta que responde na conversa (`null`: o modelo escolhido). */
export const accountName = (): string | null => {
  const id = bridge.isDesktop() ? accountEngine() : null;
  return id ? accountLabel(id) : null;
};
export const selectAccount = (id: string): void => bridge.setCodevEngine(id);
/** «Lançar um agente… › No chat do Co-Dev»: a conversa à vista passa a ser com o agente. Escolhê-lo ali liga o
 *  interruptor das Definições; o programa só corre no 1.º pedido, com o comando no diálogo. `fresh` recomeça a conversa
 *  que já está aberta noutro motor (essa volta com o `/retomar`). */
export function useAccount(id: string, label: string, shell: { busy(): boolean; fresh(): void; focus(): void }): boolean {
  if (shell.busy()) {
    bridge.toast(acpT("usingBusy", { label }));
    return false;
  }
  chosenLabels.set(id, label);
  if (!bridge.acpEngineOn()) bridge.setAcpEngineOn(true);
  void acpAgents();
  const open = codevSessions.sessionId();
  const same = !!open && acpEngine.agentOf(open) === id;
  bridge.setCodevEngine(id);
  if (open && !same) shell.fresh();
  refreshComposer();
  shell.focus();
  bridge.toast(acpT("usingAccount", { label }));
  return true;
}
// the composer draws the menu at once: with the switch on, the installed agents are read when the app opens
if (bridge.acpEngineOn() && bridge.isDesktop()) void acpAgents();
/** As Definições: o interruptor (o host é preenchido depois de ler as CLIs instaladas; só no desktop). */
let acpSettingsHost: HTMLElement | null = null;
let acpSettingsRead = false;
const drawAcpSettings = (): void => {
  const host = acpSettingsHost;
  if (!host) return;
  // C2: o estado de cada agente é o do ecrã «Configurar os agentes» (features/agents)
  const states = new Map((services.agents?.states() ?? []).map((s) => [s.id, s.state]));
  const list = acpSettingsRead ? acpAgentsKnown().map((a) => ({ id: a.id, label: a.label, state: states.get(a.id), missing: !a.command })) : null;
  const focused = host.contains(document.activeElement) ? document.activeElement?.getAttribute("data-action") : null;
  host.innerHTML = acpSettingsHtml(acpT, bridge.acpEngineOn(), list, { code: bridge.codevEngine(), plan: parsePlanChoice(bridge.planEngine()), issue: parsePlanChoice(bridge.issueEngine()), review: parsePlanChoice(bridge.reviewEngine()) });
  if (focused) host.querySelector<HTMLElement>(`[data-action="${focused}"]`)?.focus();
};
let followingStates = false;
const acpSettingsSection = (host: HTMLElement): void => {
  if (!bridge.isDesktop()) return;
  acpSettingsHost = host;
  acpSettingsRead = false;
  drawAcpSettings();
  const read = (): void => { void acpAgents(true).then(() => { acpSettingsRead = true; drawAcpSettings(); }); };
  if (!followingStates && services.agents) {
    followingStates = true;
    // um agente instalado ou desinstalado relê a lista; o resto (entrou, respondeu) só redesenha
    let had = "";
    services.agents.onConfig(() => {
      if (!acpSettingsHost?.isConnected) return;
      const has = (services.agents?.states() ?? []).map((s) => `${s.id}:${s.state === "missing" || s.state === "adapter"}`).join();
      if (has !== had) { had = has; read(); } else drawAcpSettings();
    });
  }
  read();
};

/* RF-S09: in a PairCode session the guest mirrors the host's live hunks (read-only there: the
   decisions belong to the host's agent session) */
pairState.onCodev((e) => {
  const ev = parseAgentEvent({ session: MIRROR, event: e });
  if (ev) hunkReview.sink.event(MIRROR, ev.event);
});
codevUndo.setRel(relPath);
hunkReview.readFrom((rel) => bridge.files()[bridge.root() + rel]?.content ?? null);
const hunkView = makeHunkOverlayView(hunkReview);
reveal = hunkView.reveal;
mark = hunkView.mark;

/* W3 (docs/v2/AUDIT-harness-2.md F6): a new file is followed live in a tab of its own (`codev-new`) — it is not
   in the editor's files until the human accepts it. Once accepted (and reloaded), the tab becomes the file's. */
const newFiles = makeProposalTab({
  view: (rel) => hunkReview.view(rel, ""),
  decorate: (rel, host, v) => hunkView.decorate(rel, host, v),
  highlight: (lines, ext) => hlLines(lines, ext),
  gone: () => streamText("newFileGone"),
});
const newTabId = (rel: string): string => "new:" + bridge.root() + rel;
function openNewFile(rel: string): void {
  const name = rel.split("/").pop() ?? rel;
  bridge.openTab({ id: newTabId(rel), title: streamText("newFileTitle", { name }), kind: "codev-new", path: bridge.root() + rel });
}
function repaintNew(rel: string): void {
  const id = newTabId(rel);
  if (bridge.monolith.currentTabId !== id) return;
  const host = document.getElementById("ebody");
  if (host && newFiles.paint(rel, host)) return;
  // accepted: the file is in the editor now — its own tab takes the place of the proposal
  if (bridge.files()[bridge.root() + rel]) {
    bridge.closeTab(id);
    bridge.openPath(bridge.root() + rel);
  }
}

/* W3: the blocks of a session in a worktree are decided in the editor too, block by block — over the worktree's
   file (another tree: never drawn on the project's own file), in a tab of their own (`codev-wt`). */
interface WtReview {
  session: string;
  ref: WorktreeRef;
  rel: string;
  abs: string;
  /** the worktree's file now ("" when it does not exist yet) */
  now: string;
}
const wtReviews = new Map<string, WtReview>();
const wtTabId = (key: string, rel: string): string => `wt:${key}:${rel}`;
const wtTabs = makeProposalTab({
  view: (id) => {
    const r = wtReviews.get(id);
    return r ? hunkReview.sessionView(r.session, r.rel, r.now) : null;
  },
  decorate: (id, host, v) => {
    const r = wtReviews.get(id);
    if (r) hunkView.decorate(r.rel, host, v, hunkReview.overlayOf(r.session));
  },
  highlight: (lines, ext) => hlLines(lines, ext),
  gone: () => streamText("wtGone"),
});
export function openWtReview(session: string, ref: WorktreeRef, rel: string, file: { abs: string; now: string }): void {
  const id = wtTabId(ref.key, rel);
  wtReviews.set(id, { session, ref, rel, abs: file.abs, now: file.now });
  const name = rel.split("/").pop() ?? rel;
  const branch = ref.branch ?? ref.key;
  if (bridge.monolith.currentTabId === id) return repaintWt();
  bridge.openTab({ id, title: streamText("wtTabTitle", { name, branch }), kind: "codev-wt", path: file.abs });
}
/** The block to put on screen once its tab is painted: the one being written there, or (`asked`) the next to decide. */
let wtGoTo: { hunk: string; asked: boolean } | null = null;
function paintWt(id: string, host: HTMLElement): void {
  wtTabs.paint(id, host);
  const r = wtReviews.get(id);
  const go = wtGoTo;
  if (!r || !go || !hunkReview.overlayOf(r.session).hunks.some((h) => h.id === go.hunk && h.path === r.rel)) return;
  wtGoTo = null;
  const b = hunkReview.sessionView(r.session, r.rel, r.now)?.blocks.find((x) => x.hunk === go.hunk);
  // opening a tab puts the scroll at the top after painting it
  setTimeout(() => {
    if (bridge.monolith.currentTabId !== id) return;
    if (b) reveal(b.from);
    if (b && go.asked) mark(go.hunk);
    else if (!b && go.asked) bridge.toast(translator(HUNK_BAR_MESSAGES)("nextGone"));
  }, 0);
}
showInWorktree = (session, hunks) => {
  const ref = [...wtReviews.values()].find((r) => r.session === session)?.ref;
  if (!ref || !hunks.length) return false;
  const h = hunks[0];
  wtGoTo = { hunk: h.id, asked: true };
  void worktrees.openProposal(ref, h.path, (now) => hunkReview.proposal(session, h.path, now), session);
  return true;
};
let wtQueued = false;
/** Redraws the worktree review on screen (a session's blocks change with every event: at most every 50 ms). */
function repaintWt(): void {
  if (wtQueued) return;
  wtQueued = true;
  setTimeout(() => {
    wtQueued = false;
    const id = bridge.monolith.currentTabId;
    const host = document.getElementById("ebody");
    if (id && host && wtReviews.has(id)) paintWt(id, host);
  }, 50);
}
/** A block was applied over there: the worktree's file changed — read it again for the open reviews of `session`. */
function rereadWt(session: string): void {
  const root = bridge.diskRoot();
  if (!root) return;
  for (const r of wtReviews.values()) {
    if (r.session !== session) continue;
    void worktreeGateway
      .file(root, r.ref.key, r.rel)
      .then((f) => {
        r.now = f.now ?? "";
        repaintWt();
      })
      .catch(() => undefined);
  }
}
hunkReview.onChange(() => {
  if (wtReviews.has(bridge.monolith.currentTabId ?? "")) repaintWt();
});
VIEW["codev-wt"] = (t, host) => {
  paintWt(t.id, host);
};
VIEW["codev-new"] = (t, host) => {
  newFiles.paint(relPath(t.path ?? ""), host);
};
editorOverlay.set({
  view: (p, real) => hunkReview.view(relPath(p), real),
  edit: (p, v, next, real) => hunkReview.edit(relPath(p), v as VView, next, real),
  decorate: (p, host, v) => hunkView.decorate(p, host, v as VView),
});

/* ───── agente v2 (ADR-0003, F4): o loop corre no backend Rust ───── */
/* ───── the harness (A3, docs/v2/UI-AUDIT.md item 11): the «Co-Dev run» tab ───── */
let sessionOf: () => string | null = () => null;
const activeModel = (): string => {
  const p = bridge.providers() as unknown as Record<string, { model?: string }>;
  const active = p[bridge.monolith.activeProvider];
  return (active && active.model) || "";
};
export const codevRun = makeHarness({
  copy,
  gateway: agentGateway,
  session: () => sessionOf(),
  root: () => bridge.diskRoot() ?? "",
  reloadFromDisk: () => bridge.reloadDisk(),
  open: (rel, line) => bridge.openPath(bridge.root() + rel, line),
  confirm: (m) => bridge.confirm(m),
  notify: (m) => bridge.toast(m),
  approve: (r) => requestApproval(r),
});
const harnessView = makeHarnessView(codevRun.state, (f) => void codevRun.onChange(f), activeModel, () => Date.now());
VIEW["codev-run"] = (_t, host) => {
  harnessView.mount(host);
  void codevRun.refresh();
};
/** Opens (or focuses) the «Co-Dev run» tab. */
export function openCodevRun(): void {
  bridge.openTab({ id: "codev-run", title: chatViewT("runTab"), kind: "codev-run" });
}

/* ───── the Agent map: every agent session and its sub-agents (the composer's «● N agents» chip) ───── */
export const agentMapStore = makeAgentMapStore({
  gateway: agentMapGateway,
  primary: () => sessionOf(),
  now: () => Date.now(),
});
export const agentMapView = makeAgentMapView(agentMapStore, {
  base: () => bridge.agents()?.[bridge.monolith.activeAgent]?.n ?? "Co-Dev",
  showInChat: (session) => {
    // Multi Co-Dev: a sessão de outra issue mostra a conversa dela
    if (session) codevSessions.selectSession(session);
    presenter.scrollMsgs();
    document.getElementById("ag-input")?.focus();
  },
  inChat: (session) => codevSessions.has(session),
  openRun: () => openCodevRun(),
  now: () => Date.now(),
  every: (ms, f) => {
    const id = setInterval(f, ms);
    return () => clearInterval(id);
  },
});
agentMapStore.onChange(() => setAgentCount(agentMapStore.working()));
void agentMapStore.start();

/* ───── Multi Co-Dev (fase 3): as worktrees do Co-Dev e as reservas de ficheiros ───── */
const wtCopy = translator(CODEV_WORKTREE_MESSAGES);
const audits = auditClient();
export const worktrees = makeWorktrees({
  copy: wtCopy,
  gateway: worktreeGateway,
  root: () => bridge.diskRoot(),
  approve: (r) => requestApproval(r),
  audit: (root, entry, project) => audits.record(root, entry, project),
  guard: (f) => (services.protect ? services.protect.guard(f) : f()),
  openReadOnly: (abs, before, after, label) => bridge.openDiff(abs, before, after, label),
  review: (session, ref, rel, file) => openWtReview(session, ref, rel, file),
  ask: (q, initial) => bridge.prompt(q, initial),
  notify: (m) => bridge.toast(m),
  /* ADR-0014 P2b: the Rust linked the worktree's commit to its issue; the Project on screen reads it again */
  committed: () => services.project?.refresh(),
  /* fase 5b (features/worktrees, que avalia depois: lido no acto) */
  chooseFrom: (root) => (services.worktrees ? services.worktrees.chooseFrom(root) : Promise.resolve({ from: null })),
  approvalList: (plan) => services.worktrees?.approvalList(plan),
  creating: {
    begin: (key, title, project) => services.worktrees?.begin("codev", key, title, project),
    fail: (key, error, project) => services.worktrees?.fail("codev", key, error, project) ?? Promise.resolve(false),
    finish: (key, project) => services.worktrees?.finish("codev", key, project),
  },
});
/* ao abrir uma pasta: as worktrees de uma execução anterior (só na app desktop) */
if (bridge.isDesktop()) document.addEventListener("dx:workspace", () => void worktrees.workspaceOpened());

/* ───── Multi Co-Dev (fase 2): uma conversa por sessão; a à vista é a seleccionada ───── */
let firstSession = true;
export const codevSessions = makeCodevSessions({
  copy,
  make: (ctx) => {
    /* E1: a sessão à vista numa worktree segue-se ao vivo, só de leitura: o ficheiro que está a escrever com
       os blocos que já chegaram, redesenhado no início e no fim de cada bloco (juntos em 150 ms) */
    let livePath: string | null = null;
    let liveTimer: ReturnType<typeof setTimeout> | null = null;
    const followWorktree = (s: string, e: AgentEvent): void => {
      const wt = ctx.worktree();
      if (!wt) return;
      if (e.kind === "hunk_applied" || e.kind === "done") {
        worktrees.forgetLive(wt.key);
        return rereadWt(s);
      }
      if (e.kind === "hunk_start") {
        livePath = e.path;
        if (ctx.selected() && !wtGoTo?.asked) wtGoTo = { hunk: e.hunk, asked: false };
      }
      if ((e.kind !== "hunk_start" && e.kind !== "hunk_end") || !livePath || liveTimer || !ctx.selected()) return;
      const path = livePath;
      liveTimer = setTimeout(() => {
        liveTimer = null;
        void worktrees.followLive(wt, path, (now) => hunkReview.proposal(s, path, now), s);
      }, 150);
    };
    const view = makeSessionView(
      {
        label: ctx.label,
        notify: (label) => bridge.toast(copy("bgDecision", { label })),
        changed: () => codevSessions.touch(),
      },
      firstSession,
    );
    firstSession = false;
    // C2: quem responde nesta conversa é quem a abriu, não o das Definições (`undefined`: ainda não abriu)
    let answers: string | null | undefined;
    const chat = makeAgentChat({
      copy,
      confirm: (m) => bridge.confirm(m),
      // ADR-0022 W1: the backend took the saved session's issue back; the strip and the worktree follow it
      resumed: async (s) => {
        const at = resumedIssue(await agentMapGateway.live(), s);
        const worktree = at?.worktree ? await worktrees.ofSession(s).catch(() => null) : null;
        ctx.resumed({ project: at?.project ?? null, worktree });
        return at;
      },
      gateway: {
        ...codevGateway,
        start: async (o) => {
          const s = await codevGateway.start(o);
          answers = acpEngine.labelOf(s);
          return s;
        },
      },
      engine: () => bridge.codevEngine(),
      presenter: view.presenter,
      gate: view.gate,
      verify,
      workspace: { root: () => bridge.diskRoot() ?? "" },
      reloadFromDisk: () => bridge.reloadDisk(),
      provider: () => bridge.monolith.activeProvider,
      effort: () => bridge.effort(),
      model: () => {
        const p = bridge.providers() as unknown as Record<string, { model?: string }>;
        const active = p[bridge.monolith.activeProvider];
        return (active && active.model) || "";
      },
      mode: () => bridge.monolith.mode,
      speaker: () => {
        const e = bridge.codevEngine();
        const label = answers === undefined ? (e ? accountLabel(e) : null) : answers;
        return label ? acpT("speaker", { label }) : acpT("speakerAgent", { name: bridge.agents()[bridge.monolith.activeAgent].n.toLowerCase() });
      },
      nowSecs: () => Math.floor(Date.now() / 1000),
      openDiff: (path, before, after, label) => bridge.openDiff(bridge.root() + path, before, after, label),
      /* fase 3: «Ver diferenças» no fim do turno abre o painel ao lado do editor */
      turnDiff: turnDiffPanel,
      /* o uso de cada pedido do agente: o contador de uso (o custo medido das issues do Board) e o
         `ctx` da barra de estado, como as voltas do chat ao vivo (ADR-0006, R3c) — o `ctx` é o da
         conversa à vista */
      onUsage: (input, output, detail) => {
        const provider = bridge.monolith.activeProvider;
        bridge.recordUsage(provider, input + output);
        if (ctx.selected()) document.dispatchEvent(new CustomEvent("dx:llm-usage", { detail: { provider, input, output, ...detail } }));
      },
      /* conjunto 9: só as sessões de arquitectura levam `arch_propose` */
      architecture: (first) => architectureSession(bridge.studioOpen(), first),
      project: () => {
        const p = workspaceProjects.currentPath();
        return p === "." ? null : p;
      },
      // RF-S09: the live hunks also go to a PairCode guest (same stream, same highlight)
      hunks: {
        ...hunkReview.sink,
        event: (s, e) => {
          hunkReview.sink.event(s, e);
          pairState.codevOut(e);
          followWorktree(s, e);
        },
        // fase 3: os blocos de uma sessão numa worktree são de outra árvore — W3: decidem-se no separador `codev-wt`
        open: (path) => {
          const wt = ctx.worktree();
          const session = chat.sessionId();
          if (wt && session) void worktrees.openProposal(wt, path, (now) => hunkReview.proposal(session, path, now), session);
          else hunkReview.sink.open(path);
        },
      },
      /* fase 3: a revisão de hunks diz em que worktree a sessão trabalha */
      where: () => {
        const wt = ctx.worktree();
        return wt ? `${branchLabel(wt)} · worktree` : null;
      },
      flush: () => bridge.flushSave(),
      // the «Co-Dev run» tab follows the conversation on screen
      run: {
        event: (s, e) => {
          if (ctx.selected()) codevRun.event(s, e);
        },
        turnStarted: () => {
          if (ctx.selected()) codevRun.turnStarted();
        },
      },
      agentMap: agentMapStore.sink,
      phases: { answered: keepAnswers, started: () => { if (ctx.selected()) phases.started(); }, ended: () => phases.refresh() },
    });
    return { chat, view };
  },
  overlap: async (key, running, where) => {
    const root = bridge.diskRoot();
    return root ? scopeOverlap(root, key, running, where) : [];
  },
  wtCopy,
  // fase 3: só a app desktop tem worktrees (no browser não há agente v2)
  ...(bridge.isDesktop() ? { worktree: { prepare: (key: string, needed: boolean, project?: string) => worktrees.prepare(key, needed, project), sessionClosed: (ref: WorktreeRef) => void worktrees.sessionClosed(ref) } } : {}),
  hunks: hunkReview,
  confirm: (m) => bridge.confirm(m),
  notify: (m) => bridge.toast(m),
});
/* ADR-0024 N4: a fase do projecto e a proposta da seguinte; as respostas da pessoa ficam no brief dele */
const phaseT = translator(CODEV_PHASE_MESSAGES);
async function keepAnswers(said: AnsweredQuestion[]): Promise<void> {
  const root = bridge.diskRoot();
  if (!root || !said.length) return;
  try {
    await bridge.flushSave(); // the brief open in the editor is saved first, never over the answer
    if (await autoProjectGateway.answers(root, said)) await bridge.reloadDisk();
  } catch (e) {
    bridge.toast(phaseT("notKept", { error: String((e as Error)?.message ?? e) }));
  }
}
const phases = makePhases({
  root: () => bridge.diskRoot(),
  read: (root) => autoProjectGateway.phase(root),
  quiet: () => !agentChat().available() || autoProject.busy() || codevSessions.slots().some((s) => s.selected && s.running),
  show: (s) => showPhase(phaseT, s),
  showStart: (s) => showStart(startT, s, startBusy),
  clear: clearPhase,
  start: (phase) => void codevSessions.phase(phaseCommand(phaseT, phase)),
  moved: () => bridge.toast(phaseT("moved")),
  later: (f) => void setTimeout(f, 300),
});
if (bridge.isDesktop()) document.addEventListener("dx:workspace", () => phases.refresh());
/* ADR-0024 N5: o arranque, entre o Project criado e a primeira issue: cada botão resolve uma das cinco condições */
const startT = translator(CODEV_START_MESSAGES);
let startBusy: "template" | "run" | null = null;
const projectStart = makeStart({
  ...autoProjectGateway.start,
  root: () => bridge.diskRoot(),
  read: async (root) => (await autoProjectGateway.phase(root))?.start ?? null,
  quiet: () => autoProject.busy() || codevSessions.slots().some((s) => s.selected && s.running),
  approve: (a) => requestApproval(a),
  propose: () => void codevSessions.phase(startT("proposeAsk")),
  workOn: (key) => void services.project?.workOn(key),
  openScm: () => bridge.goToPane("scm"),
  flush: () => bridge.flushSave(),
  reload: async () => {
    await bridge.reloadDisk();
    services.project?.refresh();
  },
  busy: (what) => {
    if (startBusy === what) return;
    startBusy = what;
    if (what) phases.refresh();
  },
  refresh: () => phases.refresh(),
  say: {
    moved: () => bridge.toast(startT("moved")),
    over: () => bridge.toast(startT("over")),
    failed: (error) => bridge.toast(error),
    problem: (text) => bridge.toast(text),
  },
  text: startAsks(startT),
});

/** A conversa à vista. */
const agentChat = (): ReturnType<typeof makeAgentChat> => codevSessions.current();
sessionOf = () => codevSessions.sessionId();
stopTurn = () => agentChat().cancel();
/** A faixa «Co-Devs» por cima da conversa (só com mais de uma sessão). */
export const codevsView = makeCodevsView(codevSessions, agentMapStore, {
  worktrees,
  // fase 4: o painel «Rever e integrar» (features/integration avalia depois: lê-se no acto)
  ...(bridge.isDesktop() ? { integrate: (key: string, project?: string) => services.integration?.open(key, project) } : {}),
  pick: (ph, items) => bridge.palette("", { ph, items: items.map((i) => ({ l: i.label, d: i.detail, run: i.run })) }),
  now: () => Date.now(),
  every: (ms, f) => {
    const id = setInterval(f, ms);
    return () => clearInterval(id);
  },
});

/* Multi Co-Dev (fase 4): o painel de revisão corre o revisor com o provedor e o modelo do Co-Dev, e fecha a sessão
   de uma issue integrada (as reservas voltam e a worktree sai se estiver limpa — as regras da fase 3) */
/** ADR-0010 C2: quem faz a revisão que está a ser pedida, quando o Revisor escolhido não está pronto (`""`: o modelo
 *  com chave; `undefined`: o das Definições) */
let reviewOnce: string | undefined;
services.codevReview = {
  ready: async () => {
    reviewOnce = undefined;
    const wanted = bridge.isDesktop() ? parsePlanChoice(bridge.reviewEngine()) : "";
    if (!wanted || wanted === PLAN_MODEL) return true;
    try {
      const got = await roleChoice.resolve("review", wanted);
      if (got !== wanted) reviewOnce = got ?? "";
      return true;
    } catch (e) {
      bridge.toast(e instanceof Error ? e.message : String(e));
      return false;
    }
  },
  reviewer: () => {
    const p = bridge.providers() as unknown as Record<string, { model?: string }>;
    const provider = bridge.monolith.activeProvider;
    // ADR-0010 G2c: o papel Revisor num agente da conta (instalado, no desktop) revê em vez do modelo com chave
    const account = bridge.isDesktop() ? reviewerAgent(reviewOnce ?? parsePlanChoice(bridge.reviewEngine()), installedAccount) : null;
    return { provider, model: p[provider]?.model || "", ...(account ? { account } : {}) };
  },
  closeSession: (session) => {
    const slot = codevSessions.slots().find((s) => s.session === session);
    if (!slot) return false;
    codevSessions.close(slot.id);
    return true;
  },
  tellSession: (session, message) => codevSessions.tell(session, message),
};

/* ADR-0017 D2: na app desktop sem pasta aberta, o Co-Dev cria e abre a pasta do projecto sozinho e a conversa continua
   no agente v2 (nunca recua em silêncio para o chat sem ferramentas por falta de uma pasta) */
const autoProjectT = translator(CODEV_AUTO_PROJECT_MESSAGES);
let triageCard: AutoProjectStatus | null = null;
const autoProject = makeAutoProject({
  intent: (request, context) => autoProjectGateway.intent(request, context, bridge.monolith.activeProvider, activeModel() || null),
  create: (name, files, request) => autoProjectGateway.create(name, files, request),
  open: (dir) => autoProjectGateway.open(dir),
  ready: () => agentChat().available(),
  files: () => bridge.files(),
  root: () => bridge.root(),
  history: () => bridge.chat(),
  user: (q) => userBubble(q),
  status: () => (triageCard = autoProjectStatus(autoProjectT)),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
});
/** ADR-0024 N3: o último projecto que nasceu de um pedido, para a pessoa lhe mudar o tamanho. */
let sized: { request: string; dir: string; size: ChosenSize; card: AutoProjectStatus | null } | null = null;
let resizing = false;
/** As imagens do que se escreveu com a pergunta do tamanho à espera. */
const moreImages: AgentImage[] = [];
const allImages = (first?: AgentImage[]): AgentImage[] | undefined => {
  const all = [...(first ?? []), ...moreImages.splice(0)];
  return all.length ? all : undefined;
};
const startedAs = (request: string, dir: string, size: ChosenSize | null): ChosenSize => {
  sized?.card?.triage(null); // the buttons of an older card would change this project
  sized = size ? { request, dir: bridge.diskRoot() ?? dir, size, card: triageCard } : null;
  return size ?? "small";
};
/** Os botões do cartão: respondem à pergunta, ou mudam o que já começou — o turno em curso pára e o pedido inteiro
 *  recomeça pelo outro caminho, na mesma conversa. */
const projectSize = async (size: ChosenSize): Promise<void> => {
  if (autoProject.choose(size) || !sized || resizing || size === sized.size) return;
  const at = sized;
  if (bridge.diskRoot() !== at.dir) return void bridge.toast(autoProjectT("sizeElsewhere", { dir: at.dir }));
  resizing = true;
  try {
    const running = (): boolean => codevSessions.slots().some((s) => s.selected && s.running);
    if (running()) agentChat().cancel();
    for (let t = 0; t < 100 && running(); t++) await new Promise((r) => setTimeout(r, 100));
    if (running()) return void bridge.toast(autoProjectT("sizeStuck"));
    at.size = size;
    at.card?.triage({ how: "chosen", size, reason: "" });
  } finally {
    resizing = false;
  }
  await agentChat().send(autoProjectT(size === "product" ? "changedProduct" : "changedSmall"), undefined, { text: resized(at.request, size), own: true });
};
/** Só falta a pasta: o resto (desktop, fornecedor com agente, o agente v2 ligado) está lá. */
const onlyFolderMissing = (): boolean => codevGateway.missing?.() === "folder";

/** ADR-0017: a `/comando` que precisa do agente e não tem pasta → cria-a e volta a correr o comando (`rerun`).
 *  `false` quando falta outra coisa que a pasta (quem chama diz porquê). */
const autoProjectCommand = (q: string, rerun: () => void): boolean => {
  // ADR-0010: with an agent of the person's account, the project is not made by a keyed model — `whyNot` asks for the folder;
  // `/project` needs the open project: why not, said
  if (!onlyFolderMissing() || accountEngine() || !mayCreateFolder(q)) return false;
  void autoProject.prepare(q, { showUser: false }).then((r) => {
    if (r.kind === "opened") rerun();
  });
  return true;
};

const aside = makeAside();

/** Conversa livre: o agente v2 quando disponível (desktop + pasta real + Claude/Codex/
 *  Gemini/Ollama), senão o harness antigo (protótipo, a flag `dx2.codevLegacy`, ou um modelo
 *  sem tool calling nativo — descoberto no 1.º pedido, a mensagem é reenviada por aqui). Sem pasta
 *  aberta na app desktop, o Co-Dev cria-a primeiro (ADR-0017). */
const chat = async (q: string, images?: AgentImage[]): Promise<void> => {
  const c = agentChat();
  // N3: the size of a new project is being asked: this is more of the request
  if (autoProject.add(q)) return void moreImages.push(...(images ?? []));
  // D4: with a folder open, «create a new project…» makes it beside and the conversation moves to it
  if (c.available() && wantsNewProject(q)) {
    const r = await newProjectBeside(q);
    if (r.kind === "opened") {
      await agentChat().send(q, allImages(images), { echoed: true, text: besideContext(r.request, r.made, r.previous, startedAs(r.request, r.made.dir, r.size)) });
      return;
    }
    if (r.kind !== "question") return; // failed, busy or Co-Devs still working (the card says why)
    if (await agentChat().send(q, images, { echoed: true })) return; // not a new project after all: here
    return liveChat(q, { echoed: true });
  }
  // ADR-0010: an agent of the person's account and no folder — the intent and the old chat need an API key: ask for the folder
  if (!c.available() && reasonFor(c.missing() ?? "browser", accountEngine()) === "accountFolder") {
    userBubble(q);
    notice.first("accountFolder");
    chatCard("co-dev", engineReasonHtml(reasonT, "accountFolder", reasonParams()));
    return;
  }
  if (!c.available() && onlyFolderMissing()) {
    // `/reverse`, `/compact`, `/mcp` come this way: with no folder there is nothing for them to work on, and none is made
    if (!mayCreateFolder(q)) {
      userBubble(q);
      notice.first("folder");
      chatCard("co-dev", engineReasonHtml(reasonT, "folder", { ...reasonParams(), command: q.trim().split(/\s/)[0] }));
      return;
    }
    moreImages.length = 0;
    const r = await autoProject.prepare(q, { showUser: true });
    if (r.kind === "opened") {
      aside.take(q); // already in the history
      await agentChat().send(q, allImages(images), { echoed: true, text: continuation(r.request, r.made, r.history, startedAs(r.request, r.made.dir, r.size)) });
      return;
    }
    if (r.kind === "question") {
      // a pergunta solta: respondida sem criar nada — e, uma vez por conversa, que não há pasta aberta (com o botão)
      if (notice.first("folder")) chatCard("co-dev", engineReasonHtml(reasonT, "folder", reasonParams()));
      return liveChat(q, { echoed: true });
    }
    return; // falhou (o cartão diz porquê) ou já há uma a preparar
  }
  // H5c: images go only to the agent v2 (the old harness is text): said, and the text goes on
  if (!c.available()) {
    if (images?.length) bridge.toast(imageCopy("imagesNeedAgent"));
    // D3: never in silence — the first time in this conversation, why there are no tools and what solves it
    const r = c.missing();
    if (!r || !notice.first(r)) return liveChat(q);
    userBubble(q);
    chatCard("co-dev", engineReasonHtml(reasonT, r, reasonParams()));
    return liveChat(q, { echoed: true });
  }
  const text = aside.take(q);
  if (await (text ? c.send(q, images, { text }) : c.send(q, images))) return;
  notice.first("tools"); // the agent said the model has no tools (`noNativeTools`)
  return liveChat(q, { echoed: true }); // o agente já mostrou a mensagem
};

/** ADR-0017 D4: o projecto novo ao lado da pasta aberta. Nunca com Co-Devs a trabalhar nela (abrir outra pasta
 *  tirava-lhes o chão): o cartão diz quantos e nada se cria. */
const newProjectBeside = async (
  q: string,
): Promise<
  | { kind: "opened"; made: CreatedProject; previous: string; size: ChosenSize | null; request: string }
  | { kind: "question" | "failed" | "busy" | "working" | "left" }
> => {
  const previous = bridge.diskRoot() ?? "";
  const atWork = (): number => codevSessions.slots().filter((s) => s.running).length;
  const working = atWork();
  if (working) {
    userBubble(q);
    chatCard("co-dev", `<div class="cdv-auto-project">${autoProjectT("busyBeside", { n: working, previous: esc(previous) })}</div>`);
    return { kind: "working" };
  }
  await bridge.flushSave().catch(() => undefined); // what the editor shows is on disk before the folder changes
  moreImages.length = 0;
  const r = await autoProject.prepare(q, { showUser: true, beside: previous, blocked: () => atWork() > 0 });
  return r.kind === "opened" ? { kind: "opened", made: r.made, previous, size: r.size, request: r.request } : { kind: r.kind };
};

/* ADR-0017 D3: nunca em silêncio — a razão por que o Co-Dev responde sem ferramentas, uma vez por conversa, com a acção
   que a resolve; o `/project` sem backlog manda ao `/backlog`; a pasta dos projectos nas Definições */
const reasonT = translator(CODEV_ENGINE_REASON_MESSAGES);
const notice = makeNoticeOnce();
const reasonParams = (): { provider: string; model: string } => {
  const k = bridge.monolith.activeProvider;
  const p = (bridge.providers() as unknown as Record<string, { name?: string }>)[k];
  return { provider: p?.name || k, model: activeModel() || k };
};
/** `.dxtutor/backlog.json` no FS da página ou, se a página ainda não o releu, no disco. */
const hasBacklogDraft = async (): Promise<boolean> => {
  if (bridge.files()[bridge.root() + BACKLOG_DRAFT]) return true;
  const disk = bridge.diskRoot();
  return disk ? autoProjectGateway.fileExists(`${disk.replace(/[\\/]+$/, "")}/${BACKLOG_DRAFT}`) : true;
};
const backlogOrDraftFirst = async (q: string): Promise<boolean> => {
  if (backlogCommand(q) === "project" && !(await hasBacklogDraft())) {
    userBubble(q);
    chatCard("co-dev", projectNeedsBacklogHtml(reasonT, BACKLOG_DRAFT));
    return true;
  }
  return codevSessions.backlog(q);
};
/** A secção das Definições (só no desktop): lê a pasta dos projectos e redesenha-se depois de mudar. */
const projectsHomeSection = (host: HTMLElement): void => {
  if (!bridge.isDesktop()) return;
  const draw = (home: Parameters<typeof projectsHomeHtml>[1]): void => {
    host.innerHTML = projectsHomeHtml(reasonT, home);
  };
  draw(null);
  void autoProjectGateway.home().then(draw, () => draw(null));
};
const redrawProjectsHome = (): void => {
  const host = document.querySelector<HTMLElement>(".cdv-projects-home-host");
  if (host) projectsHomeSection(host);
};

/* ───── the wired engine (codev.ts publishes these onto window) ───── */
export const codevEngine = {
  doTool: doTool as (t: RuntimeTool, host: ToolHost, role?: string, signal?: AbortSignal) => Promise<unknown>,
  liveChat,
  chat,
  /** A modebar mudou: vale para todas as sessões abertas (o modo é um só). */
  agentModeChanged: (mode: string): void => codevSessions.chats().forEach((c) => c.modeChanged(mode)),
  /** A question answered beside the agent: kept for the old chat and for the agent's next message. */
  remember: (q: string, a: string): void => {
    bridge.chat().push({ role: "user", content: q }, { role: "assistant", content: a });
    aside.add(q, a);
  },
  conversation: aside.conversation,
  agentReset: (): void => {
    aside.reset();
    notice.reset();
    codevSessions.resetCurrent();
    phases.refresh(); // «New conversation» empties the chat: the proposal comes back
  },
  /** `/retomar`: lista e retoma uma conversa anterior do agente v2 (se disponível). */
  agentResume: (): Promise<void> | null => (agentChat().available() ? agentChat().resumeMenu() : null),
  /** `/plano <pedido>` e `/reverter` (agente v2). */
  agentPlan: (q: string): Promise<void> | null => (agentChat().available() ? agentChat().plan(q) : null),
  agentRewind: (): Promise<void> | null => (agentChat().available() ? agentChat().rewindMenu() : null),
  agentCommands: (): Promise<void> | null => (agentChat().available() ? agentChat().commandsMenu() : null),
  /** Board (opção 2): a issue vai ao agente em modo plano. `null` se o agente v2 não está disponível. */
  agentAvailable: (): boolean => agentChat().available(),
  /** H7: a message written while the visible conversation's turn runs enters it. */
  agentInterject: (q: string): Promise<boolean> => (agentChat().available() ? agentChat().interject(q) : Promise.resolve(false)),
  /** Whether that turn takes them: the account agents have no message in the middle of a turn (the ACP has none), so the
   *  composer says «queue». Before the session opens, the answer is the chosen engine's. */
  agentTakesMessages: (): boolean => {
    const s = agentChat().sessionId();
    return agentChat().available() && !(s ? acpEngine.owns(s) : accountName() !== null);
  },
  /** F4: «Work on it with Co-Dev» sends the issue's exact prompt (from `project_issue_prompt`). Multi Co-Dev
   *  (phase 2): another issue opens another session — only when its scope overlaps no running issue's. */
  agentIssue: (r: { key: string; text: string; scope: string[]; template: string; project?: string }): Promise<boolean> | null =>
    agentChat().available() || issueOnAccount() ? codevSessions.issue(r) : null,
  /** `/backlog <contexto>` and `/project <contexto>` (toolset 11): a backlog session. `null` without the agent v2. */
  agentBacklog: (q: string): Promise<boolean> | null => (agentChat().available() ? backlogOrDraftFirst(q) : null),
  /** `/debug <symptom>` (A1, toolset 22): a debugging session with the real debugger. `null` without the agent v2. */
  agentDebug: (q: string): Promise<boolean> | null => (agentChat().available() ? codevSessions.debug(q) : null),
  /** ADR-0020 L3: a `/debug` asked from the debugger, never over a conversation that is going on. */
  agentInvestigate: (q: string): Promise<boolean> | null => (agentChat().available() ? codevSessions.investigate(q) : null),
  /** `/pricing <context>` (A2, toolset 23): a pricing session. `null` without the agent v2. */
  agentPricing: (q: string): Promise<boolean> | null => (agentChat().available() ? codevSessions.pricing(q) : null),
  /** `/workflow <request>` (ADR-0022): a conversation that draws the workflows. `null` without the agent v2. */
  agentWorkflow: (q: string): Promise<boolean> | null => (agentChat().available() ? codevSessions.workflow(q) : null),
  /** ADR-0017: a `/comando` sem pasta aberta → o Co-Dev cria a pasta do projecto e volta a correr o comando. */
  autoProject: autoProjectCommand,
  /** ADR-0017: the first half of the chat path with no folder open (decide, make, open) — the self-test proves it in
   *  the real app without running a model turn. */
  autoPrepare: (q: string) => autoProject.prepare(q, { showUser: true }),
  /** ADR-0017 D4: the first half of «a new project» with a folder open (make it beside, open it) — for the self-test. */
  besidePrepare: (q: string) => newProjectBeside(q),
  /** ADR-0024 N3: «Small» / «Product» in the card of a new project. */
  projectSize: (size: string): void => void (size === "small" || size === "product" ? projectSize(size) : undefined),
  /** ADR-0024 N4: the button that starts the next phase of the project. */
  projectPhase: (phase: string): Promise<void> => phases.start(phase),
  /** ADR-0024 N5: a button of the project's start card. */
  projectStart: (on: string): Promise<void> => projectStart.run(on),
  /** ADR-0024 N4: what the person answered goes to the project's brief — the self-test proves it with no model turn. */
  keepAnswers,
  /** D3: a `/comando` que precisa do agente e não o tem: o que faz e porque não corre aqui, com a acção. */
  whyNot: (command: string): string => {
    const r = reasonFor(agentChat().missing() ?? "browser", accountEngine());
    notice.first(r);
    return engineReasonHtml(reasonT, r, { ...reasonParams(), command });
  },
  /** D3: o botão da razão — ligar o agente ou abrir uma pasta (escolher o modelo é do resíduo: `pickModel`). */
  fixEngine: (on: string, pickModel: () => void): void => {
    const r = parseEngineReason(on);
    if (r === "provider" || r === "tools") pickModel();
    else if (r === "legacy") {
      bridge.enableAgentV2();
      bridge.toast(reasonT("agentOn"));
    } else if (r === "folder" || r === "accountFolder") void bridge.pickAndOpenFolder();
  },
  /** D3: «Escrever /backlog» — o texto no compositor, para a pessoa acrescentar o contexto. */
  prefill: (text: string): void => composerAsk(text, [], false),
  /** D3: a pasta dos projectos nas Definições (o host é preenchido de forma assíncrona; só no desktop). */
  projectsHome: projectsHomeSection,
  pickProjectsHome: (): void => void autoProjectGateway.pickHome().then((ok) => ok && redrawProjectsHome()),
  resetProjectsHome: (): void => {
    autoProjectGateway.resetHome();
    redrawProjectsHome();
  },
  /** ADR-0010 A2: o interruptor «Agentes da tua conta (experimental)» das Definições (só no desktop). */
  acpSettings: acpSettingsSection,
  toggleAcp: (on: boolean): void => {
    bridge.setAcpEngineOn(on);
    const host = document.querySelector<HTMLElement>(".cdv-acp-engine-host");
    if (host) acpSettingsSection(host);
  },
  /** o compositor: os agentes da conta e a escolha */
  account: accountChoices,
  selectAccount,
  useAccount,
  chooseAccountOption,
  askAccountOptions,
  /** ADR-0010 G1: quem faz cada papel (as Definições): o Coder é a mesma escolha do chip; o Planner, a sua */
  setRole: (role: "code" | "plan" | "issue" | "review", value: string): void => {
    const account = parsePlanChoice(value) === "model" ? "" : parsePlanChoice(value);
    if (role === "code") bridge.setCodevEngine(value);
    else if (role === "plan") bridge.setPlanEngine(parsePlanChoice(value));
    else if (role === "review") bridge.setReviewEngine(account);
    else bridge.setIssueEngine(account);
    reviewOnce = undefined;
    drawAcpSettings();
    refreshComposer();
  },
};

/* the proposals of `/backlog` and `/project` go to the conversation of the session that made them */
subscribeBacklogProposals((p) => {
  if (!codevSessions.showProposal(p)) codevSessions.current().showProposal(p);
});
/* the card's buttons: the draft opens in the editor; creating the Project and handing it an issue are the
   Project's (it evaluates after this module: read at click time) */
bindBacklogActions({
  openFile: (rel) => void bridge.reloadDisk().then(() => bridge.openPath(bridge.root() + rel)),
  prefill: (text) => composerAsk(text, [], false),
  create: async (o) => {
    const made = services.project ? await services.project.createFromBacklog(o) : null;
    phases.refresh();
    return made;
  },
  openProject: () => services.project?.openProject("backlog"),
  workOn: (key) => void services.project?.workOn(key),
});

/* H7: an MCP server of a session asks the person for values in the middle of a call — a form at a time; the answer
   is checked again in Rust and goes only to that server */
const elicitT = translator(ELICIT_MESSAGES);
const elicit = makeElicit({
  show: (form, decide) => showElicitForm(form, elicitT, decide),
  reply: (form, action, content) => elicitGateway.reply(bridge.root(), form, action, content),
  failed: (error) => elicitT("failed", { error }),
});
/* as perguntas de um agente da conta (o `AskUserQuestion` do Claude Code) são um cartão na conversa dele; o que não é
   só escolhas, ou não tem conversa aberta, fica no diálogo */
function askInConversation(f: ElicitForm): boolean {
  const asked = f.session && isAcpSession(f.session) ? formQuestions(f) : null;
  if (!f.session || !asked) return false;
  return codevSessions.askForm(f.session, { who: f.server, ...asked }, async (a) => {
    try {
      await elicitGateway.reply(bridge.root(), f, a ? "accept" : "decline", a ? answerContent(asked.questions, a) : undefined);
      if (a) void keepAnswers(answerPairs(asked.questions, a));
      return null;
    } catch (e) {
      return elicitT("failed", { error: String((e as Error)?.message ?? e) });
    }
  });
}
if (elicitGateway.available()) void elicitGateway.subscribe((f) => { if (!askInConversation(f)) elicit.ask(f); }).catch(() => undefined);

/* ───── low-level transcript/run-control helpers, shared with board.ts ───── */
export {
  scrollMsgs,
  user,
  card,
  phase,
  md,
  beat,
  runState,
  runLabel,
  agCtl,
  ask,
  tl,
  ctxPill,
} from "./ui/chat-view";
