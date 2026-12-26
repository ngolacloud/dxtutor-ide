/* ═══════════ Co-Dev — ui: o formulário que um servidor MCP pede (H7, elicitação) ═══════════
   Um diálogo `#mcp-elicit` por cima de tudo (menos o de aprovação): quem pergunta, a mensagem do servidor (texto,
   nunca HTML), um campo por valor e Enviar / Recusar / Cancelar (Esc = Cancelar). Texto por `textContent`. O
   caso de uso decide o que fazer com a resposta; a vista só a lê e mostra o erro. */

import { collect, initialValue, type ElicitField, type ElicitForm, type ElicitRaw } from "../domain/elicit";
import { isAcpSession } from "../domain/acp-engine";
import { answerContent, formQuestions } from "../domain/question";
import { translator } from "../../../app/i18n";
import { CODEV_CHAT_MESSAGES } from "./chat-messages";
import type { ElicitKey } from "./elicit-messages";
import { fillQuestionCard } from "./question-card";

type T = (k: ElicitKey, p?: Record<string, string | number>) => string;
export type ElicitAction = "accept" | "decline" | "cancel";
export interface ElicitChoice {
  action: ElicitAction;
  content?: Record<string, unknown>;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Uma lista de escolhas: uma caixa de marcar por valor, num grupo que diz os valores marcados. */
function checklist(f: ElicitField, options: Array<[string, string]>, t: T): HTMLFieldSetElement {
  const init = initialValue(f);
  const picked = new Set(Array.isArray(init) ? init : []);
  const g = el("fieldset", "el-multi");
  for (const [v, label] of options) {
    const row = el("label", "el-opt");
    const c = el("input");
    c.type = "checkbox";
    c.value = v;
    c.checked = picked.has(v);
    row.append(c, el("span", "", label));
    g.append(row);
  }
  if (f.kind.type === "multiChoice" && (f.kind.minItems !== undefined || f.kind.maxItems !== undefined)) {
    g.append(el("span", "el-desc", t("pick", { min: f.kind.minItems ?? 0, max: f.kind.maxItems ?? options.length })));
  }
  return g;
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLFieldSetElement;

function valueOf(c: Control): ElicitRaw {
  if (c instanceof HTMLFieldSetElement) {
    return [...c.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].filter((i) => i.checked).map((i) => i.value);
  }
  return c instanceof HTMLInputElement && c.type === "checkbox" ? c.checked : c.value;
}

function input(f: ElicitField, t: T): Control {
  const k = f.kind;
  if (k.type === "multiChoice") return checklist(f, k.options, t);
  const init = initialValue(f);
  if (k.type === "choice") {
    const s = el("select", "inp");
    const none = el("option", "", t("choose"));
    none.value = "";
    s.append(none, ...k.options.map(([v, label]) => {
      const o = el("option", "", label);
      o.value = v;
      return o;
    }));
    s.value = String(init);
    return s;
  }
  const i = el("input", k.type === "boolean" ? "" : "inp");
  if (k.type === "boolean") {
    i.type = "checkbox";
    i.checked = init === true;
    return i;
  }
  if (k.type === "number") {
    i.type = "number";
    if (k.integer) i.step = "1";
    if (k.minimum !== undefined) i.min = String(k.minimum);
    if (k.maximum !== undefined) i.max = String(k.maximum);
  } else {
    i.type = k.format === "email" ? "email" : k.format === "uri" ? "url" : k.format === "date" ? "date" : "text";
    if (k.maxLength !== undefined) i.maxLength = k.maxLength;
  }
  i.autocomplete = "off";
  i.spellcheck = false;
  i.value = String(init);
  return i;
}

/** Mostra o formulário; `decide` recebe cada escolha e devolve o erro a mostrar (o formulário fica) ou `null`
 *  (fecha). Devolve a função que o fecha de fora (o pedido já não espera). */
export function showElicitForm(form: ElicitForm, t: T, decide: (c: ElicitChoice) => Promise<string | null>): () => void {
  document.getElementById("mcp-elicit")?.remove();
  const box = el("div");
  box.id = "mcp-elicit";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  const inner = el("div", "dlg-box appr-box");
  const agent = !!form.session && isAcpSession(form.session);
  const msg = el("p", "el-msg", form.message);
  inner.append(el("h2", "", t("title", { server: form.server })), el("p", "appr-lede", t(agent ? "ledeAgent" : "lede")));
  // as perguntas de um agente são o mesmo cartão da conversa (aqui: o separador do agente, que não a tem)
  const asked = agent ? formQuestions(form) : null;
  if (asked) {
    const card = el("div");
    const close = (): void => {
      document.removeEventListener("keydown", esc, true);
      box.remove();
    };
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      void decide({ action: "decline" }).then((x) => { if (x === null) close(); });
    };
    fillQuestionCard(card, { title: t("title", { server: form.server }), message: asked.message, questions: asked.questions, skippable: true }, translator(CODEV_CHAT_MESSAGES), async (a) => {
      const e = await decide(a ? { action: "accept", content: answerContent(asked.questions, a) } : { action: "decline" });
      if (e === null) close();
      return e;
    });
    inner.replaceChildren(el("p", "appr-lede", t("ledeAgent")), card);
    box.append(inner);
    document.body.append(box);
    document.addEventListener("keydown", esc, true);
    setTimeout(() => card.querySelector<HTMLElement>("button, input")?.focus(), 0);
    return close;
  }
  inner.append(msg);
  const inputs = new Map<string, Control>();
  for (const f of form.fields) {
    const row = el(f.kind.type === "multiChoice" ? "div" : "label", "el-row");
    const head = el("span", "el-title", f.title);
    if (f.required) head.append(el("em", "el-req", ` · ${t("required")}`));
    const ctl = input(f, t);
    ctl.dataset.field = f.name;
    inputs.set(f.name, ctl);
    row.append(head, ctl);
    if (f.description) row.append(el("span", "el-desc", f.description));
    inner.append(row);
  }
  const err = el("div", "el-err");
  err.hidden = true;
  const foot = el("div", "dlg-f");
  const bCancel = el("button", "mini", t("cancel"));
  const bDecline = el("button", "mini", t("decline"));
  const bSend = el("button", "mini pri", t("accept"));
  foot.append(bCancel, bDecline, bSend);
  inner.append(err, foot);
  box.append(inner);
  document.body.append(box);

  let busy = false;
  const close = (): void => {
    document.removeEventListener("keydown", onKey, true);
    box.remove();
  };
  const run = async (c: ElicitChoice): Promise<void> => {
    if (busy) return;
    busy = true;
    const e = await decide(c).catch((x: unknown) => String((x as Error)?.message ?? x));
    busy = false;
    if (e === null) close();
    else {
      err.textContent = e;
      err.hidden = false;
    }
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      void run({ action: "cancel" });
    }
  };
  document.addEventListener("keydown", onKey, true);
  bCancel.onclick = () => void run({ action: "cancel" });
  bDecline.onclick = () => void run({ action: "decline" });
  bSend.onclick = () => {
    const raw: Record<string, ElicitRaw> = {};
    for (const [name, c] of inputs) raw[name] = valueOf(c);
    const r = collect(form.fields, raw);
    if ("content" in r) {
      void run({ action: "accept", content: r.content });
      return;
    }
    err.textContent = [r.missing.length ? t("missing", { fields: r.missing.join(", ") }) : "", r.invalid.length ? t("invalid", { fields: r.invalid.join(", ") }) : "", r.count.length ? t("count", { fields: r.count.join(", ") }) : ""]
      .filter(Boolean)
      .join(" · ");
    err.hidden = false;
  };
  setTimeout(() => {
    const first = inputs.values().next().value;
    (first instanceof HTMLFieldSetElement ? first.querySelector("input") : first ?? bSend)?.focus();
  }, 0);
  return close;
}
