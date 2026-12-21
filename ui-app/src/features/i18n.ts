/* ═════════ dxtutor IDE — feature: i18n / motor de tradução (engine) ═════════
   Feature-folha que passou a DONA de todo o motor de internacionalização que
   vivia no fim de `app.ts` (secção «wiring» + bloco i18n). Como o motor cruza o
   monólito @ts-nocheck (PAIRS/RULES e as funções de tradução leem/escrevem globais
   do núcleo via window), a feature assume `@ts-nocheck` como `scm.ts`/`debug.ts`.

   Fronteira: a feature DETÉM os dados (PAIRS, NM/MN, PT2EN/EN2PT, RULES, LOCALES,
   TR_SKIP) e as funções (nm/tx, trText/trAttrs/trNode, setLocale, i18nBoot) +
   o estado `LOCALE` (window-backed, lido do `LS`). Os CONSUMIDORES ficam no monólito e lêem por
   global: `VIEW.settings` (secção Língua lê LOCALE/LOCALES/setLocale), as entradas
   `setLocale` do `CMD` (boot4) e `startup.ts` → `i18nBoot()`.

   Nota LOCALE: lê-se do `LS` quando este módulo avalia (o `app/store` publica-o primeiro; ADR-0011 C2c). Antes só
   se lia no `i18nBoot`, o último passo do arranque: um texto com chave desenhado no `boot()` nascia em inglês com a
   interface em português, e só o par do motor o corrigia. As entradas setLocale/i18nBoot continuam a pedi-lo. */
export {};
import { TR_SKIP } from "./i18n/skip";
import { services } from "../app/services";

const PAIRS=[["Execução, checkpoints e permissões", "Run, checkpoints and permissions"], ["Execução do Co-Dev", "Co-Dev run"], ["Tarefas", "Tasks"], ["Sub-agentes", "Sub-agents"], ["Último turno", "Last turn"], ["Permissões", "Permissions"], ["MCP e hooks", "MCP and hooks"], ["Voltar até aqui", "Rewind to here"], ["Gravar regras", "Save rules"], ["Confiar", "Trust"], ["Relatório do turno", "Turn report"], ["Permitir", "Allow"], ["Recusar", "Deny"], ["não definidos", "not defined"], ["confiados ✓", "trusted ✓"], ["O medidor de contexto enche-se com o primeiro turno.", "The context meter fills in with the first turn."], ["O Co-Dev lista aqui os passos quando o trabalho tem vários.", "Co-Dev lists its steps here when the work has several."], ["Os sub-agentes (explorador, revisor, testador, arquitecto) aparecem aqui quando o Co-Dev lhes delega trabalho.", "Sub-agents (explorer, reviewer, tester, architect) appear here when Co-Dev delegates to them."], ["Depois de um turno que altere ficheiros ou corra comandos, o seu relatório (feito do que aconteceu de facto) aparece aqui.", "After a turn that changes files or runs commands, its report (built from what really happened) shows here."], ["Ainda não há checkpoints nesta conversa. Existem em repositórios git, um por turno que altera ficheiros.", "No checkpoints in this conversation yet. They exist in git repositories, one per turn that changes files."], ["Os ficheiros voltam a como estavam antes deste pedido", "The files go back to how they were before this request"], ["Os ficheiros e a conversa voltam a antes deste pedido", "The files and the conversation go back to before this request"], ["A carregar…", "Loading…"], ["Quadro, backlog e sprints", "Board, backlog and sprints"], ["Planeamento", "Planning"], ["Relatórios", "Reports"], ["Retrospectiva", "Retro"], ["Bloqueadas", "Blocked"], ["épico", "epic"], ["responsável", "assignee"], ["nenhuma", "none"], ["Por fazer", "To Do"], ["Revisão", "Review"], ["Em teste", "Testing"], ["Pronta", "Ready"], ["Em revisão", "In Review"], ["Pares (TDD)", "Pairing (TDD)"], ["Aceitação", "Acceptance"], ["Testes de aceitação", "Acceptance tests"], ["não pronta", "not ready"], ["pronta", "ready"], ["Caixa de entrada", "Inbox"], ["Criar", "Create"], ["Iniciar", "Start"], ["Fechar", "Close"], ["Apagar", "Delete"], ["Tipo", "Type"], ["Prioridade", "Priority"], ["Pontos", "Points"], ["Classe de serviço", "Class of service"], ["Responsável", "Assignee"], ["Par", "Pair"], ["Épico", "Epic"], ["Bloqueada", "Blocked"], ["Descrição", "Description"], ["Pronta para começar", "Ready to start"], ["Trabalhar nisto com o Co-Dev", "Work on it with Co-Dev"], ["Actividade", "Activity"], ["Change sets do Co-Dev", "Co-Dev change sets"], ["Burndown", "Burndown"], ["Velocidade", "Velocity"], ["Acções", "Actions"], ["Método", "Method"], ["Duração da iteração (dias)", "Iteration length (days)"], ["sem limite", "no limit"], ["Fluxo contínuo", "Continuous flow"], ["# de # pontos feitos", "# of # points done"], ["# issues", "# issues"], ["# dias restantes", "# days left"], ["Tentar de novo", "Try again"], ["Candidatas", "Candidates"], ["# propostas enviadas para a caixa de entrada do Project", "# proposals sent to the Project inbox"], ["modo Assistido: aceitas cada alteração no editor", "Assisted mode: you accept each change in the editor"], ["modo Manual: aceitas cada alteração no editor", "Manual mode: you accept each change in the editor"], ["O código é aplicado no editor — pede ao Co-Dev para fazer a alteração.", "Code is applied in the editor — ask Co-Dev to make the change."], ["Explicar", "Explain"], ["Explica esta alteração proposta: o que muda e porquê.", "Explain this proposed change: what it changes and why."], ["Explica isto.", "Explain this."], ["Corrige isto.", "Fix this."], ["Revê isto.", "Review this."], ["Propõe um plano para isto.", "Propose a plan for this."], ["a escrever…", "writing…"], ["em pausa", "paused"], ["Pausar", "Pause"], ["Continuar", "Resume"], ["Mais rápido", "Faster"], ["Aceitar", "Accept"], ["a aguardar decisão…", "waiting for a decision…"], ["Voltar ao Co-Dev", "Back to Co-Dev"], ["# alteração(ões) no editor", "# change(s) in the editor"], ["Aceitar todas", "Accept all"], ["Rejeitar todas", "Reject all"], ["Ver no editor", "Show in the editor"], ["Estas linhas são uma proposta do Co-Dev: aceita ou rejeita primeiro", "These lines are a Co-Dev proposal: accept or reject them first"], ["✓ # alteração(ões) aplicada(s)", "✓ # change(s) applied"], ["# passados", "# passed"], ["# falhados", "# failed"], ["# por correr", "# not run"], ["# ignorados", "# ignored"], ["Correr de novo os # falhados", "Re-run the # failed"], ["Correr este teste", "Run this test"], ["Abrir no editor", "Open in the editor"], ["Nenhum teste encontrado. A descoberta procura testes Rust (#[test]), Go (func TestXxx) e Python (unittest).", "No tests found. Discovery looks for Rust (#[test]), Go (func TestXxx) and Python (unittest) tests."], ["Saída ·", "Output ·"], ["dxtutor — ficheiros e comandos", "dxtutor — files and commands"], ["Mostrar/ocultar barra lateral", "Toggle sidebar"], ["Mostrar/ocultar painel", "Toggle panel"], ["Painel do Co-Dev", "Co-Dev panel"], ["Conta", "Account"], ["Pesquisa", "Search"], ["Percurso de aprendizagem", "Learning Track"], ["Studio de arquitectura", "Architecture Studio"], ["Quadro", "Board"], ["Mais vistas…", "More views…"], ["Definições", "Settings"], ["Novo ficheiro", "New File"], ["Nova pasta", "New Folder"], ["Actualizar", "Refresh"], ["Recolher pastas", "Collapse Folders"], ["Aprender", "Learn"], ["Mudar de linguagem ou nível", "Change language or level"], ["Básico, Intermédio, Avançado", "Basic, Intermediate, Advanced"], ["# · Quadro", "# · Board"], ["# · Equipa", "# · Team"], ["# · Grafo de commits", "# · Commit graph"], ["Gestor de missões", "Mission manager"], ["Paleta de comandos", "Command palette"], ["Limpar terminal", "Clear terminal"], ["Fechar painel", "Close panel"], ["para começar", "to get started"], ["E#: use of moved value: `chars` (movido pelo `for` na linha #)", "E#: use of moved value: `chars` (moved by the `for` on line #)"], ["# crates indexados", "# crates indexed"], ["pronto · # provedores ligados", "ready · # providers connected"], ["Abrir no centro", "Open in the centre"], ["Nova conversa", "New conversation"], ["Assistido", "Assisted"], ["simulado", "simulated"], ["Assistente da conversa", "Assistant for this conversation"], ["Incluir o ficheiro activo como contexto", "Include the active file as context"], ["Correr os testes", "Run the tests"], ["Enviar", "Send"], ["Comandos", "Commands"], ["Mudar de ramo", "Switch branch"], ["Problemas", "Problems"], ["Testes", "Tests"], ["Ir para a linha", "Go to line"], ["Contexto usado na conversa", "Context used by the conversation"], ["Modelo da conversa", "Conversation model"], ["Alternar o modo de autonomia", "Cycle the autonomy mode"], ["Notificações", "Notifications"], ["Substituir tudo", "Replace all"], ["Grafo de commits", "Commit graph"], ["Alterações", "Changes"], ["Abrir ficheiro", "Open file"], ["Descartar", "Discard"], [": cada tarefa começa num ramo próprio.", ": every task starts on its own branch."], ["Iniciar feature…", "Start feature…"], ["Iniciar fix…", "Start fix…"], ["Iniciar release…", "Start release…"], ["Ramos", "Branches"], ["Correr todos os testes", "Run every test"], ["Correr todos", "Run all"], ["Build falhou — error[E#]: use of moved value: `chars`", "Build failed — error[E#]: use of moved value: `chars`"], ["Provedores de LLM", "LLM providers"], ["pt-AO (pré-AO#)", "pt-AO (pre-AO#)"], ["Equipa", "Team"], ["Orquestrador: decompõe, delega e integra", "Orchestrator: decomposes, delegates and integrates"], ["Requisitos, arquitectura, ADRs e backlog", "Requirements, architecture, ADRs and backlog"], ["Arquitecto", "Architect"], ["Esquema, migrações e índices", "Schema, migrations and indexes"], ["Base de dados", "Database"], ["Interface e Design System", "Interface and Design System"], ["Testes automáticos", "Automated tests"], ["Plataforma", "Platform"], ["Explica e orienta; nunca escreve por ti", "Explains and guides; never writes for you"], ["só leitura", "read-only"], ["# planeados", "# planned"], ["Missões", "Missions"], ["Conhecimento do projecto", "Project knowledge"], ["Planeador", "Planner"], ["Programador", "Coder"], ["Revisor", "Reviewer"], ["Juiz", "Judge"], ["Privado / offline", "Private / offline"], ["Provedores", "Providers"], ["ao vivo indisponível aqui", "live unavailable here"], ["local · simulado", "local · simulated"], ["desligado", "off"], ["resultados em", "results in"], ["Novo ficheiro…", "New file…"], ["Nova pasta…", "New folder…"], ["Abrir ficheiro…", "Open file…"], ["Abrir recente", "Open recent"], ["Guardar", "Save"], ["Preferências", "Preferences"], ["Fechar separador", "Close tab"], ["Repor protótipo", "Reset prototype"], ["Tema", "Theme"], ["Anular", "Undo"], ["Refazer", "Redo"], ["Procurar nos ficheiros", "Search in files"], ["Substituir nos ficheiros", "Replace in files"], ["Seleccionar tudo", "Select all"], ["Seleccionar linha", "Select line"], ["Enviar selecção ao Co-Dev", "Send selection to Co-Dev"], ["Paleta de comandos…", "Command palette…"], ["Barra lateral", "Sidebar"], ["Painel inferior", "Bottom panel"], ["Output do Co-Dev", "Co-Dev output"], ["Ir para ficheiro…", "Go to file…"], ["Ir para a linha…", "Go to line…"], ["Próximo problema", "Next problem"], ["Separador seguinte", "Next tab"], ["Separador anterior", "Previous tab"], ["▶ RUN — correr a stack toda", "▶ RUN the whole stack"], ["Parar a stack", "Stop the stack"], ["Focar a conversa", "Focus the conversation"], ["Escolher modelo…", "Choose model…"], ["Modo Manual", "Manual mode"], ["Modo Assistido", "Assisted mode"], ["Modo Auto", "Auto mode"], ["Definições do Co-Dev", "Co-Dev settings"], ["Quadro (kanban)", "Board (kanban)"], ["Gerar backlog a partir do Studio", "Generate backlog from the Studio"], ["Equipa e harness", "Team and harness"], ["Finalizar ramo actual", "Finish current branch"], ["Mostrar terminal", "Show terminal"], ["Limpar", "Clear"], ["Atalhos de teclado", "Keyboard shortcuts"], ["Sobre", "About"], ["Nome do ficheiro  ·  > comandos  ·  : linha", "File name  ·  > commands  ·  : line"], ["Mostrar todos os comandos", "Show all commands"], ["Ir para o próximo problema", "Go to next problem"], ["Ficheiro: Novo ficheiro…", "File: New file…"], ["Ficheiro: Nova pasta…", "File: New folder…"], ["Ver: Explorer", "View: Explorer"], ["Ver: Pesquisa", "View: Search"], ["Ver: Source Control", "View: Source Control"], ["Ver: Run and Debug", "View: Run and Debug"], ["Ver: Testing", "View: Testing"], ["Ver: Extensions", "View: Extensions"], ["Ver: Alternar barra lateral", "View: Toggle sidebar"], ["Ver: Alternar painel", "View: Toggle panel"], ["Ver: Terminal", "View: Terminal"], ["Ver: Problemas", "View: Problems"], ["Ver: Output do Co-Dev", "View: Co-Dev output"], ["Co-Dev: Focar a conversa", "Co-Dev: Focus the conversation"], ["Co-Dev: Abrir no centro", "Co-Dev: Open in the centre"], ["Co-Dev: Painel de conhecimento", "Co-Dev: Knowledge panel"], ["Co-Dev: Gestor de missões", "Co-Dev: Mission manager"], ["Co-Dev: Nova conversa", "Co-Dev: New conversation"], ["Co-Dev: Escolher modelo…", "Co-Dev: Choose model…"], ["Co-Dev: Modo Manual", "Co-Dev: Manual mode"], ["Co-Dev: Modo Assistido", "Co-Dev: Assisted mode"], ["Co-Dev: Modo Auto", "Co-Dev: Auto mode"], ["Co-Dev: Missão — corrigir E#", "Co-Dev: Mission — fix E#"], ["Co-Dev: Parar execução", "Co-Dev: Stop execution"], ["Co-Dev: Restaurar último checkpoint", "Co-Dev: Restore last checkpoint"], ["Git: Mudar de ramo…", "Git: Switch branch…"], ["Preferências: Definições", "Preferences: Settings"], ["Ajuda: Bem-vindo", "Help: Welcome"], ["Projecto: Studio de arquitectura", "Project: Architecture Studio"], ["Projecto: Quadro (kanban)", "Project: Board (kanban)"], ["Projecto: Gerar backlog a partir do Studio", "Project: Generate backlog from the Studio"], ["Projecto: Executar Sprint #", "Project: Run Sprint #"], ["Projecto: Nova issue…", "Project: New issue…"], ["Equipa: Assistentes e harness", "Team: Assistants and harness"], ["Equipa: Escolher assistente da conversa…", "Team: Choose the conversation assistant…"], ["Git: Grafo de commits", "Git: Commit graph"], ["Gitflow: Iniciar feature…", "Gitflow: Start feature…"], ["Gitflow: Iniciar fix…", "Gitflow: Start fix…"], ["Gitflow: Iniciar release…", "Gitflow: Start release…"], ["Gitflow: Finalizar ramo actual", "Gitflow: Finish current branch"], ["Tutor: Continuar a aprender", "Learning Track: Resume"], ["Percurso: Continuar", "Learning Track: Continue"], ["Percurso: Mudar de linguagem ou nível…", "Learning Track: Change language or level…"], ["Projecto: RUN — correr a stack toda", "Project: RUN the whole stack"], ["Projecto: Parar a stack", "Project: Stop the stack"], ["Preferências: Idioma — English", "Preferences: Language — English"], ["Preferências: Idioma — Português (Angola)", "Preferences: Language — Português (Angola)"], ["Com que assistente queres falar?", "Which assistant do you want to talk to?"], ["Mudar de ramo…", "Switch branch…"], ["actual", "current"], ["Caminho do novo ficheiro (relativo a dxtutor/) — ex.: desktop/src/novo.ts", "Path of the new file (relative to dxtutor/) — e.g. desktop/src/new.ts"], ["Versão da release (ex.: #.#)", "Release version (e.g. #.#)"], ["Título da issue (prefixo \"fix:\" para correcções)", "Issue title (prefix \"fix:\" for fixes)"], ["Idioma", "Language"], ["Ortografia de Angola (pré-AO#).", "Angolan spelling (pre-AO#)."], ["Modelo", "Model"], ["Testar ligação", "Test connection"], ["Acção", "Action"], ["#, depois pede orientação", "#, then asks for guidance"], ["Correcção # · Arquitectura # · Testes # · Risco # · Custo #", "Correctness # · Architecture # · Tests # · Risk # · Cost #"], ["Aparência", "Appearance"], ["Grafite laranja", "Graphite orange"], ["Slate índigo", "Slate indigo"], ["Papel claro", "Light paper"], ["Fase", "Phase"], ["Decisão", "Decision"], ["Escolha", "Choice"], ["Quem", "Who"], ["Confiança", "Confidence"], ["Estado", "Status"], ["Assistentes", "Assistants"], ["na conversa", "in the conversation"], ["Router de modelos", "Model router"], ["Provedor", "Provider"], ["Raciocínio", "Reasoning"], ["Código", "Code"], ["Rapidez", "Speed"], ["Economia", "Economy"], ["Privacidade", "Privacy"], ["Contexto", "Context"], ["Arquitectura e decomposição", "Architecture and decomposition"], ["Raciocínio ×# · Contexto ×# · Código ×#", "Reasoning ×# · Context ×# · Code ×#"], ["Implementação", "Implementation"], ["Código ×# · Raciocínio ×# · Rapidez ×#", "Code ×# · Reasoning ×# · Speed ×#"], ["Modelação de dados", "Data modelling"], ["Raciocínio ×# · Código ×# · Contexto ×#", "Reasoning ×# · Code ×# · Context ×#"], ["Código ×# · Rapidez ×# · Economia ×#", "Code ×# · Speed ×# · Economy ×#"], ["Infra e pipelines", "Infra and pipelines"], ["Raciocínio ×# · Código ×# · Economia ×#", "Reasoning ×# · Code ×# · Economy ×#"], ["Explicação e tutoria", "Explanation and tutoring"], ["Raciocínio ×# · Rapidez ×#", "Reasoning ×# · Speed ×#"], ["Dados sensíveis", "Sensitive data"], ["Privacidade ×# · Economia ×#", "Privacy ×# · Economy ×#"], ["# commits · # ramos", "# commits · # branches"], ["há # d", "# d ago"], ["Tudo", "All"], ["⤳ Ligar", "⤳ Connect"], ["Gerar backlog e delegar →", "Generate backlog & delegate →"], ["Runtimes de aplicação", "Application runtimes"], ["Desenho", "Design"], ["Ligar", "Connect"], ["Validação", "Validation"], ["a testar…", "testing…"], ["Componente", "Component"], ["Nome", "Name"], ["Tecnologia", "Technology"], ["Planeado", "Planned"], ["Construído", "Built"], ["Ligações", "Connections"], ["Apagar componente", "Delete component"], ["Clica no componente que depende de outro.", "Click the component that depends on another."], ["Agora clica naquilo de que ele depende.", "Now click what it depends on."], ["Sem ligações.", "No connections."], ["No ramo", "On branch"], ["# ficheiro(s) em stage", "# file(s) staged"], ["✓ Design System: # violações", "✓ Design System: # violations"], ["· missões # · checkpoints #", "· missions # · checkpoints #"], ["pronto em # ms\n  ➜  Local:", "ready in # ms\n  ➜  Local:"], ["; a linha # volta a usá-lo. O objectivo é compilar sem mudar o comportamento.", "; line # uses it again. The goal is to compile without changing behaviour."], ["sem E#", "without E#"], ["continua a passar", "still passes"], ["não muda", "does not change"], ["recomendada · #%", "recommended · #%"], ["à espera da tua decisão", "waiting for your decision"], ["base: regras.md §#", "basis: regras.md §#"], ["Pedi uma proposta a cada provedor ligado (#) e avalio-as às cegas com a mesma rubrica.", "I asked each connected provider (#) for a proposal and score them blind with the same rubric."], ["Risco", "Risk"], ["Custo", "Cost"], ["rubrica: Correcção # · Arquitectura # · Testes # · Risco # · Custo #", "rubric: Correctness # · Architecture # · Tests # · Risk # · Cost #"], ["Aprovar plano", "Approve plan"], ["Parar", "Stop"], ["ver diff", "view diff"], ["Rejeitar", "Reject"], ["✓ aprovada por ti", "✓ approved by you"], ["✖ #/# testes", "✖ #/# tests"], ["Executar", "Run"], ["Saltar", "Skip"], ["✓ autorizado por ti", "✓ authorised by you"], ["✖ # passados · # falhados", "✖ # passed · # failed"], ["O crate compila sem E#", "The crate compiles without E#"], ["abaixo do limiar #", "below the threshold #"], ["Reflectir e corrigir · tentativa #/#", "Reflect and fix · attempt #/#"], ["< #). Não entrego assim.", "< #). I will not deliver it like this."], ["✓ #/# testes", "✓ #/# tests"], ["Verificar de novo", "Verify again"], ["✓ # passados · # falhados", "✓ # passed · # failed"], ["acima do limiar #", "above the threshold #"], ["Entregar", "Deliver"], ["Corrigir E# no lexer", "Fix E# in the lexer"], [", depois de # correcção(ões) feita(s) por mim.", ", after # fix(es) made by me."], [": # passados", ": # passed"], ["# decisões registadas · # ficheiro(s) alterado(s).", "# decisions recorded · # file(s) changed."], ["Fazer commit", "Commit"], ["feito:", "done:"], ["Manter o ramo aberto", "Keep the branch open"], ["✓ merge aprovado por ti", "✓ merge approved by you"], ["RF-# · Histórico de conversas por workspace", "RF-# · Chat history per workspace"], ["CA# — as conversas sobrevivem ao fecho da aplicação", "CA# — conversations survive closing the application"], ["CA# — a lista mostra primeiro as mais recentes", "CA# — the list shows the most recent first"], ["CA# — apagar um workspace apaga as suas conversas", "CA# — deleting a workspace deletes its conversations"], ["ADR-#: dados locais em SQLite", "ADR-#: local data in SQLite"], ["ADR-#: só o crate", "ADR-#: only the crate"], ["segue o ADR-# e reutiliza a ligação existente", "follows ADR-# and reuses the existing connection"], ["interrompe o trabalho", "interrupts the work"], ["Confiança baixa (#%) e nenhuma regra do projecto cobre isto — prefiro perguntar-te.", "Low confidence (#%) and no project rule covers this — I would rather ask you."], ["# dias, configurável", "# days, configurable"], ["Para sempre", "Forever"], ["# dias", "# days"], ["Migração nova, trait no crate store, UI atrás de um comando Tauri. Respeita ADR-# e ADR-#.", "New migration, trait in the store crate, UI behind a Tauri command. Respects ADR-# and ADR-#."], ["Menos código e mais rápido de escrever, mas põe queries em history.ts — viola o ADR-#.", "Less code and faster to write, but it puts queries in history.ts — violates ADR-#."], ["Histórico em todos os dispositivos, mas torna um serviço remoto obrigatório — viola o ADR-#.", "History on every device, but it makes a remote service mandatory — violates ADR-#."], ["Migração #: conversations e messages", "Migration #: conversations and messages"], ["Testes de integração", "Integration tests"], ["Registar a decisão no ADR-#", "Record the decision in ADR-#"], ["✖ # violação(ões) do Design System", "✖ # Design System violation(s)"], ["✖ # violação(ões)", "✖ # violation(s)"], ["RF-#: CA#, CA# e CA# cobertos", "RF-#: CA#, CA# and CA# covered"], ["ADR-#: a interface não contém SQL", "ADR-#: the interface contains no SQL"], ["não tem", "has no"], ["Causa: o CA# (mais recentes primeiro) depende da ordenação em falta.", "Cause: CA# (most recent first) depends on the missing ordering."], ["✓ # violações", "✓ # violations"], ["Migração", "Migration"], ["# testes de integração novos a passar", "# new integration tests passing"], ["fica por commitar", "left uncommitted"], ["O E# já não existe em", "E# no longer exists in"], ["ir para ficheiro", "go to file"], ["falar com o Co-Dev", "talk to Co-Dev"], ["concluída", "completed"], ["Avaliação #/# — como corrigir?", "Evaluation #/# — how to fix?"], ["agente", "agent"], ["válida", "valid"], ["Conselho", "Council"], ["pressuposto", "assumption"], ["concluída · #", "completed · #"], ["O Co-Dev precisa da tua decisão", "Co-Dev needs your decision"], ["# componentes · # ligações", "# components · # connections"], ["issues em # sprints, cada uma atribuída ao assistente dono desse escopo:", "issues in # sprints, each assigned to the assistant that owns that scope:"], ["Executar o Sprint #", "Run Sprint #"], ["A fazer", "To do"], ["Em desenvolvimento", "In development"], ["Teste automático", "Automatic test"], ["Validação funcional", "Functional validation"], ["Concluído", "Done"], ["Executa o Sprint #.", "Run Sprint #."], ["Ramo", "Branch"], ["criado a partir de develop", "created from develop"], ["Faz o primeiro commit neste ramo", "Make the first commit on this branch"], ["Finalizar: merge em develop e apagar o ramo", "Finish: merge into develop and delete the branch"], ["# alteração(ões) por commitar", "# change(s) to commit"], ["DX-# · disparado ao entrar em Teste", "DX-# · triggered on entering Test"], ["testes passaram", "tests passed"], ["implementação", "implementation"], ["modelação de dados", "data modelling"], ["teste falhou", "test failed"], [": # issues trabalhadas.", ": # issues worked on."], ["Porque rejeitas? (fica como nota na issue)", "Why do you reject it? (kept as a note on the issue)"], ["DX-#: testes passaram → validação funcional", "DX-#: tests passed → functional validation"], ["Só passa a Concluído depois da validação funcional", "It only moves to Done after functional validation"], ["DX-# validada · merge em develop", "DX-# validated · merged into develop"], ["Delegar", "Delegate"], ["Parar o sprint", "Stop the sprint"], ["Sprint parado a teu pedido.", "Sprint stopped at your request."], ["sem alterações", "no changes"], ["▶ # serviços", "▶ # services"], ["# serviços em execução", "# services running"], ["merge de # pais", "merge of # parents"], ["só recebe releases e hotfixes.", "only receives releases and hotfixes."], ["Ir para develop", "Go to develop"], ["Iniciar hotfix…", "Start hotfix…"], ["Finalizar: merge em main com tag e de volta a develop", "Finish: merge into main with a tag and back into develop"], ["Disponível", "Available"], ["Básico", "Basic"], ["Começa do zero — sintaxe e primeiros programas.", "Start from the ground up — syntax and first programs."], ["Intermédio", "Intermediate"], ["Constrói sobre as bases com padrões do mundo real.", "Build on the basics with real-world patterns."], ["Avançado", "Advanced"], ["Aprofundamento, desempenho e os cantos difíceis.", "Deep dives, performance and the tricky corners."], ["Desafio #/#", "Challenge #/#"], ["Por baixo do capô", "Under the hood"], ["Continuar →", "Continue →"], ["Conceito", "Concept"], ["LER", "LEARN"], ["TREINO", "DRILL"], ["APLICAR", "APPLY"], ["Verificar ▷", "Check ▷"], ["Treino", "Drill"], ["#/# linhas", "#/# lines"], ["# de # linhas coincidem — continua a escrever", "# of # lines match — keep typing"], ["Submeter ▷", "Submit ▷"], ["Desafio", "Challenge"], ["✗ Ainda não", "✗ Not yet"], ["Solução de referência", "Reference solution"], ["Fixar à direita", "Dock to the right"], ["Bem-vindo", "Welcome"], ["Projecto", "Project"], ["Corrigir o E# em lib.rs", "Fix E# in lib.rs"], ["Missão: corrigir o E# em lib.rs", "Mission: fix E# in lib.rs"], ["pausar", "pause"], ["parar", "stop"], ["registo", "log"], ["retomar", "resume"], ["tu", "you"], ["humano", "human"], ["agora", "now"], ["Nada para commitar", "Nothing to commit"], ["Escreve a mensagem de commit", "Write the commit message"], ["Auto Save activo — já está guardado", "Auto Save is on — already saved"], ["Abre um ficheiro primeiro", "Open a file first"], ["Sem problemas", "No problems"], ["Há uma execução em curso", "Something is already running"], ["Espera que a execução termine", "Wait for the run to finish"], ["Execução parada a teu pedido.", "Run stopped at your request."], ["nada para commitar, área de trabalho limpa", "nothing to commit, working tree clean"], ["em curso", "running"], ["parada", "stopped"], ["bloqueada", "blocked"], ["erro", "error"], ["a pensar…", "thinking…"], ["Resposta interrompida.", "Answer interrupted."], ["Sem checkpoints", "No checkpoints"], ["Ramo finalizado", "Branch finished"], ["Não estás num ramo de gitflow", "You are not on a gitflow branch"], ["Merge em develop feito", "Merged into develop"], ["Release publicada em main", "Release published to main"], ["Indica o texto a procurar", "Enter the text to search for"], ["Nada para substituir", "Nothing to replace"], ["# ocorrências substituídas", "# occurrences replaced"], ["Já existe", "Already exists"], ["Retirar do stage", "Unstage"], ["Definições → Modelos e provedores", "Settings → Models and providers"], ["activo", "active"], ["Arquitectura", "Architecture"], ["Correcção", "Correctness"], ["Em", "On"], ["em", "in"], ["ficheiros", "files"], ["Corrige o erro E# (use of moved value) em crates/lexer/src/lib.rs.", "Fix error E# (use of moved value) in crates/lexer/src/lib.rs."], ["Antes da validação funcional correm os testes automáticos", "The automatic tests run before functional validation"], ["está", "is"], ["Termina o passo anterior para desbloquear este", "Finish the previous step to unlock this one"], ["Percurso concluído", "Track complete"], ["Ainda não há nada para correr — gera e valida o projecto primeiro", "Nothing to run yet — generate and validate the project first"], ["Runtime de contentores", "Container runtime"], ["Ligar socket", "Connect socket"], ["Desligar", "Disconnect"], ["Ligar cluster", "Connect cluster"], ["Ligar este projecto a um contentor", "Attach project to a container"], ["Contentores", "Containers"], ["Desanexar", "Detach"], ["Ainda sem manifestos — a issue de plataforma do Studio cria-os.", "No manifests yet — the platform issue from the Studio creates them."], ["Apagar do cluster", "Delete from cluster"], ["Aponta primeiro o socket dos contentores", "Point the container socket first"], ["Aponta o KUBECONFIG e liga o cluster primeiro", "Point KUBECONFIG and connect the cluster first"], ["Projecto ligado ao dev container", "Project attached to the dev container"], ["Harness do projecto", "Project harness"], ["Aplicar template", "Apply template"], ["Voltar a aplicar", "Re-apply"], ["aplicado", "applied"], ["sugerido", "suggested"], ["Quem decide", "Who decides"], ["Quem fez o trabalho", "Who did the work"], ["decides tu", "you decide"], ["assistente, dentro do seu escopo", "assistant, inside its scope"], ["Rever diff", "Review diff"], ["Revê o diff antes de validar", "Review the diff before validating"], ["Escrever código", "Writing code"], ["Decisões de arquitectura (ADRs)", "Architecture decisions (ADRs)"], ["Alterações ao esquema da base de dados", "Database schema changes"], ["Adicionar dependências", "Adding dependencies"], ["Merge em develop", "Merge into develop"], ["Release para main", "Release to main"], ["Deploy em Kubernetes", "Deploy to Kubernetes"], ["Push para o remoto", "Push to remote"], ["Estudo", "Study"], ["Programação a pares", "Pair programming"], ["Equipa cloud-native", "Cloud-native team"], ["Sistemas críticos", "Critical systems"], ["Módulo ERP (Odoo)", "ERP module (Odoo)"], ["Escreves todas as linhas. Os assistentes explicam, dão pistas e revêem — nunca editam ficheiros.", "You write every line. The assistants explain, hint and review — they never edit files."], ["Os assistentes propõem e editam dentro do seu escopo; tu decides arquitectura, esquema e dependências.", "The assistants propose and edit inside their scope; you decide architecture, schema and dependencies."], ["Os assistentes executam issues inteiras em ramos de feature. Tu aprovas a arquitectura, revês cada merge e disparas os deploys.", "Assistants run whole issues on feature branches. You approve the architecture, review every merge and trigger deploys."], ["Para código regulado ou relevante para a segurança. Cada edição é aprovada uma a uma, a fasquia é mais alta e nada corre sem supervisão.", "For regulated or safety-relevant code. Every edit is approved one by one, the bar is higher and nothing runs unattended."], ["Um módulo de cada vez: modelos, vistas, segurança e migrações têm cada um o seu dono; os upgrades és tu que corres.", "One module at a time: models, views, security and migrations each have an owner; upgrades are yours to run."], ["Construir", "Build"], ["# · Desenhar", "# · Design"], ["# · Definir o harness", "# · Set the harness"], ["# · Entregar", "# · Deliver"], ["Aprovar", "Approve"]];
const NM:Record<string,string>={'Arquitecto':'Architect','Base de dados':'Database','Plataforma':'Platform','Planeador':'Planner','Programador':'Coder','Revisor':'Reviewer','Juiz':'Judge','arquitecto':'architect','base de dados':'database','plataforma':'platform','planeador':'planner','programador':'coder','revisor':'reviewer','juiz':'judge','Assistido':'Assisted'};
const nm=(x:string)=>NM[x]||x,tx=(x:string,toEn?:boolean)=>{const m=toEn===false?EN2PT:PT2EN;if(m.has(x))return m.get(x);const ns:string[]=[],k=x.replace(/\d+(?:[.,]\d+)?/g,(d:string)=>{ns.push(d);return'#';});if(ns.length&&m.has(k)){let i=0;return m.get(k).replace(/#/g,()=>ns[i++]);}return x;};
type Rep = string | ((...g: string[]) => string);
const RULES: Array<[RegExp, Rep] | [RegExp, Rep, RegExp, Rep]> = [
 [/^origin\/(.+) \(o protótipo não tem remoto\)$/,'origin/$1 (the prototype has no remote)'],
 [/^design-system: cor fixa (#\w+) — usar um token \((.+)\)$/,'design-system: fixed colour $1 — use a token ($2)'],
 [/^Antes de «(.+)»$/,(_m,a)=>'Before “'+tx(a)+'”'],[/^Antes da correcção (\d+) · (.+)$/,(_m,a,b)=>`Before fix ${a} · ${tx(b)}`],[/^Entrega · (.+)$/,(_m,a)=>'Delivery · '+tx(a)],
 [/^neste protótipo: a página não pode chamar (.+)\. Para uma resposta real muda para Claude, ou corre uma missão guionada:$/,'in this prototype: the page cannot call $1. For a real answer switch to Claude, or run a scripted mission:'],
 [/^tarefa de (.+): pesa mais (.+) e (.+)$/,(_m,a,b,c)=>`${tx(a)} task: weighs ${tx(b[0].toUpperCase()+b.slice(1)).toLowerCase()} and ${tx(c[0].toUpperCase()+c.slice(1)).toLowerCase()} most`],
 [/^([✗✓★▶✖●]) (.+)$/,(_m,a,b)=>a+' '+tx(b),/^([✗✓★▶✖●]) (.+)$/,(_m,a,b)=>a+' '+tx(b,false)],
 [/^▶ Delegar a (.+)$/,(_m,a)=>'▶ Delegate to '+nm(a)],
 [/^Delegar a (.+)$/,(_m,a)=>'Delegate to '+nm(a)],
 [/^Delega (DX-\d+) a (.+)\.$/,(_m,a,b)=>`Delegate ${a} to ${nm(b)}.`],
 [/^✓ Commit( \(staged\))? em (.+)$/,'✓ Commit$1 to $2'],
 [/^Commit (\w+) em (.+) · (\d+) ficheiro\(s\)$/,'Commit $1 on $2 · $3 file(s)'],
 [/^(planeador|programador|revisor|juiz|arquitecto|base de dados|plataforma)( · .+)$/,(_m,a,b)=>nm(a)+b],
 [/^(Arquitecto|Base de dados|Plataforma|Planeador|Programador|Revisor|Juiz)((?: ·|,) .+)?$/,(_m,a,b)=>nm(a)+(b||'').replace(/Juiz/,'Judge').replace(/Planeador/,'Planner')],
 [/^(DX-\d+) · (Arquitecto|Base de dados|Plataforma)$/,(_m,a,b)=>a+' · '+nm(b)],
 [/^Proposta ([A-D]) · (.+)$/,'Proposal $1 · $2'],
 [/^Plano · (.+)$/,(_m,a)=>'Plan · '+tx(a)],
 [/^([A-D]) — (.+)$/,(_m,a,b)=>a+' — '+tx(b)],
 [/^(?:★ )?Escolher a proposta ([A-D])$/,'Choose proposal $1'],
 [/^✓ escolhida por ti: proposta ([A-D])$/,'✓ chosen by you: proposal $1'],
 [/^Missão (concluída|bloqueada): (.+?)( \(.+\))?$/,(_m,a,b,c)=>`Mission ${a==='concluída'?'completed':'blocked'}: ${tx(b)}${c||''}`],
 [/^modo (\w+) · (\d+) decisões(?: · (\d+) correcção\(ões\))?(?: · (\d+)s)?$/,(_m,a,b,c,d)=>`${nm(a)} mode · ${b} decisions${c?` · ${c} fix(es)`:''}${d?` · ${d}s`:''}`],
 [/^(.+), há (\d+) (d|h|min) · (.*)$/,'$1, $2 $3 ago · $4'],
 [/^há (\d+) (d|h|min)$/,'$1 $2 ago'],
 [/^Finalizar (feature|fix|release|hotfix)(\/.*)?$/,'Finish $1$2'],
 [/^Finalizar: merge de (.+) em develop$/,'Finish: merge $1 into develop'],
 [/^reprovado em teste: (.+)$/,'failed in test: $1'],
 [/^rejeitada na validação funcional(.*)$/,'rejected in functional validation$1'],
 [/^passou à (\d+)\.ª tentativa$/,'passed on attempt $1'],
 [/^critérios falhados: (.+)$/,'failed criteria: $1'],
 [/^base: (.+)$/,(_m,a)=>'basis: '+tx(a)],
 [/^Ramo: (.+)$/,'Branch: $1'],[/^Ramo criado: (.+)$/,'Branch created: $1'],[/^Modo (Manual|Assistido|Auto)$/,(_m,a)=>nm(a)+' mode'],[/^Assistente: (.+)$/,(_m,a)=>'Assistant: '+nm(a)],[/^Restaurado: (.+)$/,'Restored: $1'],
 [/^Alterações descartadas: (.+)$/,'Changes discarded: $1'],[/^Ficheiro não existe: (.+)$/,'File does not exist: $1'],[/^Pasta criada: (.+)$/,'Folder created: $1'],
 [/^(.+): testes passaram → validação funcional$/,'$1: tests passed → functional validation'],[/^(.+): testes falharam → volta a desenvolvimento$/,'$1: tests failed → back to development'],
 [/^(.+) validada · merge em develop$/,'$1 validated · merged into develop'],[/^Não há issues por fazer no Sprint (\d+)$/,'No issues left to do in Sprint $1'],
 [/^Executa o Sprint (\d+)\.$/,'Run Sprint $1.'],[/^(\d+) alteração\(ões\) por commitar$/,'$1 change(s) to commit'],
 [/^(.+) está desligado — liga-o nas Definições$/,'$1 is off — turn it on in Settings'],
 [/^Co-Dev: (Manual|Assistido|Auto)$/,(_m,a)=>'Co-Dev: '+nm(a)],
 [/^(\d+) passados · (\d+) falhados$/,'$1 passed · $2 failed'],[/^build falhou \((.+)\)$/,'build failed ($1)'],[/^(\d+) violação\(ões\)$/,'$1 violation(s)'],[/^(\d+) violações$/,'$1 violations'],
];

/* ═════════ i18n: English by default, Português (Angola) in Settings ═════════ */
export const LOCALES=[['en','English','Default language of the interface.'],['ptAO','Português (Angola)','Ortografia de Angola (pré-AO90).']];
/* LOCALE é window-backed (window.LOCALE), hidratado por hydrateLocale() — ver rodapé. */
/* compositor do Co-Dev (features/codev/ui/composer.ts) */
PAIRS.push(
 ["Põe outra mensagem na fila…", "Queue another message…"],
 ["O que queres planear?", "What should we plan?"],
 ["Pede ao Co-Dev…", "Ask Co-Dev…"],
 ["Ditar (voz)", "Dictate (voice)"],
 ["Anexar e contexto", "Attach and context"],
 ["Acções ( / )", "Actions ( / )"],
 ["Sub-agentes desta conversa", "Sub-agents in this conversation"],
 ["Modelo e esforço", "Model and effort"],
 ["Modo (Shift+Tab muda)", "Mode (Shift+Tab switches)"],
 ["Enviar (Enter)", "Send (Enter)"],
 ["Parar", "Stop"],
 ["Remover", "Remove"],
 ["# agentes", "# agents"],
 ["# agente", "# agent"],
 ["# na fila", "# queued"],
 ["Baixo", "Low"],
 ["Médio", "Medium"],
 ["Alto", "High"],
 ["Muito alto", "Extra high"],
 ["Máximo", "Max"],
 ["(Baixo)", "(Low)"],
 ["(Médio)", "(Medium)"],
 ["(Alto)", "(High)"],
 ["(Muito alto)", "(Extra high)"],
 ["(Máximo)", "(Max)"],
 ["(só Claude)", "(Claude only)"],
 ["Esforço", "Effort"],
 ["Modos", "Modes"],
 ["muda", "to switch"],
 ["Escolhe um modelo", "Select a model"],
 ["O esforço vale para novas conversas.", "Effort applies to new conversations."],
 ["Plano", "Plan"],
 ["Pede a tua aprovação antes de cada alteração e cada comando", "Asks for your approval before each edit and each command"],
 ["Faz o que é seguro e reversível; pergunta quando há risco ou dúvida", "Does what is safe and reversible; asks when there is risk or doubt"],
 ["Explora o código só com leitura e apresenta um plano antes de editar", "Explores the code read-only and presents a plan before editing"],
 ["Aprova o que passa a verificação de segurança e pára no que é arriscado", "Approves actions that pass a safety check and pauses for anything risky"],
 ["Para trabalho complexo e o dia-a-dia · recomendado", "For complex work and everyday tasks · recommended"],
 ["Para trabalho complexo e o dia-a-dia", "For complex work and everyday tasks"],
 ["Para os desafios mais difíceis", "For your toughest challenges"],
 ["Mais eficiente para tarefas simples", "Most efficient for simpler tasks"],
 ["O mais rápido, para respostas curtas", "Fastest for quick answers"],
 ["OpenAI — bom equilíbrio para código · recomendado", "OpenAI — good balance for code · recommended"],
 ["OpenAI — bom equilíbrio para código", "OpenAI — good balance for code"],
 ["OpenAI — raciocínio mais forte", "OpenAI — stronger reasoning"],
 ["Google — rápido · recomendado", "Google — fast · recommended"],
 ["Google — rápido", "Google — fast"],
 ["Google — mais capaz", "Google — most capable"],
 ["Configurado nas Definições", "Configured in Settings"],
 ["Modelo configurado nas Definições", "Model configured in Settings"],
 ["Carregar do computador", "Upload from computer"],
 ["Ficheiros de texto ou código", "Text or code files"],
 ["Mencionar ficheiro do projecto", "Mention a project file"],
 ["O agente lê-o antes de responder", "The agent reads it before answering"],
 ["Incluir o ficheiro activo", "Include the active file"],
 ["Contexto do editor", "Editor context"],
 ["Filtrar acções…", "Filter actions…"],
 ["Contexto", "Context"],
 ["Modelo", "Model"],
 ["Agente", "Agent"],
 ["Anexar ficheiro…", "Attach file…"],
 ["Mencionar ficheiro do projecto…", "Mention file from this project…"],
 ["Limpar conversa", "Clear conversation"],
 ["Reverter ficheiros", "Rewind files"],
 ["Retomar conversa", "Resume conversation"],
 ["Exportar conversa", "Export conversation"],
 ["Mudar de modelo…", "Switch model…"],
 ["Planear antes de editar", "Plan before editing"],
 ["Comandos e extensões do projecto", "Project commands and extensions"],
 ["Correr os testes", "Run the tests"],
 ["Correr o lint", "Run lint"],
 ["Nenhuma acção", "No actions"],
 ["Mapa de agentes", "Agent map"],
 ["a investigar…", "investigating…"],
 ["concluído", "done"],
 ["falhou", "failed"],
 ["Ainda sem sub-agentes nesta conversa. O agente lança-os (ferramenta", "No sub-agents in this conversation yet. The agent launches them (the"],
 [") para investigar em paralelo, só com leitura.", ") tool to investigate in parallel, read-only."],
 ["Ditado indisponível: o motor web desta plataforma não tem reconhecimento de voz", "Dictation unavailable: this platform's web engine has no speech recognition"],
 ["Sem acesso ao microfone", "No access to the microphone"],
 ["Abre uma pasta para mencionar ficheiros", "Open a folder to mention files"],
 ["A conversa está vazia", "The conversation is empty"],
 ["Mencionar ficheiro…", "Mention file…"],
 ["Ficheiro activo como contexto (clica para ligar/desligar)", "Active file as context (click to toggle)"],
 ["Outros provedores…", "Other providers…"],
 ["Definições de modelos", "Model settings"],
 ["Mudar de modo…", "Change mode…"],
 ["Assistente da conversa…", "Conversation assistant…"],
 ["A ouvir… clica no microfone para terminar", "Listening… click the microphone to finish"],
 ["A transcrever…", "Transcribing…"],
 ["Parar e transcrever", "Stop and transcribe"],
 ["Não percebi nada — tenta outra vez, mais perto do microfone", "I didn't catch anything — try again, closer to the microphone"],
 ["Ditado indisponível", "Dictation unavailable"],
 ["Instalado no Ollama", "Installed in Ollama"],
 ["Sem modelos instalados no Ollama (ex.:", "No models installed in Ollama (e.g."],
 [").", ")."],
 ["Sem modelos.", "No models."],
 ["Língua do ditado…", "Dictation language…"],
 ["Automática", "Automatic"],
 ["o whisper detecta-a (pior em frases curtas)", "whisper detects it (worse on short phrases)"]
);
RULES.push(
 [/^(.+) · desligado$/, '$1 · off'],
 [/^(.+): o agente ainda só recebe ficheiros de texto$/, '$1: the agent only takes text files for now'],
 [/^Modelos (.+)$/, '$1 models'],
 [/^Ditar \(voz\) — (.+)$/, (_m, a) => 'Dictate (voice) — ' + (a === 'Automática' ? 'Automatic' : a)],
 [/^Ditado local por configurar — falta (.+)$/, 'Local dictation not set up — missing $1'],
);
/* A6 — o pane Testing com runners reais, resultados por teste e histórico (features/test.ts) */
PAIRS.push(
 ["Histórico", "History"],
 ["Testes no código", "Tests in the code"],
 ["Vigiar", "Watch"],
 ["Escrever o teste em falta", "Write a missing test"],
 ["Explicar a falha", "Explain failure"],
 ["Corrigir com o Co-Dev", "Fix with Co-Dev"],
 ["Última execução", "Last run"],
 ["Taxa de sucesso", "Pass rate"],
 ["Instáveis", "Flaky"],
 ["Mais lentos", "Slowest"],
 ["# ignorados", "# skipped"],
 ["✓ passou", "✓ passed"],
 ["✖ falhou", "✖ failed"],
 ["agora mesmo", "just now"],
 ["há # min", "# min ago"],
 ["há # h", "# h ago"],
 ["Últimas # execuções", "Last # runs"],
 ["A correr todos os testes…", "Running all tests…"],
 ["A correr os testes afectados…", "Running the affected tests…"],
 ["Indisponível.", "Not available."],
 ["Abrir no editor", "Open in the editor"],
 ["Correr este teste", "Run this test"],
 ["Correr os testes afectados pelos ficheiros alterados desde o último commit", "Run the tests affected by the files changed since the last commit"],
 ["A cada gravação, corre os testes afectados pelos ficheiros gravados", "On every save, run the tests affected by the saved files"],
 ["Perguntar ao Co-Dev a causa provável", "Ask Co-Dev for the likely cause"],
 ["Resultados recentes, o mais recente primeiro", "Recent results, newest first"],
 ["Ainda não há execuções guardadas. Os cartões enchem-se com as execuções que fizeres aqui (guardadas na base de dados do projecto).", "No runs kept yet. The cards fill in from the runs you make here (kept in the project database)."],
 ["Nenhuma execução correu testes ainda.", "No run has run tests yet."],
 ["Nenhum: nenhum teste mudou de resultado sem motivo nas últimas execuções.", "None: no test has changed result without reason in the last runs."],
 ["O runner não dá a duração de cada teste.", "The runner reports no per-test durations."],
 ["O runner não deu mensagem para esta falha; vê a saída da execução abaixo.", "The runner gave no message for this failure; see the run output below."],
 ["Nenhum runner de testes nesta pasta. Detectados: Cargo, módulos Go, pytest/unittest, vitest/jest (instalados em node_modules), Maven e Gradle.", "No test runner found in this folder. Detected: Cargo, Go modules, pytest/unittest, vitest/jest (installed in node_modules), Maven and Gradle."],
);
const PT2EN=new Map(),EN2PT=new Map();PAIRS.forEach(([p,e])=>{PT2EN.set(p,e);EN2PT.set(e,p);});
export function trText(s:string,toEn?:boolean){const m=s.match(/^(\s*)([\s\S]*?)(\s*)$/)!,core=m[2];if(!core)return null;if(window.__seen)window.__seen.add(core.replace(/\d+(?:[.,]\d+)?/g,'#'));const map=toEn?PT2EN:EN2PT;let r=map.get(core);
  if(r==null){const nums:string[]=[],k=core.replace(/\d+(?:[.,]\d+)?/g,(x:string)=>{nums.push(x);return'#';}),tpl=nums.length?map.get(k):null;if(tpl!=null){let i=0;r=tpl.replace(/#/g,()=>nums[i++]);}}
  if(r==null)for(const[pt,en,ept,pte]of RULES){const re=toEn?pt:ept,rep=toEn?en:pte;if(re&&rep!=null&&re.test(core)){const x=typeof rep==='string'?core.replace(re,rep):core.replace(re,rep);if(x!==core){r=x;break;}}}
  if(r==null&&toEn&&window.__miss&&/[ãõçáéíóúâêôà]|\b(de|do|da|dos|das|em|para|com|não|uma?|os|as|que|por|ao|ficheiros?|ramo|sem|mais)\b/i.test(core))window.__miss.add(core);
  return r==null?null:m[1]+r+m[3];}
/* o texto de origem e o traduzido de cada atributo e de cada nó de texto, guardados no próprio nó */
type TrEl = Element & { _ta?: Record<string, string>; _oa?: Record<string, string> };
type TrText = Node & { _t?: string; _o?: string };
function trAttrs(el:TrEl){for(const a of['title','placeholder']){if(!el.hasAttribute(a))continue;const v=el.getAttribute(a)!;el._ta=el._ta||{};el._oa=el._oa||{};if(el._ta[a]!==v)el._oa[a]=v;const r=trText(el._oa[a],LOCALE==='en')||el._oa[a];el._ta[a]=r;if(v!==r)el.setAttribute(a,r);}}
function trNode(n:Node){if(n.nodeType===3){const t=n as TrText,v=t.nodeValue!;if(t._t!==v)t._o=v;if(!/[A-Za-zÀ-ÿ]/.test(t._o!))return;const r=trText(t._o!,LOCALE==='en')||t._o!;t._t=r;if(v!==r)t.nodeValue=r;}
  else if(n.nodeType===1&&!(n as Element).matches(TR_SKIP)){trAttrs(n as TrEl);for(const c of n.childNodes)trNode(c);}}
/* Mudar de língua recarrega a interface (ADR-0004, U6c lote 3 — decisão do dono): os textos com chave nascem já na
   língua nova e os pares do motor só servem o texto que ainda não tem chave. Antes de recarregar, grava o que o desktop
   tiver por gravar (autosave); a pasta aberta volta a abrir no arranque (dx-last-folder). Era: traduzir no sítio. */
function setLocale(l:string){hydrateLocale();window.LOCALE=l;LS.set('locale',l);document.documentElement.lang=l==='en'?'en':'pt-AO';
  const d=(window as unknown as {DXR?:{flush?:()=>void;idle?:()=>Promise<unknown>}}).DXR;
  Promise.resolve().then(()=>{if(d&&d.flush)d.flush();return d&&d.idle?d.idle():undefined;}).catch(()=>undefined).then(()=>location.reload());}
function i18nBoot(){hydrateLocale();document.documentElement.lang=LOCALE==='en'?'en':'pt-AO';trNode(document.body);
  new MutationObserver(ms=>{for(const m of ms){if(m.type==='childList')m.addedNodes.forEach(n=>{const p=(n.nodeType===1?n:n.parentElement) as Element|null;if(p&&!p.closest(TR_SKIP))trNode(n);});else{const p=(m.target.nodeType===1?m.target:m.target.parentElement) as Element|null;if(!p||p.closest(TR_SKIP))continue;if(m.type==='characterData')trNode(m.target);else trAttrs(m.target as TrEl);}}}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['title','placeholder']});}

/* ── LOCALE window-backed, lido do LS ao avaliar (ver nota no cabeçalho) ── */
if (window.LOCALE == null) window.LOCALE = "en";
let _locHyd = false;
function hydrateLocale() {
  if (_locHyd) return;
  _locHyd = true;
  try { let l = LS ? LS.get("locale", "en") : "en"; if (!LOCALES.some(x => x[0] === l)) l = "en"; window.LOCALE = l; } catch { /* sem LS: fica «en» */ }
}
hydrateLocale();

/* ── publicação no window: nomes que o resíduo (app.ts VIEW.settings/CMD),
   os onclick inline e `startup.ts` resolvem como globais. ── */
Object.assign(window, { setLocale, trNode, i18nBoot });
/* as línguas que a secção Language das Definições (features/codev.ts, que avalia antes) lê (ADR-0004, U7h) */
services.i18n = { LOCALES };
