/* Textos da secção «Plugins» do separador «Co-Dev run» (H7, os plugins da pessoa — texto novo, sem par no motor de
   tradução): en + ptAO. */
import type { Messages } from "../../../app/i18n";

export const CODEV_PLUGIN_MESSAGES = {
  en: {
    title: "Plugins",
    intro: "Your plugins, in Claude Code's layout, for every project: their skills, commands and agents load; hooks, MCP servers and programs never run.",
    placeholder: "owner/repo or https://…git",
    fetch: "Fetch and review",
    fetchTitle: "Clones it into the app's folder and shows what it brings and what the integrity scan found; nothing is installed until you approve",
    none: "No plugins yet.",
    loads: "loads {n}",
    changed: "changed since installed — not loaded (install it again)",
    leftOut: "left out: {list}",
    remove: "Remove",
    offers: "Plugins of «{name}»:",
    pick: "Review",
    unsupported: "a source the IDE does not fetch (a command, or outside the repository)",
    installedWith: "installed despite a high finding: {reason}",
  },
  ptAO: {
    title: "Plugins",
    intro: "Os teus plugins, no formato do Claude Code, para todos os projectos: carregam as skills, os comandos e os agentes; hooks, servidores MCP e programas nunca correm.",
    placeholder: "dono/repo ou https://…git",
    fetch: "Buscar e rever",
    fetchTitle: "Clona-o para a pasta da app e mostra o que traz e o que a análise de integridade encontrou; nada é instalado até aprovares",
    none: "Ainda sem plugins.",
    loads: "carrega {n}",
    changed: "mudou desde que foi instalado — não carrega (instala-o outra vez)",
    leftOut: "fica de fora: {list}",
    remove: "Remover",
    offers: "Plugins de «{name}»:",
    pick: "Rever",
    unsupported: "uma origem que o IDE não busca (um comando, ou fora do repositório)",
    installedWith: "instalado apesar de um achado alto: {reason}",
  },
} satisfies Messages<string>;
