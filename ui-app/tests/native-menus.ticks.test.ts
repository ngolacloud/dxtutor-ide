/* Os vistos da barra do macOS seguem o estado (2026-12-22): o ⌘B muda o `--side-w` no estilo do body sem a barra da
   janela se redesenhar, e o visto «Sidebar» do menu nativo ficava o antigo. O adaptador do Tauri é falso aqui. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const installAppMenu = vi.fn(async () => undefined);
vi.mock("../src/platform/tauri/native-menu", () => ({ nativeMenusAvailable: () => true, installAppMenu }));

const { scheduleNativeMenus } = await import("../src/features/native-menus");

const sideOpen = (): boolean => document.body.style.getPropertyValue("--side-w") !== "0px";
const menus = () => [{ t: "View", get items() { return [{ l: "Sidebar", k: "Ctrl+B", on: sideOpen(), act: () => undefined }]; } }];
const tick = (): boolean | undefined => {
  const plan = installAppMenu.mock.calls.at(-1)![0] as unknown as Array<{ text?: string; items?: Array<{ text: string; checked?: boolean }> }>;
  return plan.find((e) => e.text === "View")!.items!.find((i) => i.text === "Sidebar")!.checked;
};
const settle = async (): Promise<void> => {
  await Promise.resolve(); // o MutationObserver
  await vi.advanceTimersByTimeAsync(100);
};

beforeEach(() => {
  vi.useFakeTimers();
  document.body.style.setProperty("--side-w", "250px");
});
afterEach(() => vi.useRealTimers());

it("o visto acompanha a barra lateral, e o que não muda nenhum visto não troca o menu", async () => {
  scheduleNativeMenus(menus, () => undefined);
  await settle();
  expect(installAppMenu).toHaveBeenCalledTimes(1);
  expect(tick()).toBe(true);

  document.body.style.setProperty("--side-w", "0px"); // o ⌘B
  await settle();
  expect(installAppMenu).toHaveBeenCalledTimes(2);
  expect(tick()).toBe(false);

  document.body.style.setProperty("--panel-h", "180px"); // outra coisa na moldura: o menu é o mesmo
  document.body.classList.add("qualquer");
  await settle();
  expect(installAppMenu).toHaveBeenCalledTimes(2);

  document.body.style.setProperty("--side-w", "300px");
  await settle();
  expect(installAppMenu).toHaveBeenCalledTimes(3);
  expect(tick()).toBe(true);
});
