# Extend Co-Dev

What you teach Co-Dev lives in the project, in the `.dxtutor` folder, and serves the whole team. `/commands` shows what exists and what is waiting for your trust.

## A command of your own

Create `.dxtutor/commands/<name>.md`. The text is the request and `$ARGUMENTS` receives what you type after the command:

```md
Review the accessibility of the $ARGUMENTS component: contrast, keyboard focus and alternative text.
Propose the fixes in the editor.
```

Saved as `accessibility.md`, you use it with `/accessibility src/Button.tsx`.

## A skill

A skill is a set of instructions that Co-Dev reads when they apply. Create `.dxtutor/skills/<name>/SKILL.md`:

```md
---
name: migrations
description: How database migrations are written in this project
---

Each migration has an up step and a down step. Never drop a column in the same release where you stop using it.
```

## Project memory

The `.dxtutor/memory/*.md` files are read at the start of each conversation. Co-Dev also reads the project's `AGENTS.md` and `CLAUDE.md`.

## MCP servers

An MCP server gives Co-Dev new tools. Declare it in `.dxtutor/mcp.json`:

```json
{
  "mcpServers": {
    "docs": { "command": "npx", "args": ["-y", "your-mcp-server"] }
  }
}
```

For all your projects, use `~/.config/dxtutor/mcp.json`.

## Hooks

`.dxtutor/hooks.json` runs commands at certain moments, such as before a tool or at the end of an answer. A hook can refuse an action or force it to ask.

::: warning Trust
The project's hooks and MCP servers run commands written in the repository. They only start after you trust them in `/commands`, and they ask for trust again if the file changes.
:::

## Plugins

A plugin brings together skills, commands and agents made by other people. You install it in the **Co-Dev run › Plugins** tab.
