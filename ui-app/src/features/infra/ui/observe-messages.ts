/* A vista de um workload observado (`VIEW.observe`, 2026-12-23). Texto por chave, sem par no motor de tradução; `why*` e `how*`
   têm <b>/<code>, e os parâmetros entram já escapados por quem chama. */
import type { Messages } from "../../../app/i18n";

export const OBSERVE_MESSAGES = {
  en: {
    desktopTitle: "Only in the desktop app",
    desktopHow: "Metrics and logs come from the real container runtime and cluster (<code>docker stats</code>, <code>kubectl top</code>), which the browser cannot reach.",
    whereTitle: "No known place where {name} runs in {env}",
    whereLocal: "Start the project with <b>Run</b>, or connect a cluster in the Infra panel.",
    whereEnv: "Connect the cluster in the Infra panel and choose a context for {env}.",
    reading: "Reading…", collecting: "Collecting…", cpu: "CPU", logs: "Logs", source: "Command that reads the logs",
  },
  ptAO: {
    desktopTitle: "Só na app desktop",
    desktopHow: "As métricas e os logs vêm do runtime de contentores e do cluster reais (<code>docker stats</code>, <code>kubectl top</code>), a que o browser não chega.",
    whereTitle: "Não sei onde corre {name} em {env}",
    whereLocal: "Corre o projecto em <b>Executar</b>, ou liga um cluster no painel Infra.",
    whereEnv: "Liga o cluster no painel Infra e escolhe um contexto para {env}.",
    reading: "A ler…", collecting: "A recolher…", cpu: "CPU", logs: "Logs", source: "Comando que lê os logs",
  },
} satisfies Messages<string>;
