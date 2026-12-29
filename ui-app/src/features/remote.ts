/* ═════════ dxtutor IDE — feature: Remote Explorer (pane lateral) ═════════
   O pane «Remote Explorer». ADR-0006, R6c: deixa de mostrar uma ligação local «delonix» e dois
   hosts SSH fixos que só davam um aviso. Na app desktop, a lista vem do `~/.ssh/config` real
   (lido pela porta `desktopPorts.remote`, interpretado por `remote-config.ts`) mais os hosts
   acrescentados à mão aqui (até à I2 eram do pane Infra; guardam-se no mesmo sítio, `ENVS.ssh`); cada host abre um terminal com `ssh <host>` (um PTY real) ou testa
   a ligação (`ssh -o BatchMode=yes … true`) — só quando se pede, nunca sozinho. No browser não há
   `ssh` nem `~/.ssh`, e o pane di-lo. */

import { $, hd, esc, svg } from "../core";
import { RP } from "../app/store/registry";
import { desktopPorts } from "../app/desktop";
import { parseSshConfig, sshTarget, type SshHost } from "./remote-config";
import { translator } from "../app/i18n";
import { REMOTE_MESSAGES } from "./remote-messages";
import { hydrateEnvs, saveEnv, ENVS, rtConnect } from "./infra";

const t = translator(REMOTE_MESSAGES);

/** A parte desktop: o `~/.ssh/config`, o terminal SSH e o teste de ligação. */
export interface RemoteDesktop {
  /** O texto do `~/.ssh/config` (null se não existe) ou o erro de o ler. */
  config(): Promise<{ text: string | null; error?: string }>;
  /** Abre um terminal com `ssh <host>`. */
  connect(host: string): void;
  /** `ssh -o BatchMode=yes -o ConnectTimeout=… <host> true`: chega lá e autentica sem perguntar? */
  test(host: string): Promise<{ ok: boolean; message: string }>;
  /** Este computador (`user@host`). */
  local(): string;
}

/** O runtime de contentores ligado (Docker ou Podman): o que existe e um terminal dentro de um contentor a correr. */
export interface RuntimeContainer { name: string; image: string; status: string; running: boolean }
export interface RuntimeVolume { name: string; driver: string }
export interface RuntimeDesktop {
  /** `null` sem runtime ligado; lança com a mensagem do runtime quando ele não responde. */
  list(): Promise<{ containers: RuntimeContainer[]; volumes: RuntimeVolume[] } | null>;
  shell(container: string): void;
}

/** O que o runtime disse por último: `undefined` por ler, `null` sem ligação. */
const RT: { data?: Awaited<ReturnType<RuntimeDesktop["list"]>>; loading: boolean; error: string } = { loading: false, error: "" };
async function loadRuntime(d: RuntimeDesktop): Promise<void> {
  RT.loading = true; RT.error = "";
  try { RT.data = await d.list(); } catch (e) { RT.data = { containers: [], volumes: [] }; RT.error = e instanceof Error ? e.message : String(e); }
  RT.loading = false;
  renderRemotePane();
}

/** As secções Contentores e Volumes. */
function runtimeSections(): string {
  const data = RT.data, grp = (k: "containers" | "volumes", n?: number): string => `<div class="scm-grp">${t(k)}${n === undefined ? "" : `<span class="cnt">${n}</span>`}</div>`;
  const note = (s: string): string => `<div class="sec-empty">${esc(s)}</div>`;
  if (data === undefined) return grp("containers") + note(t("reading"));
  if (data === null) return grp("containers") + note(t("noRuntime")) + `<button class="btn ghost" data-remote="runtime">${t("connectRuntime")}</button>`;
  if (RT.error) return grp("containers") + note(RT.error);
  return grp("containers", data.containers.length) + (data.containers.map((c) =>
    `<div class="scm-row u-default" title="${esc(c.image)}"><span class="pdot ${c.running ? "u-bg-green" : "off"}"></span><span class="nm notr">${esc(c.name)}</span><span class="pth notr">${esc(c.status)}</span>${c.running ? `<span class="ra u-flex"><button title="${esc(t("containerShell"))}" data-remote="shell" data-host="${esc(c.name)}">⌁</button></span>` : ""}</div>`).join("") || note(t("noContainers")))
    + grp("volumes", data.volumes.length) + (data.volumes.map((v) =>
    `<div class="scm-row u-default" title="${esc(v.name)}">${svg("volume")}<span class="nm notr">${esc(v.name)}</span><span class="pth notr">${esc(v.driver)}</span></div>`).join("") || note(t("noVolumes")));
}

const S: { loaded: boolean; loading: boolean; hosts: SshHost[]; includes: string[]; error: string; status: Record<string, { ok: boolean; message: string } | "testing"> } =
  { loaded: false, loading: false, hosts: [], includes: [], error: "", status: {} };

/** Os hosts acrescentados à mão (`ENVS.ssh`, p.ex. `user@host`; a infra é dona do estado e grava-o). */
const sshList = (): string[] => { hydrateEnvs(); return ENVS.ssh; };
const manualHosts = (): string[] => sshList().filter(Boolean);

async function load(d: RemoteDesktop): Promise<void> {
  S.loading = true; S.error = "";
  try {
    const r = await d.config();
    const c = parseSshConfig(r.text ?? "");
    S.hosts = c.hosts; S.includes = c.includes; S.error = r.error ?? "";
  } catch (e) { S.hosts = []; S.error = e instanceof Error ? e.message : String(e); }
  S.loading = false; S.loaded = true;
  renderRemotePane();
}

const row = (name: string, detail: string, manual = false) => {
  const st = S.status[name];
  const stTxt = st === "testing" ? t("testing") : st ? (st.ok ? "✓ " : "✖ ") + st.message : detail;
  const dot = st && st !== "testing" ? (st.ok ? "u-bg-green" : "u-bg-red") : "";
  return `<div class="scm-row u-default" title="${esc(detail)}"><span class="pdot ${dot || "off"}"></span><span class="nm notr">${esc(name)}</span><span class="pth notr">${esc(stTxt)}</span><span class="ra u-flex"><button title="Open an SSH terminal" data-remote="connect" data-host="${esc(name)}">⌁</button><button title="Test the connection (BatchMode, no prompts)" data-remote="test" data-host="${esc(name)}">✓?</button>${manual ? `<button title="${esc(t("remove"))}" data-remote="del" data-host="${esc(name)}">×</button>` : ""}</span></div>`;
};

/** Renderiza o pane «Remote Explorer». */
function renderRemotePane(): void {
  const el = $("#pane-remote");
  if (!el) return;
  const d = desktopPorts.remote;
  if (!d) {
    el.innerHTML = hd("Remote Explorer") + `<div class="sections"><div class="scm-grp">Local</div><div class="scm-row u-default"><span class="pdot u-bg-green"></span><span class="nm">this browser</span></div><div class="scm-grp">SSH</div><div class="sec-empty">The SSH hosts come from <code>~/.ssh/config</code> in the desktop app, which opens real SSH terminals.</div></div>`;
    return;
  }
  if (!S.loaded && !S.loading) void load(d);
  const rt = desktopPorts.runtime;
  /* sem ligação, volta a perguntar quando ela aparece (liga-se também no painel Infra) */
  if (rt && !RT.loading && (RT.data === undefined || (RT.data === null) === ENVS.rtOn)) void loadRuntime(rt);
  const manual = manualHosts().filter((h) => !S.hosts.some((x) => x.name === h));
  const list = S.loading && !S.loaded ? '<div class="sec-empty">A ler o ~/.ssh/config…</div>'
    : S.hosts.map((h) => row(h.name, sshTarget(h))).join("") + manual.map((h) => row(h, t("manual"), true)).join("")
      || `<div class="sec-empty">${S.error ? `Não consegui ler o ~/.ssh/config: ${esc(S.error)}` : esc(t("none"))}</div>`;
  el.innerHTML = hd("Remote Explorer", `<button title="${esc(t("refresh"))}" data-remote="refresh">⟳</button>`) +
    `<div class="sections"><div class="scm-grp">Local</div><div class="scm-row u-default"><span class="pdot u-bg-green"></span><span class="nm notr">${esc(d.local())}</span><span class="pth">this computer</span></div>
     <div class="scm-grp">SSH<span class="cnt">${S.hosts.length + manual.length}</span></div>${list}<input class="inp notr" id="remote-add" placeholder="${esc(t("add"))}" title="${esc(t("addTitle"))}">
     ${S.includes.length ? `<div class="sec-empty">Not read: <code class="notr">Include ${esc(S.includes.join(" "))}</code>.</div>` : ""}${rt ? runtimeSections() : ""}</div>`;
  el.querySelectorAll<HTMLElement>("[data-remote]").forEach((b) => {
    b.onclick = () => {
      const host = b.dataset.host || "", what = b.dataset.remote;
      if (what === "refresh") { S.loaded = false; S.status = {}; RT.data = undefined; renderRemotePane(); return; }
      if (what === "shell") { rt?.shell(host); return; }
      if (what === "runtime") { (b as HTMLButtonElement).disabled = true; void Promise.resolve(rtConnect()).then(() => { RT.data = undefined; renderRemotePane(); }); return; }
      if (what === "connect") { d.connect(host); return; }
      if (what === "del") { const l = sshList(), i = l.indexOf(host); if (i >= 0) { l.splice(i, 1); saveEnv(); } renderRemotePane(); return; }
      S.status[host] = "testing"; renderRemotePane();
      void d.test(host).then((r) => { S.status[host] = r; renderRemotePane(); }, (e) => { S.status[host] = { ok: false, message: String((e as Error)?.message || e) }; renderRemotePane(); });
    };
  });
  const add = el.querySelector<HTMLInputElement>("#remote-add");
  if (add) add.onchange = () => { const h = add.value.trim(); if (!h) return; const l = sshList(); if (!l.includes(h)) { l.push(h); saveEnv(); } renderRemotePane(); };
}

/** Abre um terminal SSH para `host` (usado pelo pane Infra do browser); no browser, diz que não há como. */
export function openSsh(host: string): boolean {
  const d = desktopPorts.remote;
  if (!d) return false;
  d.connect(host);
  return true;
}

/* ── publicação transitória no window (o selftest e o i18n chamam por global) ── */
/* exportado (ADR-0004, U7m): o auto-teste desktop e os testes importam-no */
export { renderRemotePane };
/* registo da vista pela própria feature (ADR-0004, U4j2 — era um shim no app.ts) */
RP.remote = renderRemotePane;

