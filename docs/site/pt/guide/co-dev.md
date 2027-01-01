# Trabalhar com o Co-Dev

O Co-Dev é o assistente do dxtutor. Lê o projecto, escreve código no editor, corre comandos e testes, e explica o que fez. Abre a conversa com <kbd>Ctrl</kbd> <kbd>L</kbd>.

![Uma conversa com o Co-Dev ao lado do código](/img/codev-conversa.png)

## Pedir alguma coisa

Escreve o pedido e carrega em <kbd>Enter</kbd>. Um bom pedido diz o que queres e como se sabe que está feito:

> Acrescenta um filtro «só por fazer» à lista. Os testes têm de cobrir a lista vazia.

O ficheiro aberto vai como contexto; um clique na etiqueta dele tira-o. Para juntar mais:

| Queres juntar | Como |
|---|---|
| Um ficheiro ou uma pasta | Arrasta-o do explorador para a caixa |
| Um símbolo, um teste, uma issue, um commit ou um terminal | Escreve `@` |
| Um ficheiro do computador | Botão **+** |
| O código seleccionado | <kbd>Ctrl</kbd> <kbd>I</kbd> no editor |

Enquanto o Co-Dev trabalha podes continuar a escrever: a mensagem entra no trabalho em curso.

## Escolher o modo

O modo diz quanto o Co-Dev faz sem te perguntar. Muda-o no botão da caixa ou com <kbd>Shift</kbd> <kbd>Tab</kbd>.

| Modo | O que acontece |
|---|---|
| **Manual** | Pede aprovação antes de cada alteração e de cada comando |
| **Assistido** | Corre sozinho os comandos seguros; aceitas cada alteração no editor |
| **Plano** | Só lê o código e apresenta um plano antes de editar |
| **Auto** | Aprova o que passa a verificação de segurança e pára no que é arriscado |

![O menu dos modos, na caixa de escrita do Co-Dev](/img/modos.png)

Em qualquer modo, um comando destrutivo pede sempre a tua aprovação. Começa em **Assistido**.

### Quando o Auto não liga

Cada projecto tem um **harness**: o contrato que diz até onde os assistentes vão sozinhos. O de omissão, **Programação a pares**, tem o tecto em Assistido. Para usares o Auto:

1. Abre a paleta e escolhe **Equipa: Assistentes e harness**.
2. Aplica **Equipa cloud-native**, que tem o tecto em Auto.
3. Escolhe o modo Auto na caixa do Co-Dev.

![Os modelos de harness, cada um com o seu tecto de autonomia](/img/harness.png)

O harness fica em `.dxtutor/harness.toml` e entra no repositório com o código.

Mesmo com o Auto ligado, um projecto sem testes, sem lint ou sem git pede-te a decisão em cada bloco: não há como verificar o resultado sozinho.

### Primeiro o requisito, depois o código

Por omissão, o Co-Dev só muda código de produção para uma issue ou para um requisito. Quando o pedido ainda não tem nenhum, ele:

1. escreve o requisito em `docs/spec/requirements.md`, com critérios verificáveis;
2. pede-te para ligares a conversa a esse requisito;
3. escreve o código.

Testes e documentos não precisam disto. Para desligar a regra num projecto, abre **Projecto** e, nas definições, desmarca **Co-Dev guiado**.

## Os comandos com /

Escreve `/` no início da caixa para ver a lista.

| Comando | Para quê |
|---|---|
| `/plano` | Investigar e propor um plano antes de editar |
| `/spec` | Escrever os requisitos e as decisões antes do código |
| `/reverse` | Especificar o código que já existe |
| `/backlog` e `/project` | Criar as issues e o Project |
| `/debug` | Procurar a causa de um bug no depurador real |
| `/pricing` | Estimar o custo e o preço do software |
| `/workflow` | Desenhar a ordem em que os agentes trabalham neste projecto |
| `/reverter` | Repor os ficheiros como estavam antes de um pedido |
| `/retomar` | Continuar uma conversa anterior, na issue em que estava |
| `/compact` | Resumir uma conversa longa para libertar contexto. Com o Claude não muda nada: o servidor já o faz quando a conversa cresce |
| `/comandos` | Ver os comandos, hooks e servidores do projecto |

`/plano`, `/reverter`, `/retomar` e `/comandos` também têm nome em inglês: `/plan`, `/revert`, `/resume` e `/commands`. Os dois nomes funcionam nas duas línguas, e a lista mostra o da interface.

## Desfazer

- Num bloco que aceitaste, <kbd>Ctrl</kbd> <kbd>Z</kbd> desfaz.
- `/reverter` repõe os ficheiros como estavam antes de um pedido. Precisa de um repositório git, e a conversa fica.

## Ditar em vez de escrever

O microfone da caixa grava e transcreve com o whisper.cpp na tua máquina: o áudio não sai dela. No macOS instala-se com `brew install whisper-cpp ffmpeg`, mais um modelo. Se faltar alguma coisa, o microfone mostra os comandos para copiar. O ditado é na língua da interface; para outra, abre `/` e escolhe **Língua do ditado…**.

## A seguir

- [Rever as mudanças](./review-changes), bloco a bloco
- [Planear e especificar](./plan) antes do código
- [Todas as acções do Co-Dev](/pt/reference/actions/codev)
