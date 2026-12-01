// L3 da barra de título: as barras desenham os Codicons do VS Code. O `codicons.ts` é gerado do pacote fixado
// (scripts/vendor-codicons.mjs, `npm run icons:verify` confere-o contra o pacote); aqui prova-se, sem rede, que bate
// certo com o manifesto, que só traz geometria, e que o `svg()` e o compositor o usam.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bootApp } from "./harness";
import { CODICONS } from "../src/app/icons/codicons";

const MANIFEST = JSON.parse(readFileSync(join(__dirname, "../src/app/icons/manifest.json"), "utf8")) as {
  source: { version: string };
  icons: Record<string, string>;
};

describe("os Codicons gerados", () => {
  it("são exactamente os do manifesto, da versão fixada", () => {
    expect(Object.keys(CODICONS)).toEqual(Object.keys(MANIFEST.icons));
    const head = readFileSync(join(__dirname, "../src/app/icons/codicons.ts"), "utf8").split("\n")[0];
    expect(head).toContain(`@vscode/codicons ${MANIFEST.source.version}`);
  });

  it("só trazem geometria: elementos <path> com d/fill-rule/clip-rule", () => {
    for (const [name, c] of Object.entries(CODICONS)) {
      expect(c.box, name).toMatch(/^\d+ \d+ \d+ \d+$/);
      expect(c.body, name).toMatch(/^(<path( (d|fill-rule|clip-rule)="[^"<>&]*")+\/>)+$/);
    }
  });
});

describe("quem os desenha", () => {
  it("o svg() do core: um nome do manifesto é o Codicon; um ícone de ficheiro fica com o desenho próprio", async () => {
    await bootApp();
    const svg = (window as unknown as { svg(n: string, c?: string): string }).svg;
    const host = document.createElement("div");
    host.innerHTML = svg("explorer", "x");
    const s = host.querySelector("svg")!;
    expect(s.getAttribute("class")).toBe("ico ci x");
    expect(s.getAttribute("viewBox")).toBe(CODICONS.explorer.box);
    expect(s.innerHTML.replace(/><\/path>/g, "/>")).toBe(CODICONS.explorer.body);
    host.innerHTML = svg("folder");
    expect(host.querySelector("svg")!.getAttribute("class")).toBe("ico");
    expect(host.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 16 16");
  });

  it("os interruptores da barra lateral e do painel trazem o par aceso/apagado do VS Code", async () => {
    await bootApp();
    const { hydrate } = await import("../src/features/shell");
    hydrate();
    for (const [id, on, off] of [["#tgl-side", "layout-side", "layout-side-off"], ["#tgl-panel", "layout-panel", "layout-panel-off"]]) {
      const b = document.querySelector<HTMLElement>(id)!;
      const [a, z] = [b.querySelector("svg.ic-on")!, b.querySelector("svg.ic-off")!];
      expect(a.getAttribute("viewBox"), id).toBe(CODICONS[on].box);
      expect(z.innerHTML.replace(/><\/path>/g, "/>"), id).toBe(CODICONS[off].body);
    }
    expect(MANIFEST.icons["layout-side-off"]).toBe("layout-sidebar-left-off");
  });

  it("os controlos da janela e da disposição são os chrome-* e layout-* do VS Code", () => {
    for (const [n, c] of [["win-min", "chrome-minimize"], ["win-max", "chrome-maximize"], ["win-restore", "chrome-restore"], ["win-close", "chrome-close"], ["layout-side", "layout-sidebar-left"], ["layout-panel", "layout-panel"], ["dock-right", "layout-sidebar-right"]])
      expect(MANIFEST.icons[n], n).toBe(c);
  });

  it("o compositor do Co-Dev usa os `cc-` e só fica com os seus onde nenhum Codicon tem o mesmo sentido", () => {
    const own = readFileSync(join(__dirname, "../src/features/codev/ui/composer.ts"), "utf8");
    const keys = [...own.matchAll(/^ {2}([a-z]+): '</gm)].map((m) => m[1]);
    const unmapped = keys.filter((k) => !(("cc-" + k) in CODICONS));
    expect(unmapped.sort()).toEqual(["bolt", "hand", "plan", "slash", "spin", "stop"]);
  });
});
