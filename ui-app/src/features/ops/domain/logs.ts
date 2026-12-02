/* ═══════════ feature `ops` — domain: the logs source (tutor_platform::logs; NOTAS-r23 point 3(b)) ═══════════
   The shapes `logs_status` returns (serde camelCase) and how one service's logs read as a line — the same words
   as the backend's. No token is in any of them, and no line of logs either: a sample line only ever travels on an
   incident's timeline, redacted in the backend. PURE. */

export interface ServiceLogs {
  service: string;
  /** the LogQL stream selector the project declares, or `null` when it declares none */
  selector: string | null;
  errorFilter: string | null;
  /** lines in the last hour; `null` when there were none, or when nothing was asked */
  lastHour: number | null;
  notes: string;
}

export interface LogsOverview {
  configured: boolean; url: string | null; auth: "none" | "keychain" | "vault" | null;
  connected: boolean; version: string | null; notes: string; hint: string | null;
  services: ServiceLogs[];
}

/** `web: 12 error lines in the last hour · {app="web"} |= "level=error"` — or why there is no number. */
export function serviceLine(s: ServiceLogs): string {
  if (s.selector === null) return `${s.service}: ${s.notes}`;
  const what = s.errorFilter ? "error lines" : "lines";
  const count = s.lastHour === null ? s.notes : `${s.lastHour.toFixed(0)} ${what} in the last hour`;
  return `${s.service}: ${count} · ${s.selector}${s.errorFilter ? ` ${s.errorFilter}` : ""}`;
}
