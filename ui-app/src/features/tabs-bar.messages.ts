/* Os nomes das acções da barra do editor, por chave (2026-12-23). O `EACT` continua com o nome em inglês (é por ele que o
   código e as notas as encontram); aqui só muda o que se lê. A chave é o nome da função da acção. */
import type { Messages } from "../app/i18n";

export const EDITOR_BAR_MESSAGES = {
  en: { explainCmd: "Explain", reviewCmd: "Code review", startDebug: "Debug", dxRun: "Run", "vizFromEditor()": "Visualize", hoodCmd: "Under the hood" },
  ptAO: { explainCmd: "Explicar", reviewCmd: "Rever", startDebug: "Depurar", dxRun: "Executar", "vizFromEditor()": "Visualizar", hoodCmd: "Por baixo do capô" },
} satisfies Messages<string>;
export type EditorBarKey = keyof (typeof EDITOR_BAR_MESSAGES)["en"];
