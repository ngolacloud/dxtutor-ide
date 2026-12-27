# Resolução de problemas

## O Co-Dev responde mas não mexe nos ficheiros

O cartão na conversa diz a razão e traz o botão que a resolve. As mais comuns:

- **O modelo não usa ferramentas.** Escolhe outro. No Ollama, o `qwen3.5:9b` funciona.
- **Não há pasta aberta** e o pedido não é de um projecto novo. Abre uma pasta.

## O Co-Dev está lento com um modelo local

A velocidade depende da memória e da placa gráfica. Fecha outras aplicações pesadas, experimenta um modelo mais pequeno e divide o pedido em partes.

## Um comando do Co-Dev falha sem rede

Os comandos correm numa sandbox sem rede. Aprova o pedido para o correr fora dela, ou autoriza os domínios no [`sandbox.json`](./ficheiros#sandbox).

## «Permissão negada» ao abrir uma pasta

Só as pastas que autorizaste ficam acessíveis. Abre-a com **Abrir pasta** e aceita no diálogo do sistema.

## Não aparecem erros nem sugestões no código

Falta o servidor de linguagem. Carrega em **Instalar** na faixa do topo do ficheiro, ou vê o estado em **LSP: Show Running Language Servers**.

## A janela abre vazia, no Linux

Uma cache de tipos de letra incompatível bloqueia o arranque. Refaz a cache e abre o IDE outra vez:

```bash
mv ~/.cache/fontconfig ~/.cache/fontconfig.bak && fc-cache -r
```

## O microfone não transcreve

Clica nele: se faltar um programa, mostra os comandos para copiar. No macOS, confirma também a permissão do microfone nas Definições do Sistema. Evita a língua automática, que erra em frases curtas.

## Pedir ajuda

Abre uma [issue no GitHub](https://github.com/ngolacloud/dxtutor-ide/issues) com a versão, o sistema e os passos que levam ao problema. Não incluas chaves nem código privado.
