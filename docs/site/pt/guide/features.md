# Tudo o que o dxtutor faz

A lista completa, por área. Cada linha diz o que a funcionalidade faz e onde a encontras. Os comandos em **negrito** com dois pontos, como **Git: Push**, estão na paleta (<kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>P</kbd>).

## Editor

| Funcionalidade | O que faz | Onde |
|---|---|---|
| Abrir, clonar ou criar um projecto | Trabalha em pastas reais do disco e grava enquanto escreves | [Boas-vindas](./interface#a-pagina-de-boas-vindas), menu **Ficheiro** |
| Novo projecto | Cria um projecto completo, com testes, Dockerfile e CI, a partir de um modelo | [**Ficheiro: Novo projecto…**](./edit#comecar-de-um-modelo) |
| Realce e escrita assistida | Realce de sintaxe, pares, aspas, indentação e comentários | [Editor](./edit#escrever) |
| Servidores de linguagem | Erros ao vivo, definição, renomear, completar, hierarquia de tipos | [Linguagens](./languages) |
| Procurar e substituir | Em todos os ficheiros da pasta | Vista **Pesquisa** |
| Estrutura e histórico | Os símbolos e as versões do ficheiro aberto | Vista **Explorer** |
| Extensões do VS Code | Temas, gramáticas, snippets e linguagens. O código delas não corre | [Vista **Extensões**](./languages#extensoes-do-vs-code) |
| Comentários de linha | Anotas uma linha e envias a nota ao Co-Dev | [Margem do editor](./review-changes#comentar-uma-linha-do-codigo) |

## Perceber o código

| Funcionalidade | O que faz | Onde |
|---|---|---|
| Explicar | Explica o ficheiro ou a selecção | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>E</kbd> |
| Rever | Dá uma pontuação, problemas e correcções que podes aplicar | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>R</kbd> |
| Por baixo do capô | Mostra as fases do compilador, o plano de uma query, as camadas de uma imagem | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>U</kbd> |
| Visualizar | Mostra a memória e a pilha enquanto um programa pequeno em Rust corre, passo a passo | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>V</kbd> |
| Mapa de entrada | Ajuda a entrar num projecto que não conheces | **Projecto: Mapa de entrada no projecto** |
| Dependências | Mostra as desactualizadas e as vulneráveis | **Projecto: Dependências…** |

## Co-Dev

| Funcionalidade | O que faz | Onde |
|---|---|---|
| Conversa com o projecto | Lê, escreve, corre comandos e testes, e explica | [Painel do Co-Dev](./co-dev) |
| Escrita no editor | Cada alteração aparece no ficheiro, bloco a bloco, para aceitares ou recusares | [Rever as mudanças](./review-changes) |
| Modos de autonomia | Manual, Assistido, Plano e Auto | [Caixa de escrita](./co-dev#escolher-o-modo) |
| Contexto com `@` | Junta ficheiros, símbolos, testes, issues, commits, terminais e imagens | [Caixa de escrita](./co-dev#pedir-alguma-coisa) |
| Comandos com `/` | `/plano`, `/spec`, `/reverse`, `/backlog`, `/project`, `/debug`, `/pricing`, `/reverter`… | [Os comandos](./co-dev#os-comandos-com) |
| Workflow dos agentes | Desenha a ordem do trabalho, por tipo de issue, a partir de um pedido | `/workflow`, [Separador do workflow](/pt/reference/actions/workflow) |
| Equipa de assistentes | Arquitecto, Backend, Base de dados, Frontend, QA, Plataforma e Tutor, cada um com os seus caminhos | **Equipa: Assistentes e harness** |
| Ditado | Transcreve a tua voz na tua máquina | [Microfone](./co-dev#ditar-em-vez-de-escrever) |
| Pontos de restauro | Repõe os ficheiros como estavam | `/reverter`, **Gestor de missões** |
| Leitura da web e browser | Lê documentação e experimenta a tua app num browser isolado | A pedido, na conversa |
| Comandos, skills, memória, hooks, MCP e plugins | Ensinam ao Co-Dev as regras do projecto | [Estender](./extend) |
| Sem janela | Corre o Co-Dev em scripts e em CI: `dxtutor-ide agent -p "…"` | Terminal |

## Modelos

| Funcionalidade | O que faz | Onde |
|---|---|---|
| Fornecedores | Claude, OpenAI, Gemini e Ollama local | [Ligar um modelo](./models) |
| Modelo por papel | Um modelo para planear, outro para programar, outro para rever | **Definições › Modelos** |
| A tua conta | O Co-Dev corre num agente que já tens instalado. É experimental | [Vários agentes](./multiple-agents#o-co-dev-na-tua-conta) |
| Gateway da organização | Obriga todos os pedidos a passar por ela | [Gateway](./models#o-gateway-da-tua-organizacao) |
| Custo e qualidade dos agentes | Tokens, custo, certos à primeira e retrabalho, por agente e modelo | [Separador dos custos](/pt/reference/actions/costs) |
| Custo e desempenho | O esforço, os limites por turno e o que se guarda da saída, com três perfis | **Definições › Custo e desempenho** |
| Quotas e custo | O que já gastaste e o que resta, quando o fornecedor o diz | [Barra de estado](/pt/reference/actions/quota) |

## Vários agentes

| Funcionalidade | O que faz | Onde |
|---|---|---|
| Vários Co-Devs | Uma issue por Co-Dev, cada um na sua worktree | [Vários agentes](./multiple-agents) |
| Agentes externos | Claude Code, Codex, Gemini CLI e outros, no chat ou num terminal | **+ Agente** |
| Sessões | Os projectos, as conversas e os agentes num só sítio | Vista **Sessões e worktrees** |
| Precisa de ti | As perguntas, aprovações e falhas à espera | **Precisa de ti: Mostrar o que precisa de ti** |
| Agendados | Um agente a horas certas, só de leitura por omissão | **Agentes: Agentes agendados…** |
| Saltar para… | Vai a uma conversa, um agente, uma worktree ou um projecto | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>J</kbd> |

## Planear

| Funcionalidade | O que faz | Onde |
|---|---|---|
| Especificação | Requisitos com critérios e decisões de arquitectura | [`/spec`, `/reverse`](./plan) |
| Project | Issues, quadro, backlog, sprints e releases | [Vista **Projecto**](./project) |
| Métodos | Kanban, Scrum, XP ou Scrum + XP, com as regras de cada um | **Projecto › Definições** |
| Plano paralelo | Reparte a sprint por vários Co-Devs sem que mexam nos mesmos ficheiros | **Projecto › Planeamento** |
| Relatórios | Burndown, velocidade, tempos e avisos para quem gere | **Projecto: Relatórios** |
| Studio | Desenha os serviços e as tecnologias, e gera o esqueleto e o backlog | [Studio](./plan#desenhar-a-arquitectura) |

## Git

| Funcionalidade | O que faz | Onde |
|---|---|---|
| Alterações e commits | Escolhes o que entra; a IA pode escrever a mensagem ou compor os commits | [Vista **Source Control**](./git) |
| Grafo de commits | Ramos, junções, etiquetas e comparações | **Git: Grafo de commits** |
| Histórico | Quem mudou cada linha, e porquê | **Git: Histórico do ficheiro** |
| Conflitos | Resolves lado a lado, com ajuda da IA se quiseres | **Git: Resolver conflitos de merge** |
| Rebase, stash, bisect e worktrees | Com o comando exacto à vista antes de correr | Comandos **Git:** |
| Gitflow | Inicia e finaliza feature, fix e release | Comandos **Gitflow:** |
| Pull requests | Cria, lista e revê, com o `gh` instalado | **Git: Criar pull request…**, **Git: Launchpad** |
| Rever e integrar | Só deixa entrar o que passou as três condições | [Rever e integrar](/pt/reference/actions/integration) |

## Correr, depurar e testar

| Funcionalidade | O que faz | Onde |
|---|---|---|
| Executar | Corre o projecto como ele próprio define | [<kbd>Ctrl</kbd> <kbd>R</kbd>](./run) |
| Terminal | A tua shell, com vários terminais e divisão | <kbd>Ctrl</kbd> <kbd>&#96;</kbd> |
| Pré-visualização | A página do teu servidor ao lado do código | [**Pré-visualização: Abrir Localhost…**](./run#ver-a-pagina-ao-lado-do-codigo) |
| Depurador | Breakpoints, variáveis e passos em Rust, Python e Go | [<kbd>F5</kbd>](./debug) |
| Testes | Descobre, corre e guarda o histórico; mede a cobertura e corre benchmarks | [Vista **Testes**](./tests) |

## Infra e operação

| Funcionalidade | O que faz | Onde |
|---|---|---|
| Explorador remoto | Hosts SSH, contentores e volumes, com um terminal em cada um | [Vista **Explorador remoto**](./interface#explorador-remoto) |
| Infra | O que corre, os ambientes e o que falta para entregar | [Vista **Infra e ambientes**](./ops) |
| Ops | Plano de infra-estrutura, desvios, segurança, Kubernetes, cloud e runbooks | **Ops: Plano de IaC, Kubernetes e cloud** |
| Platform | A tua fila, revisão de PR de infra e incidentes | Comandos **Platform:** |
| Deploy guiado | Leva uma versão a staging ou produção em oito passos | [**Deploy: Deploy guiado…**](./ops#deploy-guiado) |
| Vault | Segredos e credenciais que expiram | **Vault: Segredos…** |

## Aprender e trabalhar a dois

| Funcionalidade | O que faz | Onde |
|---|---|---|
| Learning Track | 18 cursos com lições interactivas e exercícios avaliados | [Learning Track](./learning-track) |
| PairCode | Duas pessoas no mesmo projecto, com terminal partilhado e videochamada | [PairCode](./paircode) |

## Segurança

| Funcionalidade | O que faz | Onde |
|---|---|---|
| Protecção de dados | Tira segredos e troca dados pessoais por marcadores antes de cada pedido a um modelo | [Automática](./security) |
| Sandbox | Isola os comandos do Co-Dev | [macOS e Linux](./security#o-que-o-co-dev-pode-fazer) |
| Procura de segredos | Antes de cada commit, e também no terminal com o hook | **Protecção: Instalar o hook de pre-commit…** |
| Aprovações e auditoria | Mostra o comando exacto e regista a decisão | Automáticas |

## Os limites de cada uma

A [referência de acções](/pt/reference/actions/) diz, para cada botão e comando, como se usa, o que faz por dentro e o que não faz.
