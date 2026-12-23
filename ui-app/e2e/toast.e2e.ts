/* O aviso rápido vê-se. O `toContainText` e o `toBeVisible` passam com `opacity:0`, por isso mede-se a opacidade: o
   atributo style que o #toast tinha no index.html ganhava à classe `.show` e nenhum aviso chegava a aparecer. */
import { test, expect } from "@playwright/test";
import { runCommand } from "./palette";

test("um aviso rápido aparece e volta a esconder-se", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
  const toast = page.locator("#toast");
  await expect(toast).toHaveCSS("opacity", "0");
  await runCommand(page, "Co-Dev: Restore last checkpoint"); // sem checkpoints, o comando só avisa
  await expect(toast).not.toBeEmpty();
  await expect(toast).toHaveCSS("opacity", "1");
  await expect(toast).toHaveCSS("opacity", "0");
});
