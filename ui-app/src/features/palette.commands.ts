/* Como a paleta mostra e procura os comandos (2026-12-23). Cada comando regista-se com um rótulo «Grupo: Título», uns em
   português, outros em inglês, e há código e testes que o procuram por esse rótulo: ele não muda. Aqui decide-se o que se
   LÊ (uma só língua), o que se procura (as duas) e por que ordem aparece. Puro, sem DOM. */
import type { AppCmd } from "../app/ide-globals";
import type { Messages } from "../app/i18n";

/** Os títulos das duas partes da lista. */
export const PALETTE_LIST_MESSAGES = {
  en: { recent: "Recently used", all: "All commands" },
  ptAO: { recent: "Usados há pouco", all: "Todos os comandos" },
} satisfies Messages<string>;

/** Os grupos na língua da interface. Os que não estão aqui (Git, Co-Dev, LSP…) são iguais nas duas. */
const GROUPS: Readonly<Record<string, string>> = {
  File: "Ficheiro", View: "Ver", Help: "Ajuda", Go: "Ir", Preferences: "Preferências", Project: "Projecto", Run: "Executar",
  Debug: "Depurar", Visualize: "Visualizar", Extensions: "Extensões", Environments: "Ambientes", Agents: "Agentes",
  Tests: "Testes", Preview: "Pré-visualização", "Learning Track": "Percurso de aprendizagem", Hood: "Por baixo do capô",
  Protect: "Protecção", Inbox: "Precisa de ti",
};
const GROUPS_EN: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(GROUPS).map(([en, pt]) => [pt, en]));

/** O título em português dos comandos registados em inglês, pelo rótulo com que se registam. */
export const COMMAND_PT: Readonly<Record<string, string>> = {
  "Git: Merge or Rebase with a Branch…": "Juntar ou rebasear com um ramo…",
  "Git: Find the Commit That Broke a Test (bisect)…": "Encontrar o commit que partiu um teste (bisect)…",
  "PairCode: Host a session": "Abrir uma sessão",
  "PairCode: Join with a token": "Entrar com um token",
  "PairCode: Request control": "Pedir o controlo",
  "PairCode: Give control": "Dar o controlo",
  "PairCode: End session": "Terminar a sessão",
  "File: New Project…": "Novo projecto…",
  "File: Open Folder…": "Abrir pasta…",
  "File: Close Folder": "Fechar a pasta",
  "Help: Walkthroughs": "Guias",
  "Ver: Testing": "Testes",
  "Ver: Run and Debug": "Executar e depurar",
  "Ver: Extensions": "Extensões",
  "Git: File History": "Histórico do ficheiro",
  "Git: Line History (selection)": "Histórico das linhas (selecção)",
  "Git: Compare Branches…": "Comparar ramos…",
  "Git: Interactive Rebase…": "Rebase interactivo…",
  "Git: Undo Last Operation": "Desfazer a última operação",
  "Git: Resolve Merge Conflicts": "Resolver conflitos de merge",
  "Git: Launchpad (pull requests)": "Launchpad (pull requests)",
  "Git: Create Pull Request…": "Criar pull request…",
  "Git: Commit Composer": "Compor commits",
  "Git: Lanes (experimental) on/off": "Ligar ou desligar as lanes (experimental)",
  "Git: Stash Changes": "Guardar as alterações num stash",
  "Git: Stash Including Untracked": "Guardar num stash, com os ficheiros novos",
  "Git: New Worktree…": "Nova worktree…",
  "Git: Amend Last Commit…": "Corrigir o último commit…",
  "Git: Review Changes (working tree)": "Rever as alterações (área de trabalho)",
  "Git: Review Branch…": "Rever um ramo…",
  "Co-Dev: Write Commit Message": "Escrever a mensagem de commit",
  "Co-Dev: Review Staged Changes": "Rever as alterações preparadas",
  "Co-Dev: Explain": "Explicar",
  "Co-Dev: Code Review": "Rever o código",
  "Co-Dev: Under the Hood": "Por baixo do capô",
  "Co-Dev: Run, checkpoints and permissions": "Execução, checkpoints e permissões",
  "Co-Dev: Visualize Execution": "Visualizar a execução",
  "Hood: Machine Code per Line (real)": "Código máquina por linha (real)",
  "Visualize: Trace the Real Execution": "Seguir a execução real",
  "Visualize: Slices and the stack": "Slices e a pilha",
  "Visualize: How a Vec grows": "Como cresce um Vec",
  "Visualize: Ownership: move, borrow, clone, drop": "Ownership: move, borrow, clone, drop",
  "Visualize: Recursion and stack frames": "Recursão e stack frames",
  "Visualize: Bounds checks and panics": "Verificação de limites e panics",
  "Visualize: Integer overflow": "Overflow de inteiros",
  "Visualize: Strings: rodata, heap and UTF-8": "Strings: rodata, heap e UTF-8",
  "Visualize: A use after move (compile error)": "Uso depois de move (erro de compilação)",
  "Ops: IaC Plan, Kubernetes and Cloud": "Plano de IaC, Kubernetes e cloud",
  "Platform: My Queue": "A minha fila",
  "Platform: Review an Infrastructure PR…": "Rever um PR de infra-estrutura…",
  "Platform: Incidents": "Incidentes",
  "Vault: Secrets, Sign-in and Dynamic Credentials": "Segredos, entrada e credenciais dinâmicas",
  "Protect: Install the Pre-commit Hook…": "Instalar o hook de pre-commit…",
  "Deploy: Guided Deploy to Staging or Production": "Deploy guiado para staging ou produção",
  "Project: Dependencies (outdated and vulnerable)": "Dependências (desactualizadas e vulneráveis)",
  "Project: Onboarding Map": "Mapa de entrada no projecto",
  "Project: RUN the whole stack": "Correr a stack toda",
  "Project: Stop the stack": "Parar a stack",
  "Project: Deploy to Kubernetes": "Deploy para o Kubernetes",
  "Project: System architecture": "Arquitectura do sistema",
  "Project: Board": "Quadro",
  "Project: Backlog": "Backlog",
  "Project: Reports": "Relatórios",
  "Debug: Attach to a Process…": "Ligar a um processo…",
  "Debug: Debug Test…": "Depurar um teste…",
  "Debug: Record and Replay Test…": "Gravar e repetir um teste…",
  "Debug: Run to Cursor": "Correr até ao cursor",
  "Debug: Step Out": "Sair da função",
  "Debug: Step Over": "Passar por cima",
  "Debug: Restart": "Recomeçar",
  "Debug: Start Debugging": "Iniciar depuração",
  "Debug: Stop": "Parar",
  "Debug: Toggle Breakpoint": "Pôr ou tirar breakpoint",
  "Learning Track: Continue": "Continuar",
  "Learning Track: Change language or level…": "Mudar de linguagem ou de nível…",
  "Preferences: Language — English": "Língua — English",
  "Preferences: Language — Português (Angola)": "Língua — Português (Angola)",
  "Infra: Connect container socket": "Ligar ao socket dos contentores",
  "Infra: Connect cluster (KUBECONFIG)": "Ligar ao cluster (KUBECONFIG)",
  "Infra: Attach project to a container": "Ligar o projecto a um contentor",
  "Harness: Apply template — Study": "Aplicar o modelo — Study",
  "Harness: Apply template — Pair programming": "Aplicar o modelo — Pair programming",
  "Harness: Apply template — Cloud-native team": "Aplicar o modelo — Cloud-native team",
  "Harness: Apply template — Critical systems": "Aplicar o modelo — Critical systems",
  "Harness: Apply template — ERP module (Odoo)": "Aplicar o modelo — ERP module (Odoo)",
  "View: Tasks": "Tarefas",
  "View: Run and Debug": "Executar e depurar",
  "View: Extensions": "Extensões",
  "View: Run log": "Registo de execução",
  "Extensions: Install from VSIX…": "Instalar de um VSIX…",
  "Environments: Open": "Abrir",
  "Environments: Promote Local → Staging": "Promover de local para staging",
  "Environments: Promote Staging → Production": "Promover de staging para produção",
  "Studio: Compare design with Local": "Comparar o desenho com o ambiente local",
  "Go to Symbol in Editor…": "Ir para um símbolo no editor…",
  "Go to Symbol in Workspace…": "Ir para um símbolo no projecto…",
  "Show Type Hierarchy": "Mostrar a hierarquia de tipos",
  "Run: Run Project": "Correr o projecto",
  "Run: Select Configuration…": "Escolher o que correr…",
  "Run: Stop": "Parar",
  "Run: Toggle Debug Logs": "Ligar ou desligar os logs de debug",
  "Tests: Run All (live)": "Correr todos (ao vivo)",
};

const own = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
/** «Grupo: Título» → as duas partes; um comando sem grupo fica só com o título. */
export function splitLabel(l: string): { group: string; title: string } {
  const m = /^([^:]{2,30}): (.+)$/s.exec(l);
  return m ? { group: m[1], title: m[2] } : { group: "", title: l };
}

export interface PaletteCmd { source: string; group: string; title: string; key: string; run: () => void; /** o mesmo rótulo na outra língua, se vem de um catálogo */ other?: string }
/** Os rótulos que já nascem de um catálogo, na língua do arranque: um texto → o par [en, pt], para o ler e procurar nas duas.
    Um rótulo com parâmetro («Run Sprint {n}») encontra-se pelo texto já preenchido. */
export type LabelPairs = (label: string) => readonly [string, string] | undefined;
export function labelPairs(...ms: Messages<string>[]): LabelPairs {
  const exact = new Map<string, readonly [string, string]>(), filled: Array<{ re: RegExp; pair: readonly [string, string] }> = [];
  const quote = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const m of ms) for (const k of Object.keys(m.en)) {
    const pair = [m.en[k], m.ptAO[k]] as const;
    for (const text of pair) {
      if (/\{\w+\}/.test(text)) filled.push({ re: new RegExp(`^${text.split(/(\{\w+\})/).map((x) => (/^\{\w+\}$/.test(x) ? `(?<${x.slice(1, -1)}>.+)` : quote(x))).join("")}$`), pair });
      else exact.set(text, pair);
    }
  }
  return (label) => {
    const hit = exact.get(label);
    if (hit) return hit;
    for (const { re, pair } of filled) {
      const g = re.exec(label)?.groups;
      if (g) return [0, 1].map((n) => pair[n].replace(/\{(\w+)\}/g, (all, x: string) => g[x] ?? all)) as unknown as readonly [string, string];
    }
    return undefined;
  };
}
/** O que a paleta mostra: cada comando na língua `en`/pt, sem repetidos. `tr` é o motor de tradução (`trText`). */
export function paletteCommands(cmds: readonly AppCmd[], en: boolean, tr: (s: string) => string | null, pairs: LabelPairs = () => undefined): PaletteCmd[] {
  const out = new Map<string, PaletteCmd>();
  for (const [source, key, run] of cmds) {
    const known = !en && own(COMMAND_PT, source), pair = pairs(source);
    const { group: g, title } = splitLabel(known ? source : pair ? pair[en ? 0 : 1] : tr(source) || source);
    const groups = en ? GROUPS_EN : GROUPS;
    const c: PaletteCmd = { source, group: own(groups, g) ? groups[g] : g, title: known ? COMMAND_PT[source] : title, key, run, other: pair?.[en ? 1 : 0] };
    const id = `${c.group}: ${c.title}`.toLowerCase(), had = out.get(id);
    if (!had) out.set(id, c);
    else if (!had.key && c.key) had.key = c.key;
  }
  return [...out.values()];
}

const fold = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const subsequence = (q: string, s: string): boolean => { let i = 0; for (const c of s) if (c === q[i] && ++i === q.length) return true; return !q.length; };
/** Quão bem um comando responde à pesquisa: 0 é o melhor, −1 é não responder. Vale o texto mostrado e o do registo. */
export function rankCommand(query: string, c: PaletteCmd): number {
  const q = fold(query.trim()), title = fold(c.title), shown = fold(c.group ? `${c.group}: ${c.title}` : c.title), src = fold(c.other ? `${c.source}\n${c.other}` : c.source), other = fold(c.other ?? "");
  if (title.startsWith(q) || shown.startsWith(q) || src.startsWith(q) || (other && other.startsWith(q))) return 0;
  if (shown.includes(q) || src.includes(q)) return 1;
  const ws = q.split(/\s+/);
  if (ws.every((w) => shown.includes(w)) || ws.every((w) => src.includes(w))) return 2;
  return subsequence(q.replace(/\s+/g, ""), shown) || subsequence(q.replace(/\s+/g, ""), src) ? 3 : -1;
}

/** A lista da paleta: com pesquisa, por relevância; sem ela, os usados há pouco e depois todos por ordem alfabética. */
export function arrangeCommands(query: string, cmds: PaletteCmd[], recent: readonly string[]): { recent: PaletteCmd[]; rest: PaletteCmd[] } {
  if (query.trim()) {
    const ranked = cmds.map((c, i) => ({ c, i, r: rankCommand(query, c) })).filter((x) => x.r >= 0).sort((a, b) => a.r - b.r || a.i - b.i);
    return { recent: [], rest: ranked.map((x) => x.c) };
  }
  const top = recent.map((l) => cmds.find((c) => c.source === l)).filter((c): c is PaletteCmd => !!c), used = new Set(top);
  const name = (c: PaletteCmd): string => (c.group ? `${c.group}: ${c.title}` : c.title);
  return { recent: top, rest: cmds.filter((c) => !used.has(c)).sort((a, b) => name(a).localeCompare(name(b))) };
}
/** Os comandos usados há pouco, o último primeiro, sem repetidos. */
export const pushRecent = (list: readonly string[], source: string, max = 5): string[] => [source, ...list.filter((l) => l !== source)].slice(0, max);
