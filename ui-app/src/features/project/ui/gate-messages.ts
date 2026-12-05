/* Textos novos da porta de integração (Multi Co-Dev, fase 2): as verificações obrigatórias nas Settings
   e a aprovação funcional no painel da issue, e (fase 4) a secção «Integração» que abre o painel de revisão — nascem com chave (ADR-0004, U6b): en + ptAO, sem pares
   no motor de tradução. */
import type { Messages } from "../../../app/i18n";

export const PROJECT_GATE_MESSAGES = {
  en: {
    checksLabel: "Mandatory checks (one per line: name: command)",
    checksHint: "A change is integrated only when every mandatory check passes on the current commit, the Co-Dev reviewer confirms the acceptance criteria and the responsible person records the functional approval.",
    checksDefault: "None set. Integrating needs at least one: the detected test command is {cmd} (the «Review & integrate» panel can set it).",
    checksNone: "None set and no test command was detected in this folder.",
    functional: "Functional approval",
    functionalBy: "Approved by {by} · {when}",
    functionalNone: "Not recorded yet.",
    functionalNeedsCriteria: "Needs acceptance criteria: the approval confirms them.",
    approve: "Record functional approval",
    approveTitle: "You confirm it does what its acceptance criteria ask — the issue's responsible ({who}), or a Product Owner / Tech Lead",
    nobody: "no assignee",
    revoke: "Withdraw",
    revokeTitle: "Withdraw the approval, with a reason (recorded and audited)",
    integration: "Integration",
    integrationHint: "Branch {branch}: the mandatory checks on the candidate, the Co-Dev reviewer and this approval decide whether it lands.",
    integrationOpen: "Review & integrate…",
    guidedLabel: "Guided Co-Dev: production code only for an issue or a requirement",
    guidedHint: "Without an issue, Co-Dev asks you first, writes the requirement with its criteria in docs/spec and changes the code only after you approve it; a trivial change asks with its reason. Tests and documents change as before. Explain and the Learning Track are not affected.",
  },
  ptAO: {
    checksLabel: "Verificações obrigatórias (uma por linha: nome: comando)",
    checksHint: "Uma alteração só é integrada quando todas as verificações obrigatórias passam no commit actual, o revisor Co-Dev confirma os critérios de aceitação e o responsável regista a aprovação funcional.",
    checksDefault: "Nenhuma definida. Integrar precisa de pelo menos uma: o comando de testes detectado é {cmd} (o painel «Rever e integrar» pode defini-lo).",
    checksNone: "Nenhuma definida e nenhum comando de testes detectado nesta pasta.",
    functional: "Aprovação funcional",
    functionalBy: "Aprovada por {by} · {when}",
    functionalNone: "Ainda não registada.",
    functionalNeedsCriteria: "Precisa de critérios de aceitação: a aprovação confirma-os.",
    approve: "Registar a aprovação funcional",
    approveTitle: "Confirmas que faz o que os critérios de aceitação pedem — o responsável da issue ({who}), ou um Product Owner / Tech Lead",
    nobody: "sem responsável",
    revoke: "Retirar",
    revokeTitle: "Retirar a aprovação, com um motivo (fica registado e auditado)",
    integration: "Integração",
    integrationHint: "Ramo {branch}: as verificações obrigatórias no candidato, o revisor Co-Dev e esta aprovação decidem se entra.",
    integrationOpen: "Rever e integrar…",
    guidedLabel: "Co-Dev guiado: código de produção só para uma issue ou um requisito",
    guidedHint: "Sem uma issue, o Co-Dev pergunta-te primeiro, escreve o requisito com os critérios em docs/spec e só muda o código depois de o aprovares; uma mudança trivial pede-se com o motivo. Os testes e os documentos mudam como antes. O Explain e o Learning Track não mudam.",
  },
} satisfies Messages<string>;
