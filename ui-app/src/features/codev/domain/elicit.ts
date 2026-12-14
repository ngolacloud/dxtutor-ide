/* ═══════════ Co-Dev — domínio: o formulário que um servidor MCP pede (H7, elicitação) ═══════════
   Um servidor MCP pede à PESSOA alguns valores a meio de uma chamada. O Rust já leu e validou o formulário
   (`tutor_agent::mcp::elicit`): campos planos de texto (com `email`/`uri`/`date`/`date-time`), número, sim/não e
   escolha. Aqui: o payload do evento estreitado e o que a pessoa escreveu convertido para o conteúdo (números como
   números, vazio opcional fora). O Rust valida outra vez a resposta. PURO. */

export type ElicitKind =
  | { type: "text"; format?: string; minLength?: number; maxLength?: number }
  | { type: "number"; integer: boolean; minimum?: number; maximum?: number }
  | { type: "boolean" }
  | { type: "choice"; options: Array<[string, string]> };

export interface ElicitField {
  name: string;
  title: string;
  description?: string;
  required: boolean;
  default?: unknown;
  kind: ElicitKind;
}

export interface ElicitForm {
  session: string | null;
  request: string;
  server: string;
  message: string;
  fields: ElicitField[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

function kindOf(v: unknown): ElicitKind | null {
  if (!isObj(v)) return null;
  switch (v.type) {
    case "text":
      return { type: "text", format: str(v.format), minLength: num(v.minLength), maxLength: num(v.maxLength) };
    case "number":
      return { type: "number", integer: v.integer === true, minimum: num(v.minimum), maximum: num(v.maximum) };
    case "boolean":
      return { type: "boolean" };
    case "choice": {
      if (!Array.isArray(v.options)) return null;
      const options = v.options
        .filter((o): o is [string, string] => Array.isArray(o) && typeof o[0] === "string" && typeof o[1] === "string")
        .map((o): [string, string] => [o[0], o[1]]);
      return options.length ? { type: "choice", options } : null;
    }
    default:
      return null;
  }
}

/** O payload do `codev-agent://elicit`, ou `null` se não é um formulário que se mostre. */
export function parseElicitForm(p: unknown): ElicitForm | null {
  if (!isObj(p) || typeof p.request !== "string" || !p.request || typeof p.message !== "string" || !Array.isArray(p.fields)) return null;
  const fields: ElicitField[] = [];
  for (const f of p.fields) {
    if (!isObj(f) || typeof f.name !== "string") return null;
    const kind = kindOf(f.kind);
    if (!kind) return null;
    fields.push({
      name: f.name,
      title: str(f.title) || f.name,
      description: str(f.description),
      required: f.required === true,
      default: f.default,
      kind,
    });
  }
  if (!fields.length) return null;
  return { session: str(p.session) ?? null, request: p.request, server: str(p.server) ?? "?", message: p.message, fields };
}

/** O valor inicial de um campo no formulário (o `default` do servidor, quando é do tipo certo). */
export function initialValue(f: ElicitField): string | boolean {
  const d = f.default;
  if (f.kind.type === "boolean") return d === true;
  if (f.kind.type === "choice") return typeof d === "string" && f.kind.options.some(([v]) => v === d) ? d : "";
  if (typeof d === "string" || typeof d === "number") return String(d);
  return "";
}

/** O que a pessoa escreveu → o conteúdo da resposta; `missing` = os títulos dos obrigatórios vazios, `invalid` =
 *  os que não são números. */
export function collect(
  fields: ElicitField[],
  raw: Record<string, string | boolean>,
): { content: Record<string, unknown> } | { missing: string[]; invalid: string[] } {
  const content: Record<string, unknown> = {};
  const missing: string[] = [];
  const invalid: string[] = [];
  for (const f of fields) {
    const v = raw[f.name];
    if (f.kind.type === "boolean") {
      content[f.name] = v === true;
      continue;
    }
    const s = typeof v === "string" ? v.trim() : "";
    if (!s) {
      if (f.required) missing.push(f.title);
      continue;
    }
    if (f.kind.type === "number") {
      const n = Number(s.replace(",", "."));
      if (!Number.isFinite(n) || (f.kind.integer && !Number.isInteger(n))) invalid.push(f.title);
      else content[f.name] = n;
      continue;
    }
    content[f.name] = s;
  }
  return missing.length || invalid.length ? { missing, invalid } : { content };
}
