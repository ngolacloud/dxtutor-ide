/* ═════════ serviços entre features (ADR-0004, U7g — decisão do dono) ═════════
   Quando uma feature precisa de outra que só avalia DEPOIS dela (no main.ts), não pode importá-la — o import
   puxava a avaliação para mais cedo e trocava a ordem dos efeitos. Até aqui lia-a pelo `window` no acto. O registo
   tipado faz o mesmo sem o `window`: o dono regista a sua API aqui ao avaliar, e quem a lê chama-a no acto
   (`services.learn!.course()`). Os tipos vêm por `import type`, que não muda a ordem de avaliação. Este módulo é
   puro (sem efeitos) e pode ser importado por qualquer um. */
import type * as Learn from "../features/learn";
import type * as Team from "../features/team";
import type * as Codev from "../features/codev";
import type * as Workspace from "../features/workspace";
import type * as Tabs from "../features/tabs";
import type * as Checkpoint from "../features/checkpoint";
import type * as Tasks from "../features/tasks";
import type * as Board from "../features/board";
import type * as Diff from "../features/diff";
import type * as Studio from "../features/studio";
import type * as Shell from "../features/shell";
import type * as Menus from "../features/menus";
import type * as Explorer from "../features/explorer";
import type * as Palette from "../features/palette";
import type * as Terminal from "../features/terminal";
import type * as Editor from "../features/editor";
import type * as Theme from "../features/theme";
import type * as Infra from "../features/infra";
import type * as Scm from "../features/scm";
import type * as Diagnostics from "../features/diagnostics";
import type * as Ext from "../features/ext";
import type * as Project from "../features/project/index";
import type * as Protect from "../features/protect/index";
import type * as Testing from "../features/testing/index";
import type * as CodevIndex from "../features/codev/index";
import type { DeployRecord } from "../features/deploy/domain/types";
import type { TaskList } from "../features/project/domain/task-list";
import type { BacklogCreated, BacklogCreateRequest } from "../features/project/domain/backlog";
import type { RunCard } from "../features/panel/domain/run-card";
import type { PairState } from "../pair";

export interface Services {
  /** a sessão PairCode e os comandos do painel dela (pair.ts, só na app desktop), lidos pela página de boas-vindas */
  pair: PairState;
  /** o Learning Track (features/learn.ts), lido pelo pane do tutor, que avalia antes */
  learn: Pick<typeof Learn, "LTS" | "saveLT" | "LT_BADGE" | "course" | "ltUnits" | "ltDone" | "ltSeq" | "ltPts" | "stars" | "ltOnboard" | "ltOpen" | "wantsCompletion" | "completeOpen">;
  /** o harness do projecto (features/team.ts): o Co-Dev (o resíduo e a ponte) e as tarefas lêem-no (U7h) */
  team: Pick<typeof Team, "AGENTS" | "HARN" | "MORD" | "RIGHTS" | "RIGHT_RE" | "isHuman" | "harnessCheck" | "harnessCmd" | "agentSys" | "agentPill" | "openTeam" | "reviewIssue" | "pickAgent">;
  /** a sentinela e as regras de comandos, o routing e as Definições (features/codev.ts): a ponte do Co-Dev e a conta (U7h) */
  codev: Pick<typeof Codev, "STOP" | "SAFE" | "DANGER" | "provFor" | "who" | "openSettings" | "MODES" | "ROUTE" | "provState" | "agCtl" | "openManager"
    | "user" | "card" | "ask" | "handlePrompt" | "liveChat" | "focusAgent" | "updateAgentUI" | "setMode" | "agentAvailable" | "useAccount">;
  /** as línguas da interface (features/i18n.ts), lidas pela secção Language das Definições (U7h) */
  i18n: { LOCALES: string[][]; setLocale: (l: string) => void; markKeys: (n: Node) => void };
  /** os caminhos do workspace (features/workspace.ts): a ponte do Co-Dev, a equipa e o Learning Track (U7h) */
  workspace: Pick<typeof Workspace, "norm" | "LF" | "writeFile" | "refresh" | "extOf" | "short">;
  /** os separadores (features/tabs.ts): a ponte do Co-Dev, a equipa e o Learning Track (U7h) */
  tabs: Pick<typeof Tabs, "miniOff" | "closeTab" | "rerender" | "EACT" | "tabOf" | "openTab" | "openPath" | "show">;
  /** restaurar um checkpoint (features/checkpoint.ts), da ponte do Co-Dev (U7h) */
  checkpoint: Pick<typeof Checkpoint, "restoreCkpt">;
  /** abrir a vista de uma issue do quadro Tasks (features/tasks.ts), do quadro (U7p9) */
  tasks: Pick<typeof Tasks, "openIssue">;
  /** o quadro (features/board.ts, U7p15): as tarefas, a equipa, o Studio e a ponte do Co-Dev avaliam antes dele e
   *  chamam-no no acto. `runIssue`/`delegate`/`runSprint`/`approveIssue` são as versões COMPOSTAS com as políticas
   *  (o que o window publicava) */
  board: Pick<typeof Board, "mkIssue" | "openBoard" | "rejectIssue" | "dropIssue" | "newIssue" | "genBacklog" | "runIssue" | "delegate" | "runSprint" | "approveIssue" | "BL" | "STAGES">;
  /** abrir o separador de diferenças (features/diff.ts): Source Control, Co-Dev e Project (U7p9) */
  diff: Pick<typeof Diff, "openDiff">;
  /** abrir o Studio (features/studio.ts), da ponte do Co-Dev e das tarefas (U7h) */
  studio: Pick<typeof Studio, "openStudio" | "TECH" | "KIND" | "isApp" | "sl">;
  /** o layout (features/shell.ts): o boot, os separadores e a ponte do Co-Dev (U7h); a navegação de painéis, de
   *  quem avalia antes do shell e do despachante partilhado das acções da moldura (U7p17); o `log` do canal Output,
   *  que o `core.ts` dá a toda a gente (U7p20) */
  shell: Pick<typeof Shell, "hydrate" | "setVar" | "badges" | "getVar" | "goPane" | "toggleSide" | "togglePanel" | "setPanelTab" | "log">;
  /** fechar os menus (features/menus.ts): o boot, a paleta e o shell (U7h) */
  menus: Pick<typeof Menus, "closeMenus" | "buildMenubar" | "renderPop">;
  /** a paleta de comandos (features/palette.ts, U7p19): as pontes do debug, do scm, do Co-Dev, do quadro e do Ops, o
   *  scm, a equipa, o quadro, os projectos do workspace e as acções da moldura avaliam antes dela e abrem-na no acto */
  palette: { open: typeof Palette.palette };
  /** a árvore, o Outline, os símbolos e os ícones (features/explorer.ts): quem avalia antes (U7l, U7p12) */
  explorer: Pick<typeof Explorer, "syncTree" | "drawOutline" | "markActive" | "buildExplorer" | "symbols" | "fIcon">;
  /** o comando do terminal com a porta desktop (features/terminal.ts), da ponte do Co-Dev (U7m); o prompt outra vez, da
   *  ponte do scm e do checkpoint (U7p14) */
  terminal: Pick<typeof Terminal, "termExec" | "echo" | "echoCmd" | "newInput" | "termRefreshPrompt" | "runTask">;
  /** o pintor (com os breakpoints e a linha do depurador), o ir para a linha, a posição na barra de estado e a selecção
   *  (features/editor.ts): quem avalia antes dele e as pontes (U7p14) */
  editor: Pick<typeof Editor, "gotoLine" | "stPos" | "selText"> & { paintEd: typeof Editor.paintEdFull };
  /** os temas (features/theme.ts), lidos pelo config ao restaurar (U7m) */
  theme: Pick<typeof Theme, "THEMES">;
  /** o runtime, o desenho do pane e o contexto do projecto (features/infra.ts): o stack, a equipa e a ponte da ext (U7p2) */
  infra: Pick<typeof Infra, "ENVS" | "needRt" | "infraDraw" | "projectContext" | "infraRunChanged">;
  /** o merge publicado (a porta desktop), o discard e as cores das faixas (features/scm.ts): a ponte do scm, que avalia antes (U7p3) */
  /** U7p16a: o `changes` junta-se-lhes — a ponte do Code review avalia ANTES do scm */
  scm: Pick<typeof Scm, "gitMerge" | "discard" | "LANE" | "changes" | "checkout" | "gfFinish" | "finishFlow" | "openGraph">;
  /** os problemas (features/diagnostics.ts, com o painel real por cima no desktop): o editor, o workspace e os geradores (U7p6) */
  diagnostics: Pick<typeof Diagnostics, "diagnostics" | "drawProblems" | "has">;
  /** o atalho «a tecla é da shell» do terminal real (o painel, só no desktop): os atalhos globais (U7p6) */
  panel: {
    termOwnsKey: (e: KeyboardEvent) => boolean;
    /** mostra o canal «Language servers» do Output (o registo dos servidores de linguagem, LSP P6) */
    showLspLog?: () => void;
    /** o Services volta a desenhar-se (o cartão do RUN mudou, R4); só quando está à vista */
    redrawServices?: () => void;
    /** os terminais abertos, o activo primeiro (a menção «@terminal» do Co-Dev lê-os no acto) */
    terminals?: () => Array<{ label: string; text(): string; selection(): string }>;
  };
  /** abrir o Project (features/project/index.ts, que avalia depois das boas-vindas — r23 F6) */
  project: Pick<typeof Project, "openProject"> & {
    /** `/project`: creates the Project from the backlog and the plan Co-Dev proposed (after the human confirms) */
    createFromBacklog(o: BacklogCreateRequest): Promise<BacklogCreated | null>;
    /** hands a Project issue to Co-Dev («Work on it with Co-Dev») */
    workOn(key: string): Promise<void>;
    /** ADR-0014 P4b1: the issues of the folder's Project for the Tasks pane; `null` without a Project or without issues */
    tasks(): TaskList | null;
    /** ADR-0014 P4b2: creates an issue in the folder's Project; its key, or `null` when the store refused it (said in a toast) */
    createIssue(title: string, kind: "story" | "bug"): Promise<string | null>;
    /** opens the Project on an issue */
    openIssue(key: string): Promise<void>;
    /** Multi Co-Dev (phase 4): reads the Project again, when it is open (an integration moved an issue) */
    refresh(): void;
    /** ADR-0014 P2: the app made a commit — link it to its issues by subject and branch (only with a Project); P2b: a
     *  lane commit names its branch (`lane`) */
    linkHead(lane?: string): Promise<void>;
  };
  /** r23 F4a: um commit da UI que o secret scan bloqueou pergunta ao humano (features/protect, que avalia depois);
   *  e o hook de pre-commit (endurecimento r23), pedido pela paleta */
  protect: Pick<typeof Protect.protect, "guard" | "installHook">;
  /** o runner ao vivo do separador «Tests» do painel (features/testing, só no desktop): o «Accept & test» do Code review */
  tests: Pick<typeof Testing, "runLive" | "known">;
  /** propostas de ficheiro inteiro revistas no editor, bloco a bloco (features/codev/index.ts): o painel Explain / Code review */
  proposals: Pick<typeof CodevIndex, "proposeInEditor" | "externalHunks">;
  /** r23 F4c2: o deploy guiado (features/deploy, que avalia depois da infra): o «Promote»/«Redeploy» abrem-no */
  deploy: { open: (env: string) => void; recent: () => DeployRecord[]; subscribe: (f: () => void) => () => void };
  /** o separador Ops e a actividade Platform (features/ops, que avalia depois da infra): o «Ops ›» de um ambiente no
   *  painel Infra (I2) e, na «Entrega e operação» (I3), um runbook, uma pasta de IaC, a fila e um incidente */
  ops: {
    open: () => void;
    runbook: (path: string) => void;
    iac: (dir: string) => void;
    platform: (tab: "home" | "incidents") => void;
    incident: (id: number) => void;
  };
  /** LSP P5: o Shift+Alt+F do editor é do formatador do servidor de linguagem (features/lsp, só desktop com pasta), que
   *  cai no «Format Document» do dxtutor quando não há servidor; os atalhos globais, que avaliam antes, perguntam-lhe */
  lspFormat: { handles: () => boolean };
  /** as extensões (features/ext.ts, U7p7): as funcionalidades do dxtutor ligadas, o «Format Document», os comandos das
   *  extensões e as contribuições da Fase 4 (realce, snippets, comentário) — lidos pelo editor, pelos diagnósticos,
   *  pelos atalhos, pela ponte do LSP e pelo arranque */
  ext: {
    builtinOn: typeof Ext.isBuiltinOn;
    format: () => void;
    cmds: () => void;
    highlight: typeof Ext.vsxHighlight;
    snippet: typeof Ext.vsxSnippet;
    toggleComment: typeof Ext.vsxToggleComment;
  };
  /** Multi Co-Dev (fase 4): o que o painel de revisão precisa do Co-Dev (features/codev/index.ts) — o provedor e o
   *  modelo com que o revisor corre, e fechar a sessão de uma issue integrada (as reservas e a worktree saem pelas
   *  regras da fase 3) */
  /** `ready`: ADR-0010 C2, o Revisor escolhido está pronto ou a pessoa disse quem revê (`false`: nada começa) */
  codevReview: { ready(): Promise<boolean>; reviewer(): { provider: string; model: string; account?: string }; closeSession(session: string): boolean; tellSession(session: string, message: string): Promise<boolean> };
  /** Multi Co-Dev (fase 4): o painel «Rever e integrar» de uma issue (features/integration, que avalia depois da faixa
   *  «Co-Devs» e do Project, que o abrem no acto) */
  integration: {
    open(key: string, project?: string): void;
    /** fase 6: os passos parados da autonomia que esperam por uma pessoa, e tirá-los quando ela os viu */
    stops(): import("../features/integration/application/autonomy-service").AutonomyStop[];
    clearStop(ref: string): void;
    onChange(f: () => void): () => unknown;
  };
  /** a janela da app (features/titlebar, só na app desktop): fecha-a depois de o Auto Save gravar */
  frame: { close(): Promise<void> };
  /** o custo e a qualidade dos agentes (features/costs), das Definições */
  costs: { open(): void };
  /** o workflow que os agentes seguem (features/workflow) */
  workflow: { open(): void };
  /** os agentes externos (features/agents): as CLIs de outros a correr em terminais do dxtutor */
  agents: {
    runs: () => import("../features/agents/domain/agents").AgentRun[];
    open: (id: string) => void;
    start: (agent?: string) => Promise<void>;
    onChange: (f: () => void) => () => boolean;
    /** ADR-0010 C1: desenha a configuração dos agentes ACP em `host` (as Definições) */
    config: (host: HTMLElement) => void;
    /** ADR-0010 C2: o estado de cada agente ACP que esse ecrã já conhece (`null`: ainda não perguntou) */
    states: () => { id: string; label: string; state: import("../features/agents/domain/setup").SetupState }[] | null;
    onConfig: (f: () => void) => unknown;
    /** abre a entrada na conta de um agente (aprovada e auditada), num terminal */
    signIn: (agent: string) => Promise<void>;
    /** ADR-0010 C4: experimenta a ligação (auditada; nenhum pedido vai ao modelo) e diz o que o agente oferece */
    probe: (agent: string) => Promise<import("../features/agents/domain/setup").AgentTest | null>;
    /** as worktrees de agente sem nenhum a correr nelas (a barra lateral «Sessions») */
    leftovers: () => import("../features/agents/domain/agents").AgentWorktree[];
  };
  /** a pré-visualização localhost (features/preview): abre o separador de um endereço desta máquina (o «Preview»
   *  das portas do Services e do cartão Run); sem endereço, um vazio para o escrever */
  preview: {
    open: (url?: string) => boolean;
    close: (id: string) => void;
    /** H7: o que a ferramenta `preview` do Co-Dev vê nesse endereço (abre o separador, espera, fotografa); só no
     *  desktop Linux */
    look?: (url: string) => Promise<{ data?: string; width?: number; height?: number; error?: string }>;
  };
  /** as conversas do Co-Dev abertas, as issues à espera e as worktrees do Co-Dev, para a barra lateral «Sessions»
   *  (features/codev regista; a barra lê no acto) */
  codevWork: {
    slots: () => import("../features/sessions/domain/tree").CodevInput[];
    queued: () => import("../features/sessions/domain/tree").QueuedInput[];
    worktrees: () => import("../features/sessions/domain/tree").CodevWorktreeInput[];
    show: (id: number) => void;
    onChange: (f: () => void) => () => unknown;
  };
  /** o RUN (features/runner, que avalia depois dos atalhos): correr o projecto como ele diz que corre */
  runner: {
    available(): boolean; run(): Promise<void>; select(): Promise<void>; stop(): Promise<boolean>; running(): unknown;
    /** o cartão do Services (R4): a última corrida desta pasta; null = nada correu */
    summary(): RunCard | null;
    /** abre o «Run log», só com um serviço e/ou um nível (null = todos) */
    showLog(o?: { service?: string | null; level?: "error" | "warn" | null }): void;
    /** as linhas de erro e de aviso e o fim do registo, para o Co-Dev (o «✦» do RUN no painel Infra, I4) */
    excerpt(): string;
  };
  /** fase 5b (features/worktrees, que avalia depois do Co-Dev e dos agentes, que o lêem no acto): de onde começa o
   *  ramo novo de uma worktree, a lista do setup para a aprovação e o cartão das worktrees a serem criadas (`fail`
   *  espera pela pessoa: true = tentar outra vez o mesmo comando aprovado) */
  worktrees: {
    chooseFrom(root: string): Promise<{ from: string | null } | null>;
    approvalList(p: import("../features/worktrees/domain/plan-list").PlanSetup): { heading: string; items: string[]; note?: string } | undefined;
    begin(owner: "codev" | "agent", key: string, title: string, project?: string | null): void;
    fail(owner: "codev" | "agent", key: string, error: string, project?: string | null): Promise<boolean>;
    finish(owner: "codev" | "agent", key: string, project?: string | null): void;
    /** fase 6: as criações que falharam e esperam pela pessoa (a caixa «Precisa de ti») */
    failures(): Array<{ id: string; title: string; error: string; attempt: number }>;
    retry(id: string): void;
    cancel(id: string): void;
    onChange(f: () => void): () => unknown;
  };
  /** fase 6 (features/inbox, que avalia depois de todos os que lê): a caixa «Precisa de ti» */
  inbox: { open(): void; count(): number };
  /** fase 11 (features/jump, que avalia depois das sessões e das worktrees): a paleta de salto (Ctrl+Shift+J) */
  jump: { open(): void };
  /** r23 F4c/F5a: the Vault the IDE is signed in to (features/vault, que avalia depois do Ops), null otherwise */
  vault: { signedIn: () => { addr: string; namespace: string | null } | null };
  /** a disposição da janela (features/layout, que avalia depois da moldura): os atalhos globais (F11, Ctrl+K Z)
   *  e os redimensionadores da moldura (que invertem o arrasto com a barra lateral à direita) perguntam-lhe */
  layout: {
    sidebarRight(): boolean;
    toggleFullscreen(): void;
    toggleZen(): void;
    fullscreenAvailable(): boolean;
    /** o diálogo «Personalizar o layout…», do menu da engrenagem */
    customize(): void;
  };
  /** procurar uma versão nova (features/update; só na app desktop), do menu da engrenagem */
  update: { check(): void };
}

export const services: Partial<Services> = {};
