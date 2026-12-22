/* O passo seguinte de um painel sem pasta: um botão «Abrir pasta…», igual em todos (Explorer, Testing, Run, Infra, Sessions).
   Só na app desktop: no browser não há pasta para abrir, e o painel fica só com a frase. */
import { registerActions } from "./actions";
import { translator, type Messages } from "./i18n";

const OPEN_FOLDER_MESSAGES = {
  en: { openFolder: "Open Folder…" },
  ptAO: { openFolder: "Abrir pasta…" },
} satisfies Messages<string>;
const t = translator(OPEN_FOLDER_MESSAGES);

const desktop = () => (window as unknown as { DXR?: { open?: () => unknown } }).DXR;

registerActions({ "desktop:openFolder": { click: () => void desktop()?.open?.() } });

export function openFolderButton(): string {
  const d = desktop();
  return typeof d?.open === "function" ? `<button class="mini pri open-folder notr" data-action="desktop:openFolder">${t("openFolder")}</button>` : "";
}
