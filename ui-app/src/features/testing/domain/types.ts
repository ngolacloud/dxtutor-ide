/* ═══════════ feature `testing` — domain: tipos (ADR-0006, R2a) ═══════════
   Formas puras do pane «Testing». Espelham os contratos do backend (`tutor_eval::testnav`,
   comandos `list_tests`/`run_test`/`run_all_tests`) e o estado de cada teste na vista.
   PURO: sem DOM, sem `window`, sem Tauri. */

/** Um teste descoberto (`testnav::TestItem`, camelCase). `path` é como o runner o
 *  endereça (Rust: caminho com módulos, p.ex. `tests::falha`; Go/Python: o nome). */
export interface TestItem {
  name: string;
  path: string;
  file: string;
  line: number;
  ignored: boolean;
  lang: string;
}

/** O resultado de uma corrida (`testnav::TestRun`): `ran` é falso quando não chegou a
 *  correr (timeout, falha a lançar, suíte inexistente). */
export interface TestRun {
  ran: boolean;
  passed: boolean;
  output: string;
}

/** O estado de um teste na vista. `idle` = ainda sem resultado (ou desconhecido). */
export type TestStatus = "idle" | "running" | "passed" | "failed" | "ignored";

export interface TestState {
  status: TestStatus;
  /** Saída da última corrida individual deste teste (run_test). */
  output?: string;
}

/** Os testes de um ficheiro, pela ordem da descoberta. */
export interface FileGroup {
  file: string;
  items: TestItem[];
}

export interface Counts {
  passed: number;
  failed: number;
  ignored: number;
  total: number;
}

/* ── A6 (docs/v2/UI-AUDIT.md item 3): os runners reais, o resultado de cada teste e o histórico ──
   Espelham `tutor_eval::testrun` (`test_runners`, `test_run`) e `tutor_board::project::testhist`
   (`test_history`), serde camelCase. */

export type RunnerKind = "cargo" | "go" | "pytest" | "unittest" | "vitest" | "jest" | "maven" | "gradle" | "k6" | "playwright";

/** Um runner que o projecto tem de facto (`testrun::Runner`); `id` = `<kind>:<pasta>`. */
export interface Runner {
  id: string;
  kind: RunnerKind;
  dir: string;
  command: string;
  available: boolean;
  /** porque não está disponível (a ferramenta não está instalada…) */
  reason: string;
  /** porque não mede a cobertura; vazio quando mede (ausente: backend sem cobertura) */
  coverageMissing?: string;
  /** tem benchmarks (`test_run` com `bench`) */
  benches?: boolean;
  /** os endereços que um script do k6 põe sob carga */
  addresses?: string[];
  /** as etiquetas (Playwright) ou os marcadores declarados (pytest) por que se escolhem os testes */
  tags?: string[];
}

export type CaseStatus = "passed" | "failed" | "skipped";

/** O resultado de um teste (`testrun::CaseResult`); `id` é estável entre corridas. */
export interface CaseResult {
  id: string;
  name: string;
  suite: string;
  file: string | null;
  status: CaseStatus;
  durationMs: number | null;
  message: string | null;
  output: string | null;
  /** a linha onde o teste começa, quando o runner a diz */
  line?: number | null;
  /** as capturas, os vídeos e os rastos que deixou */
  artifacts?: Artifact[];
}

/** Um ficheiro que um teste deixou (`testrun::Artifact`), com o caminho relativo à pasta. */
export interface Artifact {
  name: string;
  path: string;
  kind: "image" | "video" | "trace" | "other";
}

/** O que correr (`testrun::Scope`): `changed` com `files` vazio = o que o git vê alterado. */
export type TestScope = { kind: "all" } | { kind: "case"; name: string } | { kind: "changed"; files: string[] } | { kind: "coverage" } | { kind: "bench" } | { kind: "tag"; name: string };

/** Um benchmark medido (`testrun::Bench`): tempos em nanossegundos; `change` = % contra a corrida anterior, pela ferramenta. */
export interface Bench {
  name: string;
  suite: string;
  ns: number;
  low: number | null;
  high: number | null;
  p95: number | null;
  bytes: number | null;
  allocs: number | null;
  change: number | null;
}

/** A cobertura de um ficheiro (`testrun::FileCoverage`): `missed` = as linhas (primeira, última) que nenhum teste correu. */
export interface FileCoverage {
  file: string;
  covered: number;
  total: number;
  missed: Array<[number, number]>;
}

/** O que uma corrida cobriu (`testrun::Coverage`), os ficheiros menos cobertos primeiro. */
export interface Coverage {
  unit: "lines" | "statements";
  covered: number;
  total: number;
  files: FileCoverage[];
}

/** Uma corrida de um runner (`testrun::TestRunReport`). */
export interface TestRunReport {
  runner: string;
  kind: RunnerKind;
  command: string;
  ran: boolean;
  ok: boolean;
  durationMs: number;
  results: CaseResult[];
  output: string;
  /** o que a corrida não conseguiu fazer (timeout, nada a ver com os ficheiros alterados…) */
  note: string;
  /** só numa corrida com cobertura cujo relatório se leu */
  coverage?: Coverage | null;
  /** só numa corrida de benchmarks */
  benches?: Bench[];
}

/** Uma corrida guardada (`testhist::RunRow`); a lista vem da mais recente para a mais antiga. */
export interface RunRow {
  id: number;
  at: number;
  runner: string;
  command: string;
  scope: string;
  ok: boolean;
  durationMs: number;
  passed: number;
  failed: number;
  skipped: number;
}

/** Os resultados recentes de um teste (`testhist::CaseStat`); `recent` = letras p/f/s, a mais recente primeiro. */
export interface CaseStat {
  caseId: string;
  name: string;
  suite: string;
  recent: string;
  last: string;
  flips: number;
  flaky: boolean;
  avgMs: number | null;
  lastMessage: string | null;
}

export interface TestHistory {
  runs: RunRow[];
  cases: CaseStat[];
}

/** O contexto que um pedido ao Co-Dev leva (a forma do `codev.ask`, sem depender da feature Co-Dev). */
export interface AskContext {
  kind: "test" | "file";
  label: string;
  text: string;
  path?: string;
}
