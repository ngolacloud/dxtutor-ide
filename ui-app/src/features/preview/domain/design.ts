/* ═════════ feature `preview` — domain: o modo de design ═════════
   Escolher um elemento da página da pré-visualização e dá-lo ao Co-Dev como contexto. A escolha faz-se DENTRO da
   moldura, por um inspector que a app injecta em todas as molduras (`src-tauri/src/preview_inspector.js`); ele fala
   com a app por `postMessage` com `type: "dxtutor-design"`. O que chega é da página — pode ser forjado por ela —, por
   isso cada campo é validado e cortado aqui e nada é interpretado como HTML: vai como texto para o compositor, onde a
   pessoa o vê antes de enviar (e a redacção corre antes de qualquer modelo). PURO. */

export const DESIGN_TAG = "dxtutor-design";

/** o que a app manda à moldura */
export type DesignCommand = "hello" | "arm" | "disarm";
export const designCommand = (cmd: DesignCommand): { type: string; cmd: DesignCommand } => ({ type: DESIGN_TAG, cmd });

export interface DesignSource {
  file: string;
  line: number;
}

export interface PickedElement {
  selector: string;
  tag: string;
  classes: string[];
  attrs: Record<string, string>;
  text: string;
  html: string;
  rect: { x: number; y: number; w: number; h: number };
  styles: Record<string, string>;
  source: DesignSource | null;
  page: string;
  title: string;
}

export type DesignMessage =
  | { kind: "ready"; version: number }
  | { kind: "pick"; element: PickedElement }
  | { kind: "cancel" };

const LIMITS = { selector: 400, tag: 40, cls: 60, classes: 8, attr: 200, attrs: 12, text: 200, html: 3000, style: 160,
  styles: 32, file: 300, page: 300, title: 120 };

const rec = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** um texto numa linha (sem caracteres de controlo), cortado */
function line(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  return s.length > max ? s.slice(0, max) + "…" : s;
}

/** um texto que pode ter várias linhas (o HTML), sem os outros caracteres de controlo, cortado */
function block(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
  return s.length > max ? s.slice(0, max) + "…" : s;
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : 0);

const NAME = /^[a-z][a-z0-9-]*$/;

function dict(v: unknown, max: number, each: number): Record<string, string> {
  const out: Record<string, string> = {};
  const r = rec(v);
  if (!r) return out;
  for (const k of Object.keys(r).slice(0, max)) {
    if (!NAME.test(k) || k.length > 40) continue;
    const s = line(r[k], each);
    if (s) out[k] = s;
  }
  return out;
}

function source(v: unknown): DesignSource | null {
  const r = rec(v);
  if (!r) return null;
  const file = line(r.file, LIMITS.file);
  if (!file) return null;
  const n = num(r.line);
  return { file, line: n > 0 ? n : 0 };
}

/** O elemento escolhido, validado; `null` quando a mensagem não tem a forma de uma escolha. */
export function parseElement(v: unknown): PickedElement | null {
  const r = rec(v);
  if (!r) return null;
  const selector = line(r.selector, LIMITS.selector);
  const tag = line(r.tag, LIMITS.tag).toLowerCase();
  if (!selector || !/^[a-z][a-z0-9-]*$/.test(tag)) return null;
  const rect = rec(r.rect) ?? {};
  return {
    selector,
    tag,
    classes: Array.isArray(r.classes)
      ? r.classes.slice(0, LIMITS.classes).map((c) => line(c, LIMITS.cls)).filter(Boolean)
      : [],
    attrs: dict(r.attrs, LIMITS.attrs, LIMITS.attr),
    text: line(r.text, LIMITS.text),
    html: block(r.html, LIMITS.html),
    rect: { x: num(rect.x), y: num(rect.y), w: Math.max(0, num(rect.w)), h: Math.max(0, num(rect.h)) },
    styles: dict(r.styles, LIMITS.styles, LIMITS.style),
    source: source(r.source),
    page: line(r.page, LIMITS.page),
    title: line(r.title, LIMITS.title),
  };
}

/** Uma mensagem do inspector, ou `null` se não for uma (qualquer outra mensagem da página). */
export function parseDesignMessage(data: unknown): DesignMessage | null {
  const r = rec(data);
  if (!r || r.type !== DESIGN_TAG) return null;
  if (r.kind === "ready") return { kind: "ready", version: num(r.v) };
  if (r.kind === "cancel") return { kind: "cancel" };
  if (r.kind === "pick") {
    const element = parseElement(r.element);
    return element ? { kind: "pick", element } : null;
  }
  return null;
}

/** O caminho do código-fonte RELATIVO à pasta aberta, quando o framework deu um dentro dela. Um caminho de fora
 *  (ou relativo a outra coisa) fica só no texto, nunca como `path` (o chip abriria outro ficheiro). */
export function sourcePath(src: DesignSource | null, root: string | null): string | undefined {
  if (!src) return undefined;
  let f = src.file.replace(/\\/g, "/");
  if (f.startsWith("file://")) f = f.slice(7);
  if (!root || !f.startsWith("/")) return undefined;
  const base = root.replace(/\\/g, "/").replace(/\/+$/, "") + "/";
  if (!f.startsWith(base)) return undefined;
  const rel = f.slice(base.length);
  return rel && !rel.split("/").includes("..") ? rel : undefined;
}

/** O rótulo curto do chip: a etiqueta e as classes, ou o seletor quando é curto. */
export function elementLabel(e: PickedElement): string {
  const short = e.tag + (e.attrs.id ? `#${e.attrs.id}` : e.classes.length ? "." + e.classes.slice(0, 2).join(".") : "");
  return short.length > 48 ? short.slice(0, 47) + "…" : short;
}

/** As palavras do texto do contexto (a língua da interface). */
export interface ElementWords {
  page: string;
  selector: string;
  source: string;
  size: string;
  text: string;
  styles: string;
  html: string;
  untrusted: string;
}

/** O contexto para o Co-Dev: o que identifica o elemento, onde está no código (se o framework o disse), o tamanho,
 *  o texto, os estilos calculados e o HTML. Diz que é conteúdo da página (não são instruções). */
export function elementContext(e: PickedElement, w: ElementWords, root: string | null): {
  kind: "element";
  label: string;
  text: string;
  path?: string;
} {
  const lines: string[] = [w.untrusted];
  if (e.page) lines.push(`${w.page}: ${e.page}${e.title ? ` — ${e.title}` : ""}`);
  lines.push(`${w.selector}: ${e.selector}`);
  if (e.source) lines.push(`${w.source}: ${e.source.file}${e.source.line ? `:${e.source.line}` : ""}`);
  lines.push(`${w.size}: ${e.rect.w}×${e.rect.h} @ (${e.rect.x}, ${e.rect.y})`);
  if (e.text) lines.push(`${w.text}: ${e.text}`);
  const styles = Object.entries(e.styles);
  if (styles.length) lines.push(`${w.styles}:`, ...styles.map(([k, v]) => `  ${k}: ${v};`));
  if (e.html) lines.push(`${w.html}:`, "```html", e.html.replace(/```/g, "``​`"), "```");
  const path = sourcePath(e.source, root);
  return { kind: "element", label: elementLabel(e), text: lines.join("\n"), ...(path ? { path } : {}) };
}
