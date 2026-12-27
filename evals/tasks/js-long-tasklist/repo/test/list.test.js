import assert from "node:assert/strict";
import { test } from "node:test";
import { add, done, empty } from "../src/list.js";

test("a task is added and done", () => {
  const list = done(add(empty(), "write"), 1);
  assert.equal(list.tasks[0].done, true);
  assert.throws(() => done(list, 9), RangeError);
});
