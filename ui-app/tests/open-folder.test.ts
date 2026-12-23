import { afterEach, describe, expect, it } from "vitest";
import { openFolderButton } from "../src/app/open-folder";

const w = window as unknown as { DXR?: unknown };
afterEach(() => { delete w.DXR; });

describe("um painel sem pasta tem o passo seguinte à mão", () => {
  it("na app, um botão que abre a pasta; no browser, só a frase", () => {
    expect(openFolderButton()).toBe("");
    w.DXR = { open: () => undefined };
    const h = document.createElement("div");
    h.innerHTML = openFolderButton();
    expect(h.querySelector('button[data-action="desktop:openFolder"]')?.textContent).toBe("Open Folder…");
  });
});
