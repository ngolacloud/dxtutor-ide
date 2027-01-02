<!-- GERADO por `npm run docs:notes` a partir de `ui-app/src/features/*/notes.ts`. Não edites à mão: edita as notas da feature e regenera. -->

# dxtutor IDE — notas para a documentação oficial

Notas de trabalho, acção a acção: o que faz, como usar, o fluxo por dentro, dicas e limites. São a base da documentação oficial do dxtutor-ide e mantêm-se em dia sozinhas: cada feature descreve as suas acções em `ui-app/src/features/<feature>/notes.ts`, o teste `ui-app/tests/notes.docs.test.ts` falha se uma acção da interface não tiver nota ou se este ficheiro estiver desactualizado, e `npm run docs:notes` regenera-o.

## Índice

- [Co-Dev: o assistente escreve no editor e mostra quem está a trabalhar](#co-dev-o-assistente-escreve-no-editor-e-mostra-quem-esta-a-trabalhar) — 28 acções
- [Rever e integrar (a porta de integração do Multi Co-Dev)](#rever-e-integrar-a-porta-de-integracao-do-multi-co-dev) — 9 acções
- [Explain · Code review · Under the hood](#explain-code-review-under-the-hood) — 10 acções
- [Quadro (backlog, sprints e kanban)](#quadro-backlog-sprints-e-kanban) — 3 acções
- [Project](#project) — 21 acções
- [Testes](#testes) — 7 acções
- [Servidor de linguagem (LSP)](#servidor-de-linguagem-lsp) — 14 acções
- [Escrever código: pares, aspas e indentação automáticos](#escrever-codigo-pares-aspas-e-indentacao-automaticos) — 1 acção
- [Protecção de dados — nenhum segredo sai da máquina](#proteccao-de-dados-nenhum-segredo-sai-da-maquina) — 5 acções
- [Ops — infraestrutura, Kubernetes, runbooks e evidências](#ops-infraestrutura-kubernetes-runbooks-e-evidencias) — 12 acções
- [Platform — a minha fila, revisão de PR de infra e incidentes](#platform-a-minha-fila-revisao-de-pr-de-infra-e-incidentes) — 3 acções
- [Vault — segredos, sessão e credenciais dinâmicas](#vault-segredos-sessao-e-credenciais-dinamicas) — 3 acções
- [Deploy guiado — staging e produção](#deploy-guiado-staging-e-producao) — 6 acções
- [Learning Track](#learning-track) — 11 acções
- [Novo projecto: um projecto completo a partir dos templates do Delonix](#novo-projecto-um-projecto-completo-a-partir-dos-templates-do-delonix) — 2 acções
- [RUN: correr o projecto como ele diz que corre](#run-correr-o-projecto-como-ele-diz-que-corre) — 5 acções
- [A barra de título: minimizar, maximizar, fechar, arrastar e redimensionar](#a-barra-de-titulo-minimizar-maximizar-fechar-arrastar-e-redimensionar) — 2 acções
- [Personalizar o layout: o que a moldura mostra e onde fica cada parte](#personalizar-o-layout-o-que-a-moldura-mostra-e-onde-fica-cada-parte) — 4 acções
- [Terminal e painel inferior](#terminal-e-painel-inferior) — 3 acções
- [Botão direito numa pasta do explorador: o fluxo do projecto à mão](#botao-direito-numa-pasta-do-explorador-o-fluxo-do-projecto-a-mao) — 2 acções
- [Agentes externos: outras CLIs de código ao lado do Co-Dev](#agentes-externos-outras-clis-de-codigo-ao-lado-do-co-dev) — 5 acções
- [Sessões: projectos, worktrees, conversas do Co-Dev e agentes num só sítio](#sessoes-projectos-worktrees-conversas-do-co-dev-e-agentes-num-so-sitio) — 2 acções
- [Pré-visualização: a página do teu servidor ao lado do código](#pre-visualizacao-a-pagina-do-teu-servidor-ao-lado-do-codigo) — 3 acções
- [Quotas dos fornecedores na barra de estado](#quotas-dos-fornecedores-na-barra-de-estado) — 1 acção
- [Actualizações do dxtutor IDE](#actualizacoes-do-dxtutor-ide) — 1 acção
- [Worktrees prontas a usar: o que cada worktree nova recebe](#worktrees-prontas-a-usar-o-que-cada-worktree-nova-recebe) — 3 acções
- [A caixa «Precisa de ti»](#a-caixa-precisa-de-ti) — 2 acções
- [Agentes agendados: o Co-Dev a trabalhar sozinho, a horas certas](#agentes-agendados-o-co-dev-a-trabalhar-sozinho-a-horas-certas) — 3 acções
- [Workflow dos agentes: a ordem em que os agentes trabalham no projecto, desenhada a partir de um pedido](#workflow-dos-agentes-a-ordem-em-que-os-agentes-trabalham-no-projecto-desenhada-a-partir-de-um-pedido) — 2 acções
- [Agentes: custo e qualidade: o que cada agente e modelo gastou, e quanto do trabalho dele teve de ser refeito](#agentes-custo-e-qualidade-o-que-cada-agente-e-modelo-gastou-e-quanto-do-trabalho-dele-teve-de-ser-refeito) — 1 acção
- [Paleta de salto: ir de uma vez para uma conversa, um agente, um separador, uma worktree ou um projecto](#paleta-de-salto-ir-de-uma-vez-para-uma-conversa-um-agente-um-separador-uma-worktree-ou-um-projecto) — 1 acção
- [Ajuda: a documentação e os atalhos dentro da app](#ajuda-a-documentacao-e-os-atalhos-dentro-da-app) — 3 acções
- [Run and Debug: ver e mudar os valores com o programa parado](#run-and-debug-ver-e-mudar-os-valores-com-o-programa-parado) — 4 acções

---

## Co-Dev: o assistente escreve no editor e mostra quem está a trabalhar

Quando o Co-Dev cria ou edita código, escreve-o no próprio editor: abre o ficheiro, escreve só as linhas que mudam, no sítio delas (as antigas riscadas, as novas a aparecer), e no fim aceitas ou rejeitas cada bloco com as diferenças à vista. Nada fica no ficheiro sem o teu «Aceitar».

<sub>Código: `ui-app/src/features/codev/application/codev-sessions.ts`, `ui-app/src/features/codev/ui/session-view.ts`, `ui-app/src/features/codev/ui/codevs-view.ts`, `ui-app/src/features/codev/domain/scope-overlap.ts`, `ui-app/src/features/codev/domain/agent-map.ts`, `ui-app/src/features/codev/application/agent-map.ts`, `ui-app/src/features/codev/ui/agent-map-view.ts`, `ui-app/src/features/codev/application/hunk-review.ts`, `ui-app/src/features/codev/application/local-proposals.ts`, `ui-app/src/features/codev/domain/proposal.ts`, `crates/tutor-agent/src/hunks.rs`, `ui-app/src/features/codev/domain/backlog.ts`, `ui-app/src/features/codev/ui/backlog-view.ts`, `src-tauri/src/backlog.rs`, `crates/tutor-board/src/project/backlog.rs`, `ui-app/src/platform/desktop/gateway.ts`, `crates/tutor-llm/src/gateway.rs`, `crates/tutor-board/src/project/spec.rs`, `crates/tutor-board/src/project/reverse.rs`, `src-tauri/src/ide_tool.rs`, `src-tauri/src/debug_tool.rs`, `crates/tutor-eval/src/dapprobe.rs`, `ui-app/src/features/codev/domain/debug.ts`, `src-tauri/src/pricing_tool.rs`, `crates/tutor-board/src/project/pricing.rs`, `ui-app/src/features/codev/domain/pricing-command.ts`, `ui-app/src/features/codev/domain/turn-diff.ts`, `ui-app/src/features/codev/ui/turn-diff-panel.ts`, `crates/tutor-agent/src/checkpoint.rs`, `ui-app/src/features/comments/domain/diff-comment.ts`, `ui-app/src/features/comments/application/diff-comments.ts`, `ui-app/src/features/comments/ui/diff-hooks.ts`, `ui-app/src/features/comments/ui/diff-view.ts`, `ui-app/src/app/drag.ts`, `ui-app/src/features/codev/ui/composer.ts`, `ui-app/src/features/codev/domain/engine-reason.ts`, `ui-app/src/features/codev/domain/auto-project.ts`, `ui-app/src/features/codev/application/auto-project.ts`, `src-tauri/src/codev_project.rs` · revisto em 2026-12-31</sub>

| Acção | Onde |
|---|---|
| [Especificar antes do código (/spec)](#especificar-antes-do-codigo-spec) | chat do Co-Dev › «/spec …» (ou o menu «/» › Especificar antes do código) |
| [Especificar o código que já existe (/reverse)](#especificar-o-codigo-que-ja-existe-reverse) | chat do Co-Dev › «/reverse …» (ou o menu «/» › Especificar o código que já existe) |
| [Ver o que um turno do Co-Dev mudou («N ficheiros alterados · Ver diferenças»)](#ver-o-que-um-turno-do-co-dev-mudou-n-ficheiros-alterados-ver-diferencas) | chat do Co-Dev › no fim da resposta de um turno que mudou ficheiros · à direita do editor › o painel «Turno do Co-Dev» |
| [Encontrar a causa de um bug no depurador real (/debug)](#encontrar-a-causa-de-um-bug-no-depurador-real-debug) | chat do Co-Dev › «/debug …» (ou o menu «/» › Depurar um bug) · Run and Debug, com o programa parado › «Co-Dev, investiga daqui» (também no cartão de um panic) |
| [Estimar o custo e o preço do software (/pricing)](#estimar-o-custo-e-o-preco-do-software-pricing) | chat do Co-Dev › «/pricing …» (ou o menu «/» › Estimar o custo e o preço do software) |
| [Gerar o backlog e criar o Project (/backlog e /project)](#gerar-o-backlog-e-criar-o-project-backlog-e-project) | chat do Co-Dev › «/backlog …» e «/project …» (ou o menu «/» › Gerar o backlog do projecto) · Studio › «Generate backlog & delegate →» |
| [Rever as mudanças no editor, bloco a bloco](#rever-as-mudancas-no-editor-bloco-a-bloco) | editor › barra de cada bloco (✓ Aceitar / ✗ Rejeitar / Explicar) · chat do Co-Dev › Aceitar tudo / Rejeitar tudo |
| [Mapa de agentes](#mapa-de-agentes) | chat do Co-Dev › barra do compositor › chip «● N agentes» |
| [Vários Co-Devs ao mesmo tempo (a faixa «Co-Devs»)](#varios-co-devs-ao-mesmo-tempo-a-faixa-co-devs) | Project › painel da issue › «Work on it with Co-Dev» · chat do Co-Dev › faixa «Co-Devs» por cima da conversa · mapa de agentes › detalhe de uma sessão › «Ver no chat» |
| [Uma worktree por Co-Dev e os ficheiros reservados](#uma-worktree-por-co-dev-e-os-ficheiros-reservados) | Project › painel da issue › «Work on it with Co-Dev» (com outro Co-Dev aberto) · chat do Co-Dev › faixa «Co-Devs» › ☰ «Ficheiros», ✓ «Commit», ⌫ «Limpar» · chat do Co-Dev › barra da revisão de hunks (o ramo, «Ver no editor») |
| [Definições](#definicoes) | roda dentada da barra de actividade · Ctrl+, · menu Help › Keyboard Shortcuts (abre nos Atalhos) |
| [Custo e desempenho do Co-Dev](#custo-e-desempenho-do-co-dev) | Definições › Custo e desempenho · separador «Agentes: custo e qualidade» › «Definições de custo e desempenho» |
| [Usar o gateway de IA da organização](#usar-o-gateway-de-ia-da-organizacao) | Definições › Modelos › «Gateway de IA da organização» e o cartão «Gateway» · chat do Co-Dev › lista de modelos (com o Gateway activo, as rotas) |
| [Análise de integridade das skills, comandos, hooks e MCP do projecto](#analise-de-integridade-das-skills-comandos-hooks-e-mcp-do-projecto) | separador «Co-Dev run» › «MCP and hooks» › «Análise de integridade» · chat do Co-Dev › «/comandos» (diz o que está retido e o que tem achados) |
| [Servidores MCP remotos: entrar com OAuth e rever ferramentas que mudaram](#servidores-mcp-remotos-entrar-com-oauth-e-rever-ferramentas-que-mudaram) | separador «Co-Dev run» › «MCP and hooks» (as linhas de cada servidor remoto ou com ferramentas à espera) · chat do Co-Dev › «/comandos» (diz quais precisam de atenção) |
| [Instalar plugins (skills, comandos e agentes de outros)](#instalar-plugins-skills-comandos-e-agentes-de-outros) | Co-Dev › separador «Co-Dev run» › Plugins |
| [Perguntar ao Co-Dev a partir do painel Infra](#perguntar-ao-co-dev-a-partir-do-painel-infra) | pane Infra › Local › Run › «Perguntar ao Co-Dev» (quando o RUN correu mal) · pane Infra › Ambientes › o ícone do Co-Dev de um ambiente e o de um workload que caiu · pane Infra › «Propor» na linha do que falta (dev container, Compose, manifestos, .dxtutor/deploy.json, runbooks, SLO) · pane Infra › no fim › «Rever a infraestrutura» |
| [Comentar linhas de um diff para o Co-Dev](#comentar-linhas-de-um-diff-para-o-co-dev) | painel «Diferenças do turno» ao lado do editor (o «Ver diferenças» do fim de um turno) › passar o ponteiro numa linha · separador de diferenças do editor (HEAD ↔ área de trabalho, ou uma proposta) › passar o ponteiro numa linha |
| [Mencionar com «@»: símbolo, teste, issue, commit ou terminal](#mencionar-com-simbolo-teste-issue-commit-ou-terminal) | compositor do Co-Dev › escrever «@» · compositor do Co-Dev › «+» › «Mencionar símbolo, teste, issue, commit ou terminal» |
| [Os comandos com «/» na caixa de escrita](#os-comandos-com-na-caixa-de-escrita) | chat do Co-Dev › caixa de escrita › «/» no início · chat do Co-Dev › o botão «/» da barra |
| [O modelo e o esforço do agente da tua conta](#o-modelo-e-o-esforco-do-agente-da-tua-conta) | chat do Co-Dev › o modelo, na barra da caixa de escrita › a secção do agente escolhido |
| [Arrastar ficheiros e pastas para o compositor](#arrastar-ficheiros-e-pastas-para-o-compositor) | explorador › arrastar um ficheiro ou uma pasta › largar no compositor do Co-Dev |
| [O Co-Dev cria e abre a pasta do projecto, e diz quando trabalha sem ferramentas](#o-co-dev-cria-e-abre-a-pasta-do-projecto-e-diz-quando-trabalha-sem-ferramentas) | chat do Co-Dev, sem pasta aberta › um pedido de código («cria um CLI em Rust que…») ou um «/backlog», «/spec», «/plano», «/pricing» · chat do Co-Dev › o cartão com a razão › «Escolher modelo», «Usar o agente», «Abrir pasta…» · Definições › Co-Dev › Pasta dos projectos do Co-Dev › «Mudar…» / «Usar a por omissão» |
| [O Co-Dev num agente da tua conta (experimental)](#o-co-dev-num-agente-da-tua-conta-experimental) | Definições › Agentes › «Permitir os agentes da minha conta» · compositor do Co-Dev › chip do modelo › A tua conta (experimental) › o agente instalado · faixa «Agentes» › + Agente › o agente › No chat do Co-Dev |
| [Quem faz cada papel: o Coder e o Planner num agente da tua conta](#quem-faz-cada-papel-o-coder-e-o-planner-num-agente-da-tua-conta) | Definições › Agentes › Quem faz cada papel |
| [Uma issue do Project no agente da tua conta](#uma-issue-do-project-no-agente-da-tua-conta) | Definições › Agentes › Quem faz cada papel › Issues |
| [Ditar na caixa de escrita](#ditar-na-caixa-de-escrita) | chat do Co-Dev › o microfone da caixa de escrita · chat do Co-Dev › «/» › Língua do ditado… |
| [O revisor independente no agente da tua conta](#o-revisor-independente-no-agente-da-tua-conta) | Definições › Agentes › Quem faz cada papel › Revisor |

### Especificar antes do código (/spec)

**Onde:** chat do Co-Dev › «/spec …» (ou o menu «/» › Especificar antes do código)

O «/spec» pede ao Co-Dev a especificação do projecto antes de qualquer código: primeiro pergunta-te o que só tu sabes (mercado, moeda, público, venda única ou assinatura, onde corre, dados pessoais e a lei que se aplica, metas de qualidade) e depois escreve os requisitos funcionais (RF), as regras de negócio (RN), os requisitos de qualidade (RNF, pela ISO/IEC 25010, com métrica e verificação), as restrições (RT) e as decisões (ADR). Tudo fica em ficheiros do projecto, revistos como código: docs/spec e docs/adr.

**Como usar**

1. Abre a pasta do projecto e escreve no chat «/spec» seguido do que o produto é, p.ex. «/spec uma loja online para lojas pequenas».
2. Responde às perguntas que o Co-Dev fizer, numa só mensagem. O que ficar sem resposta fica com «?» e aparece como lacuna.
3. Revê os ficheiros que ele escreve no editor (docs/spec/README.md, requirements.md, business-rules.md, quality.md, constraints.md e os ADR em docs/adr).
4. No fim, «/backlog» transforma os requisitos em issues, cada uma a dizer o RF que implementa.

**Fluxo (por dentro)**

1. O pedido é a skill embutida `spec` (um `.dxtutor/commands/spec.md` substitui-a). As perguntas vão numa só chamada `ask_human`; o Co-Dev pára até responderes.
2. As regras da especificação vivem no Rust (`tutor_board::project::spec`): ids únicos e no ficheiro certo, referências que existem, critérios em Dado/Quando/Então, prioridade MoSCoW, característica ISO/IEC 25010 com métrica e verificação, ADR com estado e as três secções. O que falta e só tu sabes é uma «lacuna» (gap), nunca um palpite.
3. Desde o conjunto de ferramentas 20, a ferramenta `ide` lê a especificação: `spec.check` (erros e lacunas), `spec.show` e `spec.trace` — de um ficheiro, os requisitos que ele implementa, as regras que seguem, os OUTROS requisitos que seguem as mesmas regras (onde uma mudança pode partir algo), os ADR e as issues do Project que os nomeiam.

**Dicas**

- Dois requisitos que seguem a mesma regra devem nomeá-la os dois: é assim que mexer no registo de produtos mostra que as vendas podem partir.
- Um ADR nasce «Proposto»; só uma pessoa o aceita.

**Limites**

- Só na app desktop, com uma pasta aberta e um provedor com agente. Uma conversa anterior ao conjunto 20 não tem as acções `spec.*`: começa uma nova.

<sub>Cobre: `codev:slash-spec`, `ide:spec.check`, `ide:spec.show`, `ide:spec.trace`</sub>

### Especificar o código que já existe (/reverse)

**Onde:** chat do Co-Dev › «/reverse …» (ou o menu «/» › Especificar o código que já existe)

O «/reverse» escreve a especificação de um projecto que já tem código, a partir do próprio código: o produto e o contexto, um documento por módulo, as regras de negócio e os requisitos (cada um com os ficheiros onde vive), a arquitectura em diagramas Mermaid (contexto e contentores) e os requisitos de qualidade, restrições e decisões que o código mostra. Só escreve documentos (docs/spec, docs/spec/modules, docs/adr); nunca mexe no código.

**Como usar**

1. Abre a pasta do projecto e escreve no chat «/reverse», opcionalmente com o que o produto é, p.ex. «/reverse a aplicação de facturação».
2. Na primeira vez o Co-Dev mostra o plano — os módulos, as fases e o custo estimado do que falta, por modelo — e pergunta se continua, que módulos deixar de fora e o que só tu sabes (mercado, moeda, público, dados pessoais e a lei).
3. Cada «/reverse» faz UMA fase e pára: revê no editor o que ele escreveu e escreve «/reverse» outra vez para a fase seguinte (contexto → módulos → regras e requisitos → arquitectura → qualidade e decisões → revisão).
4. O que ele só deduziu fica «Confiança: inferida» e aparece como lacuna até tu o confirmares (mudar para «confirmada»).

**Fluxo (por dentro)**

1. O pedido é a skill embutida `reverse` (um `.dxtutor/commands/reverse.md` substitui-a). Ao expandi-lo, o anfitrião junta o plano calculado da pasta (`tutor_board::project::reverse::plan`, puro): os módulos (pastas, divididas até cada uma se poder ler de uma vez), as fases, as já feitas e a estimativa de tokens e dólares.
2. As fases feitas deduzem-se dos documentos que já existem: parar a meio e voltar a escrever «/reverse» continua onde ficou, sem estado guardado à parte.
3. A fase de revisão corre o `spec.check` da especificação (conjunto 20); cada item inferido é uma lacuna (`INFERRED`). O diagrama de `docs/spec/architecture.md` abre-se no Studio de arquitectura (importa o Mermaid de um .md).

**Dicas**

- Num projecto grande, a fase dos módulos pode precisar de vários «/reverse»: o plano diz quantos faltam.
- Os ADR nascem «Proposto»; só uma pessoa os aceita.

**Limites**

- Só na app desktop, com uma pasta aberta e um provedor com agente. A estimativa é um intervalo, não uma promessa.

<sub>Cobre: `codev:slash-reverse`</sub>

### Ver o que um turno do Co-Dev mudou («N ficheiros alterados · Ver diferenças»)

**Onde:** chat do Co-Dev › no fim da resposta de um turno que mudou ficheiros · à direita do editor › o painel «Turno do Co-Dev»

Quando um turno do Co-Dev muda ficheiros, a resposta acaba com uma linha que diz quantos ficheiros mudaram e quantas linhas entraram e saíram. «Ver diferenças» abre, à direita do editor, a lista desses ficheiros e as diferenças do escolhido, com o número da linha de antes e de depois; «Lado a lado» abre o ficheiro inteiro, antes e depois, numa tab do editor.

**Como usar**

1. Pede ao Co-Dev uma alteração e aceita os blocos no editor.
2. No fim do turno, carrega em «Ver diferenças» na linha do resumo.
3. Escolhe um ficheiro na lista para ver as linhas que mudaram; «Lado a lado» para o ver inteiro; × fecha o painel e o editor volta à largura toda.

**Fluxo (por dentro)**

1. Antes da primeira alteração de cada turno o IDE tira um checkpoint dos ficheiros (`refs/dxtutor/cp/…`); no fim do turno (depois da validação do modo Automático, que pode ter desfeito alguma) escreve a árvore de trabalho como um objecto git e compara-os: o evento `turn_diff` leva os ficheiros (criado, alterado, apagado) e as linhas de cada um.
2. O diff de um ficheiro pede-se só quando o escolhes (`codev_agent_turn_file`): o patch e as duas versões, sempre entre o checkpoint e a árvore desse turno — um turno seguinte que mude os mesmos ficheiros não mexe nas diferenças deste.
3. Um turno parado continua a dar a barra «Manter / Descartar» em vez do resumo.
4. Num agente da tua conta (ADR-0010 A2e) é o `acp_host` que escreve a árvore de trabalho quando o pedido sai e quando ele acaba (`acp_turn.rs`), sem referência no git; o Co-Dev pede o resultado quando o `agents_acp_prompt` responde (`agents_acp_turn_diff`) e cada ficheiro quando o escolhes (`agents_acp_turn_file`).

**Dicas**

- Num turno com muitos ficheiros a lista mostra até 300 e diz quantos ficaram de fora.
- O índice do git e os teus ramos não mudam: o checkpoint e a árvore do turno ficam em referências escondidas.

**Limites**

- Só na app desktop e numa pasta com git (sem git não há checkpoints). Ficheiros binários aparecem na lista sem linhas; um ficheiro com mais de 512 KB não abre lado a lado.
- As diferenças são as da pasta entre o início e o fim do turno: uma mudança tua num ficheiro, feita enquanto o turno corria, também aparece.
- Num agente da tua conta o resumo aparece também num turno parado ou falhado, mas não há «Manter / Descartar» nem volta atrás: para desfazer, usa o Source Control. Um ficheiro que o git ignora não aparece, e as diferenças de uma conversa já fechada deixam de abrir.

<sub>Cobre: `codev:turn-diff`, `codev_agent_turn_file`, `agents_acp_turn_diff`, `agents_acp_turn_file`</sub>

### Encontrar a causa de um bug no depurador real (/debug)

**Onde:** chat do Co-Dev › «/debug …» (ou o menu «/» › Depurar um bug) · Run and Debug, com o programa parado › «Co-Dev, investiga daqui» (também no cartão de um panic)

O «/debug» pede ao Co-Dev a causa de um bug com provas, não com palpites: primeiro reproduz o erro (um teste que falha), depois escreve duas ou três hipóteses e prova-as no depurador real — corre o programa ou um teste Rust, pára nos breakpoints que escolhe e lê a pilha, as variáveis e expressões —, diz a causa com a prova, corrige no editor só as linhas que mudam, com um teste que falhava e agora passa, e corre os testes todos.

**Como usar**

1. Abre a pasta do projecto e escreve no chat «/debug» seguido do sintoma, p.ex. «/debug o total do carrinho sai errado com 3 itens».
2. Já estás a depurar com o F5? Numa paragem ou num panic, carrega em «Co-Dev, investiga daqui»: ele pega na sessão que tens aberta, sem lançar outra, numa conversa nova (a que tinhas à vista fica como estava).
3. Segue o trabalho no painel Run and Debug e no editor: o Co-Dev conduz a sessão do F5 que tu vês, e podes tomar conta a qualquer momento.
4. Aprova cada arranque: o programa corre fora da sandbox, com o teu ambiente, por isso pergunta sempre, em todos os modos. No modo Manual aprovas também cada passo.
5. Revê a correcção no editor e aceita ou rejeita cada bloco.
6. Aprova o novo arranque: o Co-Dev volta a lançar o mesmo teste com o código corrigido e confirma que o valor errado ficou certo.
7. No fim, «Ver diferenças» mostra o que mudou e, em «N passos de depuração», o que o Co-Dev fez no depurador.

**Fluxo (por dentro)**

1. O pedido é a skill embutida `debug` (um `.dxtutor/commands/debug.md` substitui-a); abre sempre uma conversa nova, de depuração, que leva a ferramenta `debugger` (na app desktop) ou, sem janela e nas conversas antigas, a `debug` — as outras conversas não as têm.
2. O `debugger` corre cada acção pelas funções dos botões do Run and Debug (ADR-0020). Um `start` do mesmo teste ou alvo, com a sessão do próprio Co-Dev aberta, fecha-a, reconstrói e relança; os breakpoints que ele pôs seguem a linha deles se a correcção a deslocou, e cada `eval` repetido na mesma função volta com o valor da corrida anterior. A tua sessão só é fechada por ele se lha entregares com «investiga daqui», e só para relançar o mesmo teste ou programa depois da correcção (tu aprovas o arranque); os teus breakpoints não se mexem.
3. Com a `debug`, cada chamada é uma corrida (`tutor_eval::dapprobe`): o lldb-dap arranca DENTRO da sandbox da sessão (o disco só de leitura menos o projecto, sem rede, as credenciais escondidas), põe os breakpoints (com condição ou contagem; `rust_panic` pára onde começa um panic), corre e, em cada paragem até `max_stops`, guarda a pilha, as variáveis (um nível) e as expressões; no fim termina o programa. Passado o tempo (60 s por omissão), ou se cancelares, termina-o também.
4. Um teste Rust escolhe-se pelo nome: a ferramenta constrói os binários de teste (`cargo test --no-run`, também na sandbox) e corre só esse teste. Numa paragem fora do projecto (um panic na biblioteca), as variáveis lêem-se no primeiro frame do projecto.

**Dicas**

- Quanto mais preciso o sintoma (o que fizeste, o que esperavas, o que saiu), mais depressa o Co-Dev o reproduz.
- As expressões usam a sintaxe do lldb, à C: uma fatia ou um Vec do Rust lê-se com `v.data_ptr[0]` e `v.length`.

**Limites**

- Só na app desktop, com uma pasta aberta, um provedor com agente e o lldb-dap instalado (o Co-Dev diz se falta e usa prints num teste). Uma conversa anterior ao conjunto 22 não tem a ferramenta: o «/debug» abre sempre uma nova.
- «Investiga daqui» num processo a que te anexaste, ou numa gravação do rr, serve para investigar: o Co-Dev não os relança, e prova a correcção com um teste.
- Sem bubblewrap (macOS, Windows) a corrida não tem sandbox, e o resultado di-lo.

<sub>Cobre: `codev:slash-debug`, `tool:debug`, `tool:debugger`, `dbg-investigate`</sub>

### Estimar o custo e o preço do software (/pricing)

**Onde:** chat do Co-Dev › «/pricing …» (ou o menu «/» › Estimar o custo e o preço do software)

O «/pricing» pede ao Co-Dev quanto custa fazer este software e quanto cobrar por ele, sem números inventados: mede a pasta (os requisitos da especificação, os pontos e a velocidade do Project, as linhas de código), faz-te as perguntas que faltam de uma vez (quem paga, o mercado e a moeda, como se vende, as taxas da equipa, a margem, o imposto, os custos mensais), pesquisa na web só o que não deste — marcado como pesquisa, com a página e a data —, e escreve a estimativa em docs/pricing/estimate.md: o âmbito, a tabela de pressupostos com a fonte de cada número, o esforço, a duração, o custo, o preço com e sem imposto, uma assinatura se for o caso, os riscos e uma proposta de preço.

**Como usar**

1. Abre a pasta do projecto e escreve no chat «/pricing» seguido do contexto, p.ex. «/pricing loja online para clientes em Luanda, venda única».
2. Responde às perguntas do Co-Dev (as que não souberes, ele diz o que vai supor).
3. Revê o docs/pricing/estimate.md no editor e aceita-o; os pressupostos marcados «suposição» são os que tens de confirmar.

**Fluxo (por dentro)**

1. O pedido é a skill embutida `pricing` (um `.dxtutor/commands/pricing.md` substitui-a); abre sempre uma conversa nova, de preço, que leva a ferramenta `pricing` (conjunto 23) — as outras conversas não a têm.
2. A ferramenta só lê: `facts` mede a especificação, o Project (nunca o cria) e o código; `estimate` faz a conta (horas por ponto em três valores pelo PERT, ou a partir da velocidade da equipa; taxa média pelas partes de cada papel; contingência; margem sobre o preço: preço = custo ÷ (1 − margem); imposto; custos extra e mensais; assinatura por cliente e por mês) e devolve baixo / esperado / alto com as fórmulas; `check` confirma que cada linha da tabela de pressupostos diz a fonte: medido, pessoa, pesquisa <URL> <AAAA-MM-DD> ou suposição.
3. As regras vivem no Rust (`tutor_board::project::pricing`): o modelo nunca faz a conta, copia-a; uma pesquisa sem página ou sem data, ou com mais de um ano, é apontada.

**Dicas**

- Com sprints fechados, a estimativa usa a velocidade da tua equipa — é mais fiel do que horas por ponto adivinhadas.
- Pede outra versão no mesmo chat («e com 3 pessoas?», «e em assinatura a 12 meses?»): a conta é refeita pelo IDE.

**Limites**

- Só na app desktop, com uma pasta aberta e um provedor com agente. Sem Project, o tamanho vem da especificação ou de ti.
- A pesquisa na web pergunta-te antes de ler um domínio que o projecto não confia. O resultado é uma estimativa: as suposições contam.

<sub>Cobre: `codev:slash-pricing`, `tool:pricing`</sub>

### Gerar o backlog e criar o Project (/backlog e /project)

**Onde:** chat do Co-Dev › «/backlog …» e «/project …» (ou o menu «/» › Gerar o backlog do projecto) · Studio › «Generate backlog & delegate →»

O «/backlog» pede ao Co-Dev o backlog da pasta aberta: ele lê o código, o README e o desenho do Studio, e propõe épicos e issues, cada uma com a história, critérios em Dado/Quando/Então, os ficheiros onde mexe (ou que cria) e as dependências. O backlog fica em .dxtutor/backlog.json e aparece no chat. O «/project» transforma-o no Project da pasta: método, duração das iterações e sprints (as dependências primeiro); só é criado quando carregas em «Criar o Project» e confirmas.

**Como usar**

1. Abre a pasta do projecto (pode estar vazia) e escreve no chat «/backlog» seguido do contexto, p.ex. «/backlog uma loja com encomendas e pagamentos». No Studio, «Generate backlog & delegate →» faz o mesmo com os componentes do desenho.
2. Revê o backlog no cartão (ou em .dxtutor/backlog.json, que podes editar).
3. Escreve «/project» com o método e a capacidade, p.ex. «/project scrum, sprints de 2 semanas, 20 pontos», e revê o plano.
4. Carrega em «Criar o Project» (ou «Criar e aprovar Ready») e confirma no diálogo. As issues prontas ficam com «Trabalhar … com o Co-Dev», que implementa cada uma nos ficheiros do seu âmbito.
5. Num projecto que já tem código, o Co-Dev separa o que já está construído (com a evidência: os ficheiros e os testes) do que falta. Deixa marcada a caixa «Criar as N já construídas directamente em Done» para as levar para Done; desmarcada, ficam em To do com a evidência na descrição.

**Fluxo (por dentro)**

1. O «/backlog» abre uma sessão de backlog do agente v2 (conjunto de ferramentas 11): só estas sessões têm `backlog_propose` e `project_propose`; o pedido é a skill embutida `backlog` (um `.dxtutor/commands/backlog.md` substitui-a).
2. `backlog_propose` valida o backlog com as regras do Project (no Rust): o que falta volta ao modelo, que corrige; o bom grava-se em `.dxtutor/backlog.json` e chega ao chat pelo evento `backlog://proposal`.
3. `project_propose` só lê o ficheiro e valida o plano; criar é o comando `project_create_from_backlog`, que confere que o ficheiro não mudou, regista no registo de auditoria e cria tudo numa só transacção.
4. Desde o conjunto 18, uma issue do rascunho pode trazer `done` (ficheiros, testes, nota): o `backlog_propose` confere na pasta que os ficheiros existem e que os testes são ficheiros de teste; ao criar com `done`, o store volta a conferir, marca os critérios e a DoD e move a issue para Done como «importada» (não conta no tempo de ciclo).

**Dicas**

- Uma issue cujo título o Project já tem não é criada outra vez: podes correr o «/project» de novo depois de acrescentar issues ao backlog.
- Um ficheiro do âmbito que ainda não existe vai no pedido da issue como «ainda não existe: cria-o».

**Limites**

- Só na app desktop, com uma pasta aberta e um provedor com agente.
- «Criar e aprovar Ready» é do Product Owner ou do Tech Lead (quando a equipa está definida) e só aprova as issues a que não falta mais nada; as que esperam por uma dependência ficam por aprovar.
- Levar as já construídas para Done também é do Product Owner ou do Tech Lead (quando a equipa está definida). Uma issue já construída nunca vai para uma sprint e só depende de outras já construídas.

<sub>Cobre: `codev-backlog:open`, `codev-backlog:next`, `codev-backlog:create`, `codev-backlog:create-ready`, `codev-backlog:project`, `codev-backlog:work`</sub>

### Rever as mudanças no editor, bloco a bloco

**Onde:** editor › barra de cada bloco (✓ Aceitar / ✗ Rejeitar / Explicar) · chat do Co-Dev › Aceitar tudo / Rejeitar tudo

Cada mudança que o Co-Dev propõe aparece no ficheiro como um bloco: as linhas que saem riscadas e as que entram escritas a seguir, a um ritmo legível. Aceitas ou rejeitas cada bloco; o que aceitas fica escrito, o resto não.

**Como usar**

1. Pede uma mudança ao Co-Dev (ou usa «Rever no editor» no painel Explain / Code review).
2. O ficheiro abre e o Co-Dev escreve cada bloco no sítio; podes acelerar, pausar ou continuar a editar o resto do ficheiro.
3. Em cada bloco: ✓ aceita, ✗ rejeita, «Explicar» pergunta porquê. Ctrl+Z desfaz o que aceitaste.
4. Com vários blocos, «Próximo bloco» leva-te ao próximo por decidir e contorna-o a laranja.
5. O editor acompanha a escrita. Se te afastares, fica onde estás até o Co-Dev passar ao bloco seguinte ou até carregares em «Voltar ao Co-Dev».

**Fluxo (por dentro)**

1. O agente v2 (desktop) manda as edições já por linhas (`edit`, `edit_lines`) e o backend emite as hunks (`hunk_start`/`chunk`/`end`/`review`).
2. Quem só tem o ficheiro inteiro — o chat ao vivo antigo em Manual/Assistido, o desktop sem ferramentas, o painel Explain / Code review — passa pelas propostas locais: o diff dá os blocos (só as linhas que mudam) e a mesma revisão de hunks mostra-os; no fim só os aceites são escritos e gravados.
3. Uma decisão sobre um bloco cujo sítio já mudou não se aplica (fica «desactualizado»).

**Dicas**

- Rejeitar um bloco não perde os outros: aceitas o que serve e pedes de novo o resto.

**Limites**

- Em modo Automático o agente v2 aplica sem esperar (e valida com os testes no fim do turno).

<sub>Cobre: `codev:hunk-accept`, `codev:hunk-reject`, `codev:hunk-next`, `codev:hunk-back`, `codev:local-proposal`</sub>

### Mapa de agentes

**Onde:** chat do Co-Dev › barra do compositor › chip «● N agentes»

O chip conta os agentes que estão a trabalhar agora; clicá-lo abre o mapa: a conversa num cartão à esquerda, ligada aos seus agentes à direita, cada um com o estado (verde a correr, cinzento concluído, vermelho falhou), o tempo e os tokens. Clicar num agente mostra o que lhe pediram, as ferramentas que correu, o relatório ou a última resposta, os tokens (entrada, saída, cache) e o custo quando o preço do modelo é conhecido.

**Como usar**

1. Pede ao Co-Dev uma investigação maior; ele lança sub-agentes (só leitura) e o chip passa a «● 2 agentes».
2. Clica no chip: o mapa abre com a sessão da conversa e os agentes dela.
3. Clica num agente para o detalhe; «Ver no chat» volta à conversa e «Abrir o Co-Dev run» mostra o turno passo a passo.
4. Fecha com ✕, Esc ou um clique fora do mapa.

**Fluxo (por dentro)**

1. O agente v2 (desktop) emite o progresso de cada sub-agente no mesmo evento do turno (`codev-agent://event`, `{kind: "subagent", call, step}`: arranque com o papel, cada ferramenta, os tokens acumulados); o relatório chega no resultado da chamada `task`.
2. O mapa ouve os eventos de TODAS as sessões (a conversa só segue a sua) e, ao abrir, pede as sessões abertas (`codev_agent_live`): numa sprint, cada Co-Dev de uma issue aparece como um agente, com os sub-agentes dele por baixo.
3. Os agentes que acabaram ficam no mapa até ao turno seguinte da sessão; o tempo dos que correm anda sozinho enquanto o mapa está aberto.

**Dicas**

- O custo usa a tabela de preços do Co-Dev; com um modelo fora dela o mapa mostra só os tokens.

**Limites**

- Só na app desktop (o agente v2): no browser o chip fica a zero e o mapa mostra só a conversa.
- O texto que um sub-agente vai escrevendo não aparece em tempo real: só as ferramentas, os tokens e, no fim, o relatório.

<sub>Cobre: `codev:agmap-open`, `codev:agmap-pick`, `codev:agmap-close`, `codev:agmap-chat`, `codev:agmap-run`</sub>

### Vários Co-Devs ao mesmo tempo (a faixa «Co-Devs»)

**Onde:** Project › painel da issue › «Work on it with Co-Dev» · chat do Co-Dev › faixa «Co-Devs» por cima da conversa · mapa de agentes › detalhe de uma sessão › «Ver no chat»

Cada issue que mandas ao Co-Dev tem a sua sessão: começar outra issue já não fecha a que está a correr. A faixa «Co-Devs» aparece quando há mais de uma sessão, com um cartão por Co-Dev («Co-Dev · DX-12», a trabalhar / parado / precisa da tua decisão, o tempo e os tokens); clicar num cartão mostra a conversa dele. Os hunks de um Co-Dev em segundo plano só se pintam no editor quando abres a conversa dele, e as tuas decisões vão sempre para a sessão que as propôs.

**Como usar**

1. No Project, abre uma issue Ready e carrega em «Work on it with Co-Dev»; depois faz o mesmo com outra issue.
2. A segunda abre noutra sessão e a faixa «Co-Devs» aparece; a primeira continua a trabalhar.
3. Numa pasta sem git, as duas trabalham na mesma árvore: se os âmbitos se cruzarem, a app diz em que ficheiros e pergunta se a issue espera — com «OK» ela fica na faixa («espera por DX-12») e começa sozinha quando esse Co-Dev fechar; com «Cancelar» não começa.
4. Clica num cartão para ver a conversa desse Co-Dev (e os hunks dele no editor); o ✕ fecha o Co-Dev (a sessão acaba) e o ✕ de uma issue à espera desiste de esperar.

**Fluxo (por dentro)**

1. A conversa é uma por sessão (`makeAgentChat`): a à vista escreve no chat e na barra de execução como sempre; as outras escrevem num transcript fora do ecrã e guardam a sua execução (o tempo, o «parar», a decisão pendente) até as abrires.
2. Num repositório git, cada Co-Dev a mais trabalha numa worktree própria (nota «Uma worktree por Co-Dev»); sem git, o comando `project_scope_overlap` (só leitura) compara o âmbito da issue nova com o de cada issue que tem uma sessão aberta, com a regra do plano paralelo — e, como todas trabalham na mesma árvore, a issue que choca (ou cuja verificação falha) não começa.
3. Fechar um Co-Dev liberta o âmbito dele: as issues à espera voltam a ser verificadas e as que já não chocam começam em segundo plano.

**Dicas**

- Com um só Co-Dev nada muda: não há faixa e a conversa é a de sempre.
- «Nova conversa» recomeça só a conversa à vista; os outros Co-Devs continuam.

**Limites**

- Uma issue segura o âmbito enquanto a sessão dela estiver aberta, mesmo parada: fecha-a (✕) quando acabares.
- O separador «Co-Dev run» e o `ctx` da barra de estado seguem a conversa à vista.
- O quadro Tasks antigo («Delegar») continua a usar a conversa à vista.
- Fase seguinte: o revisor e a porta de integração (fase 4).

<sub>Cobre: `codev:codevs-pick`, `codev:codevs-close`, `codev:codevs-unqueue`</sub>

### Uma worktree por Co-Dev e os ficheiros reservados

**Onde:** Project › painel da issue › «Work on it with Co-Dev» (com outro Co-Dev aberto) · chat do Co-Dev › faixa «Co-Devs» › ☰ «Ficheiros», ✓ «Commit», ⌫ «Limpar» · chat do Co-Dev › barra da revisão de hunks (o ramo, «Ver no editor»)

Quando já há um Co-Dev aberto, a issue seguinte trabalha numa worktree git própria, no ramo dela (`feature/dx-12-…`), numa pasta fora do projecto: os ficheiros dos dois nunca se misturam e a tua árvore de trabalho não muda. Cada Co-Dev reserva os ficheiros que escreve; se outro tentar escrever num ficheiro reservado, é recusado e sabe por quem. Por isso a sobreposição de âmbitos já não impede ninguém de começar: as reservas decidem.

**Como usar**

1. Com um Co-Dev a trabalhar, manda outra issue ao Co-Dev. Se o ramo da issue ainda não existe, escolhe de onde começa: o ramo actual, outro ramo local (para empilhar o trabalho por cima dele), um remoto ou uma tag (fechar a lista não começa nada).
2. Aparece o diálogo de aprovação com o comando exacto (`git -C … worktree add -b <ramo> -- <pasta> <commit>`), o que a worktree recebe do teu setup e de onde começa o ramo; aprova para ele começar (recusar fica registado e a issue não começa).
3. Enquanto a worktree é criada, um cartão no canto inferior direito mostra cada passo; continuas a trabalhar. Se um passo falha, o cartão mostra o erro: «Tentar outra vez» corre o mesmo comando aprovado, «Cancelar» não começa a issue.
4. Na faixa «Co-Devs», o cartão dele mostra o ramo (⎇) e quantos ficheiros reservou (passa o rato para ver quais).
5. ☰ «Ficheiros» lista o que ele mudou na worktree; escolher um abre-o só de leitura, ao lado de como estava quando o ramo saiu.
6. Os hunks dele não se pintam no editor (são de outra árvore): revê-os na conversa — «Aceitar todas»/«Rejeitar todas» — e «Ver no editor» mostra a proposta só de leitura.
7. ✓ «Commit» pede a mensagem e commita tudo o que a worktree tem, no ramo da issue (o secret scan corre antes; nada é integrado no ramo principal).
8. Ao fechar o Co-Dev (✕), a worktree sai se não tiver alterações por commitar (o ramo fica); senão fica na faixa como «guardada». Começar a mesma issue outra vez volta a ela.
9. Ao abrir a pasta, as worktrees deixadas por uma execução anterior aparecem na faixa; ⌫ «Limpar» remove uma limpa, com aprovação.

**Fluxo (por dentro)**

1. `codev_worktree_plan` (só leitura) diz o que vai correr: nada (a worktree existe, ou a pasta não tem git — então vale a regra da fase 2) ou os comandos exactos; o ramo é o registado na issue ou o nome do Project para ela, que fica registado.
2. O ponto de partida vem do `git_refs`; o plano é pedido outra vez com ele (`from`, resolvido para o commit exacto) e o mesmo `from` vai na criação. Só um ramo NOVO pergunta: um ramo que já existe é usado como está.
3. `codev_worktree_create` diz cada passo pelo evento `worktree://progress` (o `git worktree add`, depois cada ligação e cópia do setup); tentar outra vez volta a pedir o mesmo comando, e o Rust volta a planear: se o repositório mudou entretanto, recusa e diz os comandos novos, e nada corre.
4. `codev_worktree_create` só corre o comando aprovado e regista-o no registo de auditoria antes e com o resultado (sem auditoria, não corre). A pasta é `<dados da app>/worktrees/<repositório>/<issue>` (com um sufixo do projecto quando a issue é de um projecto dentro do workspace: a mesma chave em dois projectos são duas worktrees): fora do projecto, nunca no `git status` nem nas ferramentas dele.
5. A sessão abre com a worktree (`codev_agent_start` com `worktree`, que o backend encontra — nunca um caminho vindo da interface): ler, escrever, editar, procurar, `bash` e `run_tests` ficam lá dentro; o Project, a auditoria, os papéis e as permissões continuam os da pasta.
6. Antes de cada escrita, o backend reserva o ficheiro para a sessão (tabela `file_claims`, migração 18); se outra sessão aberta o reservou, a escrita é recusada com a issue e a sessão dona. O que um `bash` mudou também é reservado (e um ficheiro de outro vai para a conversa e para o registo). As reservas voltam quando a sessão fecha; as de uma sessão que já não existe são retomadas.
7. Fechar uma sessão remove a worktree com `git worktree remove` (nunca forçado) e regista-o; `codev_worktree_remove` faz o mesmo a uma que ficou, com aprovação. `codev_worktree_commit` commita na worktree depois do secret scan.

**Dicas**

- Com um só Co-Dev nada muda: trabalha na tua árvore, como sempre.
- Uma issue com worktree volta sempre a ela, mesmo sozinha: assim nada do que lá ficou se perde.

**Limites**

- Um ramo só pode estar numa worktree de cada vez: se o ramo da issue estiver na tua árvore principal, muda-a de ramo primeiro.
- As reservas valem enquanto a sessão estiver aberta: fecha os Co-Devs que acabaram.
- Integrar o ramo no principal é a fase 4 (o revisor e a porta de integração).

<sub>Cobre: `codev:codevs-files`, `codev:codevs-commit`, `codev:codevs-cleanup`</sub>

### Definições

**Onde:** roda dentada da barra de actividade · Ctrl+, · menu Help › Keyboard Shortcuts (abre nos Atalhos)

Uma categoria de cada vez: Geral (língua e tema), Modelos (os serviços que respondem, as chaves e o gateway da organização), Co-Dev (autonomia, pasta dos projectos e papéis), Agentes (só na app desktop) e Atalhos (com pesquisa).

**Como usar**

1. Escolhe a categoria à esquerda; num editor estreito, as categorias passam para cima.
2. Em Modelos, cada fornecedor é uma linha com o modelo e o estado: carrega nela para a abrir, cola a chave (guarda-se quando sais do campo) e carrega em «Testar ligação».
3. O endereço do servidor de cada fornecedor está recolhido. O do Ollama diz onde ele corre (esta máquina ou outra) e o Co-Dev passa a usá-lo; o dos outros só serve, por agora, ao «Testar ligação». Guarda-se quando sais do campo; vazio, volta ao de origem (no Ollama, ao `OLLAMA_HOST`, se existir).
4. Em Co-Dev, «O que cada modo decide sozinho» abre a tabela completa da autonomia.

**Fluxo (por dentro)**

1. `openSettings(categoria)` abre na categoria pedida: um erro de chave na conversa e os passos das boas-vindas levam logo à certa. A categoria aberta mantém-se quando a página se redesenha.

**Dicas**

- Cada linha diz o estado do fornecedor (pronto, falta a chave, parado); aberta, diz o que falta fazer. Ligar um fornecedor abre-o.

**Limites**

- O «Fornecedor de cada papel» serve para a cor e a estimativa de uso; ainda não escolhe o modelo que responde.

<sub>Cobre: `codev:set-cat`, `codev:set-find`, `codev:set-prov-open`</sub>

### Custo e desempenho do Co-Dev

**Onde:** Definições › Custo e desempenho · separador «Agentes: custo e qualidade» › «Definições de custo e desempenho»

Os parâmetros que mudam o que o Co-Dev gasta e quanto trabalha: três perfis (Económico, Equilibrado, Rigoroso) e cada valor à parte. Valem para as conversas novas do Co-Dev.

**Como usar**

1. Escolhe um perfil; ou muda só um valor, e o perfil passa a «À medida».
2. Esforço: quanto o modelo pensa antes de agir. Baixa-o em tarefas simples.
3. Limite por volta: o Co-Dev pára antes de uma volta custar mais do que isso.
4. Saída das ferramentas e resumo da conversa: quanto volta a ir em cada pedido ao modelo.

**Fluxo (por dentro)**

1. O que escolhes vai com a conversa quando ela começa (`Tuning`) e fica gravado com ela: retomá-la mantém os mesmos valores. O que não escolhes fica com o valor de origem.
2. O limite por volta conta também os sub-agentes, e só funciona com um modelo de preço conhecido.

**Dicas**

- Muda um valor de cada vez e vê o efeito em «Agentes: custo e qualidade».
- Cortar a saída das ferramentas quase sempre poupa, mas o agente pode ter de pedir a parte cortada, e essa volta sai mais cara.

**Limites**

- Um agente da tua conta (Claude Code, Codex…) não usa estes valores: tem o seu modelo e o seu esforço, em Definições › Agentes.

<sub>Cobre: `codev:set-cost-preset`, `codev:set-effort`, `codev:set-light`, `codev:set-tuning`, `codev:open-costs`</sub>

### Usar o gateway de IA da organização

**Onde:** Definições › Modelos › «Gateway de IA da organização» e o cartão «Gateway» · chat do Co-Dev › lista de modelos (com o Gateway activo, as rotas)

As chamadas aos modelos podem passar pelo gateway da organização, que trata da identidade, do orçamento, da máscara de dados, dos guardrails e da auditoria. O Co-Dev fala com ele como com um fornecedor: um URL, uma chave do gateway e uma rota no lugar do modelo. Quando a organização ou o projecto exige o gateway, os outros fornecedores ficam bloqueados (o Ollama desta máquina continua, salvo se a política o proibir) e as Definições dizem quem o exige.

**Como usar**

1. Se a organização já definiu o gateway (/etc/dxtutor/llm.json), o URL aparece fechado; senão escreve o URL e a API (Anthropic ou OpenAI) e carrega em «Guardar».
2. No cartão «Gateway» cola a chave do gateway (fica no keychain).
3. Carrega em «Carregar rotas» e escolhe a rota; no chat do Co-Dev, com o Gateway activo, a lista de modelos mostra as mesmas rotas.
4. Um .dxtutor/llm.json do projecto que traz outro gateway só conta depois de confiares nele em «/comandos».

**Fluxo (por dentro)**

1. A política é do Rust (`tutor_llm::gateway`): o ficheiro da organização manda, o do projecto só aperta, e cada chamada a um modelo é verificada no backend (Co-Dev, revisor, chat, assistente e estudo); uma chamada recusada nunca sai da máquina.
2. As Definições lêem-na com `llm_policy_status` e as rotas com `llm_gateway_routes` (o `GET /v1/models` do gateway, feito no backend: a chave nunca chega à página).

**Dicas**

- Um gateway que não responde ou uma chave recusada aparecem por baixo de «Carregar rotas», com a mensagem do gateway.

**Limites**

- Só na app desktop.
- O URL tem de ser https (http só para um gateway nesta máquina).

<sub>Cobre: `desktop:gateway-settings`, `desktop:gateway-routes`, `codev:gateway-route`</sub>

### Análise de integridade das skills, comandos, hooks e MCP do projecto

**Onde:** separador «Co-Dev run» › «MCP and hooks» › «Análise de integridade» · chat do Co-Dev › «/comandos» (diz o que está retido e o que tem achados)

Um repositório clonado pode trazer skills, comandos, hooks e servidores MCP que dizem ao Co-Dev o que fazer. Antes de chegarem ao modelo, o dxtutor lê cada ficheiro deles — e os scripts que os hooks e o MCP nomeiam — à procura de injecção de prompt, leitura de segredos ou dados pessoais, envios para a rede, comandos destrutivos sem confirmação e código escondido. Uma skill ou um comando com um achado alto fica retido (o modelo não o recebe) até confiares nele tal como está.

**Como usar**

1. Abre o separador «Co-Dev run»: cada item com achados aparece com o ficheiro e a linha de cada um (um clique abre-o) e o excerto, já sem segredos.
2. Um item retido tem «Rever e confiar…»: o diálogo mostra todos os achados e, se algum for alto, pede um motivo. O motivo fica no registo de auditoria.
3. Os hooks e o MCP já pediam confiança; o «Confiar» deles passa a mostrar os mesmos achados quando os há.
4. Mudar qualquer ficheiro de uma skill (ou um script que os hooks nomeiam) volta a pedir confiança.

**Fluxo (por dentro)**

1. As regras são do Rust (`tutor_agent::integrity`), linha a linha; nenhum modelo decide. Um segredo lido e um envio para a rede no mesmo item contam como exfiltração (alto). Um ficheiro que não se lê (ligação, binário, > 256 KB) também é alto.
2. A confiança é a de sempre (`~/.config/dxtutor/trusted.json`, SHA-256), com as chaves `skill:<pasta>` e `command:<nome>`; a impressão cobre todos os ficheiros do item. `codev_agent_trust` recebe o motivo e a impressão que viste (se o item mudou entretanto, recusa) e grava no registo de auditoria antes e com o resultado (`codev` / `trust.<tipo>`); sem registo não confia.
3. Retido, o `extensions::skills`/`commands` deixa-o de fora: não entra no índice do prompt, a ferramenta `skill` não o lê e o `/nome` não se expande (o Co-Dev avisa porquê).

**Dicas**

- Um achado médio (um `rm -rf target`, um `$GITHUB_TOKEN`) não retém nada: é para leres.
- Uma linha com caracteres invisíveis é sempre alta: mostra-se com ⍰ no sítio deles.

**Limites**

- Só na app desktop.
- As extensões VS Code (VSIX) não entram: o dxtutor não corre o código delas e as contribuições declarativas não chegam ao modelo.
- As regras procuram padrões conhecidos: um texto que os evite passa. Não substitui ler o que confias.

<sub>Cobre: `codev:hx-trust`</sub>

### Servidores MCP remotos: entrar com OAuth e rever ferramentas que mudaram

**Onde:** separador «Co-Dev run» › «MCP and hooks» (as linhas de cada servidor remoto ou com ferramentas à espera) · chat do Co-Dev › «/comandos» (diz quais precisam de atenção)

Um servidor MCP pode estar noutra máquina («url» no mcp.json, transporte Streamable HTTP). Se pede uma conta, «Entrar» abre o browser na página dele e os tokens ficam no keychain do sistema. E o Co-Dev só usa as ferramentas de um servidor tal como as viu da primeira vez: se uma descrição ou um esquema mudar (ou aparecer uma ferramenta nova), essa ferramenta fica de fora até a reveres e aprovares.

**Como usar**

1. Acrescenta o servidor ao ~/.config/dxtutor/mcp.json (ou ao .dxtutor/mcp.json do projecto, que tens de confiar em «/comandos»): {"mcpServers": {"docs": {"url": "https://mcp.example.com/mcp"}}}.
2. Abre uma conversa: se o servidor responder que precisa de entrar, o separador «Co-Dev run» mostra «precisa de entrar» e o botão «Entrar». Carrega, confirma no browser e volta: a próxima conversa já tem as ferramentas dele.
3. Quando uma ferramenta muda, a linha do servidor mostra-a com «Rever alterações»: o diálogo mostra a descrição antiga e a nova, se o esquema mudou e a definição completa. Aprovar fixa essa definição; a ferramenta volta na próxima conversa.
4. «Sair» apaga os tokens do keychain.

**Fluxo (por dentro)**

1. O cliente é do Rust (`tutor_agent::mcp`): cada mensagem é um POST ao url (JSON ou SSE), com o `Mcp-Session-Id` e o `MCP-Protocol-Version`; um DELETE fecha a sessão. Só https, ou http para esta máquina; nunca credenciais no URL.
2. Entrar (`codev_mcp_sign_in`, `tutor_agent::mcp::oauth`): o 401 do servidor → os metadados do recurso (RFC 9728) → os do servidor de autorização (RFC 8414, ou a descoberta OIDC) → o registo dinâmico do cliente (RFC 7591) quando não há `oauth.clientId` → o código de autorização com PKCE S256, o `state` verificado, o `resource` (RFC 8707) e o regresso a http://127.0.0.1:<porta>/callback. Fica no registo de auditoria antes e com o resultado.
3. Os tokens ficam no keychain (conta `mcp:<url>`) e nenhum comando os devolve à interface; renovam-se antes de expirar e num 401. Se a renovação falhar, o servidor passa a «precisa de entrar» — o browser nunca abre sozinho a meio de um turno.
4. As definições fixam-se por SHA-256 do nome, da descrição e do esquema (`tutor_agent::mcp::pins`), em ~/.config/dxtutor/mcp-pins.json — nunca no projecto. Aprovar (`codev_mcp_approve_tool`) só aceita a definição que viste (o hash) e fica no registo de auditoria.

**Dicas**

- Uma descrição de ferramenta é uma instrução para o modelo: lê-a antes de aprovar. Uma que manda ler ficheiros ou enviar dados para fora não é para aprovar.
- Um servidor com o seu próprio cabeçalho Authorization (com ${env:NOME}) não usa OAuth.

**Limites**

- Só na app desktop.
- Uma ferramenta que desaparece do servidor simplesmente sai; a aprovação vale para as conversas novas (uma conversa retomada continua sem a ferramenta retida).

<sub>Cobre: `codev:hx-mcp-signin`, `codev:hx-mcp-signout`, `codev:hx-mcp-review`</sub>

### Instalar plugins (skills, comandos e agentes de outros)

**Onde:** Co-Dev › separador «Co-Dev run» › Plugins

Um plugin no formato do Claude Code (.claude-plugin/plugin.json com skills/, commands/ e agents/) fica na tua pasta (~/.config/dxtutor/plugins) e serve todos os projectos. O que traz tem o nome dele à frente — /plugin:comando, a skill plugin:nome, o agente plugin:nome —, por isso nunca tapa o que é do projecto nem o que é teu. Hooks, servidores MCP e programas do plugin nunca correm.

**Como usar**

1. Escreve dono/repo (do GitHub) ou um URL git https:// e carrega «Buscar e rever».
2. Se for um marketplace (.claude-plugin/marketplace.json), aparece a lista: «Rever» num deles.
3. O diálogo mostra o que carrega, o que fica de fora, os ficheiros revistos e o que a análise de integridade encontrou. Um achado alto pede um motivo. Aprovar instala-o; a próxima conversa já o tem.
4. «Remover» tira-o.

**Fluxo (por dentro)**

1. `codev_plugin_fetch` clona com `git clone --depth 1 --no-recurse-submodules` para a pasta da app e devolve o manifesto, o conteúdo e o relatório de integridade dos ficheiros que carregam (`tutor_agent::plugins::report`). Fica no registo de auditoria antes e com o resultado.
2. `codev_plugin_install` só instala se os ficheiros forem os revistos (a impressão digital) e grava-a em ~/.config/dxtutor/plugins.json; se um ficheiro do plugin mudar depois, deixa de carregar até o instalares outra vez. Auditado.
3. Os carregadores das skills, dos comandos e dos agentes (`tutor_agent::extensions`) juntam os dos plugins activos por baixo dos do projecto e dos teus.

**Dicas**

- Uma skill ou um comando é uma instrução para o modelo em TODOS os projectos: lê o que o diálogo mostra antes de aprovar.

**Limites**

- Só na app desktop.
- Os hooks, os servidores MCP e os programas de um plugin ficam de fora (o estado di-lo).
- Um plugin de um marketplace que é um comando, ou uma pasta fora do repositório, não se busca: a lista di-lo.

<sub>Cobre: `codev:hx-plugin-fetch`, `codev:hx-plugin-offer`, `codev:hx-plugin-remove`</sub>

### Perguntar ao Co-Dev a partir do painel Infra

**Onde:** pane Infra › Local › Run › «Perguntar ao Co-Dev» (quando o RUN correu mal) · pane Infra › Ambientes › o ícone do Co-Dev de um ambiente e o de um workload que caiu · pane Infra › «Propor» na linha do que falta (dev container, Compose, manifestos, .dxtutor/deploy.json, runbooks, SLO) · pane Infra › no fim › «Rever a infraestrutura»

Cada ✦ leva ao Co-Dev o que o painel já sabe: o que o projecto declara, para onde aponta cada ambiente e o que o cluster disse de cada workload, ou o comando, o código de saída e os erros do Run log. As perguntas seguem logo e não mudam nada; o Co-Dev lê o cluster pela ferramenta `ide` (só leitura, com o teu kubeconfig). O que falta ao projecto ele propõe em ficheiros que revês no editor antes de entrarem.

**Como usar**

1. Abre uma pasta na app desktop e o pane Infra.
2. Num ambiente com um workload que caiu (ou que não respondeu) o ✦ fica aceso: carrega e o Co-Dev explica a causa e a correcção nos ficheiros do projecto.
3. Por baixo de um grupo vazio, «✦ Propor …» deixa o pedido no compositor do Co-Dev: completa-o se quiseres e envia; o que ele escrever chega como blocos para aceitar ou rejeitar no editor.

**Fluxo (por dentro)**

1. O painel monta o contexto no domínio da feature Infra (`infra/domain/codev.ts`: o resumo do `infra_overview`, o ambiente, o workload, o RUN com o excerto do Run log) e o caso de uso (`infra/application/codev-assist.ts`) pede pelo `codev.ask` partilhado: perguntar é `explain` e segue logo; propor é `change` e fica no compositor.
2. Os pedidos dizem sempre para nunca mudar o cluster; o que muda é um ficheiro do projecto, revisto como qualquer escrita do Co-Dev.

**Dicas**

- O ✦ de um workload não abre os logs (a linha abre-os); os dois juntos dão a pergunta e a evidência lado a lado.

**Limites**

- Só na app desktop.
- A fonte de métricas não se propõe: precisa do URL do teu Prometheus, que só tu sabes.

<sub>Cobre: `infra:ask-run`, `infra:ask-env`, `infra:ask-workload`, `infra:propose`, `infra:ask-project`</sub>

### Comentar linhas de um diff para o Co-Dev

**Onde:** painel «Diferenças do turno» ao lado do editor (o «Ver diferenças» do fim de um turno) › passar o ponteiro numa linha · separador de diferenças do editor (HEAD ↔ área de trabalho, ou uma proposta) › passar o ponteiro numa linha

Num diff, como no editor, cada linha tem um botão de comentário: o comentário vai para o compositor do Co-Dev como um chip com o sítio (as linhas da versão nova, ou as removidas da antiga) e o excerto do diff, sem enviar — juntas vários e escreves o pedido.

**Como usar**

1. Passa o ponteiro na linha e carrega no botão que aparece à esquerda dela.
2. Para comentar várias linhas, com a caixa aberta faz Shift+clique noutra linha do mesmo diff: o comentário alarga até lá (para cima ou para baixo).
3. Escreve o comentário e carrega em «Juntar comentário ao chat» (ou Ctrl+Enter). Esc, ou o caixote, descartam-no.
4. No compositor, escreve o pedido e envia: o Co-Dev recebe cada comentário com o excerto do diff à volta.

**Fluxo (por dentro)**

1. As duas vistas marcam as linhas de código (`data-dc="tipo|antiga|nova"`) e o diff (`data-dc-path`, `data-dc-src`); a feature `comments` lê-as (`ui/diff-view.ts`), o caso de uso `application/diff-comments.ts` guarda o intervalo e o domínio puro `domain/diff-comment.ts` faz o chip e o texto (o diff escolhido e até 3 linhas de cada lado).
2. O comentário segue pelo `codev.ask` partilhado (`intent: chat`, `send: false`, contexto `comment`), como os comentários de linha do editor.

**Dicas**

- O caminho vai relativo à raiz do projecto, como o agente o usa; o texto diz que diff era (o turno, ou a proposta).

**Limites**

- Só com o Co-Dev carregado. Os cabeçalhos dos blocos («@@ …») não se comentam; trocar de ficheiro no painel ou de separador fecha a caixa.

<sub>Cobre: `comments:diff-open`, `comments:diff-add`, `comments:diff-discard`</sub>

### Mencionar com «@»: símbolo, teste, issue, commit ou terminal

**Onde:** compositor do Co-Dev › escrever «@» · compositor do Co-Dev › «+» › «Mencionar símbolo, teste, issue, commit ou terminal»

Junta ao pedido uma coisa do projecto, sem a copiar: o código de uma função ou de um tipo, um teste com o último resultado e a saída, uma issue do Project com os critérios, um commit com o diff, ou o fim da saída de um terminal (ou o que lá está seleccionado).

**Como usar**

1. Escreve «@» no início ou depois de um espaço. O menu acompanha o que escreves: «@te» deixa Teste e Terminal; «@lexer» oferece também os ficheiros com esse nome.
2. Escolhe com as setas e Enter (ou Tab); Esc fecha o menu e deixa o «@» no texto.
3. Na lista que abre, procura e escolhe. Fica um chip na caixa, com o tamanho; o × tira-o.

**Fluxo (por dentro)**

1. O `domain/mentions.ts` lê o «@…» à esquerda do cursor; o `application/mentions.ts` faz as listas sobre as fontes do `infrastructure/mention-sources.ts`: `list_symbols` (Rust, Go, Python) e as declarações das outras linguagens nos ficheiros abertos na app, os testes que o pane Testing conhece (`services.tests.known`), `project_load`, `git_log`/`git_show` e os terminais do painel (`services.panel.terminals`).
2. O conteúdo lê-se no momento da escolha e segue num bloco `<contexto>` do pedido, no máximo 40 KB; o que um terminal ou um commit traz não consegue fechar esse bloco.

**Dicas**

- Os testes que falharam vêm primeiro na lista.
- O código do símbolo é o do editor, também com alterações por gravar.

**Limites**

- O fim do bloco de um símbolo encontra-se pela indentação: em código mal indentado pode vir a mais ou a menos.
- Uma menção não vai com um `/comando`: fica na caixa para a mensagem seguinte.
- Testes, issues, commits e terminais só existem na app de desktop com uma pasta aberta.

<sub>Cobre: `codev:cc-at`, `codev:mention-kinds`</sub>

### Os comandos com «/» na caixa de escrita

**Onde:** chat do Co-Dev › caixa de escrita › «/» no início · chat do Co-Dev › o botão «/» da barra

Ao escreveres «/» no início da caixa aparece a lista das acções e dos comandos do dxtutor e, com um agente da tua conta escolhido, também os comandos que ele anuncia. O comando escolhido fica na caixa como uma etiqueta e o que escreveres a seguir são os argumentos dele.

**Como usar**

1. Escreve «/» e continua: a lista filtra pelo nome do comando e pelo texto da acção.
2. Escolhe com as setas e aceita com Enter ou Tab (ou com um clique). Esc fecha a lista e deixa o que escreveste.
3. Num comando, escreve os argumentos depois da etiqueta e carrega em Enter para o enviar. Uma acção sem comando (anexar, mudar de modelo…) faz-se logo.
4. Para tirar a etiqueta: Backspace no início do texto, ou o × dela.

**Fluxo (por dentro)**

1. `domain/slash.ts` diz o que está escrito entre a «/» e o cursor (`slashQuery`), a linha que melhor responde (`bestRow`) e o comando no início de um texto (`splitCommand`); `ui/composer.ts` desenha a lista (`slashRows`) sem tirar o foco da caixa.
2. Um comando do dxtutor segue pelo `handlePrompt`; o de um agente vai-lhe directo (`sendToAgent`), também quando tem o nome de um do dxtutor. Os comandos do agente chegam pelo ACP (`available_commands_update`).

**Dicas**

- Um comando escrito por inteiro e seguido de um espaço, ou colado, também passa a etiqueta.
- O /plano, o /reverter, o /retomar e o /comandos também têm nome em inglês (/plan, /revert, /resume, /commands). Os dois funcionam nas duas línguas; a lista mostra o da interface.
- O botão «/» serve com texto já escrito: esse texto passa a ser os argumentos.

**Limites**

- Os comandos de um agente só se conhecem depois da primeira conversa com ele; ficam lembrados.
- Um comando do projecto (`.dxtutor/commands/`) chamado plan, revert, resume ou commands (ou o nome em português) não corre pela caixa: responde o do dxtutor. Dá-lhe outro nome.
- Uma «/» que não é de um comando conhecido (`/usr/bin`) é texto como outro qualquer.

<sub>Cobre: `codev:cc-open:slash`, `codev:cc-agcmd`, `codev:cc-untag`</sub>

### O modelo e o esforço do agente da tua conta

**Onde:** chat do Co-Dev › o modelo, na barra da caixa de escrita › a secção do agente escolhido

Com um agente da tua conta a responder (por exemplo o Claude Code), escolhes o modelo e o nível de esforço que ELE anuncia. A escolha vale a partir da mensagem seguinte e fica lembrada para esse agente.

**Como usar**

1. Abre o menu do modelo: os modelos do agente vêm primeiro e o esforço por baixo.
2. Se ainda não houve uma conversa com ele, carrega em «Ver os modelos do …»: o dxtutor arranca o agente e pergunta-lhe, sem enviar nada ao modelo.
3. Escolhe. O chip da barra passa a mostrar o modelo e o esforço.

**Fluxo (por dentro)**

1. O `acp_host` guarda o que a sessão oferece (`session/new`, `config_option_update`) e manda-o à página (`acp://event`, `offer`); `agents_acp_options` põe a escolha na sessão aberta e devolve o que ficou.
2. `application/acp-offers.ts` lembra a oferta de cada agente e guarda a escolha com as das Definições (`agents_options_save`). Durante um turno a escolha espera pelo fim dele.

**Dicas**

- O esforço pode mudar com o modelo: um modelo sem esforço faz desaparecer essa linha.

**Limites**

- Um agente que não anuncia modelos ou esforço não os mostra: o dxtutor não inventa uma lista.
- O modo do agente não se escolhe aqui: fica sempre no que pergunta antes de cada edição.

<sub>Cobre: `codev:cc-opt`, `codev:cc-ask`</sub>

### Arrastar ficheiros e pastas para o compositor

**Onde:** explorador › arrastar um ficheiro ou uma pasta › largar no compositor do Co-Dev

Um ficheiro ou uma pasta largados no compositor viram um chip de menção: o Co-Dev lê-os antes de responder (numa pasta, começa por ver o que ela tem). Ficheiros largados de fora da app entram como anexos (texto ou imagem), como pelo «+».

**Como usar**

1. Arrasta a linha do explorador até ao compositor; a caixa fica marcada enquanto se pode largar.
2. Larga. O chip mostra o nome (uma pasta acaba em «/»); o × tira-o.

**Fluxo (por dentro)**

1. O explorador põe no arrastar um tipo próprio (`application/x-dxtutor-path`, `app/drag.ts`) com a chave e se é pasta; o compositor (`features/codev/ui/composer.ts`) só aceita esse tipo ou ficheiros, e converte a chave num caminho relativo (`mentionOf`).
2. No pedido, os ficheiros vão em «Ficheiros mencionados» e as pastas em «Pastas mencionadas».

**Dicas**

- O mesmo ficheiro largado duas vezes fica um só chip.

**Limites**

- Texto solto arrastado de outro sítio não vira menção.

<sub>Cobre: `codev:drop-mention`, `explorer:drag-path`</sub>

### O Co-Dev cria e abre a pasta do projecto, e diz quando trabalha sem ferramentas

**Onde:** chat do Co-Dev, sem pasta aberta › um pedido de código («cria um CLI em Rust que…») ou um «/backlog», «/spec», «/plano», «/pricing» · chat do Co-Dev › o cartão com a razão › «Escolher modelo», «Usar o agente», «Abrir pasta…» · Definições › Co-Dev › Pasta dos projectos do Co-Dev › «Mudar…» / «Usar a por omissão»

Na app desktop o Co-Dev trabalha sempre numa pasta do disco. Sem pasta aberta, um pedido de código cria a pasta do projecto na tua pasta dos projectos (com os ficheiros que o editor já tinha e o primeiro commit), abre-a e a mesma conversa continua no agente, com as ferramentas (editar, correr comandos e testes). Uma pergunta solta é respondida sem criar nada. Quando o Co-Dev responde sem ferramentas (no browser, com o Co-Dev antigo ligado, um fornecedor sem agente ou um modelo que não chama ferramentas), diz porquê uma vez por conversa, com o botão que o resolve.

**Como usar**

1. Sem pasta aberta, escreve o que queres construir. O cartão diz a pasta que foi criada; o explorador mostra-a e o Co-Dev continua lá.
2. O teu pedido fica em `docs/spec/brief.md`, dentro do projecto e no git, com os segredos mascarados. O Co-Dev escreve lá o que supõe (Suposições) e o que se decidiu (Decisões); o Pedido e as Respostas só tu os mudas.
3. O cartão diz por onde o projecto começa e porquê. Pequeno: um requisito, construído já. Produto: primeiro a especificação, depois o «/backlog», depois o código. Na dúvida, pergunta-te antes de criar a pasta; o que escreveres entretanto junta-se ao pedido.
4. Para mudar, carrega em «É um produto» ou «É pequeno» no cartão: o turno em curso pára e o pedido inteiro recomeça pelo outro caminho. O que já foi escrito fica.
5. Num produto, no fim de cada fase um cartão diz onde o projecto está e propõe a seguinte: especificação, backlog, Project. Carrega no botão para a começar numa conversa própria; nenhuma começa sozinha. Se fechares a app e voltares, o cartão aparece na mesma fase.
6. Com o Project criado, o cartão passa a mostrar o arranque: a stack aceite, um esqueleto que compila, as verificações obrigatórias, o commit e as verificações a passar. Cada botão resolve a primeira que falta e mostra antes o que escreve ou corre. «Conferir outra vez» relê o projecto.
7. Enquanto faltar uma, nenhuma issue de produção começa, no chat, no quadro ou numa worktree: a recusa diz o que falta. Só começa a issue do esqueleto.
8. O que respondes às perguntas do Co-Dev nessas fases fica guardado no brief, com a data, e a fase seguinte já o sabe.
9. Na primeira vez, o diálogo do sistema pergunta se o Co-Dev pode criar projectos na pasta dos projectos (por omissão ~/Projects): só essa pasta fica autorizada.
10. Para outra pasta dos projectos: Definições › Co-Dev › Pasta dos projectos do Co-Dev › «Mudar…».
11. Se o cartão disser que o Co-Dev responde sem ferramentas, carrega no botão dele: escolher um modelo com ferramentas, ligar o agente, ou abrir uma pasta.
12. O «/project» sem backlog diz que primeiro é o «/backlog»: «Escrever /backlog» põe-no no compositor para acrescentares o contexto.
13. Com uma pasta aberta, pede «cria um projecto novo para…»: o Co-Dev cria-o vazio na pasta dos projectos, abre-o e continua lá. A conversa anterior fica com a pasta anterior (reabre-a e usa «/retomar»).

**Fluxo (por dentro)**

1. `agentGateway.missing()` diz o que falta ao agente v2 (`browser`, `legacy`, `provider`, `folder`); o caso de uso junta `tools` quando o modelo não tem tool calling nativo (`domain/engine-reason.ts`).
2. Só a falta de pasta se resolve sozinha: `codev_project_intent` (o modelo leve, ou a regra) decide se é um projecto e o nome, `codev_project_create` cria a pasta auditada (S5: `Purpose::ProjectsHome`) e o `DXR.open` abre-a; o agente recebe o pedido com o contexto do IDE (`domain/auto-project.ts`).
3. A fase lê-se dos ficheiros e do Project (`codev_project_phase`, a regra pura em `tutor_board::project::phase`), nunca da conversa. O botão confirma-a outra vez e manda «/spec», «/backlog» ou «/project» numa conversa própria, que recebe o brief (`codev_project::phases::note`). As respostas da pessoa vão para o brief pelo `codev_project_answers`, com os segredos mascarados.
4. O tamanho vem na mesma chamada que dá o nome à pasta (`Intent.size` e `reason`); sem modelo, ou sem resposta dele, decide a regra (`codev_project/triage.rs`). Um produto vai ao agente como «/spec <pedido>»; um «/comando» nunca se tria. Mudar cancela o turno e manda o pedido outra vez na mesma conversa (`resized`).
5. O `codev_project_create` recebe o pedido e escreve o brief (`tutor-brief`, ADR-0024 N2); o prompt de cada issue leva um resumo dele, até 2 KB, igual em todos os motores, e o `spec.check` mostra uma suposição sobre um requisito que já existe.
6. As outras razões dizem-se uma vez por conversa (`makeNoticeOnce`; a nova conversa volta a dizer), antes da resposta do chat antigo; os «/comando» dizem que correm no agente e porquê (`whyNot`).
7. O «/project», o «/debug», o «/reverse», o «/compact» e o «/mcp» nunca criam uma pasta (`mayCreateFolder`): trabalham sobre o que já está aberto e, sem pasta, o cartão manda abri-la.
8. O «/project» confere `.dxtutor/backlog.json` na página e no disco (`read_text_file`) antes de abrir a sessão: sem ele, não gasta um turno do modelo.
9. Com uma pasta aberta, só a frase explícita de um projecto novo (`wantsNewProject`: «projecto novo», «nova app», «do zero», «new project», «from scratch») cria outro, vazio, ao lado (`prepare(…, {beside})`): nada da pasta aberta nem da conversa vai com ele. Com Co-Devs a trabalhar, nada se cria. A sessão do agente guarda a pasta em que nasceu: outra pasta aberta é outra sessão, lá.

**Dicas**

- Os ficheiros que o chat antigo escreveu na memória não se perdem: vão para a pasta nova no primeiro pedido.

**Limites**

- No browser não há disco: o Co-Dev responde e propõe ficheiros, sem os escrever nem correr nada.
- A pasta dos projectos nunca é a tua pasta pessoal inteira, e uma pasta com ficheiros nunca é usada para um projecto novo (fica «-2», «-3»…).
- A escolha do tamanho vive no cartão: depois de fechar a app, começa a especificação com «/spec».
- Uma pergunta feita antes de fechar a app e respondida depois não fica guardada no brief, nem uma que um agente da tua conta faça por palavras, sem cartão.

<sub>Cobre: `codev:auto-project`, `codev:new-project-beside`, `codev:engine-fix`, `codev:engine-prefill`, `codev:engine-home-pick`, `codev:engine-home-reset`, `codev:project-size`, `codev:project-phase`</sub>

### O Co-Dev num agente da tua conta (experimental)

**Onde:** Definições › Agentes › «Permitir os agentes da minha conta» · compositor do Co-Dev › chip do modelo › A tua conta (experimental) › o agente instalado · faixa «Agentes» › + Agente › o agente › No chat do Co-Dev

Com o interruptor ligado, uma conversa do Co-Dev pode correr num agente instalado que fala o Agent Client Protocol (Claude Code, Gemini CLI, Codex…), com a tua conta, sem chave de API no dxtutor. A conversa é a mesma: o texto e as ferramentas do agente aparecem no chat, cada ficheiro que ele escreve chega ao editor como blocos (só o que aceitas vai para o disco), os pedidos de permissão são uma pergunta com o comando inteiro e os botões «Permitir» / «Recusar», e as perguntas dele são um cartão com as opções (uma ou várias) e «Outra resposta». O uso conta no teu plano, não como custo do dxtutor.

**Como usar**

1. O caminho mais curto: «+ Agente», o agente, «No chat do Co-Dev». Liga o interruptor e escolhe o agente de uma vez.
2. Ou liga o interruptor nas Definições: a secção diz os agentes instalados que falam ACP.
3. No chip do modelo, escolhe o agente em «A tua conta (experimental)»: o chip passa a dizer «<agente> · a tua conta» e a próxima conversa corre nele.
4. Na primeira mensagem o diálogo partilhado mostra o comando exacto que vai correr, na pasta aberta: aprova-o para começar.
5. Para voltar ao agente v2, escolhe um modelo no mesmo menu.

**Fluxo (por dentro)**

1. `routedGateway` (application/acp-engine.ts) escolhe o motor quando a sessão começa: com um agente da conta escolhido (`dx2.codevEngine`, só com `dx2.codevAcp`), as conversas vão ao `makeAcpEngine`; depois, cada sessão vai a quem a abriu.
2. O arranque: `agents_acp_start` com a linha do catálogo (`acpCommand`), o diálogo partilhado e a auditoria `agents.acp.start` antes e com o resultado — sem auditoria não corre. A sessão é `codev-acp:<corrida>`.
3. O /backlog, o /project, o /debug, o /pricing e a arquitectura levam as ferramentas do dxtutor (`acpScopes` → `tools` do `agents_acp_start`): a app serve-as só a essa corrida (`src-tauri/src/acp_tools.rs`), o servidor `dxtutor` do agente (`mcp-serve`) passa-lhe as chamadas, e as instruções do comando seguem com o pedido.
4. As `session/update` do `acp://event` viram eventos do Co-Dev (`domain/acp-engine.ts`: texto, raciocínio, ferramentas `acp_<kind>`, plano); os blocos vão à revisão do editor por `externalHunks`; o fim do turno é o `stopReason` do `agents_acp_prompt`.
5. As perguntas do agente (`AskUserQuestion`, por `elicitation/create`) chegam pelo `codev-agent://elicit` e respondem-se no cartão (`ui/question-card.ts`): «Saltar» deixa-o continuar sem resposta e parar o turno cancela a pergunta.
6. Uma permissão responde-se com a opção de uma vez (`allow_once`/`reject_once`); «sempre» nunca é a resposta do dxtutor (sem «uma vez», recusa e a conversa diz porquê).

**Dicas**

- A conversa num agente da conta aparece na faixa dos Co-Devs, nas «Sessions» e na caixa «Precisa de ti» como as outras.
- «/retomar» devolve a conversa à issue em que estava: o que aceitares e o fim da issue contam para ela. Se a issue já não está no Project, a conversa continua sem issue e diz-to.
- «/retomar» mostra também as conversas com os agentes da conta desta pasta, com o nome do agente. A conversa fica guardada no programa dele; as de uma issue recomeçam pelo Project.
- O /backlog, o /project, o /debug, o /pricing e os pedidos de arquitectura correm neste agente, sem chave de API: as propostas aparecem na conversa ou no Studio, e o /debug usa o depurador do IDE à tua vista. Lançar um programa no depurador pergunta-te sempre.
- Com o «/plano» o agente só investiga: o dxtutor recusa cada edição e, no fim, pergunta-te com «Aprovar plano» e «Continuar a planear». Só depois de aprovares é que ele começa. Até lá, um comando que possa mudar alguma coisa é recusado e dito na conversa; os que só lêem continuam a perguntar-te.
- As imagens anexadas seguem com a mensagem, se o agente as aceitar; se não, a conversa diz que foi sem elas.
- Quando aceitas alterações de código, os testes e o lint do projecto correm no fim do turno, na sandbox do dxtutor (no Manual pergunta antes). Se falharem, o agente propõe uma correcção, uma só vez. Nada é desfeito.

**Limites**

- Só na app desktop, com uma pasta aberta. Sem pasta, o Co-Dev não cria o projecto sozinho nem responde pelo chat sem ferramentas (os dois pediam uma chave de API): diz que falta a pasta, com o botão «Abrir pasta…» (`accountFolder`, `reasonFor` em domain/engine-reason.ts).
- O programa do agente pode pedir a sua própria permissão antes de usar uma ferramenta do dxtutor, além da pergunta do dxtutor: são duas regras diferentes. Alguns programas também limitam o tempo de uma ferramenta: um projecto que demore muito a compilar pode passar esse limite no /debug.
- O «/reverter» não funciona nestas conversas, porque não têm pontos de restauro: diz-te que uses o Source Control, ou Ctrl+Z num bloco que aceitaste. O separador «Co-Dev run» diz o mesmo.
- Uma issue, na própria pasta ou na worktree dela, vai ao agente da conta só se o escolheres no papel Issues.
- O programa do agente corre fora da política, da sandbox e da redacção do dxtutor; os comandos que ele corre sozinho não passam pela revisão de blocos.
- O dxtutor não mede o uso do teu plano: o contador de custo não conta estas conversas.

<sub>Cobre: `codev:engine-acp-toggle`, `codev:cc-account`</sub>

### Quem faz cada papel: o Coder e o Planner num agente da tua conta

**Onde:** Definições › Agentes › Quem faz cada papel

Com o interruptor ligado e pelo menos um agente instalado, escolhes quem faz cada papel do Co-Dev: o Coder (as conversas) e o Planner (o /plano e o modo Plano). Assim podes planear com um agente da tua conta e escrever com o modelo com chave, ou o contrário, ou deixar os dois no mesmo agente.

**Como usar**

1. Coder: «O modelo do chip» ou um agente instalado — é a mesma escolha que o chip do modelo, e o chip muda com ela.
2. Planner: «O mesmo da conversa» (o que já era), «O modelo com chave de API», ou um agente instalado.
3. Começa uma conversa nova com /plano (ou no modo Plano): corre no motor do Planner; as mensagens seguintes ficam nessa conversa.

**Fluxo (por dentro)**

1. `domain/role-engines.ts`: `roleOf` dá o papel de um arranque (o `/plano` chega com `planning`); `engineForRole` dá o motor escolhido — `dx2.codevEngine` para o Coder, `dx2.codevPlanEngine` para o Planner.
2. `routedGateway` (application/acp-engine.ts) chama-o em cada `start`; o /backlog, o /project, o /debug, o /pricing e a arquitectura seguem o papel do Coder.
3. Antes de começar, `application/role-choice.ts` relê os agentes instalados e pergunta ao programa se entraste (`agents_check`); quando falta alguma coisa, ou o agente só o diz ao abrir a sessão, abre a lista com as alternativas. Fechá-la não começa nada.
4. Desligar o interruptor esquece as escolhas dos quatro papéis.

**Dicas**

- Se o agente de um papel não estiver instalado ou precisar que entres na conta, nada muda calado: ao começar, o dxtutor pergunta-te se queres instalá-lo ou entrar, usar outro agente, ou o modelo com chave. A resposta vale só para essa conversa.

**Limites**

- Vale para as conversas novas: um /plano numa conversa já aberta fica no motor dela.
- As revisões que a autonomia pede ficam no modelo com chave de API (as issues e o revisor têm papéis seus, abaixo).
- O «Fornecedor de cada papel», em Definições › Co-Dev, ainda não escolhe modelos: só mostra a cor e a estimativa de uso de cada papel.

<sub>Cobre: `codev:engine-role-code`, `codev:engine-role-plan`</sub>

### Uma issue do Project no agente da tua conta

**Onde:** Definições › Agentes › Quem faz cada papel › Issues

Escolhe o agente da tua conta que trabalha nas issues do Project (o ⚡ Agente), na própria pasta ou na worktree da issue. A conversa recebe o pedido que o IDE monta da issue; cada bloco que aceitas no editor fica ligado à issue, como com o modelo com chave, e entra nas alterações dela. Por omissão as issues ficam no modelo com chave.

**Como usar**

1. Em «Issues», escolhe o agente instalado (ou «O modelo com chave de API» para voltar).
2. No Project, começa a issue com o ⚡ Agente: a conversa abre nesse agente e o primeiro aviso diz em que issue trabalha.
3. Quando acabar, move tu a issue para Review no Project: o agente da conta não o faz.

**Fluxo (por dentro)**

1. `roleOf` dá o papel «issue» a um arranque com `issue`, numa worktree ou não; `engineForRole` só dá um agente escolhido para ele (`dx2.codevIssueEngine`).
2. `agents_acp_start` recebe a issue; o `acp_host` guarda os blocos de cada revisão e, depois da linha da auditoria, grava os aceites como change sets da issue (`acp_audit::project_changes`, sessão `acp:<agente>`, decidido por `human`).
3. Se a issue não os puder contar (sem base, um erro), o bloco fica escrito e a conversa diz porquê (`change_unlinked`).
4. Numa worktree (G2b), a UI só pede `worktree: true` e o projecto: o `agents_acp_start` encontra a worktree da issue como o v2 (`issue_worktree`) e o agente corre lá; a auditoria, as reservas e a issue ficam na pasta aberta.
5. Antes de mostrar os blocos de um ficheiro, a corrida reserva-o (`acp_audit::project_claims`, sessão `acp:<corrida>`): um ficheiro reservado por outra sessão aberta não muda, a linha da auditoria diz porquê e a conversa avisa (`claim_held`).
6. Ao fechar, as reservas voltam e a worktree sai se estiver limpa e ninguém lá trabalhar (`acp_audit::project_close`, auditado como no v2); recomeçar a mesma issue fecha com `keepWorktree`.

**Dicas**

- Sem chave de API, o ⚡ Agente de uma issue também começa, desde que o papel Issues tenha um agente da conta.

**Limites**

- Uma worktree com alterações por commitar fica ao fechar (a linha da auditoria diz quais); ao sair da app, as worktrees ficam todas.
- O agente da conta não tem as ferramentas do Co-Dev que fecham a issue, a bloqueiam com uma dúvida ou provam o TDD: isso fica contigo, no Project.
- Os comandos que o agente corre sozinho na shell dele não passam pela revisão de blocos nem contam para a issue.

<sub>Cobre: `codev:engine-role-issue`</sub>

### Ditar na caixa de escrita

**Onde:** chat do Co-Dev › o microfone da caixa de escrita · chat do Co-Dev › «/» › Língua do ditado…

Falas e o texto aparece na caixa, no sítio do cursor, por enviar. Na app a gravação e a transcrição correm no teu computador (whisper.cpp): o áudio não sai dele. No browser usa-se o reconhecimento de voz do próprio browser, se o tiver.

**Como usar**

1. Clica no microfone e fala. Clica outra vez, ou carrega em Enter, para terminar: o texto entra na caixa e só segue quando o enviares.
2. Esc deita fora a gravação.
3. Se faltar instalar alguma coisa, a caixa diz o quê, com o comando de cada peça e um «Copiar». No macOS: `brew install whisper-cpp ffmpeg` e o modelo de voz.
4. Na primeira vez o macOS pergunta se o dxtutor pode usar o microfone: permite.

**Fluxo (por dentro)**

1. `dictation_start` arranca o gravador encontrado (`pw-record`, `parecord`, `arecord` ou `ffmpeg`) para um ficheiro temporário; `dictation_stop` pára-o, transcreve com o `whisper-cli` e apaga o ficheiro.
2. Os programas procuram-se no `PATH` da tua shell de login, e no macOS também nas pastas do Homebrew.

**Dicas**

- Por omissão o ditado é na língua da interface. Para falares noutra, escolhe-a em vez de «Automática»: em frases curtas a detecção falha.
- O microfone é o escolhido nas Definições do Sistema.

**Limites**

- Uma gravação com mais de 10 minutos é descartada.
- No macOS, sem permissão o microfone só dá silêncio: a caixa diz onde se permite, e é preciso voltar a abrir a app.
- No Windows a app não grava.

<sub>Cobre: `codev:cc-mic`, `codev:cc-note-copy`, `codev:cc-note-close`</sub>

### O revisor independente no agente da tua conta

**Onde:** Definições › Agentes › Quem faz cada papel › Revisor

Escolhe o agente da tua conta que faz a revisão independente antes de integrar («Pedir revisão» no painel «Rever e integrar»), em vez do modelo com chave. A revisão é a mesma: as verificações obrigatórias correm primeiro, o agente recebe o mesmo pedido e responde critério a critério, com evidência; a evidência é verificada contra o candidato antes de ficar.

**Como usar**

1. Em «Revisor», escolhe o agente instalado (ou «O modelo com chave de API» para voltar).
2. No painel «Rever e integrar» da issue, «Pedir revisão»: a aprovação mostra, além das verificações, o comando exacto do agente que vai rever.
3. No fim, a tabela do revisor mostra-o como `acp:<agente>`; o uso conta no teu plano e o dxtutor não lê tokens.

**Fluxo (por dentro)**

1. `reviewerAgent` (domain/role-engines.ts) dá o agente escolhido (`dx2.codevReviewEngine`) se ainda estiver instalado; o `services.codevReview.reviewer()` junta-o como `account`.
2. `codev_review_state` com `account` acrescenta ao plano a linha do revisor (`codev_review::account::plan_line`, o comando de `acp_host::reviewer_line`); `codev_review_request` com `account` só corre esse plano (`request_on_account`).
3. Depois das verificações, o `acp_host::start_reviewer` corre o agente na worktree temporária SÓ de leitura: o anfitrião recusa ele mesmo cada escrita e cada permissão, auditadas, sem perguntar a ninguém; não recebe o servidor MCP.
4. Sem a ferramenta `review_verdict`, o agente termina com o veredicto num bloco ```json (`account::verdict_json`); o `ReviewVerdictTool` verifica-o como ao modelo e o que não bate volta-lhe com o motivo, até três respostas (`account::review_by`).

**Dicas**

- Se o agente não estiver instalado ou precisar que entres na conta, «Pedir revisão» pergunta-te primeiro quem revê desta vez.

**Limites**

- Só a revisão que tu pedes: as revisões que a autonomia (fase 5) pede continuam no modelo com chave, porque ninguém aprova o comando do agente no momento.
- Um agente que não chega a um veredicto válido em três respostas deixa a revisão «failed», como o modelo.

<sub>Cobre: `codev:engine-role-review`</sub>

---

## Rever e integrar (a porta de integração do Multi Co-Dev)

O trabalho de um Co-Dev só entra no ramo por omissão quando três condições valem ao mesmo tempo, para o código tal como está agora: as verificações obrigatórias do projecto passaram exactamente na árvore que ia entrar, o revisor Co-Dev confirmou cada critério de aceitação com evidência (ou, com o revisor desligado, uma pessoa reviu a alteração), e o responsável registou a aprovação funcional para os critérios actuais. O painel mostra as três com a sua evidência e só deixa integrar quando todas valem — e quem decide é o backend, outra vez, no momento do clique.

<sub>Código: `ui-app/src/features/integration/`, `src-tauri/src/codev_review.rs`, `src-tauri/src/commands/codev_review.rs`, `crates/tutor-board/src/project/integration.rs`, `crates/tutor-board/src/project/reviewer.rs`, `crates/tutor-eval/src/gitwork/integrate.rs`, `crates/tutor-eval/src/secscan.rs`, `src-tauri/src/codev_autonomy.rs`, `src-tauri/src/codev_pr.rs`, `src-tauri/src/commands/codev_autonomy.rs`, `crates/tutor-board/src/project/autonomy.rs`, `crates/tutor-eval/src/gitwork/publish.rs` · revisto em 2026-12-31</sub>

| Acção | Onde |
|---|---|
| [Abrir o painel «Rever e integrar»](#abrir-o-painel-rever-e-integrar) | Faixa «Co-Devs» › botão ⇥ de uma issue com ramo · Project › painel da issue › secção «Integration» › «Review & integrate…» |
| [Pedir revisão](#pedir-revisao) | Painel «Rever e integrar» › «Request review» |
| [Devolver os achados ao Co-Dev, ou abrir issues para eles](#devolver-os-achados-ao-co-dev-ou-abrir-issues-para-eles) | Painel «Rever e integrar» › condição 2 › «Return to the Co-Dev» e «Open N issue(s)» |
| [Desligar o revisor e rever no lugar dele](#desligar-o-revisor-e-rever-no-lugar-dele) | Painel «Rever e integrar» › condição 2 › «Turn off…», «Approve the change…» e «Do not approve…» |
| [Ler a análise de segurança e aceitar um risco](#ler-a-analise-de-seguranca-e-aceitar-um-risco) | Painel «Rever e integrar» › condição 1 › «Security analysis of the change» |
| [Integrar](#integrar) | Painel «Rever e integrar» › «Integrate» |
| [Abrir um pull request (em vez do merge local)](#abrir-um-pull-request-em-vez-do-merge-local) | Painel «Rever e integrar» › secção «Autonomy and pull request» › «Open a pull request» |
| [Delegar no Co-Dev (autonomia)](#delegar-no-co-dev-autonomia) | Painel «Rever e integrar» › secção «Autonomy and pull request» › «Delegations» › «Delegate» |
| [Pausar a autonomia](#pausar-a-autonomia) | Painel «Rever e integrar» › secção «Autonomy and pull request» › «Pause autonomy» / «Resume autonomy» |

### Abrir o painel «Rever e integrar»

**Onde:** Faixa «Co-Devs» › botão ⇥ de uma issue com ramo · Project › painel da issue › secção «Integration» › «Review & integrate…»

Mostra a porta de integração da issue: o ramo e quantos commits tem que o ramo por omissão não tem, e as três condições — cada uma com um ✓ ou um ✕ e o porquê — e, por baixo, porque é que «Integrate» está desligado.

**Como usar**

1. Na faixa «Co-Devs», carrega no ⇥ do cartão da issue (ou de uma worktree guardada); ou abre a issue no Project e carrega em «Review & integrate…».
2. ⟳ relê a porta; Esc ou ✕ fecham o painel.

**Fluxo (por dentro)**

1. `codev_review_state` (só leitura) lê a revisão mais recente da issue, as pontas de agora (o ramo que a pasta do projecto tem — o ramo por omissão — e o ramo da issue), as verificações obrigatórias, os critérios e a aprovação funcional, e pergunta a porta (`tutor_board::project::integration::gate`).
2. Cada condição vem como um código (por exemplo `stale_head`: o ramo da issue andou desde a revisão) que o painel diz por palavras; um código que o painel não conhece nunca aparece como «ok».
3. O comando de cada botão (pedir a revisão, integrar) vem do backend: o painel mostra-o no diálogo de aprovação tal como vai correr.

**Dicas**

- Alterações por commitar na worktree do Co-Dev não entram em nenhuma revisão: o painel avisa. Faz «Commit» na faixa antes de pedir a revisão.
- Num workspace com vários projectos, o título diz o projecto da issue («DX-2 (apps/web)»): a mesma chave noutro projecto é outra issue. As verificações obrigatórias são as do projecto e correm na pasta dele; o merge é no repositório do workspace.

<sub>Cobre: `codev:codevs-integrate`, `pj-integration`, `integration:close`, `integration:refresh`</sub>

### Pedir revisão

**Onde:** Painel «Rever e integrar» › «Request review»

Funde o ramo da issue na ponta actual do ramo por omissão numa worktree temporária, corre lá as verificações obrigatórias e as regras de arquitectura e, se tudo passar, pede ao revisor Co-Dev que confirme os critérios de aceitação um a um, com evidência. Nada muda nos teus ramos.

**Como usar**

1. Carrega em «Request review»: o diálogo de aprovação mostra os comandos exactos (o merge, a worktree temporária e cada verificação, com a pasta onde corre). Aprova.
2. Acompanha os passos no painel («A correr tests…», «O revisor Co-Dev está a ler a alteração…»); «Stop» pára a revisão.
3. No fim vês cada verificação (comando, exit, tempo e o fim da saída, com os segredos mascarados) e a tabela do revisor: critério, cumprido / não cumprido / por esclarecer, e a evidência (ficheiros e linhas, testes, saída).
4. Por baixo, em «Bugs, gaps and engineering», vês os defeitos que o revisor encontrou: a gravidade, o tipo, o ficheiro e as linhas, quando falha e como corrigir. Um grave desliga o «Integrate»; os outros são avisos.
5. Sem verificações obrigatórias, o painel oferece o comando de testes detectado na pasta («Use … as the mandatory check»); senão, define-as nas definições do Project.

**Fluxo (por dentro)**

1. `codev_review_request` corre só o plano aprovado (se as pontas ou as verificações mudaram entretanto, recusa e mostra o plano novo) e regista-o no registo de auditoria antes de correr (`review.request`, sem auditoria não corre) e com o resultado.
2. O candidato é calculado sem tocar em nada (`git merge-tree --write-tree`) e guardado como um commit de merge que nenhum ramo aponta ainda (`git commit-tree`, com `refs/dxtutor/review/<issue>` para não se perder); um conflito diz os ficheiros e acaba aí.
3. A worktree temporária fica em `<dados da app>/integration/<repositório>/<issue>`, destacada nesse commit, e sai no fim. As verificações correm lá, uma a uma, todas (mesmo depois de uma falhar), com o ambiente da shell de login; o fim da saída é mascarado.
4. As regras do arquitecto (`.dxtutor/architecture.toml`) correm sobre cada ficheiro que o candidato muda; o secret scan do que ele traz também corre (mostrado agora, exigido ao integrar).
5. Com a porta guiada do projecto ligada e uma especificação (`docs/spec`), a revisão confirma que ela acompanhou a mudança, lida como o candidato a tem (`spec::follow`): um requisito que a issue nomeia e não existe, um `RF` da issue cujo `Código:` não cobre o código de produção que mudou, código de produção que nenhum requisito cobre, um erro num ficheiro da especificação que a mudança tocou ou num item que lhe diz respeito. Cada achado fecha a primeira condição da porta (como uma regra partida) e fica em `integration_reviews.spec` (migração 22).
6. Só com tudo verde corre o revisor: um agente com ferramentas só de leitura (`read`, `glob`, `grep`) na worktree temporária e a ferramenta `review_verdict`; recebe o diff, os critérios, a DoD, os resultados das verificações e os requisitos da especificação que a mudança toca, com os critérios deles (um critério cumprido à custa de contradizer um requisito que não foi actualizado é «não cumprido»), não o repositório inteiro. A evidência que dá é verificada contra o candidato (o ficheiro existe e tem essas linhas, o teste existe, a verificação correu); o que não bate volta-lhe para corrigir. Corre com o provedor e o modelo do Co-Dev.
7. O `review_verdict` traz também `findings`: bugs, lacunas, testes em falta e problemas de desenho, cada um com ficheiro e linhas verificados no candidato. Só um bug ou uma lacuna, com o cenário em que falha, pode ser grave; um grave fecha a porta (`defects`) e pára a autonomia.
8. Tudo fica na base do Project (`integration_reviews`, migração 19) com as pontas, o commit e a árvore exactos.

**Limites**

- As verificações correm numa árvore acabada de sair do git: têm de instalar o que precisam (por exemplo `npm ci && npm test`).
- Se uma verificação falhar, uma regra partir ou a especificação não acompanhar, o revisor não corre (não gasta tokens numa alteração que não pode entrar).
- O revisor pode enganar-se. Se um defeito grave não o for, pede a revisão outra vez: o veredicto novo substitui o antigo.
- Uma revisão feita antes de o revisor procurar defeitos di-lo no painel: não quer dizer que não os haja.
- A especificação lê-se no momento da revisão: ligar a porta guiada depois não torna velha uma revisão já feita.
- O revisor nunca age sozinho: só corre quando pedes a revisão.

<sub>Cobre: `integration:request`, `integration:cancel`, `integration:detected`</sub>

### Devolver os achados ao Co-Dev, ou abrir issues para eles

**Onde:** Painel «Rever e integrar» › condição 2 › «Return to the Co-Dev» e «Open N issue(s)»

Dá destino ao que o revisor encontrou. Os achados graves voltam ao Co-Dev da issue com o texto deles, no máximo 2 voltas; depois a issue fica bloqueada e espera por uma pessoa. Cada um dos outros vira uma issue no backlog, ligada a esta, e o mesmo achado nunca abre duas.

**Como usar**

1. Clica «Return to the Co-Dev»: a issue volta a «Em curso». A sessão Co-Dev aberta dela recebe os achados; sem sessão, a issue começa outra vez com eles no pedido.
2. Quando o Co-Dev acabar a issue outra vez, commita o trabalho e pede outra revisão.
3. Clica «Open N issue(s)» para os achados que não bloqueiam. O painel passa a mostrar a chave de cada uma.
4. Se a issue ficar bloqueada depois das 2 voltas, lê os achados, desbloqueia-a no Project e decide: as voltas recomeçam.

**Fluxo (por dentro)**

1. `codev_review_return` só aceita a revisão mais recente, com o ramo onde foi revisto, uma vez por revisão; regista `review.return` no registo de auditoria antes e com o resultado. As voltas ficam em `review_returns` (migração 28).
2. `project_issue_prompt` junta ao pedido da issue os achados da revisão mais recente, marcados como dados.
3. `codev_review_open_issues` reconhece um achado pelo tipo, pelo ficheiro e pelas palavras, mesmo dito de outra forma (`finding_issues`, migração 28), e liga a issue nova a esta (`found_in`); regista `review.issues`.

**Limites**

- As issues novas não estão Ready e não têm critérios de aceitação: decide-as uma pessoa.
- Um achado cuja issue apagaste não abre outra.
- Dois achados do mesmo tipo no mesmo ficheiro, ditos quase com as mesmas palavras, contam como um.

<sub>Cobre: `integration:return`, `integration:issues`</sub>

### Desligar o revisor e rever no lugar dele

**Onde:** Painel «Rever e integrar» › condição 2 › «Turn off…», «Approve the change…» e «Do not approve…»

Liga ou desliga o revisor Co-Dev, no projecto inteiro ou só na sprint da issue. Desligado, nenhum modelo revê: depois das verificações, uma pessoa lê a alteração e aprova-a, ou diz o que está mal, e o nome dela fica na porta. A porta nunca fica sem revisão.

**Como usar**

1. Clica «Turn off…» na linha do projecto ou na da sprint e escreve o motivo. O painel passa a dizer quem o desligou, quando e porquê.
2. Pede a revisão: correm as verificações, as regras e a análise de segurança, e a condição 2 fica à espera de uma pessoa.
3. Lê a alteração com o `git diff` que o painel mostra, à luz dos critérios listados por baixo.
4. Clica «Approve the change…», ou «Do not approve…» com o que está mal. Podes mudar de ideias até a alteração ser integrada.
5. Para o ligar outra vez, clica «Turn on». Na sprint, «As the project» volta a seguir a escolha do projecto.

**Fluxo (por dentro)**

1. `codev_reviewer_set` grava a escolha (`reviewer_switch`, migração 29) e regista `review.reviewer` no registo de auditoria antes e com o resultado. A escolha da sprint ganha à do projecto.
2. `codev_review_person` pergunta primeiro a porta: só aceita a revisão mais recente, com as verificações a valer para as pontas e os critérios de agora. Grava quem, quando e a nota (`integration_reviews.person`) e regista `review.person`.
3. Com a autonomia delegada, ela pára e espera por essa pessoa; aprovada a alteração, segue pela porta.

**Dicas**

- O pull request diz que foi uma pessoa a rever, e quem, em vez do revisor.

**Limites**

- Com pessoas no `team.json`, só um Product Owner ou um Tech Lead liga e desliga o revisor, e quem revê é um Developer, Tech Lead ou Arquitecto que não seja o responsável da issue. Sem pessoas, é quem está ao teclado.
- Uma revisão só conta para o modo em que foi pedida: ligar ou desligar o revisor depois obriga a pedi-la outra vez.
- A escolha fica nesta máquina: não vai no ficheiro do Project partilhado.
- «Do not approve…» não devolve a issue ao Co-Dev: corrige-a no ramo e pede outra revisão.

<sub>Cobre: `integration:reviewer`, `integration:person-approve`, `integration:person-refuse`</sub>

### Ler a análise de segurança e aceitar um risco

**Onde:** Painel «Rever e integrar» › condição 1 › «Security analysis of the change»

Cada revisão analisa a segurança da alteração antes do revisor (OWASP Top 10:2025): as regras do dxtutor nas linhas acrescentadas, os scanners instalados (ruff, gosec, semgrep com as regras do projecto), o clippy com uma lista fechada de 15 verificações no código Rust (memória por inicializar, conversões inválidas e ponteiros crus desprotegidos bloqueiam; um `unsafe` sem explicação e permissões de ficheiros mal dadas só avisam) e as vulnerabilidades conhecidas dos pacotes que a alteração acrescenta ou actualiza (cargo-audit, npm audit, pip-audit para um requirements com versões fixas, ou o osv-scanner — que lê um módulo Go pelo go.mod — ou o trivy). Um achado alto bloqueia a porta; um verificador de dependências em falta ou que falha também é um achado alto — nunca passa a verde; e uma vulnerabilidade sem gravidade conhecida (o pip-audit nunca a dá) conta como alta.

**Como usar**

1. Corrige o achado no ramo da issue e pede a revisão outra vez — é o caminho normal.
2. Se o risco for aceitável, escolhe por quantos dias (7, 14 ou 30) e carrega em «Accept risk…»: o diálogo de aprovação pede um motivo. Depois pede a revisão outra vez: o achado aceite já não bloqueia.
3. «Revoke» num risco aceite volta a fazê-lo bloquear.

**Fluxo (por dentro)**

1. A revisão grava a análise (`integration_reviews.security`, migração 24) e a porta lê os riscos aceites no momento em que é perguntada: um risco que expira volta a bloquear sem mais nada.
2. `codev_review_accept_risk` só aceita um achado da última revisão, com motivo, e pergunta o papel no Rust (Tech Lead, Arquitecto ou PO quando o `team.json` define pessoas); regista `review.risk.accept` no registo de auditoria antes e com o resultado, e guarda-o na mesma tabela dos riscos de IaC (no máximo 30 dias). `codev_review_revoke_risk` revoga-o (auditado).
3. A autonomia delegada nunca aceita um risco: pára e diz porquê.

**Limites**

- Só se analisam as linhas que a alteração acrescenta e os pacotes que ela traz: o que já estava no ramo por omissão não bloqueia uma alteração que não lhe mexe.
- O clippy compila a alteração, o que corre código dela (`build.rs`, macros): só o faz dentro da sandbox do sistema, sem rede e sem escrever no projecto. Sem sandbox, sem clippy, ou com uma dependência que nunca foi descarregada, a análise diz que não correu e isso não bloqueia. Uma revisão de um projecto Rust demora mais, porque compila de raiz.
- As regras próprias são padrões de linha; o revisor Co-Dev lê o diff inteiro contra o OWASP à parte (condição 2).

<sub>Cobre: `integration:risk-accept`, `integration:risk-revoke`</sub>

### Integrar

**Onde:** Painel «Rever e integrar» › «Integrate»

Avança o ramo por omissão para exactamente o commit revisto (fast-forward), só quando as três condições valem para as pontas de agora. Nunca faz push, nunca força.

**Como usar**

1. Com os três ✓, carrega em «Integrate»: o diálogo de aprovação mostra o comando exacto (`git -C … merge --ff-only <commit>`, e a remoção da worktree do Co-Dev se estiver limpa). Aprova.
2. Se o secret scan encontrar algo no que a alteração traz, pede um motivo (fica registado) antes de continuar.
3. No fim, a issue anda no Project pelas regras do método (para Done se a DoD estiver cumprida; senão fica e a actividade diz porquê) e o Co-Dev da issue fecha.

**Fluxo (por dentro)**

1. `codev_review_integrate` pergunta a porta outra vez com os factos lidos nesse momento; com uma condição a falhar, recusa e diz qual. Depois confirma que o comando é o aprovado e regista `review.integrate` no registo de auditoria antes (sem auditoria não corre) e com o resultado.
2. Tira um undo snapshot (o «Undo» do Commit Graph repõe o ramo), corre o secret scan do que o commit revisto traz e faz `git merge --ff-only` na pasta do projecto: a árvore de trabalho acompanha; alterações por commitar que o git sobreporia param tudo e nada muda.
3. O Project liga o commit à issue, regista «integrada» e anda com ela passo a passo pelas regras normais (WIP, test-first, DoD), sem excepções; onde uma regra recusa, fica com uma entrada «held».
4. Pelas regras da fase 3: a sessão Co-Dev aberta da issue fecha (as reservas voltam e a worktree sai se estiver limpa); sem sessão, a worktree sai se estiver limpa (auditado). O ramo fica.

**Limites**

- O ramo por omissão é o que a pasta do projecto tem em uso; se mudares de ramo depois da revisão, a revisão deixa de valer.
- Se o ramo da issue, o ramo por omissão, as verificações ou os critérios mudarem depois da revisão, ela deixa de valer: pede outra. Uma aprovação funcional dada para outros critérios também não vale.

<sub>Cobre: `integration:integrate`</sub>

### Abrir um pull request (em vez do merge local)

**Onde:** Painel «Rever e integrar» › secção «Autonomy and pull request» › «Open a pull request»

Com a porta aberta (as três condições a valer para as pontas de agora), envia o ramo da issue para o remoto e abre um pull request no GitHub cujo texto leva a evidência da porta: cada verificação com o commit candidato, o veredicto do revisor critério a critério com a evidência, e quem deu a aprovação funcional e quando. O merge fica com o GitHub e os revisores de lá: o dxtutor não faz merge de pull requests.

**Como usar**

1. Abre o painel da issue; com os três ✓, a secção «Autonomy and pull request» mostra «Open a pull request» e o estado do `gh` (instalado, com sessão iniciada).
2. Carrega no botão: o diálogo de aprovação mostra o push exacto (o remoto, o commit revisto e o ramo) e o `gh pr create` que se segue. Aprova.
3. Se o secret scan encontrar algo no que o ramo traz, pede um motivo (fica registado) antes de enviar.
4. Depois, o painel mostra o pull request aberto e o estado dele no GitHub (aberto, merged, revisão, verificações), só de leitura.

**Fluxo (por dentro)**

1. `codev_pr_state` (só leitura) pergunta a porta, o remoto (`git ls-remote`) e o `gh` (`gh --version`, `gh auth status`; com um pull request aberto, `gh pr view`).
2. `codev_pr_open` pergunta a porta outra vez, confirma que o texto é o aprovado, confirma que o `gh` está instalado e com sessão ANTES de enviar nada, regista `review.pr` no registo de auditoria antes (sem auditoria não corre) e com o resultado, corre o secret scan e faz `git push --porcelain -- <remoto> <commit revisto>:refs/heads/<ramo da issue>`.
3. Regras do push (no Rust, `tutor_eval::gitwork::publish`): nunca o ramo por omissão nem o ramo por omissão do remoto (nem `main`/`master`/`trunk`), nunca forçado (nada de `--force` nem `+`; um push que não seria fast-forward é recusado), nunca para um ramo remoto que o dxtutor não criou, e nunca pede credenciais (um remoto que precise de login falha e diz porquê).
4. O texto do pull request (`tutor_board::project::autonomy::pr_body`) é mascarado antes de sair da máquina; o pull request fica na base do Project (`integration_prs`, migração 20) e na actividade da issue.

**Limites**

- Sem o `gh` instalado, ou sem sessão iniciada, o painel diz-o e nada é enviado: inicia tu a sessão (`gh auth login`); o dxtutor nunca o faz por ti.
- Um pull request por revisão: para abrir outro, pede uma revisão nova.
- A issue não anda no Project com o pull request: anda quando o trabalho for integrado.

<sub>Cobre: `integration:pr-open`</sub>

### Delegar no Co-Dev (autonomia)

**Onde:** Painel «Rever e integrar» › secção «Autonomy and pull request» › «Delegations» › «Delegate»

Deixa o Co-Dev fazer sozinho, numa issue ou em toda a sprint dela e por um tempo (no máximo 7 dias), uma ou mais destas acções: pedir a revisão quando a sessão Co-Dev acaba a issue; devolver ao Co-Dev os achados graves e abrir issues para os outros; integrar localmente quando a porta está aberta; ou enviar o ramo e abrir um pull request quando a porta está aberta (estas duas excluem-se). A autonomia nunca salta a porta e nunca dá a aprovação funcional: essa é sempre de uma pessoa.

**Como usar**

1. Escolhe as acções, o âmbito (esta issue, ou a sprint dela) e a validade (8 h, 24 h, 3 dias ou 7 dias) e carrega em «Delegate».
2. O diálogo de aprovação mostra o que fica delegado; aprova. A delegação aparece na lista, com quem a deu e quando expira.
3. «Revoke» retira uma delegação já.
4. Por baixo, «What the autonomy did» mostra cada passo — feito, ou parado e porquê — com as linhas do registo de auditoria que escreveu («audit #N» mostra a linha).

**Fluxo (por dentro)**

1. Quem pode delegar decide o backend (`roles::delegation_check`, com o `.dxtutor/team.json`): numa issue, o responsável dela ou um Product Owner / Tech Lead; numa sprint, um Product Owner / Tech Lead. Sem pessoas no `team.json` nada é imposto (como nos outros papéis). O papel de quem delegou é verificado outra vez antes de cada uso.
2. `codev_autonomy_grant` grava a delegação e a linha de auditoria na mesma transacção (`autonomy_delegations`, migração 20); `codev_autonomy_revoke` igual.
3. O ciclo vive no backend: quando a sessão Co-Dev da issue a acaba (`finish_issue`, a issue em Review), pede a revisão com o mesmo plano que uma pessoa aprovaria; quando uma revisão acaba com todos os critérios cumpridos, ou quando uma pessoa regista a aprovação funcional, integra pelo mesmo caminho do clique (undo snapshot, secret scan, auditoria antes e com o resultado, as regras de movimento do Project sem excepções) — ou abre o pull request.
4. Antes de cada acção o backend lê o interruptor geral, o papel de quem delegou e o limite (6 acções autónomas por hora e por projecto). Cada falha — ponta que andou, conflito, critério não cumprido ou por esclarecer, verificação que falhou, secret scan, `gh` sem sessão — pára e avisa, uma vez: nunca tenta outra vez sozinho.
5. As linhas de auditoria de um passo autónomo dizem-no: modo `autonomous`, decidido por `delegation:<n>:<quem delegou>`.

**Dicas**

- Se a sessão acabou mas o trabalho não está commitado na worktree, a autonomia pára («commita-o»); quando o commitares na faixa «Co-Devs», ela pede a revisão.
- Devolver os achados sozinho precisa da sessão Co-Dev da issue aberta nesta janela; sem ela, a autonomia pára e avisa-te. A correcção também precisa do teu commit antes da revisão seguinte.
- Um achado do secret scan nunca é ultrapassado pela autonomia: integra tu, à mão, e dá o motivo.

<sub>Cobre: `integration:delegate`, `integration:revoke`, `integration:audit`</sub>

### Pausar a autonomia

**Onde:** Painel «Rever e integrar» › secção «Autonomy and pull request» › «Pause autonomy» / «Resume autonomy»

O travão de toda a app: com a autonomia em pausa, nenhuma acção autónoma corre em nenhum projecto (o backend verifica-o antes de cada uma), e as revisões autónomas a correr param.

**Como usar**

1. Carrega em «Pause autonomy»: pára logo, sem diálogo.
2. Para voltar, carrega em «Resume autonomy» e aprova no diálogo: o que está delegado volta a poder agir.

**Fluxo (por dentro)**

1. `codev_autonomy_pause` grava o interruptor (uma linha para toda a app, `autonomy_switch`) e a linha de auditoria (`autonomy.pause` / `autonomy.resume`) na mesma transacção.

<sub>Cobre: `integration:pause`, `integration:resume`</sub>

---

## Explain · Code review · Under the hood

Ajuda a perceber e a melhorar o ficheiro aberto sem sair do editor. O Explain e o Code review respondem num **painel de documento à direita do código** (não no chat do Co-Dev): o código continua à vista, as referências de linha são clicáveis e o código sugerido vem com realce, diferenças e testes. O Under the hood mostra o que acontece ao ficheiro por baixo (compilador, plano da query, camadas da imagem).

<sub>Código: `ui-app/src/features/codereview.ts`, `ui-app/src/features/codereview/application/doc-session.ts`, `ui-app/src/features/codereview/domain/markdown.ts`, `ui-app/src/features/codereview/domain/prompts.ts`, `ui-app/src/features/codereview/ui/doc-view.ts` · revisto em 2026-11-26</sub>

| Acção | Onde |
|---|---|
| [Explain](#explain) | barra do editor «Explicar» · Ctrl+K E · paleta: «Co-Dev: Explain» |
| [Code review](#code-review) | barra do editor «Rever» · Ctrl+K R · paleta: «Co-Dev: Code Review» |
| [Revisão com IA](#revisao-com-ia) | painel Code review › separador «Revisão com IA» · tab de Code review › «Rever com IA» |
| [Corrigir com IA (um achado)](#corrigir-com-ia-um-achado) | cartão de um achado › «Corrigir com IA» |
| [Rever uma sugestão no código](#rever-uma-sugestao-no-codigo) | documento do Explain › bloco de código com linhas (L12–L20) › «Rever no código» |
| [Aplicar uma sugestão do Explain](#aplicar-uma-sugestao-do-explain) | documento do Explain › bloco de código › «Aplicar» |
| [Código melhorado: Rever no editor, Diferenças / Código, Copiar, Aceitar, Recusar, Reverter](#codigo-melhorado-rever-no-editor-diferencas-codigo-copiar-aceitar-recusar-reverter) | cartão «Código melhorado» no painel |
| [Aceitar e testar: onde quebrou e como corrigir](#aceitar-e-testar-onde-quebrou-e-como-corrigir) | cartão «Código melhorado» › «Aceitar e testar» · «Correr os testes outra vez» |
| [Barra do painel de documento](#barra-do-painel-de-documento) | cabeçalho do painel |
| [Under the hood](#under-the-hood) | barra do editor «Por baixo do capô» · Ctrl+K U · paleta: «Co-Dev: Under the Hood» |

### Explain

**Onde:** barra do editor «Explicar» · Ctrl+K E · paleta: «Co-Dev: Explain»

Explica o ficheiro aberto — ou só a selecção — num documento markdown no painel à direita: resumo, como funciona, peças principais, a que ter atenção e sugestões.

**Como usar**

1. Abre um ficheiro. Para explicar só um excerto, selecciona-o primeiro.
2. Carrega em «Explain» na barra por cima do código (ou Ctrl+K E).
3. Lê o documento a chegar no painel; clica numa referência como `L12` para saltar para essa linha.
4. Usa «Pré-visualização / Markdown», copiar, gerar de novo ou «Continuar no chat» na barra do painel.
5. Gostaste de uma sugestão? Carrega em «Aplicar» no bloco de código dela (ver «Aplicar uma sugestão do Explain»).

**Fluxo (por dentro)**

1. O motor (`review-engine.ts`) escolhe o ficheiro (o separador activo, senão a primeira alteração) e colhe a selecção e a linha onde começa.
2. O caso de uso `doc-session.ts` monta o pedido (`domain/prompts.ts`): código numerado, secções fixas, citar linhas como `L12`, na língua da interface.
3. Com um modelo ligado (desktop: qualquer provider activo; browser: o Claude ao vivo), pede o texto em streaming sem ferramentas e desenha-o a cada pedaço.
4. Sem modelo, mostra um resumo local tirado do código: símbolos, primeiro comentário, problemas actuais e achados das regras.
5. O markdown é analisado no domínio (`domain/markdown.ts`) e desenhado com o realce do editor (`ui/doc-view.ts`).

**Dicas**

- Explica uma selecção pequena para respostas mais precisas: as linhas citadas são as reais do ficheiro.
- Um pedido novo cancela o anterior; o painel nunca mistura respostas.
- O painel fica aberto quando trocas de separador; arrasta a margem esquerda para o alargar.

**Limites**

- O Explain não muda o ficheiro.
- O ficheiro vai até ~24 000 caracteres no pedido; o resto é cortado.

<sub>Cobre: `tabs:explainCmd`, `cmd:Co-Dev: Explain`</sub>

### Code review

**Onde:** barra do editor «Rever» · Ctrl+K R · paleta: «Co-Dev: Code Review»

Abre a revisão interactiva do ficheiro no painel: pontuação, achados das regras por severidade com o excerto do código, os analisadores do projecto e a revisão com IA.

**Como usar**

1. Com o ficheiro aberto, carrega em «Rever» (ou Ctrl+K R).
2. Vê a pontuação e filtra por severidade (bug, risk, perf, style) nos botões por cima da lista.
3. Em cada achado: «Ir para a linha», «Corrigir com IA» ou «Descartar».
4. Passa para «Revisão com IA» para uma revisão sénior com o ficheiro melhorado.

**Fluxo (por dentro)**

1. As regras locais (`domain/review.ts`) correm logo, sobre o conteúdo do editor; a pontuação é 100 menos as penalidades (`domain/scoring.ts`).
2. No desktop com pasta, os analisadores instalados (clippy/rustc, go vet, ruff, …) correm uma vez sobre o ficheiro gravado (`review_code`) e juntam-se por baixo.
3. Filtros e descartados guardam-se por ficheiro e valem no painel e na tab.

**Dicas**

- Descartar não apaga nada: «Mostrar» lista os descartados e «Repor» trá-los de volta; os descartados não vão para a revisão com IA.
- «Verificar de novo» volta a correr os analisadores (depois de gravares mudanças).

**Limites**

- As regras apontam evidência; não provam que o código está certo — os testes provam.

<sub>Cobre: `tabs:reviewCmd`, `cmd:Co-Dev: Code Review`, `cr:filter`, `cr:dismiss`, `cr:restore`, `cr:show-dismissed`, `cr:rerun`, `cr:tab`, `cr:goto`, `open-line`</sub>

### Revisão com IA

**Onde:** painel Code review › separador «Revisão com IA» · tab de Code review › «Rever com IA»

Uma revisão sénior do ficheiro inteiro: veredicto, achados confirmados, o ficheiro todo melhorado com as correcções aplicadas e como testar.

**Como usar**

1. No painel de Code review abre «Revisão com IA» e carrega em «Rever com IA».
2. Lê o veredicto e os achados; o código melhorado aparece num cartão à parte quando a resposta termina.

**Fluxo (por dentro)**

1. O pedido leva o código numerado e os achados das regras (sem os descartados) para o modelo confirmar ou descartar.
2. O modelo devolve o ficheiro inteiro num bloco ```<lang> improved; o painel tira-o do documento e mostra-o no cartão «Código melhorado».
3. Se o modelo não marcar o bloco, vale o maior bloco com pelo menos metade das linhas do original.

**Dicas**

- Sem modelo ligado, o separador diz como ligar um (Definições: Claude, OpenAI, Gemini ou Ollama).

<sub>Cobre: `cr:ai-review`</sub>

### Corrigir com IA (um achado)

**Onde:** cartão de um achado › «Corrigir com IA»

Pede ao modelo a correcção de UM achado: a causa, a correcção e o ficheiro inteiro corrigido.

**Como usar**

1. Num cartão de achado, carrega em «Corrigir com IA».
2. O painel passa para a «Revisão com IA» com a resposta.

**Fluxo (por dentro)**

1. O pedido foca a linha e o título do achado; o resto é igual à revisão com IA (o ficheiro corrigido no bloco `improved`).

<sub>Cobre: `cr:fix-ai`</sub>

### Rever uma sugestão no código

**Onde:** documento do Explain › bloco de código com linhas (L12–L20) › «Rever no código»

Uma sugestão que diz as linhas que substitui leva os números REAIS do ficheiro, o rótulo «L12–L20» abre o ficheiro nessas linhas, e «Rever no código» põe-na no sítio e dá-te a decisão no editor, bloco a bloco — sem pedir nada ao modelo.

**Como usar**

1. No documento do Explain, um bloco com o rótulo «L12–L20» é uma sugestão que sabe onde vai.
2. Carrega no rótulo para só ires ver o sítio; carrega em «Rever no código» para a pôr lá.
3. No editor, aceita (✓) ou rejeita (✗) cada bloco: só o que aceitares fica escrito.
4. O Ctrl+Z desfaz o que aceitaste.

**Fluxo (por dentro)**

1. O pedido do Explain manda o modelo pôr em cada sugestão as linhas que ela substitui, no info do bloco (```rust L12-L20); sem isso, o bloco fica como qualquer outro.
2. `domain/suggestion.ts` lê o alvo (do bloco, ou da última linha citada na prosa antes dele) e confere-o contra o ficheiro.
3. Antes de escrever, confere se aquelas linhas ainda são as que a explicação viu; se andaram, procura esse texto no ficheiro actual e só avança se o encontrar uma vez.
4. O ficheiro com a sugestão no sítio vai para a MESMA revisão de hunks do Co-Dev (`proposeInEditor`); nada se escreve por fora do editor.

**Dicas**

- Uma sugestão já aplicada mostra «✓ Aplicado» e não se aplica outra vez.
- Os blocos de comandos e de saída (bash, texto, JSON…) nunca ganham alvo.

**Limites**

- Sem o editor de propostas (no browser) o bloco mostra as linhas reais mas não há «Rever no código».
- Se mexeres no ficheiro depois da explicação e o texto daquelas linhas já não existir, não se escreve nada: pede a explicação outra vez.

<sub>Cobre: `cr:block-review`</sub>

### Aplicar uma sugestão do Explain

**Onde:** documento do Explain › bloco de código › «Aplicar»

Integra uma sugestão do Explain no ficheiro e mostra as diferenças para aceitares ou recusares — nada muda no ficheiro sem o teu «Aceitar».

**Como usar**

1. No documento do Explain, passa o rato por um bloco de código sugerido e carrega em «Aplicar».
2. Lê o «O que muda» e as diferenças (+/−) no cartão «Código melhorado».
3. «Aceitar e testar» aplica e corre os testes; «Recusar» deita a proposta fora.
4. «← Voltar à explicação» regressa ao documento do Explain.

**Fluxo (por dentro)**

1. O bloco (o trecho sugerido), o texto da explicação e o ficheiro numerado vão ao modelo com o pedido de integrar só aquela mudança (`applySuggestionPrompt`).
2. O modelo devolve o ficheiro inteiro num bloco ```<lang> improved; o painel compara-o com o ficheiro actual e abre nas diferenças.
3. A proposta guarda o documento de onde veio, para o «Voltar».

**Dicas**

- Os blocos de comandos e de saída (bash, texto, JSON…) não têm «Aplicar»: copia-os.
- Se a proposta mexer em mais do que devia, recusa e gera de novo — ou pede ao Co-Dev no chat.

**Limites**

- Precisa de um modelo ligado (o Explain sem modelo é só um resumo local).

<sub>Cobre: `cr:apply-block`, `cr:back`</sub>

### Código melhorado: Rever no editor, Diferenças / Código, Copiar, Aceitar, Recusar, Reverter

**Onde:** cartão «Código melhorado» no painel

Mostra o ficheiro proposto como diferenças (+/−) contra o actual ou com realce. «Rever no editor» escreve as mudanças no próprio ficheiro, só nas linhas que mudam, e aceitas ou rejeitas cada bloco lá; ou aceitas tudo de uma vez, ou recusas.

**Como usar**

1. «Rever no editor» (o botão principal): o ficheiro abre, cada bloco é escrito no sítio dele com as linhas antigas riscadas, e decides cada um com ✓ / ✗ no próprio bloco; quando acabas, os testes correm no separador «Tests».
2. O cartão abre nas «Diferenças»; «Código» mostra o ficheiro proposto inteiro.
3. «Aceitar e testar» escreve o código no ficheiro e corre logo os testes (no browser: «Aceitar», sem testes).
4. «Recusar» deita a proposta fora; o ficheiro não muda.
5. Depois de aceitar, «Reverter» repõe o ficheiro como estava.

**Fluxo (por dentro)**

1. As diferenças são linha a linha (`features/diff/domain/diff.ts`) contra o conteúdo actual do editor.
2. «Rever no editor» entrega a proposta às propostas locais do Co-Dev (`codev/application/local-proposals.ts`): os blocos saem do diff (`codev/domain/proposal.ts`) e passam pela mesma revisão de hunks do agente v2; no fim só os aceites são escritos.
3. Aceitar guarda primeiro o conteúdo anterior; Reverter (ou Recusar depois de aceite) escreve-o de volta.

**Dicas**

- O cabeçalho do cartão fica colado ao topo enquanto percorres o código, com as acções sempre à mão.

**Limites**

- Se o ficheiro mudar entretanto, «Reverter» repõe a versão de antes de aceitar (perde as mudanças feitas depois).

<sub>Cobre: `cr:code-view`, `cr:copy-improved`, `cr:accept`, `cr:deny`, `cr:revert`, `cr:review-editor`</sub>

### Aceitar e testar: onde quebrou e como corrigir

**Onde:** cartão «Código melhorado» › «Aceitar e testar» · «Correr os testes outra vez»

Aplica o código proposto e corre os testes do projecto com ele. Se falharem, diz ONDE quebrou (ficheiro:linha clicável), que testes falharam, uma dica pelo tipo de falha, e deixa pedir a correcção.

**Como usar**

1. Carrega em «Aceitar e testar».
2. Verde: fica aplicado e marcado «✓ Feito». Vermelho: lê a dica 💡 e clica no primeiro sítio de «Onde quebrou» para ir à linha.
3. Escolhe «✦ Corrigir os testes que falham» (o modelo propõe nova versão, que voltas a aceitar e testar), «Perguntar ao Co-Dev» (leva o ficheiro e a falha para o chat) ou «Reverter».

**Fluxo (por dentro)**

1. Aplica, grava o editor no disco e espera pela fila de escrita.
2. Corre a suite pelo comando detectado no projecto (`run_tests`, o mesmo que o agente usa para verificar; dentro do contentor quando há sessão).
3. A saída é lida por `domain/test-report.ts` (cargo/rustc, tsc, vitest/jest/node, pytest/unittest, go test): testes que falharam, sítios `ficheiro:linha` e o tipo — não compila, asserção, panic/excepção ou não percebido — que escolhe a dica.
4. «Corrigir os testes que falham» manda ao modelo a saída, os sítios e o ficheiro actual; continua a ser possível reverter até ao original.

**Dicas**

- Verde = «✓ Feito»: a proposta fica marcada como feita, os botões de aplicar desaparecem e a sugestão de onde veio mostra «✓ Feito» — não se aplica outra vez (só «Reverter» a desfaz).
- O primeiro sítio da lista costuma ser a causa; os seguintes, consequências.
- Numa asserção, decide o que está certo — o teste ou a mudança — antes de pedir a correcção.

**Limites**

- Só na app desktop com uma pasta aberta; no browser o «Aceitar» aplica e diz que os testes correm na app.
- Sem comando de testes detectado, o erro do backend aparece no cartão (define "test" em .dxtutor/commands.json).

<sub>Cobre: `cr:test`, `cr:fix-tests`, `cr:fix-in-chat`</sub>

### Barra do painel de documento

**Onde:** cabeçalho do painel

Controla o documento: ver formatado ou o markdown, copiar, parar, gerar de novo, continuar no chat, abrir a revisão em separador e fechar.

**Como usar**

1. «Pré-visualização / Markdown» troca entre o documento formatado e o texto.
2. ⧉ copia o documento; «Copiar» num bloco de código copia só esse bloco (funciona também no WebKitGTK da app desktop).
3. ■ pára a resposta a chegar; ↻ volta a pedir.
4. ✦ «Continuar no chat» põe o ficheiro e o documento como contexto no compositor do Co-Dev (não envia sozinho).
5. No Code review, «Abrir em separador» mostra a mesma revisão em ecrã inteiro; ✕ fecha o painel.

**Fluxo (por dentro)**

1. Fechar o painel pára o pedido em curso; o que já foi aplicado ao ficheiro fica.

<sub>Cobre: `cr:view`, `cr:copy-doc`, `cr:copy-block`, `cr:stop`, `cr:regenerate`, `cr:to-chat`, `cr:as-tab`, `cr:close`, `open-file`</sub>

### Under the hood

**Onde:** barra do editor «Por baixo do capô» · Ctrl+K U · paleta: «Co-Dev: Under the Hood»

Abre uma tab que mostra o que acontece ao ficheiro por baixo: as fases do compilador (Rust), o plano de uma query SQL, o build e o runtime (TS/JS), as camadas de uma imagem (Dockerfile) ou a ordem de arranque (docker-compose).

**Como usar**

1. Com o ficheiro aberto, carrega em «Under the hood» (ou Ctrl+K U).
2. Na app desktop, num ficheiro Java, «Bytecode per line (real)» mostra o bytecode da JVM em que cada linha se transforma, por método. Precisa de um JDK na máquina e compila só esse ficheiro.

**Fluxo (por dentro)**

1. Deriva tudo do código do workspace: o plano da query vem do WHERE e dos CREATE INDEX das migrações; as camadas, das instruções do Dockerfile.
2. Não dá nada por verificado: para confirmar, compila ou corre `EXPLAIN QUERY PLAN` na base de dados.

<sub>Cobre: `tabs:hoodCmd`, `cmd:Co-Dev: Under the Hood`</sub>

---

## Quadro (backlog, sprints e kanban)

O backlog da actividade Tasks e o quadro kanban: as issues de cada sprint. Quem entrega uma issue ao Co-Dev é o Project («Work on it with Co-Dev»). **Cada issue pertence a um projecto**: o quadro vive com a pasta aberta (gravado por pasta, na app desktop) e, sem pasta, não se criam issues.

<sub>Código: `ui-app/src/features/board.ts`, `ui-app/src/features/board/application/board-engine.ts`, `src-tauri/src/board.rs` · revisto em 2026-12-23</sub>

| Acção | Onde |
|---|---|
| [Ver as issues do Project no painel Tasks](#ver-as-issues-do-project-no-painel-tasks) | ícone Tasks da barra de actividade, com uma pasta que tenha um Project |
| [Nova issue](#nova-issue) | botão «+ Issue» do quadro · «+» e «Nova issue…» do painel Tarefas · paleta: «Projecto: Nova issue…» |
| [Gerar backlog a partir do Studio](#gerar-backlog-a-partir-do-studio) | botão «Generate backlog & delegate →» do Studio · botão do quadro vazio · menu Projecto · paleta: «Projecto: Gerar backlog a partir do Studio» |

### Ver as issues do Project no painel Tasks

**Onde:** ícone Tasks da barra de actividade, com uma pasta que tenha um Project

O painel mostra as issues do Project da pasta, agrupadas pelo estado, com os pontos feitos e as que esperam pela tua validação.

**Como usar**

1. Abre a pasta do projecto e carrega em Tasks (Ctrl+Shift+T).
2. Carrega no nome de um estado para o recolher ou abrir. As feitas começam recolhidas.
3. Carrega numa issue para a abrir no Project, onde a mudas.

**Fluxo (por dentro)**

1. O painel pede a lista por `services.project.tasks()`, que lê o Project com o `project_peek`. Esta leitura nunca cria um Project.
2. Relê depois de cada mudança no Project e, ao desenhar, se a última leitura tiver mais de 2 segundos.
3. Se a pasta tinha issues no quadro antigo, passam para o Project na primeira vez que a abres, e um aviso diz quantas. As que lá já existiam com o mesmo título não se duplicam.
4. Se a passagem falhar, um aviso diz porquê. As issues continuam no ficheiro antigo, e a app volta a tentar quando abrires a pasta de novo.

**Limites**

- No painel só se lê: o estado, o dono e o resto mudam-se no Project.

<sub>Cobre: `tasks:openProjectIssue`</sub>

### Nova issue

**Onde:** botão «+ Issue» do quadro · «+» e «Nova issue…» do painel Tarefas · paleta: «Projecto: Nova issue…»

Cria uma issue no backlog do projecto aberto a partir de um título (o prefixo «fix:» faz dela uma correcção).

**Como usar**

1. Abre a pasta do projecto (File → Open Folder…, na app desktop).
2. Carrega em «+ Issue» (ou usa a paleta) e escreve o título.
3. Na app desktop, a issue nasce no Project da pasta, fora de qualquer sprint, e um aviso diz a chave dela.

**Fluxo (por dentro)**

1. O motor (`board-engine.ts`, `newIssue`) confirma que há uma pasta de projecto aberta (porta `store.project()`).
2. Sem pasta, mostra o aviso e não cria nada — nenhuma issue fica fora de um projecto.
3. Com pasta, abre a paleta e cria a issue no Project (`services.project.createIssue`). As regras do Project valem: se ele recusar, um aviso diz porquê e nada se cria.

**Limites**

- No browser não há pastas: o quadro mostra-se, mas não cria issues.
- No browser o quadro só existe enquanto a página está aberta.

<sub>Cobre: `board:new-issue`, `tasks:newIssue`, `cmd:Projecto: Nova issue…`</sub>

### Gerar backlog a partir do Studio

**Onde:** botão «Generate backlog & delegate →» do Studio · botão do quadro vazio · menu Projecto · paleta: «Projecto: Gerar backlog a partir do Studio»

Cria as issues dos componentes planeados no Studio (o ADR, um serviço, aplicação web ou esquema por componente, os artefactos de execução e o teste de fumo) e envia-as como propostas para a caixa de entrada do Project.

**Como usar**

1. Abre a pasta do projecto.
2. No Studio, acrescenta componentes planeados (contorno tracejado) e corrige os erros do desenho.
3. Carrega em «Generate backlog & delegate →».

**Fluxo (por dentro)**

1. O motor (`genBacklog`) recusa sem pasta de projecto aberta, com o aviso.
2. Recusa também um desenho com erros ou sem componentes planeados novos.
3. Prepara as issues (`genBacklogIssues`), manda-as como propostas à caixa de entrada do Project (`projectInbox.propose`), marca os componentes como em curso e abre-a.
4. Se alguma proposta não chegar, uma mensagem diz quantas chegaram e os componentes continuam planeados, para gerares de novo.

**Dicas**

- O contexto de cada componente (tecnologia, pasta e ligações) passa a ser a descrição da issue quando a aceitas.

<sub>Cobre: `board:gen-backlog`, `studio:genBacklog`, `cmd:Projecto: Gerar backlog a partir do Studio`</sub>

---

## Project

O Project guarda o trabalho da pasta aberta (issues, sprints, releases, relatórios) na base SQLite da app desktop. O método do quadro (Kanban, Scrum, XP, Scrum + XP) muda as regras, e o Co-Dev segue-as. Na vista «Planning», cada sprint diz quantos Co-Devs a trabalham ao mesmo tempo e mostra o plano paralelo: que issue cada Co-Dev faz, por que ordem, e porque é que nenhum par mexe nos mesmos ficheiros ao mesmo tempo. Guarda também os dados da porta de integração: as verificações obrigatórias do projecto e a aprovação funcional de cada issue. Na vista «Spec», a especificação da pasta (`docs/spec`, `docs/adr`) com os problemas que as regras encontram e as issues que implementam cada requisito; no painel da issue, os requisitos que ela implementa. Na vista «Reports», os gráficos da sprint lêem o âmbito e as estimativas como eram em cada dia, e o painel «Insights» diz ao gestor o que o histórico mostra: se a sprint acaba, o que mudou desde o início, quanto do compromisso se cumpre, o que está parado ou bloqueado, quanto custa e quanto se refaz.

<sub>Código: `crates/tutor-board/src/project/methods.rs`, `crates/tutor-board/src/project/mod.rs (move_check, capacity_rule, tdd_gap)`, `crates/tutor-agent/src/issue_prompt.rs (methodology_block)`, `src-tauri/src/codev_agent.rs (start_work, tdd_observe)`, `crates/tutor-board/src/project/plan.rs`, `src-tauri/src/board.rs (project_sprint_plan, project_method_preview, project_reports, project_spec)`, `crates/tutor-board/src/project/spec.rs (view)`, `ui-app/src/features/project/domain/spec.ts`, `ui-app/src/features/project/ui/spec-view.ts`, `crates/tutor-board/src/project/reports.rs`, `crates/tutor-board/src/project/insights.rs`, `ui-app/src/features/project/domain/plan.ts`, `ui-app/src/features/project/ui/plan-view.ts`, `ui-app/src/features/project/ui/reports-view.ts`, `ui-app/src/features/project/domain/gate.ts`, `ui-app/src/features/project/domain/criteria.ts`, `ui-app/src/features/project/ui/issue-view.ts`, `src-tauri/src/roles.rs (functional_check)` · revisto em 2026-12-31</sub>

| Acção | Onde |
|---|---|
| [Ler uma issue no painel](#ler-uma-issue-no-painel) | Project › clicar num cartão ou numa linha |
| [Escolher o método](#escolher-o-metodo) | Project › Settings › cartões «Method» |
| [Definition of Ready do projecto, por issue](#definition-of-ready-do-projecto-por-issue) | Project › painel da issue › secção «Ready to start» |
| [Capacidade da sprint](#capacidade-da-sprint) | Project › Planning › «Add to …» e o cartão da sprint · Project › Backlog › a selecção da sprint |
| [Mover uma issue (regras do método)](#mover-uma-issue-regras-do-metodo) | Project › Board (arrastar o cartão) · Project › painel da issue › botões de estado |
| [Os testes ao entrar em Testing](#os-testes-ao-entrar-em-testing) | Project › Board, coluna «Testing» («Acceptance tests» no XP, «Acceptance» no Scrum + XP) |
| [Componente do Studio na issue](#componente-do-studio-na-issue) | Project › painel da issue › secção «Properties», campo «Component» |
| [Trabalhar com o Co-Dev no método](#trabalhar-com-o-co-dev-no-metodo) | Project › painel da issue › «Work on it with Co-Dev» |
| [Co-Devs da sprint](#co-devs-da-sprint) | Project › Planning › cartão da sprint, campo «Co-Devs» |
| [Plano paralelo](#plano-paralelo) | Project › Planning › cartão da sprint, botão «Parallel plan» |
| [Daily, Team & pairs e a sprint na barra de estado](#daily-team-pairs-e-a-sprint-na-barra-de-estado) | Barra de estado, ao lado dos testes · Project › Daily · Project › Team & pairs (Scrum, XP e Scrum + XP) |
| [Planning poker](#planning-poker) | Project › painel da issue › Properties › Points › Estimate… |
| [Burndown, burnup e velocidade](#burndown-burnup-e-velocidade) | Project › Reports (Scrum, XP e Scrum + XP) |
| [Insights para o gestor](#insights-para-o-gestor) | Project › Reports, painel «Insights» (no topo, em todos os métodos) |
| [Verificações obrigatórias](#verificacoes-obrigatorias) | Project › Settings › «Mandatory checks» |
| [Exportar e importar o Project](#exportar-e-importar-o-project) | Project › Settings › «Project file» |
| [Co-Dev guiado (porta guiada)](#co-dev-guiado-porta-guiada) | Project › Settings › «Co-Dev guided» |
| [Ver a especificação (vista «Spec»)](#ver-a-especificacao-vista-spec) | Project › Spec |
| [Ligar uma issue a requisitos](#ligar-uma-issue-a-requisitos) | Project › painel da issue › secção «Story and scope», «Requirements» |
| [Ver o processo da issue](#ver-o-processo-da-issue) | Project › painel da issue › secção «Process» |
| [Aprovação funcional](#aprovacao-funcional) | Project › painel da issue › secção «Review and approval» |

### Ler uma issue no painel

**Onde:** Project › clicar num cartão ou numa linha

O painel abre ao lado do quadro, que continua utilizável: sem espaço para as cinco colunas, elas passam a uma lista, uma por baixo da outra. No topo estão o estado, o título e o passo seguinte. Enquanto a issue está em actividade, ao lado da chave aparece o id dela (`SHOP-12 · k7f3q9x2ma`), que nunca muda e vai nos commits dos agentes. Depois vêm a descrição e os critérios de aceitação, cada um com a resposta do Co-Dev e a prova. O resto está recolhido, com um resumo de uma linha.

**Como usar**

1. Clica num cartão do quadro ou numa linha do backlog.
2. Num critério, carrega em «Co-Dev's proof» para ver a prova.
3. Carrega no título de uma secção para a abrir ou fechar.
4. Fecha o painel no X para voltares ao quadro inteiro.

**Fluxo (por dentro)**

1. A resposta do Co-Dev (`criteriaReport`) junta-se ao critério com o mesmo texto (`domain/criteria.ts`), nunca pela posição: um critério mudado depois da resposta aparece sem ela, e a resposta antiga fica em «Answers to earlier criteria».
2. O que falta para a issue estar pronta vem do Rust (`readiness`) como código, com a frase já na língua da interface; o painel decide pelo código.

**Dicas**

- As secções ficam como as deixaste enquanto a issue estiver aberta.
- Um critério por cumprir mostra logo a prova.

**Limites**

- Com o separador muito estreito, o painel ocupa-o todo: fecha-o para voltares ao quadro.

<sub>Cobre: `pj-card`, `pj-open`, `pj-close`, `pj-crit`</sub>

### Escolher o método

**Onde:** Project › Settings › cartões «Method»

Escolhe Kanban, Scrum, XP ou Scrum + XP. Cada cartão diz as regras do método; ao escolher um, o Project mostra antes o que muda nas definições (duração da iteração, limites de WIP, Definition of Ready e of Done) e o que fica porque foste tu que o definiste. Só muda com «Apply».

**Como usar**

1. Abre o Project e a vista «Settings».
2. Carrega no cartão do método: aparece a caixa «Switch to …» com o que muda e o que fica.
3. Carrega em «Apply» para mudar, ou em «Cancel» para deixar como está.

**Fluxo (por dentro)**

1. O comando `project_method_preview` (só leitura) calcula a mudança no Rust (`tutor_board::project::methods::change`): uma definição é tua quando difere do valor do método anterior (uma DoR/DoD vazia nunca é tua); essas ficam, as outras passam aos valores do método novo.
2. «Apply» manda `settings` com `method` (e a língua das sugestões) ao `project_apply`, que aplica a mesma mudança.
3. Regras por método: os limites de WIP valem em todos; a Definition of Ready para sair de To Do, a capacidade da sprint e o teste primeiro do XP valem nos métodos com iterações; o expedite que passa o WIP só no Kanban.

**Dicas**

- Uma definição que mudares à mão depois de escolher o método fica tua: uma mudança de método seguinte já não lhe mexe.

**Limites**

- As sugestões de DoR/DoD ficam na língua da interface no momento em que escolhes o método.

<sub>Cobre: `pj-method`, `pj-method-apply`, `pj-method-cancel`</sub>

### Definition of Ready do projecto, por issue

**Onde:** Project › painel da issue › secção «Ready to start»

Os itens da Definition of Ready que o projecto escreveu nas definições aparecem em cada issue com uma caixa a marcar, como os da Definition of Done. Fazem parte do «Ready»: sem eles marcados a issue não fica Ready nem sai de To Do (Scrum e XP), e o Co-Dev não trabalha nela.

**Como usar**

1. Abre a issue.
2. Marca cada item da Definition of Ready que a issue já cumpre.
3. Marca «A person approves the start» quando a lista «Still missing» ficar vazia.

**Fluxo (por dentro)**

1. A caixa manda `update_issue` com `dor_done` (uma marca por item, coluna `issues.dor_done`, migração 17).
2. A prontidão (`readiness`) junta às verificações fixas um «DoR: "item"» por cada item por marcar; o «Ready» só se aprova sem nada em falta.
3. Um item acrescentado depois de a issue estar Ready faz a saída de To Do pedir um motivo (Scrum e XP).

**Limites**

- As marcas são por posição: reordenar a lista nas definições muda a que item cada marca corresponde (o mesmo que na DoD).

<sub>Cobre: `pj-dor`</sub>

### Capacidade da sprint

**Onde:** Project › Planning › «Add to …» e o cartão da sprint · Project › Backlog › a selecção da sprint

Em Scrum, XP e Scrum + XP a capacidade da sprint é uma regra: planear uma issue, criar uma directamente na sprint ou aumentar uma estimativa que a passasse é recusado. Com um motivo, avança e o motivo fica na actividade da issue como excepção.

**Como usar**

1. Dá à sprint uma capacidade em pontos ao criá-la.
2. Planeia as issues; o cartão da sprint diz quantos pontos faltam.
3. Se o Project recusar, escreve o motivo para avançar mesmo assim, ou cancela.

**Fluxo (por dentro)**

1. O `project_apply` verifica `capacity_rule` em `plan_issue`, `create_issue` com sprint e `update_issue` com pontos: soma os pontos da sprint e recusa (`capacity`, ultrapassável) só quando a mudança acrescenta pontos e passa a capacidade.
2. Com `reason`, a mudança faz-se e fica uma entrada `override` com «excepção (capacity): motivo» na actividade, na língua da interface.

**Limites**

- Uma issue sem estimativa não conta pontos.
- Fechar uma sprint e passar o trabalho por terminar para a seguinte não é recusado; o cartão da sprint mostra se ficou acima da capacidade.
- O Kanban não tem capacidade.

<sub>Cobre: `pj-plan-to`, `pj-plan`</sub>

### Mover uma issue (regras do método)

**Onde:** Project › Board (arrastar o cartão) · Project › painel da issue › botões de estado

Cada mudança de coluna passa pelas regras do método: um passo de cada vez, limites de WIP, bloqueios, Definition of Ready para sair de To Do (Scrum e XP), Definition of Done para Done e, em XP e Scrum + XP, a prova de teste primeiro para o trabalho do Co-Dev chegar a Review. No Kanban um cartão «expedite» pode passar o limite de WIP de uma coluna por um, e os cartões ordenam-se por classe de serviço.

**Como usar**

1. Arrasta o cartão para a coluna seguinte, ou usa os botões do painel da issue.
2. Se uma regra recusar, escreve o motivo para avançar mesmo assim.

**Fluxo (por dentro)**

1. O `move` do `project_apply` corre `move_check` no Rust; a primeira regra partida volta com o seu código (`step`, `wip`, `blocked`, `dor`, `dod`, `tdd`) e com motivo a mudança faz-se como `override`.
2. Expedite (Kanban): entra numa coluna cheia se ela estiver exactamente no limite; a actividade diz «expedite acima do limite de WIP».
3. Teste primeiro (XP, Scrum + XP): para uma issue com alterações do Co-Dev, de Em curso para Review exige uma linha `tdd`/`red` do registo de auditoria — um `run_tests` que falhou quando só os testes tinham mudado — cujos ficheiros de teste estejam nas alterações aceites.

**Limites**

- O trabalho feito à mão, sem alterações do Co-Dev, não tem como provar o teste primeiro: não é verificado.

<sub>Cobre: `pj-col`, `pj-move`</sub>

### Os testes ao entrar em Testing

**Onde:** Project › Board, coluna «Testing» («Acceptance tests» no XP, «Acceptance» no Scrum + XP)

Quando moves uma issue para Testing, os testes do projecto correm sozinhos. Se passarem, a issue fica. Se falharem, ou se não houver testes, é rejeitada e volta a Em curso, com o motivo na actividade; à segunda rejeição seguida fica bloqueada até alguém ajudar.

**Como usar**

1. Arrasta o cartão para Testing, ou usa o botão de estado no painel da issue.
2. O cartão diz «a testar» enquanto correm; no fim, um aviso diz o resultado.

**Fluxo (por dentro)**

1. O `project_test_issue` corre as verificações obrigatórias das definições do Project ou, sem nenhuma, o comando de testes detectado na pasta.
2. Correm na pasta onde o ramo da issue está aberto (a do projecto ou uma worktree); sem ramo, na pasta do projecto.
3. O resultado é a operação `tests_run`. Um comando que acaba bem mas diz que não correu nenhum teste conta como «sem testes».

**Limites**

- Se o ramo da issue não está aberto em nenhuma pasta, ou se os testes passam dos 30 minutos, nada se sabe sobre eles: a issue volta a Review, com o motivo.
- Se fechares a app a meio, a issue fica em Testing sem resultado: move-a para Review e outra vez para Testing.
- «Nenhum teste correu» só se reconhece nas mensagens do cargo, go, pytest, unittest, vitest, jest, mocha e npm.

<sub>Cobre: `project_test_issue`</sub>

### Componente do Studio na issue

**Onde:** Project › painel da issue › secção «Properties», campo «Component»

Diz a que componente do desenho (Studio de arquitectura) a issue pertence. O backlog gerado a partir do Studio preenche-o; podes mudá-lo no painel da issue. O Co-Dev recebe-o no prompt, com o ramo, o épico e os ficheiros, e a pesquisa do quadro também o encontra.

**Como usar**

1. Abre a issue.
2. Escreve o nome do componente no campo «Component» (vazio = nenhum).

**Fluxo (por dentro)**

1. O campo manda `update_issue` com `component` (coluna `issues.component`, migração 25); o `/backlog` grava nela o `component` de cada issue do rascunho, que antes ia como uma linha da descrição.
2. A migração 25 copiou para a coluna a linha «Componente do Studio: …» das issues que já existiam, sem mexer na descrição.
3. O bloco «Ligações da issue» do prompt (`project_issue_prompt`) escreve «Componente: …».

**Limites**

- É um nome livre: mudar o nome de um componente no Studio não muda as issues.

<sub>Cobre: `pj-field`</sub>

### Trabalhar com o Co-Dev no método

**Onde:** Project › painel da issue › «Work on it with Co-Dev»

Quando a sessão do Co-Dev começa, a issue passa a Em curso pelas regras normais (WIP, prontidão); se a coluna Em curso já estiver no limite, o Project pergunta antes o motivo e sem ele o Co-Dev não começa. O prompt leva um bloco curto do método: método, sprint e dias que faltam, DoD, WIP de Em curso e Review, par, classe de serviço e, em XP, a regra de TDD. No fim, o `finish_issue` responde também a cada item da DoD e a issue só passa a Review pelas regras.

**Como usar**

1. Prepara a issue até ficar Ready e carrega em «Work on it with Co-Dev».
2. Se a coluna Em curso estiver cheia, escreve o motivo ou espera.
3. No fim, vê na actividade se a issue passou a Review ou ficou em Em curso, e porquê.

**Fluxo (por dentro)**

1. O anfitrião (`codev_agent::send`) faz o `move` para `progress` quando a sessão manda o primeiro pedido da issue em To Do e bloqueia o pedido se o Project recusar; uma sessão que espera pelos ficheiros de outra só move a issue quando começa.
2. Antes, se o limite de WIP de Em curso já a recusaria (`startWipRefusal`), a UI pede o motivo e manda o `move` com ele (fica como `override`).
3. O prompt (`project_issue_prompt`) ganhou o bloco «Método» (`methodology_block`), que um template do projecto sem o marcador `{{metodologia}}` recebe por cima do código.
4. Conjunto de ferramentas 10: o `finish_issue` exige uma resposta com prova por item da DoD; o `codev_finished` usa a mudança normal para Review e, se uma regra a recusar (WIP, um passo, DoD por responder, teste primeiro), deixa a issue onde está com uma entrada `held` na actividade.
5. XP: o anfitrião regista no registo de auditoria (`tdd`, `red`) o primeiro `run_tests` que falhou quando a sessão só tinha mudado testes (ficheiros de teste, ou texto com `#[test]`, `def test_`, `@Test`…).

**Limites**

- Sessões antigas (conjunto 9) retomam sem as respostas da DoD: o Project não as exige a esses relatórios.
- Ficheiros escritos pelo `bash` não entram no rasto do teste primeiro.

<sub>Cobre: `pj-work`</sub>

### Co-Devs da sprint

**Onde:** Project › Planning › cartão da sprint, campo «Co-Devs»

Diz quantos Co-Devs (agentes de código) trabalham a sprint ao mesmo tempo, de 1 a 8. Fica gravado na sprint, na base do Project; vazio quer dizer um.

**Como usar**

1. Abre o Project e a vista «Planning».
2. No cartão da sprint, escreve o número no campo «Co-Devs» e sai do campo.

**Fluxo (por dentro)**

1. O campo manda a operação `set_sprint_codevs` ao `project_apply`; o store recusa um número fora de 1–8 (o campo também o diz antes).
2. A coluna `sprints.codevs` nasceu na migração 14 da base do Project.
3. Se o plano paralelo dessa sprint estiver aberto, é recalculado com o número novo.

**Limites**

- Nesta fase o número só desenha o plano: nada corre em paralelo ainda.

<sub>Cobre: `pj-sprint-codevs`</sub>

### Plano paralelo

**Onde:** Project › Planning › cartão da sprint, botão «Parallel plan»

Mostra como as issues Ready da sprint se repartiriam pelos Co-Devs: uma coluna por Co-Dev com as issues por ordem, as ondas (uma issue só começa quando as das ondas anteriores acabaram), as issues que ficaram de fora com o motivo, e as sobreposições (que ficheiros e que entradas do âmbito se cruzam). Só leitura: nada corre e nada muda.

**Como usar**

1. Dá a cada issue da sprint um âmbito de ficheiros (`src/cart/**`, `Cargo.toml`) e as dependências, e aprova-a como Ready.
2. Carrega em «Parallel plan» no cartão da sprint; «Recompute» volta a calcular e o ✕ fecha.
3. Clica num cartão ou numa linha para abrir a issue.

**Fluxo (por dentro)**

1. O comando `project_sprint_plan` (só leitura) junta as issues da sprint, os ficheiros da pasta (com o `.gitignore` respeitado), os ficheiros dos change sets do Co-Dev, dos commits ligados e do ramo de cada issue, e prevê com `git merge-tree` se o ramo tem conflitos com o HEAD.
2. O planeador (`tutor_board::project::plan`) põe de fora o que não está Ready (as dependências à parte), o que já está no fluxo, o que espera por uma dependência que não está em Done nem no plano, os ciclos, e o que se sobrepõe a uma issue já no fluxo.
3. Duas issues sobrepõem-se quando um ficheiro pode ser mudado pelas duas: um ficheiro da pasta (ou conhecido) apanhado por uma entrada do âmbito de cada uma, ou conhecido de ambas. Uma entrada literal conta como ficheiro mesmo antes de existir.
4. Por ondas: em cada onda entram, por prioridade e rank, as issues com as dependências feitas que não se sobrepõem a nenhuma já escolhida; a mais pesada vai para o Co-Dev com menos pontos.
5. Qualquer mudança no Project com o plano aberto volta a calculá-lo.

**Dicas**

- Âmbitos estreitos dão mais paralelismo: `src/cart/**` e `src/pay/**` correm lado a lado, `src/**` fica sozinho.
- Uma issue «serialised after» outra pode mexer nos mesmos ficheiros: vai na onda seguinte.

**Limites**

- Dois globs que só se cruzariam em ficheiros que ainda não existem (`src/*.rs` e `src/a*`) não são detectados.
- As ondas são barreiras: uma onda começa quando a anterior acabou toda (o tempo de cada issue não entra).
- Fases seguintes: uma sessão por Co-Dev, uma worktree e ficheiros reservados por Co-Dev, o revisor que integra num worktree temporário só com os testes a passar, e a autonomia delegada com PRs.

<sub>Cobre: `pj-sprint-plan`, `pj-plan-close`</sub>

### Daily, Team & pairs e a sprint na barra de estado

**Onde:** Barra de estado, ao lado dos testes · Project › Daily · Project › Team & pairs (Scrum, XP e Scrum + XP)

A barra de estado mostra a sprint a decorrer: o nome, os dias que faltam e os pontos feitos (ou as issues, sem estimativas). O «Daily» mostra, por pessoa, o que terminou e o que avançou desde o último dia útil, o que tem em curso e o que vem a seguir, com as issues bloqueadas no topo. A «Team & pairs» mostra o que cada pessoa tem em curso, os pontos da sprint, quem trabalha com quem e quem ainda não partilhou uma issue.

**Como usar**

1. Dá um responsável e, se for caso disso, um par às issues, no painel de cada uma.
2. Abre o «Daily» na reunião da manhã; «Last 7 days» mostra a semana.
3. Clica na sprint da barra de estado para abrir o quadro; clica numa issue para abrir o painel dela.

**Fluxo (por dentro)**

1. O `project_team` (`tutor_board::project::team`) lê as mudanças de estado e os commits ligados desde o início do período, e o responsável e o par de cada issue. Uma issue que foi e voltou ao mesmo estado não conta como avanço.
2. O `project_sprint` dá a linha da barra de estado quando a pasta abre, quando o Project muda e quando a janela volta a estar à vista. Nenhum dos dois cria um Project.

**Dicas**

- À segunda-feira o período começa na sexta, e inclui o fim-de-semana.
- O trabalho sem responsável fica num grupo à parte: não é dado a quem moveu o cartão.

**Limites**

- Cada issue conta para o responsável e o par que tem agora: quem fazia par antes de uma mudança não fica guardado.
- Os feriados não se conhecem: contam como dias úteis.
- Em Kanban não há sprint, nem estas duas vistas.

<sub>Cobre: `project_team`, `project_sprint`, `pj-team-span`, `pj-team-reload`, `pj-sprint-open`</sub>

### Planning poker

**Onde:** Project › painel da issue › Properties › Points › Estimate…

Estima uma issue com cartas (0, 1, 2, 3, 5, 8, 13, 21 e «?»). Sozinho, escolhes a carta e vês as estimativas das issues terminadas parecidas. Numa sessão PairCode, a outra pessoa vota na máquina dela, e nenhum dos dois vê o voto do outro antes de ambos votarem.

**Como usar**

1. Abre a issue, abre as propriedades e carrega em «Estimate…» ao lado dos pontos.
2. Escolhe uma carta. Numa sessão PairCode, o convidado recebe a votação sozinho, mesmo sem o Project aberto.
3. Com os dois votos à vista, grava o valor em que estão de acordo, escolhe outra carta depois de conversarem, ou carrega em «Vote again».

**Fluxo (por dentro)**

1. Ao votar, cada máquina diz só que votou. A carta só é enviada quando as duas pessoas já votaram, por isso nem o canal a leva antes.
2. Quem abre a votação e grava é o anfitrião, que tem o Project. A estimativa passa pelas regras do costume (a capacidade da sprint) e fica no histórico das estimativas.
3. As issues parecidas são as terminadas e estimadas do mesmo componente, com ficheiros do âmbito em comum ou com palavras do título em comum.

**Dicas**

- Até a outra pessoa votar, podes mudar a tua carta.
- Um «?» diz que falta saber mais: não se grava.

**Limites**

- O PairCode junta duas pessoas: votam no máximo duas.
- O convidado recebe o título, a descrição (até 2000 caracteres) e os critérios da issue em votação, e mais nada do Project.
- As issues parecidas mostram a estimativa que tiveram, não o tempo que demoraram. Numa votação a dois só aparecem ao anfitrião, depois dos votos.
- A outra pessoa precisa de uma versão do dxtutor com o planning poker: uma anterior ignora a votação.

<sub>Cobre: `pj-poker`, `pj-poker-card`, `pj-poker-again`, `pj-poker-save`, `pj-poker-close`</sub>

### Burndown, burnup e velocidade

**Onde:** Project › Reports (Scrum, XP e Scrum + XP)

O burndown mostra, dia a dia, os pontos que faltavam nesse dia, com o âmbito e as estimativas desse dia, contra a linha ideal que parte do que a sprint comprometeu ao começar. O burnup mostra os pontos feitos contra a linha do âmbito (sobe quando entra trabalho ou uma estimativa cresce, desce quando sai) e o compromisso a tracejado. A velocidade mostra, por sprint fechada, o comprometido ao lado do feito.

**Como usar**

1. Planeia a sprint e carrega em «Start»: o que está nela nesse momento fica registado como o compromisso.
2. Abre a vista «Reports». Passa o rato por uma barra da velocidade para ver o comprometido, o feito, o acrescentado, o retirado e o que transitou.

**Fluxo (por dentro)**

1. Desde a migração 16 da base do Project, cada operação que mexe numa sprint grava o histórico: a issue que entra ou sai (criada já na sprint, planeada, retirada, transitada no fecho ou apagada), com a estimativa desse momento (`sprint_scope`); cada mudança de estimativa com o valor antigo e o novo (`estimate_changes`); e o que a sprint tinha ao começar e ao fechar (`sprint_snapshots`, `start` e `close`).
2. O `project_reports` (`tutor_board::project::reports`) reconstrói cada dia a partir desse histórico: quem estava na sprint, com que estimativa e em que estado. Uma issue que já estava em Done quando a sprint começou não conta.
3. A velocidade lê as fotografias do início e do fecho: o «comprometido vs feito» sobrevive à transição das issues por acabar para outra sprint.

**Dicas**

- Uma issue sem estimativa não aparece nos gráficos: o burndown lista-a por baixo, para a estimares.
- Reestimar a meio da sprint é legítimo, mas aparece no burnup como mudança de âmbito.

**Limites**

- Uma sprint que começou antes da migração 16 aparece como parcial: o compromisso não se conhece e, antes de o registo começar, o âmbito e as estimativas são os de hoje. Nada é inventado para trás.
- Os dias contam-se em UTC e por calendário (fins-de-semana incluídos).

<sub>Cobre: `project_reports`</sub>

### Insights para o gestor

**Onde:** Project › Reports, painel «Insights» (no topo, em todos os métodos)

Frases curtas para o gestor do projecto, cada uma com a gravidade (risco, atenção, info), os números por trás e as issues envolvidas: previsão do fim da sprint, mudança de âmbito desde o início, issues da sprint sem estimativa, fiabilidade do compromisso nas últimas sprints (com a velocidade recente como tamanho realista para a próxima), cartões envelhecidos, issues bloqueadas e o tempo bloqueado, custo do Co-Dev por ponto e issues que já gastaram demais, e a taxa de retrabalho (testes que falham depois do trabalho do Co-Dev).

**Como usar**

1. Abre a vista «Reports»: os insights mais graves vêm primeiro.
2. Clica numa chave de issue para a abrir no painel da issue.
3. Abre «Not enough data yet» para ver o que ainda falta ao histórico para cada insight.

**Fluxo (por dentro)**

1. O módulo puro `tutor_board::project::insights` recebe o que os relatórios reconstruíram e devolve, para cada insight, um código, a gravidade, os parâmetros e as chaves; a interface tem a frase de cada código em inglês e em português (`ui/reports-messages.ts`).
2. Previsão: o ritmo é a média dos pontos terminados nos últimos dias da sprint (até 5); com ele diz se o que falta cabe nos dias que restam, quantos pontos ficariam feitos e quantos dias a mais seriam precisos.
3. Âmbito: compara o compromisso do início com o que está na sprint agora (entradas, saídas e reestimativas).
4. Fiabilidade: soma o comprometido e o feito do compromisso nas últimas 5 sprints fechadas com o compromisso registado.
5. Envelhecidos: compara a idade de cada cartão no fluxo (desde que entrou em curso) com o percentil 85 do tempo de ciclo das issues terminadas.
6. Bloqueios: lêem-se do registo de actividade (incluindo o bloqueio automático depois de duas falhas dos testes). Custo: os turnos do Co-Dev com preço no registo de auditoria. Retrabalho: as corridas de testes depois do Co-Dev.

**Dicas**

- Um insight sem dados suficientes não é adivinhado: aparece na lista do que falta, com quanto falta.

**Limites**

- A previsão precisa de 2 dias de sprint; a fiabilidade de 2 sprints fechadas com compromisso registado; os envelhecidos de 5 issues terminadas; o custo por ponto de 3 issues terminadas, estimadas e com custo; o retrabalho de 3 corridas de testes.
- Quem mudou uma estimativa fica no histórico, mas o insight não o mostra.

<sub>Cobre: `pj-open`</sub>

### Verificações obrigatórias

**Onde:** Project › Settings › «Mandatory checks»

A lista das verificações que cada mudança tem de passar antes de ser integrada (o nome e o comando exacto, uma por linha: `tests: cargo test --workspace`). Sem nenhuma definida, vale o comando de testes detectado na pasta, e a página di-lo.

**Como usar**

1. Abre o Project e a vista «Settings».
2. Escreve uma verificação por linha, `nome: comando`, e carrega em «Save»; deixa vazio para voltar ao comando detectado.

**Fluxo (por dentro)**

1. O «Save» manda a operação `settings` com `checks` ao `project_apply`; o store guarda-as na coluna `projects.checks` (migração 15), aparadas, sem nomes repetidos, até 12.
2. O comando `project_checks` lê-as para as fases seguintes (a porta de integração corre-as no commit actual).

**Limites**

- Nesta fase a lista só se guarda: quem a corre é a porta de integração (fase 4).

<sub>Cobre: `pj-submit`</sub>

### Exportar e importar o Project

**Onde:** Project › Settings › «Project file»

Guarda o Project da pasta em `.dxtutor/board.json` (definições, issues com critérios e actividade, sprints, releases, retrospectiva e caixa de entrada), para ir num commit com o código ou para outra máquina, e lê-o de volta sem perdas.

**Como usar**

1. «Export…»: o diálogo diz o que vai no ficheiro e o que ele substitui; depois de aprovares, faz commit do ficheiro.
2. Na outra máquina, com o ficheiro na pasta, «Import…»: o diálogo diz o que é novo, o que muda, o que só existe aqui e se perde, e o que o ficheiro decide (verificações obrigatórias, porta guiada desligada, aprovações funcionais).
3. Para voltar atrás depois de importar, copia para `.dxtutor/board.json` a cópia que a mensagem indica e importa outra vez.

**Fluxo (por dentro)**

1. `project_export` lê todas as colunas das tabelas do Project (`tutor_board::project::portable`), mascara os segredos (os padrões conhecidos e os valores dos `.env`) e escreve o ficheiro inteiro ou nada, nunca por uma ligação para fora da pasta.
2. `project_import_preview` verifica o ficheiro todo e compara-o com o Project, sem escrever nada; `project_import` só aceita a versão que viste (`hash`), guarda o Project de agora em `board-backups/`, na pasta de dados da app, e substitui-o numa só transacção.
3. As duas acções ficam no registo de auditoria; com pessoas definidas em `.dxtutor/team.json`, importar é do Product Owner ou do Tech Lead.

**Dicas**

- O mesmo Project dá sempre o mesmo texto: o diff do ficheiro no git mostra só o que mudou.

**Limites**

- Importar substitui, não junta: duas pessoas que mudem o Project ao mesmo tempo têm de resolver o conflito no git antes de importar.
- O registo de auditoria, os change sets, as corridas de testes, as revisões e as entregas ficam nesta máquina; o gasto do Co-Dev por issue vem da auditoria, por isso também não vai.
- O ficheiro leva os nomes das pessoas: lê-o antes de o publicares.
- Se o `.gitignore` do repositório ignora `.dxtutor/`, o ficheiro não entra no commit sem uma excepção.

<sub>Cobre: `pj-board-export`, `pj-board-import`</sub>

### Co-Dev guiado (porta guiada)

**Onde:** Project › Settings › «Co-Dev guided»

Ligado (por omissão), o Co-Dev só muda código de produção quando o pedido é de uma issue ou está ligado a um requisito da especificação (`RF-n` com critérios). Um pedido solto no chat leva primeiro perguntas e um mini-requisito com critérios que aprovas; uma mudança trivial pode passar sem requisito, com o motivo, só nesse pedido, e fica no registo de auditoria. Testes e documentos mudam sempre sem isto; o Explain e o Learning Track não são afectados.

**Como usar**

1. Abre o Project e a vista «Settings».
2. Marca ou desmarca «Co-Dev guided» e carrega em «Save».
3. Numa conversa, quando o Co-Dev pedir para ligar o trabalho a um requisito (ou dizer que é trivial), confirma ou recusa no diálogo de aprovação.

**Fluxo (por dentro)**

1. O «Save» manda a operação `settings` com `guided` ao `project_apply`; o store guarda-a na coluna `projects.guided` (migração 21, ligada por omissão nos projectos que já existiam).
2. No backend, antes de cada escrita, a porta (`guided_gate` do `codev_agent`) recusa um ficheiro de produção (`reverse::is_production`: código-fonte que não é teste, documento nem vendored) quando a conversa não tem issue nem requisito ligado, e explica ao modelo o caminho: `spec.trace`, perguntar, escrever o requisito, `ide` `work.bind`.
3. Na revisão de integração, com a porta ligada, a especificação tem de ter acompanhado a mudança (o requisito da issue cobre o código que mudou, nenhum código de produção fica sem requisito, sem erros novos na especificação): ver «Pedir revisão» em «Rever e integrar».
4. O `work.bind` (conjunto 21) pergunta SEMPRE à pessoa: com `requirement` o requisito tem de existir e ter critérios, e a ligação vale para a conversa; com `trivial` vale só para o pedido actual. A decisão vai para o registo de auditoria como as outras acções `ide`.

**Limites**

- Só as conversas novas (conjunto 21) passam pela porta; uma conversa antiga retoma como era.
- O Co-Dev sem janela (`agent -p`) e as medições do harness não têm quem responda: não são guiados.

<sub>Cobre: `pj-submit`</sub>

### Ver a especificação (vista «Spec»)

**Onde:** Project › Spec

Mostra a especificação da pasta aberta tal como o backend a lê: quantos requisitos, regras de negócio, requisitos de qualidade, restrições e decisões (ADR) há, quantos foram só deduzidos do código e esperam confirmação, os problemas que as regras encontram (erros e lacunas) e, para cada item, a prioridade, o estado, o código que cobre, os critérios e as issues do Project que o implementam — ligadas à mão (moldura cheia) ou que o nomeiam no texto (tracejado).

**Como usar**

1. Abre o Project e carrega em «Spec».
2. Clica num problema, num id ou num ADR para abrir o ficheiro na linha onde está.
3. Clica numa issue para abrir o painel dela.
4. Sem especificação, pede-a ao Co-Dev: `/spec` para um produto novo, `/reverse` para código que já existe; depois carrega em «Reload».

**Fluxo (por dentro)**

1. A vista pede `project_spec` (só leitura) com a pasta do Project; o backend lê `docs/spec` e `docs/adr` (`spec::load`), corre as regras (`spec::check`) e junta a cada id as issues que o implementam (`spec::view`, pela mesma regra de `issue_requirements`).
2. Lê outra vez ao abrir a vista, depois de cada operação no Project e no «Reload»; uma leitura antiga nunca pinta por cima de uma nova (outra pasta pode ter aberto entretanto).
3. Sem Project na pasta, a vista mostra a especificação sem issues e não cria o Project.

**Limites**

- Só na app desktop, com uma pasta aberta.
- A vista lê os ficheiros: mudar um requisito é no editor (ou pelo Co-Dev) e depois «Reload».

<sub>Cobre: `pj-view`, `pj-spec-open`, `pj-spec-reload`</sub>

### Ligar uma issue a requisitos

**Onde:** Project › painel da issue › secção «Story and scope», «Requirements»

Diz que requisitos da especificação a issue implementa. Contam os que ligas aqui e os que o título, a história, a descrição ou os critérios nomeiam (`RF-3`, `RN-1`…). Um id que a especificação não tem aparece a vermelho. A revisão de integração usa esta lista para confirmar que a especificação acompanhou a mudança, e o revisor recebe os critérios desses requisitos.

**Como usar**

1. Abre a issue no Project.
2. Em «Requirements», escreve o id (a lista sugere os da especificação) e carrega em Enter.
3. Para desligar, carrega no ✕ do id; os que só o texto nomeia saem mudando o texto.

**Fluxo (por dentro)**

1. Ligar manda `update_issue` com `requirements` ao `project_apply`; o store aceita só ids `RF-n`, `RNF-n`, `RN-n` ou `RT-n` (em maiúsculas, sem repetidos) e grava-os na coluna `issues.requirements` (migração 23), com uma linha «requisitos» na actividade.
2. A revisão de integração (`codev_review`) junta os ligados aos que o título, a descrição e os critérios nomeiam.

**Limites**

- O store não verifica que o id existe na especificação (a especificação muda nos ficheiros, a ligação fica): a vista e o painel dizem quando não existe.

<sub>Cobre: `pj-req-add`, `pj-req-del`</sub>

### Ver o processo da issue

**Onde:** Project › painel da issue › secção «Process»

Mostra onde a issue está no percurso requisitos → arquitectura → implementação → testes → documentação → revisão. Cada passo diz se está feito, em curso, por fazer ou se precisa de ti, e porquê: os requisitos que a especificação tem (ou não), as decisões (ADR) que os nomeiam e as regras do arquitecto, as mudanças do Co-Dev e os commits, os testes mudados, a prova do teste primeiro, as corridas dos testes e as verificações da revisão, se a especificação regista o código que mudou, a última revisão, a aprovação funcional e a porta de integração de agora. Nada é estimado: um passo sem dados diz que não há nada gravado.

**Como usar**

1. Abre uma issue no Project: a secção «Process» aparece por baixo dos critérios: a barra diz o estado dos seis passos e a frase diz qual é o próximo; «See each step» mostra tudo.
2. A faixa de cima diz o estado de cada passo e o próximo por fazer; por baixo, cada passo com o que o compõe (verde: bom; vermelho: a corrigir ou decidir).
3. «⟳» lê outra vez (depois de uma revisão, de um commit ou de mudar a especificação).

**Fluxo (por dentro)**

1. Ao abrir a issue (e depois de cada operação), o serviço pede `project_issue_process` (só leitura) com a pasta aberta e o projecto do workspace em que a issue está.
2. O backend junta a issue, os change sets, as linhas `tdd`/`red` do registo de auditoria, as corridas de testes dos commits ligados (`test_results`), a especificação da pasta do projecto (`docs/spec`, `docs/adr`), a revisão de integração mais recente e a porta de agora (só com ramo ou revisão: lê as pontas do git), e a função pura `tutor_board::project::process::process` decide o estado de cada passo.

**Limites**

- As mudanças vêm dos change sets do Co-Dev e dos commits que citam a issue: trabalho feito fora do IDE sem citar a issue não aparece (o passo di-lo).
- A documentação compara a especificação com as mudanças gravadas; a revisão de integração compara-a com o candidato.

<sub>Cobre: `pj-process-reload`</sub>

### Aprovação funcional

**Onde:** Project › painel da issue › secção «Review and approval»

O responsável pela issue regista que ela faz o que os critérios de aceitação pedem. Fica na issue quem aprovou, quando e a nota, e vai para o registo de auditoria. É a terceira condição da porta de integração: uma mudança só é integrada quando todas as verificações obrigatórias passam no commit actual, o revisor Co-Dev confirma os critérios e o responsável registou a aprovação funcional.

**Como usar**

1. Abre a issue (precisa de critérios de aceitação: sem eles o botão fica desligado).
2. Carrega em «Record functional approval» e escreve, se quiseres, como verificaste.
3. «Withdraw» retira-a, com um motivo.

**Fluxo (por dentro)**

1. As operações `approve_functional` e `revoke_functional` vão ao `project_apply`; o backend decide quem e quando (como em todas as operações), recusa sem critérios ou uma segunda aprovação, e grava a actividade e uma linha no registo de auditoria (origem `ide`, `functional.approve`/`functional.revoke`) na mesma transacção.
2. Quem pode: o responsável da issue (o campo «Assignee», pelo `user.name`/`user.email` do git) ou, com pessoas no `.dxtutor/team.json`, um Product Owner ou um Tech Lead (os mesmos que levam uma issue a Done). Sem equipa definida e sem responsável, quem está ao teclado.
3. Se os critérios de aceitação mudarem depois, a aprovação cai (fica na actividade): foi dada contra os critérios antigos.

**Limites**

- A aprovação guarda os critérios para que foi dada: a porta de integração (painel «Rever e integrar») só a aceita se forem os critérios de agora.

<sub>Cobre: `pj-functional-approve`, `pj-functional-revoke`</sub>

---

## Testes

Os testes do projecto correm à vista, no separador «Tests» do painel inferior (ao lado do Terminal): cada teste a chegar com PASS/FAIL/SKIP, o progresso, o que está a acontecer agora, e cada falha com o sítio no código a um clique.

<sub>Código: `ui-app/src/features/testing/domain/live.ts`, `ui-app/src/features/testing/application/live-runner.ts`, `ui-app/src/features/testing/ui/live-view.ts`, `ui-app/src/features/testing/ui/testing-view.ts`, `ui-app/src/features/testing/ui/bits.ts` · revisto em 2026-12-22</sub>

| Acção | Onde |
|---|---|
| [Separador «Tests»: a corrida ao vivo](#separador-tests-a-corrida-ao-vivo) | painel inferior › «Tests» · paleta: «Tests: Run All (live)» · «Aceitar e testar» do painel Explain / Code review · o run_tests do Co-Dev |
| [Pane «Testing»: o resumo e os filtros](#pane-testing-o-resumo-e-os-filtros) | barra de actividade › Testing |
| [Medir a cobertura dos testes](#medir-a-cobertura-dos-testes) | barra de actividade › Testing › um runner › o botão das camadas |
| [Correr os benchmarks e os testes de carga](#correr-os-benchmarks-e-os-testes-de-carga) | barra de actividade › Testing › um runner com benchmarks › o botão do pulso · barra de actividade › Testing › um script do k6 |
| [Correr os testes de ponta a ponta do Playwright e ver o que deixaram](#correr-os-testes-de-ponta-a-ponta-do-playwright-e-ver-o-que-deixaram) | barra de actividade › Testing › playwright |
| [Correr só os testes de uma etiqueta](#correr-so-os-testes-de-uma-etiqueta) | barra de actividade › Testing › um runner com etiquetas |
| [Watch: correr os testes quando os ficheiros mudam](#watch-correr-os-testes-quando-os-ficheiros-mudam) | barra de actividade › Testing › «Watch» |

### Separador «Tests»: a corrida ao vivo

**Onde:** painel inferior › «Tests» · paleta: «Tests: Run All (live)» · «Aceitar e testar» do painel Explain / Code review · o run_tests do Co-Dev

Corre a suite do projecto e mostra-a a acontecer: o selo do estado, a barra de progresso segmentada (verde passou, vermelho falhou, amarelo ignorado; animada enquanto corre), as pastilhas com as contagens e a taxa de sucesso, o tempo, a faixa «Agora» com o teste em curso, e a lista por suite (cada uma com a sua mini-barra) com a duração de cada teste. As falhas vêm abertas, com o sítio `ficheiro:linha` e o detalhe, o esperado e o obtido realçados.

**Como usar**

1. Corre os testes pela paleta («Tests: Run All (live)») ou pelo «Aceitar e testar»; o separador abre sozinho.
2. Vê os testes a chegar; os filtros «Todos», «Falharam», «Passaram» e «Ignorados» (com as contagens) escolhem o que a lista mostra, e «Saída» mostra a saída da ferramenta tal e qual.
3. A seta à esquerda de uma falha abre e fecha o detalhe dela.
4. Clica num teste (ou no sítio da falha) para abrir o código no editor nessa linha; com o teclado, Tab até à linha e Enter.
5. «Parar» mata a corrida (os processos filhos também); «Correr de novo» repete o mesmo pedido.

**Fluxo (por dentro)**

1. Grava o editor no disco e corre o comando de testes detectado no projecto, na pasta aberta, com a saída a chegar linha a linha (`run_shell` → `proc-line`).
2. Num projecto Python, usa o interpretador do ambiente virtual da pasta (`.venv`, senão `venv`); sem ambiente virtual, o `python3` (no Windows, o `python`). Um comando escrito em `.dxtutor/commands.json` corre tal e qual.
3. O go corre com `-v` e o pytest com `-v` (para dizerem cada teste); o cargo, o unittest, o vitest e o jest correm tal e qual.
4. Cada linha alimenta `domain/live.ts`: a fase (a compilar, a correr), quantos testes há («running N tests», «collected N items», a percentagem do pytest), cada teste e o bloco de detalhe de cada falha, com o sítio lido por `domain/test-report.ts`.
5. Quem pediu recebe o resultado no fim (passou/falhou e a saída), como com o `run_tests` do backend; o Co-Dev recebe o mesmo que antes.
6. Abrir um teste: o sítio da falha, senão onde ele está definido (`fn`, `def`, `func`, `it(`/`test(` com o nome).

**Dicas**

- Uma corrida de cada vez: pedir outra pára a anterior.
- Sem nenhum teste na lista e a vermelho, não compilou ou o comando falhou (falta o programa, ou o pytest): o que ele disse aparece em baixo.

**Limites**

- Só na app desktop com uma pasta aberta.
- Corre no anfitrião (não dentro da sessão de contentor, como o run_tests do backend faz quando há uma).
- O agente v2 do Co-Dev corre os testes no backend; esses ainda não aparecem aqui ao vivo.

<sub>Cobre: `live:open`, `live:stop`, `live:rerun`, `live:filter`, `live:log`, `live:toggle`</sub>

### Pane «Testing»: o resumo e os filtros

**Onde:** barra de actividade › Testing

No topo dos testes descobertos, um cartão de resumo diz o veredicto à primeira («Todos os 12 passaram», «2 de 12 a falhar», «A correr…»), com a barra segmentada passou/falhou/ignorado/por correr, as pastilhas e a taxa de sucesso. Cada ficheiro tem a sua mini-barra; o teste que está a correr fica realçado e a rodar. Os runners reais mostram o mesmo resumo por corrida e por suite, e o histórico tem a taxa de sucesso com a tendência e os mais lentos com a barra da duração.

**Como usar**

1. Os filtros «Todos», «Falharam» e «Passaram» do cartão escolhem o que as listas mostram (os testes descobertos e os resultados dos runners).
2. A «Última corrida da suíte» abre sozinha quando falhou; clica no título para a abrir ou fechar.

**Fluxo (por dentro)**

1. As contagens vêm do estado de cada teste (`countStates`) e dos resultados de cada runner (`counts`); a barra é um SVG com as fracções de `domain/detail.ts` (`barFractions`), sem estilos no markup.
2. O filtro é da vista (`PANE_UI` na composição); mudar de filtro só redesenha o pane.

**Dicas**

- As linhas aceitam o teclado: Tab até ao teste e Enter abre-o no editor.

**Limites**

- O filtro não é guardado entre sessões.

<sub>Cobre: `filter`</sub>

### Medir a cobertura dos testes

**Onde:** barra de actividade › Testing › um runner › o botão das camadas

Corre todos os testes do runner e mostra que parte do código eles correram: a percentagem, quantas linhas (em Go, instruções) e os ficheiros, com os menos cobertos primeiro.

**Como usar**

1. No cartão do runner, carrega no terceiro botão. Os resultados dos testes aparecem como numa corrida normal e a cobertura fica por baixo.
2. Clica num ficheiro para o abrir na primeira linha que nenhum teste corre; passa o rato por cima para ver as outras.

**Fluxo (por dentro)**

1. `test_run` com o âmbito `coverage`: o backend junta ao comando do runner o que a ferramenta de cobertura pede e lê o relatório dela (`tutor_eval::testrun::coverage`).
2. Rust: `cargo llvm-cov`. Go: `go test -coverprofile`. Python: `coverage.py`. Vitest: `@vitest/coverage-v8` (ou `-istanbul`). Jest: a dele.
3. O relatório fica numa pasta temporária; o projecto não ganha ficheiros.

**Dicas**

- Se o botão estiver apagado, passa o rato por cima: diz que ferramenta falta e como a instalar.
- A cobertura fica à vista até à medição seguinte; a hora diz de quando é.

**Limites**

- O dxtutor não instala a ferramenta de cobertura.
- Só contam os ficheiros que a ferramenta inclui: no Python, um ficheiro que nenhum teste importa só aparece se o `source` da configuração do coverage o disser.
- Ainda não lê a cobertura do Maven e do Gradle, e as linhas por correr não ficam marcadas no editor.

<sub>Cobre: `runner-coverage`, `cov-open`</sub>

### Correr os benchmarks e os testes de carga

**Onde:** barra de actividade › Testing › um runner com benchmarks › o botão do pulso · barra de actividade › Testing › um script do k6

Mostra quanto demora cada benchmark (criterion em Rust, `go test -bench` em Go) e quanto mudou contra a corrida anterior. Um script do k6 aparece como um runner próprio e mostra o tempo médio dos pedidos e o p95.

**Como usar**

1. O botão só aparece num runner que tem benchmarks. Carrega nele e espera: os benchmarks repetem-se de propósito.
2. Num script do k6, lê os endereços no diálogo antes de aprovar: o teste manda-lhes carga a sério.

**Fluxo (por dentro)**

1. `test_run` com o âmbito `bench` (`tutor_eval::testrun::bench`): `cargo bench --workspace --bench '*'`, `go test -run ^$ -bench . -benchmem ./...` ou `k6 run`.
2. Lê os ficheiros `estimates.json` do criterion, as linhas `Benchmark…` do Go e o resumo exportado do k6.
3. O k6 pede aprovação com o comando exacto e fica no registo de auditoria (`k6.run`), aprovado ou recusado.

**Dicas**

- Uma diferença abaixo de 5% não se pinta: costuma ser ruído. Fecha o que estiver a ocupar a máquina antes de comparar.

**Limites**

- A comparação do Go e do k6 é com a corrida anterior desde que a pasta foi aberta; o criterion guarda a dele no disco.
- Em Rust só se lêem os benchmarks do criterion.
- «Watch» e «correr todos» nunca correm um teste de carga.
- Uma corrida pára aos 30 minutos.

<sub>Cobre: `runner-bench`</sub>

### Correr os testes de ponta a ponta do Playwright e ver o que deixaram

**Onde:** barra de actividade › Testing › playwright

Um projecto com um `playwright.config` ganha um runner próprio. Cada teste mostra o resultado, a linha onde começa e o que deixou: as capturas abrem no próprio painel, o rasto abre no visualizador do Playwright e o vídeo no programa do sistema.

**Como usar**

1. Corre todos no cartão «playwright», ou um só com o botão da linha.
2. Clica num teste que falhou e depois no nome da captura para a ver; outro clique fecha-a.
3. «Abrir o rasto» corre `playwright show-trace` num terminal.

**Fluxo (por dentro)**

1. `test_run` corre o Playwright do `node_modules` do projecto com o relatório JSON (`tutor_eval::testrun::playwright`); a configuração do projecto manda no resto.
2. A captura vem pelo comando `test_artifact`, que só lê imagens dentro da pasta aberta.

**Dicas**

- As capturas, os vídeos e os rastos só existem se a configuração os pedir (`screenshot`, `video`, `trace` em `use`).

**Limites**

- O dxtutor não instala o Playwright nem os browsers dele.
- «Watch» não corre testes de ponta a ponta: demoram e podem precisar de um servidor.
- Correr um só teste corre-o em todos os browsers da configuração.
- Ainda não lê o Cypress.

<sub>Cobre: `shot-toggle`, `trace-open`, `video-open`</sub>

### Correr só os testes de uma etiqueta

**Onde:** barra de actividade › Testing › um runner com etiquetas

Por baixo do comando do runner aparecem as etiquetas do projecto; clicar numa corre só os testes dela.

**Como usar**

1. No Playwright, marca o teste com `{ tag: "@lento" }` ou `@lento` no título.
2. No pytest, declara o marcador em `markers`, na configuração.

**Fluxo (por dentro)**

1. `test_run` com o âmbito `tag`: `playwright test --grep` ou `pytest -m`. O backend recusa uma etiqueta que o runner não tem.

**Limites**

- Os marcadores do pytest só aparecem se estiverem declarados na configuração.
- O cargo e o Go não têm etiquetas.

<sub>Cobre: `runner-tag`</sub>

### Watch: correr os testes quando os ficheiros mudam

**Onde:** barra de actividade › Testing › «Watch»

Ligado, corre os testes afectados sempre que um ficheiro do projecto muda no disco: uma gravação do editor, uma mudança do Co-Dev, um comando num terminal ou uma troca de ramo.

**Como usar**

1. Liga o interruptor por baixo dos runners. Fica ligado até o desligares ou abrires outra pasta.

**Fluxo (por dentro)**

1. `test_watch` liga o vigia (`tutor_eval::testrun::watch`), que junta as mudanças seguidas e emite `tests://changed` sem os ficheiros que o git ignora.
2. Cada volta chama `test_run` com o âmbito `changed` e esses ficheiros. O que muda durante uma volta espera pela seguinte.

**Dicas**

- Se os testes escrevem ficheiros no projecto, põe-nos no `.gitignore`.

**Limites**

- Um ficheiro que muda em duas voltas seguidas, enquanto os testes correm, não conta na segunda: seria a corrida a chamar-se a si própria. As gravações do editor contam sempre.
- Numa pasta com mais de 5000 pastas (Linux) contam só as gravações do editor.
- Não corre testes de ponta a ponta nem de carga.

<sub>Cobre: `watch`</sub>

---

## Servidor de linguagem (LSP)

Na app desktop, o editor fala com o servidor de linguagem de cada ficheiro (rust-analyzer, typescript-language-server, pyright, gopls, jdtls…) para os diagnósticos ao vivo, o hover, o «ir para a definição», o rename e o completion. Que linguagem é cada ficheiro (pela extensão, sem distinguir maiúsculas, pelo nome inteiro como `Dockerfile` e `Makefile`, ou pelo shebang) e que servidor a serve diz um só ficheiro de dados, `languages/registry.json`, lido pelo editor e pelo backend. O teu `lsp.json` e o `.dxtutor/lsp.json` de cada projecto acrescentam linguagens e servidores e mudam o comando, os argumentos e as definições de cada servidor; o comando que um projecto pede só corre depois de o aprovares. Quando o servidor não está instalado, o editor diz qual falta e instala-o depois de aprovares o comando exacto, para a pasta do próprio dxtutor. Uma extensão VS Code instalada (VSIX) que traz uma linguagem que o registo não conhece torna-a uma linguagem do editor — realce, comentários e o nome na barra de estado — e, se o registo o disser, liga-a ao servidor de linguagem certo. Os servidores não ficam a gastar a máquina: um servidor sem ficheiros abertos pára sozinho ao fim de algum tempo, há um limite de servidores ao mesmo tempo, e a paleta mostra os que estão a correr, com o registo de cada um. Sem servidor (ou no browser), o editor continua útil: realce pelas gramáticas que vêm com o dxtutor (Python, Go, Java, Shell, Makefile, Dockerfile), completion pelas palavras dos ficheiros abertos, comentários de bloco e um «Format Document» que só arruma os espaços.

<sub>Código: `languages/registry.json`, `crates/tutor-eval/src/langreg.rs`, `crates/tutor-eval/src/lspconf.rs`, `ui-app/src/features/lsp/application/overrides.ts`, `ui-app/src/features/lsp/ui/config-view.ts`, `docs/lsp/overrides.md`, `ui-app/src/features/lsp/domain/registry.ts`, `ui-app/src/features/lsp/application/lsp-client.ts`, `ui-app/src/features/lsp/domain/server-status.ts`, `crates/tutor-eval/src/lspinstall.rs`, `src-tauri/src/commands/lsp_install.rs`, `src-tauri/src/lsp.rs`, `src-tauri/src/lsp/lifecycle.rs`, `ui-app/src/features/lsp/application/servers.ts`, `ui-app/src/features/lsp/ui/servers-view.ts`, `ui-app/src/features/panel/domain/lsp-log.ts`, `crates/tutor-eval/src/langcontrib.rs`, `ui-app/src/features/ext/domain/contributions.ts`, `ui-app/src/features/ext/domain/plist.ts`, `ui-app/src/features/lsp/application/contributions.ts`, `languages/grammars/manifest.json`, `scripts/fetch-grammars.mjs`, `ui-app/src/features/lsp/fallback.ts`, `ui-app/src/features/lsp/application/fallback-highlight.ts`, `ui-app/src/features/lsp/application/word-completion.ts`, `ui-app/src/features/lsp/domain/comments.ts`, `ui-app/src/features/lsp/domain/safe-format.ts` · revisto em 2026-11-27</sub>

| Acção | Onde |
|---|---|
| [Servidor de linguagem em falta: maneiras de instalar, Copiar, Instalar e Verificar outra vez](#servidor-de-linguagem-em-falta-maneiras-de-instalar-copiar-instalar-e-verificar-outra-vez) | faixa amarela no topo do ficheiro «No … language server» |
| [As tuas definições de servidores de linguagem (lsp.json)](#as-tuas-definicoes-de-servidores-de-linguagem-lspjson) | paleta: «LSP: Open User Language Server Settings (lsp.json)» · faixa de servidor em falta: «Configure…» |
| [As definições do projecto (.dxtutor/lsp.json)](#as-definicoes-do-projecto-dxtutorlspjson) | paleta: «LSP: Open Project Language Server Settings (.dxtutor/lsp.json)» |
| [Aprovar o comando e as definições que um projecto pede](#aprovar-o-comando-e-as-definicoes-que-um-projecto-pede) | faixa no topo do ficheiro «… is waiting for your approval» → «Review…» · a configuração efectiva → «Review…» |
| [Ver a configuração efectiva](#ver-a-configuracao-efectiva) | paleta: «LSP: Show Effective Language Server Configuration» |
| [Aviso de definições ignoradas](#aviso-de-definicoes-ignoradas) | cartão vermelho no canto «Language server settings ignored» |
| [Linguagens trazidas por uma extensão VS Code (VSIX)](#linguagens-trazidas-por-uma-extensao-vs-code-vsix) | painel «Extensions» → instalar do Open VSX ou de um .vsix (+) · página da extensão → «What this extension adds here» |
| [Ver os servidores de linguagem a correr](#ver-os-servidores-de-linguagem-a-correr) | paleta: «LSP: Show Running Language Servers» |
| [Servidores inactivos e o limite de servidores](#servidores-inactivos-e-o-limite-de-servidores) | automático · o teu `lsp.json`: «resources» |
| [Realce sem extensão: as gramáticas que vêm com o dxtutor](#realce-sem-extensao-as-gramaticas-que-vem-com-o-dxtutor) | editor (automático) |
| [Completion por palavras quando não há servidor](#completion-por-palavras-quando-nao-ha-servidor) | editor: ao escrever 2 letras de um nome · Ctrl+Espaço |
| [Comentário de bloco (Ctrl+Shift+A) e Ctrl+/ sem comentário de linha](#comentario-de-bloco-ctrlshifta-e-ctrl-sem-comentario-de-linha) | editor: Ctrl+Shift+A (ou Shift+Alt+A) · editor: Ctrl+/ |
| [Format Document sem servidor: só o que é seguro](#format-document-sem-servidor-so-o-que-e-seguro) | editor: Shift+Alt+F |
| [Quem usa cada função (Rust)](#quem-usa-cada-funcao-rust) | editor: no fim da linha que define a função · paleta: «Rust: Who Uses This Function» · paleta: «Rust: Show or Hide the Uses of Each Function» |

### Servidor de linguagem em falta: maneiras de instalar, Copiar, Instalar e Verificar outra vez

**Onde:** faixa amarela no topo do ficheiro «No … language server»

Mostra o servidor que falta e as maneiras de o instalar nesta máquina (npm, pip, pipx, go, cargo, dotnet, gem, rustup, uma release do GitHub, ou apt/brew), cada uma com o comando EXACTO. «Install» corre a maneira escolhida depois de aprovares: num terminal, para a pasta do próprio dxtutor, ou — para uma release — o dxtutor descarrega-a e confere o SHA-256. Quando acaba bem, a faixa sai e o servidor arranca, sem reiniciar a app.

**Como usar**

1. Abre um ficheiro da linguagem; se faltar o servidor, aparece a faixa com a maneira proposta e o seu comando.
2. Com mais de uma maneira, escolhe outra na lista (as que não servem nesta máquina aparecem desactivadas, com o motivo: o gestor que falta, ou nenhuma versão da release para ela).
3. «Install»: confirma o comando exacto no diálogo de aprovação; a instalação corre no painel Terminal (ou, numa release, o dxtutor descarrega e confere-a).
4. apt e Homebrew são gestores do sistema (o apt pede sudo): o dxtutor só mostra o comando. «Copy», corre-o no teu terminal e depois «Check again».
5. «Check again» volta a procurar o servidor (depois de o instalares à mão). «Dismiss» esconde a faixa nesta sessão.

**Fluxo (por dentro)**

1. O backend diz se o servidor existe (`lsp_server_status`, que agora diz também onde o encontrou: `foundAt`, `managed`): procura-o primeiro na variável de ambiente do registo, depois na pasta do dxtutor (`<dados da app>/lsp-servers/<servidor>`), depois como o registo manda (PATH da shell de login e da app, pastas conhecidas; o rust-analyzer nunca como o proxy do rustup).
2. As maneiras vêm de `lsp_install_plan`: o backend lê as receitas (`recipes`) do registo de confiança — o embutido mais o teu `lsp.json`, nunca o `.dxtutor/lsp.json` de um projecto —, procura cada gestor no PATH da shell de login e constrói o comando exacto (`tutor_eval::lspinstall`). A UI nunca compõe um comando.
3. Gestores do utilizador instalam na pasta do dxtutor: npm `--global --prefix`, pip num venv, pipx/go/gem/dotnet/cargo com as suas opções de pasta; o rustup acrescenta o componente à toolchain.
4. Aprovação partilhada (`app/approval.ts`) com o comando e onde fica → registo de auditoria (`audit_record`, acção `lsp.install`; sem auditoria não corre) → terminal de tarefa (`sh -c`, com o PATH da shell de login do plano) ou `lsp_install_download` (o id da maneira, nunca um URL) → auditoria do resultado.
5. Release: o backend descarrega o ficheiro fixado no registo (URL do GitHub e SHA-256), confere o SHA-256 ANTES de desempacotar e, se não confere, não instala nada e deixa o que lá estava.
6. Sucesso: esquece o estado em cache, volta a perguntar ao backend e arranca o servidor no ficheiro aberto.

**Dicas**

- Uma instalação pela faixa não mexe no teu sistema: fica toda em `<dados da app>/lsp-servers`. Para a desfazer, apaga a pasta do servidor.
- Uma variável como `DXTUTOR_RUST_ANALYZER` continua a ganhar à pasta do dxtutor.

**Limites**

- Só na app desktop com uma pasta aberta. Sem auditoria possível, não instala.
- Um servidor que o projecto acrescenta, ou cujo programa muda, não se instala daqui. Se o teu `lsp.json` troca o programa, dá-lhe as suas `recipes`.
- O dxtutor nunca corre `sudo`, nem o apt ou o Homebrew.

<sub>Cobre: `lsp:notice-copy`, `lsp:notice-install`, `lsp:notice-way`, `lsp:notice-recheck`</sub>

### As tuas definições de servidores de linguagem (lsp.json)

**Onde:** paleta: «LSP: Open User Language Server Settings (lsp.json)» · faixa de servidor em falta: «Configure…»

Abre o teu `lsp.json` (na pasta de configuração do dxtutor, vale para todas as pastas) num editor próprio. Lá acrescentas uma linguagem e o seu servidor, ou mudas o comando, os argumentos ou as definições de um servidor embutido. Gravar aplica logo: os servidores afectados reiniciam, sem reiniciar a app.

**Como usar**

1. Paleta (Ctrl+Shift+P) → «LSP: Open User Language Server Settings». Se o ficheiro ainda não existe, abre com um modelo comentado.
2. Escreve só o que mudas: `{ "servers": [ { "id": "rust", "settings": { "rust-analyzer": { "check": { "command": "clippy" } } } } ] }`.
3. «Save» (ou Ctrl+S). Se o ficheiro tiver um erro, fica gravado mas ignorado, e o editor diz qual é e onde.

**Fluxo (por dentro)**

1. `lsp_config_file("user")` dá o texto (ou o modelo `lspconf::USER_TEMPLATE`); `lsp_user_config_save` grava SÓ esse ficheiro (o caminho decide-o o backend: `<config da app>/lsp.json`) e relê o registo.
2. A junção é do Rust (`tutor_eval::langreg::apply_overlay`): uma entrada com um id conhecido muda só os campos que dá (`settings` e `initOptions` juntam-se chave a chave; `null` repõe o valor por omissão); um id novo é uma entrada inteira. O resultado passa pelas mesmas regras do registo embutido; se falhar, o ficheiro inteiro é ignorado.
3. Os servidores a correr cujo arranque mudou reiniciam e recebem os ficheiros abertos; os que só mudaram de definições recebem `workspace/didChangeConfiguration`. O editor ouve `lsp://config` e revê o ficheiro aberto.
4. O teu ficheiro é de confiança: os comandos dele correm sem pedir aprovação.

**Dicas**

- Aceita comentários (`//`, `/* */`) e vírgulas no fim. A referência dos campos está em `docs/lsp/overrides.md`.

**Limites**

- Só na app desktop. O cliente de um pedido só (o outline do agente) continua com o registo embutido.

<sub>Cobre: `lsp:cmd-user-config`, `lsp:notice-configure`</sub>

### As definições do projecto (.dxtutor/lsp.json)

**Onde:** paleta: «LSP: Open Project Language Server Settings (.dxtutor/lsp.json)»

Abre o `.dxtutor/lsp.json` da pasta aberta num separador (criado com um modelo comentado, se não existe). Vai com o repositório: serve para a equipa partilhar as definições dos servidores do projecto.

**Como usar**

1. Paleta → «LSP: Open Project Language Server Settings». Escreve no mesmo formato do teu `lsp.json`.
2. O autosave grava-o; em 2 segundos o dxtutor relê-o e aplica-o.
3. Um servidor novo, ou um que o projecto põe a correr com outro comando, espera pela tua aprovação. As definições (`settings`) e as `initOptions` do projecto também: até as aprovares, o servidor corre com as tuas.

**Fluxo (por dentro)**

1. Ordem: o registo embutido → o teu `lsp.json` → o `.dxtutor/lsp.json` do projecto (`tutor_eval::lspconf::Effective::load`). Cada ficheiro junta-se e valida-se sozinho: um inválido é ignorado inteiro e os de baixo ficam como estavam.
2. O backend vê as mudanças pela data e o tamanho dos ficheiros (de 2 em 2 segundos) e reinicia só os servidores afectados.

**Limites**

- Um ficheiro com mais de 512 KiB é recusado.

<sub>Cobre: `lsp:cmd-project-config`</sub>

### Aprovar o comando e as definições que um projecto pede

**Onde:** faixa no topo do ficheiro «… is waiting for your approval» → «Review…» · a configuração efectiva → «Review…»

Um projecto clonado pode trazer um `.dxtutor/lsp.json` que acrescenta um servidor, muda o programa, os argumentos, o resolvedor, as pastas de procura ou a variável de ambiente de um servidor, ou lhe dá `settings`/`initOptions` (que podem pôr o servidor a correr comandos, como o `check.overrideCommand` do rust-analyzer). Com outro arranque, o servidor não arranca até aprovares o comando EXACTO; só com definições, arranca com as tuas e as do projecto só se aplicam depois de as aprovares.

**Como usar**

1. Abre um ficheiro da linguagem: a faixa diz o servidor e o que espera (o comando, ou as definições).
2. «Review…» abre o diálogo de aprovação com o programa (caminho completo), os argumentos, a pasta onde corre, as definições/initOptions do projecto e o que substituem, o ficheiro que o pediu e o que mudou. Se o programa estiver dentro da pasta do projecto, o diálogo di-lo.
3. Aprova para o servidor arrancar (ou receber as definições do projecto); recusa e nada do que o projecto pediu corre (podes rever outra vez mais tarde).

**Fluxo (por dentro)**

1. A regra vive no Rust: `lspconf::approval_request` decide se um servidor precisa de aprovação; `lsp.rs::gate` não o lança (arranque mudado) ou lança-o com as definições de confiança (`Effective::trusted_config`), e `lsp_server_status` devolve o pedido (`blocksStart`, `config`).
2. `lsp_approve_server` confere o hash mostrado (se o comando mudou entretanto, recusa), grava a decisão no registo de auditoria ANTES de tudo (`audit_record`, acção `lsp.server.approve`; sem auditoria não aprova) e guarda a aprovação em `<config da app>/lsp-trusted.json` (0600), nunca no projecto.
3. A aprovação fica presa ao projecto, ao servidor, ao programa encontrado, aos campos de arranque, às definições e initOptions e, para um programa dentro do projecto, ao conteúdo dele: se algum mudar, volta a pedir. Aprovadas as definições, o servidor a correr recebe-as (`didChangeConfiguration`; initOptions novas reiniciam-no).

**Dicas**

- Os marcadores de raiz, o nome e as extensões não correm nada: não pedem aprovação. O teu `lsp.json` é de confiança.

<sub>Cobre: `lsp:notice-review`, `lsp:effective-review`</sub>

### Ver a configuração efectiva

**Onde:** paleta: «LSP: Show Effective Language Server Configuration»

Mostra, para cada servidor, a entrada que o dxtutor usa depois de juntar tudo: de onde veio (embutido, utilizador, projecto), as linguagens que serve, as definições, e se espera por aprovação. Diz também o estado dos dois ficheiros de overrides.

**Como usar**

1. Paleta → «LSP: Show Effective Language Server Configuration». Abre no servidor do ficheiro aberto.
2. Escolhe outro servidor na lista (os marcados com * foram mudados por um override).

**Fluxo (por dentro)**

1. `lsp_config(root)` relê os ficheiros que mudaram e devolve o registo efectivo, os relatórios dos ficheiros e as aprovações em falta.

<sub>Cobre: `lsp:cmd-effective`</sub>

### Aviso de definições ignoradas

**Onde:** cartão vermelho no canto «Language server settings ignored»

Quando o teu `lsp.json` ou o `.dxtutor/lsp.json` têm um erro, o dxtutor ignora esse ficheiro (os de baixo continuam a valer) e diz qual é e o que está errado, com o sítio (`servers[2] (rust): unknown field comand`, `line 4 column 3`).

**Como usar**

1. «Open» abre o ficheiro para o corrigires; ao gravar, o cartão sai sozinho.
2. «Dismiss» esconde-o até o erro mudar.

**Fluxo (por dentro)**

1. Os erros vêm de `lsp_config` (`userFile`/`projectFile.errors`); o aviso só se repete quando os erros mudam.

<sub>Cobre: `lsp:config-errors-open`</sub>

### Linguagens trazidas por uma extensão VS Code (VSIX)

**Onde:** painel «Extensions» → instalar do Open VSX ou de um .vsix (+) · página da extensão → «What this extension adds here»

Uma extensão instalada que declara uma linguagem que o dxtutor ainda não conhece (o Apache para o `.htaccess`, o Perl, o `go.mod` da extensão do Go) passa a ser uma linguagem do editor: o ficheiro é reconhecido pelo nome inteiro, por um padrão, pela extensão ou pela primeira linha, ganha o realce da gramática da extensão (JSON ou `.tmLanguage` em XML), o Ctrl+/ com o comentário do `language-configuration.json` e o nome na barra de estado. Se o registo de linguagens do dxtutor o disser, o ficheiro vai para o servidor de linguagem dessa extensão (instalar a extensão do Go dá o gopls aos `go.mod`, `go.sum` e `go.work`). Desinstalar ou desligar a extensão tira tudo o que ela trouxe.

**Como usar**

1. Instala a extensão (do Open VSX ou de um ficheiro .vsix) e abre um ficheiro dessa linguagem.
2. Na página da extensão, cada linguagem diz se é nova no editor ou já do dxtutor, que ficheiros reconhece, que servidor de linguagem tem (ou que não tem) e que ficheiros ficam com o registo do dxtutor.
3. Uma extensão instalada antes desta versão guardou só as extensões de ficheiro: a página pede para a reinstalar.

**Fluxo (por dentro)**

1. Ao instalar, `readFromVsix` lê de cada linguagem `extensions`, `filenames`, `filenamePatterns`, `firstLine` e `aliases` (o primeiro é o nome), e as gramáticas em JSON ou em property list XML (`ext/domain/plist.ts`); fica tudo no `vsx-contrib`.
2. As linguagens das extensões ligadas, juntadas por id, entram no registo de linguagens POR BAIXO dele (`useContributed`): o editor, o explorador e o cliente LSP perguntam lá. O registo ganha sempre: um ficheiro que ele já reconhece (pelo nome ou pela extensão) fica dele, e a página da extensão di-lo.
3. Dentro das extensões: o nome inteiro, depois o padrão mais comprido, depois a extensão mais comprida (`.d.ts` antes de `.ts`); a primeira linha só quando o nome não diz nada (a do registo primeiro). Uma linguagem com o id de uma do registo (`python` com `.pyw`) É essa, servidor incluído.
4. Servidor: só o do registo que nomeia a extensão em `vscodeExtensions` e a linguagem em `vscodeLanguages` (o gopls lista `go.mod`, `go.sum`, `go.work`; o `go.asm` da mesma extensão fica sem servidor, e o `pip-requirements` da extensão do Python nunca vai para o pyright). O id da linguagem da extensão é o `languageId` que o servidor recebe. Os overrides (P2), a aprovação e as receitas de instalação (P3) continuam iguais.
5. O backend recebe a lista inteira (`lsp_contributions`) antes de o cliente decidir a linguagem de um ficheiro e sempre que muda (bus `ext:languages`); quando muda, um documento aberto que perdeu o servidor fecha-se nele.

**Dicas**

- No teu `lsp.json` podes dar `vscodeLanguages` a um servidor para que sirva outra linguagem que uma extensão dele traga.

**Limites**

- Não há extension host: o JavaScript da extensão nunca corre, e uma extensão nunca traz o comando de um servidor — o servidor é sempre o do registo.
- Gramáticas que incluem outras gramáticas (`source.js`…) ficam sem realce nesses blocos; regras que acabam no fim da linha (`\n`) ou com `\G` (o comentário do Perl) ainda não são bem tratadas pelo realce.

<sub>Cobre: `lsp:vsix-languages`</sub>

### Ver os servidores de linguagem a correr

**Onde:** paleta: «LSP: Show Running Language Servers»

Lista os servidores de linguagem que estão a correr: o nome, a pasta, o PID, o estado (a arrancar, a indexar, pronto), os ficheiros abertos em cada um ou há quanto tempo está inactivo e quando vai parar, e a memória que gasta. «Restart» reinicia um servidor, «Stop» pára-o e «Show log» abre o registo dos servidores no painel Output.

**Como usar**

1. Paleta (Ctrl+Shift+P) → «LSP: Show Running Language Servers». A lista actualiza-se sozinha enquanto está aberta.
2. Um servidor encravado ou a gastar memória a mais: «Restart» pára-o e arranca-o de novo, com os ficheiros que tens abertos.
3. Não precisas de um servidor agora: «Stop» pára-o já. Ele volta a arrancar sozinho quando um ficheiro da linguagem dele precisar.
4. «Show log» abre o canal «Language servers» do Output: o que cada servidor escreveu (erros, avisos) e quando arrancou, parou e porquê.

**Fluxo (por dentro)**

1. `lsp_servers` devolve a lista (`src-tauri/src/lsp/lifecycle.rs::list`); a memória é a do servidor e dos processos que ele arrancou, lida ao sistema (`tutor_eval::procinfo`, em Linux e macOS). O ecrã (`ui/servers-view.ts`) relê-a de 2 em 2 s e logo que o backend avisa que mudou (`lsp://servers`).
2. «Stop» (`lsp_server_stop`) e «Restart» (`lsp_server_restart`) param o servidor como o protocolo pede: `shutdown`, depois `exit`, e o processo é recolhido; se não sair a tempo (2 s + 1 s), é morto com o que arrancou (o grupo de processos dele).
3. O registo de cada servidor (stderr e as mensagens `logMessage` de erro, aviso e informação) fica no backend num anel limitado (500 linhas, 256 KiB), mascarado pelas regras de protecção de dados antes de sair; chega ao Output pelo evento `lsp://log` e lê-se de novo com `lsp_server_log` (por exemplo, depois de mudares de língua).

**Dicas**

- Um servidor que morre sozinho também aparece no registo, com o código de saída, e arranca de novo no pedido seguinte.

**Limites**

- A memória só se mostra em Linux e macOS.
- Parar um servidor não o desliga: o próximo pedido de um ficheiro da linguagem dele arranca-o outra vez. Para o desligar de vez, usa `"server": null` na linguagem, no teu `lsp.json`.

<sub>Cobre: `lsp:cmd-servers`, `lsp:servers-restart`, `lsp:servers-stop`, `lsp:servers-log`</sub>

### Servidores inactivos e o limite de servidores

**Onde:** automático · o teu `lsp.json`: «resources»

Fechar um ficheiro avisa o servidor (`didClose`). Um servidor sem ficheiros abertos e sem uso durante 10 minutos pára sozinho, e correm no máximo 6 ao mesmo tempo: quando arranca um a mais, pára o usado há mais tempo que não tenha ficheiros abertos. Um servidor com ficheiros abertos nunca é parado por isto: se todos os que restam têm ficheiros abertos, o editor diz-to. Fechar a pasta (ou abrir outra) e sair do dxtutor param os servidores dela.

**Como usar**

1. Não tens de fazer nada: fecha os separadores de que não precisas e o servidor dessa linguagem acaba por parar; volta a arrancar quando abrires um ficheiro dela.
2. Para mudar os tempos, no teu `lsp.json` (paleta → «LSP: Open User Language Server Settings»): `"resources": { "idleMinutes": 10, "maxServers": 6 }`. `idleMinutes` 0 deixa os servidores inactivos a correr até fechares a pasta; `maxServers` vai de 1 a 32.

**Fluxo (por dentro)**

1. Fechar um separador (bus `editor:tab-closed`), apagar ou renomear um ficheiro aberto (`workspace:changed`) → `lsp_did_close` → `didClose` aos servidores que o têm aberto, e o backend esquece-o.
2. De 30 em 30 s o backend procura servidores sem ficheiros abertos e sem uso há `idleMinutes`; ao arrancar um servidor, aplica o limite (`lifecycle::select_stops`). A decisão e a entrega de um servidor a um pedido acontecem com o mesmo lock, por isso um servidor parado nunca recebe um pedido: o pedido seguinte arranca outro, que só é usado depois do `initialize`.
3. Abrir outra pasta (`dx:workspace`) → `lsp_folder_closed` com a anterior; sair da app → todos param e são recolhidos antes de ela fechar.
4. Os `resources` só se lêem do TEU `lsp.json` (o de um projecto não os pode mudar: é um erro e o ficheiro é ignorado).

**Limites**

- O limite não pára um servidor com ficheiros abertos: com muitas linguagens abertas ao mesmo tempo, pode haver mais servidores do que o limite (o editor avisa).

<sub>Cobre: `lsp:resources`</sub>

### Realce sem extensão: as gramáticas que vêm com o dxtutor

**Onde:** editor (automático)

Um ficheiro Python, Go, Java, Shell, Makefile ou Dockerfile tem realce de sintaxe a sério (palavras-chave, strings, comentários, números) mesmo sem nenhuma extensão instalada: o dxtutor traz as gramáticas TextMate dessas linguagens, copiadas tal e qual do VS Code. A gramática de uma extensão instalada para a mesma linguagem ganha sempre. As outras linguagens ficam com o realce de sempre.

**Como usar**

1. Abre um `.py`, `.go`, `.java`, `.sh`, um `Makefile`, um `Dockerfile` ou um script com `#!/usr/bin/env python3`: o realce chega logo que a gramática carrega (a primeira vez, um instante).
2. Queres outro realce para a linguagem? Instala uma extensão do Open VSX que traga a gramática: passa a ser a dela.

**Fluxo (por dentro)**

1. `languages/grammars/manifest.json` diz que gramática serve que linguagem do registo e fixa cada ficheiro pelo sha256 (repositório do VS Code, tag 1.148.0); `npm run grammars:verify` descarrega-os de novo e confere-os. As licenças estão em `languages/grammars/THIRD-PARTY-NOTICES.md`.
2. O editor (`paintEd`) pergunta primeiro às extensões (`vsxHighlight`); sem resposta, a `lsp/application/fallback-highlight.ts`: carrega a gramática por um `import()` próprio e tokeniza com o mesmo tokenizador «lite» das extensões.
3. O realce é incremental: guarda o HTML e o estado do tokenizador de cada linha e só volta a tokenizar as linhas que mudaram (no máximo 300 de cada vez); o resto de um ficheiro grande faz-se em pedaços e o editor repinta quando acaba.
4. O tokenizador (`ext/domain/textmate.ts`) passou a ler cada linha com o seu `\n` e a dar ao `\G` a âncora certa (onde acabou o `begin` da regra aberta, nessa linha), como o `vscode-textmate`: antes, uma regra que acaba em `\n` ou num `(?!\G)` nunca fechava, e um comentário pintava o resto do ficheiro — também nas gramáticas das extensões (o Perl, por exemplo).

**Limites**

- Só estas seis. C# e Swift ficaram de fora (o tokenizador «lite» não percebe parte das expressões deles: no C# um comentário `///` pintava o resto do ficheiro), C++ é grande demais (678 KB), o CSS perde metade dos padrões; Ruby, Lua, Dart e C já funcionam, mas ficaram de fora para o conjunto continuar pequeno.
- O tokenizador «lite» não faz `include` de outras gramáticas: o SQL dentro de uma string, por exemplo, fica sem realce.

<sub>Cobre: `lsp:bundled-grammars`</sub>

### Completion por palavras quando não há servidor

**Onde:** editor: ao escrever 2 letras de um nome · Ctrl+Espaço

Quando nenhum servidor de linguagem sugere nada (não está instalado, não há pasta aberta, ou respondeu sem sugestões), a lista do completion mostra as palavras que já estão escritas: as do ficheiro (as mais perto do cursor primeiro) e as dos outros separadores abertos da mesma linguagem; depois, as palavras-chave e os nomes de sempre da linguagem (`func`, `println!`, `fmt.Println`), para um ficheiro novo — um exercício do Learning Track — também ter sugestões. A lista diz por cima que são palavras dos ficheiros abertos, e cada palavra diz de onde vem. Nunca se juntam às sugestões do servidor.

**Como usar**

1. Escreve 2 letras de um nome: a lista abre sozinha. Ctrl+Espaço abre-a a qualquer altura (também em Markdown, onde não abre sozinha).
2. ↑/↓ escolhem, Enter ou Tab aceitam, Escape fecha — as mesmas teclas do completion do servidor.

**Fluxo (por dentro)**

1. Os ganchos do completion (`lsp/ui/completion-hooks.ts`) perguntam primeiro ao servidor; sem sugestões, perguntam à `lsp/application/word-completion.ts`, que junta as palavras (`lsp/domain/words.ts`: letras, dígitos, `_` e `$`, com pelo menos 3 caracteres; a que estás a escrever não conta).
2. Os outros separadores lêem-se pelos stores (`app/store`), no máximo 8, só os da mesma linguagem do registo.
3. As palavras-chave vêm de `lsp/domain/keywords.ts`, pelo `id` do registo de linguagens, e aparecem marcadas como palavra-chave.

**Dicas**

- Uma palavra igual ao que já escreveste não aparece, para o Enter continuar a ser uma linha nova.

**Limites**

- São só palavras: não sabe tipos, membros nem imports. Para isso, o servidor de linguagem.

<sub>Cobre: `lsp:words`</sub>

### Comentário de bloco (Ctrl+Shift+A) e Ctrl+/ sem comentário de linha

**Onde:** editor: Ctrl+Shift+A (ou Shift+Alt+A) · editor: Ctrl+/

Ctrl+Shift+A envolve a selecção num comentário de bloco da linguagem (`/* … */`, `<!-- … -->`, `--[[ … ]]`, `{- … -}`) ou tira o comentário que a envolve; sem selecção, insere um comentário vazio com o cursor no meio. Numa linguagem sem comentário de linha (CSS, HTML, Markdown), o Ctrl+/ comenta as linhas da selecção com um só comentário de bloco.

**Como usar**

1. Selecciona o texto e carrega em Ctrl+Shift+A; outra vez para descomentar (ou com o cursor dentro do comentário).
2. Numa linguagem sem comentário de bloco (Python, YAML, Shell), o editor diz-to e não mexe no texto: usa o Ctrl+/.

**Fluxo (por dentro)**

1. Os marcadores vêm da language-configuration de uma extensão instalada, se a tiver; senão, do `blockComment` do registo de linguagens (`languages/registry.json`, validado pelo `langreg::validate`: dois marcadores sem espaços). O teu `lsp.json` também o pode dar.
2. `lsp/domain/comments.ts` faz como o VS Code: procura a abertura para trás na linha onde a selecção começa e o fecho para a frente na linha onde acaba; um fecho a meio quer dizer dois comentários, e então acrescenta outro à volta.

**Limites**

- No editor de um ficheiro, Ctrl+Shift+A deixou de abrir o assistente (como no VS Code no Linux); fora do editor continua a abri-lo, e o Ctrl+L leva-te ao chat.
- Comentar à volta de um comentário que já existe aninha-os: em C ou CSS isso não compila.

<sub>Cobre: `lsp:block-comment`</sub>

### Format Document sem servidor: só o que é seguro

**Onde:** editor: Shift+Alt+F

Sem um servidor que formate o ficheiro, o Shift+Alt+F tira os espaços no fim das linhas, re-indenta no estilo do PRÓPRIO ficheiro as linhas que usam o outro carácter (um tab num ficheiro de espaços, ou o contrário) e deixa uma única quebra de linha no fim. Nunca parte nem junta linhas, nem mexe no meio de uma linha. O aviso diz o que mudou, o que ficou de propósito e porquê.

**Como usar**

1. Shift+Alt+F no editor. Com um servidor de linguagem que formate a linguagem (desktop com a pasta aberta), é ele que formata; este só corre quando ele não o faz.

**Fluxo (por dentro)**

1. `lsp/domain/safe-format.ts` decide o estilo pelas linhas do ficheiro (tabs ou espaços, e a largura de um nível) e devolve um relatório; `lsp/application/fallback-format.ts` faz dele a frase do aviso. O «Format Document» do dxtutor (`ext-engine.ts`, `formatDoc`) usa-o.
2. Com o formatador do servidor ligado, o atalho global não formata antes dele (`services.lspFormat`): antes corriam os dois.

**Dicas**

- As quebras de linha CRLF ficam CRLF.

**Limites**

- Onde o espaço é sintaxe não mexe: os espaços no fim de uma linha de Markdown (são quebras de linha), a indentação de um Makefile, de um script de shell (o `<<-`), de YAML ou de Haskell, e nada num `.diff`/`.patch`.
- Um ficheiro sem estilo dominante (tantas linhas com tabs como com espaços) não é re-indentado.

<sub>Cobre: `lsp:format-fallback`</sub>

### Quem usa cada função (Rust)

**Onde:** editor: no fim da linha que define a função · paleta: «Rust: Who Uses This Function» · paleta: «Rust: Show or Hide the Uses of Each Function»

Num ficheiro Rust, cada função mostra no fim da linha dela quantas vezes o nome aparece no projecto. Um clique abre a lista dos sítios, e escolher um leva-te lá.

**Como usar**

1. Abre um ficheiro `.rs` de uma pasta e clica na nota («3 uses»). Pelo teclado: põe o cursor na linha da função e escolhe «Rust: Who Uses This Function» na paleta.
2. Para as esconder, «Rust: Show or Hide the Uses of Each Function». A escolha fica guardada.

**Fluxo (por dentro)**

1. O `file_usages` (`tutor_eval::codemap`) conta o nome em todos os `.rs` da pasta, com o texto que tens no ecrã; guarda a conta de cada ficheiro até ele mudar. O editor pede-a quando o ficheiro abre e 1,2 s depois de parares de escrever.
2. A lista vem do `symbol_relations`, com a mesma regra, por isso os dois números batem certo.

**Dicas**

- O Shift+F12 pergunta ao servidor de linguagem, que distingue duas funções com o mesmo nome.

**Limites**

- É por nome: com duas funções `new`, a nota diz «deste nome» e quantas definições há.
- Só Rust. A `main` e os testes não levam nota: quem os chama é o Rust, não o teu código.
- «sem usos encontrados» não quer dizer que se pode apagar: um método de um trait ou uma função exportada podem ser chamados de fora.

<sub>Cobre: `lsp:usages`</sub>

---

## Escrever código: pares, aspas e indentação automáticos

O editor fecha os parênteses, os colchetes, as chavetas e as aspas, mantém a indentação quando carregas em Enter (e sobe um nível depois de um `{` ou do `:` do Python), põe o `}` no nível do `{` dele e indenta com a unidade do ficheiro. Vale no editor de ficheiros e no do Learning Track.

<sub>Código: `ui-app/src/features/editing/` · revisto em 2026-12-02</sub>

| Acção | Onde |
|---|---|
| [Pares, aspas e indentação ao escrever](#pares-aspas-e-indentacao-ao-escrever) | editor: ao escrever `(` `[` `{` `"` `'` `` ` `` · editor: Enter, Tab, Shift+Tab, Backspace · Learning Track: o editor do exercício |

### Pares, aspas e indentação ao escrever

**Onde:** editor: ao escrever `(` `[` `{` `"` `'` `` ` `` · editor: Enter, Tab, Shift+Tab, Backspace · Learning Track: o editor do exercício

Escrever `(` dá `()` com o cursor no meio; com texto seleccionado, envolve-o. Escrever o fecho que já lá está passa por cima dele. O Enter entre `{` e `}` abre o bloco com o fecho na linha de baixo. O Backspace num par vazio apaga os dois, e nos espaços à cabeça da linha apaga um nível. O Tab com várias linhas seleccionadas indenta-as todas; o Shift+Tab tira um nível.

**Como usar**

1. Escreve normalmente: `func main() {` e Enter dá a linha de dentro já indentada e o `}` por baixo.
2. Para envolver uma palavra em aspas ou parênteses, selecciona-a e escreve a aspa ou o parêntese.
3. Selecciona várias linhas e carrega em Tab (ou Shift+Tab) para mudar a indentação de todas.

**Fluxo (por dentro)**

1. As regras são puras (`editing/domain/auto-edit.ts`): recebem o texto e a selecção e devolvem a edição; a linguagem vem do registo de linguagens pelo nome do ficheiro. `editing/ui/keys.ts` aplica-a pelo `insertText` do browser, por isso o Ctrl+Z desfaz cada passo e o ficheiro grava-se como quando escreves.
2. A unidade de indentação é a que o ficheiro já usa (tabs ou N espaços, a mesma detecção do «Format Document» sem servidor); num ficheiro sem indentação, tabs no Go e no Makefile, a do curso no Learning Track e 4 espaços no resto.
3. Uma aspa não se fecha depois de uma letra (`don't`), depois de `\` nem quando está a fechar uma string já aberta na linha; o `'` nunca se fecha no Rust (os lifetimes). Um parêntese só se fecha antes de espaço, do fim da linha, de outro fecho ou de `,` `;` `:`.
4. Com a lista de sugestões aberta, o Enter e o Tab são dela (aceitam a sugestão).

**Dicas**

- O `{` e o `[` de um teclado português (AltGr) também contam: o AltGr chega ao editor como Ctrl+Alt.

**Limites**

- Num ficheiro sem linguagem conhecida (um `.txt`) nada se fecha sozinho; o Enter só mantém a indentação.
- O fecho passa por cima do que já está escrito à frente do cursor, mesmo que não tenha sido o editor a pô-lo.

<sub>Cobre: `editing:keys`</sub>

---

## Protecção de dados — nenhum segredo sai da máquina

O IDE tira os segredos de qualquer pedido a um modelo, troca os dados pessoais por marcadores que a resposta desfaz nesta máquina, verifica cada commit que faz à procura de segredos, mascara-os no terminal e no depurador, e avisa no editor quando um `.tf` guarda um segredo no estado. As regras vivem no backend.

<sub>Código: `crates/tutor-protect/`, `crates/tutor-eval/src/iacfind.rs`, `src-tauri/src/commands/protect.rs`, `ui-app/src/features/protect/` · revisto em 2026-12-06</sub>

| Acção | Onde |
|---|---|
| [Redacção antes de qualquer pedido a um modelo](#redaccao-antes-de-qualquer-pedido-a-um-modelo) | barra de estado › «N redacted» |
| [Dados pessoais como marcadores — o modelo nunca os vê, a resposta recebe-os de volta](#dados-pessoais-como-marcadores-o-modelo-nunca-os-ve-a-resposta-recebe-os-de-volta) | barra de estado › «N pseudonimizados» |
| [Secret scan antes de cada commit](#secret-scan-antes-de-cada-commit) | Source Control › Commit · Commit Composer, lanes, quadro, Co-Dev |
| [Hook de pre-commit — o mesmo scan nos commits do terminal](#hook-de-pre-commit-o-mesmo-scan-nos-commits-do-terminal) | paleta: «Protect: Install the Pre-commit Hook…» |
| [Segredos mascarados e ficheiros de estado](#segredos-mascarados-e-ficheiros-de-estado) | terminal · depurador · editor (`.tf`, `.tfstate`) |

### Redacção antes de qualquer pedido a um modelo

**Onde:** barra de estado › «N redacted»

Antes de cada pedido ao Co-Dev, ao chat ou ao tutor, os segredos são tirados: os padrões conhecidos (URLs com credenciais, chaves de API…) e os valores dos `.env` da pasta aberta. A barra de estado conta quantos já saíram.

**Como usar**

1. Não há nada a fazer: abre a pasta e trabalha. Passa o rato sobre a contagem para ver o total.

**Fluxo (por dentro)**

1. O filtro corre no backend, no último passo antes de enviar; cada pedido que perdeu algum segredo fica no registo de auditoria.

<sub>Cobre: `protect:redact`</sub>

### Dados pessoais como marcadores — o modelo nunca os vê, a resposta recebe-os de volta

**Onde:** barra de estado › «N pseudonimizados»

Antes de cada pedido a um modelo, os dados pessoais do texto — emails, telefones, IBAN, números de cartão, NIF e BI de Angola, CPF e CNPJ do Brasil — são trocados por marcadores estáveis (`{{PII_EMAIL_1_…}}`). O modelo trabalha com o marcador; a resposta, o texto que vai aparecendo e as chamadas de ferramentas recebem os valores verdadeiros nesta máquina, antes de os veres ou de algo correr.

**Como usar**

1. Não há nada a fazer. Passa o rato sobre a contagem para ver quantos valores diferentes já foram como marcadores nesta execução.

**Fluxo (por dentro)**

1. Corre no backend, no mesmo último passo que tira os segredos, para o Co-Dev, o chat, o tutor e o gateway. O mapa marcador → valor vive só na memória do processo: nunca vai para o disco, para o registo da conversa nem para a auditoria, que só regista os tipos dos valores novos.
2. Só conta o que se valida: o IBAN pelo mod 97 e o comprimento do país, o cartão pelo Luhn e o emissor, o CPF e o CNPJ pelos dígitos de controlo; o NIF e um número sem o indicativo só ao lado da palavra que diz o que são («NIF», «tel», «telefone»…), e depois em qualquer sítio da mesma execução.

**Limites**

- Os segredos continuam a ser tirados para sempre (`••••`), nunca trocados por marcadores.
- O raciocínio assinado do modelo não é tocado, para o pedido seguinte não falhar; nunca tem os valores, porque o modelo nunca os viu.
- Ao reabrir a app os marcadores mudam: o primeiro pedido de uma conversa retomada não aproveita a cache do prompt.

<sub>Cobre: `protect:pseudonymize`</sub>

### Secret scan antes de cada commit

**Onde:** Source Control › Commit · Commit Composer, lanes, quadro, Co-Dev

Cada commit que a app faz é verificado: um segredo no que vai ser comitado, ou ficheiros como `.env`, `.tfstate` e chaves, bloqueiam-no. O diálogo mostra os achados mascarados.

**Como usar**

1. Tira o segredo do código (para uma variável de ambiente ou para o Vault) e comita outra vez.
2. Se for mesmo preciso, o diálogo deixa passar um commit com um motivo, que fica registado.

**Fluxo (por dentro)**

1. As regras próprias correm sempre; se o gitleaks estiver instalado, junta-lhes as dele (uma linha que os dois apontam aparece uma vez). A excepção vale um commit durante 2 minutos.

**Limites**

- Um commit feito à mão no teu próprio terminal só passa por aqui com o hook de pre-commit instalado (abaixo).

<sub>Cobre: `protect:secret-scan`</sub>

### Hook de pre-commit — o mesmo scan nos commits do terminal

**Onde:** paleta: «Protect: Install the Pre-commit Hook…»

Instala no repositório aberto um hook de pre-commit que corre `dxt secret-scan --staged`: as mesmas regras da app, sobre o que o commit leva. Um commit feito num terminal com um segredo ou um `.env` fica bloqueado, com os achados mascarados.

**Como usar**

1. Instala o `dxt` uma vez, a partir do repositório do dxtutor-ide: `cargo install --path crates/tutor-cli`.
2. Abre a pasta do projecto, corre o comando na paleta e aprova: o diálogo mostra o ficheiro e o texto exactos que vão ser escritos.
3. Para o tirar, apaga o ficheiro `pre-commit` da pasta de hooks do repositório.

**Fluxo (por dentro)**

1. O backend descobre a pasta de hooks pelo git (respeita worktrees e `core.hooksPath`), regista a instalação no registo de auditoria antes de escrever o ficheiro, e a UI regista o resultado.
2. O `dxt secret-scan` usa as regras próprias (mais as do gitleaks, se estiver instalado) e junta os valores secretos dos `.env` do repositório. Sai com 0 (limpo), 1 (achados) ou 2 (não conseguiu correr).

**Dicas**

- `dxt secret-scan --all` verifica o que um `git commit -a` levaria; `--working`, todas as mudanças.

**Limites**

- Um hook de pre-commit que não seja do dxtutor (husky, lint-staged…) nunca é substituído: acrescenta-lhe `dxt secret-scan --staged` à mão.
- Sem o `dxt` no PATH, o hook bloqueia o commit e diz porquê.
- O git deixa saltar qualquer hook com `git commit --no-verify`; o hook não é uma barreira contra quem o quer contornar.

<sub>Cobre: `protect:hook`, `cmd:Protect: Install the Pre-commit Hook…`</sub>

### Segredos mascarados e ficheiros de estado

**Onde:** terminal · depurador · editor (`.tf`, `.tfstate`)

A saída do terminal e do programa depurado mostra `••••` no lugar de um segredo conhecido. Um `.tf` com um argumento secreto vindo de uma variável ou de um literal aparece como erro no editor e no Problems. Um `.tfstate` nunca se abre no editor.

**Como usar**

1. Num `.tf`, usa argumentos write-only (`password_wo`) ou valores efémeros do Vault, e marca as variáveis secretas `sensitive = true`.

**Fluxo (por dentro)**

1. A máscara do terminal trabalha pedaço a pedaço; os achados de `.tf` vêm do scan do Problems ao gravar.

**Limites**

- Um segredo partido entre duas leituras do terminal pode passar.

<sub>Cobre: `protect:mask`, `protect:tfstate`</sub>

---

## Ops — infraestrutura, Kubernetes, runbooks e evidências

O separador Ops lê as ferramentas reais do projecto: o pipeline de infraestrutura como código (plano revisto, achados, drift, estado), o Kubernetes para onde o pane Infra aponta, as CLIs de cloud, os runbooks do repositório e as fontes de dados. É só de leitura por omissão: tudo o que muda alguma coisa é um comando mostrado por inteiro, aprovado por ti, e fica no registo de auditoria.

<sub>Código: `crates/tutor-eval/src/iac.rs`, `crates/tutor-eval/src/ops.rs`, `crates/tutor-platform/src/runbook.rs`, `crates/tutor-platform/src/policy.rs`, `crates/tutor-platform/src/sources.rs`, `crates/tutor-board/src/project/evidence.rs`, `ui-app/src/features/ops/` · revisto em 2026-11-26</sub>

| Acção | Onde |
|---|---|
| [Abrir o Ops](#abrir-o-ops) | paleta: «Ops: IaC Plan, Kubernetes and Cloud» · pane Infra › Ambientes › «Ops» · pane Infra › Entrega e operação › «Ops» |
| [Pipeline de IaC](#pipeline-de-iac) | Ops › Infraestrutura como código › Pipeline · pane Infra › Entrega e operação › uma pasta de IaC (abre o Ops com ela escolhida) |
| [Aplicar o plano revisto](#aplicar-o-plano-revisto) | Ops › Pipeline › «Apply in a terminal…» |
| [Plano: o que muda, o raio de impacto e o custo](#plano-o-que-muda-o-raio-de-impacto-e-o-custo) | Ops › Infraestrutura como código › Plano |
| [Segurança e política: achados e riscos aceites](#seguranca-e-politica-achados-e-riscos-aceites) | Ops › Infraestrutura como código › Segurança e política |
| [Drift](#drift) | Ops › Infraestrutura como código › Drift |
| [Estado](#estado) | Ops › Infraestrutura como código › Estado |
| [Kubernetes](#kubernetes) | Ops › Kubernetes |
| [Cloud](#cloud) | Ops › Cloud |
| [Runbooks como código](#runbooks-como-codigo) | Ops › Runbooks · pane Infra › Entrega e operação › um runbook (abre o Ops com ele escolhido) |
| [Fontes de dados](#fontes-de-dados) | Ops › Fontes de dados |
| [Exportar evidências (ISO 27001)](#exportar-evidencias-iso-27001) | Ops › «Export evidence (ISO 27001)» |

### Abrir o Ops

**Onde:** paleta: «Ops: IaC Plan, Kubernetes and Cloud» · pane Infra › Ambientes › «Ops» · pane Infra › Entrega e operação › «Ops»

Abre o separador Ops com as secções Infraestrutura como código, Kubernetes, Cloud, Runbooks e Fontes de dados.

**Como usar**

1. Abre uma pasta na app desktop.
2. Abre o Ops pela paleta ou pelo botão no topo do pane Infra.

**Fluxo (por dentro)**

1. O separador lê as pastas com `.tf`, o cluster do pane Infra, o estado das CLIs de cloud, os runbooks e as fontes, cada um pelo seu comando do backend.

**Limites**

- Só na app desktop, com uma pasta aberta: no browser não há ferramentas reais para ler.

<sub>Cobre: `ops-open`, `cmd:Ops: IaC Plan, Kubernetes and Cloud`</sub>

### Pipeline de IaC

**Onde:** Ops › Infraestrutura como código › Pipeline · pane Infra › Entrega e operação › uma pasta de IaC (abre o Ops com ela escolhida)

Corre init, fmt, validate, as regras internas, tflint, checkov, trivy, os segredos guardados no estado, o plano, o drift, conftest e infracost sobre a pasta escolhida. Cada etapa diz ok, falhou, não instalado (com como instalar), não ligado ou saltado — uma ferramenta em falta nunca aparece a verde. Uma pasta que seja um chart do Helm corre as etapas dele: lint, template (o desenho é o plano que lês), checkov, trivy e conftest. Numa unidade do Terragrunt (uma pasta com um `terragrunt.hcl` que inclui outro ou diz que módulo usa) as etapas são as mesmas, mas quem corre o init, o validate, o plano, o estado e o apply é o `terragrunt`.

**Como usar**

1. Escolhe a pasta de IaC na lista (as pastas com um `Chart.yaml` também aparecem lá).
2. Carrega em «Run the pipeline» e vê as etapas a chegar.
3. Clica numa etapa para ver o comando, a dica e a saída.

**Fluxo (por dentro)**

1. O backend (`iac_pipeline_run`) corre as ferramentas no ambiente da shell de login e emite `iac://stage` ao começar e acabar cada etapa.
2. O plano fica guardado na pasta de dados da app com o hash do ficheiro e da configuração (0600, apagado ao fim de um dia).
3. Uma etapa falhada bloqueia o apply — no Rust, não na interface.
4. Numa unidade do Terragrunt nada corre pelo `tofu` directamente, salvo a formatação dos `.tf` que lá estejam: sozinho, ele ignoraria os inputs e o estado da unidade. O pipeline nunca cria o bucket do estado.
5. Num chart, o `helm template` escreve o que desenhou num ficheiro temporário e é esse YAML que o conftest lê; o checkov e o trivy lêem o chart e desenham-no eles mesmos.

**Dicas**

- Um ficheiro por formatar falha o `fmt`: corre `tofu fmt -recursive` na pasta.
- As ferramentas em falta não bloqueiam o pipeline; instala-as para teres as verificações.
- Num chart com dependências, corre `helm dependency build` antes: sem elas o `template` falha (a dica di-lo).

**Limites**

- Uma unidade do Terragrunt sem `.tf` seus salta o tflint, o checkov e o trivy: corre o pipeline na pasta do módulo.
- O Terragrunt executa os comandos que os ficheiros dele nomeiam (`run_cmd`, hooks): por isso a revisão de um PR não o corre, di-lo.
- Numa unidade, uma mudança em qualquer `.tf` ou `.hcl` do projecto pede um plano novo antes do apply.
- Um chart não se aplica aqui: isso é o deploy guiado.
- Cada corrida faz `init`, que pode descarregar providers.
- Um chart desenha-se com os `values.yaml` dele — não com os valores de um ambiente.

<sub>Cobre: `ops-dir`, `ops-tab`, `ops-run`, `ops-res`</sub>

### Aplicar o plano revisto

**Onde:** Ops › Pipeline › «Apply in a terminal…»

Aplica o ficheiro do plano que leste — nunca um plano novo. O backend recusa se a corrida bloqueou, se o ficheiro não é o revisto, se os `.tf` mudaram depois ou se o plano tem mais de um dia.

**Como usar**

1. Corre o pipeline até ficar «All stages passed».
2. Carrega em «Apply in a terminal…», lê o comando e aprova (um apply que destrói pede o nome da pasta escrito).

**Fluxo (por dentro)**

1. `iac_apply_command` verifica as regras e devolve `… apply -input=false <ficheiro revisto>`.
2. A aprovação vai ao registo de auditoria, o comando corre num terminal e o código de saída também fica registado.

<sub>Cobre: `ops-apply`</sub>

### Plano: o que muda, o raio de impacto e o custo

**Onde:** Ops › Infraestrutura como código › Plano

Mostra cada recurso a criar, mudar, substituir ou destruir, com o módulo, o motivo de uma substituição, os atributos que a forçam, o que depende dele (raio de impacto), os argumentos write-only e o custo mensal (com o infracost).

**Como usar**

1. Corre o pipeline e abre o separador Plano.
2. Clica num recurso para ver os atributos antes e depois.
3. «✦ Explain this plan» pede ao Co-Dev que o explique; «✦ Propose a change» pede a alteração aos `.tf` como proposta.

**Fluxo (por dentro)**

1. O plano é lido do `show -json`; os valores sensíveis aparecem como «(sensitive)» e nunca saem do backend.
2. O raio de impacto vem das referências do `configuration`.

**Limites**

- O raio de impacto pára num módulo como um todo: não segue as variáveis lá dentro.

<sub>Cobre: `ops-ask-plan`, `ops-ask-iac`</sub>

### Segurança e política: achados e riscos aceites

**Onde:** Ops › Infraestrutura como código › Segurança e política

Lista os achados de todas as etapas (regras internas, tflint, checkov, trivy, conftest, segredos no estado). Um erro bloqueia o apply até ser corrigido ou aceite com um motivo, por 30 dias.

**Como usar**

1. Clica no sítio `ficheiro:linha` para abrir o código.
2. «Accept the risk…» pede um motivo; «Revoke» volta a bloquear.
3. «✦ Fix in the editor» pede a correcção ao Co-Dev.

**Fluxo (por dentro)**

1. Cada achado tem uma chave estável (fonte, regra, ficheiro e o texto da linha ou o recurso): mover a linha não perde a aceitação.
2. A aceitação vai primeiro ao registo de auditoria, no backend; sem auditoria não fica guardada.

**Dicas**

- Depois de aceitar ou revogar, corre o pipeline outra vez para o apply o ver.

<sub>Cobre: `ops-accept`, `ops-revoke`, `ops-fix`, `ops-open-finding`</sub>

### Drift

**Onde:** Ops › Infraestrutura como código › Drift

Mostra o que mudou fora do código (um plano só de refresh), verificado à mão e de 6 em 6 horas enquanto a pasta está aberta.

**Como usar**

1. «Check drift» verifica agora.
2. «Revert…» corre o pipeline só para esse recurso; «✦ Write into the code» pede ao Co-Dev que escreva a mudança nos `.tf`; «Ignore…» pede um motivo e dura 30 dias.

**Fluxo (por dentro)**

1. Um drift por resolver bloqueia o apply do pipeline.
2. Ignorar usa o mesmo mecanismo dos riscos aceites.

**Limites**

- Quem fez a mudança fica «não ligado»: precisa de uma fonte de auditoria da cloud (como o CloudTrail).

<sub>Cobre: `ops-drift`, `ops-drift-revert`, `ops-drift-code`, `ops-drift-ignore`</sub>

### Estado

**Onde:** Ops › Infraestrutura como código › Estado

Lista os recursos do estado (endereços e ids, nunca valores), o backend, o serial, o bloqueio e a cópia anterior (backend local).

**Como usar**

1. «Force unlock…» liberta um bloqueio preso (pede aprovação e o nome da pasta).
2. «Move…» e «✦ Import…» pedem ao Co-Dev um bloco `moved` ou `import` nos `.tf`.

**Fluxo (por dentro)**

1. O estado lê-se por `state pull` no backend; os segredos ficam lá.
2. O editor nunca abre, lê nem grava um `.tfstate`.

<sub>Cobre: `ops-state`, `ops-unlock`, `ops-move`, `ops-import`</sub>

### Kubernetes

**Onde:** Ops › Kubernetes

O namespace para onde o pane Infra aponta: pods (com o problema de cada um), deployments com o histórico, serviços e eventos.

**Como usar**

1. No pane Infra, escolhe o contexto e o namespace de um ambiente e carrega em «Ops» desse ambiente.
2. «Logs» abre logo num terminal; «Shell», «Restart», «Scale…», «Port-forward…», «Roll back to this…» e «Delete» pedem aprovação com o comando exacto.
3. «✦ Why?» num pod com problemas pede ao Co-Dev a causa provável.

**Fluxo (por dentro)**

1. O estado lê-se com `kubectl … -o json` e o contexto e o namespace sempre explícitos.
2. Cada acção aprovada vai ao registo de auditoria e corre num terminal.

<sub>Cobre: `ops-kube-reload`, `ops-logs-pod`, `ops-logs-deploy`, `ops-exec`, `ops-del-pod`, `ops-restart`, `ops-history`, `ops-undo`, `ops-scale`, `ops-port`, `ops-ask-pod`</sub>

### Cloud

**Onde:** Ops › Cloud

O estado das CLIs aws, gcloud e az (instalada, versão, conta) e um inventário só de leitura pela CLI instalada.

**Como usar**

1. Carrega em «Inventory» na CLI instalada.

**Fluxo (por dentro)**

1. O inventário corre os comandos de listagem da CLI e mostra-os em «Ran: …».

<sub>Cobre: `ops-inventory`</sub>

### Runbooks como código

**Onde:** Ops › Runbooks · pane Infra › Entrega e operação › um runbook (abre o Ops com ele escolhido)

Corre os runbooks do repositório (`runbooks/*.md`) passo a passo. As verificações correm sem perguntar mas só se forem só de leitura; as acções pedem aprovação e recebem as credenciais do Vault só para esse passo; as decisões registam as tuas palavras. Cada passo fica guardado como evidência.

**Como usar**

1. Escreve o runbook: passos `## 1. título [check|action|decision]`, um bloco de comando e `expect:` (entre crases ou `/regex/` verifica-se sozinho).
2. Escolhe o runbook e carrega «Run» em cada passo; «New run» começa outra execução.
3. Numa expectativa em prosa, diz se o resultado foi o esperado («As expected…»).
4. «✦ Ask Co-Dev» comenta a saída e sugere o passo seguinte, sem correr nada.

**Fluxo (por dentro)**

1. A regra está no Rust: cada comando de uma verificação tem de ser seguro para o classificador do agente ou um verbo de leitura de uma ferramenta de infra; escrever ficheiros (`>`) ou ler segredos é recusado com `not_read_only`.
2. Uma acção vai ao registo de auditoria antes de correr; o passo grava o comando, a saída mascarada, o código, o resultado, quem e quando.

**Dicas**

- Um runbook com `schedule: weekly` (ou daily, monthly, quarterly) entra na tua fila quando está em atraso.

<sub>Cobre: `ops-rb`, `ops-rb-run`, `ops-rb-new`, `ops-rb-edit`, `ops-rb-ok`, `ops-rb-no`, `ops-rb-ask`, `ops-rb-reload`</sub>

### Fontes de dados

**Onde:** Ops › Fontes de dados

Diz que fontes estão ligadas: o CI/CD pelo `gh` (só leitura), as métricas pelo Prometheus do projecto — com o orçamento de erro de cada SLO e a capacidade do cluster — e os logs pelo Loki, com o selector de cada serviço e quantas linhas registou na última hora; custo e inventário da cloud aparecem «não ligada», com como ligar — nunca um número estimado.

**Como usar**

1. Para o CI/CD, instala o GitHub CLI e corre `gh auth login`.
2. Para as métricas, cria `.dxtutor/metrics.json` com o URL do Prometheus e a autenticação: `none`, `keychain` (depois «Set token…», que guarda o token no keychain do sistema) ou `vault` (o token lido de um caminho KV no Vault). Se o Prometheus está atrás de um proxy com autenticação básica, acrescenta `"username"` à autenticação `keychain` ou `vault`: o segredo passa a ser a palavra-passe (guardada com «Set token…» ou lida do Vault) e o nome do utilizador fica no ficheiro.
3. Os SLOs ficam em `.dxtutor/slo.json`, revistos em PR como o código: por serviço, o objectivo (p. ex. 99,9), a janela (`30d`) e as consultas PromQL de erros e de total, com `$window` onde vai o intervalo; `deployments` diz que Deployments o SLO cobre.
4. Para os logs, acrescenta o `loki` ao mesmo `.dxtutor/metrics.json` (URL e autenticação, como no Prometheus; o token fica no keychain na conta do URL do Loki).
5. Que streams são de um serviço di-lo o `.dxtutor/slo.json`, ao lado do SLO: o `logs` é o selector LogQL (p. ex. `{app="web"}`) e o `logErrors`, opcional, o filtro de linha de um erro (p. ex. `|= "level=error"`).
6. «Measure again» volta a perguntar ao Prometheus e ao Loki.

**Fluxo (por dentro)**

1. `sources_status` vê se o `gh` tem sessão e se a origin do projecto está no GitHub, e se o Prometheus responde.
2. `metrics_status` mede cada SLO: orçamento restante = 1 − taxa de erro ÷ (1 − objectivo) na janela, e a taxa de queima da última hora; a capacidade são os pedidos de CPU e memória sobre o alocável (kube-state-metrics).
3. `logs_status` pergunta a versão ao Loki e, por serviço com selector, quantas linhas há na última hora (`sum(count_over_time(<selector>[1h]))`), em GETs de `/loki/api/v1/…`.
4. O token nunca sai do backend: vai para o keychain ou vem do Vault, e entra na redacção.

**Dicas**

- Sem pedidos na janela, o orçamento diz «no requests» em vez de um número.
- Um serviço sem `logs` no `slo.json` aparece como não verificado, com o porquê: o dxtutor não adivinha que streams são dele.

**Limites**

- Ainda não há ligadores de custo nem de inventário.
- Sem o kube-state-metrics no Prometheus, a capacidade diz que não o encontra.
- Sem `logErrors`, a contagem dos logs é de TODAS as linhas do serviço, e a frase di-lo — o que é um erro nos logs declara-o o projecto.

<sub>Cobre: `sources_status`, `ops-metrics-token`, `ops-metrics-clear`, `ops-metrics-reload`, `logs_status`, `ops-logs-token`, `ops-logs-clear`, `ops-logs-reload`</sub>

### Exportar evidências (ISO 27001)

**Onde:** Ops › «Export evidence (ISO 27001)»

Escreve `docs/audit/evidence-AAAA-MM.md` dentro do projecto, a partir das linhas reais do registo de auditoria, dos deploys e das execuções de runbooks, arrumadas por controlo ISO/IEC 27001:2022, e abre-o para revisão.

**Como usar**

1. Carrega no botão; o ficheiro abre no editor.
2. Revê-o antes de o enviar ao auditor.

**Fluxo (por dentro)**

1. `audit_export_evidence` lê o mês corrente e agrupa por A.8.32, A.8.9, A.5.17/A.8.12, A.8.13, A.5.24–A.5.27, mais as operações não mapeadas; a exportação fica no registo.

**Dicas**

- O mapeamento é um ponto de partida: quem decide o que conta como evidência é o dono do sistema de gestão.

<sub>Cobre: `ops-evidence`</sub>

---

## Platform — a minha fila, revisão de PR de infra e incidentes

A actividade Platform mostra só o que é teu, com a acção e a prova de que funcionou: a fila calculada do estado real, a revisão de pull requests de infraestrutura com cada verificação e a sua fonte, e os incidentes locais com a cronologia e a confiança.

<sub>Código: `crates/tutor-platform/src/queue.rs`, `crates/tutor-platform/src/review.rs`, `crates/tutor-board/src/project/incidents.rs`, `ui-app/src/features/ops/application/platform-service.ts`, `ui-app/src/features/ops/ui/platform-view.ts` · revisto em 2026-11-26</sub>

| Acção | Onde |
|---|---|
| [A minha fila](#a-minha-fila) | paleta: «Platform: My Queue» · pane Infra › Entrega e operação › «A minha fila» |
| [Revisão de PR de infra](#revisao-de-pr-de-infra) | paleta: «Platform: Review an Infrastructure PR…» · a fila › «Review the PR» |
| [Incidentes](#incidentes) | paleta: «Platform: Incidents» · pane Infra › Entrega e operação › um incidente aberto, ou «Incidentes» |

### A minha fila

**Onde:** paleta: «Platform: My Queue» · pane Infra › Entrega e operação › «A minha fila»

Lista o que está à tua espera, calculado do estado real: PRs que pedem a tua revisão (com a regra do CODEOWNERS), achados de IaC bloqueantes em `.tf` que mudaste, runbooks recorrentes em atraso, incidentes que comandas e o teu último deploy falhado. Cada item diz porque é teu e tem uma acção.

**Como usar**

1. Abre a fila pela paleta.
2. Usa a acção do item (rever o PR, abrir o ficheiro, correr o runbook, abrir o incidente ou o deploy).
3. Carrega «Verify»: só fica feito se o estado o provar, e a prova fica guardada.
4. «Hand over…» passa o item a outra pessoa, com um motivo; aparece na vista da equipa.

**Fluxo (por dentro)**

1. `queue_items` lê o `gh`, o `git log`, os runbooks, os incidentes e os deploys; `queue_verify` volta a verificar contra o estado e grava o feito.
2. «Medido neste workspace» são só contagens locais.

**Limites**

- O on-call e os alertas ficam «não ligados»: não há fonte de pager.
- Sem sessão no `gh`, as revisões pedidas não entram (a fila diz porquê).

<sub>Cobre: `pf:tab`, `pf:reload`, `pf:act`, `pf:verify`, `pf:handover`, `cmd:Platform: My Queue`</sub>

### Revisão de PR de infra

**Onde:** paleta: «Platform: Review an Infrastructure PR…» · a fila › «Review the PR»

Mostra o diff de um PR e «Antes do merge»: o CI, o plano, a política e o custo (o pipeline de IaC sobre a cabeça do PR), a janela de mudança, o rollback e incidentes semelhantes; a capacidade do cluster e o orçamento de erro de cada SLO (pelo Prometheus; sem ele, «não ligados»); o on-call aparece «não ligado». Cada verificação diz de onde vem.

**Como usar**

1. Dá o número do PR.
2. Lê as verificações e o diff; «✦ Review with Co-Dev» pede-lhe que comente as linhas que importam.
3. Cada comentário aparece por baixo da sua linha do diff; «Include in the review» junta-o à revisão que vais publicar, na mesma linha do PR no GitHub.
4. «Approve…», «Request changes…» ou «Comment…» publicam a revisão, com os comentários incluídos, depois de aprovares o comando `gh` exacto.

**Fluxo (por dentro)**

1. O backend busca a cabeça do PR para uma worktree temporária, corre o pipeline nas pastas de IaC que ele toca e remove-a.
2. Aprovar com uma verificação a falhar exige um motivo (no Rust), que vai para o PR; um PR que mudou depois da revisão é recusado. Fica no registo antes e com o resultado.
3. O diff vai ao modelo em uso com o número de cada linha; a resposta volta com o ficheiro e a linha de cada comentário. Um comentário a uma linha que não está no diff fica à parte, nunca noutra linha.

**Limites**

- Os comentários incluídos vão no texto da revisão, com o ficheiro e a linha; no GitHub não ficam presos à linha.
- Num diff longo, o Co-Dev lê só os primeiros 60 000 caracteres, e a vista di-lo.
- Aprovar não leva os comentários incluídos: usa «Comment…» ou «Request changes…».

<sub>Cobre: `pf:ask-pr`, `pf:submit`, `pf:ask-codev-pr`, `pf:keep`, `cmd:Platform: Review an Infrastructure PR…`</sub>

### Incidentes

**Onde:** paleta: «Platform: Incidents» · pane Infra › Entrega e operação › um incidente aberto, ou «Incidentes»

Incidentes locais, abertos por uma pessoa: a cronologia (evidência, verificações feitas e não feitas, notas), o estado, a confiança e a pergunta «a causa principal estava certa?».

**Como usar**

1. «Open an incident…» pede o que está a acontecer e a gravidade (SEV-1 a SEV-4).
2. Junta evidência e verificações; uma verificação não feita pede o porquê.
3. «Mitigated…» e «Resolve…» (com o resumo do que aconteceu); depois de mitigado, responde se a causa principal estava certa.
4. «Check metrics» e «Check logs» medem o que as fontes dizem sobre a janela do incidente e põem cada linha na cronologia.
5. «✦ Likely causes» pede ao Co-Dev as causas pela evidência; «✦ Draft the postmortem» escreve o rascunho em `docs/postmortems/INC-n.md` como proposta.

**Fluxo (por dentro)**

1. Os incidentes vivem na base do Project; abrir e mudar de estado vão ao registo de auditoria.
2. A confiança nunca passa de «baixa» sem uma fonte de métricas.
3. «Check metrics» pergunta ao Prometheus a taxa de erro de cada SLO na hora antes da abertura e desde 15 minutos antes dela, e regista cada linha na cronologia como uma verificação feita.
4. «Check logs» pergunta ao Loki quantas linhas cada serviço registou nessas duas janelas e traz as últimas três (mascaradas pela redacção e cortadas), mais uma linha a dizer que serviços não têm selector — o que não foi verificado também fica escrito.

**Limites**

- Não há fonte de incidentes (PagerDuty, Opsgenie…): cada incidente é aberto à mão.
- «Check logs» só mede os serviços com `logs` no `.dxtutor/slo.json`.

<sub>Cobre: `pf:new-incident`, `pf:reload-incidents`, `pf:incident`, `pf:add`, `pf:status`, `pf:feedback`, `pf:postmortem`, `pf:ask-cause`, `pf:metrics`, `pf:logs`, `cmd:Platform: Incidents`</sub>

---

## Vault — segredos, sessão e credenciais dinâmicas

O separador Vault liga o IDE ao HashiCorp Vault sem que o token alguma vez chegue ao ecrã: a sessão vive no keychain do sistema. Mostra os metadados dos segredos de todos os ambientes, os valores só de `local`, e emite credenciais de curta duração para um terminal.

<sub>Código: `crates/tutor-platform/src/keychain.rs`, `crates/tutor-platform/src/vault.rs`, `src-tauri/src/commands/vault.rs`, `ui-app/src/features/vault/` · revisto em 2026-11-26</sub>

| Acção | Onde |
|---|---|
| [Ligar e entrar](#ligar-e-entrar) | paleta: «Vault: Secrets, Sign-in and Dynamic Credentials» · barra de estado › «Vault · …» |
| [Segredos (KV)](#segredos-kv) | Vault › Segredos (KV) |
| [Credenciais dinâmicas](#credenciais-dinamicas) | Vault › Credenciais dinâmicas |

### Ligar e entrar

**Onde:** paleta: «Vault: Secrets, Sign-in and Dynamic Credentials» · barra de estado › «Vault · …»

Aponta o IDE a um Vault (endereço, namespace, mount OIDC, papel) e entra pelo browser (OIDC) ou colando um token. O token vai para o keychain do sistema e nunca volta à interface.

**Como usar**

1. Escreve o endereço e, se precisares, o namespace e o papel OIDC.
2. «Sign in with the browser» abre o browser; volta sozinho quando entras.
3. Ou «Paste a token…» (um campo escondido).
4. «Renew» renova a sessão; «Sign out» revoga o token e apaga-o do keychain.

**Fluxo (por dentro)**

1. OIDC: o Rust pede o URL ao Vault, abre o browser e espera em `127.0.0.1:8250/oidc/callback` (o mesmo que o CLI do Vault usa — o papel tem de o permitir).
2. O token fica no keychain (Secret Service no Linux) na conta `vault:<endereço>#<namespace>`.
3. A barra de estado mostra quem está ligado e quanto tempo falta.

**Limites**

- No Linux precisa de um GNOME Keyring ou KWallet a correr.

<sub>Cobre: `vault:open-tab`, `vault:field`, `vault:oidc`, `vault:token`, `vault:renew`, `vault:signout`, `cmd:Vault: Secrets, Sign-in and Dynamic Credentials`</sub>

### Segredos (KV)

**Onde:** Vault › Segredos (KV)

Navega os segredos: metadados de todos os ambientes (versões, datas, metadados próprios); os nomes das chaves e os valores só de `local`. Os valores de staging e produção nunca saem do Vault.

**Como usar**

1. Escreve o caminho (ex.: `apps/shop/local/db`) e «Browse»; as pastas abrem-se com um clique.
2. Num segredo `local`, «Show…» pede um motivo e mostra o valor durante 20 segundos.
3. «Patch in a terminal…» abre um terminal com `vault kv patch … chave=-`: escreves o valor novo lá, e o IDE nunca o vê.

**Fluxo (por dentro)**

1. O ambiente lê-se do caminho (`…/local/…`, `…/staging/…`, `…/production/…`); um caminho sem ambiente é tratado como não-local. A recusa está no Rust.
2. Mostrar um valor vai primeiro ao registo de auditoria; o valor passa a ser filtrado dos pedidos aos modelos e do terminal.
3. O terminal recebe o token do backend (`VAULT_TOKEN`) e mascara-o na saída.

<sub>Cobre: `vault:path`, `vault:browse`, `vault:open`, `vault:up`, `vault:reveal`, `vault:hide`, `vault:patch`</sub>

### Credenciais dinâmicas

**Onde:** Vault › Credenciais dinâmicas

Pede a um motor de segredos (ex.: `database`) credenciais de curta duração. O ecrã só vê o lease; os valores vão para um terminal e o lease é revogado quando esse terminal acaba.

**Como usar**

1. Escreve o mount do motor e o papel e carrega «Issue credentials…» (pede um motivo).
2. «Open a terminal with them» abre uma shell com `VAULT_DYN_*`.
3. «Revoke» revoga já.

**Fluxo (por dentro)**

1. O pedido vai ao registo de auditoria antes; os valores ficam no backend até o terminal os receber.
2. Ao fechar o terminal, o backend revoga o lease e avisa.

<sub>Cobre: `vault:dynamic`, `vault:use-lease`, `vault:revoke-lease`</sub>

---

## Deploy guiado — staging e produção

Staging e produção mudam-se só pelo deploy guiado: oito passos (destino, identidade, segredos, verificações, estratégia, aprovar, rollout, registo), cada verificação com o seu estado, e o bloqueio decidido no backend. Os segredos não viajam com os manifestos: o cluster lê-os do Vault.

<sub>Código: `crates/tutor-platform/src/deploy.rs`, `src-tauri/src/commands/deploy.rs`, `src-tauri/src/commands/deploy_green.rs`, `crates/tutor-board/src/project/deploys.rs`, `ui-app/src/features/deploy/` · revisto em 2026-12-25</sub>

| Acção | Onde |
|---|---|
| [Planear um deploy](#planear-um-deploy) | paleta: «Deploy: Guided Deploy to Staging or Production» · pane Infra › Ambientes › «Deploy…» · pane Infra › Entrega e operação › o último deploy de um ambiente · Environments › «Promote…» e «Redeploy» |
| [Verificar os segredos dentro do cluster](#verificar-os-segredos-dentro-do-cluster) | Deploy › Segredos › «Verificar no cluster…» |
| [Excepções com motivo](#excepcoes-com-motivo) | Deploy › Verificações › «Waive…» |
| [Fazer o deploy](#fazer-o-deploy) | Deploy › Aprovar › «Deploy…» |
| [Canary: uma parte dos pods primeiro](#canary-uma-parte-dos-pods-primeiro) | Deploy › Estratégia › «Canary» · Deploy › Aprovar › «Começar o canary…» |
| [Blue-green: as duas versões lado a lado](#blue-green-as-duas-versoes-lado-a-lado) | Deploy › Estratégia › «Blue-green» · Deploy › Aprovar |

### Planear um deploy

**Onde:** paleta: «Deploy: Guided Deploy to Staging or Production» · pane Infra › Ambientes › «Deploy…» · pane Infra › Entrega e operação › o último deploy de um ambiente · Environments › «Promote…» e «Redeploy»

Verifica tudo antes de mudar o que quer que seja: a versão (o commit em HEAD, sem alterações por commitar), SBOM, assinatura, vulnerabilidades, segredos, drift do IaC, a política de admissão do cluster, SLO, janela de mudança, migrações e, em produção, a saúde de staging e um segundo aprovador.

**Como usar**

1. Escolhe o cluster de cada ambiente em Environments.
2. Abre o deploy e escolhe Staging ou Production; «Check again» repete as verificações.
3. Clica numa verificação para ver o detalhe e como instalar o que falta.
4. Para o deploy não correr com a tua identidade de sempre, declara no `.dxtutor/deploy.json` o motor de segredos do Kubernetes do Vault desse ambiente: `environments.<ambiente>.kubeCreds` com `mount` e `role`. A verificação «credentials», no passo da Identidade, diz o que o Vault emitiu e quem o cluster vê.

**Fluxo (por dentro)**

1. `deploy_plan` lê os manifestos de `deploy/k8s` (os `Secret` ficam de fora: o cluster lê-os do Vault), corre cada verificação e devolve os comandos exactos.
2. O segredo vê-se só pelo nome no namespace e pelos metadados no Vault.
3. Configuração opcional em `.dxtutor/deploy.json`: manifestos, pasta de IaC e caminho do Vault de cada ambiente, política do cosign, janelas de mudança.
4. O SLO vem do Prometheus do projecto (`.dxtutor/metrics.json` e `.dxtutor/slo.json`): com o orçamento de erro gasto, produção falha (dispensável com motivo) e staging só avisa.
5. Com `kubeCreds` declarado, o backend pede ao Vault uma credencial curta para o cluster (`<mount>/creds/<role>`) e TODAS as chamadas ao cluster — as verificações, incluindo o ensaio da política de admissão, o rollout e o canary — correm com ela, num kubeconfig temporário 0600 que leva o teu cluster e o certificado dele mas nunca a tua credencial; o token nunca vai na linha de comandos. No fim da operação a credencial é revogada e o ficheiro apagado. Os comandos que aprovas continuam a nomear o teu kubeconfig.
6. A verificação «credentials» nunca tem excepção: o Vault não emitir, ou o cluster recusar o token, bloqueia o deploy — voltar à tua identidade em silêncio é precisamente o que isto evita. Sem `kubeCreds`, fica «ignorada» e o deploy corre com o teu kubeconfig, como antes.

<sub>Cobre: `deploy:plan`, `deploy:toggle`, `cmd:Deploy: Guided Deploy to Staging or Production`</sub>

### Verificar os segredos dentro do cluster

**Onde:** Deploy › Segredos › «Verificar no cluster…»

Confirma, dentro do cluster, que cada Secret que o deploy espera existe, tem valor e, quando o valor é um endereço, que esse endereço resolve. Nunca mostra um valor. Planear o deploy não a corre: o Job só nasce quando aprovas.

**Como usar**

1. No passo dos segredos carrega «Verificar no cluster…» e aprova os comandos; em produção escreve também um motivo.
2. Clica na linha «secret-check» para ver a resposta chave a chave.

**Fluxo (por dentro)**

1. O backend cria um Job temporário no namespace do ambiente, com a imagem `dx-secret-check` fixada por digest: sem root, sem capacidades, sem token do cluster, disco só de leitura, e só com os Secrets que os manifestos referem.
2. Lê a resposta e apaga o Job, corra bem ou mal; se não o conseguir apagar, ele expira sozinho.
3. Um segredo em falta, vazio ou com um endereço que não resolve faz a verificação falhar e bloqueia o deploy, sem excepção. Se o Job não chegou a correr (a imagem não veio, o cluster recusou-o), fica «não ligado» com o motivo.
4. O pedido e o resultado vão ao registo de auditoria.

**Limites**

- O cluster tem de poder ir buscar a imagem a `ghcr.io`.
- Não entra nos serviços com as credenciais: diz que o endereço resolve, não que a palavra-passe está certa.
- Um Secret marcado `optional` no manifesto não é verificado.

<sub>Cobre: `deploy:secret-check`</sub>

### Excepções com motivo

**Onde:** Deploy › Verificações › «Waive…»

Em produção, uma verificação «não instalada» ou «não ligada» bloqueia, a não ser que lhe dês uma excepção com motivo. Uma verificação falhada nunca tem excepção — salvo o SLO, porque com o orçamento de erro gasto a correcção urgente é justamente o deploy que tem de sair —, nem o segundo aprovador ou a saúde de staging.

**Como usar**

1. Carrega «Waive…» na verificação e escreve porquê; «Undo» tira a excepção.

**Fluxo (por dentro)**

1. As excepções vão com o deploy para o registo de auditoria; o backend volta a verificá-las no rollout.

<sub>Cobre: `deploy:waive`, `deploy:unwaive`</sub>

### Fazer o deploy

**Onde:** Deploy › Aprovar › «Deploy…»

Aplica os manifestos (sem os `Secret`), anota a versão nos Deployments desses manifestos (não nos outros do namespace) e espera pelo rollout de cada um, com as linhas à vista; no fim fica o registo do deploy.

**Como usar**

1. Quando nada bloqueia, carrega «Deploy…» e aprova os comandos.
2. Em produção escreve um motivo e a palavra «production».
3. O segundo aprovador é um PR fundido com este commit, aprovado por outra pessoa no GitHub.

**Fluxo (por dentro)**

1. O backend verifica outra vez: excepções, HEAD, manifestos e um plano com menos de 30 minutos.
2. Vai ao registo de auditoria antes e com o resultado; o registo do deploy alimenta a coluna «environments» do ciclo de vida do commit e o histórico em Environments.

<sub>Cobre: `deploy:rollout`</sub>

### Canary: uma parte dos pods primeiro

**Onde:** Deploy › Estratégia › «Canary» · Deploy › Aprovar › «Começar o canary…»

Em vez de passar o workload inteiro de uma vez, põe a versão nova num Deployment à parte (`<nome>-dxt-canary`) com os mesmos rótulos de pod, atrás do mesmo Service que já serve o workload. O estável não é tocado: abortar não repõe nada, só apaga o canary.

**Como usar**

1. Em «Estratégia» escolhe «Canary» e a fatia (10, 25 ou 50% dos pods) e o tempo que a análise olha para trás.
2. Carrega «Começar o canary…» e aprova os comandos; o painel passa a mostrar os pods do canary e o que as métricas dizem.
3. «Ler outra vez» actualiza; «Promover…» passa o workload inteiro para a versão nova e o canary sai; «Abortar o canary…» apaga-o.

**Fluxo (por dentro)**

1. O Kubernetes simples divide por NÚMERO DE PODS: aqui não há encaminhamento por peso, por cabeçalho nem por sessão (isso pedia um service mesh). A fatia que vês é a que os pods dão, não a que pediste.
2. O backend recusa, com o motivo, o que não pode ser canary: sem Deployment estável, sem Service que selecione os pods, uma fatia que chegaria a metade dos pods, outro namespace, o nome já usado ou um manifesto que não se lê. O que não é Deployment (ConfigMap, Ingress) só sai na promoção.
3. A análise é um conselho: os pods (prontos, reinícios) e, se o projecto declarar `canaryErrors`/`canaryTotal` no `.dxtutor/slo.json`, a taxa de erro SÓ do canary — senão lê o serviço todo e diz que é o serviço todo. Em produção, um ponto sem dados também prende a promoção (com excepção e motivo).
4. Promover passa pela porta do deploy outra vez e é o rollout normal; se ele falhar, o canary FICA (está a servir a sua fatia e a decisão de o tirar é tua). Começar, promover e abortar vão ao registo de auditoria antes e com o resultado.
5. O cluster é a verdade: os canaries encontram-se pelo rótulo `dxtutor.io/canary`, mesmo depois de fechar e abrir a IDE.

**Limites**

- A fatia tem de ficar abaixo de metade dos pods: com um pod estável não há canary.
- Sem fonte de métricas, a análise diz só o que os pods dizem.

<sub>Cobre: `deploy:strategy`, `deploy:share`, `deploy:period`, `deploy:canary-start`, `deploy:canary-refresh`, `deploy:canary-waive`, `deploy:canary-unwaive`, `deploy:promote`, `deploy:abort`</sub>

### Blue-green: as duas versões lado a lado

**Onde:** Deploy › Estratégia › «Blue-green» · Deploy › Aprovar

Põe a versão nova INTEIRA (`<nome>-dxt-green`, com tantos pods como a que está a servir) ao lado da actual, sem receber tráfego. Quando está pronta, mandas todo o tráfego de uma vez — e, se correr mal, volta tudo atrás de uma vez.

**Como usar**

1. Em «Estratégia» escolhe «Blue-green»; vês o que vai ser preparado, por que Services passa o tráfego e o que não pode, com o motivo.
2. «Preparar a versão nova…» cria-a ao lado e espera que fique pronta: ninguém a usa ainda.
3. «Mandar o tráfego…» muda os Services para ela (em produção pede motivo e «production»). O painel mostra os pods e a taxa de erro do serviço.
4. «Voltar atrás…» devolve o tráfego à versão que estava a servir; está sempre disponível enquanto não concluíres.
5. «Concluir…» passa o próprio workload para a versão nova, devolve-lhe o tráfego e apaga a cópia. «Deitar fora…» apaga a versão preparada, só quando não está a servir.

**Fluxo (por dentro)**

1. O tráfego muda por UM rótulo do selector do Service: os pods da versão nova nascem com outro valor nesse rótulo, por isso nenhum Service lhes manda nada até tu mandares.
2. Só muda com todos os pods prontos e da versão deste plano — nenhuma excepção abre isso. Cada mudança confirma primeiro o valor que substitui; se um Service falhar, os que já tinham mudado voltam atrás.
3. Ao concluir, os manifestos saem com o tráfego ainda na versão nova (todos menos esses Services); só com o workload pronto é que os Services voltam para ele, e só depois a cópia é apagada. Se falhar a meio, o tráfego fica onde está.
4. O backend recusa, com o motivo: um workload sem Deployment a servir ou sem Service, Services sem um rótulo em comum, um NetworkPolicy que escolhe os pods por esse rótulo, um volume persistente (duas versões a escrever), outro workload atrás do mesmo Service, um canary a correr ou o nome já usado.
5. O cluster é a verdade: a versão preparada encontra-se pelo rótulo `dxtutor.io/green`, mesmo depois de fechar e abrir a IDE. Cada passo vai ao registo de auditoria antes e com o resultado.

**Limites**

- Precisa de espaço no cluster para o dobro dos pods enquanto dura.
- O registo do deploy (histórico, coluna «environments» do commit) escreve-se ao concluir; mandar o tráfego fica na auditoria.
- Aplicar os manifestos por outra via a meio devolve o tráfego à versão que estava a servir.

<sub>Cobre: `deploy:green-start`, `deploy:green-switch`, `deploy:green-back`, `deploy:green-finish`, `deploy:green-discard`, `deploy:green-refresh`</sub>

---

## Learning Track

Percursos guiados para aprender uma linguagem, um framework ou uma ferramenta: ler o conceito, escrever o programa linha a linha e aplicar num desafio que os testes ocultos avaliam. Os cursos chegam como plugins (`ngolacloud/dxtutor-course-<id>`).

<sub>Código: `ui-app/src/features/learn/domain/catalog.ts`, `ui-app/src/features/learn/domain/project.ts`, `ui-app/src/features/learn/application/catalog-service.ts`, `ui-app/src/features/learn.ts`, `crates/tutor-core/src/project.rs`, `crates/tutor-core/src/support.rs`, `crates/tutor-core/src/build.rs`, `crates/tutor-course-env/src/lib.rs`, `ui-app/src/features/learn/application/prepare-service.ts`, `src-tauri/src/study.rs`, `crates/tutor-core/src/lesson.rs`, `ui-app/src/features/learn/domain/lesson.ts`, `ui-app/src/features/learn/application/lesson-session.ts`, `ui-app/src/features/learn/ui/lesson-view.ts`, `ui-app/src/features/learn/domain/assist.ts`, `ui-app/src/features/learn/application/complete-exercise.ts`, `src-tauri/src/learn_complete.rs` · revisto em 2026-12-07</sub>

| Acção | Onde |
|---|---|
| [Escolher o que aprender: linguagens e «Frameworks & tools»](#escolher-o-que-aprender-linguagens-e-frameworks-tools) | Learning Track › «Choose what to learn» · o selector que abre quando não há percurso |
| [Passo de projecto: vários ficheiros](#passo-de-projecto-varios-ficheiros) | Learning Track › um desafio com a lista de ficheiros por cima do editor |
| [O curso Dxjs: da primeira signal a uma pequena app](#o-curso-dxjs-da-primeira-signal-a-uma-pequena-app) | Learning Track › «Choose what to learn» › «Frameworks & tools» › Dxjs |
| [O curso Django: de uma vista a uma pequena app de leituras](#o-curso-django-de-uma-vista-a-uma-pequena-app-de-leituras) | Learning Track › «Choose what to learn» › «Frameworks & tools» › Django |
| [Os cursos de Kubernetes e do Delonix: manifestos avaliados sem cluster](#os-cursos-de-kubernetes-e-do-delonix-manifestos-avaliados-sem-cluster) | Learning Track › «Choose what to learn» › «Frameworks & tools» › Kubernetes ou Delonix Engine |
| [Preparar um curso: construir o seu contentor uma vez](#preparar-um-curso-construir-o-seu-contentor-uma-vez) | Learning Track › um passo de um curso instalado › cartão «Prepare this course» |
| [O cluster de prática do Kubernetes: arrancar, apagar, e avaliar ao vivo](#o-cluster-de-pratica-do-kubernetes-arrancar-apagar-e-avaliar-ao-vivo) | Learning Track › Kubernetes › um passo das unidades 12 a 18 › cartões «Prepare this course» e «Practice cluster» |
| [Ler uma lição interactiva: correr, ver o erro, seguir a memória](#ler-uma-licao-interactiva-correr-ver-o-erro-seguir-a-memoria) | Learning Track › um curso com lições (o Rust, as primeiras unidades do Go) › o primeiro passo da unidade |
| [Desafios com pistas e com o que não se pode usar](#desafios-com-pistas-e-com-o-que-nao-se-pode-usar) | Learning Track › um desafio de uma unidade com lição |
| [Perguntar ao Tutor](#perguntar-ao-tutor) | Learning Track › qualquer passo › «Perguntar ao Tutor», no fundo do painel |
| [Completar o exercício com o Co-Dev (sem pontos)](#completar-o-exercicio-com-o-co-dev-sem-pontos) | Learning Track › um desafio por passar › «✦ Completar com o Co-Dev» · o chat, com o exercício aberto: «completa o exercício», «delega ao Co-Dev escrever o código no editor», «implementa a função» |

### Escolher o que aprender: linguagens e «Frameworks & tools»

**Onde:** Learning Track › «Choose what to learn» · o selector que abre quando não há percurso

Mostra as 10 linguagens oficiais e, numa secção à parte, os frameworks e as ferramentas oficiais (Dxjs, Seiva, Django, Delonix Engine, Docker, Podman, Kubernetes, Odoo). Um cartão com curso instalado diz «Available» e abre a escolha do nível; um oficial por instalar diz «Install» e instala o plugin oficial (`ngolacloud/dxtutor-course-<id>`) com um clique.

**Como usar**

1. Abre o Learning Track e carrega em «Choose what to learn».
2. Escolhe uma linguagem, ou um cartão da secção «Frameworks & tools».
3. Escolhe os níveis (Basic, Intermediate, Advanced) e carrega em «Start».

**Fluxo (por dentro)**

1. No desktop, o catálogo pergunta ao backend os plugins instalados (`plugin_list`) e os cursos (`list_courses`, com a categoria e o `subject` de cada um).
2. Um curso de linguagem carrega-se com `get_course(language)`; um de framework/ferramenta com `get_course(language, subject)`, e o percurso fica com a chave do `subject` (por exemplo `django`).
3. A linguagem do curso (por exemplo `python` num curso de Django) é a que escreve e avalia os exercícios: dá a extensão dos ficheiros, a indentação e o avaliador.
4. «Install» chama `plugin_install` com o id do cartão (o backend descarrega o repositório oficial); no fim o catálogo recarrega-se e o cartão passa a «Available».
5. A IDE não traz nenhum curso: todos são plugins instalados (ADR-0008). Os cartões oficiais sem curso não têm progresso nem conteúdo de demonstração; os frameworks de plugins da comunidade com curso entram no fim, como «Community».

**Dicas**

- Um framework ou ferramenta instala-se como uma linguagem: em «Plugins de curso», escreve o id (`django`) para o plugin oficial, ou `owner/repo` para outro.
- No primeiro passo, «About» mostra a documentação oficial e o que instalar para praticar.
- A escolha fecha-se no botão do canto, com Esc ou com um clique fora da caixa; volta a abrir-se em «Choose what to learn».

**Limites**

- No browser não há cursos: os cartões ficam desactivados, «In the desktop app».
- Instalar precisa de rede (o GitHub); depois, o curso prepara-se uma vez (ver «Preparar um curso»).

<sub>Cobre: `lt-pick`, `lt-onboard`, `lt-install`, `lt-get`, `lt-remove`, `learn:close`</sub>

### Passo de projecto: vários ficheiros

**Onde:** Learning Track › um desafio com a lista de ficheiros por cima do editor

Um desafio pode ser um pequeno projecto: vários ficheiros (um aberto primeiro, alguns só de leitura) e testes ocultos que correm sobre o projecto inteiro. «Submit» envia todos os ficheiros que podes editar.

**Como usar**

1. Abre o desafio: o ficheiro principal abre no editor.
2. Carrega no nome de outro ficheiro, na lista por cima do editor, para o abrir; os marcados «read-only» lêem-se mas não se mudam.
3. Escreve a solução nos ficheiros que for preciso e carrega em «Submit».

**Fluxo (por dentro)**

1. Cada ficheiro do passo entra no workspace do Learning Track com o conteúdo inicial, uma só vez (o que escreveste fica).
2. «Submit» chama `submit_step` com `files`: os ficheiros editáveis com o conteúdo actual. Os só de leitura nunca vão.
3. O backend monta a árvore (`ProjectFiles::learner_tree`): recusa um ficheiro só de leitura ou desconhecido, põe os que faltam como no início e os só de leitura sempre com a cópia do curso.
4. O avaliador escreve a árvore e os testes ocultos numa pasta nova (caminhos verificados, sem `..`) e corre o comando de projecto do avaliador da linguagem (`project_test_cmd`). Código de saída 0 = passou.
5. Ao passar, a solução de referência chega em ficheiros, com a explicação; antes disso, nem os testes nem a solução saem do backend.

**Dicas**

- Os testes ocultos correm sobre todos os ficheiros: um módulo por fazer faz falhar o passo, mesmo com o principal certo.

**Limites**

- Só na app desktop.
- Hoje os avaliadores de Python (`unittest`; num projecto com `manage.py` na raiz, o `manage.py test` do Django), de TypeScript (`node --test`) e de Rust (`cargo test`, um crate ou um workspace) correm passos de projecto; as outras linguagens dizem que ainda não o suportam.
- Não se criam ficheiros novos: o passo traz todos os ficheiros com que se trabalha.

<sub>Cobre: `lt-file`, `learn:go`</sub>

### O curso Dxjs: da primeira signal a uma pequena app

**Onde:** Learning Track › «Choose what to learn» › «Frameworks & tools» › Dxjs

O curso oficial do dxjs, o motor de interfaces reactivas da NgolaCloud: 12 unidades, das signals, computeds e effects ao `@dxjs/query`, ao `@dxjs/forms`, aos templates `html`, aos componentes e a uma app de tarefas. Os exercícios escrevem-se em TypeScript e correm contra o dxjs 1.3.0 verdadeiro.

**Como usar**

1. Escolhe o cartão Dxjs na secção «Frameworks & tools» e os níveis que queres.
2. Abre a lição de cada unidade (em inglês ou em português), corre e muda os programas, e resolve os três desafios; quatro deles são projectos de vários ficheiros.
3. Escreve `import { signal } from "@dxjs/core"` como num projecto real: o curso traz a biblioteca.

**Fluxo (por dentro)**

1. O curso é o plugin oficial `ngolacloud/dxtutor-course-dxjs`, na categoria `framework`, avaliado no seu contentor pelo descritor de TypeScript (Node com remoção de tipos).
2. O dxjs não está no npm: o curso declara ficheiros de apoio (`[support]`), só de leitura — o bundle `cdn/dxjs.js` da versão 1.3.0, um módulo por pacote `@dxjs/*` e um DOM para o Node (happy-dom) — que o avaliador escreve ao lado dos ficheiros de cada passo. A avaliação corre sem rede.
3. Um ficheiro de apoio nunca substitui um ficheiro do passo, nem o contrário; os ficheiros de apoio nunca vão para a interface.

**Dicas**

- O contentor do curso traz o Node.js e o dxjs: na máquina basta um runtime de contentores (Podman, Docker ou Delonix).
- No primeiro passo, «About» leva à documentação oficial, em ngolacloud.github.io/dxjs.
- Numa lista com chave (`list`), cada linha é desenhada uma vez por chave e as suas ligações reactivas continuam vivas enquanto a linha existir: a unidade 11 ensina a chavear pelo `id` e a ligar o que muda na linha (corrigido no dxjs 1.3.0; no 1.2.0 essas ligações paravam na primeira mudança da lista).

**Limites**

- Só na app desktop; no browser o cartão fica desactivado.

<sub>Cobre: `lt-pick`, `submit_step`</sub>

### O curso Django: de uma vista a uma pequena app de leituras

**Onde:** Learning Track › «Choose what to learn» › «Frameworks & tools» › Django

O curso oficial de Django 5.2 LTS: 9 unidades — vistas e URLs, modelos e migrações, o ORM, templates, formulários, o admin, testes e uma API JSON só com Django — que constroem uma pequena app de leituras (livros, autores e críticas). Os exercícios correm contra o Django verdadeiro, com o próprio executor de testes do Django.

**Como usar**

1. Escolhe o cartão Django na secção «Frameworks & tools» e os níveis que queres.
2. Na primeira vez, prepara o curso (cartão «Prepare this course»): constrói o contentor do curso, com o Python e o Django.
3. Lê os conceitos de cada unidade, escreve os drills linha a linha e resolve os projectos: cada um é um projecto Django com `manage.py`, onde só os ficheiros da tarefa são editáveis.

**Fluxo (por dentro)**

1. O curso é o plugin oficial `ngolacloud/dxtutor-course-django`, na categoria `framework`, avaliado no seu contentor pelo descritor de Python.
2. O Django e as suas dependências são instalados na imagem do curso, com as versões exactas; a avaliação corre nessa imagem, sem rede e só com SQLite.
3. Num passo de projecto, o descritor vê o `manage.py` na raiz e corre `manage.py test`: a base de dados de teste é criada em memória, as migrações correm e os testes ocultos decidem; um teste que não corre nunca conta como aprovado.

**Dicas**

- O teu Python não é usado nem tocado: o contentor do curso traz o seu.
- No primeiro passo, «About» leva à documentação oficial do Django 5.2, em docs.djangoproject.com/en/5.2.

**Limites**

- Só na app desktop; no browser o cartão fica desactivado.
- Não se criam ficheiros novos: uma migração a escrever já vem no passo, vazia.

<sub>Cobre: `lt-pick`, `submit_step`</sub>

### Os cursos de Kubernetes e do Delonix: manifestos avaliados sem cluster

**Onde:** Learning Track › «Choose what to learn» › «Frameworks & tools» › Kubernetes ou Delonix Engine

Dois cursos de ferramentas em que se escreve YAML: o de Kubernetes (18 unidades, das quais as 11 primeiras, dos objectos e Pods ao Kustomize, são sem cluster) e o do Delonix Engine 0.2.1 (9 unidades, dos manifestos e Pods aos ficheiros compose e a um projecto inteiro num Stack). Cada desafio é avaliado na tua máquina, sem cluster e sem tocar no motor de contentores.

**Como usar**

1. Escolhe o cartão Kubernetes ou Delonix Engine na secção «Frameworks & tools» e os níveis que queres.
2. Abre a lição da unidade: muda os ficheiros e carrega em «Correr» para veres o que a ferramenta lê ou recusa. Depois resolve os desafios: cada um é um pequeno projecto de ficheiros YAML.
3. Carrega em «Submit»: o resultado lista cada verificação, ✓ ou ✗, com o que se esperava e o que se encontrou.

**Fluxo (por dentro)**

1. Os cursos são os plugins oficiais `ngolacloud/dxtutor-course-kubernetes` e `-delonix`, na categoria `tool`; escrevem-se e avaliam-se em `yaml`, no contentor do curso (que traz o kubectl e o delonix).
2. Cada desafio traz, nos ficheiros ocultos, um `checks.toml`: verificações sobre o YAML (um caminho e uma afirmação — igual, corresponde a, só estas chaves, um selector que escolhe as etiquetas de outro documento, um nome que existe noutro ficheiro) e, às vezes, um comando de uma ferramenta.
3. Os comandos só podem ser os da lista do backend (`tutor_core::toolcheck`): `kubectl kustomize <pasta>`, `delonix manifest render -f <ficheiro>` e `delonix compose config -f <ficheiro> -p <projecto>`. Nenhum vai à rede, a um cluster ou ao motor de contentores.
4. Correm sem shell, com o ambiente limpo, um `HOME` e um `KUBECONFIG` vazios numa pasta temporária (os teus contextos do kubectl nunca são lidos) e um tempo limite. Um kustomization que aponte para a rede ou use o Helm, ou uma porta de compose sem a porta do anfitrião, é recusado antes de correr.

**Dicas**

- O kubectl e o delonix 0.2.1 vêm no contentor do curso: na máquina basta um runtime de contentores para o construir.
- O relatório da avaliação mostra a saída do comando que falhou: é a mesma mensagem que verias no terminal.

**Limites**

- Só na app desktop; no browser os cartões ficam desactivados.
- As unidades 1 a 11 do Kubernetes são offline; as unidades 12 a 18 correm os manifestos no cluster de prática do curso (ver «O cluster de prática do Kubernetes»).
- O `delonix manifest validate` não é usado na avaliação: lê o estado do motor (e mexe nos cgroups do anfitrião); as referências entre documentos são verificadas pelo curso, a partir dos teus ficheiros.

<sub>Cobre: `lt-pick`, `submit_step`</sub>

### Preparar um curso: construir o seu contentor uma vez

**Onde:** Learning Track › um passo de um curso instalado › cartão «Prepare this course»

Cada curso avalia-se no seu próprio contentor: uma imagem com as ferramentas do curso e o avaliador (`dxtutor-grade`), construída uma vez a partir do devcontainer do curso com o teu runtime de contentores. Depois, cada passo corre nessa imagem, sem rede.

**Como usar**

1. Abre um passo do curso: enquanto o contentor não está construído, aparece o cartão «Prepare this course».
2. Carrega em «Prepare course» e lê, no diálogo, as imagens base (cada uma fixada pelo digest sha256) e o comando exacto.
3. Aprova: a construção demora de um a vários minutos, conforme o curso; no fim o cartão desaparece e «Submit» já avalia.

**Fluxo (por dentro)**

1. O backend constrói o plano (`course_prepare_status`): o build da imagem do devcontainer com o runtime da máquina (`podman build` ou `docker build`, etiqueta `localhost/dxtutor-course-<curso>:<versão>-<hash>`) e a lista das imagens base.
2. O diálogo de aprovação partilhado mostra as imagens e o comando. Uma recusa vai para o registo de auditoria e nada corre.
3. Aprovado, `course_prepare` só corre se o comando aprovado for o plano actual; regista a operação na auditoria antes de correr e outra vez com o resultado.
4. Daí em diante cada «Submit» corre o `dxtutor-grade` dessa imagem (`run --rm -i --network none --read-only`, sem capacidades, com limites), com o curso montado só de leitura e o trabalho do aluno enviado no pedido; nada da pasta do aluno é montado.
5. Sem a imagem (ou com um curso actualizado, que é outra imagem), a avaliação recusa com `COURSE_NOT_PREPARED` e o cartão volta a aparecer.
6. Um curso instalado sem `.devcontainer/` (de antes do ADR-0008) não se avalia: o passo diz `COURSE_NEEDS_UPDATE` e oferece «Update the course», que o instala outra vez da sua origem.

**Dicas**

- Na linha de comandos, `dxt plugin prepare courses/<id>` constrói a mesma imagem e `dxt plugin test courses/<id>` prova cada passo nela.
- A imagem aparece nas tuas imagens como `localhost/dxtutor-course-…`; apagá-la só obriga a preparar outra vez.
- Um curso de terceiros pode declarar as imagens base que quiser: confere a lista do diálogo antes de aprovar.

**Limites**

- Só na app desktop, com um runtime de contentores (Podman, Docker ou Delonix).
- Precisa de rede na preparação (as imagens base e o que o devcontainer instala).

<sub>Cobre: `lt-prepare`</sub>

### O cluster de prática do Kubernetes: arrancar, apagar, e avaliar ao vivo

**Onde:** Learning Track › Kubernetes › um passo das unidades 12 a 18 › cartões «Prepare this course» e «Practice cluster»

As sete últimas unidades do curso de Kubernetes aplicam os teus manifestos num Kubernetes a sério — um cluster de um nó (Kubernetes v1.36.4) que o dxtutor cria na tua máquina com o Delonix (`delonix cluster create`, modo kind) — e verificam o que o Kubernetes fez: um rollout, Pods prontos, um Job completo, um Service com endpoints, um contentor morto por passar o limite de memória.

**Como usar**

1. Prepara o curso uma vez («Prepare course»): o diálogo mostra a imagem do curso, a imagem do nó e as três imagens que as unidades usam, cada uma conferida pelo digest (cerca de 1 GB).
2. Carrega em «Submit» num passo ao vivo: na primeira vez o cluster é criado (cerca de quatro minutos); depois é reutilizado e, se estava parado, volta a arrancar (um a três minutos até o Kubernetes responder).
3. O cartão «Practice cluster» diz se o cluster está a correr e a que horas pára se ninguém o usar. «Start practice cluster» arranca-o antes de submeteres; «Delete cluster» apaga-o.

**Fluxo (por dentro)**

1. O avaliador corre no contentor do curso, que não tem cluster: cada `kubectl` de um passo ao vivo vai à IDE (`engineCall` com o namespace), que o volta a decidir (`livecheck::cluster_call`) e o corre no cluster com o kubeconfig e o contexto dela.
2. Cada avaliação cria um namespace novo (`dxt-<passo>-<aleatório>`), aplica os teus ficheiros com `kubectl apply`, espera pelo que o passo pede (`rollout status`, `wait --for=condition`, ou uma consulta repetida até um valor bater) e lê o resultado com `kubectl get -o json`; no fim apaga o namespace.
3. Antes de tocar no cluster correm as verificações que não precisam dele; se falharem, a parte ao vivo nem começa.
4. A IDE só corre os comandos da lista permitida (`apply`, `get`, `rollout status|undo|history`, `wait`, `logs`) e só nos namespaces que a avaliação criou: nada de `exec`, `port-forward` nem escritas fora do namespace.
5. Antes de cada `apply`, a IDE volta a ler o manifesto e recusa o que sairia do namespace ou do cluster: tipos fora da lista (Namespace, RBAC, CRDs…), `metadata.namespace`, `hostNetwork`, `hostPath`, `hostPort`, contentores privilegiados, e imagens que não sejam as do curso instalado (`:latest` e `imagePullPolicy: Always` incluídos).
6. O cluster tem o seu armazenamento do Delonix (`DELONIX_ROOT`) e o seu kubeconfig na pasta de dados do dxtutor (`practice-cluster`): não descarrega nada durante a avaliação, e o teu `~/.kube/config`, os teus contentores e as tuas imagens nunca são lidos nem mudados.
7. Num Mac, o Delonix trabalha dentro de uma máquina Linux: o cluster e as imagens dele ficam lá, numa pasta à parte (`~/.local/share/dxtutor-practice`), e o diálogo mostra os comandos `delonix machine ssh` que a IDE corre.
8. «Start practice cluster» e «Delete cluster» mostram o comando exacto no diálogo partilhado; `learn_cluster_start`/`learn_cluster_delete` só correm esse, e registam na auditoria antes e com o resultado. Uma recusa também fica registada.
9. Um cluster sem uso há 20 minutos pára (o estado fica); só «Delete cluster» o apaga, e as imagens preparadas ficam.

**Dicas**

- Na linha de comandos: `dxt plugin prepare courses/kubernetes` e `dxt plugin test courses/kubernetes` (cria o cluster se for preciso e prova cada passo).
- Quando acabares o curso, «Delete cluster» liberta o disco do nó (cerca de 3 GB com as imagens).

**Limites**

- Só na app desktop, com o Delonix 0.2 ou mais recente e o kubectl na máquina. Sem eles, o cartão diz o que falta e as unidades offline continuam a ser avaliadas.
- Num Mac, a máquina Linux do Delonix tem de existir e estar ligada (`delonix machine init` cria-a, `delonix machine start` liga-a): a IDE não o faz por ti.

<sub>Cobre: `lt-cluster-start`, `lt-cluster-delete`, `learn_cluster_status`</sub>

### Ler uma lição interactiva: correr, ver o erro, seguir a memória

**Onde:** Learning Track › um curso com lições (o Rust, as primeiras unidades do Go) › o primeiro passo da unidade

A lição ocupa o editor inteiro, na língua da IDE (português de Angola ou inglês): texto com índice e tempo de leitura, programas que corres e mudas ali mesmo, programas que não compilam com o erro a sério e como o ler, a pilha e o heap passo a passo, perguntas e tabelas.

**Como usar**

1. Usa o índice «Nesta lição» para saltar para uma secção.
2. Num programa, muda o código e carrega em «Correr»; «Repor» volta ao original. Num que falha, «Ver corrigido» mostra uma solução.
3. Na memória, «Seguinte» e «Anterior» andam linha a linha.
4. «Explica isto» manda o programa (e o erro, se o correste) ao Co-Dev.
5. No fim, «Continue» marca a lição como lida e abre o primeiro desafio.

**Fluxo (por dentro)**

1. «Correr» chama `learn_run`, que só aceita passos com lição: o programa corre no contentor do curso.
2. Uma resposta que chega depois de mudares o programa é deitada fora.
3. Os textos vêm nas duas línguas e a interface mostra a activa; o código é o mesmo.

**Dicas**

- Tenta ler o erro antes de ver a explicação: ela só aparece depois de correres o programa.

**Limites**

- Só na app desktop, com o curso preparado; sem backend, mostra-se a saída do curso, provada com o compilador quando o curso foi verificado.
- Um curso com um avaliador anterior ao 0.9.0 na imagem pede que o actualizes e o prepares outra vez.

<sub>Cobre: `lb-run`, `lb-code`, `lb-reset`, `lb-fixed`, `lb-answer`, `lb-frame`, `lb-explain`, `lb-goto`, `learn_run`</sub>

### Desafios com pistas e com o que não se pode usar

**Onde:** Learning Track › um desafio de uma unidade com lição

O desafio diz o que se pede (escrever, corrigir ou completar), o que a resposta não pode usar e dá pistas, uma de cada vez.

**Como usar**

1. Carrega em «Ver uma pista» quando precisares; a seguinte só aparece se a pedires.
2. Submete como num desafio normal.

**Fluxo (por dentro)**

1. Uma resposta que usa o proibido (por exemplo `.clone()`) é recusada antes de se compilar; os comentários não contam.

**Limites**

- Só na app desktop: a avaliação corre no contentor do curso.

<sub>Cobre: `lb-hint`</sub>

### Perguntar ao Tutor

**Onde:** Learning Track › qualquer passo › «Perguntar ao Tutor», no fundo do painel

O Tutor dá-te uma pista ou uma pergunta sobre o passo aberto, a partir do que já escreveste. Responde o modelo que estiver em uso no Co-Dev, de qualquer fornecedor. Só explica: não escreve no teu editor, e os pontos do passo não mudam.

**Como usar**

1. Carrega em «Perguntar ao Tutor».
2. Lê a resposta na conversa do Co-Dev; se quiseres saber mais, escreve a pergunta seguinte ali mesmo.

**Fluxo (por dentro)**

1. Vão no pedido o enunciado do passo, o teu código (num projecto, os ficheiros do passo) e, se a última avaliação falhou, o que ela disse. A solução e os testes ocultos nunca vão: a página não os tem.
2. O pedido segue pelo `codevAsk` com a intenção `explain`, sem ferramentas; a pergunta e a resposta ficam na conversa.

**Dicas**

- Depois de um «Submit» que não passou, pergunta logo: o Tutor lê o que falhou.

**Limites**

- Precisa de um fornecedor com chave, ou do Ollama; se o modelo não responder, o cartão diz porquê.
- Um passo muito grande vai cortado (12 000 caracteres de código, 4000 da avaliação).

<sub>Cobre: `learn:ask`</sub>

### Completar o exercício com o Co-Dev (sem pontos)

**Onde:** Learning Track › um desafio por passar › «✦ Completar com o Co-Dev» · o chat, com o exercício aberto: «completa o exercício», «delega ao Co-Dev escrever o código no editor», «implementa a função»

O Co-Dev escreve o que falta no editor do exercício, bloco a bloco, para aceitares ou rejeitares; depois carregas em «Submit» como sempre. Se os testes ocultos passarem com blocos do Co-Dev, avanças para o passo seguinte, mas o passo vale 0 pontos. «Tentar sozinho» volta ao código inicial e passar sem ajuda dá os pontos.

**Como usar**

1. Abre um desafio e carrega em «✦ Completar com o Co-Dev» (ou pede no chat: «completa o exercício», «escreve o código no editor», «implementa a função»; uma pergunta — porquê, explica, dica — vai para o tutor).
2. Os blocos aparecem no editor: «Aceitar» ou «Rejeitar» cada um.
3. Carrega em «Submit»: com os testes a passar, «Continue →» abre o passo seguinte.
4. Para ganhar os pontos, carrega em «Tentar sozinho» e resolve sem ajuda.

**Fluxo (por dentro)**

1. A página manda ao backend (`learn_complete`) o id do passo, o teu código e a saída da última avaliação que falhou; o backend lê o passo do curso INSTALADO e monta o pedido com as instruções, as pistas, o código inicial e os ficheiros só de leitura — nunca os testes ocultos nem a solução, que a página também não tem.
2. O pedido vai ao modelo barato do fornecedor do Co-Dev (Haiku no Claude, um Flash no Gemini), com a política de modelos e a redacção de segredos de qualquer chamada; uma resposta que usa o que o exercício proíbe é pedida outra vez, uma vez.
3. Cada ficheiro que muda é proposto pela mesma revisão de hunks do Co-Dev (`proposeInEditor`); num projecto só os ficheiros que podes editar.
4. Com algum bloco aceite, o passo fica «com a ajuda do Co-Dev» (`LTS.assisted`): os pontos do percurso não o contam. «Tentar sozinho» repõe o código inicial; se o passo já tinha passado, fica aberto (`LTS.redo`) sem os pontos até passares outra vez, e os passos seguintes continuam desbloqueados.

**Dicas**

- Lê o que o Co-Dev escreveu antes de aceitar: o cartão diz o que fez e porquê, e o modelo e o custo do pedido.

**Limites**

- Só na app desktop e com um modelo do Co-Dev ligado (nas Definições).
- No chat, só um pedido claro para completar (não uma pergunta) segue este caminho, e só com o exercício à vista.

<sub>Cobre: `lt-complete`, `lt-try`, `learn_complete`</sub>

---

## Novo projecto: um projecto completo a partir dos templates do Delonix

Cria um projecto novo já completo — código, testes, Dockerfile, compose, CI, ADRs, runbooks e dotfiles — a partir dos mesmos templates do `delonix init -t` (Rust, Go, Node.js, FastAPI, Django, NestJS, Next.js, Laravel, nginx, Apache httpd, HAProxy, Odoo e WordPress), e abre-o logo como o teu workspace.

<sub>Código: `crates/tutor-scaffold/src/lib.rs`, `src-tauri/src/commands/scaffold.rs`, `templates/projects/`, `scripts/sync-delonix-templates.sh`, `ui-app/src/features/newproject/` · revisto em 2026-12-25</sub>

| Acção | Onde |
|---|---|
| [Criar um projecto novo](#criar-um-projecto-novo) | Boas-vindas › Começar › Novo projecto… · menu File › New Project… · paleta › File: New Project… |
| [Criar um serviço pronto para deploy (golden path)](#criar-um-servico-pronto-para-deploy-golden-path) | Novo projecto › Prontos para deploy › um dos cartões «…, ready to deploy» |

### Criar um projecto novo

**Onde:** Boas-vindas › Começar › Novo projecto… · menu File › New Project… · paleta › File: New Project…

Abre um diálogo com um cartão por template, agrupados em Linguagens, Frameworks, Servidores web e Aplicações. Escolhes um, dás o nome, a pasta onde fica e a versão, e o projecto é criado e aberto como workspace.

**Como usar**

1. Abre o Novo projecto e escolhe o cartão (por exemplo, FastAPI).
2. Escreve o nome (letras minúsculas, dígitos e hífenes), confirma a pasta onde fica e a versão.
3. Num template com dependências, a caixa «Instalar as dependências» vem ligada, com o comando (`pnpm install`, `uv sync`, `cargo fetch`, `go mod download`, `composer install`). Desliga-a para criar sem ir à rede: fica só o lockfile.
4. Carrega em «Criar projecto» e confirma no diálogo, que mostra exactamente o que vai acontecer e o comando da instalação.
5. Enquanto cria, o diálogo mostra cada fase — escrever os ficheiros, gerar os segredos, instalar as dependências (com a saída), git init e o primeiro commit, abrir como workspace — com o seu estado.
6. O projecto abre-se como o teu workspace; as fases ficam à vista com o resumo do git e das dependências.

**Fluxo (por dentro)**

1. Os templates são os do Delonix (`bins/delonix/templates`), copiados por `scripts/sync-delonix-templates.sh` para `templates/projects/` (o commit de origem fica em `SOURCE`) e embutidos no binário pelo crate `tutor-scaffold`.
2. `project_new_plan` valida o nome (uma etiqueta DNS), a versão (as do `template.meta`) e a pasta (nova ou vazia), e diz o que vai acontecer; não escreve nada.
3. `project_new` substitui os tokens (`__NAME__`, `__MODULE__`, `__PORT__`, `__TLS_PORT__`, `__TEMPLATE_VERSION__`, `__DISTROLESS_REGISTRY__`) nos conteúdos e nos caminhos, escreve o `.env` (0600) com segredos aleatórios a partir do `.env.tmpl`, instala as dependências com o gestor do template (o comando é do backend, `tutor_scaffold::install_command`, que escreve também o lockfile — ou, com a instalação desligada, só gera o lockfile), faz `git init` em `main` e o commit `chore: scaffold`. Fica no registo de auditoria do projecto novo, antes e com o resultado.
4. Cada fase chega à UI enquanto acontece (`scaffold://progress`) e a saída da instalação linha a linha (`scaffold://output`, as últimas 400 linhas); a instalação corre no seu grupo de processos e pára aos 15 minutos.

**Dicas**

- O `.env` nunca entra no commit (o `.gitignore` do template exclui-o); os segredos são só deste projecto.

**Limites**

- Só na app desktop.
- O certificado local dos templates com HTTPS (pasta `tls/`) não é gerado: cria-o com `scripts/tls.sh` ou com o `delonix init`.
- Sem o gestor de pacotes (uv, pnpm, cargo, go, composer) instalado, a fase de instalação salta e o resumo diz que comando correr.
- A instalação não se cancela a meio: pára sozinha aos 15 minutos.

<sub>Cobre: `welcome:newProject`, `newproject:pick`, `newproject:create`, `newproject:parent`, `newproject:install`</sub>

### Criar um serviço pronto para deploy (golden path)

**Onde:** Novo projecto › Prontos para deploy › um dos cartões «…, ready to deploy»

Um serviço em Go, Rust, Node.js, FastAPI, NestJS, Next.js, Django ou Laravel, já com o caminho até à produção ligado: o pipeline que publica e assina a imagem, os manifestos do Kubernetes e a configuração do deploy guiado. O Django e o Laravel trazem também a base de dados SQLite num volume.

**Como usar**

1. Escolhe o cartão da tua linguagem e escreve, além do nome, o utilizador ou a organização do GitHub onde vai ficar o repositório.
2. Cria o repositório no GitHub com o mesmo nome e empurra a `main`: o fluxo `image` verifica, publica em `ghcr.io` e assina.
3. O resumo dessa execução dá o comando (`sh scripts/use-image.sh …`) que põe a imagem no manifesto; faz o commit, abre o pull request e pede a aprovação.
4. Depois do merge, faz o deploy guiado para Staging e para Production. O ficheiro `docs/golden-path.md` do projecto tem o caminho inteiro.

**Fluxo (por dentro)**

1. É o template do Delonix (`templates/projects/<nome>`) com os ficheiros de `templates/golden` por cima (os comuns em `_common` e os do template); os do Delonix não mudam.
2. O `.dxtutor/deploy.json` só aceita imagens assinadas pelo fluxo `image` da `main` desse repositório (cosign, sem chave para guardar).
3. A imagem vai sempre por digest: uma tag podia mudar depois de o deploy estar aprovado.

**Limites**

- O Django e o Laravel só arrancam em produção com a chave deles no Vault, lida pelo cluster para um segredo com o nome do projecto. O `docs/golden-path.md` diz como.
- No Django e no Laravel há um pod só e cada deploy pára o serviço por instantes: dois pods escreviam no mesmo ficheiro SQLite. Não há canary nem blue-green.
- Ninguém faz cópias de segurança do volume dos dados: isso é teu.
- A imagem é para nós amd64 (a do Go também para arm64). Para outra arquitectura muda-se o `PLATFORMS` do fluxo `image`.
- O IDE não cria o repositório no GitHub nem protege a `main`: isso é teu.
- O cluster tem de poder descarregar a imagem: torna o pacote público ou dá um pull secret ao namespace.
- Vault, orçamento de erro e janelas de mudança ficam por ligar, e a produção pede um motivo enquanto não estiverem.

<sub>Cobre: `newproject:owner`</sub>

---

## RUN: correr o projecto como ele diz que corre

Ctrl+R (ou Ctrl+F5) lê a pasta — devcontainer, docker-compose/compose, Delonix (Delonixfile e manifesto), Makefile, package.json, Cargo, Go, Django/FastAPI ou o `.dxtutor/run.json` da equipa — e corre o projecto da maneira que ele próprio define, num terminal de tarefa do painel. O dxtutor não inventa comandos: usa os do projecto.

<sub>Código: `crates/tutor-eval/src/runplan.rs`, `src-tauri/src/commands/search.rs`, `ui-app/src/features/runner/`, `ui-app/src/app/run-keys.ts` · revisto em 2026-12-01</sub>

| Acção | Onde |
|---|---|
| [Correr o projecto](#correr-o-projecto) | Ctrl+R ou Ctrl+F5 · F5, quando não há nada para depurar · barra do editor «Executar» · menu Run › ▶ RUN the whole stack · paleta › Run: Run Project |
| [Ver o registo da corrida («Run log»)](#ver-o-registo-da-corrida-run-log) | painel inferior › separador Run log (nasce no primeiro RUN) · paleta › View: Run log |
| [Registos de debug (modo dev/debug)](#registos-de-debug-modo-devdebug) | Run log › 🐞 Debug logs · paleta › Run: Toggle Debug Logs |
| [O RUN na barra de estado e no Services](#o-run-na-barra-de-estado-e-no-services) | barra de estado › ▶ Run · painel › Services › Run |
| [Parar o que está a correr](#parar-o-que-esta-a-correr) | Shift+F5 · paleta › Run: Stop |

### Correr o projecto

**Onde:** Ctrl+R ou Ctrl+F5 · F5, quando não há nada para depurar · barra do editor «Executar» · menu Run › ▶ RUN the whole stack · paleta › Run: Run Project

Corre o projecto pela configuração escolhida para esta pasta. Da primeira vez mostra as maneiras que encontrou (a recomendada primeiro) e lembra a que escolheres. Cada comando pede aprovação da primeira vez, e outra vez só se o comando ou o texto que o define mudar.

**Como usar**

1. Abre a pasta do projecto e carrega em Ctrl+R.
2. Escolhe como corre (por exemplo, «Docker Compose» ou «make dev»); fica lembrado para esta pasta.
3. Confirma no diálogo, que mostra o comando exacto, a pasta e o pedaço do ficheiro do projecto que o define.
4. O projecto corre num terminal de tarefa «RUN · …»: é interactivo, por isso Ctrl+C lá dentro também o pára.

**Fluxo (por dentro)**

1. `run_plan(root)` (no Rust, `tutor_eval::runplan::plan`) detecta as configurações pela ordem: `.dxtutor/run.json` › devcontainer › Compose (Delonix primeiro quando o projecto tem Delonixfile, manifesto ou `.delonixignore`; só motores instalados) › manifesto Delonix › Makefile (`dev`, `run`, `start`, `serve`, `up`, `watch`) › package.json (`dev`, `start:dev`, `start`, `serve`, `preview`) › nativo (`cargo run`, `go run`, Django, FastAPI, `python3 main.py`). Cada uma traz o comando, a pasta, como parar, a ferramenta em falta e uma impressão digital.
2. A escolha: a tua (lembrada por pasta) › a `default` do `.dxtutor/run.json` › a única › pergunta.
3. A aprovação usa o diálogo partilhado e cada arranque vai para o registo de auditoria (`run.start`); sem auditoria não corre.
4. Numa configuração do devcontainer, a sessão do devcontainer arranca primeiro (com as `forwardPorts` publicadas) e o comando corre lá dentro (`exec -it`).
5. Um Compose ou Delonix destacado (`up -d`, `stack apply`) fica de pé depois de o comando acabar, até o parares.

**Dicas**

- Para fixar a configuração para a equipa, escreve-a no `.dxtutor/run.json` (`default` e `configs`).
- «Run: Select Configuration…» (paleta, ou menu Run) troca a configuração desta pasta e corre-a.

**Limites**

- Só na app desktop com uma pasta aberta; no browser, o RUN continua a ser o do Studio.
- Sem a ferramenta (make, docker, delonix, node…) não corre: o aviso diz o que instalar.

<sub>Cobre: `tabs:dxRun`, `cmd:Project: RUN the whole stack`, `runner:run`, `runner:select`</sub>

### Ver o registo da corrida («Run log»)

**Onde:** painel inferior › separador Run log (nasce no primeiro RUN) · paleta › View: Run log

Mostra ao vivo a saída do que o RUN pôs a correr: a do terminal da tarefa e, num Compose destacado, os registos de cada serviço (`logs -f`), cada linha com o serviço e a cor do nível que ela própria diz. Filtra por nível, por serviço e por texto; um `ficheiro:linha` abre o ficheiro nessa linha.

**Como usar**

1. Carrega em Ctrl+R: o separador Run log abre-se com a saída a chegar.
2. Carrega em «Errors» (ou «Warnings») para ver só esses; as contagens dizem quantos há.
3. Num Compose, carrega no nome de um serviço para ver só os registos dele.
4. Clica num `src/main.rs:4:5` para abrir o ficheiro nessa linha.
5. «Terminal» mostra o terminal da tarefa, que é interactivo (Ctrl+C, responder a uma pergunta).

**Fluxo (por dentro)**

1. O terminal de tarefa entrega a saída, pedaço a pedaço, ao registo (`runTask` com `onData`); as sequências de controlo do terminal saem e uma barra de progresso que se reescreve fica só com o último estado.
2. Num Compose ou Delonix destacado, quando o `up` acaba bem, o RUN corre os `logs -f` de cada serviço que o plano dá (`run_plan`), sem terminal (`streamCmd`), e pára-os no Stop.
3. O nível lê-se da linha: JSON (`level`, os números do pino), logfmt (`level=`), `[INFO]`, `ERROR:` do Python, o pânico do Rust, um traceback, `error[E…]:` do compilador; uma linha de continuação (a pilha) herda o nível da anterior do mesmo serviço.
4. O registo guarda as últimas 10 000 linhas; o separador mostra as últimas 2 000 que passam nos filtros, acrescentando só as novas.

**Dicas**

- O número no separador é o de erros desta corrida.

**Limites**

- Uma linha sem nível conta como «Info».
- Os registos por serviço só existem num Compose; numa aplicação do Delonix o RUN ainda não sabe o nome dos pods.

<sub>Cobre: `runlog:level`, `runlog:levels-all`, `runlog:service`, `runlog:query`, `runlog:open`, `runlog:terminal`, `runlog:clear`, `runlog:rerun`</sub>

### Registos de debug (modo dev/debug)

**Onde:** Run log › 🐞 Debug logs · paleta › Run: Toggle Debug Logs

Liga ou desliga, para esta pasta, as variáveis que as ferramentas mais comuns lêem para falar mais: RUST_LOG=debug, RUST_BACKTRACE=1, NODE_ENV=development, LOG_LEVEL=debug, DEBUG=* e PYTHONUNBUFFERED=1. O que está a correr volta a arrancar com elas.

**Como usar**

1. No Run log, carrega em «🐞 Debug logs».
2. Carrega outra vez para voltar ao normal.

**Fluxo (por dentro)**

1. As variáveis juntam-se às do plano (ganham elas) e a linha do registo de auditoria mostra-as antes do comando.

**Limites**

- Num Compose, só chegam aos contentores se o ficheiro as passar (`RUST_LOG: ${RUST_LOG}` no `environment`).

<sub>Cobre: `runlog:dev`</sub>

### O RUN na barra de estado e no Services

**Onde:** barra de estado › ▶ Run · painel › Services › Run

A barra de estado diz o que o RUN está a fazer nesta pasta: «▶ Run» parado, «● nome» a correr, «✖ nome (código)» quando acabou mal. No painel Services, o cartão Run mostra a última corrida: o estado, o comando e a pasta, cada serviço com os erros e avisos que o Run log contou, e as portas do projecto em escuta ou não.

**Como usar**

1. Clica em «▶ Run» na barra de estado para correr o projecto (o mesmo que Ctrl+R).
2. A correr, ou depois de falhar, clica nele para abrir o Run log.
3. No Services, clica no nome de um serviço para ver só os registos dele, ou no número de erros para ver só os erros dele.
4. «Open» abre no browser uma porta que está em escuta; «■ Stop» e «▶ Run» param e correm.

**Fluxo (por dentro)**

1. O runner guarda a última corrida da pasta (mesmo depois de acabar) e resume-a com as contagens do Run log; o painel lê esse resumo no acto e junta-lhe as portas em escuta do `/proc/net/tcp`.
2. A barra e o cartão acompanham a saída no máximo 3 vezes por segundo; o cartão só se redesenha com o Services à vista.

**Dicas**

- Ctrl+C (código 130) não conta como falha.

**Limites**

- As contagens são das linhas que o Run log ainda guarda (as últimas 10 000).
- Uma porta só aparece se o plano a declarar (Compose, devcontainer, `run.json`).

<sub>Cobre: `runlog:status`, `sv-run-log`, `sv-run-stop`, `sv-run-start`</sub>

### Parar o que está a correr

**Onde:** Shift+F5 · paleta › Run: Stop

Pára a depuração, se houver uma; senão pára o que o RUN pôs a correr: Ctrl+C no terminal da tarefa (e, se não sair em 8 segundos, mata-o) e, num Compose ou Delonix, o comando de paragem do projecto (`docker compose down`, `delonix stack destroy`, `make down`).

**Como usar**

1. Carrega em Shift+F5.

**Fluxo (por dentro)**

1. O comando de paragem também corre num terminal de tarefa, com o rótulo «RUN · … · stop».

<sub>Cobre: `cmd:Debug: Stop`, `runner:stop`, `runlog:stop`</sub>

---

## A barra de título: minimizar, maximizar, fechar, arrastar e redimensionar

A app corre sem a moldura do sistema: a barra de título é da própria IDE, como no Antigravity e no VS Code. Os três botões finos à direita minimizam, maximizam (ou restauram) e fecham a janela; arrastar a barra move a janela; um clique duplo nela maximiza; e as arestas da janela continuam a agarrar-se para redimensionar.

<sub>Código: `ui-app/src/features/titlebar/`, `ui-app/src/platform/tauri/frame.ts`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json` · revisto em 2026-12-01</sub>

| Acção | Onde |
|---|---|
| [Minimizar, maximizar/restaurar e fechar a janela](#minimizar-maximizarrestaurar-e-fechar-a-janela) | barra de título › os três botões à direita |
| [Mover e redimensionar a janela](#mover-e-redimensionar-a-janela) | barra de título (arrastar) · arestas e cantos da janela |

### Minimizar, maximizar/restaurar e fechar a janela

**Onde:** barra de título › os três botões à direita

Os controlos da janela da própria IDE. O botão do meio troca de ícone conforme o estado: um quadrado para maximizar, dois quadrados sobrepostos para restaurar.

**Como usar**

1. Carrega no traço para minimizar.
2. Carrega no quadrado para maximizar; com a janela maximizada, o mesmo botão restaura-a.
3. Carrega no X para fechar a janela (o vermelho só aparece com o ponteiro em cima, para não se fechar por engano).

**Fluxo (por dentro)**

1. Cada botão chama o comando correspondente do plugin de janela do Tauri (minimizar, maximizar/restaurar, fechar), pelas permissões declaradas em `src-tauri/capabilities/default.json`.
2. O estado «maximizada» pergunta-se SEMPRE à janela — ao arrancar, depois de maximizar e quando a janela muda de tamanho (com uma pausa de 150 ms, para arrastar não fazer um pedido por fotograma). O ícone nunca adivinha o estado.
3. Se a janela recusar (por exemplo, uma permissão em falta), aparece um aviso com o erro — nunca um botão que não faz nada em silêncio.

**Dicas**

- No browser não há janela para controlar: os botões nem aparecem.

**Limites**

- Só na app desktop.

<sub>Cobre: `win:minimize`, `win:maximize`, `win:close`</sub>

### Mover e redimensionar a janela

**Onde:** barra de título (arrastar) · arestas e cantos da janela

Arrastar a barra de título move a janela; um clique duplo nela maximiza ou restaura. As quatro arestas e os quatro cantos agarram-se para redimensionar, como numa janela com moldura.

**Como usar**

1. Agarra um sítio vazio da barra de título e arrasta para mover a janela.
2. Clique duplo na barra para maximizar; outro clique duplo restaura.
3. Leva o ponteiro a uma aresta ou canto (o cursor muda) e arrasta para redimensionar.

**Fluxo (por dentro)**

1. Um `mousedown` na barra que não caia num botão nem num campo de texto chama o comando de arrastar do plugin: a partir daí é o gestor de janelas que manda, por isso não há arrasto a saltar.
2. Um `mousedown` numa das oito pegas (`.rz-grip`, 3 px nas arestas e 8 px nos cantos) chama o comando de redimensionar com a direcção dessa pega.
3. Com a janela maximizada as pegas desaparecem: não há o que redimensionar.

**Dicas**

- Os menus, a caixa de comandos e os interruptores de layout da barra nunca arrastam a janela — são botões, e o clique é deles.

**Limites**

- Só na app desktop. Mover e redimensionar são do gestor de janelas do sistema: num ambiente sem gestor de janelas (um servidor X de teste, por exemplo) o pedido chega mas nada se move.

<sub>Cobre: `titlebar:drag`, `titlebar:resize`</sub>

---

## Personalizar o layout: o que a moldura mostra e onde fica cada parte

A barra de título tem a pesquisa, os interruptores das três zonas (barra lateral, painel inferior, Co-Dev) e o «Personalizar o layout…», que abre um diálogo com tudo o resto: esconder a barra de menus, a barra de actividade ou a barra de estado, pôr a barra lateral à direita, alinhar o painel inferior, abrir a caixa de comandos ao centro, centrar o editor, e os modos Zen e ecrã inteiro. O que escolhes fica guardado nesta máquina.

<sub>Código: `ui-app/src/features/layout/`, `ui-app/src/features/shell.css`, `ui-app/src/features/shell.ts`, `ui-app/src/features/manage-menu.ts`, `ui-app/src/app/styles.ts` · revisto em 2026-12-29</sub>

| Acção | Onde |
|---|---|
| [Personalizar o layout](#personalizar-o-layout) | barra de título › «Personalizar o layout…» · paleta › Ver: Personalizar o layout… · menu View › Personalizar o layout… |
| [A barra de actividade, a engrenagem e a barra de estado](#a-barra-de-actividade-a-engrenagem-e-a-barra-de-estado) | barra de actividade (à esquerda) · barra de actividade › engrenagem · barra de estado (ao fundo) |
| [Alinhar o painel inferior](#alinhar-o-painel-inferior) | «Personalizar o layout…» › Posição › Alinhamento do painel · paleta › Ver: Alinhar o painel ao centro / Justificar o painel / Alinhar o painel à esquerda / à direita |
| [Pesquisar a partir da barra de título](#pesquisar-a-partir-da-barra-de-titulo) | barra de título › ícone da lupa |

### Personalizar o layout

**Onde:** barra de título › «Personalizar o layout…» · paleta › Ver: Personalizar o layout… · menu View › Personalizar o layout…

Abre o diálogo com três secções: o que está visível, onde fica cada parte e os modos de ecrã. Cada linha diz o atalho que já existe, quando tem.

**Como usar**

1. Carrega no ícone da moldura, na barra de título (ou «Ver: Personalizar o layout…» na paleta).
2. Liga e desliga o que queres ver: barra de menus, barra de actividade, barra lateral primária, barra lateral secundária (o Co-Dev), painel inferior e barra de estado.
3. Escolhe o lado da barra lateral (esquerda ou direita), o alinhamento do painel inferior e onde abre a caixa de comandos (topo ou centro).
4. Em «Modos», liga o ecrã inteiro, o modo Zen ou o layout centrado.
5. «Repor o layout por omissão» devolve tudo ao início (fica desligado quando já está tudo como nasceu).

**Fluxo (por dentro)**

1. O que é nosso (visibilidades da moldura, lado da barra lateral, caixa de comandos, centrado, Zen) é um estado puro que se transforma em classes na página (`lay-*`); o CSS da feature faz o resto. Fica guardado em `dx-layout`, no armazenamento local, e volta ao arrancar — menos o Zen, que nunca volta guardado (uma app que abrisse em Zen esconderia tudo sem explicação).
2. A barra lateral primária, a secundária e o painel inferior NÃO têm estado aqui: continuam a ser as larguras que a moldura guarda, com os seus interruptores e atalhos (Ctrl+B, Ctrl+Alt+B, Ctrl+J). O diálogo lê-as no momento em que abre, para nunca mostrar um estado diferente do que se vê.
3. Com a barra lateral à direita, ela e a secundária trocam de lado (como no VS Code) e o arrasto dos separadores inverte-se: os redimensionadores perguntam o lado no momento em que se agarra.
4. O ecrã inteiro é da janela da app (ou do ecrã do browser, quando a página o pode pedir). O modo Zen esconde as barras pelo CSS e pede ecrã inteiro; ao sair, volta exactamente o que estava.

**Dicas**

- O modo Zen não perde nada: as larguras ficam onde estavam e voltam quando sais.
- Ctrl+K Z entra e sai do Zen; F11 é o ecrã inteiro (a depurar, F11 continua a ser o «step into» da sessão).

**Limites**

- Não há barra de actividade secundária no dxtutor: a barra lateral secundária é o painel do Co-Dev.
- O ecrã inteiro aparece desligado, com o motivo, quando a plataforma não o oferece.

<sub>Cobre: `layout:open`, `layout:close`, `layout:toggle`, `layout:choose`, `layout:reset`, `cmd:View: Customize Layout…`, `cmd:View: Toggle Menu Bar`, `cmd:View: Toggle Activity Bar`, `cmd:View: Toggle Status Bar`, `cmd:View: Move Primary Side Bar to the Other Side`, `cmd:View: Toggle Centered Layout`, `cmd:View: Toggle Zen Mode`, `cmd:View: Toggle Full Screen`</sub>

### A barra de actividade, a engrenagem e a barra de estado

**Onde:** barra de actividade (à esquerda) · barra de actividade › engrenagem · barra de estado (ao fundo)

A barra de actividade abre as vistas, pela ordem do VS Code e depois as do dxtutor; a conta e a engrenagem ficam ao fundo. A engrenagem abre um menu com a paleta, as Definições, as extensões, os atalhos, os temas, o layout e as actualizações. A barra de estado diz, à esquerda, a ligação remota, o ramo, a distância ao upstream e os problemas; à direita, o que é do ficheiro (autor da linha, posição, indentação, codificação, linguagem) e do Co-Dev.

**Como usar**

1. Carrega num ícone para abrir a vista; outra vez para recolher a barra lateral.
2. Numa janela baixa, as vistas que não cabem estão no «…».
3. Carrega na engrenagem para o menu; Ctrl+, abre logo as Definições.
4. Carrega no «2↓ 1↑» para abrir o Source Control, onde estão o fetch, o pull e o push.

**Fluxo (por dentro)**

1. A moldura mede a barra a cada mudança de altura e esconde as vistas de baixo para cima até caber; a aberta nunca se esconde.
2. O «↓ ↑» vem das mesmas refs do Commit Graph e volta a ler-se quando o ramo ou o commit dele muda.

**Dicas**

- Um item da barra de estado sem nada para dizer não ocupa espaço.

**Limites**

- O «↓ ↑» conta face ao que o último fetch trouxe, e só aparece na app desktop, num ramo com upstream.
- A codificação é sempre UTF-8: o IDE não abre texto noutra. As actualizações só aparecem na app desktop.

<sub>Cobre: `chrome:goPane`</sub>

### Alinhar o painel inferior

**Onde:** «Personalizar o layout…» › Posição › Alinhamento do painel · paleta › Ver: Alinhar o painel ao centro / Justificar o painel / Alinhar o painel à esquerda / à direita

Decide até onde o painel inferior (terminal, problemas, saída) se estende, como no VS Code: só por baixo do editor (centro, o normal), de ponta a ponta (justificado), ou até à borda esquerda ou direita, por baixo da barra lateral que lá estiver.

**Como usar**

1. Abre «Personalizar o layout…» e escolhe o alinhamento em «Posição».
2. Ou, na paleta, procura «painel» e escolhe um dos quatro.

**Fluxo (por dentro)**

1. O alinhamento é estado da feature (`panel` no `dx-layout`) e vira a classe `lay-panel-justify`/`-left`/`-right` (o centro não tem classe).
2. Nenhum nó muda de sítio: com uma dessas classes, a zona do editor deixa de ter caixa própria (`display:contents`) e os seus filhos — separadores, migalhas, editor e painel — entram na grelha da moldura; o painel atravessa as colunas do alinhamento e a barra lateral que ele cobre acaba por cima dele.
3. Com a barra lateral à direita as colunas trocam, e «esquerda» passa a cobrir o Co-Dev.

**Dicas**

- O justificado dá o terminal mais largo possível, útil para saídas longas.
- Arrasta o topo do painel para mudar a altura; um duplo clique ali, ou o botão à direita do painel, maximiza-o.

**Limites**

- Não há painel vertical (à esquerda ou à direita do editor).

<sub>Cobre: `cmd:View: Set Panel Alignment to Center`, `cmd:View: Set Panel Alignment to Justify`, `cmd:View: Set Panel Alignment to Left`, `cmd:View: Set Panel Alignment to Right`</sub>

### Pesquisar a partir da barra de título

**Onde:** barra de título › ícone da lupa

Abre o painel de pesquisa do workspace, o mesmo do Ctrl+Shift+F.

**Como usar**

1. Carrega na lupa, à esquerda dos interruptores de zonas.

**Fluxo (por dentro)**

1. Abre o pane Search da barra lateral (`goPane('search')`), sem nada de novo por baixo.

<sub>Cobre: `layout:search`</sub>

---

## Terminal e painel inferior

O painel inferior tem o terminal, os problemas, a saída e os serviços do projecto. O terminal corre a tua shell verdadeira, na pasta aberta, com o teu histórico e as tuas configurações.

<sub>Código: `ui-app/src/features/panel/`, `ui-app/src/features/panel-size.ts`, `src-tauri/src/pty.rs`, `src-tauri/src/system_terminal.rs` · revisto em 2026-12-31</sub>

| Acção | Onde |
|---|---|
| [Usar o terminal](#usar-o-terminal) | Ctrl+` (Control também no Mac) · Ctrl+Shift+` (outro terminal) · Ctrl+Shift+5 (dividir) · barra do painel › Terminal |
| [Abrir no terminal do sistema](#abrir-no-terminal-do-sistema) | barra do terminal › Abrir no terminal do sistema · paleta › Terminal: Abrir no terminal do sistema |
| [Mudar o tamanho do painel](#mudar-o-tamanho-do-painel) | borda de cima do painel · barra do painel › Maximizar o painel |

### Usar o terminal

**Onde:** Ctrl+` (Control também no Mac) · Ctrl+Shift+` (outro terminal) · Ctrl+Shift+5 (dividir) · barra do painel › Terminal

Abre a tua shell na pasta do projecto. Os programas que usam o rato, como o vim, o htop ou o lazygit, recebem os cliques e a roda.

**Como usar**

1. Carrega em Ctrl+` para abrir ou fechar o terminal.
2. Usa o «+» para outro terminal e a seta ao lado para escolher a shell.
3. Selecciona com o rato e copia: Cmd+C no Mac, Ctrl+Shift+C no Linux e no Windows.
4. Cola com Cmd+V no Mac, ou com Ctrl+Shift+V no Linux e no Windows.

**Fluxo (por dentro)**

1. O backend abre um terminal do sistema (PTY) e arranca a shell. No macOS é uma shell de login, como no Terminal da Apple, para o PATH ser o mesmo.
2. A saída chega em lotes de 5 ms. Se a página ficar para trás, o programa espera um pouco, como em qualquer terminal, e a app não enche a memória.
3. O que escreves entra numa fila com ordem. Colar um texto grande num programa que não está a ler já não prende a janela.

**Dicas**

- No Mac, as teclas com Control são da shell: Ctrl+R procura no histórico e Ctrl+C pára o programa. Cmd+K limpa o terminal.
- Num programa que usa o rato, segura Shift (Option no Mac) para seleccionar texto.
- No Mac, a tecla Option escreve caracteres. Para a usar como Meta, liga «Tecla Option como Meta» no menu da seta.

**Limites**

- No browser o terminal é uma imitação: só conhece os ficheiros e o git desta pasta.
- Desenha-se dentro da janela da app, não é a aplicação de terminal do sistema. Para essa, vê «Abrir no terminal do sistema».

<sub>Cobre: `xt-new`, `xt-profiles`, `xt-split`, `xt-kill`, `xt-clear`</sub>

### Abrir no terminal do sistema

**Onde:** barra do terminal › Abrir no terminal do sistema · paleta › Terminal: Abrir no terminal do sistema

Abre a pasta onde estás na aplicação de terminal do teu sistema.

**Como usar**

1. Abre uma pasta.
2. Carrega no botão da barra do terminal.

**Fluxo (por dentro)**

1. O backend confirma que a pasta é a do projecto ou está dentro dela.
2. Arranca o Terminal no macOS, o Windows Terminal ou o PowerShell no Windows, e o terminal escolhido pela distribuição no Linux. A pasta vai como argumento, sem passar por uma shell.

**Limites**

- Não se escolhe outra aplicação: no macOS abre sempre o Terminal da Apple.

<sub>Cobre: `xt-system`</sub>

### Mudar o tamanho do painel

**Onde:** borda de cima do painel · barra do painel › Maximizar o painel

Aumenta, diminui, maximiza ou fecha o painel. A altura fica guardada.

**Como usar**

1. Arrasta a borda de cima para mudar a altura.
2. Faz duplo clique na borda para maximizar, e outra vez para repor.
3. Com o teclado, põe o foco na borda e usa as setas, Home, End e Enter.

**Fluxo (por dentro)**

1. Enquanto arrastas só muda a altura. O programa do terminal recebe o tamanho novo quando paras.

**Dicas**

- Larga a borda no fundo da janela para fechar o painel.
- Abrir um ficheiro repõe o tamanho de um painel maximizado.

<sub>Cobre: `panel:size`</sub>

---

## Botão direito numa pasta do explorador: o fluxo do projecto à mão

Uma pasta que é um projecto do workspace traz no botão direito o fluxo de desenvolvimento dele — o backlog feito pelo Co-Dev a partir do código, o quadro do Project, uma conversa do Co-Dev nesse projecto, os testes e o linter, o RUN e um terminal na pasta. Qualquer pasta tem Novo ficheiro, Nova pasta, Abrir no terminal e Copiar o caminho.

<sub>Código: `ui-app/src/features/explorer-menu/`, `ui-app/src/app/workspace-projects.ts` · revisto em 2026-12-02</sub>

| Acção | Onde |
|---|---|
| [Criar o backlog de um projecto com o Co-Dev](#criar-o-backlog-de-um-projecto-com-o-co-dev) | explorador › botão direito na pasta de um projecto › Criar o backlog com o Co-Dev… |
| [O resto do fluxo de um projecto pelo botão direito](#o-resto-do-fluxo-de-um-projecto-pelo-botao-direito) | explorador › botão direito na pasta de um projecto |

### Criar o backlog de um projecto com o Co-Dev

**Onde:** explorador › botão direito na pasta de um projecto › Criar o backlog com o Co-Dev…

Delega ao Co-Dev a leitura do projecto inteiro (código, testes, README, documentação e configuração): ele identifica as funcionalidades que já existem e o que falta ou está partido (funcionalidades e correcções) e propõe o backlog completo, que aparece no chat para criares o Project.

**Como usar**

1. No explorador, clica com o botão direito na pasta do projecto (a raiz do workspace ou um projecto lá dentro, como `apps/web`).
2. Escolhe «Criar o backlog com o Co-Dev…». O projecto passa a ser o projecto actual e a conversa abre-se com o pedido.
3. Quando o Co-Dev acabar, o cartão do rascunho no chat oferece «Create the Project» (e «Create and approve Ready»).

**Fluxo (por dentro)**

1. O menu selecciona o projecto (`workspaceProjects.select`) e manda `/backlog …` ao chat (`handlePrompt`), como se fosse escrito: abre uma sessão de backlog (conjunto 11) no projecto actual (H2).
2. O pedido é `domain/menu.ts::backlogRequest`; as regras do rascunho (critérios, âmbito com ficheiros reais, dependências) são as do `/backlog` (`tutor_board::project::backlog::validate`).

**Limites**

- Só na app desktop, com uma pasta aberta e um provedor com agente.
- Só as pastas que são projectos do workspace (as de `workspace_projects`) têm as entradas do projecto.

<sub>Cobre: `explorer-menu:run`</sub>

### O resto do fluxo de um projecto pelo botão direito

**Onde:** explorador › botão direito na pasta de um projecto

Abre o quadro do Project desse projecto, começa uma conversa nova do Co-Dev nele, corre os testes ou o linter declarados (num terminal de tarefa, na pasta do projecto), corre o RUN (na raiz do workspace) ou abre um terminal na pasta. Com vários projectos, «Trabalhar neste projecto» torna-o o projecto actual.

**Como usar**

1. Botão direito na pasta do projecto; escolhe a entrada (as setas e o Enter também servem; Esc fecha).
2. Os testes e o linter mostram o comando à direita: são os do projecto (`package.json`, `Cargo.toml`… ou o `.dxtutor/workspace.json`).

**Fluxo (por dentro)**

1. Cada entrada do projecto selecciona-o primeiro: o quadro do Project, a conversa nova e a sessão de backlog trabalham no projecto actual.
2. Os testes e o linter correm pelo `DXR.term.runTask` com o `cwd` do projecto; «Abrir no terminal» pelo `DXR.term.open(cwd)` do painel.

**Dicas**

- Numa pasta que não é um projecto ficam Novo ficheiro, Nova pasta (já com a pasta no caminho), Abrir no terminal e Copiar o caminho (absoluto ou relativo).

**Limites**

- Com o PairCode a anfitrião, o botão direito continua a marcar ficheiros e pastas como privados.
- Num ficheiro, o botão direito não tem menu próprio.

<sub>Cobre: `explorer-menu:run`</sub>

---

## Agentes externos: outras CLIs de código ao lado do Co-Dev

Corre o Claude Code, o Codex CLI, o Gemini CLI, o Aider ou o OpenCode num terminal do dxtutor: na pasta aberta ou numa worktree git só desse agente, num ramo novo. A faixa «Agentes», por cima da conversa do Co-Dev, mostra cada um com o estado e há quanto tempo corre. O agente é o programa do fabricante, com a tua conta: corre fora da política, da sandbox e da redacção do dxtutor, e o diálogo de aprovação di-lo.

<sub>Código: `src-tauri/src/agents.rs`, `src-tauri/src/agents_setup.rs`, `src-tauri/src/commands/agents.rs`, `src-tauri/src/pty.rs`, `src-tauri/src/acp_host.rs`, `crates/tutor-agent/src/acp.rs`, `ui-app/src/features/agents/` · revisto em 2026-12-22</sub>

| Acção | Onde |
|---|---|
| [Lançar um agente](#lancar-um-agente) | faixa «Agentes» › + Agente · paleta › Agents: Lançar um Agente… |
| [Parar um agente e limpar a worktree](#parar-um-agente-e-limpar-a-worktree) | faixa «Agentes» › ■ (parar), ✕ (tirar da lista), Limpar |
| [Conversar com um agente no chat do Co-Dev (ACP)](#conversar-com-um-agente-no-chat-do-co-dev-acp) | faixa «Agentes» › + Agente › o agente › No chat do Co-Dev · paleta › Agents: Lançar um Agente… › o agente › No chat do Co-Dev |
| [Entrar na tua conta de um agente ACP](#entrar-na-tua-conta-de-um-agente-acp) | conversa do Co-Dev, quando o agente pede a entrada · Definições › Agentes › Entrar… |
| [Configurar os agentes (instalar, entrar, testar, modelo)](#configurar-os-agentes-instalar-entrar-testar-modelo) | Definições › Agentes |

### Lançar um agente

**Onde:** faixa «Agentes» › + Agente · paleta › Agents: Lançar um Agente…

Escolhes o agente (os instalados dizem onde estão; os outros, como os instalar) e onde trabalha: na pasta aberta, como no teu terminal, ou numa worktree nova, num ramo `agent/<agente>-<n>` só dele, à parte dos teus ficheiros e das worktrees dos Co-Devs. O agente abre num separador do editor, com o terminal dele.

**Como usar**

1. Abre a pasta do projecto e, na paleta, escolhe «Agents: Lançar um Agente…».
2. Escolhe o agente (por exemplo, «Claude Code»).
3. Escolhe «Numa worktree nova» para ele trabalhar num ramo seu, ou «Na pasta aberta».
4. Numa worktree, escolhe onde começa o ramo novo: o ramo actual, outro ramo local (para empilhar o trabalho por cima dele), um ramo remoto ou uma tag.
5. Confirma no diálogo: mostra os comandos git da worktree, o que ela recebe do teu setup (ligações e cópias), a pasta e o programa que vai correr.
6. Fala com o agente no separador que abre, como no terminal.

**Fluxo (por dentro)**

1. `agents_detect` procura as CLIs do catálogo (`agents::CATALOG`, no Rust) no PATH da shell de login; a UI nunca envia uma linha de comando, só o id do agente.
2. Com worktree: `agents_worktree_plan` escolhe o primeiro `<agente>-<n>` cuja worktree e cujo ramo `agent/<agente>-<n>` não existem (um ramo antigo nunca é reaproveitado) e dá os comandos exactos; `agents_worktree_create` só corre os aprovados. A worktree fica em `app_local_data_dir/agent-worktrees/<repo>/<nome>`, fora da pasta do projecto.
3. O ponto de partida vem do `git_refs`; o plano resolve-o para o commit exacto (`from`), e o mesmo `from` vai no `agents_worktree_create` — se entretanto o ramo andou, o plano já não é o aprovado e nada corre.
4. O setup do repositório (Worktrees: Configurar o setup…) entra no plano: cada ligação e cópia é uma linha do comando aprovado, e o que fica de fora aparece com o motivo.
5. A aprovação usa o diálogo partilhado; cada arranque vai ao registo de auditoria (`agents.start`, origem `ide`, feature `agents`) antes e com o resultado. Sem auditoria não corre.
6. `agents_spawn` lança o programa num PTY com o ambiente da shell de login; a saída é mascarada à medida que chega (como num terminal interactivo) e o código de saída chega pelo `pty://exit`.

**Dicas**

- Vários agentes podem correr ao mesmo tempo, cada um na sua worktree, sem pisar os ficheiros uns dos outros.
- Fechar o separador não pára o agente: volta a abri-lo pela faixa ou por «Agents: Mostrar os Agentes a Correr».

**Limites**

- Só na app desktop com uma pasta aberta. A worktree precisa de um repositório git com pelo menos um commit.
- O agente usa as credenciais e as regras dele próprio: o dxtutor não decide o que ele pode fazer, não lhe redige os pedidos nem o mete na sandbox.
- O estado «calado» é inferido do silêncio no terminal: pode estar à tua espera ou a pensar — as CLIs não dizem qual.

<sub>Cobre: `agents:start`, `agents:open`</sub>

### Parar um agente e limpar a worktree

**Onde:** faixa «Agentes» › ■ (parar), ✕ (tirar da lista), Limpar

■ termina o agente. Um agente que acabou fica na faixa com o código de saída até o tirares (✕). A worktree de um agente que já não corre aparece tracejada com «Limpar»: remove-a se não tiver alterações por commitar (o ramo fica, para o reveres ou fundires).

**Como usar**

1. Carrega em ■ no cartão do agente para o parar.
2. Revê o que ele fez no ramo dele (Source Control, ou `git log agent/<nome>`).
3. Carrega em «Limpar» na worktree e confirma o comando `git worktree remove`.

**Fluxo (por dentro)**

1. Parar mata o processo do PTY (`pty_kill`).
2. `agents_worktree_remove` sem comando devolve o plano (o comando exacto e os ficheiros por commitar); com o comando aprovado corre-o, nunca com `--force`. Auditado como `agents.worktree.remove` antes e com o resultado.

**Dicas**

- Com alterações por commitar, a worktree fica e o aviso diz quais ficheiros.

**Limites**

- O dxtutor não funde nem publica o ramo do agente: isso é teu.

<sub>Cobre: `agents:stop`, `agents:dismiss`, `agents:clean`</sub>

### Conversar com um agente no chat do Co-Dev (ACP)

**Onde:** faixa «Agentes» › + Agente › o agente › No chat do Co-Dev · paleta › Agents: Lançar um Agente… › o agente › No chat do Co-Dev

Os agentes que falam o Agent Client Protocol (o Gemini CLI, o OpenCode, e o Claude Code e o Codex pelos adaptadores `claude-agent-acp` e `codex-acp`) usam a conversa do Co-Dev: não se abre outro chat nem outro separador. O painel do Co-Dev passa a correr no agente que escolheste, e cada ficheiro que ele escreve chega ao editor em blocos — só o que aceitas vai para o disco.

**Como usar**

1. Abre a pasta do projecto e carrega em «+ Agente».
2. Escolhe o agente e depois «No chat do Co-Dev». O chip do modelo passa a dizer «<agente> · a tua conta» e o cursor fica na caixa de escrita.
3. Escreve o pedido e envia-o. Na primeira mensagem, confirma no diálogo o programa exacto que vai correr.
4. Quando o agente escrever um ficheiro, o editor abre-o com os blocos: aceita ou recusa cada um.
5. Se o agente pedir uma permissão, responde com «Permitir» ou «Recusar» na conversa.

**Fluxo (por dentro)**

1. A escolha chama `services.codev.useAccount`: liga o interruptor «Permitir os agentes da minha conta» (`dx2.codevAcp`), põe o agente como motor (`dx2.codevEngine`) e começa uma conversa nova se a que está aberta corre noutro motor. Nada corre ainda.
2. `agents_detect` diz, por agente, o ponto de entrada ACP (`agents::AcpSpec`, no Rust) e onde está no PATH da shell de login; o diálogo mostra essa linha e o `agents_acp_start` só corre se for a aprovada.
3. O arranque vai ao registo de auditoria (`agents.acp.start`) antes e com o resultado; sem auditoria não corre.
4. O cliente (`tutor_agent::acp`) fala JSON-RPC pelo stdin/stdout do agente e anuncia `fs.readTextFile`/`fs.writeTextFile` sem terminal: o agente pede ao dxtutor para ler e escrever. Leituras e escritas fora da pasta da conversa são recusadas.
5. Cada `fs/write_text_file` é comparado com o disco em hunks (o mesmo `HunkTracker` do Co-Dev), anunciado no evento `acp://event`, desenhado pela mesma revisão do editor e decidido bloco a bloco (`agents_acp_review`); só os aceites são escritos. O agente recebe um erro quando nem tudo foi aceite, para ler o ficheiro outra vez.
6. O porquê de cada escrita é o que o agente disse antes dela; aparece na revisão.
7. Um agente que escreve os ficheiros ele próprio (o adaptador do Claude Code faz isso) é posto no modo que pergunta antes de cada edição; o pedido de permissão traz o diff, que vira a mesma revisão em blocos. Tudo aceite autoriza a edição; um bloco recusado recusa-a inteira. Quando ela acaba, o dxtutor confere que o ficheiro ficou como aceitaste.
8. Os outros pedidos de permissão (`session/request_permission`) vão à pessoa (`agents_acp_permission`); o dxtutor nunca responde «sempre» por ela.

**Dicas**

- Parar a conversa recusa o que ainda esperava por ti (blocos e permissões).
- Se o adaptador do agente ainda não estiver instalado, a linha «No chat do Co-Dev» di-lo, e ao enviares o primeiro pedido o dxtutor propõe instalá-lo.
- Para voltar ao teu modelo, escolhe-o no chip do modelo.

**Limites**

- O que o agente corre na shell dele (testes, scripts, `sed`) NÃO passa pelo editor: pode mudar ficheiros. O primeiro aviso da conversa di-lo.
- Se as definições do próprio agente o deixarem editar sem perguntar, a edição vai directa ao disco: a conversa só o diz depois, com o ficheiro.
- Enquanto o Co-Dev trabalha não se troca de agente: pára-o ou espera pelo fim.
- Só na app desktop. O Aider não fala ACP: corre só em terminal.

<sub>Cobre: `agents:start`</sub>

### Entrar na tua conta de um agente ACP

**Onde:** conversa do Co-Dev, quando o agente pede a entrada · Definições › Agentes › Entrar…

Quando o agente diz que precisas de entrar na tua conta, ao abrir ou a meio da conversa, o Co-Dev mostra as palavras dele e abre o próprio programa do fabricante num terminal do dxtutor. Entras lá, no fluxo dele, e envias a mensagem outra vez. O dxtutor nunca entra por ti nem lê os tokens da tua conta.

**Como usar**

1. Envia o pedido. Se o agente pedir a entrada, confirma no diálogo o comando do programa dele.
2. No terminal que abre, entra na tua conta (no Claude Code, escreve /login; no Gemini CLI, escolhe «Login with Google»; no Codex, segue a ligação do codex login).
3. Volta à conversa e envia a mensagem outra vez.

**Fluxo (por dentro)**

1. O cliente ACP (`tutor_agent::acp`) lê os `authMethods` do `initialize`. Um erro `auth_required` (código −32000), ou um erro com as palavras de um programa que pede a entrada («Authentication required», «Please run /login», «Invalid API key», «401 Unauthorized»), volta como `ACP_AUTH_REQUIRED:`. O `acp_host` junta-lhe o agente, as palavras dele e as formas de entrar.
2. Ao começar, a lista «quem faz este papel» deixa-te entrar, usar outro agente ou o modelo com chave (`application/role-choice.ts`). A meio da conversa, o `acp-engine` mostra o pedido e abre a entrada; a conversa fica.
3. O dxtutor nunca chama o `authenticate` do agente: a entrada é sempre no programa do fabricante.
4. A entrada corre a linha do catálogo (`agents::login_command`: `claude`, `gemini`, `codex login`, `opencode auth login`) num terminal, pelo `agents_spawn` com `login`. O backend só a corre se for a linha aprovada. Vai à auditoria (`agents.login`) antes e com o resultado; sem auditoria não corre.

**Dicas**

- O que o agente fizer depois conta no teu próprio plano, não no do dxtutor.

**Limites**

- O dxtutor não sabe se a entrada correu bem: quem o diz é o agente, na mensagem seguinte.
- O Aider não fala ACP, por isso não tem esta entrada.

<sub>Cobre: `codev:acp-auth-again`</sub>

### Configurar os agentes (instalar, entrar, testar, modelo)

**Onde:** Definições › Agentes

Mostra cada agente que o dxtutor sabe usar pelo Agent Client Protocol (Claude Code, Codex, Antigravity, Gemini CLI, OpenCode, Copilot, Qwen Code, Mistral Vibe e goose) e em que estado está: não instalado, sem o adaptador, instalado, precisa de entrar, pronto ou não respondeu. Daqui instalas, entras na conta, testas a ligação e escolhes o modelo.

**Como usar**

1. Abre a pasta do projecto e depois as Definições, na categoria Agentes.
2. Num agente por instalar, lê o comando do fabricante e carrega em «Instalar o …». Confirma no diálogo; a instalação corre num terminal à vista.
3. Se o estado for «precisa de entrar», carrega em «Entrar…» e entra no programa do fabricante, no terminal.
4. Carrega em «Testar a ligação». Se correr bem, o estado passa a «pronto» e aparecem os modelos que o agente oferece.
5. Escolhe o modelo. Vale para as sessões novas.
6. Para um agente que não está na lista, escreve em «Outro agente» um nome e o programa com os argumentos, carrega em «Acrescentar…» e confirma a linha no diálogo.

**Fluxo (por dentro)**

1. `agents_detect` dá o catálogo com o comando de instalação, a página oficial e o que falta para o correr; `agents_check` pergunta a versão e, quando o fabricante tem um comando para isso, se entraste. Só o código de saída é lido.
2. `agents_acp_test` corre a linha à vista, faz o `initialize`, o `auth/status` se o agente o tiver, e abre uma sessão vazia numa pasta temporária. Nenhum pedido vai ao modelo. Auditado como `agents.acp.test`.
3. `agents_install` só corre a linha aprovada, e só se for a do catálogo, na tua pasta pessoal. Auditado como `agents.install`, antes e com o resultado.
4. `agents_options_save` guarda as escolhas num ficheiro teu, fora do projecto. Cada sessão nova põe-nas; a que o agente já não aceitar é dita na conversa e ele corre com a dele.
5. `agents_own_save` diz primeiro a linha exacta, com o caminho do programa, e só guarda o agente se for essa a que aprovaste. Fica no mesmo ficheiro teu; `agents_own_remove` esquece-o. Auditados como `agents.own.add` e `agents.own.remove`.

**Dicas**

- Com uma conta Google pessoal (gratuita, AI Pro ou AI Ultra), usa o Antigravity CLI. O Gemini CLI serve para licenças do Gemini Code Assist Standard ou Enterprise e para chaves de API pagas.
- O Claude Code e o Codex precisam de duas instalações: o programa e o adaptador do protocolo.

**Limites**

- Sem uma pasta aberta só se vê o estado: instalar, entrar e testar ficam no registo de auditoria do projecto.
- «Instalado» quer dizer que o programa não diz se entraste na conta. O teste pode abrir a sessão e o agente só pedir a entrada no primeiro pedido.
- Num agente teu, nenhum argumento pode ter espaços nem parecer uma chave, e o dxtutor não o instala nem lhe pergunta a versão.
- O modo do agente não se escolhe: ele pergunta sempre antes de editar, para as alterações chegarem ao editor em blocos.

<sub>Cobre: `agents:cfg-refresh`, `agents:cfg-test`, `agents:cfg-login`, `agents:cfg-install`, `agents:cfg-option`, `agents:cfg-own-add`, `agents:cfg-own-remove`</sub>

---

## Sessões: projectos, worktrees, conversas do Co-Dev e agentes num só sítio

A vista «Sessões» da barra de actividade mostra tudo o que trabalha na pasta aberta: cada projecto do workspace, os checkouts onde se trabalha — a pasta principal, no ramo em uso, e as worktrees dos Co-Devs e dos agentes externos — e, em cada checkout, as conversas do Co-Dev e os agentes, com o estado, o modelo e há quanto tempo. O que precisa de ti conta na barra de actividade; o que acabou e ainda não viste aparece a negrito.

<sub>Código: `ui-app/src/features/sessions/`, `ui-app/src/features/codev.ts`, `ui-app/src/features/agents/index.ts` · revisto em 2026-12-04</sub>

| Acção | Onde |
|---|---|
| [Ver e abrir o que corre](#ver-e-abrir-o-que-corre) | barra de actividade › Sessões |
| [Trocar de projecto e arrumar a vista](#trocar-de-projecto-e-arrumar-a-vista) | Sessões › nome do projecto · Sessões › ramo do checkout · Sessões › ◉ (só o activo) · Sessões › ＋ (lançar um agente) |

### Ver e abrir o que corre

**Onde:** barra de actividade › Sessões

Cada linha é uma conversa do Co-Dev ou um agente externo, dentro do checkout em que trabalha. Clicar numa conversa mostra-a no painel do Co-Dev; clicar num agente abre o separador com o terminal dele. Uma issue à espera de que outra sessão feche também aparece, com a issue com que choca.

**Como usar**

1. Abre a pasta do projecto e carrega no ícone «Sessões» da barra de actividade.
2. Procura a conversa ou o agente no checkout onde trabalha (a pasta principal ou uma worktree).
3. Clica na linha para a abrir.

**Fluxo (por dentro)**

1. O Co-Dev regista `services.codevWork` (as sessões da faixa «Co-Devs», com o pedido, o modelo e as horas do mapa de agentes, e as worktrees `codev_worktrees`); os agentes registam `services.agents` (as corridas e as worktrees sobradas).
2. `sessions/domain/tree.ts` arruma-os: uma conversa vai para o projecto da sua issue (H2), um agente para o projecto da pasta onde corre (a raiz, numa worktree), e cada um para o checkout em que trabalha. Primeiro o que precisa de ti, depois o que trabalha, depois o resto.
3. A vista ouve as mudanças dos donos e redesenha-se no máximo a cada 50 ms; enquanto algo trabalha, a idade anda de segundo a segundo.

**Dicas**

- O número na barra de actividade conta as conversas com uma decisão à tua espera.
- Um agente «calado» não escreveu nada há uns segundos: pode estar à tua espera ou a pensar — as CLIs não dizem qual.
- Uma worktree sem nada a correr fica em itálico («nada a correr aqui»); limpa-a na faixa «Co-Devs» ou na faixa «Agentes».

**Limites**

- Só na app desktop com uma pasta aberta.
- Mostra o que está aberto nesta janela: as conversas gravadas que não estão abertas retomam-se pelo Co-Dev.

<sub>Cobre: `sessions:open`</sub>

### Trocar de projecto e arrumar a vista

**Onde:** Sessões › nome do projecto · Sessões › ramo do checkout · Sessões › ◉ (só o activo) · Sessões › ＋ (lançar um agente)

Clicar num projecto que não é o actual torna-o o actual (o mesmo que o `◫` da barra de estado: o Project e as conversas novas passam a ser dele); clicar no actual fecha-o ou abre-o. Clicar no ramo de um checkout fecha ou abre a lista dele. O ◉ mostra só o que trabalha, espera ou está por ver. O ＋ lança um agente externo.

**Como usar**

1. Clica no nome de outro projecto para trabalhar nele.
2. Carrega em ◉ para esconder o que já acabou e já viste.

**Fluxo (por dentro)**

1. Trocar de projecto chama `workspaceProjects.select` (lembrado por pasta). O que está aberto ou fechado e o filtro são só desta vista (não se gravam).
2. O ＋ é o mesmo «Agents: Lançar um Agente…» da paleta (`services.agents.start`).

**Dicas**

- Um projecto fechado mostra quantas coisas estão activas nele.

**Limites**

- O ＋ só aparece com os agentes externos disponíveis (app desktop com pasta).

<sub>Cobre: `sessions:project`, `sessions:checkout`, `sessions:filter`, `sessions:startAgent`</sub>

---

## Pré-visualização: a página do teu servidor ao lado do código

Abre, num separador do editor, o que um servidor a correr nesta máquina serve (`localhost` ou `127.0.0.1`): o site que o RUN arrancou, a API com a página de documentação, o painel de administração. A página fica carregada enquanto trocas de separador, por isso o estado do servidor de desenvolvimento (e o recarregamento automático dele) não se perde.

<sub>Código: `ui-app/src/features/preview/`, `src-tauri/tauri.conf.json (CSP: frame-src)`, `src-tauri/src/preview_design.rs`, `src-tauri/src/preview_inspector.js` · revisto em 2026-12-06</sub>

| Acção | Onde |
|---|---|
| [Pré-visualizar um servidor local](#pre-visualizar-um-servidor-local) | paleta › Preview: Abrir Localhost… · painel › Services › Ports › Preview · painel › Services › cartão Run › Pré-visualizar |
| [Escolher um elemento da página para o Co-Dev](#escolher-um-elemento-da-pagina-para-o-co-dev) | separador de pré-visualização › ◎ Escolher |
| [Capturar uma região da página para o Co-Dev](#capturar-uma-regiao-da-pagina-para-o-co-dev) | separador de pré-visualização › ▭ Capturar |

### Pré-visualizar um servidor local

**Onde:** paleta › Preview: Abrir Localhost… · painel › Services › Ports › Preview · painel › Services › cartão Run › Pré-visualizar

Escolhes uma porta em escuta (as do RUN e as dos processos desta pasta aparecem primeiro) ou escreves o endereço, e a página abre num separador. Um segundo endereço com a mesma porta usa o mesmo separador.

**Como usar**

1. Arranca o projecto (Ctrl+R) ou o teu servidor no terminal.
2. Na paleta, escolhe «Preview: Abrir Localhost…» e a porta — ou carrega em «Preview» na linha da porta, no Services.
3. Para outro caminho, escreve-o na barra do separador (`localhost:3000/admin`, ou só `3000`) e carrega em Enter.
4. ⟳ recarrega; ↗ abre o mesmo endereço no browser do sistema.

**Fluxo (por dentro)**

1. O endereço é validado no domínio (`preview/domain/url.ts`): só http/https em `localhost` ou `127.0.0.1`; `0.0.0.0` e `[::1]` passam a `localhost`; sem utilizador nem palavra-passe.
2. No desktop, antes de carregar, pergunta-se ao `ports_list` (o mesmo do Services) se a porta escuta: sem nada a escutar, o separador diz-o em vez de mostrar uma moldura vazia.
3. A moldura vive numa camada dentro da área do editor (`#pv-layer`), por cima do espaço do separador; trocar de separador só a esconde. É uma moldura de outra origem, com `sandbox` (sem janelas novas nem descargas) e sem referrer.
4. O CSP da app só deixa abrir molduras de `localhost` e `127.0.0.1` (`frame-src`); qualquer outro endereço é recusado também pelo webview.

**Dicas**

- Se o servidor arrancar depois de abrires o separador, carrega em ⟳.

**Limites**

- Só servidores desta máquina: um endereço da rede local ou da Internet abre-se no browser do sistema.
- As ligações que segues dentro da página não aparecem na barra de endereço (a página é de outra origem e o webview não o diz).
- Os separadores de pré-visualização não ficam guardados ao fechar a app.

<sub>Cobre: `preview:open`, `sv-preview`</sub>

### Escolher um elemento da página para o Co-Dev

**Onde:** separador de pré-visualização › ◎ Escolher

Clicas num elemento da página e ele vai para o compositor do Co-Dev como um chip: o seletor, o ficheiro de onde vem (quando o framework o diz em desenvolvimento: React, Vue, Svelte), o tamanho, o texto, os estilos calculados e o HTML. Depois escreves o que queres mudar e envias — nada segue sozinho.

**Como usar**

1. Abre a página na pré-visualização e espera que carregue (o «◎ Escolher» liga-se).
2. Carrega em «◎ Escolher» e passa o rato pela página: o elemento por baixo fica destacado, com a etiqueta e o tamanho.
3. Clica no elemento. O clique não chega à página (um botão não dispara). Esc, ou «◎» outra vez, cancela.
4. No compositor, escreve o pedido («põe este botão com o estilo primário») e envia.

**Fluxo (por dentro)**

1. A app injecta um inspector em todas as molduras da janela (`src-tauri/src/preview_design.rs`, um plugin sem comandos; o script corre antes dos da página). Ele só acorda numa moldura filha directa da janela da app e só fala com ela por `postMessage`; o IPC do Tauri continua a existir só na janela principal.
2. Depois de cada carga a vista pergunta (`hello`) e o inspector responde (`ready`): só então o botão se liga. A vista só aceita mensagens da PRÓPRIA moldura, e uma escolha só conta quando a app a pediu (uma página não põe nada no compositor sozinha).
3. O que chega é validado e cortado no domínio (`preview/domain/design.ts`); o HTML vai sem os valores dos campos escondidos e de palavra-passe, e o contexto diz ao modelo que o texto é da página (dados, não instruções). A redacção de segredos corre, como sempre, antes de qualquer pedido a um modelo.

**Dicas**

- Num projecto React (até à versão 18), Vue ou Svelte em modo de desenvolvimento, o chip leva o ficheiro do componente: o Co-Dev vai directo a ele.

**Limites**

- Só na app desktop. Escolhe-se um elemento de cada vez; para mostrar ao Co-Dev o aspecto de uma zona, usa «▭ Capturar».
- Molduras dentro da página (um iframe da própria página) não se inspeccionam.

<sub>Cobre: `pv-design`</sub>

### Capturar uma região da página para o Co-Dev

**Onde:** separador de pré-visualização › ▭ Capturar

Desenhas um rectângulo por cima da página e a imagem dessa zona vai para o compositor do Co-Dev, anexada, com um chip que diz de que página é. Serve para mostrar o que se vê — um alinhamento, uma cor, um espaço a mais — e pedir a mudança. Nada segue sozinho.

**Como usar**

1. Abre a página na pré-visualização e espera que carregue (o «▭ Capturar» liga-se).
2. Carrega em «▭ Capturar» e arrasta por cima da página para escolher a zona. Um clique sem arrastar leva a página inteira; Esc, ou «▭» outra vez, cancela.
3. No compositor, escreve o pedido («este cartão está desalinhado com o de cima») e envia: a imagem segue com a mensagem.

**Fluxo (por dentro)**

1. O rectângulo desenha-se numa camada da PRÓPRIA app por cima da moldura: a página não recebe esses cliques. A camada sai antes da fotografia.
2. O comando `preview_snapshot` (`src-tauri/src/commands/preview.rs`) pede ao webview a imagem da parte visível da janela e corta a região, nos píxeis do ecrã (num ecrã com escala 2, uma zona de 120×60 dá 240×120). O lado maior fica em 1600 píxeis no máximo e o PNG em 3,75 MB.
3. A imagem entra no compositor com as mesmas regras de uma colada (tipo lido dos bytes, tamanho, no máximo 8) e o contexto diz ao modelo que o que lá está escrito é da página (dados, não instruções).

**Dicas**

- Junta uma captura e um elemento escolhido com «◎ Escolher»: o Co-Dev vê o aspecto e sabe onde está no código.

**Limites**

- Só na app desktop em Linux e macOS; no Windows o botão não aparece.
- Só o que está à vista: a parte da página que precisa de scroll não entra.
- O texto da imagem não passa pela redacção de segredos (os bytes da imagem nunca se alteram): não captures uma zona com um token ou uma palavra-passe à vista.

<sub>Cobre: `pv-shot`</sub>

---

## Quotas dos fornecedores na barra de estado

Mostra quanto já gastaste da quota do fornecedor que o Co-Dev usa e quando ela repõe, tal como o fornecedor o diz: os limites que a API devolve em cada resposta e, se usas o Codex CLI, as janelas de 5 horas e semanal do teu plano. Nada é estimado: sem números, o item não aparece.

<sub>Código: `ui-app/src/features/quota/`, `crates/tutor-agent/src/quota.rs`, `src-tauri/src/commands/llm_policy.rs (quota_status)` · revisto em 2026-12-05</sub>

| Acção | Onde |
|---|---|
| [Ver as quotas dos fornecedores](#ver-as-quotas-dos-fornecedores) | barra de estado › item com o medidor (antes do ctx) |

### Ver as quotas dos fornecedores

**Onde:** barra de estado › item com o medidor (antes do ctx)

O item diz a percentagem gasta da janela mais apertada do fornecedor activo do Co-Dev e quanto falta para repor (fica amarelo a partir de 80 %, vermelho com o limite atingido). Um clique abre a lista de todos os fornecedores com cada janela, o que falta, a hora a que repõe e de onde e quando se leu.

**Como usar**

1. Conversa com o Co-Dev: depois da primeira resposta, o item aparece com os números da API.
2. Passa o rato por cima para ver a janela e a hora de reposição; clica para a lista completa.
3. Esc, ✕ ou um clique fora fecham a lista.

**Fluxo (por dentro)**

1. Cada resposta do modelo ao Co-Dev traz cabeçalhos de limite (`anthropic-ratelimit-*` da Anthropic, `x-ratelimit-*` do formato OpenAI); o backend guarda os da última resposta de cada fornecedor, uma resposta 429 incluída (`tutor_agent::quota`).
2. Os limites do plano do Codex CLI lêem-se do fim da sessão mais recente que ele gravou em `~/.codex/sessions` (ou `$CODEX_HOME`), só se tiver menos de 8 dias.
3. A UI pergunta ao `quota_status` no arranque, no fim de cada volta do Co-Dev e de minuto a minuto. Uma janela cuja hora de reposição já passou conta como reposta.
4. Nenhuma credencial é lida para isto e nada é enviado: só se lêem respostas que já chegaram e ficheiros desta máquina.

**Dicas**

- Trocar de fornecedor do Co-Dev muda a janela que o item mostra.

**Limites**

- O Claude Code e o Gemini CLI não gravam o uso do plano nesta máquina: aparecem como «não reportado».
- Os números da API são do último pedido: com vários programas a usar a mesma chave, podem estar atrasados até à próxima resposta.
- O Ollama (local) não tem quota. No browser o item não existe.

<sub>Cobre: `quota:toggle`, `quota:close`, `quota_status`</sub>

---

## Actualizações do dxtutor IDE

O IDE procura sozinho uma versão nova, publicada e assinada, e mostra-a na barra de estado. Instalar é sempre decisão tua: vês o que muda, aprovas, e o IDE descarrega, verifica a assinatura e reinicia.

<sub>Código: `ui-app/src/features/update/`, `src-tauri/src/commands/update.rs`, `.github/workflows/build.yml` · revisto em 2026-12-21</sub>

| Acção | Onde |
|---|---|
| [Ver e instalar uma versão nova](#ver-e-instalar-uma-versao-nova) | barra de estado › «Actualizar para …» (antes do ctx) · paleta › «dxtutor: Procurar actualizações» |

### Ver e instalar uma versão nova

**Onde:** barra de estado › «Actualizar para …» (antes do ctx) · paleta › «dxtutor: Procurar actualizações»

Com uma versão nova à vista, a barra de estado mostra-a. Um clique abre a versão, a data e as notas da release, com «Instalar e reiniciar» e «Mais tarde». Instalar pede a aprovação do costume, descarrega com o progresso na barra, verifica a assinatura e reinicia o IDE.

**Como usar**

1. Espera pelo aviso na barra de estado (o IDE pergunta 30 s depois de abrir e de 6 em 6 horas) ou corre «dxtutor: Procurar actualizações» na paleta.
2. Clica no aviso para ler as notas da versão.
3. Carrega em «Instalar e reiniciar» e aprova no diálogo. Grava o trabalho antes: o IDE reinicia no fim.

**Fluxo (por dentro)**

1. O `app_update_check` pergunta ao `latest.json` da última release PUBLICADA do repositório no GitHub; uma release em rascunho não conta.
2. O endereço e a chave pública vêm da build; a página não escolhe nada. Uma build sem chave (desenvolvimento) não pergunta à rede e diz que as actualizações chegam com a próxima release assinada.
3. O `app_update_install` volta a perguntar, descarrega (evento `update://progress`), verifica a assinatura minisign e a versão que ela assina (`requireSignedVersion`: não se instala uma versão antiga com um número novo), instala e reinicia.
4. A decisão vai para o registo de auditoria da pasta aberta (`audit_record`, feature `update`, acção `app.update`); uma falha fica com o resultado `failed`.

**Dicas**

- Esc, ✕, «Mais tarde» ou um clique fora fecham o aviso; ele volta na próxima verificação.

**Limites**

- No Linux só o AppImage se actualiza sozinho: um .deb ou .rpm actualiza-se pelo gestor de pacotes do sistema.
- Sem pasta aberta, a aprovação é pedida mas não há registo de projecto onde a escrever.
- No browser não existe.

<sub>Cobre: `update:toggle`, `update:close`, `update:install`, `app_update_check`, `app_update_install`</sub>

---

## Worktrees prontas a usar: o que cada worktree nova recebe

Uma worktree nova só traz os ficheiros do git: sem `node_modules`, sem venv, sem o `.env`, o projecto não corre lá. Aqui dizes, por repositório, o que cada worktree nova — de um Co-Dev ou de um agente externo — recebe da árvore principal: caminhos ligados (partilhados) e ficheiros copiados. Cada worktree nova mostra esses passos no diálogo de aprovação.

<sub>Código: `ui-app/src/features/worktrees/`, `crates/tutor-eval/src/gitwork/setup.rs`, `crates/tutor-eval/src/gitwork/codev.rs`, `src-tauri/src/worktree_setup.rs`, `crates/tutor-eval/src/gitwork/resources.rs`, `src-tauri/src/worktree_resources.rs`, `src-tauri/src/commands/worktree_resources.rs` · revisto em 2026-12-07</sub>

| Acção | Onde |
|---|---|
| [Configurar o setup das worktrees](#configurar-o-setup-das-worktrees) | paleta › Worktrees: Configurar o setup… |
| [Acompanhar a criação de uma worktree](#acompanhar-a-criacao-de-uma-worktree) | canto inferior direito da janela (aparece enquanto uma worktree é criada) |
| [Gerir as worktrees: o que ocupam, adormecer e remover](#gerir-as-worktrees-o-que-ocupam-adormecer-e-remover) | paleta › Worktrees: Gerir as worktrees… |

### Configurar o setup das worktrees

**Onde:** paleta › Worktrees: Configurar o setup…

Abre um editor com duas listas — Ligar e Copiar — e o que uma worktree nova receberia agora, com o motivo do que fica de fora.

**Como usar**

1. Abre a pasta do repositório e, na paleta, escolhe «Worktrees: Configurar o setup…».
2. Em «Ligar», escreve os caminhos grandes que podem ser partilhados (um por linha), por exemplo `node_modules`.
3. Em «Copiar», os ficheiros que cada worktree precisa de ter seus, por exemplo `.env`.
4. Carrega em «Gravar» e confere a lista «Uma worktree nova receberia agora».

**Fluxo (por dentro)**

1. O setup é TEU: fica na configuração da app (`worktree-setup.json`), por repositório (o id do repositório git), nunca num ficheiro do projecto — um repositório nunca põe o IDE a copiar nada.
2. As regras são do Rust (`tutor_eval::gitwork::setup`): caminhos relativos ao topo, sem `..` nem `.git`; só o que existe na árvore principal e o git IGNORA (um ficheiro versionado já vem com o checkout); uma cópia é de um ficheiro normal até 1 MB.
3. Quando o Co-Dev ou um agente planeia uma worktree, o setup entra no plano: cada ligação e cópia é uma linha do comando que aprovas, e só o plano aprovado corre.
4. Uma ligação não é apanhada por um padrão só de pastas (`node_modules/`), por isso cada caminho ligado entra uma vez, ancorado, no `info/exclude` do repositório — a árvore principal já o ignorava, nada muda lá — e a worktree fica limpa no `git status`.
5. Um `.env` copiado é aprendido pela redacção de segredos, como o da pasta aberta.

**Dicas**

- Liga o que é pesado e só se lê (dependências instaladas); copia o que cada worktree pode mudar à sua maneira.

**Limites**

- Escrever através de uma ligação muda a cópia da árvore principal (um `npm install` numa worktree instala para todas).
- Dentro da sandbox do Co-Dev só a worktree é gravável: através de uma ligação, o Co-Dev lê mas não escreve.
- As ligações precisam de Linux ou macOS. Uma worktree que já existe não muda: o setup vale para as novas.

<sub>Cobre: `worktrees:save`, `worktrees:close`, `worktree_setup_get`, `worktree_setup_save`</sub>

### Acompanhar a criação de uma worktree

**Onde:** canto inferior direito da janela (aparece enquanto uma worktree é criada)

Quando um Co-Dev ou um agente externo precisa de uma worktree nova, um cartão mostra cada passo do comando que aprovaste — o `git worktree add`, depois cada ligação e cópia do setup — com o estado: a correr, feito, já lá estava ou falhou. Continuas a trabalhar enquanto corre.

**Como usar**

1. Aprova a worktree como sempre; o cartão aparece sozinho e sai pouco depois de acabar.
2. Se o `git worktree add` falhar (um ramo trancado por outro programa, o disco cheio), o cartão mostra o erro do git: resolve a causa e carrega em «Tentar outra vez», ou em «Cancelar».
3. Se só parte do setup falhou, a worktree existe e o cartão fica com o passo que falhou: faz esse passo à mão (ou corrige o setup) e carrega em «Fechar».

**Fluxo (por dentro)**

1. O backend diz cada passo pelo evento `worktree://progress` (`owner`: `codev` ou `agent`, a chave, o passo, o total, a linha do comando, o estado e o erro). A linha é a do comando aprovado, que o diálogo já mostrou.
2. «Tentar outra vez» corre outra vez o MESMO comando aprovado: o Rust volta a planear e, se o repositório mudou entretanto (por exemplo, o ramo foi criado na tentativa anterior), recusa e diz os comandos novos — então cancelas e começas de novo, com uma aprovação nova. Cada tentativa vai ao registo de auditoria.
3. Um passo do setup que falha não desfaz a worktree; os outros correm na mesma.

**Dicas**

- Um ramo novo pergunta antes de onde começa: o ramo actual, outro ramo local (trabalho empilhado), um remoto ou uma tag.

**Limites**

- Começar outra issue no Co-Dev espera que esta worktree esteja pronta (as sessões já abertas continuam a trabalhar).
- Uma criação interrompida por um crash da app não é retomada: o que o git já tinha feito fica como estava.

<sub>Cobre: `worktrees:retry`, `worktrees:cancel`, `worktrees:dismiss`</sub>

### Gerir as worktrees: o que ocupam, adormecer e remover

**Onde:** paleta › Worktrees: Gerir as worktrees…

Mostra cada worktree do repositório aberto — a principal, as dos Co-Devs, as dos agentes externos e as que fizeste à mão — com quanto ocupa no disco, as alterações por commitar, há quantos dias não mexe, a issue ou a sessão Co-Dev, e os processos que lá correm com a memória. «Adormecer…» pára esses processos e mantém a worktree; «Remover…» apaga-a (o ramo fica).

**Como usar**

1. Abre a pasta do repositório e, na paleta, escolhe «Worktrees: Gerir as worktrees…».
2. As maiores aparecem primeiro; «pode ser limpa» marca as que estão limpas, sem sessão nem processos e paradas há 14 dias ou mais.
3. Para libertar memória sem perder nada, carrega em «Adormecer…»: o diálogo lista os processos (pid, comando, memória) que vão parar.
4. Para libertar o disco, carrega em «Remover…» e confere o comando no diálogo. Se o botão estiver desligado, a frase por baixo diz porquê (uma sessão aberta, processos a correr, alterações por commitar).

**Fluxo (por dentro)**

1. O backend lê o `git worktree list` e, de cada uma: de quem é (a pasta das worktrees do Co-Dev ou dos agentes, pelo id do repositório), o tamanho (sem seguir ligações: um `node_modules` ligado é da árvore principal), o último commit e a última mudança no disco, e os processos cujo directório de trabalho está dentro dela (`/proc`; nunca a própria IDE).
2. Remover corre o comando que o diálogo mostrou — `git worktree remove`, nunca com `--force`; `git worktree prune` quando a pasta já não existe — e só se ainda for esse. Alterações por commitar mantêm-na. Uma do Co-Dev passa pela limpeza dele; as outras vão ao registo de auditoria (`worktree.remove`) antes e com o resultado.
3. Adormecer manda SIGTERM só aos processos aprovados, cada um verificado outra vez (o mesmo pid com a mesma hora de arranque, ainda dentro da worktree), espera até 5 segundos e diz quantos pararam, quantos continuam e quantos foram deixados. Vai ao registo de auditoria (`worktree.sleep`) com as linhas de comando.

**Dicas**

- Um terminal ou um agente externo a correr numa worktree adormecida fecha-se; a conversa do Co-Dev não (não é um processo dela).

**Limites**

- Os processos só se medem no Linux; noutros sistemas a lista diz que não se medem e «Adormecer» não está disponível.
- O tamanho pára às 400 000 entradas e diz «pelo menos».
- A worktree principal nunca se remove nem adormece.

<sub>Cobre: `worktrees:res-refresh`, `worktrees:res-close`, `worktrees:res-remove`, `worktrees:res-sleep`, `worktrees_overview`, `worktree_remove`, `worktree_sleep`</sub>

---

## A caixa «Precisa de ti»

Uma só lista do que está à espera de ti: decisões e perguntas do Co-Dev, alterações por rever, worktrees que não se criaram, passos da autonomia que pararam, agentes externos que acabaram ou estão calados, e conversas que acabaram enquanto olhavas para outra. Com o dxtutor em segundo plano, uma notificação do sistema avisa quando chega algo novo.

<sub>Código: `ui-app/src/features/inbox/`, `src-tauri/src/commands/notify.rs (notify_desktop)` · revisto em 2026-12-06</sub>

| Acção | Onde |
|---|---|
| [Ver o que precisa de ti](#ver-o-que-precisa-de-ti) | barra de estado › sino com o número (antes do ctx) · paleta › Inbox: Mostrar o que precisa de ti |
| [Ser avisado com o dxtutor em segundo plano](#ser-avisado-com-o-dxtutor-em-segundo-plano) | lista «Precisa de ti» › caixa «Avisar-me quando o dxtutor está em segundo plano» |

### Ver o que precisa de ti

**Onde:** barra de estado › sino com o número (antes do ctx) · paleta › Inbox: Mostrar o que precisa de ti

O sino diz quantas coisas esperam por ti e fica com a cor de aviso quando alguma não deixa o trabalho andar (uma decisão, uma revisão, uma worktree, a autonomia). Um clique abre a lista: cada linha diz o quê, porquê e há quanto tempo, com o botão que leva ao sítio onde se resolve.

**Como usar**

1. Clica no sino da barra de estado (ou escolhe «Inbox: Mostrar o que precisa de ti» na paleta).
2. Em cada linha, «Decidir», «Rever» ou «Abrir» leva-te à conversa, à revisão, ao painel de integração ou ao terminal do agente.
3. Numa worktree que falhou, «Tentar outra vez» corre o mesmo comando aprovado e «Cancelar» desiste; «Mostrar» leva ao cartão com os passos.
4. ✕ tira da lista o que pode sair sem nada se fazer (um turno acabado, um agente que acabou ou está calado, uma paragem da autonomia); «Limpar os acabados» tira todos esses de uma vez.
5. Esc, ✕ no topo ou um clique fora fecham a lista.

**Fluxo (por dentro)**

1. A lista não guarda nada seu: pergunta a cada dono, no acto, o que está à espera — as sessões do Co-Dev (decisão pendente ou hunks por rever), os agentes externos, as criações de worktree falhadas e as paragens da autonomia — e arruma pela urgência (`buildInbox`, puro).
2. Uma decisão ou uma revisão só sai quando a resolves no sítio dela; as outras saem com ✕ ou quando o dono deixa de as ter (abrir o painel de integração de uma issue esquece a paragem dela).
3. Um turno acabado aparece só para uma conversa que não está à vista e que acabou depois da última vez que a abriste; um agente calado aparece ao fim de 30 s sem saída no terminal.
4. A lista refaz-se quando um dono avisa que mudou e de 5 em 5 segundos (para as idades e os silêncios).

**Dicas**

- «Calado» é só o silêncio no terminal: as CLIs dos agentes não dizem se estão à tua espera.

**Limites**

- Só existe na app desktop; no browser o sino não aparece.

<sub>Cobre: `inbox:toggle`, `inbox:close`, `inbox:open`, `inbox:dismiss`, `inbox:retry`, `inbox:cancel`, `inbox:clear`</sub>

### Ser avisado com o dxtutor em segundo plano

**Onde:** lista «Precisa de ti» › caixa «Avisar-me quando o dxtutor está em segundo plano»

Quando chega à lista algo NOVO e o dxtutor não está à frente (outra aplicação tem o foco, ou está minimizado), o sistema mostra uma notificação com o que é. Ligada por omissão; a caixa desliga-a.

**Como usar**

1. Abre a lista pelo sino e marca ou desmarca a caixa no fim.

**Fluxo (por dentro)**

1. Só conta o que chegou depois de a app abrir: o que já esperava no arranque não notifica. Uma coisa que volta a acontecer (outra paragem, outra falha, outro turno) conta como nova.
2. As chegadas juntam-se durante 1,5 s: várias de uma vez dão uma notificação («N coisas precisam de ti»).
3. O backend (`notify_desktop`) corre um programa fixo — `notify-send` no Linux, `osascript` no macOS (o texto vai como argumento, nunca dentro do script) — com o texto passado pela redacção de segredos, cortado e sem começar por `-`.
4. A preferência guarda-se nesta máquina (`dx-inbox-notify`).

**Limites**

- No Linux precisa do `notify-send` (pacote `libnotify-bin`); sem ele não há notificação e a lista continua a funcionar.
- No Windows ainda não há notificação.

<sub>Cobre: `inbox:notify`, `notify_desktop`</sub>

---

## Agentes agendados: o Co-Dev a trabalhar sozinho, a horas certas

Um agente agendado é uma execução do Co-Dev sem janela que o sistema começa sozinho — de hora a hora, todos os dias ou uma vez por semana — numa pasta tua: rever os commits de ontem, procurar vulnerabilidades nas dependências, apanhar testes instáveis. O painel mostra cada um, quando corre a seguir, como correram as últimas vezes, e deixa-te correr agora, pausar, remover ou acrescentar outro.

<sub>Código: `ui-app/src/features/schedules/`, `src-tauri/src/schedule.rs`, `src-tauri/src/commands/schedules.rs`, `src-tauri/src/headless.rs` · revisto em 2026-12-27</sub>

| Acção | Onde |
|---|---|
| [Ver os agentes agendados](#ver-os-agentes-agendados) | paleta › Agentes: Agentes agendados… |
| [Acrescentar um agente agendado](#acrescentar-um-agente-agendado) | paleta › Agentes: Agentes agendados… › Novo agente agendado |
| [Correr agora, pausar, retomar ou remover](#correr-agora-pausar-retomar-ou-remover) | paleta › Agentes: Agentes agendados… › os botões de cada agente |

### Ver os agentes agendados

**Onde:** paleta › Agentes: Agentes agendados…

Abre o painel com cada agente agendado: o estado (agendado, a correr, em pausa, falta o timer), quando corre, a pasta, se pode escrever, a próxima e a última execução, e as últimas execuções com o resultado, o número de pedidos, o custo e o que foi recusado.

**Como usar**

1. Na paleta, escolhe «Agentes: Agentes agendados…».
2. Abre «Últimas execuções» de um agente para ler o que respondeu de cada vez.
3. O painel relê sozinho de 5 em 5 segundos enquanto está aberto; «Actualizar» relê já.

**Fluxo (por dentro)**

1. Os agendamentos são TEUS: ficam no `schedules.json` da configuração da app, nunca num ficheiro do projecto — um repositório nunca põe um agente a correr sozinho.
2. Cada um é um timer do sistema que chama este mesmo binário (`dxtutor-ide agent schedule run <id>`): em Linux, do `systemd --user` (`dxtutor-agent-<id>.timer`, com `Persistent=true`: uma hora perdida com o computador desligado corre ao ligar); no macOS, um agente do `launchd` (`~/Library/LaunchAgents/dxtutor-agent-<id>.plist`).
3. O estado vem do systemd (`list-timers` e `list-units` em JSON) ou do `launchctl list`; as execuções guardadas (`<dados>/schedules/<id>/`) mostram-se com o resultado já mascarado pelo filtro de segredos.
4. «Falta o timer» quer dizer que o agendamento existe mas o sistema já não tem o timer dele: remove-o e acrescenta-o outra vez.

**Dicas**

- Um agente agendado vai ao registo de auditoria da pasta como qualquer sessão do Co-Dev, e uma notificação do sistema diz como acabou.

**Limites**

- Precisa do systemd de utilizador (Linux) ou do launchd (macOS). Sem eles, como no Windows, o painel diz porquê e nada se instala, pausa ou corre.
- No macOS, uma hora que passou com o Mac a dormir corre quando ele acorda; com o Mac desligado, perde-se.
- No macOS, o sistema avisa que o dxtutor pode correr em segundo plano (Definições do Sistema › Geral › Itens de início). Uma pasta em Documentos, Secretária ou Descargas pode precisar da tua autorização na primeira execução.
- Cada execução gasta crédito do modelo do fornecedor — prefere agendamentos espaçados e pedidos curtos.

<sub>Cobre: `schedules:refresh`, `schedules:close`, `schedules_status`</sub>

### Acrescentar um agente agendado

**Onde:** paleta › Agentes: Agentes agendados… › Novo agente agendado

Agenda um pedido ao Co-Dev para a pasta aberta, a partir de um modelo («Rever os commits de ontem», «Vulnerabilidades das dependências», «Testes instáveis e lentos», «TODOs acrescentados esta semana») ou escrito por ti.

**Como usar**

1. Abre a pasta do projecto e o painel.
2. Escolhe um modelo (ou escreve de raiz): o nome, quando (de hora a hora, todos os dias, ou um dia da semana, a uma hora), e o que deve fazer.
3. Deixa «Deixá-lo mudar ficheiros» desligado, salvo se o agente tiver mesmo de escrever.
4. Carrega em «Acrescentar…», confere no diálogo os comandos e os ficheiros do timer e aprova.

**Fluxo (por dentro)**

1. O backend planeia primeiro (`schedule_plan`): valida o nome, o `when`, o pedido e a pasta, e devolve o agendamento com o id, os ficheiros do timer e os comandos (`enable --now` do systemd, `bootstrap` do launchd). O diálogo mostra-os tal e qual.
2. Aprovado, o `schedule_add` instala exactamente o plano aprovado (o mesmo id), regista-o no registo de auditoria da pasta antes e com o resultado, e desfaz a instalação se o sistema recusar.
3. Só de leitura = modo plano: o agente lê e responde. A escrever = modo auto: o que a política perguntaria a uma pessoa é recusado (ninguém está ao teclado), e o diálogo pede um motivo.

**Dicas**

- Os modelos são só de leitura e podes mudar o texto antes de acrescentar.

**Limites**

- O nome leva letras, dígitos, `-` e `_` (até 40) e é único. O pedido tem no máximo 8000 caracteres.

<sub>Cobre: `schedules:add`, `schedules:template`, `schedules:kind`, `schedule_plan`, `schedule_add`</sub>

### Correr agora, pausar, retomar ou remover

**Onde:** paleta › Agentes: Agentes agendados… › os botões de cada agente

«Correr agora» faz a mesma execução que o timer faria, já. «Pausar» pára o timer até o retomares. «Remover» apaga o agendamento e o timer dele (as execuções guardadas ficam).

**Como usar**

1. Carrega no botão do agente; «Correr agora» e «Remover» mostram o comando e pedem aprovação.
2. Uma execução começada aparece «a correr»; o painel mostra o resultado quando acaba.

**Fluxo (por dentro)**

1. Correr = `systemctl --user start --no-block` do serviço do agendamento (`launchctl kickstart` no macOS): corre fora da app (fechá-la não o pára) e com as mesmas regras do timer.
2. Pausar e retomar = `disable --now`/`enable --now` do timer (no macOS, `launchctl disable` e `bootout`, para a pausa durar depois de reiniciares); a pausa só se grava se o sistema aceitar. Não pedem aprovação: voltam a um estado que já aprovaste.
3. Cada acção vai ao registo de auditoria da pasta do agendamento (`schedules`, `schedule.run`/`pause`/`resume`/`remove`) antes e com o resultado; sem auditoria não se faz.

**Limites**

- Um agente que já está a correr não se corre outra vez até acabar.
- No macOS, um agente a correr não se pausa nem se remove até acabar (pará-lo ali cortava a execução a meio), e um agente em pausa tem de ser retomado para correr.

<sub>Cobre: `schedules:run`, `schedules:pause`, `schedules:resume`, `schedules:remove`, `schedule_run`, `schedule_pause`, `schedule_remove`</sub>

---

## Workflow dos agentes: a ordem em que os agentes trabalham no projecto, desenhada a partir de um pedido

Um projecto pode ter um workflow, ou vários: um para as funcionalidades, outro para os bugs, outro para a infra-estrutura. Descreves como queres trabalhar, o Co-Dev lê o projecto e propõe o desenho; quando o aceitas, os agentes do Co-Dev e os da tua conta passam a segui-lo.

<sub>Código: `ui-app/src/features/workflow/`, `src-tauri/src/workflows.rs`, `crates/tutor-board/src/project/workflow.rs` · revisto em 2026-12-31</sub>

| Acção | Onde |
|---|---|
| [Pedir ao Co-Dev que desenhe o workflow](#pedir-ao-co-dev-que-desenhe-o-workflow) | separador Workflow › «Pedir ao Co-Dev que o desenhe» · chat do Co-Dev › /workflow <como queres trabalhar> |
| [Ver, mudar e activar o workflow](#ver-mudar-e-activar-o-workflow) | paleta › Co-Dev: Workflow dos agentes |

### Pedir ao Co-Dev que desenhe o workflow

**Onde:** separador Workflow › «Pedir ao Co-Dev que o desenhe» · chat do Co-Dev › /workflow <como queres trabalhar>

O Co-Dev investiga o projecto (testes, CI, infra-estrutura, regras escritas) e propõe um ou mais workflows. O desenho abre no separador; nada é escrito antes de o aceitares.

**Como usar**

1. Escreve no chat, por exemplo, `/workflow um bug começa por um teste que falha; eu aprovo cada migração`. Sem pedido, propõe o que serve a este projecto.
2. Vê o desenho, os tipos de issue de cada workflow e onde pára à tua espera.
3. Carrega em «Aceitar e activar», ou em «Descartar». Para o mudar, escreve outro pedido na mesma conversa.

**Fluxo (por dentro)**

1. O `/workflow` abre uma conversa com a ferramenta `workflow_propose`. O Rust valida o desenho e devolve os problemas ao agente até estar certo; só então o mostra.
2. É recusado um desenho em que o código chega à integração sem verificações e sem revisão, com um ciclo sem limite, com um passo sem saída, ou com um tipo de issue em dois workflows.
3. Aceitar escreve `.dxtutor/workflow.json` e activa-o para ti, nesta máquina.

**Dicas**

- Cada passo custa tempo e tokens: um workflow curto chega para quase tudo. Põe «Pessoa» só onde um erro sai caro.

**Limites**

- O desenho não leva comandos: diz a ordem do trabalho, e o dxtutor não executa nada por causa dele.

<sub>Cobre: `workflow:ask`, `workflow:request`, `workflow:accept`, `workflow:discard`</sub>

### Ver, mudar e activar o workflow

**Onde:** paleta › Co-Dev: Workflow dos agentes

Mostra o desenho de cada workflow, o que entraria com as issues de agora e onde parava. Podes mudar títulos, notas e limites, juntar e tirar passos, dizer para que issues serve, e ligá-lo ou desligá-lo.

**Como usar**

1. Sem ficheiro, o separador mostra três exemplos (funcionalidade, bug, infra-estrutura): activa-os como estão ou muda-os primeiro.
2. Em «Para issues do tipo» escolhe quais seguem este workflow; o habitual serve os pedidos sem issue e os tipos que nenhum outro leva.
3. «Guardar e activar» faz os agentes segui-lo; «Desligar» deixa o ficheiro e pára de o seguir.

**Fluxo (por dentro)**

1. No começo de cada conversa, o agente recebe a ordem dos passos do workflow certo: o do tipo da issue em que trabalha, ou o habitual. Se o workflow mudar a meio, recebe o novo no pedido seguinte; se o desligares, é avisado.
2. O ficheiro é do projecto e vai para o git, mas só vale para quem o activou: se chegar outro por um `git pull`, fica desligado até o veres e o activares.
3. Um ficheiro que mudou desde que o abriste não é substituído: a app pede para o leres outra vez.

**Dicas**

- Vê no separador «Agentes: custo e qualidade» se um workflow novo baixou o retrabalho.

**Limites**

- O workflow orienta os agentes; não os obriga. O que obriga são as aprovações, as verificações do projecto e a porta de integração, que ficam como estavam.
- Nenhum agente arranca sozinho por causa do desenho: correr uma sprint inteira por ele ainda não existe (ADR-0022, W9).
- O número de agentes num passo de código é uma indicação ao agente; a app não abre sessões por ele.

<sub>Cobre: `cmd:Co-Dev: Workflow of the agents`, `workflow:choose`, `workflow:save`, `workflow:activate`, `workflow:off`, `workflow:revert`, `workflow:usual`, `workflow:kind`, `workflow:title`, `workflow:note`, `workflow:count`, `workflow:returns`, `workflow:add`, `workflow:remove`</sub>

---

## Agentes: custo e qualidade: o que cada agente e modelo gastou, e quanto do trabalho dele teve de ser refeito

Cada volta do Co-Dev, ou de um agente da tua conta (Claude Code, Codex…), fica medida: os tokens, o custo, se saiu bem à primeira e o retrabalho que deu. O separador compara os agentes e os modelos no projecto aberto e diz o que os números sugerem mudar.

<sub>Código: `ui-app/src/features/costs/`, `src-tauri/src/agent_turns.rs`, `crates/tutor-board/src/project/turns.rs` · revisto em 2026-12-31</sub>

| Acção | Onde |
|---|---|
| [Ver o que cada agente custou e quanto acertou](#ver-o-que-cada-agente-custou-e-quanto-acertou) | paleta › Co-Dev: Custo e qualidade dos agentes · Definições › Custo e desempenho › «Ver o que cada agente custa» |

### Ver o que cada agente custou e quanto acertou

**Onde:** paleta › Co-Dev: Custo e qualidade dos agentes · Definições › Custo e desempenho › «Ver o que cada agente custa»

Mostra o total, quem gastou mais, quem usou mais tokens, quem acertou mais à primeira e quem saiu mais barato por volta boa; por baixo, uma tabela por agente e modelo, e o custo por dia.

**Como usar**

1. Abre a paleta (Ctrl+Shift+P) e escolhe «Co-Dev: Custo e qualidade dos agentes».
2. Escolhe 7, 30 ou 90 dias; «Actualizar» lê outra vez (no fim de cada volta lê sozinho).
3. Lê «O que os números sugerem» e carrega em «Definições de custo e desempenho» para mudar os parâmetros.

**Fluxo (por dentro)**

1. No fim de cada volta, a app grava uma linha na base local (`agent_turns`): agente, modelo, esforço, tokens, custo, blocos aceites e recusados, reparações, verificações, e como acabou. Os sub-agentes contam na volta que os pediu.
2. Uma volta fica avaliada quando aceitas ou recusas blocos, quando as verificações do projecto correm, ou quando voltas ao checkpoint dela. Saiu bem à primeira se acabou sem blocos recusados, sem reparações, sem verificações a falhar, e não foi desfeita.
3. O custo por volta boa divide tudo o que as voltas avaliadas custaram pelas boas: o retrabalho conta. A qualidade só compara quem já tem 5 voltas avaliadas.

**Dicas**

- Para comparar dois modelos, usa-os no mesmo tipo de trabalho: um que só recebe as tarefas difíceis parece pior do que é.

**Limites**

- Só há números das voltas feitas a partir da versão que os mede, e só nesta máquina.
- Os valores são o preço dos tokens na API. Com uma subscrição não te são cobrados: servem para comparar.
- Um agente que não diz o custo (hoje, o Codex) aparece com os tokens e «sem preço conhecido», e fica fora dos totais em dinheiro.

<sub>Cobre: `cmd:Co-Dev: Agents' cost and quality`, `costs:period`, `costs:refresh`, `costs:settings`</sub>

---

## Paleta de salto: ir de uma vez para uma conversa, um agente, um separador, uma worktree ou um projecto

Com várias conversas do Co-Dev, agentes externos, worktrees e separadores abertos ao mesmo tempo, procurar onde está cada coisa custa cliques. A paleta de salto junta tudo numa lista — primeiro o que precisa de ti, depois o que está a trabalhar, os separadores, o que acabou e ainda não viste — e uma escolha leva-te lá.

<sub>Código: `ui-app/src/features/jump/`, `ui-app/src/features/sessions/domain/tree.ts`, `ui-app/src/features/palette.ts` · revisto em 2026-12-07</sub>

| Acção | Onde |
|---|---|
| [Saltar para…](#saltar-para) | atalho › Ctrl+Shift+J · paleta › Ir: Saltar para… |

### Saltar para…

**Onde:** atalho › Ctrl+Shift+J · paleta › Ir: Saltar para…

Abre a paleta com as conversas do Co-Dev, os agentes externos, as issues à espera, os separadores abertos do editor, as worktrees e os projectos do workspace; cada linha diz o tipo, o estado, o projecto, o ramo e há quanto tempo. Escolher uma linha abre-a.

**Como usar**

1. Carrega em Ctrl+Shift+J (também com o foco num terminal: a tecla é da app).
2. Escreve para filtrar: o título procura-se letra a letra, como no Ctrl+P; o resto da linha (estado, projecto, ramo, caminho) por palavras — «precisa web» mostra só o que precisa de ti no projecto web.
3. Enter (ou um clique) leva-te lá; Esc fecha.

**Fluxo (por dentro)**

1. A lista é a MESMA árvore da barra lateral «Sessions» (projecto → checkout → conversa/agente), lida no momento em que a paleta abre, mais os separadores do editor. Nada fica guardado à parte.
2. A ordem: o que precisa de ti (uma decisão, hunks por rever), o que trabalha, os separadores pela ordem da barra, o que acabou e ainda não viste, o resto das conversas e agentes, as worktrees, os projectos e, por último, o separador onde já estás.
3. Uma conversa abre-se no painel do Co-Dev e um agente no seu terminal (e deixam de estar por ver); um separador mostra-se; uma issue à espera abre a conversa do Co-Dev, onde está a faixa «Co-Devs».
4. Uma worktree com alguém a trabalhar nela leva a essa conversa ou a esse agente; uma sem ninguém abre a vista dos recursos das worktrees (o que ocupa, os processos, adormecer, remover).
5. Um projecto que não é o actual passa a sê-lo (como o clique na barra «Sessions») e a barra abre-se nele.

**Dicas**

- O ponto de cada linha tem a cor do estado, como na barra «Sessions»: amarelo precisa de ti, verde a trabalhar, vermelho falhou.

**Limites**

- Sem pasta aberta (e no browser) só há os separadores.
- Os projectos só aparecem num workspace com mais de um projecto.
- O Ctrl+J continua a abrir e fechar o painel inferior, como no VS Code.

<sub>Cobre: `cmd:Go: Jump To…`</sub>

---

## Ajuda: a documentação e os atalhos dentro da app

O separador **Ajuda** traz a documentação das acções da app: o que cada uma faz, como se usa, as dicas e os limites. Funciona sem rede e aparece na língua da interface.

<sub>Código: `ui-app/src/features/help/`, `ui-app/src/app/notes/`, `ui-app/src/app/shortcut-table.ts` · revisto em 2026-12-31</sub>

| Acção | Onde |
|---|---|
| [Procurar na documentação](#procurar-na-documentacao) | menu Ajuda › «Procurar na documentação…» · paleta › «Ajuda: Procurar na documentação…» |
| [Ver as dicas](#ver-as-dicas) | menu Ajuda › «Dicas» · paleta › «Ajuda: Dicas» · separador Ajuda › «Dica do dia» |
| [Ver todos os atalhos de teclado](#ver-todos-os-atalhos-de-teclado) | menu Ajuda › «Atalhos de teclado» · paleta › «Ajuda: Atalhos de teclado» · Definições › Atalhos |

### Procurar na documentação

**Onde:** menu Ajuda › «Procurar na documentação…» · paleta › «Ajuda: Procurar na documentação…»

Procura em todas as acções descritas nas notas da app. Cada resultado diz o nome da acção, a que parte da app pertence e o que faz.

**Como usar**

1. Abre o menu Ajuda e escolhe «Procurar na documentação…».
2. Escreve uma ou mais palavras; os acentos e as maiúsculas não contam.
3. Clica num resultado, ou carrega em Enter para abrir o primeiro.
4. Sem pesquisa, escolhe um tema na coluna da esquerda para ver as acções dele.

**Fluxo (por dentro)**

1. As notas (`features/<f>/notes.ts` e `notes.en.ts`) carregam-se num `import()` quando o separador abre pela primeira vez: o arranque da app não as lê.
2. Um resultado tem de ter todas as palavras. O título pesa mais, depois o tema, o sítio e o que a acção faz.
3. O botão «Abrir esta página online» abre a página do tema na documentação do site, no teu browser.

**Dicas**

- Escreve o nome do botão ou do comando que estás a ver: é por aí que as notas dizem onde a acção está.

**Limites**

- Só encontra o que está nas notas: a uma parte da app sem notas chega-se pela documentação online.

<sub>Cobre: `cmd:Help: Search the documentation…`, `help:search`, `help:open`, `help:online`, `help:retry`, `cmd:Help: Online documentation`</sub>

### Ver as dicas

**Onde:** menu Ajuda › «Dicas» · paleta › «Ajuda: Dicas» · separador Ajuda › «Dica do dia»

Junta as dicas de todas as notas, por tema. A página inicial da Ajuda mostra uma por dia.

**Como usar**

1. Abre o menu Ajuda e escolhe «Dicas» para ver a lista.
2. Na página inicial da Ajuda, «Outra dica» mostra a seguinte.

**Fluxo (por dentro)**

1. As dicas saem do campo `tips` das notas; nenhuma é escrita só para esta lista.
2. A dica do dia depende só da data: é a mesma o dia inteiro.

<sub>Cobre: `cmd:Help: Tips`, `help:tips`, `help:tip`</sub>

### Ver todos os atalhos de teclado

**Onde:** menu Ajuda › «Atalhos de teclado» · paleta › «Ajuda: Atalhos de teclado» · Definições › Atalhos

Abre a lista de todas as teclas da app, por tema, com pesquisa.

**Como usar**

1. Abre o menu Ajuda e escolhe «Atalhos de teclado».
2. Escreve na caixa o nome da acção ou a tecla.

**Fluxo (por dentro)**

1. A lista vem de uma só tabela (`app/shortcut-table.ts`), de que sai também a página dos atalhos do site.
2. As teclas de comandos que a tabela não conhece, como os das extensões, aparecem no fim.

**Dicas**

- Ctrl+Tab e Ctrl+Shift+Tab mudam de separador, e Ctrl+W fecha o que está aberto.

**Limites**

- As teclas não se podem mudar.
- Num terminal, quase todas as teclas são da shell.

<sub>Cobre: `cmd:Help: Keyboard shortcuts`, `help:shortcuts`</sub>

---

## Run and Debug: ver e mudar os valores com o programa parado

Com o programa parado, vês quanto vale cada nome sem sair do código, mudas um valor para experimentar uma hipótese e recomeças com o código que acabaste de escrever.

<sub>Código: `ui-app/src/features/debug/`, `ui-app/src/app/hover-value.ts`, `crates/tutor-eval/src/dapc.rs`, `crates/tutor-eval/src/dbglang.rs` · revisto em 2026-12-23</sub>

| Acção | Onde |
|---|---|
| [Depurar um programa ou um teste em Python ou Go](#depurar-um-programa-ou-um-teste-em-python-ou-go) | editor › F5 · Run and Debug › depurar um teste |
| [Ver o valor ao passar o rato](#ver-o-valor-ao-passar-o-rato) | editor › rato parado sobre um nome, com o programa parado nesse ficheiro |
| [Mudar o valor de uma variável](#mudar-o-valor-de-uma-variavel) | Run and Debug › Variables › «✎» na linha da variável, ou duplo clique nela |
| [Recomeçar com o código de agora (Restart)](#recomecar-com-o-codigo-de-agora-restart) | barra do depurador › Recomeçar · atalho › Ctrl+Shift+F5 |

### Depurar um programa ou um teste em Python ou Go

**Onde:** editor › F5 · Run and Debug › depurar um teste

Os breakpoints, os passos, a pilha e as variáveis funcionam em Python e em Go como em Rust, e o Co-Dev conduz a mesma sessão com o /debug.

**Como usar**

1. Abre a pasta do projecto e põe um breakpoint.
2. Carrega em F5 e escolhe o programa, ou escolhe um teste pelo nome.
3. Para o Co-Dev encontrar e corrigir o problema, escreve /debug com o nome do teste que falha.

**Fluxo (por dentro)**

1. Python usa o debugpy do projecto (.venv ou venv) ou o do dxtutor; Go usa o dlv.
2. Uma excepção que ninguém apanha, um teste que falha ou um panic param o programa nessa linha; a caixa no painel desliga-o.

**Dicas**

- Se faltar o depurador, o dxtutor mostra o comando que o instala: copia-o para o terminal.

**Limites**

- O dxtutor não instala o debugpy nem o dlv.
- Um projecto Django corre-se com o RUN, não com o F5.
- Em Python, passar o rato não mostra uma property: lê-la correria código do teu programa.

<sub>Cobre: `f5:python-go`</sub>

### Ver o valor ao passar o rato

**Onde:** editor › rato parado sobre um nome, com o programa parado nesse ficheiro

Mostra o tipo e o valor da variável ou do campo debaixo do rato, com os primeiros campos se for uma estrutura.

**Como usar**

1. Põe um breakpoint, carrega em F5 e espera pela paragem.
2. Deixa o rato parado meio segundo sobre um nome, p.ex. `total`, ou sobre um campo, p.ex. `head` em `self.order.head`.

**Fluxo (por dentro)**

1. O valor lê-se no frame escolhido na pilha e aparece primeiro; a informação do servidor de linguagem junta-se por baixo quando chega.
2. Só se avaliam nomes e campos: uma chamada, uma macro ou texto não mostram valor, porque passar o rato não pode correr código do teu programa.

**Dicas**

- Escolhe outro frame na pilha para veres os valores de quem chamou a função.

**Limites**

- Precisa de uma sessão DAP (lldb-dap); com o gdb há só os valores no painel.
- Só no ficheiro do frame escolhido, e enquanto o programa está parado.

<sub>Cobre: `hover:value`</sub>

### Mudar o valor de uma variável

**Onde:** Run and Debug › Variables › «✎» na linha da variável, ou duplo clique nela

Muda o valor na memória do programa parado, para experimentares o que acontece sem recompilar.

**Como usar**

1. Com o programa parado, carrega em «✎» na linha da variável.
2. Escreve o valor e carrega em Enter; Esc deixa como estava.
3. Continua ou anda um passo: o programa segue com o valor novo.

**Fluxo (por dentro)**

1. O depurador recebe o valor (`setVariable`), e o painel, as watches e os valores no editor lêem-se outra vez. Um valor que o depurador recusa não muda nada, e um aviso diz porquê.

**Limites**

- Só valores simples (números, booleanos, caracteres): uma estrutura muda-se campo a campo.
- O ficheiro não muda: no próximo arranque o valor volta a ser o do código.
- Numa gravação (rr) não se muda nada: ela já aconteceu.

<sub>Cobre: `dbg-set`</sub>

### Recomeçar com o código de agora (Restart)

**Onde:** barra do depurador › Recomeçar · atalho › Ctrl+Shift+F5

Pára a sessão, volta a construir o mesmo programa ou teste e lança-o com os mesmos argumentos e breakpoints.

**Como usar**

1. Corrige o código durante a paragem.
2. Carrega em «Recomeçar».

**Fluxo (por dentro)**

1. Se o código não compila, o programa antigo não é lançado: o painel mostra o erro.
2. Um teste volta a ser escolhido pelo nome; se já não existir, o painel di-lo.

**Limites**

- Um executável que indicaste à mão é lançado como está: o dxtutor não sabe como se constrói.
- Numa gravação (rr), volta ao princípio da gravação.

<sub>Cobre: `tb:restart`</sub>

---

## Ainda sem notas

Acções da barra do editor que ainda não têm nota (a lista só encolhe):

- `tabs:startDebug`
