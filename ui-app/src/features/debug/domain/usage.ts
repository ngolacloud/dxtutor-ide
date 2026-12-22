/* ═══════════ feature `debug` — domínio: o que o programa gastou (2026-12-22) ═══════════
   As leituras do processo depurado (`debug_usage`: CPU, memória, disco, GPU, NPU, energia, contadas pelo sistema) passam
   a uma história: cada TROÇO entre duas paragens tem o seu custo, e um troço fora do normal dá uma ANOMALIA com os
   números que a provam. O tempo é o que o programa correu (parado num breakpoint não conta). Um recurso que a máquina
   não mede fica `null` — nunca zero, nunca estimado. PURO: sem DOM, sem `window`, sem relógio próprio. */

/** `procusage::Usage`: os contadores só crescem; `mem` e `npuMem` são «agora» (bytes). */
export interface Usage {
  cpuMs: number;
  mem: number;
  memPeak: number;
  diskRead: number | null;
  diskWritten: number | null;
  gpuMs: number | null;
  npuMem: number | null;
  npuMs: number | null;
  energyMj: number | null;
}

/** Um sítio do programa (onde parou); `null` = o arranque (ou o fim). */
export interface Place { func: string; file: string; line: number }

/** Uma leitura, no tempo que o programa já correu (ms). */
export interface Sample { t: number; u: Usage }

/** O custo de um troço; `mem` é a diferença (pode ser negativa). */
export interface Leg {
  from: Place | null;
  to: Place | null;
  ms: number;
  cpuMs: number;
  mem: number;
  disk: number | null;
  gpuMs: number | null;
  npuMs: number | null;
}

export type FindingKind = "memGrowth" | "memJump" | "cpuHot" | "diskHeavy" | "gpuHot" | "waiting";
export interface Finding {
  kind: FindingKind;
  from: Place | null;
  /** onde parou depois; ausente enquanto o troço ainda corre */
  to?: Place | null;
  /** os números da evidência (a vista formata-os): ms, cpuMs, mem, disk, gpuMs, hits */
  n: Record<string, number>;
}

export interface Meter {
  samples: Sample[];
  /** a leitura com que o troço actual começou (null: ainda não há) */
  base: Sample | null;
  from: Place | null;
  legs: Leg[];
  findings: Finding[];
  /** a memória de cada vez que parou no mesmo sítio */
  hits: Record<string, number[]>;
  /** o tempo que correu, e desde quando corre (null: parado) */
  ran: number;
  since: number | null;
  /** o processo já existia quando se anexou: o que gastou antes não é desta sessão */
  attached: boolean;
}

const MB = 1024 * 1024;
/** A partir de quando um troço é uma anomalia. Altos de propósito: um aviso a mais ensina a ignorá-los. */
export const LIMITS = {
  /** memória que apareceu num só troço */
  jump: 32 * MB,
  /** crescimento contínuo num troço a correr, e o número de leituras que o provam */
  growth: 64 * MB, growthSamples: 8,
  /** o mesmo breakpoint, cada vez com mais memória */
  hits: 4, hitsGrowth: 8 * MB,
  /** um núcleo cheio durante este tempo de CPU */
  busy: 0.9, busyMs: 2000,
  /** à espera: correu este tempo e quase não usou CPU nem disco */
  idle: 0.05, idleMs: 1000, idleDisk: MB,
  disk: 64 * MB,
} as const;
/** As leituras guardadas (uma sessão longa não cresce sem fim). */
export const MAX_SAMPLES = 240;

const ZERO: Usage = { cpuMs: 0, mem: 0, memPeak: 0, diskRead: 0, diskWritten: 0, gpuMs: 0, npuMem: 0, npuMs: 0, energyMj: 0 };

export const newMeter = (attached = false): Meter =>
  ({ samples: [], base: attached ? null : { t: 0, u: ZERO }, from: null, legs: [], findings: [], hits: {}, ran: 0, since: null, attached });

const ranAt = (m: Meter, now: number): number => m.ran + (m.since === null ? 0 : Math.max(0, now - m.since));

/** O programa voltou a correr. */
export const meterResume = (m: Meter, now: number): Meter => (m.since === null ? { ...m, since: now } : m);

const minus = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : Math.max(0, a - b));
export const diskOf = (u: Usage): number | null => (u.diskRead === null || u.diskWritten === null ? null : u.diskRead + u.diskWritten);

function push(list: Sample[], s: Sample): Sample[] {
  const last = list[list.length - 1];
  const out = last && last.t === s.t ? [...list.slice(0, -1), s] : [...list, s];
  /* as mais antigas perdem metade da resolução; os contadores são acumulados, por isso nada se perde no total */
  if (out.length <= MAX_SAMPLES) return out;
  const half = Math.floor(out.length / 2);
  return [...out.slice(0, half).filter((_, i) => i % 2 === 0), ...out.slice(half)];
}

function legOf(m: Meter, s: Sample, to: Place | null): Leg | null {
  const b = m.base;
  if (!b) return null;
  return {
    from: m.from, to, ms: s.t - b.t, cpuMs: Math.max(0, s.u.cpuMs - b.u.cpuMs), mem: s.u.mem - b.u.mem,
    disk: minus(diskOf(s.u), diskOf(b.u)), gpuMs: minus(s.u.gpuMs, b.u.gpuMs), npuMs: minus(s.u.npuMs, b.u.npuMs),
  };
}

/** As anomalias de um troço. A correr (`done` falso) só as que já são certas: a espera e o salto só se sabem no fim. */
function judge(m: Meter, leg: Leg, samples: Sample[], done: boolean): Finding[] {
  const out: Finding[] = [];
  const add = (kind: FindingKind, n: Record<string, number>): void => { out.push({ kind, from: leg.from, ...(done ? { to: leg.to } : {}), n }); };
  const mine = samples.filter((s) => m.base && s.t >= m.base.t);
  const rising = mine.length >= LIMITS.growthSamples && mine.every((s, i) => i === 0 || s.u.mem >= mine[i - 1].u.mem);
  if (rising && leg.mem >= LIMITS.growth) add("memGrowth", { mem: leg.mem, ms: leg.ms });
  else if (done && leg.mem >= LIMITS.jump) add("memJump", { mem: leg.mem, ms: leg.ms });
  if (leg.cpuMs >= LIMITS.busyMs && leg.cpuMs >= leg.ms * LIMITS.busy) add("cpuHot", { cpuMs: leg.cpuMs, ms: leg.ms });
  if (leg.gpuMs !== null && leg.gpuMs >= LIMITS.busyMs && leg.gpuMs >= leg.ms * LIMITS.busy) add("gpuHot", { gpuMs: leg.gpuMs, ms: leg.ms });
  if (leg.disk !== null && leg.disk >= LIMITS.disk) add("diskHeavy", { disk: leg.disk, ms: leg.ms });
  if (done && leg.ms >= LIMITS.idleMs && leg.cpuMs < leg.ms * LIMITS.idle && (leg.disk ?? 0) < LIMITS.idleDisk && (leg.gpuMs ?? 0) < leg.ms * LIMITS.idle) add("waiting", { cpuMs: leg.cpuMs, ms: leg.ms });
  return out;
}

export const placeKey = (p: Place | null): string => (p ? `${p.file}:${p.line}` : "");
const idOf = (f: Finding): string => `${f.kind}|${placeKey(f.from)}`;

/** Junta as novas; a mesma anomalia do mesmo sítio (um ciclo) diz-se uma vez, com os números mais recentes. */
function merge(list: Finding[], fresh: Finding[]): Finding[] {
  const out = [...list];
  for (const f of fresh) {
    const i = out.findIndex((x) => idOf(x) === idOf(f));
    if (i < 0) out.push(f); else out[i] = f;
  }
  return out;
}

/** Uma leitura com o programa a correr. */
export function meterSample(m: Meter, now: number, u: Usage): Meter {
  const s: Sample = { t: ranAt(m, now), u }, samples = push(m.samples, s);
  if (!m.base) return { ...m, samples, base: s };
  const leg = legOf(m, s, null)!;
  return { ...m, samples, findings: merge(m.findings, judge(m, leg, samples, false)) };
}

/** O programa parou em `at`: fecha o troço com a leitura feita parado (`u` null: não se conseguiu ler). */
export function meterStop(m: Meter, now: number, u: Usage | null, at: Place): Meter {
  const t = ranAt(m, now), next = { ...m, ran: t, since: null, from: at };
  /* sem leitura não há custo: o troço seguinte também não pode começar numa que não existe */
  if (!u) return { ...next, base: null };
  const s: Sample = { t, u }, samples = push(m.samples, s), leg = legOf(m, s, at);
  const k = placeKey(at), seen = [...(m.hits[k] ?? []), u.mem];
  const fresh = leg ? judge(m, leg, samples, true) : [];
  const run = seen.slice(-LIMITS.hits), known = (f: Finding): boolean => f.kind === "memGrowth" && placeKey(f.to ?? f.from) === k;
  if (run.length === LIMITS.hits && run.every((x, i) => i === 0 || x > run[i - 1]) && u.mem - seen[0] >= LIMITS.hitsGrowth && !fresh.some((f) => f.kind === "memGrowth")) {
    fresh.push({ kind: "memGrowth", from: at, to: at, n: { mem: u.mem - seen[0], hits: seen.length } });
  }
  /* o que cresce a cada volta já está dito: cada volta não é mais uma alocação grande */
  const tell = [...m.findings, ...fresh].some(known) ? fresh.filter((f) => f.kind !== "memJump") : fresh;
  return { ...next, samples, base: s, legs: leg ? [...m.legs, leg].slice(-200) : m.legs, hits: { ...m.hits, [k]: seen }, findings: merge(m.findings, tell) };
}

/** O programa acabou (ou a sessão): o último troço conta até à última leitura. */
export function meterEnd(m: Meter, now: number): Meter {
  if (m.since === null) return m;
  const t = ranAt(m, now), last = m.samples[m.samples.length - 1];
  const leg = last && m.base && last.t > m.base.t ? legOf(m, last, null) : null;
  return { ...m, ran: t, since: null, legs: leg ? [...m.legs, leg] : m.legs };
}

/** O que a sessão toda gastou; null sem nenhuma leitura. */
export function totals(m: Meter): (Leg & { peak: number }) | null {
  const last = m.samples[m.samples.length - 1], first = m.attached ? m.samples[0] : { t: 0, u: ZERO };
  if (!last) return null;
  const leg = legOf({ ...m, base: first, from: null }, last, null)!;
  return { ...leg, ms: m.ran, peak: last.u.memPeak };
}

/* ───── as séries dos gráficos: uma por recurso, cada uma com a sua escala ───── */

export type SeriesKind = "cpu" | "mem" | "disk" | "gpu" | "npu";
/** `points` por ordem no tempo; `now` o último valor; `max` o maior. null: esta máquina não o mede. */
export interface Series { points: Array<{ t: number; v: number }>; now: number; max: number }

/** CPU e GPU em % (100 = um núcleo / a GPU cheia), disco em bytes/s, memória e NPU em bytes (ou % no NPU que conta tempo). */
export function series(m: Meter, kind: SeriesKind): Series | null {
  const start: Sample[] = m.attached ? [] : [{ t: 0, u: ZERO }];
  const all = [...start, ...m.samples];
  const last = m.samples[m.samples.length - 1];
  if (!last) return null;
  const level = (f: (u: Usage) => number | null): Series | null => {
    if (f(last.u) === null) return null;
    const points = m.samples.map((s) => ({ t: s.t, v: f(s.u) ?? 0 }));
    return { points, now: points[points.length - 1].v, max: Math.max(...points.map((p) => p.v)) };
  };
  const rate = (f: (u: Usage) => number | null, k: number): Series | null => {
    if (f(last.u) === null) return null;
    const points: Series["points"] = [];
    let a = all[0];
    for (const b of all.slice(1)) {
      /* duas leituras quase juntas (um passo de microssegundos) dão um ritmo sem sentido: espera pela seguinte */
      if (b.t - a.t < 50) continue;
      points.push({ t: b.t, v: (Math.max(0, (f(b.u) ?? 0) - (f(a.u) ?? 0)) / (b.t - a.t)) * k });
      a = b;
    }
    return { points, now: points.length ? points[points.length - 1].v : 0, max: Math.max(0, ...points.map((p) => p.v)) };
  };
  switch (kind) {
    case "cpu": return rate((u) => u.cpuMs, 100);
    case "gpu": return rate((u) => u.gpuMs, 100);
    case "disk": return rate(diskOf, 1000);
    case "mem": { const s = level((u) => u.mem); return s && { ...s, max: Math.max(s.max, last.u.memPeak) }; }
    case "npu": return last.u.npuMs !== null ? rate((u) => u.npuMs, 100) : level((u) => u.npuMem);
  }
}

/** Os pontos de uma linha numa caixa w×h, com a base em zero. */
export function sparkPoints(s: Series, w: number, h: number): Array<[number, number]> {
  if (!s.points.length) return [];
  const t0 = s.points[0].t, dt = Math.max(1, s.points[s.points.length - 1].t - t0), max = s.max || 1;
  const r = (x: number): number => Math.round(x * 10) / 10;
  return s.points.map((p) => [s.points.length === 1 ? w : r(((p.t - t0) / dt) * w), r(h - (p.v / max) * h)]);
}

/* ───── como se lêem os números ───── */
export function fmtBytes(n: number): string {
  const a = Math.abs(n);
  if (a < 1024) return `${Math.round(n)} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let v = n / 1024, i = 0;
  while (Math.abs(v) >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10} ${u[i]}`;
}
export function fmtDur(ms: number): string {
  if (ms < 1) return "<1 ms";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return ms < 60_000 ? `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}
/** A CPU de um troço em % de um núcleo; null quando durou tão pouco que a percentagem não diz nada. */
export const cpuShare = (l: { ms: number; cpuMs: number }): number | null => (l.ms < 50 ? null : Math.round((l.cpuMs / l.ms) * 100));
