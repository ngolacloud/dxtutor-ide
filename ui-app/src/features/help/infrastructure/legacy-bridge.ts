/* feature `help` — legacy bridge: o ÚNICO ficheiro da feature que toca em `window`. As notas vêm num `import()`: são
   centenas de KB de texto e só se carregam quando alguém abre a ajuda. */
import { dxr } from "../../../app/dxr";
import { services } from "../../../app/services";
import { shellClient } from "../../../platform/tauri/shell";
import { fromNotes, type HelpFeature } from "../domain/help";

export const loadNotes = async (locale: string): Promise<HelpFeature[]> =>
  fromNotes(locale === "ptAO" ? (await import("../../../app/notes/registry")).NOTES : (await import("../../../app/notes/registry.en")).NOTES_EN);

export const openTab = (title: string): void => services.tabs!.openTab({ id: "help", title, kind: "help" });
export const openShortcuts = (): void => services.codev!.openSettings("shortcuts");

/** Um endereço https no browser da pessoa: pela app no desktop, num separador novo na página. */
export function openExternal(url: string): void {
  if (!/^https:\/\//.test(url)) return;
  const os = dxr()?.info?.os;
  if (!os) { window.open(url, "_blank", "noopener"); return; }
  const [program, args]: [string, string[]] = os === "windows" ? ["cmd", ["/C", "start", "", url]] : os === "macos" ? ["open", [url]] : ["xdg-open", [url]];
  void shellClient().exec({ program, args, timeoutMs: 15000 }).catch(() => undefined);
}
