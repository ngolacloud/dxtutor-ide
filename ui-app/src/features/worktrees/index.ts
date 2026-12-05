/* ═════════ feature `worktrees` — raiz de composição ═════════
   Worktrees prontas a usar (fase 5a da UI de agentes): «Worktrees: Configure Setup…» na paleta abre o editor do
   que cada worktree nova do repositório aberto recebe da árvore principal (ligações e cópias). As worktrees do
   Co-Dev (Multi Co-Dev fase 3) e as dos agentes externos lêem-no no backend quando planeiam uma worktree. Só na app
   desktop com uma pasta aberta. */
import { translator } from "../../app/i18n";
import { registerActions } from "../../app/actions";
import { toast } from "../../core";
import { makeWorktreeSetup } from "./application/setup-service";
import { tauriSetup } from "./infrastructure/tauri";
import { paletteCommand, workspacePort } from "./infrastructure/legacy-bridge";
import { renderSetup, setupHost } from "./ui/view";
import { WORKTREES_MESSAGES } from "./ui/messages";

const t = translator(WORKTREES_MESSAGES);

export const worktreeSetup = makeWorktreeSetup({ backend: tauriSetup(), workspace: workspacePort });

const close = (): void => {
  const o = document.getElementById("wt-setup");
  if (o) {
    o.classList.remove("show");
    o.innerHTML = "";
  }
};

/** Abre o editor do setup do repositório aberto. */
export async function openSetup(): Promise<boolean> {
  if (!worktreeSetup.available()) {
    toast(t("needFolder"));
    return false;
  }
  const r = await worktreeSetup.load();
  if (!r.ok) {
    toast(t("loadFailed", { error: r.error }));
    return false;
  }
  const o = setupHost(close);
  o.innerHTML = renderSetup(r.state, t);
  o.classList.add("show");
  (document.getElementById("wt-link") as HTMLTextAreaElement | null)?.focus();
  return true;
}

async function save(): Promise<void> {
  const link = (document.getElementById("wt-link") as HTMLTextAreaElement | null)?.value ?? "";
  const copy = (document.getElementById("wt-copy") as HTMLTextAreaElement | null)?.value ?? "";
  const r = await worktreeSetup.save(link, copy);
  const o = document.getElementById("wt-setup");
  if (!o) return;
  if (!r.ok) {
    const err = document.getElementById("wt-err");
    if (err) err.textContent = r.error;
    return;
  }
  o.innerHTML = renderSetup(r.state, t);
  toast(t("saved"));
}

registerActions({
  "worktrees:save": { click: () => void save() },
  "worktrees:close": { click: () => close() },
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.getElementById("wt-setup")?.classList.contains("show")) close();
});

paletteCommand(t("cmd"), "", () => void openSetup());
