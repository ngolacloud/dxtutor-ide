/* ═════════ o desenho do Studio (ADR-0011, U7p26a) ═════════
   Dono do desenho aberto no Studio de arquitectura (nós e arestas). Era `window.SD`; o `features/studio.ts` carrega-o,
   muda-o e grava-o, e o quadro, a infra, os geradores e o Co-Dev lêem-no. É reatribuído por inteiro ao abrir uma pasta:
   lê-se sempre por `designStore.current`. */
import type { Design } from "../../features/studio";

export const designStore: { current: Design } = { current: { nodes: [], edges: [] } };
