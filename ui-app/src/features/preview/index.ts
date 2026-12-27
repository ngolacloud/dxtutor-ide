/* ═════════ feature `preview` — raiz de composição ═════════
   A pré-visualização localhost (fase 4a da UI de agentes): um separador do editor com a página que um servidor desta
   máquina serve, ao lado do código. Entradas: a paleta («Preview: Open Localhost…», com as portas em escuta — as do
   RUN e as desta pasta primeiro) e o «Preview» das portas do Services e do cartão Run (`services.preview`). No
   browser também abre (escreve-se o endereço); as portas só se perguntam no desktop.
   O modo de design (fase 9): o «◎» da barra escolhe um elemento da página e põe-no no compositor do Co-Dev como um
   chip (seletor, código-fonte quando o framework o diz, HTML e estilos). Só aparece ligado quando o inspector que a app
   injecta nas molduras respondeu (na app desktop). A 9b: o «▭» desenha uma região por cima da página e a app
   fotografa-a (`preview_snapshot`, a parte visível da janela cortada); o PNG vai para o compositor como imagem. */

import { translator } from "../../app/i18n";
import { bus } from "../../app/bus";
import { services } from "../../app/services";
import { VIEW } from "../../app/store/registry";
import { editorStore } from "../../app/store";
import { toast } from "../../core";
import { codevAsk } from "../../app/codev-ask";
import { closeTab, drawTabs, openTab, tabOf } from "../tabs";
import { makePreview } from "./application/preview-service";
import { desktop, listenAgentShots, tauriAgentReply, tauriExternal, tauriPorts, tauriSnapshot } from "./infrastructure/tauri";
import { makeAgentShot, parseAgentShotRequest } from "./application/agent-shot";
import { listenFrames, os, paletteCommand, pickFrom, workspacePort } from "./infrastructure/legacy-bridge";
import { makePreviewView } from "./ui/view";
import { PREVIEW_MESSAGES, type PreviewKey } from "./ui/messages";
import type { PreviewError } from "./domain/url";
import { elementContext, elementLabel, type PickedElement } from "./domain/design";
import { captureName, type Box } from "./domain/capture";

const t = translator(PREVIEW_MESSAGES);

export const preview = makePreview({
  ports: tauriPorts(),
  workspace: workspacePort(desktop),
  external: tauriExternal(os),
});
const workspace = workspacePort(desktop);

/** O elemento escolhido vai para o compositor (a pessoa escreve o pedido e envia; nada segue sozinho). */
function pickElement(_tab: string, el: PickedElement): void {
  if (!codevAsk.available()) { toast(t("designNoCodev")); return; }
  const words = {
    untrusted: t("ctxUntrusted"), page: t("ctxPage"), selector: t("ctxSelector"), source: t("ctxSource"),
    size: t("ctxSize"), text: t("ctxText"), styles: t("ctxStyles"), html: t("ctxHtml"),
  };
  void codevAsk.ask({ intent: "change", context: [elementContext(el, words, workspace.root())], send: false });
  toast(t("designPicked", { label: elementLabel(el) }));
}

const snapshot = tauriSnapshot();

/** A região desenhada vai para o compositor como imagem (a pessoa escreve o pedido e envia). */
async function captureRegion(tab: string, box: Box, viewport: number): Promise<void> {
  if (!codevAsk.available()) { toast(t("designNoCodev")); return; }
  const label = preview.get(tab)?.label || t("tab");
  try {
    const shot = await snapshot(box, viewport);
    void codevAsk.ask({
      intent: "change",
      context: [{ kind: "screenshot", label: `${label} · ${shot.width}×${shot.height}`, text: t("ctxShot", { page: label, w: shot.width, h: shot.height }) }],
      images: [{ name: captureName(label, shot.width, shot.height), data: shot.data, size: shot.bytes }],
      send: false,
    });
    toast(t("shotDone", { w: shot.width, h: shot.height }));
  } catch (e) {
    toast(t("shotFailed", { error: String((e as Error)?.message ?? e) }));
  }
}

/** A fotografia do webview existe no WebKitGTK (Linux) e no WKWebView (macOS): noutros sistemas o botão não aparece nem o Co-Dev a pede. */
const canCapture = (): boolean => desktop() && ["linux", "macos"].includes(os());
const view = makePreviewView(preview, t, {
  listen: listenFrames,
  pick: pickElement,
  capture: captureRegion,
  canCapture,
});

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

/* H7: a ferramenta `preview` do Co-Dev — o pedido abre o separador (a pessoa vê o que o Co-Dev vê) e a moldura inteira
   é fotografada quando a página carregou. Só na app desktop em Linux e macOS (a fotografia é do webview; o Rust só dá a
   ferramenta às sessões de lá). */
/** Depois do `load`, o tempo para a página se desenhar (fontes, o primeiro render de um framework). */
const AGENT_SETTLE_MS = 700;
const agentShot = makeAgentShot({
  open: (url) => {
    const r = preview.open(url);
    if (!r.ok) return null;
    openTab({ id: r.id, title: preview.get(r.id)?.label || t("tab"), kind: "preview" });
    return r.id;
  },
  state: (id) => {
    const p = preview.get(id);
    return p ? { state: p.state, port: p.port } : null;
  },
  onChange: (f) => preview.onChange(f),
  frame: (id) => view.frameBox(id),
  settle: async () => {
    await new Promise((r) => setTimeout(r, AGENT_SETTLE_MS));
    await view.settle();
  },
  snapshot: (box, viewport) => snapshot(box, viewport),
  reply: tauriAgentReply(),
  notify: (url) => toast(t("agentLooking", { url })),
});
if (desktop()) {
  void listenAgentShots((payload) => {
    const req = parseAgentShotRequest(payload);
    if (req) void agentShot.handle(req);
  }).catch(() => undefined);
}

services.preview = {
  open: (url?: string) => openPreview(url),
  close: (id: string) => { if (tabOf(id)) closeTab(id); },
  /* lido no acto: ao carregar a página a app ainda não disse o sistema (o `info` chega depois), e o `os()` responde «linux» */
  get look() { return canCapture() ? (url: string) => agentShot.look(url) : undefined; },
};
