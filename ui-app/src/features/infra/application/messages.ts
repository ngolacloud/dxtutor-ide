/* Textos que o motor da infra emite (ADR-0004, U6c). Os valores são os que o motor de tradução produzia para o texto que estava
   no markup; dados puros, sem DOM. */
import type { Messages } from "../../../app/i18n";

export const INFRA_ENGINE_MESSAGES = {
  en: {
    socketFirst: "Point the container socket first",
    clusterFirst: "Point KUBECONFIG and connect the cluster first",
    type: "Type",
  },
  ptAO: {
    socketFirst: "Aponta primeiro o socket dos contentores",
    clusterFirst: "Aponta o KUBECONFIG e liga o cluster primeiro",
    type: "Tipo",
  },
} satisfies Messages<string>;
export type InfraEngineKey = keyof typeof INFRA_ENGINE_MESSAGES.en;
