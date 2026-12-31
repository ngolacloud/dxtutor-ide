/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */
import type { FeatureText } from "../../app/notes/types";

export const NEWPROJECT_NOTES_EN: FeatureText = {
  id: "newproject",
  title: "New Project: a complete project from the Delonix templates",
  summary:
    "Creates a new project that is already complete (code, tests, Dockerfile, compose, CI, ADRs, runbooks and dotfiles) from the same templates as `delonix init -t` (Rust, Go, Node.js, FastAPI, Django, NestJS, Next.js, Laravel, nginx, Apache httpd, HAProxy, Odoo and WordPress), and opens it right away as your workspace.",
  updated: "2026-12-25",
  actions: [
    {
      key: "welcome:newProject",
      title: "Create a new project",
      where: ["Welcome › Start › New Project…", "File menu › New Project…", "command palette › File: New Project…"],
      what: "Opens a dialog with one card per template, grouped into Languages, Frameworks, Web servers and Applications. You pick one, give the name, the folder it goes in and the version, and the project is created and opened as your workspace.",
      howTo: [
        "Open New Project and pick the card (for example, FastAPI).",
        "Type the name (lowercase letters, digits and hyphens), and confirm the folder it goes in and the version.",
        "In a template with dependencies, the “Install the dependencies” box is on, with the command (`pnpm install`, `uv sync`, `cargo fetch`, `go mod download`, `composer install`). Turn it off to create the project without going to the network: only the lockfile remains.",
        "Click “Create project” and confirm in the dialog, which shows exactly what will happen and the install command.",
        "While it creates the project, the dialog shows each phase (writing the files, generating the secrets, installing the dependencies (with the output), git init and the first commit, opening as your workspace) with its status.",
        "The project opens as your workspace; the phases stay visible with the git and dependency summary.",
      ],
      flow: [
        "The templates are the Delonix ones (`bins/delonix/templates`), copied by `scripts/sync-delonix-templates.sh` to `templates/projects/` (the source commit is in `SOURCE`) and embedded in the binary by the `tutor-scaffold` crate.",
        "`project_new_plan` validates the name (a DNS label), the version (those in `template.meta`) and the folder (new or empty), and says what will happen; it writes nothing.",
        "`project_new` replaces the tokens (`__NAME__`, `__MODULE__`, `__PORT__`, `__TLS_PORT__`, `__TEMPLATE_VERSION__`, `__DISTROLESS_REGISTRY__`) in contents and paths, writes `.env` (0600) with random secrets from `.env.tmpl`, installs the dependencies with the template's package manager (the command belongs to the backend, `tutor_scaffold::install_command`, which also writes the lockfile; with installation off, it only generates the lockfile), runs `git init` on `main` and the commit `chore: scaffold`. It is recorded in the audit log of the new project, before and with the result.",
        "Each phase reaches the UI as it happens (`scaffold://progress`) and the install output line by line (`scaffold://output`, the last 400 lines); the installation runs in its own process group and stops after 15 minutes.",
      ],
      tips: ["`.env` never goes into the commit (the template's `.gitignore` excludes it); the secrets belong only to this project."],
      limits: [
        "Desktop app only.",
        "The local certificate for templates with HTTPS (the `tls/` folder) is not generated: create it with `scripts/tls.sh` or with `delonix init`.",
        "Without the package manager (uv, pnpm, cargo, go, composer) installed, the install phase is skipped and the summary says which command to run.",
        "The installation cannot be cancelled midway: it stops on its own after 15 minutes.",
      ],
    },
    {
      key: "newproject:owner",
      title: "Create a service ready to deploy (golden path)",
      where: ["New Project › Ready to deploy › one of the “…, ready to deploy” cards"],
      what: "A service in Go, Rust, Node.js, FastAPI, NestJS, Next.js, Django or Laravel, with the path to production already connected: the pipeline that publishes and signs the image, the Kubernetes manifests and the guided deploy configuration. Django and Laravel also bring the SQLite database on a volume.",
      howTo: [
        "Pick the card for your language and, besides the name, type the GitHub user or organization where the repository will be.",
        "Create the repository on GitHub with the same name and push `main`: the `image` workflow checks, publishes to `ghcr.io` and signs.",
        "The summary of that run gives the command (`sh scripts/use-image.sh …`) that puts the image in the manifest; commit it, open the pull request and ask for approval.",
        "After the merge, run the guided deploy to Staging and to Production. The project's `docs/golden-path.md` file has the whole path.",
      ],
      flow: [
        "It is the Delonix template (`templates/projects/<name>`) with the files from `templates/golden` on top (the shared ones in `_common` and the template's own); the Delonix ones do not change.",
        "`.dxtutor/deploy.json` only accepts images signed by the `image` workflow of that repository's `main` (cosign, with no key to keep).",
        "The image is always referenced by digest: a tag could change after the deploy was approved.",
      ],
      limits: [
        "Django and Laravel only start in production with their key in Vault, read by the cluster into a secret named after the project. `docs/golden-path.md` explains how.",
        "In Django and Laravel there is only one pod and each deploy stops the service for a moment: two pods would write to the same SQLite file. There is no canary or blue-green.",
        "Nobody backs up the data volume: that is up to you.",
        "The image is for amd64 nodes (the Go one also for arm64). For another architecture, change `PLATFORMS` in the `image` workflow.",
        "The IDE does not create the repository on GitHub or protect `main`: that is up to you.",
        "The cluster has to be able to download the image: make the package public or give the namespace a pull secret.",
        "Vault, the error budget and change windows are left to connect, and production asks for a reason while they are not.",
      ],
    },
  ],
};
