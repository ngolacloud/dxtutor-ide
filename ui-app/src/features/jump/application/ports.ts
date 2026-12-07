/* Paleta de salto — as portas: de onde vêm os destinos (a barra «Sessions» e os separadores) e quem abre cada um.
   A composição liga-as ao caso de uso da barra «Sessions», aos separadores do editor, aos projectos do workspace, à
   vista dos recursos das worktrees e à paleta. */

import type { Group } from "../../sessions/domain/tree";
import type { TabInput } from "../domain/jump";

/** O que a barra «Sessions» sabe (a mesma árvore) e como abre uma conversa ou um agente (marca-o visto). */
export interface SessionsPort {
  groups(): Group[];
  open(item: { id: string; kind: "codev" | "agent"; target: string }): void;
}

export interface TabsPort {
  list(): TabInput[];
  current(): string | null;
  show(id: string): void;
}

export interface NavPort {
  /** o projecto passa a ser o actual (o que o clique na barra «Sessions» faz) */
  selectProject(path: string): void;
  /** mostra a barra lateral «Sessions» */
  showSessions(): void;
  /** mostra o painel do Co-Dev (a faixa «Co-Devs» tem as issues à espera) */
  showCodev(): void;
  /** a vista dos recursos das worktrees (fase 10b): o que uma worktree sem ninguém custa */
  showWorktrees(): void;
}

/** Uma linha da paleta, já com o texto. */
export interface PickItem {
  id: string;
  label: string;
  detail: string;
  match: string;
  kind: string;
  status: string | null;
  run(): void;
}

export interface PickerPort {
  pick(title: string, items: PickItem[]): void;
}
