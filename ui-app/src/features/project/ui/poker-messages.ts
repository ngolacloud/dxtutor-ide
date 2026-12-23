/* Os textos do planning poker (ADR-0018 G5b) — nascem com chave. */
import type { Messages } from "../../../app/i18n";

export const PROJECT_POKER_MESSAGES = {
  en: {
    open: "Estimate…", openTitle: "Choose a card. In a PairCode session you both vote, and the votes stay hidden until both are in.",
    title: "Planning poker", criteria: "Acceptance criteria", cards: "Cards",
    alone: "Choose the card that fits the size of this issue.", shared: "{n} sees the title, the description and the criteria of this issue.",
    vote: "Choose your card. {n} only sees it once you have both voted.", waiting: "You voted {c}. Waiting for {n}…", peerIn: "{n} has voted. Choose your card.",
    revealing: "You have both voted…", you: "You", hidden: "Voted", notYet: "Has not voted", left: "{n} left the vote. The card you choose is the estimate.",
    agree: "You agree.", differ: "The votes differ. Talk about it, then vote again or choose the card to save.", unsure: "Someone needs to know more. Talk about it, then vote again or choose the card to save.",
    hostSaves: "{n} saves the estimate.",
    similar: "Finished issues like this one", similarHint: "Their estimates, not the time they took.", noSimilar: "No finished, estimated issue looks like this one yet.",
    again: "Vote again", save: "Save {p} points", saveNone: "Save", cancel: "Cancel", leave: "Leave the vote",
    endedPoints: "{k}: {p} points", ended: "{k}: the vote ended without an estimate",
  },
  ptAO: {
    open: "Estimar…", openTitle: "Escolhe uma carta. Numa sessão PairCode votam os dois, e os votos ficam escondidos até ambos votarem.",
    title: "Planning poker", criteria: "Critérios de aceitação", cards: "Cartas",
    alone: "Escolhe a carta que corresponde ao tamanho desta issue.", shared: "{n} vê o título, a descrição e os critérios desta issue.",
    vote: "Escolhe a tua carta. {n} só a vê depois de votarem os dois.", waiting: "Votaste {c}. À espera de {n}…", peerIn: "{n} já votou. Escolhe a tua carta.",
    revealing: "Já votaram os dois…", you: "Tu", hidden: "Já votou", notYet: "Ainda não votou", left: "{n} saiu da votação. A carta que escolheres é a estimativa.",
    agree: "Estão de acordo.", differ: "Os votos são diferentes. Conversem e votem outra vez, ou escolhe a carta a gravar.", unsure: "Alguém precisa de saber mais. Conversem e votem outra vez, ou escolhe a carta a gravar.",
    hostSaves: "Quem grava a estimativa é {n}.",
    similar: "Issues terminadas parecidas com esta", similarHint: "São as estimativas delas, não o tempo que demoraram.", noSimilar: "Ainda não há uma issue terminada e estimada parecida com esta.",
    again: "Votar outra vez", save: "Gravar {p} pontos", saveNone: "Gravar", cancel: "Cancelar", leave: "Sair da votação",
    endedPoints: "{k}: {p} pontos", ended: "{k}: a votação terminou sem estimativa",
  },
} satisfies Messages<string>;
