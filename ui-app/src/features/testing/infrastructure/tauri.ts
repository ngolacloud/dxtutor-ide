/* ═════════ feature `testing` — adaptador Tauri (ADR-0006, R2a) ═════════
   Implementa a porta `TestsPort` sobre o cliente IPC tipado (`platform/tauri/core`):
   `list_tests`, `run_test`, `run_all_tests` (src-tauri/src/commands/tests.rs). Não toca
   em `window` (o cliente tipado é que o faz, fora da subárvore). */

import { invoke, listen, type Invoker } from "../../../platform/tauri/core";
import { venvPrograms } from "../domain/python";
import type { ResultsPort, RunnersPort, TestsPort } from "../application/ports";
import type { Runner, TestHistory, TestItem, TestRun, TestRunReport } from "../domain/types";

export const tauriTests = (inv: Invoker = invoke): TestsPort => ({
  list: (root) => inv<TestItem[]>("list_tests", { root }),
  run: (root, path, lang) => inv<TestRun>("run_test", { root, path, lang }),
  runAll: (root) => inv<TestRun>("run_all_tests", { root }),
});

/** A6: `test_runners`, `test_run` (âmbito todos / um teste / afectados) e `test_history`. */
export const tauriRunners = (inv: Invoker = invoke): RunnersPort => ({
  runners: (root) => inv<Runner[]>("test_runners", { root }),
  run: (root, runner, scope) => inv<TestRunReport>("test_run", { root, runner, scope }),
  history: (root) => inv<TestHistory>("test_history", { root }),
  artifact: (root, path) => inv<string>("test_artifact", { root, path }),
  watch: (root, on) => inv<unknown>("test_watch", { root, on }),
});

/** r23 F3: `test_results_record` (board.rs) — o commit é decidido no backend. */
export const tauriResults = (inv: Invoker = invoke): ResultsPort => ({
  record: (root, run) => inv<boolean>("test_results_record", { root, run }),
});

/** O interpretador do ambiente virtual da pasta, relativo a ela (`null` sem nenhum). Só lista a pasta: nada corre. A página
 *  não o vê nos ficheiros carregados, e ele pode nascer com a pasta já aberta: pergunta-se ao disco em cada corrida. */
export async function venvPython(root: string, os: string, inv: Invoker = invoke): Promise<string | null> {
  const sep = os === "windows" ? "\\" : "/";
  for (const { dir, program } of venvPrograms(os)) {
    const entries = await inv<{ name: string }[]>("list_dir", { path: `${root}${sep}${dir}` }).catch(() => []);
    if (entries.some((e) => e.name === program)) return `${dir}${sep}${program}`;
  }
  return null;
}

/** Os ficheiros que mudaram no disco, com o «Watch» ligado (`test_watch`). */
export const listenChanged = (f: (root: string, files: string[]) => void): Promise<() => void> =>
  listen("tests://changed", (p) => {
    const { root, files } = (p ?? {}) as { root?: unknown; files?: unknown };
    if (typeof root === "string" && Array.isArray(files)) f(root, files.filter((x): x is string => typeof x === "string"));
  });

/** Abre um vídeo de um teste no programa do sistema. No Windows sem o `cmd`: a shell leria um `&` do caminho. */
export function openInSystem(path: string, os: string, inv: Invoker = invoke): void {
  if (!/\.(webm|mp4)$/.test(path)) return;
  const [program, args]: [string, string[]] =
    os === "windows" ? ["rundll32", ["url.dll,FileProtocolHandler", path]] : os === "macos" ? ["open", [path]] : ["xdg-open", [path]];
  void inv<unknown>("exec", { program, args, cwd: null, env: null, stdin: null, timeoutMs: 15000 }).catch(() => undefined);
}
