/* Textos do Co-Dev a correr num agente da conta da pessoa (ADR-0010 A2 — texto novo, sem par no motor): en + ptAO.
   O diálogo de arranque e os avisos dos blocos são os do separador de agentes (`features/agents/ui/messages`). */
import type { Messages } from "../../../app/i18n";

export const CODEV_ACP_MESSAGES = {
  en: {
    acpAccount: "This conversation runs on {label} with your own account: the usage counts on your plan, not as a dxtutor cost (dxtutor does not measure it). The commands it runs go in its own shell, outside dxtutor's sandbox and policy: when it asks first, you answer here.",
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
  },
  ptAO: {
    acpAccount: "Esta conversa corre no {label} com a tua conta: o uso conta no teu plano, não como custo do dxtutor (o dxtutor não o mede). Os comandos que ele corre vão na shell dele, fora da sandbox e da política do dxtutor: quando ele pergunta antes, respondes aqui.",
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
  },
} satisfies Messages<string>;

export type CodevAcpKey = keyof (typeof CODEV_ACP_MESSAGES)["en"];
