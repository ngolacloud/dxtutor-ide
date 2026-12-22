/* ═════════ feature `titlebar` — caso de uso: os controlos da janela ═════════
   Com a moldura do sistema desligada, estes botões são a única forma de minimizar, maximizar e fechar:
   cada acção vai à janela pela porta e, se a janela recusar (uma permissão em falta, por exemplo), o
   erro APARECE — nunca um botão que não faz nada em silêncio. O estado «maximizada» pergunta-se à
   janela (nunca se adivinha) ao montar, depois de maximizar/restaurar e quando a janela muda de
   tamanho (com uma pausa, para o arrastar não fazer um pedido por fotograma). Sem DOM. */

import { gripsUsable, type ControlId, type FrameEdge } from "../domain/controls";
import type { FrameDeps } from "./ports";

/** A pausa depois da última mudança de geometria antes de perguntar o estado outra vez. */
const SETTLE_MS = 150;

const message = (e: unknown): string => (e instanceof Error ? e.message : typeof e === "string" ? e : String(e));

export function makeFrameControls(deps: FrameDeps) {
  const { frame, view, notifier, copy } = deps;
  let maximized = false;
  let settle: ReturnType<typeof setTimeout> | null = null;
  let unsubscribe: (() => void) | null = null;

  /** Corre uma operação da janela; um erro vai para o aviso em vez de desaparecer. */
  async function guarded(f: () => Promise<void>): Promise<boolean> {
    try {
      await f();
      return true;
    } catch (e: unknown) {
      notifier.toast(copy("failed", { error: message(e) }));
      return false;
    }
  }

  /** Pergunta o estado à janela e actualiza a vista se mudou. */
  async function refresh(): Promise<void> {
    try {
      const now = await frame.maximized();
      if (now === maximized) return;
      maximized = now;
      view.setMaximized(now);
    } catch {
      /* a janela não respondeu: fica o estado que havia (o ícone não mente por omissão) */
    }
  }

  return {
    /** Monta os controlos (só no desktop) e passa a seguir o estado da janela. */
    async mount(): Promise<boolean> {
      if (!frame.available()) return false;
      /* macOS: a janela tem a moldura do sistema por baixo da barra (semáforos, arestas, o duplo clique e o
         ecrã inteiro nativos) — os nossos três botões e as pegas seriam um segundo conjunto */
      if (frame.nativeControls?.()) {
        view.mountNative?.();
        return true;
      }
      try {
        maximized = await frame.maximized();
      } catch {
        maximized = false;
      }
      view.mount(maximized);
      unsubscribe = await frame.onGeometryChange(() => {
        if (settle) clearTimeout(settle);
        settle = setTimeout(() => {
          settle = null;
          void refresh();
        }, SETTLE_MS);
      }).catch(() => null);
      return true;
    },

    /** Um dos três botões. */
    async run(id: ControlId): Promise<void> {
      if (id === "minimize") {
        await guarded(() => frame.minimize());
        return;
      }
      if (id === "close") {
        await guarded(() => frame.close());
        return;
      }
      if (await guarded(() => frame.toggleMaximize())) await refresh();
    },

    /** Arrastar a janela pela barra de título. */
    drag: (): Promise<boolean> => guarded(() => frame.startDrag()),

    /** Redimensionar por uma aresta ou canto; maximizada, não há o que redimensionar. */
    async resize(edge: FrameEdge): Promise<void> {
      if (!gripsUsable(maximized)) return;
      await guarded(() => frame.startResize(edge));
    },

    maximized: (): boolean => maximized,

    /** Para os testes e para quem desmonta: larga a subscrição e a pausa pendente. */
    stop(): void {
      if (settle) clearTimeout(settle);
      settle = null;
      unsubscribe?.();
      unsubscribe = null;
    },
  };
}

export type FrameControls = ReturnType<typeof makeFrameControls>;
