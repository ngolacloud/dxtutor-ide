// The project's harness caps Co-Dev's autonomy (`ceiling`): a saved mode above it falls to the ceiling, and the
// person is told — before, the fall was silent and Auto quietly ran as Assisted (2026-12-22).
import { expect, test } from "vitest";
import { agentStore } from "../src/app/store";
import { capModeToCeiling, HARN } from "../src/features/team";

test("a mode above the harness ceiling falls to it, with a notice that says why and what to do", () => {
  HARN.tpl = "pair";
  HARN.ceiling = "assist";
  agentStore.mode = "auto";
  const note = capModeToCeiling();
  expect(agentStore.mode).toBe("assist");
  expect(note).toMatch(/Pair programming/);
  expect(note).toMatch(/Cloud-native team/);
  // a mode that fits: nothing said, nothing changed
  expect(capModeToCeiling()).toBeNull();
  HARN.ceiling = "auto";
  agentStore.mode = "auto";
  expect(capModeToCeiling()).toBeNull();
  expect(agentStore.mode).toBe("auto");
});
