/* ═══════════ feature `deploy` — as acções `deploy:*` no despachante partilhado (ADR-0004 U5). Cablagem pura. */
import { registerActions } from "../../../app/actions";
import type { Deploy } from "../application/deploy-service";

export function bindActions(d: Deploy): void {
  registerActions({
    "deploy:plan": { click: (c) => { void d.plan(c.on); } },
    "deploy:toggle": { click: (c) => d.toggle(c.on) },
    "deploy:waive": { click: (c) => { c.stop(); void d.waive(c.on); } },
    "deploy:unwaive": { click: (c) => { c.stop(); d.unwaive(c.on); } },
    "deploy:secret-check": { click: (c) => { c.stop(); void d.checkSecrets(); } },
    "deploy:rollout": { click: () => { void d.rollout(); } },
    /* the canary (NOTAS-r23 point 4): the strategy, the share, the period, and its four steps */
    "deploy:strategy": { click: (c) => { void d.setStrategy(c.on); } },
    "deploy:share": { click: (c) => { void d.setShare(c.on); } },
    "deploy:period": { click: (c) => { void d.setPeriod(c.on); } },
    "deploy:canary-start": { click: () => { void d.startCanary(); } },
    "deploy:canary-refresh": { click: () => { void d.refreshCanary(); } },
    "deploy:canary-waive": { click: (c) => { c.stop(); void d.waiveCanary(c.on); } },
    "deploy:canary-unwaive": { click: (c) => { c.stop(); d.unwaiveCanary(c.on); } },
    "deploy:promote": { click: () => { void d.promoteCanary(); } },
    "deploy:abort": { click: () => { void d.abortCanary(); } },
    /* the blue-green (ADR-0015) */
    "deploy:green-start": { click: () => { void d.startGreen(); } },
    "deploy:green-refresh": { click: () => { void d.refreshGreen(); } },
    "deploy:green-switch": { click: () => { void d.switchGreen(); } },
    "deploy:green-back": { click: () => { void d.backGreen(); } },
    "deploy:green-finish": { click: () => { void d.finishGreen(); } },
    "deploy:green-discard": { click: () => { void d.discardGreen(); } },
  });
}
