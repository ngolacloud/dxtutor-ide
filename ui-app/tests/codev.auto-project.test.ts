/* ADR-0017 D2: na app desktop sem pasta aberta o Co-Dev cria e abre a pasta do projecto sozinho e a conversa continua
   no agente. O domínio (os ficheiros da memória, a conversa, o texto que o agente recebe) e o caso de uso com portas
   falsas: um pedido de código cria e abre; uma pergunta solta não cria nada; uma /comando cria sempre; uma falha diz-se. */
import { describe, expect, it } from "vitest";
import { besideContext, continuation, historyText, isCommand, mayCreateFolder, memoryFiles, requestOf, resized, wantsNewProject } from "../src/features/codev/domain/auto-project";
import { makeAutoProject, type AutoProjectPorts } from "../src/features/codev/application/auto-project";
import { triageHtml } from "../src/features/codev/ui/auto-project-view";
import { CODEV_AUTO_PROJECT_MESSAGES } from "../src/features/codev/ui/auto-project-messages";

describe("auto-project: domínio", () => {
  it("leva da memória os ficheiros do projecto, relativos, e nunca os do Learning Track", () => {
    const fs = {
      "dxtutor/Cargo.toml": { content: "[package]" },
      "dxtutor/src/check.rs": { content: "pub fn check() {}" },
      "dxtutor/learn/rust/main.rs": { content: "x" },
      "other/x": { content: "y" },
    };
    expect(memoryFiles(fs, "dxtutor/")).toEqual([
      { path: "Cargo.toml", text: "[package]" },
      { path: "src/check.rs", text: "pub fn check() {}" },
    ]);
  });

  it("a conversa até aqui: as últimas 8, cortadas, sem as vazias", () => {
    const lines = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` }));
    const h = historyText([...lines, { role: "user", content: "  " }, { role: "user", content: "z".repeat(2000) }]);
    expect(h.split("\n")).toHaveLength(8);
    expect(h).toContain("person: m4");
    expect(h.endsWith("z […]")).toBe(true);
  });

  it("o pedido sem o /comando, e o texto que o agente recebe diz a pasta e a conversa de antes", () => {
    expect(requestOf("/backlog uma loja online")).toBe("uma loja online");
    expect(requestOf("/project")).toBe("/project");
    expect(isCommand(" /debug x")).toBe(true);
    const t = continuation("acrescenta --json", { dir: "/h/Projects/dns", name: "dns", files: 3, git: "committed" }, "person: olá");
    expect(t.startsWith("acrescenta --json\n\n[IDE context]")).toBe(true);
    expect(t).toContain("/h/Projects/dns");
    expect(t).toContain("the 3 file(s)");
    expect(t).toContain("person: olá");
    expect(continuation("x", { dir: "/d", name: "d", files: 0, git: "initialised" }, "")).not.toContain("conversation before");
    // D5: the request is the new project's first requirement — written and bound in the same turn, the person approves
    expect(t).toContain("RF-1 in docs/spec/requirements.md");
    expect(t).toContain('work.bind {"requirement": "RF-1"}');
    // ADR-0024 N2: the brief already has the request; the model writes only what it assumes and decides
    expect(t).toContain("docs/spec/brief.md");
    expect(t).toContain("under Assumptions (Suposições)");
    expect(t.indexOf("RF-1")).toBeLessThan(t.indexOf("person: olá")); // the instruction before the old conversation
  });
});

function ports(over: Partial<AutoProjectPorts> = {}) {
  const log: string[] = [];
  let opened = false;
  const p: AutoProjectPorts = {
    intent: async (request, context) => {
      log.push(`intent:${request}|${context}`);
      return { project: true, name: "dns-check", source: "model", size: "small", reason: "one check" };
    },
    create: async (name, files, request) => {
      log.push(`create:${name}:${files.map((f) => f.path).join(",")}:${request}`);
      return { dir: `/h/Projects/${name}`, name, files: files.length, git: "committed" };
    },
    open: async (dir) => {
      log.push(`open:${dir}`);
      opened = true;
      return true;
    },
    ready: () => opened,
    files: () => ({ "dxtutor/src/main.rs": { content: "fn main(){}" } }),
    root: () => "dxtutor/",
    history: () => [{ role: "user", content: "olá" }],
    user: (q) => log.push(`user:${q}`),
    status: () => ({ set: (k, params) => log.push(`status:${k}:${JSON.stringify(params ?? {})}`), remove: () => log.push("status:removed"), triage: (s) => log.push(`triage:${JSON.stringify(s)}`), alive: () => true }),
    sleep: async () => undefined,
    ...over,
  };
  return { p, log };
}

describe("auto-project: caso de uso", () => {
  it("um pedido de código: mostra a mensagem, cria a pasta com os ficheiros da memória, abre-a e diz onde ficou", async () => {
    const { p, log } = ports();
    const r = await makeAutoProject(p).prepare("cria um CLI de DNS", { showUser: true });
    expect(r.kind).toBe("opened");
    expect(log).toEqual([
      "user:cria um CLI de DNS",
      "status:preparing:{}",
      "intent:cria um CLI de DNS|person: olá",
      "create:dns-check:src/main.rs:cria um CLI de DNS",
      "open:/h/Projects/dns-check",
      'status:opened:{"dir":"/h/Projects/dns-check","name":"dns-check","n":1}',
      'triage:{"how":"said","size":"small","reason":"one check"}',
    ]);
    if (r.kind === "opened") expect(r.history).toBe("person: olá");
  });

  it("uma pergunta solta não cria nada e o cartão sai", async () => {
    const { p, log } = ports({ intent: async () => ({ project: false, name: "x", source: "model", size: "unsure", reason: "" }) });
    const r = await makeAutoProject(p).prepare("o que é um trait?", { showUser: true });
    expect(r.kind).toBe("question");
    expect(log.some((l) => l.startsWith("create:"))).toBe(false);
    expect(log).toContain("status:removed");
  });

  it("uma /comando cria sempre a pasta (sem mostrar a mensagem: o comando mostra-a), e o nome vem do pedido sem o comando", async () => {
    const { p, log } = ports({ intent: async (req) => (log.push(`intent:${req}`), { project: false, name: "loja", source: "guess", size: "unsure", reason: "" }) });
    const r = await makeAutoProject(p).prepare("/backlog uma loja", { showUser: false });
    expect(r.kind).toBe("opened");
    expect(log[0]).toBe("status:preparing:{}");
    expect(log).toContain("intent:uma loja");
    expect(log).toContain("create:loja:src/main.rs:/backlog uma loja");
  });

  it("uma falha a criar ou a abrir diz-se e não segue; um modelo que falha cai na regra", async () => {
    const a = ports({ create: async () => { throw new Error("FOLDER_NOT_OPENED: recusada"); } });
    expect((await makeAutoProject(a.p).prepare("cria x", { showUser: true })).kind).toBe("failed");
    expect(a.log.at(-1)).toBe('status:failed:{"error":"FOLDER_NOT_OPENED: recusada"}');
    const b = ports({ open: async () => false });
    expect((await makeAutoProject(b.p).prepare("cria x", { showUser: true })).kind).toBe("failed");
    expect(b.log.at(-1)).toContain("status:notOpened");
    const c = ports({ intent: async () => { throw new Error("no key"); } });
    expect((await makeAutoProject(c.p).prepare("/debug panic", { showUser: false })).kind).toBe("opened");
  });

  it("um pedido de cada vez", async () => {
    let release: () => void = () => undefined;
    const { p } = ports({ intent: () => new Promise((r) => (release = () => r({ project: true, name: "a", source: "model", size: "small", reason: "" }))) });
    const ap = makeAutoProject(p);
    const first = ap.prepare("cria a", { showUser: true });
    expect((await ap.prepare("cria b", { showUser: true })).kind).toBe("busy");
    release();
    expect((await first).kind).toBe("opened");
  });
});

describe("auto-project D4: um projecto novo com uma pasta aberta", () => {
  it("só a frase explícita de um projecto novo conta; uma /comando nunca", () => {
    for (const q of ["cria um projecto novo para gerir stocks", "Quero um novo projeto em Go", "começa uma app nova de notas",
      "faz uma aplicação do zero em Rust", "create a new project for invoices", "start an app from scratch"])
      expect(wantsNewProject(q), q).toBe(true);
    for (const q of ["acrescenta a opção --json ao projecto", "o projecto compila?", "add a new endpoint", "renova o token",
      "/backlog um projecto novo", ""])
      expect(wantsNewProject(q), q).toBe(false);
  });

  it("o agente recebe a pasta nova e que nada da anterior vem com ela", () => {
    const t = besideContext("cria um projecto novo", { dir: "/h/Projects/stocks", name: "stocks", files: 0, git: "initialised" }, "/h/work/loja");
    expect(t.startsWith("cria um projecto novo\n\n[IDE context]")).toBe(true);
    expect(t).toContain("/h/Projects/stocks");
    expect(t).toContain("nothing of /h/work/loja is in it");
    expect(t).toContain("this same turn, with tests");
  });

  it("ao lado: nenhum ficheiro da pasta aberta nem a conversa vão para o projecto novo, e o cartão diz as duas pastas", async () => {
    const { p, log } = ports();
    const r = await makeAutoProject(p).prepare("cria um projecto novo de stocks", { showUser: true, beside: "/h/work/loja" });
    expect(r.kind).toBe("opened");
    expect(log).toEqual([
      "user:cria um projecto novo de stocks",
      'status:preparingBeside:{"previous":"/h/work/loja"}',
      "intent:cria um projecto novo de stocks|",
      "create:dns-check::cria um projecto novo de stocks",
      "open:/h/Projects/dns-check",
      'status:openedBeside:{"dir":"/h/Projects/dns-check","name":"dns-check","previous":"/h/work/loja"}',
      'triage:{"how":"said","size":"small","reason":"one check"}',
    ]);
    if (r.kind === "opened") expect(r.history).toBe("");
  });
});

describe("auto-project: o /project e o /debug nunca criam uma pasta (2026-12-22)", () => {
  it("o /project trabalha sobre o projecto aberto: o texto a seguir nunca é o nome de uma pasta nova", () => {
    expect(mayCreateFolder("/project criar o projecto e o backlog")).toBe(false);
    expect(mayCreateFolder("  /PROJECT")).toBe(false);
    expect(mayCreateFolder("/project")).toBe(false);
  });
  it("o /debug depura o código da pasta aberta: sem pasta, nunca uma pasta nova e vazia", () => {
    expect(mayCreateFolder("/debug o ping pára ao segundo pacote")).toBe(false);
    expect(mayCreateFolder("/debug")).toBe(false);
    expect(mayCreateFolder("/debugger")).toBe(true); // outro comando
  });
  it("o /reverse especifica código que já existe, e o /compact e o /mcp são da conversa aberta", () => {
    expect(mayCreateFolder("/reverse")).toBe(false);
    expect(mayCreateFolder("/reverse a facturação")).toBe(false);
    expect(mayCreateFolder("/compact")).toBe(false);
    expect(mayCreateFolder("/mcp")).toBe(false);
    expect(mayCreateFolder("/spec uma loja")).toBe(true); // antes do código: pode começar do nada
  });
  it("o /backlog, o /plano e uma frase continuam a poder criá-la (ADR-0017 D2)", () => {
    expect(mayCreateFolder("/backlog um ping em rust")).toBe(true);
    expect(mayCreateFolder("/plano recriar o ping")).toBe(true);
    expect(mayCreateFolder("recriar o ping command usando rust")).toBe(true);
    expect(mayCreateFolder("/projects")).toBe(true); // outro comando, não o /project
  });
});

describe("auto-project: a triagem (ADR-0024 N3)", () => {
  const made = { dir: "/h/Projects/loja", name: "loja", files: 0, git: "committed" };
  const unsure: AutoProjectPorts["intent"] = async () => ({ project: true, name: "loja", source: "guess", size: "unsure", reason: "não diz" });
  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

  it("um produto começa pela especificação, com o pedido inteiro; um pequeno fica como era", () => {
    const q = "uma loja\ncom contas e pagamentos";
    const product = continuation(q, made, "person: olá", "product");
    expect(product.startsWith(`/spec ${q}\n\n[IDE context]`)).toBe(true);
    expect(product).toContain("Write no production code in this turn");
    expect(product).toContain("docs/spec/brief.md");
    expect(product).toContain("person: olá");
    expect(product).not.toContain("build it in this same turn");
    expect(continuation(q, made, "")).toBe(continuation(q, made, "", "small"));
    expect(besideContext(q, made, "/h/x", "product").startsWith(`/spec ${q}\n\n`)).toBe(true);
  });

  it("mudar o tamanho leva o pedido inteiro pelo outro caminho e guarda o que já existe", () => {
    const q = "uma loja\ncom contas";
    const p = resized(q, "product");
    expect(p.startsWith(`/spec ${q}\n\n[IDE context]`)).toBe(true);
    expect(p).toContain("What is already written stays");
    const s = resized(q, "small");
    expect(s.startsWith(`${q}\n\n[IDE context]`)).toBe(true);
    expect(s).toContain("RF-1 in docs/spec/requirements.md");
  });

  it("na dúvida pergunta antes de criar; o que se escreve entretanto junta-se ao pedido", async () => {
    const { p, log } = ports({ intent: unsure });
    const ap = makeAutoProject(p);
    const going = ap.prepare("uma loja", { showUser: true });
    await tick();
    expect(log).toContain('triage:{"how":"ask","size":null,"reason":"não diz"}');
    expect(log.some((l) => l.startsWith("create:"))).toBe(false);
    expect(ap.add("com pagamentos")).toBe(true);
    expect(log).toContain("user:com pagamentos");
    expect(ap.choose("product")).toBe(true);
    expect(ap.choose("small")).toBe(false); // once
    const r = await going;
    expect(r).toMatchObject({ kind: "opened", size: "product", request: "uma loja\n\ncom pagamentos" });
    expect(log.find((l) => l.startsWith("create:"))).toBe("create:loja:src/main.rs:uma loja\n\ncom pagamentos");
    expect(log.at(-1)).toBe('triage:{"how":"chosen","size":"product","reason":""}');
    expect(ap.add("outra")).toBe(false);
  });

  it("uma conversa nova larga a pergunta: nada se cria e o pedido seguinte corre", async () => {
    let alive = true;
    const a = ports({ intent: unsure });
    const status = a.p.status;
    a.p.status = () => ({ ...status(), alive: () => alive });
    const ap = makeAutoProject(a.p);
    const first = ap.prepare("uma loja", { showUser: true });
    await tick();
    alive = false;
    a.p.intent = async () => ({ project: true, name: "cli", source: "model", size: "small", reason: "" });
    const second = await ap.prepare("um CLI", { showUser: true });
    expect((await first).kind).toBe("left");
    expect(second).toMatchObject({ kind: "opened", size: "small", request: "um CLI" });
    expect(a.log.filter((l) => l.startsWith("create:"))).toHaveLength(1);
  });

  it("se entretanto há Co-Devs a trabalhar, nada se cria; um /comando nunca pergunta", async () => {
    const a = ports({ intent: unsure });
    const ap = makeAutoProject(a.p);
    const going = ap.prepare("um projecto novo", { showUser: true, beside: "/h/x", blocked: () => true });
    await tick();
    ap.choose("small");
    expect((await going).kind).toBe("failed");
    expect(a.log.at(-1)).toBe("status:blocked:{}");
    expect(a.log.some((l) => l.startsWith("create:"))).toBe(false);
    const c = ports({ intent: unsure });
    const r = await makeAutoProject(c.p).prepare("/backlog uma loja", { showUser: false });
    expect(r).toMatchObject({ kind: "opened", size: null });
    expect(c.log.some((l) => l.startsWith("triage:"))).toBe(false);
  });

  it("o cartão diz o tamanho e o motivo (escapado) e traz o botão do outro; a pergunta traz os dois", () => {
    const en = CODEV_AUTO_PROJECT_MESSAGES.en as Record<string, string>;
    const t = (k: string, p: Record<string, string | number> = {}): string => en[k].replace(/\{(\w+)\}/g, (_, n: string) => String(p[n]));
    const small = triageHtml(t, { how: "said", size: "small", reason: "<img src=x>" });
    expect(small).toContain("&lt;img");
    expect(small).not.toContain("<img");
    expect(small).toContain('data-action="project-size" data-on="product"');
    expect(small).not.toContain('data-on="small"');
    expect(triageHtml(t, { how: "chosen", size: "product", reason: "" })).toContain('data-on="small"');
    const ask = triageHtml(t, { how: "ask", size: null, reason: "" });
    expect(ask).toContain('data-on="small"');
    expect(ask).toContain('data-on="product"');
    expect(ask).not.toContain("Why:");
  });
});
