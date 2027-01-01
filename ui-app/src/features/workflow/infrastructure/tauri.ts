/* feature `workflow` — adaptador Tauri: `workflow_load`, `workflow_save` e o evento `workflow://proposal` (src-tauri/src/workflows.rs). */
import { invoke, isDesktop, listen, type Invoker } from "../../../platform/tauri/core";
import { parseProposal, type Loaded, type Proposal, type WorkflowFile } from "../domain/workflow";

export const desktop = (): boolean => isDesktop();
export const loadWorkflow = (root: string, inv: Invoker = invoke): Promise<Loaded> => inv<Loaded>("workflow_load", { root });
export const saveWorkflow = (root: string, file: WorkflowFile, seen: string | null, on: boolean, inv: Invoker = invoke): Promise<Loaded> => inv<Loaded>("workflow_save", { root, file, seen, on });
export function onProposal(h: (p: Proposal) => void): void {
  if (isDesktop()) void listen("workflow://proposal", (raw: unknown) => { const p = parseProposal(raw); if (p) h(p); });
}
