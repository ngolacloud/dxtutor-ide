// ADR-0010 C2: o agente escolhido para um papel falta ou precisa de entrar — a pessoa decide, nunca se troca calado.
import { expect, test } from "vitest";
import { makeRoleChoice } from "../src/features/codev/application/role-choice";
import { routedGateway, type AcpEngine } from "../src/features/codev/application/acp-engine";
import type { AgentGateway } from "../src/features/codev/application/ports";

const A = (id: string, here = true) => ({ id, label: id.toUpperCase(), command: here ? `/bin/${id}` : null, install: "x" });

function rig(o: { signed?: Record<string, boolean | null>; say?: (ids: string[]) => string | null; key?: boolean; agents?: ReturnType<typeof A>[] } = {}) {
  const log: string[] = [];
  const asked: { title: string; ids: string[]; details: (string | undefined)[] }[] = [];
  const choice = makeRoleChoice({
    agents: async () => o.agents ?? [A("claude"), A("codex", false), A("gemini"), A("opencode")],
    signedIn: async (id) => { if (o.signed && id in o.signed) return o.signed[id]; throw new Error("sem resposta"); },
    pick: async (title, items) => { const ids = items.map((i) => i.id); asked.push({ title, ids, details: items.map((i) => i.detail) }); return o.say?.(ids) ?? null; },
    signIn: async (id) => { log.push(`signIn ${id}`); },
    setup: () => { log.push("setup"); },
    keyReady: () => o.key ?? true,
    copy: (k, p) => `${k}${p?.label ? ` ${p.label}` : ""}${p?.role ? ` ${p.role}` : ""}`,
  });
  return { choice, log, asked };
}

test("um agente instalado começa sem perguntas, mesmo que não diga se a pessoa entrou", async () => {
  const r = rig({ signed: { claude: true } });
  expect(await r.choice.resolve("code", "claude")).toBe("claude");
  expect(await r.choice.resolve("plan", "gemini")).toBe("gemini");
  expect(r.asked).toEqual([]);
});

test("não instalado: instalar, os outros instalados (os que se sabe prontos primeiro, os que pedem a entrada fora) ou a chave", async () => {
  const r = rig({ signed: { claude: null, gemini: false, opencode: true }, say: () => "agent:opencode" });
  expect(await r.choice.resolve("issue", "codex")).toBe("opencode");
  expect(r.asked[0]).toEqual({ title: "altMissing CODEX altRole_issue", ids: ["fix", "agent:opencode", "agent:claude", "model"], details: ["altInstallD", "altReady", "altUnsure", "altModelD"] });
  expect(await rig({ say: () => "model" }).choice.resolve("review", "codex")).toBeNull();
  // sem chave configurada, o modelo não se oferece
  const k = rig({ key: false, agents: [A("codex", false)] });
  await expect(k.choice.resolve("code", "codex")).rejects.toThrow("altNothing");
  expect(k.asked[0].ids).toEqual(["fix"]);
});

test("instalar e entrar abrem o sítio certo e nada começa; fechar a lista também não", async () => {
  const i = rig({ say: () => "fix" });
  await expect(i.choice.resolve("code", "codex")).rejects.toThrow("altWaitInstall CODEX");
  expect(i.log).toEqual(["setup"]);
  const s = rig({ signed: { claude: false }, say: () => "fix" });
  await expect(s.choice.resolve("code", "claude")).rejects.toThrow("altWaitSignIn CLAUDE");
  expect(s.log).toEqual(["signIn claude"]);
  const c = rig();
  await expect(c.choice.resolve("code", "codex")).rejects.toThrow("altNothing CODEX");
  expect(c.log).toEqual([]);
});

const OPTS = { root: "/w", provider: "claude", model: "m", effort: "high", testCmd: null, lintCmd: null, mode: "assist" };
function routed(o: { choice: ReturnType<typeof rig>["choice"]; refuses?: string[] }) {
  const started: string[] = [];
  const acp = {
    owns: () => false,
    gateway: {
      start: async (x: { provider: string }) => {
        const id = x.provider.replace("acp:", "");
        started.push(id);
        if (o.refuses?.includes(id)) throw Object.assign(new Error("entra na conta"), { signIn: id });
        if (id === "boom") throw new Error("rebentou");
        return `codev-acp:${id}`;
      },
    },
  } as unknown as AcpEngine;
  const v2 = { available: () => true, start: async () => (started.push("v2"), "v2-1") } as unknown as AgentGateway;
  return { started, g: (engine: string | null) => routedGateway(v2, acp, () => engine, () => null, o.choice) };
}

test("um agente que só ao começar pede a entrada: pergunta-se, e os que já recusaram não voltam à lista", async () => {
  const r = rig({ say: (ids) => ids.find((i) => i.startsWith("agent:")) ?? "model" });
  const w = routed({ choice: r.choice, refuses: ["claude", "gemini", "opencode"] });
  expect(await w.g("claude").start(OPTS)).toBe("v2-1");
  expect(w.started).toEqual(["claude", "gemini", "opencode", "v2"]);
  expect(r.asked.map((a) => a.ids)).toEqual([["fix", "agent:gemini", "agent:opencode", "model"], ["fix", "agent:opencode", "model"], ["fix", "model"]]);
});

test("outro erro do arranque não abre a lista, e sem agente escolhido nada se pergunta", async () => {
  const r = rig({ agents: [A("boom")] });
  const w = routed({ choice: r.choice });
  await expect(w.g("boom").start(OPTS)).rejects.toThrow("rebentou");
  expect(await w.g(null).start(OPTS)).toBe("v2-1");
  // uma conversa guardada do agente v2 volta a ele, seja qual for o agente escolhido agora
  expect(await w.g("claude").start({ ...OPTS, resume: "20261229-1" })).toBe("v2-1");
  expect(r.asked).toEqual([]);
});
