# Everything dxtutor does

The full list, by area. Each line says what the feature does and where you find it. The commands in **bold** with a colon, such as **Git: Push**, are in the command palette (<kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>P</kbd>).

## Editor

| Feature | What it does | Where |
|---|---|---|
| Open, clone or create a project | Works on real folders on disk and saves as you type | [Welcome](./interface#the-welcome-page), **File** menu |
| New project | Creates a complete project, with tests, Dockerfile and CI, from a template | [**File: New Project…**](./edit#start-from-a-template) |
| Highlighting and assisted writing | Syntax highlighting, brackets, quotes, indentation and comments | [Editor](./edit#write) |
| Language servers | Live errors, go to definition, rename, completion, type hierarchy | [Languages](./languages) |
| Find and replace | Across all files in the folder | **Search** view |
| Outline and timeline | The symbols and the versions of the open file | **Explorer** view |
| VS Code extensions | Themes, grammars, snippets and languages. Their code does not run | [**Extensions** view](./languages#vs-code-extensions) |
| Line comments | You annotate a line and send the note to Co-Dev | [Editor margin](./review-changes#comment-on-a-line-of-code) |

## Understand the code

| Feature | What it does | Where |
|---|---|---|
| Explain | Explains the file or the selection | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>E</kbd> |
| Code review | Gives a score, problems and fixes you can apply | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>R</kbd> |
| Under the hood | Shows the compiler phases, the plan of a query, the layers of an image | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>U</kbd> |
| Visualize | Shows memory and the stack while a small Rust program runs, step by step | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>V</kbd> |
| Onboarding map | Helps you get into a project you do not know | **Project: Onboarding Map** |
| Dependencies | Shows the outdated and the vulnerable ones | **Project: Dependencies (outdated and vulnerable)** |

## Co-Dev

| Feature | What it does | Where |
|---|---|---|
| Conversation with the project | Reads, writes, runs commands and tests, and explains | [Co-Dev panel](./co-dev) |
| Writing in the editor | Each change appears in the file, hunk by hunk, for you to accept or reject | [Review changes](./review-changes) |
| Autonomy modes | Manual, Assisted, Plan and Auto | [Composer](./co-dev#choose-the-mode) |
| Context with `@` | Adds files, symbols, tests, issues, commits, terminals and images | [Composer](./co-dev#ask-for-something) |
| Commands with `/` | `/plan`, `/spec`, `/reverse`, `/backlog`, `/project`, `/debug`, `/pricing`, `/revert`… | [The commands](./co-dev#the-commands) |
| Workflow of the agents | Draws the order of the work, by kind of issue, from a request | `/workflow`, [Workflow tab](/reference/actions/workflow) |
| Team of assistants | Architect, Backend, Database, Frontend, QA, Platform and Tutor, each with its own paths | **Team: Assistants and harness** |
| Dictation | Transcribes your voice on your machine | [Microphone](./co-dev#dictate-instead-of-typing) |
| Restore points | Puts the files back as they were | `/revert`, **Mission manager** |
| Web reading and browser | Reads documentation and tries your app in an isolated browser | On request, in the conversation |
| Commands, skills, memory, hooks, MCP and plugins | Teach Co-Dev the rules of the project | [Extend](./extend) |
| Headless | Runs Co-Dev in scripts and in CI: `dxtutor-ide agent -p "…"` | Terminal |

## Models

| Feature | What it does | Where |
|---|---|---|
| Providers | Claude, OpenAI, Gemini and local Ollama | [Connect a model](./models) |
| Model per role | One model to plan, another to code, another to review | **Settings › Models** |
| Your account | Co-Dev runs on an agent you already have installed. It is experimental | [Multiple agents](./multiple-agents#co-dev-on-your-account) |
| Organization gateway | Makes every request go through it | [Gateway](./models#your-organization-s-gateway) |
| Cost and quality of the agents | Tokens, cost, right first time and rework, by agent and model | [Costs tab](/reference/actions/costs) |
| Cost and performance | Effort, limits per turn and how much of the output is kept, with three profiles | **Settings › Cost and performance** |
| Quotas and cost | What you have spent and what is left, when the provider says | [Status bar](/reference/actions/quota) |

## Multiple agents

| Feature | What it does | Where |
|---|---|---|
| Multiple Co-Devs | One issue per Co-Dev, each in its own worktree | [Multiple agents](./multiple-agents) |
| External agents | Claude Code, Codex, Gemini CLI and others, in the chat or in a terminal | **+ Agent** |
| Sessions | Projects, conversations and agents in one place | **Sessions and worktrees** view |
| Needs you | The questions, approvals and failures that are waiting | **Inbox: Show What Needs You** |
| Scheduled | An agent at set times, read-only by default | **Agents: Scheduled Agents…** |
| Jump to… | Goes to a conversation, an agent, a worktree or a project | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>J</kbd> |

## Plan

| Feature | What it does | Where |
|---|---|---|
| Specification | Requirements with criteria and architecture decisions | [`/spec`, `/reverse`](./plan) |
| Project | Issues, board, backlog, sprints and releases | [**Project** view](./project) |
| Methods | Kanban, Scrum, XP or Scrum + XP, with the rules of each | **Project › Settings** |
| Parallel plan | Splits the sprint among several Co-Devs without them touching the same files | **Project › Planning** |
| Reports | Burndown, velocity, times and warnings for whoever manages | **Project: Reports** |
| Studio | Designs the services and technologies, and generates the skeleton and the backlog | [Studio](./plan#design-the-architecture) |

## Git

| Feature | What it does | Where |
|---|---|---|
| Changes and commits | You choose what goes in; AI can write the message or compose the commits | [**Source Control** view](./git) |
| Commit graph | Branches, merges, tags and comparisons | **Git: Commit graph** |
| History | Who changed each line, and why | **Git: File History** |
| Conflicts | You resolve them side by side, with AI help if you want | **Git: Resolve Merge Conflicts** |
| Rebase, stash, bisect and worktrees | With the exact command in view before it runs | **Git:** commands |
| Gitflow | Starts and finishes feature, fix and release | **Gitflow:** commands |
| Pull requests | Creates, lists and reviews, with `gh` installed | **Git: Create Pull Request…**, **Git: Launchpad (pull requests)** |
| Review & integrate | Lets in only what passed the three conditions | [Review & integrate](/reference/actions/integration) |

## Run, debug and test

| Feature | What it does | Where |
|---|---|---|
| Run | Runs the project as the project itself defines | [<kbd>Ctrl</kbd> <kbd>R</kbd>](./run) |
| Terminal | Your shell, with multiple terminals and splits | <kbd>Ctrl</kbd> <kbd>&#96;</kbd> |
| Preview | Your server's page next to the code | [**Preview: Open Localhost…**](./run#see-the-page-next-to-the-code) |
| Debugger | Breakpoints, variables and stepping in Rust, Python and Go | [<kbd>F5</kbd>](./debug) |
| Tests | Discovers, runs and keeps the history; measures coverage and runs benchmarks | [**Testing** view](./tests) |

## Infrastructure and operations

| Feature | What it does | Where |
|---|---|---|
| Remote Explorer | SSH hosts, containers and volumes, with a terminal in each one | [**Remote Explorer** view](./interface#remote-explorer) |
| Infra | What is running, the environments and what is left to ship | [**Infra and environments** view](./ops) |
| Ops | Infrastructure plan, drift, security, Kubernetes, cloud and runbooks | **Ops: IaC Plan, Kubernetes and Cloud** |
| Platform | Your queue, infrastructure PR review and incidents | **Platform:** commands |
| Guided deploy | Takes a release to staging or production in eight steps | [**Deploy: Guided Deploy to Staging or Production**](./ops#guided-deploy) |
| Vault | Secrets and credentials that expire | **Vault: Secrets, Sign-in and Dynamic Credentials** |

## Learn and work in pairs

| Feature | What it does | Where |
|---|---|---|
| Learning Track | 18 courses with interactive lessons and graded exercises | [Learning Track](./learning-track) |
| PairCode | Two people on the same project, with a shared terminal and video call | [PairCode](./paircode) |

## Security

| Feature | What it does | Where |
|---|---|---|
| Data protection | Removes secrets and swaps personal data for placeholders before each request to a model | [Automatic](./security) |
| Sandbox | Isolates Co-Dev's commands | [macOS and Linux](./security#what-co-dev-can-do) |
| Secret scan | Before every commit, and also in the terminal with the hook | **Protect: Install the Pre-commit Hook…** |
| Approvals and audit | Shows the exact command and records the decision | Automatic |

## The limits of each one

The [action reference](/reference/actions/) says, for each button and command, how to use it, what it does inside and what it does not do.
