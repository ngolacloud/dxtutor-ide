/* ═══════════ mudar de língua recarrega a interface (ADR-0004, U6c lote 3) ═══════════
   O setLocale grava a língua e recarrega: os textos com chave nascem já na língua nova (aqui, o título do quadro,
   que vem do catálogo do board) e a língua sobrevive ao recarregamento.
   U7p15: o quadro deixou de publicar `openBoard` no window — abre-se pela acção `board:openBoard` (o mesmo
   caminho que os cartões do Co-Dev usam), num botão temporário servido pelo despachante partilhado. */
import { test, expect } from "@playwright/test";

test("setLocale grava a língua, recarrega, e os textos com chave nascem na língua nova", async ({ page }) => {
  const ready = () => page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
  /* uma acção registada, por um botão temporário; o «codev:setLocale» é o dos botões da língua nas Definições (U7p26a) */
  const press = (action: string, on = "") =>
    page.evaluate(([a, o]) => {
      const b = document.createElement("button");
      b.setAttribute("data-action", a);
      b.setAttribute("data-on", o);
      document.body.appendChild(b);
      b.click();
      b.remove();
    }, [action, on]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/index.html");
  await ready();
  const boardTitle = async () => {
    await press("board:openBoard");
    return page.locator(".kb-bar b").first().textContent();
  };
  expect(await boardTitle()).toBe("Board");
  // ADR-0011 C2h: sem o motor, o texto do quadro nasce na língua da interface e o que está na página fica como foi escrito
  const allSprints = () => page.locator('.kb-bar [data-action="view"]').first().textContent();
  const untouched = () =>
    page.evaluate(async () => {
      const el = document.createElement("div");
      el.innerHTML = "<b>Tarefas</b> <b>Tasks</b>";
      document.body.appendChild(el);
      await new Promise((r) => setTimeout(r, 50));
      const text = el.textContent;
      el.remove();
      return text;
    });
  expect(await allSprints()).toBe("All");
  expect(await untouched()).toBe("Tarefas Tasks");
  // ADR-0011 C2e: a paleta procura no texto que se vê, na língua da interface
  const paletteFinds = async (typed: string) => {
    await page.keyboard.press("F1");
    await page.locator("#pal-in").fill(">" + typed);
    const first = await page.locator("#pal-list .pi span").first().textContent();
    await page.keyboard.press("Escape");
    return first;
  };
  expect(await paletteFinds("switch branch")).toBe("Git: Switch branch…");
  expect(await paletteFinds("project tests")).toBe("Run: Project tests");
  // ADR-0011 C2g4g: os papéis nas Definições, no rótulo que o leitor de ecrã lê
  const roles = async () => {
    await press("open-settings", "models");
    return page.locator('.set [data-action="set-route"]').evaluateAll((l) => l.map((x) => x.getAttribute("aria-label")));
  };
  expect(await roles()).toEqual(["Planner", "Coder", "Reviewer", "Judge", "Private / offline"]);

  await Promise.all([page.waitForEvent("load"), press("codev:setLocale", "ptAO")]);
  await ready();
  expect(await roles()).toEqual(["Planeador", "Programador", "Revisor", "Juiz", "Privado / offline"]);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("pt-AO");
  expect(await boardTitle()).toBe("Quadro");
  expect(await allSprints()).toBe("Tudo");
  expect(await untouched()).toBe("Tarefas Tasks");
  // ADR-0011 C2c: o que o `boot()` desenha (a entrada do Co-Dev e o modo) já nasce em português
  await expect(page.locator("#ag-intro .i-s")).toContainText("Pergunta sobre o código");
  await expect(page.locator("#ag-intro .chip b").first()).toHaveText("Explica o ficheiro activo");
  // ADR-0011 C2f: o compositor monta-se quando o módulo avalia, antes do arranque — e já na língua guardada
  await expect(page.locator("#ag-input")).toHaveAttribute("placeholder", "Pede ao Co-Dev…");
  await expect(page.locator("#cc-plus")).toHaveAttribute("title", "Anexar e contexto");
  await page.locator("#cc-slash").click();
  await page.keyboard.type("retomar");
  await expect(page.locator('#cc-pop [data-action="cc-do"]')).toHaveCount(1);
  await expect(page.locator("#cc-pop")).toContainText("Retomar conversa");
  await page.locator("#ag-input").press("Escape");
  await expect(page.locator("#ag-input")).toHaveValue("");
  // ADR-0011 C2g1: Team & harness nasce em português, também o que nunca teve par no motor
  await page.evaluate(() => {
    const b = document.createElement("button");
    b.setAttribute("data-action", "team:openTeam");
    document.body.appendChild(b);
    b.click();
    b.remove();
  });
  await expect(page.locator(".page h1", { hasText: "Equipa de assistentes" })).toBeVisible();
  await expect(page.locator(".page")).toContainText("O harness é o contrato do projecto");
  await expect(page.locator(".page")).toContainText("Escrever código");
  // ADR-0011 C2g4a: os assistentes, com o nome e o papel do catálogo
  await expect(page.locator(".page")).toContainText("Arquitecto");
  await expect(page.locator(".page")).toContainText("Esquema, migrações e índices");
  // ADR-0011 C2g3: o Studio de arquitectura, que só existia em inglês
  await page.keyboard.press("F1");
  await page.locator("#pal-in").fill(">system architecture");
  await page.locator("#pal-in").press("Enter");
  await expect(page.locator(".arch-studio [data-arch-bar]")).toContainText("⤳ Ligar");
  await expect(page.locator(".arch-studio [data-arch-insp]")).toContainText("nenhuma pasta aberta");
  // ADR-0011 C2d: os rótulos da barra de menus vêm do catálogo — em pt-AO o menu Ajuda abre em português
  await page.locator("#menubar .menu-top", { hasText: "Ajuda" }).click();
  await expect(page.locator(".menu-pop"), "o menu Ajuda em pt-AO").toContainText("Atalhos de teclado");
  await page.keyboard.press("Escape");
  // ADR-0011 C2e
  expect(await paletteFinds("mudar de ramo")).toBe("Git: Mudar de ramo…");
  await page.locator("#menubar .menu-top", { hasText: /^Co-Dev$/ }).click();
  await expect(page.locator(".menu-pop")).toContainText("Modo Assistido");
  // ADR-0011 C2g2: o separador «Co-Dev run» em português (no browser só diz que precisa da app desktop)
  await page.locator(".menu-pop").getByText("Execução, checkpoints e permissões").click();
  await expect(page.locator(".hx-run")).toContainText("O plano, as tarefas, os checkpoints");
  await page.locator("#menubar .menu-top", { hasText: /^Co-Dev$/ }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+,");
  // as Definições abrem numa categoria de cada vez; a tabela da autonomia está recolhida no Co-Dev
  await page.locator(".set-nav button", { hasText: "Modelos" }).click();
  await expect(page.locator(".page h1", { hasText: "Modelos" })).toBeVisible();
  await page.locator('.set-nav button[data-on="codev"]').click();
  await page.locator(".set-more summary", { hasText: "O que cada modo decide sozinho" }).click();
  await expect(page.locator(".page table.tbl td", { hasText: "Push e acções destrutivas" })).toBeVisible();
  await expect(page.locator(".page table.tbl td", { hasText: "Co-Dev se confiança ≥ 80%; senão pergunta" })).toBeVisible();

  await Promise.all([page.waitForEvent("load"), press("codev:setLocale", "en")]);
  await ready();
  expect(await boardTitle()).toBe("Board");
  await expect(page.locator("#ag-intro .i-s")).toContainText("Ask about the code");
  await expect(page.locator("#cc-plus")).toHaveAttribute("title", "Attach and context");
  expect(errors).toEqual([]);
});
