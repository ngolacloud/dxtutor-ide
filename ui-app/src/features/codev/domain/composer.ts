/* ═══════════ Co-Dev — domínio: o compositor da conversa ═══════════
   Os dados e as regras do compositor ao estilo do chat do Claude: catálogo de modelos
   por provedor, níveis de esforço, os modos (Manual/Assistido/Plano/Auto), a lista de
   acções do menu «/», e como os anexos entram no pedido. Só identificadores: os textos estão no
   `ui/composer-messages.ts` (ADR-0011, C2f). Puro: sem DOM, sem window. */

/* ───── esforço ───── */

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

/** Valor guardado → nível (desconhecido → `high`, o valor por omissão do harness). */
export const parseEffort = (s: string | null | undefined): Effort =>
  (EFFORTS as readonly string[]).includes(s ?? "") ? (s as Effort) : "high";

/* ───── modelos ───── */

export type ModelDesc =
  | "everyday" | "hardest" | "efficient" | "fastest" | "openaiBalance" | "openaiStrong" | "googleFast" | "googleBest"
  | "ollama" | "gateway" | "settings";

export interface ModelOption {
  id: string;
  label: string;
  /** A chave do texto que o descreve (`model_<desc>` no catálogo do compositor). */
  desc: ModelDesc;
  recommended?: boolean;
}

/** Os modelos que o compositor oferece por provedor. O Ollama mostra o configurado. */
export const MODEL_CATALOG: Record<string, ModelOption[]> = {
  claude: [
    { id: "claude-opus-5-5", label: "Opus 5.5", desc: "everyday", recommended: true },
    { id: "claude-fable-5-2", label: "Fable 5.2", desc: "hardest" },
    { id: "claude-sonnet-5-5", label: "Sonnet 5.5", desc: "efficient" },
    { id: "claude-haiku-5-5", label: "Haiku 5.5", desc: "fastest" },
  ],
  codex: [
    { id: "gpt-4.1", label: "GPT-4.1", desc: "openaiBalance", recommended: true },
    { id: "gpt-5", label: "GPT-5", desc: "openaiStrong" },
  ],
  gemini: [
    { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", desc: "googleFast", recommended: true },
    { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", desc: "googleBest" },
  ],
};

/** Nome curto para o chip: `claude-opus-5-5` → `Opus 5.5`; desconhecido → o próprio id. */
export function modelLabel(provider: string, model: string): string {
  const hit = (MODEL_CATALOG[provider] ?? []).find((m) => m.id === model);
  if (hit) return hit.label;
  const c = /^claude-([a-z]+)-(\d+)(?:-(\d+))?$/.exec(model);
  if (c) return `${c[1][0].toUpperCase()}${c[1].slice(1)} ${c[2]}${c[3] ? "." + c[3] : ""}`;
  return model || provider;
}

/** Os nomes de exemplo do protótipo que nenhuma API aceita → o modelo por omissão do
 *  provedor (o mesmo que `codev_agent::resolve_model` usa no backend). */
const PLACEHOLDER: Record<string, string> = { "gpt-codex": "gpt-4.1", "gemini-pro": "gemini-2.5-flash" };
export const effectiveModel = (model: string): string => PLACEHOLDER[model] ?? model;

/** O esforço vai ao Claude (matriz da F8) e, no Ollama, «Baixo» desliga o raciocínio do modelo. */
export const supportsEffort = (provider: string): boolean => provider === "claude" || provider === "ollama";

/* ───── modos ───── */

export type ComposerMode = "manual" | "assist" | "plan" | "auto";

/** Os modos, pela ordem do menu. */
export const MODES: readonly ComposerMode[] = ["manual", "assist", "plan", "auto"];

/** Shift+Tab: o modo seguinte, pela ordem do menu. */
export function nextMode(current: ComposerMode): ComposerMode {
  return MODES[(MODES.indexOf(current) + 1) % MODES.length];
}

/* ───── menu «/» ───── */

export type SlashId =
  | "attach" | "mention" | "clear" | "rewind" | "resume" | "export" | "dictlang" | "model"
  | "effort" | "pace" | "mode" | "plan" | "persona" | "commands" | "test" | "lint"
  | "spec" | "reverse" | "debug" | "pricing" | "workflow" | "backlog" | "project";

export interface SlashAction {
  id: SlashId;
  group: "context" | "model" | "agent";
  hint?: string;
  /** os outros nomes do comando (o da outra língua): funcionam e filtram, mas a lista só mostra o `hint` */
  aliases?: readonly string[];
}

/** Os comandos com um nome por língua. Os dois funcionam sempre; a lista mostra o da língua da interface. */
const COMMAND_NAMES = {
  rewind: { en: "/revert", ptAO: "/reverter" },
  resume: { en: "/resume", ptAO: "/retomar" },
  plan: { en: "/plan", ptAO: "/plano" },
  commands: { en: "/commands", ptAO: "/comandos" },
} as const;

export type NamedCommand = keyof typeof COMMAND_NAMES;
type CommandLocale = "en" | "ptAO";

/** O nome de um comando na língua dada (`plan` → `/plan` ou `/plano`). */
export const commandName = (id: NamedCommand, locale: CommandLocale): string => COMMAND_NAMES[id][locale];

const isNamed = (id: string): id is NamedCommand => id in COMMAND_NAMES;

/** O comando com que o texto começa, escrito em qualquer das línguas, e o que vem a seguir. */
export function namedCommand(q: string): { id: NamedCommand; rest: string } | null {
  const m = /^(\/\S+)(?:\s+([\s\S]*))?$/.exec(q);
  if (!m) return null;
  const id = (Object.keys(COMMAND_NAMES) as NamedCommand[]).find((k) => Object.values<string>(COMMAND_NAMES[k]).includes(m[1]));
  return id ? { id, rest: m[2] ?? "" } : null;
}

/** As acções do «/»; o texto de cada uma é o `act_<id>` do catálogo do compositor. O comando das que têm um nome por
 *  língua vem do `slashActions`. */
export const SLASH_ACTIONS: SlashAction[] = [
  { id: "attach", group: "context" },
  { id: "mention", group: "context" },
  { id: "clear", group: "context" },
  { id: "rewind", group: "context" },
  { id: "resume", group: "context" },
  { id: "export", group: "context" },
  { id: "dictlang", group: "context" },
  { id: "model", group: "model" },
  { id: "effort", group: "model" },
  { id: "pace", group: "agent" },
  { id: "mode", group: "agent", hint: "⇧Tab" },
  { id: "plan", group: "agent" },
  { id: "persona", group: "agent" },
  { id: "commands", group: "agent" },
  { id: "test", group: "agent", hint: "/test" },
  { id: "lint", group: "agent", hint: "/lint" },
  { id: "spec", group: "agent", hint: "/spec" },
  { id: "reverse", group: "agent", hint: "/reverse" },
  { id: "debug", group: "agent", hint: "/debug" },
  { id: "pricing", group: "agent", hint: "/pricing" },
  { id: "workflow", group: "agent", hint: "/workflow" },
  { id: "backlog", group: "agent", hint: "/backlog" },
  { id: "project", group: "agent", hint: "/project" },
];

/** As acções com os comandos na língua da interface. */
export const slashActions = (locale: CommandLocale): SlashAction[] =>
  SLASH_ACTIONS.map((a) => {
    if (!isNamed(a.id)) return a;
    const hint = commandName(a.id, locale);
    return { ...a, hint, aliases: Object.values<string>(COMMAND_NAMES[a.id]).filter((n) => n !== hint) };
  });

/** Sem maiúsculas nem acentos, para comparar o que se escreve. */
export const fold = (s: string): string =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** Filtra as acções pelo texto que a pessoa vê, dado por `text` (sem acentos nem maiúsculas; também pelo atalho). */
export function filterActions(list: SlashAction[], q: string, text: (a: SlashAction) => { label: string; group: string }): SlashAction[] {
  const f = fold(q.replace(/^\//, "").trim());
  if (!f) return list;
  return list.filter((a) => {
    const { label, group } = text(a);
    return fold(label).includes(f) || [a.hint ?? "", ...(a.aliases ?? [])].some((n) => fold(n).includes(f)) || fold(group).startsWith(f);
  });
}

/* ───── ditado ───── */

/** As línguas do ditado (whisper `-l`). Português por omissão: a detecção automática
 *  falha muito em frases curtas e trocava português por espanhol/galego. O nome de uma língua é o dela; o `auto`
 *  tem texto com chave (`langAuto`). */
export const DICTATION_LANGS: Array<{ id: string; label?: string }> = [
  { id: "pt", label: "Português" },
  { id: "en", label: "English" },
  { id: "auto" },
];

/** A língua do ditado: a escolhida ou, por escolher, a da interface (`fallback`). */
export const parseDictationLang = (s: string | null | undefined, fallback: "en" | "pt"): string =>
  DICTATION_LANGS.some((l) => l.id === s) ? (s as string) : fallback;

/* ───── anexos ───── */

export interface Attachment {
  id: string;
  kind: "file" | "mention" | "snippet" | "image";
  name: string;
  /** `file`: o texto do ficheiro carregado; `mention`: vazio (o agente lê-o); `snippet`: o
   *  contexto que outra feature mandou com `codev.ask` (selecção, hunk, problema…). */
  content?: string;
  /** `snippet`: de que tipo é o contexto (`selection`, `hunk`, `problem`…). */
  context?: string;
  /** `mention`: o caminho no projecto. */
  path?: string;
  size?: number;
  /** `image` (H5c): os bytes em base64 — seguem à parte do texto, para o modelo ver a imagem. */
  data?: string;
}

/** O chip de uma menção (fase 8: também pastas, arrastadas do explorador): o caminho relativo — uma pasta acaba
 *  em `/`, a raiz é `./` — e o nome que o chip mostra (o último segmento; numa pasta, com a `/`). */
export function mentionOf(rel: string, dir = false): { path: string; name: string } {
  const clean = rel.replace(/^\.?\/+/, "").replace(/\/+$/, "");
  if (!dir) return { path: clean, name: clean.split("/").pop() || clean };
  if (!clean || clean === ".") return { path: "./", name: "./" };
  return { path: `${clean}/`, name: `${clean.split("/").pop()}/` };
}

/** H5c: o tecto de uma imagem (bytes; o backend volta a verificar) e de imagens por mensagem. */
export const MAX_IMAGE_BYTES = 3_750_000;
export const MAX_IMAGES = 8;

/** H5c: as imagens que o modelo recebe. */
export function isImageFile(mime: string): boolean {
  return ["image/png", "image/jpeg", "image/gif", "image/webp"].includes(mime);
}

/** H5c: o tipo de uma imagem pelos primeiros bytes (em base64), como o backend a lê (`Image::sniff`); `null` se não
 *  for PNG, JPEG, GIF nem WebP. */
export function imageKindOf(b64: string): "png" | "jpeg" | "gif" | "webp" | null {
  if (b64.startsWith("iVBORw0KGgo")) return "png";
  if (b64.startsWith("/9j/")) return "jpeg";
  if (b64.startsWith("R0lGODdh") || b64.startsWith("R0lGODlh")) return "gif";
  if (b64.startsWith("UklGR") && b64.slice(12, 16) === "RUJQ") return "webp"; // "RIFF" … "(W)EBP"
  return null;
}

/** H5c: o base64 de um data URL (`data:image/png;base64,…`), ou nada. */
export function base64OfDataUrl(url: string): string | null {
  const m = /^data:image\/(png|jpeg|gif|webp);base64,(.+)$/.exec(url);
  return m ? m[2] : null;
}

/** H5c: as imagens anexadas, como seguem para o agente. */
export function imagesOf(atts: Attachment[]): Array<{ name: string; data: string }> {
  return atts.filter((a) => a.kind === "image" && a.data).map((a) => ({ name: a.name, data: a.data as string }));
}

/** Tecto por anexo carregado (o resto é cortado com aviso no próprio texto). */
export const MAX_ATTACHMENT = 200 * 1024;

export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Texto (as imagens são anexos à parte, `isImageFile`; áudio, vídeo e binários não seguem). */
export function isTextFile(name: string, mime: string): boolean {
  if (mime.startsWith("text/") || /json|xml|yaml|toml|javascript|typescript|sql|x-sh/.test(mime)) return true;
  if (mime.startsWith("image/") || mime.startsWith("audio/") || mime.startsWith("video/")) return false;
  return /\.(md|txt|rs|ts|tsx|js|jsx|json|ya?ml|toml|py|go|java|kt|c|h|cpp|hpp|cs|rb|php|sh|sql|html|css|scss|csv|log|env|ini|cfg|conf|lock|gradle|xml|svg|vue|svelte|dart|swift|ex|exs|proto|graphql|dockerfile)$/i.test(
    name,
  ) || /^(dockerfile|makefile|readme|license)$/i.test(name);
}

/** O pedido que segue para o agente: o texto + os anexos. Comandos `/…` vão sozinhos. */
export function buildPrompt(text: string, atts: Attachment[]): string {
  const q = text.trim();
  if (!atts.length || q.startsWith("/")) return q;
  const parts = [q];
  const mentions = atts.filter((a) => a.kind === "mention" && a.path).map((a) => a.path as string);
  const files = mentions.filter((p) => !p.endsWith("/"));
  const dirs = mentions.filter((p) => p.endsWith("/"));
  if (files.length) parts.push(`Ficheiros mencionados (lê-os antes de responder): ${files.join(", ")}`);
  if (dirs.length) parts.push(`Pastas mencionadas (vê o que têm antes de responder): ${dirs.join(", ")}`);
  for (const a of atts.filter((x) => x.kind === "snippet")) {
    const where = a.path ? ` caminho="${a.path.replace(/"/g, "'")}"` : "";
    parts.push(`<contexto tipo="${a.context ?? "selection"}" nome="${a.name.replace(/"/g, "'")}"${where}>\n${a.content ?? ""}\n</contexto>`);
  }
  for (const a of atts.filter((x) => x.kind === "file")) {
    const body = a.content ?? "";
    const cut = body.length > MAX_ATTACHMENT ? body.slice(0, MAX_ATTACHMENT) + "\n… (cortado)" : body;
    parts.push(`<anexo nome="${a.name.replace(/"/g, "'")}">\n${cut}\n</anexo>`);
  }
  return parts.filter(Boolean).join("\n\n");
}

/** A conversa em Markdown para exportar (linhas «tu»/«co-dev» já em texto). */
export function exportMarkdown(title: string, turns: Array<{ who: string; text: string }>, when: string): string {
  const body = turns.map((t) => `### ${t.who}\n\n${t.text.trim()}`).join("\n\n");
  return `# ${title}\n\n_${when}_\n\n${body}\n`;
}

/** How fast Co-Dev's code appears in the editor (RF-S02, docs/v2/RF-DELONIX-PLANO.md F3.1): the
 *  model may answer faster; the editor buffers and types at this pace (characters per second). */
export const WRITE_PACES = [
  { id: "slow", cps: 20 },
  { id: "normal", cps: 40 },
  { id: "fast", cps: 120 },
  { id: "instant", cps: 1_000_000 },
] as const;

/** Characters per second of a pace id (unknown → normal, 40/s). */
export function paceCps(id: string | null | undefined): number {
  return (WRITE_PACES.find((p) => p.id === id) ?? WRITE_PACES[1]).cps;
}
