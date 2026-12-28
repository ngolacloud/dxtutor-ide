/* ADR-0012 B7: o CSP da app (`style-src 'self'`), servido aqui pelo `vite preview` tal como está no tauri.conf.json. Um
   estilo que chegue pelo markup não tem efeito; o que a app põe pelo CSSOM e pelas folhas adoptadas tem.
   O terminal e o PairCode só existem no desktop: prova-os o auto-teste (`terminalStyles` e `csp`). */
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

test("um estilo escrito no markup não tem efeito, e a app não precisa de nenhum", async ({ page }) => {
  const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")) as { app: { security: { csp: string } } };
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = seen;
    document.addEventListener("securitypolicyviolation", (e) => seen.push(`${e.violatedDirective} ${e.sourceFile}:${e.lineNumber}`));
  });
  const res = await page.goto("/index.html");
  expect(res!.headers()["content-security-policy"]).toBe(conf.app.security.csp);
  await page.waitForFunction(() => document.querySelectorAll("#activity .act").length > 5);
  for (const act of await page.locator("#activity .act[data-pane]").all()) if (await act.isVisible()) await act.click();
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);

  const applied = await page.evaluate(() => {
    const host = document.body.appendChild(document.createElement("div"));
    host.innerHTML = '<style>.zz-csp{outline-width:7px;outline-style:solid}</style><i class="zz-csp" style="padding-left:9px"></i>';
    const made = document.head.appendChild(document.createElement("style"));
    made.textContent = ".zz-csp{border-left:5px solid}";
    const i = host.querySelector("i")!, c = getComputedStyle(i);
    const out = { block: c.outlineWidth === "7px", created: c.borderLeftWidth, attribute: c.paddingLeft, cssom: "", adopted: "" };
    i.style.paddingLeft = "3px";
    out.cssom = getComputedStyle(i).paddingLeft;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(".zz-csp{padding-right:4px}");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    out.adopted = getComputedStyle(i).paddingRight;
    host.remove(); made.remove();
    return out;
  });
  expect(applied).toEqual({ block: false, created: "0px", attribute: "0px", cssom: "3px", adopted: "4px" });
});
