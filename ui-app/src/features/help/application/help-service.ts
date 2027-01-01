/* feature `help` — casos de uso: ler a documentação só quando o separador abre, procurar e escolher o que se vê. */
import { allTips, searchHelp, tipOfDay, type HelpFeature, type HelpHit, type HelpTip } from "../domain/help";

export type HelpPage = { kind: "home" } | { kind: "tips" } | { kind: "feature"; id: string; action?: string };
export interface HelpState { status: "idle" | "loading" | "ready" | "failed"; features: HelpFeature[]; page: HelpPage; query: string; skip: number }

export interface HelpDeps { load(): Promise<HelpFeature[]>; now(): number }

export function makeHelp(deps: HelpDeps, changed: () => void) {
  const st: HelpState = { status: "idle", features: [], page: { kind: "home" }, query: "", skip: 0 };
  return {
    state: (): Readonly<HelpState> => st,
    async load(): Promise<void> {
      if (st.status === "loading" || st.status === "ready") return;
      st.status = "loading";
      changed();
      try { st.features = await deps.load(); st.status = "ready"; } catch { st.status = "failed"; }
      changed();
    },
    /** Abrir uma página limpa a pesquisa: o que se escolheu fica à vista. */
    open(page: HelpPage): void { st.page = page; st.query = ""; changed(); },
    search(query: string): void { st.query = query; },
    hits: (): HelpHit[] => searchHelp(st.features, st.query),
    tips: (): HelpTip[] => allTips(st.features),
    tip: (): HelpTip | null => tipOfDay(allTips(st.features), deps.now(), st.skip),
    nextTip(): void { st.skip++; changed(); },
  };
}
export type Help = ReturnType<typeof makeHelp>;
