# Depurar

O depurador pára o programa numa linha e mostra o valor de cada variável. Funciona com Rust, Python e Go.

![A vista Run and Debug](/img/depurar.png)

1. Põe um breakpoint: <kbd>F9</kbd>, ou um clique na margem da linha.
2. Carrega em <kbd>F5</kbd> e escolhe o programa ou o teste.
3. Quando parar, passa o rato por um nome para veres o valor.

| Acção | Atalho |
|---|---|
| Iniciar ou continuar | <kbd>F5</kbd> |
| Pôr ou tirar um breakpoint | <kbd>F9</kbd> |
| Passar por cima | <kbd>F10</kbd> |
| Entrar na função | <kbd>F11</kbd> |
| Sair da função | <kbd>Shift</kbd> <kbd>F11</kbd> |
| Correr até ao cursor | <kbd>Ctrl</kbd> <kbd>F10</kbd> |
| Recomeçar com o código de agora | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>F5</kbd> |
| Parar | <kbd>Shift</kbd> <kbd>F5</kbd> |

## Mudar um valor

Em **Variables**, faz duplo clique numa variável e escreve outro valor para experimentares uma hipótese sem mudar o código.

## Pedir ajuda ao Co-Dev

`/debug` seguido do sintoma, por exemplo `/debug o total do carrinho sai errado com 3 itens`. O Co-Dev reproduz o erro, prova a causa no depurador e propõe a correcção com um teste.

Se já tens o programa parado, **Co-Dev, investiga daqui** continua a partir da tua sessão.

::: info O que é preciso instalar
Rust usa o `lldb-dap`, Python o `debugpy` e Go o `dlv`. Se faltar um, o IDE mostra o comando que o instala.
:::

Detalhes em [Run and Debug](/pt/reference/actions/debug).
