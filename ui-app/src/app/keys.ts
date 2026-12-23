/* As teclas no macOS (2026-12-23). A app aceita ⌘ onde nos outros sistemas é Ctrl, mas escrevia «Ctrl+P» num Mac, ao lado
   de um menu do sistema com ⌘P. `keyLabels` reescreve as teclas de um texto já traduzido (o motor de textos chama-o em cada
   nó e em cada `title`), por isso os textos continuam a escrever-se com «Ctrl+…», uma só vez, para todos os sistemas.
   `isLetter` lê a letra premida: com Option, o Mac entrega outro carácter (⇧⌥F chega como «Ï»). */

export const isMac = (): boolean => typeof navigator !== "undefined" && /Mac OS X|Macintosh/.test(navigator.userAgent);

const COMBO = /\b((?:(?:Ctrl|Alt|Shift|Cmd)\+)+)([A-Za-zÀ-ÿ]+\d*|\d+|[`,./=\-\\↑↓←→])/g;
/** Teclas que ficam com Control: o ⌘ delas é do macOS (mudar de janela, Spotlight, mudar de app) ou não é da app. */
const CONTROL = /^(`|Tab|Space|Espaço)$/;
/** ⇧⌘3, 4, 5 e 6 são as capturas de ecrã do sistema. */
const SCREENSHOT = /^[3-6]$/;
const POINTER = /^(click|clique|drag|roda|wheel|scroll|setas?|arrows?)$/i;

/** «Ctrl+Shift+P» → «⇧⌘P», na ordem dos menus do macOS (⌃⌥⇧⌘). */
export function macKeys(text: string): string {
  if (!text.includes("+")) return text;
  return text.replace(COMBO, (_all, mods: string, key: string) => {
    const has = (m: string): boolean => mods.includes(m + "+");
    const shift = has("Shift"), alt = has("Alt"), ctrl = has("Ctrl");
    /* numa frase, o Ctrl+C e o Ctrl+D falam com o programa do terminal; copiar é ⌘C */
    const signal = !shift && !alt && /^[CD]$/.test(key) && text.trim() !== "Ctrl+" + key && !/cop(y|i)/i.test(text);
    const control = ctrl && (CONTROL.test(key) || (shift && SCREENSHOT.test(key)) || signal);
    return (control ? "⌃" : "") + (alt ? "⌥" : "") + (shift ? "⇧" : "") + ((ctrl && !control) || has("Cmd") ? "⌘" : "") + (POINTER.test(key) ? "-" : "") + key;
  });
}

export const keyLabels = (text: string): string => (isMac() ? macKeys(text) : text);

/** A tecla é esta letra? Pelo carácter, ou pela posição quando o Option o trocou por outro. */
export const isLetter = (e: Pick<KeyboardEvent, "key" | "code" | "altKey">, letter: string): boolean =>
  e.key.toLowerCase() === letter || (e.altKey && !/^[a-z]$/i.test(e.key) && e.code === "Key" + letter.toUpperCase());
