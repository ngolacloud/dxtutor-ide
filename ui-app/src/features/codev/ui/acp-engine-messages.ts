/* Textos do Co-Dev a correr num agente da conta da pessoa (ADR-0010 A2 — texto novo, sem par no motor): en + ptAO.
   O diálogo de arranque e os avisos dos blocos são os do separador de agentes (`features/agents/ui/messages`). */
import type { Messages } from "../../../app/i18n";

export const CODEV_ACP_MESSAGES = {
  en: {
    acpAccount: "This conversation runs on {label} with your own account: the usage counts on your plan, not as a dxtutor cost (dxtutor does not measure it).",
    acpAsks: "{label} asks for permission: {title}",
    acpOnlyAlways: "{label} only offered «always» for {title}: dxtutor answers one request at a time, so it was refused. Allow it in {label} itself if you want it.",
    section: "Your account (experimental)",
    sectionHint: "The agent's own program, with your account — outside dxtutor's policy, sandbox and redaction",
    pickHint: "uses your plan · not a dxtutor cost",
    chip: "{label} · your account",
    speaker: "{label} · your account",
    setTitle: "Agents of your account (experimental)",
    setBody:
      "Lets the composer run a Co-Dev conversation on an installed agent that speaks the Agent Client Protocol (Claude Code, Gemini CLI, Codex…), with your own account. The usage counts on your plan; its program runs outside dxtutor's policy, sandbox and redaction. Each file it writes comes to the editor as blocks, and starting it asks you first, with the exact command.",
    setOn: "Allow the agents of my account",
    setNone: "No installed agent speaks ACP. Install one (the Agents tab says how) and reopen the composer.",
    setFound: "Installed: {list}",
    acpIssue: "{label} works on {key}: each block you accept counts for the issue in Project. {label} cannot move the issue: when it is done, move it to Review in Project.",
    acpUnlinked: "The block was written, but it could not be linked to {key}: {error}",
    acpClaimHeld: "{path} was not changed: {error}",
    roleIssue: "Issues · the ⚡ Agent of Project",
    roleIssueModel: "The model with an API key",
    rolesH: "Who does each role",
    roleCode: "Coder · the conversations",
    roleCodeModel: "The model of the chip (API key)",
    rolePlan: "Planner · /plan and the Plan mode",
    rolePlanSame: "The same as the conversation",
    rolePlanModel: "The model with an API key",
    rolesNote: "Applies to new conversations. The independent reviewer, /backlog, /project, /debug and /pricing stay on the model with an API key.",
  },
  ptAO: {
    acpAccount: "Esta conversa corre no {label} com a tua conta: o uso conta no teu plano, não como custo do dxtutor (o dxtutor não o mede).",
    acpAsks: "O {label} pede permissão: {title}",
    acpOnlyAlways: "O {label} só ofereceu «sempre» para {title}: o dxtutor responde a um pedido de cada vez, por isso foi recusado. Permite-o no próprio {label}, se o quiseres.",
    section: "A tua conta (experimental)",
    sectionHint: "O programa do próprio agente, com a tua conta — fora da política, da sandbox e da redacção do dxtutor",
    pickHint: "usa o teu plano · não é custo do dxtutor",
    chip: "{label} · a tua conta",
    speaker: "{label} · a tua conta",
    setTitle: "Agentes da tua conta (experimental)",
    setBody:
      "Deixa o compositor correr uma conversa do Co-Dev num agente instalado que fala o Agent Client Protocol (Claude Code, Gemini CLI, Codex…), com a tua conta. O uso conta no teu plano; o programa dele corre fora da política, da sandbox e da redacção do dxtutor. Cada ficheiro que escreve chega ao editor como blocos, e lançá-lo pergunta-te antes, com o comando exacto.",
    setOn: "Permitir os agentes da minha conta",
    setNone: "Nenhum agente instalado fala ACP. Instala um (o separador Agents diz como) e volta a abrir o compositor.",
    setFound: "Instalados: {list}",
    acpIssue: "O {label} trabalha na {key}: cada bloco que aceitas conta para a issue no Project. O {label} não move a issue: quando acabar, move-a para Review no Project.",
    acpUnlinked: "O bloco ficou escrito, mas não foi possível ligá-lo à {key}: {error}",
    acpClaimHeld: "O {path} não mudou: {error}",
    roleIssue: "Issues · o ⚡ Agente do Project",
    roleIssueModel: "O modelo com chave de API",
    rolesH: "Quem faz cada papel",
    roleCode: "Coder · as conversas",
    roleCodeModel: "O modelo do chip (chave de API)",
    rolePlan: "Planner · /plano e o modo Plano",
    rolePlanSame: "O mesmo da conversa",
    rolePlanModel: "O modelo com chave de API",
    rolesNote: "Vale para as conversas novas. O revisor independente, o /backlog, o /project, o /debug e o /pricing ficam no modelo com chave de API.",
  },
} satisfies Messages<string>;

export type CodevAcpKey = keyof (typeof CODEV_ACP_MESSAGES)["en"];
