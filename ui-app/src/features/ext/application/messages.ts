/* Os avisos do motor das extensões (2026-12-23), por chave. Dados puros. */
import type { Messages } from "../../../app/i18n";

export const EXT_ENGINE_MESSAGES = {
  en: {
    needsHost: "{name} needs a VS Code extension host, which dxtutor does not have",
    theme: "Color theme: {name}",
    themeDefault: "Color theme: dxtutor default",
    needsDesktop: "Installing from Open VSX needs the desktop app — or install a .vsix file with +",
    downloading: "Downloading {id} from Open VSX…",
    installedVsix: "Installed {name} from VSIX",
    openFirst: "Open a file first",
  },
  ptAO: {
    needsHost: "{name} precisa do extension host do VS Code, que o dxtutor não tem",
    theme: "Tema de cor: {name}",
    themeDefault: "Tema de cor: o do dxtutor",
    needsDesktop: "Instalar do Open VSX precisa da aplicação de secretária — ou instala um ficheiro .vsix com o +",
    downloading: "A descarregar {id} do Open VSX…",
    installedVsix: "{name} instalada a partir do VSIX",
    openFirst: "Abre um ficheiro primeiro",
  },
} satisfies Messages<string>;
