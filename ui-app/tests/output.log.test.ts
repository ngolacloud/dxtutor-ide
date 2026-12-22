import { beforeEach, describe, expect, it } from "vitest";
import { bootApp } from "./harness";

/* ADR-0011, U7p20: o `log` do canal Output saiu do window. Quem escreve importa-o do `core.ts`, que o lê no acto no
   `services.shell`; a linha tem de chegar ao `#pc-output` com a mesma forma, escapada. */
let w: Window & Record<string, any>;
beforeEach(async () => { w = (await bootApp()) as Window & Record<string, any>; });

describe("o canal Output", () => {
  it("a linha do `log` do core chega ao Output, escapada, sem global no window", async () => {
    const { log } = await import("../src/core");
    log("selftest", "a <b> & c");
    const line = document.querySelector("#pc-output")!.lastElementChild!;
    expect(line.textContent).toMatch(/^\[\d\d:\d\d\] selftest a <b> & c$/);
    expect(line.querySelector(".r")!.textContent).toBe("selftest");
    expect(line.querySelector("b")).toBeNull();
    expect(w.log).toBeUndefined();
  });
});
