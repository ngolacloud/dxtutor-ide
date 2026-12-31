/* Gera a referência de acções nas duas línguas a partir das notas de cada feature: inglês (a língua por omissão) em
   `reference/actions/`, das `ui-app/src/features/<f>/notes.en.ts`, e português em `pt/reference/actions/`, das
   `notes.ts`. A referência nunca se escreve à mão nem fica atrás do código. Corre antes de cada build do site. */
import { globSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GROUPS } from "./groups.mjs";

const site = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = resolve(site, "../../ui-app/src/features");

/* O markdown do VitePress lê `<x>` como HTML e `{{ }}` como Vue: fora do código, escapam-se. */
const esc = (s) =>
  s.split(/(`[^`]*`)/).map((p) => (p.startsWith("`") && p.endsWith("`") && p.length > 1
    ? (p.includes("{{") ? `<code v-pre>${p.slice(1, -1).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</code>` : p)
    : p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\{\{/g, "&#123;&#123;").replace(/\*/g, "\\*").replace(/_/g, "\\_"))).join("");
const bullets = (xs) => xs.map((x) => `- ${esc(x)}`).join("\n");
const steps = (xs) => xs.map((x, i) => `${i + 1}. ${esc(x)}`).join("\n");

const L = {
  en: {
    out: join(site, "reference", "actions"), where: "Where:", how: "How to use it", tips: "Tips", limits: "Limits", flow: "How it works inside",
    reviewed: (d) => `Reviewed on ${d}.`, head: "| Feature | What it covers |", count: (n) => `${n} ${n === 1 ? "action" : "actions"}`,
    title: "Action reference",
    intro: (a, f) => `Every button, shortcut and command in dxtutor IDE: where it is, how to use it, what it does inside and its limits. ${a} actions across ${f} features. These pages come from the notes that live next to the code of each feature.`,
  },
  pt: {
    out: join(site, "pt", "reference", "actions"), where: "Onde:", how: "Como usar", tips: "Dicas", limits: "Limites", flow: "Como funciona por dentro",
    reviewed: (d) => `Revisto em ${d}.`, head: "| Funcionalidade | O que cobre |", count: (n) => `${n} ${n === 1 ? "acção" : "acções"}`,
    title: "Referência de acções",
    intro: (a, f) => `Cada botão, atalho e comando do dxtutor IDE: onde está, como se usa, o que faz por dentro e os limites. São ${a} acções em ${f} funcionalidades. Estas páginas saem das notas que vivem ao lado do código de cada funcionalidade.`,
  },
};

async function load(file) {
  const all = new Map();
  for (const f of globSync(`*/${file}`, { cwd: src })) {
    const mod = await import(pathToFileURL(join(src, f)).href);
    for (const v of Object.values(mod)) if (v && Array.isArray(v.actions)) all.set(v.id, v);
  }
  return all;
}
const notes = { en: await load("notes.en.ts"), pt: await load("notes.ts") };

const known = new Set(GROUPS.flatMap((g) => g.ids));
const missing = [...notes.pt.keys()].filter((id) => !known.has(id));
const gone = [...known].filter((id) => !notes.pt.has(id));
const untranslated = [...known].filter((id) => !notes.en.has(id));
if (missing.length || gone.length || untranslated.length) {
  const say = (xs) => xs.join(", ") || "nenhuma";
  console.error(`gen-reference: actualiza scripts/groups.mjs — sem grupo: ${say(missing)}; já não existem: ${say(gone)}; sem notes.en.ts: ${say(untranslated)}`);
  process.exit(1);
}

const banner = "<!-- GERADO por docs/site/scripts/gen-reference.mjs a partir das notas das features. Não edites à mão. -->";
for (const [lang, t] of Object.entries(L)) {
  const all = notes[lang];
  mkdirSync(t.out, { recursive: true });
  for (const f of readdirSync(t.out)) rmSync(join(t.out, f));
  let actions = 0;
  for (const n of all.values()) {
    actions += n.actions.length;
    const body = n.actions.map((a) => [
      `## ${esc(a.title)}`,
      `<p class="where"><strong>${t.where}</strong></p>\n\n${bullets(a.where)}`,
      esc(a.what),
      `**${t.how}**\n\n${steps(a.howTo)}`,
      a.tips?.length ? `::: tip ${t.tips}\n${bullets(a.tips)}\n:::` : "",
      a.limits?.length ? `::: warning ${t.limits}\n${bullets(a.limits)}\n:::` : "",
      `::: details ${t.flow}\n${steps(a.flow)}\n:::`,
    ].filter(Boolean).join("\n\n")).join("\n\n");
    writeFileSync(join(t.out, `${n.id}.md`), `---\neditLink: false\noutline: 2\n---\n\n${banner}\n\n# ${esc(n.title)}\n\n${esc(n.summary)}\n\n${body}\n\n<p class="reviewed">${t.reviewed(n.updated)}</p>\n`);
  }
  const index = GROUPS.map((g) => `## ${g.text[lang]}\n\n${t.head}\n|---|---|\n${g.ids.map((id) => {
    const n = all.get(id);
    return `| [${esc(n.title).replace(/\|/g, "\\|")}](./${id}) | ${t.count(n.actions.length)} |`;
  }).join("\n")}`).join("\n\n");
  writeFileSync(join(t.out, "index.md"), `---\neditLink: false\n---\n\n${banner}\n\n# ${t.title}\n\n${t.intro(actions, all.size)}\n\n${index}\n`);
  console.log(`gen-reference: ${lang}: ${all.size} páginas, ${actions} acções`);
}
