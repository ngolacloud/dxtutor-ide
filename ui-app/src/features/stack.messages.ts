/* Textos de RUN (stack) (ADR-0004, U6c). Os valores são os que o motor de tradução produzia para o texto que estava
   no markup; dados puros, sem DOM. */
import type { Messages } from "../app/i18n";

export const STACK_MESSAGES = {
  en: {
    nothingToRun: "Nothing to run yet — generate and validate the project first",
    stop: "■ Stop",
    count: "▶ {n} services", servicesRunning: "{n} services running", running: "running",
    nothingIsRunning: "Nothing is running.",
    buildsEveryDockerfileAnd: "builds every Dockerfile and starts the stack described by",
  },
  ptAO: {
    nothingToRun: "Ainda não há nada para correr — gera e valida o projecto primeiro",
    stop: "■ Parar",
    count: "▶ {n} serviços", servicesRunning: "{n} serviços em execução", running: "em curso",
    nothingIsRunning: "Nada em execução.",
    buildsEveryDockerfileAnd: "constrói todos os Dockerfiles e arranca a stack descrita em",
  },
} satisfies Messages<string>;
