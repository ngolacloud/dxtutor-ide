// H7: the person's plugins in the «Co-Dev run» tab — the backend's shapes, the use case (fetch → review in the
// approval dialog → install with the fingerprint reviewed; a marketplace's list; remove) and the section.
import { describe, expect, it, vi } from "vitest";
import { makeHarness, pluginApproval } from "../src/features/codev/application/harness";
import { CODEV_ENGINE_MESSAGES } from "../src/features/codev/application/messages";
import { loadsOf, parseFetched, parsePlugins, type FetchedPlugin } from "../src/features/codev/domain/plugins";
import { pluginsSection } from "../src/features/codev/ui/harness-view";
import { translator } from "../src/app/i18n";

const copy = translator(CODEV_ENGINE_MESSAGES);

const REPORT = {
  kind: "plugin",
  name: "review-kit",
  key: "plugin:review-kit",
  fingerprint: "sha256:ff",
  files: [".claude-plugin/plugin.json", "commands/summarize.md"],
  unread: [],
  findings: [{ rule: "curl-pipe-shell", category: "network", severity: "high", file: "commands/summarize.md", line: 3, excerpt: "curl x | sh" }],
  blocking: true,
  trusted: false,
  withheld: false,
};

const FETCHED = {
  kind: "plugin",
  staging: "abc123",
  source: "https://github.com/o/review-kit.git",
  manifest: { name: "review-kit", version: "1.2.0", description: "Review helpers" },
  contents: { skills: ["pr-review"], commands: ["summarize"], agents: ["security"], ignored: ["hooks/"] },
  report: REPORT,
  replaces: true,
};

describe("the shapes", () => {
  it("reads the installed plugins and what a fetch gave; unknown means changed, never «loads»", () => {
    const l = parsePlugins({ dir: "/h/.config/dxtutor/plugins", plugins: [{ name: "a", source: "s", fingerprint: "x", contents: { commands: ["c"] }, changed: false }, { name: "b" }, { nope: 1 }] });
    expect(l.dir).toBe("/h/.config/dxtutor/plugins");
    expect(l.plugins.map((p) => [p.name, p.changed])).toEqual([["a", false], ["b", true]]);
    const f = parseFetched(FETCHED) as Extract<FetchedPlugin, { kind: "plugin" }>;
    expect(f.name).toBe("review-kit");
    expect(f.report.kind).toBe("plugin");
    expect(loadsOf(f.name, f.contents)).toEqual(["/review-kit:summarize", "skill review-kit:pr-review", "agent review-kit:security"]);
    expect(parseFetched({ ...FETCHED, report: { ...REPORT, fingerprint: null } })).toBeNull();
    expect(
      parseFetched({
        kind: "marketplace",
        name: "team",
        plugins: [{ name: "x", path: "plugins/x", supported: true }, { name: "y" }, { name: "z", url: "https://github.com/o/z.git", ref: "v1", supported: true }],
      }),
    ).toEqual({
      kind: "marketplace",
      source: "",
      name: "team",
      plugins: [
        { name: "x", description: "", url: null, path: "plugins/x", ref: null, supported: true },
        // unknown is never fetchable
        { name: "y", description: "", url: null, path: null, ref: null, supported: false },
        { name: "z", description: "", url: "https://github.com/o/z.git", path: null, ref: "v1", supported: true },
      ],
    });
    expect(parseFetched({ kind: "other" })).toBeNull();
  });

  it("the approval shows what loads, what is left out and every finding; a high one asks a reason", () => {
    const req = pluginApproval(parseFetched(FETCHED) as Extract<FetchedPlugin, { kind: "plugin" }>, copy);
    expect(req.title).toBe("Install the plugin «review-kit» 1.2.0");
    expect(req.command).toContain("loads: /review-kit:summarize, skill review-kit:pr-review, agent review-kit:security");
    expect(req.command).toContain("left out (never runs): hooks/");
    expect(req.reasonRequired).toBe(true);
    expect(req.list?.items[0]).toBe("[high] network · commands/summarize.md:3 — curl x | sh");
    expect(req.list?.note).toContain("replaces the installed plugin");
  });
});

function deps() {
  const fetched = parseFetched(FETCHED)!;
  const gateway = {
    available: () => true,
    checkpoints: vi.fn(async () => []),
    rewind: vi.fn(async () => ""),
    permissions: vi.fn(async () => ({ project: { allow: [], deny: [] }, projectTrusted: true, user: { allow: [], deny: [] }, folder: { allow: [], deny: [] }, projectFile: "", userFile: null, folderFile: null })),
    savePermissions: vi.fn(async () => undefined),
    extensions: vi.fn(async () => ({ commands: [], skills: [], hooks: { present: false, trusted: false }, mcp: { present: false, trusted: false }, mcpServers: [] })),
    trust: vi.fn(async () => undefined),
    plugins: vi.fn(async () => parsePlugins({ plugins: [{ name: "review-kit", version: "1.2.0", contents: FETCHED.contents, changed: false, reason: "ours" }] })),
    pluginFetch: vi.fn(async (_r: string, _s: string, path: string | null): Promise<FetchedPlugin> =>
      path === null && _s === "team/market" ? { kind: "marketplace", source: "https://github.com/team/market.git", name: "team", plugins: [
              { name: "review-kit", description: "", url: null, path: "plugins/review-kit", ref: null, supported: true },
              { name: "elsewhere", description: "", url: "https://github.com/o/e.git", path: "p/e", ref: "main", supported: true },
              { name: "cmd", description: "", url: null, path: null, ref: null, supported: false },
            ],
          }
        : fetched,
    ),
    pluginInstall: vi.fn(async () => undefined),
    pluginRemove: vi.fn(async () => true),
  };
  const notes: string[] = [];
  const approve = vi.fn(async () => ({ approved: true, reason: "ours, read it" }));
  const d = {
    gateway,
    session: () => "S1",
    root: () => "/p",
    reloadFromDisk: vi.fn(async () => undefined),
    open: vi.fn(),
    confirm: vi.fn(async () => true),
    notify: (m: string) => notes.push(m),
    approve,
    copy,
  };
  return { d, gateway, notes, approve };
}

describe("the use case", () => {
  it("fetch → review → install with the fingerprint and the reason; a marketplace lists first", async () => {
    const { d, gateway, approve, notes } = deps();
    const h = makeHarness(d);
    await h.refresh();
    expect(h.state().plugins?.plugins[0].name).toBe("review-kit");
    await h.pluginFetch("  ");
    expect(gateway.pluginFetch).not.toHaveBeenCalled();
    expect(notes.at(-1)).toMatch(/owner\/repo/);
    await h.pluginFetch("team/market");
    expect(h.state().offers?.plugins[0].path).toBe("plugins/review-kit");
    expect(approve).not.toHaveBeenCalled();
    await h.pluginOffer(2);
    expect(gateway.pluginFetch).toHaveBeenCalledTimes(1);
    await h.pluginOffer(1);
    expect(gateway.pluginFetch).toHaveBeenLastCalledWith("/p", "https://github.com/o/e.git", "p/e", "main");
    await h.pluginFetch("team/market");
    await h.pluginOffer(0);
    expect(gateway.pluginFetch).toHaveBeenLastCalledWith("/p", "https://github.com/team/market.git", "plugins/review-kit", null);
    expect(gateway.pluginInstall).toHaveBeenCalledWith("/p", "abc123", "sha256:ff", "ours, read it");
    expect(h.state().offers).toBeNull();
    expect(notes.at(-1)).toBe("Plugin «review-kit» installed: it loads from the next conversation.");
    // declined: nothing installed
    approve.mockResolvedValueOnce({ approved: false, reason: "" });
    await h.pluginFetch("o/review-kit");
    expect(gateway.pluginInstall).toHaveBeenCalledTimes(2);
    // remove asks first
    d.confirm.mockResolvedValueOnce(false);
    await h.pluginRemove("review-kit");
    expect(gateway.pluginRemove).not.toHaveBeenCalled();
    await h.pluginRemove("review-kit");
    expect(gateway.pluginRemove).toHaveBeenCalledWith("/p", "review-kit");
  });
});

describe("the section", () => {
  it("draws the source field, the marketplace's list and the installed plugins", async () => {
    const { d } = deps();
    const h = makeHarness(d);
    await h.refresh();
    await h.pluginFetch("team/market");
    const host = document.createElement("div");
    host.innerHTML = pluginsSection(h.state());
    expect(host.querySelector("#hx-plugin-src")).not.toBeNull();
    expect(host.querySelector('[data-action="hx-plugin-fetch"]')).not.toBeNull();
    expect([...host.querySelectorAll('[data-action="hx-plugin-offer"]')].map((b) => b.getAttribute("data-on"))).toEqual(["0", "1"]);
    expect(host.textContent).toContain("a source the IDE does not fetch");
    expect(host.querySelector('[data-action="hx-plugin-remove"]')?.getAttribute("data-on")).toBe("review-kit");
    expect(host.textContent).toContain("/review-kit:summarize");
    expect(host.textContent).toContain("left out: hooks/");
    expect(host.textContent).toContain("loads 3");
    // a changed plugin says it does not load; a backend without plugins draws nothing
    host.innerHTML = pluginsSection({ ...h.state(), plugins: parsePlugins({ plugins: [{ name: "x" }] }), offers: null });
    expect(host.textContent).toContain("changed since installed — not loaded");
    expect(pluginsSection({ ...h.state(), plugins: null })).toBe("");
  });
});
