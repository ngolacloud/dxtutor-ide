// «Agentes: custo e qualidade»: quem lidera (e quando ainda não se pode dizer), a vista em cada estado, e a leitura
// que não deixa uma resposta antiga substituir a do último período pedido. E os preços iguais nas duas tabelas.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { fmtUsd, leaders, type AgentCost, type AgentCosts } from "../src/features/costs/domain/costs";
import { makeCosts, type CostsState } from "../src/features/costs/application/costs-service";
import { renderCosts } from "../src/features/costs/ui/view";
import { COSTS_MESSAGES } from "../src/features/costs/ui/messages";
import { translator } from "../src/app/i18n";
import { PRICES } from "../src/features/codev/domain/pricing";

const row = (o: Partial<AgentCost>): AgentCost => ({ agent: "co-dev", model: "m", turns: 6, tokensIn: 10, tokensOut: 5, cacheRead: 80, cacheWrite: 5, costUsd: 1, unpriced: 0, judged: 6, firstTime: 6, firstTimePct: 100, costPerGood: 0.2, rejected: 0, repairs: 0, failed: 0, undone: 0, cachePct: 84, enough: true, ...o });
const data = (o: Partial<AgentCosts>): AgentCosts => ({ since: 0, first: 1, minJudged: 5, rows: [], days: [], advice: [], ...o });
const state = (o: Partial<CostsState>): CostsState => ({ period: 30, loading: false, error: null, folder: true, data: null, ...o });
const deps = { t: translator(COSTS_MESSAGES), name: (a: string) => (a === "co-dev" ? "Co-Dev" : a), date: () => "1 Jan" };
const html = (s: CostsState, desktop = true): HTMLElement => { const d = document.createElement("div"); d.innerHTML = renderCosts(deps, s, desktop); return d; };

describe("costs", () => {
  it("compara a qualidade só entre quem tem voltas avaliadas que cheguem", () => {
    const big = row({ model: "big", costUsd: 9, firstTimePct: 80, costPerGood: 2 });
    const few = row({ model: "few", costUsd: 0.1, firstTimePct: 100, costPerGood: 0.01, enough: false, tokensIn: 900 });
    const l = leaders([big, few]);
    expect([l.cost?.model, l.tokens?.model, l.quality?.model, l.value?.model]).toEqual(["big", "few", "big", "big"]);
    expect(leaders([few]).quality).toBeNull();
  });

  it("um custo pequeno ou desconhecido nunca aparece como zero", () => {
    expect([fmtUsd(0.004), fmtUsd(0), fmtUsd(1.5)]).toEqual(["<$0.01", "$0.00", "$1.50"]);
    const cells = html(state({ data: data({ rows: [row({ costUsd: 0, unpriced: 6, costPerGood: null })] }) })).querySelectorAll("tbody td");
    expect(cells[2].textContent).toBe("no price known");
    expect(cells[4].textContent).toBe("—");
  });

  it("diz porque não há números: sem pasta, no browser, um erro, nada medido", () => {
    const note = (s: CostsState, d = true): string => html(s, d).querySelector(".ct-note")!.textContent!;
    expect(note(state({ folder: false }))).toContain("Open a project folder");
    expect(note(state({}), false)).toContain("desktop app");
    expect(note(state({ error: "<b>x" }))).toContain("<b>x");
    expect(note(state({ data: data({}) }))).toContain("No agent turn measured");
  });

  it("cada conselho sai com os números e os nomes dele", () => {
    const who = { agent: "co-dev", model: "big" }, to = { agent: "codex", model: "small" };
    const li = [...html(state({ data: data({ rows: [row({})], advice: [
      { code: "cheaper", args: { from: who, to, saving: 70, fromPct: 80, toPct: 85 } },
      { code: "rework", args: { who, pct: 40, rejected: 2, repairs: 0, failed: 1, undone: 0 } },
      { code: "wait", args: { need: 5, have: 1, most: 3 } },
    ] }) })).querySelectorAll(".ct-advice li")].map((x) => x.textContent!);
    expect(li[0]).toContain("codex · small was right first time 85%");
    expect(li[1]).toContain("blocks rejected: 2, failing checks: 1");
    expect(li[2]).toContain("has 3");
    expect(li.join()).not.toMatch(/\{\w+\}/);
  });

  it("a resposta de um período antigo não substitui a do último", async () => {
    const answers: Array<(c: AgentCosts) => void> = [];
    const s = makeCosts({ read: () => new Promise((r) => answers.push(r)), root: () => "/p", now: () => 0 }, () => {});
    const a = s.refresh(), b = s.setPeriod(7);
    answers[1](data({ first: 7 }));
    answers[0](data({ first: 30 }));
    await Promise.all([a, b]);
    expect(s.state()).toMatchObject({ period: 7, loading: false, data: { first: 7 } });
  });

  it("os preços da página são os do backend", () => {
    const rs = readFileSync(resolve(__dirname, "../../crates/tutor-agent/src/cost.rs"), "utf8");
    const table = Object.fromEntries([...rs.matchAll(/^ {4}\("([\w.-]+)", ([\d.]+), ([\d.]+), ([\d.]+)\),/gm)].map((m) => [m[1], { input: +m[2], output: +m[3], cacheRead: +m[4] }]));
    expect(Object.keys(table).length).toBeGreaterThan(10);
    expect(PRICES).toEqual(table);
  });
});
