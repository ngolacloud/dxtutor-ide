/* ═════════ feature `agents` — o separador de um agente ACP (W4) ═════════
   A conversa com o agente: o aviso (corre fora da política; as escritas vêm ao editor), a transcrição e a caixa do
   pedido. Um nó por corrida, que sobrevive à troca de separadores (o `show` do editor esvazia o `#ebody`); só a
   transcrição se redesenha — o que se está a escrever na caixa nunca se perde. */

import { esc } from "../../../core";
import type { AcpEntry, AcpRun } from "../domain/acp";
import type { AcpRuns } from "../application/acp-service";

type T = (k: string, p?: Record<string, string | number>) => string;

function entryHtml(e: AcpEntry, t: T): string {
  switch (e.kind) {
    case "you":
      return `<div class="acp-e acp-you"><span class="acp-who">${esc(t("acpYou"))}</span><div class="acp-txt notr">${esc(e.text)}</div></div>`;
    case "agent":
      return `<div class="acp-e acp-agent"><div class="acp-txt notr">${esc(e.text)}</div></div>`;
    case "thought":
      return `<div class="acp-e acp-thought"><div class="acp-txt notr">${esc(e.text)}</div></div>`;
    case "tool":
      return `<div class="acp-e acp-tool st-${esc(e.status)}"><span class="acp-dot"></span><span class="acp-tk">${esc(e.tool)}</span> <span class="notr">${esc(e.title)}</span></div>`;
    case "plan":
      return `<div class="acp-e acp-plan">${e.items.map((p) => `<div class="acp-pi st-${esc(p.status)}"><span class="acp-dot"></span><span class="notr">${esc(p.content)}</span></div>`).join("")}</div>`;
    case "note":
      return `<div class="acp-e acp-note ${e.tone === "error" ? "err" : ""}">${esc(e.text)}</div>`;
  }
}

/** ADR-0010 A1: o que dizer a quem tem de entrar, por agente (a frase de cada programa). */
const LOGIN_HINT: Record<string, string> = {
  "claude-code": "loginHintClaude",
  "gemini-cli": "loginHintGemini",
  "codex-cli": "loginHintCodex",
  opencode: "loginHintOpencode",
};

/** ADR-0010 A1: o pedido de entrada na conta — quem entra é a pessoa, no programa do fabricante. */
export function authHtml(r: AcpRun, t: T): string {
  const a = r.auth;
  if (!a) return "";
  const hint = LOGIN_HINT[r.agent];
  const methods = a.methods.length
    ? `<div class="acp-auth-m">${esc(t("acpAuthMethods"))} <span class="notr">${a.methods.map((m) => esc(m.name)).join(" · ")}</span></div>`
    : "";
  return (
    `<div class="acp-auth"><b>${esc(t("acpAuthTitle", { label: r.label }))}</b>` +
    `<div>${esc(t("acpAuthBody", { label: r.label }))}</div>` +
    (hint ? `<div>${esc(t(hint))}</div>` : "") +
    methods +
    `<div class="acp-auth-bar"><button class="btn" data-action="agents:acp-login" data-on="${esc(r.id)}">${esc(t("acpSignIn", { label: r.label }))}</button>` +
    `<button class="mini" data-action="agents:acp-retry" data-on="${esc(r.id)}">${esc(t("acpRetry"))}</button></div></div>`
  );
}

export function transcriptHtml(r: AcpRun, t: T): string {
  const body = r.entries.map((e) => entryHtml(e, t)).join("");
  return body || `<div class="acp-empty">${esc(t("acpEmpty", { label: r.label }))}</div>`;
}

export function makeAcpViews(acp: AcpRuns, t: T) {
  const nodes = new Map<string, HTMLElement>();

  function draw(id: string): void {
    const el = nodes.get(id);
    const r = acp.get(id);
    if (!el || !r) return;
    const log = el.querySelector<HTMLElement>(".acp-log")!;
    const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    log.innerHTML = transcriptHtml(r, t);
    if (stick) log.scrollTop = log.scrollHeight;
    el.querySelector<HTMLElement>(".acp-authbox")!.innerHTML = authHtml(r, t);
    el.querySelector<HTMLElement>(".acp-busy")!.textContent = r.stopped ? t("acpStopped") : r.busy ? t("acpBusy") : "";
    el.querySelector<HTMLButtonElement>('[data-action="agents:acp-send"]')!.disabled = r.busy || r.stopped;
    el.querySelector<HTMLButtonElement>('[data-action="agents:acp-cancel"]')!.disabled = !r.busy;
    el.querySelector<HTMLButtonElement>('[data-action="agents:acp-stop"]')!.disabled = r.stopped;
  }

  acp.onChange(() => {
    for (const id of nodes.keys()) {
      if (!acp.get(id)) nodes.delete(id);
      else draw(id);
    }
  });

  function node(r: AcpRun): HTMLElement {
    let el = nodes.get(r.id);
    if (el) return el;
    el = document.createElement("div");
    el.className = "acp-view";
    el.dataset.run = r.id;
    el.innerHTML =
      `<div class="acp-head"><b class="notr">${esc(r.label)}</b> <code class="notr" title="${esc(r.root)}">${esc(r.command)}</code></div>` +
      `<div class="acp-warn">${esc(t("acpWarn", { label: r.label }))}</div>` +
      `<div class="acp-log"></div>` +
      `<div class="acp-authbox"></div>` +
      `<div class="acp-compose"><textarea class="acp-in" rows="3" placeholder="${esc(t("acpPlaceholder", { label: r.label }))}"></textarea>` +
      `<div class="acp-bar"><span class="acp-busy"></span>` +
      `<button class="mini" data-action="agents:acp-cancel" data-on="${esc(r.id)}">${esc(t("acpCancel"))}</button>` +
      `<button class="mini" data-action="agents:acp-stop" data-on="${esc(r.id)}">${esc(t("stop"))}</button>` +
      `<button class="btn" data-action="agents:acp-send" data-on="${esc(r.id)}">${esc(t("acpSend"))}</button></div></div>`;
    el.querySelector<HTMLTextAreaElement>(".acp-in")!.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault();
        send(r.id);
      }
    });
    nodes.set(r.id, el);
    return el;
  }

  /** Manda o que está na caixa da corrida `id`. */
  function send(id: string): void {
    const box = nodes.get(id)?.querySelector<HTMLTextAreaElement>(".acp-in");
    const r = acp.get(id);
    if (!box || !r || r.busy || r.stopped || !box.value.trim()) return;
    const q = box.value;
    box.value = "";
    void acp.prompt(id, q);
  }

  return {
    /** Põe o nó da corrida no `host` (o separador). */
    mount(id: string, host: HTMLElement): void {
      const r = acp.get(id);
      if (!r) {
        host.innerHTML = `<div class="acp-empty">${esc(t("acpGone"))}</div>`;
        return;
      }
      host.innerHTML = "";
      host.appendChild(node(r));
      draw(id);
      node(r).querySelector<HTMLTextAreaElement>(".acp-in")!.focus();
    },
    send,
  };
}
