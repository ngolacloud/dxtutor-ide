/* O catálogo oficial de linguagens do Learning Track e a montagem do selector. PURO.
   Decisão do dono (2026-11-23): no máximo 10 linguagens oficiais, as usadas pelas grandes
   empresas de tecnologia. Os cursos de cada uma chegam como plugins de
   github.com/ngolacloud/dxtutor-course-<id> e avaliam-se no contentor do curso (ADR-0008); nenhum vem com a app. */

import type { CardState, Category, Course, Language, LanguageCard, PluginRow, Subject, SubjectCard } from "./types";

/** Máximo de linguagens oficiais (o catálogo não pode crescer além disto). */
export const MAX_OFFICIAL_LANGUAGES = 10;

export const LANGUAGE_CATALOG: readonly Language[] = [
  { id: "rust", name: "Rust", icon: "🦀", extension: "rs", indent: "    " },
  { id: "go", name: "Go", icon: "💪", extension: "go", indent: "\t" },
  { id: "python", name: "Python", icon: "🐍", extension: "py", indent: "    " },
  { id: "typescript", name: "TypeScript", icon: "🔷", extension: "ts", indent: "  " },
  { id: "java", name: "Java", icon: "☕", extension: "java", indent: "    " },
  { id: "kotlin", name: "Kotlin", icon: "🟣", extension: "kt", indent: "    " },
  { id: "swift", name: "Swift", icon: "🐦", extension: "swift", indent: "    " },
  { id: "csharp", name: "C#", icon: "🎯", extension: "cs", indent: "    " },
  { id: "cpp", name: "C++", icon: "⚙️", extension: "cpp", indent: "    " },
  { id: "sql", name: "SQL", icon: "🗄️", extension: "sql", indent: "  " },
];

/** Linguagens em que um curso se ESCREVE e se avalia sem serem linguagens do catálogo (não contam
 *  para o tecto de 10 nem aparecem como cartões): o YAML dos cursos de ferramentas (Kubernetes,
 *  Delonix), o Dockerfile dos de contentores (Docker, Podman) e os módulos do curso de Odoo
 *  (`odoo-module`: Python, XML e CSV, avaliados num Odoo do sandbox), avaliados por verificações no
 *  backend. Dão a extensão e a indentação do editor. */
export const EVALUATION_LANGUAGES: readonly Language[] = [
  { id: "yaml", name: "YAML", icon: "📄", extension: "yaml", indent: "  " },
  { id: "dockerfile", name: "Dockerfile", icon: "📦", extension: "dockerfile", indent: "    " },
  { id: "odoo-module", name: "Odoo module", icon: "🟪", extension: "py", indent: "    " },
];

/** `"tab"` → tabulação; `"4"` → quatro espaços; qualquer outra coisa → quatro espaços. */
export function indentText(spec: string): string {
  if (spec === "tab") return "\t";
  const n = Number.parseInt(spec, 10);
  return " ".repeat(Number.isInteger(n) && n >= 1 && n <= 8 ? n : 4);
}

/** A linguagem conhecida por `id`: do catálogo, senão do manifesto de um plugin instalado. */
export function findLanguage(id: string, plugins: readonly PluginRow[]): Language | null {
  return LANGUAGE_CATALOG.find(l => l.id === id) ?? EVALUATION_LANGUAGES.find(l => l.id === id) ?? plugins.find(p => p.language?.id === id)?.language ?? null;
}

/** O estado de um cartão oficial: com curso, «available»; sem ele, «install» onde se instala (desktop) e «desktop»
 *  no browser, que não instala nem avalia. Cada oficial tem o seu repositório publicado. */
const officialState = (ok: boolean, canInstall: boolean): CardState => (ok ? "available" : canInstall ? "install" : "desktop");

/**
 * Os cartões do selector: o catálogo oficial pela ordem (ver `officialState`); depois as linguagens que só existem por
 * plugins da comunidade (sempre «available», porque o plugin traz o curso).
 */
export function languageCards(courses: Readonly<Record<string, Course>>, plugins: readonly PluginRow[], canInstall = false): LanguageCard[] {
  const card = (language: Language, community: boolean): LanguageCard => {
    const c = courses[language.id];
    const ok = !!c && c.category === "language";
    return { language, state: officialState(ok, canInstall), summary: ok ? c.summary : "", community };
  };
  const official = LANGUAGE_CATALOG.map(l => card(l, false));
  const seen = new Set(LANGUAGE_CATALOG.map(l => l.id));
  const community: LanguageCard[] = [];
  for (const p of plugins) {
    const l = p.language;
    if (!l || p.subject || seen.has(l.id) || !courses[l.id] || courses[l.id].category !== "language") continue;
    seen.add(l.id);
    community.push(card(l, true));
  }
  return official.concat(community);
}

/* ───── Frameworks e ferramentas (ADR-0005, emenda de 2026-11-26) ─────
   Categoria SEPARADA das linguagens, com o seu catálogo oficial: o tecto de 10 acima é só das
   linguagens. Os cursos chegam como plugins (`ngolacloud/dxtutor-course-<id>`, `category`
   `framework`/`tool` no manifesto) e avaliam-se na linguagem/runtime que o manifesto declara.
   Sem o curso instalado, o cartão instala-o (desktop) ou diz que se instala na app (browser), como uma linguagem
   oficial: nunca progresso nem conteúdo de demonstração (ADR-0006). */

const official = (id: string): string => `ngolacloud/dxtutor-course-${id}`;

export const FRAMEWORK_CATALOG: readonly Subject[] = [
  { id: "dxjs", name: "Dxjs", icon: "⚡", category: "framework", docs: "https://ngolacloud.github.io/dxjs/", install: "A container runtime (Podman, Docker or Delonix) to build the course's container once: it brings Node.js and dxjs 1.3.0 (dxjs is not on npm).", repo: official("dxjs") },
  { id: "seiva", name: "Seiva", icon: "🌿", category: "framework", docs: "https://ngolacloud.github.io/seiva/", install: "A container runtime (Podman, Docker or Delonix) to build the course's container once: it brings the Rust toolchain and the Seiva crates, built in.", repo: official("seiva") },
  { id: "django", name: "Django", icon: "🎸", category: "framework", docs: "https://docs.djangoproject.com/en/5.2/", install: "A container runtime (Podman, Docker or Delonix) to build the course's container once: it brings Python and Django 5.2 LTS. Your own Python is not touched.", repo: official("django") },
  { id: "delonix", name: "Delonix Engine", icon: "🌺", category: "tool", docs: "https://ngolacloud.github.io/delonix/", install: "A container runtime (Podman, Docker or Delonix) to build the course's container once: it brings delonix 0.2.1. Grading runs only delonix manifest render and delonix compose config, which read your files and never touch an engine.", repo: official("delonix") },
  { id: "docker", name: "Docker", icon: "🐳", category: "tool", docs: "https://docs.docker.com/", install: "Docker or Podman on this machine. The course's container grades your work without network; the containers you build and run are practice containers, made by dxtutor in your engine with fixed limits and removed after each check. «Prepare course» pulls the base images once, by digest.", repo: official("docker") },
  { id: "podman", name: "Podman", icon: "🦭", category: "tool", docs: "https://docs.podman.io/en/v4.9.3/", install: "Podman 4.4 or newer on this machine (https://podman.io/docs/installation): the checks are written for Podman. The containers you build and run are practice containers with fixed limits, removed after each check; your own images and containers are not touched. «Prepare course» pulls the base images once, by digest.", repo: official("podman") },
  { id: "kubernetes", name: "Kubernetes", icon: "☸️", category: "tool", docs: "https://kubernetes.io/docs/", install: "A container runtime (Podman, Docker or Delonix) to build the course's container once: it brings kubectl v1.36. No cluster for units 1–11: grading is offline and never reads your kubeconfig. Units 12–18 run on a practice cluster that dxtutor creates on your machine with Delonix 0.2+ and kubectl (https://ngolacloud.github.io/delonix/), prepared once.", repo: official("kubernetes") },
  { id: "odoo", name: "Odoo", icon: "🟪", category: "framework", docs: "https://www.odoo.com/documentation/", install: "A container runtime (Podman, Docker or Delonix) to build the course's container once, with 4 GB of memory for it: it brings Odoo 18 to 20 (Community) and PostgreSQL. Enterprise steps only with your own licensed Enterprise addons.", repo: official("odoo") },
];

/** O framework/ferramenta conhecido por `id`: do catálogo, senão do manifesto de um plugin. */
export function findSubject(id: string, plugins: readonly PluginRow[]): Subject | null {
  return FRAMEWORK_CATALOG.find(f => f.id === id) ?? plugins.find(p => p.subject?.id === id)?.subject ?? null;
}

/**
 * Os cartões da secção «Frameworks & tools»: o catálogo oficial pela ordem (os estados das linguagens); depois os que
 * só existem por plugins da comunidade com curso. `courses` está indexado pela chave do percurso (`trackKey`).
 */
export function subjectCards(courses: Readonly<Record<string, Course>>, plugins: readonly PluginRow[], canInstall = false): SubjectCard[] {
  const card = (subject: Subject, community: boolean): SubjectCard => {
    const c = courses[subject.id];
    const ok = !!c && c.category !== "language";
    return { subject, state: officialState(ok, canInstall), summary: ok ? c.summary : "", community };
  };
  const out = FRAMEWORK_CATALOG.map(f => card(f, false));
  const seen = new Set(FRAMEWORK_CATALOG.map(f => f.id));
  for (const p of plugins) {
    const sub = p.subject;
    if (!sub || seen.has(sub.id) || !courses[sub.id] || courses[sub.id].category === "language") continue;
    seen.add(sub.id);
    out.push(card(sub, true));
  }
  return out;
}

/** A chave do percurso de um curso: o subject de um framework/ferramenta, senão a linguagem. */
export function trackKey(c: { category: Category; subject: string; language: string }): string {
  return c.category === "language" ? c.language : c.subject;
}
