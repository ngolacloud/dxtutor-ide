/* ═══════════ Co-Dev — domínio: o formulário que um servidor MCP pede (H7, elicitação) ═══════════
   Um servidor MCP pede à PESSOA alguns valores a meio de uma chamada. O Rust já leu e validou o formulário
   (`tutor_agent::mcp::elicit`): campos planos de texto (com `email`/`uri`/`date`/`date-time`), número, sim/não,
   escolha e lista de escolhas (a escolha múltipla da especificação 2025-11-25, com `minItems`/`maxItems`). Aqui: o payload do evento estreitado e o que a pessoa escreveu convertido para o conteúdo (números como
   números, vazio opcional fora). O Rust valida outra vez a resposta. PURO. */

export type ElicitKind =
  | { type: "text"; format?: string; minLength?: number; maxLength?: number }
  | { type: "number"; integer: boolean; minimum?: number; maximum?: number }
  | { type: "boolean" }
  | { type: "choice"; options: Array<[string, string]> }
  | { type: "multiChoice"; options: Array<[string, string]>; minItems?: number; maxItems?: number };

/** O que a pessoa pôs num campo: texto, sim/não, ou os valores escolhidos de uma lista. */
export type ElicitRaw = string | boolean | string[];

export interface ElicitField {
  name: string;
  title: string;
  description?: string;
  required: boolean;
  default?: unknown;
  /** o que cada escolha quer dizer (valor → descrição), quando quem pergunta o diz */
  hints?: Record<string, string>;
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
    case "choice":
    case "multiChoice": {
      if (!Array.isArray(v.options)) return null;
      const options = v.options
        .filter((o): o is [string, string] => Array.isArray(o) && typeof o[0] === "string" && typeof o[1] === "string")
        .map((o): [string, string] => [o[0], o[1]]);
      if (!options.length) return null;
      return v.type === "choice" ? { type: "choice", options } : { type: "multiChoice", options, minItems: num(v.minItems), maxItems: num(v.maxItems) };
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
      ...(isObj(f.hints) ? { hints: Object.fromEntries(Object.entries(f.hints).filter((h): h is [string, string] => typeof h[1] === "string")) } : {}),
      kind,
    });
  }
  if (!fields.length) return null;
  return { session: str(p.session) ?? null, request: p.request, server: str(p.server) ?? "?", message: p.message, fields };
}

/** O valor inicial de um campo no formulário (o `default` do servidor, quando é do tipo certo). */
export function initialValue(f: ElicitField): ElicitRaw {
  const d = f.default;
  if (f.kind.type === "boolean") return d === true;
  if (f.kind.type === "multiChoice") {
    const known = new Set(f.kind.options.map(([v]) => v));
    return Array.isArray(d) ? d.filter((x): x is string => typeof x === "string" && known.has(x)) : [];
  }
  if (f.kind.type === "choice") return typeof d === "string" && f.kind.options.some(([v]) => v === d) ? d : "";
  if (typeof d === "string" || typeof d === "number") return String(d);
  return "";
}

/** O que a pessoa escreveu → o conteúdo da resposta; `missing` = os títulos dos obrigatórios vazios, `invalid` =
 *  os que não são números, `count` = as listas com escolhas a menos ou a mais. */
export function collect(
  fields: ElicitField[],
  raw: Record<string, ElicitRaw>,
): { content: Record<string, unknown> } | { missing: string[]; invalid: string[]; count: string[] } {
  const content: Record<string, unknown> = {};
  const missing: string[] = [];
  const invalid: string[] = [];
  const count: string[] = [];
  for (const f of fields) {
    const v = raw[f.name];
    if (f.kind.type === "boolean") {
      content[f.name] = v === true;
      continue;
    }
    if (f.kind.type === "multiChoice") {
      const picked = Array.isArray(v) ? [...new Set(v)] : [];
      if (!picked.length) {
        if (f.required) missing.push(f.title);
        continue;
      }
      const { minItems, maxItems } = f.kind;
      if ((minItems !== undefined && picked.length < minItems) || (maxItems !== undefined && picked.length > maxItems)) count.push(f.title);
      else content[f.name] = picked;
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
  return missing.length || invalid.length || count.length ? { missing, invalid, count } : { content };
}
