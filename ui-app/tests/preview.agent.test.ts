// H7: a ferramenta `preview` do Co-Dev do lado da UI — o pedido abre o separador da origem, espera que a página
// carregue, fotografa a moldura e responde; a porta sem servidor, o endereço recusado, a página que não carrega, a
// moldura que não se vê e uma fotografia que falha respondem com o motivo; os pedidos correm um de cada vez; o evento
// é validado.
import { expect, test } from "vitest";
import { makePreview } from "../src/features/preview/application/preview-service";
import { makeAgentShot, parseAgentShotRequest, type AgentShotReply } from "../src/features/preview/application/agent-shot";
import type { SeenPort } from "../src/features/preview/domain/url";

const flush = () => new Promise((r) => setTimeout(r, 0));

function world(listening: number[]) {
  const svc = makePreview({
    ports: { list: async () => listening.map((port): SeenPort => ({ port, address: "127.0.0.1", process: "node", pid: 1, inWorkspace: true })) },
    workspace: { root: () => "/p", desktop: () => true },
    external: { open: () => undefined },
  });
  const replies: Array<[string, AgentShotReply]> = [];
  const shots: Array<{ x: number; width: number; viewport: number }> = [];
  const order: string[] = [];
  const visible = new Set<string>();
  let failShot = false;
  let hidden = false;
  const shot = makeAgentShot({
    open: (url) => {
      const r = svc.open(url);
      if (!r.ok) return null;
      visible.add(r.id);
      return r.id;
    },
    state: (id) => {
      const p = svc.get(id);
      return p ? { state: p.state, port: p.port } : null;
    },
    onChange: (f) => svc.onChange(f),
    frame: (id) => (!hidden && visible.has(id) ? { box: { x: 10, y: 40, width: 800, height: 500 }, viewport: 1200 } : null),
    settle: async () => {
      order.push("settle");
    },
    snapshot: async (box, viewport) => {
      if (failShot) throw new Error("PREVIEW_SNAPSHOT_UNSUPPORTED");
      shots.push({ x: box.x, width: box.width, viewport });
      return { data: "PNG", width: box.width * 2, height: box.height * 2 };
    },
    reply: async (request, r) => {
      replies.push([request, r]);
      order.push(`reply:${request}`);
      return true;
    },
    timeoutMs: 200,
  });
  /** a moldura acabou de carregar a última navegação do separador da origem */
  const load = async (origin: string) => {
    await flush();
    await flush();
    for (let i = 1; i <= 9; i++) {
      const id = `preview:${i}`;
      const p = svc.get(id);
      if (p?.origin === origin) svc.loaded(id, p.nonce);
    }
  };
  return { svc, shot, replies, shots, order, failShot: () => (failShot = true), hide: (h: boolean) => (hidden = h), load };
}

test("the page loads, the frame is photographed and the image goes back to the request", async () => {
  const w = world([3000]);
  const done = w.shot.handle({ request: "pv-1", url: "http://localhost:3000/cart", session: "s1" });
  await w.load("http://localhost:3000");
  await done;
  expect(w.replies).toEqual([["pv-1", { data: "PNG", width: 1600, height: 1000 }]]);
  expect(w.shots).toEqual([{ x: 10, width: 800, viewport: 1200 }]);
  // the person sees it too: the tab of that origin is there, on that address
  expect(w.svc.get("preview:1")?.url).toBe("http://localhost:3000/cart");
  // the same origin reuses its tab
  const again = w.shot.handle({ request: "pv-2", url: "3000/checkout", session: "s1" });
  await w.load("http://localhost:3000");
  await again;
  expect(w.svc.has("preview:2")).toBe(false);
  expect(w.replies[1][1].data).toBe("PNG");
});

test("every failure answers with its reason, never silence", async () => {
  const w = world([]);
  await w.shot.handle({ request: "a", url: "3000", session: null });
  expect(w.replies[0]).toEqual(["a", { error: "nothing listens on port 3000 — start the server first" }]);
  await w.shot.handle({ request: "b", url: "http://example.com", session: null });
  expect(w.replies[1]).toEqual(["b", { error: "the preview does not accept this address" }]);

  const v = world([4000]);
  // the page never finishes loading
  await v.shot.handle({ request: "c", url: "4000", session: null });
  expect(v.replies[0][1].error).toBe("the page did not finish loading");
  // loaded, but the tab is not on screen
  v.hide(true);
  const d = v.shot.handle({ request: "d", url: "localhost:4000/x", session: null });
  await v.load("http://localhost:4000");
  await d;
  expect(v.replies[1][1].error).toBe("the preview tab is not visible");
  // the snapshot itself fails
  v.hide(false);
  v.failShot();
  const e = v.shot.handle({ request: "e", url: "4000/y", session: null });
  await v.load("http://localhost:4000");
  await e;
  expect(v.replies[2][1].error).toBe("PREVIEW_SNAPSHOT_UNSUPPORTED");
});

test("requests run one at a time", async () => {
  const w = world([3000, 5173]);
  const a = w.shot.handle({ request: "a", url: "3000", session: null });
  const b = w.shot.handle({ request: "b", url: "5173", session: null });
  await w.load("http://localhost:3000");
  await a;
  await w.load("http://localhost:5173");
  await b;
  expect(w.order).toEqual(["settle", "reply:a", "settle", "reply:b"]);
});

test("only a well-formed event is a request", () => {
  expect(parseAgentShotRequest({ request: "pv-1", url: "http://localhost:3000/", session: "s" })).toEqual({
    request: "pv-1",
    url: "http://localhost:3000/",
    session: "s",
  });
  expect(parseAgentShotRequest({ request: "pv-1", url: "3000", session: 3 })?.session).toBeNull();
  for (const bad of [null, "x", {}, { request: "", url: "3000" }, { request: "pv", url: 3000 }]) {
    expect(parseAgentShotRequest(bad)).toBeNull();
  }
});

test("look gives what a request would see, without answering anyone", async () => {
  const w = world([3000]);
  const p = w.shot.look("3000/a");
  await w.load("http://localhost:3000");
  expect(await p).toEqual({ data: "PNG", width: 1600, height: 1000 });
  expect(w.replies).toEqual([]);
  expect(await w.shot.look("ftp://x")).toEqual({ error: "the preview does not accept this address" });
});
