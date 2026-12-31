import { expect, it, vi } from "vitest";
import { bootApp } from "./harness";

/* «Preview: Open Localhost…» lia a paleta do `window`, de onde ela saiu na U7p19: o comando não fazia nada. */
it("the palette command lists the servers and the way to another address", async () => {
  await bootApp();
  await import("../src/features/preview");
  const { CMD } = await import("../src/app/store/commands");
  const cmd = CMD.find((c) => c[0] === "Preview: Open Localhost…");
  expect(cmd).toBeTruthy();
  cmd![2]();
  await vi.waitFor(() => expect(document.querySelector("#pal")!.classList.contains("show")).toBe(true));
  expect(document.querySelector("#pal-list")!.textContent).toContain("Another address…");
});
