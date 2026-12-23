/* A paleta de comandos nos e2e: o `CMD` saiu do window (ADR-0011, U7p26a), por isso um comando corre-se pela linha dele na
   lista, que a app desenha a cada letra escrita no `#pal-in`. A paleta não chega a abrir nem a tirar o foco: o que se vê
   depois é só o que o comando fez. */
import type { Page } from "@playwright/test";

/** Corre o comando `label` (o nome no código; o texto da linha pode estar traduzido). */
export async function runCommand(page: Page, label: string): Promise<void> {
  await page.evaluate((name) => {
    const input = document.querySelector<HTMLInputElement>("#pal-in")!;
    input.value = ">" + name;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const rows = [...document.querySelectorAll<HTMLElement>("#pal-list .pi")];
    const row = rows.find((r) => r.querySelector("span")?.textContent === name) ?? rows[0];
    input.value = "";
    if (!row) throw new Error("no command in the palette: " + name);
    row.click();
  }, label);
}

export interface Advertised {
  label: string;
  key: string;
  from: "palette" | "menu";
  index: number[];
}

/** Todas as teclas que a paleta e os menus da barra anunciam, pela ordem em que aparecem. */
export const advertised = (page: Page): Promise<Advertised[]> =>
  page.evaluate(() => {
    const out: { label: string; key: string; from: "palette" | "menu"; index: number[] }[] = [];
    const add = (row: HTMLElement, from: "palette" | "menu", index: number[], menu = "") => {
      const key = row.querySelector(".key")?.textContent ?? "";
      if (key) out.push({ label: menu + (row.querySelector("span")?.textContent ?? ""), key, from, index });
    };
    const input = document.querySelector<HTMLInputElement>("#pal-in")!;
    input.value = ">";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelectorAll<HTMLElement>("#pal-list .pi").forEach((r, i) => add(r, "palette", [i]));
    input.value = "";
    document.querySelectorAll<HTMLElement>("#menubar .menu-top").forEach((top, i) => {
      top.click();
      document.querySelectorAll<HTMLElement>(".menu-pop .mi").forEach((r, j) => add(r, "menu", [i, j], `${top.textContent} › `));
      top.click();
    });
    return out;
  });

/** Corre o comando de uma tecla anunciada, pela linha da paleta ou do menu, sem mexer no foco. Na paleta procura-se pelo
 *  nome e pela tecla, não pela posição: os comandos recentes sobem ao topo da lista. */
export const runAdvertised = (page: Page, a: Advertised): Promise<void> =>
  page.evaluate((x) => {
    if (x.from === "menu") {
      document.querySelectorAll<HTMLElement>("#menubar .menu-top")[x.index[0]].click();
      document.querySelectorAll<HTMLElement>(".menu-pop .mi")[x.index[1]].click();
      return;
    }
    const input = document.querySelector<HTMLInputElement>("#pal-in")!;
    input.value = ">";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const row = [...document.querySelectorAll<HTMLElement>("#pal-list .pi")].find((r) => r.querySelector("span")?.textContent === x.label && r.querySelector(".key")?.textContent === x.key);
    input.value = "";
    if (!row) throw new Error(`no ${x.key} (${x.label}) in the palette`);
    row.click();
  }, a);
