/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const CODEREVIEW_NOTES_EN: FeatureText = {
  id: "codereview",
  title: "Explain · Code review · Under the hood",
  summary:
    "Helps you understand and improve the open file without leaving the editor. Explain and Code review answer in a **document panel to the right of the code** (not in the Co-Dev chat): the code stays in view, line references are clickable and suggested code comes with highlighting, diffs and tests. Under the hood shows what happens to the file underneath (compiler, query plan, image layers).",
  updated: "2026-11-26",
  actions: [
    {
      key: "tabs:explainCmd",
      title: "Explain",
      where: ['editor toolbar "Explain"', "Ctrl+K E", 'command palette: "Co-Dev: Explain"'],
      what: "Explains the open file (or just the selection) in a markdown document in the panel on the right: summary, how it works, main pieces, what to watch out for and suggestions.",
      howTo: [
        "Open a file. To explain only an excerpt, select it first.",
        'Click "Explain" in the bar above the code (or Ctrl+K E).',
        "Read the document as it arrives in the panel; click a reference such as `L12` to jump to that line.",
        'Use "Preview / Markdown", copy, regenerate or "Continue in chat" in the panel bar.',
        'Like a suggestion? Click "Apply" on its code block (see "Applying a suggestion from Explain").',
      ],
      flow: [
        "The engine (`review-engine.ts`) chooses the file (the active tab, otherwise the first change) and takes the selection and the line where it starts.",
        "The `doc-session.ts` use case builds the request (`domain/prompts.ts`): numbered code, fixed sections, cite lines as `L12`, in the UI language.",
        "With a model connected (desktop: any active provider; browser: live Claude), it asks for the text as a stream without tools and draws it chunk by chunk.",
        "Without a model, it shows a local summary taken from the code: symbols, the first comment, current problems and rule findings.",
        "The markdown is parsed in the domain (`domain/markdown.ts`) and drawn with the editor highlighting (`ui/doc-view.ts`).",
      ],
      tips: [
        "Explain a small selection for more precise answers: the cited lines are the real ones in the file.",
        "A new request cancels the previous one; the panel never mixes answers.",
        "The panel stays open when you switch tabs; drag the left edge to widen it.",
      ],
      limits: [
        "Explain does not change the file.",
        "The file goes up to about 24,000 characters in the request; the rest is cut.",
      ],
    },
    {
      key: "tabs:reviewCmd",
      title: "Code review",
      where: ['editor toolbar "Code review"', "Ctrl+K R", 'command palette: "Co-Dev: Code Review"'],
      what: "Opens the interactive review of the file in the panel: score, rule findings by severity with the code excerpt, the project analyzers and the AI review.",
      howTo: [
        'With the file open, click "Code review" (or Ctrl+K R).',
        "See the score and filter by severity (bug, risk, perf, style) with the buttons above the list.",
        'On each finding: "Go to line", "✦ Fix with AI" or "Dismiss".',
        'Switch to "AI review" for a senior review with the improved file.',
      ],
      flow: [
        "The local rules (`domain/review.ts`) run at once, on the editor content; the score is 100 minus the penalties (`domain/scoring.ts`).",
        "On the desktop with a folder, the installed analyzers (clippy/rustc, go vet, ruff, …) run once on the saved file (`review_code`) and are added below.",
        "Filters and dismissed findings are saved per file and apply in the panel and in the tab.",
      ],
      tips: [
        'Dismissing deletes nothing: "Show" lists the dismissed ones and "Restore" brings them back; dismissed findings do not go to the AI review.',
        '"Re-run checks" runs the analyzers again (after you save changes).',
      ],
      limits: ["The rules point at evidence; they do not prove the code is correct: the tests do."],
    },
    {
      key: "cr:ai-review",
      title: "AI review",
      where: ['Code review panel › "AI review" tab', 'Code review tab › "Review with AI"'],
      what: "A senior review of the whole file: verdict, confirmed findings, the whole file improved with the fixes applied and how to test.",
      howTo: [
        'In the Code review panel open "AI review" and click "Review with AI".',
        "Read the verdict and the findings; the improved code appears in a separate card when the answer finishes.",
      ],
      flow: [
        "The request carries the numbered code and the rule findings (without the dismissed ones) for the model to confirm or discard.",
        'The model returns the whole file in a ```<lang> improved block; the panel takes it out of the document and shows it in the "Improved code" card.',
        "If the model does not mark the block, the largest block with at least half of the original's lines counts.",
      ],
      tips: ["With no model connected, the tab says how to connect one (Settings: Claude, OpenAI, Gemini or Ollama)."],
    },
    {
      key: "cr:fix-ai",
      title: "Fix with AI (one finding)",
      where: ['a finding\'s card › "✦ Fix with AI"'],
      what: "Asks the model to fix ONE finding: the cause, the fix and the whole corrected file.",
      howTo: ['On a finding card, click "✦ Fix with AI".', 'The panel switches to "AI review" with the answer.'],
      flow: [
        "The request focuses on the line and title of the finding; the rest is the same as the AI review (the corrected file in the `improved` block).",
      ],
    },
    {
      key: "cr:block-review",
      title: "Reviewing a suggestion in the code",
      where: ['Explain document › code block with lines (L12–L20) › "Review in the code"'],
      what: 'A suggestion that says which lines it replaces carries the REAL numbers of the file, the "L12–L20" label opens the file at those lines, and "Review in the code" puts it in place and gives you the decision in the editor, block by block, without asking the model for anything.',
      howTo: [
        'In the Explain document, a block with the "L12–L20" label is a suggestion that knows where it goes.',
        'Click the label just to see the place; click "Review in the code" to put it there.',
        "In the editor, accept (✓) or reject (✗) each block: only what you accept is written.",
        "Ctrl+Z undoes what you accepted.",
      ],
      flow: [
        "The Explain request tells the model to put on each suggestion the lines it replaces, in the block info (```rust L12-L20); without it, the block is like any other.",
        "`domain/suggestion.ts` reads the target (from the block, or from the last line cited in the prose before it) and checks it against the file.",
        "Before writing, it checks whether those lines are still the ones the explanation saw; if they moved, it looks for that text in the current file and only proceeds if it finds it once.",
        "The file with the suggestion in place goes to the SAME Co-Dev hunk review (`proposeInEditor`); nothing is written outside the editor.",
      ],
      tips: [
        'A suggestion already applied shows "✓ Applied" and is not applied again.',
        "Command and output blocks (bash, text, JSON…) never get a target.",
      ],
      limits: [
        'Without the proposal editor (in the browser) the block shows the real lines but there is no "Review in the code".',
        "If you edit the file after the explanation and the text of those lines no longer exists, nothing is written: ask for the explanation again.",
      ],
    },
    {
      key: "cr:apply-block",
      title: "Applying a suggestion from Explain",
      where: ['Explain document › code block › "Apply"'],
      what: 'Integrates an Explain suggestion into the file and shows the diff for you to accept or deny: nothing changes in the file without your "Accept".',
      howTo: [
        'In the Explain document, hover over a suggested code block and click "Apply".',
        'Read "What changes" and the diff (+/−) in the "Improved code" card.',
        '"Accept & test" applies and runs the tests; "Deny" throws the proposal away.',
        '"← Back to the explanation" returns to the Explain document.',
      ],
      flow: [
        "The block (the suggested snippet), the explanation text and the numbered file go to the model with the request to integrate only that change (`applySuggestionPrompt`).",
        "The model returns the whole file in a ```<lang> improved block; the panel compares it with the current file and opens on the diff.",
        'The proposal remembers the document it came from, for "Back".',
      ],
      tips: [
        'Command and output blocks (bash, text, JSON…) have no "Apply": copy them.',
        "If the proposal changes more than it should, deny it and generate again, or ask Co-Dev in the chat.",
      ],
      limits: ["Needs a model connected (Explain without a model is only a local summary)."],
    },
    {
      key: "cr:code-view",
      title: "Improved code: Review in editor, Diff / Code, Copy, Accept, Deny, Revert",
      where: ['"Improved code" card in the panel'],
      what: 'Shows the proposed file as a diff (+/−) against the current one or with highlighting. "Review in editor" writes the changes into the file itself, only on the lines that change, and you accept or reject each block there; or accept everything at once, or deny.',
      howTo: [
        '"Review in editor" (the main button): the file opens, each block is written in its place with the old lines struck through, and you decide each one with ✓ / ✗ on the block itself; when you finish, the tests run in the "Tests" tab.',
        'The card opens on "Diff"; "Code" shows the whole proposed file.',
        '"Accept & test" writes the code to the file and runs the tests at once (in the browser: "Accept", without tests).',
        '"Deny" throws the proposal away; the file does not change.',
        'After accepting, "Revert" restores the file as it was.',
      ],
      flow: [
        "The diff is line by line (`features/diff/domain/diff.ts`) against the current editor content.",
        '"Review in editor" hands the proposal to Co-Dev\'s local proposals (`codev/application/local-proposals.ts`): the blocks come from the diff (`codev/domain/proposal.ts`) and go through the same hunk review as agent v2; at the end only the accepted ones are written.',
        "Accepting saves the previous content first; Revert (or Deny after accepting) writes it back.",
      ],
      tips: ["The card header stays stuck to the top while you go through the code, with the actions always at hand."],
      limits: [
        'If the file changes in the meantime, "Revert" restores the version from before accepting (losing the changes made afterwards).',
      ],
    },
    {
      key: "cr:test",
      title: "Accept and test: where it broke and how to fix it",
      where: ['"Improved code" card › "Accept & test"', '"Run tests again"'],
      what: "Applies the proposed code and runs the project tests with it. If they fail, it says WHERE it broke (clickable file:line), which tests failed, a hint by failure type, and lets you ask for the fix.",
      howTo: [
        'Click "Accept & test".',
        'Green: it stays applied and marked "✓ Done". Red: read the 💡 hint and click the first place under "Where it broke" to go to the line.',
        'Choose "✦ Fix the failing tests" (the model proposes a new version, which you accept and test again), "Ask Co-Dev" (takes the file and the failure to the chat) or "Revert".',
      ],
      flow: [
        "It applies, saves the editor to disk and waits for the write queue.",
        "It runs the suite with the command detected in the project (`run_tests`, the same one the agent uses to verify; inside the container when there is a session).",
        "The output is read by `domain/test-report.ts` (cargo/rustc, tsc, vitest/jest/node, pytest/unittest, go test): failed tests, `file:line` places and the type (does not compile, assertion, panic/exception or not understood), which chooses the hint.",
        '"Fix the failing tests" sends the model the output, the places and the current file; you can still revert to the original.',
      ],
      tips: [
        'Green = "✓ Done": the proposal is marked as done, the apply buttons disappear and the suggestion it came from shows "✓ Done" (it is not applied again; only "Revert" undoes it).',
        "The first place in the list is usually the cause; the following ones, consequences.",
        "On an assertion, decide what is right (the test or the change) before asking for the fix.",
      ],
      limits: [
        'Only in the desktop app with a folder open; in the browser "Accept" applies and says that tests run in the app.',
        'With no test command detected, the backend error appears on the card (set "test" in .dxtutor/commands.json).',
      ],
    },
    {
      key: "cr:view",
      title: "Document panel bar",
      where: ["panel header"],
      what: "Controls the document: view formatted or as markdown, copy, stop, regenerate, continue in chat, open the review in a tab and close.",
      howTo: [
        '"Preview / Markdown" switches between the formatted document and the text.',
        '⧉ copies the document; "Copy" on a code block copies only that block (also works in the desktop app\'s WebKitGTK).',
        "■ stops the answer that is arriving; ↻ asks again.",
        '✦ "Continue in chat" puts the file and the document as context in the Co-Dev composer (it does not send by itself).',
        'In Code review, "Open as tab" shows the same review full screen; ✕ closes the panel.',
      ],
      flow: ["Closing the panel stops the request in progress; what has already been applied to the file stays."],
    },
    {
      key: "tabs:hoodCmd",
      title: "Under the hood",
      where: ['editor toolbar "Under the hood"', "Ctrl+K U", 'command palette: "Co-Dev: Under the Hood"'],
      what: "Opens a tab that shows what happens to the file underneath: the compiler phases (Rust), the plan of an SQL query, the build and runtime (TS/JS), the layers of an image (Dockerfile) or the start order (docker-compose).",
      howTo: [
        'With the file open, click "Under the hood" (or Ctrl+K U).',
        'In the desktop app, on a Java file, "Bytecode per line (real)" shows the JVM bytecode that each line turns into, per method. It needs a JDK on your machine and compiles only that file.',
      ],
      flow: [
        "It derives everything from the workspace code: the query plan comes from the WHERE and the CREATE INDEX statements in the migrations; the layers, from the Dockerfile instructions.",
        "It does not claim anything as verified: to confirm, compile or run `EXPLAIN QUERY PLAN` on the database.",
      ],
    },
  ],
};
