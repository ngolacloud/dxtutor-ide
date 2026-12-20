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
}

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

/** O que o agente recebe: o pedido da pessoa e, por baixo, o contexto do IDE (a pasta nova e a conversa antes dela). */
export function continuation(q: string, made: CreatedProject, history: string): string {
  const files = made.files ? ` It already has the ${made.files} file(s) the editor had before the folder existed.` : "";
  const before = history.trim()
    ? `\nThe conversation before the folder existed (you had no tools then: nothing of it ran):\n${history}\n`
    : "";
  return (
    `${q}\n\n[IDE context] The conversation started with no folder open. The IDE created the project folder ` +
    `${made.dir} and opened it: you work there now, with your tools (read, edit, bash, run_tests).${files}${before}`
  );
}
