// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { askConfirm, askText, splitQuestion } from "../src/app/ask";

/* As perguntas da app esperam mesmo pela resposta. Na app, o `window.confirm` do tauri-plugin-dialog devolve uma promessa
   (sempre «sim» num `if`) e o `window.prompt` não existe no WebKit do macOS: nenhum dos dois pode voltar. */
const $ = <T extends HTMLElement>(s: string): T | null => document.querySelector<T>(s);
const key = (k: string, on: EventTarget = document): boolean => on.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
afterEach(() => { key("Escape"); });

describe("confirmar", () => {
  it("não responde enquanto a pessoa não escolhe", async () => {
    let answer: boolean | "pending" = "pending";
    const p = askConfirm("Apagar PRJ-1? A actividade fica registada.").then((v) => { answer = v; });
    await new Promise((r) => setTimeout(r, 20));
    expect(answer).toBe("pending");
    expect($("#ask h2")!.textContent).toBe("Apagar PRJ-1?");
    expect($("#ask .ask-b")!.textContent).toBe("A actividade fica registada.");
    $("#ask-ok")!.click();
    await p;
    expect(answer).toBe(true);
    expect($("#ask")).toBeNull();
  });

  it("Cancelar, Esc, clicar fora e uma pergunta nova são «não»", async () => {
    const a = askConfirm("a?"); $("#ask-no")!.click();
    expect(await a).toBe(false);
    const b = askConfirm("b?"); key("Escape");
    expect(await b).toBe(false);
    const c = askConfirm("c?"); $("#ask")!.click();
    expect(await c).toBe(false);
    const d = askConfirm("d?"), e = askConfirm("e?");
    expect(await d).toBe(false);
    expect(document.querySelectorAll("#ask")).toHaveLength(1);
    $("#ask-ok")!.click();
    expect(await e).toBe(true);
  });

  it("o foco começa em «Cancelar» e volta a onde estava", async () => {
    const b = document.body.appendChild(document.createElement("button"));
    b.focus();
    const p = askConfirm("x?");
    expect(document.activeElement!.id).toBe("ask-no");
    $("#ask-no")!.click();
    await p;
    expect(document.activeElement).toBe(b);
    b.remove();
  });

  it("o texto da pergunta não é HTML", async () => {
    const p = askConfirm("<img src=x>\n<b>corpo</b>");
    expect($("#ask img, #ask b")).toBeNull();
    key("Escape");
    await p;
  });
});

describe("pedir um texto", () => {
  it("dá o que se escreveu com Enter; vazio é um texto e cancelar é null", async () => {
    const a = askText("Mensagem:", "docs: x");
    expect($<HTMLInputElement>("#ask-in")!.value).toBe("docs: x");
    $<HTMLInputElement>("#ask-in")!.value = "docs: y";
    key("Enter", $("#ask-in")!);
    expect(await a).toBe("docs: y");
    const b = askText("Nota:"); $("#ask-ok")!.click();
    expect(await b).toBe("");
    const c = askText("Nota:"); key("Escape");
    expect(await c).toBeNull();
  });
});

it("a primeira frase é o título; uma longa passa para o corpo", () => {
  expect(splitQuestion("Commit only:\na.md\n\nMessage:", "T")).toEqual({ title: "Commit only:", body: "a.md\n\nMessage:" });
  expect(splitQuestion("Component name:", "T")).toEqual({ title: "Component name:", body: "" });
  expect(splitQuestion("x".repeat(120), "T")).toEqual({ title: "T", body: "x".repeat(120) });
});

describe("o código", () => {
  const SRC = "ui-app/src";
  const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
  const code = files.map((f) => ({ f, text: readFileSync(join(SRC, f), "utf8").replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, "") }));

  it("ninguém usa o confirm, o prompt ou o alert do browser", () => {
    expect(code.filter((x) => /\b(window|globalThis|G|W)\.(confirm|prompt|alert)\b|(^|[^.\w])alert\(/m.test(x.text)).map((x) => x.f)).toEqual([]);
  });

  it("uma pergunta nunca se testa sem esperar por ela", () => {
    const loose = code.flatMap((x) => (x.text.match(/(!|\bif \(|&& |\|\| )[\w.]*\b(confirm|askConfirm|confirmBox)\([^\n]*/g) ?? []).map((m) => `${x.f}: ${m.slice(0, 60)}`));
    expect(loose).toEqual([]);
  });
});
