# Rever as mudanças

O Co-Dev escreve no próprio editor. As linhas que saem aparecem riscadas, as que entram escrevem-se no sítio delas. Nos modos Manual e Assistido, nada fica no ficheiro sem o aceitares.

![Um bloco proposto pelo Co-Dev no editor, à espera de decisão](/img/rever-blocos.png)

## Aceitar ou rejeitar

Cada bloco tem a sua barra:

- **Aceitar** escreve o bloco no ficheiro.
- **Rejeitar** deixa o código como estava. Os outros blocos não se perdem.
- **Explicar** pergunta ao Co-Dev porque o propôs.

Com vários blocos, **Próximo bloco** leva-te ao seguinte. Na conversa, **Aceitar todas** e **Rejeitar todas** decidem de uma vez.

O editor acompanha a escrita. Se te afastares para ler outra parte, ele espera; **Voltar ao Co-Dev** retoma. A velocidade da escrita muda-se no menu `/`, em **Velocidade de escrita no editor**.

::: info No modo Auto
As mudanças aplicam-se sem esperar por ti e os testes correm no fim. Para isso o projecto precisa de um comando de testes ou de lint e de um repositório git. Enquanto não os tem, como num projecto acabado de criar, revês cada bloco também no modo Auto.
:::

## Ver tudo o que um pedido mudou

No fim da resposta, **Ver diferenças** abre todos os ficheiros alterados ao lado do editor. Passa o ponteiro numa linha para deixares um comentário, que vai para a caixa do Co-Dev com o código a que se refere.

## Comentar uma linha do código

Passa o ponteiro na margem de uma linha, escreve o comentário e junta-o à conversa. Podes juntar vários antes de enviar o pedido.

## Pedir uma revisão

| Acção | Atalho | Para quê |
|---|---|---|
| **Explicar** | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>E</kbd> | Perceber o ficheiro, ou só a selecção |
| **Rever** | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>R</kbd> | Pontuação, problemas e sugestões de correcção |
| **Por baixo do capô** | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>U</kbd> | Ver o que o compilador ou a base de dados fazem com o ficheiro |

As sugestões passam pela mesma revisão por blocos. Detalhes em [Explain e Code review](/pt/reference/actions/codereview).
