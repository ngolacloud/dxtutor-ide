/* O #toast começa com opacity:0 e é a classe `.show` que o mostra: um atributo style no index.html ganhava-lhe. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (f: string): string => readFileSync(resolve(__dirname, "..", f), "utf8");

describe("o aviso rápido", () => {
  it("aparece com a classe .show e volta a esconder-se sem ela", () => {
    const tag = read("index.html").match(/<div id="toast"[^>]*><\/div>/)![0];
    const css = document.createElement("style");
    css.textContent = read("src/app/styles/base.css").split("\n").filter((l) => l.trim().startsWith("#toast")).join("\n");
    document.head.append(css);
    document.body.innerHTML = tag;
    const t = document.getElementById("toast")!;
    expect(getComputedStyle(t).opacity).toBe("0");
    t.classList.add("show");
    expect(getComputedStyle(t).opacity).toBe("1");
    t.classList.remove("show");
    expect(getComputedStyle(t).opacity).toBe("0");
    css.remove();
  });
});
