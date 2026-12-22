/* ═══════════ Arranque da ui-app num browser real (ADR-0004, U0) ═══════════
   Rede de segurança da migração para Clean Architecture: os goldens (jsdom) provam o
   markup de cada feature; este teste prova que a APP INTEIRA arranca com as 43 tags pela
   ordem certa, sem erros de página, e que os painéis, o painel inferior, a paleta e o
   compositor do Co-Dev respondem. Corre sobre o `dist` (modo browser, sem Tauri). */
import { test, expect, type Page } from "@playwright/test";

/** Erros de página e `console.error`, menos o ruído de rede de recursos externos (tipos de
 *  letra do Google, que o CI pode não alcançar). */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (/fonts\.(googleapis|gstatic)\.com|Failed to load resource/.test(t)) return;
    errors.push(`console.error: ${t}`);
  });
  return errors;
}

async function boot(page: Page): Promise<string[]> {
  const errors = collectErrors(page);
  await page.goto("/index.html");
  await expect(page.locator("#activity .act").first()).toBeVisible();
  // o arranque termina com o startup.ts (i18n + primeira pintura)
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
  return errors;
}

test("arranca sem erros e desenha a estrutura principal", async ({ page }) => {
  const errors = await boot(page);
  for (const sel of ["#menubar", "#activity", "#pane-explorer", "#tabs", "#panel", "#agent", "#ag-compose #cc", ".status"]) {
    await expect(page.locator(sel).first(), sel).toBeVisible();
  }
  // os globais de que o resto da app depende existem (a ordem das tags foi respeitada)
  // U7p17: o `goPane` saiu do window — quem muda de painel é o teste a seguir, que CLICA em cada item da barra de
  // actividade e exige que o pane dele apareça; é prova melhor do que a existência do nome.
  const globals = await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    return ["svg"].filter((k) => typeof w[k] !== "function");
  });
  expect(globals, "globais em falta").toEqual([]);
  // U7p24: o Co-Dev saiu do window — o que prova que ele arrancou é o que desenha: o modelo e os três modos
  await expect(page.locator("#ag-model-l")).not.toBeEmpty();
  await expect(page.locator('#modebar [data-action="set-mode"]')).toHaveCount(3);
  /* U7p19: a `palette` saiu do window — o que prova que a porta está composta é a tecla abrir a paleta com itens
     (o `shortcuts.e2e.ts` corre as 31 teclas anunciadas; aqui basta uma). */
  await page.keyboard.press("Control+Shift+P");
  await expect(page.locator("#pal.show #pal-list .pi").first(), "a paleta abriu com comandos").toBeVisible();
  await page.keyboard.press("Escape");
  /* U7p16a: o `renderScmPane` saiu do window; o que prova que o pane do Source Control está composto é o que ele
     desenhou — o `RP.scm` corre-o quando o pane abre. */
  await page.locator('.act[data-pane="scm"]').click();
  await expect(page.locator("#pane-scm .gf-s, #pane-scm .sec-empty, #pane-scm .scm-row").first(), "o pane do Source Control desenhou").toBeVisible();
  await page.screenshot({ path: test.info().outputPath("arranque.png") });
  expect(errors).toEqual([]);
});

test("percorre todos os painéis da barra de actividade", async ({ page }) => {
  const errors = await boot(page);
  const panes = await page.$$eval("#activity .act[data-pane]", (els) =>
    els.map((e) => (e as HTMLElement).dataset.pane ?? "").filter(Boolean),
  );
  expect(panes.length).toBeGreaterThan(5);
  for (const p of panes) {
    const act = page.locator(`#activity .act[data-pane="${p}"]`).first();
    // clicar no painel que já está activo recolhe a barra lateral (como no VS Code)
    if (await act.evaluate((e) => e.classList.contains("on"))) continue;
    await act.click();
    const pane = page.locator(`#pane-${p}`);
    if (await pane.count()) await expect(pane, `#pane-${p}`).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("painel inferior, paleta de comandos e compositor do Co-Dev respondem", async ({ page }) => {
  const errors = await boot(page);
  // separadores do painel inferior
  const tabs = page.locator(".ptab");
  const n = await tabs.count();
  for (let i = 0; i < n; i++) if (await tabs.nth(i).isVisible()) await tabs.nth(i).click();
  // paleta de comandos
  await page.keyboard.press("Control+Shift+P");
  await expect(page.locator("#pal")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#pal")).toBeHidden();
  // compositor do Co-Dev: os popovers abrem e fecham
  for (const id of ["#cc-plus", "#cc-slash", "#cc-model", "#cc-mode"]) {
    await page.locator(id).click();
    await expect(page.locator("#cc-pop"), id).toBeVisible();
    await page.locator("#ag-msgs").click({ position: { x: 5, y: 5 } });
    await expect(page.locator("#cc-pop"), `${id} fecha`).toBeHidden();
  }
  // ADR-0018 G1: «@» abre as menções com o foco na caixa, e o Esc fecha-as sem tirar o texto
  await page.locator("#ag-input").pressSequentially("explica @");
  await expect(page.locator('#cc-pop [data-action="cc-at"]')).toHaveCount(6);
  await page.locator("#ag-input").press("Escape");
  await expect(page.locator("#cc-pop")).toBeHidden();
  await expect(page.locator("#ag-input")).toHaveValue("explica @");
  // escrever e mudar de modo pelo teclado
  await page.locator("#ag-input").fill("olá");
  await page.locator("#ag-input").press("Shift+Tab");
  await expect(page.locator("#cc-mode")).toContainText(/Auto|Plano|Plan|Manual|Assist/);
  expect(errors).toEqual([]);
});

test("arranca com configuração guardada (modo e provedor restaurados) sem erros", async ({ page }) => {
  // o loadCfg do arranque restaura MODE/ACTIVE do localStorage — com a U3 isso emite
  // eventos no bus durante o arranque; os subscritores têm de aguentar
  await page.addInitScript(() => {
    localStorage.setItem(
      "dx2.cfg",
      // «manual» (abaixo do tecto do harness do projecto, que por omissão é «assist» e
      // baixaria um «auto» guardado — comportamento do v5, não da U3)
      JSON.stringify({ MODE: "manual", ACTIVE: "gemini", THRESH: 70, prov: { gemini: { on: true, model: "gemini-2.5-pro" } } }),
    );
  });
  const errors = await boot(page);
  await expect(page.locator("#st-mode")).toContainText("Manual");
  await expect(page.locator("#cc-mode")).toContainText("Manual");
  await expect(page.locator("#cc-model")).toContainText("Gemini 2.5 Pro");
  expect(errors).toEqual([]);
});
