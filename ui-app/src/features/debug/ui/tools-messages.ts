/* O que o painel «Run and Debug» diz quando falta um depurador (D1). Texto NOVO, sem par no motor de tradução
   (ADR-0004, U6b): o i18n.catalogs.test verifica-lhe só a estrutura. */
import type { Messages } from "../../../app/i18n";

export const DEBUG_TOOLS_MESSAGES = {
  en: {
    noneTitle: "No debugger found",
    noneBody: "Debugging needs lldb-dap (LLVM) or gdb. Install one and press «Check again».",
    gdbOnlyTitle: "lldb-dap not found: sessions use gdb",
    gdbOnlyBody: "With lldb-dap you also get data breakpoints, the memory view, the console and the exception settings.",
    noHints: "Install it with your system's package manager (the package is usually called lldb, or gdb).",
    where: "Looked in the login shell's PATH, versioned names (lldb-dap-18), /usr/lib/llvm-*/bin and ~/.local/share/swiftly/bin.",
    copy: "Copy", recheck: "Check again", copied: "Copied: paste it in a terminal.",
  },
  ptAO: {
    noneTitle: "Nenhum depurador encontrado",
    noneBody: "A depuração precisa do lldb-dap (LLVM) ou do gdb. Instala um e carrega em «Verificar de novo».",
    gdbOnlyTitle: "O lldb-dap não foi encontrado: as sessões usam o gdb",
    gdbOnlyBody: "Com o lldb-dap tens também breakpoints de dados, a vista da memória, a consola e as definições de excepções.",
    noHints: "Instala-o com o gestor de pacotes do sistema (o pacote chama-se normalmente lldb, ou gdb).",
    where: "Procurado no PATH da shell de login, em nomes com versão (lldb-dap-18), em /usr/lib/llvm-*/bin e em ~/.local/share/swiftly/bin.",
    copy: "Copiar", recheck: "Verificar de novo", copied: "Copiado: cola-o num terminal.",
  },
} satisfies Messages<string>;

export type DebugToolsKey = keyof typeof DEBUG_TOOLS_MESSAGES.en;
