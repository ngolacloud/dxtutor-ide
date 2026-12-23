import { expect, test } from "vitest";
import { socketPath, socketQuestions } from "../src/features/infra/domain/runtime-socket";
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
