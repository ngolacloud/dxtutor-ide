/* Os textos da moldura na língua guardada (ADR-0011, C2g4b): o `index.html` traz o inglês, a língua por omissão, e o
   arranque (`boot`) escreve aqui os da língua da interface antes de se desenhar o resto. Mudar de língua recarrega a app,
   por isso basta uma vez. Cada elemento reconhece-se pelo id ou pela acção: a moldura não leva atributos a mais. */
import { translator } from "./i18n";
import { FRAME_MESSAGES, type FrameKey } from "./frame-messages";

const act = (name: string, on?: string): string => `[data-action="chrome:${name}"]${on === undefined ? "" : `[data-on="${on}"]`}`;

/** Onde fica cada dica (`title`). */
const TITLES: readonly (readonly [string, FrameKey])[] = [
  ["#tgl-side", "toggleSidebar"], ["#tgl-panel", "togglePanel"], ["#tgl-agent", "codevPanel"],
  [`#pane-explorer ${act("newFile")}`, "newFile"], [`#pane-explorer ${act("newFolder")}`, "newFolder"],
  [`#pane-explorer ${act("refresh")}`, "refresh"], [`#pane-explorer ${act("collapseAll")}`, "collapse"],
  [`.panel-tools ${act("termClear")}`, "clearTerminal"], [`.panel-tools ${act("togglePanel")}`, "closePanel"],
  ["#ag-model", "chooseModel"], [`.ag-hd ${act("assistantCenter")}`, "openInCentre"], [`.ag-hd ${act("openManager")}`, "missions"], [`.ag-hd ${act("newChat")}`, "newConversation"],
  [`.status ${act("palette", ">")}`, "commands"], [`.status ${act("pickBranch")}`, "switchBranch"], ["#st-prob", "problems"], ["#st-tests", "tests"],
  ["#st-pos", "goToLine"], ["#st-indent", "indentation"], ["#st-enc", "encoding"], ["#st-ctx", "contextUsed"], [`.status ${act("pickModel")}`, "conversationModel"], ["#st-mode", "cycleAutonomy"], ["#st-bell", "notifications"],
];

/** Onde fica cada texto à vista (o nó de texto do elemento, ao lado do ícone, da tecla ou do contador). */
const TEXTS: readonly (readonly [string, FrameKey])[] = [
  [".cmd-center", "commandCentre"], ['.ptab[data-pt="problems"]', "problems"], ["#pane-containers .side-hd .t", "containers"], ["#pane-containers .sec-hd .lbl", "containers"],
  [`#ag-runctl ${act("agCtl", "pause")}`, "pause"], [`#ag-runctl ${act("agCtl", "stop")}`, "stop"], [`#ag-runctl ${act("agCtl", "details")}`, "log"],
];

export function applyFrameTexts(root: ParentNode = document): void {
  const t = translator(FRAME_MESSAGES);
  for (const [sel, key] of TITLES) root.querySelector(sel)?.setAttribute("title", t(key));
  for (const [sel, key] of TEXTS) {
    const node = [...(root.querySelector(sel)?.childNodes ?? [])].find((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue!.trim());
    if (node) node.nodeValue = node.nodeValue!.replace(/\S[\s\S]*\S|\S/, t(key));
  }
}
