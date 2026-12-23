// @vitest-environment jsdom
/* A página Ambientes (VIEW.envs): na língua da interface, sem estilos à mão e com o que cada cartão deixa fazer (2026-12-23). */
import { beforeEach, describe, expect, it } from "vitest";
import { bootApp } from "./harness";
import { ENVS_MESSAGES } from "../src/features/infra/ui/envs-messages";

let w: Window & { LOCALE: string };
let INF: typeof import("../src/features/infra");
const render = (): HTMLElement => {
  const host = document.createElement("div");
  INF.renderEnvsView(null, host);
  return host;
};
beforeEach(async () => {
  w = (await bootApp()) as unknown as typeof w;
  INF = await import("../src/features/infra");
});

describe("a página Ambientes", () => {
  it("em português não fica nada em inglês", () => {
    w.LOCALE = "ptAO";
    const text = render().textContent!;
    for (const s of ["Ambientes", "Produção", "Sem deploy", "Promover de Local →", "Promover de Staging →", "Segredos", "Ainda não houve deploys."]) expect(text).toContain(s);
    expect(text).not.toMatch(/Environments|Production|Promote|not deployed|Select\b|Secrets|No deploys/);
  });

  it("o ambiente escolhido di-lo e não se oferece para ser escolhido outra vez", () => {
    w.LOCALE = "en";
    const host = render(), on = host.querySelectorAll(".env-c.on");
    expect(on.length).toBe(1);
    expect(on[0].querySelector('[data-action="env-select"]')).toBeNull();
    expect(host.querySelectorAll('[data-action="env-select"]').length).toBe(2);
  });

  it("sem cluster escolhido, o campo diz o que fazer; e a página não tem estilos à mão", () => {
    w.LOCALE = "en";
    const host = render();
    expect(host.querySelector<HTMLSelectElement>('[data-action="env-ctx"][data-on="production"]')!.options[0].textContent).toBe("Choose a cluster");
    expect(host.querySelectorAll("[style]").length).toBe(0);
  });
});

it("as duas línguas têm as mesmas chaves e os mesmos parâmetros", () => {
  const params = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort();
  const en = ENVS_MESSAGES.en as Record<string, string>, pt = ENVS_MESSAGES.ptAO as Record<string, string>;
  expect(Object.keys(pt)).toEqual(Object.keys(en));
  for (const k of Object.keys(en)) expect([k, params(pt[k])]).toEqual([k, params(en[k])]);
});
