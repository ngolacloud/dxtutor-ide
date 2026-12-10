/* ═════════ feature `panel` — teclas do terminal que o xterm.js deixou de traduzir ═════════
   O xterm.js 6 tirou a tradução de Alt+setas (xtermjs/xterm.js#5346: «embedder-specific solutions»). Sem ela,
   Alt+←/→ mandava `ESC[1;3D`/`ESC[1;3C`, que a readline do bash não conhece, e deixava de andar de palavra em palavra.
   Aqui fica a MESMA regra do xterm 5.5 (`src/common/input/Keyboard.ts`): só com Alt e nenhum outro modificador;
   no macOS ←/→ dão `ESC b`/`ESC f` e ↑/↓ ficam como estão; nos outros sistemas as quatro setas passam a Ctrl+seta.
   PURO: sem DOM. */

export interface ArrowKeyEvent {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/** A sequência que o terminal deve receber para Alt+seta, ou `null` (a tecla segue para o xterm). */
export function altArrowSequence(e: ArrowKeyEvent, mac: boolean): string | null {
  if (!e.altKey || e.ctrlKey || e.shiftKey || e.metaKey) return null;
  switch (e.key) {
    case "ArrowLeft":
      return mac ? "\x1bb" : "\x1b[1;5D";
    case "ArrowRight":
      return mac ? "\x1bf" : "\x1b[1;5C";
    case "ArrowUp":
      return mac ? null : "\x1b[1;5A";
    case "ArrowDown":
      return mac ? null : "\x1b[1;5B";
    default:
      return null;
  }
}
