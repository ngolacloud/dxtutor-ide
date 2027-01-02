/* Notas para a documentação oficial do Co-Dev. Por agora a escrita no editor (as hunks); o resto do
   Co-Dev entra aqui quando for documentado. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const CODEV_NOTES: FeatureNotes = {
  id: "codev",
  title: "Co-Dev: o assistente escreve no editor e mostra quem está a trabalhar",
  summary:
    "Quando o Co-Dev cria ou edita código, escreve-o no próprio editor: abre o ficheiro, escreve só as linhas que mudam, no sítio delas (as antigas riscadas, as novas a aparecer), e no fim aceitas ou rejeitas cada bloco com as diferenças à vista. Nada fica no ficheiro sem o teu «Aceitar».",
  code: ["ui-app/src/features/codev/application/codev-sessions.ts", "ui-app/src/features/codev/ui/session-view.ts", "ui-app/src/features/codev/ui/codevs-view.ts", "ui-app/src/features/codev/domain/scope-overlap.ts", "ui-app/src/features/codev/domain/agent-map.ts", "ui-app/src/features/codev/application/agent-map.ts", "ui-app/src/features/codev/ui/agent-map-view.ts", "ui-app/src/features/codev/application/hunk-review.ts", "ui-app/src/features/codev/application/local-proposals.ts", "ui-app/src/features/codev/domain/proposal.ts", "crates/tutor-agent/src/hunks.rs", "ui-app/src/features/codev/domain/backlog.ts", "ui-app/src/features/codev/ui/backlog-view.ts", "src-tauri/src/backlog.rs", "crates/tutor-board/src/project/backlog.rs", "ui-app/src/platform/desktop/gateway.ts", "crates/tutor-llm/src/gateway.rs", "crates/tutor-board/src/project/spec.rs", "crates/tutor-board/src/project/reverse.rs", "src-tauri/src/ide_tool.rs", "src-tauri/src/debug_tool.rs", "crates/tutor-eval/src/dapprobe.rs", "ui-app/src/features/codev/domain/debug.ts", "src-tauri/src/pricing_tool.rs", "crates/tutor-board/src/project/pricing.rs", "ui-app/src/features/codev/domain/pricing-command.ts", "ui-app/src/features/codev/domain/turn-diff.ts", "ui-app/src/features/codev/ui/turn-diff-panel.ts", "crates/tutor-agent/src/checkpoint.rs", "ui-app/src/features/comments/domain/diff-comment.ts", "ui-app/src/features/comments/application/diff-comments.ts", "ui-app/src/features/comments/ui/diff-hooks.ts", "ui-app/src/features/comments/ui/diff-view.ts", "ui-app/src/app/drag.ts", "ui-app/src/features/codev/ui/composer.ts", "ui-app/src/features/codev/domain/engine-reason.ts", "ui-app/src/features/codev/domain/auto-project.ts", "ui-app/src/features/codev/application/auto-project.ts", "src-tauri/src/codev_project.rs"],
  updated: "2026-12-31",
  actions: [
    {
      title: "Especificar antes do código (/spec)",
      where: ["chat do Co-Dev › «/spec …» (ou o menu «/» › Especificar antes do código)"],
      what:
        "O «/spec» pede ao Co-Dev a especificação do projecto antes de qualquer código: primeiro pergunta-te o que só tu sabes (mercado, moeda, público, venda única ou assinatura, onde corre, dados pessoais e a lei que se aplica, metas de qualidade) e depois escreve os requisitos funcionais (RF), as regras de negócio (RN), os requisitos de qualidade (RNF, pela ISO/IEC 25010, com métrica e verificação), as restrições (RT) e as decisões (ADR). Tudo fica em ficheiros do projecto, revistos como código: docs/spec e docs/adr.",
      howTo: [
        "Abre a pasta do projecto e escreve no chat «/spec» seguido do que o produto é, p.ex. «/spec uma loja online para lojas pequenas».",
        "Responde às perguntas que o Co-Dev fizer, numa só mensagem. O que ficar sem resposta fica com «?» e aparece como lacuna.",
        "Revê os ficheiros que ele escreve no editor (docs/spec/README.md, requirements.md, business-rules.md, quality.md, constraints.md e os ADR em docs/adr).",
        "No fim, «/backlog» transforma os requisitos em issues, cada uma a dizer o RF que implementa.",
      ],
      flow: [
        "O pedido é a skill embutida `spec` (um `.dxtutor/commands/spec.md` substitui-a). As perguntas vão numa só chamada `ask_human`; o Co-Dev pára até responderes.",
        "As regras da especificação vivem no Rust (`tutor_board::project::spec`): ids únicos e no ficheiro certo, referências que existem, critérios em Dado/Quando/Então, prioridade MoSCoW, característica ISO/IEC 25010 com métrica e verificação, ADR com estado e as três secções. O que falta e só tu sabes é uma «lacuna» (gap), nunca um palpite.",
        "Desde o conjunto de ferramentas 20, a ferramenta `ide` lê a especificação: `spec.check` (erros e lacunas), `spec.show` e `spec.trace` — de um ficheiro, os requisitos que ele implementa, as regras que seguem, os OUTROS requisitos que seguem as mesmas regras (onde uma mudança pode partir algo), os ADR e as issues do Project que os nomeiam.",
      ],
      tips: [
        "Dois requisitos que seguem a mesma regra devem nomeá-la os dois: é assim que mexer no registo de produtos mostra que as vendas podem partir.",
        "Um ADR nasce «Proposto»; só uma pessoa o aceita.",
      ],
      limits: [
        "Só na app desktop, com uma pasta aberta e um provedor com agente. Uma conversa anterior ao conjunto 20 não tem as acções `spec.*`: começa uma nova.",
      ],
      covers: ["codev:slash-spec", "ide:spec.check", "ide:spec.show", "ide:spec.trace"],
    },
    {
      title: "Especificar o código que já existe (/reverse)",
      where: ["chat do Co-Dev › «/reverse …» (ou o menu «/» › Especificar o código que já existe)"],
      what:
        "O «/reverse» escreve a especificação de um projecto que já tem código, a partir do próprio código: o produto e o contexto, um documento por módulo, as regras de negócio e os requisitos (cada um com os ficheiros onde vive), a arquitectura em diagramas Mermaid (contexto e contentores) e os requisitos de qualidade, restrições e decisões que o código mostra. Só escreve documentos (docs/spec, docs/spec/modules, docs/adr); nunca mexe no código.",
      howTo: [
        "Abre a pasta do projecto e escreve no chat «/reverse», opcionalmente com o que o produto é, p.ex. «/reverse a aplicação de facturação».",
        "Na primeira vez o Co-Dev mostra o plano — os módulos, as fases e o custo estimado do que falta, por modelo — e pergunta se continua, que módulos deixar de fora e o que só tu sabes (mercado, moeda, público, dados pessoais e a lei).",
        "Cada «/reverse» faz UMA fase e pára: revê no editor o que ele escreveu e escreve «/reverse» outra vez para a fase seguinte (contexto → módulos → regras e requisitos → arquitectura → qualidade e decisões → revisão).",
        "O que ele só deduziu fica «Confiança: inferida» e aparece como lacuna até tu o confirmares (mudar para «confirmada»).",
      ],
      flow: [
        "O pedido é a skill embutida `reverse` (um `.dxtutor/commands/reverse.md` substitui-a). Ao expandi-lo, o anfitrião junta o plano calculado da pasta (`tutor_board::project::reverse::plan`, puro): os módulos (pastas, divididas até cada uma se poder ler de uma vez), as fases, as já feitas e a estimativa de tokens e dólares.",
        "As fases feitas deduzem-se dos documentos que já existem: parar a meio e voltar a escrever «/reverse» continua onde ficou, sem estado guardado à parte.",
        "A fase de revisão corre o `spec.check` da especificação (conjunto 20); cada item inferido é uma lacuna (`INFERRED`). O diagrama de `docs/spec/architecture.md` abre-se no Studio de arquitectura (importa o Mermaid de um .md).",
      ],
      tips: [
        "Num projecto grande, a fase dos módulos pode precisar de vários «/reverse»: o plano diz quantos faltam.",
        "Os ADR nascem «Proposto»; só uma pessoa os aceita.",
      ],
      limits: [
        "Só na app desktop, com uma pasta aberta e um provedor com agente. A estimativa é um intervalo, não uma promessa.",
      ],
      covers: ["codev:slash-reverse"],
    },
    {
      title: "Ver o que um turno do Co-Dev mudou («N ficheiros alterados · Ver diferenças»)",
      where: ["chat do Co-Dev › no fim da resposta de um turno que mudou ficheiros", "à direita do editor › o painel «Turno do Co-Dev»"],
      what:
        "Quando um turno do Co-Dev muda ficheiros, a resposta acaba com uma linha que diz quantos ficheiros mudaram e quantas linhas entraram e saíram. «Ver diferenças» abre, à direita do editor, a lista desses ficheiros e as diferenças do escolhido, com o número da linha de antes e de depois; «Lado a lado» abre o ficheiro inteiro, antes e depois, numa tab do editor.",
      howTo: [
        "Pede ao Co-Dev uma alteração e aceita os blocos no editor.",
        "No fim do turno, carrega em «Ver diferenças» na linha do resumo.",
        "Escolhe um ficheiro na lista para ver as linhas que mudaram; «Lado a lado» para o ver inteiro; × fecha o painel e o editor volta à largura toda.",
      ],
      flow: [
        "Antes da primeira alteração de cada turno o IDE tira um checkpoint dos ficheiros (`refs/dxtutor/cp/…`); no fim do turno (depois da validação do modo Automático, que pode ter desfeito alguma) escreve a árvore de trabalho como um objecto git e compara-os: o evento `turn_diff` leva os ficheiros (criado, alterado, apagado) e as linhas de cada um.",
        "O diff de um ficheiro pede-se só quando o escolhes (`codev_agent_turn_file`): o patch e as duas versões, sempre entre o checkpoint e a árvore desse turno — um turno seguinte que mude os mesmos ficheiros não mexe nas diferenças deste.",
        "Um turno parado continua a dar a barra «Manter / Descartar» em vez do resumo.",
        "Num agente da tua conta (ADR-0010 A2e) é o `acp_host` que escreve a árvore de trabalho quando o pedido sai e quando ele acaba (`acp_turn.rs`), sem referência no git; o Co-Dev pede o resultado quando o `agents_acp_prompt` responde (`agents_acp_turn_diff`) e cada ficheiro quando o escolhes (`agents_acp_turn_file`).",
      ],
      tips: [
        "Num turno com muitos ficheiros a lista mostra até 300 e diz quantos ficaram de fora.",
        "O índice do git e os teus ramos não mudam: o checkpoint e a árvore do turno ficam em referências escondidas.",
      ],
      limits: [
        "Só na app desktop e numa pasta com git (sem git não há checkpoints). Ficheiros binários aparecem na lista sem linhas; um ficheiro com mais de 512 KB não abre lado a lado.",
        "As diferenças são as da pasta entre o início e o fim do turno: uma mudança tua num ficheiro, feita enquanto o turno corria, também aparece.",
        "Num agente da tua conta o resumo aparece também num turno parado ou falhado, mas não há «Manter / Descartar» nem volta atrás: para desfazer, usa o Source Control. Um ficheiro que o git ignora não aparece, e as diferenças de uma conversa já fechada deixam de abrir.",
      ],
      covers: ["codev:turn-diff", "codev_agent_turn_file", "agents_acp_turn_diff", "agents_acp_turn_file"],
    },
    {
      title: "Encontrar a causa de um bug no depurador real (/debug)",
      where: ["chat do Co-Dev › «/debug …» (ou o menu «/» › Depurar um bug)", "Run and Debug, com o programa parado › «Co-Dev, investiga daqui» (também no cartão de um panic)"],
      what:
        "O «/debug» pede ao Co-Dev a causa de um bug com provas, não com palpites: primeiro reproduz o erro (um teste que falha), depois escreve duas ou três hipóteses e prova-as no depurador real — corre o programa ou um teste Rust, pára nos breakpoints que escolhe e lê a pilha, as variáveis e expressões —, diz a causa com a prova, corrige no editor só as linhas que mudam, com um teste que falhava e agora passa, e corre os testes todos.",
      howTo: [
        "Abre a pasta do projecto e escreve no chat «/debug» seguido do sintoma, p.ex. «/debug o total do carrinho sai errado com 3 itens».",
        "Já estás a depurar com o F5? Numa paragem ou num panic, carrega em «Co-Dev, investiga daqui»: ele pega na sessão que tens aberta, sem lançar outra, numa conversa nova (a que tinhas à vista fica como estava).",
        "Segue o trabalho no painel Run and Debug e no editor: o Co-Dev conduz a sessão do F5 que tu vês, e podes tomar conta a qualquer momento.",
        "Aprova cada arranque: o programa corre fora da sandbox, com o teu ambiente, por isso pergunta sempre, em todos os modos. No modo Manual aprovas também cada passo.",
        "Revê a correcção no editor e aceita ou rejeita cada bloco.",
        "Aprova o novo arranque: o Co-Dev volta a lançar o mesmo teste com o código corrigido e confirma que o valor errado ficou certo.",
        "No fim, «Ver diferenças» mostra o que mudou e, em «N passos de depuração», o que o Co-Dev fez no depurador.",
      ],
      flow: [
        "O pedido é a skill embutida `debug` (um `.dxtutor/commands/debug.md` substitui-a); abre sempre uma conversa nova, de depuração, que leva a ferramenta `debugger` (na app desktop) ou, sem janela e nas conversas antigas, a `debug` — as outras conversas não as têm.",
        "O `debugger` corre cada acção pelas funções dos botões do Run and Debug (ADR-0020). Um `start` do mesmo teste ou alvo, com a sessão do próprio Co-Dev aberta, fecha-a, reconstrói e relança; os breakpoints que ele pôs seguem a linha deles se a correcção a deslocou, e cada `eval` repetido na mesma função volta com o valor da corrida anterior. A tua sessão só é fechada por ele se lha entregares com «investiga daqui», e só para relançar o mesmo teste ou programa depois da correcção (tu aprovas o arranque); os teus breakpoints não se mexem.",
        "Com a `debug`, cada chamada é uma corrida (`tutor_eval::dapprobe`): o lldb-dap arranca DENTRO da sandbox da sessão (o disco só de leitura menos o projecto, sem rede, as credenciais escondidas), põe os breakpoints (com condição ou contagem; `rust_panic` pára onde começa um panic), corre e, em cada paragem até `max_stops`, guarda a pilha, as variáveis (um nível) e as expressões; no fim termina o programa. Passado o tempo (60 s por omissão), ou se cancelares, termina-o também.",
        "Um teste Rust escolhe-se pelo nome: a ferramenta constrói os binários de teste (`cargo test --no-run`, também na sandbox) e corre só esse teste. Numa paragem fora do projecto (um panic na biblioteca), as variáveis lêem-se no primeiro frame do projecto.",
      ],
      tips: [
        "Quanto mais preciso o sintoma (o que fizeste, o que esperavas, o que saiu), mais depressa o Co-Dev o reproduz.",
        "As expressões usam a sintaxe do lldb, à C: uma fatia ou um Vec do Rust lê-se com `v.data_ptr[0]` e `v.length`.",
      ],
      limits: [
        "Só na app desktop, com uma pasta aberta, um provedor com agente e o lldb-dap instalado (o Co-Dev diz se falta e usa prints num teste). Uma conversa anterior ao conjunto 22 não tem a ferramenta: o «/debug» abre sempre uma nova.",
        "«Investiga daqui» num processo a que te anexaste, ou numa gravação do rr, serve para investigar: o Co-Dev não os relança, e prova a correcção com um teste.",
        "Sem bubblewrap (macOS, Windows) a corrida não tem sandbox, e o resultado di-lo.",
      ],
      covers: ["codev:slash-debug", "tool:debug", "tool:debugger", "dbg-investigate"],
    },
    {
      title: "Estimar o custo e o preço do software (/pricing)",
      where: ["chat do Co-Dev › «/pricing …» (ou o menu «/» › Estimar o custo e o preço do software)"],
      what:
        "O «/pricing» pede ao Co-Dev quanto custa fazer este software e quanto cobrar por ele, sem números inventados: mede a pasta (os requisitos da especificação, os pontos e a velocidade do Project, as linhas de código), faz-te as perguntas que faltam de uma vez (quem paga, o mercado e a moeda, como se vende, as taxas da equipa, a margem, o imposto, os custos mensais), pesquisa na web só o que não deste — marcado como pesquisa, com a página e a data —, e escreve a estimativa em docs/pricing/estimate.md: o âmbito, a tabela de pressupostos com a fonte de cada número, o esforço, a duração, o custo, o preço com e sem imposto, uma assinatura se for o caso, os riscos e uma proposta de preço.",
      howTo: [
        "Abre a pasta do projecto e escreve no chat «/pricing» seguido do contexto, p.ex. «/pricing loja online para clientes em Luanda, venda única».",
        "Responde às perguntas do Co-Dev (as que não souberes, ele diz o que vai supor).",
        "Revê o docs/pricing/estimate.md no editor e aceita-o; os pressupostos marcados «suposição» são os que tens de confirmar.",
      ],
      flow: [
        "O pedido é a skill embutida `pricing` (um `.dxtutor/commands/pricing.md` substitui-a); abre sempre uma conversa nova, de preço, que leva a ferramenta `pricing` (conjunto 23) — as outras conversas não a têm.",
        "A ferramenta só lê: `facts` mede a especificação, o Project (nunca o cria) e o código; `estimate` faz a conta (horas por ponto em três valores pelo PERT, ou a partir da velocidade da equipa; taxa média pelas partes de cada papel; contingência; margem sobre o preço: preço = custo ÷ (1 − margem); imposto; custos extra e mensais; assinatura por cliente e por mês) e devolve baixo / esperado / alto com as fórmulas; `check` confirma que cada linha da tabela de pressupostos diz a fonte: medido, pessoa, pesquisa <URL> <AAAA-MM-DD> ou suposição.",
        "As regras vivem no Rust (`tutor_board::project::pricing`): o modelo nunca faz a conta, copia-a; uma pesquisa sem página ou sem data, ou com mais de um ano, é apontada.",
      ],
      tips: [
        "Com sprints fechados, a estimativa usa a velocidade da tua equipa — é mais fiel do que horas por ponto adivinhadas.",
        "Pede outra versão no mesmo chat («e com 3 pessoas?», «e em assinatura a 12 meses?»): a conta é refeita pelo IDE.",
      ],
      limits: [
        "Só na app desktop, com uma pasta aberta e um provedor com agente. Sem Project, o tamanho vem da especificação ou de ti.",
        "A pesquisa na web pergunta-te antes de ler um domínio que o projecto não confia. O resultado é uma estimativa: as suposições contam.",
      ],
      covers: ["codev:slash-pricing", "tool:pricing"],
    },
    {
      title: "Gerar o backlog e criar o Project (/backlog e /project)",
      where: ["chat do Co-Dev › «/backlog …» e «/project …» (ou o menu «/» › Gerar o backlog do projecto)", "Studio › «Generate backlog & delegate →»"],
      what:
        "O «/backlog» pede ao Co-Dev o backlog da pasta aberta: ele lê o código, o README e o desenho do Studio, e propõe épicos e issues, cada uma com a história, critérios em Dado/Quando/Então, os ficheiros onde mexe (ou que cria) e as dependências. O backlog fica em .dxtutor/backlog.json e aparece no chat. O «/project» transforma-o no Project da pasta: método, duração das iterações e sprints (as dependências primeiro); só é criado quando carregas em «Criar o Project» e confirmas.",
      howTo: [
        "Abre a pasta do projecto (pode estar vazia) e escreve no chat «/backlog» seguido do contexto, p.ex. «/backlog uma loja com encomendas e pagamentos». No Studio, «Generate backlog & delegate →» faz o mesmo com os componentes do desenho.",
        "Revê o backlog no cartão (ou em .dxtutor/backlog.json, que podes editar).",
        "Escreve «/project» com o método e a capacidade, p.ex. «/project scrum, sprints de 2 semanas, 20 pontos», e revê o plano.",
        "Carrega em «Criar o Project» (ou «Criar e aprovar Ready») e confirma no diálogo. As issues prontas ficam com «Trabalhar … com o Co-Dev», que implementa cada uma nos ficheiros do seu âmbito.",
        "Num projecto que já tem código, o Co-Dev separa o que já está construído (com a evidência: os ficheiros e os testes) do que falta. Deixa marcada a caixa «Criar as N já construídas directamente em Done» para as levar para Done; desmarcada, ficam em To do com a evidência na descrição.",
      ],
      flow: [
        "O «/backlog» abre uma sessão de backlog do agente v2 (conjunto de ferramentas 11): só estas sessões têm `backlog_propose` e `project_propose`; o pedido é a skill embutida `backlog` (um `.dxtutor/commands/backlog.md` substitui-a).",
        "`backlog_propose` valida o backlog com as regras do Project (no Rust): o que falta volta ao modelo, que corrige; o bom grava-se em `.dxtutor/backlog.json` e chega ao chat pelo evento `backlog://proposal`.",
        "`project_propose` só lê o ficheiro e valida o plano; criar é o comando `project_create_from_backlog`, que confere que o ficheiro não mudou, regista no registo de auditoria e cria tudo numa só transacção.",
        "Desde o conjunto 18, uma issue do rascunho pode trazer `done` (ficheiros, testes, nota): o `backlog_propose` confere na pasta que os ficheiros existem e que os testes são ficheiros de teste; ao criar com `done`, o store volta a conferir, marca os critérios e a DoD e move a issue para Done como «importada» (não conta no tempo de ciclo).",
      ],
      tips: [
        "Uma issue cujo título o Project já tem não é criada outra vez: podes correr o «/project» de novo depois de acrescentar issues ao backlog.",
        "Um ficheiro do âmbito que ainda não existe vai no pedido da issue como «ainda não existe: cria-o».",
      ],
      limits: [
        "Só na app desktop, com uma pasta aberta e um provedor com agente.",
        "«Criar e aprovar Ready» é do Product Owner ou do Tech Lead (quando a equipa está definida) e só aprova as issues a que não falta mais nada; as que esperam por uma dependência ficam por aprovar.",
        "Levar as já construídas para Done também é do Product Owner ou do Tech Lead (quando a equipa está definida). Uma issue já construída nunca vai para uma sprint e só depende de outras já construídas.",
      ],
      covers: ["codev-backlog:open", "codev-backlog:next", "codev-backlog:create", "codev-backlog:create-ready", "codev-backlog:project", "codev-backlog:work"],
    },
    {
      title: "Rever as mudanças no editor, bloco a bloco",
      where: ["editor › barra de cada bloco (✓ Aceitar / ✗ Rejeitar / Explicar)", "chat do Co-Dev › Aceitar tudo / Rejeitar tudo"],
      what: "Cada mudança que o Co-Dev propõe aparece no ficheiro como um bloco: as linhas que saem riscadas e as que entram escritas a seguir, a um ritmo legível. Aceitas ou rejeitas cada bloco; o que aceitas fica escrito, o resto não.",
      howTo: [
        "Pede uma mudança ao Co-Dev (ou usa «Rever no editor» no painel Explain / Code review).",
        "O ficheiro abre e o Co-Dev escreve cada bloco no sítio; podes acelerar, pausar ou continuar a editar o resto do ficheiro.",
        "Em cada bloco: ✓ aceita, ✗ rejeita, «Explicar» pergunta porquê. Ctrl+Z desfaz o que aceitaste.",
        "Com vários blocos, «Próximo bloco» leva-te ao próximo por decidir e contorna-o a laranja.",
        "O editor acompanha a escrita. Se te afastares, fica onde estás até o Co-Dev passar ao bloco seguinte ou até carregares em «Voltar ao Co-Dev».",
      ],
      flow: [
        "O agente v2 (desktop) manda as edições já por linhas (`edit`, `edit_lines`) e o backend emite as hunks (`hunk_start`/`chunk`/`end`/`review`).",
        "Quem só tem o ficheiro inteiro — o chat ao vivo antigo em Manual/Assistido, o desktop sem ferramentas, o painel Explain / Code review — passa pelas propostas locais: o diff dá os blocos (só as linhas que mudam) e a mesma revisão de hunks mostra-os; no fim só os aceites são escritos e gravados.",
        "Uma decisão sobre um bloco cujo sítio já mudou não se aplica (fica «desactualizado»).",
      ],
      tips: ["Rejeitar um bloco não perde os outros: aceitas o que serve e pedes de novo o resto."],
      limits: ["Em modo Automático o agente v2 aplica sem esperar (e valida com os testes no fim do turno)."],
      covers: ["codev:hunk-accept", "codev:hunk-reject", "codev:hunk-next", "codev:hunk-back", "codev:local-proposal"],
    },
    {
      title: "Mapa de agentes",
      where: ["chat do Co-Dev › barra do compositor › chip «● N agentes»"],
      what: "O chip conta os agentes que estão a trabalhar agora; clicá-lo abre o mapa: a conversa num cartão à esquerda, ligada aos seus agentes à direita, cada um com o estado (verde a correr, cinzento concluído, vermelho falhou), o tempo e os tokens. Clicar num agente mostra o que lhe pediram, as ferramentas que correu, o relatório ou a última resposta, os tokens (entrada, saída, cache) e o custo quando o preço do modelo é conhecido.",
      howTo: [
        "Pede ao Co-Dev uma investigação maior; ele lança sub-agentes (só leitura) e o chip passa a «● 2 agentes».",
        "Clica no chip: o mapa abre com a sessão da conversa e os agentes dela.",
        "Clica num agente para o detalhe; «Ver no chat» volta à conversa e «Abrir o Co-Dev run» mostra o turno passo a passo.",
        "Fecha com ✕, Esc ou um clique fora do mapa.",
      ],
      flow: [
        "O agente v2 (desktop) emite o progresso de cada sub-agente no mesmo evento do turno (`codev-agent://event`, `{kind: \"subagent\", call, step}`: arranque com o papel, cada ferramenta, os tokens acumulados); o relatório chega no resultado da chamada `task`.",
        "O mapa ouve os eventos de TODAS as sessões (a conversa só segue a sua) e, ao abrir, pede as sessões abertas (`codev_agent_live`): numa sprint, cada Co-Dev de uma issue aparece como um agente, com os sub-agentes dele por baixo.",
        "Os agentes que acabaram ficam no mapa até ao turno seguinte da sessão; o tempo dos que correm anda sozinho enquanto o mapa está aberto.",
      ],
      tips: ["O custo usa a tabela de preços do Co-Dev; com um modelo fora dela o mapa mostra só os tokens."],
      limits: [
        "Só na app desktop (o agente v2): no browser o chip fica a zero e o mapa mostra só a conversa.",
        "O texto que um sub-agente vai escrevendo não aparece em tempo real: só as ferramentas, os tokens e, no fim, o relatório.",
      ],
      covers: ["codev:agmap-open", "codev:agmap-pick", "codev:agmap-close", "codev:agmap-chat", "codev:agmap-run"],
    },
    {
      title: "Vários Co-Devs ao mesmo tempo (a faixa «Co-Devs»)",
      where: ["Project › painel da issue › «Work on it with Co-Dev»", "chat do Co-Dev › faixa «Co-Devs» por cima da conversa", "mapa de agentes › detalhe de uma sessão › «Ver no chat»"],
      what:
        "Cada issue que mandas ao Co-Dev tem a sua sessão: começar outra issue já não fecha a que está a correr. A faixa «Co-Devs» aparece quando há mais de uma sessão, com um cartão por Co-Dev («Co-Dev · DX-12», a trabalhar / parado / precisa da tua decisão, o tempo e os tokens); clicar num cartão mostra a conversa dele. Os hunks de um Co-Dev em segundo plano só se pintam no editor quando abres a conversa dele, e as tuas decisões vão sempre para a sessão que as propôs.",
      howTo: [
        "No Project, abre uma issue Ready e carrega em «Work on it with Co-Dev»; depois faz o mesmo com outra issue.",
        "A segunda abre noutra sessão e a faixa «Co-Devs» aparece; a primeira continua a trabalhar.",
        "Numa pasta sem git, as duas trabalham na mesma árvore: se os âmbitos se cruzarem, a app diz em que ficheiros e pergunta se a issue espera — com «OK» ela fica na faixa («espera por DX-12») e começa sozinha quando esse Co-Dev fechar; com «Cancelar» não começa.",
        "Clica num cartão para ver a conversa desse Co-Dev (e os hunks dele no editor); o ✕ fecha o Co-Dev (a sessão acaba) e o ✕ de uma issue à espera desiste de esperar.",
      ],
      flow: [
        "A conversa é uma por sessão (`makeAgentChat`): a à vista escreve no chat e na barra de execução como sempre; as outras escrevem num transcript fora do ecrã e guardam a sua execução (o tempo, o «parar», a decisão pendente) até as abrires.",
        "Num repositório git, cada Co-Dev a mais trabalha numa worktree própria (nota «Uma worktree por Co-Dev»); sem git, o comando `project_scope_overlap` (só leitura) compara o âmbito da issue nova com o de cada issue que tem uma sessão aberta, com a regra do plano paralelo — e, como todas trabalham na mesma árvore, a issue que choca (ou cuja verificação falha) não começa.",
        "Fechar um Co-Dev liberta o âmbito dele: as issues à espera voltam a ser verificadas e as que já não chocam começam em segundo plano.",
      ],
      tips: ["Com um só Co-Dev nada muda: não há faixa e a conversa é a de sempre.", "«Nova conversa» recomeça só a conversa à vista; os outros Co-Devs continuam."],
      limits: [
        "Uma issue segura o âmbito enquanto a sessão dela estiver aberta, mesmo parada: fecha-a (✕) quando acabares.",
        "O separador «Co-Dev run» e o `ctx` da barra de estado seguem a conversa à vista.",
        "O quadro Tasks antigo («Delegar») continua a usar a conversa à vista.",
        "Fase seguinte: o revisor e a porta de integração (fase 4).",
      ],
      covers: ["codev:codevs-pick", "codev:codevs-close", "codev:codevs-unqueue"],
    },
    {
      title: "Uma worktree por Co-Dev e os ficheiros reservados",
      where: ["Project › painel da issue › «Work on it with Co-Dev» (com outro Co-Dev aberto)", "chat do Co-Dev › faixa «Co-Devs» › ☰ «Ficheiros», ✓ «Commit», ⌫ «Limpar»", "chat do Co-Dev › barra da revisão de hunks (o ramo, «Ver no editor»)"],
      what:
        "Quando já há um Co-Dev aberto, a issue seguinte trabalha numa worktree git própria, no ramo dela (`feature/dx-12-…`), numa pasta fora do projecto: os ficheiros dos dois nunca se misturam e a tua árvore de trabalho não muda. Cada Co-Dev reserva os ficheiros que escreve; se outro tentar escrever num ficheiro reservado, é recusado e sabe por quem. Por isso a sobreposição de âmbitos já não impede ninguém de começar: as reservas decidem.",
      howTo: [
        "Com um Co-Dev a trabalhar, manda outra issue ao Co-Dev. Se o ramo da issue ainda não existe, escolhe de onde começa: o ramo actual, outro ramo local (para empilhar o trabalho por cima dele), um remoto ou uma tag (fechar a lista não começa nada).",
        "Aparece o diálogo de aprovação com o comando exacto (`git -C … worktree add -b <ramo> -- <pasta> <commit>`), o que a worktree recebe do teu setup e de onde começa o ramo; aprova para ele começar (recusar fica registado e a issue não começa).",
        "Enquanto a worktree é criada, um cartão no canto inferior direito mostra cada passo; continuas a trabalhar. Se um passo falha, o cartão mostra o erro: «Tentar outra vez» corre o mesmo comando aprovado, «Cancelar» não começa a issue.",
        "Na faixa «Co-Devs», o cartão dele mostra o ramo (⎇) e quantos ficheiros reservou (passa o rato para ver quais).",
        "☰ «Ficheiros» lista o que ele mudou na worktree; escolher um abre-o só de leitura, ao lado de como estava quando o ramo saiu.",
        "Os hunks dele não se pintam no editor (são de outra árvore): revê-os na conversa — «Aceitar todas»/«Rejeitar todas» — e «Ver no editor» mostra a proposta só de leitura.",
        "✓ «Commit» pede a mensagem e commita tudo o que a worktree tem, no ramo da issue (o secret scan corre antes; nada é integrado no ramo principal).",
        "Ao fechar o Co-Dev (✕), a worktree sai se não tiver alterações por commitar (o ramo fica); senão fica na faixa como «guardada». Começar a mesma issue outra vez volta a ela.",
        "Ao abrir a pasta, as worktrees deixadas por uma execução anterior aparecem na faixa; ⌫ «Limpar» remove uma limpa, com aprovação.",
      ],
      flow: [
        "`codev_worktree_plan` (só leitura) diz o que vai correr: nada (a worktree existe, ou a pasta não tem git — então vale a regra da fase 2) ou os comandos exactos; o ramo é o registado na issue ou o nome do Project para ela, que fica registado.",
        "O ponto de partida vem do `git_refs`; o plano é pedido outra vez com ele (`from`, resolvido para o commit exacto) e o mesmo `from` vai na criação. Só um ramo NOVO pergunta: um ramo que já existe é usado como está.",
        "`codev_worktree_create` diz cada passo pelo evento `worktree://progress` (o `git worktree add`, depois cada ligação e cópia do setup); tentar outra vez volta a pedir o mesmo comando, e o Rust volta a planear: se o repositório mudou entretanto, recusa e diz os comandos novos, e nada corre.",
        "`codev_worktree_create` só corre o comando aprovado e regista-o no registo de auditoria antes e com o resultado (sem auditoria, não corre). A pasta é `<dados da app>/worktrees/<repositório>/<issue>` (com um sufixo do projecto quando a issue é de um projecto dentro do workspace: a mesma chave em dois projectos são duas worktrees): fora do projecto, nunca no `git status` nem nas ferramentas dele.",
        "A sessão abre com a worktree (`codev_agent_start` com `worktree`, que o backend encontra — nunca um caminho vindo da interface): ler, escrever, editar, procurar, `bash` e `run_tests` ficam lá dentro; o Project, a auditoria, os papéis e as permissões continuam os da pasta.",
        "Antes de cada escrita, o backend reserva o ficheiro para a sessão (tabela `file_claims`, migração 18); se outra sessão aberta o reservou, a escrita é recusada com a issue e a sessão dona. O que um `bash` mudou também é reservado (e um ficheiro de outro vai para a conversa e para o registo). As reservas voltam quando a sessão fecha; as de uma sessão que já não existe são retomadas.",
        "Fechar uma sessão remove a worktree com `git worktree remove` (nunca forçado) e regista-o; `codev_worktree_remove` faz o mesmo a uma que ficou, com aprovação. `codev_worktree_commit` commita na worktree depois do secret scan.",
      ],
      tips: ["Com um só Co-Dev nada muda: trabalha na tua árvore, como sempre.", "Uma issue com worktree volta sempre a ela, mesmo sozinha: assim nada do que lá ficou se perde."],
      limits: [
        "Um ramo só pode estar numa worktree de cada vez: se o ramo da issue estiver na tua árvore principal, muda-a de ramo primeiro.",
        "As reservas valem enquanto a sessão estiver aberta: fecha os Co-Devs que acabaram.",
        "Integrar o ramo no principal é a fase 4 (o revisor e a porta de integração).",
      ],
      covers: ["codev:codevs-files", "codev:codevs-commit", "codev:codevs-cleanup"],
    },
    {
      title: "Definições",
      where: ["roda dentada da barra de actividade", "Ctrl+,", "menu Help › Keyboard Shortcuts (abre nos Atalhos)"],
      what:
        "Uma categoria de cada vez: Geral (língua e tema), Modelos (os serviços que respondem, as chaves e o gateway da organização), Co-Dev (autonomia, pasta dos projectos e papéis), Agentes (só na app desktop) e Atalhos (com pesquisa).",
      howTo: [
        "Escolhe a categoria à esquerda; num editor estreito, as categorias passam para cima.",
        "Em Modelos, cada fornecedor é uma linha com o modelo e o estado: carrega nela para a abrir, cola a chave (guarda-se quando sais do campo) e carrega em «Testar ligação».",
        "O endereço do servidor de cada fornecedor está recolhido. O do Ollama diz onde ele corre (esta máquina ou outra) e o Co-Dev passa a usá-lo; o dos outros só serve, por agora, ao «Testar ligação». Guarda-se quando sais do campo; vazio, volta ao de origem (no Ollama, ao `OLLAMA_HOST`, se existir).",
        "Em Co-Dev, «O que cada modo decide sozinho» abre a tabela completa da autonomia.",
      ],
      flow: [
        "`openSettings(categoria)` abre na categoria pedida: um erro de chave na conversa e os passos das boas-vindas levam logo à certa. A categoria aberta mantém-se quando a página se redesenha.",
      ],
      tips: ["Cada linha diz o estado do fornecedor (pronto, falta a chave, parado); aberta, diz o que falta fazer. Ligar um fornecedor abre-o."],
      limits: ["O «Fornecedor de cada papel» serve para a cor e a estimativa de uso; ainda não escolhe o modelo que responde."],
      covers: ["codev:set-cat", "codev:set-find", "codev:set-prov-open"],
    },
    {
      title: "Custo e desempenho do Co-Dev",
      where: ["Definições › Custo e desempenho", "separador «Agentes: custo e qualidade» › «Definições de custo e desempenho»"],
      what: "Os parâmetros que mudam o que o Co-Dev gasta e quanto trabalha: três perfis (Económico, Equilibrado, Rigoroso) e cada valor à parte. Valem para as conversas novas do Co-Dev.",
      howTo: [
        "Escolhe um perfil; ou muda só um valor, e o perfil passa a «À medida».",
        "Esforço: quanto o modelo pensa antes de agir. Baixa-o em tarefas simples.",
        "Limite por volta: o Co-Dev pára antes de uma volta custar mais do que isso.",
        "Saída das ferramentas e resumo da conversa: quanto volta a ir em cada pedido ao modelo.",
      ],
      flow: [
        "O que escolhes vai com a conversa quando ela começa (`Tuning`) e fica gravado com ela: retomá-la mantém os mesmos valores. O que não escolhes fica com o valor de origem.",
        "O limite por volta conta também os sub-agentes, e só funciona com um modelo de preço conhecido.",
      ],
      tips: [
        "Muda um valor de cada vez e vê o efeito em «Agentes: custo e qualidade».",
        "Cortar a saída das ferramentas quase sempre poupa, mas o agente pode ter de pedir a parte cortada, e essa volta sai mais cara.",
      ],
      limits: ["Um agente da tua conta (Claude Code, Codex…) não usa estes valores: tem o seu modelo e o seu esforço, em Definições › Agentes."],
      covers: ["codev:set-cost-preset", "codev:set-effort", "codev:set-light", "codev:set-tuning", "codev:open-costs"],
    },
    {
      title: "Usar o gateway de IA da organização",
      where: ["Definições › Modelos › «Gateway de IA da organização» e o cartão «Gateway»", "chat do Co-Dev › lista de modelos (com o Gateway activo, as rotas)"],
      what:
        "As chamadas aos modelos podem passar pelo gateway da organização, que trata da identidade, do orçamento, da máscara de dados, dos guardrails e da auditoria. O Co-Dev fala com ele como com um fornecedor: um URL, uma chave do gateway e uma rota no lugar do modelo. Quando a organização ou o projecto exige o gateway, os outros fornecedores ficam bloqueados (o Ollama desta máquina continua, salvo se a política o proibir) e as Definições dizem quem o exige.",
      howTo: [
        "Se a organização já definiu o gateway (/etc/dxtutor/llm.json), o URL aparece fechado; senão escreve o URL e a API (Anthropic ou OpenAI) e carrega em «Guardar».",
        "No cartão «Gateway» cola a chave do gateway (fica no keychain).",
        "Carrega em «Carregar rotas» e escolhe a rota; no chat do Co-Dev, com o Gateway activo, a lista de modelos mostra as mesmas rotas.",
        "Um .dxtutor/llm.json do projecto que traz outro gateway só conta depois de confiares nele em «/comandos».",
      ],
      flow: [
        "A política é do Rust (`tutor_llm::gateway`): o ficheiro da organização manda, o do projecto só aperta, e cada chamada a um modelo é verificada no backend (Co-Dev, revisor, chat, assistente e estudo); uma chamada recusada nunca sai da máquina.",
        "As Definições lêem-na com `llm_policy_status` e as rotas com `llm_gateway_routes` (o `GET /v1/models` do gateway, feito no backend: a chave nunca chega à página).",
      ],
      tips: ["Um gateway que não responde ou uma chave recusada aparecem por baixo de «Carregar rotas», com a mensagem do gateway."],
      limits: ["Só na app desktop.", "O URL tem de ser https (http só para um gateway nesta máquina)."],
      covers: ["desktop:gateway-settings", "desktop:gateway-routes", "codev:gateway-route"],
    },
    {
      title: "Análise de integridade das skills, comandos, hooks e MCP do projecto",
      where: ["separador «Co-Dev run» › «MCP and hooks» › «Análise de integridade»", "chat do Co-Dev › «/comandos» (diz o que está retido e o que tem achados)"],
      what:
        "Um repositório clonado pode trazer skills, comandos, hooks e servidores MCP que dizem ao Co-Dev o que fazer. Antes de chegarem ao modelo, o dxtutor lê cada ficheiro deles — e os scripts que os hooks e o MCP nomeiam — à procura de injecção de prompt, leitura de segredos ou dados pessoais, envios para a rede, comandos destrutivos sem confirmação e código escondido. Uma skill ou um comando com um achado alto fica retido (o modelo não o recebe) até confiares nele tal como está.",
      howTo: [
        "Abre o separador «Co-Dev run»: cada item com achados aparece com o ficheiro e a linha de cada um (um clique abre-o) e o excerto, já sem segredos.",
        "Um item retido tem «Rever e confiar…»: o diálogo mostra todos os achados e, se algum for alto, pede um motivo. O motivo fica no registo de auditoria.",
        "Os hooks e o MCP já pediam confiança; o «Confiar» deles passa a mostrar os mesmos achados quando os há.",
        "Mudar qualquer ficheiro de uma skill (ou um script que os hooks nomeiam) volta a pedir confiança.",
      ],
      flow: [
        "As regras são do Rust (`tutor_agent::integrity`), linha a linha; nenhum modelo decide. Um segredo lido e um envio para a rede no mesmo item contam como exfiltração (alto). Um ficheiro que não se lê (ligação, binário, > 256 KB) também é alto.",
        "A confiança é a de sempre (`~/.config/dxtutor/trusted.json`, SHA-256), com as chaves `skill:<pasta>` e `command:<nome>`; a impressão cobre todos os ficheiros do item. `codev_agent_trust` recebe o motivo e a impressão que viste (se o item mudou entretanto, recusa) e grava no registo de auditoria antes e com o resultado (`codev` / `trust.<tipo>`); sem registo não confia.",
        "Retido, o `extensions::skills`/`commands` deixa-o de fora: não entra no índice do prompt, a ferramenta `skill` não o lê e o `/nome` não se expande (o Co-Dev avisa porquê).",
      ],
      tips: ["Um achado médio (um `rm -rf target`, um `$GITHUB_TOKEN`) não retém nada: é para leres.", "Uma linha com caracteres invisíveis é sempre alta: mostra-se com ⍰ no sítio deles."],
      limits: ["Só na app desktop.", "As extensões VS Code (VSIX) não entram: o dxtutor não corre o código delas e as contribuições declarativas não chegam ao modelo.", "As regras procuram padrões conhecidos: um texto que os evite passa. Não substitui ler o que confias."],
      covers: ["codev:hx-trust"],
    },
    {
      title: "Servidores MCP remotos: entrar com OAuth e rever ferramentas que mudaram",
      where: ["separador «Co-Dev run» › «MCP and hooks» (as linhas de cada servidor remoto ou com ferramentas à espera)", "chat do Co-Dev › «/comandos» (diz quais precisam de atenção)"],
      what:
        "Um servidor MCP pode estar noutra máquina («url» no mcp.json, transporte Streamable HTTP). Se pede uma conta, «Entrar» abre o browser na página dele e os tokens ficam no keychain do sistema. E o Co-Dev só usa as ferramentas de um servidor tal como as viu da primeira vez: se uma descrição ou um esquema mudar (ou aparecer uma ferramenta nova), essa ferramenta fica de fora até a reveres e aprovares.",
      howTo: [
        "Acrescenta o servidor ao ~/.config/dxtutor/mcp.json (ou ao .dxtutor/mcp.json do projecto, que tens de confiar em «/comandos»): {\"mcpServers\": {\"docs\": {\"url\": \"https://mcp.example.com/mcp\"}}}.",
        "Abre uma conversa: se o servidor responder que precisa de entrar, o separador «Co-Dev run» mostra «precisa de entrar» e o botão «Entrar». Carrega, confirma no browser e volta: a próxima conversa já tem as ferramentas dele.",
        "Quando uma ferramenta muda, a linha do servidor mostra-a com «Rever alterações»: o diálogo mostra a descrição antiga e a nova, se o esquema mudou e a definição completa. Aprovar fixa essa definição; a ferramenta volta na próxima conversa.",
        "«Sair» apaga os tokens do keychain.",
      ],
      flow: [
        "O cliente é do Rust (`tutor_agent::mcp`): cada mensagem é um POST ao url (JSON ou SSE), com o `Mcp-Session-Id` e o `MCP-Protocol-Version`; um DELETE fecha a sessão. Só https, ou http para esta máquina; nunca credenciais no URL.",
        "Entrar (`codev_mcp_sign_in`, `tutor_agent::mcp::oauth`): o 401 do servidor → os metadados do recurso (RFC 9728) → os do servidor de autorização (RFC 8414, ou a descoberta OIDC) → o registo dinâmico do cliente (RFC 7591) quando não há `oauth.clientId` → o código de autorização com PKCE S256, o `state` verificado, o `resource` (RFC 8707) e o regresso a http://127.0.0.1:<porta>/callback. Fica no registo de auditoria antes e com o resultado.",
        "Os tokens ficam no keychain (conta `mcp:<url>`) e nenhum comando os devolve à interface; renovam-se antes de expirar e num 401. Se a renovação falhar, o servidor passa a «precisa de entrar» — o browser nunca abre sozinho a meio de um turno.",
        "As definições fixam-se por SHA-256 do nome, da descrição e do esquema (`tutor_agent::mcp::pins`), em ~/.config/dxtutor/mcp-pins.json — nunca no projecto. Aprovar (`codev_mcp_approve_tool`) só aceita a definição que viste (o hash) e fica no registo de auditoria.",
      ],
      tips: ["Uma descrição de ferramenta é uma instrução para o modelo: lê-a antes de aprovar. Uma que manda ler ficheiros ou enviar dados para fora não é para aprovar.", "Um servidor com o seu próprio cabeçalho Authorization (com ${env:NOME}) não usa OAuth."],
      limits: ["Só na app desktop.", "Uma ferramenta que desaparece do servidor simplesmente sai; a aprovação vale para as conversas novas (uma conversa retomada continua sem a ferramenta retida)."],
      covers: ["codev:hx-mcp-signin", "codev:hx-mcp-signout", "codev:hx-mcp-review"],
    },
    {
      title: "Instalar plugins (skills, comandos e agentes de outros)",
      where: ["Co-Dev › separador «Co-Dev run» › Plugins"],
      what:
        "Um plugin no formato do Claude Code (.claude-plugin/plugin.json com skills/, commands/ e agents/) fica na tua pasta (~/.config/dxtutor/plugins) e serve todos os projectos. O que traz tem o nome dele à frente — /plugin:comando, a skill plugin:nome, o agente plugin:nome —, por isso nunca tapa o que é do projecto nem o que é teu. Hooks, servidores MCP e programas do plugin nunca correm.",
      howTo: [
        "Escreve dono/repo (do GitHub) ou um URL git https:// e carrega «Buscar e rever».",
        "Se for um marketplace (.claude-plugin/marketplace.json), aparece a lista: «Rever» num deles.",
        "O diálogo mostra o que carrega, o que fica de fora, os ficheiros revistos e o que a análise de integridade encontrou. Um achado alto pede um motivo. Aprovar instala-o; a próxima conversa já o tem.",
        "«Remover» tira-o.",
      ],
      flow: [
        "`codev_plugin_fetch` clona com `git clone --depth 1 --no-recurse-submodules` para a pasta da app e devolve o manifesto, o conteúdo e o relatório de integridade dos ficheiros que carregam (`tutor_agent::plugins::report`). Fica no registo de auditoria antes e com o resultado.",
        "`codev_plugin_install` só instala se os ficheiros forem os revistos (a impressão digital) e grava-a em ~/.config/dxtutor/plugins.json; se um ficheiro do plugin mudar depois, deixa de carregar até o instalares outra vez. Auditado.",
        "Os carregadores das skills, dos comandos e dos agentes (`tutor_agent::extensions`) juntam os dos plugins activos por baixo dos do projecto e dos teus.",
      ],
      tips: ["Uma skill ou um comando é uma instrução para o modelo em TODOS os projectos: lê o que o diálogo mostra antes de aprovar."],
      limits: ["Só na app desktop.", "Os hooks, os servidores MCP e os programas de um plugin ficam de fora (o estado di-lo).", "Um plugin de um marketplace que é um comando, ou uma pasta fora do repositório, não se busca: a lista di-lo."],
      covers: ["codev:hx-plugin-fetch", "codev:hx-plugin-offer", "codev:hx-plugin-remove"],
    },
    {
      title: "Perguntar ao Co-Dev a partir do painel Infra",
      where: [
        "pane Infra › Local › Run › «Perguntar ao Co-Dev» (quando o RUN correu mal)",
        "pane Infra › Ambientes › o ícone do Co-Dev de um ambiente e o de um workload que caiu",
        "pane Infra › «Propor» na linha do que falta (dev container, Compose, manifestos, .dxtutor/deploy.json, runbooks, SLO)",
        "pane Infra › no fim › «Rever a infraestrutura»",
      ],
      what:
        "Cada ✦ leva ao Co-Dev o que o painel já sabe: o que o projecto declara, para onde aponta cada ambiente e o que o cluster disse de cada workload, ou o comando, o código de saída e os erros do Run log. As perguntas seguem logo e não mudam nada; o Co-Dev lê o cluster pela ferramenta `ide` (só leitura, com o teu kubeconfig). O que falta ao projecto ele propõe em ficheiros que revês no editor antes de entrarem.",
      howTo: [
        "Abre uma pasta na app desktop e o pane Infra.",
        "Num ambiente com um workload que caiu (ou que não respondeu) o ✦ fica aceso: carrega e o Co-Dev explica a causa e a correcção nos ficheiros do projecto.",
        "Por baixo de um grupo vazio, «✦ Propor …» deixa o pedido no compositor do Co-Dev: completa-o se quiseres e envia; o que ele escrever chega como blocos para aceitar ou rejeitar no editor.",
      ],
      flow: [
        "O painel monta o contexto no domínio da feature Infra (`infra/domain/codev.ts`: o resumo do `infra_overview`, o ambiente, o workload, o RUN com o excerto do Run log) e o caso de uso (`infra/application/codev-assist.ts`) pede pelo `codev.ask` partilhado: perguntar é `explain` e segue logo; propor é `change` e fica no compositor.",
        "Os pedidos dizem sempre para nunca mudar o cluster; o que muda é um ficheiro do projecto, revisto como qualquer escrita do Co-Dev.",
      ],
      tips: ["O ✦ de um workload não abre os logs (a linha abre-os); os dois juntos dão a pergunta e a evidência lado a lado."],
      limits: ["Só na app desktop.", "A fonte de métricas não se propõe: precisa do URL do teu Prometheus, que só tu sabes."],
      covers: ["infra:ask-run", "infra:ask-env", "infra:ask-workload", "infra:propose", "infra:ask-project"],
    },
    {
      title: "Comentar linhas de um diff para o Co-Dev",
      where: [
        "painel «Diferenças do turno» ao lado do editor (o «Ver diferenças» do fim de um turno) › passar o ponteiro numa linha",
        "separador de diferenças do editor (HEAD ↔ área de trabalho, ou uma proposta) › passar o ponteiro numa linha",
      ],
      what:
        "Num diff, como no editor, cada linha tem um botão de comentário: o comentário vai para o compositor do Co-Dev como um chip com o sítio (as linhas da versão nova, ou as removidas da antiga) e o excerto do diff, sem enviar — juntas vários e escreves o pedido.",
      howTo: [
        "Passa o ponteiro na linha e carrega no botão que aparece à esquerda dela.",
        "Para comentar várias linhas, com a caixa aberta faz Shift+clique noutra linha do mesmo diff: o comentário alarga até lá (para cima ou para baixo).",
        "Escreve o comentário e carrega em «Juntar comentário ao chat» (ou Ctrl+Enter). Esc, ou o caixote, descartam-no.",
        "No compositor, escreve o pedido e envia: o Co-Dev recebe cada comentário com o excerto do diff à volta.",
      ],
      flow: [
        "As duas vistas marcam as linhas de código (`data-dc=\"tipo|antiga|nova\"`) e o diff (`data-dc-path`, `data-dc-src`); a feature `comments` lê-as (`ui/diff-view.ts`), o caso de uso `application/diff-comments.ts` guarda o intervalo e o domínio puro `domain/diff-comment.ts` faz o chip e o texto (o diff escolhido e até 3 linhas de cada lado).",
        "O comentário segue pelo `codev.ask` partilhado (`intent: chat`, `send: false`, contexto `comment`), como os comentários de linha do editor.",
      ],
      tips: [
        "O caminho vai relativo à raiz do projecto, como o agente o usa; o texto diz que diff era (o turno, ou a proposta).",
      ],
      limits: [
        "Só com o Co-Dev carregado. Os cabeçalhos dos blocos («@@ …») não se comentam; trocar de ficheiro no painel ou de separador fecha a caixa.",
      ],
      covers: ["comments:diff-open", "comments:diff-add", "comments:diff-discard"],
    },
    {
      title: "Mencionar com «@»: símbolo, teste, issue, commit ou terminal",
      where: ["compositor do Co-Dev › escrever «@»", "compositor do Co-Dev › «+» › «Mencionar símbolo, teste, issue, commit ou terminal»"],
      what:
        "Junta ao pedido uma coisa do projecto, sem a copiar: o código de uma função ou de um tipo, um teste com o último resultado e a saída, uma issue do Project com os critérios, um commit com o diff, ou o fim da saída de um terminal (ou o que lá está seleccionado).",
      howTo: [
        "Escreve «@» no início ou depois de um espaço. O menu acompanha o que escreves: «@te» deixa Teste e Terminal; «@lexer» oferece também os ficheiros com esse nome.",
        "Escolhe com as setas e Enter (ou Tab); Esc fecha o menu e deixa o «@» no texto.",
        "Na lista que abre, procura e escolhe. Fica um chip na caixa, com o tamanho; o × tira-o.",
      ],
      flow: [
        "O `domain/mentions.ts` lê o «@…» à esquerda do cursor; o `application/mentions.ts` faz as listas sobre as fontes do `infrastructure/mention-sources.ts`: `list_symbols` (Rust, Go, Python) e as declarações das outras linguagens nos ficheiros abertos na app, os testes que o pane Testing conhece (`services.tests.known`), `project_load`, `git_log`/`git_show` e os terminais do painel (`services.panel.terminals`).",
        "O conteúdo lê-se no momento da escolha e segue num bloco `<contexto>` do pedido, no máximo 40 KB; o que um terminal ou um commit traz não consegue fechar esse bloco.",
      ],
      tips: ["Os testes que falharam vêm primeiro na lista.", "O código do símbolo é o do editor, também com alterações por gravar."],
      limits: [
        "O fim do bloco de um símbolo encontra-se pela indentação: em código mal indentado pode vir a mais ou a menos.",
        "Uma menção não vai com um `/comando`: fica na caixa para a mensagem seguinte.",
        "Testes, issues, commits e terminais só existem na app de desktop com uma pasta aberta.",
      ],
      covers: ["codev:cc-at", "codev:mention-kinds"],
    },
    {
      title: "Os comandos com «/» na caixa de escrita",
      where: ["chat do Co-Dev › caixa de escrita › «/» no início", "chat do Co-Dev › o botão «/» da barra"],
      what:
        "Ao escreveres «/» no início da caixa aparece a lista das acções e dos comandos do dxtutor e, com um agente da tua conta escolhido, também os comandos que ele anuncia. O comando escolhido fica na caixa como uma etiqueta e o que escreveres a seguir são os argumentos dele.",
      howTo: [
        "Escreve «/» e continua: a lista filtra pelo nome do comando e pelo texto da acção.",
        "Escolhe com as setas e aceita com Enter ou Tab (ou com um clique). Esc fecha a lista e deixa o que escreveste.",
        "Num comando, escreve os argumentos depois da etiqueta e carrega em Enter para o enviar. Uma acção sem comando (anexar, mudar de modelo…) faz-se logo.",
        "Para tirar a etiqueta: Backspace no início do texto, ou o × dela.",
      ],
      flow: [
        "`domain/slash.ts` diz o que está escrito entre a «/» e o cursor (`slashQuery`), a linha que melhor responde (`bestRow`) e o comando no início de um texto (`splitCommand`); `ui/composer.ts` desenha a lista (`slashRows`) sem tirar o foco da caixa.",
        "Um comando do dxtutor segue pelo `handlePrompt`; o de um agente vai-lhe directo (`sendToAgent`), também quando tem o nome de um do dxtutor. Os comandos do agente chegam pelo ACP (`available_commands_update`).",
      ],
      tips: [
        "Um comando escrito por inteiro e seguido de um espaço, ou colado, também passa a etiqueta.",
        "O /plano, o /reverter, o /retomar e o /comandos também têm nome em inglês (/plan, /revert, /resume, /commands). Os dois funcionam nas duas línguas; a lista mostra o da interface.",
        "O botão «/» serve com texto já escrito: esse texto passa a ser os argumentos.",
      ],
      limits: [
        "Os comandos de um agente só se conhecem depois da primeira conversa com ele; ficam lembrados.",
        "Um comando do projecto (`.dxtutor/commands/`) chamado plan, revert, resume ou commands (ou o nome em português) não corre pela caixa: responde o do dxtutor. Dá-lhe outro nome.",
        "Uma «/» que não é de um comando conhecido (`/usr/bin`) é texto como outro qualquer.",
      ],
      covers: ["codev:cc-open:slash", "codev:cc-agcmd", "codev:cc-untag"],
    },
    {
      title: "O modelo e o esforço do agente da tua conta",
      where: ["chat do Co-Dev › o modelo, na barra da caixa de escrita › a secção do agente escolhido"],
      what:
        "Com um agente da tua conta a responder (por exemplo o Claude Code), escolhes o modelo e o nível de esforço que ELE anuncia. A escolha vale a partir da mensagem seguinte e fica lembrada para esse agente.",
      howTo: [
        "Abre o menu do modelo: os modelos do agente vêm primeiro e o esforço por baixo.",
        "Se ainda não houve uma conversa com ele, carrega em «Ver os modelos do …»: o dxtutor arranca o agente e pergunta-lhe, sem enviar nada ao modelo.",
        "Escolhe. O chip da barra passa a mostrar o modelo e o esforço.",
      ],
      flow: [
        "O `acp_host` guarda o que a sessão oferece (`session/new`, `config_option_update`) e manda-o à página (`acp://event`, `offer`); `agents_acp_options` põe a escolha na sessão aberta e devolve o que ficou.",
        "`application/acp-offers.ts` lembra a oferta de cada agente e guarda a escolha com as das Definições (`agents_options_save`). Durante um turno a escolha espera pelo fim dele.",
      ],
      tips: ["O esforço pode mudar com o modelo: um modelo sem esforço faz desaparecer essa linha."],
      limits: [
        "Um agente que não anuncia modelos ou esforço não os mostra: o dxtutor não inventa uma lista.",
        "O modo do agente não se escolhe aqui: fica sempre no que pergunta antes de cada edição.",
      ],
      covers: ["codev:cc-opt", "codev:cc-ask"],
    },
    {
      title: "Arrastar ficheiros e pastas para o compositor",
      where: ["explorador › arrastar um ficheiro ou uma pasta › largar no compositor do Co-Dev"],
      what:
        "Um ficheiro ou uma pasta largados no compositor viram um chip de menção: o Co-Dev lê-os antes de responder (numa pasta, começa por ver o que ela tem). Ficheiros largados de fora da app entram como anexos (texto ou imagem), como pelo «+».",
      howTo: [
        "Arrasta a linha do explorador até ao compositor; a caixa fica marcada enquanto se pode largar.",
        "Larga. O chip mostra o nome (uma pasta acaba em «/»); o × tira-o.",
      ],
      flow: [
        "O explorador põe no arrastar um tipo próprio (`application/x-dxtutor-path`, `app/drag.ts`) com a chave e se é pasta; o compositor (`features/codev/ui/composer.ts`) só aceita esse tipo ou ficheiros, e converte a chave num caminho relativo (`mentionOf`).",
        "No pedido, os ficheiros vão em «Ficheiros mencionados» e as pastas em «Pastas mencionadas».",
      ],
      tips: ["O mesmo ficheiro largado duas vezes fica um só chip."],
      limits: ["Texto solto arrastado de outro sítio não vira menção."],
      covers: ["codev:drop-mention", "explorer:drag-path"],
    },
    {
      title: "O Co-Dev cria e abre a pasta do projecto, e diz quando trabalha sem ferramentas",
      where: [
        "chat do Co-Dev, sem pasta aberta › um pedido de código («cria um CLI em Rust que…») ou um «/backlog», «/spec», «/plano», «/pricing»",
        "chat do Co-Dev › o cartão com a razão › «Escolher modelo», «Usar o agente», «Abrir pasta…»",
        "Definições › Co-Dev › Pasta dos projectos do Co-Dev › «Mudar…» / «Usar a por omissão»",
      ],
      what:
        "Na app desktop o Co-Dev trabalha sempre numa pasta do disco. Sem pasta aberta, um pedido de código cria a pasta do projecto na tua pasta dos projectos (com os ficheiros que o editor já tinha e o primeiro commit), abre-a e a mesma conversa continua no agente, com as ferramentas (editar, correr comandos e testes). Uma pergunta solta é respondida sem criar nada. Quando o Co-Dev responde sem ferramentas (no browser, com o Co-Dev antigo ligado, um fornecedor sem agente ou um modelo que não chama ferramentas), diz porquê uma vez por conversa, com o botão que o resolve.",
      howTo: [
        "Sem pasta aberta, escreve o que queres construir. O cartão diz a pasta que foi criada; o explorador mostra-a e o Co-Dev continua lá.",
        "O teu pedido fica em `docs/spec/brief.md`, dentro do projecto e no git, com os segredos mascarados. O Co-Dev escreve lá o que supõe (Suposições) e o que se decidiu (Decisões); o Pedido e as Respostas só tu os mudas.",
        "O cartão diz por onde o projecto começa e porquê. Pequeno: um requisito, construído já. Produto: primeiro a especificação, depois o «/backlog», depois o código. Na dúvida, pergunta-te antes de criar a pasta; o que escreveres entretanto junta-se ao pedido.",
        "Para mudar, carrega em «É um produto» ou «É pequeno» no cartão: o turno em curso pára e o pedido inteiro recomeça pelo outro caminho. O que já foi escrito fica.",
        "Num produto, no fim de cada fase um cartão diz onde o projecto está e propõe a seguinte: especificação, backlog, Project. Carrega no botão para a começar numa conversa própria; nenhuma começa sozinha. Se fechares a app e voltares, o cartão aparece na mesma fase.",
        "Com o Project criado, o cartão passa a mostrar o arranque: a stack aceite, um esqueleto que compila, as verificações obrigatórias, o commit e as verificações a passar. Cada botão resolve a primeira que falta e mostra antes o que escreve ou corre. «Conferir outra vez» relê o projecto.",
        "Enquanto faltar uma, nenhuma issue de produção começa, no chat, no quadro ou numa worktree: a recusa diz o que falta. Só começa a issue do esqueleto.",
        "O que respondes às perguntas do Co-Dev nessas fases fica guardado no brief, com a data, e a fase seguinte já o sabe.",
        "Na primeira vez, o diálogo do sistema pergunta se o Co-Dev pode criar projectos na pasta dos projectos (por omissão ~/Projects): só essa pasta fica autorizada.",
        "Para outra pasta dos projectos: Definições › Co-Dev › Pasta dos projectos do Co-Dev › «Mudar…».",
        "Se o cartão disser que o Co-Dev responde sem ferramentas, carrega no botão dele: escolher um modelo com ferramentas, ligar o agente, ou abrir uma pasta.",
        "O «/project» sem backlog diz que primeiro é o «/backlog»: «Escrever /backlog» põe-no no compositor para acrescentares o contexto.",
        "Com uma pasta aberta, pede «cria um projecto novo para…»: o Co-Dev cria-o vazio na pasta dos projectos, abre-o e continua lá. A conversa anterior fica com a pasta anterior (reabre-a e usa «/retomar»).",
      ],
      flow: [
        "`agentGateway.missing()` diz o que falta ao agente v2 (`browser`, `legacy`, `provider`, `folder`); o caso de uso junta `tools` quando o modelo não tem tool calling nativo (`domain/engine-reason.ts`).",
        "Só a falta de pasta se resolve sozinha: `codev_project_intent` (o modelo leve, ou a regra) decide se é um projecto e o nome, `codev_project_create` cria a pasta auditada (S5: `Purpose::ProjectsHome`) e o `DXR.open` abre-a; o agente recebe o pedido com o contexto do IDE (`domain/auto-project.ts`).",
        "A fase lê-se dos ficheiros e do Project (`codev_project_phase`, a regra pura em `tutor_board::project::phase`), nunca da conversa. O botão confirma-a outra vez e manda «/spec», «/backlog» ou «/project» numa conversa própria, que recebe o brief (`codev_project::phases::note`). As respostas da pessoa vão para o brief pelo `codev_project_answers`, com os segredos mascarados.",
        "O tamanho vem na mesma chamada que dá o nome à pasta (`Intent.size` e `reason`); sem modelo, ou sem resposta dele, decide a regra (`codev_project/triage.rs`). Um produto vai ao agente como «/spec <pedido>»; um «/comando» nunca se tria. Mudar cancela o turno e manda o pedido outra vez na mesma conversa (`resized`).",
        "O `codev_project_create` recebe o pedido e escreve o brief (`tutor-brief`, ADR-0024 N2); o prompt de cada issue leva um resumo dele, até 2 KB, igual em todos os motores, e o `spec.check` mostra uma suposição sobre um requisito que já existe.",
        "As outras razões dizem-se uma vez por conversa (`makeNoticeOnce`; a nova conversa volta a dizer), antes da resposta do chat antigo; os «/comando» dizem que correm no agente e porquê (`whyNot`).",
        "O «/project», o «/debug», o «/reverse», o «/compact» e o «/mcp» nunca criam uma pasta (`mayCreateFolder`): trabalham sobre o que já está aberto e, sem pasta, o cartão manda abri-la.",
        "O «/project» confere `.dxtutor/backlog.json` na página e no disco (`read_text_file`) antes de abrir a sessão: sem ele, não gasta um turno do modelo.",
        "Com uma pasta aberta, só a frase explícita de um projecto novo (`wantsNewProject`: «projecto novo», «nova app», «do zero», «new project», «from scratch») cria outro, vazio, ao lado (`prepare(…, {beside})`): nada da pasta aberta nem da conversa vai com ele. Com Co-Devs a trabalhar, nada se cria. A sessão do agente guarda a pasta em que nasceu: outra pasta aberta é outra sessão, lá.",
      ],
      tips: [
        "Os ficheiros que o chat antigo escreveu na memória não se perdem: vão para a pasta nova no primeiro pedido.",
      ],
      limits: [
        "No browser não há disco: o Co-Dev responde e propõe ficheiros, sem os escrever nem correr nada.",
        "A pasta dos projectos nunca é a tua pasta pessoal inteira, e uma pasta com ficheiros nunca é usada para um projecto novo (fica «-2», «-3»…).",
        "A escolha do tamanho vive no cartão: depois de fechar a app, começa a especificação com «/spec».",
        "Uma pergunta feita antes de fechar a app e respondida depois não fica guardada no brief, nem uma que um agente da tua conta faça por palavras, sem cartão.",
      ],
      covers: ["codev:auto-project", "codev:new-project-beside", "codev:engine-fix", "codev:engine-prefill", "codev:engine-home-pick", "codev:engine-home-reset", "codev:project-size", "codev:project-phase"],
    },
    {
      title: "O Co-Dev num agente da tua conta (experimental)",
      where: [
        "Definições › Agentes › «Permitir os agentes da minha conta»",
        "compositor do Co-Dev › chip do modelo › A tua conta (experimental) › o agente instalado",
        "faixa «Agentes» › + Agente › o agente › No chat do Co-Dev",
      ],
      what:
        "Com o interruptor ligado, uma conversa do Co-Dev pode correr num agente instalado que fala o Agent Client Protocol (Claude Code, Gemini CLI, Codex…), com a tua conta, sem chave de API no dxtutor. A conversa é a mesma: o texto e as ferramentas do agente aparecem no chat, cada ficheiro que ele escreve chega ao editor como blocos (só o que aceitas vai para o disco), os pedidos de permissão são uma pergunta com o comando inteiro e os botões «Permitir» / «Recusar», e as perguntas dele são um cartão com as opções (uma ou várias) e «Outra resposta». O uso conta no teu plano, não como custo do dxtutor.",
      howTo: [
        "O caminho mais curto: «+ Agente», o agente, «No chat do Co-Dev». Liga o interruptor e escolhe o agente de uma vez.",
        "Ou liga o interruptor nas Definições: a secção diz os agentes instalados que falam ACP.",
        "No chip do modelo, escolhe o agente em «A tua conta (experimental)»: o chip passa a dizer «<agente> · a tua conta» e a próxima conversa corre nele.",
        "Na primeira mensagem o diálogo partilhado mostra o comando exacto que vai correr, na pasta aberta: aprova-o para começar.",
        "Para voltar ao agente v2, escolhe um modelo no mesmo menu.",
      ],
      flow: [
        "`routedGateway` (application/acp-engine.ts) escolhe o motor quando a sessão começa: com um agente da conta escolhido (`dx2.codevEngine`, só com `dx2.codevAcp`), as conversas vão ao `makeAcpEngine`; depois, cada sessão vai a quem a abriu.",
        "O arranque: `agents_acp_start` com a linha do catálogo (`acpCommand`), o diálogo partilhado e a auditoria `agents.acp.start` antes e com o resultado — sem auditoria não corre. A sessão é `codev-acp:<corrida>`.",
        "O /backlog, o /project, o /debug, o /pricing e a arquitectura levam as ferramentas do dxtutor (`acpScopes` → `tools` do `agents_acp_start`): a app serve-as só a essa corrida (`src-tauri/src/acp_tools.rs`), o servidor `dxtutor` do agente (`mcp-serve`) passa-lhe as chamadas, e as instruções do comando seguem com o pedido.",
        "As `session/update` do `acp://event` viram eventos do Co-Dev (`domain/acp-engine.ts`: texto, raciocínio, ferramentas `acp_<kind>`, plano); os blocos vão à revisão do editor por `externalHunks`; o fim do turno é o `stopReason` do `agents_acp_prompt`.",
        "As perguntas do agente (`AskUserQuestion`, por `elicitation/create`) chegam pelo `codev-agent://elicit` e respondem-se no cartão (`ui/question-card.ts`): «Saltar» deixa-o continuar sem resposta e parar o turno cancela a pergunta.",
        "Uma permissão responde-se com a opção de uma vez (`allow_once`/`reject_once`); «sempre» nunca é a resposta do dxtutor (sem «uma vez», recusa e a conversa diz porquê).",
      ],
      tips: [
        "A conversa num agente da conta aparece na faixa dos Co-Devs, nas «Sessions» e na caixa «Precisa de ti» como as outras.",
        "«/retomar» devolve a conversa à issue em que estava: o que aceitares e o fim da issue contam para ela. Se a issue já não está no Project, a conversa continua sem issue e diz-to.",
        "«/retomar» mostra também as conversas com os agentes da conta desta pasta, com o nome do agente. A conversa fica guardada no programa dele; as de uma issue recomeçam pelo Project.",
        "O /backlog, o /project, o /debug, o /pricing e os pedidos de arquitectura correm neste agente, sem chave de API: as propostas aparecem na conversa ou no Studio, e o /debug usa o depurador do IDE à tua vista. Lançar um programa no depurador pergunta-te sempre.",
        "Com o «/plano» o agente só investiga: o dxtutor recusa cada edição e, no fim, pergunta-te com «Aprovar plano» e «Continuar a planear». Só depois de aprovares é que ele começa. Até lá, um comando que possa mudar alguma coisa é recusado e dito na conversa; os que só lêem continuam a perguntar-te.",
        "As imagens anexadas seguem com a mensagem, se o agente as aceitar; se não, a conversa diz que foi sem elas.",
        "Quando aceitas alterações de código, os testes e o lint do projecto correm no fim do turno, na sandbox do dxtutor (no Manual pergunta antes). Se falharem, o agente propõe uma correcção, uma só vez. Nada é desfeito.",
      ],
      limits: [
        "Só na app desktop, com uma pasta aberta. Sem pasta, o Co-Dev não cria o projecto sozinho nem responde pelo chat sem ferramentas (os dois pediam uma chave de API): diz que falta a pasta, com o botão «Abrir pasta…» (`accountFolder`, `reasonFor` em domain/engine-reason.ts).",
        "O programa do agente pode pedir a sua própria permissão antes de usar uma ferramenta do dxtutor, além da pergunta do dxtutor: são duas regras diferentes. Alguns programas também limitam o tempo de uma ferramenta: um projecto que demore muito a compilar pode passar esse limite no /debug.",
        "O «/reverter» não funciona nestas conversas, porque não têm pontos de restauro: diz-te que uses o Source Control, ou Ctrl+Z num bloco que aceitaste. O separador «Co-Dev run» diz o mesmo.",
        "Uma issue, na própria pasta ou na worktree dela, vai ao agente da conta só se o escolheres no papel Issues.",
        "O programa do agente corre fora da política, da sandbox e da redacção do dxtutor; os comandos que ele corre sozinho não passam pela revisão de blocos.",
        "O dxtutor não mede o uso do teu plano: o contador de custo não conta estas conversas.",
      ],
      covers: ["codev:engine-acp-toggle", "codev:cc-account"],
    },
    {
      title: "Quem faz cada papel: o Coder e o Planner num agente da tua conta",
      where: ["Definições › Agentes › Quem faz cada papel"],
      what:
        "Com o interruptor ligado e pelo menos um agente instalado, escolhes quem faz cada papel do Co-Dev: o Coder (as conversas) e o Planner (o /plano e o modo Plano). Assim podes planear com um agente da tua conta e escrever com o modelo com chave, ou o contrário, ou deixar os dois no mesmo agente.",
      howTo: [
        "Coder: «O modelo do chip» ou um agente instalado — é a mesma escolha que o chip do modelo, e o chip muda com ela.",
        "Planner: «O mesmo da conversa» (o que já era), «O modelo com chave de API», ou um agente instalado.",
        "Começa uma conversa nova com /plano (ou no modo Plano): corre no motor do Planner; as mensagens seguintes ficam nessa conversa.",
      ],
      flow: [
        "`domain/role-engines.ts`: `roleOf` dá o papel de um arranque (o `/plano` chega com `planning`); `engineForRole` dá o motor escolhido — `dx2.codevEngine` para o Coder, `dx2.codevPlanEngine` para o Planner.",
        "`routedGateway` (application/acp-engine.ts) chama-o em cada `start`; o /backlog, o /project, o /debug, o /pricing e a arquitectura seguem o papel do Coder.",
        "Antes de começar, `application/role-choice.ts` relê os agentes instalados e pergunta ao programa se entraste (`agents_check`); quando falta alguma coisa, ou o agente só o diz ao abrir a sessão, abre a lista com as alternativas. Fechá-la não começa nada.",
        "Desligar o interruptor esquece as escolhas dos quatro papéis.",
      ],
      tips: [
        "Se o agente de um papel não estiver instalado ou precisar que entres na conta, nada muda calado: ao começar, o dxtutor pergunta-te se queres instalá-lo ou entrar, usar outro agente, ou o modelo com chave. A resposta vale só para essa conversa.",
      ],
      limits: [
        "Vale para as conversas novas: um /plano numa conversa já aberta fica no motor dela.",
        "As revisões que a autonomia pede ficam no modelo com chave de API (as issues e o revisor têm papéis seus, abaixo).",
        "O «Fornecedor de cada papel», em Definições › Co-Dev, ainda não escolhe modelos: só mostra a cor e a estimativa de uso de cada papel.",
      ],
      covers: ["codev:engine-role-code", "codev:engine-role-plan"],
    },
    {
      title: "Uma issue do Project no agente da tua conta",
      where: ["Definições › Agentes › Quem faz cada papel › Issues"],
      what:
        "Escolhe o agente da tua conta que trabalha nas issues do Project (o ⚡ Agente), na própria pasta ou na worktree da issue. A conversa recebe o pedido que o IDE monta da issue; cada bloco que aceitas no editor fica ligado à issue, como com o modelo com chave, e entra nas alterações dela. Por omissão as issues ficam no modelo com chave.",
      howTo: [
        "Em «Issues», escolhe o agente instalado (ou «O modelo com chave de API» para voltar).",
        "No Project, começa a issue com o ⚡ Agente: a conversa abre nesse agente e o primeiro aviso diz em que issue trabalha.",
        "Quando acabar, move tu a issue para Review no Project: o agente da conta não o faz.",
      ],
      flow: [
        "`roleOf` dá o papel «issue» a um arranque com `issue`, numa worktree ou não; `engineForRole` só dá um agente escolhido para ele (`dx2.codevIssueEngine`).",
        "`agents_acp_start` recebe a issue; o `acp_host` guarda os blocos de cada revisão e, depois da linha da auditoria, grava os aceites como change sets da issue (`acp_audit::project_changes`, sessão `acp:<agente>`, decidido por `human`).",
        "Se a issue não os puder contar (sem base, um erro), o bloco fica escrito e a conversa diz porquê (`change_unlinked`).",
        "Numa worktree (G2b), a UI só pede `worktree: true` e o projecto: o `agents_acp_start` encontra a worktree da issue como o v2 (`issue_worktree`) e o agente corre lá; a auditoria, as reservas e a issue ficam na pasta aberta.",
        "Antes de mostrar os blocos de um ficheiro, a corrida reserva-o (`acp_audit::project_claims`, sessão `acp:<corrida>`): um ficheiro reservado por outra sessão aberta não muda, a linha da auditoria diz porquê e a conversa avisa (`claim_held`).",
        "Ao fechar, as reservas voltam e a worktree sai se estiver limpa e ninguém lá trabalhar (`acp_audit::project_close`, auditado como no v2); recomeçar a mesma issue fecha com `keepWorktree`.",
      ],
      tips: ["Sem chave de API, o ⚡ Agente de uma issue também começa, desde que o papel Issues tenha um agente da conta."],
      limits: [
        "Uma worktree com alterações por commitar fica ao fechar (a linha da auditoria diz quais); ao sair da app, as worktrees ficam todas.",
        "O agente da conta não tem as ferramentas do Co-Dev que fecham a issue, a bloqueiam com uma dúvida ou provam o TDD: isso fica contigo, no Project.",
        "Os comandos que o agente corre sozinho na shell dele não passam pela revisão de blocos nem contam para a issue.",
      ],
      covers: ["codev:engine-role-issue"],
    },
    {
      title: "Ditar na caixa de escrita",
      where: ["chat do Co-Dev › o microfone da caixa de escrita", "chat do Co-Dev › «/» › Língua do ditado…"],
      what:
        "Falas e o texto aparece na caixa, no sítio do cursor, por enviar. Na app a gravação e a transcrição correm no teu computador (whisper.cpp): o áudio não sai dele. No browser usa-se o reconhecimento de voz do próprio browser, se o tiver.",
      howTo: [
        "Clica no microfone e fala. Clica outra vez, ou carrega em Enter, para terminar: o texto entra na caixa e só segue quando o enviares.",
        "Esc deita fora a gravação.",
        "Se faltar instalar alguma coisa, a caixa diz o quê, com o comando de cada peça e um «Copiar». No macOS: `brew install whisper-cpp ffmpeg` e o modelo de voz.",
        "Na primeira vez o macOS pergunta se o dxtutor pode usar o microfone: permite.",
      ],
      flow: [
        "`dictation_start` arranca o gravador encontrado (`pw-record`, `parecord`, `arecord` ou `ffmpeg`) para um ficheiro temporário; `dictation_stop` pára-o, transcreve com o `whisper-cli` e apaga o ficheiro.",
        "Os programas procuram-se no `PATH` da tua shell de login, e no macOS também nas pastas do Homebrew.",
      ],
      tips: ["Por omissão o ditado é na língua da interface. Para falares noutra, escolhe-a em vez de «Automática»: em frases curtas a detecção falha.", "O microfone é o escolhido nas Definições do Sistema."],
      limits: [
        "Uma gravação com mais de 10 minutos é descartada.",
        "No macOS, sem permissão o microfone só dá silêncio: a caixa diz onde se permite, e é preciso voltar a abrir a app.",
        "No Windows a app não grava.",
      ],
      covers: ["codev:cc-mic", "codev:cc-note-copy", "codev:cc-note-close"],
    },
    {
      title: "O revisor independente no agente da tua conta",
      where: ["Definições › Agentes › Quem faz cada papel › Revisor"],
      what:
        "Escolhe o agente da tua conta que faz a revisão independente antes de integrar («Pedir revisão» no painel «Rever e integrar»), em vez do modelo com chave. A revisão é a mesma: as verificações obrigatórias correm primeiro, o agente recebe o mesmo pedido e responde critério a critério, com evidência; a evidência é verificada contra o candidato antes de ficar.",
      howTo: [
        "Em «Revisor», escolhe o agente instalado (ou «O modelo com chave de API» para voltar).",
        "No painel «Rever e integrar» da issue, «Pedir revisão»: a aprovação mostra, além das verificações, o comando exacto do agente que vai rever.",
        "No fim, a tabela do revisor mostra-o como `acp:<agente>`; o uso conta no teu plano e o dxtutor não lê tokens.",
      ],
      flow: [
        "`reviewerAgent` (domain/role-engines.ts) dá o agente escolhido (`dx2.codevReviewEngine`) se ainda estiver instalado; o `services.codevReview.reviewer()` junta-o como `account`.",
        "`codev_review_state` com `account` acrescenta ao plano a linha do revisor (`codev_review::account::plan_line`, o comando de `acp_host::reviewer_line`); `codev_review_request` com `account` só corre esse plano (`request_on_account`).",
        "Depois das verificações, o `acp_host::start_reviewer` corre o agente na worktree temporária SÓ de leitura: o anfitrião recusa ele mesmo cada escrita e cada permissão, auditadas, sem perguntar a ninguém; não recebe o servidor MCP.",
        "Sem a ferramenta `review_verdict`, o agente termina com o veredicto num bloco ```json (`account::verdict_json`); o `ReviewVerdictTool` verifica-o como ao modelo e o que não bate volta-lhe com o motivo, até três respostas (`account::review_by`).",
      ],
      tips: ["Se o agente não estiver instalado ou precisar que entres na conta, «Pedir revisão» pergunta-te primeiro quem revê desta vez."],
      limits: [
        "Só a revisão que tu pedes: as revisões que a autonomia (fase 5) pede continuam no modelo com chave, porque ninguém aprova o comando do agente no momento.",
        "Um agente que não chega a um veredicto válido em três respostas deixa a revisão «failed», como o modelo.",
      ],
      covers: ["codev:engine-role-review"],
    },
  ],
};
