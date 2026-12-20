/* Textos novos do streaming no chat (F3.2/F3.3 dos RF restantes) — nascem com chave (ADR-0004, U6b):
   en + ptAO, sem pares no motor de tradução. O pedido `applyAsk` vai para o modelo. */
import type { Messages } from "../../../app/i18n";

export const CODEV_STREAM_MESSAGES = {
  en: {
    writing: "Writing", openAt: "Open {path} at line {line}", lineOne: "line {n}", lineRange: "lines {range}",
    aheadOfPlan: "ahead of the plan: step {step}, before {pending}", outsidePlan: "not in the plan", planStep: "step {step} of the plan",
    outsideLines: "outside the planned lines ({planned})", blocksOutside: "{n} block(s) outside the planned lines ({planned})",
    violatesRules: "breaks the rules", acceptNeedsOverride: "It breaks the architect's rules: accepting it needs the architect's override with an accepted ADR",
    overrideAdr: "Override (ADR)…", adrPrompt: "It breaks the architect's rules:\n{violations}\n\nThe accepted ADR that allows it (e.g. ADR-0007):",
    stopReviewLead: "Stopped: the turn left {n} file(s) changed — {files}", stopKeep: "Keep", stopDiscard: "Discard (back to checkpoint {id})",
    applyCode: "Ask Co-Dev to make the change",
    applyAsk: "Make in the editor the change whose code you put in your last reply: change the files with edit_lines or edit (never paste the code in the chat).",
    newFileTitle: "{name} (new)", newFileGone: "This file was not created: the Co-Dev's proposal for it was refused or withdrawn, so nothing was written to disk. You can close this tab.",
    wtTabTitle: "{name} · {branch}", wtGone: "No block of this session is open on this file any more: it was decided in the worktree.",
  },
  ptAO: {
    writing: "A escrever", openAt: "Abrir {path} na linha {line}", lineOne: "linha {n}", lineRange: "linhas {range}",
    aheadOfPlan: "à frente do plano: passo {step}, antes de {pending}", outsidePlan: "fora do plano", planStep: "passo {step} do plano",
    outsideLines: "fora das linhas do plano ({planned})", blocksOutside: "{n} bloco(s) fora das linhas do plano ({planned})",
    violatesRules: "viola as regras", acceptNeedsOverride: "Viola as regras do arquitecto: aceitar pede o override do Arquitecto com um ADR aceite",
    overrideAdr: "Override (ADR)…", adrPrompt: "Viola as regras do arquitecto:\n{violations}\n\nO ADR aceite que o permite (ex.: ADR-0007):",
    stopReviewLead: "Parado: o turno deixou {n} ficheiro(s) alterado(s) — {files}", stopKeep: "Manter", stopDiscard: "Descartar (voltar ao checkpoint {id})",
    applyCode: "Pedir ao Co-Dev para fazer a alteração",
    applyAsk: "Faz no editor a alteração cujo código puseste na tua última resposta: muda os ficheiros com edit_lines ou edit (nunca colando o código no chat).",
    newFileTitle: "{name} (novo)", newFileGone: "Este ficheiro não foi criado: a proposta do Co-Dev foi recusada ou retirada, por isso nada foi escrito no disco. Podes fechar este separador.",
    wtTabTitle: "{name} · {branch}", wtGone: "Já não há blocos desta sessão abertos neste ficheiro: foram decididos na worktree.",
  },
} satisfies Messages<string>;
export type CodevStreamKey = keyof typeof CODEV_STREAM_MESSAGES.en;
