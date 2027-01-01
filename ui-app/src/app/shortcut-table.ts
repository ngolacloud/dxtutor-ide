/* ═════════ os atalhos do IDE, numa só tabela (2026-12-31) ═════════
   Cada tecla que a app trata tem aqui uma linha: a lista das Definições e a página dos atalhos do site saem dela, e o
   `tests/shortcut-table.test.ts` reprova duas linhas com a mesma tecla no mesmo sítio, uma tecla da paleta ou de um menu
   que falte e dois listeners que fiquem com a mesma tecla. As teclas tratam-se em `features/shortcuts.ts` e nas features;
   uma tecla nova nasce com a sua linha. Escrevem-se com «Ctrl+…»; num Mac lêem-se com ⌘ (`app/keys.ts`). Dados puros. */
import type { AppCmd } from "./ide-globals";
import { SHORTCUT_MESSAGES } from "./shortcut-messages";

export type ShortcutKey = keyof (typeof SHORTCUT_MESSAGES)["en"];
export type ShortcutTopic = "go" | "view" | "codev" | "editor" | "run" | "general";
/** Onde a tecla vale: em toda a app (menos num terminal, que fica com as dele), num campo de texto, no editor de ficheiros, a depurar, na caixa do
 *  Co-Dev, num terminal, ou numa caixa de mensagem (commit, comentário). */
export type ShortcutPlace = "app" | "text" | "editor" | "debug" | "composer" | "terminal" | "message";

export interface ShortcutDef {
  id: ShortcutKey;
  keys: readonly string[];
  topic: ShortcutTopic;
  where: ShortcutPlace;
  /** uma tecla de «app» que ali é de outra acção */
  except?: ShortcutPlace;
  /** só existe na app desktop */
  desktop?: true;
}

export const SHORTCUTS: readonly ShortcutDef[] = [
  { id: "goToFile", keys: ["Ctrl+P"], topic: "go", where: "app" },
  { id: "commands", keys: ["Ctrl+Shift+P", "F1"], topic: "go", where: "app" },
  { id: "goToLine", keys: ["Ctrl+G"], topic: "go", where: "app" },
  { id: "nextProblem", keys: ["F8"], topic: "go", where: "app" },
  { id: "jump", keys: ["Ctrl+Shift+J"], topic: "go", where: "app" },
  { id: "nextTab", keys: ["Ctrl+Tab"], topic: "go", where: "app" },
  { id: "previousTab", keys: ["Ctrl+Shift+Tab"], topic: "go", where: "app" },
  { id: "closeTab", keys: ["Ctrl+W"], topic: "go", where: "app" },
  { id: "symbolInWorkspace", keys: ["Ctrl+T"], topic: "go", where: "app", desktop: true },
  { id: "explorer", keys: ["Ctrl+Shift+E"], topic: "view", where: "app" },
  { id: "search", keys: ["Ctrl+Shift+F"], topic: "view", where: "app" },
  { id: "scm", keys: ["Ctrl+Shift+G"], topic: "view", where: "app" },
  { id: "debugView", keys: ["Ctrl+Shift+D"], topic: "view", where: "app" },
  { id: "extensions", keys: ["Ctrl+Shift+X"], topic: "view", where: "app" },
  { id: "tasks", keys: ["Ctrl+Shift+T"], topic: "view", where: "app" },
  { id: "problems", keys: ["Ctrl+Shift+M"], topic: "view", where: "app" },
  { id: "sidebar", keys: ["Ctrl+B"], topic: "view", where: "app" },
  { id: "secondarySidebar", keys: ["Ctrl+Alt+B"], topic: "view", where: "app" },
  { id: "panel", keys: ["Ctrl+J"], topic: "view", where: "app" },
  { id: "zen", keys: ["Ctrl+K Z"], topic: "view", where: "app" },
  { id: "fullscreen", keys: ["F11"], topic: "view", where: "app", except: "debug", desktop: true },
  { id: "zoomIn", keys: ["Ctrl+="], topic: "view", where: "app", desktop: true },
  { id: "zoomOut", keys: ["Ctrl+-"], topic: "view", where: "app", desktop: true },
  { id: "zoomReset", keys: ["Ctrl+0"], topic: "view", where: "app", desktop: true },
  { id: "terminal", keys: ["Ctrl+`"], topic: "view", where: "app" },
  { id: "newTerminal", keys: ["Ctrl+Shift+`"], topic: "view", where: "app", desktop: true },
  { id: "splitTerminal", keys: ["Ctrl+Shift+5"], topic: "view", where: "app", desktop: true },
  { id: "copyInTerminal", keys: ["Ctrl+Shift+C"], topic: "view", where: "terminal", desktop: true },
  { id: "pasteInTerminal", keys: ["Ctrl+Shift+V"], topic: "view", where: "terminal", desktop: true },
  { id: "chat", keys: ["Ctrl+L"], topic: "codev", where: "app" },
  { id: "sendSelection", keys: ["Ctrl+I"], topic: "codev", where: "app" },
  { id: "knowledge", keys: ["Ctrl+Shift+A"], topic: "codev", where: "app", except: "editor" },
  { id: "mode", keys: ["Shift+Tab"], topic: "codev", where: "composer" },
  { id: "send", keys: ["Enter"], topic: "codev", where: "composer" },
  { id: "explain", keys: ["Ctrl+K E"], topic: "codev", where: "app" },
  { id: "review", keys: ["Ctrl+K R"], topic: "codev", where: "app" },
  { id: "hood", keys: ["Ctrl+K U"], topic: "codev", where: "app" },
  { id: "visualize", keys: ["Ctrl+K V"], topic: "codev", where: "app" },
  { id: "undo", keys: ["Ctrl+Z"], topic: "editor", where: "text" },
  { id: "redo", keys: ["Ctrl+Y", "Ctrl+Shift+Z"], topic: "editor", where: "text" },
  { id: "selectAll", keys: ["Ctrl+A"], topic: "editor", where: "text" },
  { id: "save", keys: ["Ctrl+S"], topic: "editor", where: "app" },
  { id: "suggest", keys: ["Ctrl+Space"], topic: "editor", where: "editor" },
  { id: "signature", keys: ["Ctrl+Shift+Space"], topic: "editor", where: "editor", desktop: true },
  { id: "commentLine", keys: ["Ctrl+/"], topic: "editor", where: "editor" },
  { id: "commentBlock", keys: ["Ctrl+Shift+A", "Shift+Alt+A"], topic: "editor", where: "editor" },
  { id: "format", keys: ["Shift+Alt+F"], topic: "editor", where: "app" },
  { id: "definition", keys: ["F12"], topic: "editor", where: "editor", desktop: true },
  { id: "references", keys: ["Shift+F12"], topic: "editor", where: "editor", desktop: true },
  { id: "rename", keys: ["F2"], topic: "editor", where: "editor", desktop: true },
  { id: "quickFix", keys: ["Ctrl+."], topic: "editor", where: "editor", desktop: true },
  { id: "symbolInEditor", keys: ["Ctrl+Shift+O"], topic: "editor", where: "editor", desktop: true },
  { id: "typeHierarchy", keys: ["Shift+Alt+T"], topic: "editor", where: "editor", desktop: true },
  { id: "run", keys: ["Ctrl+R", "Ctrl+F5"], topic: "run", where: "app" },
  { id: "debugOrRun", keys: ["F5"], topic: "run", where: "app" },
  { id: "debugFile", keys: ["Ctrl+K D"], topic: "run", where: "app" },
  { id: "stop", keys: ["Shift+F5"], topic: "run", where: "app" },
  { id: "restart", keys: ["Ctrl+Shift+F5"], topic: "run", where: "app" },
  { id: "breakpoint", keys: ["F9"], topic: "run", where: "app" },
  { id: "stepOver", keys: ["F10"], topic: "run", where: "app" },
  { id: "stepInto", keys: ["F11"], topic: "run", where: "debug" },
  { id: "stepOut", keys: ["Shift+F11"], topic: "run", where: "app" },
  { id: "runToCursor", keys: ["Ctrl+F10"], topic: "run", where: "app" },
  { id: "stepBack", keys: ["Shift+F10"], topic: "run", where: "app" },
  { id: "reverseContinue", keys: ["Shift+F9"], topic: "run", where: "app" },
  { id: "openFolder", keys: ["Ctrl+O"], topic: "general", where: "app", desktop: true },
  { id: "settings", keys: ["Ctrl+,"], topic: "general", where: "app" },
  { id: "pairCode", keys: ["Ctrl+Alt+P"], topic: "general", where: "app", desktop: true },
  { id: "closeWindow", keys: ["Ctrl+Shift+W"], topic: "general", where: "app", desktop: true },
  { id: "commit", keys: ["Ctrl+Enter"], topic: "general", where: "message" },
];

/** Onde duas teclas iguais se atropelam: o mesmo sítio, ou «app» e um sítio dentro dela que não esteja no `except`. */
export function overlap(a: ShortcutDef, b: ShortcutDef): boolean {
  if (a.where === b.where) return true;
  const [app, other] = a.where === "app" ? [a, b] : [b, a];
  return app.where === "app" && other.where !== "terminal" && app.except !== other.where;
}

/** Os pares de linhas que ficariam com a mesma tecla no mesmo sítio (tem de ser vazio). */
export function clashes(list: readonly ShortcutDef[] = SHORTCUTS): string[] {
  const out: string[] = [];
  list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
    for (const k of a.keys) if (b.keys.includes(k) && overlap(a, b)) out.push(`${k}: ${a.id} / ${b.id}`);
  }));
  return out;
}

export interface ShortcutListing { id: string; label: string; key: string; topic?: ShortcutTopic; also?: string }

/** A lista das Definições: a tabela, e no fim as teclas de comandos que ela não conhece (os das extensões). A pesquisa
 *  encontra também o nome do comando na paleta (`also`). */
export function shortcutList(cmds: readonly AppCmd[], desktop: boolean, text: (id: ShortcutKey) => string): ShortcutListing[] {
  const known = new Set(SHORTCUTS.flatMap((s) => s.keys));
  return [
    ...SHORTCUTS.filter((s) => desktop || !s.desktop).map((s) => ({
      id: s.id, label: text(s.id), key: s.keys.join(" / "), topic: s.topic,
      also: s.where === "app" ? cmds.filter((c) => s.keys.includes(c[1])).map((c) => c[0]).join(" ") : "",
    })),
    ...cmds.filter((c) => c[1] && !known.has(c[1])).map((c) => ({ id: c[0], label: c[0], key: c[1] })),
  ];
}
