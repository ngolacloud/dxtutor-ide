/* ═════════ Co-Dev — vista: o arranque do projecto (ADR-0024 N5) ═════════
   O cartão das cinco condições, no lugar da proposta de fase: o que já está, a primeira que falta e os botões que a
   resolvem (`data-action="project-start"`, a acção em `data-on`). */

import { esc } from "../../../core";
import { card } from "./chat-view";
import { START_STEPS, startActions, type FromTemplate, type Start, type StartCheck } from "../domain/start";
import type { CODEV_START_MESSAGES } from "./start-messages";

type Key = keyof (typeof CODEV_START_MESSAGES)["en"];
type T = (k: Key, p?: Record<string, string | number>) => string;

const commands = (c: readonly StartCheck[]): string => c.map((x) => x.command).join(" · ");
const LABEL = { accept: "accept", propose: "propose", template: "template", issue: "issue", work: "work", checks: "checksDo", commit: "commitDo", run: "run", again: "again" } as const;

export function startHtml(t: T, s: Start, busy: "template" | "run" | null = null): string {
  const first = s.missing[0];
  const rows = START_STEPS.map((k) => {
    const ok = !s.missing.includes(k);
    return `<li${ok ? ' class="u-muted"' : ""}><span aria-hidden="true">${ok ? "✓" : "○"}</span> ${esc(t(k))} <span class="u-muted">(${esc(t(ok ? "done" : "todo"))})</span></li>`;
  }).join("");
  const how =
    first === "stack" ? t("stackHow")
    : first === "skeleton" ? t("skeletonHow")
    : first === "checks" ? (s.checks.length ? t("checksHow", { list: commands(s.checks) }) : t("checksNone"))
    : first === "commit" ? t("commitHow")
    : t("passedHow", { list: commands(s.checks) });
  const failed = first === "passed" && s.failed ? `<div class="u-mt4">${esc(t("failed", { name: s.failed.name }))}</div><pre>${esc(s.failed.tail)}</pre>` : "";
  const rules = s.rules ? "" : `<div class="u-muted u-mt4">${esc(t("noRules"))}</div>`;
  const buttons = busy
    ? `<div class="u-mt8" role="status">${esc(t(busy === "run" ? "busyRun" : "busyTemplate"))}</div>`
    : `<div class="u-mt8">${[...startActions(s), { act: "again" as const, arg: "", label: "" }]
        .map((a, n) => `<button class="mini${n ? "" : " pri"}" data-action="project-start" data-on="${esc(a.arg ? `${a.act}:${a.arg}` : a.act)}">${esc(t(LABEL[a.act], { what: a.label }))}</button>`)
        .join(" ")}</div>`;
  return `${esc(t("lede"))}<ul class="cdv-start">${rows}</ul><div>${esc(how)}</div>${failed}${rules}${buttons}`;
}

/** Sai com a proposta de fase (`clearPhase`): é o mesmo lugar. */
export function showStart(t: T, s: Start, busy: "template" | "run" | null): void {
  card(t("speaker"), startHtml(t, s, busy)).el.classList.add("cdv-phase");
}

const some = (t: T, v: readonly string[], max = 12): string[] => (v.length > max ? [...v.slice(0, max), t("more", { n: v.length - max })] : [...v]);
const checksList = (t: T, c: readonly StartCheck[], note: string) => ({ heading: t("checksHeading"), items: c.map((x) => `${x.name}: ${x.command}`), note });

/** O que o diálogo partilhado mostra antes de cada acção. */
export const startAsks = (t: T) => ({
  accept: (path: string) => ({ title: t("askAccept"), command: t("askAcceptCmd", { path }) }),
  template: (name: string, f: FromTemplate) => ({
    title: t("askTemplate", { name }),
    command: [t("askTemplateCmd", { n: f.writes.length }), ...(f.install ? [f.install] : [])].join("\n"),
    list: {
      heading: t("askTemplateWrites", { n: f.writes.length }),
      items: some(t, f.writes),
      note: f.keeps.length ? t("askTemplateKeeps", { list: some(t, f.keeps).join(", ") }) : t("askTemplateNone"),
    },
  }),
  checks: (c: StartCheck[]) => ({ title: t("askChecks"), command: c.map((x) => x.command).join("\n"), list: checksList(t, c, t("askChecksNote")) }),
  run: (c: StartCheck[]) => ({ title: t("askRun"), command: c.map((x) => x.command).join("\n"), list: checksList(t, c, t("askRunNote")) }),
});
