/* Gera docs/site/referencia/accoes/*.md a partir das notas de cada feature (`ui-app/src/features/<f>/notes.ts`):
   a referência nunca se escreve à mão nem fica atrás do código. Corre antes de cada build do site. */
import { globSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GROUPS } from "./groups.mjs";

const site = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(site, "referencia", "accoes");
const src = resolve(site, "../../ui-app/src/features");

/* O markdown do VitePress lê `<x>` como HTML e `{{ }}` como Vue: fora do código, escapam-se. */
const esc = (s) =>
  s.split(/(`[^`]*`)/).map((p) => (p.startsWith("`") && p.endsWith("`") && p.length > 1
    ? (p.includes("{{") ? `<code v-pre>${p.slice(1, -1).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</code>` : p)
    : p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\{\{/g, "&#123;&#123;").replace(/\*/g, "\\*").replace(/_/g, "\\_"))).join("");
const bullets = (xs) => xs.map((x) => `- ${esc(x)}`).join("\n");
const steps = (xs) => xs.map((x, i) => `${i + 1}. ${esc(x)}`).join("\n");

const all = new Map();
for (const f of globSync("*/notes.ts", { cwd: src })) {
  const mod = await import(pathToFileURL(join(src, f)).href);
  for (const v of Object.values(mod)) if (v && Array.isArray(v.actions)) all.set(v.id, v);
}

const known = new Set(GROUPS.flatMap((g) => g.ids));
const missing = [...all.keys()].filter((id) => !known.has(id));
const gone = [...known].filter((id) => !all.has(id));
if (missing.length || gone.length) {
  console.error(`gen-reference: actualiza scripts/groups.mjs — sem grupo: ${missing.join(", ") || "nenhuma"}; já não existem: ${gone.join(", ") || "nenhuma"}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) rmSync(join(out, f));
const banner = "<!-- GERADO por docs/site/scripts/gen-reference.mjs a partir das notas das features. Não edites à mão. -->";

let actions = 0;
for (const n of all.values()) {
  actions += n.actions.length;
  const body = n.actions.map((a) => [
    `## ${esc(a.title)}`,
    `<p class="where"><strong>Onde:</strong></p>\n\n${bullets(a.where)}`,
    esc(a.what),
    `**Como usar**\n\n${steps(a.howTo)}`,
    a.tips?.length ? `::: tip Dicas\n${bullets(a.tips)}\n:::` : "",
    a.limits?.length ? `::: warning Limites\n${bullets(a.limits)}\n:::` : "",
    `::: details Como funciona por dentro\n${steps(a.flow)}\n:::`,
  ].filter(Boolean).join("\n\n")).join("\n\n");
  writeFileSync(join(out, `${n.id}.md`), `---\neditLink: false\noutline: 2\n---\n\n${banner}\n\n# ${esc(n.title)}\n\n${esc(n.summary)}\n\n${body}\n\n<p class="reviewed">Revisto em ${n.updated}.</p>\n`);
}

const index = GROUPS.map((g) => `## ${g.text}\n\n| Funcionalidade | O que cobre |\n|---|---|\n${g.ids.map((id) => {
  const n = all.get(id);
  return `| [${esc(n.title).replace(/\|/g, "\\|")}](./${id}) | ${n.actions.length} ${n.actions.length === 1 ? "acção" : "acções"} |`;
}).join("\n")}`).join("\n\n");
writeFileSync(join(out, "index.md"), `---\neditLink: false\n---\n\n${banner}\n\n# Referência de acções\n\nCada botão, atalho e comando do dxtutor IDE: onde está, como se usa, o que faz por dentro e os limites. São ${actions} acções em ${all.size} funcionalidades. Estas páginas saem das notas que vivem ao lado do código de cada funcionalidade.\n\n${index}\n`);
console.log(`gen-reference: ${all.size} páginas, ${actions} acções`);
