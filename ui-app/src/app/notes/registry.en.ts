/* ═════════ as notas em inglês — registo ═════════
   O par de `registry.ts`, pela mesma ordem: é o que a ajuda da app mostra com a interface em inglês. O
   `tests/notes.docs.test.ts` reprova uma feature que esteja num registo e não no outro. */

import type { FeatureText } from "./types";
import { CODEREVIEW_NOTES_EN } from "../../features/codereview/notes.en";
import { BOARD_NOTES_EN } from "../../features/board/notes.en";
import { LSP_NOTES_EN } from "../../features/lsp/notes.en";
import { EDITING_NOTES_EN } from "../../features/editing/notes.en";
import { TESTING_NOTES_EN } from "../../features/testing/notes.en";
import { CODEV_NOTES_EN } from "../../features/codev/notes.en";
import { PROJECT_NOTES_EN } from "../../features/project/notes.en";
import { OPS_NOTES_EN, PLATFORM_NOTES_EN } from "../../features/ops/notes.en";
import { VAULT_NOTES_EN } from "../../features/vault/notes.en";
import { DEPLOY_NOTES_EN } from "../../features/deploy/notes.en";
import { PROTECT_NOTES_EN } from "../../features/protect/notes.en";
import { LEARN_NOTES_EN } from "../../features/learn/notes.en";
import { INTEGRATION_NOTES_EN } from "../../features/integration/notes.en";
import { NEWPROJECT_NOTES_EN } from "../../features/newproject/notes.en";
import { RUNNER_NOTES_EN } from "../../features/runner/notes.en";
import { TITLEBAR_NOTES_EN } from "../../features/titlebar/notes.en";
import { LAYOUT_NOTES_EN } from "../../features/layout/notes.en";
import { PANEL_NOTES_EN } from "../../features/panel/notes.en";
import { EXPLORER_MENU_NOTES_EN } from "../../features/explorer-menu/notes.en";
import { AGENTS_NOTES_EN } from "../../features/agents/notes.en";
import { SESSIONS_NOTES_EN } from "../../features/sessions/notes.en";
import { PREVIEW_NOTES_EN } from "../../features/preview/notes.en";
import { QUOTA_NOTES_EN } from "../../features/quota/notes.en";
import { UPDATE_NOTES_EN } from "../../features/update/notes.en";
import { WORKTREES_NOTES_EN } from "../../features/worktrees/notes.en";
import { INBOX_NOTES_EN } from "../../features/inbox/notes.en";
import { SCHEDULES_NOTES_EN } from "../../features/schedules/notes.en";
import { DEBUG_NOTES_EN } from "../../features/debug/notes.en";
import { JUMP_NOTES_EN } from "../../features/jump/notes.en";
import { COSTS_NOTES_EN } from "../../features/costs/notes.en";
import { WORKFLOW_NOTES_EN } from "../../features/workflow/notes.en";
import { HELP_NOTES_EN } from "../../features/help/notes.en";

export const NOTES_EN: FeatureText[] = [
  CODEV_NOTES_EN,
  INTEGRATION_NOTES_EN,
  CODEREVIEW_NOTES_EN,
  BOARD_NOTES_EN,
  PROJECT_NOTES_EN,
  TESTING_NOTES_EN,
  LSP_NOTES_EN,
  EDITING_NOTES_EN,
  PROTECT_NOTES_EN,
  OPS_NOTES_EN,
  PLATFORM_NOTES_EN,
  VAULT_NOTES_EN,
  DEPLOY_NOTES_EN,
  LEARN_NOTES_EN,
  NEWPROJECT_NOTES_EN,
  RUNNER_NOTES_EN,
  TITLEBAR_NOTES_EN,
  LAYOUT_NOTES_EN, PANEL_NOTES_EN,
  EXPLORER_MENU_NOTES_EN,
  AGENTS_NOTES_EN,
  SESSIONS_NOTES_EN,
  PREVIEW_NOTES_EN,
  QUOTA_NOTES_EN,
  UPDATE_NOTES_EN,
  WORKTREES_NOTES_EN,
  INBOX_NOTES_EN,
  SCHEDULES_NOTES_EN,
  WORKFLOW_NOTES_EN,
  COSTS_NOTES_EN,
  JUMP_NOTES_EN,
  HELP_NOTES_EN,
  DEBUG_NOTES_EN,
];
