# Version control

The **Source Control** view (<kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>G</kbd>) works with the git on your machine: what you do there is the same as what you would do in the terminal.

![The Source Control view with the project's changes](/img/en/git.png)

## Make a commit

1. Open the view and click a file to see the diff.
2. Choose what goes into the commit.
3. Write the message, or ask Co-Dev for one.
4. Press **Commit**.

Before each commit, the IDE looks for keys and passwords in what is going in. If it finds any, it stops and shows where. For the same care in commits made from the terminal, run **Protect: Install the Pre-commit Hook…** in the command palette.

## Branches

Switch branches in the status bar or with **Git: Switch branch…**. The **Commit graph** shows the branches and merges. If you use gitflow, the command palette has the commands to start and finish a feature, a fix or a release.

A folder without a repository offers to create one.

## More git

These command palette commands show the exact command and ask for your approval before changing anything:

| Command | What it is for |
|---|---|
| **Git: Interactive Rebase…** | Reorder, squash or rewrite commits |
| **Git: Stash Changes** | Set the work aside |
| **Git: Find the Commit That Broke a Test (bisect)…** | Find where a bug started |
| **Git: Create Pull Request…** | Push the branch and open the pull request, with `gh` |
| **Git: Undo Last Operation** | Go back to the previous state |

## A conflict

When a merge, a rebase or a cherry-pick stops on conflicts, a tab opens with both sides of each conflict.

1. Choose the right side in each hunk, edit the result or ask AI for help.
2. Press **Continue**. The IDE looks for secrets before committing.
3. **Abort** goes back to the starting point.

The same tab opens with **Git: Resolve Merge Conflicts**.
