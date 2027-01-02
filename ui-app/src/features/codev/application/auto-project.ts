/* ═════════ Co-Dev — caso de uso: o Co-Dev abre a pasta do projecto sozinho (ADR-0017 D2) ═════════
   Sem pasta aberta na app desktop: decide (o modelo leve, ou a regra) se o pedido precisa de um projecto, cria a
   pasta (com os ficheiros que estavam na memória), abre-a e espera que o agente v2 fique disponível — quem chama
   continua a conversa nele. D4: com uma pasta aberta, um projecto novo nasce vazio ao lado. Um pedido de cada vez. Deps injectadas; sem HTML (o cartão é da vista). */

import { historyText, isCommand, memoryFiles, requestOf, type ChatLine, type CreatedProject, type MemoryFile, type ProjectIntent } from "../domain/auto-project";

export interface AutoProjectStatus {
  /** muda o texto do cartão */
  set(key: AutoProjectCopyKey, params?: Record<string, string | number>): void;
  /** tira o cartão (era uma pergunta solta: nada foi criado) */
  remove(): void;
}

export type AutoProjectCopyKey = "preparing" | "opened" | "openedEmpty" | "failed" | "notOpened" | "preparingBeside" | "openedBeside";

export interface AutoProjectPorts {
  intent(request: string, context: string): Promise<ProjectIntent>;
  /** `request`: as palavras da pessoa, que ficam no brief do projecto (ADR-0024 N2) */
  create(name: string, files: MemoryFile[], request: string): Promise<CreatedProject>;
  /** abre a pasta como workspace; `false` se não abriu */
  open(dir: string): Promise<boolean>;
  /** o agente v2 já está disponível (pasta aberta, fornecedor com agente) */
  ready(): boolean;
  /** o que a janela tem na memória e a raiz dessas chaves */
  files(): Record<string, { content: string }>;
  root(): string;
  /** a conversa até aqui (o chat sem ferramentas) */
  history(): ChatLine[];
  /** a mensagem da pessoa na conversa, e o cartão de estado */
  user(q: string): void;
  status(): AutoProjectStatus;
  sleep(ms: number): Promise<void>;
}

export type AutoProjectResult =
  | { kind: "opened"; made: CreatedProject; history: string }
  | { kind: "question" }
  | { kind: "failed" }
  | { kind: "busy" };

export function makeAutoProject(p: AutoProjectPorts) {
  let busy = false;

  /** `showUser`: a mensagem da pessoa vai para a conversa (o caminho do chat; um `/comando` mostra-a ele próprio).
   *  `beside` (D4): a pasta que está aberta — o projecto novo nasce vazio ao lado dela (nada dela vem com ele, nem a
   *  conversa) e a conversa muda para ele. */
  async function prepare(q: string, opts: { showUser: boolean; beside?: string }): Promise<AutoProjectResult> {
    if (busy) return { kind: "busy" };
    busy = true;
    try {
      if (opts.showUser) p.user(q);
      const st = p.status();
      const beside = opts.beside ?? null;
      st.set(beside ? "preparingBeside" : "preparing", beside ? { previous: beside } : undefined);
      const history = beside ? "" : historyText(p.history());
      const command = isCommand(q);
      const it = await p.intent(requestOf(q), history).catch((): ProjectIntent => ({ project: command, name: "co-dev-project", source: "guess" }));
      if (!command && !it.project) {
        st.remove();
        return { kind: "question" };
      }
      let made: CreatedProject;
      try {
        made = await p.create(it.name, beside ? [] : memoryFiles(p.files(), p.root()), q);
      } catch (e) {
        st.set("failed", { error: e instanceof Error ? e.message : String(e) });
        return { kind: "failed" };
      }
      if (!(await p.open(made.dir).catch(() => false))) {
        st.set("notOpened", { dir: made.dir });
        return { kind: "failed" };
      }
      for (let t = 0; t < 100 && !p.ready(); t++) await p.sleep(100);
      if (!p.ready()) {
        st.set("notOpened", { dir: made.dir });
        return { kind: "failed" };
      }
      if (beside) st.set("openedBeside", { dir: made.dir, name: made.name, previous: beside });
      else st.set(made.files ? "opened" : "openedEmpty", { dir: made.dir, name: made.name, n: made.files });
      return { kind: "opened", made, history };
    } finally {
      busy = false;
    }
  }

  return { prepare, busy: (): boolean => busy };
}
