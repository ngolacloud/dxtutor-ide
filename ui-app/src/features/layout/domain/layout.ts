/* ═════════ feature `layout` — domínio: a disposição da janela ═════════
   O que o utilizador escolhe sobre a moldura e onde cada coisa fica: o que está visível (barra de menus,
   barra de actividade, barra de estado), de que lado está a barra lateral primária, onde abre a caixa de
   comandos, e os modos (editor centrado, Zen). PURO: sem DOM, sem IPC, sem globais.

   Fora deste estado, DE PROPÓSITO: a barra lateral primária, a secundária (o painel do Co-Dev) e o painel
   inferior. A visibilidade deles já é das larguras que a shell guarda (`--side-w`/`--agent-w`/`--panel-h`,
   `features/shell.ts`), com os seus interruptores e os seus atalhos — duplicá-la aqui dava duas verdades. O
   diálogo mostra-os LIDOS no acto (`LiveParts`) e alterna-os pelas funções da shell. O ecrã inteiro é o
   mesmo caso: pergunta-se à janela. */

export type SideBarSide = "left" | "right";
export type QuickInputPosition = "top" | "center";
/** Onde fica o painel inferior, como no VS Code: debaixo do editor (centro), a toda a largura da janela
 *  (justificado) ou numa coluna à esquerda/direita do editor. */
export type PanelAlignment = "center" | "justify" | "left" | "right";

/** O que é nosso e fica guardado (por máquina, no armazenamento local). */
export interface LayoutState {
  menubar: boolean;
  activity: boolean;
  status: boolean;
  side: SideBarSide;
  quick: QuickInputPosition;
  panelAlign: PanelAlignment;
  centered: boolean;
  zen: boolean;
}

/** O que se lê no acto a quem já é dono: a shell e a janela. */
export interface LiveParts {
  sidebar: boolean;
  secondary: boolean;
  panel: boolean;
  fullscreen: boolean;
}

export const DEFAULTS: LayoutState = {
  menubar: true,
  activity: true,
  status: true,
  side: "left",
  quick: "top",
  panelAlign: "center",
  centered: false,
  zen: false,
};

export const defaults = (): LayoutState => ({ ...DEFAULTS });

/** Os interruptores que são nossos (o Zen fica de fora: é um modo, não uma visibilidade). */
export type ToggleKey = "menubar" | "activity" | "status" | "centered" | "zen";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const bool = (v: unknown, d: boolean): boolean => (typeof v === "boolean" ? v : d);

/** O estado guardado, com o que não se reconhece pelo valor por omissão (nunca falha). */
export function parseLayout(v: unknown): LayoutState {
  if (!isObj(v)) return defaults();
  return {
    menubar: bool(v.menubar, DEFAULTS.menubar),
    activity: bool(v.activity, DEFAULTS.activity),
    status: bool(v.status, DEFAULTS.status),
    side: v.side === "right" ? "right" : "left",
    quick: v.quick === "center" ? "center" : "top",
    panelAlign: PANEL_ALIGNMENTS.find((a) => a === v.panelAlign) ?? DEFAULTS.panelAlign,
    centered: bool(v.centered, DEFAULTS.centered),
    /* o Zen não se guarda: uma app que abre em Zen esconde tudo e ninguém sabe porquê */
    zen: false,
  };
}

/** Já está tudo como nasceu? (o botão de repor diz-se desligado quando não há nada para repor) */
export const isDefault = (s: LayoutState): boolean =>
  s.menubar === DEFAULTS.menubar && s.activity === DEFAULTS.activity && s.status === DEFAULTS.status &&
  s.side === DEFAULTS.side && s.quick === DEFAULTS.quick && s.panelAlign === DEFAULTS.panelAlign &&
  s.centered === DEFAULTS.centered && !s.zen;

/** Todas as classes que este domínio pode pôr na página — para as limpar antes de aplicar. */
export const ALL_CLASSES: readonly string[] = [
  "lay-no-menubar", "lay-no-activity", "lay-no-status", "lay-side-right", "lay-quick-center", "lay-centered", "lay-zen",
  "lay-panel-justify", "lay-panel-left", "lay-panel-right",
];

/** As quatro posições, pela ordem em que aparecem no diálogo. */
export const PANEL_ALIGNMENTS: readonly PanelAlignment[] = ["center", "justify", "left", "right"];

/** Justificado, o painel sai da zona do editor e passa a uma faixa da moldura (é o ÚNICO que mexe na
 *  árvore da página: as outras três são o mesmo nó, posto pelo CSS). */
export const panelInFrame = (align: PanelAlignment): boolean => align === "justify";

/** As classes do estado (a vista põe-nas na página; o CSS da feature faz o resto). */
export function classesFor(s: LayoutState): string[] {
  const out: string[] = [];
  if (!s.menubar) out.push("lay-no-menubar");
  if (!s.activity) out.push("lay-no-activity");
  if (!s.status) out.push("lay-no-status");
  if (s.side === "right") out.push("lay-side-right");
  if (s.quick === "center") out.push("lay-quick-center");
  if (s.panelAlign !== "center") out.push(`lay-panel-${s.panelAlign}`);
  if (s.centered) out.push("lay-centered");
  if (s.zen) out.push("lay-zen");
  return out;
}

/** O estado com um interruptor trocado. */
export function toggled(s: LayoutState, key: ToggleKey): LayoutState {
  return { ...s, [key]: !s[key] };
}

export const withSide = (s: LayoutState, side: SideBarSide): LayoutState => ({ ...s, side });
export const withQuick = (s: LayoutState, quick: QuickInputPosition): LayoutState => ({ ...s, quick });
export const withPanelAlign = (s: LayoutState, panelAlign: PanelAlignment): LayoutState => ({ ...s, panelAlign });

/** Em Zen, as barras somem pelo CSS sem perder o que estava escolhido — por isso os interruptores
 *  delas ficam desligados no diálogo enquanto o Zen durar. */
export const hiddenByZen = (s: LayoutState): boolean => s.zen;

/* ───── as linhas do diálogo (dados puros; a vista desenha-as e o teste lê-as) ───── */

export type RowId =
  | "menubar" | "activity" | "sidebar" | "secondary" | "panel" | "status"
  | "side" | "quick" | "panelAlign" | "fullscreen" | "zen" | "centered";

export interface SwitchRow { id: RowId; kind: "switch"; on: boolean; disabled: boolean; key?: string }
export interface ChoiceRow { id: RowId; kind: "choice"; value: string; options: string[]; disabled: boolean }
export type Row = SwitchRow | ChoiceRow;
export interface Section { id: "visible" | "position" | "modes"; rows: Row[] }

/** O diálogo: o que está ligado agora (o nosso estado + o que é da shell e da janela). */
export function sections(s: LayoutState, live: LiveParts, canFullscreen: boolean): Section[] {
  const zen = hiddenByZen(s);
  return [
    {
      id: "visible",
      rows: [
        { id: "menubar", kind: "switch", on: s.menubar, disabled: zen },
        { id: "activity", kind: "switch", on: s.activity, disabled: zen },
        { id: "sidebar", kind: "switch", on: live.sidebar, disabled: zen, key: "Ctrl+B" },
        { id: "secondary", kind: "switch", on: live.secondary, disabled: zen, key: "Ctrl+Alt+B" },
        { id: "panel", kind: "switch", on: live.panel, disabled: zen, key: "Ctrl+J" },
        { id: "status", kind: "switch", on: s.status, disabled: zen },
      ],
    },
    {
      id: "position",
      rows: [
        { id: "side", kind: "choice", value: s.side, options: ["left", "right"], disabled: zen },
        { id: "quick", kind: "choice", value: s.quick, options: ["top", "center"], disabled: false },
        { id: "panelAlign", kind: "choice", value: s.panelAlign, options: [...PANEL_ALIGNMENTS], disabled: zen },
      ],
    },
    {
      id: "modes",
      rows: [
        { id: "fullscreen", kind: "switch", on: live.fullscreen, disabled: !canFullscreen, key: "F11" },
        { id: "zen", kind: "switch", on: s.zen, disabled: false, key: "Ctrl+K Z" },
        { id: "centered", kind: "switch", on: s.centered, disabled: zen },
      ],
    },
  ];
}
