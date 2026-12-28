// ADR-0014 P1 (Q6): com uma pasta aberta, o desenho de arquitectura vive no projecto, em `.dxtutor/arch.json`.
import { expect, test } from "vitest";
import { makeArchStudio } from "../src/features/arch/application/studio";
import { designFile } from "../src/features/arch/domain/files";
import { parseDesign } from "../src/features/arch/domain/design";
import { fakeFiles, fakeRenderer, ioGateway } from "./fixtures/arch-fakes";

const FILE = ".dxtutor/arch.json", KEY = "dxnext-studio:/proj";
const design = (name: string) => parseDesign({ components: [{ id: name, name, kind: "service", outbox: false, x: 10, y: 20 }], connections: [] });

function setup(o: { file?: string; local?: unknown; root?: string | null } = {}) {
  const disk: Record<string, string> = o.file === undefined ? {} : { [FILE]: o.file };
  const local: Record<string, unknown> = o.local ? { [KEY]: o.local } : {};
  let root = o.root === undefined ? "/proj" : o.root, paints = 0;
  const st = makeArchStudio({
    gateway: { available: () => true, validate: async () => [], preview: async () => [], scaffold: async () => [], ...ioGateway },
    store: { load: (k) => local[k] ?? null, save: (k, d) => { local[k] = JSON.parse(JSON.stringify(d)); }, remove: (k) => { delete local[k]; } },
    project: () => (root ? { read: (rel) => disk[rel] ?? null, write: (rel, text) => { disk[rel] = text; st.syncFile(); } } : null),
    workspace: { root: () => root, confirm: async () => true, prompt: async () => null },
    renderer: fakeRenderer, files: fakeFiles(), repaint: () => { paints++; },
  });
  const names = (): string[] => st.state().design.components.map((c) => c.name);
  return { st, disk, local, names, paints: () => paints, open: (r: string | null) => { root = r; } };
}

test("abrir não escreve nada; a primeira alteração grava o ficheiro, que volta igual", () => {
  const a = setup();
  a.st.ensureLoaded();
  expect([a.disk, a.st.state().notice]).toEqual([{}, ""]);
  a.st.add("service", "Orders");
  expect(a.local).toEqual({});
  const b = setup({ file: a.disk[FILE] });
  b.st.ensureLoaded();
  expect(b.st.state().design).toEqual(a.st.state().design);
});

test("sem pasta aberta fica no cliente", () => {
  const f = setup({ root: null });
  f.st.ensureLoaded();
  f.st.add("service", "Orders");
  expect(f.disk).toEqual({});
  expect(Object.keys(f.local)).toEqual(["dxnext-studio:default"]);
});

test("o desenho de antes, só neste computador, abre com um aviso e passa ao ficheiro na primeira alteração", () => {
  const f = setup({ local: design("Old") });
  f.st.ensureLoaded();
  expect([f.names(), f.disk]).toEqual([["Old"], {}]);
  expect(f.st.state().notice).toContain(FILE);
  f.st.select(null);
  expect(f.st.state().notice).toContain(FILE);
  f.st.rename("Old", "New");
  expect([f.st.state().notice, JSON.parse(f.disk[FILE]).design.components[0].name]).toEqual(["", "New"]);
  expect(f.local[KEY]).toBeDefined(); // só sai quando o ficheiro se lê bem
});

test("o ficheiro ganha à cópia antiga, que não volta quando ele é apagado", () => {
  const f = setup({ file: designFile(design("File")), local: design("Old") });
  f.st.ensureLoaded();
  expect([f.names(), f.local]).toEqual([["File"], {}]);
  delete f.disk[FILE];
  f.st.syncFile();
  expect(f.names()).toEqual([]);
});

test("um ficheiro com um conflito de merge nunca é apagado por uma edição, e volta quando se corrige", () => {
  const text = "<<<<<<< HEAD\n" + designFile(design("A"));
  const f = setup({ file: text, local: design("Old") });
  f.st.ensureLoaded();
  expect(f.names()).toEqual([]);
  f.st.add("service", "Mine");
  expect([f.disk[FILE], f.local[KEY] !== undefined]).toEqual([text, true]);
  expect(f.st.state().notice).toContain("not saved");
  f.disk[FILE] = designFile(design("A"));
  f.st.syncFile();
  expect([f.names(), f.st.state().notice]).toEqual([["A"], ""]);
});

test("o ficheiro que muda por fora troca o desenho; a nossa gravação não o relê; antes de abrir nada acontece", () => {
  const f = setup({ file: designFile(design("Mine")) });
  f.st.syncFile();
  expect([f.names(), f.paints()]).toEqual([[], 0]);
  f.st.ensureLoaded();
  f.st.select({ t: "node", id: "Mine" });
  f.st.rename("Mine", "Renamed");
  expect(f.st.state().sel).toEqual({ t: "node", id: "Mine" });
  f.disk[FILE] = designFile(design("Theirs"));
  f.st.syncFile();
  expect([f.names(), f.st.state().sel]).toEqual([["Theirs"], null]);
  f.st.add("service", "Extra");
  expect(JSON.parse(f.disk[FILE]).design.components.map((c: { name: string }) => c.name)).toEqual(["Theirs", "Extra"]);
});
