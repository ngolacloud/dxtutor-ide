/* ═════════ feature `preview` — raiz de composição ═════════
   A pré-visualização localhost (fase 4a da UI de agentes): um separador do editor com a página que um servidor desta
   máquina serve, ao lado do código. Entradas: a paleta («Preview: Open Localhost…», com as portas em escuta — as do
   RUN e as desta pasta primeiro) e o «Preview» das portas do Services e do cartão Run (`services.preview`). No
   browser também abre (escreve-se o endereço); as portas só se perguntam no desktop. */

import { translator } from "../../app/i18n";
import { bus } from "../../app/bus";
import { services } from "../../app/services";
import { VIEW } from "../../app/store/registry";
import { editorStore } from "../../app/store";
import { toast } from "../../core";
import { closeTab, drawTabs, openTab, tabOf } from "../tabs";
import { makePreview } from "./application/preview-service";
import { desktop, tauriExternal, tauriPorts } from "./infrastructure/tauri";
import { os, paletteCommand, pickFrom, workspacePort } from "./infrastructure/legacy-bridge";
import { makePreviewView } from "./ui/view";
import { PREVIEW_MESSAGES, type PreviewKey } from "./ui/messages";
import type { PreviewError } from "./domain/url";

const t = translator(PREVIEW_MESSAGES);

export const preview = makePreview({
  ports: tauriPorts(),
  workspace: workspacePort(desktop),
  external: tauriExternal(os),
});
const view = makePreviewView(preview, t);

const ERR: Record<PreviewError, PreviewKey> = {
  empty: "errEmpty", scheme: "errScheme", credentials: "errCredentials", host: "errHost", port: "errPort", invalid: "errInvalid",
};

VIEW.preview = (tab, host) => view.mount(tab.id, host);

/** O título do separador segue o endereço. */
preview.onChange(() => {
  let dirty = false;
  for (const tb of editorStore.tabs) {
    if (tb.kind !== "preview") continue;
    const p = preview.get(tb.id);
    const title = p?.label || t("tab");
    if (p && tb.title !== title) { tb.title = title; dirty = true; }
  }
  if (dirty) drawTabs();
});

bus.on("editor:tab", ({ id }) => view.sync(id));
bus.on("editor:tab-closed", ({ id }) => { if (preview.has(id)) preview.close(id); });

/** Abre (ou reaproveita) o separador de um endereço; sem endereço, um vazio para o escrever. */
export function openPreview(url?: string): boolean {
  const r = preview.open(url);
  if (!r.ok) { toast(t(ERR[r.error])); return false; }
  const p = preview.get(r.id);
  openTab({ id: r.id, title: p?.label || t("tab"), kind: "preview" });
  return true;
}

async function pickServer(): Promise<void> {
  const runPorts = services.runner?.summary()?.ports ?? [];
  const list = await preview.candidates(runPorts);
  pickFrom(t("pickTitle"), [
    ...list.map((c) => ({ label: c.label, detail: [c.ours ? t("ours") : "", c.detail].filter(Boolean).join(" · "), run: () => { openPreview(c.url); } })),
    { label: t("other"), detail: t("otherD"), run: () => { openPreview(); } },
  ]);
}

paletteCommand(t("cmdOpen"), "", () => { void pickServer(); });

services.preview = {
  open: (url?: string) => openPreview(url),
  close: (id: string) => { if (tabOf(id)) closeTab(id); },
};
