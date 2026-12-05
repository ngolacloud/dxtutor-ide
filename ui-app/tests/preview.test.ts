// A pré-visualização localhost (fase 4a): o domínio (que endereços se aceitam, o que a paleta oferece), o caso de uso
// com portas falsas (um separador por origem, a porta que não escuta, a navegação velha que não pinta, abrir no
// browser), a vista (a moldura fica na camada da `.ebody` e não sai do documento ao trocar de separador) e a feature
// na cadeia real (a paleta, o separador, o título, o «Preview» do Services).
import { expect, test } from "vitest";
import { candidates, listening, parsePreviewUrl, reachable, type SeenPort } from "../src/features/preview/domain/url";
import { makePreview } from "../src/features/preview/application/preview-service";
import type { PreviewDeps } from "../src/features/preview/application/ports";
import { makePreviewView } from "../src/features/preview/ui/view";
import { translator } from "../src/app/i18n";
import { PREVIEW_MESSAGES } from "../src/features/preview/ui/messages";
import { bootApp } from "./harness";

const t = translator(PREVIEW_MESSAGES);
const ok = (s: string) => {
  const r = parsePreviewUrl(s);
  if (!r.ok) throw new Error(`${s}: ${r.error}`);
  return r.value;
};
const err = (s: string) => {
  const r = parsePreviewUrl(s);
  return r.ok ? null : r.error;
};

test("only servers on this machine, written as in a browser", () => {
  expect(ok("3000")).toMatchObject({ url: "http://localhost:3000/", origin: "http://localhost:3000", port: 3000, label: "localhost:3000" });
  expect(ok("5173/app").url).toBe("http://localhost:5173/app");
  expect(ok(":5173/admin?x=1").label).toBe("localhost:5173/admin?x=1");
  expect(ok("localhost:8080").url).toBe("http://localhost:8080/");
  expect(ok("http://127.0.0.1:8000/api").url).toBe("http://127.0.0.1:8000/api");
  expect(ok("https://localhost:8443").port).toBe(8443);
  expect(ok("http://localhost").port).toBe(80);
  expect(ok("http://0.0.0.0:3000/").url).toBe("http://localhost:3000/");
  expect(ok("http://[::1]:3000/").url).toBe("http://localhost:3000/");
  expect(err("")).toBe("empty");
  expect(err("   ")).toBe("empty");
  expect(err("file:///etc/passwd")).toBe("scheme");
  expect(err("javascript://localhost:1/%0aalert(1)")).toBe("scheme");
  expect(err("ftp://localhost:21")).toBe("scheme");
  expect(err("http://user:pw@localhost:3000")).toBe("credentials");
  expect(err("example.com")).toBe("host");
  expect(err("http://192.168.1.5:3000")).toBe("host");
  expect(err("http://localhost.evil.com:3000")).toBe("host");
  expect(err("http://127.0.0.2:3000")).toBe("host");
  expect(err("70000")).toBe("invalid");
});

const P = (port: number, o: Partial<SeenPort> = {}): SeenPort => ({ port, address: "127.0.0.1", process: "node", pid: 10 + port, inWorkspace: false, ...o });

test("the palette offers the RUN's ports and this folder's first, once each, only those reachable", () => {
  const ports = [P(9000), P(3000, { inWorkspace: true }), P(5432, { address: "192.168.1.5", inWorkspace: true }), P(8080, { address: "::" }), P(3000, { address: "::1", inWorkspace: true })];
  const c = candidates(ports, [8080, 4000]);
  expect(c.map((x) => x.label)).toEqual(["localhost:8080", "localhost:3000", "localhost:9000"]);
  expect(c.map((x) => x.ours)).toEqual([true, true, false]);
  expect(c[1]).toMatchObject({ url: "http://localhost:3000/", detail: "node 3010" });
  expect(reachable({ address: "192.168.1.5" })).toBe(false);
  expect(listening(ports, 8080)).toBe(true);
  expect(listening(ports, 5432)).toBe(false);
  expect(listening(null, 1)).toBeNull();
});

function world(o: { desktop?: boolean; ports?: SeenPort[] | (() => Promise<SeenPort[]>) } = {}) {
  const opened: string[] = [];
  const calls: (string | null)[] = [];
  const deps: PreviewDeps = {
    ports: {
      list: (root) => {
        calls.push(root);
        const p = o.ports ?? [P(3000, { inWorkspace: true })];
        return typeof p === "function" ? p() : Promise.resolve(p);
      },
    },
    workspace: { root: () => "/w", desktop: () => o.desktop ?? true },
    external: { open: (u) => opened.push(u) },
  };
  return { svc: makePreview(deps), opened, calls };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

test("one tab per origin; a port that does not listen says so; an old answer does not paint", async () => {
  const w = world();
  const a = w.svc.open("3000");
  expect(a.ok).toBe(true);
  const id = (a as { id: string }).id;
  expect(w.svc.get(id)?.state).toBe("checking");
  await settle();
  expect(w.svc.get(id)).toMatchObject({ state: "loading", label: "localhost:3000", port: 3000 });
  expect(w.calls).toEqual(["/w"]);
  const n = w.svc.get(id)!.nonce;
  w.svc.loaded(id, n - 1); // a navegação velha não conta
  expect(w.svc.get(id)?.state).toBe("loading");
  w.svc.loaded(id, n);
  expect(w.svc.get(id)?.state).toBe("shown");

  const b = w.svc.open("localhost:3000/admin");
  expect(b).toEqual({ ok: true, id }); // a mesma origem: o mesmo separador
  await settle();
  expect(w.svc.get(id)?.label).toBe("localhost:3000/admin");

  const c = w.svc.open("4000");
  const id4 = (c as { id: string }).id;
  expect(id4).not.toBe(id);
  await settle();
  expect(w.svc.get(id4)?.state).toBe("down");

  expect(w.svc.navigate(id4, "example.com")).toBe("host");
  expect(w.svc.get(id4)).toMatchObject({ error: "host", label: "localhost:4000" }); // o endereço recusado não substitui o bom
  expect(w.svc.open("http://evil.test")).toEqual({ ok: false, error: "host" });

  w.svc.openExternal(id);
  expect(w.opened).toEqual(["http://localhost:3000/admin"]);
  w.svc.close(id);
  expect(w.svc.get(id)).toBeNull();
});

test("a slow answer from an older navigation is dropped; without a backend it just loads", async () => {
  let release: (v: SeenPort[]) => void = () => {};
  const w = world({ ports: () => new Promise((r) => { release = r; }) });
  const id = (w.svc.open("3000") as { id: string }).id;
  const first = release;
  w.svc.reload(id); // outra navegação antes da resposta
  first([]); // a primeira diria «nada escuta»
  await settle();
  expect(w.svc.get(id)?.state).toBe("checking");
  release([P(3000)]);
  await settle();
  expect(w.svc.get(id)?.state).toBe("loading");

  const b = world({ desktop: false });
  const idb = (b.svc.open("5173") as { id: string }).id;
  expect(b.svc.get(idb)?.state).toBe("loading");
  expect(b.calls).toEqual([]);
  expect(await b.svc.candidates([])).toEqual([]);
  const e = b.svc.open();
  expect(b.svc.get((e as { id: string }).id)?.state).toBe("empty");
});

test("the frame lives in the editor's layer: switching tabs hides it, never takes it out of the document", async () => {
  document.body.innerHTML = `<div class="ebody"><div class="ebody-scroll" id="ebody"></div></div>`;
  const w = world({ desktop: false });
  const view = makePreviewView(w.svc, t);
  const id = (w.svc.open("3000") as { id: string }).id;
  const host = document.getElementById("ebody")!;
  view.mount(id, host);
  const layer = document.getElementById("pv-layer")!;
  expect(layer.parentElement?.className).toBe("ebody");
  const frame = layer.querySelector("iframe")!;
  expect(frame.getAttribute("src")).toBe("http://localhost:3000/");
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin allow-forms allow-modals");
  expect((host.querySelector(".pv-url") as HTMLInputElement).value).toBe("localhost:3000");

  host.replaceChildren(); // outro separador ocupa o #ebody
  view.sync("file:/a.ts");
  expect(layer.hidden).toBe(true);
  expect(frame.isConnected).toBe(true); // a página fica carregada
  view.mount(id, host);
  expect(layer.querySelector("iframe")).toBe(frame);
  expect(frame.getAttribute("src")).toBe("http://localhost:3000/");

  // escrever um endereço recusado mostra porquê e não mexe na moldura
  const input = host.querySelector(".pv-url") as HTMLInputElement;
  input.value = "example.com";
  host.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  expect((host.querySelector(".pv-err") as HTMLElement).textContent).toBe(t("errHost"));
  expect(frame.getAttribute("src")).toBe("http://localhost:3000/");

  w.svc.close(id);
  expect(layer.querySelector("iframe")).toBeNull();
});

test("a port with nothing listening shows the reason instead of an empty frame", async () => {
  document.body.innerHTML = `<div class="ebody"><div class="ebody-scroll" id="ebody"></div></div>`;
  const w = world({ ports: [] });
  const view = makePreviewView(w.svc, t);
  const id = (w.svc.open("4000") as { id: string }).id;
  view.mount(id, document.getElementById("ebody")!);
  await settle();
  const f = document.querySelector("#pv-layer .pv-frame") as HTMLElement;
  expect((f.querySelector("iframe") as HTMLIFrameElement).hidden).toBe(true);
  expect(f.querySelector(".pv-note")?.textContent).toBe(t("down", { port: 4000 }));
});

test("in the app chain: the palette command, the tab, its title and closing it", async () => {
  const W = await bootApp();
  const M = await import("../src/features/preview/index");
  const labels = ((W as unknown as { CMD: [string][] }).CMD ?? []).map((c) => c[0]);
  expect(labels).toContain("Preview: Open Localhost…");
  const { services } = await import("../src/app/services");
  expect(services.preview?.open("javascript:alert(1)")).toBe(false);
  expect(M.openPreview("5173/app")).toBe(true);
  const tab = document.querySelector("#tabs .tab.active .nm");
  expect(tab?.textContent).toBe("localhost:5173/app");
  expect(document.querySelector("#ebody .pv-url")).not.toBeNull();
  expect(document.querySelector("#pv-layer iframe")?.getAttribute("src")).toBe("http://localhost:5173/app");
  const { editorStore } = await import("../src/app/store");
  const id = editorStore.currentTabId!;
  services.preview!.close(id);
  expect(document.querySelector("#pv-layer iframe")).toBeNull();
});
