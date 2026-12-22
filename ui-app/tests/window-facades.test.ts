import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { bootApp } from "./harness";

const SRC = join(process.cwd(), "ui-app/src");
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith(".ts") && !e.name.endsWith(".d.ts") ? [join(d, e.name)] : []));
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");

/** Cada nome lido por uma fachada do window (`const G = window as …; G.nome`), por um cast na linha ou por `callGlobal`. */
function reads(): { name: string; at: string }[] {
  const out: { name: string; at: string }[] = [];
  for (const f of files(SRC)) {
    if (/selftest\.ts$/.test(f)) continue;
    const s = strip(readFileSync(f, "utf8"));
    const add = (name: string, i: number) => out.push({ name, at: `${relative(SRC, f)}:${s.slice(0, i).split("\n").length}` });
    const vars = [...s.matchAll(/\b(?:const|let|var) (\w+)(?:: [^=\n]+)? = window as unknown as/g)].map((m) => m[1]);
    for (const v of new Set([...vars, "window"]))
      for (const m of s.matchAll(new RegExp(`(?<![\\w.$])${v}[?!]?\\.(\\w+)\\b(?!\\s*=[^=>])`, "g"))) add(m[1], m.index!);
    for (const m of s.matchAll(/\(window as [^;\n]{0,400}?\)[?!]?\.(\w+)/g)) add(m[1], m.index!);
    for (const m of s.matchAll(/callGlobal\(["'](\w+)/g)) add(m[1], m.index!);
  }
  return out;
}

/** Os nomes livres que um `declare global` promete: o `tsc` acredita, por isso têm de existir mesmo. */
function declared(): { name: string; at: string }[] {
  const all = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(join(d, e.name)) : e.name.endsWith(".ts") ? [join(d, e.name)] : []));
  return all(SRC).flatMap((f) => {
    const s = strip(readFileSync(f, "utf8"));
    return [...s.matchAll(/^declare global \{\n([\s\S]*?)^\}/gm)].flatMap((b) => [...b[1].matchAll(/^ {2}(?:const|let|var|function) ([\w$]+)/gm)].map((m) => ({ name: m[1], at: relative(SRC, f) })));
  });
}

/** O que não vem dos módulos da app: o Tauri e a camada desktop, as APIs do browser, uma biblioteca carregada a pedido e o
 *  que só existe com o PairCode ou o i18n a correr. Um nome que saiu do window NÃO entra aqui: muda-se o leitor. */
const FROM_OUTSIDE = new Set([
  "claude", "__TAURI__", "DXR", "JSZip", "PAIR", "__PAIRSIM__", "__seen", "__miss",
  "SpeechRecognition", "webkitSpeechRecognition", "RTCPeerConnection", "AudioContext", "webkitAudioContext",
]);

/** Defeitos que esta guarda encontrou ao nascer (2026-12-22), de fatias anteriores: cada um falha quando se usa. A lista
 *  só encolhe — corrige-se o leitor e tira-se a linha (o teste falha se uma linha já não fizer falta). */
const KNOWN_BROKEN = [
  "LTS — features/tutor.ts", // U7g: abrir uma unidade do Learning Track
  "palette — features/preview/infrastructure/legacy-bridge.ts", // U7p19: escolher o servidor da pré-visualização
  "setPanelTab — features/terminal.ts", // U7p17: o `runTask` (Tests, Dependencies, Ops)
  "sleep — features/board/infrastructure/legacy-bridge.ts", // ninguém o chama
];

/* ADR-0011: quem lê o window por uma fachada, um cast ou um `declare global` não tem o `tsc` a avisá-lo quando o nome sai
   de lá: o leitor fica partido sem um teste a falhar (docs/harness/lessons.md, L29). */
describe("fachadas do window", () => {
  it("todo o nome que o código lê do window existe lá com a app arrancada", async () => {
    const w = (await bootApp()) as unknown as Record<string, unknown>;
    const all = [...reads(), ...declared()];
    expect(all.length).toBeGreaterThan(100); // a leitura do código continua a encontrar as fachadas
    expect([...new Set(all.filter((r) => !(r.name in w) && !FROM_OUTSIDE.has(r.name)).map((r) => `${r.name} — ${r.at.replace(/:\d+$/, "")}`))].sort()).toEqual(KNOWN_BROKEN);
  });
});
