/* ═══════════ Cada atalho anunciado faz o que o seu comando faz ═══════════
   A app inteira no browser: para cada tecla que a paleta (`CMD`) ou um menu (`MENUS`) anunciam, corre o comando à mão
   numa página acabada de abrir, regista o estado visível (painéis, separadores, paleta, foco, avisos…), abre outra vez,
   carrega na tecla e compara. Um atalho que não faz nada, ou faz outra coisa, aparece na lista de falhas com o que
   mudou. As teclas que só o desktop tem (Ctrl+O, o zoom) e as do próprio editor (desfazer, refazer, seleccionar tudo)
   são provadas à parte. */
import { test, expect, type Page } from "@playwright/test";

async function boot(page: Page): Promise<void> {
  // cada corrida parte do mesmo estado: o que um comando gravou (p.ex. os breakpoints, `bps6`) não passa à tecla
  await page.goto("/index.html");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/index.html");
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
  await page.waitForTimeout(300);
}

/** Um ficheiro aberto no editor (o browser não abre pastas: posto no espaço de trabalho, como o harness faz) e a
 *  Pesquisa na barra lateral, para os atalhos que precisam de um ficheiro ou que abrem o Explorer se verem. */
async function withFile(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { FS: Record<string, { content: string; orig: string | null }>; openPath: (p: string) => void };
    w.FS["/demo/src/main.rs"] = { content: "fn main() {\n    let x = 1;\n    println!(\"{x}\");\n}\n", orig: null };
    w.openPath("/demo/src/main.rs");
  });
  /* U7p17: o `goPane` saiu do window — a Pesquisa abre-se pelo item da barra de actividade, como a pessoa faz */
  await page.locator('#activity .act[data-pane="search"]').first().click();
  await page.locator("#ed-ta").click();
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("ArrowDown");
}

/** O que se vê: o que um atalho pode mudar. */
async function seen(page: Page): Promise<Record<string, unknown>> {
  await page.waitForTimeout(250);
  return page.evaluate(() => {
    const css = getComputedStyle(document.body); // a moldura põe as larguras no body (shell.setVar)
    const v = (n: string) => css.getPropertyValue(n).trim();
    const shown = (sel: string) => Array.from(document.querySelectorAll(sel)).filter((e) => (e as HTMLElement).offsetParent !== null || getComputedStyle(e).display !== "none").map((e) => e.id || e.className);
    const a = document.activeElement as HTMLElement | null;
    const pal = document.querySelector("#pal");
    const w = window as unknown as { cur?: string; TABS?: { id: string }[] };
    return {
      panes: shown(".pane.show"),
      side: v("--side-w"),
      panel: v("--panel-h"),
      agent: v("--agent-w"),
      bottom: shown(".pcontent.show"),
      palette: !!pal?.classList.contains("show"),
      paletteText: (document.querySelector("#pal input") as HTMLInputElement | null)?.value ?? null,
      tab: w.cur ?? null,
      focus: a ? a.id || a.tagName : null,
      chord: document.querySelector("#st-chord")?.textContent ?? "",
      toast: Array.from(document.querySelectorAll(".toast, #toast")).map((e) => e.textContent).join("|"),
      // o painel do Explain/Code review ao lado do código e as marcas da margem (breakpoints)
      docPanel: !!document.querySelector("#cr-side") && (document.querySelector("#cr-side") as HTMLElement).offsetWidth > 0,
      gutter: document.querySelector("#ed-gut")?.innerHTML ?? "",
      overlays: Array.from(document.querySelectorAll("body > [id]")).filter((e) => e.classList.contains("show") || e.classList.contains("open")).map((e) => e.id).sort(),
      // a disposição escolhida (features/layout): as classes `lay-*` que a moldura leva
      layout: Array.from(document.body.classList).filter((c) => c.startsWith("lay-")).sort(),
    };
  });
}

/** «Ctrl+Shift+P» → «Control+Shift+P»; «Ctrl+K E» → duas teclas. */
function presses(label: string): string[] {
  const named: Record<string, string> = { "`": "Backquote", ",": "Comma", "=": "Equal", "-": "Minus" };
  return label.split(" ").map((part) =>
    part
      .split("+")
      .map((k) => (k === "Ctrl" ? "Control" : named[k] ?? k))
      .join("+"),
  );
}

/** Teclas do editor (provadas à parte) e do desktop (não existem no browser): o zoom e o ecrã inteiro
 *  são da janela da app — o F11 no browser é do próprio browser e o headless não o prova. */
const ELSEWHERE = new Set(["Ctrl+Z", "Ctrl+Y", "Ctrl+A", "Ctrl+O", "Ctrl+=", "Ctrl+-", "Ctrl+0", "F11"]);

interface Advertised {
  label: string;
  key: string;
  from: "palette" | "menu";
  index: number[];
}

test("cada atalho anunciado faz o mesmo que o seu comando", async ({ page }) => {
  test.setTimeout(600_000);
  await boot(page);
  const all: Advertised[] = await page.evaluate(() => {
    const w = window as unknown as { CMD: [string, string, () => void][]; MENUS: { t: string; items?: { l?: string; k?: string }[] }[] };
    const out: { label: string; key: string; from: "palette" | "menu"; index: number[] }[] = [];
    w.CMD.forEach((c, i) => c[1] && out.push({ label: c[0], key: c[1], from: "palette", index: [i] }));
    w.MENUS.forEach((m, i) => (m.items || []).forEach((it, j) => it.k && out.push({ label: `${m.t} › ${it.l}`, key: it.k, from: "menu", index: [i, j] })));
    return out;
  });
  // uma tecla anunciada em dois sítios tem de fazer a mesma coisa nos dois: prova-se uma vez, pela paleta
  const keys = new Map<string, Advertised>();
  for (const a of all) if (!ELSEWHERE.has(a.key) && !keys.has(a.key)) keys.set(a.key, a);
  expect(keys.size).toBeGreaterThan(20);
  const failures: string[] = [];
  const quiet: string[] = [];
  const compare = async (a: Advertised, prep: boolean): Promise<boolean> => {
    await boot(page);
    if (prep) await withFile(page);
    const idle = await seen(page);
    await page.evaluate((x) => {
      const w = window as unknown as { CMD: [string, string, () => void][]; MENUS: { items?: { act?: () => void }[] }[] };
      if (x.from === "palette") w.CMD[x.index[0]][2]();
      else w.MENUS[x.index[0]].items![x.index[1]].act!();
    }, a);
    const expected = await seen(page);
    await boot(page);
    if (prep) await withFile(page);
    for (const p of presses(a.key)) await page.keyboard.press(p);
    const got = await seen(page);
    const diff = Object.keys(expected).filter((k) => JSON.stringify(expected[k]) !== JSON.stringify(got[k]) && k !== "chord");
    if (diff.length) failures.push(`${a.key} (${a.label}${prep ? ", com um ficheiro aberto" : ""}): ${diff.map((k) => `${k} ${JSON.stringify(got[k])} ≠ ${JSON.stringify(expected[k])}`).join("; ")}`);
    return JSON.stringify(got) !== JSON.stringify(idle);
  };
  for (const a of keys.values()) {
    // sem efeito numa página vazia: outra vez com um ficheiro aberto e outra vista, onde tem de mudar alguma coisa
    if (!(await compare(a, false)) && !(await compare(a, true))) quiet.push(`${a.key} (${a.label})`);
  }
  console.log(`${keys.size} teclas provadas`);
  expect(failures, failures.join("\n")).toEqual([]);
  // cada tecla muda alguma coisa visível (com ou sem um ficheiro aberto)
  expect(quiet, `sem efeito: ${quiet.join(", ")}`).toEqual([]);
});

test("as teclas do editor: desfazer, refazer e seleccionar tudo", async ({ page }) => {
  await boot(page);
  // o browser não abre pastas: um ficheiro posto no espaço de trabalho, como o harness faz
  await page.evaluate(() => {
    const w = window as unknown as { FS: Record<string, { content: string; orig: string | null }>; openPath: (p: string) => void };
    w.FS["/demo/src/main.rs"] = { content: "fn main() {}\n", orig: "fn main() {}\n" };
    w.openPath("/demo/src/main.rs");
  });
  const ta = page.locator("#ed-ta");
  await ta.click();
  await page.keyboard.press("Control+End");
  const before = await ta.inputValue();
  await page.keyboard.type("xyz");
  expect(await ta.inputValue()).toBe(before + "xyz");
  // desfazer é o do browser (quantas letras cada passo desfaz é dele): volta ao texto de antes
  for (let i = 0; i < 3 && (await ta.inputValue()) !== before; i++) await page.keyboard.press("Control+z");
  expect(await ta.inputValue()).toBe(before);
  await page.keyboard.press("Control+y");
  expect((await ta.inputValue()).length).toBeGreaterThan(before.length);
  for (let i = 0; i < 3 && (await ta.inputValue()) !== before; i++) await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+Shift+Z");
  expect((await ta.inputValue()).length).toBeGreaterThan(before.length);
  await page.keyboard.press("Control+a");
  expect(await ta.evaluate((t: HTMLTextAreaElement) => t.selectionEnd - t.selectionStart)).toBe((await ta.inputValue()).length);
});
