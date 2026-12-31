/* ═══════════ A moldura em cada disposição: o editor nunca colapsa ═══════════
   O layout (`features/layout`) muda a moldura por classes no `body`, e a moldura é uma grelha CSS: um erro de
   COLOCAÇÃO não dá erro nenhum — dá um editor de 0 px, e nenhum teste sem motor de desenho o vê (o jsdom não
   faz layout). Dois casos reais, medidos aqui a 2026-12-01 e corrigidos:

   - **Zen**: as barras saem com `display:none` e um filho escondido DEIXA de ser item da grelha, por isso com
     faixas de zero (`0 0 1fr 0`) o editor era colocado na PRIMEIRA — 0 px de largura (o corpo ficava a 132 px).
   - **Barra lateral à direita**: com a coluna dada e a linha automática, a colocação esparsa manda o item para a
     linha seguinte quando a coluna dele vem antes do cursor; como a ordem na página é a inversa das colunas, os
     quatro painéis empilhavam-se em quatro linhas e o editor ficava 762×290, com o corpo a 0.

   A regra que este teste guarda: em QUALQUER combinação, o editor ocupa o espaço que lhe sobra e o corpo dele
   tem altura. Vale para as classes que a feature pode pôr, incluindo as do alinhamento do painel. */
import { test, expect, type Page } from "@playwright/test";

function fakeBackend(): void {
  const invoke = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    switch (cmd) {
      case "app_info": return { version: "e2e", os: "linux", home: "/home/e2e", openAtStart: null };
      case "load_workspace": return { root: String(args.root), name: "alpha", skipped: 0, truncated: false, files: [{ path: "README.md", content: "# alpha\n" }] };
      case "exec": return { code: 0, stdout: "", stderr: "" };
      case "list_providers": case "list_tests": return [];
      default: return null;
    }
  };
  const w = window as unknown as Record<string, unknown>;
  w.__TAURI__ = { core: { invoke }, event: { listen: async () => () => undefined } };
}

/** As medidas da moldura com exactamente estas classes de layout no `body`. */
async function frame(page: Page, classes: string[]): Promise<{ editor: { w: number; h: number }; body: { w: number; h: number }; panel: { w: number; h: number } }> {
  return page.evaluate((cs) => {
    const b = document.body;
    for (const c of Array.from(b.classList)) if (c.startsWith("lay-")) b.classList.remove(c);
    for (const c of cs) b.classList.add(c);
    const box = (sel: string): { w: number; h: number } => {
      const el = document.querySelector(sel);
      if (!el) return { w: 0, h: 0 };
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    };
    return { editor: box(".edit"), body: box(".ebody"), panel: box(".panel") };
  }, classes);
}

async function boot(page: Page): Promise<void> {
  await page.addInitScript(fakeBackend);
  await page.goto("/index.html");
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
}

test("em qualquer disposição o editor ocupa o espaço que sobra", async ({ page }) => {
  await boot(page);
  const base = await frame(page, []);
  expect(base.editor.w).toBeGreaterThan(600);
  expect(base.body.h).toBeGreaterThan(400);

  /* cada combinação que a feature pode pôr na página */
  const combos: string[][] = [
    [],
    ["lay-side-right"],
    ["lay-no-menubar", "lay-no-activity", "lay-no-status"],
    ["lay-centered"],
    ["lay-quick-center"],
    ["lay-zen"],
    ["lay-zen", "lay-side-right"],
    ["lay-side-right", "lay-no-activity"],
  ];
  const bad: string[] = [];
  for (const cs of combos) {
    const m = await frame(page, cs);
    const name = cs.join(" ") || "(por omissão)";
    /* o editor tem de ter largura de editor e o corpo dele altura: 0 px aqui é o bug que isto guarda */
    if (m.editor.w < 400) bad.push(`${name}: editor ${m.editor.w}×${m.editor.h}`);
    if (m.body.h < 300) bad.push(`${name}: corpo do editor ${m.body.w}×${m.body.h}`);
  }
  expect(bad, "disposição que colapsa o editor").toEqual([]);

  /* em Zen o editor é a janela toda (o resto está escondido) */
  const zen = await frame(page, ["lay-zen"]);
  const view = page.viewportSize()!;
  expect(zen.editor.w).toBe(view.width);
  expect(zen.editor.h).toBe(view.height);
  /* e sem faixa morta: a do painel escondido deixava 230 px vazios no fundo (medido na app real) */
  expect(zen.body.w).toBe(view.width);
  expect(view.height - zen.body.h).toBeLessThanOrEqual(70);

  /* a barra lateral à direita é a imagem no espelho: as mesmas medidas do editor */
  const right = await frame(page, ["lay-side-right"]);
  expect(right.editor).toEqual(base.editor);
  expect(right.body).toEqual(base.body);
  await frame(page, []);
});

/* O alinhamento do painel tira a caixa à `.edit` (`display:contents`): mede-se o corpo do editor e o painel. */
test("o painel alinhado atravessa as colunas certas e o editor não colapsa", async ({ page }) => {
  await boot(page);
  const view = page.viewportSize()!;
  const base = await frame(page, []);
  const bad: string[] = [];
  for (const side of [[], ["lay-side-right"]]) {
    for (const a of ["justify", "left", "right"]) {
      const cs = [...side, "lay-panel-" + a];
      const m = await frame(page, cs);
      const name = cs.join(" ");
      if (m.body.w < 400 || m.body.h < 300) bad.push(`${name}: corpo do editor ${m.body.w}×${m.body.h}`);
      /* o painel fica com a altura de sempre e é mais largo do que no centro */
      if (m.panel.h !== base.panel.h) bad.push(`${name}: painel com ${m.panel.h} px de altura (era ${base.panel.h})`);
      if (m.panel.w <= base.panel.w) bad.push(`${name}: painel com ${m.panel.w} px de largura (no centro ${base.panel.w})`);
      /* em Zen o alinhamento não conta: o editor é a janela toda */
      const z = await frame(page, [...cs, "lay-zen"]);
      if (z.editor.w !== view.width || z.editor.h !== view.height) bad.push(`${name} lay-zen: editor ${z.editor.w}×${z.editor.h}`);
    }
  }
  expect(bad, "alinhamento que estraga a moldura").toEqual([]);
  await frame(page, []);
});

/* 2026-12-22: numa janela pequena os painéis passavam uns por cima dos outros — a coluna do editor (`1fr`, que é
   `minmax(auto,1fr)`) alargava-se ao conteúdo mais largo e o Co-Dev ficava por cima. Em cada tamanho, as quatro
   colunas encostam-se sem se sobreporem, o editor fica com espaço e nada sai da janela. */
for (const [w, h] of [[1024, 700], [1280, 800], [1650, 1040]] as const) {
  test(`a ${w}×${h} nenhum painel passa por cima de outro`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await boot(page);
    const g = await page.evaluate(() => {
      const r = (s: string) => { const b = document.querySelector(s)!.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right) }; };
      const edit = document.querySelector(".edit")!;
      const widest = Math.max(...Array.from(edit.querySelectorAll<HTMLElement>(".tabs,.ebody,.panel")).map((e) => Math.round(e.getBoundingClientRect().right)));
      return { act: r(".activity"), side: r(".side"), edit: r(".edit"), agent: r(".agent"), widest, vw: innerWidth };
    });
    expect(g.side.l).toBeGreaterThanOrEqual(g.act.r);
    expect(g.edit.l).toBeGreaterThanOrEqual(g.side.r);
    expect(g.agent.l).toBeGreaterThanOrEqual(g.edit.r);
    expect(g.widest).toBeLessThanOrEqual(g.agent.l);
    expect(g.agent.r).toBeLessThanOrEqual(g.vw);
    expect(g.edit.r - g.edit.l).toBeGreaterThan(380);
  });
}

test("barra de actividade: numa janela baixa o «…» guarda o que não cabe e a engrenagem fica à vista", async ({ page }) => {
  await boot(page);
  await expect(page.locator("#activity .act-more")).toHaveCount(0);
  /* a conta e a engrenagem ficam juntas ao fundo (o `.spacer` da barra de estado esticava a conta) */
  const [acc, gear] = [await page.locator('.act[data-pane="account"]').boundingBox(), await page.locator('.act[data-pane="settings"]').boundingBox()];
  expect(gear!.y - acc!.y).toBeLessThan(50);

  await page.setViewportSize({ width: 1100, height: 560 });
  await expect(page.locator("#activity .act-more")).toBeVisible();
  await expect(page.locator('.act[data-pane="tutor"]')).toBeHidden();
  await page.locator("#activity .act-more").click();
  await page.locator(".menu-pop .mi", { hasText: "Learning Track" }).click();
  /* a vista aberta volta à barra */
  await expect(page.locator('.act.on[data-pane="tutor"]')).toBeVisible();
  await page.locator('.act[data-pane="settings"]').click();
  const menu = (await page.locator(".menu-pop").boundingBox())!;
  expect(menu.y).toBeGreaterThanOrEqual(0);
  expect(menu.y + menu.height).toBeLessThanOrEqual(560);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator("#activity .act-more")).toHaveCount(0);
});

test("a caixa de comandos nunca tapa os menus da barra de título", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("dx2.locale", JSON.stringify("ptAO")));
  await boot(page);
  /* o desvio dos botões do macOS só existe lá, e lá os menus estão na barra do sistema */
  for (const width of [1401, 1440, 1536, 1600, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const m = await page.evaluate(() => ({
      menus: Math.max(...[...document.querySelectorAll("#menubar .menu-top")].map((e) => e.getBoundingClientRect().right)),
      box: document.querySelector(".cmd-center")!.getBoundingClientRect().left,
    }));
    expect(m.box, `janela de ${width} px`).toBeGreaterThanOrEqual(m.menus);
  }
});
