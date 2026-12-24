// @vitest-environment jsdom
/* O Studio de arquitectura fala a língua da interface: nenhum texto da app fica em inglês num ecrã em português. */
import { layoutStore } from "../src/app/store/layout";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { ARCH_ENGINE_MESSAGES } from "../src/features/arch/application/messages";
import { makeArchStudio } from "../src/features/arch/application/studio";
import { translator } from "../src/app/i18n";
import { ARCH_MESSAGES } from "../src/features/arch/ui/messages";
import { makeArchView } from "../src/features/arch/ui/view";
import { fakeFiles, fakeRenderer, ioGateway } from "./fixtures/arch-fakes";

afterEach(() => { layoutStore.locale = "en"; document.body.innerHTML = ""; });

function mount(): { st: ReturnType<typeof makeArchStudio>; host: HTMLElement } {
  let view: ReturnType<typeof makeArchView> | null = null;
  const st = makeArchStudio({
    copy: translator(ARCH_ENGINE_MESSAGES),
    gateway: { available: () => false, validate: async () => [], preview: async () => [], scaffold: async () => [], ...ioGateway },
    renderer: fakeRenderer, files: fakeFiles(), repaint: (s) => view?.repaint(s),
    store: { load: () => null, save: () => {}, remove: () => {} },
    workspace: { root: () => null, confirm: async () => true, prompt: async () => null },
  });
  view = makeArchView({ studio: st, root: () => null, savesToProject: () => false });
  const host = document.body.appendChild(document.createElement("div"));
  host.className = "tab-host";
  view.mount(host);
  return { st, host };
}

describe("a língua do Studio de arquitectura", () => {
  it("em português: a barra, o catálogo, o detalhe e os avisos", async () => {
    layoutStore.locale = "ptAO";
    const { st, host } = mount();
    const bar = host.querySelector("[data-arch-bar]")!.textContent!, cat = host.querySelector(".st-cat")!.textContent!;
    for (const w of ["Arquitectura", "Ligar", "Grupo", "Painel", "Arrumar", "Importar / Exportar"]) expect(bar).toContain(w);
    for (const w of ["Sistema", "Eventos", "Processo", "Serviço"]) expect(cat).toContain(w);
    await st.exportAs("svg");
    expect(st.state().ioError).toBe("O desenho está vazio: não há nada para exportar.");
    st.add("service", "Orders");
    const insp = host.querySelector("[data-arch-insp]")!.textContent!;
    for (const w of ["Componente", "Nome", "Tipo", "Origem", "Apagar componente"]) expect(insp).toContain(w);
  });

  it("o que está dentro do desenho (os nomes que a pessoa deu) leva a marca `notr`", () => {
    expect(mount().host.querySelector("svg[data-arch-svg]")!.closest(".notr")).not.toBeNull();
  });

  it("os dois catálogos têm as mesmas chaves e os mesmos parâmetros nas duas línguas", () => {
    for (const m of [ARCH_MESSAGES, ARCH_ENGINE_MESSAGES] as { en: Record<string, string>; ptAO: Record<string, string> }[]) {
      expect(Object.keys(m.ptAO)).toEqual(Object.keys(m.en));
      const params = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort();
      for (const k of Object.keys(m.en)) expect([k, params(m.ptAO[k])]).toEqual([k, params(m.en[k])]);
    }
  });

  it("as caixas de texto do detalhe não saem do painel (a margem lateral do .inp fica a zero)", () => {
    const css = readFileSync("ui-app/src/features/arch/styles.css", "utf8");
    for (const c of ["arch-in", "arch-in6", "arch-area"]) expect(css).toMatch(new RegExp(`\\.${c} \\{ margin: 0 0 \\d+px; width: 100%`));
  });

  it("a vista não tem títulos, rótulos nem botões escritos à mão", () => {
    const src = readFileSync("ui-app/src/features/arch/ui/view.ts", "utf8");
    // «Commit» diz-se igual nas duas línguas
    expect((src.match(/<(h3|button|label|p)[^>`]*>[A-Z][a-z]+[^<$`]*/g) ?? []).filter((m) => !/>Commit…?$/.test(m))).toEqual([]);
    expect(src.match(/field\("[^"]+"/g) ?? []).toEqual([]);
  });
});
