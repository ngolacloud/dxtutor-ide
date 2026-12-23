// @vitest-environment jsdom
/* O painel Tarefas, a página de uma issue e as barras do editor e do Studio na língua da interface (2026-12-23). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";
import { makeIssue } from "../src/features/board/domain/issue";
import { EDITOR_BAR_MESSAGES } from "../src/features/tabs-bar.messages";
import { STUDIO_BAR_MESSAGES } from "../src/features/studio-bar.messages";
import { TASKS_VIEW_MESSAGES } from "../src/features/tasks-view.messages";

type W = Window & { LOCALE: string; RP: Record<string, () => void>; VIEW: Record<string, (t: unknown, h: HTMLElement) => void> };
let w: W;
let services: (typeof import("../src/app/services"))["services"];
let registry: typeof import("../src/app/store/registry");
beforeEach(async () => {
  w = (await bootApp()) as unknown as W;
  ({ services } = await import("../src/app/services"));
  registry = await import("../src/app/store/registry");
  w.LOCALE = "ptAO";
  if (!document.getElementById("pane-tasks")) document.body.insertAdjacentHTML("beforeend", '<div id="pane-tasks"></div>');
});
const pane = (): string => { registry.RP.tasks(); return document.getElementById("pane-tasks")!.textContent!; };

it("uma issue criada aparece logo no painel Tarefas que está à vista", () => {
  const W = w as unknown as { DXR: unknown; PANE: string };
  W.DXR = { root: "/proj" };
  registry.RP.tasks();
  W.PANE = "tasks";
  const open = vi.spyOn(services.palette!, "open").mockImplementation((_pre, cfg) => cfg!.text!("Aplicar dois cupões"));
  services.board!.newIssue();
  open.mockRestore();
  expect(document.getElementById("pane-tasks")!.textContent).toContain("Aplicar dois cupões");
});

describe("em português", () => {
  it("sem tarefas, diz o que fazer; com tarefas, os filtros e as contagens", () => {
    services.board!.BL.issues.length = 0;
    expect(pane()).toContain("Ainda não há tarefas.");
    expect(pane()).toContain("Nova issue…");
    services.board!.BL.issues.push(makeIssue(1, { title: "Carrinho" }));
    expect(pane()).toContain("Atribuídas a ti");
    expect(pane()).toMatch(/0 de \d+ pontos/);
  });

  it("uma issue que já não existe di-lo em português", () => {
    const host = document.createElement("div");
    registry.VIEW.issue({ id: "issue:X", issue: "X", title: "X", kind: "issue" } as never, host);
    expect(host.textContent).toBe("Esta issue já não existe.");
  });

  it("a barra do Studio", () => {
    const host = document.body.appendChild(document.createElement("div"));
    registry.VIEW.studio({} as never, host);
    for (const s of ["Limpar o desenho", "Comparar com…", "▶ Executar"]) expect(host.textContent).toContain(s);
  });
});

it("cada acção da barra do editor tem nome nas duas línguas", () => {
  for (const a of services.tabs!.EACT) expect(Object.keys(EDITOR_BAR_MESSAGES.ptAO)).toContain(a[3]);
});

it("os catálogos têm as mesmas chaves e os mesmos parâmetros", () => {
  const params = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort();
  for (const m of [TASKS_VIEW_MESSAGES, EDITOR_BAR_MESSAGES, STUDIO_BAR_MESSAGES] as { en: Record<string, string>; ptAO: Record<string, string> }[]) {
    expect(Object.keys(m.ptAO)).toEqual(Object.keys(m.en));
    for (const k of Object.keys(m.en)) expect([k, params(m.ptAO[k])]).toEqual([k, params(m.en[k])]);
  }
});
