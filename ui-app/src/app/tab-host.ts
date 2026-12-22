/* ═════════ a view may paint its tab? ═════════
   The `show` of `features/tabs` draws every tab in the same `#ebody`: the element a `VIEW.<kind>` receives never leaves
   the document, so `host.isConnected` says nothing about whether the tab is still on screen. A view that repaints later
   (a read that arrived, the workspace that changed) asks here first; without it, it writes over the tab opened since —
   the file's editor, for one, and the editor's next paint throws. */
import { editorStore } from "./store/editor";

/** `host` still shows the tab of `kind` (and of `id`, where one kind has several tabs). A host other than the shared
 *  `#ebody` (a test's, a self-test's) is its view's own: being in the document is enough. */
export function tabHostLive(host: HTMLElement | null | undefined, kind: string, id?: string): host is HTMLElement {
  if (!host || !host.isConnected) return false;
  if (host.id !== "ebody") return true;
  const t = editorStore.tabs.find((x) => x.id === editorStore.currentTabId);
  return !!t && t.kind === kind && (id === undefined || t.id === id);
}
