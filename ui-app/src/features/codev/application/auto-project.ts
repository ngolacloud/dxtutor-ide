/* ═════════ Co-Dev — caso de uso: o Co-Dev abre a pasta do projecto sozinho (ADR-0017 D2) ═════════
   Sem pasta aberta na app desktop: decide (o modelo leve, ou a regra) se o pedido precisa de um projecto, cria a
   pasta (com os ficheiros que estavam na memória), abre-a e espera que o agente v2 fique disponível — quem chama
   continua a conversa nele. D4: com uma pasta aberta, um projecto novo nasce vazio ao lado. Um pedido de cada vez. Deps injectadas; sem HTML (o cartão é da vista).
   ADR-0024 N3: um projecto tem um tamanho, que escolhe por onde começa; na dúvida a pessoa diz, antes de a pasta nascer. */

import { historyText, isCommand, memoryFiles, requestOf, type ChatLine, type ChosenSize, type CreatedProject, type MemoryFile, type ProjectIntent } from "../domain/auto-project";

export interface AutoProjectStatus {
  /** muda o texto do cartão */
  set(key: AutoProjectCopyKey, params?: Record<string, string | number>): void;
  /** tira o cartão (era uma pergunta solta: nada foi criado) */
  remove(): void;
  /** por baixo do texto: o tamanho, o motivo e os botões que o escolhem ou mudam (`null`: sem eles) */
  triage(s: TriageState | null): void;
  /** o cartão ainda está na conversa (uma conversa nova tira-o) */
  alive(): boolean;
}

/** `ask`: à espera da pessoa. `said`: o dxtutor decidiu. `chosen`: a pessoa escolheu. */
export interface TriageState {
  how: "ask" | "said" | "chosen";
  size: ChosenSize | null;
  reason: string;
}

export type AutoProjectCopyKey = "preparing" | "asking" | "blocked" | "opened" | "openedEmpty" | "failed" | "notOpened" | "preparingBeside" | "openedBeside";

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
  /** `size` `null`: um `/comando`, que já diz por onde se começa. `request`: o pedido, com o que se juntou à espera. */
  | { kind: "opened"; made: CreatedProject; history: string; size: ChosenSize | null; request: string }
  | { kind: "question" }
  | { kind: "failed" }
  /** a conversa foi fechada com a pergunta por responder: nada se criou */
  | { kind: "left" }
  | { kind: "busy" };

export function makeAutoProject(p: AutoProjectPorts) {
  let busy = false;
  /** A pergunta do tamanho, à espera: quem a responde e o que a pessoa escreveu entretanto. */
  let asked: { st: AutoProjectStatus; answer: (s: ChosenSize | null) => void; more: string[] } | null = null;

  /** Há uma pergunta à espera nesta conversa? Uma cujo cartão já saiu (conversa nova) larga-se aqui. */
  function asking(): boolean {
    if (asked && !asked.st.alive()) {
      asked.answer(null);
      asked = null;
    }
    return asked !== null;
  }

  /** `showUser`: a mensagem da pessoa vai para a conversa (o caminho do chat; um `/comando` mostra-a ele próprio).
   *  `beside` (D4): a pasta que está aberta — o projecto novo nasce vazio ao lado dela (nada dela vem com ele, nem a
   *  conversa) e a conversa muda para ele. `blocked`: entre a pergunta e a resposta passou a não se poder mudar de pasta. */
  async function prepare(q: string, opts: { showUser: boolean; beside?: string; blocked?: () => boolean }): Promise<AutoProjectResult> {
    if (asking()) return { kind: "busy" };
    // a question just dropped ends its own `prepare` first
    for (let t = 0; t < 10 && busy; t++) await Promise.resolve();
    if (busy) return { kind: "busy" };
    busy = true;
    try {
      if (opts.showUser) p.user(q);
      const st = p.status();
      const beside = opts.beside ?? null;
      st.set(beside ? "preparingBeside" : "preparing", beside ? { previous: beside } : undefined);
      const history = beside ? "" : historyText(p.history());
      const command = isCommand(q);
      const it = await p.intent(requestOf(q), history).catch((): ProjectIntent => ({ project: command, name: "co-dev-project", source: "guess", size: "unsure", reason: "" }));
      if (!command && !it.project) {
        st.remove();
        return { kind: "question" };
      }
      let request = q;
      let size: ChosenSize | null = null;
      let how: TriageState["how"] = "said";
      if (!command && it.size !== "unsure") size = it.size;
      else if (!command) {
        st.set("asking");
        st.triage({ how: "ask", size: null, reason: it.reason });
        const more: string[] = [];
        size = await new Promise<ChosenSize | null>((answer) => (asked = { st, answer, more }));
        if (asked?.more === more) asked = null;
        if (!size) return { kind: "left" };
        st.triage(null);
        if (opts.blocked?.()) {
          st.set("blocked");
          return { kind: "failed" };
        }
        how = "chosen";
        request = [q, ...more].join("\n\n");
        st.set(beside ? "preparingBeside" : "preparing", beside ? { previous: beside } : undefined);
      }
      let made: CreatedProject;
      try {
        made = await p.create(it.name, beside ? [] : memoryFiles(p.files(), p.root()), request);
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
      if (size) st.triage({ how, size, reason: how === "said" ? it.reason : "" });
      return { kind: "opened", made, history, size, request };
    } finally {
      busy = false;
    }
  }

  return {
    prepare,
    busy: (): boolean => busy,
    asking,
    /** A resposta da pessoa; `false`: não havia pergunta. */
    choose(size: ChosenSize): boolean {
      if (!asking()) return false;
      asked?.answer(size);
      asked = null;
      return true;
    },
    /** O que a pessoa escreve com a pergunta à espera junta-se ao pedido. */
    add(q: string): boolean {
      if (!asking() || !asked || !q.trim()) return false;
      asked.more.push(q.trim());
      p.user(q);
      return true;
    },
  };
}
