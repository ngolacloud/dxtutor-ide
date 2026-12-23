/* ═════════ as perguntas simples da app: confirmar e escrever uma linha (2026-12-23) ═════════
   NUNCA o `confirm`/`prompt` do browser. Na app, o tauri-plugin-dialog troca o `window.confirm` por uma função
   assíncrona: devolve uma promessa, que num `if` vale sempre «sim», e a acção avançava sem esperar pela resposta
   (confiar nos hooks, voltar a um checkpoint, apagar uma issue). E o WebKit do macOS não mostra o `prompt`: dá logo
   `null`. Provado na app real em 2026-12-23. Aqui a resposta é uma promessa também no tipo, e quem chama espera.

   Para o que corre um comando ou precisa de motivo há o diálogo de aprovação (`approval.ts`). Um pedido novo com
   outro aberto recusa o anterior, como lá. Sem `window` e sem handlers inline. */
import { esc } from "../core";
import { translator } from "./i18n";
import { ASK_MESSAGES } from "./ask.messages";

const t = translator(ASK_MESSAGES);
const LONG = 90;

/** A pergunta em título e corpo: a primeira frase é o título; sem uma frase curta, o título é o genérico. */
export function splitQuestion(message: string, fallback: string): { title: string; body: string } {
  const m = message.trim(), nl = m.indexOf("\n"), q = m.indexOf("? ");
  const cut = nl >= 0 && (q < 0 || nl < q) ? nl : q >= 0 ? q + 1 : m.length;
  const title = m.slice(0, cut).trim();
  return title.length > LONG ? { title: fallback, body: m } : { title, body: m.slice(cut).trim() };
}

let pending: (() => void) | null = null;

function open(message: string, initial: string | null): Promise<string | null> {
  pending?.();
  const back = document.activeElement as HTMLElement | null;
  const { title, body } = splitQuestion(message, t(initial === null ? "confirmTitle" : "textTitle"));
  const box = document.createElement("div");
  box.id = "ask";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "ask-title");
  box.innerHTML =
    `<div class="dlg-box ask-box"><h2 id="ask-title">${esc(title)}</h2>${body ? `<p class="ask-b">${esc(body)}</p>` : ""}` +
    (initial === null ? "" : `<input id="ask-in" class="inp" autocomplete="off" spellcheck="false" aria-labelledby="ask-title" value="${esc(initial)}">`) +
    `<div class="dlg-f"><button class="mini" id="ask-no">${esc(t("cancel"))}</button><button class="mini pri" id="ask-ok">${esc(t("ok"))}</button></div></div>`;
  document.body.appendChild(box);
  const input = box.querySelector<HTMLInputElement>("#ask-in");

  return new Promise((resolve) => {
    let done = false;
    const finish = (answer: string | null): void => {
      if (done) return;
      done = true;
      pending = null;
      document.removeEventListener("keydown", onKey, true);
      box.remove();
      if (back?.isConnected) back.focus();
      resolve(answer);
    };
    const accept = (): void => finish(input ? input.value : "");
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" && !(e.key === "Enter" && e.target === input && !e.isComposing)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") finish(null);
      else accept();
    };
    pending = () => finish(null);
    document.addEventListener("keydown", onKey, true);
    box.addEventListener("click", (e) => { if (e.target === box) finish(null); });
    box.querySelector("#ask-no")!.addEventListener("click", () => finish(null));
    box.querySelector("#ask-ok")!.addEventListener("click", accept);
    /* sem campo, o foco fica em «Cancelar»: um Enter distraído não confirma */
    if (input) { input.focus(); input.select(); } else box.querySelector<HTMLElement>("#ask-no")!.focus();
  });
}

/** Pergunta e espera: `true` só quando a pessoa carrega em «Continuar» (Cancelar, Esc ou clicar fora = `false`). */
export const askConfirm = async (message: string): Promise<boolean> => (await open(message, null)) !== null;
/** Pede uma linha de texto; `null` quando a pessoa cancela. */
export const askText = (message: string, initial = ""): Promise<string | null> => open(message, initial);
