// O RUN fora do Run log (R4): as contagens por serviço do registo, o filtro «só este serviço», as portas do plano em
// escuta ou não, e o cartão do Services.
import { expect, test } from "vitest";
import { append, emptyBuffer, MAX_LINES } from "../src/features/runner/domain/log";
import { makeRunLog } from "../src/features/runner/application/run-log";
import { runPorts, type RunCard } from "../src/features/panel/domain/run-card";
import { runCardHtml } from "../src/features/panel/ui/run-card-view";
import { PANEL_RUN_CARD_MESSAGES } from "../src/features/panel/ui/run-card-messages";
import { translator } from "../src/app/i18n";
import type { PortInfo } from "../src/features/panel/domain/types";

test("errors and warnings are counted per service, and leave with the lines that drop off the head", () => {
  const b = emptyBuffer();
  append(b, "api | ERROR one", { prefixed: true });
  append(b, "api | WARN two", { prefixed: true });
  append(b, "db | ERROR three", { prefixed: true });
  append(b, "INFO no service", { prefixed: true });
  expect(b.byService).toEqual({ api: { error: 1, warn: 1 }, db: { error: 1, warn: 0 } });
  for (let i = 0; i < MAX_LINES; i++) append(b, "api | INFO tick", { prefixed: true });
  expect(b.byService).toEqual({ api: { error: 0, warn: 0 }, db: { error: 0, warn: 0 } });
  expect(b.counts.error).toBe(0);
});

test("focus: only one service (and one level) in the Run log; null is everything", () => {
  const log = makeRunLog();
  log.setQuery("x");
  log.focus({ service: "api", level: "error" });
  expect(log.state().filter).toEqual({ levels: ["error"], services: ["api"], query: "" });
  log.focus({});
  expect(log.state().filter).toEqual({ levels: [], services: [], query: "" });
});

const card: RunCard = {
  label: "Docker Compose", status: "running", code: null, command: "docker compose up --build", cwd: ".", dev: true, live: true,
  errors: 2, warnings: 1, services: [{ name: "api", errors: 2, warnings: 0 }, { name: "db", errors: 0, warnings: 1 }], ports: [8080, 5432],
};
const port = (p: number): PortInfo => ({ port: p, address: "127.0.0.1", pid: 1, process: "x", command: null, cwd: null, inWorkspace: true });

test("the plan's ports: listening, not listening, or not read yet", () => {
  expect(runPorts(card, [port(8080)])).toEqual([
    { port: 8080, listening: true, url: "http://localhost:8080" },
    { port: 5432, listening: false, url: "http://localhost:5432" },
  ]);
  expect(runPorts(card, null).map((p) => p.listening)).toEqual([null, null]);
});

test("the Services card: state, command, services that open the filtered Run log, ports with Open, Stop/Run", () => {
  const t = translator(PANEL_RUN_CARD_MESSAGES);
  const el = document.createElement("div");
  el.innerHTML = runCardHtml(card, [port(8080)], t);
  expect(el.querySelector(".sv-run-h")?.textContent).toContain("Docker Compose");
  expect(el.querySelector(".tag.live")?.textContent).toBe("running");
  expect(el.querySelector(".sv-run-cmd code")?.textContent).toBe("docker compose up --build");
  expect(el.querySelector(".sv-run-cmd")?.textContent).toContain("the workspace root");
  const logs = [...el.querySelectorAll<HTMLElement>('[data-action="sv-run-log"]')].map((a) => a.dataset.on);
  expect(logs).toEqual(["", "api", "api|error", "db"]);
  expect([...el.querySelectorAll<HTMLElement>('[data-action="sv-open"]')].map((a) => a.dataset.on)).toEqual(["http://localhost:8080"]);
  expect(el.textContent).toContain("not listening");
  expect(el.querySelector('[data-action="sv-run-stop"]')).not.toBeNull();
  expect(el.querySelector('[data-action="sv-run-start"]')).toBeNull();

  el.innerHTML = runCardHtml({ ...card, status: "exited", code: 101, live: false, ports: [] }, null, t);
  expect(el.querySelector(".tag.bad")?.textContent).toBe("exited (101)");
  expect(el.querySelector('[data-action="sv-run-start"]')).not.toBeNull();
  expect(runCardHtml(null, null, t)).toBe("");
});
