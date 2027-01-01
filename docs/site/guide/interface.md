# The interface

If you have used Visual Studio Code, you will recognize almost everything. The difference is on the right: the conversation with Co-Dev is part of the window.

![The dxtutor IDE window with its nine areas numbered: title bar, activity bar, sidebar, tabs, editor, bottom panel, Co-Dev, composer and status bar](/img/en/interface-zonas.png)

| No. | Area | What it is for | Show or hide |
|---|---|---|---|
| 1 | [Title bar](#_1-title-bar) | The menus, the search box and the buttons that arrange the window | |
| 2 | [Activity bar](#_2-activity-bar) | Choose the view; the account and the gear are at the bottom | Customize Layout |
| 3 | [Sidebar](#_3-sidebar) | The chosen view: files, search, git, tests… | <kbd>Ctrl</kbd> <kbd>B</kbd> |
| 4 | [Tabs and file actions](#_4-tabs-and-file-actions) | What you have open, and what to do with the file in view | |
| 5 | [Editor](#_5-editor) | Write code and decide on Co-Dev's changes | |
| 6 | [Bottom panel](#_6-bottom-panel) | Terminal, problems, tests, logs and services | <kbd>Ctrl</kbd> <kbd>J</kbd> |
| 7 | [Co-Dev](#_7-co-dev) | The conversation with the assistant | <kbd>Ctrl</kbd> <kbd>L</kbd> |
| 8 | [Composer](#_8-composer) | Ask, add context, choose the model and the mode | |
| 9 | [Status bar](#_9-status-bar) | The state of the project at a glance; almost everything is clickable | Customize Layout |

The names below are the ones in the English interface. Hover over an icon to see its name.

::: tip On macOS
Where you read <kbd>Ctrl</kbd>, <kbd>⌘</kbd> also works.
:::

## 1. Title bar

| Label | What it is for | How it works |
|---|---|---|
| **File**, **Edit**, **View**, **Run**, **Co-Dev**, **Project**, **Pair**, **Help** | The commands, arranged by topic | Each line shows its shortcut |
| **dxtutor — files and commands** | Open a file by name | One click or <kbd>Ctrl</kbd> <kbd>P</kbd>. Type `>` to search for a command and `:` to go to a line |
| **Search** (the magnifying glass) | The same as the box | Appears only when the box does not fit in the window |
| **Customize Layout…** | Choose the areas and where they sit | See [Arrange the window](#arrange-the-window) |
| **Toggle sidebar** and **Toggle panel** | Make more room for the code | The icon is filled while the area is visible |
| **Co-Dev panel** | Show or hide the conversation | The conversation continues, even when hidden |

On Linux and Windows, the minimize, maximize and close buttons are on the right. On macOS they are the system ones, and the menus are in the screen's menu bar.

### What is in each menu

| Menu | What you find there |
|---|---|
| **File** | New project, open and close folders, recent, new file, save, preferences |
| **Edit** | Undo and redo, find and replace in files, go to a line or a problem, send the selection to Co-Dev |
| **View** | The views, the panels, zoom, Zen Mode and the layout |
| **Run** | Run, debug, visualize, run the tests, deploy and environments |
| **Co-Dev** | Explain, review, new conversation, model, modes, mission manager |
| **Project** | Board, architecture, team and harness, commit graph, gitflow, Learning Track |
| **Pair** | Open, join and end a [PairCode](./paircode) session, request and give control |
| **Help** | The welcome page and the walkthroughs, the documentation with a search, the tips, the shortcuts, the updates and the version |

## 2. Activity bar

Click an icon to open its view in the sidebar. **Project** and **Studio** open in an editor tab, because they need more space.

| Label | What it is for | Shortcut | Learn more |
|---|---|---|---|
| **Explorer** | The project files | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>E</kbd> | [Explorer menu](/reference/actions/explorer-menu) |
| **Search** | Find and replace across all files | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>F</kbd> | [Edit](./edit) |
| **Source Control** | See what changed, make commits and manage branches | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>G</kbd> | [Git](./git) |
| **Run and Debug** | Stop the program on a line and see the variables | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>D</kbd> | [Debug](./debug) |
| **Remote Explorer** | SSH hosts, containers and volumes | | [Remote Explorer](#remote-explorer) |
| **Extensions** | Install VS Code themes, languages and snippets | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>X</kbd> | [Languages](./languages#vs-code-extensions) |
| **Testing** | Run the tests and see the ones that fail | | [Tests](./tests) |
| **Co-Dev** | The team of assistants, what Co-Dev knows about the project and the restore points | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>A</kbd> | [Co-Dev](./co-dev) |
| **Sessions and worktrees** | Projects, conversations and agents in one place | | [Multiple agents](./multiple-agents) |
| **Tasks** | The project's issues, next to the code | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>T</kbd> | [Tasks board](/reference/actions/board) |
| **Project** | The backlog, the board, the sprints and the reports | | [Project](./project) |
| **Studio** | Design the project's services and technologies | | [Plan](./plan) |
| **Infra and environments** | What is running on your machine and the project's environments | | [Ops](./ops) |
| **Learning Track** | The courses, with lessons and graded exercises | | [Learning Track](./learning-track) |
| **Account** (at the bottom) | Your user, the git identity, the state of the providers and the usage | | [Connect a model](./models) |
| **Manage** (the gear) | The menu for Settings, themes and updates | <kbd>Ctrl</kbd> <kbd>,</kbd> opens Settings directly | [The gear](#the-gear) |

A number on an icon counts what is waiting for you there, such as the changed files in Source Control. Clicking the icon of the open view collapses the sidebar. In a short window, the views that do not fit go into **…**.

### The gear

Opens a menu with the command palette, Settings, extensions, keyboard shortcuts, themes, the layout and **Check for Updates…**.

![The gear menu, at the bottom of the activity bar](/img/en/engrenagem.png)

**Settings** has five categories:

| Category | What is there |
|---|---|
| **General** | The language and the colors of the app |
| **Models** | The providers, the keys and the model for each role |
| **Co-Dev** | The autonomy and what each mode decides on its own |
| **Agents** | The agents from other vendors that you have installed |
| **Shortcuts** | All the keyboard shortcuts |

## 3. Sidebar

Shows the view you chose in the activity bar.

### Explorer

| Label | What it is for | How it works |
|---|---|---|
| **New File**, **New Folder**, **Refresh**, **Collapse Folders** | Work with the file tree | They are the icons in the header |
| **Projects** | Open files | One click opens the file; right-click shows the actions. The letter on the right is the git state (`U` is a new file) |
| **Outline** | See the functions and types of the open file | One click goes to the line |
| **Timeline** | See the versions of the open file | It is collapsed; one click opens it |

Drag a file or folder into the composer and Co-Dev receives it as context.

### Search

Type the text and the results appear grouped by file. One click opens the line. You can replace across all files.

### Source Control

![The Source Control view: the branch, the message, the changes, the branches and the commits](/img/en/git.png)

From top to bottom:

| Part | What it is for |
|---|---|
| **The branch card** | The branch, the distance from the remote and the fetch, pull and push buttons |
| **Commit message** | You write the message, or the star asks Co-Dev for one |
| **Commit to…** | Makes the commit on the branch the button names |
| **Changes** | The changed files and the lines of each one. One click opens the diff |
| **Gitflow — next step** | What is left to finish the branch |
| **Branches** and **Commits** | Switch branches and see the history |

### Run and Debug

It has the **Start debugging**, **Attach…** and **Debug Test…** buttons, the list of breakpoints and the exceptions the program should stop on. While the program is stopped, it shows the variables, the call stack and the threads.

### Remote Explorer

![The Remote Explorer with the project's containers and volumes](/img/en/explorador-remoto.png)

| Part | What it is for | How it works |
|---|---|---|
| **SSH** | The hosts in your `~/.ssh/config` | One click opens a terminal on the host. Type `user@host` to add another |
| **Containers** | The ones from Docker or Podman | The green dot means it is running; the icon opens a terminal inside it |
| **Volumes** | The volumes of the same engine | Read-only |

Without a connection to the container engine, the **Connect** button makes the connection. The IDE does not yet open folders on a remote machine.

### Testing

Shows the runners found, with buttons to run everything, only what changed, or coverage. **Watch** reruns the tests when a file changes. The results and the history are below.

### Co-Dev

| Part | What it is for |
|---|---|
| **Team** | The assistants and the paths each one can write to |
| **Backlog** and **Studio** | Shortcuts to the work and to the design |
| **Checkpoints** | The points you can go back to |
| **Routing** | Which model plans, codes, reviews and decides |

### Sessions, Tasks, Infra and Learning Track

- **Sessions and worktrees** lists each project, its branches and what is running there.
- **Tasks** shows the board's issues by state, so you can open them without leaving the code.
- **Infra and environments** shows what is running, the environments and what is left to ship.
- **Learning Track** shows the course units and your progress.

## 4. Tabs and file actions

Each file, board or page opens in a tab. Below it are the file path and the actions for the file:

| Label | What it is for | Shortcut |
|---|---|---|
| **Explain** | Co-Dev explains the file or the selection | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>E</kbd> |
| **Code review** | Co-Dev looks for problems in the code | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>R</kbd> |
| **Debug** | Run with the debugger | <kbd>F5</kbd> |
| **Run** | Run the project | <kbd>Ctrl</kbd> <kbd>F5</kbd> |
| **Visualize** | See the execution step by step | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>V</kbd> |
| **Under the hood** | See what happens inside when the code runs | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>U</kbd> |

Details in [Explain and Code review](/reference/actions/codereview).

## 5. Editor

| Part | What it is for | How it works |
|---|---|---|
| **Line numbers** | Mark where the program stops | One click, or <kbd>F9</kbd>, sets and removes a breakpoint |
| **Code** | Write | Changes are saved as you type |
| **Co-Dev hunks** | Decide on each change block it proposes | They appear in the file itself: you accept or reject each one. See [Review changes](./review-changes) |
| **Minimap** | See the whole file in miniature | It is the column to the right of the code |

<kbd>Ctrl</kbd> <kbd>I</kbd> sends the selected code to the conversation.

## 6. Bottom panel

| Label | What it is for | How it works |
|---|---|---|
| **Problems** | The project's errors and warnings | One click goes to the line. The number is the total |
| **Output** | The IDE's logs, by channel | Choose the channel to find out what a part of the IDE did |
| **Terminal** | Your shell, in the project folder | <kbd>Ctrl</kbd> <kbd>&#96;</kbd>. The icons on the right create, split, kill and clear terminals |
| **Services** | The listening ports and the project's Compose | **Preview** opens the page next to the code |
| **Debug assistant** | Help with a failure | Shows what failed and what you can do |
| **Tests** | The test run, live | Appears when you run tests |
| **Run log** | The output of the running project | Appears when you run the project |

## 7. Co-Dev

| Label | What it is for | How it works |
|---|---|---|
| **Open in the centre** | Read a long conversation | Moves the conversation to an editor tab |
| **Mission manager** | Go back to a restore point and see the estimated usage of each provider | Opens in a tab |
| **New conversation** | Start a new subject | The previous conversation is kept; `/resume` goes back to it |
| **+ Agent** | Put another agent to work | With **In the Co-Dev chat** you talk to it right here. The other options open its program in a terminal |
| **The conversation** | Read the answers and what was done | Each tool Co-Dev uses is a card. Questions and approvals appear here, with buttons |
| **pause**, **stop**, **log** | Control the work in progress | Appear only while Co-Dev is working |

The agent from your account uses this same conversation: there is no second chat. See [Co-Dev on your account](./multiple-agents#co-dev-on-your-account).

## 8. Composer

| Label | What it is for | How it works |
|---|---|---|
| **@ file** | The open file goes along as context | One click turns it on and off |
| **Ask Co-Dev…** | Write the request | <kbd>Enter</kbd> sends. Type `@` to add context |
| **Dictate (voice)** | Speak instead of typing | The text appears in the box, so you can fix it before sending |
| **Attach and context** (+) | Add files, images and other context | Choose from the list |
| **Actions** (/) | The commands, such as `/plan` | The list filters as you type |
| **Assistant for this conversation** | Choose who answers | Each assistant has its role |
| **Agent map** | See who is working now | Opens the map |
| **Model** | Choose the model or an agent from your account | Also shows the effort, when the model has it |
| **Mode** | How much Co-Dev does without asking | **Manual**, **Assisted**, **Plan** or **Auto**; <kbd>Shift</kbd> <kbd>Tab</kbd> switches. See [Choose the mode](./co-dev#choose-the-mode) |
| **Send** / **Stop** | Start or stop the work | It is the same button |

## 9. Status bar

| Label | What it is for | One click |
|---|---|---|
| **Connection** (the left corner) | Containers, dev container and Kubernetes. Turns blue inside a dev container | Opens Infra |
| **Branch** | The git branch you are on | Switches branch |
| **0↓ 1↑** | How many commits you have to pull and to push, since the last fetch | Opens Source Control |
| **Problems** | How many errors and warnings there are | Opens Problems |
| **▶ Run** | Run the project and know whether it is running | Runs it, or shows what is running |
| **Tests** | The result of the last run | Opens Testing |
| **Ln, Col** | Where the cursor is | Goes to a line |
| **Spaces** and **UTF-8** | The indentation and the encoding of the file | |
| **Language** | The language of the open file | |
| **ctx** | How much of the model's memory the conversation already takes | Opens the mission manager |
| **Conversation model** | The provider in use | Chooses another one |
| **Co-Dev: mode** | The autonomy mode | Moves to the next mode |
| **Version** | The IDE version | |
| **Notifications** (the bell) | The notices that have gone by | Shows the list |

Some appear only when there is something to show, and in a narrow window the least used ones are hidden.

## The welcome page

With no folder open, the IDE shows the starting points, the recent folders and step-by-step guides.

![The welcome page](/img/en/boas-vindas.png)

Go back to it from the command palette, with **Help: Welcome**.

## The command palette

Everything the IDE does is in the command palette. Open it with <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>P</kbd> or <kbd>F1</kbd> and type part of the name.

![The command palette open over the editor](/img/en/paleta.png)

- <kbd>Ctrl</kbd> <kbd>P</kbd> opens a file by name.
- <kbd>Ctrl</kbd> <kbd>G</kbd> goes to a line.
- <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>J</kbd> jumps to a conversation, an agent, a tab, a worktree or a project.

## Arrange the window

The frame icon in the title bar opens **Customize Layout**: you choose the visible bars, the side of the sidebar, the panel alignment, and Zen Mode and Full Screen. The choices are kept on this machine. **Reset to defaults** undoes everything.

Details in [Layout](/reference/actions/layout).

## Theme and language

In **Settings** (<kbd>Ctrl</kbd> <kbd>,</kbd>) you choose the language, Portuguese or English, and the theme: **Graphite orange**, the original one, **Light paper**, **Slate indigo** or **VS Code dark**. The themes are also in the gear and in the command palette.
