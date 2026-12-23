/* A página Ambientes (`VIEW.envs`) e a barra de um workload observado (2026-12-23). Texto NOVO por chave, sem par no motor
   de tradução. Alguns valores têm <b>; os parâmetros entram já escapados por quem chama. */
import type { Messages } from "../../../app/i18n";

export const ENVS_MESSAGES = {
  en: {
    title: "Environments",
    sub: "One design, three environments: only the cluster and the secrets change. A version is promoted after running in the previous environment, and never without your approval.",
    local: "Local", staging: "Staging", production: "Production",
    selected: "Selected", select: "Select", selectTip: "Use {env} in the Infra panel",
    cluster: "Cluster", namespace: "Namespace", noCluster: "Choose a cluster",
    version: "Version", unknown: "unknown", notDeployed: "Not deployed", workloads: "Workloads", ready: "{n} of {total} ready",
    deploy: "Deploy", promote: "Promote from {env} →", redeploy: "Redeploy",
    secrets: "Secrets", show: "Show values", hide: "Hide values", empty: "empty",
    secretsSub: "Local values come from the compose wiring. Staging and production values live in Vault and never come through the IDE: <b>Deploy</b> checks that they are there, by name only.",
    secretCol: "Workload and key", noApps: "The design has no applications yet.",
    deploys: "Deploys", noDeploys: "No deploys yet.", approvedBy: "approved by {who}",
    live: "live", follow: "Follow in terminal", memory: "Memory",
  },
  ptAO: {
    title: "Ambientes",
    sub: "Um desenho, três ambientes: só mudam o cluster e os segredos. Uma versão é promovida depois de ter corrido no ambiente anterior, e nunca sem a tua aprovação.",
    local: "Local", staging: "Staging", production: "Produção",
    selected: "Escolhido", select: "Escolher", selectTip: "Usar {env} no painel Infra",
    cluster: "Cluster", namespace: "Namespace", noCluster: "Escolhe um cluster",
    version: "Versão", unknown: "desconhecida", notDeployed: "Sem deploy", workloads: "Workloads", ready: "{n} de {total} prontos",
    deploy: "Deploy", promote: "Promover de {env} →", redeploy: "Repetir o deploy",
    secrets: "Segredos", show: "Mostrar valores", hide: "Esconder valores", empty: "vazio",
    secretsSub: "Os valores locais vêm do compose. Os de staging e de produção vivem no Vault e nunca passam pela IDE: o <b>Deploy</b> confirma que lá estão, só pelo nome.",
    secretCol: "Workload e chave", noApps: "O desenho ainda não tem aplicações.",
    deploys: "Deploys", noDeploys: "Ainda não houve deploys.", approvedBy: "aprovado por {who}",
    live: "ao vivo", follow: "Seguir no terminal", memory: "Memória",
  },
} satisfies Messages<string>;
export type EnvsKey = keyof (typeof ENVS_MESSAGES)["en"];
