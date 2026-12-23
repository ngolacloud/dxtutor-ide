import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bootApp, workspaceApi, store } from "./harness";
import { deriveScopes, parseTeamJson, teamJson } from "../src/features/team-scopes";

/* ADR-0006, R3c: a equipa e os escopos vêm do projecto; Tasks com os sprints do backlog e sem
 * custos inventados. */

describe("deriveScopes — os escopos a partir da estrutura real da pasta", () => {
  it("um projecto Rust na raiz: o backend tem o código e o manifesto; os comandos detectados", () => {
    const s = deriveScopes(["Cargo.toml", "src/main.rs", "tests/it.rs", "migrations/0001.sql"], "cargo test", "cargo clippy --all-targets");
    expect(s.be.paths).toEqual(expect.arrayContaining(["src/**", "Cargo.toml"]));
    expect(s.be.cmds).toEqual(["cargo test", "cargo clippy --all-targets"]);
    expect(s.fe.paths).toEqual([]); // sem package.json não há frontend
    expect(s.db.paths).toContain("migrations/**");
    expect(s.lead.paths).toEqual(["**"]);
  });

  it("um monorepo: cada projecto numa pasta (backend Go + web com package.json); node_modules não conta", () => {
    const s = deriveScopes(["services/api/go.mod", "services/api/main.go", "web/package.json", "web/src/App.tsx", "web/node_modules/x/package.json"], null, null);
    expect(s.be.paths).toEqual(["services/api/**"]);
    expect(s.fe.paths).toEqual(["web/**"]);
    expect(s.be.cmds).toEqual([]);
  });

  it("nada do projecto de demonstração nos padrões", () => {
    const all = JSON.stringify(deriveScopes([], null, null));
    expect(all).not.toMatch(/crates\/\*\/tests|desktop\/src|db\/migrations|apps\//);
  });
});

describe(".dxtutor/team.json", () => {
  it("lê só as entradas válidas e ida-e-volta com teamJson", () => {
    const t = parseTeamJson(JSON.stringify({ agents: { be: { paths: ["svc/**"], cmds: ["go test ./..."], max: 9 }, fe: { paths: "não é lista" }, x: 3 } }))!;
    expect(t.be).toEqual({ paths: ["svc/**"], cmds: ["go test ./..."], max: 9 });
    expect(t.fe).toEqual({});
    expect(parseTeamJson("{ estragado")).toBeNull();
    expect(parseTeamJson(teamJson({ qa: { paths: ["t/**"], cmds: [] } }))).toEqual({ qa: { paths: ["t/**"], cmds: [] } });
  });
});

describe("na cadeia real", () => {
  let w: any;
  let TMod: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo da cadeia do bootApp (U7e)
  let TasksMod: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo da cadeia do bootApp (U7p9)
  let BMod: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o quadro: o `mkIssue` saiu do window (U7p15)
  beforeEach(async () => { w = await bootApp(); TMod = await import("../src/features/team"); TasksMod = await import("../src/features/tasks"); BMod = await import("../src/features/board"); });
  afterEach(() => { delete w.DXR; });

  const open = () => document.dispatchEvent(new window.CustomEvent("dx:workspace", { detail: { root: "/proj" } }));

  it("ao abrir a pasta, os escopos vêm da estrutura dela e o team.json do projecto manda", () => {
    w.DXR = { root: "/proj", projectCmd: (k: string) => (k === "test" ? { cmd: "cargo test" } : null) };
    workspaceApi().writeFile(store().workspaceStore.root + ".dxtutor/team.json", JSON.stringify({ agents: { qa: { paths: ["e2e/**"], cmds: ["npm run e2e"] } } }));
    open();
    expect(TMod.AGENTS.be.paths).toEqual(expect.arrayContaining(["crates/**", "Cargo.toml"])); // a fixture tem crates/ e um Cargo.toml na raiz
    expect(TMod.AGENTS.be.cmds).toEqual(["cargo test"]);
    expect(TMod.AGENTS.qa.paths).toEqual(["e2e/**"]);
    expect(TMod.AGENTS.qa.cmds).toEqual(["npm run e2e"]);
    expect(TMod.inScope("qa", store().workspaceStore.root + "e2e/login.spec.ts")).toBe(true);
  });

  it("com pasta, gravar a equipa escreve .dxtutor/team.json no projecto", () => {
    w.DXR = { root: "/proj" };
    TMod.AGENTS.db.paths = ["sql/**"];
    TMod.saveTeam();
    const saved = parseTeamJson(store().workspaceStore.files[store().workspaceStore.root + ".dxtutor/team.json"].content)!;
    expect(saved.db.paths).toEqual(["sql/**"]);
  });

  it("Tasks: os filtros de sprint vêm do backlog (não «Sprint 1/2» fixos)", () => {
    BMod.mkIssue({ title: "a", agent: "be", sprint: 0 });
    BMod.mkIssue({ title: "b", agent: "be", sprint: 2 });
    if (!document.getElementById("pane-tasks")) document.querySelector(".side")!.insertAdjacentHTML("beforeend", '<div class="pane" id="pane-tasks"></div>'); // nasce no boot6, que não corre no harness
    store().RP.tasks();
    const labels = [...document.querySelectorAll("#pane-tasks .tk-f .seg button")].map((b) => b.textContent);
    expect(labels).toEqual(["All", "Sprint 1", "Sprint 3"]);
  });

  it("Tasks: sem issues não há filtros; com um só sprint não há escolha, e o filtro antigo não esconde tudo", async () => {
    if (!document.getElementById("pane-tasks")) document.querySelector(".side")!.insertAdjacentHTML("beforeend", '<div class="pane" id="pane-tasks"></div>');
    store().RP.tasks();
    expect(document.querySelector("#pane-tasks .tk-f")).toBeNull();
    BMod.mkIssue({ title: "a", agent: "be", sprint: 0 });
    const b = BMod.mkIssue({ title: "b", agent: "be", sprint: 2 });
    store().RP.tasks();
    (document.querySelector('#pane-tasks .seg [data-on="2"]') as HTMLElement).click();
    b.sprint = 0;
    store().RP.tasks();
    expect(document.querySelector("#pane-tasks .seg")).toBeNull();
    expect(document.querySelector("#pane-tasks .tk-f select")).not.toBeNull();
    expect(document.querySelector("#pane-tasks .tk-sum")?.textContent).not.toContain("/0 pts");
  });

  it("Tasks: sem custo medido, o conselho não inventa tokens nem dólares", () => {
    const it = BMod.mkIssue({ title: "Lista", agent: "be", sprint: 0, stage: "todo" });
    TasksMod.openIssue(it.id);
    const t = document.body.textContent || "";
    expect(t).toMatch(/no measured cost for Backend in this project yet/);
    expect(t).not.toMatch(/≈1\.2k tokens|≈\d[\d.]*k? tokens · ~\$/);
  });

  it("F4.9: com custo medido, o quadro antigo mostra tokens e não dólares de uma taxa fixa", () => {
    const it = BMod.mkIssue({ title: "Paginar", agent: "be", sprint: 0, stage: "dev" });
    // um backlog antigo ainda traz `usd` (da taxa fixa): já não aparece em lado nenhum
    it.cost = { tok: 12345, usd: 0.19, sec: 3, runs: 1, by: { claude: 12345 } };
    TasksMod.openIssue(it.id);
    const view = document.body.textContent || "";
    expect(view).toContain("12.3k");
    expect(view).not.toMatch(/Estimated spend|example values|\$0\.19/);
    expect(view).toContain("The cost in dollars of the Co-Dev turns, at the model's real price, is in the issue panel of the Project.");
    if (!document.getElementById("pane-tasks")) document.querySelector(".side")!.insertAdjacentHTML("beforeend", '<div class="pane" id="pane-tasks"></div>');
    store().RP.tasks();
    const pane = document.getElementById("pane-tasks")!;
    expect(pane.textContent).not.toContain("$");
    expect(pane.querySelector(`.tk-row[data-on="${it.id}"] .tk-c`)?.textContent).toBe("12.3k");
    // o conselho usa os tokens medidos, sem dólares
    const other = BMod.mkIssue({ title: "Outra", agent: "be", sprint: 0, stage: "todo", pts: it.pts });
    TasksMod.openIssue(other.id);
    expect(document.body.textContent).toMatch(/Delegate: ≈[\d.]+k? tokens vs ~\d+ min of yours/);
    expect(document.body.textContent).not.toMatch(/tokens · ~\$/);
  });
});

it("RF-A06: gravar os escopos dos assistentes mantém as pessoas e os papéis do team.json", async () => {
  const { teamJsonKeeping } = await import("../src/features/team-scopes");
  const prev = JSON.stringify({ agents: { be: { paths: ["old/**"], cmds: [] } }, people: [{ email: "ana@x.pt", roles: ["architect"] }] });
  const out = JSON.parse(teamJsonKeeping({ be: { paths: ["src/**"], cmds: ["cargo"] } } as never, prev));
  expect(out.agents.be.paths).toEqual(["src/**"]);
  expect(out.people).toEqual([{ email: "ana@x.pt", roles: ["architect"] }]);
  // no previous file, or not JSON: only the agents
  expect(Object.keys(JSON.parse(teamJsonKeeping({} as never, undefined)))).toEqual(["agents"]);
  expect(Object.keys(JSON.parse(teamJsonKeeping({} as never, "{nope")))).toEqual(["agents"]);
});
