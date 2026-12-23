/* ═════════ os comandos da paleta e a barra de menus (ADR-0011, U7p26a) ═════════
   `CMD` — `[nome, atalho, acção]` de cada comando da paleta; `MENUS` — os menus da barra. Eram `window.CMD`/`window.MENUS`,
   que cada feature procurava por nome para lhes juntar os seus. Nascem vazios aqui: o `boot.ts` põe os menus de arranque,
   o `app/commands.ts` os comandos e os menus da app, e cada feature junta os dela. Mudam-se sempre no lugar. */
import type { AppCmd, AppMenu } from "../ide-globals";

export const CMD: AppCmd[] = [];
export const MENUS: AppMenu[] = [];

/** Junta um comando à paleta, uma só vez (pelo nome). */
export function addCommand(label: string, key: string, run: () => unknown): void {
  if (!CMD.some((c) => c[0] === label)) CMD.push([label, key, run]);
}

/** Junta um comando à paleta, ou troca o que já tem esse nome (as features da app desktop voltam a registar os seus). */
export function setCommand(label: string, key: string, run: () => unknown): void {
  const i = CMD.findIndex((c) => c[0] === label);
  if (i >= 0) CMD[i] = [label, key, run];
  else CMD.push([label, key, run]);
}
