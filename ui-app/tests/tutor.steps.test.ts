// A lista de passos do Learning Track: o nome tem a linha quase toda; o tipo, os pontos e a dificuldade vão na dica.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { bootApp } from "./harness";
import { plugin, rustCourse, serve } from "./learn-backend";

const w = window as unknown as Parameters<typeof serve>[0];
let LM: typeof import("../src/features/learn");

beforeEach(async () => {
  await bootApp();
  LM = await import("../src/features/learn");
  (await import("../src/app/store/layout")).layoutStore.locale = "en";
  const b = serve(w, [rustCourse()], [plugin("rust", "Rust")]);
  LM.ltOnboard(1);
  await vi.waitFor(() => expect(b.calls.some(([c]) => c === "get_course")).toBe(true));
  await vi.waitFor(() => expect(document.querySelector('#onb [data-action="lt-pick"][data-on="rust"]')).not.toBeNull());
});

afterEach(() => {
  delete (w as { __TAURI__?: unknown }).__TAURI__; // senão o arranque do teste seguinte julga-se no desktop
});

it("cada linha é estado, nome e pontos; o resto está na dica", async () => {
  const { renderTutorPane } = await import("../src/features/tutor");
  LM.LTS.lang = "rust";
  LM.LTS.levels = ["basic", "intermediate", "advanced"];
  const u = LM.ltUnits().find((x) => x.steps.length > 1)!;
  LM.LTS.open[u.id] = true;
  LM.LTS.done = {};
  if (!document.getElementById("pane-tutor")) document.body.insertAdjacentHTML("beforeend", '<div id="pane-tutor"></div>');
  renderTutorPane();
  const pane = document.getElementById("pane-tutor")!;
  expect(pane.querySelectorAll(".lt-stars, .lt-step .tag")).toHaveLength(0);
  const rows = [...pane.querySelectorAll<HTMLElement>(".lt-step")];
  expect(rows.map((r) => r.querySelector(".nm")!.textContent)).toEqual(u.steps.map((s) => s.title));
  expect(rows[0].title).toContain(`${u.steps[0].points} points`);
  expect(rows[1].classList.contains("lock")).toBe(true);
  expect(rows[1].title.match(/Challenge/g) ?? []).not.toHaveLength(2);
  expect(rows[1].title).toContain("finish the previous step first");
  expect(rows[1].querySelector(".st svg")).not.toBeNull();
  expect(pane.querySelector(".lt-lvl")!.textContent).toMatch(/^[A-Z]/);
});

it("uma lição de leitura não oferece «Visualize»; um exercício oferece", async () => {
  const { boot7 } = await import("../src/features/visualizer");
  if (!document.getElementById("menubar")) document.body.insertAdjacentHTML("beforeend", '<div id="menubar"></div>');
  boot7(); // o arranque que decora a vista com o «Visualize»
  LM.LTS.lang = "rust";
  LM.LTS.levels = ["basic", "intermediate", "advanced"];
  const steps = LM.ltSeq(), lesson = steps.find((s) => s.lesson)!, code = steps.find((s) => s.kind === "challenge")!;
  LM.LTS.done = Object.fromEntries(steps.map((s) => ["rust:" + s.id, true])) as typeof LM.LTS.done;
  LM.ltOpen(lesson.id);
  expect(document.querySelector(".lt-read-only")).not.toBeNull();
  expect(document.querySelector('.lt-bar [data-action="vz-from-editor"]')).toBeNull();
  LM.ltOpen(code.id);
  await vi.waitFor(() => expect(document.querySelector('.lt-bar [data-action="vz-from-editor"]')).not.toBeNull());
});
