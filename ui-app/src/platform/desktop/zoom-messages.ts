/* Textos do zoom da janela (só no desktop). Texto novo, sem par no motor de tradução: o teste dos catálogos verifica-lhe
   só a estrutura. Dados puros, sem DOM. */
import type { Messages } from "../../app/i18n";

export const ZOOM_MESSAGES = {
  en: {
    zoomIn: "View: Zoom In", zoomOut: "View: Zoom Out", zoomReset: "View: Reset Zoom",
    menuIn: "Zoom In", menuOut: "Zoom Out", menuReset: "Reset Zoom",
    status: "Zoom {pct}% — click to reset (Ctrl+0)",
  },
  ptAO: {
    zoomIn: "Ver: Aumentar o zoom", zoomOut: "Ver: Diminuir o zoom", zoomReset: "Ver: Repor o zoom",
    menuIn: "Aumentar o zoom", menuOut: "Diminuir o zoom", menuReset: "Repor o zoom",
    status: "Zoom {pct}% — clica para repor (Ctrl+0)",
  },
} satisfies Messages<string>;
