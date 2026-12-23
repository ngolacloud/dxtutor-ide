import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, toastSpy } from "./harness";

/* ADR-0011, U7p27: o fecho. As bases do boot (`$`, `$$`, a biblioteca de ícones, o `svg`, o `toast`), os passos do arranque
   e a sessão PairCode saíram do window; fica o `DXR`, da camada desktop. */
let w: any;
beforeEach(async () => { w = await bootApp(); });
afterEach(() => { vi.useRealTimers(); localStorage.clear(); });

describe("a base fora do window", () => {
  it("nenhum dos nomes lá está", () => {
    const names = ["$", "$$", "P", "svg", "toast", "boot", "boot3", "boot4", "boot5", "boot6", "PAIR"];
    expect(names.filter((n) => w[n] !== undefined)).toEqual([]);
  });

  it("um aviso aparece, e o seguinte recomeça a contagem", async () => {
    vi.useFakeTimers();
    const { toast, $ } = await import("../src/core");
    const bar = $("#toast")!;
    toast("um");
    vi.advanceTimersByTime(1000);
    toast("dois");
    vi.advanceTimersByTime(1000);
    expect([bar.textContent, bar.classList.contains("show")]).toEqual(["dois", true]);
    vi.advanceTimersByTime(700);
    expect(bar.classList.contains("show")).toBe(false);
  });

  it("o Ctrl+S diz que já está guardado", () => {
    const said = toastSpy();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true }));
    expect(said).toHaveBeenCalledWith("Auto Save is on — already saved");
  });

  it("um ícone que não existe dá o do ficheiro", async () => {
    const { svg } = await import("../src/core");
    expect(svg("não-há", "grande")).toBe(svg("file", "grande"));
    expect(svg("file", "grande")).toContain('class="ico grande"');
  });

  it("os passos do arranque são exports de quem os tem", async () => {
    const steps = await import("../src/app/boot-steps");
    expect([steps.boot, steps.boot3, steps.boot4, steps.boot5, steps.boot6].map((f) => typeof f)).toEqual(Array(5).fill("function"));
  });
});
