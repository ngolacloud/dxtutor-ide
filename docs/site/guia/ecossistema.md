# Engenharia de software com IA

Um modelo de linguagem escreve código depressa. O que falta é saber se era o código certo, se funciona e quem o decidiu. O dxtutor IDE junta à volta do modelo o que responde a isso: requisitos, testes, revisão, regras e registo.

Esta página mostra como as peças trabalham juntas, do pedido à produção.

## A ideia em três frases

1. **O Co-Dev propõe e executa; tu decides.** O modo de autonomia diz até onde ele vai sozinho.
2. **Cada mudança tem uma razão e uma prova.** A razão é um requisito ou uma issue; a prova são testes e verificações que correram mesmo.
3. **O que se aprende fica no repositório.** Especificação, regras, memória e comandos são ficheiros do projecto, versionados com o código.

## As peças

| Peça | O que faz | Onde vive |
|---|---|---|
| **Editor** | Mostra o código e cada proposta do Co-Dev, bloco a bloco | A janela do IDE |
| **Co-Dev** | Lê o projecto, propõe, edita, corre comandos e testes | O painel à direita |
| **Modelo** | Dá a inteligência ao Co-Dev. Escolhes o fornecedor ou um modelo local | [Definições › Modelos](./modelos) |
| **Especificação** | Os requisitos com critérios (`RF-n`) e as decisões de arquitectura | `docs/spec` e `docs/adr` |
| **Project** | As issues, o quadro, as sprints e os relatórios | Na tua máquina; exporta-se para `.dxtutor/board.json` |
| **Studio** | O desenho dos serviços e das ligações entre eles | `.dxtutor/studio.json` e `.dxtutor/arch.json` |
| **Harness** | O contrato: o tecto de autonomia, os caminhos de cada assistente e o que só pessoas decidem | `.dxtutor/harness.toml` |
| **Ferramentas do projecto** | git, compilador, testes, depurador, contentores: as que já usas | A tua máquina |
| **Porta de integração** | Só deixa entrar o que foi verificado, revisto e aprovado | **Rever e integrar** |
| **Registo de auditoria** | Quem aprovou o quê, quando, e com que resultado | Na tua máquina |

O Co-Dev usa as mesmas ferramentas que tu: o mesmo git, os mesmos testes, o mesmo depurador. O que ele faz aparece nas mesmas vistas.

## O ciclo de trabalho

![O ciclo em oito passos: especificar, planear, desenhar, implementar, testar, rever, integrar e operar](/img/ciclo.svg)

| Passo | O que fazes | O que o Co-Dev faz | O que fica |
|---|---|---|---|
| **1. Especificar** | Dizes o que o produto é e respondes às perguntas | `/spec` escreve requisitos com critérios verificáveis. O que não sabe fica marcado como lacuna | `docs/spec`, `docs/adr` |
| **2. Planear** | Aceitas ou corriges as issues; escolhes o método | `/backlog` cria issues ligadas aos requisitos; `/project` cria o quadro | As issues no Project |
| **3. Desenhar** | Decides a arquitectura no Studio | Propõe por cima do desenho actual; só muda se aceitares | `.dxtutor/arch.json` |
| **4. Implementar** | Entregas uma issue e decides cada bloco no editor | Escreve só as linhas que mudam, dentro do âmbito da issue | O código e os commits |
| **5. Testar** | Lês o que falhou | Corre os testes, procura a causa no depurador e corrige | O histórico das corridas |
| **6. Rever** | Lês as diferenças e aprovas o comportamento | Um revisor independente confirma cada critério, com a prova | O veredicto, critério a critério |
| **7. Integrar** | Carregas em **Integrar**, ou abres um pull request | Nada, sem as três condições cumpridas | O ramo principal avança |
| **8. Operar** | Aprovas o plano e o deploy | Prepara e explica; não faz deploys sozinho | Os registos e as evidências |

O que aprendes a operar volta ao passo 1 como um requisito novo ou uma correcção.

Não precisas de usar tudo. Para uma correcção pequena, bastam os passos 4 a 6.

## Um exemplo, do princípio ao fim

Queres que a tua lista de tarefas mostre só as que faltam.

1. Escreves ao Co-Dev: `/spec` *a lista tem de poder mostrar só as tarefas por fazer*.
2. Ele pergunta o que falta saber e escreve o requisito:

   ```md
   ## RF-1 — Ver só o que falta fazer
   Critérios:
   - Dado uma lista com tarefas feitas, quando filtro, então só vejo as que faltam
   - Dado uma lista vazia, quando filtro, então vejo uma lista vazia
   ```

3. `/backlog` cria a issue `TAR-3`, ligada ao `RF-1`.
4. Abres a issue e carregas em **Trabalhar nisto com o Co-Dev**. Ele escreve primeiro um teste que falha e depois o código.
5. A proposta aparece no ficheiro: a linha antiga riscada, a nova por baixo. Aceitas.

   ![O Co-Dev propõe uma linha nova no editor e espera pela decisão](/img/interface.png)

6. Os testes passam. Em **Rever e integrar**, o revisor confirma os dois critérios e aponta os testes que os provam.
7. Registas a aprovação funcional e integras.

Daqui a seis meses, quem perguntar «porque é que esta linha existe?» encontra o commit, a issue, o requisito e quem o aprovou.

## Quem decide o quê

O modo de autonomia muda quanto o Co-Dev pergunta. Há decisões que nunca lhe passas por acidente:

| | Manual | Assistido | Auto |
|---|---|---|---|
| Ler o projecto | sozinho | sozinho | sozinho |
| Mudar código | perguntas uma a uma | aceitas no editor | aplica e verifica com testes |
| Correr um comando seguro | pergunta | sozinho | sozinho |
| Sair da sandbox ou apagar | **pergunta** | **pergunta** | **pergunta** |

O harness põe um tecto a isto por projecto. Há cinco modelos prontos:

| Modelo | Para quê | Tecto |
|---|---|---|
| **Estudo** | Aprender: escreves todas as linhas, os assistentes só explicam | Manual |
| **Programação a pares** | O dia-a-dia. É o de omissão | Assistido |
| **Equipa cloud-native** | Entregar issues inteiras a assistentes | Auto |
| **Sistemas críticos** | Código regulado ou sensível | Manual |
| **Módulo ERP (Odoo)** | Modelos, vistas, segurança e migrações com dono próprio | Assistido |

Aplica-se um na paleta, em **Equipa: Assistentes e harness**.

## O que impede um erro de chegar longe

Cada camada apanha o que a anterior deixou passar:

1. **Co-Dev guiado.** O código de produção só muda para uma issue ou um requisito.
2. **Âmbito.** Cada assistente só escreve nos caminhos dele; uma issue só mexe nos ficheiros dela.
3. **Sandbox.** Os comandos correm sem rede e sem ver as tuas credenciais, no macOS e no Linux com bubblewrap.
4. **Decisão no editor.** Vês cada bloco antes de ele valer, nos modos Manual e Assistido.
5. **Testes e lint.** São os do teu projecto, com o resultado real.
6. **Procura de segredos.** Corre antes de cada commit e de cada integração.
7. **Porta de integração.** Exige três condições para o código tal como está agora: verificações a passar, cada critério confirmado pelo revisor e aprovação de uma pessoa. Se o ramo andar, a revisão deixa de valer.
8. **Registo de auditoria.** Fica escrito quem aprovou.

E para voltar atrás: <kbd>Ctrl</kbd> <kbd>Z</kbd> num bloco, `/reverter` num pedido inteiro, **Git: Desfazer a última operação** numa operação do git.

## Sozinho ou em equipa

| Situação | Como o dxtutor ajuda |
|---|---|
| **Trabalhas sozinho** | O revisor independente lê o que escreveste com olhos novos |
| **Várias issues ao mesmo tempo** | Cada Co-Dev trabalha no seu ramo, numa worktree. Vê [Vários agentes](./varios-agentes) |
| **Duas pessoas no mesmo código** | [PairCode](./paircode): uma conduz, a outra navega |
| **Uma equipa** | O `.dxtutor` vai no repositório: todos têm as mesmas regras, comandos, skills e verificações |
| **CI** | `dxtutor-ide agent review` revê um ramo sem abrir a janela e pode comentar o pull request |
| **Uma organização** | O [gateway de IA](./modelos#o-gateway-da-tua-organizacao) obriga todos os pedidos a passar por ela |

## Boas práticas

- **Pede uma coisa de cada vez**, com o critério de «feito». Um pedido pequeno revê-se em minutos.
- **Lê o requisito antes do código.** É onde um mal-entendido sai mais barato.
- **Tem testes antes de subir a autonomia.** Sem testes, lint e git, o Auto pede-te a decisão em cada bloco, porque não há com que verificar.
- **Põe as regras no repositório.** O que repetes ao Co-Dev em cada conversa é uma [skill, um comando ou memória do projecto](./estender).
- **Não aceites o que não percebes.** **Explicar**, em cada bloco, diz porque foi proposto.
- **Aprende enquanto entregas.** **Por baixo do capô** e **Visualizar** mostram o que o código faz; o [Learning Track](./learning-track) ensina a linguagem.

## O que o dxtutor não faz por ti

- **Não garante que o modelo acerta.** Um modelo erra com confiança. As camadas acima reduzem o risco; a responsabilidade pelo que entra é tua.
- **Não inventa resultados.** Sem ferramenta instalada ou sem ligação, a vista diz o que falta.
- **Não envia nem integra sem ordem.** Um push, um merge ou um deploy precisa da tua aprovação ou de uma autorização tua, com prazo e âmbito, que podes revogar.
- **Não protege onde não chega.** No Windows os comandos do Co-Dev correm sem sandbox, e um agente externo num terminal segue as regras do fabricante. Vê [Segurança e privacidade](./seguranca).

## A seguir

- [O primeiro projecto](./primeiro-projecto): o ciclo em dez minutos, com vídeo.
- [Planear e especificar](./planear): os passos 1 a 3 em detalhe.
- [Tudo o que o dxtutor faz](./funcionalidades): a lista completa.
