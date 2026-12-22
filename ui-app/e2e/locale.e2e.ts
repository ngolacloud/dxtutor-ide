/* ═══════════ mudar de língua recarrega a interface (ADR-0004, U6c lote 3) ═══════════
   O setLocale grava a língua e recarrega: os textos com chave nascem já na língua nova (aqui, o título do quadro,
   que vem do catálogo do board) e a língua sobrevive ao recarregamento.
   U7p15: o quadro deixou de publicar `openBoard` no window — abre-se pela acção `board:openBoard` (o mesmo
   caminho que os cartões do Co-Dev usam), num botão temporário servido pelo despachante partilhado. */
import { test, expect } from "@playwright/test";

test("setLocale grava a língua, recarrega, e os textos com chave nascem na língua nova", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/index.html");
  await page.waitForFunction(() => typeof (window as unknown as { setLocale?: unknown }).setLocale === "function");
  const boardTitle = async () => {
    await page.evaluate(() => {
      const b = document.createElement("button");
      b.setAttribute("data-action", "board:openBoard");
      document.body.appendChild(b);
      b.click();
      b.remove();
    });
    return page.locator(".kb-bar b").first().textContent();
  };
  expect(await boardTitle()).toBe("Board");

  await Promise.all([page.waitForEvent("load"), page.evaluate(() => (window as unknown as { setLocale: (l: string) => void }).setLocale("ptAO"))]);
  await page.waitForFunction(() => typeof (window as unknown as { setLocale?: unknown }).setLocale === "function");
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("pt-AO");
  expect(await boardTitle()).toBe("Quadro");
  // ADR-0011 C2c: o que o `boot()` desenha (a entrada do Co-Dev e o modo) já nasce em português, sem par no motor
  await expect(page.locator("#ag-intro .i-s")).toContainText("Entendo requisitos");
  await expect(page.locator("#ag-intro .chip b").first()).toHaveText("Explica o ficheiro activo");
  // ADR-0011 C2d: os rótulos da barra de menus vêm do catálogo — em pt-AO o menu Help abre em português
  await page.locator("#menubar .menu-top", { hasText: "Help" }).click();
  await expect(page.locator(".menu-pop"), "o menu Help em pt-AO").toContainText("Atalhos de teclado");
  await page.keyboard.press("Escape");
  await page.evaluate(() => { const w = window as unknown as { openTab: (t: unknown) => void }; w.openTab({ id: "settings", title: "Definições", kind: "settings" }); });
  // as Definições abrem numa categoria de cada vez; a tabela da autonomia está recolhida no Co-Dev
  await page.locator(".set-nav button", { hasText: "Modelos" }).click();
  await expect(page.locator(".page h1", { hasText: "Modelos" })).toBeVisible();
  await page.locator('.set-nav button[data-on="codev"]').click();
  await page.locator(".set-more summary", { hasText: "O que cada modo decide sozinho" }).click();
  await expect(page.locator(".page table.tbl td", { hasText: "Push e acções destrutivas" })).toBeVisible();
  await expect(page.locator(".page table.tbl td", { hasText: "Co-Dev se confiança ≥ 80%; senão pergunta" })).toBeVisible();

  await Promise.all([page.waitForEvent("load"), page.evaluate(() => (window as unknown as { setLocale: (l: string) => void }).setLocale("en"))]);
  await page.waitForFunction(() => typeof (window as unknown as { setLocale?: unknown }).setLocale === "function");
  expect(await boardTitle()).toBe("Board");
  await expect(page.locator("#ag-intro .i-s")).toContainText("I understand requirements");
  expect(errors).toEqual([]);
});
