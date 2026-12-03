// O exercício de escrever um programa linha a linha: só contam as linhas com texto, pela ordem, sem a indentação.
import { describe, expect, it } from "vitest";
import { drillState } from "../src/features/learn/domain/drill";

const HELLO = ["package main", "", "import \"fmt\"", "", "func main() {", "\tfmt.Println(\"Hello, Go!\")", "}"];

describe("drillState", () => {
  it("the blank lines of the target do not count and have no number", () => {
    const d = drillState(HELLO, "");
    expect(d.total).toBe(5);
    expect(d.num).toEqual([1, 0, 2, 0, 3, 4, 5]);
    expect(d.blank).toEqual([false, true, false, true, false, false, false]);
    expect(d.cur).toBe(0);
  });

  it("an extra blank line does not push the lines after it out of place (the screenshot of 2026-12-02)", () => {
    const typed = "package main\n\nimport \"fmt\"\n\n\nfunc main() {\n    fmt.Println(\"Hello, Go!\")\n}";
    const d = drillState(HELLO, typed);
    expect(d.n).toBe(5);
    expect(d.all).toBe(true);
    expect(d.cur).toBe(-1);
  });

  it("the indentation is not the exercise: 4 spaces from the editor's Tab match Go's tab", () => {
    expect(drillState(["\tx := 1"], "    x := 1").all).toBe(true);
    expect(drillState(["x := 1"], "x := 1   ").all).toBe(true);
  });

  it("stops at the first line that does not match; what comes after it does not count", () => {
    const d = drillState(HELLO, "package main\nimport \"fmt\"\nfunc main() {\nfmt.Println(\"Hello\")\n}");
    expect(d.n).toBe(3);
    expect(d.cur).toBe(5);
    expect(d.ok).toEqual([true, true, true, true, true, false, false]);
    expect(d.all).toBe(false);
  });

  it("a blank line of the target is done once the lines before it are", () => {
    const d = drillState(HELLO, "package main");
    expect(d.ok.slice(0, 3)).toEqual([true, true, false]);
  });

  it("something extra after the last line is not finished", () => {
    expect(drillState(["a", "b"], "a\nb\nc").all).toBe(false);
    expect(drillState(["a", "b"], "a\nb\n\n").all).toBe(true);
  });
});
