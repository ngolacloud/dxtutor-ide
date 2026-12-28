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

Uma pasta sem repositório oferece `git init`.

## Um conflito

Se um merge der conflito, o IDE desfaz a junção e explica como a resolver no terminal. O teu trabalho fica como estava.
