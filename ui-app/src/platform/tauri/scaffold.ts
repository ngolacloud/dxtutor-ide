/* ═════════ cliente IPC: New Project (os templates do Delonix) ═════════
   `project_templates`, `project_new_plan` e `project_new` (src-tauri/src/commands/scaffold.rs sobre o crate
   `tutor-scaffold`). Os payloads chegam como `unknown`: a feature `newproject` estreita-os no seu domínio. */
import { invoke, type Invoker } from "./core";

export const scaffoldClient = (inv: Invoker = invoke) => ({
  templates: (): Promise<unknown> => inv<unknown>("project_templates"),
  /** Onde fica e o que acontece; não escreve nada. */
  plan: (parent: string, name: string, template: string, version: string | null, install: boolean, owner: string | null): Promise<unknown> =>
    inv<unknown>("project_new_plan", { parent, name, template, version, install, owner }),
  /** Cria o projecto (depois da aprovação): ficheiros, dependências (`install`), `git init` e o commit
   *  `chore: scaffold`; auditado. Cada fase chega por `scaffold://progress`, a saída da instalação por
   *  `scaffold://output`. */
  create: (parent: string, name: string, template: string, version: string | null, install: boolean, owner: string | null): Promise<unknown> =>
    inv<unknown>("project_new", { parent, name, template, version, install, owner }),
  /* ───── ADR-0017: o Co-Dev abre a pasta do projecto sozinho (`commands/scaffold.rs`) ───── */
  /** A pasta dos projectos (`home` ou a por omissão), se existe e se está autorizada. */
  codevHome: (home: string | null): Promise<unknown> => inv<unknown>("codev_project_home", { home }),
  /** Sem pasta aberta, o pedido precisa de um projecto? e o nome da pasta (o modelo leve, ou a regra). */
  codevIntent: (request: string, context: string, provider: string, model: string | null): Promise<unknown> =>
    inv<unknown>("codev_project_intent", { request, context, provider, model }),
  /** Cria `<pasta dos projectos>/<nome>` com os ficheiros da memória e `git init` (a 1.ª vez pergunta pela pasta
   *  no diálogo nativo); auditado. O `request` fica no brief do projecto (ADR-0024 N2), com os segredos mascarados. */
  codevCreate: (home: string | null, name: string, files: Array<{ path: string; text: string }>, request: string | null = null): Promise<unknown> =>
    inv<unknown>("codev_project_create", { home, name, files, request }),
  /** ADR-0024 N4: a fase em que está um projecto que nasceu de um pedido (`null`: nenhuma a propor). */
  codevPhase: (root: string): Promise<unknown> => inv<unknown>("codev_project_phase", { root }),
  /** As respostas da pessoa, no brief do projecto, com os segredos mascarados; quantas ficaram. */
  codevAnswers: (root: string, answers: Array<{ question: string; answer: string }>): Promise<unknown> =>
    inv<unknown>("codev_project_answers", { root, answers }),
  /* ───── ADR-0024 N5: o arranque de um projecto que nasceu de um pedido ───── */
  /** A pessoa aceita o ADR em `path` como a stack do projecto. */
  startStack: (root: string, path: string): Promise<unknown> => inv<unknown>("codev_kickoff_stack", { root, path }),
  /** O esqueleto de um modelo na pasta do projecto: o que escreveria (`write: false`), ou escreve-o e instala. */
  startTemplate: (root: string, template: string, write: boolean): Promise<unknown> => inv<unknown>("codev_kickoff_template", { root, template, write }),
  /** A issue que cria o esqueleto; a chave dela. */
  startIssue: (root: string): Promise<unknown> => inv<unknown>("codev_kickoff_issue", { root }),
  /** Corre as verificações aprovadas no último commit, numa worktree limpa; se passaram todas. */
  startRun: (root: string, checks: Array<{ name: string; command: string }>): Promise<unknown> => inv<unknown>("codev_kickoff_run", { root, checks }),
});
