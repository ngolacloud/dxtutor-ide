// Compositor do Co-Dev (estilo chat do Claude): domínio puro + o DOM do compositor em
// jsdom com um host falso. A delegação de cliques é a da feature (`bindActions`).
import { parseDictationLang } from "../src/features/codev/domain/composer";
import { dictationProblem, installCommand, speechLocale } from "../src/features/codev/domain/dictation";
import { test, expect, beforeEach, vi } from "vitest";
import {
  buildPrompt,
  exportMarkdown,
  filterActions,
  formatSize,
  imageKindOf,
  isTextFile,
  modelLabel,
  effectiveModel,
  nextMode,
  parseEffort,
  SLASH_ACTIONS,
  namedCommand,
  slashActions,
  type Effort,
} from "../src/features/codev/domain/composer";
import { bindActions } from "../src/features/codev/ui/actions";
import type { DictationPort } from "../src/features/codev/application/ports";
import {
  _composerState,
  composerActions,
  composerAsk,
  composerContext,
  composerRunChanged,
  refreshComposer,
  mountComposer,
  resetComposer,
  setAgentCount,
  type ComposerHost,
} from "../src/features/codev/ui/composer";
import type { AcpOffer } from "../src/features/codev/domain/acp-offer";
import { composerText } from "../src/features/codev/ui/composer-messages";
import { layoutStore } from "../src/app/store/layout";

const setLocale = (l: string) => (layoutStore.locale = l);

/* ───── domínio ───── */

test("modelos: nomes curtos, catálogo e ids desconhecidos", () => {
  expect(modelLabel("claude", "claude-opus-5-5")).toBe("Opus 5.5");
  expect(modelLabel("claude", "claude-sonnet-6")).toBe("Sonnet 6");
  expect(modelLabel("gemini", "gemini-2.5-pro")).toBe("Gemini 2.5 Pro");
  expect(modelLabel("ollama", "qwen2.5-coder:14b")).toBe("qwen2.5-coder:14b");
  expect(effectiveModel("gpt-codex")).toBe("gpt-4.1"); // nomes de exemplo do protótipo
  expect(effectiveModel("gemini-pro")).toBe("gemini-2.5-flash");
  expect(effectiveModel("qwen3")).toBe("qwen3");
  expect(parseEffort("max")).toBe("max");
  expect(parseEffort("turbo")).toBe("high");
  expect(parseEffort(null)).toBe("high");
});

test("modos: Shift+Tab percorre Manual → Assistido → Plano → Auto → Manual", () => {
  expect(nextMode("manual")).toBe("assist");
  expect(nextMode("assist")).toBe("plan");
  expect(nextMode("plan")).toBe("auto");
  expect(nextMode("auto")).toBe("manual");
});

test("menu «/»: filtra sem acentos, pelo grupo e pelo atalho", () => {
  const text = (a: (typeof SLASH_ACTIONS)[number]) => ({ label: composerText(`act_${a.id}`), group: composerText(`group_${a.group}`) });
  const ids = (q: string) => filterActions(slashActions("ptAO"), q, text).map((a) => a.id);
  expect(ids("")).toHaveLength(SLASH_ACTIONS.length);
  expect(ids("esforco")).toEqual(["effort"]);
  expect(ids("/reverter")).toEqual(["rewind"]);
  expect(ids("/revert")).toEqual(["rewind"]); // the name in the other language finds it too
  expect(ids("/resume")).toEqual(["resume"]);
  expect(ids("modelo")).toEqual(["model", "effort"]);
  expect(ids("zzz")).toEqual([]);
});

test("anexos: menções e ficheiros entram no pedido; comandos «/» vão sozinhos", () => {
  const atts = [
    { id: "1", kind: "mention" as const, name: "lexer.rs", path: "src/lexer.rs" },
    { id: "2", kind: "file" as const, name: 'notas "v2".md', content: "- corrigir tokens", size: 17 },
  ];
  const p = buildPrompt("  revê isto  ", atts);
  expect(p).toBe(
    'revê isto\n\nFicheiros mencionados (lê-os antes de responder): src/lexer.rs\n\n<anexo nome="notas \'v2\'.md">\n- corrigir tokens\n</anexo>',
  );
  expect(buildPrompt("/test", atts)).toBe("/test");
  expect(buildPrompt("olá", [])).toBe("olá");
  expect(formatSize(512)).toBe("512 B");
  expect(formatSize(2048)).toBe("2.0 KB");
  expect(isTextFile("main.rs", "")).toBe(true);
  expect(isTextFile("Dockerfile", "")).toBe(true);
  expect(isTextFile("foto.png", "image/png")).toBe(false);
  expect(exportMarkdown("C", [{ who: "tu", text: "olá " }], "hoje")).toBe("# C\n\n_hoje_\n\n### tu\n\nolá\n");
});

/* ───── DOM do compositor ───── */

function setup() {
  document.body.innerHTML = '<div id="ag-compose"><textarea id="ag-input"></textarea></div>';
  const sent: string[] = [];
  const sentImages: Array<Array<{ name: string; data: string }>> = [];
  const toasts: string[] = [];
  const dictLang = { v: "pt" };
  const dict = { ready: true, recording: false, text: "olá mundo", calls: [] as string[], fail: null as unknown, gate: undefined as Promise<void> | undefined };
  const dictation: DictationPort = {
    available: () => true,
    status: async () => ({ ready: dict.ready, binary: "/b/whisper-cli", model: "/m/ggml-small.bin", recorder: "pw-record", missing: dict.ready ? [] : ["whisper", "model"], recording: dict.recording, device: 1, os: "macos" }),
    start: async () => {
      dict.calls.push("start");
      if (dict.fail) throw dict.fail;
      await dict.gate;
      dict.recording = true;
    },
    stop: async (lang) => {
      dict.calls.push("stop:" + lang);
      dict.recording = false;
      return dict.text;
    },
    cancel: async () => {
      dict.calls.push("cancel");
      dict.recording = false;
    },
  };
  const state = { running: false, mode: "assist", provider: "claude", model: "claude-opus-5-5", effort: "high" as Effort, ctx: true, web: false };
  const host: ComposerHost = {
    send: (q, images) => {
      sent.push(q);
      sentImages.push(images ?? []);
    },
    stop: () => sent.push("<stop>"),
    running: () => state.running,
    mode: () => state.mode,
    setMode: (m) => (state.mode = m),
    provider: () => state.provider,
    model: () => state.model,
    providers: () => [
      { key: "claude", name: "Claude", model: state.provider === "claude" ? state.model : "claude-opus-5-5", on: true },
      { key: "gemini", name: "Gemini", model: "gemini-pro", on: true },
      { key: "ollama", name: "Ollama", model: state.provider === "ollama" ? state.model : "qwen2.5-coder:14b", on: true },
      ...(state.provider === "gateway" ? [{ key: "gateway", name: "Gateway", model: state.model, on: true }] : []),
    ],
    selectModel: (p, m) => {
      state.provider = p;
      state.model = m;
    },
    effort: () => state.effort,
    setEffort: (e) => (state.effort = e),
    ctxOn: () => state.ctx,
    toggleCtx: () => (state.ctx = !state.ctx),
    webSearch: () => state.web,
    setWebSearch: (on) => (state.web = on),
    projectFiles: () => ["src/lexer.rs"],
    palette: (_ph, items) => items[0].run(),
    newChat: () => sent.push("<new>"),
    exportConversation: () => sent.push("<export>"),
    toast: (m) => toasts.push(m),
    speech: () => null,
    pickPersona: () => sent.push("<persona>"),
    refreshPersona: () => undefined,
    openModelSettings: () => sent.push("<settings>"),
    switchProvider: () => sent.push("<providers>"),
    dictation: () => dictation,
    dictationLang: () => dictLang.v,
    setDictationLang: (l) => (dictLang.v = l),
    localModels: async (p?: string) => (p === "gateway" ? ["support-chat", "code-review"] : ["llama3.1:8b", "qwen2.5-coder:14b"]),
  };
  resetComposer();
  mountComposer(host);
  bindActions(composerActions());
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
  const type = (v: string) => {
    const i = $<HTMLTextAreaElement>("#ag-input");
    i.value = v;
    i.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const enter = (shiftKey = false) =>
    $("#ag-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey, bubbles: true }));
  const click = (s: string) => $(s).dispatchEvent(new MouseEvent("click", { bubbles: true }));
  return { host, state, sent, sentImages, toasts, dict, dictLang, $, type, enter, click };
}

beforeEach(() => {
  setLocale("ptAO"); // os textos têm chave: estes testes lêem-nos em português
  document.body.innerHTML = "";
});

test("barra: modelo + esforço, modo, agentes; Enter envia e Shift+Enter não", () => {
  const t = setup();
  expect(t.$("#cc-model").textContent).toBe("Opus 5.5 Alto");
  expect(t.$("#cc-mode").textContent).toBe("Assistido");
  expect(t.$("#cc-agents .cc-agl").textContent).toBe("0 agentes");
  expect(t.$("#pill-ctx").hidden).toBe(true); // sem ficheiro aberto não há chip de contexto
  expect(t.$("#cc-atts").hidden).toBe(true);
  composerContext("lexer.rs");
  expect(t.$("#cc-atts").hidden).toBe(false);
  t.click("#pill-ctx");
  expect(t.state.ctx).toBe(false);
  composerContext(null);
  expect(t.$("#cc-atts").hidden).toBe(true);
  expect(t.$(".comp-bar")).not.toBeNull(); // o app.ts põe aqui o #pill-agent
  t.type("olá");
  t.enter(true);
  expect(t.sent).toEqual([]);
  t.enter();
  expect(t.sent).toEqual(["olá"]);
  expect(t.$<HTMLTextAreaElement>("#ag-input").value).toBe("");
});

test("a trabalhar: o botão pára, Enter põe na fila e a fila sai no fim da execução", async () => {
  const t = setup();
  t.state.running = true;
  composerRunChanged(true);
  expect(t.$("#cc-send").classList.contains("stop")).toBe(true);
  expect(t.$<HTMLTextAreaElement>("#ag-input").placeholder).toBe("Põe outra mensagem na fila…");
  t.type("e depois os testes");
  t.enter();
  expect(t.sent).toEqual([]);
  expect(t.$("#cc-queue").textContent).toBe("1 na fila");
  t.click("#cc-send");
  expect(t.sent).toEqual(["<stop>"]);
  t.state.running = false;
  composerRunChanged(false);
  await new Promise((r) => setTimeout(r, 0));
  expect(t.sent).toEqual(["<stop>", "e depois os testes"]);
  expect(t.$("#cc-queue").hidden).toBe(true);
});

test("H7: a trabalhar, uma mensagem entra no turno em curso; um /comando ou uma recusa vão para a fila", async () => {
  const t = setup();
  const taken: string[] = [];
  let accept = true;
  t.host.interject = async (q) => {
    taken.push(q);
    return accept;
  };
  t.state.running = true;
  composerRunChanged(true);
  expect(t.$<HTMLTextAreaElement>("#ag-input").placeholder).toMatch(/entra no turno em curso/);
  t.type("usa tabs, não espaços");
  t.enter();
  await new Promise((r) => setTimeout(r, 0));
  expect(taken).toEqual(["usa tabs, não espaços"]);
  expect(t.$("#cc-queue").hidden).toBe(true);
  t.type("/compact");
  t.enter();
  await new Promise((r) => setTimeout(r, 0));
  expect(taken.length).toBe(1);
  expect(t.$("#cc-queue").textContent).toBe("1 na fila");
  accept = false; // the turn had just ended: it waits for the next one
  t.type("e os testes");
  t.enter();
  await new Promise((r) => setTimeout(r, 0));
  expect(t.$("#cc-queue").textContent).toBe("2 na fila");
  t.state.running = false;
  composerRunChanged(false);
  await new Promise((r) => setTimeout(r, 0));
  expect(t.sent).toEqual(["/compact"]);
});

test("um agente que não aceita mensagens a meio do turno: a caixa diz que ficam na fila, e é para lá que vão", async () => {
  const t = setup();
  t.host.interject = async () => false;
  t.host.takesMessages = () => false;
  t.state.running = true;
  composerRunChanged(true);
  expect(t.$<HTMLTextAreaElement>("#ag-input").placeholder).toBe("Põe outra mensagem na fila…");
  expect(t.$("#ag-input").title).toBe("");
  t.type("e os testes");
  t.enter();
  await new Promise((r) => setTimeout(r, 0));
  expect(t.$("#cc-queue").textContent).toBe("1 na fila");
  t.state.running = false;
  composerRunChanged(false);
  await new Promise((r) => setTimeout(r, 0));
  expect(t.sent).toEqual(["e os testes"]);
});

test("modos: o menu muda o modo de aprovação; Plano envia a próxima mensagem com /plano", () => {
  const t = setup();
  t.click("#cc-mode");
  expect(t.$("#cc-pop").hidden).toBe(false);
  expect(t.$("#cc-pop").textContent).toContain("Explora o código só com leitura");
  t.click('[data-action="cc-mode"][data-on="auto"]');
  expect(t.state.mode).toBe("auto");
  expect(t.$("#cc-pop").hidden).toBe(true);
  // Shift+Tab: auto → manual
  t.$("#ag-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }));
  expect(t.state.mode).toBe("manual");
  t.click("#cc-mode");
  t.click('[data-action="cc-mode"][data-on="plan"]');
  expect(t.$("#cc-mode").textContent).toBe("Plano");
  t.type("paginação na API");
  t.enter();
  expect(t.sent).toEqual(["/plano paginação na API"]);
  expect(t.$("#cc-mode").textContent).toBe("Manual"); // o Plano vale para uma mensagem
});

test("modelo e esforço: escolher no popover; provedor desligado não muda", () => {
  const t = setup();
  t.click("#cc-model");
  expect(t.$("#cc-pop").textContent).toContain("Modelos Claude");
  t.click('[data-action="cc-effort"][data-on="max"]');
  expect(t.state.effort).toBe("max");
  expect(t.$("#cc-model").textContent).toBe("Opus 5.5 Máximo");
  // perfil Claude: só os modelos do Claude; os outros provedores ficam numa entrada à parte
  expect(document.querySelector('[data-on="ollama|qwen2.5-coder:14b"]')).toBeNull();
  t.click('[data-action="cc-model"][data-on="claude|claude-sonnet-5-5"]');
  expect(t.state.model).toBe("claude-sonnet-5-5");
  expect(t.$("#cc-pop").hidden).toBe(true);
  t.click("#cc-model");
  t.click('[data-action="cc-do"][data-on="providers"]');
  expect(t.sent).toContain("<providers>");
});

/* ───── «/» na caixa: o menu, as setas, a etiqueta (2026-12-26) ───── */

const press = (t: ReturnType<typeof setup>, key: string, o: KeyboardEventInit = {}) => {
  const ev = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...o });
  t.$("#ag-input").dispatchEvent(ev);
  return ev;
};
const boxOf = (t: ReturnType<typeof setup>) => t.$<HTMLTextAreaElement>("#ag-input").value;
const tagOf = (t: ReturnType<typeof setup>) => (t.$("#cc-tag").hidden ? null : t.$("#cc-tag b").textContent);
const rowsOf = () => Array.from(document.querySelectorAll<HTMLElement>("#cc-pop .cc-it"));
const selOf = () => document.querySelector<HTMLElement>("#cc-pop .cc-it.sel")?.dataset.on;

test("«/»: fica na caixa, escrever filtra, Enter põe o comando como etiqueta e outro Enter corre-o", () => {
  const t = setup();
  t.type("/");
  expect(t.$("#cc-pop").hidden).toBe(false);
  expect(boxOf(t)).toBe("/");
  expect(rowsOf()).toHaveLength(SLASH_ACTIONS.length);
  t.type("/rever"); // em português, «Reverter ficheiros»; o comando é o /reverter
  expect(t.$("#cc-pop .cc-list").textContent).toContain("Reverter ficheiros");
  expect(press(t, "Enter").defaultPrevented).toBe(true);
  expect(t.sent).toEqual([]);
  expect(tagOf(t)).toBe("/reverter");
  expect(boxOf(t)).toBe("");
  expect(t.$("#cc-pop").hidden).toBe(true);
  t.enter();
  expect(t.sent).toEqual(["/reverter"]);
  expect(tagOf(t)).toBeNull();
});

test("«/»: as setas passam por todas as linhas, à vista, e Enter faz a que está realçada", () => {
  const seen: string[] = [];
  const proto = Element.prototype as unknown as { scrollIntoView?: () => void };
  const before = proto.scrollIntoView;
  proto.scrollIntoView = function (this: HTMLElement) { seen.push(this.dataset.on!); };
  try {
    const t = setup();
    t.type("/");
    const all = rowsOf().map((r) => r.dataset.on!);
    const walked = all.map((_, i) => { if (i) press(t, "ArrowDown"); return selOf(); });
    expect(walked).toEqual(all); // antes, a linha do esforço deixava as seguintes trocadas por uma
    expect(seen.slice(-all.length)).toEqual(all);
    press(t, "ArrowDown");
    expect(selOf()).toBe(all[0]);
    press(t, "ArrowUp");
    expect(selOf()).toBe(all[all.length - 1]);
    while (selOf() !== "test") press(t, "ArrowUp");
    press(t, "Enter");
    expect(tagOf(t)).toBe("/test");
  } finally {
    proto.scrollIntoView = before;
  }
});

test("«/»: Tab também aceita; os argumentos seguem a etiqueta; Backspace no início tira-a", () => {
  const t = setup();
  t.type("/deb");
  expect(selOf()).toBe("debug");
  expect(press(t, "Tab").defaultPrevented).toBe(true);
  expect(tagOf(t)).toBe("/debug");
  expect(t.$<HTMLTextAreaElement>("#ag-input").placeholder).toBe("Escreve o que vem a seguir, ou carrega em Enter…");
  t.type("/usr/bin não existe"); // nos argumentos, uma «/» é só texto
  expect(t.$("#cc-pop").hidden).toBe(true);
  t.enter();
  expect(t.sent).toEqual(["/debug /usr/bin não existe"]);
  t.type("/deb");
  press(t, "Enter");
  t.type("o ping");
  const i = t.$<HTMLTextAreaElement>("#ag-input");
  expect(press(t, "Backspace").defaultPrevented).toBe(false); // apaga uma letra
  i.setSelectionRange(0, 0);
  expect(press(t, "Backspace").defaultPrevented).toBe(true);
  expect(tagOf(t)).toBeNull();
  expect(boxOf(t)).toBe("o ping");
});

test("«/»: Esc fecha e deixa o que se escreveu; só volta a abrir com outra «/»", () => {
  const t = setup();
  t.type("/te");
  press(t, "Escape");
  expect(t.$("#cc-pop").hidden).toBe(true);
  expect(boxOf(t)).toBe("/te");
  t.type("/tes");
  expect(t.$("#cc-pop").hidden).toBe(true);
  t.type("");
  t.type("/");
  expect(t.$("#cc-pop").hidden).toBe(false);
  t.type("/usr/bin"); // nenhum comando: é texto, o Enter envia-o
  expect(t.$("#cc-pop").hidden).toBe(true);
  t.enter();
  expect(t.sent).toEqual(["/usr/bin"]);
});

test("«/»: um comando escrito por inteiro, com um espaço ou colado, passa a etiqueta", () => {
  const t = setup();
  t.type("/plano ");
  expect(tagOf(t)).toBe("/plano");
  expect(boxOf(t)).toBe("");
  t.click('[data-action="cc-untag"]');
  expect(tagOf(t)).toBeNull();
  t.type("/debug o ping\npára");
  expect([tagOf(t), boxOf(t)]).toEqual(["/debug", "o ping\npára"]);
  t.enter();
  expect(t.sent).toEqual(["/debug o ping\npára"]);
  t.type("/nada disto");
  expect(tagOf(t)).toBeNull();
});

test("«/»: o botão abre o mesmo menu; o que já estava escrito são os argumentos, e fechar deixa-o como estava", () => {
  const t = setup();
  t.type("o ping pára");
  t.click("#cc-slash");
  expect(boxOf(t)).toBe("/o ping pára");
  press(t, "Escape");
  expect(boxOf(t)).toBe("o ping pára");
  t.click("#cc-slash");
  t.click("#cc-slash");
  expect(boxOf(t)).toBe("o ping pára");
  t.click("#cc-slash");
  t.click('#cc-pop [data-on="debug"]');
  expect([tagOf(t), boxOf(t)]).toEqual(["/debug", "o ping pára"]);
  // uma acção que não é um comando faz-se logo, e a «/» sai da caixa
  t.click("#cc-slash");
  t.click('#cc-pop [data-on="clear"]');
  expect(t.sent).toEqual(["<new>"]);
  expect(boxOf(t)).toBe("o ping pára");
  t.click("#cc-slash");
  t.click("#cc-send"); // enviar com o menu aberto: a «/» do botão não vai
  expect(t.sent[1]).toBe("/debug o ping pára");
});

test("«/»: a etiqueta sobrevive a uma remontagem e sai com uma conversa nova; `codev.ask` com um comando põe-na", () => {
  const t = setup();
  composerAsk("/debug o teste falha", [], false);
  expect([tagOf(t), boxOf(t)]).toEqual(["/debug", "o teste falha"]);
  mountComposer(t.host);
  expect([tagOf(t), boxOf(t)]).toEqual(["/debug", "o teste falha"]);
  resetComposer();
  expect(tagOf(t)).toBeNull();
  composerAsk("/backlog ", [], false);
  expect([tagOf(t), boxOf(t)]).toEqual(["/backlog", ""]);
});

test("anexos: mencionar ficheiro do projecto vira chip e entra no pedido; × remove", () => {
  const t = setup();
  t.click("#cc-plus");
  t.click('[data-action="cc-do"][data-on="mention"]');
  expect(t.$("#cc-atts").hidden).toBe(false);
  expect(t.$("#cc-atts").textContent).toContain("lexer.rs");
  t.type("explica");
  t.enter();
  expect(t.sent[0]).toBe("explica\n\nFicheiros mencionados (lê-os antes de responder): src/lexer.rs");
  expect(_composerState().attachments).toHaveLength(0);
  t.click("#cc-plus");
  t.click('[data-action="cc-do"][data-on="mention"]');
  t.click('[data-action="cc-unattach"]');
  expect(t.$("#cc-atts").hidden).toBe(true);
});

test("H7: a pesquisa na web liga-se no «+» só com o Claude, e diz que vale para as conversas novas", () => {
  const t = setup();
  t.click("#cc-plus");
  const row = () => t.$('[data-action="cc-web"]');
  expect(row().textContent).toContain("Pesquisa na web");
  expect(row().textContent).toContain("US$ 0,01");
  t.click('[data-action="cc-web"]');
  expect(t.state.web).toBe(true);
  expect(t.toasts.at(-1)).toContain("conversas novas");
  // o menu redesenha-se com a caixa marcada
  expect(row().querySelector(".cc-ok")).not.toBeNull();
  t.click('[data-action="cc-web"]');
  expect(t.state.web).toBe(false);
  // os outros fornecedores não têm a ferramenta do servidor: nada a ligar
  t.state.provider = "gemini";
  t.click("#cc-plus");
  t.click("#cc-plus");
  expect(row()).toBeNull();
});

test("agentes: o chip conta os que trabalham agora e abre o mapa de agentes", () => {
  const t = setup();
  expect(t.$("#cc-agents .cc-agl").textContent).toBe("0 agentes");
  setAgentCount(2);
  expect(t.$("#cc-agents .cc-agl").textContent).toBe("2 agentes");
  expect(t.$("#cc-agents .cc-dot").classList.contains("live")).toBe(true);
  setAgentCount(1);
  expect(t.$("#cc-agents .cc-agl").textContent).toBe("1 agente");
  // o clique é do mapa (ui/agent-map-view.ts), não um popover do compositor
  expect(t.$("#cc-agents").dataset.action).toBe("agmap-open");
  setAgentCount(0);
  expect(t.$("#cc-agents .cc-agl").textContent).toBe("0 agentes");
  expect(_composerState().agentCount).toBe(0);
});


/* ───── o chat do Claude é o padrão para todos os provedores ───── */

const flush = () => new Promise((r) => setTimeout(r, 0));

test("trocar de provedor mantém a disposição; a lista só tem os modelos desse provedor", () => {
  const t = setup();
  t.type("rever o lexer");
  t.state.provider = "gemini";
  t.state.model = "gemini-pro"; // nome de exemplo do protótipo → o modelo por omissão
  refreshComposer();
  expect(t.$<HTMLTextAreaElement>("#ag-input").value).toBe("rever o lexer");
  for (const id of ["#cc-plus", "#cc-slash", "#cc-agents", "#cc-mode", "#pill-agent"]) expect(t.$(id)).not.toBeNull();
  expect(t.$("#cc-model").textContent).toBe("Gemini 2.5 Flash"); // sem esforço: só o Claude o usa
  t.click("#cc-model");
  const pop = t.$("#cc-pop").textContent!;
  expect(pop).toContain("Modelos Gemini");
  expect(pop).toContain("Gemini 2.5 Pro");
  expect(pop).not.toContain("Opus");
  expect(pop).not.toContain("GPT-4.1");
  expect(pop).not.toContain("Esforço");
  t.click('[data-action="cc-do"][data-on="settings"]');
  expect(t.sent).toContain("<settings>");
});

test("Ollama: a lista são os modelos instalados no servidor local", async () => {
  const t = setup();
  t.state.provider = "ollama";
  t.state.model = "qwen2.5-coder:14b";
  refreshComposer();
  t.click("#cc-model");
  await flush();
  const pop = t.$("#cc-pop").textContent!;
  expect(pop).toContain("llama3.1:8b");
  expect(pop).toContain("Instalado no Ollama");
  // the effort reaches Ollama too: the lowest one turns the model's thinking off
  expect(pop).toContain("Esforço");
  expect(t.$("#cc-pop").querySelectorAll('[data-action="cc-effort"]')).toHaveLength(5);
  t.click('[data-action="cc-model"][data-on="ollama|llama3.1:8b"]');
  expect(t.state.model).toBe("llama3.1:8b");
});

test("gateway da organização: a lista são as rotas que a chave pode usar; sem rotas, diz onde ver", async () => {
  const t = setup();
  t.state.provider = "gateway";
  t.state.model = "";
  refreshComposer();
  t.click("#cc-model");
  await flush();
  const pop = t.$("#cc-pop").textContent!;
  expect(pop).toContain("support-chat");
  expect(pop).toContain("Rota do gateway");
  expect(pop).not.toContain("llama3.1:8b");
  t.click('[data-action="cc-model"][data-on="gateway|code-review"]');
  expect(t.state.provider).toBe("gateway");
  expect(t.state.model).toBe("code-review");
});

test("microfone (whisper.cpp): grava, pára, transcreve para o cursor; Esc cancela; por configurar avisa", async () => {
  const t = setup();
  t.type("explica");
  t.click("#cc-mic");
  await flush();
  expect(t.dict.calls).toEqual(["start"]);
  expect(t.$("#cc-mic").classList.contains("rec")).toBe(true);
  expect(t.$<HTMLTextAreaElement>("#ag-input").placeholder).toBe("A ouvir… Enter ou o microfone termina, Esc deita fora");
  t.click("#cc-mic");
  await flush();
  await flush();
  expect(t.dict.calls).toEqual(["start", "stop:pt"]);
  expect(t.$<HTMLTextAreaElement>("#ag-input").value).toBe("explica olá mundo");
  expect(t.$("#cc-mic").classList.contains("rec")).toBe(false);
  // Esc durante a gravação deita fora
  t.click("#cc-mic");
  await flush();
  t.$("#ag-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(t.dict.calls.at(-1)).toBe("cancel");
  expect(t.$("#cc-mic").classList.contains("rec")).toBe(false);
  // transcrição vazia → aviso
  t.dict.text = "";
  t.click("#cc-mic");
  await flush();
  t.click("#cc-mic");
  await flush();
  await flush();
  expect(t.$("#cc-note").textContent).toContain("Não percebi nada");
  // sem whisper/modelo: uma nota que fica, com o comando de cada peça, e não grava
  t.dict.ready = false;
  const n = t.dict.calls.length;
  t.click("#cc-mic");
  await flush();
  expect([...document.querySelectorAll("#cc-note code")].map((c) => c.textContent!.split(" ").slice(0, 3).join(" "))).toEqual(["brew install whisper-cpp", "curl -fL --create-dirs"]);
  expect(t.dict.calls.length).toBe(n);
  t.click('[data-action="cc-note-close"]');
  expect(document.querySelector("#cc-note")).toBeNull();
});

test("microfone: dois cliques seguidos começam uma só gravação; Esc enquanto arranca cancela-a", async () => {
  const t = setup();
  let open!: () => void;
  t.dict.gate = new Promise<void>((r) => (open = r));
  t.click("#cc-mic");
  t.click("#cc-mic");
  await flush();
  expect(t.dict.calls).toEqual(["start"]);
  t.$("#ag-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  open();
  await flush();
  await flush();
  expect(t.dict.calls).toEqual(["start", "cancel"]);
  expect(t.$("#cc-mic").classList.contains("rec")).toBe(false);
});

test("microfone: Enter acaba o ditado sem enviar, e o foco está na caixa para o Esc valer", async () => {
  const t = setup();
  t.click("#cc-mic");
  await flush();
  expect(document.activeElement).toBe(t.$("#ag-input"));
  t.enter();
  await flush();
  await flush();
  expect(t.dict.calls).toEqual(["start", "stop:pt"]);
  expect(t.sent).toEqual([]);
  expect(t.$<HTMLTextAreaElement>("#ag-input").value).toBe("olá mundo");
  t.enter();
  expect(t.sent).toEqual(["olá mundo"]);
});

test("microfone: o que correu mal fica escrito na caixa, na língua da interface, até voltar a ditar", async () => {
  const t = setup();
  t.dict.fail = "DICTATION:recorder:no such device";
  t.click("#cc-mic");
  await flush();
  expect(t.$("#cc-note").textContent).toMatch(/O gravador parou.*Microfone.*\(no such device\)/s);
  t.dict.fail = null;
  t.click("#cc-mic");
  await flush();
  expect(document.querySelector("#cc-note")).toBeNull();
  expect(t.$("#cc-mic").classList.contains("rec")).toBe(true);
  t.$("#ag-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
});

test("ditado: os códigos do backend, os comandos por sistema e a língua do reconhecimento do browser", () => {
  expect(dictationProblem("DICTATION:silent")).toEqual({ code: "silent", detail: "" });
  expect(dictationProblem("DICTATION:whisper:bad: model")).toEqual({ code: "whisper", detail: "bad: model" });
  expect(dictationProblem("DICTATION:nova")).toEqual({ code: "other", detail: "DICTATION:nova" });
  expect(installCommand("recorder", "macos")).toBe("brew install ffmpeg");
  expect(installCommand("whisper", "linux")).toBe("scripts/setup-whisper.sh");
  expect(installCommand("model", "macos")).toContain("~/.local/share/dxtutor/whisper/ggml-");
  expect(["pt", "en", "auto"].map(speechLocale)).toEqual(["pt-PT", "en-US", ""]);
});

test("língua do ditado: português por omissão, escolhida no «/», vai ao whisper", async () => {
  const t = setup();
  expect(t.$("#cc-mic").title).toBe("Ditar (voz) — Português");
  t.type("/");
  expect(t.$("#cc-pop .cc-list").textContent).toContain("Língua do ditado…Português");
  t.click('[data-action="cc-do"][data-on="dictlang"]'); // a palette falsa escolhe a 1.ª (Português)
  t.dictLang.v = "en";
  refreshComposer();
  expect(t.$("#cc-mic").title).toBe("Ditar (voz) — English");
  t.click("#cc-mic");
  await flush();
  t.click("#cc-mic");
  await flush();
  await flush();
  expect(t.dict.calls.at(-1)).toBe("stop:en");
});

test("RF-G07: Esc na caixa pára o Co-Dev a correr; parado, não faz nada", () => {
  const t = setup();
  const esc = () => t.$("#ag-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  esc();
  expect(t.sent).toEqual([]);
  t.state.running = true;
  esc();
  expect(t.sent).toEqual(["<stop>"]);
});

test("RF-S02: velocidades de escrita; 400 caracteres a Normal levam 10 s (±10%)", async () => {
  const { paceCps, WRITE_PACES } = await import("../src/features/codev/domain/composer");
  const { initialOverlay, reduceOverlay, revealStep, activeHunk } = await import("../src/features/codev/domain/hunk-overlay");
  expect(WRITE_PACES.map((p) => composerText(`pace_${p.id}`))).toEqual(["Lento", "Normal", "Rápido", "Instantâneo"]);
  expect([paceCps("slow"), paceCps("normal"), paceCps("fast"), paceCps(undefined)]).toEqual([20, 40, 120, 40]);
  // the overlay ticks every 50 ms with pace × 0.05 characters (application/hunk-review.ts)
  let s = initialOverlay();
  s = reduceOverlay(s, { kind: "hunk_start", hunk: "c:1", call: "c", path: "a.rs", op: "insert", range: { start: 1, end: 0 }, base: null, old: "" });
  s = reduceOverlay(s, { kind: "hunk_chunk", hunk: "c:1", text: "x".repeat(400) });
  let ticks = 0;
  while ((activeHunk(s)?.shown ?? 400) < 400 && ticks < 10_000) {
    s = revealStep(s, (paceCps("normal") * 50) / 1000);
    ticks++;
  }
  const seconds = (ticks * 50) / 1000;
  expect(seconds).toBeGreaterThanOrEqual(9);
  expect(seconds).toBeLessThanOrEqual(11);
});

test("RF-S02: o menu «/» muda a velocidade de escrita", () => {
  const t = setup();
  let pace = "normal";
  t.host.writePace = () => pace;
  t.host.setWritePace = (id) => (pace = id);
  t.type("/velocidade");
  expect(t.$("#cc-pop .cc-list").textContent).toContain("Velocidade de escrita no editor");
  t.enter();
  expect(boxOf(t)).toBe("");
  expect(pace).toBe("slow"); // the palette in the test harness runs the first item
});

test("H7: «Contexto longo» só com o Claude num modelo de 1M; liga e desliga", () => {
  const t = setup();
  let long = false;
  t.host.longContext = () => long;
  t.host.setLongContext = (on) => (long = on);
  t.click("#cc-plus");
  expect(t.$('[data-action="cc-long"]').textContent).toContain("Contexto longo (1M)");
  expect(t.$('[data-action="cc-long"] .cc-ok')).toBeNull();
  t.click('[data-action="cc-long"]');
  expect(long).toBe(true);
  expect(t.$('[data-action="cc-long"] .cc-ok')).not.toBeNull(); // the menu redraws with the check
  t.click("#cc-plus");
  // a 200K Claude model and another provider: no switch (the backend would ignore it anyway)
  t.state.model = "claude-haiku-4-5";
  t.click("#cc-plus");
  expect(t.$('[data-action="cc-long"]')).toBeNull();
  t.click("#cc-plus");
  t.state.provider = "gemini";
  t.state.model = "gemini-2.5-flash";
  t.click("#cc-plus");
  expect(t.$('[data-action="cc-long"]')).toBeNull();
});

test("«Sub-agentes leves» só com um fornecedor que tem modelo leve; liga e desliga", () => {
  const t = setup();
  let light = true;
  t.host.lightSubagents = () => light;
  t.host.setLightSubagents = (on) => (light = on);
  t.click("#cc-plus");
  expect(t.$('[data-action="cc-light"]').textContent).toContain("Sub-agentes leves");
  expect(t.$('[data-action="cc-light"] .cc-ok')).not.toBeNull(); // on by default
  t.click('[data-action="cc-light"]');
  expect(light).toBe(false);
  expect(t.$('[data-action="cc-light"] .cc-ok')).toBeNull();
  t.click("#cc-plus");
  t.state.provider = "gemini";
  t.state.model = "gemini-2.5-pro";
  t.click("#cc-plus");
  expect(t.$('[data-action="cc-light"]')).not.toBeNull();
  t.click("#cc-plus");
  t.state.provider = "ollama"; // the same model would run them: no switch
  t.click("#cc-plus");
  expect(t.$('[data-action="cc-light"]')).toBeNull();
});

/* ───── H5c: images ───── */

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 1]);

function paste(t: ReturnType<typeof setup>, files: File[]): void {
  const ev = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "clipboardData", { value: { files } });
  t.$("#ag-input").dispatchEvent(ev);
}
/** Espera que as imagens coladas fiquem anexadas: a leitura (FileReader) demora o que a máquina demorar, nunca um tempo fixo. */
const attached = (...names: string[]) =>
  vi.waitFor(() => expect(_composerState().attachments.map((a) => [a.kind, a.name])).toEqual(names.map((n) => ["image", n])), { timeout: 4000, interval: 5 });

test("imagens: colar uma captura anexa-a; segue com a mensagem, à parte do texto", async () => {
  const t = setup();
  paste(t, [new File([PNG], "ecra.png", { type: "image/png" })]);
  await attached("ecra.png");
  expect(t.$("#cc-atts").textContent).toContain("ecra.png");
  t.type("o que falha aqui?");
  t.enter();
  expect(t.sent).toEqual(["o que falha aqui?"]); // the text does not carry the bytes
  expect(t.sentImages[0]).toEqual([{ name: "ecra.png", data: "iVBORw0KGgoAAQ==" }]);
  expect(_composerState().attachments).toHaveLength(0);
});

test("imagens: só PNG/JPEG/GIF/WebP até 3,75 MB; com o Co-Dev a trabalhar esperam; um /comando não as leva", async () => {
  const t = setup();
  paste(t, [new File([new Uint8Array(10)], "x.bmp", { type: "image/bmp" })]);
  paste(t, [new File([new Uint8Array(3_750_001)], "big.png", { type: "image/png" })]);
  await vi.waitFor(() => expect(t.toasts.join(" | ")).toMatch(/x\.bmp.*PNG.*\| big\.png/), { timeout: 4000, interval: 5 });
  expect(_composerState().attachments).toHaveLength(0);
  paste(t, [new File([PNG], "a.png", { type: "image/png" })]);
  await attached("a.png"); // e só ela: as duas recusadas não entraram entretanto
  t.state.running = true;
  t.type("vê isto");
  t.enter();
  expect(t.sent).toEqual([]); // nothing queued: the images wait for a turn of their own
  expect(_composerState().attachments).toHaveLength(1);
  expect(t.$<HTMLTextAreaElement>("#ag-input").value).toBe("vê isto");
  t.state.running = false;
  t.type("/test");
  t.enter(); // the tag
  t.enter();
  expect(t.sent).toEqual(["/test"]);
  expect(t.sentImages[0]).toEqual([]);
  expect(_composerState().attachments).toHaveLength(1); // still attached for the next message
});

test("imagens: o tipo lê-se dos bytes (base64), nunca do nome", () => {
  expect(imageKindOf("iVBORw0KGgoAAQ==")).toBe("png");
  expect(imageKindOf("/9j/4AAQSkZJRg==")).toBe("jpeg");
  expect(imageKindOf("R0lGODlhAQABAA==")).toBe("gif");
  expect(imageKindOf("R0lGODdhAQABAA==")).toBe("gif");
  expect(imageKindOf(btoa("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
  expect(imageKindOf(btoa("RIFF\0\0\0\0WAVEfmt "))).toBeNull();
  expect(imageKindOf(btoa("<svg/>"))).toBeNull();
  expect(imageKindOf("")).toBeNull();
});

test("imagens: uma imagem entregue por outra feature (a captura da pré-visualização) entra com as mesmas regras", async () => {
  const t = setup();
  _composerState().attachments.splice(0); // o teste anterior deixa uma imagem anexada de propósito
  composerAsk("", [{ kind: "screenshot", label: "localhost:3000 · 640×400", text: "Captura" }], false, [
    { name: "preview-localhost-3000-640x400.png", data: "iVBORw0KGgoAAQ==", size: 10 },
    { name: "fake.png", data: btoa("<svg/>"), size: 6 },
    { name: "big.png", data: "iVBORw0KGgoAAQ==", size: 3_750_001 },
  ]);
  const atts = _composerState().attachments;
  expect(atts.filter((a) => a.kind === "image").map((a) => a.name)).toEqual(["preview-localhost-3000-640x400.png"]);
  expect(atts.some((a) => a.kind === "snippet" && a.name === "localhost:3000 · 640×400")).toBe(true);
  expect(t.toasts.join(" | ")).toMatch(/fake\.png.*\| big\.png/);
  t.type("o botão está desalinhado");
  t.enter();
  expect(t.sentImages[0]).toEqual([{ name: "preview-localhost-3000-640x400.png", data: "iVBORw0KGgoAAQ==" }]);
});

/* ───── fase 8: largar um ficheiro ou uma pasta do explorador no compositor ───── */

test("largar: um ficheiro e uma pasta do explorador viram chips de menção; o pedido diz os dois", async () => {
  const { PATH_DRAG, pathDragData } = await import("../src/app/drag");
  const { mentionOf } = await import("../src/features/codev/domain/composer");
  expect(mentionOf("src/a.rs")).toEqual({ path: "src/a.rs", name: "a.rs" });
  expect(mentionOf("src/ui/", true)).toEqual({ path: "src/ui/", name: "ui/" });
  expect(mentionOf("", true)).toEqual({ path: "./", name: "./" });
  const t = setup();
  (t.host as ComposerHost).shortPath = (k: string) => k.replace("/w/", "");
  const root = document.getElementById("ag-compose")!;
  const drop = (data: Record<string, string>, type = "drop") => {
    const ev = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(ev, "dataTransfer", {
      value: { types: Object.keys(data), getData: (k: string) => data[k] ?? "", files: [], dropEffect: "none" },
    });
    t.$("#ag-input").dispatchEvent(ev);
    return ev;
  };
  const over = drop({ [PATH_DRAG]: pathDragData({ key: "/w/src/lexer.rs", dir: false }) }, "dragover");
  expect(over.defaultPrevented).toBe(true);
  expect(root.classList.contains("cc-drop")).toBe(true);
  drop({ [PATH_DRAG]: pathDragData({ key: "/w/src/lexer.rs", dir: false }) });
  drop({ [PATH_DRAG]: pathDragData({ key: "/w/src/ui", dir: true }) });
  drop({ [PATH_DRAG]: pathDragData({ key: "/w/src/lexer.rs", dir: false }) }); // repetido não duplica
  expect(root.classList.contains("cc-drop")).toBe(false);
  expect(_composerState().attachments.filter((a) => a.kind === "mention").map((a) => a.name)).toEqual(["lexer.rs", "ui/"]);
  // texto simples arrastado de outro sítio não é uma menção
  expect(drop({ "text/plain": "/etc/passwd" }, "dragover").defaultPrevented).toBe(false);
  t.type("revê");
  t.enter();
  expect(t.sent[0]).toBe(
    "revê\n\nFicheiros mencionados (lê-os antes de responder): src/lexer.rs\n\nPastas mencionadas (vê o que têm antes de responder): src/ui/",
  );
});

test("ADR-0010 A2: os agentes da conta da pessoa entram no menu do modelo só quando o anfitrião os dá", () => {
  const t = setup();
  // sem `account` (o browser, o interruptor desligado): o menu é o de sempre
  t.click("#cc-model");
  expect(document.querySelector('[data-action="cc-account"]')).toBeNull();
  t.click("#cc-model");
  const acc = { current: "" };
  const h = t.host as ComposerHost;
  h.account = () => ({
    title: "A tua conta (experimental)",
    hint: "fora da política do dxtutor",
    items: [{ id: "gemini", label: "Gemini CLI", desc: "usa o teu plano · não é custo do dxtutor" }],
    current: acc.current,
    chip: acc.current ? "Gemini CLI · a tua conta" : null,
  });
  h.selectAccount = (id) => {
    acc.current = id;
    refreshComposer();
  };
  t.click("#cc-model");
  expect(t.$("#cc-pop").textContent).toContain("A tua conta (experimental)");
  expect(t.$("#cc-pop").textContent).toContain("não é custo do dxtutor");
  t.click('[data-action="cc-account"][data-on="gemini"]');
  expect(acc.current).toBe("gemini");
  expect(t.$("#cc-pop").hidden).toBe(true);
  // o chip diz em que agente corre a conversa, e nenhum modelo fica marcado
  expect(t.$("#cc-model").textContent).toBe("Gemini CLI · a tua conta");
  t.click("#cc-model");
  expect(document.querySelector('[data-action="cc-account"][data-on="gemini"].sel')).not.toBeNull();
  expect(document.querySelector('[data-action="cc-model"].sel')).toBeNull();
});

/* ───── ADR-0010 C4: o modelo, o esforço e os comandos do agente da conta ───── */

function onAccount(offer: AcpOffer | null) {
  const t = setup();
  const h = t.host as ComposerHost;
  const s = { offer, chose: [] as string[], agent: [] as string[], asked: 0 };
  h.account = () => ({ title: "A tua conta", hint: "", items: [{ id: "claude-code", label: "Claude Code", desc: "" }], current: "claude-code", chip: "Claude Code · a tua conta", label: "Claude Code", offer: s.offer });
  h.selectAccount = () => undefined;
  h.sendToAgent = (q) => s.agent.push(q);
  h.chooseOption = (o, v) => {
    s.chose.push(`${o}=${v}`);
    s.offer = { ...s.offer!, options: s.offer!.options.map((x) => (x.id === o ? { ...x, current: v } : x)) };
  };
  h.askOptions = async () => {
    s.asked++;
    s.offer = OFFER;
  };
  refreshComposer();
  return { t, s };
}
const OFFER: AcpOffer = {
  options: [
    { id: "model", name: "Model", category: "model", current: "opus", values: [{ value: "opus", name: "Opus", description: "Trabalho complexo" }, { value: "haiku", name: "Haiku" }] },
    { id: "effort", name: "Effort", category: "thought_level", current: "high", values: [{ value: "low", name: "Low" }, { value: "high", name: "High" }] },
  ],
  commands: [{ name: "debug", description: "O debug do agente" }, { name: "review", description: "Revê um PR", hint: "o número do PR" }],
};

test("ADR-0010 C4: o menu do modelo mostra o modelo e o esforço que o agente anuncia, e a escolha vai para ele", () => {
  const { t, s } = onAccount(OFFER);
  expect(t.$("#cc-model").textContent).toBe("Claude Code · Opus High");
  t.click("#cc-model");
  const opts = () => Array.from(document.querySelectorAll<HTMLElement>('[data-action="cc-opt"]')).map((e) => e.dataset.on);
  expect(opts()).toEqual(["model|opus", "model|haiku", "effort|low", "effort|high"]);
  expect(document.querySelector('[data-action="cc-effort"]')).toBeNull(); // o esforço do Claude com chave não é o deste agente
  t.click('[data-on="effort|low"]');
  expect(t.$("#cc-pop").hidden).toBe(false);
  expect(t.$('[data-on="effort|low"]').getAttribute("aria-pressed")).toBe("true");
  t.click('[data-on="model|haiku"]');
  expect(t.$("#cc-pop").hidden).toBe(true);
  expect(s.chose).toEqual(["effort=low", "model=haiku"]);
  expect(t.$("#cc-model").textContent).toBe("Claude Code · Haiku Low");
});

test("ADR-0010 C4: um agente que não anuncia a opção não a mostra; um que ainda não se conhece pergunta-se", async () => {
  const { t, s } = onAccount({ options: [], commands: [] });
  expect(t.$("#cc-model").textContent).toBe("Claude Code · a tua conta");
  t.click("#cc-model");
  expect(document.querySelector('[data-action="cc-opt"], [data-action="cc-ask"]')).toBeNull();
  expect(t.$("#cc-pop").textContent).toContain("O Claude Code não deixa escolher o modelo aqui.");
  t.click("#cc-model");
  t.type("/");
  expect(rowsOf().map((r) => r.dataset.on)).not.toContain("effort");
  press(t, "Escape");
  s.offer = null;
  t.click("#cc-model");
  t.click('[data-action="cc-ask"]');
  t.click('[data-action="cc-ask"]'); // um clique a mais não pergunta outra vez
  await new Promise((r) => setTimeout(r, 0));
  expect(s.asked).toBe(1);
  expect(document.querySelectorAll('[data-action="cc-opt"]')).toHaveLength(4);
});

test("ADR-0010 C4: os comandos do agente entram no «/», no grupo dele, e vão-lhe tal como estão", () => {
  const { t, s } = onAccount(OFFER);
  t.type("/");
  expect(t.$("#cc-pop").textContent).toContain("Comandos do Claude Code");
  t.type("/revi");
  expect(selOf()).toBe("review");
  press(t, "Enter");
  expect(t.$<HTMLTextAreaElement>("#ag-input").placeholder).toBe("o número do PR");
  t.type("12");
  t.enter();
  expect([s.agent, t.sent]).toEqual([["/review 12"], []]);
  // o mesmo nome nos dois: há uma linha para cada, e a escolha não se confunde
  t.type("/debug");
  expect(rowsOf().map((r) => r.dataset.action)).toEqual(["cc-do", "cc-agcmd"]);
  t.click('[data-action="cc-agcmd"][data-on="debug"]');
  // com o Co-Dev a trabalhar espera na fila, e sai para o agente
  t.state.running = true;
  t.enter();
  expect(_composerState().queue).toEqual([{ agent: "/debug" }]);
  t.state.running = false;
  composerRunChanged(false);
  return new Promise<void>((r) => setTimeout(r, 5)).then(() => expect([s.agent, t.sent]).toEqual([["/review 12", "/debug"], []]));
});

/* ───── ADR-0018 G1: as menções «@» ───── */

function setupMentions() {
  const t = setup();
  // os anexos sobrevivem às remontagens: cada teste começa sem os do anterior
  document.querySelectorAll<HTMLElement>("#cc-attl .cc-x").forEach((x) => t.click(`[data-on="${x.dataset.on}"]`));
  const asked: string[] = [];
  let gone = false;
  t.host.mentions = {
    desktop: () => true,
    list: async (kind) => {
      asked.push(kind);
      if (kind === "issue") return [];
      if (kind === "commit") throw new Error("git em falta");
      return [{ label: "um", detail: "function · src/a.rs:1", load: async () => (gone ? null : { kind: "symbol", name: "um", path: "src/a.rs", text: "fn um() {}" }) }];
    },
  };
  const key = (k: string) => t.$("#ag-input").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  const rows = () => Array.from(document.querySelectorAll<HTMLElement>('#cc-pop [data-action="cc-at"]')).map((e) => e.dataset.on);
  return { ...t, asked, key, rows, lose: () => (gone = true) };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("«@»: o menu acompanha o que se escreve; Enter escolhe em vez de enviar, e o chip leva o código", async () => {
  const t = setupMentions();
  t.type("explica @");
  expect(t.rows()).toHaveLength(6);
  t.type("explica @s");
  expect(t.rows()).toEqual(["symbol"]);
  t.enter();
  expect(t.sent).toEqual([]);
  expect(t.$<HTMLTextAreaElement>("#ag-input").value).toBe("explica ");
  await tick();
  await tick();
  expect(_composerState().attachments).toEqual([expect.objectContaining({ kind: "snippet", context: "symbol", name: "um", path: "src/a.rs" })]);
  t.enter();
  expect(t.sent[0]).toContain('<contexto tipo="symbol" nome="um" caminho="src/a.rs">\nfn um() {}\n</contexto>');
});

test("«@»: um ficheiro pelo nome entra logo; as setas mudam a escolha", () => {
  const t = setupMentions();
  t.type("@lex");
  expect(t.rows()).toEqual(["f:src/lexer.rs"]);
  t.key("Tab");
  expect(_composerState().attachments[0]).toEqual(expect.objectContaining({ kind: "mention", path: "src/lexer.rs" }));
  t.type("@te");
  t.key("ArrowDown");
  expect(document.querySelector<HTMLElement>("#cc-pop .sel")?.dataset.on).toBe("terminal");
});

test("«@»: Esc deixa o texto e não volta a abrir; um e-mail ou um decorador não abrem nada", () => {
  const t = setupMentions();
  t.type("vê @");
  t.key("Escape");
  expect(_composerState().open).toBe("");
  t.type("vê @s");
  expect(_composerState().open).toBe("");
  t.enter();
  expect(t.sent).toEqual(["vê @s"]);
  for (const v of ["ana@ex", "@Override"]) {
    t.type(v);
    expect(_composerState().open).toBe("");
  }
});

test("«@»: uma lista vazia, um erro e o que já não existe dizem-se, e nada se anexa", async () => {
  const t = setupMentions();
  t.type("");
  t.click("#cc-plus");
  t.click('[data-action="cc-open"][data-on="at"]');
  t.click('[data-action="cc-at"][data-on="issue"]');
  await tick();
  t.type("@commit");
  t.enter();
  await tick();
  expect(t.toasts.at(-1)).toContain("git em falta");
  t.lose();
  t.type("@symbol");
  t.enter();
  await tick();
  await tick();
  expect(t.toasts).toHaveLength(3);
  expect(_composerState().attachments).toEqual([]);
});

test("ADR-0011 C2f: em inglês o compositor nasce todo em inglês e o «/» filtra pelo texto que se vê", () => {
  setLocale("en");
  const t = setup();
  const pt = /[ãõçáéíóúâêô]|\b(de|para|com|nas|dos|uma)\b/i;
  const seen = () => [t.$("#cc").textContent, ...Array.from(document.querySelectorAll<HTMLElement>("#cc [title], #cc [placeholder]")).flatMap((e) => [e.title, e.getAttribute("placeholder")])].join(" | ");
  expect(t.$<HTMLTextAreaElement>("#ag-input").placeholder).toBe("Ask Co-Dev…");
  expect(t.$("#cc-model").textContent).toBe("Opus 5.5 High");
  for (const chip of ["#cc-plus", "#cc-slash", "#cc-model", "#cc-mode"]) {
    t.click(chip);
    expect(t.$("#cc-pop").hidden).toBe(false);
    expect(seen().replace(/Português|\/[a-zç]+/g, "")).not.toMatch(pt);
  }
  t.type("/rewind");
  t.enter(); // the command goes into the box
  t.enter();
  expect(t.sent).toEqual(["/revert"]);
});

const NAMES = [["rewind", "/revert", "/reverter"], ["resume", "/resume", "/retomar"], ["plan", "/plan", "/plano"], ["commands", "/commands", "/comandos"]] as const;

test("commands with two names: the list shows the interface's language and both names always work", () => {
  for (const [locale, shown, other] of [["en", 1, 2], ["ptAO", 2, 1]] as const) {
    setLocale(locale);
    const t = setup();
    t.type("/");
    const hints = rowsOf().map((r) => r.querySelector("kbd")?.textContent);
    for (const n of NAMES) {
      expect(hints).toContain(n[shown]);
      expect(hints).not.toContain(n[other]);
    }
    for (const n of NAMES) {
      for (const name of [n[1], n[2]]) {
        t.type(name + " ");
        expect(tagOf(t)).toBe(name); // what the person wrote stays as written
        t.click('[data-action="cc-untag"]');
        expect(namedCommand(name)).toEqual({ id: n[0], rest: "" });
      }
    }
  }
  expect(namedCommand("/plan add\npages")).toEqual({ id: "plan", rest: "add\npages" });
  expect(namedCommand("/planner x")).toBeNull();
  expect(namedCommand("plan x")).toBeNull();
});

test("Plan mode sends the next message with the command of the interface's language", () => {
  setLocale("en");
  const t = setup();
  t.click("#cc-mode");
  t.click('[data-action="cc-mode"][data-on="plan"]');
  t.type("pages in the API");
  t.enter();
  expect(t.sent).toEqual(["/plan pages in the API"]);
});

test("the dictation language is the chosen one, or the interface's until one is chosen", () => {
  expect(parseDictationLang(null, "en")).toBe("en");
  expect(parseDictationLang("nope", "pt")).toBe("pt");
  expect(parseDictationLang("pt", "en")).toBe("pt");
  expect(parseDictationLang("auto", "pt")).toBe("auto");
});
