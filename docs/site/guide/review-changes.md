# Review changes

Co-Dev writes in the editor itself. The lines that go out appear struck through, the lines that come in are written in their place. In the Manual and Assisted modes, nothing stays in the file unless you accept it.

![A change block proposed by Co-Dev in the editor, waiting for a decision](/img/en/rever-blocos.png)

## Accept or reject

Each change block (hunk) has its own bar:

- **Accept** writes the hunk to the file.
- **Reject** leaves the code as it was. The other hunks are not lost.
- **Explain** asks Co-Dev why it proposed it.

With several hunks, **Next block** takes you to the next one. In the conversation, **Accept all** and **Reject all** decide them all at once.

The editor follows the writing. If you move away to read another part, it waits; **Back to Co-Dev** resumes. You change the writing speed in the `/` menu, under **Writing speed in the editor**.

::: info In Auto mode
The changes are applied without waiting for you and the tests run at the end. For that the project needs a test or lint command and a git repository. Until it has them, as in a newly created project, you review each hunk in Auto mode too.
:::

## See everything a request changed

At the end of the answer, **Open diff** opens all the changed files next to the editor. Hover over a line to leave a comment, which goes to the Co-Dev composer with the code it refers to.

## Comment on a line of code

Hover over the margin of a line, write the comment and add it to the conversation. You can add several before sending the request.

## Ask for a review

| Action | Shortcut | What it is for |
|---|---|---|
| **Explain** | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>E</kbd> | Understand the file, or just the selection |
| **Review** | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>R</kbd> | Score, problems and suggested fixes |
| **Under the hood** | <kbd>Ctrl</kbd> <kbd>K</kbd> <kbd>U</kbd> | See what the compiler or the database do with the file |

Suggestions go through the same hunk-by-hunk review. Details in [Explain and Code review](/reference/actions/codereview).
