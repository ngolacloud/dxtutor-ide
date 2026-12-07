/* ═════════ feature `jump` — domínio: os destinos da paleta de salto (fase 11) ═════════
   O Ctrl+Shift+J abre uma lista de tudo para onde se pode ir de uma vez: as conversas do Co-Dev e os agentes externos
   (o que a barra «Sessions» mostra, com o estado e a idade), os separadores abertos do editor, as worktrees e os
   projectos do workspace. Aqui só se arruma o que os donos dizem — a árvore da barra «Sessions» (`buildTree`) e os
   separadores — numa lista pela ordem em que se quer saltar: primeiro o que precisa da pessoa, depois o que trabalha,
   os separadores, o que acabou por ver, o resto. Nada se decide aqui sobre as sessões. PURO: sem DOM nem window. */

import type { Group, ItemStatus } from "../../sessions/domain/tree";

export type JumpKind = "codev" | "agent" | "queued" | "tab" | "worktree" | "project";

/** Um separador do editor (o que a barra de separadores mostra). */
export interface TabInput {
  id: string;
  title: string;
  kind: string;
  path?: string;
}

export interface JumpInput {
  groups: Group[];
  tabs: TabInput[];
  /** o separador à vista (`null`: nenhum) */
  currentTab: string | null;
}

export interface JumpEntry {
  /** único na lista: `codev:<id>`, `agent:<id>`, `queued:<rótulo>`, `tab:<id>`, `worktree:<projecto>|<checkout>`, `project:<caminho>` */
  id: string;
  kind: JumpKind;
  title: string;
  /** o nome do projecto (vazio num workspace de um só projecto, ou num separador) */
  project: string;
  /** o ramo do checkout (conversas, agentes, worktrees); o caminho de um separador de ficheiro */
  where: string;
  /** o modelo, o agente, ou com quem choca */
  detail: string;
  status: ItemStatus | null;
  age: string;
  unread: boolean;
  /** já está à vista (o separador activo, a conversa no painel, o projecto actual) */
  current: boolean;
  /** o que o salto abre: o id da conversa/agente/separador, o rótulo da issue, `<projecto>|<checkout>`, o caminho */
  target: string;
  /** a worktree tem alguém a trabalhar nela: o salto vai para esse item (o primeiro da lista dela) */
  via?: { kind: "codev" | "agent"; target: string; id: string };
  /** a ordem: menor primeiro */
  rank: number;
}

/** O lugar de cada grupo na lista. */
const RANK = {
  waiting: 0,
  working: 1,
  tab: 2,
  unread: 3,
  item: 4,
  worktree: 5,
  project: 6,
  currentTab: 7,
} as const;

const busy = (s: ItemStatus): boolean => s === "working" || s === "quiet";

/** A lista de destinos, já pela ordem em que aparecem. */
export function jumpEntries(inp: JumpInput): JumpEntry[] {
  const out: JumpEntry[] = [];
  const many = inp.groups.length > 1;
  for (const g of inp.groups) {
    const project = many ? g.name : "";
    for (const c of g.checkouts) {
      for (const it of c.items) {
        const rank = it.status === "waiting" ? RANK.waiting : busy(it.status) ? RANK.working : it.unread ? RANK.unread : RANK.item;
        out.push({
          id: it.id,
          kind: it.kind,
          title: it.title,
          project,
          where: c.branch,
          detail: it.detail,
          status: it.status,
          age: it.age,
          unread: it.unread,
          current: it.selected,
          target: it.target,
          rank,
        });
      }
      if (c.kind === "primary") continue;
      const first = c.items.find((i) => i.kind !== "queued");
      out.push({
        id: `worktree:${g.path}|${c.id}`,
        kind: "worktree",
        title: c.branch,
        project,
        where: c.path,
        detail: c.kind,
        status: null,
        age: "",
        unread: false,
        current: false,
        target: `${g.path}|${c.id}`,
        ...(first ? { via: { kind: first.kind as "codev" | "agent", target: first.target, id: first.id } } : {}),
        rank: RANK.worktree,
      });
    }
    if (many)
      out.push({
        id: `project:${g.path}`,
        kind: "project",
        title: g.name,
        project: g.name,
        where: g.path === "." ? "" : g.path,
        detail: "",
        status: null,
        age: "",
        unread: false,
        current: g.current,
        target: g.path,
        rank: RANK.project,
      });
  }
  inp.tabs.forEach((t) => {
    const current = t.id === inp.currentTab;
    out.push({
      id: `tab:${t.id}`,
      kind: "tab",
      title: t.title,
      project: "",
      where: t.path ?? "",
      detail: t.kind,
      status: null,
      age: "",
      unread: false,
      current,
      target: t.id,
      // o separador à vista é o último: saltar para onde já se está não serve de nada
      rank: current ? RANK.currentTab : RANK.tab,
    });
  });
  // estável: dentro do mesmo grupo fica a ordem dos donos (a árvore já põe o mais recente à frente; os separadores a da barra)
  return out.map((e, i) => ({ e, i })).sort((a, b) => a.e.rank - b.e.rank || a.i - b.i).map((x) => x.e);
}

/** As palavras de uma linha da lista (a língua da interface). */
export interface JumpWords {
  kind: Record<JumpKind, string>;
  status: Record<ItemStatus, string>;
  unread: string;
  current: string;
}

/** O texto da linha: o título e o que a descreve («Co-Dev · needs you · apps/web · feature/dx-1 · 4m»). */
export function entryText(e: JumpEntry, w: JumpWords): { label: string; detail: string; match: string } {
  const parts = [w.kind[e.kind]];
  if (e.status) parts.push(e.unread ? w.unread : w.status[e.status]);
  if (e.current) parts.push(w.current);
  if (e.project && e.kind !== "project") parts.push(e.project);
  if (e.where) parts.push(e.where);
  if (e.detail && (e.kind === "codev" || e.kind === "agent" || e.kind === "queued")) parts.push(e.detail);
  if (e.age) parts.push(e.age);
  const detail = parts.join(" · ");
  return { label: e.title, detail, match: `${e.title} ${detail}` };
}
