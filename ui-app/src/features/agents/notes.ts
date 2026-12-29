/* Notas para a documentação oficial dos agentes externos. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const AGENTS_NOTES: FeatureNotes = {
  id: "agents",
  title: "Agentes externos: outras CLIs de código ao lado do Co-Dev",
  summary:
    "Corre o Claude Code, o Codex CLI, o Gemini CLI, o Aider ou o OpenCode num terminal do dxtutor: na pasta aberta ou numa worktree git só desse agente, num ramo novo. A faixa «Agentes», por cima da conversa do Co-Dev, mostra cada um com o estado e há quanto tempo corre. O agente é o programa do fabricante, com a tua conta: corre fora da política, da sandbox e da redacção do dxtutor, e o diálogo de aprovação di-lo.",
  code: ["src-tauri/src/agents.rs", "src-tauri/src/agents_setup.rs", "src-tauri/src/commands/agents.rs", "src-tauri/src/pty.rs", "src-tauri/src/acp_host.rs", "crates/tutor-agent/src/acp.rs", "ui-app/src/features/agents/"],
  updated: "2026-12-22",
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
      title: "Conversar com um agente no chat do Co-Dev (ACP)",
      where: ["faixa «Agentes» › + Agente › o agente › No chat do Co-Dev", "paleta › Agents: Lançar um Agente… › o agente › No chat do Co-Dev"],
      what: "Os agentes que falam o Agent Client Protocol (o Gemini CLI, o OpenCode, e o Claude Code e o Codex pelos adaptadores `claude-agent-acp` e `codex-acp`) usam a conversa do Co-Dev: não se abre outro chat nem outro separador. O painel do Co-Dev passa a correr no agente que escolheste, e cada ficheiro que ele escreve chega ao editor em blocos — só o que aceitas vai para o disco.",
      howTo: [
        "Abre a pasta do projecto e carrega em «+ Agente».",
        "Escolhe o agente e depois «No chat do Co-Dev». O chip do modelo passa a dizer «<agente> · a tua conta» e o cursor fica na caixa de escrita.",
        "Escreve o pedido e envia-o. Na primeira mensagem, confirma no diálogo o programa exacto que vai correr.",
        "Quando o agente escrever um ficheiro, o editor abre-o com os blocos: aceita ou recusa cada um.",
        "Se o agente pedir uma permissão, responde com «Permitir» ou «Recusar» na conversa.",
      ],
      flow: [
        "A escolha chama `services.codev.useAccount`: liga o interruptor «Permitir os agentes da minha conta» (`dx2.codevAcp`), põe o agente como motor (`dx2.codevEngine`) e começa uma conversa nova se a que está aberta corre noutro motor. Nada corre ainda.",
        "`agents_detect` diz, por agente, o ponto de entrada ACP (`agents::AcpSpec`, no Rust) e onde está no PATH da shell de login; o diálogo mostra essa linha e o `agents_acp_start` só corre se for a aprovada.",
        "O arranque vai ao registo de auditoria (`agents.acp.start`) antes e com o resultado; sem auditoria não corre.",
        "O cliente (`tutor_agent::acp`) fala JSON-RPC pelo stdin/stdout do agente e anuncia `fs.readTextFile`/`fs.writeTextFile` sem terminal: o agente pede ao dxtutor para ler e escrever. Leituras e escritas fora da pasta da conversa são recusadas.",
        "Cada `fs/write_text_file` é comparado com o disco em hunks (o mesmo `HunkTracker` do Co-Dev), anunciado no evento `acp://event`, desenhado pela mesma revisão do editor e decidido bloco a bloco (`agents_acp_review`); só os aceites são escritos. O agente recebe um erro quando nem tudo foi aceite, para ler o ficheiro outra vez.",
        "O porquê de cada escrita é o que o agente disse antes dela; aparece na revisão.",
        "Um agente que escreve os ficheiros ele próprio (o adaptador do Claude Code faz isso) é posto no modo que pergunta antes de cada edição; o pedido de permissão traz o diff, que vira a mesma revisão em blocos. Tudo aceite autoriza a edição; um bloco recusado recusa-a inteira. Quando ela acaba, o dxtutor confere que o ficheiro ficou como aceitaste.",
        "Os outros pedidos de permissão (`session/request_permission`) vão à pessoa (`agents_acp_permission`); o dxtutor nunca responde «sempre» por ela.",
      ],
      tips: [
        "Parar a conversa recusa o que ainda esperava por ti (blocos e permissões).",
        "Se o adaptador do agente ainda não estiver instalado, a linha «No chat do Co-Dev» di-lo, e ao enviares o primeiro pedido o dxtutor propõe instalá-lo.",
        "Para voltar ao teu modelo, escolhe-o no chip do modelo.",
      ],
      limits: [
        "O que o agente corre na shell dele (testes, scripts, `sed`) NÃO passa pelo editor: pode mudar ficheiros. O primeiro aviso da conversa di-lo.",
        "Se as definições do próprio agente o deixarem editar sem perguntar, a edição vai directa ao disco: a conversa só o diz depois, com o ficheiro.",
        "Enquanto o Co-Dev trabalha não se troca de agente: pára-o ou espera pelo fim.",
        "Só na app desktop. O Aider não fala ACP: corre só em terminal.",
      ],
      covers: ["agents:start"],
    },
    {
      title: "Entrar na tua conta de um agente ACP",
      where: ["conversa do Co-Dev, quando o agente pede a entrada", "Definições › Agentes › Entrar…"],
      what: "Quando o agente diz que precisas de entrar na tua conta, ao abrir ou a meio da conversa, o Co-Dev mostra as palavras dele e abre o próprio programa do fabricante num terminal do dxtutor. Entras lá, no fluxo dele, e envias a mensagem outra vez. O dxtutor nunca entra por ti nem lê os tokens da tua conta.",
      howTo: [
        "Envia o pedido. Se o agente pedir a entrada, confirma no diálogo o comando do programa dele.",
        "No terminal que abre, entra na tua conta (no Claude Code, escreve /login; no Gemini CLI, escolhe «Login with Google»; no Codex, segue a ligação do codex login).",
        "Volta à conversa e envia a mensagem outra vez.",
      ],
      flow: [
        "O cliente ACP (`tutor_agent::acp`) lê os `authMethods` do `initialize`. Um erro `auth_required` (código −32000), ou um erro com as palavras de um programa que pede a entrada («Authentication required», «Please run /login», «Invalid API key», «401 Unauthorized»), volta como `ACP_AUTH_REQUIRED:`. O `acp_host` junta-lhe o agente, as palavras dele e as formas de entrar.",
        "Ao começar, a lista «quem faz este papel» deixa-te entrar, usar outro agente ou o modelo com chave (`application/role-choice.ts`). A meio da conversa, o `acp-engine` mostra o pedido e abre a entrada; a conversa fica.",
        "O dxtutor nunca chama o `authenticate` do agente: a entrada é sempre no programa do fabricante.",
        "A entrada corre a linha do catálogo (`agents::login_command`: `claude`, `gemini`, `codex login`, `opencode auth login`) num terminal, pelo `agents_spawn` com `login`. O backend só a corre se for a linha aprovada. Vai à auditoria (`agents.login`) antes e com o resultado; sem auditoria não corre.",
      ],
      tips: ["O que o agente fizer depois conta no teu próprio plano, não no do dxtutor."],
      limits: [
        "O dxtutor não sabe se a entrada correu bem: quem o diz é o agente, na mensagem seguinte.",
        "O Aider não fala ACP, por isso não tem esta entrada.",
      ],
      covers: ["codev:acp-auth-again"],
    },
    {
      title: "Configurar os agentes (instalar, entrar, testar, modelo)",
      where: ["Definições › Agentes"],
      what: "Mostra cada agente que o dxtutor sabe usar pelo Agent Client Protocol (Claude Code, Codex, Antigravity, Gemini CLI, OpenCode, Copilot, Qwen Code, Mistral Vibe e goose) e em que estado está: não instalado, sem o adaptador, instalado, precisa de entrar, pronto ou não respondeu. Daqui instalas, entras na conta, testas a ligação e escolhes o modelo.",
      howTo: [
        "Abre a pasta do projecto e depois as Definições, na categoria Agentes.",
        "Num agente por instalar, lê o comando do fabricante e carrega em «Instalar o …». Confirma no diálogo; a instalação corre num terminal à vista.",
        "Se o estado for «precisa de entrar», carrega em «Entrar…» e entra no programa do fabricante, no terminal.",
        "Carrega em «Testar a ligação». Se correr bem, o estado passa a «pronto» e aparecem os modelos que o agente oferece.",
        "Escolhe o modelo. Vale para as sessões novas.",
        "Para um agente que não está na lista, escreve em «Outro agente» um nome e o programa com os argumentos, carrega em «Acrescentar…» e confirma a linha no diálogo.",
      ],
      flow: [
        "`agents_detect` dá o catálogo com o comando de instalação, a página oficial e o que falta para o correr; `agents_check` pergunta a versão e, quando o fabricante tem um comando para isso, se entraste. Só o código de saída é lido.",
        "`agents_acp_test` corre a linha à vista, faz o `initialize`, o `auth/status` se o agente o tiver, e abre uma sessão vazia numa pasta temporária. Nenhum pedido vai ao modelo. Auditado como `agents.acp.test`.",
        "`agents_install` só corre a linha aprovada, e só se for a do catálogo, na tua pasta pessoal. Auditado como `agents.install`, antes e com o resultado.",
        "`agents_options_save` guarda as escolhas num ficheiro teu, fora do projecto. Cada sessão nova põe-nas; a que o agente já não aceitar é dita na conversa e ele corre com a dele.",
        "`agents_own_save` diz primeiro a linha exacta, com o caminho do programa, e só guarda o agente se for essa a que aprovaste. Fica no mesmo ficheiro teu; `agents_own_remove` esquece-o. Auditados como `agents.own.add` e `agents.own.remove`.",
      ],
      tips: [
        "Com uma conta Google pessoal (gratuita, AI Pro ou AI Ultra), usa o Antigravity CLI. O Gemini CLI serve para licenças do Gemini Code Assist Standard ou Enterprise e para chaves de API pagas.",
        "O Claude Code e o Codex precisam de duas instalações: o programa e o adaptador do protocolo.",
      ],
      limits: [
        "Sem uma pasta aberta só se vê o estado: instalar, entrar e testar ficam no registo de auditoria do projecto.",
        "«Instalado» quer dizer que o programa não diz se entraste na conta. O teste pode abrir a sessão e o agente só pedir a entrada no primeiro pedido.",
        "Num agente teu, nenhum argumento pode ter espaços nem parecer uma chave, e o dxtutor não o instala nem lhe pergunta a versão.",
        "O modo do agente não se escolhe: ele pergunta sempre antes de editar, para as alterações chegarem ao editor em blocos.",
      ],
      covers: ["agents:cfg-refresh", "agents:cfg-test", "agents:cfg-login", "agents:cfg-install", "agents:cfg-option", "agents:cfg-own-add", "agents:cfg-own-remove"],
    },
  ],
};
