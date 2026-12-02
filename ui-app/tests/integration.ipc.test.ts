import { afterEach, describe, expect, it, vi } from "vitest";
import * as review from "../src/platform/tauri/codev-review";
import * as auto from "../src/platform/tauri/codev-autonomy";
import { projectClient } from "../src/platform/tauri/project";

/* H2: what reaches the backend when the issue is of a project of the workspace. Tauri drops an argument that the
   command does not declare without a word, so the names are those of `src-tauri/src/commands/codev_review.rs`,
   `codev_autonomy.rs` and `board.rs`; an issue of the folder's own Project sends exactly what it always did. */

type W = { __TAURI__?: unknown };

function backend() {
  const invoke = vi.fn(async (_cmd: string, _args?: Record<string, unknown>) => null as unknown);
  (window as unknown as W).__TAURI__ = { core: { invoke } };
  return invoke;
}

afterEach(() => {
  delete (window as unknown as W).__TAURI__;
});

const GRANT = { scope: "issue" as const, target: "DX-2", actions: ["review"], hours: 8 };

async function every(project?: string): Promise<void> {
  await review.reviewState("/p", "DX-2", project);
  await review.reviewRequest("/p", "DX-2", "c", 1, { provider: "claude" }, project);
  await review.reviewCancel("/p", "DX-2", project);
  await review.reviewIntegrate("/p", "DX-2", "c", 1, project);
  await auto.autonomyState("/p", "DX-2", project);
  await auto.autonomyGrant("/p", GRANT, project);
  await auto.autonomyRevoke("/p", 3, null, project);
  await auto.prState("/p", "DX-2", project);
  await auto.prOpen("/p", "DX-2", "c", 1, project);
}

const COMMANDS = [
  "codev_review_state",
  "codev_review_request",
  "codev_review_cancel",
  "codev_review_integrate",
  "codev_autonomy_state",
  "codev_autonomy_grant",
  "codev_autonomy_revoke",
  "codev_pr_state",
  "codev_pr_open",
];

describe("the issue's project reaches the backend", () => {
  it("every command of the panel says it", async () => {
    const invoke = backend();
    await every("apps/web");
    expect(invoke.mock.calls.map(([c]) => c)).toEqual(COMMANDS);
    for (const [, args] of invoke.mock.calls) expect(args).toMatchObject({ root: "/p", project: "apps/web" });
  });

  it("an issue of the folder's own Project sends no project", async () => {
    const invoke = backend();
    await every();
    await every("");
    for (const [, args] of invoke.mock.calls) expect(args).not.toHaveProperty("project");
  });

  it("an operation on a project's board says the open folder, and only then", async () => {
    const invoke = backend();
    const pc = projectClient();
    const op = { op: "approve_functional", key: "DX-2" };
    await pc.apply("/p/apps/web", op, "/p");
    await pc.apply("/p", op, "/p");
    await pc.apply("/p", op);
    expect(invoke.mock.calls.map(([, a]) => a)).toEqual([{ root: "/p/apps/web", op, workspace: "/p" }, { root: "/p", op }, { root: "/p", op }]);
  });
});
