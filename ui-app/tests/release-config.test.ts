// O que a release junta ao tauri.conf.json conforme os segredos que existem (scripts/release-config.mjs, usado pelo
// build.yml): sem segredos, nada; as actualizações só com a chave pública E a privada; o signCommand só no Windows e
// com a conta inteira; REQUIRE_SIGNING numa tag torna a falta em erro.
import { expect, test } from "vitest";

type Result = { conf: Record<string, unknown>; windowsSign: boolean; notes: string[]; missing: string[]; strict: boolean };
const load = async (): Promise<(env: Record<string, string>) => Result> =>
  ((await import("../../scripts/release-config.mjs")) as { releaseConfig: (env: Record<string, string>) => Result }).releaseConfig;

test("without secrets nothing is added and each missing piece is named", async () => {
  const rc = await load();
  const r = rc({ OS: "Linux" });
  expect(r.conf).toEqual({});
  expect(r.missing).toHaveLength(1);
  expect(r.strict).toBe(false);
  expect(rc({ OS: "macOS" }).missing.join()).toContain("macos signing");
  expect(rc({ OS: "Windows" }).missing.join()).toContain("windows signing");
});

test("the updater needs the public key and the private one", async () => {
  const rc = await load();
  expect(rc({ OS: "Linux", UPDATER_PUBKEY: "pk" }).conf).toEqual({});
  expect(rc({ OS: "Linux", HAS_UPDATER_KEY: "true" }).conf).toEqual({});
  expect(rc({ OS: "Linux", UPDATER_PUBKEY: " pk ", HAS_UPDATER_KEY: "true" }).conf).toEqual({
    bundle: { createUpdaterArtifacts: true },
    plugins: { updater: { pubkey: "pk" } },
  });
});

test("Windows signs through Artifact Signing only with the whole account, and only on Windows", async () => {
  const rc = await load();
  const az = { HAS_AZURE: "true", AZURE_ENDPOINT: "https://weu.codesigning.azure.net", AZURE_ACCOUNT: "acc", AZURE_PROFILE: "prof" };
  const w = rc({ OS: "Windows", ...az, UPDATER_PUBKEY: "pk", HAS_UPDATER_KEY: "true" });
  expect(w.windowsSign).toBe(true);
  expect(w.conf).toMatchObject({
    bundle: {
      createUpdaterArtifacts: true,
      windows: { signCommand: { cmd: "artifact-signing-cli", args: ["-e", az.AZURE_ENDPOINT, "-a", "acc", "-c", "prof", "-d", "dxtutor IDE", "%1"] } },
    },
  });
  expect(rc({ OS: "Linux", ...az }).windowsSign).toBe(false);
  expect(rc({ OS: "Windows", ...az, AZURE_PROFILE: "" }).windowsSign).toBe(false);
  expect(() => rc({ OS: "Windows", ...az, AZURE_ENDPOINT: "https://evil.example.com" })).toThrow(/Artifact Signing endpoint/);
});

test("macOS: signing without notarization is named; REQUIRE_SIGNING only bites on a tag", async () => {
  const rc = await load();
  expect(rc({ OS: "macOS", HAS_APPLE: "true" }).missing.join()).toContain("notarization");
  expect(rc({ OS: "macOS", HAS_APPLE: "true", HAS_NOTARY: "true", UPDATER_PUBKEY: "pk", HAS_UPDATER_KEY: "true" }).missing).toEqual([]);
  expect(rc({ OS: "macOS", REQUIRE_SIGNING: "true", REF: "refs/heads/develop" }).strict).toBe(false);
  expect(rc({ OS: "macOS", REQUIRE_SIGNING: "true", REF: "refs/tags/v0.9.0" }).strict).toBe(true);
});
