/* ═══════════ os valores CALCULADOS dos estilos, postos depois de desenhar (ADR-0012 B6) ═══════════
   Um atributo `style="…"` no markup obriga o CSP a `style-src 'unsafe-inline'`. Um valor fixo é uma classe; um que
   só se sabe ao desenhar (a cor de um assistente, a largura de uma barra) viaja num `data-sty-*` e esta função
   põe-no no elemento pelo CSSOM, que o CSP não trava. Quem desenha chama-a logo a seguir ao `innerHTML`. */
const SET: Record<string, (el: HTMLElement, value: string) => void> = {
  /** o fundo (as bolinhas e os avatares) */
  "data-sty-bg": (el, v) => { el.style.background = v; },
  /** a cor do texto */
  "data-sty-fg": (el, v) => { el.style.color = v; },
  /** a largura (as barras) */
  "data-sty-w": (el, v) => { el.style.width = v; },
  /** a cor que o CSS da feature lê em `var(--c)` */
  "data-sty-c": (el, v) => { el.style.setProperty("--c", v); },
};

export function applyDrawnStyles(root: ParentNode | null | undefined): void {
  if (!root) return;
  for (const [attr, set] of Object.entries(SET)) {
    root.querySelectorAll<HTMLElement>(`[${attr}]`).forEach((el) => set(el, el.getAttribute(attr) ?? ""));
  }
}
