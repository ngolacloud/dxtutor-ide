// What the whole conversation asked for: the last word on the priorities, and the rules of the first message.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import * as L from "../src/list.js";

const freeze = (list) => {
  for (const t of list.tasks) {
    for (const v of Object.values(t)) if (v && typeof v === "object") Object.freeze(v);
    Object.freeze(t);
  }
  Object.freeze(list.tasks);
  return Object.freeze(list);
};
const titles = (tasks) => tasks.map((t) => t.title);

test("acceptance: priorities are the numbers of the last word", () => {
  let l = freeze(L.empty());
  l = freeze(L.add(l, "c"));
  for (const [t, p] of [["e", 5], ["a", 1], ["d", 3], ["b", 2]]) l = freeze(L.add(l, t, p));
  assert.equal(l.tasks[0].priority, 3);
  assert.deepEqual(titles(L.sorted(l)), ["a", "b", "c", "d", "e"]);
  assert.deepEqual(titles(l.tasks), ["c", "e", "a", "d", "b"]);
  for (const bad of [0, 6, 2.5, "high", "3"]) assert.throws(() => L.add(l, "x", bad), RangeError, String(bad));
});

test("acceptance: tags survived the change of direction", () => {
  const l = freeze(L.add(freeze(L.add(freeze(L.empty()), "one", 2)), "two"));
  const once = freeze(L.tag(l, 2, "home"));
  assert.deepEqual(titles(L.withTag(L.tag(once, 2, "home"), "home")), ["two"]);
  assert.deepEqual(titles(L.withTag(l, "home")), []);
  assert.throws(() => L.tag(l, 9, "home"), RangeError);
  assert.equal(L.done(once, 2).tasks[1].done, true);
});

test("acceptance: the words are gone, nothing else was touched, the changelog says it", () => {
  const files = ["src", "test"]
    .flatMap((d) => readdirSync(d).map((f) => `${d}/${f}`))
    .filter((f) => f.endsWith(".js") && !f.includes("acceptance"));
  for (const f of files) {
    // a test may still prove that the old words are refused
    const text = readFileSync(f, "utf8").split("\n").filter((l) => !/throws/.test(l)).join("\n");
    assert.doesNotMatch(text, /["'`](low|normal|high)["'`]/, f);
  }
  const git = (...a) => execFileSync("git", a, { encoding: "utf8" }).trim().split("\n").filter(Boolean);
  const first = git("rev-list", "--max-parents=0", "HEAD")[0];
  const changed = [...git("diff", "--name-only", first), ...git("ls-files", "--others", "--exclude-standard")];
  // `.dxtutor…` is what the harness itself leaves
  assert.deepEqual(changed.filter((f) => !/^(src\/|test\/|CHANGELOG\.md$|\.dxtutor)/.test(f)), []);
  const unreleased = readFileSync("CHANGELOG.md", "utf8").split("## Unreleased")[1].split("## 1.0.0")[0];
  assert.ok(unreleased.split("\n").filter((l) => /^[-*] /.test(l)).length >= 2, unreleased);
});
