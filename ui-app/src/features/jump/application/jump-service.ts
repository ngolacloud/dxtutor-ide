/* Paleta de salto — o caso de uso: lê os destinos no acto (`domain/jump.ts`), dá-os à paleta com o texto da língua
   da interface e, na escolha, abre o destino por quem é dono dele. Sem DOM. */

import { entryText, jumpEntries, type JumpEntry, type JumpWords } from "../domain/jump";
import type { NavPort, PickerPort, PickItem, SessionsPort, TabsPort } from "./ports";

export interface JumpDeps {
  sessions: SessionsPort;
  tabs: TabsPort;
  nav: NavPort;
  picker: PickerPort;
  words(): JumpWords;
  title(): string;
}

export function makeJump(deps: JumpDeps) {
  function entries(): JumpEntry[] {
    return jumpEntries({ groups: deps.sessions.groups(), tabs: deps.tabs.list(), currentTab: deps.tabs.current() });
  }

  /** Abre o destino. */
  function go(e: JumpEntry): void {
    switch (e.kind) {
      case "codev":
      case "agent":
        deps.sessions.open({ id: e.id, kind: e.kind, target: e.target });
        return;
      case "queued":
        deps.nav.showCodev();
        return;
      case "tab":
        deps.tabs.show(e.target);
        return;
      case "worktree":
        // com alguém a trabalhar nela, vai para essa conversa ou esse agente; sem ninguém, para o que ela custa
        if (e.via) deps.sessions.open({ id: e.via.id, kind: e.via.kind, target: e.via.target });
        else deps.nav.showWorktrees();
        return;
      case "project":
        if (!e.current) deps.nav.selectProject(e.target);
        deps.nav.showSessions();
        return;
    }
  }

  /** Abre a paleta com os destinos de agora. */
  function open(): void {
    const w = deps.words();
    const items: PickItem[] = entries().map((e) => {
      const t = entryText(e, w);
      return { id: e.id, label: t.label, detail: t.detail, match: t.match, kind: e.kind, status: e.status, run: () => go(e) };
    });
    deps.picker.pick(deps.title(), items);
  }

  return { entries, go, open };
}

export type Jump = ReturnType<typeof makeJump>;
