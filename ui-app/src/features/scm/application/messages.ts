/* Textos que o motor do git mostra — nasceram em português sem par no motor de tradução; com chave
   (ADR-0004, U6b): en + ptAO, os valores ptAO iguais aos textos de antes. O motor recebe a porta `copy`
   (a composição, `../../scm.ts`, injecta `translator(…)`); sem ela, `ptCopy` (o comportamento de antes). */
import type { Messages } from "../../../app/i18n";
import { fixedCopy } from "../../../app/i18n-copy";

export const SCM_ENGINE_MESSAGES = {
  en: {
    noRepo: "No git repository — open a folder with git in the desktop app",
    committed: "Commit {h} on {b} · {n} file(s)", branchExists: "The branch already exists: {b}",
    flowStart: "start of {b} from {from}", discarded: "Changes discarded: {name}",
    gitAtHost: "git runs on {peer}'s machine — use the shared terminal while you drive",
    flowNotOn: "You are on {b}, which is not a gitflow branch (feature, fix, release or hotfix)",
    flowNoTarget: "There is no {b} branch, so {branch} cannot be finished. Create it first.",
    flowAsk: "Merge {branch} into {into} and delete {branch}",
    flowScope: "branch {b}",
    flowMoved: "You are no longer on {b}: nothing was done",
    flowDone: "{branch} merged into {into} and deleted",
    flowDoneTag: "{branch} merged into {into}, tagged {tag} and deleted",
    flowConflicts: "The merge of {branch} into {b} has conflicts. Solve them in the Merge tab. {branch} was not deleted.",
    flowStopped: "Gitflow stopped at \"{step}\": {why}. The steps after it did not run.",
    nothingToCommit: "Nothing to commit",
    writeMessage: "Write the commit message",
    unknownBranch: "Unknown branch: {b}",
    committedShort: "Commit {h} · {n} file(s)",
  },
  ptAO: {
    noRepo: "Sem repositório git — abre uma pasta com git na app desktop",
    committed: "Commit {h} em {b} · {n} ficheiro(s)", branchExists: "O ramo já existe: {b}",
    flowStart: "início de {b} a partir de {from}", discarded: "Alterações descartadas: {name}",
    gitAtHost: "O git corre na máquina de {peer} — usa o terminal partilhado enquanto conduzes",
    flowNotOn: "Estás em {b}, que não é um ramo de gitflow (feature, fix, release ou hotfix)",
    flowNoTarget: "Não há um ramo {b}, por isso {branch} não se pode finalizar. Cria-o primeiro.",
    flowAsk: "Fazer merge de {branch} em {into} e apagar {branch}",
    flowScope: "ramo {b}",
    flowMoved: "Já não estás em {b}: nada foi feito",
    flowDone: "{branch} entrou em {into} e foi apagado",
    flowDoneTag: "{branch} entrou em {into}, com a tag {tag}, e foi apagado",
    flowConflicts: "O merge de {branch} em {b} tem conflitos. Resolve-os no separador Merge. {branch} não foi apagado.",
    flowStopped: "O gitflow parou em «{step}»: {why}. Os passos seguintes não correram.",
    nothingToCommit: "Nada para commitar",
    writeMessage: "Escreve a mensagem de commit",
    unknownBranch: "Ramo desconhecido: {b}",
    committedShort: "Commit {h} · {n} ficheiro(s)",
  },
} satisfies Messages<string>;

export type ScmEngineKey = keyof typeof SCM_ENGINE_MESSAGES.en;
export type ScmCopy = (key: ScmEngineKey, params?: Record<string, string | number>) => string;
/** Sem porta injectada: os textos de antes (português). */
export const ptCopy: ScmCopy = fixedCopy(SCM_ENGINE_MESSAGES.ptAO);
