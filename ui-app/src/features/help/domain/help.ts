/* feature `help` — domínio: a documentação da app para quem a usa, tirada das notas das features (`features/<f>/notes.ts`).
   Puro: recebe as notas já lidas, procura nelas, junta as dicas e dá os endereços da documentação online. */

export interface HelpAction { key: string; title: string; where: string[]; what: string; howTo: string[]; tips: string[]; limits: string[] }
export interface HelpFeature { id: string; title: string; summary: string; actions: HelpAction[] }

interface RawAction { title: string; where: string[]; what: string; howTo: string[]; tips?: string[]; limits?: string[]; covers?: string[]; key?: string }
export interface RawNotes { id: string; title: string; summary: string; actions: RawAction[] }

/** As notas (em português ou em inglês) no que a ajuda mostra. O `flow` e o `code` são para quem mantém a app: ficam de fora. */
export const fromNotes = (notes: readonly RawNotes[]): HelpFeature[] => notes.map((f) => ({
  id: f.id, title: f.title, summary: f.summary,
  actions: f.actions.map((a) => ({
    key: a.key ?? a.covers?.[0] ?? a.title, title: a.title, where: a.where, what: a.what, howTo: a.howTo, tips: a.tips ?? [], limits: a.limits ?? [],
  })),
}));

/** Minúsculas e sem acentos: «definicoes» encontra «Definições». */
export const fold = (s: string): string => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export interface HelpHit { feature: HelpFeature; action: HelpAction; score: number }

/** Todas as palavras têm de aparecer na acção (ou no nome da feature). O título pesa mais, depois onde está e o que faz. */
export function searchHelp(features: readonly HelpFeature[], query: string, limit = 40): HelpHit[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: HelpHit[] = [];
  for (const feature of features) {
    const name = fold(feature.title);
    for (const action of feature.actions) {
      const fields: Array<[number, string]> = [
        [8, fold(action.title)], [4, name], [4, fold(action.where.join("\n"))], [3, fold(action.what)],
        [1, fold([...action.howTo, ...action.tips, ...action.limits].join("\n"))],
      ];
      let score = 0;
      for (const w of words) {
        const best = Math.max(0, ...fields.map(([weight, text]) => (text.includes(w) ? weight : 0)));
        if (!best) { score = 0; break; }
        score += best;
      }
      if (score) hits.push({ feature, action, score });
    }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

export interface HelpTip { feature: HelpFeature; action: HelpAction; text: string }
export const allTips = (features: readonly HelpFeature[]): HelpTip[] =>
  features.flatMap((feature) => feature.actions.flatMap((action) => action.tips.map((text) => ({ feature, action, text }))));

/** A dica do dia: a mesma o dia inteiro, de uma feature diferente da de ontem (o passo é primo e salta as vizinhas);
 *  `skip` é o «Outra dica». */
export function tipOfDay(tips: readonly HelpTip[], now: number, skip = 0): HelpTip | null {
  if (!tips.length) return null;
  return tips[((Math.floor(now / 86_400_000) + skip) * 97) % tips.length];
}

export const ONLINE = "https://ngolacloud.github.io/dxtutor-ide/";
/** A página na documentação online: a do início, ou a da feature. O inglês está na raiz e o português em `/pt/`. */
export const onlineUrl = (locale: string, featureId?: string): string =>
  ONLINE + (locale === "ptAO" ? "pt/" : "") + (featureId ? `reference/actions/${featureId}` : "");
