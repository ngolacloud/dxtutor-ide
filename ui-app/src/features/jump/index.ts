/* ═════════ feature `jump` — raiz de composição ═════════
   A paleta de salto (fase 11): Ctrl+Shift+J (e «Ir: Saltar para…» na paleta de comandos) abre a paleta com as
   conversas do Co-Dev, os agentes externos, os separadores abertos, as worktrees e os projectos do workspace; a
   escolha abre o destino pelo dono dele. Os destinos vêm da MESMA árvore da barra «Sessions» (o caso de uso dela,
   importado: avalia antes) e dos separadores do editor. Avalia depois das worktrees e da barra «Sessions»
   (main.ts); regista `services.jump`, que os atalhos globais chamam no acto. Corre no browser e na app. */

import { translator } from "../../app/i18n";
import { services } from "../../app/services";
import { editorStore } from "../../app/store/editor";
import { workspaceProjects } from "../../app/workspace-projects";
import { sessions } from "../sessions/index";
import { openResources } from "../worktrees/index";
import { makeJump } from "./application/jump-service";
import type { JumpWords } from "./domain/jump";
import { focusCodev, goPane, paletteCommand, pickFrom, showTab } from "./infrastructure/legacy-bridge";
import { itemIcon } from "./ui/items";
import { JUMP_MESSAGES } from "./ui/messages";

const t = translator(JUMP_MESSAGES);

const words = (): JumpWords => ({
  kind: { codev: t("codev"), agent: t("agent"), queued: t("queued"), tab: t("tab"), worktree: t("worktree"), project: t("project") },
  status: { idle: t("idle"), working: t("working"), waiting: t("waiting"), quiet: t("quiet"), queued: t("queuedSt"), done: t("done"), failed: t("failed") },
  unread: t("unread"),
  current: t("current"),
});

export const jump = makeJump({
  sessions: {
    groups: () => sessions.view().groups,
    open: (item) => sessions.open(item),
  },
  tabs: {
    list: () => editorStore.tabs.map((x) => ({ id: x.id, title: x.title, kind: x.kind, ...(x.path ? { path: x.path } : {}) })),
    current: () => editorStore.currentTabId,
    show: showTab,
  },
  nav: {
    selectProject: (path) => workspaceProjects.select(path),
    showSessions: () => goPane("sessions"),
    showCodev: focusCodev,
    showWorktrees: () => void openResources(),
  },
  picker: {
    pick: (title, items) => pickFrom(title, items.map((i) => ({ l: i.label, d: i.detail, match: i.match, ic: itemIcon(i), run: i.run }))),
  },
  words,
  title: () => t("title"),
});

services.jump = { open: () => jump.open() };
paletteCommand(t("cmd"), "Ctrl+Shift+J", () => jump.open());
