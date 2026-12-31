/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const AGENTS_NOTES_EN: FeatureText = {
  id: "agents",
  title: "External agents: other coding CLIs next to Co-Dev",
  summary:
    "Run Claude Code, Codex CLI, Gemini CLI, Aider or OpenCode in a dxtutor terminal: in the open folder or in a git worktree just for that agent, on a new branch. The \"Agents\" strip, above the Co-Dev conversation, shows each one with its status and how long it has been running. The agent is the vendor's program, with your account: it runs outside dxtutor's policy, sandbox and redaction, and the approval dialog says so.",
  updated: "2026-12-22",
  actions: [
    {
      key: "agents:start",
      title: "Start an agent",
      where: ["\"Agents\" strip › + Agent", "command palette › Agents: Start an Agent…"],
      what: "You choose the agent (installed ones say where they are; the others, how to install them) and where it works: in the open folder, as in your terminal, or in a new worktree, on an `agent/<agent>-<n>` branch of its own, apart from your files and from the Co-Devs' worktrees. The agent opens in an editor tab, with its terminal.",
      howTo: [
        "Open the project folder and, in the command palette, choose \"Agents: Start an Agent…\".",
        "Choose the agent (for example, \"Claude Code\").",
        "Choose \"In a new worktree\" for it to work on a branch of its own, or \"In the open folder\".",
        "In a worktree, choose where the new branch starts: the current branch, another local branch (to stack work on top of it), a remote branch or a tag.",
        "Confirm in the dialog: it shows the git commands for the worktree, what the worktree receives from your setup (links and copies), the folder and the program that will run.",
        "Talk to the agent in the tab that opens, as in the terminal.",
      ],
      flow: [
        "`agents_detect` looks for the catalog CLIs (`agents::CATALOG`, in Rust) in the login shell PATH; the UI never sends a command line, only the agent id.",
        "With a worktree: `agents_worktree_plan` picks the first `<agent>-<n>` whose worktree and `agent/<agent>-<n>` branch do not exist (an old branch is never reused) and gives the exact commands; `agents_worktree_create` runs only the approved ones. The worktree is at `app_local_data_dir/agent-worktrees/<repo>/<name>`, outside the project folder.",
        "The starting point comes from `git_refs`; the plan resolves it to the exact commit (`from`), and the same `from` goes into `agents_worktree_create`: if the branch moved in the meantime, the plan is no longer the approved one and nothing runs.",
        "The repository setup (Worktrees: Configure Setup…) enters the plan: each link and copy is a line of the approved command, and what is left out appears with the reason.",
        "Approval uses the shared dialog; each start goes to the audit log (`agents.start`, source `ide`, feature `agents`) before and with the result. Without audit it does not run.",
        "`agents_spawn` launches the program in a PTY with the login shell environment; the output is masked as it arrives (as in an interactive terminal) and the exit code arrives through `pty://exit`.",
      ],
      tips: [
        "Several agents can run at the same time, each in its own worktree, without overwriting each other's files.",
        "Closing the tab does not stop the agent: open it again from the strip or with \"Agents: Show Running Agents\".",
      ],
      limits: [
        "Desktop app only, with a folder open. A worktree needs a git repository with at least one commit.",
        "The agent uses its own credentials and rules: dxtutor does not decide what it may do, does not redact its requests and does not put it in the sandbox.",
        "The \"quiet\" status is inferred from silence in the terminal: it may be waiting for you or thinking; the CLIs do not say which.",
      ],
    },
    {
      key: "agents:stop",
      title: "Stop an agent and clean up the worktree",
      where: ["\"Agents\" strip › ■ (stop), ✕ (remove from the list), Clean up"],
      what: "■ ends the agent. A finished agent stays in the strip with its exit code until you remove it (✕). The worktree of an agent that no longer runs appears dashed with \"Clean up\": it removes the worktree if it has no uncommitted changes (the branch stays, for you to review or merge).",
      howTo: [
        "Click ■ on the agent's card to stop it.",
        "Review what it did on its branch (Source Control, or `git log agent/<name>`).",
        "Click \"Clean up\" on the worktree and confirm the `git worktree remove` command.",
      ],
      flow: [
        "Stopping kills the PTY process (`pty_kill`).",
        "`agents_worktree_remove` without a command returns the plan (the exact command and the uncommitted files); with the approved command it runs it, never with `--force`. Audited as `agents.worktree.remove` before and with the result.",
      ],
      tips: ["With uncommitted changes, the worktree stays and the notice says which files."],
      limits: ["dxtutor does not merge or publish the agent's branch: that is up to you."],
    },
    {
      key: "agents:start",
      title: "Chat with an agent in the Co-Dev chat (ACP)",
      where: ["\"Agents\" strip › + Agent › the agent › In the Co-Dev chat", "command palette › Agents: Start an Agent… › the agent › In the Co-Dev chat"],
      what: "Agents that speak the Agent Client Protocol (Gemini CLI, OpenCode, and Claude Code and Codex through the `claude-agent-acp` and `codex-acp` adapters) use the Co-Dev conversation: no other chat or tab opens. The Co-Dev panel now runs on the agent you chose, and each file it writes reaches the editor as change blocks (hunks): only what you accept goes to disk.",
      howTo: [
        "Open the project folder and click \"+ Agent\".",
        "Choose the agent and then \"In the Co-Dev chat\". The model chip now says \"<agent> · your account\" and the cursor is in the composer.",
        "Write the request and send it. On the first message, confirm in the dialog the exact program that will run.",
        "When the agent writes a file, the editor opens it with the hunks: accept or reject each one.",
        "If the agent asks for a permission, answer with \"Allow\" or \"Deny\" in the conversation.",
      ],
      flow: [
        "The choice calls `services.codev.useAccount`: it turns on the \"Allow the agents of my account\" switch (`dx2.codevAcp`), sets the agent as the engine (`dx2.codevEngine`) and starts a new conversation if the open one runs on another engine. Nothing runs yet.",
        "`agents_detect` says, per agent, the ACP entry point (`agents::AcpSpec`, in Rust) and where it is in the login shell PATH; the dialog shows that line and `agents_acp_start` runs only if it is the approved one.",
        "The start goes to the audit log (`agents.acp.start`) before and with the result; without audit it does not run.",
        "The client (`tutor_agent::acp`) speaks JSON-RPC over the agent's stdin/stdout and announces `fs.readTextFile`/`fs.writeTextFile` without a terminal: the agent asks dxtutor to read and write. Reads and writes outside the conversation folder are refused.",
        "Each `fs/write_text_file` is compared with disk as hunks (the same `HunkTracker` as Co-Dev), announced in the `acp://event` event, drawn by the same editor review and decided hunk by hunk (`agents_acp_review`); only the accepted ones are written. The agent receives an error when not everything was accepted, so it reads the file again.",
        "The reason for each write is what the agent said before it; it appears in the review.",
        "An agent that writes the files itself (the Claude Code adapter does this) is put in the mode that asks before each edit; the permission request carries the diff, which becomes the same hunk review. All accepted authorizes the edit; one rejected hunk rejects it entirely. When it finishes, dxtutor checks that the file ended up as you accepted it.",
        "The other permission requests (`session/request_permission`) go to the person (`agents_acp_permission`); dxtutor never answers \"always\" for them.",
      ],
      tips: [
        "Stopping the conversation rejects what was still waiting for you (hunks and permissions).",
        "If the agent's adapter is not installed yet, the \"In the Co-Dev chat\" row says so, and when you send the first request dxtutor offers to install it.",
        "To go back to your model, choose it in the model chip.",
      ],
      limits: [
        "What the agent runs in its own shell (tests, scripts, `sed`) does NOT go through the editor: it can change files. The first notice of the conversation says so.",
        "If the agent's own settings let it edit without asking, the edit goes straight to disk: the conversation only says so afterwards, with the file.",
        "While Co-Dev is working you cannot switch agents: stop it or wait for it to finish.",
        "Desktop app only. Aider does not speak ACP: it runs only in a terminal.",
      ],
    },
    {
      key: "codev:acp-auth-again",
      title: "Sign in to your account on an ACP agent",
      where: ["Co-Dev conversation, when the agent asks you to sign in", "Settings › Agents › Sign in…"],
      what: "When the agent says you need to sign in to your account, on opening or in the middle of the conversation, Co-Dev shows its words and opens the vendor's own program in a dxtutor terminal. You sign in there, in its flow, and send the message again. dxtutor never signs in for you and never reads your account's tokens.",
      howTo: [
        "Send the request. If the agent asks you to sign in, confirm in the dialog the command of its program.",
        "In the terminal that opens, sign in to your account (in Claude Code, write /login; in Gemini CLI, choose \"Login with Google\"; in Codex, follow the codex login link).",
        "Go back to the conversation and send the message again.",
      ],
      flow: [
        "The ACP client (`tutor_agent::acp`) reads the `authMethods` from `initialize`. An `auth_required` error (code −32000), or an error with the words of a program asking for sign-in (\"Authentication required\", \"Please run /login\", \"Invalid API key\", \"401 Unauthorized\"), comes back as `ACP_AUTH_REQUIRED:`. `acp_host` adds the agent, its words and the ways to sign in.",
        "On startup, the \"who does this role\" list lets you sign in, use another agent or the model with a key (`application/role-choice.ts`). In the middle of the conversation, `acp-engine` shows the request and opens the sign-in; the conversation stays.",
        "dxtutor never calls the agent's `authenticate`: sign-in always happens in the vendor's program.",
        "Sign-in runs the catalog line (`agents::login_command`: `claude`, `gemini`, `codex login`, `opencode auth login`) in a terminal, through `agents_spawn` with `login`. The backend runs it only if it is the approved line. It goes to the audit log (`agents.login`) before and with the result; without audit it does not run.",
      ],
      tips: ["What the agent does afterwards counts on your own plan, not on dxtutor's."],
      limits: [
        "dxtutor does not know whether the sign-in worked: the agent says so, in the next message.",
        "Aider does not speak ACP, so it has no such sign-in.",
      ],
    },
    {
      key: "agents:cfg-refresh",
      title: "Set up the agents (install, sign in, test, model)",
      where: ["Settings › Agents"],
      what: "Shows each agent that dxtutor can use through the Agent Client Protocol (Claude Code, Codex, Antigravity, Gemini CLI, OpenCode, Copilot, Qwen Code, Mistral Vibe and goose) and its state: not installed, adapter missing, installed, sign-in needed, ready or did not answer. From here you install, sign in to the account, test the connection and choose the model.",
      howTo: [
        "Open the project folder and then Settings, in the Agents category.",
        "On an agent that is not installed, read the vendor's command and click \"Install …\". Confirm in the dialog; the installation runs in a visible terminal.",
        "If the state is \"sign-in needed\", click \"Sign in…\" and sign in to the vendor's program, in the terminal.",
        "Click \"Test connection\". If it works, the state changes to \"ready\" and the models the agent offers appear.",
        "Choose the model. It applies to new sessions.",
        "For an agent that is not in the list, under \"Another agent\" write a name and the program with its arguments, click \"Add…\" and confirm the line in the dialog.",
      ],
      flow: [
        "`agents_detect` gives the catalog with the install command, the official page and what is missing to run it; `agents_check` asks for the version and, when the vendor has a command for that, whether you are signed in. Only the exit code is read.",
        "`agents_acp_test` runs the line in view, does `initialize`, `auth/status` if the agent has it, and opens an empty session in a temporary folder. No request goes to the model. Audited as `agents.acp.test`.",
        "`agents_install` runs only the approved line, and only if it is the catalog one, in your home folder. Audited as `agents.install`, before and with the result.",
        "`agents_options_save` keeps the choices in a file of yours, outside the project. Each new session applies them; the one the agent no longer accepts is reported in the conversation and it runs with its own.",
        "`agents_own_save` first says the exact line, with the program path, and saves the agent only if that is the one you approved. It is kept in the same file of yours; `agents_own_remove` forgets it. Audited as `agents.own.add` and `agents.own.remove`.",
      ],
      tips: [
        "With a personal Google account (free, AI Pro or AI Ultra), use Antigravity CLI. Gemini CLI is for Gemini Code Assist Standard or Enterprise licenses and for paid API keys.",
        "Claude Code and Codex need two installations: the program and the protocol adapter.",
      ],
      limits: [
        "Without an open folder you only see the state: installing, signing in and testing are recorded in the project's audit log.",
        "\"Installed\" means the program does not say whether you are signed in. The test may open the session and the agent may ask you to sign in only on the first request.",
        "In an agent of your own, no argument can contain spaces or look like a key, and dxtutor does not install it or ask it for its version.",
        "You do not choose the agent's mode: it always asks before editing, so that the changes reach the editor as hunks.",
      ],
    },
  ],
};
