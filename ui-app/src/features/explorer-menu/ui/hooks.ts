/* Explorer menu — hooks: the right-click on a folder row of the explorer opens the menu; a click outside, Esc, a
   scroll or the window losing focus close it. PairCode's host keeps its own right-click (private files): when it
   took the event (`defaultPrevented`), the menu stays shut — that listener registers when PairCode evaluates, and
   this one a turn later, so it runs after it. */

import { registerActions } from "../../../app/actions";
import type { EntryId } from "../domain/menu";
import type { FolderMenu, Target } from "../application/folder-menu";
import type { MenuKey } from "./messages";
import { closeMenu, focused, isOpen, menuHtml, move, openMenu } from "./menu-view";

type T = (k: MenuKey, p?: Record<string, string | number>) => string;
const KEY = "__explorerMenuHooks__";
/** what the entries run: set by the last `bindMenuHooks` */
let activeRun: ((id: string) => void) | null = null;

registerActions({
  "explorer-menu:run": {
    click: (c) => {
      c.stop();
      activeRun?.(c.on);
    },
  },
});

export function bindMenuHooks(menu: FolderMenu, t: T): () => void {
  const doc = document as unknown as Record<string, (() => void) | undefined>;
  doc[KEY]?.();
  let current: Target | null = null;

  const run = (id: string): void => {
    const target = current;
    closeMenu();
    current = null;
    if (target) void menu.run(target, id as EntryId);
  };

  const onContext = (e: MouseEvent): void => {
    if (e.defaultPrevented) return;
    const row = (e.target as HTMLElement | null)?.closest<HTMLElement>("#exp-sections .row[data-dpath]");
    if (!row) return;
    const target = menu.target(row.dataset.dpath ?? "");
    if (!target) return;
    e.preventDefault();
    current = target;
    const title = target.project ? t("project", { name: target.project.name }) : null;
    openMenu(menuHtml(target.items, t, title), e.clientX, e.clientY);
  };
  const onDown = (e: MouseEvent): void => {
    if (isOpen() && !(e.target as HTMLElement | null)?.closest("#exp-menu")) closeMenu();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (!isOpen()) return;
    if (e.key === "Escape") closeMenu();
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") move(e.key === "ArrowDown" ? 1 : -1);
    else if (e.key === "Enter") {
      const f = focused();
      if (f?.dataset.on) run(f.dataset.on);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onBlur = (): void => closeMenu();
  const view = document.defaultView;

  document.addEventListener("contextmenu", onContext);
  document.addEventListener("mousedown", onDown, true);
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("scroll", onBlur, true);
  view?.addEventListener("blur", onBlur);
  const off = (): void => {
    document.removeEventListener("contextmenu", onContext);
    document.removeEventListener("mousedown", onDown, true);
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("scroll", onBlur, true);
    view?.removeEventListener("blur", onBlur);
    activeRun = null;
    closeMenu();
  };
  activeRun = run;
  doc[KEY] = off;
  return off;
}
