# Multiple agents

You can have more than one Co-Dev working, and add other coding agents you already have installed.

## Several issues at the same time

Each issue you hand to Co-Dev has its own conversation. With more than one, the **Co-Devs** strip appears above the conversation, with the status, time and tokens of each one. A click shows that Co-Dev's conversation.

In a git repository, each additional Co-Dev works in a worktree: a copy of the project on its own branch. That way they do not touch the same files.

At the end, **Review & integrate** lets you merge the work into the main branch only when:

1. the required checks passed on that code;
2. the reviewer confirmed each acceptance criterion and found no serious defect;
3. someone approved the result.

When the reviewer finds serious defects, **Return to the Co-Dev** sends them back to be fixed. After two rounds the issue is blocked and waits for you. **Open issues** puts the other findings in the backlog, without duplicates.

You can turn the reviewer off for the project or for one sprint, with a reason. Then a person reads each change and approves it, and their name stays in the gate. On a team, it is never the issue's assignee.

See [Review and integrate](/reference/actions/integration).

## Other agent CLIs

Press **+ Agent**, above the conversation, or choose **Agents: Start an Agent…** in the command palette. Then say where you want to work with it:

| Where | What happens |
|---|---|
| **In the Co-Dev chat** | You talk to the agent in the Co-Dev panel, with hunk-by-hunk review. This is the option for agents that speak the Agent Client Protocol (ACP), such as Claude Code, Codex and Gemini CLI |
| In the open folder | The agent's program opens in a terminal, in a tab |
| In a new worktree | The same, in a copy of the project with its own branch |

Closing the tab of an agent in a terminal does not stop it.

::: warning They run by their own rules
An external agent is the vendor's program, with your account. It works outside the dxtutor sandbox, permissions and secret protection.
:::

## Co-Dev on your account

A Co-Dev conversation can run in an agent you already have installed, with your account and without an API key. The chat is the same: no other chat opens. The usage counts against your plan. It is experimental.

1. In **+ Agent**, choose the agent and **In the Co-Dev chat**. You can also choose it with the model button, in the composer.
2. Write your request in the conversation. On the first message, dxtutor shows the command it will run and asks for your approval.
3. If the agent asks you to sign in, its program opens in a terminal. Sign in there and send the message again.
4. Accept or reject in the editor each hunk it writes.

To go back to your model, choose it with the model button.

`/backlog`, `/project`, `/debug`, `/pricing` and architecture requests also run in this agent, without an API key:

- Backlog, Project and drawing proposals appear in dxtutor. They only count when you accept them.
- `/debug` uses the dxtutor debugger, where you can see it. Launching a program always asks you.
- The agent's program may also ask for its own permission before using these tools.

::: info What stays on the model with a key
The reviews that autonomy asks for on its own need a [connected model](./models), because at that moment nobody is there to approve the agent's command.
:::

## Know who needs you

- **Sessions** shows the projects, worktrees, conversations and agents in one place.
- **Needs you** gathers the pending questions, approvals and failures.
- <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>J</kbd> jumps to any of them.

## Agents on a schedule

A scheduled agent runs on its own, for example every night, and leaves the result for you to read. See [Scheduled agents](/reference/actions/schedules).
