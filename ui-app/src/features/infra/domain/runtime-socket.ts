/* ═════════ feature `infra` — domínio: onde está o socket do runtime ═════════
   O caminho por omissão é o do Linux. O Docker Desktop (macOS) não o cria sempre: o endereço dele está no contexto do
   `docker`; o do Podman é o da máquina virtual dele, ou o da conta da pessoa no Linux. Se o caminho por omissão não
   responde, pergunta-se à própria CLI. PURO. */
import { defaultEnvs } from "./constants";

/** O que perguntar à CLI de `rt`, por ordem; vazio quando a pessoa escreveu outro caminho (esse respeita-se). */
export function socketQuestions(rt: string, configured: string): string[][] {
  if (configured !== (defaultEnvs().sock as Record<string, string>)[rt]) return [];
  if (rt === "docker") return [["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]];
  if (rt === "podman") return [
    ["machine", "inspect", "--format", "{{.ConnectionInfo.PodmanSocket.Path}}"],
    ["info", "--format", "{{.Host.RemoteSocket.Path}}"],
  ];
  return [];
}

/** O caminho na resposta da CLI (`unix:///x/y.sock` ou `/x/y.sock`); `null` se não é um socket desta máquina. */
export function socketPath(answer: string): string | null {
  const line = answer.trim().split("\n")[0].trim().replace(/^unix:\/\//, "");
  return line.startsWith("/") ? line : null;
}

/** O `--format` que dá as linhas em JSON. O Docker antes do 23 (o 20.10 do Debian 12) lê `json` como texto e escreve a
 *  palavra em cada linha; o modelo serve em todas as versões. No Podman o modelo tem outros campos: fica o `json`. */
export const rowFormat = (rt: string): string => (rt === "podman" ? "json" : "{{json .}}");
