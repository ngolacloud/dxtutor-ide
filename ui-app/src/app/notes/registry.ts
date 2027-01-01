/* ═════════ notas para a documentação oficial — registo ═════════
   As features que já têm notas, pela ordem do documento. Uma feature nova (ou que passa a ter
   notas) acrescenta-se aqui com o seu `features/<f>/notes.ts`.

   `PENDING`: acções da barra do editor que ainda não têm nota. A lista só encolhe: o teste
   reprova uma acção nova da barra sem nota, e também uma acção que já tem nota mas continua aqui. */

import type { FeatureNotes } from "./types";
import { CODEREVIEW_NOTES } from "../../features/codereview/notes";
import { BOARD_NOTES } from "../../features/board/notes";
import { LSP_NOTES } from "../../features/lsp/notes";
import { EDITING_NOTES } from "../../features/editing/notes";
import { TESTING_NOTES } from "../../features/testing/notes";
import { CODEV_NOTES } from "../../features/codev/notes";
import { PROJECT_NOTES } from "../../features/project/notes";
import { OPS_NOTES, PLATFORM_NOTES } from "../../features/ops/notes";
import { VAULT_NOTES } from "../../features/vault/notes";
import { DEPLOY_NOTES } from "../../features/deploy/notes";
import { PROTECT_NOTES } from "../../features/protect/notes";
import { LEARN_NOTES } from "../../features/learn/notes";
import { INTEGRATION_NOTES } from "../../features/integration/notes";
import { NEWPROJECT_NOTES } from "../../features/newproject/notes";
import { RUNNER_NOTES } from "../../features/runner/notes";
import { TITLEBAR_NOTES } from "../../features/titlebar/notes";
import { LAYOUT_NOTES } from "../../features/layout/notes";
import { PANEL_NOTES } from "../../features/panel/notes";
import { EXPLORER_MENU_NOTES } from "../../features/explorer-menu/notes";
import { AGENTS_NOTES } from "../../features/agents/notes";
import { SESSIONS_NOTES } from "../../features/sessions/notes";
import { PREVIEW_NOTES } from "../../features/preview/notes";
import { QUOTA_NOTES } from "../../features/quota/notes";
import { UPDATE_NOTES } from "../../features/update/notes";
import { WORKTREES_NOTES } from "../../features/worktrees/notes";
import { INBOX_NOTES } from "../../features/inbox/notes";
import { SCHEDULES_NOTES } from "../../features/schedules/notes";
import { DEBUG_NOTES } from "../../features/debug/notes";
import { JUMP_NOTES } from "../../features/jump/notes";
import { COSTS_NOTES } from "../../features/costs/notes";
import { WORKFLOW_NOTES } from "../../features/workflow/notes";
import { HELP_NOTES } from "../../features/help/notes";

export const NOTES: FeatureNotes[] = [
  CODEV_NOTES, INTEGRATION_NOTES, CODEREVIEW_NOTES, BOARD_NOTES, PROJECT_NOTES, TESTING_NOTES, LSP_NOTES, EDITING_NOTES,
  /* r23 F4–F5 */
  PROTECT_NOTES, OPS_NOTES, PLATFORM_NOTES, VAULT_NOTES, DEPLOY_NOTES,
  LEARN_NOTES,
  NEWPROJECT_NOTES,
  RUNNER_NOTES,
  TITLEBAR_NOTES,
  LAYOUT_NOTES, PANEL_NOTES,
  EXPLORER_MENU_NOTES,
  AGENTS_NOTES,
  SESSIONS_NOTES,
  PREVIEW_NOTES,
  QUOTA_NOTES,
  UPDATE_NOTES,
  WORKTREES_NOTES,
  INBOX_NOTES,
  SCHEDULES_NOTES,
  WORKFLOW_NOTES,
  COSTS_NOTES,
  JUMP_NOTES,
  HELP_NOTES,
  DEBUG_NOTES,
];

export const PENDING: string[] = ["tabs:startDebug"];
