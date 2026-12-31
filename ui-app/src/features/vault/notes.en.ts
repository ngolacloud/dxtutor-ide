/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */
import type { FeatureText } from "../../app/notes/types";

export const VAULT_NOTES_EN: FeatureText = {
  id: "vault",
  title: "Vault: secrets, session and dynamic credentials",
  summary:
    "The Vault tab connects the IDE to HashiCorp Vault without the token ever reaching the screen: the session lives in the system keychain. It shows the metadata of secrets in every environment, values only for `local`, and issues short-lived credentials to a terminal.",
  updated: "2026-11-26",
  actions: [
    {
      key: "vault:open-tab",
      title: "Connect and sign in",
      where: ["command palette: “Vault: Secrets, Sign-in and Dynamic Credentials”", "status bar › “Vault · …”"],
      what: "Points the IDE at a Vault (address, namespace, OIDC mount, role) and signs in through the browser (OIDC) or by pasting a token. The token goes to the system keychain and never comes back to the interface.",
      howTo: [
        "Type the address and, if you need them, the namespace and the OIDC role.",
        "“Sign in with the browser” opens the browser; it returns on its own when you are signed in.",
        "Or “Paste a token…” (a hidden field).",
        "“Renew” renews the session; “Sign out” revokes the token and deletes it from the keychain.",
      ],
      flow: [
        "OIDC: Rust asks Vault for the URL, opens the browser and waits at `127.0.0.1:8250/oidc/callback` (the same one the Vault CLI uses; the role has to allow it).",
        "The token stays in the keychain (Secret Service on Linux) under the account `vault:<address>#<namespace>`.",
        "The status bar shows who is signed in and how much time is left.",
      ],
      limits: ["On Linux it needs a GNOME Keyring or KWallet running."],
    },
    {
      key: "vault:path",
      title: "Secrets (KV)",
      where: ["Vault › Secrets (KV)"],
      what: "Browses secrets: metadata for every environment (versions, dates, custom metadata); key names and values only for `local`. Staging and production values never leave Vault.",
      howTo: [
        "Type the path (e.g. `apps/shop/local/db`) and “Browse”; folders open with a click.",
        "In a `local` secret, “Show…” asks for a reason and shows the value for 20 seconds.",
        "“Patch in a terminal…” opens a terminal with `vault kv patch … key=-`: you type the new value there, and the IDE never sees it.",
      ],
      flow: [
        "The environment is read from the path (`…/local/…`, `…/staging/…`, `…/production/…`); a path without an environment is treated as non-local. The refusal is in Rust.",
        "Showing a value goes to the audit log first; from then on the value is filtered out of requests to models and of the terminal.",
        "The terminal receives the token from the backend (`VAULT_TOKEN`) and masks it in the output.",
      ],
    },
    {
      key: "vault:dynamic",
      title: "Dynamic credentials",
      where: ["Vault › Dynamic credentials"],
      what: "Asks a secrets engine (e.g. `database`) for short-lived credentials. The screen only sees the lease; the values go to a terminal and the lease is revoked when that terminal ends.",
      howTo: ["Type the engine mount and the role and click “Issue credentials…” (it asks for a reason).", "“Open a terminal with them” opens a shell with `VAULT_DYN_*`.", "“Revoke” revokes right away."],
      flow: ["The request goes to the audit log first; the values stay in the backend until the terminal receives them.", "When the terminal closes, the backend revokes the lease and tells you."],
    },
  ],
};
