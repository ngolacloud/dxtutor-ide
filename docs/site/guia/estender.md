# Estender o Co-Dev

O que ensinas ao Co-Dev vive no projecto, na pasta `.dxtutor`, e serve a equipa toda. `/comandos` mostra o que existe e o que espera pela tua confiança.

## Um comando teu

Cria `.dxtutor/commands/<nome>.md`. O texto é o pedido e `$ARGUMENTS` recebe o que escreveres a seguir ao comando:

```md
Revê a acessibilidade do componente $ARGUMENTS: contraste, foco do teclado e textos alternativos.
Propõe as correcções no editor.
```

Guardado como `acessibilidade.md`, usa-se com `/acessibilidade src/Botao.tsx`.

## Uma skill

Uma skill são instruções que o Co-Dev lê quando se aplicam. Cria `.dxtutor/skills/<nome>/SKILL.md`:

```md
---
name: migracoes
description: Como se escrevem as migrações da base de dados deste projecto
---

Cada migração tem o passo de avançar e o de desfazer. Nunca apagues uma coluna na mesma versão em que deixas de a usar.
```

## Memória do projecto

Os ficheiros `.dxtutor/memory/*.md` são lidos no início de cada conversa. O Co-Dev lê também o `AGENTS.md` e o `CLAUDE.md` do projecto.

## Servidores MCP

Um servidor MCP dá ferramentas novas ao Co-Dev. Declara-o em `.dxtutor/mcp.json`:

```json
{
  "mcpServers": {
    "docs": { "command": "npx", "args": ["-y", "o-teu-servidor-mcp"] }
  }
}
```

Para os teus projectos todos, usa `~/.config/dxtutor/mcp.json`.

## Hooks

O `.dxtutor/hooks.json` corre comandos em momentos certos, como antes de uma ferramenta ou no fim de uma resposta. Um hook pode recusar uma acção ou obrigar a perguntar.

::: warning Confiança
Hooks e servidores MCP do projecto correm comandos escritos no repositório. Só arrancam depois de confiares neles em `/comandos`, e voltam a pedir confiança se o ficheiro mudar.
:::

## Plugins

Um plugin junta skills, comandos e agentes feitos por outras pessoas. Instala-se no separador **Co-Dev run › Plugins**.
