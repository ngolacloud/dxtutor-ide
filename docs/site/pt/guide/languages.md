# Linguagens

O realce de sintaxe funciona sem instalar nada. Para erros ao vivo, ir para a definição, mudar nomes e completar com tipos, o editor usa o servidor de linguagem de cada ficheiro: rust-analyzer, typescript-language-server, pyright, gopls, jdtls e outros.

## Instalar o servidor que falta

Ao abrires um ficheiro sem servidor, uma faixa no topo diz qual falta e como se instala.

1. Escolhe a maneira de instalar.
2. Carrega em **Instalar** e confirma o comando exacto.
3. O servidor arranca no ficheiro aberto, sem reiniciar o IDE.

A instalação fica na pasta do dxtutor, não no teu sistema. Com `apt` ou Homebrew, o IDE só mostra o comando: copia-o, corre-o e carrega em **Verificar outra vez**.

Sem servidor, continuas a ter o completar por palavras, os comentários e uma formatação simples.

## Mudar a configuração

| Para quem | Ficheiro | Como abrir (paleta) |
|---|---|---|
| Para ti | `lsp.json` | LSP: Open User Language Server Settings |
| Para o projecto | `.dxtutor/lsp.json` | LSP: Open Project Language Server Settings |

Um comando pedido pelo projecto só corre depois de o aprovares.

## Extensões do VS Code

Na vista **Extensões** instalas pacotes do [Open VSX](https://open-vsx.org) ou um ficheiro `.vsix`.

::: warning O que uma extensão pode fazer aqui
O dxtutor aplica o que a extensão declara: temas, snippets, gramáticas e linguagens. O código JavaScript da extensão nunca corre, por isso uma extensão que dependa dele não funciona.
:::

Detalhes em [Servidores de linguagem](/pt/reference/actions/lsp).
