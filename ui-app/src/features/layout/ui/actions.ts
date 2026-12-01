/* ═════════ feature `layout` — acções e teclas ═════════
   As acções `layout:*` vão pelo despachante partilhado (sem handlers inline). O Ctrl+Alt+B (barra lateral
   secundária) é desta feature; o Ctrl+B, o Ctrl+J, o F11 e o Ctrl+K Z continuam onde as teclas globais
   vivem (`features/shortcuts.ts`), que pergunta por nós no acto (`services.layout`). */

import { hasAction, registerActions } from "../../../app/actions";
import { translator } from "../../../app/i18n";
import { PANEL_ALIGNMENTS, type PanelAlignment, type QuickInputPosition, type RowId, type SideBarSide, type ToggleKey } from "../domain/layout";
import type { Layout } from "../application/layout-service";
import { layoutHost, renderLayoutDialog } from "./dialog";
import { markLayoutButton, mountLayoutControls } from "./controls";
import { LAYOUT_MESSAGES } from "./messages";

const t = translator(LAYOUT_MESSAGES);
const KEY = "__layoutHooks__";

const OURS: ToggleKey[] = ["menubar", "activity", "status", "centered", "zen"];
const SHELL: Array<"sidebar" | "secondary" | "panel"> = ["sidebar", "secondary", "panel"];

export interface LayoutUi { off(): void; toggleDialog(): void; isOpen(): boolean }

export function bindLayout(layout: Layout): LayoutUi {
  const doc = document as unknown as Record<string, (() => void) | undefined>;
  doc[KEY]?.();

  let open = false;
  const host = (): HTMLElement => layoutHost(() => close());
  const paint = (): void => {
    if (!open) return;
    host().innerHTML = renderLayoutDialog(t, layout.sections(), layout.canReset(), layout.fullscreenAvailable());
  };
  const show = (): void => {
    open = true;
    host().classList.add("show");
    markLayoutButton(true);
    void layout.refreshFullscreen();
    paint();
  };
  const close = (): void => {
    open = false;
    document.getElementById("lay")?.classList.remove("show");
    markLayoutButton(false);
  };

  mountLayoutControls();
  const offChange = layout.onChange(paint);

  if (!hasAction("layout:open")) {
    registerActions({
      "layout:open": { click: () => (open ? close() : show()) },
      "layout:close": { click: () => close() },
      "layout:search": { click: () => layout.openSearch() },
      "layout:reset": { click: () => layout.reset() },
      "layout:toggle": {
        click: (c) => {
          const id = c.on as RowId;
          if (OURS.includes(id as ToggleKey)) layout.toggle(id as ToggleKey);
          else if (SHELL.includes(id as "sidebar")) layout.toggleShell(id as "sidebar");
          else if (id === "fullscreen") void layout.toggleFullscreen();
        },
      },
      "layout:choose": {
        change: (c) => {
          const id = c.on as RowId;
          if (id === "side") layout.setSide(c.value as SideBarSide);
          else if (id === "quick") layout.setQuick(c.value as QuickInputPosition);
          else if (id === "panelAlign") {
            const align = PANEL_ALIGNMENTS.find((x) => x === c.value);
            if (align) layout.setPanelAlign(align as PanelAlignment);
          }
        },
      },
    });
  }

  /* Ctrl+Alt+B: a barra lateral secundária, como no VS Code. Captura, para o editor não a comer. */
  const keys = (e: KeyboardEvent): void => {
    if (e.key === "Escape" && open) {
      close();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && e.key.toLowerCase() === "b") {
      e.preventDefault();
      e.stopPropagation();
      layout.toggleShell("secondary");
    }
  };
  document.addEventListener("keydown", keys, true);

  const off = (): void => {
    document.removeEventListener("keydown", keys, true);
    offChange();
    doc[KEY] = undefined;
  };
  doc[KEY] = off;
  return { off, toggleDialog: () => (open ? close() : show()), isOpen: () => open };
}
