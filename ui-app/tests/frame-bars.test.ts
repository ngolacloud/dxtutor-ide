// @vitest-environment jsdom
/* A barra de actividade e a de estado à maneira do VS Code (2026-12-29): o «…», o menu da engrenagem e os itens do rodapé. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";

const q = (s: string): HTMLElement => document.querySelector<HTMLElement>(s)!;
const labels = (): string[] => [...document.querySelectorAll(".menu-pop .mi > span:first-child")].map((e) => e.textContent!);

describe("a barra de actividade", () => {
  let shell: typeof import("../src/features/shell"), gear: ReturnType<typeof vi.fn<(b: HTMLElement) => void>>;
  beforeEach(async () => {
    await bootApp();
    shell = await import("../src/features/shell");
    const { ACTS } = await import("../src/boot");
    gear = vi.fn();
    ACTS.splice(0, ACTS.length, ...["explorer", "search", "scm", "test", "tasks"].map((p) => ({ ic: p, pane: p, title: p })),
      { ic: "account", pane: "account", title: "Account", spacer: 1 }, { ic: "gear", pane: "settings", title: "Manage", menu: gear });
    /* o jsdom não mede: cada botão à vista vale 44 px */
    const bar = q("#activity");
    Object.defineProperty(bar, "scrollHeight", { configurable: true, get: () => bar.querySelectorAll(".act:not(.over)").length * 44 });
    Object.defineProperty(bar, "clientHeight", { configurable: true, value: 1000 });
  });
  const over = (): string[] => [...document.querySelectorAll<HTMLElement>("#activity .act.over")].map((a) => a.dataset.pane!);

  it("com altura não há «…»; sem ela saem as de baixo, nunca a aberta nem a conta e a engrenagem", () => {
    shell.buildActivity();
    expect(q("#activity .act-more")).toBeNull();
    Object.defineProperty(q("#activity"), "clientHeight", { configurable: true, value: 44 * 6 });
    shell.setPane("tasks");
    expect(over()).toEqual(["scm", "test"]);
    expect(q("#activity .act-more").nextElementSibling).toBe(q('.act[data-pane="account"]'));
    q("#activity .act-more").click();
    expect(labels()).toEqual(["scm", "test"].map((p) => q(`.act[data-pane="${p}"]`).title));
    q(".menu-pop .mi").click();
    expect(q(".act.on").dataset.pane).toBe("scm");
    expect(over()).toEqual(["test", "tasks"]);
  });

  it("a engrenagem abre o menu dela, não um painel", () => {
    shell.buildActivity();
    q('.act[data-pane="settings"]').click();
    expect(gear).toHaveBeenCalledWith(q('.act[data-pane="settings"]'));
  });
});

it("o menu da engrenagem: as actualizações só na app desktop, e o tema actual com o visto", async () => {
  await bootApp();
  const { manageItems } = await import("../src/features/manage-menu");
  const { services } = await import("../src/app/services");
  const { layoutStore } = await import("../src/app/store");
  const names = (): (string | undefined)[] => manageItems().filter((i) => !i.sep).map((i) => i.l);
  services.update = undefined;
  expect(names()).not.toContain("Check for Updates…");
  const check = vi.fn();
  services.update = { check };
  expect(names().at(-1)).toBe("Check for Updates…");
  manageItems().at(-1)!.act!();
  expect(check).toHaveBeenCalled();
  const themes = manageItems().find((i) => i.sub)!.sub!;
  expect(themes.filter((t) => t.on)).toHaveLength(1);
  expect(layoutStore.theme).toBeTruthy();
  services.update = undefined;
});

it("o contador de problemas usa os ícones da casa e a cor da barra", async () => {
  await bootApp();
  const { drawProblemCount } = await import("../src/app/status-problems");
  drawProblemCount(2, 1);
  expect(q("#st-prob").textContent).toBe("21");
  expect(document.querySelectorAll("#st-prob svg.ico")).toHaveLength(2);
  expect(q("#st-prob").style.color).toBe("");
  drawProblemCount(null, null);
  expect(q("#st-prob").textContent).toBe("……");
});
