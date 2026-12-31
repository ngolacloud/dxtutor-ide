# Editar código

## Abrir uma pasta

**Ficheiro › Abrir pasta** (<kbd>Ctrl</kbd> <kbd>O</kbd>) abre um projecto. Na primeira vez, o sistema pergunta se o dxtutor pode trabalhar nessa pasta; só as que autorizas ficam acessíveis. Também podes clonar um repositório ou criar um projecto a partir da página de boas-vindas.

O IDE grava sozinho enquanto escreves. O que o git ignora (`node_modules`, `target`…) não é carregado.

## Começar de um modelo

**Novo projecto…** cria um projecto completo, com testes, Dockerfile e CI, em Rust, Go, Node.js, FastAPI, Django, NestJS, Next.js, Laravel e outros.

![O diálogo Novo projecto, com um cartão por modelo](/img/novo-projecto.png)

Os cartões de **Prontos para deploy** trazem também o caminho até à produção. Vê [Novo projecto](/pt/reference/actions/newproject).

## Escrever

O editor fecha parênteses e aspas, indenta no <kbd>Enter</kbd> e completa enquanto escreves.

| Acção | Atalho |
|---|---|
| Abrir um ficheiro pelo nome | <kbd>Ctrl</kbd> <kbd>P</kbd> |
| Ir para uma linha | <kbd>Ctrl</kbd> <kbd>G</kbd> |
| Pedir sugestões | <kbd>Ctrl</kbd> <kbd>Espaço</kbd> |
| Comentar a linha | <kbd>Ctrl</kbd> <kbd>/</kbd> |
| Comentar um bloco | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>A</kbd> |
| Formatar o documento | <kbd>Shift</kbd> <kbd>Alt</kbd> <kbd>F</kbd> |
| Ir para o próximo problema | <kbd>F8</kbd> |
| Enviar a selecção ao Co-Dev | <kbd>Ctrl</kbd> <kbd>I</kbd> |

## Procurar no projecto

<kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>F</kbd> procura em todos os ficheiros e permite substituir.

## Uma pasta do explorador

O botão direito numa pasta abre o fluxo do projecto a partir dela: pedir ao Co-Dev, correr os testes, o lint ou o projecto, e abrir um terminal ali.
