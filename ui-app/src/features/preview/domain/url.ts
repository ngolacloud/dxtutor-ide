/* ═════════ feature `preview` — domínio: que endereço se pode pré-visualizar ═════════
   A pré-visualização mostra, num separador do editor, o que um servidor desta máquina serve: SÓ http/https em
   `localhost` ou `127.0.0.1` (os mesmos que o CSP da app deixa abrir numa moldura). O que se escreve é aceite como
   se escreve num browser — `3000`, `:3000/admin`, `localhost:5173`, `http://127.0.0.1:8000/x` — e `0.0.0.0`/`[::1]`
   passam a `localhost` (um servidor que escuta em todas as interfaces responde lá; o CSP não aceita um IPv6).
   PURO: sem DOM, sem `window`. */

export type PreviewError = "empty" | "scheme" | "credentials" | "host" | "port" | "invalid";

export interface PreviewUrl {
  /** o endereço normalizado, como vai para a moldura */
  url: string;
  /** `http://localhost:3000` */
  origin: string;
  port: number;
  /** `localhost:3000/admin` — o rótulo do separador */
  label: string;
}

export type Parsed = { ok: true; value: PreviewUrl } | { ok: false; error: PreviewError };

const SAME_AS_LOCALHOST = new Set(["localhost", "0.0.0.0", "[::1]", "::1", "[::]"]);

export function parsePreviewUrl(input: string): Parsed {
  let s = input.trim();
  if (!s) return { ok: false, error: "empty" };
  if (/^\d+([/?#]|$)/.test(s)) s = `localhost:${s}`;
  else if (/^:\d+/.test(s)) s = `localhost${s}`;
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(s);
  if (!scheme) s = `http://${s}`;
  else if (!/^https?$/i.test(scheme[1])) return { ok: false, error: "scheme" };
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return { ok: false, error: "invalid" };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, error: "scheme" };
  if (u.username || u.password) return { ok: false, error: "credentials" };
  const host = u.hostname.toLowerCase();
  if (SAME_AS_LOCALHOST.has(host)) u.hostname = "localhost";
  else if (host !== "127.0.0.1") return { ok: false, error: "host" };
  const port = u.port ? Number(u.port) : u.protocol === "https:" ? 443 : 80;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { ok: false, error: "port" };
  const path = u.pathname === "/" ? "" : u.pathname;
  return {
    ok: true,
    value: { url: u.href, origin: u.origin, port, label: `${u.hostname}:${port}${path}${u.search}` },
  };
}

/** Uma porta em escuta, como o `ports_list` a dá (só os campos de que precisamos). */
export interface SeenPort {
  port: number;
  address: string;
  process: string | null;
  pid: number | null;
  inWorkspace: boolean;
}

export interface Candidate {
  url: string;
  label: string;
  detail: string;
  /** um processo desta pasta, ou uma porta do RUN */
  ours: boolean;
}

const REACHABLE = new Set(["0.0.0.0", "::", "127.0.0.1", "::1", "localhost", "*"]);

/** Uma porta em escuta pode ver-se por `localhost`? (uma presa só a um endereço da rede local não pode) */
export const reachable = (p: Pick<SeenPort, "address">): boolean => REACHABLE.has(p.address);

/** O que a paleta oferece: primeiro as portas do RUN e as dos processos desta pasta, depois as outras do
 *  utilizador; uma porta só uma vez; só as que se vêem por `localhost`. */
export function candidates(ports: SeenPort[], runPorts: number[]): Candidate[] {
  const seen = new Set<number>();
  const out: Candidate[] = [];
  const add = (port: number, detail: string, ours: boolean): void => {
    if (seen.has(port)) return;
    seen.add(port);
    out.push({ url: `http://localhost:${port}/`, label: `localhost:${port}`, detail, ours });
  };
  const proc = (p: SeenPort): string => (p.process ? `${p.process}${p.pid ? ` ${p.pid}` : ""}` : "");
  for (const port of runPorts) {
    const p = ports.find((x) => x.port === port && reachable(x));
    if (p) add(port, proc(p), true);
  }
  for (const p of ports) if (p.inWorkspace && reachable(p)) add(p.port, proc(p), true);
  for (const p of ports) if (!p.inWorkspace && reachable(p)) add(p.port, proc(p), false);
  return out;
}

/** A porta escuta agora? (`null` = não se sabe: sem backend) */
export function listening(ports: SeenPort[] | null, port: number): boolean | null {
  if (!ports) return null;
  return ports.some((p) => p.port === port && reachable(p));
}
