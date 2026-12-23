/* As perguntas da app (app/ask.ts) nos testes do browser: já não são o `dialog` do Playwright. */
import { expect, type Page } from "@playwright/test";

/** Responde à pergunta que está à vista: com `text` escreve-o antes de continuar. Devolve o que ela dizia. */
export async function answer(page: Page, how: "ok" | "no", text?: string): Promise<string> {
  const box = page.locator("#ask");
  await expect(box).toBeVisible();
  const said = (await box.textContent()) ?? "";
  if (text !== undefined) await box.locator("#ask-in").fill(text);
  await box.locator(how === "ok" ? "#ask-ok" : "#ask-no").click();
  await expect(box).toHaveCount(0);
  return said;
}
