# Planear e especificar

Para uma mudança pequena, pede-a directamente. Para um projecto novo, uma mudança grande ou trabalho em equipa, pede primeiro o plano.

## Um plano antes de editar

Escreve `/plano` e o que queres, ou escolhe o modo **Plano**. O Co-Dev investiga só com leitura e apresenta os passos. Nada muda até aprovares.

## Da ideia às issues

1. **`/spec`** seguido do que o produto é, por exemplo `/spec uma loja online para lojas pequenas`. O Co-Dev pergunta o que só tu sabes: público, moeda, dados pessoais, onde vai correr. Depois escreve os requisitos e as decisões em `docs/spec` e `docs/adr`.
2. Lê e corrige os ficheiros. O que ficou por responder aparece como lacuna, nunca como palpite.
3. **`/backlog`** transforma os requisitos em issues, cada uma ligada ao requisito que implementa.
4. **`/project`** cria o [quadro](./project) com essas issues.

A especificação fica no projecto e revê-se como código. A vista **Spec** do Project mostra os requisitos e as issues que os cobrem.

## Um projecto que já existe

`/reverse` lê o código e escreve a especificação do que ele faz hoje. Serve para entrar num projecto que não conheces ou para preparar uma reescrita.

## Quanto custa

`/pricing` estima o custo de construir e manter o software e ajuda a definir um preço.

Todos os passos e limites estão na [referência do Co-Dev](/referencia/accoes/codev).
