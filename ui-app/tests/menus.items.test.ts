// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MENU_ITEM_KEYS, menuItemLabel } from "../src/features/menu-items.messages";
import { bootApp, store } from "./harness";
import { layoutStore } from "../src/app/store/layout"; // o do `menuItemLabel` importado aqui; o do `store()` é o da cadeia do bootApp

/* O que se lê nos menus, na língua da interface; os rótulos por que o código procura os itens não mudam. */
type Item = { l?: string; sub?: Item[] };
let w: Window & Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const lang = (l: string) => { layoutStore.locale = l; store().layoutStore.locale = l; };

beforeEach(async () => {
  w = (await bootApp()) as typeof w;
  (await import("../src/app/commands")).buildMenus(); // o que o arranque monta (o boot não corre no harness)
});
afterEach(() => { document.querySelectorAll(".menu-pop").forEach((p) => p.remove()); lang("en"); });

describe("itens dos menus", () => {
  it("o menu Executar lê-se em português e o rótulo do código fica", async () => {
    const { renderPop } = await import("../src/features/menus");
    const run = store().MENUS.find((m: { t: string }) => m.t === "Run");
    run.items.unshift({ l: "Start Debugging", k: "F5" }); // o boot6 põe-no (não corre no harness)
    lang("ptAO");
    const text = [...renderPop(run.items, 0, 0).querySelectorAll(".mi > span:first-child")].map((e) => e.textContent);
    expect(text, text.join("|")).toContain("Iniciar depuração");
    expect(text, text.join("|")).toContain("Correr os testes");
    expect(menuItemLabel("▶ RUN — correr a stack toda")).toBe("Correr a stack toda");
    expect(run.items.map((i: Item) => i.l)).toContain("Start Debugging");
  });

  it("em inglês os itens não levam símbolos", () => {
    lang("en");
    expect(menuItemLabel("▶ RUN the whole stack")).toBe("Run the Whole Stack");
    expect(menuItemLabel("⎈ Deploy to Kubernetes")).toBe("Deploy to Kubernetes");
  });

  it("um rótulo desconhecido fica como está, mesmo com o nome de um membro de Object", () => {
    for (const l of ["src/main.rs", "constructor", "toString"]) expect(menuItemLabel(l)).toBe(l);
  });

  it("cada rótulo do catálogo ainda existe no código", () => {
    const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : []; });
    const src = files("ui-app/src").filter((f) => !f.endsWith("menu-items.messages.ts")).map((f) => readFileSync(f, "utf8")).join("\n");
    // um rótulo também pode vir do catálogo da moldura (`l:tlb('…')`)
    const labels = readFileSync("ui-app/src/app/labels-messages.ts", "utf8");
    for (const l of Object.keys(MENU_ITEM_KEYS)) expect(labels.includes(`: "${l}",`) || src.includes(`l:'${l}'`) || src.includes(`l: "${l}"`) || src.includes(`l: '${l}'`), l).toBe(true);
  });
});
