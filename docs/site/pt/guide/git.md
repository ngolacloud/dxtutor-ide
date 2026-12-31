# Controlo de versões

A vista **Source Control** (<kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>G</kbd>) trabalha com o git da tua máquina: o que lá fazes é o mesmo que farias no terminal.

![A vista Source Control com as alterações do projecto](/img/git.png)

## Gravar um commit

1. Abre a vista e clica num ficheiro para ver as diferenças.
2. Escolhe o que entra no commit.
3. Escreve a mensagem, ou pede uma ao Co-Dev.
4. Carrega em **Commit**.

Antes de cada commit, o IDE procura chaves e palavras-passe no que vai entrar. Se encontrar alguma, pára e mostra onde está. Para o mesmo cuidado nos commits do terminal, corre **Protect: Install the Pre-commit Hook…** na paleta.

## Ramos

Muda de ramo na barra de estado ou com **Git: Mudar de ramo…**. O **Grafo de commits** mostra os ramos e as junções. Para quem usa gitflow, a paleta tem os comandos para iniciar e finalizar uma feature, um fix ou uma release.

Uma pasta sem repositório oferece criá-lo.

## Mais git

Estes comandos da paleta mostram o comando exacto e pedem a tua aprovação antes de mudar alguma coisa:

| Comando | Para quê |
|---|---|
| **Git: Rebase interactivo…** | Reordenar, juntar ou reescrever commits |
| **Git: Guardar as alterações num stash** | Pôr o trabalho de lado |
| **Git: Encontrar o commit que partiu um teste (bisect)…** | Procurar onde nasceu um erro |
| **Git: Criar pull request…** | Enviar o ramo e abrir o pull request, com o `gh` |
| **Git: Desfazer a última operação** | Voltar ao estado anterior |

## Um conflito

Quando um merge, um rebase ou um cherry-pick pára em conflitos, abre-se um separador com os dois lados de cada conflito.

1. Escolhe o lado certo em cada bloco, edita o resultado ou pede ajuda à IA.
2. Carrega em **Continuar**. O IDE procura segredos antes de gravar.
3. **Abortar** volta ao ponto de partida.

O mesmo separador abre em **Git: Resolver conflitos de merge**.
