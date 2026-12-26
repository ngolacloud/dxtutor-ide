/* ═══════════ Co-Dev — domínio: o que o agente da conta deixa escolher (ADR-0010 C4) ═══════════
   O modelo, o esforço e as outras opções que o agente anuncia na sessão ACP (`configOptions`), e os comandos dele. Nada
   é inventado aqui: um agente que não anuncia uma opção não a tem. Puro: sem DOM, sem window, sem Tauri. */

import type { AgentCommand } from "./slash";

export interface OfferOption {
  id: string;
  name: string;
  /** `model`, `thought_level` (o esforço) ou `model_config` */
  category: string;
  current: string;
  values: Array<{ value: string; name: string; description?: string }>;
}

export interface AcpOffer {
  options: OfferOption[];
  commands: AgentCommand[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const objs = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** A oferta tal como o backend (ou o que ficou guardado) a deu; o que não se percebe fica de fora. */
export function parseOffer(raw: unknown): AcpOffer {
  const o = isObj(raw) ? raw : {};
  return {
    options: objs(o.options)
      .map((x) => ({
        id: str(x.id),
        name: str(x.name) || str(x.id),
        category: str(x.category),
        current: str(x.current),
        values: objs(x.values)
          .filter((v) => str(v.value))
          .map((v) => ({ value: str(v.value), name: str(v.name) || str(v.value), ...(str(v.description) ? { description: str(v.description) } : {}) })),
      }))
      .filter((x) => x.id && x.values.length),
    commands: objs(o.commands)
      .filter((c) => /^\S+$/.test(str(c.name)))
      .map((c) => ({ name: str(c.name), description: str(c.description), ...(str(c.hint) ? { hint: str(c.hint) } : {}) })),
  };
}

/** As escolhas que o agente não aceitou (`refused` da resposta do backend). */
export const parseRefused = (raw: unknown): Array<{ option: string; why: string }> =>
  objs(isObj(raw) ? raw.refused : null).map((r) => ({ option: str(r.option), why: str(r.why) }));

/** A oferta com as escolhas da pessoa por cima (o que a próxima sessão vai ter); um valor que o agente já não anuncia
 *  não conta. */
export const withChosen = (o: AcpOffer, chosen: Record<string, string>): AcpOffer => ({
  ...o,
  options: o.options.map((x) => (x.values.some((v) => v.value === chosen[x.id]) ? { ...x, current: chosen[x.id] } : x)),
});

/** O modelo e o esforço da oferta (`null`: o agente não os anuncia). */
export const modelOption = (o: AcpOffer | null): OfferOption | null => o?.options.find((x) => x.category === "model") ?? null;
export const effortOption = (o: AcpOffer | null): OfferOption | null => o?.options.find((x) => x.category === "thought_level") ?? null;
/** O nome do valor actual (vazio: o agente não disse qual é). */
export const currentName = (o: OfferOption | null): string => o?.values.find((v) => v.value === o.current)?.name ?? "";
