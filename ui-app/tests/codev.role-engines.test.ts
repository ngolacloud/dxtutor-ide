// ADR-0010 G1: quem faz cada papel do Co-Dev — o domínio (o papel de um arranque e o motor dele) e as linhas das
// Definições. O encaminhamento em si está em codev.acp-engine.test.ts.
import { test, expect } from "vitest";
import { engineForRole, parsePlanChoice, PLAN_MODEL, PLAN_SAME, reviewerAgent, roleOf } from "../src/features/codev/domain/role-engines";
import { acpSettingsHtml } from "../src/features/codev/ui/acp-engine-view";
import { CODEV_ACP_MESSAGES, type CodevAcpKey } from "../src/features/codev/ui/acp-engine-messages";

test("o papel de um arranque: o /plano e o modo Plano são do Planner; o resto, do Coder", () => {
  expect(roleOf({ mode: "assist" })).toBe("code");
  expect(roleOf({ mode: "assist", planning: true })).toBe("plan");
  expect(roleOf({ mode: "plan" })).toBe("plan");
  expect(roleOf({})).toBe("code");
});

test("o motor de cada papel: o Coder é o do chip; o Planner o mesmo, o modelo com chave ou um agente", () => {
  expect(engineForRole("code", "gemini-cli", "claude-code")).toBe("gemini-cli");
  expect(engineForRole("code", null, "claude-code")).toBeNull();
  expect(engineForRole("plan", "gemini-cli", PLAN_SAME)).toBe("gemini-cli");
  expect(engineForRole("plan", "gemini-cli", PLAN_MODEL)).toBeNull();
  expect(engineForRole("plan", null, "claude-code")).toBe("claude-code");
  // ADR-0010 C2: um que falte continua a ser o escolhido — quem decide a alternativa é a pessoa (codev.role-choice)
  expect(engineForRole("plan", "gemini-cli", "codex-cli")).toBe("codex-cli");
});

test("a escolha guardada do Planner valida-se: o que não é uma das formas vale «o mesmo da conversa»", () => {
  expect(parsePlanChoice(null)).toBe(PLAN_SAME);
  expect(parsePlanChoice(" model ")).toBe(PLAN_MODEL);
  expect(parsePlanChoice("claude-code")).toBe("claude-code");
  for (const odd of ["Claude Code", "../x", "-a", "a".repeat(70), '"><b>']) expect(parsePlanChoice(odd)).toBe(PLAN_SAME);
});

const t = (k: CodevAcpKey, p?: Record<string, string | number>) =>
  Object.entries(p ?? {}).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), CODEV_ACP_MESSAGES.en[k]);

test("as Definições: «Quem faz cada papel» só com o interruptor ligado e agentes instalados, com a escolha marcada", () => {
  const agents = [
    { id: "claude-code", label: "Claude Code" },
    { id: "gemini-cli", label: "Gemini CLI" },
  ];
  const roles = { code: "", plan: "claude-code" };
  expect(acpSettingsHtml(t, false, agents, roles)).not.toContain("engine-role-plan");
  expect(acpSettingsHtml(t, true, [], { code: "", plan: "" })).not.toContain("engine-role-plan");
  expect(acpSettingsHtml(t, true, null, roles)).not.toContain("engine-role-plan");
  const html = acpSettingsHtml(t, true, agents, roles);
  const doc = new DOMParser().parseFromString(html, "text/html");
  const code = doc.querySelector<HTMLSelectElement>('[data-action="engine-role-code"]')!;
  const plan = doc.querySelector<HTMLSelectElement>('[data-action="engine-role-plan"]')!;
  expect([...code.options].map((o) => o.value)).toEqual(["", "claude-code", "gemini-cli"]);
  expect([...plan.options].map((o) => o.value)).toEqual(["", "model", "claude-code", "gemini-cli"]);
  expect(code.value).toBe("");
  expect(plan.value).toBe("claude-code");
  expect(doc.body.textContent).toContain("Who does each role");
  expect(doc.body.textContent).toContain("/backlog, /project, /debug, /pricing and the reviews the autonomy asks for");
  expect(doc.body.textContent).toContain("Installed: Claude Code, Gemini CLI");
});

test("ADR-0010 G2a: o papel Issues — só um agente escolhido para ele; senão o modelo com chave", () => {
  expect(roleOf({ issue: true, planning: true })).toBe("issue");
  expect(engineForRole("issue", "gemini-cli", PLAN_SAME)).toBeNull(); // o Coder não decide as issues
  expect(engineForRole("issue", null, PLAN_SAME, "claude-code")).toBe("claude-code");
  expect(engineForRole("issue", null, PLAN_SAME, PLAN_MODEL)).toBeNull();
});

test("ADR-0010 G2a: a linha das Issues nas Definições, com o modelo com chave por omissão", () => {
  const agents = [{ id: "claude-code", label: "Claude Code" }];
  const doc = new DOMParser().parseFromString(acpSettingsHtml(t, true, agents, { code: "", plan: "", issue: "claude-code" }), "text/html");
  const issue = doc.querySelector<HTMLSelectElement>('[data-action="engine-role-issue"]')!;
  expect([...issue.options].map((o) => o.value)).toEqual(["", "claude-code"]);
  expect(issue.value).toBe("claude-code");
  const none = new DOMParser().parseFromString(acpSettingsHtml(t, true, agents, { code: "", plan: "" }), "text/html");
  expect(none.querySelector<HTMLSelectElement>('[data-action="engine-role-issue"]')!.value).toBe("");
});

test("ADR-0010 G2c: o papel Revisor — só um agente escolhido para ele e ainda instalado; senão o modelo com chave", () => {
  const installed = (id: string) => id === "claude-code";
  expect(reviewerAgent("claude-code", installed)).toBe("claude-code");
  expect(reviewerAgent("gemini-cli", installed)).toBeNull();
  expect(reviewerAgent("", installed)).toBeNull();
  expect(reviewerAgent(PLAN_MODEL, installed)).toBeNull();
  const html = acpSettingsHtml(t, true, [{ id: "claude-code", label: "Claude Code" }], { code: "", plan: "", review: "claude-code" });
  const doc = new DOMParser().parseFromString(html, "text/html");
  const review = doc.querySelector<HTMLSelectElement>('[data-action="engine-role-review"]')!;
  expect([...review.options].map((o) => o.value)).toEqual(["", "claude-code"]);
  expect(review.value).toBe("claude-code");
  expect(doc.body.textContent).toContain("Reviewer · the review before integrating");
});

test("ADR-0010 C2: cada agente diz o que lhe falta; uma escolha que já não está instalada continua à vista, com o aviso", () => {
  const agents = [{ id: "claude-code", label: "Claude Code", state: "ready" }, { id: "opencode", label: "OpenCode", state: "signIn" }, { id: "codex-cli", label: "Codex CLI", missing: true }];
  const parse = (a: typeof agents, roles: Parameters<typeof acpSettingsHtml>[3]) => new DOMParser().parseFromString(acpSettingsHtml(t, true, a, roles), "text/html");
  const doc = parse(agents, { code: "opencode", plan: "codex-cli" });
  const code = doc.querySelector<HTMLSelectElement>('[data-action="engine-role-code"]')!, plan = doc.querySelector<HTMLSelectElement>('[data-action="engine-role-plan"]')!;
  expect([...code.options].map((o) => o.textContent)).toEqual(["The model of the chip (API key)", "Claude Code", "OpenCode — sign-in needed"]);
  expect([plan.value, plan.selectedOptions[0].textContent]).toEqual(["codex-cli", "Codex CLI — not installed"]);
  expect(doc.body.textContent).toContain("OpenCode needs you to sign in");
  expect(doc.body.textContent).toContain("Codex CLI is not installed");
  expect(doc.body.textContent).toContain("Installed: Claude Code, OpenCode");
  // sem nenhum instalado, só há papéis se um deles ficou por resolver
  expect(parse([agents[2]], { code: "codex-cli", plan: "" }).querySelector('[data-action="engine-role-code"]')).not.toBeNull();
  expect(parse([agents[2]], { code: "", plan: "model" }).querySelector('[data-action="engine-role-code"]')).toBeNull();
});
