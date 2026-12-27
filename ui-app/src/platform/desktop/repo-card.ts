/* ═════════ dxtutor IDE — desktop: o cartão «criar repositório» ═════════
   Uma pasta sem git oferece no chat criar o repositório. O cartão segue o que acontece: o comando a correr, o que o
   git respondeu (e o botão sai) ou porque falhou (e volta a poder tentar-se). Há uma só oferta de cada vez, a da pasta
   aberta: a de outra pasta sairia no sítio errado, por isso some quando se abre outra. O botão «git init» do Source
   Control segue o mesmo estado. */

import { translator } from "../../app/i18n";
import { card } from "../../features/codev";
import { SHELL_MESSAGES } from "../../features/shell.messages";

const t = translator(SHELL_MESSAGES);
export const INIT_COMMAND = "git init -b main";

let offer: { el: HTMLElement; bd: HTMLElement } | null = null;
let busy = false;
/** O cartão que está a mostrar o comando: acaba de o contar mesmo que entretanto se abra outra pasta. */
let running: HTMLElement | null = null;
export const repoBusy = (): boolean => busy;

const paneButtons = (on: boolean): void =>
  document.querySelectorAll<HTMLButtonElement>('#pane-scm [data-action="git-init"]').forEach((b) => { b.disabled = !on; b.setAttribute("aria-busy", String(!on)); });

const line = (text: string): HTMLElement => { const p = document.createElement("p"); p.textContent = text; return p; };
const output = (said: string): HTMLElement => {
  const pre = document.createElement("pre");
  pre.className = "repo-out";
  pre.textContent = "$ " + INIT_COMMAND + (said ? "\n" + said : "");
  return pre;
};
const button = (label: string): HTMLElement => {
  const b = document.createElement("button");
  b.className = "mini pri"; b.dataset.action = "desktop:gitInit"; b.textContent = label;
  return b;
};

export function offerRepo(name: string): void {
  withdrawRepo();
  try {
    const c = card(t("noGitWho"), "");
    c.bd.setAttribute("role", "status");
    c.bd.append(line(t("noGit", { name })), button(t("noGitInit")));
    offer = { el: c.el, bd: c.bd };
  } catch { /* sem chat */ }
}

/** Tira a oferta por responder: a pasta dela deixou de estar aberta. A que já foi respondida fica no chat. */
export function withdrawRepo(): void {
  if (!busy) offer?.el.remove();
  offer = null;
}

export function repoRunning(name: string): void {
  busy = true;
  paneButtons(false);
  running = offer?.bd ?? null;
  if (!running) return;
  const p = line(" " + t("repoCreating", { name })), spin = document.createElement("span");
  spin.className = "spin";
  p.prepend(spin);
  running.replaceChildren(p, output(""));
}

export function repoDone(name: string, said?: string): void {
  busy = false;
  paneButtons(true);
  const bd = running ?? offer?.bd;
  bd?.replaceChildren(line("✓ " + t("repoCreated", { name })), ...(said === undefined ? [] : [output(said)]));
  if (offer?.bd === bd) offer = null;
  running = null;
}

export function repoFailed(name: string, why: string): void {
  busy = false;
  paneButtons(true);
  // sem o botão quando já se abriu outra pasta: tentar de novo criaria o repositório nessa
  running?.replaceChildren(line("✖ " + t("repoFailed", { name })), output(why), ...(offer?.bd === running ? [button(t("repoRetry"))] : []));
  running = null;
}
