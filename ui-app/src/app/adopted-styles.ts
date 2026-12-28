/* ═══════════ folhas de estilo criadas em execução (ADR-0012 B7) ═══════════
   O CSP da app é `style-src 'self'`: um `<style>` criado em execução e um atributo `style` escrito por texto não têm
   efeito. O que só se sabe em execução (o tema de uma extensão, as cores do terminal) vai numa folha construída
   (`adoptedStyleSheets`) ou pelo CSSOM (`el.style.…`): um texto que chegue à página pelo markup não consegue nenhum dos dois. */

export interface AdoptedStyle { set(css: string): void; remove(): void }

/** Uma folha nova, depois de todas as do documento. */
export function adoptStyle(css = ""): AdoptedStyle {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return {
    set: (t) => sheet.replaceSync(t),
    remove: () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet); },
  };
}

/* ── o xterm ── cria `<style>` para o tema e as medidas, e escreve a cor RGB de cada célula com `setAttribute("style")`.
   O nosso `createElement` cria os mesmos elementos, com esses dois caminhos desviados para os que o CSP deixa. */

/** O que o xterm julga ser um `<style>`: um elemento sem conteúdo, cujo `textContent` vai para uma folha adoptada. */
function styleStandIn(): HTMLElement {
  const el = Document.prototype.createElement.call(document, "template"), style = adoptStyle();
  let css = "";
  Object.defineProperty(el, "textContent", { get: () => css, set: (t: string) => { css = t; style.set(t); } });
  el.remove = () => { style.remove(); Element.prototype.remove.call(el); };
  return el;
}
function setAttributeByCssom(this: HTMLElement, name: string, value: string): void {
  if (name === "style") this.style.cssText = value;
  else Element.prototype.setAttribute.call(this, name, value);
}
function createElement(tag: string, options?: ElementCreationOptions): HTMLElement {
  if (tag === "style") return styleStandIn();
  const el = Document.prototype.createElement.call(document, tag, options);
  if (tag === "span") el.setAttribute = setAttributeByCssom;
  return el;
}

interface XtermInside { _core?: { _renderService?: { _renderer?: { value?: { _rowFactory?: { _document: unknown } } } } } }

/** Abre o terminal com o nosso `createElement`. A opção `documentOverride` do xterm 6.0.0 não chega: a barra de
 *  deslocamento e a fábrica das linhas usam o `document` da janela na mesma. Por isso a janela cria como o nosso só enquanto
 *  o terminal abre (é aí que nascem os `<style>`), e a fábrica das linhas, que cria células a cada pintura, fica com ele.
 *  Se uma versão nova do xterm mudar por dentro, o passo `terminalStyles` do auto-teste falha. */
export function openTerminal(term: { open(host: HTMLElement): void }, host: HTMLElement): void {
  document.createElement = createElement as typeof document.createElement;
  try { term.open(host); } finally { delete (document as { createElement?: unknown }).createElement; }
  const rows = (term as XtermInside)._core?._renderService?._renderer?.value?._rowFactory;
  if (rows) rows._document = { createElement };
}
