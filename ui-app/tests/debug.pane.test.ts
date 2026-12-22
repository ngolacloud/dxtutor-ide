import { describe, expect, it } from "vitest";
import { bpList, controlBar, gdbStackBlock, localsBlock, paneMessage, paneNote, sessionHead, startBlock, stopCard } from "../src/features/debug/ui/pane-view";
import type { Session, Stop } from "../src/features/debug/domain/session";

/* O markup do pane «Run and Debug» (ui/pane-view.ts), depois da mudança visual de 2026-12-20.
 * Aqui prova-se o que o golden não prova: que as acções (strippadas no golden) estão nos
 * elementos certos, que os botões desligam fora de uma paragem, que nenhum estilo inline
 * voltou, e que NENHUM texto nasce no código (o `t` devolve a chave: um literal no markup
 * apareceria tal e qual). O aspecto fica no golden `pane-stopped-gdb`. */

/** Tradutores de teste: devolvem a chave (e os parâmetros), para um texto à mão saltar à vista. */
const t = ((k: string, p?: Record<string, string | number>) => (p ? `${k}:${Object.values(p).join(",")}` : k)) as never;
const tx = t;

const stop: Stop = { stopped: true, reason: "breakpoint-hit", func: "app::main", file: "/proj/src/main.rs", line: 2, exited: false, exitCode: null };
const session = (over: Partial<Session> = {}): Session => ({
  id: "S1", program: "/proj/target/debug/app", status: "stopped", stop, locals: [{ name: "x", value: "1" }],
  stack: [{ level: 0, func: "app::main", file: "/proj/src/main.rs", line: 2 }], engine: "gdb", ...over,
});
const el = (html: string): HTMLElement => { const d = document.createElement("div"); d.innerHTML = html; return d; };

describe("o pane sem sessão", () => {
  it("o botão principal leva o ícone de «continuar» e os outros só existem no desktop", () => {
    const d = el(startBlock(t, tx, { desktop: false, timeTravel: false }));
    expect(d.querySelector('[data-action="start"] svg')).not.toBeNull();
    expect(d.querySelector(".dbg-start-more")).toBeNull();
    expect(d.querySelector('[data-action="attach"]')).toBeNull();

    const full = el(startBlock(t, tx, { desktop: true, timeTravel: true }));
    expect([...full.querySelectorAll("button")].map((b) => b.getAttribute("data-action")))
      .toEqual(["start", "attach", "dbg-test", "dbg-record-test"]);
    expect(el(startBlock(t, tx, { desktop: true, timeTravel: false })).querySelector('[data-action="dbg-record-test"]')).toBeNull();
  });
});

describe("o cabeçalho e os controlos da sessão", () => {
  it("o ponto e a palavra dizem o estado; o motor fica à direita", () => {
    const stopped = el(sessionHead(t, session(), false));
    expect(stopped.querySelector(".pdot")!.className).toBe("pdot st-stopped");
    expect(stopped.querySelector(".dbg-state")!.textContent).toBe("stateStopped");
    expect(stopped.querySelector(".nm")!.textContent).toBe("app"); // só o nome do programa, não o caminho
    expect(stopped.querySelector(".dbg-engine")!.textContent).toBe("engineGdb");

    expect(el(sessionHead(t, session({ status: "running" }), false)).querySelector(".pdot")!.className).toBe("pdot st-running");
    expect(el(sessionHead(t, session({ status: "starting" }), false)).querySelector(".pdot")!.className).toBe("pdot st-starting");
    /* o `.dbg-engine` é o que o passo `debug` do auto-teste lê no pane */
    expect(el(sessionHead(t, session({ engine: "dap", adapter: "lldb-dap" }), true)).querySelector(".dbg-engine")!.textContent).toBe("engineDap:lldb-dap");
  });

  it("os botões são ícones, com o atalho no título, e só andam com o programa parado", () => {
    const d = el(controlBar(tx, session(), "", ""));
    expect([...d.querySelectorAll("button")].map((b) => b.getAttribute("data-action"))).toEqual(["continue", "step", "step-into", "stop"]);
    expect([...d.querySelectorAll("button")].every((b) => !!b.querySelector("svg"))).toBe(true);
    expect(d.querySelector('[data-action="continue"]')!.getAttribute("title")).toBe("tb-cont (F5)");
    expect(d.querySelector('[data-action="step"]')!.getAttribute("title")).toBe("tb-over (F10)");
    expect(d.querySelector('[data-action="stop"]')!.getAttribute("title")).toBe("tb-stop (Shift+F5)");
    expect(d.querySelectorAll("button[disabled]").length).toBe(0);

    const running = el(controlBar(tx, session({ status: "running" }), "", ""));
    expect([...running.querySelectorAll("button[disabled]")].map((b) => b.getAttribute("data-action"))).toEqual(["continue", "step", "step-into"]);
    expect(running.querySelector('[data-action="stop"]')!.hasAttribute("disabled")).toBe(false); // parar é sempre possível
  });
});

describe("onde parou, as variáveis e a pilha", () => {
  it("o cartão da paragem é conteúdo (não um `.sec-empty`) e leva de volta à linha", () => {
    const gdb = el(stopCard(t, stop, false));
    const card = gdb.querySelector(".dbg-at")!;
    expect(card.getAttribute("data-action")).toBe("open-frame");
    expect(card.getAttribute("data-on")).toBe("/proj/src/main.rs:2");
    expect(card.querySelector(".fn")!.textContent).toBe("app::main");
    expect(card.querySelector(".at")!.textContent).toBe("main.rs:2"); // só o ficheiro, não o caminho
    expect(card.querySelector(".tag")!.textContent).toBe("breakpoint-hit");
    expect(gdb.querySelector(".sec-empty")).toBeNull();
    /* no DAP o clique selecciona o frame 0 (a vista do frame vem do adaptador) */
    const dap = el(stopCard(t, stop, true)).querySelector(".dbg-at")!;
    expect([dap.getAttribute("data-action"), dap.getAttribute("data-on")]).toEqual(["frame", "0"]);
  });

  it("as variáveis contam-se, e sem nenhuma há um vazio de verdade", () => {
    const d = el(localsBlock(t, [{ name: "x", value: "1" }, { name: "y", value: "2" }]));
    expect(d.querySelector(".cnt")!.textContent).toBe("2");
    expect([...d.querySelectorAll(".dv .k")].map((k) => k.textContent)).toEqual(["x", "y"]);
    expect(d.querySelector(".sec-empty")).toBeNull();
    const none = el(localsBlock(t, []));
    expect(none.querySelector(".sec-empty")!.textContent).toBe("noLocals");
  });

  it("a pilha separa a função do ficheiro:linha e abre o frame", () => {
    const d = el(gdbStackBlock(t, [{ level: 0, func: "app::main", file: "/proj/src/main.rs", line: 2 }, { level: 1, func: "std::rt", file: "/rustc/rt.rs", line: 9 }]));
    expect(d.querySelector(".cnt")!.textContent).toBe("2");
    const rows = [...d.querySelectorAll(".dv")];
    expect(rows[0].className).toBe("dv fr top");
    expect(rows[0].querySelector(".k")!.textContent).toBe("app::main");
    expect(rows[0].querySelector(".v")!.textContent).toBe("main.rs:2");
    expect(rows[1].getAttribute("data-on")).toBe("/rustc/rt.rs:9");
  });
});

describe("a lista de breakpoints", () => {
  const rows = [
    { key: "/p/a.rs:5", file: "a.rs", line: "5" },
    { key: "/p/b.rs:9", file: "b.rs", line: "9", meta: { enabled: false, condition: "i == 3" } },
    { key: "/p/c.rs:1", file: "c.rs", line: "1", meta: { enabled: true, logMessage: "i = {i}" } },
  ];

  it("o ponto diz o tipo, o × remove, e o desligado nota-se", () => {
    const d = el(bpList(t, tx, rows));
    expect(d.querySelector(".cnt")!.textContent).toBe("3");
    expect([...d.querySelectorAll(".bpd")].map((b) => b.className)).toEqual(["bpd", "bpd k-cond", "bpd k-log"]);
    expect([...d.querySelectorAll(".scm-row")].map((r) => r.className)).toEqual(["scm-row", "scm-row bp-off", "scm-row"]);
    expect([...d.querySelectorAll('[data-action="bp-del"]')].map((b) => b.getAttribute("data-on"))).toEqual(["/p/a.rs:5", "/p/b.rs:9", "/p/c.rs:1"]);
    expect(d.querySelector(".scm-row")!.getAttribute("data-action")).toBe("open-bp");
    expect(d.querySelector(".pth")!.textContent).toBe("atLine:5");
  });

  it("o × fica à vista por classe, não por estilo inline", () => {
    const d = el(bpList(t, tx, rows));
    expect(d.querySelector(".ra")!.className).toBe("ra on");
    expect(d.innerHTML).not.toContain("style=");
  });

  it("sem nenhum, diz como se põe um; os grupos ficam sob o cabeçalho", () => {
    const none = el(bpList(t, tx, []));
    expect(none.querySelector(".sec-empty")!.innerHTML).toContain("<kbd>F9</kbd>");
    expect(none.querySelector(".cnt")!.textContent).toBe("0");
    const withGroups = el(bpList(t, tx, rows, '<div class="dbg-groups"></div>'));
    expect(withGroups.children[1].className).toBe("dbg-groups");
  });
});

describe("a mensagem e a nota do pane", () => {
  it("a mensagem do motor guarda as mudanças de linha e escapa o HTML", () => {
    const d = el(paneMessage("falhou:\n<b>x</b>"));
    expect(d.querySelector(".dbg-msg")!.textContent).toBe("falhou:\n<b>x</b>");
    expect(d.querySelector(".dbg-msg b")).toBeNull();
    expect(d.innerHTML).not.toContain("style=");
  });

  it("«a arrancar» é uma nota, não um vazio", () => {
    const d = el(paneNote("startingGdb"));
    expect(d.querySelector(".dbg-note")!.textContent).toBe("startingGdb");
    expect(d.querySelector(".sec-empty")).toBeNull();
  });
});
