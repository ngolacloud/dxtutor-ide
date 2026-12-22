/* Textos da página das Definições (2026-12-22): cada opção diz o que faz, numa frase. Texto novo, sem par no motor de
   tradução. A tabela da autonomia e os papéis continuam em `settings-messages.ts`. */
import type { Messages } from "../../../app/i18n";

export const SETTINGS_PAGE_MESSAGES = {
  en: {
    nav: "Settings categories",
    general: "General", generalSub: "The language and the colours of the app.",
    models: "Models", modelsSub: "The services that answer in the chat. Turn on the ones you want to use.",
    codev: "Co-Dev", codevSub: "How far Co-Dev goes before it asks you, and where it creates projects.",
    agents: "Agents", shortcuts: "Shortcuts", shortcutsSub: "The keys for each command. Use the search to find one.",
    language: "Language", languageSub: "Menus, panels and messages. The app reloads when you change it.",
    theme: "Theme", themeSub: "Applies at once to the whole app.",
    model: "Model",
    key: "API key",
    keyBrowser: "stored only in the desktop app",
    keysNote: "A key is saved when you leave its field. The desktop app keeps it in the system keychain, never in the project.",
    server: "Server address", serverSub: "Only the connection test uses it for now; conversations go to the provider's own server.", serverLocalSub: "Where Ollama runs. Co-Dev talks to it here.",
    use: "Use {name}", test: "Test connection",
    autonomy: "Autonomy", autonomySub: "You can also change it at the top of the conversation.",
    table: "What each mode decides on its own", action: "Action",
    roles: "Provider for each role", rolesSub: "Used for the colour and the usage estimate of each role. It does not choose the model that answers yet.",
    off: "{name} (off)", find: "Search shortcuts", findNone: "No shortcut matches.",
  },
  ptAO: {
    nav: "Categorias das Definições",
    general: "Geral", generalSub: "A língua e as cores da aplicação.",
    models: "Modelos", modelsSub: "Os serviços que respondem na conversa. Liga os que queres usar.",
    codev: "Co-Dev", codevSub: "Até onde o Co-Dev vai antes de te perguntar, e onde cria os projectos.",
    agents: "Agentes", shortcuts: "Atalhos", shortcutsSub: "As teclas de cada comando. Usa a pesquisa para encontrar um.",
    language: "Língua", languageSub: "Menus, painéis e mensagens. A aplicação recarrega quando a mudas.",
    theme: "Tema", themeSub: "Aplica-se logo a toda a aplicação.",
    model: "Modelo",
    key: "Chave de API",
    keyBrowser: "só se guarda na aplicação desktop",
    keysNote: "A chave guarda-se quando sais do campo. A aplicação desktop põe-na no keychain do sistema, nunca no projecto.",
    server: "Endereço do servidor", serverSub: "Por agora só o teste da ligação o usa; as conversas vão para o servidor do fornecedor.", serverLocalSub: "Onde o Ollama corre. O Co-Dev fala com ele aqui.",
    use: "Usar {name}", test: "Testar ligação",
    autonomy: "Autonomia", autonomySub: "Também a podes mudar no topo da conversa.",
    table: "O que cada modo decide sozinho", action: "Acção",
    roles: "Fornecedor de cada papel", rolesSub: "Serve para a cor e a estimativa de uso de cada papel. Ainda não escolhe o modelo que responde.",
    off: "{name} (desligado)", find: "Procurar atalhos", findNone: "Nenhum atalho corresponde.",
  },
} satisfies Messages<string>;
