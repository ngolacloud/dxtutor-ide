/* ═══════════ O blue-green do deploy guiado (ADR-0015) ═══════════
   A app real em modo desktop contra um backend de guião que GUARDA onde está o tráfego, como o cluster. Prova, com
   cliques a sério: a estratégia escolhe-se e mostra o que vai preparar; cada passo abre o diálogo partilhado com os
   comandos do backend; uma recusa não chama nada; os botões seguem o tráfego (com ele na versão nova não há «deitar
   fora»); voltar atrás e concluir. */
import { test, expect, type Page } from "@playwright/test";

function fakeBackend(): void {
  const calls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
  const k = "kubectl --context kind-dev -n shop";
  let phase = "none";
  const gate = (id: string) => ({ id, status: "ok", summary: "ok", detail: "", hint: null });
  const target = { env: "staging", context: "kind-dev", namespace: "shop", version: "0123456789abcdef" };
  const plan = { id: "p1", ...target, subject: "feat: SHOP-7 web", issue: "SHOP-7", identity: { git: "ana", cluster: "kind-admin", vault: null }, manifests: ["deploy/k8s/app.yaml"],
    deployments: ["web"], images: ["shop/web:1.1"], secretsFromVault: [], gates: ["version", "secrets", "admission"].map(gate), strategy: "rolling", blockers: [], waivable: [],
    commands: [`${k} apply -f -   # deploy/k8s/app.yaml`], approver: null, notes: "" };
  const green = { planId: "p1", ...target, refusals: [], notIncluded: ["Service/web"], blocked: null, commands: [`${k} apply -f -   # web-dxt-green`],
    workloads: [{ deployment: "web", green: "web-dxt-green", replicas: 3, switch: { key: "app", blue: "web", green: "web-dxt-green", services: ["web"] }, doc: "" }] };
  const state = () => ({ env: "staging", namespace: "shop", phase, ready: true,
    found: phase === "none" ? [] : [{ green: "web-dxt-green", deployment: "web", version: "0123456789ab", desired: 3, ready: 3, restarts: 0, podStates: [], services: ["web"], traffic: phase === "live" ? "green" : "blue" }],
    points: phase === "none" ? [] : [{ id: "pods", status: "ok", summary: "web-dxt-green: 3/3 ready, 0 restart(s)", detail: "" }],
    switchCommands: phase === "waiting" ? [`${k} patch svc web # to green`] : [], backCommands: phase === "live" ? [`${k} patch svc web # to blue`] : [],
    finishCommands: phase === "live" ? [`${k} apply -f -   # all but the switched Service(s)`] : [], discardCommands: [`${k} delete deploy web-dxt-green --wait=true`] });
  const invoke = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    calls.push({ cmd, args });
    switch (cmd) {
      case "app_info": return { version: "e2e", os: "linux", home: "/home/e2e", openAtStart: "/proj" };
      case "exec": return { code: String(args.program) === "git" ? 128 : 0, stdout: "", stderr: "" };
      case "load_workspace": return { root: "/proj", name: "proj", skipped: 0, truncated: false, files: [{ path: "deploy/k8s/app.yaml", content: "kind: Deployment\n" }] };
      case "get_providers_config": return { anthropicKey: "sk-e2e" };
      case "list_providers": case "list_tests": case "deploy_records": return [];
      case "deploy_plan": return plan;
      case "deploy_green_plan": return green;
      case "deploy_green_status": return state();
      case "deploy_green_start": phase = "waiting"; return green;
      case "deploy_green_switch": phase = "live"; return null;
      case "deploy_green_back": phase = "waiting"; return ["web"];
      case "deploy_green_finish": phase = "none";
        return { id: 1, ...target, issue: "SHOP-7", actor: "ana", approver: null, at: 1, ok: true, failedStep: null, waivers: "[]", gates: "{}", reason: null };
      default: return null;
    }
  };
  const w = window as unknown as Record<string, unknown>;
  w.__TAURI__ = { core: { invoke }, event: { listen: async () => () => undefined } };
  w.__fake = { calls };
}

const wrote = (page: Page) =>
  page.evaluate(() => (window as unknown as { __fake: { calls: Array<{ cmd: string }> } }).__fake.calls.map((c) => c.cmd).filter((c) => /^deploy_green_(start|switch|back|finish|discard)$/.test(c)).map((c) => c.slice(13)));

test("blue-green: preparar, mandar o tráfego, voltar atrás e concluir, só com os comandos aprovados", async ({ page }) => {
  await page.addInitScript(fakeBackend);
  await page.goto("/index.html");
  await page.waitForFunction(() => Object.keys((window as unknown as { FS: Record<string, unknown> }).FS).some((f) => f.endsWith("deploy/k8s/app.yaml")));
  await page.keyboard.press("Control+Shift+P");
  await page.locator("#pal-in").fill(">Deploy: Guided Deploy");
  await page.locator("#pal-list .pi").first().click();
  const dp = page.locator(".dp"), appr = page.locator("#approval");
  await dp.locator('[data-action="deploy:plan"][data-on="staging"]').first().click();
  // no próprio rádio: está desactivado (é só o desenho da escolha) e o clique tem de chegar à etiqueta
  const radio = dp.locator('[data-action="deploy:strategy"][data-on="blue-green"] input');
  await radio.scrollIntoViewIfNeeded();
  const box = (await radio.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(dp).toContainText("web-dxt-green · 3 · web (app)");
  await expect(dp.locator('[data-action="deploy:rollout"]')).toHaveCount(0);
  const step = async (act: string, command: string, ok = true): Promise<void> => {
    await dp.locator(`[data-action="deploy:green-${act}"]`).click();
    await expect(appr.locator(".appr-cmd")).toContainText(command);
    await appr.locator(ok ? "#appr-ok" : "#appr-no").click();
    await expect(appr).toHaveCount(0);
  };
  const button = (act: string) => dp.locator(`[data-action="deploy:green-${act}"]`);

  // recusado no diálogo: nada corre
  await step("start", "# web-dxt-green", false);
  expect(await wrote(page)).toEqual([]);
  await step("start", "# web-dxt-green");
  await expect(button("switch")).toBeEnabled();
  await expect(button("discard")).toBeEnabled();
  await expect(button("finish")).toHaveCount(0);

  await step("switch", "patch svc web # to green");
  await expect(button("finish")).toBeEnabled();
  await expect(button("discard")).toHaveCount(0);
  // o passo feito não devolve a página ao topo: os botões seguintes continuam à vista
  expect(await dp.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  await expect(button("back")).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath("deploy-green-live.png") });
  await step("back", "patch svc web # to blue");
  await expect(button("discard")).toBeEnabled();
  await step("switch", "patch svc web # to green");
  await step("finish", "all but the switched Service(s)");
  await expect(dp.locator(".dp-rec.ok").first()).toBeVisible();
  expect(await wrote(page)).toEqual(["start", "switch", "back", "switch", "finish"]);
});
