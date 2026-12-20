/* ═══════════ ADR-0017 D3 — o Co-Dev nunca responde sem ferramentas em silêncio (browser real) ═══════════
   A app no browser (sem Tauri) não tem disco nem processos: o Co-Dev responde e propõe ficheiros. Prova que a razão se
   diz uma vez, a seguir à mensagem, sem um botão que não pode resolver nada aqui, e que um `/debug` diz que corre no
   Co-Dev com ferramentas e porquê — nunca o antigo «precisa da app desktop, com uma pasta… e um provedor…». */
import { test, expect } from "@playwright/test";

test("no browser, a razão diz-se uma vez e o /debug diz porque não corre aqui", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // nada sai desta máquina (o chat antigo no browser não chega a nenhum modelo)
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.goto("/index.html");
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);

  const input = page.locator("#ag-input");
  const reasons = page.locator("#ag-msgs .cdv-engine-reason");
  await input.fill("explica o ficheiro activo");
  await input.press("Enter");
  await expect(reasons).toHaveCount(1);
  await expect(reasons.first()).toContainText(/browser preview|pré-visualização no browser/);
  await expect(page.locator('#ag-msgs [data-action="engine-fix"]')).toHaveCount(0);

  await input.fill("e agora?");
  await input.press("Enter");
  await expect(page.locator("#ag-msgs")).toContainText("e agora?");
  await expect(reasons).toHaveCount(1);

  await input.fill("/debug o total sai errado");
  await input.press("Enter");
  await expect(reasons).toHaveCount(2);
  await expect(reasons.nth(1)).toContainText(/\/debug runs in the Co-Dev with tools|\/debug corre no Co-Dev com ferramentas/);
  await expect(page.locator("#ag-msgs")).not.toContainText(/need the desktop app|precisa do app desktop/);
  expect(errors).toEqual([]);
});
