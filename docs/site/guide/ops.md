# Infra, Ops and deploy

These views read the project's real tools. By default they only read: everything that changes something is a command you see in full and approve.

![The Infra panel of the open project](/img/en/infra.png)

## Infra

It shows what runs on your machine, the project's environments and what is missing to ship it. The Co-Dev button next to a problem asks it for the cause; the one for missing pieces asks it for a proposal.

## Ops

**Ops: IaC Plan, Kubernetes and Cloud**, in the command palette, brings together:

- the infrastructure-as-code plan, with what changes, the risks and the cost;
- the Kubernetes state;
- the repository's runbooks, step by step;
- evidence export for audits.

## Guided deploy

**Deploy: Guided Deploy to Staging or Production** takes a release to the cluster in eight steps: target, identity, secrets, checks, strategy, approval, rollout and record.

The checks include the image signature, vulnerabilities and the health of the environment. A failing one blocks the deploy, or requires a written reason. You can deliver the release all at once, to some of the users (canary) or side by side with the old one (blue-green).

## Secrets in Vault

The IDE connects to HashiCorp Vault to read secrets and request credentials that expire. Secrets never travel with the manifests: the cluster reads them from Vault.

Details in [Ops](/reference/actions/ops), [Guided deploy](/reference/actions/deploy) and [Vault](/reference/actions/vault).
