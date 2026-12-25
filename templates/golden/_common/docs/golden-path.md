# From a commit to production

This project starts with its pipeline and its deploy already connected. The
path is always the same:

1. **Merge to `main`.** `.github/workflows/image.yml` runs the checks, builds
   the image, publishes it to `ghcr.io/__OWNER_LOWER__/__NAME__` and signs it.
2. **Point the deploy at it.** The run's summary has the command
   (`sh scripts/use-image.sh …`). It changes one line of
   `deploy/k8s/app.yaml`: commit it in a branch and open a pull request.
3. **Get it approved and merged.** Production asks for a second person: a merged
   pull request with this commit, approved by someone else.
4. **Deploy to staging, then to production,** with dxtutor's guided deploy, from
   the merged commit. It checks the version, the SBOM, the signature, the
   vulnerabilities, the cluster's policy and staging's health before it changes
   anything.

The project also carries two things this path does not use: `publish.yml`, which
publishes an image for each `v*` tag, and the Helm chart in `deploy/helm/`, for
`delonix app deploy`. The guided deploy reads `deploy/k8s/` and accepts only what
`image.yml` signed on `main`.

## Before the first time

- Create the repository `github.com/__OWNER__/__NAME__` and push `main`. The
  signature is only accepted from that repository: if yours has another name,
  change it in `.dxtutor/deploy.json`, `.github/workflows/image.yml`,
  `deploy/k8s/app.yaml` and `scripts/use-image.sh`.
- Commit the lock file, if the template has one: the workflow installs only what
  it records.
- The image is built for `__PLATFORMS__`. If the cluster's nodes run on another
  architecture, change `PLATFORMS` in `.github/workflows/image.yml`.
- The cluster must be able to pull the image: make the package public on GitHub,
  or give the namespace a pull secret.
- Until the first image is in `deploy/k8s/app.yaml` its tag is
  `not-published-yet`, which does not exist: a deploy cannot finish.
- Pick each environment's cluster in dxtutor (Environments), and install `syft`,
  `cosign` and `trivy` for the checks that use them.
- Protect `main` on GitHub: a pull request with one approval.

## What is left for you to connect

The guided deploy says «not connected» until it has these, and production asks
for a reason to go without them:

- **Secrets:** the service starts with none. When it needs one, reference it in
  `deploy/k8s/app.yaml`, keep its value in Vault, and set
  `environments.<env>.vaultPath` in `.dxtutor/deploy.json`.
- **The error budget:** `.dxtutor/metrics.json` and `.dxtutor/slo.json`, once the
  service has a Prometheus.
- **Change windows:** `windows` in `.dxtutor/deploy.json` (days and UTC hours).
