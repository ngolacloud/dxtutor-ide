/* ═════════ feature `update` — domínio: o que o backend diz das actualizações do IDE ═════════
   Puro: aceita só o que tem forma (o `app_update_check` de src-tauri/src/commands/update.rs), o código de um erro
   (`UPDATE_*: …`) e a percentagem do download. */

export interface Available {
  version: string;
  current: string;
  notes: string | null;
  /** RFC 3339, como o `latest.json` o traz */
  date: string | null;
}

export interface UpdateStatus {
  /** a build tem a chave pública: dá para perguntar e verificar */
  configured: boolean;
  /** esta instalação substitui-se a si própria (não num Linux fora de um AppImage) */
  installable: boolean;
  current: string;
  available: Available | null;
}

export interface Progress {
  downloaded: number;
  total: number | null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/** O estado que o backend devolveu, ou `null` quando não tem forma. */
export function parseStatus(raw: unknown): UpdateStatus | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const current = str(r.current);
  if (typeof r.configured !== "boolean" || typeof r.installable !== "boolean" || !current) return null;
  let available: Available | null = null;
  const a = r.available;
  if (a && typeof a === "object") {
    const x = a as Record<string, unknown>;
    const version = str(x.version);
    if (version) available = { version, current: str(x.current) ?? current, notes: str(x.notes), date: str(x.date) };
  }
  return { configured: r.configured, installable: r.installable, current, available: r.configured ? available : null };
}

/** O progresso de um evento `update://progress`, ou `null`. */
export function parseProgress(raw: unknown): Progress | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.downloaded !== "number" || r.downloaded < 0) return null;
  const total = typeof r.total === "number" && r.total > 0 ? r.total : null;
  return { downloaded: r.downloaded, total };
}

/** 0–100, ou `null` quando o servidor não disse o tamanho. */
export function percent(p: Progress | null): number | null {
  if (!p || p.total === null) return null;
  return Math.min(100, Math.floor((p.downloaded / p.total) * 100));
}

export type UpdateErrorCode = "off" | "notInstallable" | "none" | "check" | "install" | "other";

/** O código de um erro `UPDATE_*: …` do backend. */
export function errorCode(e: unknown): UpdateErrorCode {
  const m = /^UPDATE_([A-Z_]+)/.exec(String(e instanceof Error ? e.message : e));
  switch (m?.[1]) {
    case "OFF": return "off";
    case "NOT_INSTALLABLE": return "notInstallable";
    case "NONE": return "none";
    case "CHECK": return "check";
    case "INSTALL": return "install";
    default: return "other";
  }
}

/** As notas da release em texto, curtas para o popover (o Markdown fica como texto). */
export function shortNotes(notes: string | null, max = 1200): string {
  if (!notes) return "";
  const t = notes.replace(/\r\n/g, "\n").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}
