/* Notas para a documentação oficial do separador «Workflow». Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const WORKFLOW_NOTES: FeatureNotes = {
  id: "workflow",
  title: "Workflow dos agentes: a ordem em que os agentes trabalham no projecto, desenhada a partir de um pedido",
  summary:
    "Um projecto pode ter um workflow, ou vários: um para as funcionalidades, outro para os bugs, outro para a infra-estrutura. Descreves como queres trabalhar, o Co-Dev lê o projecto e propõe o desenho; quando o aceitas, os agentes do Co-Dev e os da tua conta passam a segui-lo.",
  code: ["ui-app/src/features/workflow/", "src-tauri/src/workflows.rs", "crates/tutor-board/src/project/workflow.rs"],
  updated: "2026-12-31",
  actions: [
    {
      title: "Pedir ao Co-Dev que desenhe o workflow",
      where: ["separador Workflow › «Pedir ao Co-Dev que o desenhe»", "chat do Co-Dev › /workflow <como queres trabalhar>"],
      what: "O Co-Dev investiga o projecto (testes, CI, infra-estrutura, regras escritas) e propõe um ou mais workflows. O desenho abre no separador; nada é escrito antes de o aceitares.",
      howTo: [
        "Escreve no chat, por exemplo, `/workflow um bug começa por um teste que falha; eu aprovo cada migração`. Sem pedido, propõe o que serve a este projecto.",
        "Vê o desenho, os tipos de issue de cada workflow e onde pára à tua espera.",
        "Carrega em «Aceitar e activar», ou em «Descartar». Para o mudar, escreve outro pedido na mesma conversa.",
      ],
      flow: [
        "O `/workflow` abre uma conversa com a ferramenta `workflow_propose`. O Rust valida o desenho e devolve os problemas ao agente até estar certo; só então o mostra.",
        "É recusado um desenho em que o código chega à integração sem verificações e sem revisão, com um ciclo sem limite, com um passo sem saída, ou com um tipo de issue em dois workflows.",
        "Aceitar escreve `.dxtutor/workflow.json` e activa-o para ti, nesta máquina.",
      ],
      tips: ["Cada passo custa tempo e tokens: um workflow curto chega para quase tudo. Põe «Pessoa» só onde um erro sai caro."],
      limits: ["O desenho não leva comandos: diz a ordem do trabalho, e o dxtutor não executa nada por causa dele."],
      covers: ["workflow:ask", "workflow:request", "workflow:accept", "workflow:discard"],
    },
    {
      title: "Ver, mudar e activar o workflow",
      where: ["paleta › Co-Dev: Workflow dos agentes"],
      what: "Mostra o desenho de cada workflow, o que entraria com as issues de agora e onde parava. Podes mudar títulos, notas e limites, juntar e tirar passos, dizer para que issues serve, e ligá-lo ou desligá-lo.",
      howTo: [
        "Sem ficheiro, o separador mostra três exemplos (funcionalidade, bug, infra-estrutura): activa-os como estão ou muda-os primeiro.",
        "Em «Para issues do tipo» escolhe quais seguem este workflow; o habitual serve os pedidos sem issue e os tipos que nenhum outro leva.",
        "«Guardar e activar» faz os agentes segui-lo; «Desligar» deixa o ficheiro e pára de o seguir.",
      ],
      flow: [
        "No começo de cada conversa, o agente recebe a ordem dos passos do workflow certo: o do tipo da issue em que trabalha, ou o habitual. Se o workflow mudar a meio, recebe o novo no pedido seguinte; se o desligares, é avisado.",
        "O ficheiro é do projecto e vai para o git, mas só vale para quem o activou: se chegar outro por um `git pull`, fica desligado até o veres e o activares.",
        "Um ficheiro que mudou desde que o abriste não é substituído: a app pede para o leres outra vez.",
      ],
      tips: ["Vê no separador «Agentes: custo e qualidade» se um workflow novo baixou o retrabalho."],
      limits: [
        "O workflow orienta os agentes; não os obriga. O que obriga são as aprovações, as verificações do projecto e a porta de integração, que ficam como estavam.",
        "Nenhum agente arranca sozinho por causa do desenho: correr uma sprint inteira por ele ainda não existe (ADR-0022, W9).",
        "O número de agentes num passo de código é uma indicação ao agente; a app não abre sessões por ele.",
      ],
      covers: ["cmd:Co-Dev: Workflow of the agents", "workflow:choose", "workflow:save", "workflow:activate", "workflow:off", "workflow:revert", "workflow:usual", "workflow:kind", "workflow:title", "workflow:note", "workflow:count", "workflow:returns", "workflow:add", "workflow:remove"],
    },
  ],
};
