/* Os atalhos das Definições, arrumados por tema. O tema tira-se do nome do comando como ele está registado («Ver: …»,
   «Debug: …»); o prefixo sai do nome mostrado, porque o título do grupo já o diz. PURO: sem DOM. */

export const SHORTCUT_GROUPS = ["go", "view", "codev", "editor", "run", "general"] as const;
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number];

export interface Shortcut {
  /** o nome registado (é por ele que se escolhe o grupo) */
  id: string;
  /** o nome na língua da pessoa */
  label: string;
  key: string;
  /** o tema, quando já se sabe (a tabela dos atalhos); senão tira-se do nome */
  topic?: ShortcutGroup;
  /** outros nomes por que a pesquisa o encontra */
  also?: string;
}
export interface ShortcutRow {
  label: string;
  key: string;
  /** o nome completo, como a paleta o mostra (a pesquisa também o encontra) */
  full: string;
}

export function groupOf(id: string): ShortcutGroup {
  if (/^(Ver|View):/.test(id)) return "view";
  if (/^Co-Dev:/.test(id)) return "codev";
  if (/^(Debug|Run|Project):/.test(id)) return "run";
  if (/^(File|Preferências|Preferences|PairCode):/.test(id)) return "general";
  return "go";
}

/** Os grupos com atalhos, pela ordem de `SHORTCUT_GROUPS`; a mesma tecla com o mesmo nome aparece uma vez. */
export function groupShortcuts(list: Shortcut[]): Array<{ group: ShortcutGroup; rows: ShortcutRow[] }> {
  return SHORTCUT_GROUPS.map((group) => {
    const rows: ShortcutRow[] = [];
    for (const s of list) {
      if ((s.topic ?? groupOf(s.id)) !== group) continue;
      const label = s.id.startsWith("PairCode:") ? s.label : s.label.replace(/^[^:]{1,20}: /, "");
      if (!rows.some((r) => r.label === label && r.key === s.key)) rows.push({ label, key: s.key, full: s.also ? `${s.label} ${s.also}` : s.label });
    }
    return { group, rows };
  }).filter((g) => g.rows.length > 0);
}
