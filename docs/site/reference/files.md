# Project files

dxtutor reads its configuration from the `.dxtutor` folder, at the root of the project. All files are optional.

| File | What it is for |
|---|---|
| `commands/<name>.md` | A Co-Dev `/name` command |
| `skills/<name>/SKILL.md` | Instructions Co-Dev reads when they apply |
| `agents/<name>.md` | A Co-Dev sub-agent, read-only |
| `memory/*.md` | Project memory, read at the start of each conversation |
| `harness.toml` | The autonomy ceiling and the decisions that stay with people |
| `hooks.json` | Commands before and after Co-Dev's tools |
| `mcp.json` | MCP servers |
| `sandbox.json` | Network, domains and folders allowed to Co-Dev commands |
| `llm.json` | The project's model policy (it only tightens the organization's) |
| `workspace.json` | The projects in a folder with several |
| `run.json` | How the project is run |
| `lsp.json` | Language servers |
| `deploy.json` | Environments and rules of the guided deploy |
| `metrics.json` and `slo.json` | The metrics source and the service objectives |
| `team.json` | Who approves what in the team |
| `backlog.json` | The issues that `/backlog` proposes |
| `board.json` | The exported Project |

Those that run commands (`hooks.json`, `mcp.json`) or loosen the sandbox ask for your trust before they take effect.

## For all your projects

The `~/.config/dxtutor` folder keeps your personal Co-Dev configuration: MCP servers, commands, skills and instructions. Conversations are stored in `~/.config/dxtutor/sessions`, outside the repositories.

## Sandbox

```json
{
  "network": "allowlist",
  "allowDomains": ["registry.npmjs.org", "pypi.org"]
}
```

Without this file, Co-Dev commands run without a network.
