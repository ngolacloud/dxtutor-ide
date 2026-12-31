# Software engineering with AI

A language model writes code fast. What is missing is knowing whether it was the right code, whether it works and who decided on it. dxtutor IDE surrounds the model with what answers that: requirements, tests, review, rules and a record.

This page shows how the pieces work together, from request to production.

## The idea in three sentences

1. **Co-Dev proposes and carries out; you decide.** The autonomy mode says how far it goes on its own.
2. **Every change has a reason and a proof.** The reason is a requirement or an issue; the proof is tests and checks that actually ran.
3. **What is learned stays in the repository.** Specification, rules, memory and commands are project files, versioned with the code.

## The pieces

| Piece | What it does | Where it lives |
|---|---|---|
| **Editor** | Shows the code and each Co-Dev proposal, hunk by hunk | The IDE window |
| **Co-Dev** | Reads the project, proposes, edits, runs commands and tests | The panel on the right |
| **Model** | Gives Co-Dev its intelligence. You choose the provider or a local model | [Settings › Models](./models) |
| **Specification** | The requirements with acceptance criteria (`RF-n`) and the architecture decisions | `docs/spec` and `docs/adr` |
| **Project** | The issues, the board, the sprints and the reports | On your machine; exports to `.dxtutor/board.json` |
| **Studio** | The design of the services and the links between them | `.dxtutor/studio.json` and `.dxtutor/arch.json` |
| **Harness** | The contract: the autonomy ceiling, each assistant's paths and what only people decide | `.dxtutor/harness.toml` |
| **Project tools** | git, compiler, tests, debugger, containers: the ones you already use | Your machine |
| **Integration gate** | Lets in only what was verified, reviewed and approved | **Review & integrate** |
| **Audit log** | Who approved what, when, and with what result | On your machine |

Co-Dev uses the same tools you do: the same git, the same tests, the same debugger. What it does appears in the same views.

## The work cycle

![The cycle in eight steps: specify, plan, design, implement, test, review, integrate and operate](/img/en/ciclo.svg)

| Step | What you do | What Co-Dev does | What remains |
|---|---|---|---|
| **1. Specify** | You say what the product is and answer the questions | `/spec` writes requirements with verifiable criteria. What it does not know is marked as a gap | `docs/spec`, `docs/adr` |
| **2. Plan** | You accept or correct the issues; you choose the method | `/backlog` creates issues linked to the requirements; `/project` creates the board | The issues in Project |
| **3. Design** | You decide the architecture in the Studio | Proposes on top of the current design; it changes only if you accept | `.dxtutor/arch.json` |
| **4. Implement** | You hand over an issue and decide on each hunk in the editor | Writes only the lines that change, within the scope of the issue | The code and the commits |
| **5. Test** | You read what failed | Runs the tests, looks for the cause in the debugger and fixes it | The history of runs |
| **6. Review** | You read the diff and approve the behavior | An independent reviewer confirms each criterion, with the proof | The verdict, criterion by criterion |
| **7. Integrate** | You click **Integrate**, or open a pull request | Nothing, unless the three conditions are met | The main branch moves forward |
| **8. Operate** | You approve the plan and the deploy | Prepares and explains; it does not deploy on its own | The logs and the evidence |

What you learn while operating goes back to step 1 as a new requirement or a fix.

You do not need to use all of it. For a small fix, steps 4 to 6 are enough.

## An example, from start to finish

You want your to-do list to show only the pending tasks.

1. You write to Co-Dev: `/spec` *the list must be able to show only the tasks still to be done*.
2. It asks what it still needs to know and writes the requirement:

   ```md
   ## RF-1 — See only what is left to do
   Criteria:
   - Given a list with completed tasks, when I filter, then I see only the pending ones
   - Given an empty list, when I filter, then I see an empty list
   ```

3. `/backlog` creates the issue `TAR-3`, linked to `RF-1`.
4. You open the issue and click **Work on it with Co-Dev**. It writes a failing test first and then the code.
5. The proposal appears in the file: the old line struck through, the new one below. You accept.

   ![Co-Dev proposes a new line in the editor and waits for the decision](/img/en/interface.png)

6. The tests pass. In **Review & integrate**, the reviewer confirms both criteria and points to the tests that prove them.
7. You record the functional approval and integrate.

Six months from now, anyone who asks "why does this line exist?" finds the commit, the issue, the requirement and who approved it.

## Who decides what

The autonomy mode changes how much Co-Dev asks. There are decisions that never get past you by accident:

| | Manual | Assisted | Auto |
|---|---|---|---|
| Read the project | on its own | on its own | on its own |
| Change code | you are asked one by one | you accept in the editor | applies and verifies with tests |
| Run a safe command | asks | on its own | on its own |
| Leave the sandbox or delete | **asks** | **asks** | **asks** |

The harness puts a ceiling on this for each project. There are five ready-made templates:

| Template | What for | Ceiling |
|---|---|---|
| **Study** | Learning: you write every line, the assistants only explain | Manual |
| **Pair programming** | Everyday work. It is the default | Assisted |
| **Cloud-native team** | Handing whole issues to assistants | Auto |
| **Critical systems** | Regulated or sensitive code | Manual |
| **ERP module (Odoo)** | Models, views, security and migrations with their own owner | Assisted |

You apply one from the command palette, with **Team: Assistants and harness**.

## What keeps a mistake from going far

Each layer catches what the previous one let through:

1. **Guided Co-Dev.** Production code changes only for an issue or a requirement.
2. **Scope.** Each assistant writes only in its own paths; an issue only touches its own files.
3. **Sandbox.** Commands run with no network and without seeing your credentials, on macOS and on Linux with bubblewrap.
4. **Decision in the editor.** You see each hunk before it counts, in Manual and Assisted modes.
5. **Tests and lint.** They are your project's, with the real result.
6. **Secret scan.** Runs before every commit and every integration.
7. **Integration gate.** Requires three conditions for the code exactly as it is now: passing checks, each criterion confirmed by the reviewer and approval from a person. If the branch moves, the review no longer counts.
8. **Audit log.** Who approved is on record.

And to go back: <kbd>Ctrl</kbd> <kbd>Z</kbd> on a hunk, `/reverter` for a whole request, **Git: Undo Last Operation** for a git operation.

## On your own or in a team

| Situation | How dxtutor helps |
|---|---|
| **You work on your own** | The independent reviewer reads what you wrote with fresh eyes |
| **Several issues at once** | Each Co-Dev works on its own branch, in a worktree. See [Multiple agents](./multiple-agents) |
| **Two people on the same code** | [PairCode](./paircode): one drives, the other navigates |
| **A team** | `.dxtutor` goes in the repository: everyone has the same rules, commands, skills and checks |
| **CI** | `dxtutor-ide agent review` reviews a branch without opening the window and can comment on the pull request |
| **An organization** | The [AI gateway](./models#your-organization-s-gateway) makes every request go through it |

## Good practices

- **Ask for one thing at a time**, with the definition of "done". A small request is reviewed in minutes.
- **Read the requirement before the code.** That is where a misunderstanding costs the least.
- **Have tests before you raise the autonomy.** Without tests, lint and git, Auto asks you to decide on every hunk, because there is nothing to verify with.
- **Put the rules in the repository.** What you repeat to Co-Dev in every conversation is a [skill, a command or project memory](./extend).
- **Do not accept what you do not understand.** **Explain**, on each hunk, says why it was proposed.
- **Learn while you deliver.** **Under the hood** and **Visualize** show what the code does; the [Learning Track](./learning-track) teaches the language.

## What dxtutor does not do for you

- **It does not guarantee that the model is right.** A model is wrong with confidence. The layers above reduce the risk; the responsibility for what goes in is yours.
- **It does not make up results.** Without the tool installed or without a connection, the view says what is missing.
- **It does not push or integrate without an order.** A push, a merge or a deploy needs your approval or an authorization from you, with a time limit and a scope, which you can revoke.
- **It does not protect where it does not reach.** On Windows, Co-Dev's commands run without a sandbox, and an external agent in a terminal follows its vendor's rules. See [Security and privacy](./security).

## Next

- [The first project](./first-project): the cycle in ten minutes, with a video.
- [Plan and specify](./plan): steps 1 to 3 in detail.
- [Everything dxtutor does](./features): the full list.
