/* ═════════ cliente IPC: a app (informação e auto-teste) — ADR-0004, U2 ═════════
   Contratos de `app_info` e `selftest_report` (src-tauri/src/bridge.rs). */
import type { LocaleId } from "../../app/i18n";
import { invoke, type Invoker } from "./core";

export interface AppInfo {
  version?: string;
  os?: string;
  home?: string;
  configDir?: string;
  openAtStart?: string;
  selftest?: string;
  /** `DXTUTOR_SELFTEST_ONLY`: só estes passos do auto-teste (vírgulas) */
  selftestOnly?: string;
  /** the window of this run was never shown (`DXTUTOR_SELFTEST_UNSEEN`, the «pageAwake» step) */
  selftestUnseen?: boolean;
  pairtest?: string;
  /** «ephemeral»: this run's web storage lives in memory only (the self-test); «persistent» otherwise */
  webStore?: "ephemeral" | "persistent";
  /** the local data folder (the Project base `board.sqlite3`, the worktrees…) */
  dataDir?: string;
  /** the OS keychain service of the keys and tokens: `dxtutor`, or the self-test's own (`DXTUTOR_KEYCHAIN_SERVICE`) */
  keychainService?: string;
  /** this process's HOME is the self-test run's own (`DXTUTOR_SELFTEST_HOME`), not the person's */
  homeFromEnv?: boolean;
  /** `DXTUTOR_PROVIDERS_CONFIG` replaced `~/.config/dxtutor/providers.json` */
  providersConfigFromEnv?: boolean;
  /** `DXTUTOR_CONFIG_DIR` chose `configDir` (the self-test's own folder), not the app's default */
  configDirFromEnv?: boolean;
  /** `DXTUTOR_DATA_DIR` chose it (the self-test's own folder), not the app's default */
  dataDirFromEnv?: boolean;
}

export const appClient = (inv: Invoker = invoke) => ({
  info: (): Promise<AppInfo> => inv<AppInfo>("app_info"),
  /** A língua do que o backend diz à pessoa (ADR-0023). */
  setLanguage: (lang: LocaleId): Promise<void> => inv<void>("ui_language_set", { lang }),
  /** Grava o relatório do auto-teste (`--selftest` / `--pairtest`). */
  selftestReport: (report: unknown): Promise<void> => inv<void>("selftest_report", { report }),
});

export type AppClient = ReturnType<typeof appClient>;
