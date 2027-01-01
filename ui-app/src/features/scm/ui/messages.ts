/* Textos do pane Source Control (ADR-0004, U6b — o piloto dos textos por chave). Os valores são os que o
   motor de tradução produzia para o texto que estava no markup; dados puros, sem DOM. */
import type { Messages } from "../../../app/i18n";

export const SCM_MESSAGES = {
  en: {
    switchBranch: "Switch branch…",
    current: "current",
    branchWord: "Branch",
    createdFrom: "created from develop",
    firstCommit: "Make the first commit on this branch",
    finishMerge: "Finish: merge into develop and delete the branch",
    finishRelease: "Finish: merge into main with a tag and back into develop",
    onWord: "On",
    ownBranch: ": every task starts on its own branch.",
    startFeature: "Start feature…",
    startFix: "Start fix…",
    startRelease: "Start release…",
    startHotfix: "Start hotfix…",
    onlyReceives: "only receives releases and hotfixes.",
    goDevelop: "Go to develop",
    title: "Source Control", graph: "Commit graph", refresh: "Refresh", message: "Commit message",
    commit: "✓ Commit{staged} to {branch}", staged: "Staged", changes: "Changes", clean: "Working tree clean.",
    gitflowNext: "Gitflow — next step", branches: "Branches", commits: "Commits", openFile: "Open file",
    discard: "Discard", unstage: "Unstage", openGraph: "Open commit graph",
  },
  ptAO: {
    switchBranch: "Mudar de ramo…",
    current: "actual",
    branchWord: "Ramo",
    createdFrom: "criado a partir de develop",
    firstCommit: "Faz o primeiro commit neste ramo",
    finishMerge: "Finalizar: merge em develop e apagar o ramo",
    finishRelease: "Finalizar: merge em main com tag e de volta a develop",
    onWord: "Em",
    ownBranch: ": cada tarefa começa num ramo próprio.",
    startFeature: "Iniciar feature…",
    startFix: "Iniciar fix…",
    startRelease: "Iniciar release…",
    startHotfix: "Iniciar hotfix…",
    onlyReceives: "só recebe releases e hotfixes.",
    goDevelop: "Ir para develop",
    title: "Source Control", graph: "Grafo de commits", refresh: "Actualizar", message: "Mensagem de commit",
    commit: "✓ Commit{staged} em {branch}", staged: "Staged", changes: "Alterações", clean: "Área de trabalho limpa.",
    gitflowNext: "Gitflow — próximo passo", branches: "Ramos", commits: "Commits", openFile: "Abrir ficheiro",
    discard: "Descartar", unstage: "Retirar do stage", openGraph: "Abrir grafo de commits",
  },
} satisfies Messages<string>;
export type ScmKey = keyof typeof SCM_MESSAGES.en;
