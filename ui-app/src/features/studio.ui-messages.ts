/* Os textos do Studio que nasceram por chave (2026-12-23): o primeiro passo de um desenho vazio e o catálogo. */
import type { Messages } from "../app/i18n";

export const STUDIO_UI_MESSAGES = {
  en: {
    empty: "Empty design — start with an application from the catalogue on the left, then add what it uses.",
    catalogue: "Catalogue",
    runsLocally: "Runs locally as {name}",
    fromDockerfile: "Built from a generated Dockerfile",
  },
  ptAO: {
    empty: "Desenho vazio — começa por uma aplicação do catálogo à esquerda e junta depois o que ela usa.",
    catalogue: "Catálogo",
    runsLocally: "Corre nesta máquina como {name}",
    fromDockerfile: "Construído a partir de um Dockerfile gerado",
  },
} satisfies Messages<string>;
