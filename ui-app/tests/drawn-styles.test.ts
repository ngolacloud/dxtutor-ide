import { readFileSync, readdirSync } from "node:fs";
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

  it("o recuo, a parte da linha, as colunas, o matiz e o calor", () => {
    const host = document.createElement("div");
    host.innerHTML = `<i data-sty-pl="28px"></i><b data-sty-flex="3"></b><u data-sty-cols="repeat(2, minmax(150px, 1fr))"></u><s data-sty-h="120" data-sty-heat="0.50"></s>`;
    applyDrawnStyles(host);
    const el = (t: string) => host.querySelector<HTMLElement>(t)!;
    expect(el("i").style.paddingLeft).toBe("28px");
    expect(el("b").style.flexGrow).toBe("3");
    expect(el("u").style.gridTemplateColumns).toBe("repeat(2, minmax(150px, 1fr))");
    expect(el("s").style.getPropertyValue("--h")).toBe("120");
    expect(el("s").style.getPropertyValue("--hd-heat")).toBe("0.50");
  });

  it("um valor que não é um estilo não entra, e sem elemento não falha", () => {
    const host = document.createElement("div");
    host.innerHTML = `<i data-sty-w="1px;color:red"></i>`;
    applyDrawnStyles(host);
    expect(host.querySelector("i")!.getAttribute("style") ?? "").toBe("");
    expect(() => applyDrawnStyles(null)).not.toThrow();
  });
});

/* As que têm golden (B6d em diante) e o auto-teste, que serve uma página dele. A lista só encolhe. */
const STILL = /^(features\/(infra|visualizer|codev|board|ext|codereview)\.ts|features\/(scm|infra|visualizer|codev|board|ext|codereview|debug)\/|platform\/desktop\/selftest\.ts|app\/drawn-styles\.ts)/;

describe("o código que desenha", () => {
  it("não tem atributos style fora das vistas com golden", () => {
    const src = resolve(__dirname, "../src");
    const bad = (readdirSync(src, { recursive: true }) as string[]).map((f) => f.replace(/\\/g, "/"))
      .filter((f) => f.endsWith(".ts") && !STILL.test(f) && /style="/.test(readFileSync(resolve(src, f), "utf8")));
    expect(bad).toEqual([]);
  });

  it("um data-sty-* escrito no markup é um dos que o applyDrawnStyles conhece", () => {
    const src = resolve(__dirname, "../src"), known = readFileSync(resolve(src, "app/drawn-styles.ts"), "utf8");
    const used = new Set((readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts"))
      .flatMap((f) => [...readFileSync(resolve(src, f), "utf8").matchAll(/data-sty-([a-z]+)=/g)].map((m) => `data-sty-${m[1]}`)));
    expect([...used].filter((a) => !known.includes(`"${a}"`))).toEqual([]);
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
