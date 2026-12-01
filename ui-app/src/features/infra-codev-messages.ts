/* Os pedidos que o painel Infra faz ao Co-Dev (I4). Texto NOVO (sem par no motor de tradução); dados puros. A composição
   injecta-os pela porta `copy` do caso de uso. Nunca pedem para mudar um cluster: lêem (a ferramenta `ide`, só de
   leitura, com o kubeconfig da pessoa) ou escrevem ficheiros do projecto, que a pessoa revê no editor.
   Vive FORA da subárvore `features/infra/`: o pedido do SLO nomeia o campo do `slo.json` que a A8 não deixa escrever lá. */
import type { Messages } from "../app/i18n";

export const INFRA_CODEV_MESSAGES = {
  en: {
    askProject: "Review this project's infrastructure (what it declares is attached): what is missing or risky to run it locally, in staging and in production? Order it by what matters most and say which file each fix goes in. Change nothing.",
    askEnv: "Look at {env} ({target}): what is wrong and why? Read the cluster with the `ide` tool (kube.state, read only) and the project's manifests. Explain the cause and the fix in the project's files; never change the cluster.",
    askWorkload: "Why is {name} not healthy in {env} ({target})? Read its pods, events and logs with the `ide` tool (kube.state, read only) and compare with the project's manifests. Explain the cause and the fix in the project's files; never change the cluster.",
    askRun: "The project's RUN went wrong (the command, the exit code and the Run log are attached). Find the cause in the code or the configuration and propose the fix.",
    devcontainer: "Write {path} for this project: the image or features with the toolchain it needs (read the code and the build files first) and the ports it uses. Keep it small.",
    compose: "Write {path} to run this project locally: one service per process it needs (and its dependencies, such as a database), the ports, the environment from a .env file (never secret values in the file) and healthchecks.",
    manifests: "Write Kubernetes manifests for this project in {path} (the folder the guided deploy applies): a Deployment and a Service per service, with resources, probes and the namespace it should run in. No Secret with values: the cluster reads secrets from Vault. Read the code and the Compose file first.",
    environments: "Write {path} for this project: `manifests` (the folder the guided deploy applies) and `environments` with staging and production, each with its `iac` folder (if the project has IaC) and its `vaultPath`. Only what the project really has.",
    runbooks: "Write a first runbook in {path} for this project (for example: check that the service is healthy and restart it). Format: `# Title`, then `## n. title [check|action|decision]`, one shell block per step and an `expect:` line; a check only reads.",
    slo: "Write {path} for this project's services: `{\"services\": [{\"name\", \"objective\", \"window\", \"errors\", \"total\"}]}` with PromQL that uses `$window` for the errors and for every request. Read the code to find the request metrics it exposes; if it exposes none, say what to add.",
  },
  ptAO: {
    askProject: "Revê a infraestrutura deste projecto (o que ele declara vai em anexo): o que falta ou é arriscado para o correr localmente, em staging e em produção? Ordena pelo que mais importa e diz em que ficheiro vai cada correcção. Não mudes nada.",
    askEnv: "Olha para {env} ({target}): o que está mal e porquê? Lê o cluster com a ferramenta `ide` (kube.state, só leitura) e os manifestos do projecto. Explica a causa e a correcção nos ficheiros do projecto; nunca mudes o cluster.",
    askWorkload: "Porque é que o {name} não está saudável em {env} ({target})? Lê os pods, os eventos e os logs dele com a ferramenta `ide` (kube.state, só leitura) e compara com os manifestos do projecto. Explica a causa e a correcção nos ficheiros do projecto; nunca mudes o cluster.",
    askRun: "O RUN do projecto correu mal (o comando, o código de saída e o Run log vão em anexo). Encontra a causa no código ou na configuração e propõe a correcção.",
    devcontainer: "Escreve o {path} deste projecto: a imagem ou as features com as ferramentas de que precisa (lê primeiro o código e os ficheiros de build) e as portas que usa. Mantém-no pequeno.",
    compose: "Escreve o {path} para correr este projecto localmente: um serviço por processo de que precisa (e as dependências, como uma base de dados), as portas, o ambiente de um ficheiro .env (nunca valores secretos no ficheiro) e healthchecks.",
    manifests: "Escreve os manifestos Kubernetes deste projecto em {path} (a pasta que o deploy guiado aplica): um Deployment e um Service por serviço, com recursos, probes e o namespace onde deve correr. Nenhum Secret com valores: o cluster lê os segredos do Vault. Lê primeiro o código e o ficheiro Compose.",
    environments: "Escreve o {path} deste projecto: `manifests` (a pasta que o deploy guiado aplica) e `environments` com staging e production, cada um com a sua pasta `iac` (se o projecto tem IaC) e o seu `vaultPath`. Só o que o projecto tem de facto.",
    runbooks: "Escreve um primeiro runbook em {path} para este projecto (por exemplo: verificar que o serviço está saudável e reiniciá-lo). Formato: `# Título`, depois `## n. título [check|action|decision]`, um bloco de shell por passo e uma linha `expect:`; um check só lê.",
    slo: "Escreve o {path} para os serviços deste projecto: `{\"services\": [{\"name\", \"objective\", \"window\", \"errors\", \"total\"}]}` com PromQL que use `$window` para os erros e para todos os pedidos. Lê o código para encontrar as métricas de pedidos que expõe; se não expõe nenhuma, diz o que acrescentar.",
  },
} satisfies Messages<string>;

export type InfraCodevKey = keyof typeof INFRA_CODEV_MESSAGES.en;
