/* ═══════════ Co-Dev — use case: the harness view (docs/v2/UI-AUDIT.md item 11, phase A3) ═══════════
   What the «Co-Dev run» tab shows and does: the run of the agent (plan with files and lines,
   tasks, sub-agents, context used, the last turn's report — folded from the real events), the
   session's checkpoints with «Rewind to here» (files, or files and conversation), the
   project's permission rules (the same `.dxtutor/permissions.json` the approvals write) and
   the project's MCP servers, hooks, commands and skills. No DOM, no window. */

import type { AgentGateway } from "./ports";
import { integrityTrustKind, type AgentEvent, type Checkpoint, type ExtensionsStatus, type IntegrityReport, type McpPendingChange, type Permissions, type TrustAsk, type TrustKind } from "../domain/agent-events";
import { initialRun, reduceRun, turnStarted, type RunState } from "../domain/run-state";
import { ptCopy, type CodevCopy } from "./messages";
import { loadsOf, type FetchedPlugin, type PluginList, type PluginOffer } from "../domain/plugins";

export interface HarnessDeps {
  gateway: Pick<AgentGateway, "available" | "checkpoints" | "noRewind" | "rewind" | "permissions" | "savePermissions" | "extensions" | "trust" | "mcpSignIn" | "mcpSignOut" | "mcpApproveTool" | "plugins" | "pluginFetch" | "pluginInstall" | "pluginRemove">;
  /** The open agent session, if any. */
  session(): string | null;
  root(): string;
  reloadFromDisk(): Promise<void>;
  /** Opens a project file (relative path) at a line. */
  open(path: string, line?: number): void;
  confirm(message: string): Promise<boolean>;
  notify(message: string): void;
  /** Os textos para o humano na língua da interface (`./messages`); sem ela, os de antes (português). */
  copy?: CodevCopy;
  /** The shared approval dialog (`app/approval.ts`, structural type): approving a changed MCP tool, trusting what
   *  the integrity scan found something in (S1). */
  approve?(req: HarnessApproval): Promise<{ approved: boolean; reason?: string }>;
}

/** What the approval dialog shows (the same shape as `app/approval.ts`'s request). */
export interface HarnessApproval {
  title: string;
  command: string;
  scope?: string;
  destructive?: boolean;
  reasonRequired?: boolean;
  list?: { heading: string; items: string[]; note?: string };
}

export interface HarnessState {
  run: RunState;
  checkpoints: Checkpoint[];
  /** why this conversation never has checkpoints, and what to use instead (an agent of the person's account) */
  noRewind?: string | null;
  permissions: Permissions | null;
  extensions: ExtensionsStatus | null;
  available: boolean;
  /** H7: the person's plugins (null: not read yet, or a backend without them) */
  plugins?: PluginList | null;
  /** H7: a marketplace just fetched — its plugins to pick from */
  offers?: { source: string; name: string; plugins: PluginOffer[] } | null;
}

export function makeHarness(deps: HarnessDeps) {
  const copy = deps.copy ?? ptCopy;
  let st: HarnessState = { run: initialRun(), checkpoints: [], permissions: null, extensions: null, available: false };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<HarnessState>): void => {
    st = { ...st, ...patch };
    listeners.forEach((f) => f());
  };
  const err = (e: unknown): void => deps.notify(e instanceof Error ? e.message : String(e));

  async function refreshCheckpoints(): Promise<void> {
    const s = deps.session();
    if (!s) return set({ checkpoints: [], noRewind: null });
    try {
      const never = deps.gateway.noRewind?.(s) ?? null;
      if (never) return set({ checkpoints: [], noRewind: never });
      set({ noRewind: null, checkpoints: await deps.gateway.checkpoints(s) });
    } catch (e) {
      err(e);
    }
  }

  async function refreshExtensions(): Promise<void> {
    try {
      set({ extensions: await deps.gateway.extensions(deps.root()) });
    } catch (e) {
      err(e);
    }
  }

  async function refreshPlugins(): Promise<void> {
    if (!deps.gateway.plugins) return;
    try {
      set({ plugins: await deps.gateway.plugins() });
    } catch (e) {
      err(e);
    }
  }

  /** H7: what was fetched — a marketplace's list, or a plugin reviewed in the approval dialog and installed. */
  async function fetchPlugin(source: string, path: string | null, ref: string | null = null): Promise<void> {
    const src = source.trim();
    if (!src) return deps.notify(copy("pluginSourceMissing"));
    if (!deps.gateway.pluginFetch || !deps.gateway.pluginInstall || !deps.approve) return;
    let f: FetchedPlugin;
    try {
      f = await deps.gateway.pluginFetch(deps.root(), src, path, ref);
    } catch (e) {
      return err(e);
    }
    if (f.kind === "marketplace") {
      set({ offers: { source: f.source || src, name: f.name, plugins: f.plugins } });
      return deps.notify(copy("pluginMarketplace", { name: f.name || src, n: f.plugins.length }));
    }
    const d = await deps.approve(pluginApproval(f, copy));
    if (!d.approved || !f.report.fingerprint) return;
    try {
      await deps.gateway.pluginInstall(deps.root(), f.staging, f.report.fingerprint, d.reason?.trim() || null);
      set({ offers: null });
      deps.notify(copy("pluginInstalled", { name: f.name }));
    } catch (e) {
      err(e);
    }
    await Promise.all([refreshPlugins(), refreshExtensions()]);
  }

  async function refresh(): Promise<void> {
    const available = deps.gateway.available();
    set({ available });
    if (!available) return;
    const root = deps.root();
    await Promise.all([
      refreshCheckpoints(),
      deps.gateway.permissions(root).then((p) => set({ permissions: p }), err),
      deps.gateway.extensions(root).then((x) => set({ extensions: x }), err),
      refreshPlugins(),
    ]);
  }

  return {
    state: (): HarnessState => st,
    onChange(f: () => void): () => void {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    event(_s: string, e: AgentEvent): void {
      set({ run: reduceRun(st.run, e) });
      if (e.kind === "checkpoint" || e.kind === "done") void refreshCheckpoints();
    },
    turnStarted(): void {
      set({ run: turnStarted(st.run) });
    },
    refresh,
    /** «Rewind to here»: the files (and with `conversation`, the conversation) go back. */
    async rewind(id: number, conversation: boolean): Promise<void> {
      const s = deps.session();
      if (!s) return;
      const what = copy(conversation ? "rewindAll" : "rewindFiles");
      if (!await deps.confirm(copy("rewindConfirm", { what, id }))) return;
      try {
        const msg = await deps.gateway.rewind(s, id, conversation);
        await deps.reloadFromDisk().catch(() => undefined);
        deps.notify(msg.charAt(0).toUpperCase() + msg.slice(1));
        await refreshCheckpoints();
      } catch (e) {
        err(e);
      }
    },
    /** Saves the project's rules (one per line in the panel) and applies them to open sessions. */
    async savePermissions(allow: string[], deny: string[]): Promise<void> {
      const clean = (v: string[]) => v.map((r) => r.trim()).filter(Boolean);
      try {
        await deps.gateway.savePermissions(deps.root(), { allow: clean(allow), deny: clean(deny) });
        set({ permissions: await deps.gateway.permissions(deps.root()) });
        deps.notify(copy("permsSaved"));
      } catch (e) {
        err(e);
      }
    },
    /** Trusts a project file, skill or command as it is. What the integrity scan found something in goes through
     *  the approval dialog with the findings (a reason when one is high, sent with the fingerprint reviewed). */
    async trust(kind: TrustKind): Promise<void> {
      const report = st.extensions?.integrity?.find((r) => integrityTrustKind(r) === kind);
      let ask: TrustAsk | undefined;
      if (report && (report.findings.length || report.withheld)) {
        if (!deps.approve) return;
        const d = await deps.approve(integrityApproval(report, copy));
        if (!d.approved) return;
        ask = { reason: d.reason?.trim() || undefined, fingerprint: report.fingerprint };
      } else if (kind.startsWith("skill:") || kind.startsWith("command:") || kind.startsWith("agent:")) {
        return; // nothing to review: they load without a trust
      } else if (!await deps.confirm(copy(kind === "hooks" ? "trustHooksConfirm" : kind === "mcp" ? "trustMcpConfirm" : kind === "llm" ? "trustLlmConfirm" : kind === "permissions" ? "trustPermissionsConfirm" : "trustSandboxConfirm"))) return;
      try {
        await (ask ? deps.gateway.trust(deps.root(), kind, ask) : deps.gateway.trust(deps.root(), kind));
        set({ extensions: await deps.gateway.extensions(deps.root()), ...(kind === "permissions" ? { permissions: await deps.gateway.permissions(deps.root()) } : {}) });
        deps.notify(copy("trustedNext"));
      } catch (e) {
        err(e);
      }
    },
    /** Signs in to a remote MCP server (the browser opens; the backend audits it and keeps the tokens). */
    async mcpSignIn(server: string): Promise<void> {
      if (!deps.gateway.mcpSignIn) return;
      deps.notify(copy("mcpSigningIn", { server }));
      try {
        await deps.gateway.mcpSignIn(deps.root(), server);
        deps.notify(copy("mcpSignedIn", { server }));
      } catch (e) {
        err(e);
      }
      await refreshExtensions();
    },
    async mcpSignOut(server: string): Promise<void> {
      if (!deps.gateway.mcpSignOut || !await deps.confirm(copy("mcpSignOutConfirm", { server }))) return;
      try {
        await deps.gateway.mcpSignOut(deps.root(), server);
        deps.notify(copy("mcpSignedOut", { server }));
      } catch (e) {
        err(e);
      }
      await refreshExtensions();
    },
    /** «Review changes»: the old and the new definitions in the approval dialog; approved, the backend pins
     *  the new one (only that one: the hash the human saw). */
    async mcpReview(server: string, tool: string): Promise<void> {
      const s = st.extensions?.mcpDetails?.find((x) => x.name === server);
      const change = s?.pending.find((c) => c.tool === tool);
      if (!change || !deps.approve || !deps.gateway.mcpApproveTool) return;
      const d = await deps.approve(mcpApproval(server, change, copy));
      if (!d.approved) return;
      try {
        await deps.gateway.mcpApproveTool(deps.root(), server, tool, change.new.hash);
        deps.notify(copy("mcpApproved", { tool }));
      } catch (e) {
        err(e);
      }
      await refreshExtensions();
    },
    /** H7: fetches a plugin from `owner/repo` or an https:// git URL (a marketplace lists its plugins). */
    pluginFetch: (source: string): Promise<void> => fetchPlugin(source, null),
    /** H7: fetches one plugin of the marketplace just listed (by its place in the list): its folder there, or its
     * own repository. */
    pluginOffer: (index: number): Promise<void> => {
      const o = st.offers?.plugins[index];
      if (!st.offers || !o || !o.supported) return Promise.resolve();
      return fetchPlugin(o.url ?? st.offers.source, o.path, o.ref);
    },
    async pluginRemove(name: string): Promise<void> {
      if (!deps.gateway.pluginRemove || !await deps.confirm(copy("pluginRemoveConfirm", { name }))) return;
      try {
        if (await deps.gateway.pluginRemove(deps.root(), name)) deps.notify(copy("pluginRemoved", { name }));
      } catch (e) {
        err(e);
      }
      await Promise.all([refreshPlugins(), refreshExtensions()]);
    },
    open: (path: string, line?: number): void => deps.open(path, line),
  };
}

/** H7: the approval request of installing a plugin: what loads, what is left out, the files reviewed and every
 *  finding; a reason when one is high (the backend requires it too). */
export function pluginApproval(f: Extract<FetchedPlugin, { kind: "plugin" }>, copy: CodevCopy): HarnessApproval {
  const r = f.report;
  const high = r.findings.filter((x) => x.severity === "high").length;
  const items = r.findings.slice(0, MAX_LISTED).map((x) =>
    copy("integrityItem", { severity: x.severity, category: x.category, file: x.file, line: x.line, excerpt: x.excerpt }),
  );
  if (r.findings.length > MAX_LISTED) items.push(`… +${r.findings.length - MAX_LISTED}`);
  const loads = loadsOf(f.name, f.contents);
  const note = [copy("pluginNote"), f.replaces ? copy("pluginReplaces") : ""].filter(Boolean).join(" ");
  return {
    title: copy("pluginInstallTitle", { name: f.name, version: f.version ? ` ${f.version}` : "" }),
    command: copy("pluginInstallCommand", {
      name: f.name,
      source: f.source,
      loads: loads.length ? loads.join(", ") : copy("pluginNothing"),
      ignored: f.contents.ignored.length ? f.contents.ignored.join(", ") : copy("pluginNothing"),
      files: [...r.files, ...r.unread].join(", "),
    }),
    destructive: high > 0,
    reasonRequired: high > 0,
    list: {
      heading: r.findings.length ? copy("pluginHeading", { high, medium: r.findings.length - high }) : copy("pluginClean"),
      items,
      note,
    },
  };
}

const pretty = (v: unknown): string => {
  try {
    return JSON.stringify(v, null, 2) ?? "null";
  } catch {
    return String(v);
  }
};

/** The approval request of a changed MCP tool: old vs new description and schema, the exact definition. */
export function mcpApproval(server: string, c: McpPendingChange, copy: CodevCopy): HarnessApproval {
  const items: string[] = [];
  if (c.old) {
    items.push(copy("mcpOldDesc", { text: c.old.description }));
    items.push(copy("mcpNewDesc", { text: c.new.description }));
    items.push(copy(pretty(c.old.inputSchema) === pretty(c.new.inputSchema) ? "mcpSchemaSame" : "mcpSchemaChanged"));
  } else {
    items.push(copy("mcpNewTool"));
    items.push(copy("mcpNewDesc", { text: c.new.description }));
  }
  return {
    title: copy("mcpApproveTitle", { tool: c.tool, server }),
    command: copy("mcpApproveCommand", { tool: c.tool, server, hash: c.new.hash, description: c.new.description, schema: pretty(c.new.inputSchema) }),
    list: { heading: copy("mcpOldVsNew"), items, note: copy("mcpApproveNote") },
  };
}

/** At most this many findings are listed in the dialog (the rest are counted). */
const MAX_LISTED = 40;

/** The approval request of trusting what the integrity scan found something in: every finding, a reason when one
 *  is high (the backend requires it too). */
export function integrityApproval(r: IntegrityReport, copy: CodevCopy): HarnessApproval {
  const high = r.findings.filter((f) => f.severity === "high").length;
  const what = copy(r.kind === "skill" ? "integritySkill" : r.kind === "command" ? "integrityCommandKind" : r.kind === "agent" ? "integrityAgentKind" : r.kind === "plugin" ? "integrityPluginKind" : r.kind === "hooks" ? "integrityHooks" : "integrityMcp");
  const items = r.findings.slice(0, MAX_LISTED).map((f) =>
    copy("integrityItem", { severity: f.severity, category: f.category, file: f.file, line: f.line, excerpt: f.excerpt }),
  );
  if (r.findings.length > MAX_LISTED) items.push(`… +${r.findings.length - MAX_LISTED}`);
  return {
    title: copy("integrityTitle", { what, name: r.name }),
    command: copy("integrityCommand", { key: r.key, files: [...r.files, ...r.unread].join(", ") }),
    destructive: high > 0,
    reasonRequired: high > 0,
    list: {
      heading: copy("integrityHeading", { high, medium: r.findings.length - high }),
      items,
      note: copy(high > 0 ? "integrityNoteHigh" : "integrityNote"),
    },
  };
}

export type HarnessUseCase = ReturnType<typeof makeHarness>;
