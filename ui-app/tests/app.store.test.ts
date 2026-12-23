// Bus de eventos e proprietários de estado (ADR-0004, U3). Sem DOM.
import { test, expect, vi } from "vitest";
import { createBus } from "../src/app/bus";
import { ownedValue } from "../src/app/store/owned";

test("bus: entrega por ordem, desliga, once, e um handler que lança não pára os outros", () => {
  const errors: string[] = [];
  const bus = createBus((e) => errors.push(e));
  const seen: string[] = [];
  const off = bus.on("agent:mode", (p) => seen.push(`a:${p.mode}`));
  bus.on("agent:mode", () => {
    throw new Error("x");
  });
  bus.on("agent:mode", (p) => seen.push(`c:${p.prev}`));
  bus.once("agent:mode", (p) => seen.push(`once:${p.mode}`));
  expect(bus.count("agent:mode")).toBe(4);
  bus.emit("agent:mode", { mode: "auto", prev: "assist" });
  expect(seen).toEqual(["a:auto", "c:assist", "once:auto"]);
  expect(errors).toEqual(["agent:mode"]);
  expect(bus.count("agent:mode")).toBe(3); // o once saiu
  off();
  bus.emit("agent:mode", { mode: "manual", prev: "auto" });
  expect(seen).toEqual(["a:auto", "c:assist", "once:auto", "c:auto"]);
  expect(bus.count("layout:pane")).toBe(0);
});

test("ownedValue: o dono guarda o valor, emite só quando muda, e nada vai ao window", () => {
  const before = Object.keys(window).length;
  const changed = vi.fn();
  const o = ownedValue<string>("assist", changed);
  expect(o.get()).toBe("assist");
  o.set("auto");
  expect(changed).toHaveBeenCalledWith("auto", "assist");
  o.set("auto"); // igual: sem evento
  expect(changed).toHaveBeenCalledTimes(1);
  o.set("manual");
  expect(o.get()).toBe("manual");
  expect(changed).toHaveBeenLastCalledWith("manual", "auto");
  expect(Object.keys(window).length).toBe(before);
});

test("stores reais: o modo, o fornecedor, o separador e o painel emitem no bus; o S do core delega", async () => {
  vi.resetModules();
  const { bus, agentStore, editorStore, layoutStore } = await import("../src/app/store");
  const { S } = await import("../src/core");
  const events: string[] = [];
  bus.on("agent:mode", (p) => events.push(`mode ${p.prev}→${p.mode}`));
  bus.on("agent:provider", (p) => events.push(`provider ${p.prev}→${p.provider}`));
  bus.on("editor:tab", (p) => events.push(`tab ${p.prev}→${p.id}`));
  bus.on("layout:pane", (p) => events.push(`pane ${p.prev}→${p.pane}`));
  agentStore.mode = "assist";
  agentStore.provider = "claude";
  editorStore.currentTabId = null;
  layoutStore.pane = "explorer";
  events.length = 0;
  agentStore.mode = "auto"; // o MODE já não vai ao window (U7i)
  agentStore.provider = "gemini";
  editorStore.currentTabId = "t1";
  layoutStore.pane = "scm";
  expect(events).toEqual(["mode assist→auto", "provider claude→gemini", "tab null→t1", "pane explorer→scm"]);
  expect(agentStore.mode).toBe("auto");
  expect(S.MODE).toBe("auto");
  expect(editorStore.currentTabId).toBe("t1");
});
