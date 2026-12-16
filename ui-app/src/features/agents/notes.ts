/* Notas para a documentação oficial dos agentes externos. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const AGENTS_NOTES: FeatureNotes = {
  id: "agents",
  title: "Agentes externos: outras CLIs de código ao lado do Co-Dev",
  summary:
    "Corre o Claude Code, o Codex CLI, o Gemini CLI, o Aider ou o OpenCode num terminal do dxtutor: na pasta aberta ou numa worktree git só desse agente, num ramo novo. A faixa «Agentes», por cima da conversa do Co-Dev, mostra cada um com o estado e há quanto tempo corre. O agente é o programa do fabricante, com a tua conta: corre fora da política, da sandbox e da redacção do dxtutor, e o diálogo de aprovação di-lo.",
  code: ["src-tauri/src/agents.rs", "src-tauri/src/commands/agents.rs", "src-tauri/src/pty.rs", "src-tauri/src/acp_host.rs", "crates/tutor-agent/src/acp.rs", "ui-app/src/features/agents/"],
  updated: "2026-12-14",
  actions: [
    {
      title: "Lançar um agente",
      where: ["faixa «Agentes» › + Agente", "paleta › Agents: Lançar um Agente…"],
      what: "Escolhes o agente (os instalados dizem onde estão; os outros, como os instalar) e onde trabalha: na pasta aberta, como no teu terminal, ou numa worktree nova, num ramo `agent/<agente>-<n>` só dele, à parte dos teus ficheiros e das worktrees dos Co-Devs. O agente abre num separador do editor, com o terminal dele.",
      howTo: [
        "Abre a pasta do projecto e, na paleta, escolhe «Agents: Lançar um Agente…».",
        "Escolhe o agente (por exemplo, «Claude Code»).",
        "Escolhe «Numa worktree nova» para ele trabalhar num ramo seu, ou «Na pasta aberta».",
        "Numa worktree, escolhe onde começa o ramo novo: o ramo actual, outro ramo local (para empilhar o trabalho por cima dele), um ramo remoto ou uma tag.",
        "Confirma no diálogo: mostra os comandos git da worktree, o que ela recebe do teu setup (ligações e cópias), a pasta e o programa que vai correr.",
        "Fala com o agente no separador que abre, como no terminal.",
      ],
      flow: [
        "`agents_detect` procura as CLIs do catálogo (`agents::CATALOG`, no Rust) no PATH da shell de login; a UI nunca envia uma linha de comando, só o id do agente.",
        "Com worktree: `agents_worktree_plan` escolhe o primeiro `<agente>-<n>` cuja worktree e cujo ramo `agent/<agente>-<n>` não existem (um ramo antigo nunca é reaproveitado) e dá os comandos exactos; `agents_worktree_create` só corre os aprovados. A worktree fica em `app_local_data_dir/agent-worktrees/<repo>/<nome>`, fora da pasta do projecto.",
        "O ponto de partida vem do `git_refs`; o plano resolve-o para o commit exacto (`from`), e o mesmo `from` vai no `agents_worktree_create` — se entretanto o ramo andou, o plano já não é o aprovado e nada corre.",
        "O setup do repositório (Worktrees: Configurar o setup…) entra no plano: cada ligação e cópia é uma linha do comando aprovado, e o que fica de fora aparece com o motivo.",
        "A aprovação usa o diálogo partilhado; cada arranque vai ao registo de auditoria (`agents.start`, origem `ide`, feature `agents`) antes e com o resultado. Sem auditoria não corre.",
        "`agents_spawn` lança o programa num PTY com o ambiente da shell de login; a saída é mascarada à medida que chega (como num terminal interactivo) e o código de saída chega pelo `pty://exit`.",
      ],
      tips: [
        "Vários agentes podem correr ao mesmo tempo, cada um na sua worktree, sem pisar os ficheiros uns dos outros.",
        "Fechar o separador não pára o agente: volta a abri-lo pela faixa ou por «Agents: Mostrar os Agentes a Correr».",
      ],
      limits: [
        "Só na app desktop com uma pasta aberta. A worktree precisa de um repositório git com pelo menos um commit.",
        "O agente usa as credenciais e as regras dele próprio: o dxtutor não decide o que ele pode fazer, não lhe redige os pedidos nem o mete na sandbox.",
        "O estado «calado» é inferido do silêncio no terminal: pode estar à tua espera ou a pensar — as CLIs não dizem qual.",
      ],
      covers: ["agents:start", "agents:open"],
    },
    {
      title: "Parar um agente e limpar a worktree",
      where: ["faixa «Agentes» › ■ (parar), ✕ (tirar da lista), Limpar"],
      what: "■ termina o agente. Um agente que acabou fica na faixa com o código de saída até o tirares (✕). A worktree de um agente que já não corre aparece tracejada com «Limpar»: remove-a se não tiver alterações por commitar (o ramo fica, para o reveres ou fundires).",
      howTo: [
        "Carrega em ■ no cartão do agente para o parar.",
        "Revê o que ele fez no ramo dele (Source Control, ou `git log agent/<nome>`).",
        "Carrega em «Limpar» na worktree e confirma o comando `git worktree remove`.",
      ],
      flow: [
        "Parar mata o processo do PTY (`pty_kill`).",
        "`agents_worktree_remove` sem comando devolve o plano (o comando exacto e os ficheiros por commitar); com o comando aprovado corre-o, nunca com `--force`. Auditado como `agents.worktree.remove` antes e com o resultado.",
      ],
      tips: ["Com alterações por commitar, a worktree fica e o aviso diz quais ficheiros."],
      limits: ["O dxtutor não funde nem publica o ramo do agente: isso é teu."],
      covers: ["agents:stop", "agents:dismiss", "agents:clean"],
    },
    {
      title: "Lançar um agente pelo editor (ACP)",
      where: ["faixa «Agentes» › + Agente › Pelo editor (ACP)", "paleta › Agents: Lançar um Agente… › Pelo editor (ACP)"],
      what: "Os agentes que falam o Agent Client Protocol (o Gemini CLI, o OpenCode, e o Claude Code e o Codex pelos adaptadores `claude-agent-acp` e `codex-acp`) correm sem terminal: conversas com eles num separador e cada ficheiro que escrevem chega ao editor em blocos, como os do Co-Dev — só o que aceitas vai para o disco. A opção só aparece quando o ponto de entrada ACP está instalado.",
      howTo: [
        "Abre a pasta do projecto e, na paleta, escolhe «Agents: Lançar um Agente…».",
        "Escolhe o agente e, em «Onde», escolhe «Pelo editor (ACP)».",
        "Confirma no diálogo: mostra o programa exacto e avisa o que não é revisto.",
        "Escreve o pedido no separador e carrega em Ctrl+Enter.",
        "Quando o agente escrever um ficheiro, o editor abre-o com os blocos: aceita ou recusa cada um, como com o Co-Dev.",
        "Se o agente pedir uma permissão, a paleta mostra as opções dele; fechar sem escolher recusa.",
      ],
      flow: [
        "`agents_detect` diz, por agente, o ponto de entrada ACP (`agents::AcpSpec`, no Rust) e onde está no PATH da shell de login; o diálogo mostra essa linha e o `agents_acp_start` só corre se for a aprovada.",
        "O arranque vai ao registo de auditoria (`agents.acp.start`) antes e com o resultado; sem auditoria não corre.",
        "O cliente (`tutor_agent::acp`) fala JSON-RPC pelo stdin/stdout do agente e anuncia `fs.readTextFile`/`fs.writeTextFile` sem terminal: o agente pede ao dxtutor para ler e escrever. Leituras e escritas fora da pasta aberta são recusadas.",
        "Cada `fs/write_text_file` é comparado com o disco em hunks (o mesmo `HunkTracker` do Co-Dev), anunciado no evento `acp://event`, desenhado pela mesma revisão do editor e decidido bloco a bloco (`agents_acp_review`); só os aceites são escritos. O agente recebe um erro quando nem tudo foi aceite, para ler o ficheiro outra vez.",
        "O porquê de cada escrita é o que o agente disse antes dela; aparece na revisão.",
        "Um agente que escreve os ficheiros ele próprio (o adaptador do Claude Code faz isso) é posto no modo que pergunta antes de cada edição; o pedido de permissão traz o diff, que vira a mesma revisão em blocos. Tudo aceite autoriza a edição; um bloco recusado recusa-a inteira. Quando ela acaba, o dxtutor confere que o ficheiro ficou como aceitaste.",
        "Os outros pedidos de permissão (`session/request_permission`) vão à pessoa (`agents_acp_permission`); o dxtutor nunca responde «sempre» por ela.",
      ],
      tips: ["Parar o agente recusa o que ainda esperava por ti (blocos e permissões) e termina o processo."],
      limits: [
        "O que o agente corre na shell dele (testes, scripts, `sed`) NÃO passa pelo editor: pode mudar ficheiros. O diálogo e o separador dizem-no.",
        "Se as definições do próprio agente o deixarem editar sem perguntar, a edição vai directa ao disco: o separador só o diz depois, com o ficheiro.",
        "Só na pasta aberta (não numa worktree) e só na app desktop.",
      ],
      covers: ["agents:acp-open", "agents:acp-send", "agents:acp-cancel", "agents:acp-stop", "agents:acp-dismiss"],
    },
  ],
};
