// As actualizações do próprio IDE: o domínio (o que se aceita do backend, o progresso, o código de um erro), o caso
// de uso (uma pergunta de cada vez, instalar só com versão nova e aprovação, a auditoria) e a vista (o item antes do
// `ctx`, escondido sem versão nova, o popover).
import { afterEach, expect, test, vi } from "vitest";
import { errorCode, parseProgress, parseStatus, percent, shortNotes, type Progress } from "../src/features/update/domain/update";
import { makeUpdate } from "../src/features/update/application/update-service";
import type { UpdateBackendPort, UpdateDeps } from "../src/features/update/application/ports";
import { makeUpdateView } from "../src/features/update/ui/view";
import { tauriUpdate } from "../src/features/update/infrastructure/tauri";
import { translator } from "../src/app/i18n";
import { UPDATE_MESSAGES, type UpdateKey } from "../src/features/update/ui/messages";

const t = translator(UPDATE_MESSAGES);
const NEW = { configured: true, installable: true, current: "0.8.0", available: { version: "0.9.0", current: "0.8.0", notes: "- Seatbelt no macOS\n- <b>notas</b>", date: "2026-12-22T10:00:00Z" } };

test("only a status with a shape comes in; no key means nothing available", () => {
  expect(parseStatus(NEW)).toEqual(NEW);
  expect(parseStatus({ ...NEW, configured: false })?.available).toBeNull();
  expect(parseStatus({ configured: true, installable: true, current: "0.8.0", available: { version: "" } })?.available).toBeNull();
  expect(parseStatus({ configured: "yes", installable: true, current: "0.8.0" })).toBeNull();
  expect(parseStatus(null)).toBeNull();
  expect(parseStatus({ configured: true, installable: false, current: "0.8.0", available: null })).toMatchObject({ installable: false, available: null });
});

test("progress, percent, error codes and short notes", () => {
  expect(parseProgress({ downloaded: 50, total: 200 })).toEqual({ downloaded: 50, total: 200 });
  expect(parseProgress({ downloaded: 50, total: null })).toEqual({ downloaded: 50, total: null });
  expect(parseProgress({ downloaded: -1 })).toBeNull();
  expect(percent({ downloaded: 50, total: 200 })).toBe(25);
  expect(percent({ downloaded: 250, total: 200 })).toBe(100);
  expect(percent({ downloaded: 50, total: null })).toBeNull();
  expect(errorCode("UPDATE_OFF: no key")).toBe("off");
  expect(errorCode(new Error("UPDATE_NOT_INSTALLABLE: deb"))).toBe("notInstallable");
  expect(errorCode("UPDATE_INSTALL: bad signature")).toBe("install");
  expect(errorCode("boom")).toBe("other");
  expect(shortNotes("abc", 10)).toBe("abc");
  expect(shortNotes("x".repeat(20), 10)).toBe(`${"x".repeat(9)}…`);
  expect(shortNotes(null)).toBe("");
});

function deps(over: Partial<UpdateDeps> = {}, status: unknown = NEW) {
  let progress: ((p: Progress) => void) | null = null;
  const backend: UpdateBackendPort & { installs: number } = {
    installs: 0,
    check: vi.fn(async () => parseStatus(status)),
    install: vi.fn(async () => {
      backend.installs++;
      progress?.({ downloaded: 10, total: 40 });
    }),
    onProgress: (f) => { progress = f; },
  };
  const records: unknown[] = [];
  const d: UpdateDeps = {
    backend,
    human: { approve: vi.fn(async () => ({ approved: true, reason: "", decidedAt: 1 })) },
    audit: { record: vi.fn(async (_root, e) => void records.push(e)) },
    root: () => "/w/p",
    copy: (k, p) => t(k as UpdateKey, p),
    ...over,
  };
  return { d, backend, records };
}

test("one check at a time; a failed check keeps what was known", async () => {
  const { d, backend } = deps();
  const svc = makeUpdate(d);
  await Promise.all([svc.check(), svc.check()]);
  expect(backend.check).toHaveBeenCalledTimes(1);
  expect(svc.status()?.available?.version).toBe("0.9.0");
  (backend.check as ReturnType<typeof vi.fn>).mockRejectedValueOnce("UPDATE_CHECK: offline");
  await svc.check();
  expect(svc.error()).toBe("check");
  expect(svc.status()?.available?.version).toBe("0.9.0");
});

test("installing asks the human with the exact versions, audits the decision and runs only when approved", async () => {
  const no = deps({ human: { approve: vi.fn(async () => ({ approved: false, reason: "", decidedAt: 2 })) } });
  const a = makeUpdate(no.d);
  await a.check();
  expect(await a.install()).toBe("declined");
  expect(no.backend.installs).toBe(0);
  expect(no.records).toEqual([expect.objectContaining({ action: "app.update", approved: false, command: expect.stringContaining("0.8.0 → 0.9.0") })]);

  const yes = deps();
  const b = makeUpdate(yes.d);
  await b.check();
  const seen: (number | null)[] = [];
  b.onChange(() => seen.push(percent(b.progress())));
  await b.install();
  expect(yes.backend.installs).toBe(1);
  expect(yes.d.human.approve).toHaveBeenCalledWith(expect.objectContaining({ title: t("approveTitle", { version: "0.9.0" }) }));
  expect(seen).toContain(25);
  expect(yes.records).toEqual([expect.objectContaining({ approved: true })]);
});

test("a failed install is audited as failed; nothing to install asks no one", async () => {
  const f = deps();
  (f.backend.install as ReturnType<typeof vi.fn>).mockRejectedValueOnce("UPDATE_INSTALL: signature");
  const svc = makeUpdate(f.d);
  await svc.check();
  expect(await svc.install()).toBe("failed");
  expect(svc.error()).toBe("install");
  expect(f.records).toEqual([expect.objectContaining({ approved: true }), expect.objectContaining({ outcome: "failed" })]);

  for (const st of [{ ...NEW, available: null }, { ...NEW, installable: false }, { ...NEW, configured: false }]) {
    const n = deps({}, st);
    const s = makeUpdate(n.d);
    await s.check();
    expect(await s.install()).toBe("nothing");
    expect(n.d.human.approve).not.toHaveBeenCalled();
  }
});

test("without an open folder the approval is still asked, with no audit row", async () => {
  const n = deps({ root: () => null });
  const svc = makeUpdate(n.d);
  await svc.check();
  await svc.install();
  expect(n.d.human.approve).toHaveBeenCalled();
  expect(n.records).toEqual([]);
});

afterEach(() => {
  document.body.innerHTML = "";
});

test("the status item appears only with a new version; the popover escapes the notes", async () => {
  document.body.innerHTML = '<div id="status"><span id="st-ctx"></span></div>';
  const none = makeUpdate(deps({}, { ...NEW, available: null }).d);
  const v0 = makeUpdateView(none, t);
  await none.check();
  v0.draw();
  expect(document.getElementById("st-update")?.style.display).toBe("none");
  document.getElementById("st-update")?.remove();

  const svc = makeUpdate(deps().d);
  const view = makeUpdateView(svc, t);
  await svc.check();
  view.draw();
  const item = document.getElementById("st-update")!;
  expect(item.style.display).toBe("");
  expect(item.textContent).toContain(t("status", { version: "0.9.0" }));
  expect(item.nextElementSibling?.id).toBe("st-ctx");
  view.toggle();
  const pop = document.getElementById("update-pop")!;
  expect(pop.querySelector("pre")?.textContent).toContain("<b>notas</b>");
  expect(pop.querySelector("b b")).toBeNull();
  expect(pop.querySelector('[data-action="update:install"]')).not.toBeNull();
  view.close();

  const deb = makeUpdate(deps({}, { ...NEW, installable: false }).d);
  const vd = makeUpdateView(deb, t);
  await deb.check();
  vd.open();
  expect(document.querySelector('#update-pop [data-action="update:install"]')).toBeNull();
  expect(document.getElementById("update-pop")?.textContent).toContain(t("notInstallable"));
});

test("the Tauri adapter: the browser asks nothing; the desktop parses the answer", async () => {
  const inv = vi.fn(async () => NEW) as never;
  expect(await tauriUpdate(inv, () => false).check()).toBeNull();
  expect(await tauriUpdate(inv, () => true).check()).toEqual(NEW);
  const got: Progress[] = [];
  const on = vi.fn(async (_e: string, h: (p: unknown) => void) => { h({ downloaded: 1, total: 2 }); h("junk"); return () => undefined; });
  tauriUpdate(inv, () => true, on as never).onProgress((p) => got.push(p));
  expect(on).toHaveBeenCalledWith("update://progress", expect.any(Function));
  expect(got).toEqual([{ downloaded: 1, total: 2 }]);
});
