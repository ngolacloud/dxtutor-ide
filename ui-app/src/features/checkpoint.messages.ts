/* Textos de checkpoints (ADR-0004, U6c). Os valores são os que o motor de tradução produzia para o texto que estava
   no markup; dados puros, sem DOM. */
import type { Messages } from "../app/i18n";

export const CHECKPOINT_MESSAGES = {
  en: {
    gitflowTheBranch: "Gitflow: the branch",
    staysOpenWithUncommitted: "stays open with uncommitted changes.",
    branchDeletedTheRelease: "), branch deleted. The release to",
    alwaysStaysWithYou: "always stays with you.",
    keepOpen: "Keep the branch open",
    mergeApproved: "✓ merge approved by you",
  },
  ptAO: {
    gitflowTheBranch: "Gitflow: o ramo",
    staysOpenWithUncommitted: "fica aberto com alterações por commitar.",
    branchDeletedTheRelease: "), ramo apagado. A release para",
    alwaysStaysWithYou: "fica sempre contigo.",
    keepOpen: "Manter o ramo aberto",
    mergeApproved: "✓ merge aprovado por ti",
  },
} satisfies Messages<string>;
