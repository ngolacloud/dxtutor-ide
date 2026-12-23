/* Os nomes que a moldura mostra sempre — as vistas da barra lateral e os menus de topo — por chave (2026-12-23).
   Os menus e as vistas continuam a ser encontrados no código pelo nome em inglês; só o que se lê muda. O atalho
   de cada vista fica em quem a regista (`ACTS`): aqui só se troca o nome. */
import type { Messages } from "../app/i18n";

export const SHELL_MESSAGES = {
  en: {
    view_search: "Search", view_debug: "Run and Debug", view_test: "Testing", view_ext: "Extensions",
    view_sessions: "Sessions and worktrees", view_infra: "Infra and environments", view_settings: "Settings",
    menu_File: "File", menu_Edit: "Edit", menu_View: "View", menu_Help: "Help",
    newProject: "New Project…", openFolder: "Open Folder…", recentFolders: "Open Recent Folder", noRecent: "(none yet)", closeFolder: "Close Folder",
  },
  ptAO: {
    view_search: "Pesquisa", view_debug: "Executar e depurar", view_test: "Testes", view_ext: "Extensões",
    view_sessions: "Sessões e worktrees", view_infra: "Infra e ambientes", view_settings: "Definições",
    menu_File: "Ficheiro", menu_Edit: "Editar", menu_View: "Ver", menu_Help: "Ajuda",
    newProject: "Novo projecto…", openFolder: "Abrir pasta…", recentFolders: "Abrir pasta recente", noRecent: "(ainda nenhuma)", closeFolder: "Fechar a pasta",
  },
} satisfies Messages<string>;
export type ShellKey = keyof (typeof SHELL_MESSAGES)["en"];
