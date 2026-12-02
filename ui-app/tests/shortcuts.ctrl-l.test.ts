/* Ctrl+L abre a conversa do Co-Dev (com o cursor no compositor) e, à vista, fecha-a e devolve o foco ao editor. */
import { expect, it } from "vitest";
import { bootApp } from "./harness";

it("Ctrl+L abre e fecha a conversa", async () => {
  await bootApp();
  const { getVar, setVar } = await import("../src/features/shell");
  const ctrlL = () => {
    const e = new KeyboardEvent("keydown", { key: "l", code: "KeyL", ctrlKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(e);
    return e;
  };
  setVar("--agent-w", "0px");
  const e = ctrlL();
  expect(e.defaultPrevented).toBe(true);
  expect(getVar("--agent-w")).not.toBe("0px");
  expect(document.activeElement?.id).toBe("ag-input");
  ctrlL();
  expect(getVar("--agent-w")).toBe("0px");
  ctrlL();
  expect(getVar("--agent-w")).not.toBe("0px");
});
