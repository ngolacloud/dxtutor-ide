# Podman: Images and Containers, Rootless

The official [Podman](https://docs.podman.io/en/v4.9.3/) course for the
[dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide) Learning Track — a **tool** course whose
exercises are Containerfiles (and one compose file), graded **live** on the machine's Podman, through
the IDE.

| Unit | Level | What you write |
|---|---|---|
| Images and layers | Basic | a first image; read its configuration and count its layers |
| Containerfile instructions | Basic | WORKDIR, COPY, RUN, ENV, ARG and LABEL, with run-time overrides |
| ENTRYPOINT, CMD and running containers | Basic | an image used like a command; detached runs and logs |
| Multi-stage builds | Intermediate | a static Go binary `FROM scratch`, under 5 MB |
| Users and least privilege | Intermediate | a non-root server that cannot modify its code |
| Volumes | Intermediate | a non-root program that keeps its state in a named volume |
| Networks | Intermediate | two containers sharing one network namespace (the pod pattern) |
| Compose | Advanced | a web service and PostgreSQL with health, networks, a volume and a secret |
| Health checks | Advanced | a HEALTHCHECK on the real endpoint, kept with `--format docker` |
| Image size and build cache | Advanced | layer order, `.containerignore`, clean-up in the same layer |

10 units, 40 steps. Units 1 to 5 are **interactive lessons**, in English and Portuguese: programs that build and run on
the machine's Podman, then two short challenges and a project. Units 6 to 10 still have a concepts text, a concept step,
two drills (retype a Containerfile, a comment on every line) and a project.

## How it is graded

Each challenge is a project step with a hidden `checks.toml`. Its `[[run]]` commands come from a short
allow-list (`tutor_core::podcmd` in dxtutor): `podman build`, `podman run` (named volumes created in the
step, `--network none` or `container:<name>`, `--read-only`, a few capabilities — never host folders,
host network, published ports or privileges), `volume create`, `exec`, `healthcheck run`, `image
inspect`, `inspect`, `history`, `logs`, `stop`; `[[check]]`s then read the saved JSON (image
configuration, sizes, layers, health status) or YAML (the compose file).

The grader (`dxtutor-grade`) runs in the course's devcontainer (`.devcontainer/`), with **no container
engine and no network**: each command goes to the dxtutor IDE, which parses it again against the same
allow-list and runs it on **the machine's Podman** (never Docker: some checks grade what only Podman
does, such as the OCI format dropping `HEALTHCHECK`): memory, process and CPU
limits, `--cap-drop=ALL`, `no-new-privileges`, `--network none`, `--pull=never`, builds without network,
a time limit per command, labels on everything, and everything removed after each run. The base images
are used by digest: the learner's own images and tags are never changed. Each Containerfile passes a
guard first: `FROM` only from the prepared images, no `ADD <url>`, no `RUN --network`.

**Prepare course** builds the devcontainer and pulls the three base images once, by digest, on the
machine's engine:

- `docker.io/library/alpine:3.24.4`
- `docker.io/library/python:3.15.2-alpine3.24`
- `docker.io/library/golang:1.27.4-alpine3.24`

## Requirements

- **Podman 4.4 or newer** on Linux (https://podman.io/docs/installation). Written and validated against
  **Podman 4.9.3** (Buildah 1.33). Docker does not grade this course (the Docker course runs on both).
- macOS and Windows: Podman runs in a VM there (`podman machine`), which the IDE does not drive.
- The dxtutor IDE (the grader asks it to run the containers).

## Contribute

```sh
dxt plugin validate courses/podman
dxt plugin prepare courses/podman     # once: the devcontainer and the base images
dxt plugin test courses/podman        # every solution passes, every starter fails
```
