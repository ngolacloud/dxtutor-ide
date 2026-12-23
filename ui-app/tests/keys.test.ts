import { afterEach, describe, expect, it, vi } from "vitest";
import { isLetter, keyLabels, macKeys } from "../src/app/keys";
import { bootApp } from "./harness";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
afterEach(() => vi.restoreAllMocks());

describe("as teclas no macOS", () => {
  it("escrevem-se com os símbolos e na ordem dos menus do sistema", () => {
    for (const [from, to] of [
      ["Ctrl+P", "⌘P"], ["Search (Ctrl+Shift+F)", "Search (⇧⌘F)"], ["Shift+Alt+F", "⌥⇧F"], ["Ctrl+Alt+B", "⌥⌘B"], ["Ctrl+K V", "⌘K V"],
      ["Shift+F5", "⇧F5"], ["Ctrl+,", "⌘,"], ["Modo (Shift+Tab muda)", "Modo (⇧Tab muda)"], ["Ctrl+Enter", "⌘Enter"], ["Ctrl+click a name", "⌘-click a name"],
    ]) expect(macKeys(from)).toBe(to);
  });

  it("ficam com Control as que o macOS guarda para si e os sinais do terminal", () => {
    expect(macKeys("Ctrl+`")).toBe("⌃`");
    expect(macKeys("Split Terminal (Ctrl+Shift+5)")).toBe("Split Terminal (⌃⇧5)");
    expect(macKeys("A command is still running — Ctrl+C stops it")).toContain("⌃C");
    expect(macKeys("select the text and press Ctrl+C to copy")).toContain("⌘C");
    expect(macKeys("Ctrl+C")).toBe("⌘C");
  });

  it("não mexem no resto do texto, nem nos outros sistemas", () => {
    for (const s of ["C++ and Rust", "a + b", "2+2", "Altitude+1"]) expect(macKeys(s)).toBe(s);
    expect(keyLabels("Ctrl+P")).toBe("Ctrl+P");
  });

  it("o motor de textos aplica-as ao que se desenha e aos títulos, uma só vez", async () => {
    await bootApp();
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(MAC);
    const d = document.createElement("div");
    d.innerHTML = '<button title="Search (Ctrl+Shift+F)"><kbd>Ctrl+P</kbd></button><pre>Ctrl+P</pre>';
    const { trNode } = (await import("../src/app/services")).services.i18n!;
    trNode(d); trNode(d);
    expect([d.querySelector("button")!.title, d.querySelector("kbd")!.textContent, d.querySelector("pre")!.textContent]).toEqual(["Search (⇧⌘F)", "⌘P", "Ctrl+P"]);
  });

  it("a letra lê-se pela posição quando o Option a trocou, e só então", () => {
    expect(isLetter({ key: "Ï", code: "KeyF", altKey: true }, "f")).toBe(true);
    expect(isLetter({ key: "F", code: "KeyF", altKey: true }, "f")).toBe(true);
    expect(isLetter({ key: "u", code: "KeyF", altKey: true }, "f")).toBe(false);
    expect(isLetter({ key: "Ï", code: "KeyF", altKey: false }, "f")).toBe(false);
  });
});
