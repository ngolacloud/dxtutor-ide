/* ═════════ dxtutor IDE — feature: tema (aparência) ═════════
   Primeira feature-folha da reestruturação por funcionalidade (Fase 0). Consome o
   `core` tipado por import real (prova de que a fundação serve os consumidores) e
   detém a lógica de tema que vivia no monólito `app.ts`.

   Shim transitório: publica `THEMES`/`THEME`/`setTheme` no `window` porque o residual
   do monólito ainda os resolve pelos nomes livres — `save()`/`loadCfg()` lêem/escrevem
   `THEME`, as vistas lêem `THEMES`, e os `onclick="setTheme(...)"` inline precisam de
   `window.setTheme`. À medida que esses consumidores migrarem para features, o espelho
   cai. */

import { show } from "../core";
import { editorStore, layoutStore } from "../app/store";
import { services } from "../app/services";
import { save as saveConfig } from "../app/store/config";

/** Mapa de temas → overrides de custom properties CSS. Um tema claro redefine também as cores do código (`--syn-*`): as do
 *  `theme.css` são para fundo escuro. O contraste do «Papel claro» é medido em tests/theme.contrast.test.ts.
 *  O «VS Code escuro» é opcional: as cores são as do `2026-dark.json` do VS Code (as transparentes já compostas). O azul dos
 *  botões dele é escuro para texto; `--accent-ink` é o acento como texto (nos outros temas, o próprio acento). */
const THEMES: Record<string, Record<string, string>> = {'Grafite laranja':{},
 'Slate índigo':{'--accent':'#6d7cff','--accent-hover':'#8f9bff','--accent-soft':'rgba(109,124,255,.14)','--bg-base':'#0e1016','--bg-editor':'#141722','--bg-elevated':'#191d2a','--bg-side':'#161a26','--bg-activity':'#11141d','--bg-title':'#11141d','--bg-status':'#11141d','--bg-panel':'#141722','--bg-tab-inactive':'#161a26','--bg-input':'#1e2331','--bg-hover':'#232939','--bg-sel':'#2a3145','--bg-sel-inactive':'#252b3c','--bg-menu':'#1a1f2c','--border':'#272d3d','--border-strong':'#343b50','--seam':'#1e2331','--guide':'#2c3346'},
 'Papel claro':{'--bg-base':'#f4f2ec','--bg-editor':'#fbfaf6','--bg-elevated':'#f6f4ee','--bg-side':'#efede6','--bg-activity':'#e9e6de','--bg-title':'#e9e6de','--bg-status':'#e9e6de','--bg-panel':'#fbfaf6','--bg-tab-inactive':'#efede6','--bg-input':'#ffffff','--bg-hover':'#e6e3da','--bg-sel':'#dcd8cc','--bg-sel-inactive':'#e3e0d6','--bg-menu':'#ffffff','--border':'#dcd8cc','--border-strong':'#c9c4b6','--seam':'#e2dfd5','--guide':'#d6d2c6','--fg':'#1d1c1a','--fg-dim':'#55534d','--fg-muted':'#68655d','--fg-bright':'#000000','--accent':'#c04f24','--accent-hover':'#a13f19','--purple':'#7a35aa','--blue':'#1a60ba','--cyan':'#0c6975','--green':'#17704f','--git-u':'#17704f','--git-m':'#8a5600','--git-d':'#b52a37','--red':'#b52a37','--yellow':'#7a5b00','--on-green':'#ffffff','--minimap-bg':'rgba(0,0,0,.03)','--gut-op':'.8','--lane-ink':'45%','--syn-fg':'#2b2a27','--syn-cm':'#6b6962','--syn-kw':'#7a35aa','--syn-fn':'#1a5fb8','--syn-ty':'#0b6a72','--syn-str':'#2f6b1e','--syn-num':'#8a5200','--syn-mac':'#a8431a','--folder':'#7a7669','--sh-card':'0 1px 2px rgba(0,0,0,.06),0 6px 18px rgba(0,0,0,.06)','--sh-pop':'0 10px 30px rgba(0,0,0,.18)'},
 'VS Code escuro':{'--accent':'#297aa0','--accent-hover':'#48a0c7','--accent-ink':'#48a0c7','--accent-soft':'rgba(57,148,188,.15)','--bg-base':'#121314','--bg-editor':'#121314','--bg-elevated':'#202122','--bg-side':'#191a1b','--bg-activity':'#191a1b','--bg-title':'#191a1b','--bg-status':'#191a1b','--bg-panel':'#191a1b','--bg-tab-inactive':'#191a1b','--bg-input':'#191a1b','--bg-hover':'#2b2c2d','--bg-sel':'#383939','--bg-sel-inactive':'#2c2d2e','--bg-menu':'#202122','--border':'#2a2b2c','--border-strong':'#333536','--seam':'#2a2b2c','--guide':'#343536','--fg':'#bfbfbf','--fg-dim':'#9d9d9d','--fg-muted':'#8c8c8c','--fg-bright':'#ededed','--blue':'#48a0c7','--green':'#73c991','--git-u':'#73c991','--git-m':'#e5ba7d','--git-d':'#f48771','--red':'#f48771','--yellow':'#e5ba7d','--purple':'#ad80d7','--syn-fg':'#c9d1d9','--syn-cm':'#8b949e','--syn-kw':'#ff7b72','--syn-fn':'#d2a8ff','--syn-ty':'#ffa657','--syn-str':'#a5d6ff','--syn-num':'#79c0ff','--syn-mac':'#79c0ff'}};

/** Aplica o tema `n`: limpa os overrides de todos os temas, aplica os de `n`,
 *  persiste e, se a vista activa for as Definições, re-renderiza-a. */
function setTheme(n: string): void {
  const r = document.documentElement.style;
  Object.values(THEMES).forEach((t) =>
    Object.keys(t).forEach((k) => r.removeProperty(k)),
  );
  Object.entries(THEMES[n] ?? {}).forEach(([k, v]) => r.setProperty(k, v));
  layoutStore.theme = n;
  r.colorScheme = n === "Papel claro" ? "light" : "dark";
  saveConfig();
  const id = editorStore.currentTabId;
  const t = services.tabs!.tabOf(id);
  if (id && t && t.kind === "settings") show(id);
}

/* ── publicação transitória no window (shim para o monólito e os onclick inline) ── */
/* lidos por import (ADR-0004, U7m); o config (avalia antes) lê os temas pelo registo */
export { THEMES, setTheme };
services.theme = { THEMES };
