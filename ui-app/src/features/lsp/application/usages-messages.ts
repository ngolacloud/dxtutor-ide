/* Textos de «quem usa esta função» (ADR-0018, G2). Dados puros. */
import type { Messages } from "../../../app/i18n";

export type UsagesKey = "none" | "one" | "many" | "shared" | "cmdShow" | "cmdToggle" | "on" | "off" | "noFunction" | "failed";

export const LSP_USAGES_MESSAGES = {
  en: {
    none: "no uses found",
    one: "1 use",
    many: "{n} uses",
    shared: "{uses} of this name · {d} definitions",
    cmdShow: "Rust: Who Uses This Function",
    cmdToggle: "Rust: Show or Hide the Uses of Each Function",
    on: "The uses of each function are shown",
    off: "The uses of each function are hidden",
    noFunction: "Put the cursor on the line that defines a Rust function first",
    failed: "Could not look for the uses: {error}",
  },
  ptAO: {
    none: "sem usos encontrados",
    one: "1 uso",
    many: "{n} usos",
    shared: "{uses} deste nome · {d} definições",
    cmdShow: "Rust: Quem usa esta função",
    cmdToggle: "Rust: Mostrar ou esconder os usos de cada função",
    on: "Os usos de cada função estão à vista",
    off: "Os usos de cada função estão escondidos",
    noFunction: "Põe primeiro o cursor na linha que define uma função Rust",
    failed: "Não foi possível procurar os usos: {error}",
  },
} satisfies Messages<UsagesKey>;
