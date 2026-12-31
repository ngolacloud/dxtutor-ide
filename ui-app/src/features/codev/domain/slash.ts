/* ═══════════ Co-Dev — domínio: o «/» na caixa de escrita ═══════════
   O que se escreve depois de uma «/» no início da caixa filtra a lista das acções do dxtutor e dos comandos que o agente
   da conta da pessoa anuncia pelo ACP; um comando escolhido fica na caixa como uma etiqueta e o que se escreve a seguir
   são os argumentos. Puro: sem DOM, sem window. */

import { SLASH_ACTIONS, fold, namedCommand, type SlashAction } from "./composer";

/** Um comando do próprio agente (`available_commands_update` do ACP), sem a «/». */
export interface AgentCommand {
  name: string;
  description: string;
  /** o que se escreve a seguir, nas palavras do agente */
  hint?: string;
}

/** O comando em forma de etiqueta: `/debug`. `agent`: é do agente, vai-lhe tal como está (nunca pelos do dxtutor). */
export interface CommandTag {
  cmd: string;
  agent: boolean;
}

/** Uma mensagem na fila: o texto, ou o comando de um agente (que não passa pelos comandos do dxtutor). */
export type Queued = string | { agent: string };

/** O comando de uma acção (`/debug`); nada nas que se fazem logo (anexar, mudar de modelo…). */
export const commandOf = (a: SlashAction): string | null => (a.hint?.startsWith("/") ? a.hint : null);

/** O que está escrito entre a «/» do início da caixa e o cursor (`"/de"` → `"de"`); `null`: não é um comando a ser
 *  escrito (sem «/» no início, ou já com um espaço). */
export function slashQuery(value: string, caret: number): string | null {
  const m = /^\/(\S*)$/.exec(value.slice(0, caret));
  return m ? m[1] : null;
}

/** Os comandos do agente que respondem ao que se escreveu (pelo nome ou pela descrição). */
export function filterCommands(list: AgentCommand[], q: string): AgentCommand[] {
  const f = fold(q.trim());
  return f ? list.filter((c) => fold(c.name).includes(f) || fold(c.description).includes(f)) : list;
}

/** A linha que fica escolhida ao filtrar: a primeira cujo comando começa pelo que se escreveu, senão a primeira. */
export function bestRow(names: Array<string | null>, q: string): number {
  const f = fold(q);
  const at = (test: (n: string) => boolean): number => names.findIndex((n) => n !== null && test(fold(n)));
  const exact = f ? at((n) => n === f) : -1;
  return Math.max(0, exact >= 0 ? exact : f ? at((n) => n.startsWith(f)) : -1);
}

/** Um comando conhecido no início do texto (`"/debug o ping"`): a etiqueta e o resto. Os do dxtutor vêm primeiro; o do
 *  agente com o mesmo nome escolhe-se na lista. `null`: o texto não começa por um comando que se conheça. */
export function splitCommand(text: string, agent: AgentCommand[]): { tag: CommandTag; rest: string } | null {
  const m = /^(\/\S+)(?:\s([\s\S]*))?$/.exec(text);
  if (!m) return null;
  const rest = m[2] ?? "";
  if (namedCommand(m[1]) || SLASH_ACTIONS.some((a) => commandOf(a) === m[1])) return { tag: { cmd: m[1], agent: false }, rest };
  return agent.some((c) => "/" + c.name === m[1]) ? { tag: { cmd: m[1], agent: true }, rest } : null;
}

/** O pedido de um comando com os argumentos escritos a seguir. */
export const withArgs = (tag: CommandTag, args: string): string => [tag.cmd, args.trim()].filter(Boolean).join(" ");
