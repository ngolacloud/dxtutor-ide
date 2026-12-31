import { expect, test } from "vitest";
import { rowFormat, socketPath, socketQuestions } from "../src/features/infra/domain/runtime-socket";
import { defaultEnvs } from "../src/features/infra/domain/constants";

// O Docker Desktop do macOS não cria sempre o /var/run/docker.sock: o endereço está no contexto do `docker`.
test("only the default path asks the CLI: one the person typed is respected", () => {
  const sock = defaultEnvs().sock;
  expect(socketQuestions("docker", sock.docker)).toEqual([["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]]);
  expect(socketQuestions("podman", sock.podman).map((q) => q[0])).toEqual(["machine", "info"]);
  expect(socketQuestions("docker", "/custom/docker.sock")).toEqual([]);
  expect(socketQuestions("delonix", sock.delonix)).toEqual([]);
});

test("the CLI's answer is a socket of this machine, or nothing", () => {
  expect(socketPath("unix:///Users/x/.docker/run/docker.sock\n")).toBe("/Users/x/.docker/run/docker.sock");
  expect(socketPath("/var/folders/podman-api.sock\n")).toBe("/var/folders/podman-api.sock");
  for (const no of ["", "tcp://10.0.0.1:2375", "ssh://host", "npipe:////./pipe/docker_engine", "<no value>"]) expect(socketPath(no)).toBeNull();
});

test("o formato das listas: o modelo no Docker (o 20.10 não conhece `json`), `json` no Podman", async () => {
  expect(rowFormat("docker")).toBe("{{json .}}");
  expect(rowFormat("podman")).toBe("json");
  // nenhuma lista do runtime volta a pedir `--format json` à mão (o `compose ps` é outro programa e conhece-o)
  const { readFileSync } = await import("node:fs");
  const lines = readFileSync("ui-app/src/platform/desktop/infra.ts", "utf8").split("\n").filter((l) => l.includes('"--format", "json"'));
  expect(lines.filter((l) => !l.includes('"compose", "ps"'))).toEqual([]);
});
