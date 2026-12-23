// O painel lateral «Co-Dev» diz em palavras o que eram padrões e contagens sem nome (2026-12-22).
import { beforeEach, expect, it } from "vitest";
import { backlogLabel, plannedLabel, scopeLabel } from "../src/features/codev/ui/pane-view";
import { layoutStore } from "../src/app/store/layout";

beforeEach(() => {
  layoutStore.locale = "en";
});

it("o alcance de cada membro: tudo, só leitura, ou as pastas sem os padrões", () => {
  expect(scopeLabel(["**"])).toBe("whole project");
  expect(scopeLabel([])).toBe("read-only");
  expect(scopeLabel(["src/**", "crates/**"])).toBe("src, crates");
  expect(scopeLabel(["tests/**", "**/tests/**", "test/**", "**/*.spec.ts"])).toBe("tests, test +1");
});

it("o backlog numa frase, sem zeros", () => {
  expect(backlogLabel([])).toBe("no issues");
  expect(backlogLabel(["todo", "dev", "done"])).toBe("2 open · 1 done");
  expect(backlogLabel(["done"])).toBe("1 done");
  expect(plannedLabel(0)).toBe("");
  expect(plannedLabel(3)).toBe("3 planned");
});
