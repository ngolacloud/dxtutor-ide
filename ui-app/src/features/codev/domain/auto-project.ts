/* ═════════ Co-Dev — domínio: o Co-Dev abre a pasta do projecto sozinho (ADR-0017 D2) ═════════
   Na app desktop o agente v2 só trabalha numa pasta do disco. Sem pasta aberta, um pedido que precisa de código cria
   `<pasta dos projectos>/<nome>` (o Rust: `codev_project_create`), abre-a e a MESMA conversa continua no agente. Aqui
   só o que é puro: o que da memória vai para a pasta nova, a conversa até aqui e o texto que o agente recebe. */

/** Um ficheiro que a janela tinha na memória, relativo à pasta nova. */
export interface MemoryFile {
  path: string;
  text: string;
}

/** O que o Rust criou (`codev_project::Created`). */
export interface CreatedProject {
  dir: string;
  name: string;
  files: number;
  git: string;
}

/** O que o modelo leve (ou a regra) decidiu (`codev_project::Intent`). */
export interface ProjectIntent {
  project: boolean;
  name: string;
  source: string;
  size: ProjectSize;
  /** porquê esse tamanho, numa linha (pode vir vazio) */
  reason: string;
}

/** ADR-0024 N3: por onde o projecto começa. `small`: um requisito e constrói-se já. `product`: a especificação primeiro.
 *  `unsure`: pergunta-se à pessoa. */
export type ProjectSize = "small" | "product" | "unsure";
/** O que a pessoa pode escolher. */
export type ChosenSize = Exclude<ProjectSize, "unsure">;

export const asSize = (v: unknown): ProjectSize => (v === "small" || v === "product" ? v : "unsure");

export interface ChatLine {
  role: string;
  content: string;
}

/** Os ficheiros da memória (`<root>caminho`), menos os do Learning Track, que vivem noutro sítio. */
export function memoryFiles(fs: Record<string, { content: string }>, root: string): MemoryFile[] {
  return Object.keys(fs)
    .filter((k) => k.startsWith(root))
    .map((k) => ({ path: k.slice(root.length), text: fs[k].content ?? "" }))
    .filter((f) => f.path !== "" && !f.path.startsWith("learn/") && !f.path.endsWith("/"));
}

const LINE_MAX = 1500;
const LINES_MAX = 8;

/** As últimas mensagens da conversa (o chat sem ferramentas), uma por linha, cortadas. */
export function historyText(lines: ChatLine[]): string {
  return lines
    .filter((l) => typeof l.content === "string" && l.content.trim() !== "")
    .slice(-LINES_MAX)
    .map((l) => {
      const who = l.role === "user" ? "person" : "co-dev";
      const text = l.content.trim();
      return `${who}: ${text.length > LINE_MAX ? text.slice(0, LINE_MAX) + " […]" : text}`;
    })
    .join("\n");
}

/** O pedido sem o `/comando` da frente (o que o modelo leve lê para dar o nome). */
export function requestOf(q: string): string {
  const m = /^\/[\w-]+\s*(.*)$/s.exec(q.trim());
  return m ? m[1].trim() || q.trim() : q.trim();
}

/** Um pedido que começa por `/` vai ao agente: precisa sempre de uma pasta. */
export const isCommand = (q: string): boolean => q.trim().startsWith("/");

/** Os `/comando` que trabalham sobre um projecto que JÁ existe: sem pasta aberta nunca criam uma. O `/project` lê o
 *  `.dxtutor/backlog.json` da pasta aberta — uma pasta nova nunca o tem, e o texto a seguir ao comando dava-lhe o nome
 *  («/project criar o projecto e o backlog» criou e abriu `~/Projects/backlog`, 2026-12-22). O `/debug` depura o código
 *  que lá está: numa pasta nova e vazia não há nada para correr. O `/reverse` especifica o código que já existe, e o
 *  `/compact` e o `/mcp` são da conversa aberta: nenhum tem o que fazer numa pasta nova. */
const NEEDS_EXISTING = new Set(["/project", "/debug", "/reverse", "/compact", "/mcp"]);

/** O pedido pode criar a pasta do projecto quando não há nenhuma aberta (ADR-0017 D2)? */
export function mayCreateFolder(q: string): boolean {
  const cmd = q.trim().split(/\s/)[0].toLowerCase();
  return !NEEDS_EXISTING.has(cmd);
}

/** D5: o projecto nasceu deste pedido, por isso o pedido é o primeiro requisito. A porta guiada (E4) continua: o agente
 *  escreve o RF-1 a partir do pedido e pede a ligação (`work.bind`, que a pessoa aprova) no MESMO turno, em vez de parar
 *  a perguntar o que já foi dito — medido ao vivo a 2026-12-20: sem isto, o 1.º pedido acabava sem código. */
export const FIRST_REQUIREMENT =
  " This project was created for this request, so the request is its first requirement. Before production code, write " +
  "it as RF-1 in docs/spec/requirements.md (`## RF-1 — <title>`, `Critérios:` in Dado/Quando/Então taken from what " +
  "was asked; what only the person can decide goes in the requirement as an open question with a reversible " +
  "assumption — do not stop to ask what the request already says), bind it with `ide` work.bind " +
  '{"requirement": "RF-1"} (the person approves it in the chat), then build it in this same turn, with tests. The IDE saved the request in ' +
  "docs/spec/brief.md: what you assume without an answer goes there under Assumptions (Suposições), one line each with its " +
  "consequence and whether it is easy to reverse, and what is decided under Decisions (Decisões); the other two sections " +
  "hold what the person said and refuse your edits.";

/** ADR-0024 N3: um produto começa pela especificação. O pedido vai como `/spec` (o backend expande-o nas instruções dele,
 *  que acabam a propor o `/backlog`); isto é o que se lhe junta. */
export const PRODUCT_FIRST =
  " This project was created for this request, and it is a product: it starts with its specification, not with code. " +
  "Write no production code in this turn. The IDE saved the request in docs/spec/brief.md: what you assume without an " +
  "answer goes there under Assumptions (Suposições), one line each with its consequence and whether it is easy to " +
  "reverse, and what is decided under Decisions (Decisões); the other two sections hold what the person said and refuse " +
  "your edits.";

const started = (q: string, size: ChosenSize): string => (size === "product" ? `/spec ${q}` : q);
const firstStep = (size: ChosenSize): string => (size === "product" ? PRODUCT_FIRST : FIRST_REQUIREMENT);

/** A pessoa mudou o tamanho depois de o projecto começar: o pedido inteiro outra vez, pelo outro caminho. Nada do que já
 *  existe se deita fora. */
export function resized(q: string, size: ChosenSize): string {
  const kept =
    size === "product"
      ? "The person says this project is a product, not a small program. What is already written stays: a requirement that exists keeps its number, and one whose code and tests are done says it is implemented."
      : "The person says this project is a small program, not a product. What is already written stays: if docs/spec/requirements.md already has requirements, bind the one this request needs first instead of writing another.";
  return `${started(q, size)}\n\n[IDE context] ${kept}${firstStep(size)}`;
}

/** O que o agente recebe: o pedido da pessoa e, por baixo, o contexto do IDE (a pasta nova e a conversa antes dela). */
export function continuation(q: string, made: CreatedProject, history: string, size: ChosenSize = "small"): string {
  const files = made.files ? ` It already has the ${made.files} file(s) the editor had before the folder existed.` : "";
  const before = history.trim()
    ? `\nThe conversation before the folder existed (you had no tools then: nothing of it ran):\n${history}\n`
    : "";
  return (
    `${started(q, size)}\n\n[IDE context] The conversation started with no folder open. The IDE created the project folder ` +
    `${made.dir} and opened it: you work there now, with your tools (read, edit, bash, run_tests).${files}${firstStep(size)}${before}`
  );
}

/* ───── D4: com uma pasta aberta, «cria um projecto novo…» cria-o ao lado e a conversa muda para ele ───── */

const NEW_PROJECT = [
  // pt: «um projecto novo», «novo projeto», «uma nova app», «nova aplicação»
  /\b(nov[oa])\s+(projec?to|app|aplica[cç][aã]o|reposit[oó]rio)\b/,
  /\b(projec?to|app|aplica[cç][aã]o|reposit[oó]rio)\s+nov[oa]\b/,
  /\b(projec?to|app|aplica[cç][aã]o)\s+(do|de)\s+zero\b/,
  // en: «a new project», «new app», «a project from scratch»
  /\bnew\s+(project|app|application|repo(sitory)?)\b/,
  /\b(project|app|application)\s+from\s+scratch\b/,
];

/** O pedido é para começar OUTRO projecto (não mudar o que está aberto)? Só a frase explícita conta: «mete isto no
 *  projecto» não, «cria um projecto novo para…» sim. Uma `/comando` nunca (corre na pasta aberta). */
export function wantsNewProject(q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t || t.startsWith("/")) return false;
  return NEW_PROJECT.some((re) => re.test(t));
}

/** O que o agente recebe quando o projecto novo nasceu ao lado da pasta que estava aberta: a pasta nova, vazia (nada
 *  da anterior vem com ela). */
export function besideContext(q: string, made: CreatedProject, previous: string, size: ChosenSize = "small"): string {
  return (
    `${started(q, size)}\n\n[IDE context] The person asked for a new project. The IDE created the project folder ${made.dir} next to ` +
    `the folder that was open (${previous}) and opened it: you work there now, with your tools (read, edit, bash, ` +
    `run_tests). It starts empty: nothing of ${previous} is in it.${firstStep(size)}`
  );
}
