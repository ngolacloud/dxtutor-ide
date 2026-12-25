// New Project (os templates do Delonix): o domínio, o caso de uso com fakes e o modal pelo despachante partilhado.
import { beforeAll, expect, test, vi } from "vitest";
import { byGroup, nameProblem, ownerProblem, parentOf, parseCreated, parsePlan, parseTemplates, slug } from "../src/features/newproject/domain/catalog";
import { makeNewProject, type NewProjectDeps } from "../src/features/newproject/application/new-project";
import { mountNewProject, renderNewProject } from "../src/features/newproject/ui/view";
import { translator } from "../src/app/i18n";
import { NEW_PROJECT_MESSAGES } from "../src/features/newproject/ui/messages";

const T = [
  { id: "rust", name: "Rust", group: "language", language: "rust", icon: "🦀", summary: "A JSON API in Rust", version: "1.90", versions: ["1.89", "1.90"], port: "8000", tlsPort: null, health: "/h", files: 54 },
  { id: "fastapi", name: "FastAPI", group: "framework", language: "python", icon: "⚡", summary: "A FastAPI service", version: "0.142", versions: ["0.141", "0.142"], port: "8000", tlsPort: "8443", health: "/h", files: 83, install: "uv sync" },
  { id: "nginx", name: "nginx", group: "server", language: "nginx", icon: "🌐", summary: "An nginx edge", version: "1.30", versions: [], port: "8080", tlsPort: "8443", health: "/healthz", files: 18 },
  { id: "weird", group: "spaceship" },
  { name: "no id" },
];
const PLAN = { dir: "/w/shop-api", template: "fastapi", version: "0.142", files: 84, port: "8000", tlsPort: "8443", command: "create /w/shop-api from the Delonix template fastapi 0.142: 84 files, installs the dependencies with `uv sync` (over the network), then git init (main) and commit «chore: scaffold»", install: "uv sync", installMissing: false };
const MADE = { dir: "/w/shop-api", template: "fastapi", version: "0.142", files: 84, port: "8000", health: "/h", tlsPort: "8443", deps: { kind: "installed", command: "uv sync" }, lock: { kind: "none" }, git: { kind: "committed" } };

test("o catálogo estreita-se e agrupa-se pela ordem do diálogo", () => {
  const ts = parseTemplates(T);
  expect(ts.map((t) => t.id)).toEqual(["rust", "fastapi", "nginx", "weird"]);
  expect(ts[3]).toMatchObject({ name: "weird", group: "other", icon: "📦", versions: [] });
  expect(byGroup(ts).map((g) => [g.group, g.items.map((i) => i.id)])).toEqual([["language", ["rust"]], ["framework", ["fastapi"]], ["server", ["nginx"]], ["other", ["weird"]]]);
  expect(parseTemplates(null)).toEqual([]);
});

test("a regra do nome é a do Delonix (uma etiqueta DNS)", () => {
  expect(nameProblem("shop-api")).toBeNull();
  for (const bad of ["Shop", "-a", "a-", "a_b", "a b", "x".repeat(64)]) expect(nameProblem(bad)).toBe("shape");
  expect(nameProblem("")).toBe("empty");
  expect(slug("My Shop_API!")).toBe("my-shop-api");
  expect(parentOf("/home/ana/work/shop/")).toBe("/home/ana/work");
  expect(parsePlan(PLAN)!.command).toContain("chore: scaffold");
  expect(parsePlan({ dir: "/x" })).toBeNull();
  expect(parseCreated({ ...MADE, lock: { kind: "missing", file: "uv.lock", command: "uv lock" } })!.lock).toEqual({ kind: "missing", file: "uv.lock", command: "uv lock" });
  expect(parseCreated(MADE)!.deps).toEqual({ kind: "installed", command: "uv sync" });
  expect(parsePlan(PLAN)).toMatchObject({ install: "uv sync", installMissing: false });
  expect(parseTemplates(T)[1].install).toBe("uv sync");
  expect(parseTemplates(T)[0].install).toBeNull();
  expect(parseCreated({ ...MADE, git: { kind: "failed", detail: "x" } })!.git).toEqual({ kind: "failed", detail: "x" });
});

/** o backend falso: `fire` manda um evento como o `scaffold://progress`/`output` */
let listeners: Array<(n: "progress" | "output", p: unknown) => void> = [];
const fire = (n: "progress" | "output", p: unknown) => listeners.forEach((f) => f(n, p));
const onEvent = (f: (n: "progress" | "output", p: unknown) => void) => { listeners.push(f); return () => { listeners = listeners.filter((x) => x !== f); }; };

function setup(approve = true, extra: Partial<NewProjectDeps["scaffold"]> = {}) {
  const deps: NewProjectDeps = {
    scaffold: { available: () => true, templates: vi.fn(async () => T), plan: vi.fn(async () => PLAN), create: vi.fn(async () => MADE), onEvent, ...extra },
    workspace: { defaultParent: () => "/w", pickFolder: vi.fn(async () => "/projects"), open: vi.fn(async () => undefined) },
    human: { approve: vi.fn(async () => ({ approved: approve })) },
    copy: (k, p) => `${k}${p ? JSON.stringify(p) : ""}`,
  };
  return { deps, np: makeNewProject(deps) };
}

test("abrir carrega os templates; escolher sugere nome e versão; criar passa pelo plano, pela aprovação e abre a pasta", async () => {
  const { deps, np } = setup();
  np.open();
  await vi.waitFor(() => expect(np.state().templates).not.toBeNull());
  expect(np.state()).toMatchObject({ open: true, step: "pick", parent: "/w" });
  np.pick("fastapi");
  expect(np.state()).toMatchObject({ step: "form", name: "fastapi-app", version: "0.142" });
  expect(np.setName("Shop")).toBe("shape");
  expect(await np.create()).toBe(false);
  expect(deps.scaffold.plan).not.toHaveBeenCalled();
  expect(np.setName("shop-api")).toBeNull();
  np.setVersion("0.141");
  expect(await np.create()).toBe(true);
  expect(deps.scaffold.plan).toHaveBeenCalledWith("/w", "shop-api", "fastapi", "0.141", true, null);
  // o diálogo mostra o comando exacto da instalação
  expect(deps.human.approve).toHaveBeenCalledWith({ title: 'approveTitle{"name":"shop-api","template":"FastAPI"}', command: PLAN.command, scope: "/w/shop-api", list: { heading: "approveInstall", items: ["uv sync"] } });
  expect(deps.scaffold.create).toHaveBeenCalledWith("/w", "shop-api", "fastapi", "0.141", true, null);
  expect(deps.workspace.open).toHaveBeenCalledWith("/w/shop-api");
  expect(np.state()).toMatchObject({ step: "done", result: { dir: "/w/shop-api" } });
  expect(np.state().phases.find((p) => p.id === "open")!.state).toBe("ok");
  expect(listeners).toHaveLength(0); // deixou de ouvir
});

test("enquanto cria: cada fase e as linhas da instalação, só as desta pasta; sem instalar, o backend sabe", async () => {
  let finish!: (v: unknown) => void;
  const { deps, np } = setup(true, { create: vi.fn(() => new Promise((r) => { finish = r; })) });
  np.open();
  await vi.waitFor(() => expect(np.state().templates).not.toBeNull());
  np.pick("fastapi");
  np.setName("shop-api");
  const done = np.create();
  await vi.waitFor(() => expect(np.state().step).toBe("busy"));
  fire("progress", { dir: "/w/shop-api", phase: "files", state: "ok", detail: "84" });
  fire("progress", { dir: "/w/shop-api", phase: "install", state: "running", detail: "uv sync" });
  fire("output", { dir: "/w/shop-api", line: "Resolved 42 packages" });
  fire("output", { dir: "/w/other", line: "outra criação" });
  fire("progress", { dir: "/w/shop-api", phase: "nope", state: "ok" });
  expect(np.state().phases.map((p) => `${p.id}:${p.state}`)).toEqual(["files:ok", "secrets:pending", "install:running", "git:pending", "open:pending"]);
  expect(np.state().log).toEqual(["Resolved 42 packages"]);
  finish(MADE);
  expect(await done).toBe(true);

  // a caixa desligada: o plano e a criação vão sem instalar
  np.open();
  np.pick("fastapi");
  np.setName("shop-api");
  np.setInstall(false);
  const second = np.create();
  await vi.waitFor(() => expect(np.state().step).toBe("busy"));
  finish(MADE);
  await second;
  expect(deps.scaffold.plan).toHaveBeenLastCalledWith("/w", "shop-api", "fastapi", "0.142", false, null);
  expect(deps.scaffold.create).toHaveBeenLastCalledWith("/w", "shop-api", "fastapi", "0.142", false, null);
});

test("uma falha a meio deixa à vista as fases, a saída e o erro", async () => {
  const { np } = setup(true, { create: vi.fn(async () => { fire("progress", { dir: "/w/shop-api", phase: "files", state: "failed", detail: "disk full" }); throw "disk full"; }) });
  np.open();
  await vi.waitFor(() => expect(np.state().templates).not.toBeNull());
  np.pick("fastapi");
  np.setName("shop-api");
  expect(await np.create()).toBe(false);
  expect(np.state()).toMatchObject({ step: "done", error: "disk full", result: null });
  expect(np.state().phases[0]).toEqual({ id: "files", state: "failed", detail: "disk full" });
});

test("recusado no diálogo, nada é criado; um erro do backend fica no formulário", async () => {
  const r = setup(false);
  r.np.open();
  await vi.waitFor(() => expect(r.np.state().templates).not.toBeNull());
  r.np.pick("rust");
  expect(await r.np.create()).toBe(false);
  expect(r.deps.scaffold.create).not.toHaveBeenCalled();
  expect(r.np.state().step).toBe("form");
  const e = setup(true, { plan: vi.fn(async () => { throw "/w/rust-app already exists and is not an empty folder — choose another name"; }) });
  e.np.open();
  await vi.waitFor(() => expect(e.np.state().templates).not.toBeNull());
  e.np.pick("rust");
  expect(await e.np.create()).toBe(false);
  expect(e.np.state()).toMatchObject({ step: "form", error: "/w/rust-app already exists and is not an empty folder — choose another name" });
  const off = setup(true, { available: () => false });
  off.np.open();
  expect(off.np.state().error).toBe("needsDesktop");
  expect(off.deps.scaffold.templates).not.toHaveBeenCalled();
});

let ui: ReturnType<typeof setup>;
beforeAll(() => {
  ui = setup();
  mountNewProject(ui.np, translator(NEW_PROJECT_MESSAGES));
});
const click = (sel: string) => (document.querySelector(sel) as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true }));

test("o modal: os cartões por grupo, o formulário que valida o nome ao escrever, e o resultado", async () => {
  ui.np.open();
  await vi.waitFor(() => expect(document.querySelectorAll(".np-card").length).toBe(4));
  const np = document.getElementById("np")!;
  expect(np.classList.contains("show")).toBe(true);
  expect(Array.from(np.querySelectorAll(".np-sec")).map((h) => h.textContent)).toEqual(["Languages", "Frameworks", "Web servers", "Other"]);
  click('[data-action="newproject:pick"][data-on="fastapi"]');
  const name = document.getElementById("np-name") as HTMLInputElement;
  expect(name.value).toBe("fastapi-app");
  // o FastAPI tem dependências: a caixa vem ligada, com o comando
  const chk = np.querySelector('[data-action="newproject:install"]') as HTMLInputElement;
  expect(chk.checked).toBe(true);
  expect(chk.parentElement!.textContent).toContain("Install the dependencies uv sync");
  expect(np.textContent).toContain("It will be created in /w/fastapi-app.");
  expect(np.textContent).toContain("Port 8000 · HTTPS 8443");
  name.value = "Bad Name";
  name.dispatchEvent(new Event("input", { bubbles: true }));
  expect(document.getElementById("np-name-err")!.textContent).toContain("e.g. bad-name");
  expect((document.querySelector('[data-action="newproject:create"]') as HTMLButtonElement).disabled).toBe(true);
  name.value = "shop-api";
  name.dispatchEvent(new Event("input", { bubbles: true }));
  expect((document.querySelector('[data-action="newproject:create"]') as HTMLButtonElement).disabled).toBe(false);
  click('[data-action="newproject:create"]');
  await vi.waitFor(() => expect(np.querySelector(".np-ok")).not.toBeNull());
  expect(np.querySelector(".np-ok")!.textContent).toBe("Project shop-api created (84 files) and opened as your workspace.");
  expect(np.textContent).toContain("Dependencies installed (`uv sync`).");
  // as fases ficam à vista no fim
  expect(Array.from(np.querySelectorAll(".np-ph.ok")).map((li) => li.textContent)).toContain("✓Open as your workspace");
  expect(np.textContent).toContain("It serves HTTPS on 8443");
  click('[data-action="newproject:close"]');
  expect(np.classList.contains("show")).toBe(false);
});

test("um golden path pede o dono do repositório: sem ele não cria, com ele vai no plano e na criação, e o fim diz o passo seguinte", async () => {
  const golden = { ...T[0], id: "golden-go", name: "Go service", group: "golden", needsOwner: true };
  const { deps, np } = setup(true, { templates: vi.fn(async () => [...T, golden]) });
  expect(byGroup(parseTemplates([...T, golden]))[0].group).toBe("golden");
  for (const bad of ["-a", "a-", "a b", "a/b", "x".repeat(40)]) expect(ownerProblem(bad)).toBe("shape");
  const t = translator(NEW_PROJECT_MESSAGES);
  np.open();
  await vi.waitFor(() => expect(np.state().templates).toHaveLength(5));
  np.pick("golden-go");
  np.setName("shop-api");
  const html = () => { const d = document.createElement("div"); d.innerHTML = renderNewProject(t, np.state(), null); return d; };
  expect(html().querySelector("#np-owner")).not.toBeNull();
  expect(html().querySelector('[data-action="newproject:create"]')!.hasAttribute("disabled")).toBe(true);
  expect(await np.create()).toBe(false);
  expect(deps.scaffold.plan).not.toHaveBeenCalled();
  np.setOwner(" Acme ");
  expect(html().querySelector("#np-owner-hint")!.textContent).toContain("github.com/Acme/shop-api");
  expect(html().querySelector('[data-action="newproject:create"]')!.hasAttribute("disabled")).toBe(false);
  expect(await np.create()).toBe(true);
  for (const f of [deps.scaffold.plan, deps.scaffold.create]) expect(f).toHaveBeenCalledWith("/w", "shop-api", "golden-go", "1.90", false, "Acme");
  expect(html().querySelector(".np-notes")!.textContent).toContain("create github.com/Acme/shop-api");
  // os outros templates nem o pedem nem o mandam
  np.pick("rust");
  expect(html().querySelector("#np-owner")).toBeNull();
  await np.create();
  expect(deps.scaffold.plan).toHaveBeenLastCalledWith("/w", "shop-api", "rust", "1.90", false, null);
});
