/* ═══════════ O Novo projecto pronto para deploy (ADR-0015 O7) ═══════════
   A app real em modo desktop contra um backend de guião. Prova, com cliques e teclas a sério: o cartão, o dono do
   repositório que se pede enquanto se escreve, o botão fechado até estar certo, a aprovação e o dono que chega ao backend. */
import { test, expect } from "@playwright/test";
import { waitForFile } from "./open-file";

function fakeBackend(): void {
  const calls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
  const card = { language: "go", icon: "💪", summary: "s", version: "1.26", versions: ["1.26"], port: "8000", tlsPort: null, health: "/h", files: 60, install: "go mod download" };
  const invoke = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    calls.push({ cmd, args });
    const dir = `/w/${String(args.name)}`;
    switch (cmd) {
      case "app_info": return { version: "e2e", os: "linux", home: "/home/e2e", openAtStart: "/w/proj" };
      case "exec": return { code: String(args.program) === "git" ? 128 : 0, stdout: "", stderr: "" };
      case "load_workspace": return { root: "/w/proj", name: "proj", skipped: 0, truncated: false, files: [{ path: "a.go", content: "package a\n" }] };
      case "get_providers_config": return { anthropicKey: "sk-e2e" };
      case "list_providers": case "list_tests": return [];
      case "project_templates": return [{ ...card, id: "go", name: "Go", group: "language", needsOwner: false }, { ...card, id: "golden-go", name: "Go service, ready to deploy", group: "golden", needsOwner: true }];
      case "project_new_plan": return { dir, template: args.template, version: "1.26", files: 60, port: "8000", tlsPort: null, command: `create ${dir} from the golden path`, install: "go mod download", installMissing: false };
      case "project_new": return { dir, template: args.template, version: "1.26", files: 60, port: "8000", health: "/h", tlsPort: null, deps: { kind: "none" }, lock: { kind: "none" }, git: { kind: "committed" } };
      default: return null;
    }
  };
  const w = window as unknown as Record<string, unknown>;
  w.__TAURI__ = { core: { invoke }, event: { listen: async () => () => undefined } };
  w.__fake = { calls };
}

test("um serviço pronto para deploy: pede o dono do repositório e leva-o ao backend", async ({ page }) => {
  await page.addInitScript(fakeBackend);
  await page.goto("/index.html");
  await waitForFile(page, "a.go");
  await page.keyboard.press("ControlOrMeta+Shift+P");
  await page.locator("#pal-in").fill(">File: New Project");
  await page.locator("#pal-list .pi").first().click();
  const np = page.locator("#np"), create = np.locator('[data-action="newproject:create"]');
  await expect(np.locator(".np-sec").first()).toHaveText("Ready to deploy");
  await np.locator('[data-action="newproject:pick"][data-on="golden-go"]').click();
  await np.locator("#np-name").fill("shop-api");
  await expect(np.locator("#np-owner-err")).toHaveText("Say where the repository will be.");
  await expect(create).toBeDisabled();
  await np.locator("#np-owner").fill("a/b");
  await expect(np.locator("#np-owner-err")).toContainText("letters, digits");
  await np.locator("#np-owner").fill("Acme");
  await expect(np.locator("#np-owner-hint")).toContainText("github.com/Acme/shop-api");
  await expect(create).toBeEnabled();
  await page.screenshot({ path: test.info().outputPath("newproject-golden.png") });
  await create.click();
  await page.locator("#approval #appr-ok").click();
  await expect(np.locator(".np-notes")).toContainText("create github.com/Acme/shop-api");
  const made = await page.evaluate(() => (window as unknown as { __fake: { calls: Array<{ cmd: string; args: Record<string, unknown> }> } }).__fake.calls.filter((c) => c.cmd === "project_new").map((c) => [c.args.template, c.args.owner]));
  expect(made).toEqual([["golden-go", "Acme"]]);
});
