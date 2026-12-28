# Kubernetes: Manifests That Mean What They Say

The official [Kubernetes](https://kubernetes.io/docs/) course for the
[dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide) Learning Track — a **tool** course whose
exercises are YAML manifests. Units 1–11 are graded **offline**; units 12–18 run your manifests
**live** on a practice cluster on your machine (Delonix). Every step is graded in the course's own
container (`.devcontainer/`, with `dxtutor-grade`).

| Unit | Level | What you write |
|---|---|---|
| Objects | Basic | the four fields of every object; fix a Pod the API server would refuse |
| Pods | Basic | containers, command/args, ports and environment, with every type right |
| Deployments | Basic | labels, selector ⊆ template labels, replicas, a safe rolling update |
| Services | Intermediate | a Service that really selects a Deployment's Pods, by port name |
| ConfigMaps and Secrets | Intermediate | configuration by reference, placeholders only |
| Probes | Intermediate | startup, liveness and readiness probes |
| Resources | Intermediate | requests, limits, Burstable and Guaranteed QoS |
| Namespaces | Intermediate | a namespaced application with a ResourceQuota |
| Ingress | Advanced | host and path routing with TLS |
| Kustomize | Advanced | a production overlay, built with `kubectl kustomize` |
| Capstone | Advanced | generated configuration, a strategic-merge patch and an overlay |
| On a real cluster (live) | Advanced | a Deployment that rolls out, then is upgraded to a new image |
| Services with endpoints (live) | Advanced | a Service whose EndpointSlice lists exactly its Pods, not a stranger |
| Probes at work (live) | Advanced | a slow start survived, a busy moment out of traffic, no restart |
| Jobs (live) | Advanced | three completions, two at a time, with the logs read back |
| Configuration, mounted (live) | Advanced | a ConfigMap as a file and as a variable, proven by the logs |
| Limits, enforced (live) | Advanced | a quota, Guaranteed Pods and an `OOMKilled` memory hog |
| Rollback (live) | Advanced | a bad release that stalls at full capacity, is detected and undone |

18 units, 72 steps. Units 1 to 11 are **interactive lessons**, in English and Portuguese: manifests to run and to break,
read by dxtutor and built with `kubectl kustomize`, without a cluster, then two short challenges and a project. Units 12
to 18 still have a concepts text, a concept step, two drills (retype a manifest, a comment on every line) and a project
challenge.

## How it is graded

Each challenge is a project step: the learner edits YAML files and a hidden `checks.toml` says what
must be true. The checks are declarative (`tutor_core::toolcheck` in dxtutor): a path in a document
and one assertion — equals, matches, only these keys, a selector that selects the labels of another
document, a value among the names declared in another file, and so on.

The Kustomize units also **run** `kubectl kustomize <dir>` and check its output. That is the only
command this course runs, and it is on dxtutor's allow-list because it builds locally: it never talks
to a cluster (measured: no socket). Grading runs it with a clean environment, an **empty temporary
`KUBECONFIG`** and a temporary `HOME`, so the learner's real contexts are never read. A kustomization
that points at the network (a remote base, an `http(s)://` file) or uses Helm is refused before
anything runs. `kubectl apply|create --dry-run=client` is deliberately **not** used: it asks the API
server for discovery and the OpenAPI schema (measured: it connects to `localhost:8080` without a
kubeconfig).

Every object in the drills and solutions (and the kustomize builds of the solutions) was validated
strictly — unknown fields as errors — against the official OpenAPI spec of **Kubernetes v1.36.0**
while the course was written.

## Live units: the practice cluster

Units 12–18 add `[[live]]` checks (`tutor_core::livecheck` in dxtutor): the learner's files are
applied to a **fresh namespace** of a one-node Kubernetes **v1.36.4** that the IDE creates on the
learner's machine with **Delonix** (`delonix cluster create`, kind mode, the pinned `kindest/node`
image), the grader waits for what the step asks (a rollout, a condition, or a query repeated until a
value matches) and reads the result with `kubectl get -o json`; the namespace is deleted afterwards.

The grader runs in the course's container, which has no cluster: it sends each `kubectl` to the IDE,
which checks it again before running it — only the allow-listed commands, only in the namespaces this
grading created (no `exec`, no `port-forward`, no writes outside the namespace), always with the
cluster's own kubeconfig and context — and checks each manifest again before `apply`: namespaced
kinds only, no host access, and only the three images the course pins by digest —
`nginx:1.27.5-alpine`, `nginx:1.28.0-alpine` and `busybox:1.37.0`.

The cluster has its own Delonix storage (`DELONIX_ROOT`) and kubeconfig in the IDE's data folder
(`~/.local/share/dxtutor/practice-cluster`): it never reads or changes `~/.kube/config` or the
learner's own containers and images, and nothing is downloaded while grading. «Prepare course»
downloads, once and with approval, the node image and the three images into that storage, about
1 GB, each checked by its digest. The cluster is created when a live step is first graded (about four
minutes), stops after 20 minutes without use (starting it again takes a minute or two), and is deleted with
«Delete cluster».

## Requirements

- Units 1–11: a container runtime (Podman, Docker or Delonix) for the course's container; no cluster.
- Units 12–18: **Delonix 0.2+** (https://ngolacloud.github.io/delonix/) and **kubectl v1.36**
  (https://kubernetes.io/docs/tasks/tools/) on the machine. Without them the live steps say what is
  missing; the offline units still grade.

## Contribute

```sh
dxt plugin validate courses/kubernetes
dxt plugin prepare courses/kubernetes  # once: the course image, the node image and the three images
dxt plugin test courses/kubernetes     # every solution passes, every starter fails
```
