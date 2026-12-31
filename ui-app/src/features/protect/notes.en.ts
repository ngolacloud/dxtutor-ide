/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */
import type { FeatureText } from "../../app/notes/types";

export const PROTECT_NOTES_EN: FeatureText = {
  id: "protect",
  title: "Data protection: no secret leaves your machine",
  summary:
    "The IDE removes secrets from every request to a model, replaces personal data with placeholders that the response turns back on this machine, scans every commit it makes for secrets, masks them in the terminal and the debugger, and warns you in the editor when a `.tf` file keeps a secret in the state. The rules live in the backend.",
  updated: "2026-12-06",
  actions: [
    {
      key: "protect:redact",
      title: "Redaction before any request to a model",
      where: ["status bar › “N redacted”"],
      what: "Before each request to Co-Dev, the chat or the tutor, secrets are removed: known patterns (URLs with credentials, API keys…) and the values in the `.env` files of the open folder. The status bar counts how many have been removed.",
      howTo: ["There is nothing to do: open the folder and work. Hover over the count to see the total."],
      flow: ["The filter runs in the backend, as the last step before sending; each request that lost a secret is recorded in the audit log."],
    },
    {
      key: "protect:pseudonymize",
      title: "Personal data as placeholders: the model never sees it, the response gets it back",
      where: ["status bar › “N pseudonymized”"],
      what: "Before each request to a model, the personal data in the text (emails, phone numbers, IBANs, card numbers, Angolan NIF and BI, Brazilian CPF and CNPJ) is replaced with stable placeholders (`{{PII_EMAIL_1_…}}`). The model works with the placeholder; the response, the streaming text and the tool calls get the real values back on this machine, before you see them or anything runs.",
      howTo: ["There is nothing to do. Hover over the count to see how many different values have been sent as placeholders in this run."],
      flow: [
        "It runs in the backend, in the same last step that removes secrets, for Co-Dev, the chat, the tutor and the gateway. The placeholder → value map lives only in the process memory: it never goes to disk, to the conversation record or to the audit log, which records only the types of new values.",
        "Only what validates counts: an IBAN by mod 97 and the country length, a card by Luhn and the issuer, a CPF and CNPJ by their check digits; a NIF and a number without a country code only next to the word that says what they are (“NIF”, “tel”, “telefone”…), and afterwards anywhere in the same run.",
      ],
      limits: [
        "Secrets are still removed for good (`••••`), never replaced with placeholders.",
        "The model's signed reasoning is not touched, so that the next request does not fail; it never contains the values, because the model never saw them.",
        "When you reopen the app, the placeholders change: the first request of a resumed conversation does not use the prompt cache.",
      ],
    },
    {
      key: "protect:secret-scan",
      title: "Secret scan before each commit",
      where: ["Source Control › Commit", "Commit Composer, lanes, board, Co-Dev"],
      what: "Every commit the app makes is scanned: a secret in what is about to be committed, or files such as `.env`, `.tfstate` and keys, block it. The dialog shows the findings masked.",
      howTo: ["Remove the secret from the code (into an environment variable or Vault) and commit again.", "If you really need to, the dialog lets a commit through with a reason, which is recorded."],
      flow: ["The built-in rules always run; if gitleaks is installed, its rules are added (a line that both report appears once). The exception covers one commit for 2 minutes."],
      limits: ["A commit you make by hand in your own terminal is only scanned here with the pre-commit hook installed (below)."],
    },
    {
      key: "protect:hook",
      title: "Pre-commit hook: the same scan for terminal commits",
      where: ["command palette: “Protect: Install the Pre-commit Hook…”"],
      what: "Installs in the open repository a pre-commit hook that runs `dxt secret-scan --staged`: the same rules as the app, over what the commit contains. A commit made in a terminal with a secret or a `.env` is blocked, with the findings masked.",
      howTo: [
        "Install `dxt` once, from the dxtutor-ide repository: `cargo install --path crates/tutor-cli`.",
        "Open the project folder, run the command in the command palette and approve: the dialog shows the exact file and text that will be written.",
        "To remove it, delete the `pre-commit` file from the repository's hooks folder.",
      ],
      flow: [
        "The backend finds the hooks folder through git (it respects worktrees and `core.hooksPath`), records the installation in the audit log before writing the file, and the UI records the result.",
        "`dxt secret-scan` uses the built-in rules (plus gitleaks rules, if installed) and adds the secret values from the repository's `.env` files. It exits with 0 (clean), 1 (findings) or 2 (it could not run).",
      ],
      tips: ["`dxt secret-scan --all` scans what a `git commit -a` would include; `--working`, all changes."],
      limits: [
        "A pre-commit hook that is not from dxtutor (husky, lint-staged…) is never replaced: add `dxt secret-scan --staged` to it by hand.",
        "Without `dxt` on the PATH, the hook blocks the commit and says why.",
        "Git lets you skip any hook with `git commit --no-verify`; the hook is not a barrier against someone who wants to get around it.",
      ],
    },
    {
      key: "protect:mask",
      title: "Masked secrets and state files",
      where: ["terminal", "debugger", "editor (`.tf`, `.tfstate`)"],
      what: "The output of the terminal and of the debugged program shows `••••` in place of a known secret. A `.tf` file with a secret argument coming from a variable or a literal appears as an error in the editor and in Problems. A `.tfstate` file never opens in the editor.",
      howTo: ["In a `.tf` file, use write-only arguments (`password_wo`) or ephemeral Vault values, and mark secret variables `sensitive = true`."],
      flow: ["The terminal mask works chunk by chunk; the `.tf` findings come from the Problems scan when you save."],
      limits: ["A secret split across two terminal reads can get through."],
    },
  ],
};
