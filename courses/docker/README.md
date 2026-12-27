# Docker: Dockerfiles That Ship

The official [Docker](https://docs.docker.com/) course for the
[dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide) Learning Track — a **tool** course whose
exercises are Dockerfiles (and one compose file), written in Docker's syntax and graded **live**.

| Unit | Level | What you write |
|---|---|---|
| Images and layers | Basic | a first image; its configuration and its layers |
| Dockerfile instructions | Basic | an ARG kept with ENV, run-time ENV overrides, labels |
| ENTRYPOINT, CMD and running containers | Basic | an image used like a command; detached runs and logs |
| Multi-stage builds | Intermediate | a version-stamped Go binary `FROM scratch`, under 5 MB |
| Users and least privilege | Intermediate | a static site served by a non-root user, read-only |
| Volumes | Intermediate | a non-root notes tool whose data lives in a named volume |
| Networks | Intermediate | a health-probe sidecar sharing the app's network namespace |
| Docker Compose | Advanced | an API and Redis: health, internal network, volume, hardening |
| Health checks | Advanced | a check that tests the service, with tuned timings |
| Image size and build cache | Advanced | layer order, `.dockerignore`, clean-up in the same layer |

10 units, 40 steps. Units 1 to 5 are **interactive lessons**, in English and Portuguese: programs that build and run on
the machine's engine, then two short challenges and a project. Units 6 to 10 still have a concepts text, a concept step,
two drills and a project.

## How it is graded

The grader (`dxtutor-grade`) runs in the course's devcontainer (`.devcontainer/`), with **no container
engine and no network**. Each `docker …` command of a check is sent to the dxtutor IDE, which parses it
again against the course's allow-list (`tutor_core::podcmd`: `build`, `run`, `volume create`, `exec`,
`healthcheck run`, `inspect`, `history`, `logs`, `stop`), refuses any image the course did not prepare,
and runs it on **the machine's Docker or Podman**: `--pull=never`, `--network none` (or `container:` of
a container of the same run), `--cap-drop=ALL` plus only the capabilities the grammar allows,
`no-new-privileges`, memory/process/CPU limits, builds without network, labels on everything, all
removed afterwards. The base images are used by digest: the learner's own images and tags are never
changed.

Where Docker and Podman differ, the course says so, and the checks pass on both: BuildKit versus
Buildah (build secrets and heredocs are not graded; Buildah 1.33 can reuse a cached `ENV`/`LABEL` after a
`--build-arg` changes, so the grader then builds without the cache); `healthcheck run` is a Podman
command, which the IDE emulates on Docker; `inspect` lays the health check out differently, and the IDE
fills both places. No ports are published and no user-defined networks created; Compose files are read,
not run with `docker compose up`.

**Prepare course** builds the devcontainer and pulls the base images once, by digest, on the machine's
engine: `alpine:3.24.4`, `python:3.15.2-alpine3.24`, `golang:1.27.4-alpine3.24` (Docker Hub).

## Requirements

- **Docker Engine** (https://docs.docker.com/engine/install/) or **Podman 4.4 or newer**
  (https://podman.io/docs/installation), on Linux. Proven with Docker 29.10 and Podman 4.9.3.
- The dxtutor IDE (the grader asks it to run the containers).

## Contribute

```sh
dxt plugin validate courses/docker
dxt plugin prepare courses/docker
dxt plugin test courses/docker        # every solution passes, every starter fails
```
