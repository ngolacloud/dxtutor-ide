/* ═════════ textos por chave (ADR-0004, U6b) ═════════
   Cada feature tem o seu catálogo tipado (en + ptAO) e um `t` feito com `translator(catálogo)`: `t("chave")`
   devolve o texto na língua actual (o `locale` do `layoutStore`, que o `features/i18n.ts` lê do disco), com `{nome}`
   substituído pelos parâmetros. É o único caminho de um texto até à interface: o motor que traduzia o que já estava
   desenhado saiu na C2h do ADR-0011. O teste tests/i18n.catalogs.test.ts verifica a estrutura de todos os catálogos.
   Os parâmetros entram tal e qual: quem os passa escapa-os (`esc`) se forem para HTML. */
import { layoutStore } from "./store/layout";
export type LocaleId = "en" | "ptAO";
export type Messages<K extends string> = Record<LocaleId, Record<K, string>>;

/** A língua actual da interface (guardada no `layoutStore`; nasce `en`). */
export const currentLocale = (): LocaleId => (layoutStore.locale === "ptAO" ? "ptAO" : "en");

/** O `t` de um catálogo: chaves tipadas, texto na língua actual (cai no inglês se faltar), `{nome}` → parâmetro. */
export function translator<K extends string>(m: Messages<K>): (key: K, params?: Record<string, string | number>) => string {
  return (key, params) => {
    const s = m[currentLocale()][key] ?? m.en[key];
    return params ? s.replace(/\{(\w+)\}/g, (all, n: string) => (n in params ? String(params[n]) : all)) : s;
  };
}
