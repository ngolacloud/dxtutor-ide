/* ═══════════ O histórico de edições do editor: anular e refazer (2026-12-01) ═══════════
   O WebKitGTK (a app no Linux) não liga Ctrl+Z/Ctrl+Y ao anular da textarea — deixa-o à aplicação —, e o anular nativo
   perde-se sempre que o código muda o texto (uma sugestão aceite, um rename, o Co-Dev, a troca de separador). O editor
   guarda aqui, por ficheiro, cada mudança do TEXTO DO FICHEIRO como uma diferença (onde, o que saiu, o que entrou),
   como o VS Code: o histórico de um ficheiro sobrevive à troca de separador, e uma mudança que não veio do teclado
   (o disco, o Co-Dev, o servidor de linguagem) também se anula. Puro: sem DOM nem window. */

export type Sel = readonly [number, number];

export interface Edit {
  /** onde a mudança começa no texto de antes (e no de depois) */
  at: number;
  removed: string;
  inserted: string;
  /** a selecção antes e depois da mudança (repõe-se ao anular e ao refazer) */
  before: Sel;
  after: Sel;
  time: number;
  /** escrita (pode juntar-se à anterior) ou outra coisa (um passo sozinho) */
  typing: boolean;
}

/** a parte que mudou entre dois textos (o maior início e o maior fim comuns); null se são iguais */
export function diff(a: string, b: string): { at: number; removed: string; inserted: string } | null {
  if (a === b) return null;
  const max = Math.min(a.length, b.length);
  let s = 0;
  while (s < max && a.charCodeAt(s) === b.charCodeAt(s)) s++;
  let e = 0;
  while (e < max - s && a.charCodeAt(a.length - 1 - e) === b.charCodeAt(b.length - 1 - e)) e++;
  return { at: s, removed: a.slice(s, a.length - e), inserted: b.slice(s, b.length - e) };
}

/** escrever ou apagar seguido, sem pausa nem mudança de linha, é um só passo (como no VS Code) */
const JOIN_MS = 1000;
const MAX = 500;

function joins(prev: Edit, next: Edit): boolean {
  if (!prev.typing || !next.typing || next.time - prev.time > JOIN_MS) return false;
  if (next.inserted.includes("\n") || prev.inserted.includes("\n")) return false;
  /* escrever: a letra nova vem logo a seguir à anterior */
  if (!prev.removed && !next.removed && next.inserted) return next.at === prev.at + prev.inserted.length;
  /* apagar para trás (Backspace) ou para a frente (Delete) */
  if (!prev.inserted && !next.inserted && next.removed) return next.at + next.removed.length === prev.at || next.at === prev.at;
  return false;
}

function merge(prev: Edit, next: Edit): Edit {
  if (!prev.removed) return { ...prev, inserted: prev.inserted + next.inserted, after: next.after, time: next.time };
  /* Backspace: o que sai fica à esquerda do que já saiu; Delete: à direita */
  return next.at < prev.at
    ? { ...prev, at: next.at, removed: next.removed + prev.removed, after: next.after, time: next.time }
    : { ...prev, removed: prev.removed + next.removed, after: next.after, time: next.time };
}

interface Track {
  undo: Edit[];
  redo: Edit[];
  /** o texto do ficheiro depois do último passo guardado */
  last: string;
}

export interface Restored {
  text: string;
  sel: Sel;
}

export function makeEditHistory() {
  const files = new Map<string, Track>();
  const track = (key: string, text: string): Track => {
    let t = files.get(key);
    if (!t) files.set(key, (t = { undo: [], redo: [], last: text }));
    return t;
  };
  /** o texto do ficheiro é `text`: se mudou desde o último, a mudança fica guardada como um passo */
  function observe(key: string, text: string, o: { before?: Sel; after?: Sel; typing?: boolean; now?: number } = {}): void {
    const t = files.get(key);
    if (!t) { track(key, text); return; }
    const d = diff(t.last, text);
    if (!d) return;
    const end = d.at + d.inserted.length;
    const e: Edit = { ...d, before: o.before ?? [d.at, d.at + d.removed.length], after: o.after ?? [end, end], time: o.now ?? Date.now(), typing: !!o.typing };
    const top = t.undo[t.undo.length - 1];
    if (top && joins(top, e)) t.undo[t.undo.length - 1] = merge(top, e);
    else { t.undo.push(e); if (t.undo.length > MAX) t.undo.shift(); }
    t.redo = [];
    t.last = text;
  }
  /** anula o último passo sobre o texto de agora (uma mudança ainda não vista é ela o último passo) */
  function undo(key: string, text: string): Restored | null {
    observe(key, text);
    const t = files.get(key)!, e = t.undo.pop();
    if (!e) return null;
    const out = text.slice(0, e.at) + e.removed + text.slice(e.at + e.inserted.length);
    t.redo.push(e);
    t.last = out;
    return { text: out, sel: e.before };
  }
  function redo(key: string, text: string): Restored | null {
    const t = files.get(key);
    /* o texto mudou depois de anular: o que havia para refazer já não se aplica */
    if (!t || t.last !== text) { observe(key, text); return null; }
    const e = t.redo.pop();
    if (!e) return null;
    const out = text.slice(0, e.at) + e.inserted + text.slice(e.at + e.removed.length);
    t.undo.push(e);
    t.last = out;
    return { text: out, sel: e.after };
  }
  return {
    observe,
    undo,
    redo,
    /** um ficheiro que mudou de nome leva o histórico; um apagado perde-o */
    move(from: string, to: string): void { const t = files.get(from); if (t) { files.delete(from); files.set(to, t); } },
    forget(key: string): void { files.delete(key); },
    depth: (key: string) => ({ undo: files.get(key)?.undo.length ?? 0, redo: files.get(key)?.redo.length ?? 0 }),
  };
}

export type EditHistory = ReturnType<typeof makeEditHistory>;
