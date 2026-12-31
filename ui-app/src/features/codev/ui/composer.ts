/* ═══════════ Co-Dev — ui: o compositor da conversa (o padrão: o chat do Claude) ═══════════
   Dono do DOM de `#ag-compose`: anexos em chips, caixa de texto com microfone, barra
   inferior (＋ anexar, / acções, assistente, contexto, sub-agentes, modelo+esforço,
   modo, enviar/parar) e os popovers de cada botão. Enquanto o agente trabalha, Enter
   põe a mensagem na fila e o botão de enviar passa a parar. É o mesmo para todos os
   provedores: trocar de provedor muda só os modelos listados (os desse provedor) e o
   que ele suporta (o esforço é só do Claude). O microfone usa o whisper.cpp local no
   desktop (porta `DictationPort`) e o reconhecimento de voz do motor web no browser.

   Não toca no `window` (regra A8): o mundo chega pelo `ComposerHost`, montado no resíduo
   `features/codev.ts`, que tem o bridge à mão. Os cliques passam pela tabela de acções
   delegada da feature (`composerActions` → `data-action`/`data-on`); só o teclado da
   caixa de texto e o fecho dos popovers têm listeners próprios, no `mountComposer`. */

import { esc } from "../../../core";
import type { ActionTable } from "./actions";
import {
  EFFORTS,
  MODEL_CATALOG,
  MODES,
  commandName,
  slashActions,
  DICTATION_LANGS,
  WRITE_PACES,
  buildPrompt,
  filterActions,
  formatSize,
  isTextFile,
  isImageFile,
  imageKindOf,
  imagesOf,
  base64OfDataUrl,
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
  mentionOf,
  modelLabel,
  effectiveModel,
  nextMode,
  supportsEffort,
  type Attachment,
  type ComposerMode,
  type Effort,
  type ModelDesc,
  type SlashAction,
} from "../domain/composer";
import { bestRow, commandOf, filterCommands, slashQuery, splitCommand, withArgs, type AgentCommand, type CommandTag, type Queued } from "../domain/slash";
import { currentName, effortOption, modelOption, type AcpOffer, type OfferOption } from "../domain/acp-offer";
import { MENTION_KINDS, TERMINAL_LINES, filterFiles, filterKinds, mentionQuery, type MentionItem, type MentionKind } from "../domain/mentions";
import { millionContext } from "../domain/run-state";
import type { DictationPort } from "../application/ports";
import { copyText } from "../../../app/clipboard";
import { dictationProblem, installCommand, speechLocale, type DictationMissing } from "../domain/dictation";
import { dictationText } from "./dictation-messages";
import { bus } from "../../../app/bus";
import { PATH_DRAG, parsePathDrag } from "../../../app/drag";
import { currentLocale, translator } from "../../../app/i18n";
import { CODEV_CHAT_MESSAGES } from "./chat-messages";
import { CODEV_MENTION_MESSAGES } from "./mention-messages";
import { AGENT_MAP_MESSAGES } from "./agent-map-messages";
import { CODEV_EFFORT_MESSAGES } from "./effort-messages";
import { CODEV_IMAGE_MESSAGES } from "./image-messages";
import { composerText as t } from "./composer-messages";

const tc = translator(CODEV_CHAT_MESSAGES);
const tm = translator(AGENT_MAP_MESSAGES);
const ti = translator(CODEV_IMAGE_MESSAGES);
const te = translator(CODEV_EFFORT_MESSAGES);
const tat = translator(CODEV_MENTION_MESSAGES);

/** O texto de uma acção do «/» (é por ele que se filtra). */
const slashText = (a: SlashAction): { label: string; group: string } => ({ label: t(`act_${a.id}`), group: t(`group_${a.group}`) });
const langLabel = (l?: { label?: string }): string => (l ? (l.label ?? t("langAuto")) : "");

/* ───── o que o compositor precisa do resto da app ───── */

export interface ProviderChoice {
  key: string;
  name: string;
  model: string;
  on: boolean;
}

export interface SpeechLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
}

export interface ComposerHost {
  /** Envia um pedido (o `handlePrompt` da feature: slash commands, missões, agente); `images` (H5c): as imagens
   *  anexadas, em base64. */
  send(q: string, images?: Array<{ name: string; data: string }>): void;
  /** ADR-0010 C4: um comando do agente da conta (`/review 12`), que lhe vai tal como está. */
  sendToAgent?(q: string): void;
  /** H7: a message written while the Co-Dev works enters the turn in progress (`true`); otherwise it is queued. */
  interject?(q: string): Promise<boolean>;
  /** O turno em curso aceita mensagens a meio? (`false`: ficam na fila, como com um agente da conta); omisso = sim. */
  takesMessages?(): boolean;
  /** Pára a execução em curso (o botão enviar vira parar). */
  stop(): void;
  running(): boolean;
  /** Modo de aprovação actual (`manual`/`assist`/`auto`). */
  mode(): string;
  setMode(m: string): void;
  provider(): string;
  model(): string;
  providers(): ProviderChoice[];
  selectModel(provider: string, model: string): void;
  effort(): Effort;
  setEffort(e: Effort): void;
  ctxOn(): boolean;
  toggleCtx(): void;
  projectFiles(): string[];
  /** ADR-0018 G1: what «@» lists besides files; `desktop`: only the app with a folder has them all. */
  mentions?: { desktop(): boolean; list(kind: Exclude<MentionKind, "file">): Promise<MentionItem[]> };
  /** Fase 8: a chave de um ficheiro/pasta do workspace como caminho relativo (o arrastar do explorador). */
  shortPath?(key: string): string;
  palette(ph: string, items: Array<{ l: string; d?: string; run: () => void }>): void;
  newChat(): void;
  exportConversation(): void;
  toast(m: string): void;
  /** O reconhecimento de voz do motor web, se existir (o WebKitGTK não o tem). */
  speech(): (new () => SpeechLike) | null;
  /** O assistente da conversa (Co-Dev/Tutor/…): escolher e redesenhar o chip. */
  pickPersona(): void;
  refreshPersona(): void;
  /** Definições dos modelos e provedores. */
  openModelSettings(): void;
  /** Trocar de provedor (a lista de modelos só mostra os do provedor activo). */
  switchProvider(): void;
  /** Ditado local com whisper.cpp (`null` = sem backend). */
  dictation(): DictationPort | null;
  /** A língua do ditado (`pt`, `en` ou `auto`) e escolhê-la. */
  dictationLang(): string;
  setDictationLang(l: string): void;
  /** RF-S02: the editor's writing pace (`slow`/`normal`/`fast`/`instant`). */
  writePace?(): string;
  setWritePace?(id: string): void;
  /** H7: Anthropic's web search for the new conversations (only the Claude provider has it). */
  webSearch?(): boolean;
  setWebSearch?(on: boolean): void;
  /** H7: a long-context conversation with Claude (the new conversations compact near 800k tokens, not 150k). */
  longContext?(): boolean;
  setLongContext?(on: boolean): void;
  /** ADR-0010 A2: the installed agents of the person's account (ACP), when the «experimental» switch is on — a section
   *  of the model menu; `chip`: the label of the chosen one (the model chip shows it instead of the model).
   *  C4: `offer`: what that agent announces (its model, its effort, its commands; `null`: it was never asked). */
  account?(): { title: string; hint: string; items: Array<{ id: string; label: string; desc: string }>; current: string; chip: string | null; label?: string; offer?: AcpOffer | null } | null;
  /** ADR-0010 C4: choose one of those options, and ask the agent for them without opening a conversation. */
  chooseOption?(option: string, value: string): void;
  askOptions?(): Promise<void>;
  /** ADR-0010 A2: run the new conversations on this agent of the person's account (`""`: back to the model). */
  selectAccount?(id: string): void;
  /** The read-only sub-agents on the provider's light model (new conversations; Claude and Gemini have one). */
  lightSubagents?(): boolean;
  setLightSubagents?(on: boolean): void;
  /** Os modelos que um fornecedor lista ao vivo: os instalados no Ollama local (`provider` omisso ou
   *  `ollama`) ou as rotas do gateway da organização (`gateway`). */
  localModels(provider?: string): Promise<string[]>;
}

/* ───── ícones próprios do compositor (16×16, traço, como os do `svg()` do core) ───── */

const P: Record<string, string> = {
  plus: '<path d="M8 3v10M3 8h10"/>',
  slash: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M9.5 5 6.5 11"/>',
  mic: '<rect x="6" y="2" width="4" height="7.5" rx="2"/><path d="M3.8 7.8a4.2 4.2 0 0 0 8.4 0M8 12v2"/>',
  up: '<path d="M8 13V3M4 7l4-4 4 4"/>',
  stop: '<rect x="4.5" y="4.5" width="7" height="7" rx="1.2" fill="currentColor" stroke="none"/>',
  spin: '<path d="M8 2.5a5.5 5.5 0 1 1-5.5 5.5"/>',
  upload: '<path d="M8 11V3M5 6l3-3 3 3M3 11v2h10v-2"/>',
  at: '<circle cx="8" cy="8" r="2.4"/><path d="M10.4 8v1a1.8 1.8 0 0 0 3.6 0V8A6 6 0 1 0 11 13.2"/>',
  file: '<path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/>',
  globe: '<circle cx="8" cy="8" r="5.8"/><path d="M2.2 8h11.6M8 2.2c1.7 1.6 2.6 3.6 2.6 5.8S9.7 12.2 8 13.8C6.3 12.2 5.4 10.2 5.4 8S6.3 3.8 8 2.2"/>',
  image: '<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><circle cx="6" cy="6.5" r="1.2"/><path d="m3 12 3.5-3.5 2.5 2.5 2-2 2.5 2.5"/>',
  close: '<path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/>',
  check: '<path d="m3.5 8.5 3 3 6-7"/>',
  hand: '<path d="M5.5 8V4a1 1 0 0 1 2 0v3.5M7.5 7V3a1 1 0 0 1 2 0v4M9.5 7V4a1 1 0 0 1 2 0v5c0 3-1.6 5-4.2 5-1.8 0-2.8-1-3.8-2.6L2.2 9a1 1 0 0 1 1.7-1l1.6 1.6"/>',
  shield: '<path d="M8 2 3 4v3.5C3 10.8 5.2 13 8 14c2.8-1 5-3.2 5-6.5V4z"/>',
  plan: '<path d="M4 2.5h6l2.5 2.5v8.5H4z"/><path d="M6 7h4.5M6 9.5h4.5M6 12h2.5"/>',
  bolt: '<path d="M9 1.8 3.5 9H8l-1 5.2L12.5 7H8z"/>',
  chevr: '<path d="m6.5 4.5 3.5 3.5-3.5 3.5"/>',
  gear: '<circle cx="8" cy="8" r="2"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1"/>',
  agents: '<circle cx="8" cy="4" r="1.8"/><circle cx="3.5" cy="12" r="1.8"/><circle cx="12.5" cy="12" r="1.8"/><path d="M8 5.8v2.4M8 8.2 4.4 10.5M8 8.2l3.6 2.3"/>',
};
const icon = (n: string, cls = ""): string =>
  `<svg class="ico cc-ico${cls ? " " + cls : ""}" viewBox="0 0 16 16" aria-hidden="true">${P[n] ?? ""}</svg>`;
const MODE_ICON: Record<ComposerMode, string> = { manual: "hand", assist: "shield", plan: "plan", auto: "bolt" };

/* ───── estado do compositor ───── */


let host: ComposerHost | null = null;
let attachments: Attachment[] = [];
let queue: Queued[] = [];
/** O comando escolhido no «/»: uma etiqueta antes do texto, que passa a ser os argumentos dele. */
let tag: CommandTag | null = null;
let planNext = false;
let open: "" | "plus" | "slash" | "model" | "mode" | "at" = "";
/** «@»: a linha escolhida do menu, e o «@» que a pessoa fechou com Esc (não volta a abrir enquanto for o mesmo). */
let atSel = 0;
let atDismissed = -1;
/** Uma lista que demora a chegar só abre se foi a última pedida. */
let atSeq = 0;
/** Microfone: parado, a gravar (whisper ou motor web) ou a transcrever. */
let mic: "idle" | "rec" | "busy" = "idle";
/** Conta as gravações: uma que a pessoa cancelou enquanto ainda arrancava não volta a pôr o botão a gravar. */
let micRun = 0;
let micStarting = false;
/** Os fornecedores cujos modelos se listam ao vivo, ao abrir a lista com ele activo. */
const LISTED: Record<string, ModelDesc> = { ollama: "ollama", gateway: "gateway" };
/** Os modelos listados ao vivo (do Ollama ou as rotas do gateway), por fornecedor. */
let listed: { provider: string; ids: string[] } | null = null;
/** «/»: a linha escolhida; a «/» que a pessoa fechou com Esc (não volta a abrir enquanto lá estiver); e a que o botão
 *  escreveu por ela (sai com o menu). */
let slashSel = 0;
let slashDismissed = false;
let slashByButton = false;
/** C4: a perguntar ao agente o que oferece. */
let asking = false;
/** Quantos agentes trabalham agora (o mapa de agentes conta-os: `setAgentCount`). */
let agentCount = 0;
let recog: SpeechLike | null = null;
let attSeq = 0;

const el = <T extends HTMLElement = HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const input = (): HTMLTextAreaElement | null => el<HTMLTextAreaElement>("ag-input");

/* ───── markup ───── */

/** A estrutura do compositor (substitui o conteúdo de `#ag-compose`). Mantém os ids que o
 *  resto da app usa: `#ag-input`, `.comp-bar` (com o `#pill-agent`) e `#pill-ctx`. */
function skeleton(): string {
  return `<div class="composer cc" id="cc">
  <div class="cc-pop" id="cc-pop" hidden></div>
  <div class="cc-atts" id="cc-atts" hidden><button class="cc-att cc-ctx" id="pill-ctx" hidden title="${t("ctxTitle")}" data-action="cc-ctx"></button><span class="cc-attl" id="cc-attl"></span></div>
  <div class="cc-in">
    <span class="cc-tag" id="cc-tag" hidden></span>
    <textarea id="ag-input" rows="1" placeholder="${t("ask")}"></textarea>
    <button class="cc-ib cc-mic" id="cc-mic" title="${t("dictate")}" data-action="cc-mic">${icon("mic")}</button>
  </div>
  <div class="cc-bar">
    <button class="cc-ib" id="cc-plus" title="${t("plusTitle")}" data-action="cc-open" data-on="plus">${icon("plus")}</button>
    <button class="cc-ib" id="cc-slash" title="${t("slashTitle")}" data-action="cc-open" data-on="slash">${icon("slash")}</button>
    <span class="comp-bar cc-chips"><button class="pill" id="pill-agent" title="${t("personaTitle")}" data-action="cc-persona"></button></span>
    <button class="cc-chip" id="cc-agents" title="${esc(tm("chipTitle"))}" data-action="agmap-open"></button>
    <span class="cc-q" id="cc-queue" hidden></span>
    <span class="cc-sp"></span>
    <button class="cc-chip cc-model" id="cc-model" title="${t("modelTitle")}" data-action="cc-open" data-on="model"></button>
    <button class="cc-mode" id="cc-mode" title="${t("modeTitle")}" data-action="cc-open" data-on="mode"></button>
    <button class="cc-send" id="cc-send" title="${t("send")}" data-action="cc-send">${icon("up")}</button>
  </div>
  <input type="file" id="cc-file" multiple hidden data-action="cc-file">
</div>`;
}

function currentMode(): ComposerMode {
  if (planNext) return "plan";
  const m = host?.mode() ?? "assist";
  return m === "manual" || m === "auto" ? m : "assist";
}

/** Redesenha a barra (chips de modelo/modo/agentes/fila, botão enviar/parar, placeholder). */
export function refreshComposer(): void {
  if (!host) return;
  const running = host.running();
  const prov = host.provider();
  const model = el("cc-model");
  if (model) {
    const acc = account();
    const own = currentName(modelOption(acc?.offer ?? null));
    const dim = (s: string): string => (s ? ` <span class="cc-dim">${esc(s)}</span>` : "");
    // C4: o agente da conta e o modelo dele; enquanto não se sabe qual é, «· a tua conta»
    const html = !acc
      ? `${esc(modelLabel(prov, effectiveModel(host.model())))}${dim(supportsEffort(prov) ? t(`effort_${host.effort()}`) : "")}`
      : own
        ? `<span class="cc-who">${esc(acc.label ?? "")} · </span>${esc(own)}${dim(currentName(effortOption(acc.offer ?? null)))}`
        : esc(acc.chip ?? "");
    model.innerHTML = `<span class="cc-mn">${html}</span>`;
    model.title = acc ? `${t("modelTitle")} — ${acc.chip ?? ""}` : t("modelTitle");
  }
  drawTag();
  const mode = el("cc-mode");
  if (mode) {
    const m = currentMode();
    mode.innerHTML = `${icon(MODE_ICON[m])}<span>${t(`mode_${m}`)}</span>`;
    mode.classList.toggle("on", open === "mode");
  }
  const micBtn = el("cc-mic");
  if (micBtn) {
    micBtn.classList.toggle("rec", mic === "rec");
    micBtn.classList.toggle("busy", mic === "busy");
    micBtn.innerHTML = icon(mic === "busy" ? "spin" : "mic");
    const lang = langLabel(DICTATION_LANGS.find((l) => l.id === host?.dictationLang()));
    micBtn.title = mic === "rec" ? t("stopMic") : mic === "busy" ? t("transcribing") : t("dictateIn", { lang });
  }
  const ag = el("cc-agents");
  if (ag) {
    const live = agentCount;
    ag.innerHTML = `${icon("agents")}<span class="cc-dot${live ? " live" : ""}"></span><span class="cc-agn">${live || ""}</span><span class="cc-agl">${t(live === 1 ? "agentOne" : "agentMany", { n: live })}</span>`;
  }
  const q = el("cc-queue");
  if (q) {
    q.hidden = !queue.length;
    q.textContent = queue.length ? t("queued", { n: queue.length }) : "";
  }
  const send = el("cc-send");
  if (send) {
    send.innerHTML = icon(running ? "stop" : "up");
    send.classList.toggle("stop", running);
    send.title = t(running ? "stop" : "send");
  }
  const i = input();
  const joins = !!host.interject && host.takesMessages?.() !== false;
  if (i)
    i.placeholder =
      mic === "rec"
        ? t("listening")
        : mic === "busy"
          ? t("transcribing")
          : running
            ? joins
              ? t("interject")
              : t("queueNext")
            : planNext
              ? t("planWhat")
              : t("ask");
  if (i && tag && mic === "idle") i.placeholder = tagHint(tag);
  if (i) i.title = running && joins ? t("interjectTitle") : "";
  for (const k of ["plus", "slash", "model"]) el("cc-" + k)?.classList.toggle("on", open === k);
}

/** O agente da conta que responde na conversa (`null`: o modelo com chave). */
const account = (): NonNullable<ReturnType<NonNullable<ComposerHost["account"]>>> | null => {
  const a = host?.account?.() ?? null;
  return a?.current ? a : null;
};
const agentCommands = (): AgentCommand[] => account()?.offer?.commands ?? [];

/** O que se escreve a seguir a um comando: nas palavras do agente quando ele o diz. */
const tagHint = (c: CommandTag): string => (c.agent && agentCommands().find((x) => "/" + x.name === c.cmd)?.hint) || t("tagArgs");

function drawTag(): void {
  const box = el("cc-tag");
  if (!box) return;
  box.hidden = !tag;
  box.innerHTML = tag
    ? `<b>${esc(tag.cmd)}</b><button class="cc-x" title="${t("remove")}" aria-label="${esc(`${t("remove")} ${tag.cmd}`)}" data-action="cc-untag">${icon("close")}</button>`
    : "";
}
function setTag(next: CommandTag | null): void {
  tag = next;
  refreshComposer();
}

function renderAttachments(): void {
  const box = el("cc-atts");
  const list = el("cc-attl");
  if (!box || !list) return;
  box.hidden = !attachments.length && !!el("pill-ctx")?.hidden;
  list.innerHTML = attachments
    .map(
      (a) =>
        `<span class="cc-att" title="${esc(a.path ?? a.name)}">${icon(a.kind === "mention" ? "at" : a.kind === "image" ? "image" : "file")}<b>${esc(a.name)}</b>${
          a.size !== undefined ? `<small>${formatSize(a.size)}</small>` : ""
        }<button class="cc-x" title="${t("remove")}" data-action="cc-unattach" data-on="${esc(a.id)}">${icon("close")}</button></span>`,
    )
    .join("");
}

/** O ficheiro activo do editor mudou (o `ctxPill` da conversa): o chip de contexto da
 *  linha dos anexos aparece só com um ficheiro aberto. */
export function composerContext(file: string | null): void {
  const chip = el("pill-ctx");
  if (!chip) return;
  chip.hidden = !file;
  renderAttachments();
}

/* ───── popovers ───── */

function popItem(action: string, on: string, title: string, desc = "", opts: { check?: boolean; ic?: string; hint?: string; sel?: boolean; off?: boolean } = {}): string {
  return `<button class="cc-it${opts.sel ? " sel" : ""}${opts.off ? " off" : ""}" data-action="${action}" data-on="${esc(on)}">${opts.ic ? icon(opts.ic, "cc-it-ic") : ""}<span class="cc-it-t"><span>${esc(title)}</span>${
    desc ? `<small>${esc(desc)}</small>` : ""
  }</span>${opts.hint ? `<kbd>${esc(opts.hint)}</kbd>` : ""}${opts.check ? icon("check", "cc-ok") : ""}</button>`;
}

/** C4: uma opção do agente da conta: um botão por valor, com o nome que o agente lhe dá. */
function optionRow(o: OfferOption): string {
  const values = o.values
    .map((v) => `<button class="cc-sg${v.value === o.current ? " on" : ""}" aria-pressed="${v.value === o.current}" title="${esc(v.description ?? v.name)}" data-action="cc-opt" data-on="${esc(`${o.id}|${v.value}`)}">${esc(v.name)}</button>`)
    .join("");
  return `<div class="cc-row cc-orow"><span>${o.category === "thought_level" ? t("effort") : esc(o.name)}</span><span class="cc-segs">${values}</span></div>`;
}

/** O esforço de quem responde na conversa: o que o agente da conta anuncia (nada se não o anuncia) ou o do modelo. */
function effortRow(): string {
  if (!host) return "";
  const acc = account();
  if (acc) {
    const o = effortOption(acc.offer ?? null);
    return o ? optionRow(o) : "";
  }
  const cur = host.effort();
  const dots = EFFORTS.map(
    (e, i) => `<button class="cc-ed${EFFORTS.indexOf(cur) >= i ? " on" : ""}${e === cur ? " cur" : ""}" title="${t(`effort_${e}`)}" data-action="cc-effort" data-on="${e}"></button>`,
  ).join("");
  const ok = supportsEffort(host.provider());
  return `<div class="cc-row${ok ? "" : " off"}"><span>${t("effort")} <span class="cc-dim">${ok ? `(${t(`effort_${cur}`)})` : t("claudeOnly")}</span></span><span class="cc-eff">${dots}</span></div>`;
}

function catalogOf(p: ProviderChoice): Array<{ id: string; label: string; desc: ModelDesc; recommended?: boolean }> {
  const cat =
    LISTED[p.key] && listed?.provider === p.key && listed.ids.length
      ? listed.ids.map((id) => ({ id, label: id, desc: LISTED[p.key] }))
      : (MODEL_CATALOG[p.key] ?? []);
  const m = effectiveModel(p.model);
  return cat.some((x) => x.id === m) || !m ? cat : [{ id: m, label: modelLabel(p.key, m), desc: "settings" }, ...cat];
}

/** Só os modelos do provedor activo, com descrição; trocar de provedor e as definições
 *  são entradas à parte. */
function accountOptions(): string {
  const acc = account();
  if (!acc) return "";
  const o = acc.offer ?? null;
  const model = modelOption(o);
  const rows = model?.values.map((v) => popItem("cc-opt", `${model.id}|${v.value}`, v.name, v.description ?? "", { check: v.value === model.current, sel: v.value === model.current })) ?? [];
  const rest = o?.options.filter((x) => x !== model).map(optionRow).join("") ?? "";
  const label = acc.label ?? "";
  const body = rows.length || rest
    ? `${rows.length ? `<div class="cc-list">${rows.join("")}</div>` : ""}${rest}<div class="cc-foot">${esc(t("nextTurn", { label }))}</div>`
    : o // já respondeu e não oferece nada: não há o que escolher
      ? `<div class="cc-empty">${esc(t("noOptions", { label }))}</div>`
      : popItem("cc-ask", "", t(asking ? "askingOptions" : "askOptions", { label }), t("askOptionsD"), { ic: asking ? "spin" : "agents", off: asking });
  return `<div class="cc-gh cc-title">${esc(t("modelsOf", { name: label }))}</div>${body}<div class="cc-sep"></div>`;
}

function modelCards(): string {
  if (!host) return "";
  const prov = host.provider();
  const acc = host.account?.() ?? null;
  const onAccount = !!acc?.current;
  const cur = onAccount ? "" : effectiveModel(host.model());
  const me = host.providers().find((p) => p.key === prov);
  const rows = me
    ? catalogOf(me).map((m) =>
        popItem("cc-model", `${prov}|${m.id}`, m.label, m.recommended ? t("recommended", { desc: t(`model_${m.desc}`) }) : t(`model_${m.desc}`), { check: m.id === cur, sel: m.id === cur }),
      )
    : [];
  // ADR-0010 A2: the agents of the person's account, only when the host offers them (never in the browser)
  const accounts = acc?.items.length
    ? `<div class="cc-gh cc-title" title="${esc(acc.hint)}">${esc(acc.title)}</div><div class="cc-list">${acc.items
        .map((a) => popItem("cc-account", a.id, a.label, a.desc, { check: a.id === acc.current, sel: a.id === acc.current }))
        .join("")}</div>`
    : "";
  const effort = !onAccount && supportsEffort(prov) ? `${effortRow()}<div class="cc-foot">${t("effortNewChats")}${prov === "ollama" ? ` ${esc(te("ollamaEffort"))}` : ""}</div>` : "";
  const title = me ? t("modelsOf", { name: me.name }) : t("pickModel");
  const empty = !rows.length ? `<div class="cc-empty">${prov === "ollama" ? t("noOllama", { cmd: "<code>ollama pull qwen3.5:9b</code>" }) : prov === "gateway" ? t("noRoutes") : t("noModels")}</div>` : "";
  const keyed = `<div class="cc-gh cc-title">${esc(title)}</div><div class="cc-list">${rows.join("")}${empty}</div>${effort}`;
  const sep = '<div class="cc-sep"></div>';
  // C4: com um agente da conta escolhido, o modelo e o esforço DELE vêm primeiro
  const parts = onAccount ? `${accountOptions()}${accounts}${sep}${keyed}` : accounts ? `${keyed}${sep}${accounts}` : keyed;
  return `<div class="cc-menu">${parts}${sep}${popItem(
    "cc-do",
    "providers",
    t("otherProviders"),
    "",
    { ic: "chevr" },
  )}${popItem("cc-do", "settings", t("modelSettings"), "", { ic: "gear" })}</div>`;
}

/** H7: the long-context switch, only with Claude and a model that reads 1M tokens. */
function longContextItem(h: ComposerHost): string {
  if (!h.longContext || h.provider() !== "claude" || !millionContext(h.model())) return "";
  return popItem("cc-long", "", t("longCtx"), t("longCtxD"), {
    ic: "context",
    check: h.longContext(),
  });
}

/** The light sub-agents switch, only with a provider that has a lighter model (`git_ai::light_model`). */
function lightSubagentsItem(h: ComposerHost): string {
  if (!h.lightSubagents || !["claude", "gemini"].includes(h.provider())) return "";
  return popItem("cc-light", "", t("light"), t("lightD"), {
    ic: "context",
    check: h.lightSubagents(),
  });
}

function popMarkup(): string {
  if (!host) return "";
  switch (open) {
    case "plus":
      return `<div class="cc-menu cc-small">${popItem("cc-do", "attach", t("upload"), t("uploadD"), { ic: "upload" })}${popItem(
        "cc-do",
        "mention",
        t("mention"),
        t("mentionD"),
        { ic: "at" },
      )}${host.mentions ? popItem("cc-open", "at", tat("more"), tat("moreDesc"), { ic: "at" }) : ""}${popItem("cc-ctx", "", t("ctxInclude"), t("ctxIncludeD"), { ic: "file", check: host.ctxOn() })}${
        host.webSearch && host.provider() === "claude"
          ? popItem("cc-web", "", t("web"), t("webD"), { ic: "globe", check: host.webSearch() })
          : ""
      }${longContextItem(host)}${lightSubagentsItem(host)}</div>`;
    case "slash": {
      const list = slashRows();
      slashSel = Math.min(slashSel, Math.max(0, list.length - 1));
      let g = "";
      const rows = list
        .map((r, i) => {
          const head = r.group !== g ? `<div class="cc-gh">${esc((g = r.group))}</div>` : "";
          return head + popItem(r.action, r.on, r.title, r.desc, { hint: r.right, sel: i === slashSel });
        })
        .join("");
      return `<div class="cc-menu"><div class="cc-list">${rows}</div></div>`;
    }
    case "at": {
      const rows = atRows();
      atSel = Math.min(atSel, Math.max(0, rows.length - 1));
      return `<div class="cc-menu"><div class="cc-gh cc-title">${esc(tat("title"))}</div><div class="cc-list">${rows
        .map((r, i) => popItem("cc-at", r.on, r.title, r.desc, { ic: r.on.startsWith("f:") ? "file" : "at", sel: i === atSel }))
        .join("")}</div></div>`;
    }
    case "model":
      return modelCards();
    case "mode": {
      const cur = currentMode();
      return `<div class="cc-menu cc-modes"><div class="cc-gh cc-title">${t("modes")}<span class="cc-keys"><kbd>⇧</kbd>+<kbd>tab</kbd> ${t("modesSwitch")}</span></div>${MODES.map((m) =>
        popItem("cc-mode", m, t(`mode_${m}`), t(`modeD_${m}`), { ic: MODE_ICON[m], check: m === cur, sel: m === cur }),
      ).join("")}${account() || supportsEffort(host.provider()) ? effortRow() : ""}</div>`;
    }
    default:
      return "";
  }
}

function renderPop(): void {
  const pop = el("cc-pop");
  if (!pop) return;
  pop.hidden = !open;
  pop.dataset.kind = open;
  pop.innerHTML = popMarkup();
  refreshComposer();
  // a linha escolhida com as setas fica à vista (o menu volta a desenhar-se do início)
  if (open === "slash" || open === "at") pop.querySelector(".cc-it.sel")?.scrollIntoView?.({ block: "nearest" });
}

function toggle(kind: typeof open): void {
  const was = open;
  if (was === "slash") dropSlash(!slashByButton);
  open = was === kind ? "" : kind;
  if (open === "slash") {
    openSlash();
    return;
  }
  if (open === "at") {
    atSel = 0;
    input()?.focus();
  }
  renderPop();
  // Ollama: a lista são os modelos instalados no servidor local; gateway: as rotas que a chave pode usar
  const prov = host?.provider() ?? "";
  if (open === "model" && host && LISTED[prov]) {
    void host
      .localModels(prov)
      .then((list) => {
        listed = { provider: prov, ids: list };
        if (open === "model") renderPop();
      })
      .catch(() => undefined);
  }
}

function close(): void {
  if (!open) return;
  if (open === "slash") dropSlash(!slashByButton);
  open = "";
  renderPop();
}

/* ───── «/»: a lista segue o que se escreve na caixa, que fica sempre com o foco ───── */

interface SlashRow {
  action: string;
  on: string;
  group: string;
  title: string;
  desc: string;
  right?: string;
  /** o nome do comando, para escolher a linha que melhor responde ao que se escreveu */
  name: string | null;
}

/** A «/…» que está a ser escrita. Com um comando já escolhido, o que se escreve são os argumentos dele. */
function typedSlash(): string | null {
  const i = input();
  return i && (!tag || slashByButton) ? slashQuery(i.value, i.selectionStart ?? i.value.length) : null;
}

/** As linhas do menu: as acções e os comandos do dxtutor, depois os do agente da conta (com o nome dele por cima). */
function slashRows(): SlashRow[] {
  const h = host;
  if (!h) return [];
  const q = typedSlash() ?? "";
  const acc = account();
  const effort = acc ? currentName(effortOption(acc.offer ?? null)) : supportsEffort(h.provider()) ? t(`effort_${h.effort()}`) : "";
  const right = (a: SlashAction): string | undefined =>
    a.id === "model"
      ? currentName(modelOption(acc?.offer ?? null)) || (acc ? acc.label : modelLabel(h.provider(), h.model()))
      : a.id === "effort"
        ? effort
        : a.id === "dictlang"
          ? langLabel(DICTATION_LANGS.find((l) => l.id === h.dictationLang()))
          : a.hint;
  const own = filterActions(slashActions(currentLocale()), q, slashText)
    .filter((a) => a.id !== "effort" || effort) // quem responde não tem esforço: não há o que escolher
    .map((a) => ({ action: "cc-do", on: a.id, group: slashText(a).group, title: slashText(a).label, desc: "", right: right(a), name: commandOf(a)?.slice(1) ?? null }));
  const theirs = filterCommands(agentCommands(), q).map((c) => ({
    action: "cc-agcmd", on: c.name, group: t("agentCommands", { label: acc?.label ?? "" }), title: "/" + c.name, desc: c.description, name: c.name,
  }));
  return [...own, ...theirs];
}

/** Desenha o menu para o que está escrito; sem nenhuma linha fecha-se (`/usr/bin` é texto como outro qualquer). */
function followSlash(): void {
  const q = typedSlash();
  const rows = q === null ? [] : slashRows();
  if (!rows.length) {
    if (open === "slash") {
      open = "";
      slashByButton = false;
      renderPop();
    }
    return;
  }
  slashSel = bestRow(rows.map((r) => r.name), q ?? "");
  open = "slash";
  renderPop();
}

/** O botão «/»: o mesmo menu, com a «/» escrita por ela antes do que já lá está. */
function openSlash(): void {
  const i = input();
  if (!i) return;
  slashDismissed = false;
  slashByButton = slashQuery(i.value, i.value.length) === null;
  if (slashByButton) i.value = "/" + i.value;
  const caret = slashByButton ? 1 : i.value.length;
  i.focus();
  i.setSelectionRange(caret, caret);
  followSlash();
}

/** O menu fecha: a «/…» que a pessoa escreveu fica (`keep`) e não o volta a abrir; a do botão, ou a de um comando já
 *  escolhido, sai da caixa. */
function dropSlash(keep: boolean): void {
  const i = input();
  const q = typedSlash();
  slashByButton = false;
  slashDismissed = keep;
  if (!i || q === null || keep) return;
  i.value = i.value.slice(q.length + 1);
  i.setSelectionRange(0, 0);
  autosize();
}

function pickSlash(r: SlashRow): void {
  dropSlash(false);
  open = "";
  renderPop();
  if (r.action === "cc-do") doAction(r.on);
  else pickCommand({ cmd: "/" + r.on, agent: true });
}

/** O comando fica na caixa como etiqueta; o que lá estava, e o que se escrever, são os argumentos. */
function pickCommand(next: CommandTag): void {
  setTag(next);
  const i = input();
  i?.focus();
  i?.setSelectionRange(i.value.length, i.value.length);
}

/** Escreveu-se (ou colou-se) um comando conhecido e um espaço: passa a etiqueta. */
function typedCommand(): boolean {
  const i = input();
  if (!i || tag || !/^\/\S+\s/.test(i.value)) return false;
  const c = splitCommand(i.value, agentCommands());
  if (!c) return false;
  const caret = Math.max(0, (i.selectionStart ?? i.value.length) - c.tag.cmd.length - 1);
  i.value = c.rest;
  i.setSelectionRange(caret, caret);
  if (open === "slash") {
    open = "";
    slashByButton = false;
    renderPop();
  }
  setTag(c.tag);
  autosize();
  return true;
}

/* ───── envio, fila e anexos ───── */

function autosize(): void {
  const i = input();
  if (!i) return;
  i.style.height = "auto";
  i.style.height = Math.min(i.scrollHeight, 220) + "px";
}

/** Enter: envia, ou põe na fila se o agente estiver a trabalhar. */
export function submit(): void {
  const i = input();
  if (!host || !i) return;
  close(); // a «/» que o botão escreveu não vai no pedido
  const cmd = tag;
  const text = cmd ? withArgs(cmd, i.value) : i.value.trim();
  if (!text) return;
  let q = buildPrompt(text, attachments);
  const images = imagesOf(attachments);
  // H5c: images wait for a turn of their own (the queue keeps text); a /command takes none
  if (images.length && host.running()) {
    host.toast(ti("imagesWait"));
    return;
  }
  if (images.length && q.startsWith("/")) host.toast(ti("imagesNotWithCommand"));
  if (planNext && !q.startsWith("/")) q = `${commandName("plan", currentLocale())} ${q}`;
  i.value = "";
  tag = null;
  slashDismissed = false;
  autosize();
  if (!q.startsWith("/")) {
    attachments = [];
    renderAttachments();
  }
  planNext = false;
  if (host.running()) {
    // H7: plain text enters the turn in progress; a /command (or no agent to take it) waits in the queue
    const h = host;
    if (h.interject && !q.startsWith("/")) {
      void h.interject(q).then((ok) => {
        if (!ok) {
          queue.push(q);
          refreshComposer();
        }
      });
      return;
    }
    queue.push(cmd?.agent ? { agent: q } : q);
    refreshComposer();
    return;
  }
  if (cmd?.agent) sendQueued({ agent: q });
  else if (images.length && !q.startsWith("/")) host.send(q, images);
  else host.send(q);
  refreshComposer();
}

/** O comando de um agente vai-lhe directo; o resto passa pelos comandos do dxtutor. */
function sendQueued(q: Queued): void {
  if (typeof q === "string") host?.send(q);
  else if (host?.sendToAgent) host.sendToAgent(q.agent);
  else host?.send(q.agent);
}

/** Fim de uma execução: actualiza a barra e envia a próxima mensagem da fila. Ligado ao
 *  evento `agent:run` do bus (U3c); exportado também para os testes. */
export function composerRunChanged(running: boolean): void {
  refreshComposer();
  if (!running && host && queue.length) {
    const next = queue.shift()!;
    setTimeout(() => {
      if (host && !host.running()) sendQueued(next);
      refreshComposer();
    }, 0);
  }
}
bus.on("agent:run", ({ active }) => composerRunChanged(active));

/** `codev.ask` lands here: the context becomes removable chips, the question goes into the
 *  box, and with `send` it is sent as if the human pressed Enter. */
export function composerAsk(
  text: string,
  context: Array<{ kind: string; label: string; text?: string; path?: string }>,
  send: boolean,
  images: Array<{ name: string; data: string; size: number }> = [],
): void {
  for (const im of images) addImageData(im.name, im.data, im.size);
  for (const c of context) {
    if (c.kind === "file" && c.path && !c.text) {
      addMention(c.path);
      continue;
    }
    if (attachments.some((a) => a.kind === "snippet" && a.name === c.label && a.content === (c.text ?? ""))) continue;
    attachments.push({ id: "a" + ++attSeq, kind: "snippet", name: c.label, content: c.text ?? "", path: c.path, context: c.kind });
  }
  renderAttachments();
  const i = input();
  if (!i) return;
  if (text) {
    const c = splitCommand(text, agentCommands());
    i.value = c ? c.rest : text;
    setTag(c ? c.tag : null);
  }
  autosize();
  i.focus();
  if (send && i.value.trim()) submit();
}

/* ───── «@» (ADR-0018 G1) ───── */

/** O «@…» à esquerda do cursor (nada sem as menções ligadas). */
const atQuery = (): { at: number; q: string } | null => {
  const i = input();
  return host?.mentions && i ? mentionQuery(i.value, i.selectionStart ?? i.value.length) : null;
};

function atRows(): Array<{ on: string; title: string; desc: string }> {
  const q = atQuery()?.q ?? "";
  const kinds = filterKinds(q, (k) => tat(k)).map((k) => ({ on: k as string, title: tat(k), desc: tat(`${k}Desc`) }));
  const files = filterFiles(host?.projectFiles() ?? [], q).map((p) => ({ on: `f:${p}`, title: p.slice(p.lastIndexOf("/") + 1), desc: p }));
  return [...kinds, ...files];
}

/** Escolher no menu «@»: o que se escreveu sai da caixa; um ficheiro entra logo, um tipo abre a lista dele. */
function pickAt(on: string): void {
  const h = host;
  const i = input();
  if (!h || !i) return;
  const q = atQuery();
  if (q) {
    i.value = i.value.slice(0, q.at) + i.value.slice(i.selectionStart ?? i.value.length);
    i.setSelectionRange(q.at, q.at);
    autosize();
  }
  close();
  if (on.startsWith("f:")) {
    addMention(on.slice(2));
    i.focus();
  } else if (on === "file") doAction("mention");
  else if ((MENTION_KINDS as readonly string[]).includes(on)) void listMentions(on as Exclude<MentionKind, "file">);
}

async function listMentions(kind: Exclude<MentionKind, "file">): Promise<void> {
  const h = host;
  if (!h?.mentions) return;
  const seq = ++atSeq;
  const slow = setTimeout(() => h.toast(tat("loading")), 400);
  try {
    const items = await h.mentions.list(kind);
    if (seq !== atSeq) return;
    if (!items.length) return h.toast(tat(kind !== "symbol" && !h.mentions.desktop() ? "desktop" : `none_${kind}`));
    const detail = (d: string): string => (kind !== "terminal" ? d : d === "selection" ? tat("selection") : tat("tail", { n: TERMINAL_LINES }));
    h.palette(
      tat(`pick_${kind}`),
      items.map((m) => ({ l: m.label, d: detail(m.detail), run: () => void attachMention(m) })),
    );
  } catch (e) {
    if (seq === atSeq) h.toast(tat("failed", { error: errText(e) }));
  } finally {
    clearTimeout(slow);
  }
}

async function attachMention(m: MentionItem): Promise<void> {
  try {
    const s = await m.load();
    if (!s) return host?.toast(tat("gone"));
    if (!attachments.some((a) => a.kind === "snippet" && a.context === s.kind && a.name === s.name && a.content === s.text))
      attachments.push({ id: "a" + ++attSeq, kind: "snippet", name: s.name, content: s.text, context: s.kind, size: s.text.length, ...(s.path ? { path: s.path } : {}) });
    renderAttachments();
    input()?.focus();
  } catch (e) {
    host?.toast(tat("failed", { error: errText(e) }));
  }
}

function addMention(rel: string, dir = false): void {
  const m = mentionOf(rel, dir);
  if (!m.path || attachments.some((a) => a.path === m.path)) return;
  attachments.push({ id: "a" + ++attSeq, kind: "mention", name: m.name, path: m.path });
  renderAttachments();
}

/* ───── fase 8: largar no compositor ─────
   Um ficheiro ou uma pasta arrastados do explorador viram um chip de menção (o agente lê-os); ficheiros do
   sistema largados de fora entram como se anexados (texto ou imagem). Os listeners ficam na `#ag-compose`, que
   sobrevive às remontagens; cada avaliação troca os da anterior. */
const DROP_KEY = "__dxComposerDrop__";
const carriesPath = (dt: DataTransfer | null): boolean => !!dt && Array.from(dt.types ?? []).includes(PATH_DRAG);
const carriesFiles = (dt: DataTransfer | null): boolean => !!dt && Array.from(dt.types ?? []).includes("Files");

function bindDrop(root: HTMLElement): void {
  const r = root as HTMLElement & { [DROP_KEY]?: Record<string, EventListener> };
  const prev = r[DROP_KEY];
  if (prev) for (const [k, f] of Object.entries(prev)) root.removeEventListener(k, f);
  const over: EventListener = (ev) => {
    const e = ev as DragEvent;
    if (!carriesPath(e.dataTransfer) && !carriesFiles(e.dataTransfer)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    root.classList.add("cc-drop");
  };
  const leave: EventListener = (ev) => {
    const to = (ev as DragEvent).relatedTarget as Node | null;
    if (!to || !root.contains(to)) root.classList.remove("cc-drop");
  };
  const drop: EventListener = (ev) => {
    const e = ev as DragEvent;
    root.classList.remove("cc-drop");
    const dt = e.dataTransfer;
    if (!dt) return;
    const p = carriesPath(dt) ? parsePathDrag(dt.getData(PATH_DRAG)) : null;
    if (p) {
      e.preventDefault();
      const rel = host?.shortPath ? host.shortPath(p.key) : p.key;
      addMention(rel, p.dir);
      input()?.focus();
      return;
    }
    if (dt.files && dt.files.length) {
      e.preventDefault();
      readFiles(dt.files);
    }
  };
  const handlers: Record<string, EventListener> = { dragover: over, dragenter: over, dragleave: leave, drop };
  for (const [k, f] of Object.entries(handlers)) root.addEventListener(k, f);
  r[DROP_KEY] = handlers;
}

/** H5c: an image file becomes an image attachment (PNG/JPEG/GIF/WebP, ≤ 3.75 MB, ≤ 8 per message). */
function addImage(f: File): void {
  if (!host) return;
  const h = host;
  if (!isImageFile(f.type)) {
    h.toast(ti("imageKind", { name: f.name }));
    return;
  }
  if (f.size > MAX_IMAGE_BYTES) {
    h.toast(ti("imageTooBig", { name: f.name, size: formatSize(f.size) }));
    return;
  }
  if (attachments.filter((a) => a.kind === "image").length >= MAX_IMAGES) {
    h.toast(ti("imageLimit"));
    return;
  }
  const r = new FileReader();
  r.onload = () => {
    const data = base64OfDataUrl(String(r.result ?? ""));
    if (!data) return h.toast(ti("imageKind", { name: f.name }));
    attachments.push({ id: "a" + ++attSeq, kind: "image", name: f.name || "image.png", data, size: f.size });
    renderAttachments();
  };
  r.readAsDataURL(f);
}

/** H5c: an image another feature hands over (`codev.ask` with `images`: the preview's capture), with the same checks
 *  as a pasted one — the kind read from the bytes, the size and how many. */
function addImageData(name: string, data: string, size: number): void {
  if (!host) return;
  const h = host;
  if (!imageKindOf(data)) {
    h.toast(ti("imageKind", { name }));
    return;
  }
  if (size > MAX_IMAGE_BYTES) {
    h.toast(ti("imageTooBig", { name, size: formatSize(size) }));
    return;
  }
  if (attachments.filter((a) => a.kind === "image").length >= MAX_IMAGES) {
    h.toast(ti("imageLimit"));
    return;
  }
  attachments.push({ id: "a" + ++attSeq, kind: "image", name, data, size });
}

/** H5c: an image pasted into the box (a screenshot in the clipboard) is attached; text pastes as before. */
function onPaste(ev: ClipboardEvent): void {
  const files = Array.from(ev.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
  if (files.length) {
    ev.preventDefault();
    files.forEach(addImage);
    return;
  }
  setTimeout(autosize, 0);
}

function readFiles(list: FileList | null): void {
  if (!list || !host) return;
  for (const f of Array.from(list)) {
    if (f.type.startsWith("image/")) {
      addImage(f);
      continue;
    }
    if (!isTextFile(f.name, f.type)) {
      host.toast(tc("textOnly", { name: f.name }));
      continue;
    }
    const r = new FileReader();
    r.onload = () => {
      attachments.push({ id: "a" + ++attSeq, kind: "file", name: f.name, content: String(r.result ?? ""), size: f.size });
      renderAttachments();
    };
    r.readAsText(f);
  }
}

/* ───── microfone ───── */

/** Põe o texto ditado no cursor (com espaço a separar do que já lá estava). */
function insertText(text: string): void {
  const i = input();
  if (!i || !text) return;
  const at = i.selectionStart ?? i.value.length;
  const before = i.value.slice(0, at);
  const after = i.value.slice(i.selectionEnd ?? at);
  const sep = before && !/\s$/.test(before) ? " " : "";
  i.value = before + sep + text + after;
  const pos = (before + sep + text).length;
  i.setSelectionRange(pos, pos);
  autosize();
}

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** O que correu mal no ditado, numa nota que fica na caixa até a pessoa a fechar ou voltar a ditar (o aviso do canto
 *  dura 1,6 s: ninguém lia o que faltava instalar). `steps`: os comandos, cada um com o seu «Copiar». */
function micNote(text: string, steps: Array<{ what: string; cmd: string }> = []): void {
  clearMicNote();
  const box = el("cc");
  const before = el("cc-atts");
  if (!box || !before) return;
  const n = document.createElement("div");
  n.className = "cc-note";
  n.id = "cc-note";
  n.setAttribute("role", "status");
  n.innerHTML = `<button class="cc-x" title="${dictationText("close")}" data-action="cc-note-close">${icon("close")}</button><p>${esc(text)}</p>${steps
    .map((s) => `<div class="cc-note-s"><span>${esc(s.what)}</span><code>${esc(s.cmd)}</code><button data-action="cc-note-copy" data-on="${esc(s.cmd)}">${dictationText("copy")}</button></div>`)
    .join("")}`;
  box.insertBefore(n, before);
}

const clearMicNote = (): void => el("cc-note")?.remove();

function micFailed(e: unknown): void {
  const { code, detail } = dictationProblem(errText(e));
  micNote(code === "other" ? detail : dictationText(`err_${code}`) + (detail ? ` (${detail})` : ""));
}

function micSetup(missing: DictationMissing[], os: string): void {
  micNote(dictationText("setup"), missing.map((m) => ({ what: dictationText(`need_${m}`), cmd: installCommand(m, os) })));
}

/** whisper.cpp no backend: 1.º clique grava, 2.º pára e transcreve. */
async function toggleWhisper(d: DictationPort): Promise<void> {
  if (!host || mic === "busy" || micStarting) return;
  const h = host;
  clearMicNote();
  if (mic === "rec") {
    mic = "busy";
    refreshComposer();
    try {
      const text = await d.stop(h.dictationLang());
      if (text) insertText(text);
      else micNote(t("heardNothing"));
    } catch (e) {
      micFailed(e);
    } finally {
      mic = "idle";
      refreshComposer();
      input()?.focus();
    }
    return;
  }
  const run = ++micRun;
  micStarting = true;
  try {
    const st = await d.status().catch(() => null);
    if (run !== micRun) return;
    if (!st) {
      micNote(t("noDictation"));
      return;
    }
    if (!st.ready) {
      micSetup(st.missing, st.os);
      return;
    }
    // uma gravação que ficou de uma página que recarregou
    if (st.recording) await d.cancel();
    await d.start();
    if (run !== micRun) {
      await d.cancel();
      return;
    }
    mic = "rec";
    input()?.focus(); // Esc e Enter valem logo, também depois de um clique no botão
  } catch (e) {
    if (run === micRun) micFailed(e);
  } finally {
    micStarting = false;
    refreshComposer();
  }
}

/** Esc durante o ditado: pára sem transcrever. */
function cancelMic(): void {
  if (mic !== "rec" && !micStarting) return;
  micRun++;
  const d = host?.dictation();
  if (micStarting) return; // quem arranca vê que foi cancelada e pára o gravador
  if (d && d.available()) d.cancel().catch(micFailed);
  else recog?.stop();
  mic = "idle";
  refreshComposer();
}

/** O reconhecimento de voz do motor web (Chromium/Safari), quando não há backend. */
function toggleWebSpeech(): void {
  if (!host) return;
  if (recog) {
    recog.stop();
    return;
  }
  const Ctor = host.speech();
  if (!Ctor) {
    micNote(t("noWebSpeech"));
    return;
  }
  const i = input();
  const base = i ? i.value : "";
  const r = new Ctor();
  r.lang = speechLocale(host.dictationLang());
  r.interimResults = true;
  r.continuous = true;
  r.onresult = (e) => {
    let text = "";
    for (let k = 0; k < e.results.length; k++) text += e.results[k][0].transcript;
    if (i) {
      i.value = (base ? base.trimEnd() + " " : "") + text.trim();
      autosize();
    }
  };
  r.onerror = (e) => {
    if (e.error === "not-allowed") micNote(t("noMic"));
  };
  r.onend = () => {
    recog = null;
    mic = "idle";
    refreshComposer();
  };
  recog = r;
  mic = "rec";
  refreshComposer();
  r.start();
  i?.focus();
}

function toggleMic(): void {
  const d = host?.dictation();
  if (d && d.available()) void toggleWhisper(d);
  else toggleWebSpeech();
}

/* ───── acções (entram na tabela delegada da feature) ───── */

function doAction(id: string): void {
  if (!host) return;
  const h = host;
  close();
  const cmd = slashActions(currentLocale()).find((a) => a.id === id && commandOf(a));
  if (cmd) {
    pickCommand({ cmd: commandOf(cmd)!, agent: false });
    return;
  }
  switch (id) {
    case "attach":
      el<HTMLInputElement>("cc-file")?.click();
      return;
    case "mention": {
      const files = h.projectFiles();
      if (!files.length) {
        h.toast(t("openToMention"));
        return;
      }
      h.palette(t("mentionPh"), files.map((p) => ({ l: p.split("/").pop() || p, d: p, run: () => addMention(p) })));
      return;
    }
    case "clear":
      h.newChat();
      return;
    case "export":
      h.exportConversation();
      return;
    case "pace": {
      const cur = h.writePace?.() ?? "normal";
      h.palette(
        t("act_pace"),
        WRITE_PACES.map((p) => {
          const desc = p.id === "instant" ? t("paceAll") : t("paceCps", { n: p.cps });
          return {
            l: t(`pace_${p.id}`),
            d: p.id === cur ? t("isCurrent", { desc }) : desc,
            run: () => {
              h.setWritePace?.(p.id);
              refreshComposer();
            },
          };
        }),
      );
      break;
    }
    case "dictlang": {
      const cur = h.dictationLang();
      h.palette(
        t("act_dictlang"),
        DICTATION_LANGS.map((l) => ({
          l: langLabel(l),
          d: l.id === cur ? t("current") : l.id === "auto" ? t("langAutoD") : "",
          run: () => {
            h.setDictationLang(l.id);
            refreshComposer();
          },
        })),
      );
      return;
    }
    case "model":
    case "effort":
      toggle("model");
      return;
    case "mode":
      toggle("mode");
      return;
    case "persona":
      h.pickPersona();
      return;
    case "providers":
      h.switchProvider();
      return;
    case "settings":
      h.openModelSettings();
      return;
  }
}

function setComposerMode(m: string): void {
  if (!host) return;
  if (m === "plan") planNext = true;
  else {
    planNext = false;
    if (m !== host.mode()) host.setMode(m);
  }
  close();
  refreshComposer();
}

export function composerActions(): ActionTable {
  return {
    "cc-open": { on: "click", run: (e) => toggle(e.on as typeof open) },
    "cc-send": {
      on: "click",
      run: () => {
        if (host?.running()) host.stop();
        else submit();
      },
    },
    // um clique numa linha do «/» é o mesmo que Enter nela: a «/…» escrita sai da caixa
    "cc-do": { on: "click", run: (e) => (open === "slash" ? clickSlash("cc-do", e.on) : doAction(e.on)) },
    "cc-agcmd": { on: "click", run: (e) => clickSlash("cc-agcmd", e.on) },
    "cc-untag": {
      on: "click",
      run: () => {
        setTag(null);
        input()?.focus();
      },
    },
    "cc-opt": {
      on: "click",
      run: (e) => {
        const at = e.on.indexOf("|");
        const id = e.on.slice(0, at);
        host?.chooseOption?.(id, e.on.slice(at + 1));
        // o modelo fecha o menu, como os outros; o esforço e o resto deixam-no aberto para acertar
        if (modelOption(account()?.offer ?? null)?.id === id) close();
        else renderPop();
      },
    },
    "cc-ask": {
      on: "click",
      run: () => {
        if (asking || !host?.askOptions) return;
        asking = true;
        renderPop();
        void host.askOptions().finally(() => {
          asking = false;
          if (open === "model") renderPop();
          else refreshComposer();
        });
      },
    },
    "cc-at": { on: "click", run: (e) => pickAt(e.on) },
    "cc-ctx": {
      on: "click",
      run: () => {
        host?.toggleCtx();
        if (open === "plus") renderPop();
      },
    },
    "cc-web": {
      on: "click",
      run: () => {
        if (!host?.webSearch || !host.setWebSearch) return;
        const on = !host.webSearch();
        host.setWebSearch(on);
        host.toast(t(on ? "webOn" : "webOff"));
        if (open === "plus") renderPop();
      },
    },
    "cc-long": {
      on: "click",
      run: () => {
        if (!host?.setLongContext || !host.longContext) return;
        host.setLongContext(!host.longContext());
        if (open === "plus") renderPop();
      },
    },
    "cc-light": {
      on: "click",
      run: () => {
        if (!host?.setLightSubagents || !host.lightSubagents) return;
        host.setLightSubagents(!host.lightSubagents());
        if (open === "plus") renderPop();
      },
    },
    "cc-mode": { on: "click", run: (e) => setComposerMode(e.on) },
    "cc-model": {
      on: "click",
      run: (e) => {
        const [p, m] = e.on.split("|");
        const choice = host?.providers().find((x) => x.key === p);
        if (!host || !choice) return;
        if (!choice.on) {
          host.toast(tc("providerOffToast", { name: choice.name }));
          return;
        }
        host.selectModel(p, m);
        if (tag?.agent) tag = null; // o comando era do agente que deixou de responder
        close();
      },
    },
    "cc-account": {
      on: "click",
      run: (e) => {
        host?.selectAccount?.(e.on);
        if (tag?.agent) tag = null;
        close();
      },
    },
    "cc-effort": {
      on: "click",
      run: (e) => {
        host?.setEffort(e.on as Effort);
        renderPop();
      },
    },
    "cc-unattach": {
      on: "click",
      run: (e) => {
        attachments = attachments.filter((a) => a.id !== e.on);
        renderAttachments();
      },
    },
    "cc-file": {
      on: "change",
      run: (e) => {
        readFiles((e.el as HTMLInputElement).files);
        (e.el as HTMLInputElement).value = "";
      },
    },
    "cc-mic": { on: "click", run: () => toggleMic() },
    "cc-note-close": { on: "click", run: () => clearMicNote() },
    "cc-note-copy": {
      on: "click",
      run: (e) => void copyText(e.on ?? "").then((ok) => host?.toast(dictationText(ok ? "copied" : "notCopied"))),
    },
    "cc-persona": { on: "click", run: () => host?.pickPersona() },
  };
}

/* ───── montagem ───── */

function onKey(ev: KeyboardEvent): void {
  const i = input();
  if (!host || !i) return;
  // «/»: as setas escolhem, Enter e Tab aceitam; o Esc (mais abaixo) fecha e deixa o que se escreveu
  if (open === "slash" && !ev.isComposing) {
    const rows = slashRows();
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      slashSel = (slashSel + (ev.key === "ArrowDown" ? 1 : rows.length - 1)) % Math.max(1, rows.length);
      renderPop();
      return;
    }
    if ((ev.key === "Enter" || ev.key === "Tab") && !ev.shiftKey && rows[slashSel]) {
      ev.preventDefault();
      pickSlash(rows[slashSel]);
      return;
    }
  }
  // Backspace no início do texto tira a etiqueta do comando
  if (ev.key === "Backspace" && tag && !ev.isComposing && i.selectionStart === 0 && i.selectionEnd === 0) {
    ev.preventDefault();
    setTag(null);
    return;
  }
  // «@»: o menu fica por cima da caixa, que continua com o foco
  if (open === "at" && !ev.isComposing) {
    const rows = atRows();
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      atSel = (atSel + (ev.key === "ArrowDown" ? 1 : rows.length - 1)) % Math.max(1, rows.length);
      renderPop();
      return;
    }
    if ((ev.key === "Enter" || ev.key === "Tab") && !ev.shiftKey && rows[atSel]) {
      ev.preventDefault();
      pickAt(rows[atSel].on);
      return;
    }
    if (ev.key === "Escape") atDismissed = atQuery()?.at ?? -1;
  }
  if (ev.key === "Tab" && ev.shiftKey) {
    ev.preventDefault();
    setComposerMode(nextMode(currentMode()));
    host.toast(t("modeToast", { mode: t(`mode_${currentMode()}`) }));
    return;
  }
  // a ditar, Enter acaba o ditado (o texto fica na caixa para rever); a transcrever, espera
  if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing && mic !== "idle") {
    ev.preventDefault();
    if (mic === "rec") toggleMic();
    return;
  }
  if (ev.key === "Escape" && (mic === "rec" || micStarting)) {
    ev.preventDefault();
    cancelMic();
    return;
  }
  if (ev.key === "Escape" && open) {
    ev.preventDefault();
    close();
    return;
  }
  // RF-G07: with nothing to close, Esc in the box stops a running turn (like the Stop button)
  if (ev.key === "Escape" && host.running()) {
    ev.preventDefault();
    host.stop();
    return;
  }
  if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
    ev.preventDefault();
    submit();
  }
}

function onInput(): void {
  autosize();
  if (typedCommand()) return;
  // «/» no início da caixa: o menu das acções e dos comandos acompanha o que se escreve
  if (typedSlash() === null) slashDismissed = false;
  if (!slashDismissed) followSlash();
  if (open === "slash") return;
  // «@» no início ou depois de um espaço: o menu das menções acompanha o que se escreve
  const q = atQuery();
  if (!q) atDismissed = -1;
  if (q && q.at !== atDismissed && atRows().length) {
    if (open !== "at") atSel = 0;
    open = "at";
    renderPop();
  } else if (open === "at") close();
}

/** Um clique numa linha do menu «/». */
function clickSlash(action: string, on: string): void {
  const r = slashRows().find((x) => x.action === action && x.on === on);
  if (r) pickSlash(r);
}

const BOUND_KEY = "__codevComposerOutside__";

/** Monta o compositor dentro de `#ag-compose`. Idempotente (o harness reavalia a feature). */
export function mountComposer(h: ComposerHost): void {
  host = h;
  remount();
}

const safe = <T>(f: () => T, dflt: T): T => {
  try {
    return f() ?? dflt;
  } catch {
    return dflt;
  }
};

/** Monta o esqueleto, mantendo o texto escrito, os anexos e o chip do ficheiro activo. */
function remount(): void {
  const h = host;
  const root = el("ag-compose");
  if (!h || !root) return;
  const keep = input()?.value ?? "";
  const ctxShown = !(el("pill-ctx")?.hidden ?? true);
  const ctxText = el("pill-ctx")?.textContent ?? "";
  const ctxOnCls = el("pill-ctx")?.classList.contains("on") ?? false;
  open = "";
  root.innerHTML = skeleton();
  bindDrop(root);
  const chip = el("pill-ctx");
  if (chip) {
    chip.hidden = !ctxShown;
    chip.textContent = ctxText;
    chip.classList.toggle("on", ctxOnCls);
  }
  const i = input()!;
  i.value = keep;
  i.addEventListener("keydown", onKey);
  i.addEventListener("input", onInput);
  i.addEventListener("paste", onPaste);
  // fora do compositor fecha o popover (um só listener no document, trocado a cada montagem)
  const doc = document as Document & { [BOUND_KEY]?: EventListener };
  if (doc[BOUND_KEY]) document.removeEventListener("mousedown", doc[BOUND_KEY]!);
  const outside: EventListener = (ev) => {
    const cc = el("cc");
    if (open && cc && !cc.contains(ev.target as Node)) close();
  };
  doc[BOUND_KEY] = outside;
  document.addEventListener("mousedown", outside);
  renderAttachments();
  refreshComposer();
  safe(() => h.refreshPersona(), undefined);
}

/* ───── o mapa de agentes (ui/agent-map-view.ts) ───── */

/** O chip conta os agentes que trabalham agora; clicá-lo abre o mapa. */
export function setAgentCount(n: number): void {
  if (n === agentCount) return;
  agentCount = n;
  refreshComposer();
}

/** Multi Co-Dev: a fila é da conversa à vista — trocar de sessão leva a fila dela e devolve a da outra. */
export function swapQueue(next: Queued[]): Queued[] {
  const prev = queue;
  queue = next;
  refreshComposer();
  return prev;
}

/** Nova conversa: esquece a fila e o modo Plano pendente (o mapa de agentes esquece a sessão). */
export function resetComposer(): void {
  queue = [];
  planNext = false;
  tag = null;
  slashDismissed = false;
  refreshComposer();
}

/** Só para os testes: o estado interno. */
export const _composerState = () => ({ attachments, queue, planNext, open, agentCount, tag });
