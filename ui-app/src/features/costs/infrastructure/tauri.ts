/* feature `costs` — adaptador Tauri: `agent_costs` (src-tauri/src/agent_turns.rs). */
import { invoke, isDesktop, type Invoker } from "../../../platform/tauri/core";
import type { AgentCosts } from "../domain/costs";

export const desktop = (): boolean => isDesktop();
export const readCosts = (root: string, since: number, inv: Invoker = invoke): Promise<AgentCosts> => inv<AgentCosts>("agent_costs", { root, since });
