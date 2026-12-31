// Os textos por chave (ADR-0004 U6b): o `translator` (src/app/i18n.ts) e a estrutura de todos os catálogos. Provava também
// cada entrada contra os pares do motor de tradução, até o motor sair (ADR-0011 C2h).
import { beforeEach, describe, expect, it } from "vitest";
import { bootApp, store } from "./harness";
import type { Messages } from "../src/app/i18n";

beforeEach(async () => { await bootApp(); store().layoutStore.locale = "en"; });

describe("translator", () => {
  const M = { en: { hi: "Hello {name}", only: "only en" }, ptAO: { hi: "Olá {name}", only: "" } } as const;
  it("dá o texto da língua actual, com os parâmetros, e deixa um {nome} sem parâmetro como está", async () => {
    const { translator } = await import("../src/app/i18n"); // o da app arrancada: a língua é a do store dela
    const t = translator(M as unknown as Messages<"hi" | "only">);
    expect(t("hi", { name: "Ana" })).toBe("Hello Ana");
    store().layoutStore.locale = "ptAO";
    expect(t("hi", { name: "Ana" })).toBe("Olá Ana");
    expect(t("hi")).toBe("Olá {name}");
  });
});

/* TODOS os catálogos descobertos pelo nome do
   ficheiro: as duas línguas com as mesmas chaves, nenhum valor vazio, e os mesmos {parâmetros} nas duas */
const ALL = import.meta.glob(["../src/**/messages.ts", "../src/**/*.messages.ts", "../src/**/*-messages.ts"], { eager: true }) as Record<string, Record<string, unknown>>;
describe("estrutura de todos os catálogos", () => {
  const cats = Object.entries(ALL).flatMap(([file, mod]) => Object.entries(mod).filter(([k]) => k.endsWith("_MESSAGES")).map(([k, v]) => [`${file}:${k}`, v as Messages<string>] as const));
  it("há catálogos para verificar", () => expect(cats.length).toBeGreaterThan(100));
  for (const [name, cat] of cats) {
    it(`${name}: mesmas chaves, sem vazios, mesmos parâmetros`, () => {
      expect(Object.keys(cat.ptAO).sort()).toEqual(Object.keys(cat.en).sort());
      const params = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      for (const k of Object.keys(cat.en)) {
        expect(cat.en[k].trim().length, `${name}.${k} (en) vazio`).toBeGreaterThan(0);
        expect(cat.ptAO[k].trim().length, `${name}.${k} (ptAO) vazio`).toBeGreaterThan(0);
        expect(params(cat.ptAO[k]), `${name}.${k}: parâmetros`).toEqual(params(cat.en[k]));
      }
    });
  }
});

describe("the commands with a name per language", () => {
  it("each catalogue names them in its own language", () => {
    const wrong = (loc: "en" | "ptAO", re: RegExp) => Object.entries(ALL).flatMap(([file, mod]) => Object.entries(mod).filter(([k]) => k.endsWith("_MESSAGES"))
      .flatMap(([k, v]) => Object.entries((v as Messages<string>)[loc]).filter(([, text]) => re.test(text)).map(([key]) => `${file}:${k}.${key}`)));
    expect(wrong("en", /(^|[^\w/.])\/(plano|reverter|retomar|comandos)(?![\w/-])/)).toEqual([]);
    expect(wrong("ptAO", /(^|[^\w/.])\/(plan|revert|resume|commands)(?![\w/-])/)).toEqual([]);
  });
});

describe("o pane Source Control nas duas línguas", () => {
  it("em ptAO os textos saem em português", () => {
    if (!document.getElementById("pane-scm")) document.querySelector(".side")!.insertAdjacentHTML("beforeend", '<div class="pane" id="pane-scm"></div>');
    store().layoutStore.locale = "ptAO";
    store().RP.scm();
    const txt = document.getElementById("pane-scm")!.textContent!;
    expect(txt).toContain("Alterações");
    expect(txt).toContain("Gitflow — próximo passo");
    expect(txt).toMatch(/Commit em \S+/); // o botão à GitLens (2026-12-22): o ✓ é um ícone, já não texto
    expect((document.getElementById("scm-msg") as HTMLInputElement).placeholder).toBe("Mensagem de commit");
    store().layoutStore.locale = "en";
    store().RP.scm();
    expect(document.getElementById("pane-scm")!.textContent).toContain("Changes");
  });
});
