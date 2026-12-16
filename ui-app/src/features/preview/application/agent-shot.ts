/* ═════════ feature `preview` — caso de uso: a ferramenta `preview` do Co-Dev (H7) ═════════
   O Co-Dev pede para ver uma página desta máquina (`codev-agent://preview` `{session, request, url}`): abre-se (ou
   reaproveita-se) o separador dessa origem — a pessoa vê o mesmo que o Co-Dev —, espera-se que a página carregue,
   fotografa-se a moldura inteira (`preview_snapshot`) e responde-se ao pedido (`codev_agent_preview_reply`). Um pedido
   de cada vez (a fotografia é da parte visível da janela). O que falha responde com o motivo, em inglês (vai para o
   modelo, como os erros das outras ferramentas). Deps injectadas; sem DOM. */

import type { Box } from "../domain/capture";
import type { PreviewState } from "./preview-service";

export interface AgentShotRequest {
  session: string | null;
  request: string;
  url: string;
}

export interface AgentShotReply {
  data?: string;
  width?: number;
  height?: number;
  error?: string;
}

export interface AgentShotDeps {
  /** abre (ou reaproveita) o separador do endereço e mostra-o; `null` quando o endereço não se aceita */
  open(url: string): string | null;
  state(id: string): { state: PreviewState; port: number | null } | null;
  onChange(f: () => void): () => unknown;
  /** a moldura à vista do separador `id`, em píxeis CSS do webview, e a largura dele; `null` se não se vê */
  frame(id: string): { box: Box; viewport: number } | null;
  /** depois de carregar: deixa a página desenhar-se (quadros, um pouco de tempo) */
  settle(): Promise<void>;
  snapshot(box: Box, viewport: number): Promise<{ data: string; width: number; height: number }>;
  reply(request: string, r: AgentShotReply): Promise<unknown>;
  /** diz à pessoa o que o Co-Dev está a ver (o rótulo do separador) */
  notify?(url: string): void;
  timeoutMs?: number;
}

/** Quanto tempo a página tem para carregar (o Rust espera 45 s pelo pedido inteiro). */
export const LOAD_TIMEOUT_MS = 30_000;

const message = (e: unknown): string => String((e as Error)?.message ?? e);

export function makeAgentShot(deps: AgentShotDeps) {
  let queue: Promise<void> = Promise.resolve();

  /** Espera que o separador saia de «checking»/«loading»: `shown`, `down`, ou `timeout`. */
  function loaded(id: string): Promise<"shown" | "down" | "gone" | "timeout"> {
    return new Promise((resolve) => {
      let done = false;
      let off: () => unknown = () => undefined;
      const finish = (r: "shown" | "down" | "gone" | "timeout"): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        off();
        resolve(r);
      };
      const look = (): void => {
        const s = deps.state(id);
        if (!s) finish("gone");
        else if (s.state === "shown") finish("shown");
        else if (s.state === "down") finish("down");
      };
      const timer = setTimeout(() => finish("timeout"), deps.timeoutMs ?? LOAD_TIMEOUT_MS);
      off = deps.onChange(look);
      look();
    });
  }

  async function shoot(req: AgentShotRequest): Promise<AgentShotReply> {
    const id = deps.open(req.url);
    if (!id) return { error: "the preview does not accept this address" };
    deps.notify?.(req.url);
    const r = await loaded(id);
    if (r === "down") return { error: `nothing listens on port ${deps.state(id)?.port ?? "?"} — start the server first` };
    if (r === "gone") return { error: "the preview tab was closed" };
    if (r === "timeout") return { error: "the page did not finish loading" };
    await deps.settle();
    const f = deps.frame(id);
    if (!f) return { error: "the preview tab is not visible" };
    const shot = await deps.snapshot(f.box, f.viewport);
    return { data: shot.data, width: shot.width, height: shot.height };
  }

  return {
    /** O que o pedido veria neste endereço, sem responder a ninguém (na mesma fila). */
    look(url: string): Promise<AgentShotReply> {
      const run = (): Promise<AgentShotReply> => shoot({ request: "", url, session: null }).catch((e: unknown) => ({ error: message(e) }));
      const p = queue.then(run, run);
      queue = p.then(() => undefined);
      return p;
    },
    /** Trata um pedido (em fila, um de cada vez) e responde sempre — com a imagem ou com o motivo. */
    handle(req: AgentShotRequest): Promise<void> {
      const run = async (): Promise<void> => {
        let out: AgentShotReply;
        try {
          out = await shoot(req);
        } catch (e) {
          out = { error: message(e) };
        }
        try {
          await deps.reply(req.request, out);
        } catch {
          /* o pedido já não espera (acabou o tempo, a sessão fechou) */
        }
      };
      queue = queue.then(run, run);
      return queue;
    },
  };
}

/** O que chega no evento, validado (um campo em falta = nada a fazer). */
export function parseAgentShotRequest(v: unknown): AgentShotRequest | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.request !== "string" || !o.request || typeof o.url !== "string" || !o.url) return null;
  return { request: o.request, url: o.url, session: typeof o.session === "string" ? o.session : null };
}
