/* ═══════════ Co-Dev — caso de uso: o modelo e o esforço do agente da conta (ADR-0010 C4) ═══════════
   Guarda, por agente, o que ele anunciou na última sessão (para o compositor o mostrar antes de haver uma) e o que a
   pessoa escolheu. Uma escolha fica guardada na configuração do agente (vale nas sessões seguintes) e vai logo às
   conversas abertas nele. O que o agente diz da sessão manda sempre: a escolha que ele não aceita volta atrás. */

import { parseOffer, withChosen, type AcpOffer } from "../domain/acp-offer";

export interface AcpOffersDeps {
  /** o que ficou guardado nesta máquina (JSON, por agente) */
  load(): string | null;
  save(json: string): void;
  /** o que a pessoa escolheu para o agente, relido do disco (as Definições também o mudam) */
  chosen(agent: string): Promise<Record<string, string>>;
  saveChosen(agent: string, chosen: Record<string, string>): Promise<void>;
  /** põe a escolha nas conversas abertas neste agente */
  apply(agent: string, choice: Record<string, string>): Promise<void>;
  /** o que se mostra mudou */
  changed(): void;
  failed(error: unknown): void;
}

export function makeAcpOffers(d: AcpOffersDeps) {
  let known: Record<string, AcpOffer> | null = null;
  let saving: Promise<void> = Promise.resolve();

  function all(): Record<string, AcpOffer> {
    if (known) return known;
    known = {};
    try {
      const raw = JSON.parse(d.load() ?? "{}") as Record<string, unknown>;
      for (const [id, o] of Object.entries(raw)) known[id] = parseOffer(o);
    } catch {
      /* nada guardado que se leia: pergunta-se outra vez ao agente */
    }
    return known;
  }
  function keep(agent: string, o: AcpOffer): void {
    all()[agent] = o;
    d.save(JSON.stringify(all()));
    d.changed();
  }

  return {
    /** O que o agente anunciou (`null`: ainda não se lhe perguntou). */
    of: (agent: string): AcpOffer | null => all()[agent] ?? null,
    /** O agente disse o que oferece. Sem `commands` (o teste de ligação não os sabe), ficam os que já se conheciam. */
    learned(agent: string, offer: Partial<AcpOffer>): void {
      const before = all()[agent];
      keep(agent, { options: offer.options ?? before?.options ?? [], commands: offer.commands ?? before?.commands ?? [] });
    },
    /** As escolhas mudaram noutro sítio (as Definições), já guardadas: mostram-se e vão às conversas abertas. */
    async chosen(agent: string, chosen: Record<string, string>): Promise<void> {
      const before = all()[agent];
      if (before) keep(agent, withChosen(before, chosen));
      await d.apply(agent, chosen);
    },
    /** A pessoa escolheu: vê-se logo, guarda-se e vai às conversas abertas. Duas escolhas seguidas guardam-se por ordem. */
    choose(agent: string, option: string, value: string): Promise<void> {
      const before = all()[agent];
      if (before) keep(agent, withChosen(before, { [option]: value }));
      saving = saving.then(async () => {
        try {
          await d.saveChosen(agent, { ...(await d.chosen(agent)), [option]: value });
          await d.apply(agent, { [option]: value });
        } catch (e) {
          if (before) keep(agent, before);
          d.failed(e);
        }
      });
      return saving;
    },
  };
}

export type AcpOffers = ReturnType<typeof makeAcpOffers>;
