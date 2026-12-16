// H7: a elicitação MCP do lado da UI — o payload do Rust estreitado, o que a pessoa escreve convertido, um
// formulário de cada vez, a resposta recusada pelo Rust que fica no formulário, e o diálogo no DOM (Enviar com os
// valores, Recusar, Esc = Cancelar, os obrigatórios em falta não seguem).
import { expect, test } from "vitest";
import { collect, initialValue, parseElicitForm, type ElicitForm } from "../src/features/codev/domain/elicit";
import { makeElicit, type ElicitAction } from "../src/features/codev/application/elicit";
import { showElicitForm } from "../src/features/codev/ui/elicit-view";
import { ELICIT_MESSAGES } from "../src/features/codev/ui/elicit-messages";
import { translator } from "../src/app/i18n";

// what `tutor_agent::mcp::elicit::Request` serializes to (serde: tag "type", tuples as arrays)
const payload = {
  session: "s1",
  request: "el-1",
  server: "crm",
  message: "Which plan?\n<b>not html</b>",
  fields: [
    { name: "email", title: "Email", required: true, kind: { type: "text", format: "email" } },
    { name: "plan", title: "Plan", required: true, default: "pro", kind: { type: "choice", options: [["free", "Free"], ["pro", "Pro"]] } },
    { name: "seats", title: "Seats", required: false, kind: { type: "number", integer: true, minimum: 1 } },
    { name: "notify", title: "Notify", required: false, default: true, kind: { type: "boolean" } },
  ],
};
const form = (): ElicitForm => parseElicitForm(payload)!;

test("the form from Rust is read, and what is not a form is ignored", () => {
  const f = form();
  expect(f.server).toBe("crm");
  expect(f.fields.map((x) => x.kind.type)).toEqual(["text", "choice", "number", "boolean"]);
  expect(initialValue(f.fields[1])).toBe("pro");
  expect(initialValue(f.fields[3])).toBe(true);
  expect(parseElicitForm({ ...payload, fields: [] })).toBeNull();
  expect(parseElicitForm({ ...payload, request: "" })).toBeNull();
  expect(parseElicitForm({ ...payload, fields: [{ name: "x", kind: { type: "object" } }] })).toBeNull();
  expect(parseElicitForm(null)).toBeNull();
});

test("what the person typed becomes the content", () => {
  const f = form().fields;
  expect(collect(f, { email: " a@b.co ", plan: "free", seats: "3", notify: false })).toEqual({
    content: { email: "a@b.co", plan: "free", seats: 3, notify: false },
  });
  expect(collect(f, { email: "", plan: "free", seats: "", notify: true })).toEqual({ missing: ["Email"], invalid: [], count: [] });
  expect(collect(f, { email: "a@b.co", plan: "free", seats: "2.5", notify: true })).toEqual({ missing: [], invalid: ["Seats"], count: [] });
});

test("one form at a time; a refused answer keeps the form, a sent one opens the next", async () => {
  const shown: string[] = [];
  const decides: Array<(c: { action: ElicitAction; content?: Record<string, unknown> }) => Promise<string | null>> = [];
  const replies: string[] = [];
  let refuse = true;
  const el = makeElicit({
    show: (f, decide) => {
      shown.push(f.request);
      decides.push(decide);
      return () => undefined;
    },
    reply: async (f, action) => {
      replies.push(`${f.request}:${action}`);
      if (refuse) throw new Error("plan: not one of the choices");
      return true;
    },
    failed: (e) => `not sent: ${e}`,
  });
  el.ask(form());
  el.ask({ ...form(), request: "el-2" });
  expect(shown).toEqual(["el-1"]);
  expect(el.waiting()).toBe(2);
  expect(await decides[0]({ action: "accept", content: {} })).toBe("not sent: plan: not one of the choices");
  expect(shown).toEqual(["el-1"]);
  refuse = false;
  expect(await decides[0]({ action: "decline" })).toBeNull();
  await new Promise((r) => setTimeout(r, 0));
  expect(shown).toEqual(["el-1", "el-2"]);
  expect(replies).toEqual(["el-1:accept", "el-1:decline"]);
});

test("the dialog: the values are sent, required ones are asked for, Esc cancels", async () => {
  const t = translator(ELICIT_MESSAGES);
  const got: Array<{ action: string; content?: Record<string, unknown> }> = [];
  showElicitForm(form(), t, async (c) => {
    got.push(c);
    return null;
  });
  const box = document.getElementById("mcp-elicit")!;
  // the server's message is text, never HTML
  expect(box.querySelector(".el-msg")!.textContent).toContain("<b>not html</b>");
  expect(box.querySelector(".el-msg b")).toBeNull();
  const send = [...box.querySelectorAll("button")].find((b) => b.textContent === "Send")!;
  send.click();
  expect(got).toEqual([]);
  expect(box.querySelector(".el-err")!.textContent).toBe("Fill in: Email");
  (box.querySelector('[data-field="email"]') as HTMLInputElement).value = "a@b.co";
  (box.querySelector('[data-field="seats"]') as HTMLInputElement).value = "2";
  send.click();
  await new Promise((r) => setTimeout(r, 0));
  expect(got).toEqual([{ action: "accept", content: { email: "a@b.co", plan: "pro", seats: 2, notify: true } }]);
  expect(document.getElementById("mcp-elicit")).toBeNull();

  showElicitForm(form(), t, async (c) => {
    got.push(c);
    return c.action === "decline" ? "nobody waits" : null;
  });
  const b2 = document.getElementById("mcp-elicit")!;
  [...b2.querySelectorAll("button")].find((b) => b.textContent === "Decline")!.click();
  await new Promise((r) => setTimeout(r, 0));
  expect(b2.querySelector(".el-err")!.textContent).toBe("nobody waits");
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await new Promise((r) => setTimeout(r, 0));
  expect(got.at(-1)).toEqual({ action: "cancel" });
  expect(document.getElementById("mcp-elicit")).toBeNull();
});

// the lists of choices of the 2025-11-25 specification (what the reference `server-everything` asks): Rust sends
// `multiChoice` with the titled options and `minItems`/`maxItems` in camelCase
test("a list of choices: checkboxes, the default ticked, too many is said, the values are sent", async () => {
  const multi = {
    ...payload,
    request: "el-m",
    fields: [
      {
        name: "fish",
        title: "Fish",
        required: true,
        default: ["fish-1", "unknown"],
        kind: { type: "multiChoice", options: [["fish-1", "Tuna"], ["fish-2", "Salmon"], ["fish-3", "Trout"]], minItems: 1, maxItems: 2 },
      },
    ],
  };
  const f = parseElicitForm(multi)!;
  expect(f.fields[0].kind).toEqual({ type: "multiChoice", options: [["fish-1", "Tuna"], ["fish-2", "Salmon"], ["fish-3", "Trout"]], minItems: 1, maxItems: 2 });
  expect(initialValue(f.fields[0])).toEqual(["fish-1"]);
  expect(collect(f.fields, { fish: [] })).toEqual({ missing: ["Fish"], invalid: [], count: [] });
  expect(collect(f.fields, { fish: ["fish-1", "fish-2", "fish-3"] })).toEqual({ missing: [], invalid: [], count: ["Fish"] });

  const t = translator(ELICIT_MESSAGES);
  const got: Array<{ action: string; content?: Record<string, unknown> }> = [];
  showElicitForm(f, t, async (c) => {
    got.push(c);
    return null;
  });
  const box = document.getElementById("mcp-elicit")!;
  const boxes = [...box.querySelectorAll<HTMLInputElement>('[data-field="fish"] input[type=checkbox]')];
  expect(boxes.map((b) => b.checked)).toEqual([true, false, false]);
  expect(box.querySelector('[data-field="fish"]')!.textContent).toContain("Choose 1 to 2");
  const send = [...box.querySelectorAll("button")].find((b) => b.textContent === "Send")!;
  boxes[1].checked = true;
  boxes[2].checked = true;
  send.click();
  expect(got).toEqual([]);
  expect(box.querySelector(".el-err")!.textContent).toBe("Wrong number of choices: Fish");
  boxes[0].checked = false;
  send.click();
  await new Promise((r) => setTimeout(r, 0));
  expect(got).toEqual([{ action: "accept", content: { fish: ["fish-2", "fish-3"] } }]);
});
