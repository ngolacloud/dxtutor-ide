/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */
import type { FeatureText } from "../../app/notes/types";

export const DEPLOY_NOTES_EN: FeatureText = {
  id: "deploy",
  title: "Guided deploy: staging and production",
  summary:
    "Staging and production are changed only through the guided deploy: eight steps (target, identity, secrets, preflight, strategy, approve, rollout, record), each check with its status, and blocking decided in the backend. Secrets do not travel with the manifests: the cluster reads them from Vault.",
  updated: "2026-12-25",
  actions: [
    {
      key: "deploy:plan",
      title: "Plan a deploy",
      where: ["command palette: “Deploy: Guided Deploy to Staging or Production”", "Infra pane › Environments › “Deploy…”", "Infra pane › Delivery and operation › the last deploy of an environment", "Environments › “Promote from … →” and “Redeploy”"],
      what: "Checks everything before changing anything: the version (the commit at HEAD, with no uncommitted changes), SBOM, signature, vulnerabilities, secrets, IaC drift, the cluster's admission policy, SLO, change window, migrations and, in production, the health of staging and a second approver.",
      howTo: [
        "Choose the cluster of each environment in Environments.",
        "Open the deploy and choose Staging or Production; “Check again” repeats the checks.",
        "Click a check to see the detail and how to install what is missing.",
        "So that the deploy does not run with your usual identity, declare in `.dxtutor/deploy.json` the Vault Kubernetes secrets engine of that environment: `environments.<environment>.kubeCreds` with `mount` and `role`. The “credentials” check, in the Identity step, says what Vault issued and whom the cluster sees.",
      ],
      flow: [
        "`deploy_plan` reads the manifests in `deploy/k8s` (the `Secret` ones are left out: the cluster reads them from Vault), runs each check and returns the exact commands.",
        "A secret is seen only by its name in the namespace and by its metadata in Vault.",
        "Optional configuration in `.dxtutor/deploy.json`: manifests, IaC folder and Vault path of each environment, cosign policy, change windows.",
        "The SLO comes from the project's Prometheus (`.dxtutor/metrics.json` and `.dxtutor/slo.json`): with the error budget spent, production fails (can be waived with a reason) and staging only warns.",
        "With `kubeCreds` declared, the backend asks Vault for a short-lived credential for the cluster (`<mount>/creds/<role>`) and ALL calls to the cluster (the checks, including the dry run of the admission policy, the rollout and the canary) run with it, in a temporary 0600 kubeconfig that carries your cluster and its certificate but never your credential; the token never goes on the command line. At the end of the operation the credential is revoked and the file deleted. The commands you approve still name your kubeconfig.",
        "The “credentials” check never has a waiver: Vault not issuing, or the cluster refusing the token, blocks the deploy; silently falling back to your identity is exactly what this avoids. Without `kubeCreds`, it is “skipped” and the deploy runs with your kubeconfig, as before.",
      ],
    },
    {
      key: "deploy:secret-check",
      title: "Check the secrets inside the cluster",
      where: ["Deploy › Secrets › “Check in the cluster…”"],
      what: "Confirms, inside the cluster, that each Secret the deploy expects exists, has a value and, when the value is an address, that the address resolves. It never shows a value. Planning the deploy does not run it: the Job is only created when you approve.",
      howTo: ["In the secrets step click “Check in the cluster…” and approve the commands; in production also type a reason.", "Click the “secret-check” line to see the answer key by key."],
      flow: [
        "The backend creates a temporary Job in the environment's namespace, with the `dx-secret-check` image pinned by digest: no root, no capabilities, no cluster token, a read-only disk, and only with the Secrets the manifests refer to.",
        "It reads the answer and deletes the Job, whether it went well or not; if it cannot delete it, the Job expires on its own.",
        "A missing or empty secret, or one with an address that does not resolve, fails the check and blocks the deploy, with no waiver. If the Job did not get to run (the image did not arrive, the cluster refused it), it is “not connected” with the reason.",
        "The request and the result go to the audit log.",
      ],
      limits: ["The cluster has to be able to fetch the image from `ghcr.io`.", "It does not log in to services with the credentials: it says the address resolves, not that the password is right.", "A Secret marked `optional` in the manifest is not checked."],
    },
    {
      key: "deploy:waive",
      title: "Waivers with a reason",
      where: ["Deploy › Preflight › “Waive…”"],
      what: "In production, a “not installed” or “not connected” check blocks, unless you give it a waiver with a reason. A failed check never gets a waiver (except the SLO, because with the error budget spent the urgent fix is exactly the deploy that has to go out), and neither does the second approver or the health of staging.",
      howTo: ["Click “Waive…” on the check and write why; “Undo” removes the waiver."],
      flow: ["Waivers go with the deploy into the audit log; the backend checks them again at rollout."],
    },
    {
      key: "deploy:rollout",
      title: "Deploy",
      where: ["Deploy › Approve › “Deploy…”"],
      what: "Applies the manifests (without the `Secret` ones), annotates the version on the Deployments of those manifests (not on the others in the namespace) and waits for each rollout, with the lines in view; at the end the deploy record remains.",
      howTo: ["When nothing blocks, click “Deploy…” and approve the commands.", "In production, write a reason and the word “production”.", "The second approver is a merged PR with this commit, approved by another person on GitHub."],
      flow: [
        "The backend checks again: waivers, HEAD, manifests and a plan less than 30 minutes old.",
        "It goes to the audit log before and with the result; the deploy record feeds the “environments” column of the commit lifecycle and the history in Environments.",
      ],
    },
    {
      key: "deploy:strategy",
      title: "Canary: part of the pods first",
      where: ["Deploy › Strategy › “Canary”", "Deploy › Approve › “Start the canary…”"],
      what: "Instead of moving the whole workload at once, it puts the new version in a separate Deployment (`<name>-dxt-canary`) with the same pod labels, behind the same Service that already serves the workload. The stable one is not touched: aborting restores nothing, it only deletes the canary.",
      howTo: [
        "In “Strategy” choose “Canary”, the share (10, 25 or 50% of the pods) and how far back the analysis looks.",
        "Click “Start the canary…” and approve the commands; the panel then shows the canary pods and what the metrics say.",
        "“Read it again” refreshes; “Promote…” moves the whole workload to the new version and the canary goes away; “Abort the canary…” deletes it.",
      ],
      flow: [
        "Plain Kubernetes splits by NUMBER OF PODS: there is no routing by weight, header or session here (that would need a service mesh). The share you see is what the pods give, not what you asked for.",
        "The backend refuses, with the reason, what cannot be a canary: no stable Deployment, no Service that selects the pods, a share that would reach half the pods, another namespace, the name already in use or a manifest that cannot be read. What is not a Deployment (ConfigMap, Ingress) only goes out on promotion.",
        "The analysis is advice: the pods (ready, restarts) and, if the project declares `canaryErrors`/`canaryTotal` in `.dxtutor/slo.json`, the error rate of the canary ONLY; otherwise it reads the whole service and says it is the whole service. In production, a point without data also holds the promotion (with a waiver and a reason).",
        "Promoting goes through the deploy gate again and is the normal rollout; if it fails, the canary STAYS (it is serving its share, and the decision to remove it is yours). Starting, promoting and aborting go to the audit log before and with the result.",
        "The cluster is the truth: canaries are found by the `dxtutor.io/canary` label, even after closing and reopening the IDE.",
      ],
      limits: [
        "The share has to stay below half of the pods: with one stable pod there is no canary.",
        "Without a metrics source, the analysis says only what the pods say.",
      ],
    },
    {
      key: "deploy:green-start",
      title: "Blue-green: both versions side by side",
      where: ["Deploy › Strategy › “Blue-green”", "Deploy › Approve"],
      what: "Puts the WHOLE new version (`<name>-dxt-green`, with as many pods as the one serving) next to the current one, without receiving traffic. When it is ready, you send all the traffic at once, and if it goes wrong, everything goes back at once.",
      howTo: [
        "In “Strategy” choose “Blue-green”; you see what will be prepared, which Services the traffic goes through and what is not possible, with the reason.",
        "“Prepare the new version…” creates it alongside and waits for it to be ready: nobody uses it yet.",
        "“Send the traffic…” moves the Services to it (in production it asks for a reason and “production”). The panel shows the pods and the service's error rate.",
        "“Go back…” returns the traffic to the version that was serving; it is always available while you have not finished.",
        "“Finish…” moves the workload itself to the new version, gives it back the traffic and deletes the copy. “Discard the new version…” deletes the prepared version, only when it is not serving.",
      ],
      flow: [
        "The traffic changes through ONE label of the Service selector: the pods of the new version are created with a different value in that label, so no Service sends them anything until you do.",
        "It only changes with all pods ready and at the version of this plan; no waiver opens this. Each change first confirms the value it replaces; if a Service fails, those that had already changed go back.",
        "When finishing, the manifests go out with the traffic still on the new version (all except those Services); only when the workload is ready do the Services go back to it, and only then is the copy deleted. If it fails midway, the traffic stays where it is.",
        "The backend refuses, with the reason: a workload with no Deployment serving or no Service, Services with no label in common, a NetworkPolicy that selects pods by that label, a persistent volume (two versions writing), another workload behind the same Service, a canary running or the name already in use.",
        "The cluster is the truth: the prepared version is found by the `dxtutor.io/green` label, even after closing and reopening the IDE. Each step goes to the audit log before and with the result.",
      ],
      limits: [
        "It needs room in the cluster for twice the pods while it lasts.",
        "The deploy record (history, the commit's “environments” column) is written when you finish; sending the traffic stays in the audit log.",
        "Applying the manifests by another route midway returns the traffic to the version that was serving.",
      ],
    },
  ],
};
