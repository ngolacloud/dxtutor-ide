import { defineConfig } from "vitepress";
import { GROUPS, SHORT } from "../scripts/groups.mjs";

const REPO = "https://github.com/ngolacloud/dxtutor-ide";
const g = (text: string, items: [string, string][]) => ({ text, collapsed: false, items: items.map(([t, l]) => ({ text: t, link: `/guia/${l}` })) });

const guia = [
  g("Começar", [["Visão geral", "visao-geral"], ["Engenharia de software com IA", "ecossistema"], ["Tudo o que o dxtutor faz", "funcionalidades"], ["Instalar", "instalar"], ["Um projecto com um só prompt", "primeiro-projecto"], ["A interface", "interface"], ["Ligar um modelo", "modelos"]]),
  g("Co-Dev", [["Trabalhar com o Co-Dev", "co-dev"], ["Rever as mudanças", "rever-mudancas"], ["Planear e especificar", "planear"], ["Vários agentes", "varios-agentes"], ["Programar a dois", "paircode"], ["Estender o Co-Dev", "estender"]]),
  g("Editor", [["Editar código", "editar"], ["Linguagens", "linguagens"], ["Controlo de versões", "git"]]),
  g("Correr e verificar", [["Correr o projecto", "correr"], ["Depurar", "depurar"], ["Testes", "testes"]]),
  g("Projecto e aprendizagem", [["Gerir o trabalho", "project"], ["Learning Track", "learning-track"]]),
  g("Infra e segurança", [["Infra, Ops e deploy", "ops"], ["Segurança e privacidade", "seguranca"]]),
];
const referencia = [
  { text: "Referência", items: [{ text: "Atalhos de teclado", link: "/referencia/atalhos" }, { text: "Ficheiros do projecto", link: "/referencia/ficheiros" }, { text: "Resolução de problemas", link: "/referencia/problemas" }] },
  { text: "Acções", link: "/referencia/accoes/", items: GROUPS.map((x: { text: string; ids: string[] }) => ({ text: x.text, collapsed: true, items: x.ids.map((id) => ({ text: (SHORT as Record<string, string>)[id] ?? id, link: `/referencia/accoes/${id}` })) })) },
];

export default defineConfig({
  lang: "pt-AO",
  title: "dxtutor IDE",
  titleTemplate: ":title · dxtutor IDE",
  description: "Documentação oficial do dxtutor IDE: o editor, o Co-Dev, os projectos, os testes e a aprendizagem.",
  base: "/dxtutor-ide/",
  cleanUrls: true,
  lastUpdated: true,
  srcExclude: ["README.md"],
  head: [["link", { rel: "icon", href: "/dxtutor-ide/logo.png" }], ["meta", { property: "og:image", content: "https://ngolacloud.github.io/dxtutor-ide/img/interface.png" }]],
  themeConfig: {
    logo: "/logo.png",
    nav: [
      { text: "Guia", link: "/guia/visao-geral", activeMatch: "/guia/" },
      { text: "Referência", link: "/referencia/atalhos", activeMatch: "/referencia/" },
      { text: "Descarregar", link: "/guia/instalar" },
    ],
    sidebar: { "/guia/": guia, "/referencia/": referencia },
    socialLinks: [{ icon: "github", link: REPO }],
    editLink: { pattern: `${REPO}/edit/develop/docs/site/:path`, text: "Melhorar esta página" },
    outline: { level: [2, 3], label: "Nesta página" },
    docFooter: { prev: "Anterior", next: "Seguinte" },
    lastUpdated: { text: "Actualizado em" },
    returnToTopLabel: "Voltar ao topo",
    sidebarMenuLabel: "Menu",
    darkModeSwitchLabel: "Aparência",
    lightModeSwitchTitle: "Mudar para tema claro",
    darkModeSwitchTitle: "Mudar para tema escuro",
    notFound: { title: "Página não encontrada", quote: "O endereço mudou ou nunca existiu.", linkText: "Ir para o início", linkLabel: "Ir para o início" },
    search: { provider: "local", options: {
      miniSearch: { options: { processTerm: (t: string) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "") } },
      translations: { button: { buttonText: "Pesquisar", buttonAriaLabel: "Pesquisar" }, modal: { noResultsText: "Sem resultados para", resetButtonTitle: "Limpar", displayDetails: "Mostrar detalhes", footer: { selectText: "abrir", navigateText: "navegar", closeText: "fechar" } } },
    } },
  },
});
