# Security and privacy

## What leaves your machine

| | Where it goes |
|---|---|
| Requests to Co-Dev with a service (Claude, OpenAI, Gemini) | To that provider, with the code the request needs |
| Requests to Co-Dev with local Ollama | They stay on your machine |
| Dictation audio | It stays on your machine |
| Checking for updates, extensions and courses | GitHub and Open VSX |

Before each request to a model, the IDE:

- **removes secrets**: API keys, addresses with credentials and the values of the folder's `.env` files;
- **replaces personal data with placeholders**: emails, phone numbers, IBAN, cards, NIF and BI. The model sees the placeholder and the answer gets the real value back, only on your machine.

The status bar counts how many were protected. Detection is pattern-based: it does not catch a secret that does not look like one.

## What Co-Dev can do

- **It only works in the folders you authorized**, in a system dialog.
- **Commands run in a sandbox**, on macOS and on Linux with bubblewrap: they write to the project, do not see your credentials and have no network. Leaving it always asks for your approval.
- **Anything risky always asks**, in every mode.
- **It is recorded**: approvals and the outcome go to the project's audit log.

::: warning Without a sandbox
On Windows, and on a Linux without bubblewrap, Co-Dev commands run without a sandbox and the conversation warns you. Use the Manual mode on code you do not know.
:::

## Other people's repositories

The hooks, MCP servers and language commands that a repository brings do not start until you trust them. Read them in `/commands` first.

## Commits

The IDE looks for secrets before each commit. See [Version control](./git#make-a-commit).

Details in [Data protection](/reference/actions/protect).
