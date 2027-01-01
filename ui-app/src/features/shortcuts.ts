/* ═════════ dxtutor IDE — feature: atalhos globais do editor e do depurador (ADR-0004, U4g5) ═════════
   Os acordes Ctrl+K (E explain, R review, U under the hood, D debug, V visualize), F5/F9/
   F10/F11 (correr, breakpoint, passo), Ctrl+Shift+D/X/T (vistas Debug/Extensions/Tasks) e
   Shift+Alt+F (Format Document do dxtutor). Era o handler do v6.ts.

   Ordem: o listener é de captura no document. Avalia depois do visualizer (cujo listener,
   com o overlay aberto, faz stopImmediatePropagation) e antes do app.ts, cujo handler de
   captura trata teclas disjuntas destas (palette, vistas, painéis); o stopPropagation de
   cada um não impede o outro (mesmo nó), por isso a troca de ordem com o app.ts não muda o
   resultado. Os comandos resolvem-se pelo window no acto. */

import { isLetter } from "../app/keys";
import { $, toast } from "../core";
import { codevAsk } from "../app/codev-ask";
import { closePal, palette } from "./palette";
import { closeMenus } from "./menus";
import { openSettings, toggleChat } from "./codev";
import { nextProblem } from "./diagnostics";
import { vizFromEditor } from "./visualizer";
import { startDebug, dbgStep, dbgStepInto, toggleBp, dbgStepOut, dbgRunToCursor, dbgStepBack, dbgReverseContinue, dbgRestart, dbgActive } from "./debug";
import { explainCmd, reviewCmd, hoodCmd } from "./codereview";
import { services } from "../app/services";
import { translator } from "../app/i18n";
import { LABELS_MESSAGES } from "../app/labels-messages";
import { goPane, setPanelTab, toggleSide, togglePanel } from "./shell";
import { closeCurrent, stepTab } from "./tabs";
import { runProject, runOrDebug, stopRunOrDebug } from "../app/run-keys";
import { editorStore } from "../app/store/editor";

const tlb = translator(LABELS_MESSAGES);


/** O foco está no editor de um ficheiro (a textarea da vista `file`, com a chave em `data-path`): aí o Ctrl+Shift+A
 *  é o Toggle Block Comment do editor (LSP P5), como no VS Code no Linux (noutro sítio abre o assistente), e o
 *  Shift+Alt+F é do formatador do servidor de linguagem quando ele está ligado. */
const inFileEditor = (e: KeyboardEvent): boolean => e.target instanceof HTMLTextAreaElement && e.target.id === "ed-ta" && !!e.target.dataset.path;

/** Um campo de texto da app que não é o editor de ficheiros (esse trata o Ctrl+Z com o seu histórico). */
function editableField(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement) || t.id === "ed-ta") return false;
  if (t instanceof HTMLTextAreaElement) return !t.readOnly && !t.disabled;
  if (t instanceof HTMLInputElement) return !t.readOnly && !t.disabled && /^(text|search|url|email|password|tel|number|)$/.test(t.type);
  return t.isContentEditable;
}

/** Instante em que se carregou Ctrl+K (0 = sem acorde pendente). */
let CHORD = 0;
const chordLabel = (t: string): void => { ($("#st-chord") as HTMLElement).textContent = t; };

document.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey, go = (f: () => void): void => { e.preventDefault(); e.stopPropagation(); f(); };
  if (services.panel?.termOwnsKey(e)) return; /* foco num terminal real (features/panel): a tecla é da shell */
  if (CHORD && Date.now() - CHORD < 1600) {
    CHORD = 0; chordLabel("");
    if (k === "e") return go(() => explainCmd()); if (k === "r") return go(reviewCmd); if (k === "u") return go(hoodCmd);
    if (k === "d") return go(() => startDebug()); if (k === "v") return go(() => vizFromEditor());
    /* Ctrl+K Z: o modo Zen (features/layout) */
    if (k === "z") return go(() => services.layout?.toggleZen());
  }
  /* anular e refazer nos campos de texto da app (o editor de ficheiros tem o seu histórico): o WebKitGTK da app no Linux
     não liga Ctrl+Z/Ctrl+Shift+Z/Ctrl+Y ao anular dos campos — deixa-o à aplicação */
  if (c && !e.altKey && (k === "z" || k === "y") && editableField(e.target)) return go(() => { document.execCommand(k === "y" || e.shiftKey ? "redo" : "undo"); });
  if (c && !e.shiftKey && !e.altKey && k === "i" && codevAsk.available()) return go(() => codevAsk.fromEditor());
  if (c && !e.shiftKey && !e.altKey && k === "k") { go(() => { CHORD = Date.now(); chordLabel("(Ctrl+K) waiting for second key…"); }); return; }
  /* r23 F2 (UI-DBG-07): Ctrl+Shift+F5 restart, Shift+F11 step out, Ctrl+F10 run to cursor, Shift+F10 step back,
     Shift+F9 reverse continue — antes dos F5/F9/F10 simples, que não olham para os modificadores */
  if (e.key === "F5" && c && e.shiftKey) return go(() => { void dbgRestart(); }); if (e.key === "F11" && e.shiftKey) return go(() => { void dbgStepOut(); });
  if (e.key === "F10" && c) return go(() => { void dbgRunToCursor(); }); if (e.key === "F10" && e.shiftKey) return go(() => { void dbgStepBack(); }); if (e.key === "F9" && e.shiftKey) return go(() => { void dbgReverseContinue(); });
  /* o RUN (R2): Ctrl+F5 e Ctrl+R correm o projecto; o F5 depura se houver o que depurar, senão corre; o Shift+F5 pára
     (app/run-keys.ts). O Ctrl+R era o «recarregar» do webview: a página recarregava e perdia o estado */
  if (e.key === "F5" && c) return go(runProject); if (e.key === "F5" && e.shiftKey) return go(stopRunOrDebug);
  if (c && !e.shiftKey && !e.altKey && k === "r") return go(runProject);
  if (e.key === "F5") return go(runOrDebug); if (e.key === "F10") return go(dbgStep);
  /* F11: a depurar é o «step into»; sem sessão é o ecrã inteiro, como no VS Code (features/layout) */
  if (e.key === "F11") return go(() => { if (dbgActive() || !services.layout?.fullscreenAvailable()) dbgStepInto(); else services.layout.toggleFullscreen(); });
  if (e.key === "F9") { const t = services.tabs!.tabOf(editorStore.currentTabId), ta = $("#ed-ta") as HTMLTextAreaElement | null; if (t && t.path && ta) go(() => toggleBp(t.path as string, ta.value.slice(0, ta.selectionStart).split("\n").length)); return; }
  if (c && e.altKey) return; /* Ctrl+Alt é o AltGr, e tem as suas teclas (PairCode, barra secundária) */
  if (c && e.shiftKey && k === "d") return go(() => goPane("debug")); if (c && e.shiftKey && k === "x") return go(() => goPane("ext")); if (c && e.shiftKey && k === "t") return go(() => goPane("tasks"));
  /* Format Document do dxtutor, sempre (era só com o «Prettier» instalado — ADR-0006, R6b). No editor de um ficheiro, com o
     formatador do servidor de linguagem ligado (desktop com pasta), a tecla é dele — que cai neste quando não há servidor
     (LSP P5; antes corriam os dois: este primeiro, porque o listener dele vem depois deste no mesmo nó) */
  if (e.shiftKey && e.altKey && isLetter(e, "f")) { if (inFileEditor(e) && services.lspFormat?.handles()) return; return go(() => services.ext?.format()); }
}, true);

export {};

/* ───── os atalhos globais que viviam no app.ts (ADR-0004, U4j5a) ─────
   F1/Ctrl+Shift+P, F8, Ctrl+Tab, Ctrl+W, Ctrl+Shift+E/F/G/M/A/J (o J é a paleta de salto, features/jump), Ctrl+P/B/J/`/,/L/G/S e o Escape (fecha a paleta, os menus e as
   notificações). Listener de captura no document, registado a seguir ao de cima — entre este módulo e o app.ts
   nenhum outro regista teclado, por isso a ordem dos dois é a mesma; as teclas tratadas são disjuntas. Cada
   acção lê-se por import. Os `go(f)` com uma
   referência (nextProblem, …) lêem-na ao premir, como o original (que resolvia o global ao premir). */
document.addEventListener('keydown',e=>{const k=e.key.toLowerCase(),c=e.ctrlKey||e.metaKey,go=(f: () => unknown)=>{e.preventDefault();f();};
  if(services.panel?.termOwnsKey(e))return;/* foco num terminal real (features/panel): a tecla é da shell */
  if(e.key==='Escape'){if($('#pal')!.classList.contains('show'))closePal();closeMenus();$('#notes')!.classList.remove('show');return;}
  if(c&&e.altKey)return;/* Ctrl+Alt+P e Ctrl+Alt+B são do PairCode e da barra lateral secundária, não da paleta nem da primária */
  /* o Ctrl+Tab é Control também no Mac (⌘Tab é do sistema). A tecla presa fecha separadores, nunca a janela */
  if(e.key==='Tab'&&e.ctrlKey)return go(()=>stepTab(e.shiftKey?-1:1));
  if(c&&k==='w')return go(()=>e.shiftKey?void services.frame?.close():closeCurrent(e.repeat));
  if(e.key==='F1'||(c&&e.shiftKey&&k==='p'))go(()=>palette('>'));else if(e.key==='F8')go(nextProblem);
  else if(c&&e.shiftKey){if(k==='e')go(()=>goPane('explorer'));else if(k==='f')go(()=>{goPane('search');$('#s-q')!.focus();});else if(k==='g')go(()=>goPane('scm'));else if(k==='m')go(()=>setPanelTab('problems'));else if(k==='a'&&!inFileEditor(e))go(()=>goPane('codev'));else if(k==='j')go(()=>services.jump?.open());}
  else if(c){if(k==='p')go(()=>palette(''));else if(k==='b')go(toggleSide);else if(k==='j')go(togglePanel);else if(k==='`'||e.code==='Backquote')go(()=>setPanelTab('terminal'));else if(k===',')go(openSettings);else if(k==='l')go(toggleChat);else if(k==='g')go(()=>palette(':'));else if(k==='s')go(()=>toast(tlb('alreadySaved')));}
},true);
