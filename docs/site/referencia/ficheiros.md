# Ficheiros do projecto

O dxtutor lê a configuração da pasta `.dxtutor`, na raiz do projecto. Todos os ficheiros são opcionais.

| Ficheiro | Para quê |
|---|---|
| `commands/<nome>.md` | Um comando `/nome` do Co-Dev |
| `skills/<nome>/SKILL.md` | Instruções que o Co-Dev lê quando se aplicam |
| `agents/<nome>.md` | Um sub-agente do Co-Dev, só de leitura |
| `memory/*.md` | Memória do projecto, lida no início de cada conversa |
| `harness.toml` | O tecto de autonomia e as decisões que ficam com pessoas |
| `hooks.json` | Comandos antes e depois das ferramentas do Co-Dev |
| `mcp.json` | Servidores MCP |
| `sandbox.json` | Rede, domínios e pastas permitidos aos comandos do Co-Dev |
| `llm.json` | Política de modelos do projecto (só aperta a da organização) |
| `workspace.json` | Os projectos de uma pasta com vários |
| `run.json` | Como se corre o projecto |
| `lsp.json` | Servidores de linguagem |
| `deploy.json` | Ambientes e regras do deploy guiado |
| `metrics.json` e `slo.json` | A fonte de métricas e os objectivos do serviço |
| `team.json` | Quem aprova o quê na equipa |
| `backlog.json` | As issues que o `/backlog` propõe |
| `board.json` | O Project exportado |

Os que correm comandos (`hooks.json`, `mcp.json`) ou afrouxam a sandbox pedem a tua confiança antes de valerem.

## Para todos os teus projectos

A pasta `~/.config/dxtutor` guarda a tua configuração pessoal do Co-Dev: servidores MCP, comandos, skills e instruções. As conversas ficam em `~/.config/dxtutor/sessions`, fora dos repositórios.

## Sandbox

```json
{
  "network": "allowlist",
  "allowDomains": ["registry.npmjs.org", "pypi.org"]
}
```

Sem este ficheiro, os comandos do Co-Dev correm sem rede.
