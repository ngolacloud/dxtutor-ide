import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, gitState, store } from "./harness";

/* ADR-0011, U7p16b: o `commit`, o `checkout`, o `gfStart`, o `gfFinish`, o `stOf` e o `openGraph` saíram do window.
   Quem os procurava lá POR NOME (as acções do grafo e do quadro) ou como opcional (a ponte do Project) não daria erro
   nenhum: o botão deixava de fazer, ou o Project dizia que não há Source Control. Aqui carrega-se em cada um. */
let w: any;
let services: typeof import("../src/app/services").services;
const press = (action: string) => {
  document.body.insertAdjacentHTML("beforeend", `<button id="probe" data-action="${action}" data-on=""></button>`);
  document.getElementById("probe")!.click();
  document.getElementById("probe")!.remove();
};
beforeEach(async () => { w = await bootApp(); services = (await import("../src/app/services")).services; });
afterEach(() => { delete w.DXR; vi.restoreAllMocks(); });

describe("o Source Control fora do window", () => {
  it("nenhum dos seis nomes lá está", () => {
    expect(["commit", "checkout", "gfStart", "gfFinish", "stOf", "openGraph"].filter((n) => w[n] !== undefined)).toEqual([]);
  });

  it("grafo: «To develop» e «Finish» mudam mesmo o ramo", async () => {
    const { gfStart } = await import("../src/features/scm");
    const b = gfStart("feature", "porta");
    expect(gitState().gitStore.branch).toBe(b);
    press("graph:toDevelop");
    expect(gitState().gitStore.branch).toBe("develop");
    services.scm!.checkout(b);
    const finish = vi.spyOn(services.scm!, "gfFinish");
    press("graph:gfFinish");
    expect(finish).not.toHaveBeenCalled();
    document.querySelector<HTMLElement>("#appr-ok")!.click();
    await vi.waitFor(() => expect(finish).toHaveBeenCalled());
    expect(finish).toHaveBeenCalledTimes(1);
    expect(gitState().gitStore.branch).toBe("develop");
  });

  it("quadro: o botão dos cartões abre o grafo", () => {
    press("board:openGraph");
    expect(store().editorStore.currentTabId).toBe("graph");
  });

  it("Project: criar o ramo de uma issue passa pelo checkout publicado", async () => {
    const { git } = await import("../src/features/project/infrastructure/legacy-bridge");
    const checkout = vi.spyOn(services.scm!, "checkout").mockReturnValue(true);
    await git.branch("feature/prj-1");
    expect(checkout).toHaveBeenCalledWith("feature/prj-1", true);
  });
});
