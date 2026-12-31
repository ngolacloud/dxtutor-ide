/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const LSP_NOTES_EN: FeatureText = {
  id: "lsp",
  title: "Language server (LSP)",
  summary:
    "In the desktop app, the editor talks to each file's language server (rust-analyzer, typescript-language-server, pyright, gopls, jdtls…) for live diagnostics, hover, go to definition, rename and completion. A single data file, `languages/registry.json`, read by both the editor and the backend, says which language each file is (by extension, ignoring case, by full name such as `Dockerfile` and `Makefile`, or by shebang) and which server serves it. Your `lsp.json` and each project's `.dxtutor/lsp.json` add languages and servers and change each server's command, arguments and settings; a command that a project asks for only runs after you approve it. When a server is not installed, the editor says which one is missing and installs it into dxtutor's own folder after you approve the exact command. An installed VS Code extension (VSIX) that brings a language the registry does not know makes it an editor language (highlighting, comments and the name in the status bar) and, if the registry says so, connects it to the right language server. Servers do not sit there using up your machine: a server with no open files stops by itself after a while, there is a limit on how many servers run at once, and the command palette shows the ones that are running, with each one's log. Without a server (or in the browser), the editor stays useful: highlighting from the grammars that ship with dxtutor (Python, Go, Java, Shell, Makefile, Dockerfile), completion from the words in your open files, block comments and a “Format Document” that only tidies whitespace.",
  updated: "2026-11-27",
  actions: [
    {
      key: "lsp:notice-copy",
      title: "Missing language server: ways to install, Copy, Install and Check again",
      where: ['yellow banner at the top of the file "No … language server"'],
      what: 'Shows the missing server and the ways to install it on your machine (npm, pip, pipx, go, cargo, dotnet, gem, rustup, a GitHub release, or apt/brew), each with the EXACT command. "Install" runs the chosen way after you approve it: in a terminal, into dxtutor\'s own folder, or, for a release, dxtutor downloads it and checks the SHA-256. When it succeeds, the banner goes away and the server starts, without restarting the app.',
      howTo: [
        "Open a file of the language; if the server is missing, the banner appears with the suggested way and its command.",
        "With more than one way, choose another in the list (the ones that do not work on your machine are disabled, with the reason: the missing package manager, or no release build for your platform).",
        '"Install": confirm the exact command in the approval dialog; the installation runs in the Terminal panel (or, for a release, dxtutor downloads and checks it).',
        'apt and Homebrew are system package managers (apt asks for sudo): dxtutor only shows the command. "Copy", run it in your terminal and then "Check again".',
        '"Check again" looks for the server again (after you install it by hand). "Dismiss" hides the banner for this session.',
      ],
      flow: [
        "The backend says whether the server exists (`lsp_server_status`, which also says where it found it: `foundAt`, `managed`): it looks first in the registry's environment variable, then in dxtutor's folder (`<app data>/lsp-servers/<server>`), then as the registry says (the PATH of the login shell and of the app, known folders; rust-analyzer never as the rustup proxy).",
        "The ways come from `lsp_install_plan`: the backend reads the recipes (`recipes`) from the trusted registry (the bundled one plus your `lsp.json`, never a project's `.dxtutor/lsp.json`), looks for each package manager on the login shell's PATH and builds the exact command (`tutor_eval::lspinstall`). The UI never composes a command.",
        "User-level package managers install into dxtutor's folder: npm `--global --prefix`, pip in a venv, pipx/go/gem/dotnet/cargo with their folder options; rustup adds the component to the toolchain.",
        "Shared approval (`app/approval.ts`) with the command and where it goes → audit log (`audit_record`, action `lsp.install`; without audit it does not run) → task terminal (`sh -c`, with the login shell PATH from the plan) or `lsp_install_download` (the id of the way, never a URL) → audit of the result.",
        "Release: the backend downloads the file pinned in the registry (GitHub URL and SHA-256), checks the SHA-256 BEFORE unpacking and, if it does not match, installs nothing and leaves what was there.",
        "Success: it forgets the cached status, asks the backend again and starts the server on the open file.",
      ],
      tips: [
        "Installing from the banner does not touch your system: everything stays in `<app data>/lsp-servers`. To undo it, delete the server's folder.",
        "A variable such as `DXTUTOR_RUST_ANALYZER` still takes precedence over dxtutor's folder.",
      ],
      limits: [
        "Only in the desktop app with a folder open. If auditing is not possible, it does not install.",
        "A server that the project adds, or whose program the project changes, cannot be installed from here. If your `lsp.json` swaps the program, give it its own `recipes`.",
        "dxtutor never runs `sudo`, apt or Homebrew.",
      ],
    },
    {
      key: "lsp:cmd-user-config",
      title: "Your language server settings (lsp.json)",
      where: [
        'command palette: "LSP: Open User Language Server Settings (lsp.json)"',
        'missing server banner: "Configure…"',
      ],
      what: "Opens your `lsp.json` (in dxtutor's configuration folder; it applies to all folders) in its own editor. There you add a language and its server, or change the command, arguments or settings of a bundled server. Saving applies it at once: the affected servers restart, without restarting the app.",
      howTo: [
        'Command palette (Ctrl+Shift+P) → "LSP: Open User Language Server Settings". If the file does not exist yet, it opens with a commented template.',
        'Write only what you change: `{ "servers": [ { "id": "rust", "settings": { "rust-analyzer": { "check": { "command": "clippy" } } } } ] }`.',
        '"Save" (or Ctrl+S). If the file has an error, it is saved but ignored, and the editor says what the error is and where.',
      ],
      flow: [
        '`lsp_config_file("user")` returns the text (or the template `lspconf::USER_TEMPLATE`); `lsp_user_config_save` writes ONLY that file (the backend decides the path: `<app config>/lsp.json`) and reloads the registry.',
        "The merge is done in Rust (`tutor_eval::langreg::apply_overlay`): an entry with a known id changes only the fields it gives (`settings` and `initOptions` merge key by key; `null` restores the default); a new id is a whole entry. The result goes through the same rules as the bundled registry; if it fails, the whole file is ignored.",
        "Running servers whose startup changed restart and receive the open files; those whose settings only changed receive `workspace/didChangeConfiguration`. The editor listens to `lsp://config` and reviews the open file.",
        "Your file is trusted: its commands run without asking for approval.",
      ],
      tips: [
        "It accepts comments (`//`, `/* */`) and trailing commas. The field reference is in `docs/lsp/overrides.md`.",
      ],
      limits: [
        "Desktop app only. The single-request client (the agent's outline) still uses the bundled registry.",
      ],
    },
    {
      key: "lsp:cmd-project-config",
      title: "The project's settings (.dxtutor/lsp.json)",
      where: ['command palette: "LSP: Open Project Language Server Settings (.dxtutor/lsp.json)"'],
      what: "Opens the open folder's `.dxtutor/lsp.json` in a tab (created with a commented template if it does not exist). It goes with the repository: it lets the team share the project's server settings.",
      howTo: [
        'Command palette → "LSP: Open Project Language Server Settings". Write it in the same format as your `lsp.json`.',
        "Autosave writes it; within 2 seconds dxtutor reads it again and applies it.",
        "A new server, or one that the project runs with a different command, waits for your approval. The project's settings (`settings`) and `initOptions` too: until you approve them, the server runs with yours.",
      ],
      flow: [
        "Order: the bundled registry → your `lsp.json` → the project's `.dxtutor/lsp.json` (`tutor_eval::lspconf::Effective::load`). Each file is merged and validated on its own: an invalid one is ignored entirely and the ones below stay as they were.",
        "The backend detects changes by the files' date and size (every 2 seconds) and restarts only the affected servers.",
      ],
      limits: ["A file larger than 512 KiB is rejected."],
    },
    {
      key: "lsp:notice-review",
      title: "Approving the command and settings a project asks for",
      where: [
        'banner at the top of the file "… is waiting for your approval" → "Review…"',
        'the effective configuration → "Review…"',
      ],
      what: "A cloned project can bring a `.dxtutor/lsp.json` that adds a server, changes a server's program, arguments, resolver, search folders or environment variable, or gives it `settings`/`initOptions` (which can make the server run commands, such as rust-analyzer's `check.overrideCommand`). With a different startup, the server does not start until you approve the EXACT command; with settings only, it starts with yours and the project's apply only after you approve them.",
      howTo: [
        "Open a file of the language: the banner names the server and what is waiting (the command, or the settings).",
        '"Review…" opens the approval dialog with the program (full path), the arguments, the folder where it runs, the project\'s settings/initOptions and what they replace, the file that asked for it and what changed. If the program is inside the project folder, the dialog says so.',
        "Approve so that the server starts (or receives the project's settings); reject and nothing the project asked for runs (you can review it again later).",
      ],
      flow: [
        "The rule lives in Rust: `lspconf::approval_request` decides whether a server needs approval; `lsp.rs::gate` either does not launch it (startup changed) or launches it with the trusted settings (`Effective::trusted_config`), and `lsp_server_status` returns the request (`blocksStart`, `config`).",
        "`lsp_approve_server` checks the hash that was shown (if the command changed in the meantime, it refuses), writes the decision to the audit log BEFORE anything else (`audit_record`, action `lsp.server.approve`; without audit it does not approve) and stores the approval in `<app config>/lsp-trusted.json` (0600), never in the project.",
        "The approval is tied to the project, the server, the program found, the startup fields, the settings and initOptions and, for a program inside the project, its contents: if any of them changes, it asks again. Once the settings are approved, the running server receives them (`didChangeConfiguration`; new initOptions restart it).",
      ],
      tips: [
        "Root markers, the name and the extensions run nothing: they do not ask for approval. Your `lsp.json` is trusted.",
      ],
    },
    {
      key: "lsp:cmd-effective",
      title: "Seeing the effective configuration",
      where: ['command palette: "LSP: Show Effective Language Server Configuration"'],
      what: "Shows, for each server, the entry dxtutor uses after merging everything: where it came from (bundled, user, project), the languages it serves, the settings, and whether it is waiting for approval. It also reports the state of the two override files.",
      howTo: [
        'Command palette → "LSP: Show Effective Language Server Configuration". It opens at the server of the open file.',
        "Choose another server in the list (those marked with * were changed by an override).",
      ],
      flow: [
        "`lsp_config(root)` reads again the files that changed and returns the effective registry, the file reports and the pending approvals.",
      ],
    },
    {
      key: "lsp:config-errors-open",
      title: "Ignored settings warning",
      where: ['red card in the corner "Language server settings ignored"'],
      what: "When your `lsp.json` or `.dxtutor/lsp.json` has an error, dxtutor ignores that file (the ones below still apply) and says which one it is and what is wrong, with the location (`servers[2] (rust): unknown field comand`, `line 4 column 3`).",
      howTo: [
        '"Open" opens the file so you can fix it; when you save, the card goes away by itself.',
        '"Dismiss" hides it until the error changes.',
      ],
      flow: [
        "The errors come from `lsp_config` (`userFile`/`projectFile.errors`); the warning only repeats when the errors change.",
      ],
    },
    {
      key: "lsp:vsix-languages",
      title: "Languages brought by a VS Code extension (VSIX)",
      where: [
        '"Extensions" panel → install from Open VSX or from a .vsix (+)',
        'extension page → "What this extension adds here"',
      ],
      what: "An installed extension that declares a language dxtutor does not know yet (Apache for `.htaccess`, Perl, `go.mod` from the Go extension) becomes an editor language: the file is recognized by full name, pattern, extension or first line, and gets highlighting from the extension's grammar (JSON or XML `.tmLanguage`), Ctrl+/ with the comment from `language-configuration.json` and the name in the status bar. If dxtutor's language registry says so, the file goes to that extension's language server (installing the Go extension gives gopls to `go.mod`, `go.sum` and `go.work`). Uninstalling or disabling the extension removes everything it brought.",
      howTo: [
        "Install the extension (from Open VSX or from a .vsix file) and open a file of that language.",
        "On the extension page, each language says whether it is new to the editor or already in dxtutor, which files it recognizes, which language server it has (or that it has none) and which files stay with dxtutor's registry.",
        "An extension installed before this version only saved the file extensions: the page asks you to reinstall it.",
      ],
      flow: [
        "On install, `readFromVsix` reads each language's `extensions`, `filenames`, `filenamePatterns`, `firstLine` and `aliases` (the first one is the name), and the grammars in JSON or XML property list (`ext/domain/plist.ts`); everything is stored in `vsx-contrib`.",
        "The languages of enabled extensions, merged by id, enter the language registry UNDERNEATH it (`useContributed`): the editor, the explorer and the LSP client ask there. The registry always wins: a file it already recognizes (by name or extension) stays with it, and the extension page says so.",
        "Within the extensions: the full name, then the longest pattern, then the longest extension (`.d.ts` before `.ts`); the first line only when the name says nothing (the registry's first). A language with the id of a registry one (`python` with `.pyw`) IS that one, server included.",
        "Server: only the registry one that names the extension in `vscodeExtensions` and the language in `vscodeLanguages` (gopls lists `go.mod`, `go.sum`, `go.work`; `go.asm` from the same extension gets no server, and `pip-requirements` from the Python extension never goes to pyright). The extension's language id is the `languageId` the server receives. Overrides (P2), approval and install recipes (P3) stay the same.",
        "The backend receives the whole list (`lsp_contributions`) before the client decides a file's language and whenever it changes (bus `ext:languages`); when it changes, an open document that lost its server is closed on it.",
      ],
      tips: [
        "In your `lsp.json` you can give `vscodeLanguages` to a server so that it serves another language that one of its extensions brings.",
      ],
      limits: [
        "There is no extension host: the extension's JavaScript never runs, and an extension never brings a server's command: the server is always the registry's.",
        "Grammars that include other grammars (`source.js`…) get no highlighting in those blocks; rules that end at the end of the line (`\\n`) or use `\\G` (Perl's comment) are not yet handled well by the highlighting.",
      ],
    },
    {
      key: "lsp:cmd-servers",
      title: "Seeing the running language servers",
      where: ['command palette: "LSP: Show Running Language Servers"'],
      what: 'Lists the running language servers: the name, the folder, the PID, the state (starting, indexing, ready), the files open in each one or how long it has been idle and when it will stop, and the memory it uses. "Restart" restarts a server, "Stop" stops it and "Show log" opens the server log in the Output panel.',
      howTo: [
        'Command palette (Ctrl+Shift+P) → "LSP: Show Running Language Servers". The list updates by itself while it is open.',
        'A server that is stuck or using too much memory: "Restart" stops it and starts it again, with the files you have open.',
        'You do not need a server right now: "Stop" stops it at once. It starts again by itself when a file of its language needs it.',
        '"Show log" opens the "Language servers" channel in Output: what each server wrote (errors, warnings) and when it started, stopped and why.',
      ],
      flow: [
        "`lsp_servers` returns the list (`src-tauri/src/lsp/lifecycle.rs::list`); the memory is that of the server and the processes it started, read from the system (`tutor_eval::procinfo`, on Linux and macOS). The screen (`ui/servers-view.ts`) reads it again every 2 s and as soon as the backend says it changed (`lsp://servers`).",
        '"Stop" (`lsp_server_stop`) and "Restart" (`lsp_server_restart`) stop the server as the protocol requires: `shutdown`, then `exit`, and the process is reaped; if it does not exit in time (2 s + 1 s), it is killed along with what it started (its process group).',
        "Each server's log (stderr and the error, warning and information `logMessage` messages) is kept in the backend in a bounded ring (500 lines, 256 KiB), masked by the data protection rules before it leaves; it reaches Output through the `lsp://log` event and is read again with `lsp_server_log` (for example, after you change language).",
      ],
      tips: [
        "A server that dies on its own also shows up in the log, with the exit code, and starts again on the next request.",
      ],
      limits: [
        "Memory is only shown on Linux and macOS.",
        'Stopping a server does not turn it off: the next request from a file of its language starts it again. To turn it off for good, use `"server": null` on the language, in your `lsp.json`.',
      ],
    },
    {
      key: "lsp:resources",
      title: "Idle servers and the server limit",
      where: ["automatic", 'your `lsp.json`: "resources"'],
      what: "Closing a file tells the server (`didClose`). A server with no open files and no use for 10 minutes stops by itself, and at most 6 run at once: when one too many starts, the least recently used one with no open files stops. A server with open files is never stopped for this: if all the remaining ones have open files, the editor tells you. Closing the folder (or opening another) and quitting dxtutor stop its servers.",
      howTo: [
        "You do not need to do anything: close the tabs you do not need and that language's server eventually stops; it starts again when you open one of its files.",
        'To change the times, in your `lsp.json` (command palette → "LSP: Open User Language Server Settings"): `"resources": { "idleMinutes": 10, "maxServers": 6 }`. `idleMinutes` 0 leaves idle servers running until you close the folder; `maxServers` goes from 1 to 32.',
      ],
      flow: [
        "Closing a tab (bus `editor:tab-closed`), deleting or renaming an open file (`workspace:changed`) → `lsp_did_close` → `didClose` to the servers that have it open, and the backend forgets it.",
        "Every 30 s the backend looks for servers with no open files and unused for `idleMinutes`; when a server starts, it applies the limit (`lifecycle::select_stops`). The decision and the handing of a server to a request happen under the same lock, so a stopped server never receives a request: the next request starts another, which is only used after `initialize`.",
        "Opening another folder (`dx:workspace`) → `lsp_folder_closed` with the previous one; quitting the app → all stop and are reaped before it closes.",
        "The `resources` are only read from YOUR `lsp.json` (a project's cannot change them: it is an error and the file is ignored).",
      ],
      limits: [
        "The limit does not stop a server with open files: with many languages open at once, there can be more servers than the limit (the editor warns you).",
      ],
    },
    {
      key: "lsp:bundled-grammars",
      title: "Highlighting without an extension: the grammars that ship with dxtutor",
      where: ["editor (automatic)"],
      what: "A Python, Go, Java, Shell, Makefile or Dockerfile file gets real syntax highlighting (keywords, strings, comments, numbers) even with no extension installed: dxtutor ships the TextMate grammars for those languages, copied as they are from VS Code. The grammar of an installed extension for the same language always wins. Other languages keep the usual highlighting.",
      howTo: [
        "Open a `.py`, `.go`, `.java`, `.sh`, a `Makefile`, a `Dockerfile` or a script with `#!/usr/bin/env python3`: the highlighting arrives as soon as the grammar loads (the first time, after a moment).",
        "Want different highlighting for the language? Install an extension from Open VSX that brings the grammar: it becomes the one used.",
      ],
      flow: [
        "`languages/grammars/manifest.json` says which grammar serves which registry language and pins each file by sha256 (VS Code repository, tag 1.148.0); `npm run grammars:verify` downloads them again and checks them. The licenses are in `languages/grammars/THIRD-PARTY-NOTICES.md`.",
        "The editor (`paintEd`) asks the extensions first (`vsxHighlight`); with no answer, `lsp/application/fallback-highlight.ts`: it loads the grammar through its own `import()` and tokenizes with the same “lite” tokenizer as the extensions.",
        "Highlighting is incremental: it keeps each line's HTML and tokenizer state and only tokenizes again the lines that changed (300 at most each time); the rest of a large file is done in chunks and the editor repaints when it finishes.",
        "The tokenizer (`ext/domain/textmate.ts`) now reads each line with its `\\n` and gives `\\G` the right anchor (where the `begin` of the open rule ended, on that line), like `vscode-textmate`: before, a rule that ends at `\\n` or at a `(?!\\G)` never closed, and a comment colored the rest of the file, also in extension grammars (Perl, for example).",
      ],
      limits: [
        "Only these six. C# and Swift were left out (the “lite” tokenizer does not understand some of their expressions: in C# a `///` comment colored the rest of the file), C++ is too big (678 KB), CSS loses half its patterns; Ruby, Lua, Dart and C already work, but were left out to keep the set small.",
        "The “lite” tokenizer does not `include` other grammars: SQL inside a string, for example, gets no highlighting.",
      ],
    },
    {
      key: "lsp:words",
      title: "Word completion when there is no server",
      where: ["editor: when you type 2 letters of a name", "Ctrl+Space"],
      what: "When no language server suggests anything (it is not installed, there is no folder open, or it answered with no suggestions), the completion list shows the words already written: those in the file (nearest to the cursor first) and those in the other open tabs of the same language; then the language's usual keywords and names (`func`, `println!`, `fmt.Println`), so that a new file (a Learning Track exercise) also has suggestions. The list says at the top that they are words from your open files, and each word says where it comes from. They are never mixed with the server's suggestions.",
      howTo: [
        "Type 2 letters of a name: the list opens by itself. Ctrl+Space opens it at any time (also in Markdown, where it does not open by itself).",
        "↑/↓ choose, Enter or Tab accept, Escape closes: the same keys as the server completion.",
      ],
      flow: [
        "The completion hooks (`lsp/ui/completion-hooks.ts`) ask the server first; with no suggestions, they ask `lsp/application/word-completion.ts`, which collects the words (`lsp/domain/words.ts`: letters, digits, `_` and `$`, at least 3 characters; the one you are typing does not count).",
        "The other tabs are read through the stores (`app/store`), 8 at most, only those of the same registry language.",
        "The keywords come from `lsp/domain/keywords.ts`, by the language registry `id`, and appear marked as keyword.",
      ],
      tips: ["A word identical to what you already typed does not appear, so that Enter is still a new line."],
      limits: ["These are only words: it knows no types, members or imports. For that, use the language server."],
    },
    {
      key: "lsp:block-comment",
      title: "Block comment (Ctrl+Shift+A) and Ctrl+/ without line comments",
      where: ["editor: Ctrl+Shift+A (or Shift+Alt+A)", "editor: Ctrl+/"],
      what: "Ctrl+Shift+A wraps the selection in the language's block comment (`/* … */`, `<!-- … -->`, `--[[ … ]]`, `{- … -}`) or removes the comment around it; with no selection, it inserts an empty comment with the cursor in the middle. In a language with no line comment (CSS, HTML, Markdown), Ctrl+/ comments the selected lines with a single block comment.",
      howTo: [
        "Select the text and press Ctrl+Shift+A; press it again to uncomment (or with the cursor inside the comment).",
        "In a language with no block comment (Python, YAML, Shell), the editor tells you and leaves the text alone: use Ctrl+/.",
      ],
      flow: [
        "The markers come from the language-configuration of an installed extension, if it has one; otherwise from the `blockComment` of the language registry (`languages/registry.json`, validated by `langreg::validate`: two markers without spaces). Your `lsp.json` can also give it.",
        "`lsp/domain/comments.ts` does as VS Code does: it looks backwards for the opening on the line where the selection starts and forwards for the closing on the line where it ends; a closing in the middle means two comments, so it adds another around them.",
      ],
      limits: [
        "In a file editor, Ctrl+Shift+A no longer opens the assistant (as in VS Code on Linux); outside the editor it still opens it, and Ctrl+L takes you to the chat.",
        "Commenting around an existing comment nests them: in C or CSS that does not compile.",
      ],
    },
    {
      key: "lsp:format-fallback",
      title: "Format Document without a server: only what is safe",
      where: ["editor: Shift+Alt+F"],
      what: "Without a server to format the file, Shift+Alt+F removes trailing spaces, re-indents in the file's OWN style the lines that use the other character (a tab in a file of spaces, or the reverse) and leaves a single final newline. It never splits or joins lines, or touches the middle of a line. The notice says what changed, what was left on purpose and why.",
      howTo: [
        "Shift+Alt+F in the editor. With a language server that formats the language (desktop with the folder open), it does the formatting; this one only runs when it does not.",
      ],
      flow: [
        'The `lsp/domain/safe-format.ts` decides the style from the file\'s lines (tabs or spaces, and the width of one level) and returns a report; `lsp/application/fallback-format.ts` turns it into the notice sentence. dxtutor\'s "Format Document" (`ext-engine.ts`, `formatDoc`) uses it.',
        "With the server formatter on, the global shortcut does not format before it (`services.lspFormat`): before, both ran.",
      ],
      tips: ["CRLF line endings stay CRLF."],
      limits: [
        "Where whitespace is syntax it changes nothing: trailing spaces on a Markdown line (they are line breaks), the indentation of a Makefile, a shell script (`<<-`), YAML or Haskell, and nothing at all in a `.diff`/`.patch`.",
        "A file with no dominant style (as many lines with tabs as with spaces) is not re-indented.",
      ],
    },
    {
      key: "lsp:usages",
      title: "Who uses each function (Rust)",
      where: [
        "editor: at the end of the line that defines the function",
        'command palette: "Rust: Who Uses This Function"',
        'command palette: "Rust: Show or Hide the Uses of Each Function"',
      ],
      what: "In a Rust file, each function shows at the end of its line how many times the name appears in the project. A click opens the list of places, and choosing one takes you there.",
      howTo: [
        'Open a `.rs` file from a folder and click the note ("3 uses"). From the keyboard: put the cursor on the function\'s line and choose "Rust: Who Uses This Function" in the command palette.',
        'To hide them, "Rust: Show or Hide the Uses of Each Function". The choice is remembered.',
      ],
      flow: [
        "`file_usages` (`tutor_eval::codemap`) counts the name in every `.rs` file of the folder, using the text you have on screen; it keeps each file's count until it changes. The editor asks for it when the file opens and 1.2 s after you stop typing.",
        "The list comes from `symbol_relations`, with the same rule, so both numbers match.",
      ],
      tips: ["Shift+F12 asks the language server, which tells apart two functions with the same name."],
      limits: [
        'It is by name: with two `new` functions, the note says "of this name" and how many definitions there are.',
        "Rust only. `main` and tests get no note: Rust calls them, not your code.",
        '"no uses found" does not mean you can delete it: a trait method or an exported function can be called from outside.',
      ],
    },
  ],
};
