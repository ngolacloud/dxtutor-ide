/* ═══════════ Os segredos verificados dentro do cluster, no deploy guiado (ADR-0015 O6b) ═══════════
   A app real em modo desktop contra um backend de guião. Prova, com cliques a sério: planear não corre a verificação; o
   botão abre o diálogo partilhado com os comandos do backend; recusar não chama nada; a primeira resposta (má) fecha o
   deploy, e a segunda (boa) abre-o. */
import { test, expect, type Page } from "@playwright/test";
import { waitForFile } from "./open-file";

function fakeBackend(): void {
  const calls: string[] = [];
  const k = "kubectl --context kind-dev -n shop";
  const gate = (id: string, status = "ok", summary = "ok", detail = "") => ({ id, status, summary, detail, hint: null });
  const plan = (check: ReturnType<typeof gate>) => ({ id: "p1", env: "staging", context: "kind-dev", namespace: "shop", version: "0123456789abcdef", subject: "feat: SHOP-7 web", issue: "SHOP-7",
    identity: { git: "ana", cluster: "kind-admin", vault: null }, manifests: ["deploy/k8s/app.yaml"], deployments: ["web"], images: ["shop/web:1.1"], secretsFromVault: ["shop-env"],
    gates: [gate("version"), gate("secrets"), check], strategy: "rolling", blockers: check.status === "failed" ? ["secret-check"] : [], waivable: [],
    commands: [`${k} apply -f -   # deploy/k8s/app.yaml`], approver: null, notes: "",
    secretCheck: { secrets: ["shop-env"], commands: [`${k} create -f -   # job/dx-secret-check-p1`, `${k} delete job dx-secret-check-p1 --ignore-not-found`] } });
  let asked = 0;
  const invoke = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    calls.push(cmd);
    switch (cmd) {
      case "app_info": return { version: "e2e", os: "linux", home: "/home/e2e", openAtStart: "/proj" };
      case "exec": return { code: String(args.program) === "git" ? 128 : 0, stdout: "", stderr: "" };
      case "load_workspace": return { root: "/proj", name: "proj", skipped: 0, truncated: false, files: [{ path: "deploy/k8s/app.yaml", content: "kind: Deployment\n" }] };
      case "get_providers_config": return { anthropicKey: "sk-e2e" };
      case "list_providers": case "list_tests": case "deploy_records": return [];
      case "deploy_plan": return plan(gate("secret-check", "not_connected", "not checked yet"));
      case "deploy_secret_check": return plan(++asked === 1
        ? gate("secret-check", "failed", "shop-env/DB_URL: its host does not resolve in the cluster")
        : gate("secret-check", "ok", "1 Secret(s), 1 key(s) with a value", "shop-env/DB_URL: has a value, its host resolves"));
      default: return null;
    }
  };
  const w = window as unknown as Record<string, unknown>;
  w.__TAURI__ = { core: { invoke }, event: { listen: async () => () => undefined } };
  w.__fake = { calls };
}

const checks = (page: Page) =>
  page.evaluate(() => (window as unknown as { __fake: { calls: string[] } }).__fake.calls.filter((c) => c === "deploy_secret_check").length);

test("os segredos: só depois de aprovar, e a resposta fecha ou abre o deploy", async ({ page }) => {
  await page.addInitScript(fakeBackend);
  await page.goto("/index.html");
  await waitForFile(page, "deploy/k8s/app.yaml");
  await page.keyboard.press("ControlOrMeta+Shift+P");
  await page.locator("#pal-in").fill(">Deploy: Guided Deploy");
  await page.locator("#pal-list .pi").first().click();
  const dp = page.locator(".dp"), appr = page.locator("#approval");
  await dp.locator('[data-action="deploy:plan"][data-on="staging"]').first().click();
  const row = dp.locator('.dp-gate[data-on="secret-check"]'), deploy = dp.locator('[data-action="deploy:rollout"]');
  await expect(row).toHaveClass(/g-warn/);
  expect(await checks(page)).toBe(0);
  const check = async (ok: boolean): Promise<void> => {
    await dp.locator('[data-action="deploy:secret-check"]').click();
    await expect(appr.locator(".appr-cmd")).toContainText("create -f -   # job/dx-secret-check-p1");
    await appr.locator(ok ? "#appr-ok" : "#appr-no").click();
    await expect(appr).toHaveCount(0);
  };
  await check(false);
  expect(await checks(page)).toBe(0);
  await expect(deploy).toBeEnabled();
  await check(true);
  await expect(row).toHaveClass(/g-blocked/);
  await expect(row).toContainText("does not resolve");
  await expect(deploy).toBeDisabled();
  await page.screenshot({ path: test.info().outputPath("deploy-secrets-failed.png") });
  await check(true);
  await expect(row).toHaveClass(/g-ok/);
  await expect(deploy).toBeEnabled();
  await row.click();
  await expect(dp).toContainText("shop-env/DB_URL: has a value, its host resolves");
});
