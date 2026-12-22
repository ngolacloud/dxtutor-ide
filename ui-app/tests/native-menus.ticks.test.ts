/* Os vistos da barra do macOS seguem o estado (2026-12-22): o ⌘B muda o `--side-w` no estilo do body sem a barra da
   janela se redesenhar, e o visto «Sidebar» do menu nativo ficava o antigo. O adaptador do Tauri é falso aqui. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/* o último plano posto guarda-se à parte: a configuração do vitest limpa o histórico dos mocks entre testes */
let shown: unknown;
const installAppMenu = vi.fn(async (plan: unknown): Promise<undefined> => void (shown = plan));
vi.mock("../src/platform/tauri/native-menu", () => ({ nativeMenusAvailable: () => true, installAppMenu }));

const { bus } = await import("../src/app/bus");
const { scheduleNativeMenus } = await import("../src/features/native-menus");

const sideOpen = (): boolean => document.body.style.getPropertyValue("--side-w") !== "0px";
let mode = "assist";
let recent = "/a/main.rs";
const opened: string[] = [];
const menus = () => [
  { t: "View", get items() { return [{ l: "Sidebar", k: "Ctrl+B", on: sideOpen(), act: () => undefined }]; } },
  { t: "Co-Dev", get items() { return ["assist", "auto"].map((m) => ({ l: m, on: m === mode, act: () => { mode = m; } })); } },
  { t: "File", get items() { const p = recent; return [{ l: "main.rs", act: () => opened.push(p) }]; } },
];
type Item = { text: string; checked?: boolean; action(): void };
/** O menu que está posto: os itens de `menu` do último plano entregue ao sistema. */
const items = (menu: string): Item[] => {
  const plan = shown as Array<{ text?: string; items?: Item[] }>;
  return plan.find((e) => e.text === menu)!.items!;
};
const run = (it: { act?: unknown }): void => (it.act as () => void)();
const modes = (): Array<boolean | undefined> => items("Co-Dev").map((i) => i.checked);
const tick = (): boolean | undefined => items("View")[0].checked;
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
  scheduleNativeMenus(menus, run);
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

it("o modo do Co-Dev mudado fora do menu (Shift+Tab) muda o visto", async () => {
  mode = "auto";
  bus.emit("agent:mode", { mode: "auto", prev: "assist" });
  await settle();
  expect(modes()).toEqual([false, true]);
});

it("clicar num item com visto repõe os vistos certos: o sistema troca o do item clicado sozinho", async () => {
  const n = installAppMenu.mock.calls.length;
  items("Co-Dev")[1].action(); // o modo que já estava: o estado não muda, mas o sistema tirou-lhe o visto
  await settle();
  expect(installAppMenu).toHaveBeenCalledTimes(n + 1);
  expect(modes()).toEqual([false, true]);
  items("Co-Dev")[0].action();
  await settle();
  expect(modes()).toEqual([true, false]);
});

it("um item com o mesmo texto que passou a apontar para outro sítio corre a acção nova, sem trocar o menu", async () => {
  const n = installAppMenu.mock.calls.length;
  recent = "/b/main.rs";
  bus.emit("workspace:changed", { fromEditor: false, force: true });
  await settle();
  expect(installAppMenu).toHaveBeenCalledTimes(n);
  items("File")[0].action();
  expect(opened).toEqual(["/b/main.rs"]);
});

it("uma troca de cada vez, e a última ganha", async () => {
  let free = (): void => undefined;
  installAppMenu.mockImplementationOnce(() => new Promise((r) => { free = () => r(undefined); }));
  const n = installAppMenu.mock.calls.length;
  document.body.style.setProperty("--side-w", "0px");
  await settle();
  document.body.style.setProperty("--side-w", "250px");
  await settle();
  expect(installAppMenu).toHaveBeenCalledTimes(n + 1); // a primeira ainda não acabou
  free();
  await settle();
  await settle();
  expect(installAppMenu).toHaveBeenCalledTimes(n + 2);
  expect(tick()).toBe(true);
});
