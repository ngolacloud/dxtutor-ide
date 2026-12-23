/* O `tauri.macos.conf.json` junta-se ao `tauri.conf.json` só no macOS, e os arrays SUBSTITUEM-SE (JSON merge patch):
   a janela do macOS repete a janela inteira. 2026-12-22: o `tauri.conf.json` passou a `"create": false` (a janela
   nasce no `main_window` do lib.rs) e a do macOS não — a app criava a janela duas vezes e caía ao abrir
   («a webview with label `main` already exists»). O que não é só do macOS tem de ser igual nas duas. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

type Win = Record<string, unknown>;
const read = (f: string): { app: { windows: Win[] } } => JSON.parse(readFileSync(resolve(__dirname, "../../src-tauri", f), "utf-8"));
const MAC_ONLY = new Set(["decorations", "titleBarStyle", "hiddenTitle", "trafficLightPosition"]);

it("a janela do macOS é a mesma janela, só com a moldura do sistema", () => {
  const base = read("tauri.conf.json").app.windows;
  const mac = read("tauri.macos.conf.json").app.windows;
  expect(mac.length).toBe(base.length);
  base.forEach((b, i) => {
    const shared = (w: Win): Win => Object.fromEntries(Object.entries(w).filter(([k]) => !MAC_ONLY.has(k)));
    expect(shared(mac[i])).toEqual(shared(b));
  });
});
