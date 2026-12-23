// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { arrangeCommands, COMMAND_PT, paletteCommands, pushRecent, rankCommand, splitLabel } from "../src/features/palette.commands";
import { bootApp } from "./harness";

/* A paleta de comandos: uma só língua, a procura nas duas, por relevância, com os usados há pouco no topo. */
type Cmd = [string, string, () => unknown];
const no = (): null => null;
const cmds: Cmd[] = [["Git: Push", "", vi.fn()], ["Debug: Stop", "", vi.fn()], ["Help: Welcome", "", vi.fn()], ["Ajuda: Bem-vindo", "F1", vi.fn()], ["Git: File History", "", vi.fn()]];
const tr = (s: string) => (s === "Help: Welcome" ? "Ajuda: Bem-vindo" : null);
const names = (xs: { group: string; title: string }[]) => xs.map((c) => `${c.group}: ${c.title}`);

describe("comandos da paleta", () => {
  it("em português, com o grupo traduzido e sem repetidos (a tecla fica)", () => {
    const pt = paletteCommands(cmds, false, tr);
    expect(names(pt)).toEqual(["Git: Push", "Depurar: Parar", "Ajuda: Bem-vindo", "Git: Histórico do ficheiro"]);
    expect(pt[2].key).toBe("F1");
  });

  it("em inglês, um grupo registado em português lê-se em inglês", () => {
    expect(names(paletteCommands([["Ver: Explorer", "", vi.fn()], ["Debug: Stop", "", vi.fn()]], true, no))).toEqual(["View: Explorer", "Debug: Stop"]);
  });

  it("procura nas duas línguas, sem acentos, e o mais próximo vem primeiro", () => {
    const pt = paletteCommands(cmds, false, tr), first = (q: string) => names(arrangeCommands(q, pt, []).rest)[0];
    expect(first("file history")).toBe("Git: Histórico do ficheiro");
    expect(first("historico")).toBe("Git: Histórico do ficheiro");
    expect(first("push")).toBe("Git: Push");
    expect(rankCommand("zzz", pt[0])).toBe(-1);
  });

  it("sem pesquisa: os usados há pouco e depois os outros por ordem alfabética", () => {
    const pt = paletteCommands(cmds, false, tr), a = arrangeCommands("", pt, ["Debug: Stop", "um que já não existe"]);
    expect(names(a.recent)).toEqual(["Depurar: Parar"]);
    expect(names(a.rest)).toEqual(["Ajuda: Bem-vindo", "Git: Histórico do ficheiro", "Git: Push"]);
    expect(pushRecent(["a", "b", "c"], "c", 3)).toEqual(["c", "a", "b"]);
  });

  it("um rótulo sem grupo não perde nada", () => {
    expect(splitLabel("Go to Symbol in Editor…")).toEqual({ group: "", title: "Go to Symbol in Editor…" });
  });
});

describe("na app", () => {
  let w: Window & Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  beforeEach(async () => { w = (await bootApp()) as typeof w; localStorage.removeItem("dx2.cmdRecent"); });
  afterEach(() => { w.LOCALE = "en"; });

  it("nenhum comando registado fica em inglês com a interface em português", async () => {
    const { trText } = await import("../src/features/i18n");
    const same = paletteCommands(w.CMD as Cmd[], false, (s) => trText(s, false)).filter((c) => /\b(the|and|with|your|open|new|run|show|close|review|create|start|stop|toggle|select|changes|from)\b/i.test(c.title) && !/[ãáàâéêíóôõúç]|\b(de|da|do|para|com|os|as|um|uma)\b/i.test(c.title));
    /* este rótulo nasce de um catálogo na língua do arranque, e o arranque de teste é em inglês */
    expect(same.map((c) => c.source).filter((l) => l !== "Co-Dev: Open or close the conversation")).toEqual([]);
    expect(Object.values(COMMAND_PT).every((t) => t.trim().length > 1)).toBe(true);
  });

  it("correr um comando põe-no no topo da próxima vez", async () => {
    const { palette, palRun, palDraw, PITEMS } = await import("../src/features/palette");
    const run = vi.fn();
    w.CMD.push(["Teste: Comando de prova", "", run]);
    palette(">prova");
    expect(PITEMS).toBeDefined();
    palRun(0);
    expect(run).toHaveBeenCalledTimes(1);
    palette(">"); palDraw();
    const list = document.querySelector("#pal-list")!;
    expect(list.querySelector(".pi")!.textContent).toContain("Teste: Comando de prova");
    expect(list.querySelectorAll(".pal-sec")).toHaveLength(2);
    w.CMD.pop();
  });
});
