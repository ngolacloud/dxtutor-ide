/* ═══════════ os valores CALCULADOS dos estilos, postos depois de desenhar (ADR-0012 B6) ═══════════
   Um atributo de estilo escrito no markup obriga o CSP a `style-src 'unsafe-inline'`. Um valor fixo é uma classe; um que
   só se sabe ao desenhar (a cor de um assistente, a largura de uma barra) viaja num `data-sty-*` e esta função
   põe-no no elemento pelo CSSOM, que o CSP não trava. Quem desenha chama-a logo a seguir ao `innerHTML`. */
const SET: Record<string, (el: HTMLElement, value: string) => void> = {
  /** o fundo (as bolinhas e os avatares) */
  "data-sty-bg": (el, v) => { el.style.background = v; },
  /** a cor do texto */
  "data-sty-fg": (el, v) => { el.style.color = v; },
  /** a largura (as barras) */
  "data-sty-w": (el, v) => { el.style.width = v; },
  /** a altura (as colunas de um gráfico) */
  "data-sty-ht": (el, v) => { el.style.height = v; },
  /** a posição a partir da esquerda (as faixas das threads) */
  "data-sty-l": (el, v) => { el.style.left = v; },
  /** o recuo à esquerda (uma árvore) */
  "data-sty-pl": (el, v) => { el.style.paddingLeft = v; },
  /** a parte da linha (um segmento de uma barra) */
  "data-sty-flex": (el, v) => { el.style.flex = v; },
  /** as colunas de uma grelha */
  "data-sty-cols": (el, v) => { el.style.gridTemplateColumns = v; },
  /** o matiz de um serviço (`var(--h)`) e o calor de uma linha (`var(--hd-heat)`) */
  "data-sty-h": (el, v) => { el.style.setProperty("--h", v); },
  "data-sty-heat": (el, v) => { el.style.setProperty("--hd-heat", v); },
  /** a idade de um bloco do blame e a largura do desenho do Commit Graph, que o CSS lê em `var(…)` */
  "data-sty-gx-heat": (el, v) => { el.style.setProperty("--gx-heat", v); },
  "data-sty-gw": (el, v) => { el.style.setProperty("--gw", v); },
  /** o arco de um anel (a nota da revisão) */
  "data-sty-deg": (el, v) => { el.style.setProperty("--deg", v); },
  /** a cor que o CSS da feature lê em `var(--c)` */
  "data-sty-c": (el, v) => { el.style.setProperty("--c", v); },
};

export function applyDrawnStyles(root: ParentNode | null | undefined): void {
  if (!root) return;
  for (const [attr, set] of Object.entries(SET)) {
    root.querySelectorAll<HTMLElement>(`[${attr}]`).forEach((el) => set(el, el.getAttribute(attr) ?? ""));
  }
}
