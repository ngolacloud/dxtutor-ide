/* ═══════════ Co-Dev — adaptador: os formulários dos servidores MCP sobre o IPC (H7, elicitação) ═══════════
   Ouve o `codev-agent://elicit` (o payload estreitado pelo domínio) e responde com `codev_agent_elicit_reply`, na
   pasta aberta (o registo de auditoria é o dela). Só na app desktop. */

import * as ipc from "../../../platform/tauri/codev-agent";
import { isDesktop } from "../../../platform/tauri/core";
import { parseElicitForm, type ElicitForm } from "../domain/elicit";

export const elicitGateway = {
  available: (): boolean => isDesktop(),
  subscribe: (h: (f: ElicitForm) => void): Promise<() => void> =>
    ipc.onAgentElicit((p) => {
      const f = parseElicitForm(p);
      if (f) h(f);
    }),
  reply: (root: string, f: ElicitForm, action: "accept" | "decline" | "cancel", content?: Record<string, unknown>): Promise<boolean> =>
    ipc.replyAgentElicit(root, f.request, action, content),
};
