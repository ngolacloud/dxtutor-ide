/* ═════════ feature `runner` — domínio: o «Run log» (R3) ═════════
   A saída do RUN — a do terminal de tarefa, pedaço a pedaço, e a de cada `logs -f` de um serviço de um Compose
   destacado — partida em linhas limpas (sem as sequências de controlo do terminal), cada uma com o serviço e o
   nível que ela própria diz (JSON, logfmt, `[INFO]`, `ERROR:`, o pânico do Rust, o traceback do Python…). Uma
   linha de continuação (uma pilha, um traceback) herda o nível da anterior do mesmo serviço. PURO. */

export type Level = "error" | "warn" | "info" | "debug";
export const LEVELS: readonly Level[] = ["error", "warn", "info", "debug"];

export interface LogLine {
  seq: number;
  service: string | null;
  /** o que a linha diz de si; null = sem nível (conta como «info» nos filtros) */
  level: Level | null;
  err: boolean;
  text: string;
}

/* CSI (cores, cursor, `ESC[?25l`…), OSC (títulos, a integração de shell: `ESC]633;…BEL`), e os ESC soltos. */
// eslint-disable-next-line no-control-regex -- é mesmo para tirar os caracteres de controlo do terminal
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
export const stripAnsi = (s: string): string => s.replace(ANSI, "");

/** Parte pedaços em linhas inteiras, guardando o resto para o pedaço seguinte. Um `\r` sozinho (uma barra de
 *  progresso que se reescreve) fica só com o que foi escrito por último. */
export function makeSplitter(): { push(chunk: string): string[]; flush(): string[] } {
  let rest = "";
  const clean = (l: string): string => {
    const parts = l.split("\r").filter((p) => p !== "");
    return stripAnsi(parts.length ? parts[parts.length - 1] : "");
  };
  return {
    push(chunk) {
      const all = (rest + chunk).split(/\r?\n/);
      rest = all.pop() ?? "";
      // uma linha sem fim com mais de 8 KB (um minificado, um binário) sai na mesma
      if (rest.length > 8192) { all.push(rest); rest = ""; }
      return all.map(clean);
    },
    flush() {
      const r = rest;
      rest = "";
      return r ? [clean(r)] : [];
    },
  };
}

/** O prefixo do Compose (`api-1  | …`, `db  | …`) e do Delonix (`api | …`): o serviço e o resto. */
export function splitService(line: string): { service: string; text: string } | null {
  const m = /^([a-z0-9][\w.-]{0,62}?)(?:[-_]\d+)?\s+\|\s?(.*)$/i.exec(line);
  return m ? { service: m[1], text: m[2] } : null;
}

const PINO: Record<number, Level> = { 10: "debug", 20: "debug", 30: "info", 40: "warn", 50: "error", 60: "error" };
function word(w: string): Level | null {
  const x = w.toLowerCase();
  if (/^(error|err|fatal|crit|critical|panic|emerg|alert|severe)$/.test(x)) return "error";
  if (/^(warn|warning)$/.test(x)) return "warn";
  if (/^(info|notice|information)$/.test(x)) return "info";
  if (/^(debug|trace|verbose|fine|finer|finest|dbg)$/.test(x)) return "debug";
  return null;
}

/** O nível que a linha diz, ou null. */
export function levelOf(text: string): Level | null {
  const t = text.trim();
  if (!t) return null;
  if (t.startsWith("{") && t.endsWith("}")) {
    try {
      const j = JSON.parse(t) as Record<string, unknown>;
      const v = j.level ?? j.lvl ?? j.severity ?? j["log.level"] ?? j.levelname;
      if (typeof v === "number") return PINO[v] ?? null;
      if (typeof v === "string") return word(v);
    } catch { /* não é JSON */ }
  }
  let m = /\b(?:level|lvl|severity)=["']?(\w+)/i.exec(t);
  if (m) return word(m[1]);
  if (/panicked at|^Traceback \(most recent call last\)|^(?:Uncaught )?\w*(?:Error|Exception)(?:\[\w+\])?: |^error(?:\[E\d+\])?:|^FAILED\b|^fatal: |^npm ERR!|\bError response from daemon\b/.test(t)) return "error";
  if (/^warning(?:\[\w+\])?:|^npm WARN\b|^\(node:\d+\) \w*Warning:/.test(t)) return "warn";
  m = /^(DEBUG|INFO|WARNING|ERROR|CRITICAL)(?::|\s)/.exec(t); // logging do Python, Django
  if (m) return word(m[1]);
  m = /[[(<]\s*(error|err|fatal|crit|critical|warn|warning|info|notice|debug|trace)\s*[\])>]/i.exec(t);
  if (m) return word(m[1]);
  m = /(?:^|\s)(ERROR|FATAL|CRIT|CRITICAL|PANIC|WARN|WARNING|INFO|NOTICE|DEBUG|TRACE)(?=[\s:]|$)/.exec(t); // tracing, log4j, slf4j, Go
  if (m) return word(m[1]);
  return null;
}

/** Continuação de uma mensagem anterior (uma linha da pilha, um traceback, uma nota do compilador)? */
export const isContinuation = (text: string): boolean =>
  /^(?:\s+\S|\s*at\s|\s*\^|\s*\|\s|Caused by:|note:|help:|\s*-->|\s*= note|stack backtrace:|\s+\d+:\s)/.test(text);

export interface LogBuffer {
  lines: LogLine[];
  /** quantas linhas saíram da cabeça por o tecto ter sido atingido */
  dropped: number;
  seq: number;
  /** o último nível de cada serviço (para as continuações) */
  last: Record<string, Level | null>;
  services: string[];
  counts: Record<Level, number>;
  /** erros e avisos de cada serviço, nas linhas que o registo ainda tem (o cartão do Services, R4) */
  byService: Record<string, { error: number; warn: number }>;
}
export const MAX_LINES = 10000;

export const emptyBuffer = (): LogBuffer => ({ lines: [], dropped: 0, seq: 0, last: {}, services: [], counts: { error: 0, warn: 0, info: 0, debug: 0 }, byService: {} });

/** Junta uma linha (já limpa) ao registo. `service` vem de fora (um `logs -f` por serviço); `prefixed` (a saída de um
 *  Compose ou Delonix) tira o `serviço | ` da frente e, sem `service`, usa-o (noutra saída, um `a | b` é texto). */
export function append(b: LogBuffer, raw: string, o: { service?: string | null; err?: boolean; prefixed?: boolean } = {}): LogLine {
  let service = o.service ?? null, text = raw;
  const s = o.prefixed ? splitService(raw) : null;
  if (s) { service = service ?? s.service; text = s.text; }
  const key = service ?? "";
  let level = levelOf(text);
  if (!level && isContinuation(text)) level = b.last[key] ?? null;
  if (!level && o.err && /\b(error|failed|cannot|denied|refused)\b/i.test(text)) level = "error";
  b.last[key] = level ?? (isContinuation(text) ? b.last[key] ?? null : null);
  if (service && !b.services.includes(service)) b.services.push(service);
  const line: LogLine = { seq: ++b.seq, service, level, err: !!o.err, text };
  b.lines.push(line);
  b.counts[level ?? "info"]++;
  serviceCount(b, line, 1);
  if (b.lines.length > MAX_LINES) {
    const out = b.lines.splice(0, b.lines.length - MAX_LINES);
    b.dropped += out.length;
    for (const l of out) { b.counts[l.level ?? "info"]--; serviceCount(b, l, -1); }
  }
  return line;
}

function serviceCount(b: LogBuffer, l: LogLine, d: 1 | -1): void {
  if (!l.service || (l.level !== "error" && l.level !== "warn")) return;
  const c = (b.byService[l.service] ??= { error: 0, warn: 0 });
  c[l.level] += d;
}

export interface LogFilter {
  /** os níveis à vista (vazio = todos) */
  levels: Level[];
  /** os serviços à vista (vazio = todos) */
  services: string[];
  query: string;
}
export const allLines = (): LogFilter => ({ levels: [], services: [], query: "" });

export function passes(l: LogLine, f: LogFilter): boolean {
  if (f.levels.length && !f.levels.includes(l.level ?? "info")) return false;
  if (f.services.length && !(l.service && f.services.includes(l.service))) return false;
  if (f.query && !l.text.toLowerCase().includes(f.query.toLowerCase())) return false;
  return true;
}

export const filterKey = (f: LogFilter): string => `${f.levels.join(",")}|${f.services.join(",")}|${f.query}`;

/** O modo dev/debug do RUN: as variáveis que as ferramentas mais comuns lêem para falar mais. Só chegam a um
 *  contentor de um Compose se o ficheiro as passar (`${RUST_LOG}` no `environment`). */
export const DEV_ENV: Readonly<Record<string, string>> = {
  RUST_LOG: "debug",
  RUST_BACKTRACE: "1",
  NODE_ENV: "development",
  LOG_LEVEL: "debug",
  DEBUG: "*",
  PYTHONUNBUFFERED: "1",
};

/** As variáveis com que o comando corre: as do plano e, em modo debug, as do `DEV_ENV` por cima. */
export const runEnv = (env: Record<string, string>, dev: boolean): Record<string, string> => (dev ? { ...env, ...DEV_ENV } : { ...env });

/** O comando como a auditoria o regista: com as variáveis do modo debug à frente, quando ligado. */
export const auditedCommand = (command: string, dev: boolean): string =>
  dev ? `${Object.entries(DEV_ENV).map(([k, v]) => `${k}=${v === "*" ? "'*'" : v}`).join(" ")} ${command}` : command;

/** Um texto entre plicas para a shell. */
export const shq = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

/** O excerto que vai para o Co-Dev (I4 do painel Infra): as últimas linhas de erro e de aviso (com o serviço) e o fim
 *  do registo, sem repetir uma linha; no máximo `max` caracteres, cortados no princípio. */
export function excerpt(b: LogBuffer, o: { problems?: number; tail?: number; max?: number } = {}): string {
  const problems = o.problems ?? 40, tail = o.tail ?? 20, max = o.max ?? 12_000;
  const show = (l: LogLine): string => (l.service ? `${l.service} | ${l.text}` : l.text);
  const bad = b.lines.filter((l) => l.level === "error" || l.level === "warn").slice(-problems);
  const end = b.lines.slice(-tail).filter((l) => !bad.includes(l));
  const parts = [bad.length ? `problems:\n${bad.map(show).join("\n")}` : "", end.length ? `last lines:\n${end.map(show).join("\n")}` : ""].filter(Boolean);
  const text = parts.join("\n\n");
  return text.length > max ? "…" + text.slice(text.length - max) : text;
}
