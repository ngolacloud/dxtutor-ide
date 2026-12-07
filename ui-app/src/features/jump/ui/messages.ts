/* Textos da paleta de salto (texto NOVO, sem par no motor de tradução). */
import type { Messages } from "../../../app/i18n";

export const JUMP_MESSAGES = {
  en: {
    cmd: "Go: Jump To…",
    title: "Jump to a conversation, agent, tab, worktree or project",
    codev: "Co-Dev", agent: "agent", queued: "Co-Dev queue", tab: "tab", worktree: "worktree", project: "project",
    idle: "no turn yet", working: "working", waiting: "needs you", quiet: "quiet", queuedSt: "waiting", done: "done", failed: "failed",
    unread: "finished — not seen yet",
    current: "here",
  },
  ptAO: {
    cmd: "Ir: Saltar para…",
    title: "Saltar para uma conversa, agente, separador, worktree ou projecto",
    codev: "Co-Dev", agent: "agente", queued: "fila do Co-Dev", tab: "separador", worktree: "worktree", project: "projecto",
    idle: "ainda sem turno", working: "a trabalhar", waiting: "precisa de ti", quiet: "calado", queuedSt: "à espera", done: "acabou", failed: "falhou",
    unread: "acabou — ainda não visto",
    current: "aqui",
  },
} satisfies Messages<string>;

export type JumpKey = keyof typeof JUMP_MESSAGES.en;
