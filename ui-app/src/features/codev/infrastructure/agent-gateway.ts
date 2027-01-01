/* ═══════════ Co-Dev — adaptador: AgentGateway sobre o IPC (ADR-0003, F4) ═══════════
   Implementa a porta `AgentGateway` com o cliente tipado `platform/tauri/codev-agent`
   e estreita os payloads dos eventos pelo domínio (`parse*`). O estado do monólito
   (pasta real, provedor activo, flag do harness antigo) lê-se pelo `legacy-bridge`, o
   único sítio da feature que toca no window (regra A8). */

import { sentTuning } from "../domain/tuning";
import { translator } from "../../../app/i18n";
import { CODEV_ENGINE_MESSAGES } from "../application/messages";
import { parseTurnFile } from "../domain/turn-diff";
import { parseSubagentEvent } from "../domain/agent-map";
import { parseFetched, parsePlugins } from "../domain/plugins";
import * as ipc from "../../../platform/tauri/codev-agent";
import { pairState } from "../../../app/pair-state";
import { isDesktop } from "../../../platform/tauri/core";
import type { AgentGateway } from "../application/ports";
import { isAgentProvider, parseAgentError, parseAgentEvent, parseApproval, parseCheckpoints, parseExtensions, parseHistory, parsePermissions, parseSessions } from "../domain/agent-events";
import * as bridge from "./legacy-bridge";

const tuningArg = (): Pick<ipc.StartAgentArgs, "tuning"> => {
  const tuning = sentTuning(bridge.tuning());
  return tuning ? { tuning } : {};
};

export const agentGateway: AgentGateway = {
  available: () =>
    isDesktop() && !!bridge.diskRoot() && isAgentProvider(bridge.monolith.activeProvider) && bridge.agentV2Enabled(),
  missing: () =>
    !isDesktop()
      ? "browser"
      : !bridge.agentV2Enabled()
        ? "legacy"
        : !isAgentProvider(bridge.monolith.activeProvider)
          ? "provider"
          : !bridge.diskRoot()
            ? "folder"
            : null,
  start: (o) =>
    ipc.startAgent({
      root: o.root,
      provider: o.provider,
      model: o.model,
      effort: o.effort,
      testCmd: o.testCmd,
      lintCmd: o.lintCmd,
      mode: o.mode,
      resume: o.resume ?? null,
      reviewEdits: o.reviewEdits ?? false,
      issue: o.issue ?? null,
      architecture: o.architecture ?? false,
      backlog: o.backlog ?? false,
      project: o.project ?? null,
      ...(o.debug ? { debug: true } : {}),
      ...(o.pricing ? { pricing: true } : {}),
      ...(o.workflow ? { workflow: true } : {}),
      ...(o.worktree ? { worktree: true } : {}),
      // H7: the person's choice when the conversation starts (the backend keeps it only with the Claude provider)
      ...(bridge.webSearch() ? { webSearch: true } : {}),
      // H7: the person's choice in the composer; the backend keeps it only for Claude with a 1M model
      ...(o.provider === "claude" && bridge.longContext() ? { longContext: true } : {}),
      // the read-only sub-agents on the light model (the backend keeps it only when the provider has a lighter one)
      ...(bridge.lightSubagents() ? { lightSubagents: true } : {}),
      // Settings › Cost and performance: only what the person chose
      ...tuningArg(),
    }),
  review: (s, call, decisions) => ipc.reviewAgentHunks(s, call, decisions, pairState.driver()),
  override: (s, call, adr) => ipc.overrideAgentViolation(s, call, adr),
  sessions: async (root) => parseSessions(await ipc.listAgentSessions(root)),
  history: async (s) => parseHistory(await ipc.agentHistory(s)),
  setPlan: (s, on) => ipc.setAgentPlan(s, on),
  checkpoints: async (s) => parseCheckpoints(await ipc.listAgentCheckpoints(s)),
  rewind: (s, id, conversation) => ipc.rewindAgent(s, id, conversation ?? false),
  turnFile: async (s, cp, tree, path) => {
    const f = parseTurnFile(await ipc.agentTurnFile(s, cp, tree, path));
    if (!f) throw new Error("the turn's diff came back in a form the IDE does not know");
    return f;
  },
  permissions: async (root) => parsePermissions(await ipc.agentPermissions(root)),
  savePermissions: (root, rules) => ipc.saveAgentPermissions(root, rules),
  extensions: async (root) => parseExtensions(await ipc.agentExtensions(root)),
  trust: (root, kind, ask) => ipc.trustAgentFile(root, kind, ask),
  mcpSignIn: async (root, server) => void (await ipc.mcpSignIn(root, server)),
  mcpSignOut: (root, server) => ipc.mcpSignOut(root, server),
  mcpApproveTool: (root, server, tool, hash) => ipc.mcpApproveTool(root, server, tool, hash),
  plugins: async () => parsePlugins(await ipc.listPlugins()),
  pluginFetch: async (root, source, path, ref) => {
    const f = parseFetched(await ipc.fetchPlugin(root, source, path, ref ?? null));
    if (!f) throw new Error("the plugin came back in a form the IDE does not know");
    return f;
  },
  pluginInstall: async (root, staging, fingerprint, reason) => void (await ipc.installPlugin(root, staging, fingerprint, reason)),
  pluginRemove: (root, name) => ipc.removePlugin(root, name),
  send: (s, text, origin, images) => ipc.sendAgent(s, text, origin, images),
  approve: (s, id, allow, reason, remember) => ipc.approveAgent(s, id, allow, reason, remember, pairState.driver()),
  cancel: (s) => ipc.cancelAgent(s),
  interject: (s, text) => ipc.interjectAgent(s, text),
  setMode: (s, mode) => ipc.setAgentMode(s, mode),
  close: (s, keepWorktree) => ipc.closeAgent(s, keepWorktree),
  async subscribe(h) {
    const offs = await Promise.all([
      ipc.onAgentEvent((p) => {
        // a sub-agent's step is not an event of the turn: it goes to the card of its `task`
        const sub = p && typeof p === "object" && typeof (p as { session?: unknown }).session === "string" ? parseSubagentEvent((p as { event?: unknown }).event) : null;
        if (sub) return h.subagent?.((p as { session: string }).session, sub.call, sub.step);
        const m = parseAgentEvent(p);
        if (m) h.event(m.session, m.event);
      }),
      ipc.onAgentApproval((p) => {
        const m = parseApproval(p);
        if (m) h.approval(m.session, m.request);
      }),
      ipc.onAgentError((p) => {
        const m = parseAgentError(p, translator(CODEV_ENGINE_MESSAGES)("unknownError"));
        if (m) h.error(m.session, m.error);
      }),
    ]);
    return () => offs.forEach((off) => off());
  },
};
