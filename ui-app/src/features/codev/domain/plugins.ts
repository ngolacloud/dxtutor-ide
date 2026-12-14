/* ═══════════ Co-Dev — the person's plugins (H7), as the backend describes them ═══════════
   `codev_plugins` (installed), `codev_plugin_fetch` (a plugin to review, or a marketplace's list). PURE. */

import { parseIntegrity, type IntegrityReport } from "./agent-events";

export interface PluginContents {
  skills: string[];
  commands: string[];
  agents: string[];
  /** hooks, MCP servers, programs: present but never loaded */
  ignored: string[];
}

export interface InstalledPlugin {
  name: string;
  source: string;
  version: string | null;
  description: string;
  contents: PluginContents;
  /** its files are no longer the ones installed: not loaded */
  changed: boolean;
  reason: string | null;
}

export interface PluginList {
  dir: string | null;
  plugins: InstalledPlugin[];
}

export interface PluginOffer {
  name: string;
  description: string;
  /** another repository (null = the marketplace's own) */
  url: string | null;
  /** the folder in that repository (null = its top) */
  path: string | null;
  /** the branch or tag */
  ref: string | null;
  /** a source the IDE can fetch (never by default: the backend says so) */
  supported: boolean;
}

export type FetchedPlugin =
  | {
      kind: "plugin";
      staging: string;
      source: string;
      name: string;
      version: string | null;
      description: string;
      contents: PluginContents;
      report: IntegrityReport;
      replaces: boolean;
    }
  | { kind: "marketplace"; source: string; name: string; plugins: PluginOffer[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter(str) : []);

function contentsOf(v: unknown): PluginContents {
  const c = isObj(v) ? v : {};
  return { skills: strs(c.skills), commands: strs(c.commands), agents: strs(c.agents), ignored: strs(c.ignored) };
}

export function parsePlugins(v: unknown): PluginList {
  const o = isObj(v) ? v : {};
  const plugins = Array.isArray(o.plugins)
    ? o.plugins.flatMap((p) =>
        isObj(p) && str(p.name)
          ? [
              {
                name: p.name,
                source: str(p.source) ? p.source : "",
                version: str(p.version) ? p.version : null,
                description: str(p.description) ? p.description : "",
                contents: contentsOf(p.contents),
                // anything but an explicit false is shown as changed: never «loads» by default
                changed: p.changed !== false,
                reason: str(p.reason) ? p.reason : null,
              },
            ]
          : [],
      )
    : [];
  return { dir: str(o.dir) ? o.dir : null, plugins };
}

export function parseFetched(v: unknown): FetchedPlugin | null {
  if (!isObj(v)) return null;
  if (v.kind === "marketplace") {
    const plugins = Array.isArray(v.plugins)
      ? v.plugins.flatMap((p) =>
          isObj(p) && str(p.name)
            ? [
                {
                  name: p.name,
                  description: str(p.description) ? p.description : "",
                  url: str(p.url) ? p.url : null,
                  path: str(p.path) ? p.path : null,
                  ref: str(p.ref) ? p.ref : null,
                  supported: p.supported === true,
                },
              ]
            : [],
        )
      : [];
    return { kind: "marketplace", source: str(v.source) ? v.source : "", name: str(v.name) ? v.name : "", plugins };
  }
  if (v.kind !== "plugin" || !str(v.staging) || !isObj(v.manifest)) return null;
  const report = parseIntegrity([v.report])[0];
  if (!report || !report.fingerprint) return null;
  const m = v.manifest;
  if (!str(m.name)) return null;
  return {
    kind: "plugin",
    staging: v.staging,
    source: str(v.source) ? v.source : "",
    name: m.name,
    version: str(m.version) ? m.version : null,
    description: str(m.description) ? m.description : "",
    contents: contentsOf(v.contents),
    report,
    replaces: v.replaces === true,
  };
}

/** What a plugin loads, as one line: `/greet:hello`, `skill greet:review`, `agent greet:security`. */
export function loadsOf(name: string, c: PluginContents): string[] {
  return [
    ...c.commands.map((x) => `/${name}:${x}`),
    ...c.skills.map((x) => `skill ${name}:${x}`),
    ...c.agents.map((x) => `agent ${name}:${x}`),
  ];
}
