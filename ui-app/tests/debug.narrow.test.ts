// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stackBlock } from "../src/features/debug/ui/dbgx-view";
import { DBGX_MESSAGES } from "../src/features/debug/ui/dbgx-messages";
import { translator } from "../src/app/i18n";
import { bootApp } from "./harness";

/* O depurador em painéis estreitos e em português: singulares certos, o assistente que se mede pelo painel e o
   separador escolhido sempre à vista. */
const t = translator(DBGX_MESSAGES);
afterEach(() => { (window as unknown as { LOCALE: string }).LOCALE = "en"; });

describe("depurador", () => {
  it("um só frame de biblioteca diz-se no singular, nas duas línguas", () => {
    const frame = (file: string, func: string) => ({ level: 0, file, func, line: 1 });
    const libs = (n: number) => stackBlock(t, { stack: [frame("/w/src/main.rs", "main"), ...Array.from({ length: n }, (_, i) => frame("/rustc/x/library/std/rt.rs", `l${i}`))], frame: 0 } as never, "/w", true, new Set());
    expect(libs(1)).toContain("1 library frame<");
    expect(libs(2)).toContain("2 library frames<");
    (window as unknown as { LOCALE: string }).LOCALE = "ptAO";
    expect(libs(1)).toContain("1 frame de uma biblioteca");
  });

  it("o assistente reparte-se pela largura do painel, não da janela", () => {
    const css = readFileSync("ui-app/src/features/debug/styles.css", "utf8");
    expect(css).toMatch(/#pc-dbg\{container:pcdbg\/inline-size\}/);
    expect(css).not.toMatch(/@media \(max-width:900px\)\{\.dbg\{/);
  });

  it("escolher um separador do painel inferior trá-lo para a vista", async () => {
    await bootApp();
    const { setPanelTab } = await import("../src/features/shell");
    const tab = document.querySelector<HTMLElement>('.ptab[data-pt="problems"]')!;
    const seen = vi.fn();
    tab.scrollIntoView = seen;
    setPanelTab("problems");
    expect(seen).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
  });
});
