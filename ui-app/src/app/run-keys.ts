/* ═════════ as teclas do RUN (R2): Ctrl+R / Ctrl+F5, o F5 inteligente e o Shift+F5 ═════════
   Decisão do dono (2026-12-01): Ctrl+R e Ctrl+F5 correm o projecto como ele diz que corre (features/runner); o F5
   depura quando há o que depurar (uma sessão, um binário Cargo, um CMake) e, senão, corre o mesmo; o Shift+F5 pára o
   que estiver a correr. Os atalhos, os menus e a paleta chamam ESTAS funções, para cada tecla fazer o que o seu
   comando faz. O runner avalia depois (regista-se em `services.runner`): lê-se no acto. Sem ele (no browser, ou sem
   pasta) fica o que havia: o RUN do Studio (`dxRun`) e o depurador. */
import { services } from "./services";
import { dxRun } from "../features/stack";
import { startDebug, dbgStop, dbgActive, dbgHasTarget } from "../features/debug";

/** Ctrl+R / Ctrl+F5: «Run: Run Project». */
export function runProject(): void {
  const r = services.runner;
  if (r?.available()) void r.run();
  else dxRun();
}

/** F5: «Start Debugging» quando há o que depurar; senão, o RUN. */
export function runOrDebug(): void {
  const r = services.runner;
  if (!r?.available() || dbgActive() || dbgHasTarget()) void startDebug();
  else void r.run();
}

/** Shift+F5: pára a depuração, ou o que o RUN pôs a correr. */
export function stopRunOrDebug(): void {
  const r = services.runner;
  if (!dbgActive() && r?.running()) void r.stop();
  else void dbgStop();
}
