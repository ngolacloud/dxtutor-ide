import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bootApp, gitState, store } from "./harness";
import { applySampleWorkspace } from "./fixtures/sample-workspace";
import { applySampleHistory } from "./fixtures/sample-history";

/* Cada comando da paleta faz alguma coisa que se vê, ou diz porque não faz (2026-12-31). Arranca a app inteira do browser
   (a cadeia do main.ts, com o arranque) e corre todos os comandos registados, um a um: nenhum rebenta, e nenhum deixa tudo
   como estava. O que se compara é o documento, o foco, os stores que uma escolha muda e o que fica gravado. */
const MAIN = readFileSync(resolve(__dirname, "../src/main.ts"), "utf-8");
const AFTER = [...MAIN.matchAll(/^import "\.\/([^"]+)";$/gm)].map((m) => m[1]);

/** Só têm efeito fora da página: escolher um ficheiro abre a janela do sistema; a língua recarrega a página. */
const OUTSIDE = new Set(["Extensions: Install from VSIX…", "Preferences: Language — English", "Preferences: Language — Português (Angola)", "Help: Online documentation"]);

const errors: string[] = [];
const onError = (e: unknown): void => { errors.push(String((e as { reason?: unknown }).reason ?? (e as Error).message ?? e)); };

beforeAll(async () => {
  process.on("unhandledRejection", onError);
  await bootApp();
  for (const m of AFTER.slice(AFTER.indexOf("app/boot-steps") + 1)) await import(/* @vite-ignore */ `../src/${m}.ts`);
  /* o arranque esvazia o workspace: o projecto-exemplo e o seu histórico voltam, como no harness */
  applySampleWorkspace(store().workspaceStore);
  (await import("../src/features/scm")).gitInit();
  applySampleHistory(window as never, store().workspaceStore.files, gitState());
}, 60_000);
afterAll(() => { process.off("unhandledRejection", onError); });

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const seen = (): string => {
  const s = store(), a = document.activeElement as HTMLElement | null;
  const values = [...document.querySelectorAll<HTMLInputElement>("input,textarea")].map((e) => e.value).join("|");
  return [document.documentElement.outerHTML.replace(/\d+:\d\d(:\d\d)?/g, ""), a?.id || a?.tagName, values, s.agentStore.mode, s.layoutStore.theme, JSON.stringify(localStorage)].join("\n");
};

describe("a paleta inteira", () => {
  it("cada comando corre sem erro e muda alguma coisa à vista", async () => {
    const { closePal } = await import("../src/features/palette");
    const { goPane } = await import("../src/features/shell");
    const { openPath } = await import("../src/features/tabs");
    const { workspaceStore } = store();
    const file = Object.keys(workspaceStore.files).find((p) => p.endsWith(".rs"))!;
    const picker = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => undefined);
    const opened = vi.spyOn(window, "open").mockImplementation(() => null);
    /* parte sempre do mesmo sítio: um ficheiro aberto, sem paleta, sem diálogos e sem avisos */
    const reset = async (pane: string): Promise<void> => {
      closePal(); document.querySelectorAll("#ask-no,#appr-no").forEach((b) => (b as HTMLElement).click());
      ["dlg", "viz", "onb"].forEach((id) => document.getElementById(id)?.classList.remove("show"));
      goPane(pane); openPath(file);
      const t = document.getElementById("toast")!; t.textContent = ""; t.classList.remove("show");
      (document.activeElement as HTMLElement | null)?.blur?.();
      /* o que o comando anterior ainda estava a desenhar não conta para este */
      for (let last = "", now = seen(), i = 0; i < 20 && last !== now; i++) { last = now; await tick(4); now = seen(); }
    };
    const { setTheme } = await import("../src/features/theme");
    const run1 = (label: string): void => { store().CMD.find((c) => c[0] === label)![2](); };
    /** O que já está escolhido não muda: estes partem de outra escolha. */
    const from = (name: string): void => {
      if (name.startsWith("Preferences: Theme")) setTheme(name.endsWith("Light paper") ? "Slate índigo" : "Papel claro");
      if (name.startsWith("View: Set Panel Alignment")) run1(name.endsWith("Left") ? "View: Set Panel Alignment to Right" : "View: Set Panel Alignment to Left");
    };
    const nothing = "Test: Does nothing";
    store().CMD.push([nothing, "", () => undefined]);
    const quiet: string[] = [], broken: string[] = [], names = new Set<string>();
    for (const [name, , run] of [...store().CMD]) {
      if (names.has(name) || OUTSIDE.has(name)) continue;
      names.add(name);
      let changed = false;
      for (const pane of ["explorer", "search"]) { /* duas partidas: «View: Search» não muda nada a quem já lá está */
        from(name);
        await reset(pane);
        const before = seen(), n = errors.length;
        try { await Promise.race([Promise.resolve((run as () => unknown)()), tick(150)]); } catch (e) { broken.push(`${name}: ${String(e)}`); break; }
        for (let i = 0; i < 6 && !changed; i++) { await tick(i * 8); changed = seen() !== before; }
        if (errors.length > n) broken.push(`${name}: ${errors.slice(n).join("; ")}`);
        if (changed) break;
      }
      if (!changed) quiet.push(name);
    }
    picker.mockRestore(); opened.mockRestore();
    if (process.env.LIST_COMMANDS) console.log([...names].join("\n"));
    expect(names.size).toBeGreaterThan(90);
    expect(broken, "comandos que rebentam").toEqual([]);
    expect(quiet, "comandos que não fazem nem dizem nada").toEqual([nothing]); // o comando de prova: a comparação apanha quem não faz nada
  }, 120_000);
});
