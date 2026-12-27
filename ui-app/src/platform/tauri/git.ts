/* ═════════ cliente IPC: git (leitura) — ADR-0004, U2 ═════════
   Contratos de `git_log`, `git_show`, `git_changes` (src-tauri/src/commands/git.rs). */
import { invoke, type Invoker } from "./core";

/** `tutor_eval::git::GitCommit` (o último `max` de `git log --all`, mais recente primeiro). */
/** como acabou um merge: feito, ou parado nos conflitos (o merge fica a meio) — ADR-0012 */
export type MergeOutcome = { kind: "merged" } | { kind: "conflicts"; files: string[] };

export interface GitCommit {
  hash: string;
  short: string;
  parents: string[];
  subject: string;
  author: string;
  date: string;
  refs: string[];
}

/** `tutor_eval::git::Identity`: quem assina os commits (o `user.name`/`user.email`; null onde não está posto). */
export interface GitIdentity { name: string | null; email: string | null }

/** `tutor_eval::git::Stamp`: um commit como o Project o liga às issues (a hora em milissegundos). */
export interface GitStamp { hash: string; subject: string; at: number }

/** `tutor_eval::git::GitChange` (porcelain: estado, índice, árvore). */
export interface GitChange {
  path: string;
  status: string;
  index: string;
  work: string;
}

export const gitClient = (inv: Invoker = invoke) => ({
  log: (root: string, max?: number): Promise<GitCommit[]> => inv<GitCommit[]>("git_log", { root, max: max ?? null }),
  show: (root: string, hash: string): Promise<string> => inv<string>("git_show", { root, hash }),
  changes: (root: string): Promise<GitChange[]> => inv<GitChange[]>("git_changes", { root }),
  /** muda de ramo (`checkout <ramo> --`) */
  checkout: (root: string, branch: string): Promise<void> => inv<void>("git_checkout", { root, branch }),
  /** cria o ramo e muda para ele (`checkout -b <ramo> --`) */
  createBranch: (root: string, name: string): Promise<void> => inv<void>("git_create_branch", { root, name }),
  /** o ramo actual (ou o commit curto, destacado); null fora de um repositório */
  branch: (root: string): Promise<string | null> => inv<string | null>("git_branch", { root }),
  /** `git init -b main` na pasta aberta — ADR-0012 */
  init: (root: string): Promise<string> => inv<string>("git_init", { root }),
  /** uma tag anotada no HEAD (a do release/hotfix do gitflow) — ADR-0012 */
  tag: (root: string, tag: string, message: string): Promise<void> => inv<void>("git_tag", { root, tag, message }),
  /** apaga um ramo já fundido (`branch -d`, nunca `-D`) — ADR-0012 */
  deleteBranch: (root: string, name: string): Promise<void> => inv<void>("git_delete_branch", { root, name }),
  /** o commit do Source Control: o índice como está, mais os `paths` (relativos à pasta) inteiros (`whole`) ou com o
   *  índice vazio; o secret scan antes. Devolve a linha de resumo do git — ADR-0012 */
  commitChanges: (root: string, message: string, paths: string[], whole: boolean): Promise<string> =>
    inv<string>("git_commit_changes", { root, message, paths, whole }),
  /** o merge de um ramo no actual (`merge --no-ff`); em conflito fica a meio, outra falha é desfeita — ADR-0012 */
  mergeBranch: (root: string, src: string, message: string): Promise<MergeOutcome> => inv<MergeOutcome>("git_merge_branch", { root, src, message }),
  /** o grafo: o ramo actual, os últimos commits de todas as refs com os ficheiros, os ramos e as tags — ADR-0012 */
  graph: (root: string): Promise<GitGraph> => inv<GitGraph>("git_graph", { root }),
  /** a pasta aberta no repositório e o que difere do HEAD debaixo dela (null: não é um repositório) — ADR-0012 */
  opened: (root: string): Promise<GitOpened | null> => inv<GitOpened | null>("git_opened", { root }),
  /** o texto do HEAD de cada caminho (relativo à pasta), pela ordem; null onde não é um ficheiro no HEAD */
  headTexts: (root: string, paths: string[]): Promise<(string | null)[]> => inv<(string | null)[]>("git_head_texts", { root, paths }),
  /** a identidade git da pasta (a dela, senão a global), ou a global sem pasta (null) — ADR-0012 */
  identity: (root: string | null): Promise<GitIdentity> => inv<GitIdentity>("git_identity", { root }),
  /** os últimos `max` commits de todos os ramos, com o assunto e a hora, mais recente primeiro — ADR-0012 */
  stamps: (root: string, max: number): Promise<GitStamp[]> => inv<GitStamp[]>("git_stamps", { root, max }),
  /** o comando exacto e a pasta de um clone, antes da aprovação (r23 F6) */
  clonePlan: (url: string, parentDir: string): Promise<ClonePlan> => inv<ClonePlan>("git_clone_plan", { url, parentDir }),
  /** clona para `parentDir/<nome>` (como o plano mostra) e devolve a pasta nova */
  clone: (url: string, parentDir: string): Promise<string> => inv<string>("git_clone", { url, parentDir }),
});

/** `tutor_eval::gitwork::graph::Graph`: `head` é o `rev-parse --abbrev-ref HEAD` (`HEAD` destacado ou antes do
 *  1.º commit); os commits do mais novo para o mais antigo (hashes inteiros, `time` em segundos); uma tag anotada
 *  já vem com o commit. */
export interface GitGraph {
  head: string;
  commits: { hash: string; parents: string[]; author: string; time: number; subject: string; files: string[] }[];
  branches: { name: string; sha: string }[];
  tags: { name: string; sha: string }[];
}
/** `tutor_eval::gitwork::opened::Opened`: o prefixo da pasta no repositório e o `git status` debaixo dela
 *  (`xy` são as duas colunas; `path` relativo à pasta, o novo de um rename). */
export interface GitOpened { prefix: string; entries: { xy: string; path: string }[] }

/** `tutor_eval::git::ClonePlan` (r23 F6). */
export interface ClonePlan { url: string; parent: string; name: string; target: string; exists: boolean; command: string }

export type GitClient = ReturnType<typeof gitClient>;
