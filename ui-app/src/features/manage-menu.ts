/* ═════════ o menu da engrenagem, ao fundo da barra de actividade (2026-12-29) ═════════
   Como o «Manage» do VS Code: a paleta, as Definições, as extensões, os atalhos, os temas, o layout e as actualizações
   num só sítio. Não tem acções próprias: cada linha chama a de sempre. O Ctrl+, continua a abrir logo as Definições. */
import { services } from "../app/services";
import { translator } from "../app/i18n";
import { keyLabels } from "../app/keys";
import { MANAGE_MESSAGES } from "./manage-menu.messages";
import { themeItems } from "../app/commands";
import type { AppMenuItem } from "../app/ide-globals";

const t = translator(MANAGE_MESSAGES);

/** As linhas do menu; as que dependem da app desktop só aparecem lá. */
export function manageItems(): AppMenuItem[] {
  const update = services.update, layout = services.layout;
  return [
    { l: t("palette"), k: keyLabels("Ctrl+Shift+P"), act: () => services.palette!.open(">") },
    { sep: 1 },
    { l: t("settings"), k: keyLabels("Ctrl+,"), act: () => services.codev!.openSettings() },
    { l: t("extensions"), k: keyLabels("Ctrl+Shift+X"), act: () => services.shell!.goPane("ext") },
    { l: t("shortcuts"), act: () => services.codev!.openSettings("shortcuts") },
    { l: t("themes"), sub: themeItems() },
    ...(layout ? [{ l: t("layout"), act: () => layout.customize() }] : []),
    ...(update ? [{ sep: 1 }, { l: t("updates"), act: () => update.check() }] : []),
  ];
}

/** Abre o menu ao lado do botão; o fundo do menu fica à altura dele. */
export function openManageMenu(btn: HTMLElement): void {
  const r = btn.getBoundingClientRect();
  services.menus!.renderPop(manageItems(), r.right + 8, r.bottom);
}
