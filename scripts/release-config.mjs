// A configuração que o workflow de release (build.yml) junta ao tauri.conf.json, conforme os segredos que existem:
//   - actualizações: a chave pública (variável do repositório TAURI_UPDATER_PUBKEY) e os artefactos assinados
//     (`createUpdaterArtifacts`), só quando a chave privada também existe (senão o build falharia ao assinar);
//   - Windows: o `signCommand` do Azure Artifact Signing, só no Windows e com as três variáveis da conta.
// Escreve o JSON em RUNNER_TEMP e devolve, pelo GITHUB_OUTPUT, os `args` do tauri-action (`--config <ficheiro>`) e
// `windows_sign`. Com REQUIRE_SIGNING=true numa tag, falta de assinatura é erro; sem ela é um aviso. Não lê nem
// imprime segredos: só sabe SE existem (o workflow passa `true`/`false`).
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** O que juntar e o que dizer, a partir do ambiente do passo (puro: os testes chamam-no). */
export function releaseConfig(env) {
  const yes = (v) => v === "true";
  const os = env.OS || "";
  const conf = {};
  const notes = [];
  const missing = [];
  const pubkey = (env.UPDATER_PUBKEY || "").trim();
  if (pubkey && yes(env.HAS_UPDATER_KEY)) {
    conf.bundle = { createUpdaterArtifacts: true };
    conf.plugins = { updater: { pubkey } };
    notes.push("updater: signed update artifacts and latest.json");
  } else {
    missing.push("updater (vars.TAURI_UPDATER_PUBKEY + secrets.TAURI_SIGNING_PRIVATE_KEY)");
  }
  let windowsSign = false;
  if (os === "Windows") {
    const [endpoint, account, profile] = [env.AZURE_ENDPOINT, env.AZURE_ACCOUNT, env.AZURE_PROFILE].map((v) => (v || "").trim());
    if (yes(env.HAS_AZURE) && endpoint && account && profile) {
      if (!/^https:\/\/[a-z0-9.-]+\.codesigning\.azure\.net\/?$/i.test(endpoint)) throw new Error(`AZURE_SIGNING_ENDPOINT is not an Artifact Signing endpoint: ${endpoint}`);
      conf.bundle = {
        ...(conf.bundle || {}),
        windows: { signCommand: { cmd: "artifact-signing-cli", args: ["-e", endpoint, "-a", account, "-c", profile, "-d", "dxtutor IDE", "%1"] } },
      };
      windowsSign = true;
      notes.push("windows: Authenticode through Azure Artifact Signing");
    } else {
      missing.push("windows signing (secrets.AZURE_CLIENT_ID/SECRET/TENANT_ID + vars.AZURE_SIGNING_ENDPOINT/ACCOUNT/PROFILE)");
    }
  }
  if (os === "macOS") {
    if (yes(env.HAS_APPLE)) notes.push("macos: Developer ID signing" + (yes(env.HAS_NOTARY) ? " and notarization" : " (no notarization: secrets.APPLE_API_* missing)"));
    else missing.push("macos signing (secrets.APPLE_CERTIFICATE…)");
    if (yes(env.HAS_APPLE) && !yes(env.HAS_NOTARY)) missing.push("macos notarization (secrets.APPLE_API_ISSUER/APPLE_API_KEY/APPLE_API_KEY_P8)");
  }
  const strict = yes(env.REQUIRE_SIGNING) && (env.REF || "").startsWith("refs/tags/");
  return { conf, windowsSign, notes, missing, strict };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = releaseConfig(process.env);
  const out = process.env.GITHUB_OUTPUT;
  let args = "";
  if (Object.keys(r.conf).length) {
    const file = join(process.env.RUNNER_TEMP || ".", "tauri.release.json");
    writeFileSync(file, JSON.stringify(r.conf, null, 2));
    args = `--config ${file}`;
  }
  for (const n of r.notes) console.log(`release: ${n}`);
  for (const m of r.missing) console.log(`::${r.strict ? "error" : "warning"}::release without ${m}`);
  if (out) appendFileSync(out, `args=${args}\nwindows_sign=${r.windowsSign}\n`);
  if (r.strict && r.missing.length) process.exit(1);
}
