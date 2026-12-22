import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { applyDrawnStyles } from "../src/app/drawn-styles";
import { bootApp } from "./harness";

/* ADR-0012 B6b: o markup não leva `style="…"` (o CSP deixa de precisar de `style-src 'unsafe-inline'`); o que é
 * calculado viaja em `data-sty-*` e põe-se no elemento depois de desenhar. */

describe("applyDrawnStyles", () => {
  it("põe cada valor no elemento e não toca nos outros", () => {
    const host = document.createElement("div");
    host.innerHTML = `<i data-sty-bg="#ff0000"></i><b data-sty-fg="#00ff00"></b><u data-sty-w="40%"></u><s data-sty-c="#0000ff"></s><em></em>`;
    applyDrawnStyles(host);
    const el = (t: string) => host.querySelector<HTMLElement>(t)!;
    expect(el("i").style.background).toBe("rgb(255, 0, 0)");
    expect(el("b").style.color).toBe("rgb(0, 255, 0)");
    expect(el("u").style.width).toBe("40%");
    expect(el("s").style.getPropertyValue("--c")).toBe("#0000ff");
    expect(el("em").hasAttribute("style")).toBe(false);
  });

  it("um valor que não é um estilo não entra, e sem elemento não falha", () => {
    const host = document.createElement("div");
    host.innerHTML = `<i data-sty-w="1px;color:red"></i>`;
    applyDrawnStyles(host);
    expect(host.querySelector("i")!.getAttribute("style") ?? "").toBe("");
    expect(() => applyDrawnStyles(null)).not.toThrow();
  });
});

describe("as vistas da B6b", () => {
  it("não têm atributos style no código que desenha", () => {
    for (const f of ["features/team.ts", "features/studio.ts", "features/changelog.ts", "pair.ts"])
      expect(readFileSync(resolve(__dirname, "../src", f), "utf8"), f).not.toMatch(/style="/);
  });
});

describe("a página Team e o Studio depois de desenhar", () => {
  let w: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  beforeEach(async () => { localStorage.clear(); w = await bootApp(); });

  it("cada assistente tem a sua cor e as barras a sua largura", () => {
    const host = document.createElement("div"); document.body.appendChild(host);
    w.VIEW.team({}, host);
    const avatars = [...host.querySelectorAll<HTMLElement>(".av")];
    expect(avatars.length).toBeGreaterThan(3);
    expect(avatars.every((a) => a.style.background !== "")).toBe(true);
    expect([...host.querySelectorAll<HTMLElement>(".hx-bar i")].every((b) => b.style.width.endsWith("%"))).toBe(true);
  });

  it("os separadores do catálogo têm a cor de cada nuvem", () => {
    const host = document.createElement("div"); document.body.appendChild(host);
    w.VIEW.studio({}, host);
    const tabs = [...host.querySelectorAll<HTMLElement>(".st-tabs button")];
    expect(tabs.length).toBe(5);
    expect(tabs.every((b) => b.style.getPropertyValue("--c").startsWith("#"))).toBe(true);
  });
});
