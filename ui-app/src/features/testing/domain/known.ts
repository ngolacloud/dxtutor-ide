/* ═══════════ feature `testing` — domain: os testes conhecidos, com o último resultado (ADR-0018 G1) ═══════════
   Junta o que o pane descobriu (`list_tests`) com os resultados dos runners e da corrida ao vivo, um por teste: é o que
   a menção «@test» do Co-Dev lista. PURO: sem DOM, sem `window`, sem Tauri. */

import type { LiveCase } from "./live";
import { testKey } from "./results";
import type { TestItem, TestRunReport, TestState } from "./types";

export interface KnownTest {
  name: string;
  file: string | null;
  line: number | null;
  status: "passed" | "failed" | "skipped" | "idle";
  output: string;
}

const LIVE: Record<string, KnownTest["status"]> = { pass: "passed", fail: "failed", skip: "skipped" };

export function knownTests(items: TestItem[], states: Record<string, TestState>, reports: TestRunReport[], live: LiveCase[]): KnownTest[] {
  const out: KnownTest[] = items.map((t) => {
    const s = states[testKey(t)];
    const status = s?.status === "passed" || s?.status === "failed" ? s.status : t.ignored || s?.status === "ignored" ? "skipped" : "idle";
    return { name: t.path || t.name, file: t.file, line: t.line, status, output: s?.output ?? "" };
  });
  const put = (r: KnownTest): void => {
    // `crate::tests::falha` de um runner é o `tests::falha` descoberto; dois com o mesmo nome ficam pelo ficheiro
    const same = out.filter((o) => (o.name === r.name || r.name.endsWith(`::${o.name}`)) && (!r.file || !o.file || o.file === r.file));
    if (same.length !== 1) out.push(r);
    else Object.assign(same[0], { status: r.status, output: r.output || same[0].output });
  };
  for (const rep of reports) for (const c of rep.results) put({ name: c.name, file: c.file, line: null, status: c.status, output: [c.message, c.output].filter(Boolean).join("\n") });
  for (const c of live) if (LIVE[c.status]) put({ name: c.name, file: c.spot?.file ?? null, line: c.spot?.line ?? null, status: LIVE[c.status], output: c.detail.join("\n") });
  return out;
}
