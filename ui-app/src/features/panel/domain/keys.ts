/* ═════════ feature `panel` — as teclas do terminal ═════════
   Primeiro, Alt+setas: o que o xterm.js deixou de traduzir. No fim, de quem é cada tecla: da shell ou da IDE.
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

export interface TerminalKeyEvent extends ArrowKeyEvent {
  code: string;
}

/** O que a IDE faz com uma tecla carregada no terminal; `null`: a tecla é da shell. */
export type TerminalKey = "app" | "copy" | "paste" | "native-copy" | "native-paste" | "clear" | null;

/** De quem é a tecla. No macOS a IDE fica só com as do Cmd, como no Terminal do sistema: Ctrl+C, Ctrl+V, Ctrl+P, Ctrl+B e as
 *  outras com Ctrl são sempre da shell (menos Ctrl+` e Ctrl+Shift+5, que nenhuma shell recebe). Nos outros sistemas o Ctrl é
 *  das duas: a IDE fica com uma lista curta (como o `commandsToSkipShell` do VS Code) e o Ctrl+C copia se houver selecção.
 *  `native-*`: quem copia ou cola é a página, com o evento dela. */
export function terminalKey(e: TerminalKeyEvent, mac: boolean, selection: boolean): TerminalKey {
  if (e.key === "F1") return "app";
  if (e.altKey) return null;
  if ((e.ctrlKey || e.metaKey) && (e.code === "Backquote" || (e.shiftKey && e.code === "Digit5"))) return "app";
  if (!(mac ? e.metaKey && !e.ctrlKey : e.ctrlKey || e.metaKey)) return null;
  if (e.shiftKey) {
    if (e.code === "KeyC") return "copy";
    if (e.code === "KeyV") return "paste";
    return ["KeyP", "KeyE", "KeyF", "KeyG", "KeyM", "KeyX", "KeyD", "KeyT", "KeyA", "KeyJ"].includes(e.code) ? "app" : null;
  }
  if (e.code === "KeyC") return mac || selection ? "native-copy" : null;
  if (e.code === "KeyV") return "native-paste";
  if (mac && e.code === "KeyK") return "clear";
  return ["KeyP", "KeyB", "KeyJ", "Comma"].includes(e.code) ? "app" : null;
}
