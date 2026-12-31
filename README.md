# dxtutor IDE — desktop (Tauri 2 + Rust)

**English** · [Português](README.pt-AO.md)

A development environment for macOS, Windows and Linux with an assistant, Co-Dev, that works in the editor where you can see it: from the requirement to the code, the tests, the review and the deploy.

**Documentation:** <https://ngolacloud.github.io/dxtutor-ide/> — guides, video and reference (the site's source is in `docs/site/`).

## Install

The installers are on the [releases page](https://github.com/ngolacloud/dxtutor-ide/releases/latest): `.dmg` for macOS, `-setup.exe` or `.msi` for Windows, `.deb` for Debian and Ubuntu, `.rpm` for Fedora and `.AppImage` for other distributions. The steps for each system, including the warning on first launch, are in the [installation guide](https://ngolacloud.github.io/dxtutor-ide/guide/install).

The rest of this file is for people who build from source.

## Prerequisites

| System | What to install |
|---|---|
| All | Stable [Rust](https://rustup.rs), Node.js 20+ and git |
| Linux (Debian/Ubuntu) | `sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev libssl-dev patchelf` |
| macOS | Xcode Command Line Tools (`xcode-select --install`) |
| Windows | Microsoft C++ Build Tools and WebView2 (already included in Windows 11) |

Optional, for the infra features: `docker` (or `podman`) with compose, `kubectl`, and `kind`/`minikube`/`k3d` if the cluster is local.

## Run

```bash
npm install
npm run dev        # opens the application in development mode
npm run build      # produces the installer in target/release/bundle/
npm test           # UI tests (vitest) + Rust backend (cargo test --workspace)
npm run ui:test    # only the UI tests
npm run lint       # ESLint: strict on domains (features/*/domain), warnings on legacy code
npm run format     # Prettier on new code
npm run arch:check # architecture boundaries and IPC matrix
```

Because this is a Cargo workspace, artifacts go to `<root>/target/` (a single
`target/` for the whole app); ignore the orphaned `src-tauri/target/`.

To open a folder right away: `target/debug/dxtutor-ide /path/to/project`.
The last folder opened is reopened on the next start.

## Model keys

In **Settings → Models and providers**, paste the key into each provider's field and use **Test connection**.
The keys are stored in `keys.json` in the application's configuration folder (readable only by your user) and never pass through the interface once saved. Alternatively, the application reads the environment variables:

| Provider | Variable | API format |
|---|---|---|
| Claude | `ANTHROPIC_API_KEY` | Anthropic Messages |
| Codex / OpenAI | `OPENAI_API_KEY` | OpenAI Chat Completions |
| Gemini | `GEMINI_API_KEY` | Google's OpenAI-compatible endpoint |
| Ollama | — (local, `http://localhost:11434`) | OpenAI Chat Completions |

You edit each provider's model and endpoint in Settings (defaults: `claude-opus-5-5`, `gpt-4.1`, `gemini-2.5-flash`, `qwen3.5:9b`).

## What the app does

The editor, terminal, git, debugger, tests, infra and Co-Dev work with the real tools on your machine: there is no
demo data. The full list is in
[Everything dxtutor does](https://ngolacloud.github.io/dxtutor-ide/guide/features), and how the pieces work
together in [Software engineering with AI](https://ngolacloud.github.io/dxtutor-ide/guide/ecosystem).

## PairCode (XP pair programming)

*Pair → host a session* (Ctrl+Alt+P) generates a `dxp_…` token to send to the other developer; they choose *Pair → join with a token* and paste it.

- **Remote workspace**: the guest sees the host's project in real time. The guest's own folder is kept aside and comes back when they leave the session.
- **Driver and navigator**: one drives (types in the editor and in the shared terminal), the other follows the driver's open file, scroll and cursor, with the editor read-only. *Follow* turns following off so you can explore freely.
- **Passing control**: the navigator presses *Request control*; the driver receives the request and chooses *Give control* or *Not now*. The driver can also hand over control on their own initiative, and the host can take it back (*Take back*), because the machine is theirs.
- **The host is the source of truth**: the guest's edits are saved to the host's disk. The shared terminal runs on the host's machine. Git stays with the host: the guest uses it through the shared terminal when driving.
- **Video call**: it opens on connect, in a small window you can drag, with the other person's camera, yours as a thumbnail, and buttons for mic, camera, control and leaving. It uses WebRTC when both sides have it (Windows, macOS). The WebKitGTK in most Linux distributions comes without WebRTC; there the call goes through PairCode's own channel (JPEG video at 8 fps and 16 kHz audio), which is enough on a local network or VPN but uses more network. The **relay** badge in the window indicates that mode.
- **Security**: the token carries the host's addresses, the port (47821 by default) and a 256-bit key generated for the session. All traffic, including call signaling, is encrypted with ChaCha20-Poly1305 using that key; anyone without the token can neither join nor read anything. One guest at a time. Treat the token like a password.
- **Network**: the two machines must be able to see each other, either on the same network or on a VPN such as Tailscale or WireGuard. Over the internet without a VPN, the host opens the TCP port on the router and the guest fills in the *via* field with `address:port`. There is no public relay server yet.
- **Camera and microphone**: macOS asks for permission on the first call (text in `src-tauri/Info.plist`); on Linux the application enables the camera and microphone in WebKitGTK.

## Structure

The repository is a Cargo workspace: the dxtutor "brain" (`tutor-*` crates) +
the Tauri desktop shell. **The official, active UI is `ui-app/`** (see
`docs/architecture/ADR-0001-ui-app-oficial.md`) — the v7 prototype
componentized into TypeScript modules (Vite): `npm run ui:build` compiles with
`tsc` and bundles into `ui-app/dist`, which Tauri embeds (`frontendDist`).

The `ui/` and `ui-next/` folders are historical/experimental references, outside the
active build graph; do not change them as if they were the production UI. The
maintenance rules are in `AGENTS.md` and the architecture in
`docs/architecture/`.

```
crates/
  tutor-core           domain model + curriculum (competencies/CS2023/labs)
  tutor-eval           grader (isolated tests), complexity probe, review,
                       CodeMap, LSP, git (DAG + isolated worktree), arch (System Design)
  tutor-llm            hint/plan/fix providers, chat, tutor policy
  tutor-track          institutional record of attempts (SQLite)
  tutor-board          durable per-workspace kanban board (SQLite)
  tutor-tui            TUI editor (ratatui)
  tutor-cli            end-to-end proof of the brain (dxt demo)
ui-app/index.html      shipped interface (componentized v7 prototype)
ui-app/src/boot.ts     startup: globals on window that the rest consumes by name
ui-app/src/app/        composition: state (store), delegated actions, commands/menus, startup, styles (styles.ts)
ui-app/src/features/   the features (each with its own CSS)
ui-app/src/bridge.ts   connects the interface to the backend (only acts inside the application)
ui-app/src/pair.ts     PairCode: session, sync, control, call
ui-app/public/         static files served as-is (jszip.min.js)
src-tauri/src/
  main.rs              thin entry point; lib.rs registers the IPC commands
  lib.rs               dxtutor's rich commands (study, git, debug, LSP, agent,
                       devcontainers, arch, board) + PairCode
  bridge.rs            generic v7 commands (workspace/exec/llm/keys/vsix)
  fsops.rs lsp.rs pty.rs debug.rs board.rs …  modules by domain
  pair.rs              PairCode: token, encrypted WebSocket channel, one guest at a time
src-tauri/Info.plist   camera and microphone permission texts (macOS)
src-tauri/Entitlements.plist   what the signed app may ask macOS for: camera and microphone
scripts/selftest.sh    end-to-end smoke test
scripts/pairtest.sh    two paired instances, with fake camera and microphone
.github/workflows/     builds for Linux, Windows and macOS (installers in a draft release)
```

## Releases: signing, notarization and updates

A `v*` tag runs `build.yml` on all three systems and creates the release **as a draft**. Each piece is included only when its
secrets exist (`scripts/release-config.mjs` says in the log what was included and what was missing; `scripts/release-tauri.sh`
passes Tauri only the secrets that have a value):

| Piece | Secrets (`Settings → Secrets → Actions`) | Variables (`… → Variables`) |
|---|---|---|
| **Updates** (Tauri minisign, `latest.json`) | `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | `TAURI_UPDATER_PUBKEY` |
| **macOS**: Developer ID | `APPLE_CERTIFICATE` (the `.p12` in base64), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY` (`Developer ID Application: Name (TEAMID)`) | — |
| **macOS**: notarization (App Store Connect API) | `APPLE_API_ISSUER`, `APPLE_API_KEY` (the id), `APPLE_API_KEY_P8` (the contents of `AuthKey_<id>.p8`) | — |
| **Windows**: Authenticode via Azure Artifact Signing | `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_TENANT_ID` (a registered app with the *Artifact Signing Certificate Profile Signer* role) | `AZURE_SIGNING_ENDPOINT` (`https://<region>.codesigning.azure.net`), `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE` |
| **Require everything** on a tag (a missing piece fails the build) | — | `REQUIRE_SIGNING=true` |

- **The update key** is generated once, outside the repository: `npx tauri signer generate -w ~/.tauri/dxtutor.key`.
  The file's contents go into `TAURI_SIGNING_PRIVATE_KEY`, those of the `.pub` into `TAURI_UPDATER_PUBKEY`. **Losing the private
  key leaves existing installations without updates**: keep it in a vault.
- **Publishing is the decision:** the app asks for the `latest.json` of the last **published** release; a draft reaches
  no one. Each download is verified by its signature and by the version it signs (`requireSignedVersion`, no
  downgrades). On Linux only the AppImage updates itself.
- **Without an Apple certificate**, the macOS app gets a local signature (`signingIdentity: "-"`): without it, a downloaded
  app appears as "damaged". With the `APPLE_SIGNING_IDENTITY` secret, that identity signs.
- **Each package is installed on its system** before anyone publishes it (`scripts/install-check.sh` and `.ps1`): it installs, the
  command line responds and the window stays open. `SHA256SUMS.txt` is made from the files that are in the release.
- **Try before tagging:** `build.yml` run manually (`workflow_dispatch`) leaves the installers in the run.
- After each signed build, the workflow proves it: `codesign --verify`, `spctl --assess` and `stapler validate` on
  macOS, `Get-AuthenticodeSignature` on Windows.

## Smoke test

`sh scripts/selftest.sh` creates a temporary repository, opens it in the application and goes through the self-test steps; on Linux it always runs off-screen (inside `xvfb-run`, without `WAYLAND_DISPLAY`; `--on-screen` to use the screen) and ends with the verdict read from the JSON report (0 passed, 1 failed, 3 a requested step did not run). `--only step,step` runs only those (`--list` shows the names), `--report FILE` saves the report, `--no-build` uses the existing binary.

`sh scripts/pairtest.sh` opens two instances on the same machine. It tests joining with the token, read-only mode, following, requesting and accepting control, the guest's edit saved to the host's disk, the shared terminal and video and audio in both directions.

## Security

The CSP only allows the application's own scripts and styles (`script-src 'self'`, `style-src 'self'`): no inline script, handler or style has any effect. The interface makes no network requests: calls to the models go out from the Rust backend.

## Troubleshooting

- **The window opens empty (only the dark background).** On Linux, an incompatible font
  cache (`~/.cache/fontconfig`, written by a newer fontconfig, for example from
  a Flatpak/Snap app) makes WebKitGTK block before drawing the page. Rebuild it:
  `mv ~/.cache/fontconfig ~/.cache/fontconfig.bak && fc-cache -r`.
- **Resume a Co-Dev conversation.** With a folder open and a provider selected,
  type `/retomar` in the Co-Dev panel to pick an earlier conversation of the project.
  Conversations are stored in `~/.config/dxtutor/sessions/` (outside the repository).
- **Co-Dev commands (agent v2).** `/plano <request>` — investigates read-only and
  proposes a plan for you to approve before touching files; `/reverter` — restores the
  files to how they were before a request (git repositories only; the conversation stays);
  `/retomar` — continues an earlier conversation.
- **Extend Co-Dev per project** (`/comandos` shows what exists):
  - `.dxtutor/commands/<name>.md` — a `/name` command; the text is the request, `$ARGUMENTS`
    receives the rest of the line;
  - `.dxtutor/skills/<name>/SKILL.md` — specialized instructions (`name:` and
    `description:` header), read by the agent when they apply;
  - `.dxtutor/memory/*.md` — project memory, read at the start of each conversation;
  - `.dxtutor/hooks.json` — commands before/after tools and at the end of the turn;
  - `.dxtutor/mcp.json` (and `~/.config/dxtutor/mcp.json`) — MCP servers
    (`{"mcpServers": {"name": {"command": "...", "args": [...]}}}`).
  The project's hooks and MCP servers run commands defined by the repository: they only
  start after you trust them in `/comandos`, and they ask for trust again if the
  file changes.
- **Co-Dev composer** (like the Claude chat): **＋** attaches text files from your
  computer or mentions project files (they appear as chips above the box, with the
  active file); **/** (or `/` in an empty box) opens the actions — clear, rewind,
  resume, export the conversation as Markdown, model and effort, `/plano`, `/comandos`,
  tests, lint; the model chip picks model and effort (effort applies to new
  conversations and only Claude uses it); the mode button picks Manual, Assisted, Plan
  (the next message goes as `/plano`) or Auto — **Shift+Tab** cycles through them; the
  "agents" chip shows the conversation's sub-agents. While the agent works, Enter queues the
  message (it is sent when the turn ends) and the send button becomes stop. The
  microphone uses local whisper.cpp (see below).
- **The same chat for all providers.** The Claude composer is the standard: switching
  provider only changes the models listed in the model chip (that provider's; on Ollama, the
  ones installed on the local server) and what it supports (effort is Claude only). "Other
  providers…" switches provider; "Model settings" opens the keys and endpoints.
- **Local dictation (microphone) with whisper.cpp.** The audio does not leave your machine: it records with the
  system recorder (`pw-record`, `parecord`, `arecord` or `ffmpeg`) and transcribes with
  `whisper-cli`. Install once with `scripts/setup-whisper.sh` (builds whisper.cpp and
  downloads the `large-v3-turbo-q5_0` model to `~/.local/share/dxtutor/whisper`;
  `scripts/setup-whisper.sh small` for one that is 3× faster on CPU but makes more errors). In the
  composer: click the microphone to record, and again (or Enter) to transcribe; Esc cancels.
  - **macOS:** `brew install whisper-cpp ffmpeg` and the model in `~/.local/share/dxtutor/whisper` (with nothing installed, the
    microphone shows the commands to copy). On the first recording the system asks whether dxtutor may use the microphone.
  - **Language:** the language of the interface by default; change it in "/ → Dictation language…" (Português, English,
    Automatic). Avoid automatic: on short phrases whisper turns Portuguese into
    garbage ("ande, ande, ande…").
  - **Speed:** on CPU, ~5–9 s per phrase with the turbo model; with a GPU, ~0.8 s (measured
    on an RTX 4060). For GPU: `sudo apt install libvulkan-dev glslc` and run
    `scripts/setup-whisper.sh` again — it builds with Vulkan (NVIDIA, AMD and Intel), picks the
    dedicated GPU (on a laptop the integrated one is slower than the CPU) and saves it in
    `~/.local/share/dxtutor/whisper/gpu-device` (`DXTUTOR_WHISPER_DEVICE` overrides it).
  - `DXTUTOR_WHISPER_BIN` and `DXTUTOR_WHISPER_MODEL` point to another binary/model.
- **Co-Dev with other providers.** The agent (real tools, permissions, checkpoints,
  `/plano`, `/reverter`, `/retomar`, hooks, MCP, skills) works with Claude, Codex/OpenAI,
  Gemini and Ollama — choose in the conversation's model selector. Only Claude has visible
  reasoning, automatic compaction of long conversations and server fallback; the first
  answer from another provider says what is missing. Ollama models without tool support
  (e.g. `gemma2:2b`) switch to text mode on their own; for the full agent use one with
  native tool calls (`qwen3.5:9b`, the default, `qwen3`, `llama3.1`). `qwen2.5-coder` says it has
  them, but writes the call as JSON text and the agent does not act.
- **Board → agent.** On a Board card, "⚡ Agent" hands the issue to Co-Dev: it investigates,
  proposes a plan for you to approve and implements.
- **Go back to the old Co-Dev harness.** In the page console:
  `localStorage.setItem("dx2.codevLegacy", "true")` (and `removeItem` to return).
