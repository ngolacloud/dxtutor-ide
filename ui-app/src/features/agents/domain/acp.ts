/* ═════════ feature `agents` — domínio do Agent Client Protocol (W4, puro) ═════════
   Um agente externo que fala ACP conversa no painel do Co-Dev (`codev/domain/acp-engine.ts` traduz o que ele diz). Aqui
   fica o que os dois lados partilham: o ponto de entrada ACP de uma CLI, a linha que a pessoa aprova e a leitura de uma
   recusa por falta de entrada na conta. Sem DOM, sem window, sem Tauri. */

import type { AgentCli } from "./agents";
import type { Recipe } from "./setup";

/** O ponto de entrada ACP de uma CLI do catálogo (o backend diz-o no `agents_detect`). */
export interface AcpCli {
  program: string;
  args: string[];
  /** onde está no PATH da shell de login; `null`: não instalado */
  found: string | null;
  install: string;
  /** ADR-0010 C1: de onde vem o comando de instalação e se pode correr aqui */
  recipe?: Recipe | null;
}

/** A linha que corre, tal como o backend a compõe (o `agents_acp_start` só corre se for a aprovada). */
export function acpCommand(acp: AcpCli): string {
  return [acp.found ?? acp.program, ...acp.args].join(" ");
}

/** A CLI tem um ponto de entrada ACP instalado. */
export const speaksAcp = (cli: AgentCli): boolean => !!cli.acp?.found;

/** ADR-0010 A1: o que o backend diz quando o agente pede a entrada na conta (`ACP_AUTH_REQUIRED: {…}`). */
export interface AuthRefusal {
  agent: string;
  label: string;
  /** as palavras do agente */
  message: string;
  /** as formas de entrar que o agente diz ter (só se mostram: quem entra é a pessoa, no programa dele) */
  methods: { id: string; name: string; description?: string }[];
}

export const AUTH_REQUIRED_PREFIX = "ACP_AUTH_REQUIRED: ";

/** Lê uma recusa por falta de entrada na conta; `null` quando o erro é outro. Um erro com o prefixo mas sem o objecto
 *  (de um backend mais antigo) ainda conta, com as palavras do agente. */
export function parseAuthRefusal(error: unknown, fallback: { agent: string; label: string }): AuthRefusal | null {
  const s = String(error instanceof Error ? error.message : error ?? "").replace(/^Error:\s*/, "");
  const at = s.indexOf(AUTH_REQUIRED_PREFIX);
  if (at < 0) return null;
  const rest = s.slice(at + AUTH_REQUIRED_PREFIX.length);
  try {
    const o = JSON.parse(rest) as Record<string, unknown>;
    const methods = Array.isArray(o.methods)
      ? (o.methods as Record<string, unknown>[])
          .filter((m) => typeof m.id === "string")
          .map((m) => ({ id: String(m.id), name: String(m.name ?? m.id), ...(typeof m.description === "string" ? { description: m.description } : {}) }))
      : [];
    return {
      agent: typeof o.agent === "string" ? o.agent : fallback.agent,
      label: typeof o.label === "string" ? o.label : fallback.label,
      message: typeof o.message === "string" ? o.message : "",
      methods,
    };
  } catch {
    return { ...fallback, message: rest, methods: [] };
  }
}
