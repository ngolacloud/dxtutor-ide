/* Notas para a documentação oficial dos agentes externos. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const AGENTS_NOTES: FeatureNotes = {
  id: "agents",
  title: "Agentes externos: outras CLIs de código ao lado do Co-Dev",
  summary:
    "Corre o Claude Code, o Codex CLI, o Gemini CLI, o Aider ou o OpenCode num terminal do dxtutor: na pasta aberta ou numa worktree git só desse agente, num ramo novo. A faixa «Agentes», por cima da conversa do Co-Dev, mostra cada um com o estado e há quanto tempo corre. O agente é o programa do fabricante, com a tua conta: corre fora da política, da sandbox e da redacção do dxtutor, e o diálogo de aprovação di-lo.",
  code: ["src-tauri/src/agents.rs", "src-tauri/src/commands/agents.rs", "src-tauri/src/pty.rs", "ui-app/src/features/agents/"],
  updated: "2026-12-05",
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
  ],
};
