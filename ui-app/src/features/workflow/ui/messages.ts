/* Textos do separador «Workflow». */
import type { Messages } from "../../../app/i18n";

export const WORKFLOW_MESSAGES = {
  en: {
    tab: "Workflow", title: "Workflow of the agents",
    sub: "The order in which the agents work in this project. Each kind of issue can have its own.",
    on: "Active: the agents follow it", off: "Not active", offChanged: "Not active. It becomes active only when you turn it on here, also after a change made outside dxtutor.",
    none: "This project has no workflow yet. These are examples: activate them, change them, or ask Co-Dev for one made for this project.",
    noFolder: "Open a project folder to see its workflow.", needDesktop: "This reads and writes the project's file: it needs the desktop app.",
    loading: "Reading…", failed: "Not done: {e}",
    ask: "Ask Co-Dev to draw it", askPh: "How do you want to work? For example: bugs start with a failing test; I approve every migration", activate: "Activate", deactivate: "Turn off", save: "Save", saveOn: "Save and activate", revert: "Undo the changes",
    proposed: "Co-Dev proposes this workflow. Nothing is written until you accept it.", replaces: "It takes the place of the changes you have not saved.", accept: "Accept and activate", discard: "Discard",
    usual: "the usual one", makeUsual: "Make it the usual one", forKinds: "For issues of kind", usualTip: "For a request without an issue, and for the kinds no other workflow takes",
    k_story: "Story", k_task: "Task", k_bug: "Bug", k_spike: "Spike",
    s_specify: "Specify", s_sprint: "Sprint", s_code: "Code", s_pair: "Pair", s_verify: "Checks", s_review: "Review", s_integrate: "Integrate", s_person: "Person", s_end: "End",
    drawing: "Drawing of {name}: {steps}", lg_success: "goes on", lg_rejected: "goes back, up to its limit", lg_blocked: "when it is blocked",
    now: "With the issues of now", enters: "{n} would enter: {keys}", entersNone: "No issue to do would enter.", waits: "{n} would wait for the next time.", stops: "It stops for you in: {steps}.",
    step: "Step", what: "Title", note: "What is particular to this project", limit: "Limit", agents: "agents", issues: "issues", returnsN: "times back",
    add: "Add after", remove: "Remove {step}", addTo: "Add a step after {step}",
    honest: "The agents of Co-Dev and of your account get this order at the start of a conversation, and again when it changes. It gives no permission: approvals, checks and the integration gate stay as they are. No agent starts by itself because of the drawing.",
  },
  ptAO: {
    tab: "Workflow", title: "Workflow dos agentes",
    sub: "A ordem em que os agentes trabalham neste projecto. Cada tipo de issue pode ter o seu.",
    on: "Activo: os agentes seguem-no", off: "Não está activo", offChanged: "Não está activo. Só fica activo quando o activas aqui, também depois de uma mudança feita fora do dxtutor.",
    none: "Este projecto ainda não tem workflow. Estes são exemplos: activa-os, muda-os, ou pede ao Co-Dev um feito para este projecto.",
    noFolder: "Abre a pasta de um projecto para ver o workflow dele.", needDesktop: "Isto lê e escreve o ficheiro do projecto: precisa da app desktop.",
    loading: "A ler…", failed: "Não foi feito: {e}",
    ask: "Pedir ao Co-Dev que o desenhe", askPh: "Como queres trabalhar? Por exemplo: um bug começa por um teste que falha; eu aprovo cada migração", activate: "Activar", deactivate: "Desligar", save: "Guardar", saveOn: "Guardar e activar", revert: "Desfazer as mudanças",
    proposed: "O Co-Dev propõe este workflow. Nada é escrito antes de o aceitares.", replaces: "Fica no lugar das mudanças que ainda não guardaste.", accept: "Aceitar e activar", discard: "Descartar",
    usual: "o habitual", makeUsual: "Tornar o habitual", forKinds: "Para issues do tipo", usualTip: "Para um pedido sem issue e para os tipos que nenhum outro workflow leva",
    k_story: "História", k_task: "Tarefa", k_bug: "Bug", k_spike: "Spike",
    s_specify: "Especificar", s_sprint: "Sprint", s_code: "Código", s_pair: "Par", s_verify: "Verificações", s_review: "Revisão", s_integrate: "Integrar", s_person: "Pessoa", s_end: "Fim",
    drawing: "Desenho de {name}: {steps}", lg_success: "segue", lg_rejected: "volta atrás, até ao limite", lg_blocked: "quando fica bloqueado",
    now: "Com as issues de agora", enters: "Entravam {n}: {keys}", entersNone: "Nenhuma issue por fazer entrava.", waits: "{n} ficavam para a vez seguinte.", stops: "Pára à tua espera em: {steps}.",
    step: "Passo", what: "Título", note: "O que é próprio deste projecto", limit: "Limite", agents: "agentes", issues: "issues", returnsN: "voltas atrás",
    add: "Juntar a seguir", remove: "Tirar {step}", addTo: "Juntar um passo a seguir a {step}",
    honest: "Os agentes do Co-Dev e os da tua conta recebem esta ordem no começo de uma conversa, e outra vez quando ela muda. Não dá permissões: as aprovações, as verificações e a porta de integração ficam como estão. Nenhum agente arranca sozinho por causa do desenho.",
  },
} satisfies Messages<string>;
export type WorkflowKey = keyof typeof WORKFLOW_MESSAGES.en;
