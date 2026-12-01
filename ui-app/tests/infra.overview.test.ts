// Infra I1: a resposta de `infra_overview` lida com cuidado, as ferramentas e os workloads declarados.
import { expect, test } from "vitest";
import { hasTool, parseOverview, workloads } from "../src/features/infra/domain/overview";
import { tauriInfraOverview } from "../src/features/infra/infrastructure/tauri";

const raw = {
  tools: [{ name: "kubectl", path: "/usr/bin/kubectl" }, { name: "helm", path: null }, { nope: 1 }],
  devcontainer: ".devcontainer/devcontainer.json",
  compose: [{ path: "compose.yaml", services: ["api", "db", 3], ports: [8080, 0, 70000, "9"] }],
  manifests: [
    { dir: "deploy/k8s", kind: "kubernetes", files: ["deploy/k8s/app.yaml"], deploy: true, resources: [{ apiVersion: "apps/v1", kind: "Deployment", name: "api", namespace: "shop" }, { apiVersion: "v1", kind: "Service", name: "api" }] },
    { dir: ".", kind: "delonix", files: ["delonix-manifest.yaml"], deploy: false, resources: [{ kind: "Stack", name: "shop" }, { kind: "Deployment", name: "api" }] },
    { dir: "x", kind: "rocket", files: [] },
  ],
  deployManifests: "deploy/k8s",
  iac: ["infra/prod"],
  environments: [{ name: "staging", iac: "infra/staging", iacFound: false, vaultPath: null }, { name: "production", iac: "infra/prod", iacFound: true, vaultPath: "apps/shop/production" }],
  runbooks: [{ path: "runbooks/restart.md", title: "Restart the API", steps: 2, schedule: null }],
  slos: [{ name: "api", objective: 99.9, period: "30d" }, { name: "bad" }],
  metrics: null,
  missing: ["metrics", "nonsense"],
  problems: [],
};

test("the overview is read carefully: what has the wrong shape leaves", () => {
  const o = parseOverview(raw)!;
  expect(o.tools).toEqual([{ name: "kubectl", path: "/usr/bin/kubectl" }, { name: "helm", path: null }]);
  expect(o.compose).toEqual([{ path: "compose.yaml", services: ["api", "db"], ports: [8080] }]);
  expect(o.manifests.map((m) => [m.dir, m.kind, m.deploy])).toEqual([["deploy/k8s", "kubernetes", true], [".", "delonix", false]]);
  expect(o.manifests[0].resources[1]).toEqual({ apiVersion: "v1", kind: "Service", name: "api", namespace: null });
  expect(o.environments[1]).toEqual({ name: "production", iac: "infra/prod", iacFound: true, vaultPath: "apps/shop/production" });
  expect(o.slos).toEqual([{ name: "api", objective: 99.9, period: "30d" }]);
  expect(o.missing).toEqual(["metrics"]);
  expect(parseOverview(null)).toBeNull();
  expect(parseOverview({ tools: "no" })).toBeNull();
});

test("tools on the PATH and the workloads the project declares", () => {
  const o = parseOverview(raw)!;
  expect(hasTool(o, "kubectl")).toBe(true);
  expect(hasTool(o, "helm")).toBe(false);
  expect(hasTool(o, "docker")).toBe(false);
  expect(workloads(o)).toEqual(["api", "shop"]);
});

test("the Tauri client asks infra_overview with the root and parses the answer", async () => {
  const calls: [string, unknown][] = [];
  const c = tauriInfraOverview(async <T,>(cmd: string, args?: Record<string, unknown>) => { calls.push([cmd, args]); return raw as T; });
  const o = await c.read("/w");
  expect(calls).toEqual([["infra_overview", { root: "/w" }]]);
  expect(o?.iac).toEqual(["infra/prod"]);
});
