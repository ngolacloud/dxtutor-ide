# A interface

Se já usaste o Visual Studio Code, vais reconhecer quase tudo. A diferença está à direita: a conversa com o Co-Dev faz parte da janela.

![A janela do dxtutor IDE com as nove zonas numeradas: barra de título, barra de actividade, barra lateral, separadores, editor, painel inferior, Co-Dev, caixa de escrita e barra de estado](/img/interface-zonas.png)

| N.º | Zona | Para que serve | Mostrar ou esconder |
|---|---|---|---|
| 1 | [Barra de título](#_1-barra-de-titulo) | Os menus, a pesquisa e os botões que arrumam a janela | |
| 2 | [Barra de actividade](#_2-barra-de-actividade) | Escolher a vista; a conta e a engrenagem estão ao fundo | Personalizar o layout |
| 3 | [Barra lateral](#_3-barra-lateral) | A vista escolhida: ficheiros, pesquisa, git, testes… | <kbd>Ctrl</kbd> <kbd>B</kbd> |
| 4 | [Separadores e acções do ficheiro](#_4-separadores-e-accoes-do-ficheiro) | O que tens aberto, e o que fazer com o ficheiro à vista | |
| 5 | [Editor](#_5-editor) | Escrever código e decidir as alterações do Co-Dev | |
| 6 | [Painel inferior](#_6-painel-inferior) | Terminal, problemas, testes, registos e serviços | <kbd>Ctrl</kbd> <kbd>J</kbd> |
| 7 | [Co-Dev](#_7-co-dev) | A conversa com o assistente | <kbd>Ctrl</kbd> <kbd>L</kbd> |
| 8 | [Caixa de escrita](#_8-caixa-de-escrita) | Pedir, juntar contexto, escolher o modelo e o modo | |
| 9 | [Barra de estado](#_9-barra-de-estado) | O estado do projecto num relance; quase tudo se carrega | Personalizar o layout |

Os nomes abaixo são os da interface em português. Passa o rato por cima de um ícone para veres o nome dele.

::: tip No macOS
Onde se lê <kbd>Ctrl</kbd>, <kbd>⌘</kbd> também serve.
:::

## 1. Barra de título

| Etiqueta | Para que serve | Como funciona |
|---|---|---|
| **Ficheiro**, **Editar**, **Ver**, **Executar**, **Co-Dev**, **Projecto**, **Par**, **Ajuda** | Os comandos arrumados por tema | Cada linha mostra o atalho dela |
| **dxtutor — ficheiros e comandos** | Abrir um ficheiro pelo nome | Um clique ou <kbd>Ctrl</kbd> <kbd>P</kbd>. Escreve `>` para procurar um comando e `:` para ir a uma linha |
| **Pesquisar** (a lupa) | O mesmo que a caixa | Só aparece quando a caixa não cabe na janela |
| **Personalizar o layout…** | Escolher as zonas e onde ficam | Vê [Arrumar a janela](#arrumar-a-janela) |
| **Mostrar/ocultar barra lateral** e **painel** | Ganhar espaço para o código | O ícone fica cheio com a zona à vista |
| **Painel do Co-Dev** | Mostrar ou esconder a conversa | A conversa continua, mesmo escondida |

No Linux e no Windows, os botões de minimizar, maximizar e fechar ficam à direita. No macOS são os do sistema, e os menus estão na barra de menus do ecrã.

### O que há em cada menu

| Menu | O que encontras |
|---|---|
| **Ficheiro** | Novo projecto, abrir e fechar pastas, recentes, novo ficheiro, guardar, preferências |
| **Editar** | Anular e refazer, procurar e substituir nos ficheiros, ir para uma linha ou um problema, enviar a selecção ao Co-Dev |
| **Ver** | As vistas, os painéis, o zoom, o modo Zen e o layout |
| **Executar** | Correr, depurar, visualizar, correr os testes, deploy e ambientes |
| **Co-Dev** | Explicar, rever, nova conversa, modelo, modos, gestor de missões |
| **Projecto** | Quadro, arquitectura, equipa e harness, grafo de commits, gitflow, percurso de aprendizagem |
| **Par** | Abrir, entrar e terminar uma sessão [PairCode](./paircode), pedir e dar o controlo |
| **Ajuda** | A página de boas-vindas e os guias, a documentação com pesquisa, as dicas, os atalhos, as actualizações e a versão |

## 2. Barra de actividade

Um clique num ícone abre a vista dele na barra lateral. **Projecto** e **Studio** abrem num separador do editor, porque precisam de mais espaço.

| Etiqueta | Para que serve | Atalho | Saber mais |
|---|---|---|---|
| **Explorer** | Os ficheiros do projecto | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>E</kbd> | [Menu do explorador](/pt/reference/actions/explorer-menu) |
| **Pesquisa** | Procurar e substituir em todos os ficheiros | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>F</kbd> | [Editar](./edit) |
| **Source Control** | Ver o que mudou, fazer commits e gerir ramos | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>G</kbd> | [Git](./git) |
| **Executar e depurar** | Parar o programa numa linha e ver as variáveis | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>D</kbd> | [Depurar](./debug) |
| **Explorador remoto** | Hosts SSH, contentores e volumes | | [Explorador remoto](#explorador-remoto) |
| **Extensões** | Instalar temas, linguagens e snippets do VS Code | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>X</kbd> | [Linguagens](./languages#extensoes-do-vs-code) |
| **Testes** | Correr os testes e ver os que falham | | [Testes](./tests) |
| **Co-Dev** | A equipa de assistentes, o que o Co-Dev sabe do projecto e os pontos de restauro | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>A</kbd> | [Co-Dev](./co-dev) |
| **Sessões e worktrees** | Os projectos, as conversas e os agentes num só sítio | | [Vários agentes](./multiple-agents) |
| **Tarefas** | As issues do projecto, ao lado do código | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>T</kbd> | [Quadro Tasks](/pt/reference/actions/board) |
| **Projecto** | O backlog, o quadro, as sprints e os relatórios | | [Project](./project) |
| **Studio** | Desenhar os serviços e as tecnologias do projecto | | [Planear](./plan) |
| **Infra e ambientes** | O que corre na máquina e os ambientes do projecto | | [Ops](./ops) |
| **Percurso de aprendizagem** | Os cursos, com lições e exercícios avaliados | | [Learning Track](./learning-track) |
| **Conta** (ao fundo) | O teu utilizador, a identidade do git, o estado dos fornecedores e o uso | | [Ligar um modelo](./models) |
| **Gerir** (a engrenagem) | O menu das definições, dos temas e das actualizações | <kbd>Ctrl</kbd> <kbd>,</kbd> abre logo as Definições | [A engrenagem](#a-engrenagem) |

Um número em cima de um ícone conta o que lá tens à espera, como os ficheiros alterados no Source Control. Um clique no ícone da vista aberta recolhe a barra lateral. Numa janela baixa, as vistas que não cabem ficam no **…**.

### A engrenagem

Abre um menu com a paleta de comandos, as Definições, as extensões, os atalhos de teclado, os temas, o layout e **Procurar actualizações…**.

![O menu da engrenagem, ao fundo da barra de actividade](/img/engrenagem.png)

As **Definições** têm cinco categorias:

| Categoria | O que lá está |
|---|---|
| **Geral** | A língua e as cores da aplicação |
| **Modelos** | Os fornecedores, as chaves e o modelo de cada papel |
| **Co-Dev** | A autonomia e o que cada modo decide sozinho |
| **Agentes** | Os agentes de outros fabricantes que tens instalados |
| **Atalhos** | Todos os atalhos de teclado |

## 3. Barra lateral

Mostra a vista que escolheste na barra de actividade.

### Explorer

| Etiqueta | Para que serve | Como funciona |
|---|---|---|
| **Novo ficheiro**, **Nova pasta**, **Actualizar**, **Recolher pastas** | Mexer na árvore de ficheiros | São os ícones do cabeçalho |
| **Projectos** | Abrir ficheiros | Um clique abre o ficheiro; o botão direito mostra as acções. A letra à direita é o estado no git (`U` é um ficheiro novo) |
| **Estrutura** | Ver as funções e os tipos do ficheiro aberto | Um clique vai até à linha |
| **Histórico** | Ver as versões do ficheiro aberto | Está fechado; um clique abre-o |

Arrasta um ficheiro ou uma pasta para a caixa de escrita e o Co-Dev recebe-o como contexto.

### Pesquisa

Escreve o texto e os resultados aparecem por ficheiro. Um clique abre a linha. Podes substituir em todos os ficheiros.

### Source Control

![A vista Source Control: o ramo, a mensagem, as alterações, os ramos e os commits](/img/git.png)

De cima para baixo:

| Parte | Para que serve |
|---|---|
| **O cartão do ramo** | O ramo, a distância ao remoto e os botões de fetch, pull e push |
| **Mensagem de commit** | Escreves a mensagem, ou a estrela pede uma ao Co-Dev |
| **Commit em…** | Grava o commit no ramo que o botão diz |
| **Alterações** | Os ficheiros mudados e as linhas de cada um. Um clique abre as diferenças |
| **Gitflow — próximo passo** | O que falta para fechar o ramo |
| **Ramos** e **Commits** | Mudar de ramo e ver a história |

### Executar e depurar

Tem os botões **Começar a depurar**, **Anexar…** e **Depurar um teste…**, a lista dos breakpoints e as excepções em que o programa deve parar. Com o programa parado, mostra as variáveis, a pilha e os threads.

### Explorador remoto

![O Explorador remoto com os contentores e os volumes do projecto](/img/explorador-remoto.png)

| Parte | Para que serve | Como funciona |
|---|---|---|
| **SSH** | Os hosts do teu `~/.ssh/config` | Um clique abre um terminal no host. Escreve `utilizador@host` para juntar outro |
| **Contentores** | Os do Docker ou do Podman | O ponto verde diz que está a correr; o ícone abre um terminal lá dentro |
| **Volumes** | Os volumes do mesmo motor | Só leitura |

Sem ligação ao motor de contentores, o botão **Ligar** faz a ligação. O IDE ainda não abre pastas de uma máquina remota.

### Testes

Mostra os runners encontrados, com botões para correr tudo, só o que mudou ou a cobertura. **Vigiar** repete os testes quando um ficheiro muda. Por baixo ficam os resultados e o histórico.

### Co-Dev

| Parte | Para que serve |
|---|---|
| **Equipa** | Os assistentes e os caminhos em que cada um pode escrever |
| **Backlog** e **Studio** | Atalhos para o trabalho e para o desenho |
| **Checkpoints** | Os pontos a que podes voltar |
| **Modelo por papel** | Que modelo planeia, programa, revê e decide |

### Sessões, Tarefas, Infra e Percurso

- **Sessões e worktrees** lista cada projecto, os ramos dele e o que lá está a correr.
- **Tarefas** mostra as issues do quadro por estado, para as abrires sem sair do código.
- **Infra e ambientes** mostra o que corre, os ambientes e o que falta para entregar.
- **Percurso de aprendizagem** mostra as unidades do curso e o teu progresso.

## 4. Separadores e acções do ficheiro

Cada ficheiro, quadro ou página abre num separador. Por baixo estão o caminho do ficheiro e as acções para ele:

| Etiqueta | Para que serve | Atalho |
|---|---|---|
| **Explicar** | O Co-Dev explica o ficheiro ou a selecção | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>E</kbd> |
| **Rever** | O Co-Dev procura problemas no código | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>R</kbd> |
| **Depurar** | Correr com o depurador | <kbd>F5</kbd> |
| **Executar** | Correr o projecto | <kbd>Ctrl</kbd> <kbd>F5</kbd> |
| **Visualizar** | Ver a execução passo a passo | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>V</kbd> |
| **Por baixo do capô** | Ver o que acontece por dentro quando o código corre | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>U</kbd> |

Detalhes em [Explain e Code review](/pt/reference/actions/codereview).

## 5. Editor

| Parte | Para que serve | Como funciona |
|---|---|---|
| **Números das linhas** | Marcar onde o programa pára | Um clique, ou <kbd>F9</kbd>, põe e tira um breakpoint |
| **Código** | Escrever | As alterações são gravadas enquanto escreves |
| **Blocos do Co-Dev** | Decidir cada alteração que ele propõe | Aparecem no próprio ficheiro: aceitas ou recusas cada um. Vê [Rever as mudanças](./review-changes) |
| **Minimapa** | Ver o ficheiro inteiro em miniatura | É a coluna à direita do código |

<kbd>Ctrl</kbd> <kbd>I</kbd> manda o código seleccionado para a conversa.

## 6. Painel inferior

| Etiqueta | Para que serve | Como funciona |
|---|---|---|
| **Problemas** | Os erros e os avisos do projecto | Um clique vai até à linha. O número é o total |
| **Saída** | Os registos do IDE, por canal | Escolhe o canal para saberes o que uma parte do IDE fez |
| **Terminal** | A tua shell, na pasta do projecto | <kbd>Ctrl</kbd> <kbd>&#96;</kbd>. Os ícones à direita criam, dividem, terminam e limpam terminais |
| **Serviços** | As portas em escuta e o Compose do projecto | **Pré-visualizar** abre a página ao lado do código |
| **Assistente de depuração** | Ajuda para uma falha | Mostra o que falhou e o que podes fazer |
| **Testes** | A corrida dos testes, ao vivo | Aparece quando corres testes |
| **Run log** | A saída do projecto a correr | Aparece quando corres o projecto |

## 7. Co-Dev

| Etiqueta | Para que serve | Como funciona |
|---|---|---|
| **Abrir no centro** | Ler uma conversa comprida | Passa a conversa para um separador do editor |
| **Gestor de missões** | Voltar a um ponto de restauro e ver o uso estimado de cada fornecedor | Abre num separador |
| **Nova conversa** | Começar um assunto novo | A conversa anterior fica guardada; `/retomar` volta a ela |
| **+ Agente** | Pôr outro agente a trabalhar | **No chat do Co-Dev** conversa com ele aqui mesmo. As outras opções abrem o programa dele num terminal |
| **A conversa** | Ler as respostas e o que foi feito | Cada ferramenta que o Co-Dev usa é um cartão. As perguntas e as aprovações aparecem aqui, com botões |
| **pausar**, **parar**, **registo** | Mandar no trabalho em curso | Só aparecem enquanto o Co-Dev trabalha |

O agente da tua conta usa esta mesma conversa: não há um segundo chat. Vê [O Co-Dev na tua conta](./multiple-agents#o-co-dev-na-tua-conta).

## 8. Caixa de escrita

| Etiqueta | Para que serve | Como funciona |
|---|---|---|
| **@ ficheiro** | O ficheiro aberto vai como contexto | Um clique liga e desliga |
| **Pede ao Co-Dev…** | Escrever o pedido | <kbd>Enter</kbd> envia. Escreve `@` para juntar contexto |
| **Ditar (voz)** | Falar em vez de escrever | O texto aparece na caixa, para o corrigires antes de enviar |
| **Anexar e contexto** (+) | Juntar ficheiros, imagens e outro contexto | Escolhe na lista |
| **Acções** (/) | Os comandos, como `/plano` | A lista filtra enquanto escreves |
| **Assistente da conversa** | Escolher quem responde | Cada assistente tem o seu papel |
| **Mapa de agentes** | Ver quem está a trabalhar agora | Abre o mapa |
| **Modelo** | Escolher o modelo ou um agente da tua conta | Mostra também o esforço, quando o modelo o tem |
| **Modo** | Quanto o Co-Dev faz sem perguntar | **Manual**, **Assistido**, **Plano** ou **Auto**; <kbd>Shift</kbd> <kbd>Tab</kbd> muda. Vê [Escolher o modo](./co-dev#escolher-o-modo) |
| **Enviar** / **Parar** | Começar ou parar o trabalho | É o mesmo botão |

## 9. Barra de estado

| Etiqueta | Para que serve | Um clique |
|---|---|---|
| **Ligação** (o canto esquerdo) | Contentores, dev container e Kubernetes. Fica azul dentro de um dev container | Abre a Infra |
| **Ramo** | O ramo do git em que estás | Muda de ramo |
| **0↓ 1↑** | Quantos commits tens por receber e por enviar, desde o último fetch | Abre o Source Control |
| **Problemas** | Quantos erros e avisos há | Abre os Problemas |
| **▶ Executar** | Correr o projecto e saber se está a correr | Corre-o, ou mostra o que corre |
| **Testes** | O resultado da última corrida | Abre os Testes |
| **Ln, Col** | Onde está o cursor | Vai a uma linha |
| **Espaços** e **UTF-8** | A indentação e a codificação do ficheiro | |
| **Linguagem** | A linguagem do ficheiro aberto | |
| **ctx** | Quanto da memória do modelo a conversa já ocupa | Abre o gestor de missões |
| **Modelo da conversa** | O fornecedor em uso | Escolhe outro |
| **Co-Dev: modo** | O modo de autonomia | Passa ao modo seguinte |
| **Versão** | A versão do IDE | |
| **Notificações** (o sino) | Os avisos que já passaram | Mostra a lista |

Algumas só aparecem quando há o que mostrar, e numa janela estreita as menos usadas escondem-se.

## A página de boas-vindas

Sem pasta aberta, o IDE mostra os pontos de partida, as pastas recentes e guias passo a passo.

![A página de boas-vindas](/img/boas-vindas.png)

Volta a ela pela paleta, em **Ajuda: Bem-vindo**.

## A paleta de comandos

Tudo o que o IDE faz está na paleta. Abre-a com <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>P</kbd> ou <kbd>F1</kbd> e escreve parte do nome.

![A paleta de comandos aberta por cima do editor](/img/paleta.png)

- <kbd>Ctrl</kbd> <kbd>P</kbd> abre um ficheiro pelo nome.
- <kbd>Ctrl</kbd> <kbd>G</kbd> vai a uma linha.
- <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>J</kbd> salta para uma conversa, um agente, um separador, uma worktree ou um projecto.

## Arrumar a janela

O ícone da moldura, na barra de título, abre **Personalizar o layout**: escolhes as barras visíveis, o lado da barra lateral, o alinhamento do painel e os modos Zen e ecrã inteiro. As escolhas ficam guardadas nesta máquina. **Repor o layout por omissão** desfaz tudo.

Detalhes em [Layout](/pt/reference/actions/layout).

## Tema e língua

Em **Definições** (<kbd>Ctrl</kbd> <kbd>,</kbd>) escolhes a língua, português ou inglês, e o tema: **Grafite laranja**, o de origem, **Papel claro**, **Slate índigo** ou **VS Code escuro**. Os temas também estão na engrenagem e na paleta.
