/* Abrir um ficheiro como a pessoa abre (ADR-0011, U7p21): o `openPath` saiu do window, por isso vai pela paleta do Ctrl+P.
   O ficheiro já tem de estar no espaço de trabalho; `rel` é o caminho que a paleta mostra (sem a raiz). */
import { expect, type Page } from "@playwright/test";

const literal = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function openFile(page: Page, rel: string, line?: number): Promise<void> {
  await page.keyboard.press("Control+p");
  const input = page.locator("#pal.show #pal-in");
  await input.fill(rel);
  await page.locator("#pal-list .pi").filter({ has: page.locator(".d", { hasText: new RegExp(`^${literal(rel)}$`) }) }).click();
  await expect(page.locator("#tabs .tab.active")).toContainText(rel.split("/").pop()!);
  if (line === undefined) return;
  await page.keyboard.press("Control+p");
  await input.fill(`:${line}`);
  await input.press("Enter");
}
