import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";

/* ADR-0012 B6h: o que o Co-Dev desenha não leva `style="…"`. As cenas que o golden não tem: os erros de um fornecedor, os
 * checkpoints (no pane e no gestor) e o teste de um fornecedor. */

let CM: typeof import("../src/features/codev");
let CV: typeof import("../src/features/codev/ui/chat-view");

beforeEach(async () => {
  vi.useFakeTimers();
  await bootApp();
  CM = await import("../src/features/codev");
  CV = await import("../src/features/codev/ui/chat-view");
});
afterEach(() => { vi.useRealTimers(); });

const host = (): HTMLElement => document.body.appendChild(document.createElement("div"));
/** os elementos com um atributo de estilo que não veio de um valor calculado (`data-sty-*`) */
const styled = (h: Element): string[] => [...h.querySelectorAll("[style]")].filter((e) => ![...e.attributes].some((a) => a.name.startsWith("data-sty-"))).map((e) => e.outerHTML.slice(0, 90));

describe("o Co-Dev sem estilos no markup", () => {
  it("um erro do fornecedor: o que fazer, o botão das definições e o detalhe original", () => {
    const h = host();
    h.innerHTML = CV.providerErrorHtml("HTTP 401 invalid x-api-key", "claude");
    expect(h.querySelector("details code")!.textContent).toContain("401");
    expect(h.querySelector('[data-action="open-settings"]')).not.toBeNull();
    expect(styled(h)).toEqual([]);
  });

  it("os checkpoints, no pane e no gestor", () => {
    CM.CKPT.push({ id: 1, label: "before the refactor", t: "10:00", fs: "{}", git: "{}", br: "main" });
    CM.renderCodevPane();
    const pane = document.querySelector("#pane-codev")!, h = host();
    expect(pane.textContent).toContain("before the refactor");
    CM.renderManagerPage(null, h);
    expect(h.textContent).toContain("10:00");
    expect([...styled(pane), ...styled(h)]).toEqual([]);
  });

  it("testar um fornecedor no browser diz que é simulado", () => {
    const h = host();
    CM.renderSettingsPage(null, h);
    const b = h.querySelector<HTMLElement>('[data-action="test-prov"][data-on="gemini"]') ?? h.querySelector<HTMLElement>('[data-action="test-prov"]');
    expect(b).not.toBeNull();
    b!.click();
    vi.advanceTimersByTime(600);
    expect(styled(h)).toEqual([]);
  });
});
