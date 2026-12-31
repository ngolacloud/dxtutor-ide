# Languages

Syntax highlighting works without installing anything. For live errors, go to definition, rename and type-aware completion, the editor uses each file's language server: rust-analyzer, typescript-language-server, pyright, gopls, jdtls and others.

## Install the missing server

When you open a file without a server, a banner at the top says which one is missing and how to install it.

1. Choose how to install it.
2. Press **Install** and confirm the exact command.
3. The server starts on the open file, without restarting the IDE.

The installation goes into the dxtutor folder, not into your system. With `apt` or Homebrew, the IDE only shows the command: copy it, run it and press **Check again**.

Without a server, you still have word completion, comments and simple formatting.

## Change the configuration

| For whom | File | How to open (command palette) |
|---|---|---|
| For you | `lsp.json` | LSP: Open User Language Server Settings |
| For the project | `.dxtutor/lsp.json` | LSP: Open Project Language Server Settings |

A command requested by the project only runs after you approve it.

## VS Code extensions

In the **Extensions** view you install packages from [Open VSX](https://open-vsx.org) or a `.vsix` file.

::: warning What an extension can do here
dxtutor applies what the extension declares: themes, snippets, grammars and languages. The extension's JavaScript code never runs, so an extension that depends on it does not work.
:::

Details in [Language servers](/reference/actions/lsp).
