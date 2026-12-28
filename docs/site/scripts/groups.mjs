/* A ordem da «Referência de acções» no menu. Uma feature nova com notas entra num grupo (o gerador falha até entrar). */
export const GROUPS = [
  { text: "Começar", ids: ["newproject", "jump", "layout", "titlebar", "update"] },
  { text: "Editor", ids: ["editing", "lsp", "codereview", "explorer-menu"] },
  { text: "Co-Dev e agentes", ids: ["codev", "integration", "agents", "sessions", "worktrees", "inbox", "schedules", "quota"] },
  { text: "Correr, depurar e testar", ids: ["runner", "debug", "testing", "preview"] },
  { text: "Planear", ids: ["project", "board"] },
  { text: "Aprender", ids: ["learn"] },
  { text: "Operações e segurança", ids: ["protect", "ops", "ops-platform", "vault", "deploy"] },
];
/* Os nomes curtos do menu (o título da página fica completo). */
export const SHORT = {
  newproject: "Novo projecto", jump: "Paleta de salto", layout: "Layout", titlebar: "Barra de título", update: "Actualizações",
  editing: "Escrever código", lsp: "Servidores de linguagem", codereview: "Explain e Code review", "explorer-menu": "Menu do explorador",
  codev: "Co-Dev", integration: "Rever e integrar", agents: "Agentes externos", sessions: "Sessões", worktrees: "Worktrees",
  inbox: "Precisa de ti", schedules: "Agentes agendados", quota: "Quotas", runner: "RUN", debug: "Run and Debug", testing: "Testes",
  preview: "Pré-visualização", project: "Project", board: "Quadro Tasks", learn: "Learning Track", protect: "Protecção de dados",
  ops: "Ops", "ops-platform": "Platform", vault: "Vault", deploy: "Deploy guiado",
};
