/* Abrir um ficheiro como a pessoa abre (ADR-0011, U7p21): o `openPath` saiu do window, por isso vai pela paleta do Ctrl+P.
   O ficheiro já tem de estar no espaço de trabalho; `rel` é o caminho que a paleta mostra (sem a raiz).
   A paleta abre-se com `ControlOrMeta`: numa pasta aberta o terminal fica com o foco e, no macOS, o Ctrl é da shell e só o
   Cmd é da app (`terminalKey`, features/panel/domain/keys.ts). */
import { expect, type Page } from "@playwright/test";
import { runCommand } from "./palette";

const literal = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function openFile(page: Page, rel: string, line?: number): Promise<void> {
  await page.keyboard.press("ControlOrMeta+p");
  const input = page.locator("#pal.show #pal-in");
  await input.fill(rel);
  await page.locator("#pal-list .pi").filter({ has: page.locator(".d", { hasText: new RegExp(`^${literal(rel)}$`) }) }).click();
  await expect(page.locator("#tabs .tab.active")).toContainText(rel.split("/").pop()!);
  if (line === undefined) return;
  await page.keyboard.press("ControlOrMeta+p");
  await input.fill(`:${line}`);
  await input.press("Enter");
}

/** Espera que o ficheiro que acaba em `suffix` esteja no espaço de trabalho: o `FS` saiu do window (U7p26b), por isso
 *  pergunta à lista da paleta, que a app desenha a cada letra no `#pal-in`, sem a abrir nem tirar o foco. */
export async function waitForFile(page: Page, suffix: string): Promise<void> {
  await page.waitForFunction((end) => {
    const input = document.querySelector<HTMLInputElement>("#pal-in");
    if (!input || document.querySelector("#pal.show")) return false;
    input.value = end.split("/").pop()!;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.value = "";
    return [...document.querySelectorAll("#pal-list .pi .d")].some((d) => d.textContent!.endsWith(end));
  }, suffix);
}

/** Cria um ficheiro e escreve-lhe o texto, como a pessoa faz no browser, que não abre pastas: «Novo ficheiro…» e o editor. */
export async function createFile(page: Page, rel: string, content: string): Promise<void> {
  await runCommand(page, "File: New file…");
  const input = page.locator("#pal.show #pal-in");
  await input.fill(rel);
  await input.press("Enter");
  const editor = page.locator(`#ed-ta[data-path$="${rel}"]`);
  await editor.fill(content);
  await expect(editor).toHaveValue(content);
}
