# Work with Co-Dev

Co-Dev is the dxtutor assistant. It reads the project, writes code in the editor, runs commands and tests, and explains what it did. Open the conversation with <kbd>Ctrl</kbd> <kbd>L</kbd>.

![A conversation with Co-Dev next to the code](/img/en/codev-conversa.png)

## Ask for something

Write the request and press <kbd>Enter</kbd>. A good request says what you want and how you know it is done:

> Add a "to do only" filter to the list. The tests must cover the empty list.

The open file goes along as context; click its chip to remove it. To add more:

| You want to add | How |
|---|---|
| A file or a folder | Drag it from the explorer to the composer |
| A symbol, a test, an issue, a commit or a terminal | Type `@` |
| A file from your computer | The **+** button |
| The selected code | <kbd>Ctrl</kbd> <kbd>I</kbd> in the editor |

While Co-Dev works you can keep typing: your message joins the work in progress.

## Choose the mode

The mode says how much Co-Dev does without asking you. Change it with the button in the composer or with <kbd>Shift</kbd> <kbd>Tab</kbd>.

| Mode | What happens |
|---|---|
| **Manual** | Asks for your approval before each edit and each command |
| **Assisted** | Runs safe commands by itself; you accept each change in the editor |
| **Plan** | Only reads the code and presents a plan before editing |
| **Auto** | Approves what passes the safety check and pauses on anything risky |

![The mode menu in the Co-Dev composer](/img/en/modos.png)

In any mode, a destructive command always asks for your approval. Start with **Assisted**.

### When Auto does not turn on

Each project has a **harness**: the contract that says how far the assistants go on their own. The default one, **Pair programming**, has its ceiling at Assisted. To use Auto:

1. Open the command palette and choose **Team: Assistants and harness**.
2. Apply **Cloud-native team**, which has its ceiling at Auto.
3. Choose the Auto mode in the Co-Dev composer.

![The harness templates, each with its autonomy ceiling](/img/en/harness.png)

The harness is stored in `.dxtutor/harness.toml` and goes into the repository with the code.

Even with Auto on, a project without tests, without lint or without git asks you to decide on each hunk: there is no way to verify the result on its own.

### The requirement first, then the code

By default, Co-Dev changes production code only for an issue or for a requirement. When the request has neither, it:

1. writes the requirement in `docs/spec/requirements.md`, with verifiable criteria;
2. asks you to link the conversation to that requirement;
3. writes the code.

Tests and documents do not need this. To turn the rule off in a project, open **Project** and, in the settings, clear **Guided Co-Dev**.

## The / commands

Type `/` at the start of the composer to see the list.

| Command | What it is for |
|---|---|
| `/plan` | Investigate and propose a plan before editing |
| `/spec` | Write the requirements and the decisions before the code |
| `/reverse` | Specify the code that already exists |
| `/backlog` and `/project` | Create the issues and the Project |
| `/debug` | Find the cause of a bug in the real debugger |
| `/pricing` | Estimate the cost and price of the software |
| `/workflow` | Draw the order in which the agents work in this project |
| `/revert` | Restore the files to how they were before a request |
| `/resume` | Continue an earlier conversation, on the issue it was working on |
| `/compact` | Summarize a long conversation to free up context. With Claude it changes nothing: the server already does it when the conversation gets long |
| `/commands` | See the project's commands, hooks and servers |

`/plan`, `/revert`, `/resume` and `/commands` also have a Portuguese name: `/plano`, `/reverter`, `/retomar` and `/comandos`. Both names work in either language, and the list shows the one of the interface.

## Undo

- In a hunk you accepted, <kbd>Ctrl</kbd> <kbd>Z</kbd> undoes it.
- `/revert` restores the files to how they were before a request. It needs a git repository, and the conversation stays.

## Dictate instead of typing

The microphone in the composer records and transcribes with whisper.cpp on your machine: the audio does not leave it. On macOS you install it with `brew install whisper-cpp ffmpeg`, plus a model. If something is missing, the microphone shows the commands to copy. Dictation uses the language of the interface; for another one, open `/` and choose **Dictation language…**.

## Next steps

- [Review changes](./review-changes), hunk by hunk
- [Plan and specify](./plan) before the code
- [All Co-Dev actions](/reference/actions/codev)
