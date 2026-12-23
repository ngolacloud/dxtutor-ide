/* ═════════ dxtutor IDE — feature `ext` (Open VSX): resíduo + raiz de composição ═════════
   O resíduo strangler da feature `ext` (FORA de `features/ext/`, logo não governado
   por A7/A8). Faz três coisas: (1) é a raiz de COMPOSIÇÃO que liga o bridge (infra) ao
   motor (application) — constrói os adaptadores das portas e injecta-os em
   `makeExtEngine`; (2) é DONO do DOM — `renderExtPane`, `renderExtd` (VIEW.extd),
   `extRow` e o re-render `rerExt`; (3) exporta a superfície e regista em `services.ext` o que o
   editor, os diagnósticos, os atalhos, o LSP e o arranque lêem no acto (ADR-0004, U7p7: nada no `window`).

   Fase 3 (ADR-0002): os casos de uso do motor — `extAll/extOn/extCmds/saveExt/
   extInstall/extRemove/extToggle/loadVsix/formatDoc` — saíram daqui para
   `ext/application/ext-engine.ts`, puros e com deps injectadas por porta
   (`ext/application/ports.ts`). Este ficheiro deixou de os conter: só os COMPÕE (com
   os adaptadores do bridge) e os EXPORTA. Do core importam-se só os helpers puros
   (`$`, `hd`, `svg`, `esc`). Tudo o que é do monólito resolve-se em runtime através do
   bridge (app.ts/v5/v6 avaliam DEPOIS desta feature).

   Chaves do padrão (iguais a Debug/BPS):
   (1) o estado instalado `EXS` é deste módulo (até à U7p7 vivia em `window.EXS`, por causa dos
       `onclick` inline que já não existem); o motor muta esse mesmo objecto através da porta
       `InstalledState` (`state.read()`);
   (2) nada de leitura global ANSIOSA no eval: `EXS` nasce com os defaults e hidrata de
       `LS` PREGUIÇOSAMENTE (`hydrateExs`, guard-once dentro da porta `state.read()`) —
       obrigatório porque este módulo avalia antes de `app.ts` publicar `LS`;
   (3) `RP.ext`/`VIEW.extd` são registados por este módulo (ADR-0004, U4g1): os registos
       `RP`/`VIEW` nascem em app/store/registry.ts, antes das features (antes nasciam
       no app.ts e o v6 mantinha os shims);
   (4) quem avalia noutra altura (o editor, os diagnósticos, os atalhos, a ponte do LSP, o arranque)
       chama `services.ext` no acto: `builtinOn(key)`, `format()` (=formatDoc), `cmds()` (=extCmds),
       `highlight`/`snippet`/`toggleComment` (as contribuições da Fase 4). */

import { $, hd, svg, esc } from "../core";
import { RP, VIEW } from "../app/store/registry";
import { type ExtItem, type ExsState } from "./ext/domain/types";
import { sectionsFor } from "./ext/domain/policy";
import { recommendationsFor, fromHit, BUILTINS, builtinOn, migrateExs } from "./ext/domain/recommend";
import { makeExtEngine } from "./ext/application/ext-engine";
import { makeContribEngine } from "./ext/application/contributions-engine";
import { isDesktop } from "../platform/tauri/core";
import { fetchOpenVsx, searchOpenVsx } from "../platform/tauri/extensions";
import { bindActions } from "./ext/ui/actions";
import { languageConflicts, toggleLineComment, type ExtensionContributions } from "./ext/domain/contributions";
import { contributedServerOf, languageById, languageFor, serverOf, useContributed } from "./lsp/domain/registry";
import { bus } from "../app/bus";
import { services } from "../app/services";
import { toggleBlockComment, toggleLinesWithBlock } from "./lsp/domain/comments";
import { formatFallback } from "./lsp/fallback";
import {
  lsGet,
  lsSet,
  commands,
  panes,
  pane,
  files,
  cur,
  tabOf,
  openTab,
  paintEd,
  extOf,
  projectContext,
  refresh,
  rerender,
  toast,
  callLoadJSZip,
  publishJSZipLoader,
} from "./ext/infrastructure/legacy-bridge";
import { translator } from "../app/i18n";
import { EXT_MESSAGES } from "./ext/ui/messages";
import { EXT_LANGUAGE_MESSAGES } from "./ext/ui/language-messages";
import { EXT_PANE_MESSAGES } from "./ext/ui/pane-messages";
import { EXT_ENGINE_MESSAGES } from "./ext/application/messages";
/** Os textos deste módulo vêm do catálogo (ADR-0004, U6c). */
const txt = translator(EXT_MESSAGES);
/** Os textos das linguagens de um VSIX (LSP P4, texto novo). */
const ltxt = translator(EXT_LANGUAGE_MESSAGES);
const etxt = translator(EXT_ENGINE_MESSAGES);
/** Os textos do painel e da página de uma extensão (2026-12-23). */
const px = translator(EXT_PANE_MESSAGES);
type PaneKey = keyof (typeof EXT_PANE_MESSAGES)["en"];
/** Porque se recomenda, e o nome e o que faz cada funcionalidade do dxtutor (as chaves são as do domínio). */
const WHY: Record<string, PaneKey> = { rust: "whyRust", go: "whyGo", python: "whyPython", node: "whyNode", compose: "whyCompose", k8s: "whyK8s" };
const BUILTIN_TEXT: Record<string, { n: PaneKey; d: PaneKey; tip?: PaneKey }> = {
  "inline-diagnostics": { n: "inlineName", d: "inlineText" },
  yaml: { n: "yamlName", d: "yamlText", tip: "yamlTip" },
};

/* ── ADR-0006, R6b: já não há catálogo fixo. O que se conhece sem estar instalado vem do Open VSX
   real (a pesquisa, na app desktop) e das recomendações pela pilha do projecto
   (`ext/domain/recommend.ts`); as três extensões «com efeito» eram funcionalidades do dxtutor e
   passam a dizer-se assim (`BUILTINS`). ── */
const OVSX: { q: string; items: ExtItem[]; loading: boolean; err: string } = { q: "", items: [], loading: false, err: "" };
let ovsxT: ReturnType<typeof setTimeout> | undefined, ovsxSeq = 0;
const recs = (): ExtItem[] => recommendationsFor(projectContext().map(c => c[0]), id => !!EXS.inst[id])
  .map(x => { const k = WHY[x.ctx[0]]; return k ? { ...x, why: px(k) } : x; });

/* ── estado instalado: deste módulo, nasce vazio (o rust-analyzer «bundled» nunca foi instalado — ADR-0006, R6b) e hidrata de LS preguiçosamente (app.ts ainda não correu). A chave passa a
   `ext7`: a `ext6` misturava o catálogo fixo com os VSIX reais — migra-se uma vez. ── */
export const EXS: ExsState = { inst: {}, vsix: [], builtin: {} };
let _exsHydrated = false;
function hydrateExs(){
  if(_exsHydrated) return; _exsHydrated = true;
  try{
    const v = lsGet<Partial<ExsState> | null>('ext7', null);
    if (v && typeof v === 'object') Object.assign(EXS, { inst: v.inst || {}, vsix: v.vsix || [], builtin: v.builtin || {} });
    else { const old = lsGet<unknown>('ext6', null); if (old) { Object.assign(EXS, migrateExs(old)); lsSet('ext7', EXS); lsSet('ext6', {}); } }
  }catch{ /* LS inválido: fica vazio */ }
}
/** Uma funcionalidade do dxtutor está ligada? (lida pelo editor, pelos diagnósticos e pelos atalhos). */
export const isBuiltinOn = (key: string): boolean => { hydrateExs(); return builtinOn(EXS, key); };

/** Filtro de pesquisa do pane «Extensions» — estado-folha, dono desta feature. */
let EXQ = "";

/* ── VSIX: o corpo do carregador (document/window.JSZip) vive no bridge; aqui só se
   publica o CDN por omissão (desktop sobrepõe-no depois). ── */
publishJSZipLoader();

/* ── Fase 4 (ADR-0005): contribuições declarativas dos VSIX (temas, gramáticas TextMate,
   snippets, language-configuration). Guardadas em LS; o tema activo vive numa <style>
   própria confinada ao editor (`.ed`). ── */
const CONTRIB_KEY = "vsx-contrib";
/* LSP P4: as linguagens que os VSIX instalados (e ligados) contribuem entram no registo de linguagens por
   baixo dele (o editor, o explorador e o cliente LSP perguntam lá); quem quer saber que mudaram ouve
   `ext:languages` (o cliente LSP manda-as ao backend e fecha os documentos que perderam o servidor). */
const contrib = makeContribEngine({
  active: id => { hydrateExs(); const i = EXS.inst[id]; return !i || !!i.on; },
  onChange: () => bus.emit("ext:languages", { count: contrib.languages().length }),
  store: {
    load: () => {
      const v = lsGet(CONTRIB_KEY, []);
      return Array.isArray(v) ? (v as ExtensionContributions[]) : [];
    },
    save: all => {
      try {
        lsSet(CONTRIB_KEY, all);
        const back = lsGet<unknown>(CONTRIB_KEY, null);
        return Array.isArray(back) && back.length === all.length;
      } catch {
        return false;
      }
    },
  },
  style: {
    set: css => {
      let el = document.getElementById("vsx-theme");
      if (!el) {
        el = document.createElement("style");
        el.id = "vsx-theme";
        document.head.appendChild(el);
      }
      el.textContent = css;
    },
  },
  prefs: {
    get: k => {
      const v = lsGet<unknown>(k, null);
      return typeof v === "string" ? v : null;
    },
    set: (k, v) => lsSet(k, v),
  },
  editorScope: ".ed",
});
useContributed(() => {
  try {
    return contrib.languages();
  } catch {
    return []; // o armazenamento ainda não existe (arranque): volta a perguntar depois
  }
});

/** A linguagem do ficheiro (o registo, com as linguagens dos VSIX por baixo). */
const fileLanguage = (path: string, content: string | null) => languageFor(path, content);

/** Tab no editor: expande o snippet cujo prefixo acaba no cursor. `true` se expandiu. */
export function vsxSnippet(ta: HTMLTextAreaElement, path: string): boolean {
  if (ta.selectionStart !== ta.selectionEnd) return false;
  const v = ta.value, pos = ta.selectionStart;
  const lineStart = v.lastIndexOf("\n", pos - 1) + 1;
  const lineBefore = v.slice(lineStart, pos);
  const indent = (/^\s*/.exec(lineBefore) || [""])[0];
  const r = contrib.expandAt(fileLanguage(path, v)?.id ?? null, lineBefore, { filename: path, now: new Date() }, indent, "    ");
  if (!r) return false;
  const start = pos - r.prefix.length;
  ta.setSelectionRange(start, pos);
  if (!document.execCommand("insertText", false, r.expansion.text)) ta.setRangeText(r.expansion.text, start, pos, "end");
  ta.setSelectionRange(start + r.expansion.selStart, start + r.expansion.selEnd);
  return true;
}

/** Ctrl+/ no editor: comenta/descomenta as linhas da selecção; com `block` (Ctrl+Shift+A, LSP P5), o
 *  Toggle Block Comment. `true` se mudou; `false` se a linguagem não tem esse comentário. */
export function vsxToggleComment(ta: HTMLTextAreaElement, path: string, block = false): boolean {
  /* a linguagem do ficheiro (pelo nome — `Dockerfile`, `Makefile` —, pela extensão ou pelo shebang; uma
     linguagem de um VSIX também, LSP P4); os marcadores do language-configuration de uma extensão instalada,
     senão os do registo (`lineComment`, `blockComment` — LSP P5) */
  const lang = fileLanguage(path, ta.value);
  const id = lang?.id ?? null;
  const marker = contrib.lineCommentFor(id) || lang?.lineComment;
  const pair = contrib.blockCommentFor(id) || lang?.blockComment || null;
  const r = block
    ? pair ? toggleBlockComment(ta.value, ta.selectionStart, ta.selectionEnd, pair) : null
    : marker
      ? toggleLineComment(ta.value, ta.selectionStart, ta.selectionEnd, marker)
      : pair ? toggleLinesWithBlock(ta.value, ta.selectionStart, ta.selectionEnd, pair) : null; // HTML, CSS: as linhas num bloco
  if (!r) return false;
  ta.value = r.text;
  ta.setSelectionRange(r.selStart, r.selEnd);
  return true;
}

let contribRestored = false;
/** Realce do documento com a gramática TextMate da linguagem, se alguma extensão a trouxer. A linguagem é
 *  a do ficheiro `path` (pelo nome ou pela primeira linha, LSP P4); sem caminho, a da extensão `ext`. */
export function vsxHighlight(ext: string, lines: string[], path?: string): string[] | null {
  if (!contribRestored) {
    contribRestored = true;
    contrib.restore();
  }
  const lang = fileLanguage(path ?? `file.${ext}`, lines[0] ?? "");
  return lang ? contrib.highlight(lang.id, lines) : null;
}

/** Aplica um tema de cor de uma extensão (ou `null` para o tema do dxtutor) e repinta. */
export function vsxApplyTheme(label: string | null) {
  contrib.applyTheme(label);
  toast(label ? etxt("theme", { name: label }) : etxt("themeDefault"));
  rerExt();
}

/* ── raiz de composição: liga os adaptadores do bridge (infra) às portas do motor
   (application). O motor fica puro; o `window`/DOM ficam deste lado. ── */
const engine = makeExtEngine({
  catalogue: () => OVSX.items.concat(recs()),
  remote: () => (isDesktop() ? { fetch: (id: string) => fetchOpenVsx(id) } : null),
  state: { read: () => { hydrateExs(); return EXS; } },
  storage: { save: s => lsSet("ext7", s) },
  palette: { entries: () => commands() },
  editor: {
    files: () => files(),
    current: () => cur(),
    tabOf: id => tabOf(id),
    extOf: p => extOf(p),
    refresh: (...a: [boolean?, boolean?]) => refresh(...a),
  },
  tabs: { open: tab => openTab(tab) },
  vsix: { load: () => callLoadJSZip() },
  notifier: { toast: m => toast(m) },
  rerender: () => rerExt(),
  contrib,
  /* LSP P5: o «Format Document» sem servidor só faz o que é seguro, e diz o quê */
  formatter: { format: (path, text) => formatFallback(path, text) },
});
export const { extAll, extOn, extCmds, saveExt, extInstall, extRemove, extToggle, loadVsix, formatDoc } = engine;

/* ── re-render da UI de extensões (dono do DOM): injectado no motor como `rerender`. ── */
export function rerExt(){ if(pane()==='ext')panes().ext();rerender('extd');refresh(true);const t=tabOf(cur());if(t&&t.kind==='file'&&t.path)paintEd(t.path); }
const extIcon = (x: ExtItem, big = false) => `<span class="ex-ic${big ? " big" : ""}" style="background:hsl(${[...x.id].reduce((a,c)=>a+c.charCodeAt(0),0)%360} 45% 45%)">${esc(x.n.charAt(0))}</span>`;
const nfmt = (n: number) => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "k" : String(n);
export function extRow(x: ExtItem){ const i=EXS.inst[x.id];
  const meta=x.remote?` · ${px("downloads", { n: nfmt(x.remote.downloads) })}${x.remote.verified?` · ${px("verified")}`:''}`:x.vsix?' · VSIX':'';
  return `<div class="ex-row" data-action="ext-open" data-on="${esc(x.id)}">${extIcon(x)}<div class="ex-t"><b class="notr">${esc(x.n)}</b><small class="notr">${esc(x.why || x.d)}</small><span class="notr">${esc(x.pub)}${meta}</span></div>${i?`<button class="mini" data-action="ext-toggle" data-on="${esc(x.id)}">${px(i.on ? "disable" : "enable")}</button>`:`<button class="mini" data-action="ext-install" data-on="${esc(x.id)}">${px("install")}</button>`}</div>`; }

/* ── corpo do tab de detalhe (VIEW.extd) — publicado; v6 mantém o shim. ── */
export function renderExtd(t: { ext?: string }, host: HTMLElement){ hydrateExs(); const x=extAll().find(e=>e.id===t.ext);if(!x){host.innerHTML=`<div class="empty">${px("removed")}</div>`;return;}const i=EXS.inst[x.id];
  const about = x.vsix && x.contrib ? contribSection(x)
    : x.vsix ? `<h2>${px("addsHere")}</h2><div class="adv mix">${svg('bulb')}<div>${px("vsixNote")}</div></div>`
    : `<h2>${px("before")}</h2><div class="adv mix">${svg('bulb')}<div>${x.why ? esc(px("because", { why: x.why })) : ""}${px(isDesktop() ? "beforeText" : "beforeTextWeb")}</div></div>`;
  host.innerHTML=`<div class="page" style="max-width:760px"><div style="display:flex;gap:16px;align-items:center">${extIcon(x, true)}<div><h1 class="notr" style="margin:0">${esc(x.n)}</h1><div class="sub notr" style="margin:0">${esc(x.pub)} · <code>${esc(x.id)}</code>${x.ver?' · v'+esc(x.ver):''}${x.remote?` · ${px("downloads", { n: nfmt(x.remote.downloads) })}${x.remote.verified?` · ${px("verifiedPublisher")}`:''}`:''}</div></div></div>
   ${x.d?`<div class="sub" style="margin-top:12px">${esc(x.d)}</div>`:''}<div style="display:flex;gap:8px;margin:12px 0">${i?`<button class="mini" data-action="ext-toggle" data-on="${esc(x.id)}">${px(i.on ? "disable" : "enable")}</button><button class="mini" data-action="ext-remove" data-on="${esc(x.id)}">${px("uninstall")}</button>`:`<button class="mini pri" data-action="ext-install" data-on="${esc(x.id)}">${px("install")}</button>`}</div>
   ${about}
   ${x.cmds&&x.cmds.length?`<h2>${txt("commands")}</h2><div class="tbl-wrap">${x.cmds.map(c=>`<div class="rowline"><span class="notr">${esc(c[0])}</span><span class="sp"></span>${c[1]?`<kbd>${esc(c[1])}</kbd>`:''}</div>`).join('')}</div>`:''}
   ${x.cfg&&x.cfg.length?`<h2>${txt("settings")}</h2><div class="tbl-wrap">${x.cfg.map(c=>`<div class="rowline"><code class="notr">${esc(c)}</code></div>`).join('')}</div>`:''}${x.engines?`<div class="sub" style="margin-top:12px">${px("requires")} <code>${esc(x.engines)}</code>.</div>`:''}</div>`; }

/** Fase 4: o que uma extensão instalada por VSIX contribui e o dxtutor aplica — e, com
 *  honestidade, o que não corre (o JavaScript da extensão: não há extension host). */
function contribSection(x: ExtItem): string {
  const c = x.contrib!;
  const active = contrib.activeTheme();
  const rows: string[] = [];
  c.themes.forEach(label => rows.push(`<div class="rowline"><span>${px("colorTheme")} <b class="notr">${esc(label)}</b></span><span class="sp"></span>${active === label ? `<span class="tag live">${txt("active")}</span>` : `<button class="mini" data-action="vsx-theme" data-on="${esc(label)}">${px("apply")}</button>`}</div>`));
  if (c.grammars.length) rows.push(`<div class="rowline"><span>${px("highlighting")} <span class="notr">${c.grammars.map(esc).join(", ")}</span></span></div>`);
  if (c.snippets) rows.push(`<div class="rowline"><span>${c.snippets === 1 ? px("snippetOne") : px("snippets", { n: c.snippets })} <kbd>Tab</kbd></span></div>`);
  const stored = contrib.get(x.id);
  if (stored && stored.languages.length) rows.push(...languageRows(stored));
  else if (c.languages.length) rows.push(`<div class="rowline"><span>${px("languages")} <span class="notr">${c.languages.map(esc).join(", ")}</span> (${px("languagesTail")} <kbd>Ctrl+/</kbd>)</span></div>`);
  if (c.lsp) rows.push(`<div class="rowline"><span>${px("server")} <code>${esc(c.lsp)}</code> ${px("serverTail")}</span></div>`);
  const warn = c.warnings.length ? `<div class="sub" style="margin-top:8px">${c.warnings.map(w => `⚠ ${esc(w)}`).join("<br>")}</div>` : "";
  return `<h2>${px("addsHere")}</h2><div class="adv agent">${svg("check")}<div>${px("contribNote")}</div></div>
   ${rows.length ? `<div class="tbl-wrap">${rows.join("")}</div>` : `<div class="sub">${px("contribNone")}</div>`}${warn}`;
}

/** LSP P4: cada linguagem do VSIX — nova no editor ou já do dxtutor, os ficheiros que reconhece, o servidor
 *  que o registo lhe dá (ou nenhum) — e o que fica com o registo de linguagens, que ganha sempre. */
function languageRows(c: ExtensionContributions): string[] {
  const row = (text: string) => `<div class="rowline"><span class="notr">${esc(text)}</span></div>`;
  const merged = contrib.languages();
  const out: string[] = [];
  for (const l of c.languages) {
    const m = merged.find(x => x.id === l.id);
    const claims = [...l.extensions, ...(l.filenames ?? []), ...(l.filenamePatterns ?? []), ...(l.firstLine ? [ltxt("langFirstLine", { pattern: l.firstLine })] : [])];
    const shown = claims.length ? claims.slice(0, 8).join(", ") + (claims.length > 8 ? ", …" : "") : ltxt("langNone");
    const known = languageById(l.id);
    const name = `${known?.name ?? m?.name ?? l.id} (${l.id})`;
    out.push(row(ltxt(known ? "langKnown" : "langNew", { name, claims: shown })));
    const server = known ? serverOf(known) : m ? contributedServerOf(m) : null;
    if (server) out.push(row(ltxt("langServer", { server: server.label })));
    else if (!known) out.push(row(ltxt("langNoServer")));
  }
  for (const k of languageConflicts(c)) out.push(row(ltxt("langConflict", { claim: k.claim, kept: k.kept, language: k.language })));
  if (c.languages.some(l => l.filenames === undefined)) out.push(row(ltxt("langReinstall")));
  return out;
}

/** Um id exacto (`publisher.name`) escrito na pesquisa instala-se logo, sem passar pelos resultados. Só no desktop:
 *  o download é do backend (o browser não tem como). */
const EXACT_ID = /^[a-z0-9][\w-]*\.[a-z0-9][\w-]*$/i;
function installIdRow(known: (id: string) => boolean): string {
  const id = EXQ.trim();
  return isDesktop() && EXACT_ID.test(id) && !known(id.toLowerCase()) ? `<div class="ex-id"><button class="mini" data-action="vsx-open-vsx" data-on="${esc(id)}">${esc(px("installId", { id }))}</button></div>` : "";
}

/** Pesquisa no Open VSX (desktop), com debounce; uma resposta atrasada não pinta por cima. */
function searchSoon(q: string): void {
  clearTimeout(ovsxT);
  const t = q.trim();
  if (!isDesktop() || t.length < 2) { OVSX.q = ""; OVSX.items = []; OVSX.loading = false; OVSX.err = ""; return; }
  OVSX.loading = true;
  ovsxT = setTimeout(() => {
    const seq = ++ovsxSeq;
    searchOpenVsx(t).then(hits => { if (seq !== ovsxSeq) return; OVSX.q = t; OVSX.items = hits.map(fromHit); OVSX.err = ""; },
      e => { if (seq !== ovsxSeq) return; OVSX.items = []; OVSX.err = e instanceof Error ? e.message : String(e); })
      .finally(() => { if (seq !== ovsxSeq) return; OVSX.loading = false; if (pane() === "ext") renderExtPane(); });
  }, 300);
}

/** Renderiza o pane «Extensions»: pesquisa, instaladas, recomendadas, Open VSX e as funcionalidades do dxtutor. */
export function renderExtPane(){
  hydrateExs();
  const el = $("#pane-ext"), q = EXQ.toLowerCase(), desk = isDesktop();
  const { inst, rec, rest } = sectionsFor(EXS.vsix, recs(), OVSX.items, id => !!EXS.inst[id], q);
  if (!el) return;
  const searching = desk && EXQ.trim().length >= 2, note = (t: string, bad = false) => `<div class="sec-empty${bad ? " ex-bad" : ""}">${esc(t)}</div>`;
  const results = OVSX.loading ? note(px("searching")) : OVSX.err ? note(`Open VSX: ${OVSX.err}`, true) : rest.length ? rest.map(extRow).join("") : note(px("noResults"));
  const builtins = BUILTINS.map(b => { const x = BUILTIN_TEXT[b.key]; return `<div class="ex-row own"${x.tip ? ` title="${esc(px(x.tip))}"` : ""}><div class="ex-t"><b>${esc(px(x.n))}</b><small>${esc(px(x.d))}</small></div><button class="mini" data-action="builtin-toggle" data-on="${esc(b.key)}">${px(builtinOn(EXS, b.key) ? "disable" : "enable")}</button></div>`; }).join("")
    + `<div class="ex-row own"><div class="ex-t"><b>${px("formatName")}</b><small>${px("formatText")}</small></div><span class="ex-on">${px("alwaysOn")}</span></div>`;
  const known = (id: string) => [...EXS.vsix, ...recs(), ...OVSX.items].some(x => x.id.toLowerCase() === id);
  el.innerHTML = hd(px("title"), `<button title="${px("fromVsix")}" data-action="vsix-pick">${svg("plus")}</button>`) + `<div class="sections"><input class="inp" id="ex-q" placeholder="${px(desk ? "searchDesk" : "searchWeb")}"${desk ? ` title="${px("searchDeskTip")}"` : ""} value="${esc(EXQ)}" spellcheck="false"><input type="file" id="vsix-in" accept=".vsix" style="display:none">${installIdRow(known)}
   ${searching ? `<div class="scm-grp">Open VSX</div>${results}` : ""}
   <div class="scm-grp">${px("installed")}<span class="cnt">${inst.length}</span></div>${inst.map(extRow).join("") || note(px(q && EXS.vsix.length ? "noneMatch" : "noneInstalled"))}
   ${rec.length ? `<div class="scm-grp">${px("recommended")}<span class="cnt">${rec.length}</span></div>${rec.map(extRow).join("")}` : ""}
   <div class="scm-grp">${px("builtin")}</div>${builtins}
   <div class="sec-empty ex-about" title="${esc(px("aboutTip"))}">${px("about")}${desk ? "" : ` ${px("aboutWeb")}`}</div></div>`;
  const qi = $("#ex-q") as HTMLInputElement | null;
  if (qi) qi.oninput = () => { EXQ = qi.value; searchSoon(EXQ); renderExtPane(); const n = $("#ex-q") as HTMLInputElement | null; if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } };
  const vi = $("#vsix-in") as HTMLInputElement | null;
  if (vi) vi.onchange = e => { const fs = (e.target as HTMLInputElement).files; if (fs && fs[0]) loadVsix(fs[0]); };
}

/* registo das vistas (ADR-0004, U4g1 — antes eram shims no v6.ts) */
RP.ext = renderExtPane;
VIEW.extd = (t, host) => renderExtd(t as { ext?: string }, host);

/* ── o que outras features lêem no acto (ADR-0004, U7p7: antes era a superfície `publish({…})` no window) ──
   O editor (realce, Tab, Ctrl+/, Error Lens), os diagnósticos (YAML), os atalhos e a ponte do LSP (Shift+Alt+F)
   e o arranque (os comandos das extensões na paleta). Os testes importam o módulo fresco do `bootApp`. */
services.ext = {
  builtinOn: isBuiltinOn,
  format: () => formatDoc(),
  cmds: () => extCmds(),
  highlight: (ext, lines, path) => vsxHighlight(ext, lines, path),
  snippet: (ta, path) => vsxSnippet(ta, path),
  toggleComment: (ta, path, block) => vsxToggleComment(ta, path, block),
};

/* Fase 4: os botões novos usam o listener delegado (data-action), não onclick inline. */
bindActions({
  "vsx-theme": { on: "click", run: e => vsxApplyTheme(e.on) },
  "vsx-open-vsx": { on: "click", run: ({ on }) => { void extInstall(on); } },
  /* ADR-0006, R6b: as linhas e o detalhe deixam os onclick inline */
  "ext-open": { on: "click", run: e => { const x = extAll().find(y => y.id === e.on); openTab({ id: `extd:${e.on}`, title: x ? x.n : e.on, kind: "extd", ext: e.on }); } },
  "ext-install": { on: "click", run: e => { void extInstall(e.on); } },
  "ext-toggle": { on: "click", run: e => extToggle(e.on) },
  "ext-remove": { on: "click", run: e => extRemove(e.on) },
  "builtin-toggle": { on: "click", run: e => { hydrateExs(); EXS.builtin[e.on] = !builtinOn(EXS, e.on); saveExt(); rerExt(); } },
  "vsix-pick": { on: "click", run: () => { ($("#vsix-in") as HTMLInputElement | null)?.click(); } },
});

