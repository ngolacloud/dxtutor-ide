/* ═════════ Co-Dev — caso de uso: o arranque do projecto (ADR-0024 N5) ═════════
   Cada botão resolve uma condição e relê o projecto: quem decide se ela se cumpre é o Rust. O que escreve, instala ou
   corre passa pelo diálogo partilhado, com os comandos exactos. Uma acção de cada vez. */

import type { FromTemplate, Start, StartAction, StartCheck } from "../domain/start";

interface Ask { title: string; command: string; scope?: string; list?: { heading: string; items: string[]; note?: string } }

export interface StartPorts {
  root(): string | null;
  read(root: string): Promise<Start | null>;
  /** um turno a correr: as acções esperam */
  quiet(): boolean;
  approve(a: Ask): Promise<{ approved: boolean }>;
  accept(root: string, path: string): Promise<void>;
  template(root: string, id: string, write: boolean): Promise<FromTemplate>;
  issue(root: string): Promise<string>;
  saveChecks(root: string, checks: StartCheck[]): Promise<void>;
  run(root: string, checks: StartCheck[]): Promise<boolean>;
  /** pede a decisão da stack ao Co-Dev, numa conversa própria */
  propose(): void;
  workOn(key: string): void;
  openScm(): void;
  /** grava o que está aberto no editor / relê a pasta e o Project */
  flush(): Promise<unknown>;
  reload(): Promise<unknown>;
  /** o que está a correr (`null`: nada) */
  busy(what: "template" | "run" | null): void;
  refresh(): void;
  say: { moved(): void; failed(error: string): void; over(): void; problem(text: string): void };
  text: {
    accept(path: string): Ask;
    template(name: string, t: FromTemplate): Ask;
    checks(c: StartCheck[]): Ask;
    run(c: StartCheck[]): Ask;
  };
}

export function makeStart(p: StartPorts) {
  let working = false;

  async function act(root: string, s: Start, what: StartAction, arg: string): Promise<void> {
    const yes = async (a: Ask): Promise<boolean> => (await p.approve({ ...a, scope: root })).approved && p.root() === root;
    switch (what) {
      case "accept":
        if (await yes(p.text.accept(arg))) await p.accept(root, arg);
        return;
      case "template": {
        const plan = await p.template(root, arg, false);
        if (!(await yes(p.text.template(s.templates.find((t) => t.id === arg)?.name ?? arg, plan)))) return;
        p.busy("template");
        const done = await p.template(root, arg, true);
        if (done.problem) p.say.problem(done.problem);
        return;
      }
      case "issue": return p.workOn(await p.issue(root));
      case "work": return p.workOn(arg);
      case "checks":
        if (await yes(p.text.checks(s.checks))) await p.saveChecks(root, s.checks);
        return;
      case "run":
        if (!(await yes(p.text.run(s.checks)))) return;
        p.busy("run");
        if (await p.run(root, s.checks)) p.say.over();
        return;
      case "propose": return p.propose();
      case "commit": return p.openScm();
      case "again": return;
    }
  }

  return {
    working: (): boolean => working,
    /** O botão do cartão: `<acção>` ou `<acção>:<valor>`. */
    async run(on: string): Promise<void> {
      const at = on.indexOf(":");
      const what = (at < 0 ? on : on.slice(0, at)) as StartAction, arg = at < 0 ? "" : on.slice(at + 1);
      const root = p.root();
      if (!root || working || p.quiet()) return;
      working = true;
      try {
        await p.flush();
        const s = await p.read(root);
        if (p.root() !== root) return;
        if (!s) return p.say.moved();
        await act(root, s, what, arg);
      } catch (e) {
        p.say.failed(String((e as Error)?.message ?? e));
      } finally {
        working = false;
        p.busy(null);
        if (p.root() === root) {
          await p.reload();
          p.refresh();
        }
      }
    },
  };
}
