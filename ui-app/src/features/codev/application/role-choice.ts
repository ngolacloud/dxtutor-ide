/* ═══════════ Co-Dev — caso de uso: o agente de um papel não está pronto (ADR-0010 C2) ═══════════
   Cada papel (Coder, Planner, Issues, Revisor) pode ter um agente da conta da pessoa. Quando o escolhido não está
   instalado, ou diz que é preciso entrar na conta, quem decide é a pessoa: entrar ou instalar, outro agente instalado,
   ou o modelo com chave. NUNCA se troca calado: outro agente gasta outro plano e o modelo com chave gasta crédito. A
   alternativa vale só para o que está a começar; a escolha das Definições não muda. */

import type { AcpRole } from "../domain/role-engines";
import type { AcpEngineAgent } from "./acp-engine";

export type RoleChoiceKey =
  | "altMissing" | "altSignIn" | "altInstall" | "altInstallD" | "altEnter" | "altEnterD" | "altAgent" | "altReady" | "altUnsure"
  | "altModel" | "altModelD" | "altWaitSignIn" | "altWaitInstall" | "altNothing"
  | "altRole_code" | "altRole_plan" | "altRole_issue" | "altRole_review";

export interface RoleChoiceDeps {
  /** os agentes do catálogo que falam ACP, relidos agora (`command: null`: não instalado) */
  agents(): Promise<AcpEngineAgent[]>;
  /** o que o programa diz da conta (`null`: não diz, ou não respondeu) */
  signedIn(id: string): Promise<boolean | null>;
  /** a pessoa escolhe; `null`: fechou sem escolher */
  pick(title: string, items: { id: string; label: string; detail?: string }[]): Promise<string | null>;
  /** abre a entrada na conta, no programa do fabricante */
  signIn(id: string): Promise<void>;
  /** abre as Definições, onde se instala */
  setup(): void;
  /** o modelo com chave pode começar agora */
  keyReady(): boolean;
  copy(key: RoleChoiceKey, params?: Record<string, string | number>): string;
}

export interface RoleChoice {
  /** O motor com que se começa: o escolhido se estiver pronto, senão o que a pessoa disser (`null`: o modelo com
   *  chave). Rejeita, com o que fazer a seguir, quando nada deve começar. */
  resolve(role: AcpRole, wanted: string): Promise<string | null>;
  /** O mesmo, para um agente que só ao começar disse que é preciso entrar; `tried` não se volta a oferecer. */
  signedOut(role: AcpRole, id: string, tried: string[]): Promise<string | null>;
}

export function makeRoleChoice(d: RoleChoiceDeps): RoleChoice {
  async function ask(role: AcpRole, id: string, why: "missing" | "signIn", all: AcpEngineAgent[], tried: string[]): Promise<string | null> {
    const label = all.find((a) => a.id === id)?.label ?? id;
    const others = await Promise.all(
      all.filter((a) => a.command && a.id !== id && !tried.includes(a.id)).map(async (a) => ({ a, signedIn: await d.signedIn(a.id).catch(() => null) })),
    );
    const usable = others.filter((o) => o.signedIn !== false).sort((x, y) => Number(y.signedIn === true) - Number(x.signedIn === true));
    const said = await d.pick(d.copy(why === "missing" ? "altMissing" : "altSignIn", { label, role: d.copy(`altRole_${role}`) }), [
      why === "missing" ? { id: "fix", label: d.copy("altInstall", { label }), detail: d.copy("altInstallD") } : { id: "fix", label: d.copy("altEnter", { label }), detail: d.copy("altEnterD") },
      ...usable.map((o) => ({ id: `agent:${o.a.id}`, label: d.copy("altAgent", { label: o.a.label }), detail: d.copy(o.signedIn ? "altReady" : "altUnsure") })),
      ...(d.keyReady() ? [{ id: "model", label: d.copy("altModel"), detail: d.copy("altModelD") }] : []),
    ]);
    if (said === "model") return null;
    if (said?.startsWith("agent:")) return said.slice("agent:".length);
    if (said !== "fix") throw new Error(d.copy("altNothing", { label }));
    if (why === "missing") {
      d.setup();
      throw new Error(d.copy("altWaitInstall", { label }));
    }
    await d.signIn(id);
    throw new Error(d.copy("altWaitSignIn", { label }));
  }

  return {
    async resolve(role, wanted) {
      const all = await d.agents();
      if (!all.find((a) => a.id === wanted)?.command) return ask(role, wanted, "missing", all, []);
      return (await d.signedIn(wanted).catch(() => null)) === false ? ask(role, wanted, "signIn", all, []) : wanted;
    },
    async signedOut(role, id, tried) {
      return ask(role, id, "signIn", await d.agents(), tried);
    },
  };
}
