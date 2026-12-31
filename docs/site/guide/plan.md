# Plan and specify

For a small change, ask for it directly. For a new project, a large change or teamwork, ask for the plan first.

## A plan before editing

Type `/plano` and what you want, or choose the **Plan** mode. Co-Dev investigates with read access only and presents the steps. Nothing changes until you approve.

## From the idea to the issues

1. **`/spec`** followed by what the product is, for example `/spec an online store for small shops`. Co-Dev asks what only you know: audience, currency, personal data, where it will run. Then it writes the requirements and the decisions in `docs/spec` and `docs/adr`.
2. Read and correct the files. What was left unanswered appears as a gap, never as a guess.
3. **`/backlog`** turns the requirements into issues, each linked to the requirement it implements.
4. **`/project`** creates the [board](./project) with those issues.

The specification stays in the project and is reviewed like code. The Project's **Spec** view shows the requirements and the issues that cover them.

## Design the architecture

The **Studio**, in the activity bar, draws the system with real technologies: you drag a language, a database or a cloud service and connect the ones that talk to each other. From the drawing, dxtutor generates the code skeletons, the Dockerfiles, the `docker-compose.yml` and the Kubernetes manifests, or a backlog for the assistants.

**Project: System architecture**, in the command palette, is for the internal design: groups, components and arrows with a protocol. You can compare two alternatives side by side and import or export Mermaid. Ask Co-Dev for a proposal and it appears on top of your drawing; the drawing only changes if you accept it. It is stored in `.dxtutor/arch.json`, with the code.

## A project that already exists

`/reverse` reads the code and writes the specification of what it does today. Use it to join a project you do not know or to prepare a rewrite.

## What it costs

`/pricing` estimates the cost of building and maintaining the software and helps you set a price.

All the steps and limits are in the [Co-Dev reference](/reference/actions/codev).
