/* ═════════ feature `worktrees` — caso de uso da vista dos recursos (fase 10b) ═════════
   Ler todas as worktrees do repositório aberto, remover uma (o comando exacto que o backend planeou, aprovado; o
   Rust volta a recusar com uma sessão ou processos lá dentro, e nunca força) e adormecer uma (os processos que a
   pessoa vê no diálogo, e só esses). Depois de cada acção relê. Deps injectadas; sem DOM. */
import { branchName, canSleep, fmtBytes, parseOverview, removeBlocks, type Block, type Item, type Overview } from "../domain/resources";
import type { ResourcesDeps } from "./ports";
import type { ResourcesKey } from "./resources-messages";

export type Done = { ok: true; message: string } | { ok: false; error: string; cancelled?: boolean };

const errText = (e: unknown): string => (typeof e === "string" ? e : e instanceof Error ? e.message : String(e));

export const BLOCK_KEY: Record<Block, ResourcesKey> = {
  main: "bMain", session: "bSession", processes: "bProcesses", dirty: "bDirty", locked: "bLocked",
};

/** O nome de uma worktree para as frases: a chave, o ramo, ou a última pasta do caminho. */
export const nameOf = (i: Item): string => i.key ?? branchName(i.branch) ?? (i.path.split("/").filter(Boolean).pop() || i.path);

export function makeResources(d: ResourcesDeps) {
  let last: Overview | null = null;
  const find = (path: string): Item | undefined => last?.items.find((i) => i.path === path);

  async function refresh(): Promise<{ ok: true; overview: Overview } | { ok: false; error: string }> {
    const root = d.workspace.root();
    if (!root) return { ok: false, error: d.copy("needFolder") };
    try {
      const o = parseOverview(await d.backend.overview(root));
      if (!o) return { ok: false, error: "unexpected answer" };
      last = o;
      return { ok: true, overview: o };
    } catch (e) {
      return { ok: false, error: errText(e) };
    }
  }

  return {
    available: (): boolean => d.backend.available(),
    root: (): string | null => d.workspace.root(),
    last: (): Overview | null => last,
    forget: (): void => { last = null; },
    refresh,

    async remove(path: string): Promise<Done> {
      const root = d.workspace.root();
      const i = find(path);
      if (!root || !i) return { ok: false, error: path };
      const block = removeBlocks(i)[0];
      if (block) return { ok: false, error: d.copy(BLOCK_KEY[block]) };
      if (!i.remove) return { ok: false, error: path };
      const name = nameOf(i);
      const r = await d.human.approve({
        title: d.copy("approveRemove", { name }),
        command: i.remove,
        scope: i.path,
        destructive: true,
        list: {
          heading: d.copy("goes"),
          items: [i.path],
          note: d.copy("branchStays", { size: fmtBytes(i.size.bytes), branch: branchName(i.branch) ?? i.head.slice(0, 10) }),
        },
      });
      if (!r.approved) return { ok: false, error: "", cancelled: true };
      let res = null as { removed?: boolean; dirty?: string[] } | null;
      try {
        res = (await d.backend.remove(root, i.path, i.remove, r.decidedAt)) as typeof res;
      } catch (e) {
        await refresh();
        return { ok: false, error: errText(e) };
      }
      await refresh();
      return res?.removed
        ? { ok: true, message: d.copy("removed", { name }) }
        : { ok: false, error: d.copy("kept", { name, files: (res?.dirty ?? []).join(", ") }) };
    },

    async sleep(path: string): Promise<Done> {
      const root = d.workspace.root();
      const i = find(path);
      if (!root || !i || !canSleep(i)) return { ok: false, error: path };
      const name = nameOf(i);
      const r = await d.human.approve({
        title: d.copy("approveSleep", { name }),
        command: i.processes.map((p) => `kill -TERM ${p.pid}  # ${p.command}`).join("\n"),
        scope: i.path,
        destructive: true,
        list: {
          heading: d.copy("stops"),
          items: i.processes.map((p) => `${p.pid}  ${p.command}  (${fmtBytes(p.rssKb * 1024)})`),
          note: d.copy("sleepNote"),
        },
      });
      if (!r.approved) return { ok: false, error: "", cancelled: true };
      let res = null as { stopped?: number[]; remaining?: number[]; skipped?: number[] } | null;
      try {
        res = (await d.backend.sleep(root, i.path, i.processes.map((p) => ({ pid: p.pid, start: p.start })))) as typeof res;
      } catch (e) {
        await refresh();
        return { ok: false, error: errText(e) };
      }
      await refresh();
      const [stopped, remaining, skipped] = [res?.stopped?.length ?? 0, res?.remaining?.length ?? 0, res?.skipped?.length ?? 0];
      return remaining || skipped
        ? { ok: false, error: d.copy("sleptSome", { stopped, remaining, skipped }) }
        : { ok: true, message: d.copy("slept", { n: stopped, name }) };
    },
  };
}

export type ResourcesService = ReturnType<typeof makeResources>;
