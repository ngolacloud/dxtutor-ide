/* Textos do separador Ajuda (features/help). O conteúdo vem das notas das features, na língua da interface. */
import type { Messages } from "../../../app/i18n";

export const HELP_MESSAGES = {
  en: {
    tab: "Help", title: "Help", lede: "What each part of the app does, how to use it and what it does not do.",
    search: "Search the documentation", home: "Start", tips: "Tips", topics: "Topics",
    loading: "Loading the documentation…", failed: "The documentation did not load.", retry: "Try again",
    tipToday: "Tip of the day", another: "Another tip", from: "In {name}",
    walkthroughs: "Walkthroughs", shortcuts: "Keyboard shortcuts", online: "Online documentation", onlinePage: "Open this page online",
    results: "{n} results for \"{q}\"", oneResult: "1 result for \"{q}\"", none: "Nothing found for \"{q}\". Try fewer or other words.",
    where: "Where", howTo: "How to use it", tipsOf: "Tips", limits: "Limits", tipsLede: "{n} tips, by topic.",
  },
  ptAO: {
    tab: "Ajuda", title: "Ajuda", lede: "O que faz cada parte da app, como se usa e o que não faz.",
    search: "Procurar na documentação", home: "Início", tips: "Dicas", topics: "Temas",
    loading: "A carregar a documentação…", failed: "A documentação não carregou.", retry: "Tentar outra vez",
    tipToday: "Dica do dia", another: "Outra dica", from: "Em {name}",
    walkthroughs: "Guias", shortcuts: "Atalhos de teclado", online: "Documentação online", onlinePage: "Abrir esta página online",
    results: "{n} resultados para «{q}»", oneResult: "1 resultado para «{q}»", none: "Nada encontrado para «{q}». Tenta com menos palavras, ou com outras.",
    where: "Onde", howTo: "Como se usa", tipsOf: "Dicas", limits: "Limites", tipsLede: "{n} dicas, por tema.",
  },
} satisfies Messages<string>;
export type HelpKey = keyof (typeof HELP_MESSAGES)["en"];
