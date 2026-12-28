/* ═════════ dxtutor IDE — feature: a língua da interface ═════════
   Os textos têm chave: cada feature lê os seus do catálogo dela com `translator` (`app/i18n.ts`). Aqui fica só o que é da
   língua como um todo: as línguas que há, a guardada, e mudar para outra. O motor que trocava textos depois de desenhados
   (`PAIRS`, `RULES`, `trText`) saiu na C2h do ADR-0011.

   Também aqui, porque se aplica a tudo o que se desenha: no macOS as teclas de um texto («Ctrl+P») passam a «⌘P»
   (`app/keys.ts`). Os textos escrevem-se uma vez, com «Ctrl+…», para todos os sistemas. Noutro sistema nada se percorre
   nem se observa.

   A língua lê-se do `LS` quando este módulo avalia (o `app/store` vem antes; ADR-0011 C2c): quem desenha ao avaliar
   importa-o primeiro, senão nasce em inglês com a interface em português. */
import { isMac, keyLabels } from "../app/keys";
import { LS } from "../app/store/storage";
import { layoutStore } from "../app/store/layout";
import { services } from "../app/services";
import { KEY_SKIP } from "./i18n/skip";

const LOCALES = [["en", "English"], ["ptAO", "Português (Angola)"]];

/* ── as teclas do macOS ── */
const KEY_ATTRS = ["title", "placeholder"];
function keyAttrs(el: Element): void {
  for (const a of KEY_ATTRS) {
    const v = el.getAttribute(a), k = v === null ? v : keyLabels(v);
    if (k !== null && k !== v) el.setAttribute(a, k);
  }
}
/** Escreve as teclas de `n` (e do que tem dentro) como no macOS; noutros sistemas não muda nada. */
function markKeys(n: Node): void {
  if (n.nodeType === Node.TEXT_NODE) {
    const v = n.nodeValue!, k = keyLabels(v);
    if (k !== v) n.nodeValue = k;
  } else if (n.nodeType === Node.ELEMENT_NODE && !(n as Element).matches(KEY_SKIP)) {
    keyAttrs(n as Element);
    n.childNodes.forEach(markKeys);
  }
}
function watchKeys(): void {
  markKeys(document.body);
  const skipped = (n: Node): boolean => {
    const el = n.nodeType === Node.ELEMENT_NODE ? (n as Element) : n.parentElement;
    return !el || !!el.closest(KEY_SKIP);
  };
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === "childList") m.addedNodes.forEach((n) => { if (!skipped(n)) markKeys(n); });
      else if (skipped(m.target)) continue;
      else if (m.type === "characterData") markKeys(m.target);
      else keyAttrs(m.target as Element);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: KEY_ATTRS });
}

/* ── a língua ── */
const htmlLang = (l: string): string => (l === "en" ? "en" : "pt-AO");

/** Muda a língua e recarrega a interface (ADR-0004, U6c lote 3 — decisão do dono): os textos nascem já na língua nova.
 *  Antes de recarregar, grava o que o desktop tiver por gravar (autosave); a pasta aberta volta a abrir no arranque. */
function setLocale(l: string): void {
  layoutStore.locale = l;
  LS.set("locale", l);
  document.documentElement.lang = htmlLang(l);
  const d = (window as unknown as { DXR?: { flush?: () => void; idle?: () => Promise<unknown> } }).DXR;
  Promise.resolve()
    .then(() => { d?.flush?.(); return d?.idle?.(); })
    .catch(() => undefined)
    .then(() => location.reload());
}

/** O último passo do arranque (`startup.ts`). */
export function i18nBoot(): void {
  document.body.classList.toggle("mac-keys", isMac());
  document.documentElement.lang = htmlLang(layoutStore.locale);
  if (isMac()) watchKeys();
}

const saved = LS.get("locale", "en");
layoutStore.locale = LOCALES.some(([id]) => id === saved) ? saved : "en";

/* as línguas que a secção Language das Definições (features/codev.ts) lê, e as teclas (o auto-teste e os testes) */
services.i18n = { LOCALES, setLocale, markKeys };
