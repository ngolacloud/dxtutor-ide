# Segurança e privacidade

## O que sai da tua máquina

| | Para onde vai |
|---|---|
| Pedidos ao Co-Dev com um serviço (Claude, OpenAI, Gemini) | Para esse fornecedor, com o código que o pedido precisa |
| Pedidos ao Co-Dev com o Ollama local | Ficam na máquina |
| Áudio do ditado | Fica na máquina |
| Procura de actualizações, extensões e cursos | GitHub e Open VSX |

Antes de cada pedido a um modelo, o IDE:

- **tira os segredos**: chaves de API, endereços com credenciais e os valores dos `.env` da pasta;
- **troca dados pessoais por marcadores**: emails, telefones, IBAN, cartões, NIF e BI. O modelo vê o marcador e a resposta volta a ter o valor verdadeiro, só na tua máquina.

A barra de estado conta quantos foram protegidos. A detecção é por padrões: não apanha um segredo que não se pareça com um.

## O que o Co-Dev pode fazer

- **Só trabalha nas pastas que autorizaste**, num diálogo do sistema.
- **Os comandos correm numa sandbox**, no macOS e no Linux com bubblewrap: escrevem no projecto, não vêem as tuas credenciais e ficam sem rede. Sair dela pede sempre a tua aprovação.
- **O que é arriscado pergunta sempre**, em todos os modos.
- **Fica registado**: as aprovações e o resultado vão para o registo de auditoria do projecto.

::: warning Sem sandbox
No Windows, e num Linux sem bubblewrap, os comandos do Co-Dev correm sem sandbox e a conversa avisa-te. Usa o modo Manual em código que não conheces.
:::

## Repositórios de outras pessoas

Os hooks, os servidores MCP e os comandos de linguagem que um repositório traz não arrancam até confiares neles. Lê-os em `/comandos` antes.

## Commits

O IDE procura segredos antes de cada commit. Vê [Controlo de versões](./git#gravar-um-commit).

Detalhes em [Protecção de dados](/pt/reference/actions/protect).
