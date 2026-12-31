import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { defineConfig, type DefaultTheme, type HeadConfig } from "vitepress";
import { GROUPS, SHORT } from "../scripts/groups.mjs";
import { MOVED, redirectPage } from "../scripts/redirects.mjs";

/* O site em duas línguas: inglês na raiz (a de omissão, como na app) e português de Angola em `/pt/`. As páginas têm o
   mesmo caminho nas duas, para o selector de língua levar à página equivalente. */
const REPO = "https://github.com/ngolacloud/dxtutor-ide";
const BASE = "/dxtutor-ide/";
const HOST = "https://ngolacloud.github.io";
type Lang = "en" | "pt";
type Text = Record<Lang, string>;

const GUIDE: { text: Text; items: [Text, string][] }[] = [
  { text: { en: "Getting started", pt: "Começar" }, items: [
    [{ en: "Overview", pt: "Visão geral" }, "overview"],
    [{ en: "Software engineering with AI", pt: "Engenharia de software com IA" }, "ecosystem"],
    [{ en: "Everything dxtutor does", pt: "Tudo o que o dxtutor faz" }, "features"],
    [{ en: "Install", pt: "Instalar" }, "install"],
    [{ en: "A project from one prompt", pt: "Um projecto com um só prompt" }, "first-project"],
    [{ en: "The interface", pt: "A interface" }, "interface"],
    [{ en: "Connect a model", pt: "Ligar um modelo" }, "models"],
  ] },
  { text: { en: "Co-Dev", pt: "Co-Dev" }, items: [
    [{ en: "Work with Co-Dev", pt: "Trabalhar com o Co-Dev" }, "co-dev"],
    [{ en: "Review the changes", pt: "Rever as mudanças" }, "review-changes"],
    [{ en: "Plan and specify", pt: "Planear e especificar" }, "plan"],
    [{ en: "Multiple agents", pt: "Vários agentes" }, "multiple-agents"],
    [{ en: "Pair programming", pt: "Programar a dois" }, "paircode"],
    [{ en: "Extend Co-Dev", pt: "Estender o Co-Dev" }, "extend"],
  ] },
  { text: { en: "Editor", pt: "Editor" }, items: [
    [{ en: "Edit code", pt: "Editar código" }, "edit"],
    [{ en: "Languages", pt: "Linguagens" }, "languages"],
    [{ en: "Version control", pt: "Controlo de versões" }, "git"],
  ] },
  { text: { en: "Run and verify", pt: "Correr e verificar" }, items: [
    [{ en: "Run the project", pt: "Correr o projecto" }, "run"],
    [{ en: "Debug", pt: "Depurar" }, "debug"],
    [{ en: "Tests", pt: "Testes" }, "tests"],
  ] },
  { text: { en: "Project and learning", pt: "Projecto e aprendizagem" }, items: [
    [{ en: "Manage the work", pt: "Gerir o trabalho" }, "project"],
    [{ en: "Learning Track", pt: "Learning Track" }, "learning-track"],
  ] },
  { text: { en: "Infra and security", pt: "Infra e segurança" }, items: [
    [{ en: "Infra, Ops and deploy", pt: "Infra, Ops e deploy" }, "ops"],
    [{ en: "Security and privacy", pt: "Segurança e privacidade" }, "security"],
  ] },
];

const T = {
  en: {
    guide: "Guide", reference: "Reference", download: "Download", actions: "Actions", shortcuts: "Keyboard shortcuts", files: "Project files", troubleshooting: "Troubleshooting",
    edit: "Improve this page", outline: "On this page", prev: "Previous", next: "Next", updated: "Updated on", top: "Back to top", menu: "Menu", look: "Appearance",
    light: "Switch to light theme", dark: "Switch to dark theme", language: "Change language", nf: "Page not found", nfQuote: "The address changed or never existed.", home: "Go to the home page",
  },
  pt: {
    guide: "Guia", reference: "Referência", download: "Descarregar", actions: "Acções", shortcuts: "Atalhos de teclado", files: "Ficheiros do projecto", troubleshooting: "Resolução de problemas",
    edit: "Melhorar esta página", outline: "Nesta página", prev: "Anterior", next: "Seguinte", updated: "Actualizado em", top: "Voltar ao topo", menu: "Menu", look: "Aparência",
    light: "Mudar para tema claro", dark: "Mudar para tema escuro", language: "Mudar de língua", nf: "Página não encontrada", nfQuote: "O endereço mudou ou nunca existiu.", home: "Ir para o início",
  },
};

function theme(lang: Lang): DefaultTheme.Config {
  const t = T[lang], root = lang === "en" ? "" : "/pt";
  const short = SHORT[lang] as Record<string, string>;
  return {
    nav: [
      { text: t.guide, link: `${root}/guide/overview`, activeMatch: `^${root}/guide/` },
      { text: t.reference, link: `${root}/reference/shortcuts`, activeMatch: `^${root}/reference/` },
      { text: t.download, link: `${root}/guide/install` },
    ],
    sidebar: {
      [`${root}/guide/`]: GUIDE.map((g) => ({ text: g.text[lang], collapsed: false, items: g.items.map(([x, page]) => ({ text: x[lang], link: `${root}/guide/${page}` })) })),
      [`${root}/reference/`]: [
        { text: t.reference, items: (["shortcuts", "files", "troubleshooting"] as const).map((p) => ({ text: t[p], link: `${root}/reference/${p}` })) },
        { text: t.actions, link: `${root}/reference/actions/`, items: GROUPS.map((g: { text: Text; ids: string[] }) => ({ text: g.text[lang], collapsed: true, items: g.ids.map((id) => ({ text: short[id] ?? id, link: `${root}/reference/actions/${id}` })) })) },
      ],
    },
    editLink: { pattern: `${REPO}/edit/develop/docs/site/:path`, text: t.edit },
    outline: { level: [2, 3], label: t.outline },
    docFooter: { prev: t.prev, next: t.next },
    lastUpdated: { text: t.updated },
    returnToTopLabel: t.top,
    sidebarMenuLabel: t.menu,
    darkModeSwitchLabel: t.look,
    lightModeSwitchTitle: t.light,
    darkModeSwitchTitle: t.dark,
    langMenuLabel: t.language,
    notFound: { title: t.nf, quote: t.nfQuote, linkText: t.home, linkLabel: t.home },
  };
}

/** O endereço público de uma página (`pt/guide/run.md` → `/dxtutor-ide/pt/guide/run`). */
const url = (page: string): string => HOST + BASE + page.replace(/(^|\/)index\.md$/, "$1").replace(/\.md$/, "");

export default defineConfig({
  title: "dxtutor IDE",
  titleTemplate: ":title · dxtutor IDE",
  base: BASE,
  cleanUrls: true,
  lastUpdated: true,
  srcExclude: ["README.md"],
  head: [["link", { rel: "icon", href: `${BASE}logo.png` }], ["meta", { property: "og:image", content: `${HOST}${BASE}img/en/interface.png` }]],
  locales: {
    root: { label: "English", lang: "en", description: "The official documentation of dxtutor IDE: the editor, Co-Dev, projects, tests and learning.", themeConfig: theme("en") },
    pt: { label: "Português (Angola)", lang: "pt-AO", description: "Documentação oficial do dxtutor IDE: o editor, o Co-Dev, os projectos, os testes e a aprendizagem.", themeConfig: theme("pt") },
  },
  /* cada página diz aos motores de busca onde está a mesma página na outra língua */
  transformHead({ pageData }): HeadConfig[] {
    if (pageData.isNotFound) return [];
    const page = pageData.relativePath.replace(/^pt\//, "");
    const alt = (hreflang: string, p: string): HeadConfig => ["link", { rel: "alternate", hreflang, href: url(p) }];
    return [alt("en", page), alt("pt-AO", `pt/${page}`), alt("x-default", page)];
  },
  buildEnd({ outDir }) {
    const moved: Record<string, string> = { ...MOVED };
    for (const id of GROUPS.flatMap((g: { ids: string[] }) => g.ids)) moved[`referencia/accoes/${id}`] = `reference/actions/${id}`;
    for (const [from, to] of Object.entries(moved)) {
      const file = join(outDir, `${from}.html`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, redirectPage(`${BASE}pt/${to}`));
    }
  },
  themeConfig: {
    logo: "/logo.png",
    socialLinks: [{ icon: "github", link: REPO }],
    search: { provider: "local", options: {
      miniSearch: { options: { processTerm: (t: string) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "") } },
      locales: {
        pt: { translations: { button: { buttonText: "Pesquisar", buttonAriaLabel: "Pesquisar" }, modal: { noResultsText: "Sem resultados para", resetButtonTitle: "Limpar", displayDetails: "Mostrar detalhes", footer: { selectText: "abrir", navigateText: "navegar", closeText: "fechar" } } } },
      },
    } },
  },
});
