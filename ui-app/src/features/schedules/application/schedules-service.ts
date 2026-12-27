/* ═════════ feature `schedules` — caso de uso ═════════
   Ler o estado (com a última leitura guardada), acrescentar (plano → aprovação com os comandos e os ficheiros
   do timer EXACTOS → o `created` do plano aprovado, para o id que se viu ser o instalado), remover e correr agora
   (aprovados), pausar e retomar (voltam a um estado já aprovado: não perguntam). O Rust audita cada acção no
   registo da pasta do agendamento; aqui nada se corre sem o humano. Deps injectadas; sem DOM. */
import { firstLine, parsePlan, parseSchedule, parseStatus, partsOf, validName, type Item, type Schedule, type ScheduleInput, type Status } from "../domain/schedules";
import type { Copy, SchedulesDeps } from "./ports";

export type Done = { ok: true; message: string } | { ok: false; error: string; cancelled?: boolean };

const errText = (e: unknown): string => (typeof e === "string" ? e : e instanceof Error ? e.message : String(e));

/** O `when` em palavras («todos os dias às 07:30»); o texto tal e qual quando não é uma das três formas. */
export function whenText(when: string, copy: Copy): string {
  const p = partsOf(when);
  if (!p) return when;
  if (p.kind === "hourly") return copy("hourly");
  return p.kind === "daily" ? copy("daily", { time: p.time }) : copy("weekly", { day: copy(p.day), time: p.time });
}

/** O que o formulário tem de errado antes de ir ao Rust (o Rust volta a verificar tudo). */
export function formError(input: ScheduleInput, copy: Copy): string | null {
  if (!validName(input.name)) return copy("badName");
  if (input.when !== "hourly" && !partsOf(input.when)) return copy("badTime");
  if (!input.prompt.trim()) return copy("noPrompt");
  return null;
}

export function makeSchedules(d: SchedulesDeps) {
  let last: Status | null = null;
  const itemOf = (id: string): Item | undefined => last?.items.find((i) => i.schedule.id === id);
  const byId = (id: string): Schedule | undefined => itemOf(id)?.schedule;

  async function refresh(): Promise<{ ok: true; status: Status } | { ok: false; error: string }> {
    try {
      const s = parseStatus(await d.backend.status());
      if (!s) return { ok: false, error: "unexpected answer" };
      last = s;
      return { ok: true, status: s };
    } catch (e) {
      return { ok: false, error: errText(e) };
    }
  }

  async function act(f: () => Promise<unknown>, ok: string): Promise<Done> {
    try {
      await f();
    } catch (e) {
      await refresh();
      return { ok: false, error: errText(e) };
    }
    await refresh();
    return { ok: true, message: ok };
  }

  return {
    available: (): boolean => d.backend.available(),
    root: (): string | null => d.workspace.root(),
    last: (): Status | null => last,
    refresh,

    async add(input: ScheduleInput): Promise<Done> {
      const root = d.workspace.root();
      if (!root) return { ok: false, error: d.copy("noFolder") };
      const clean: ScheduleInput = { ...input, name: input.name.trim(), when: input.when.trim(), prompt: input.prompt.trim() };
      const bad = formError(clean, d.copy);
      if (bad) return { ok: false, error: bad };
      let plan;
      try {
        plan = parsePlan(await d.backend.plan(root, clean));
      } catch (e) {
        return { ok: false, error: errText(e) };
      }
      if (!plan) return { ok: false, error: "unexpected answer" };
      const s = plan.schedule;
      const when = whenText(s.when, d.copy);
      const { approved } = await d.human.approve({
        title: d.copy(s.write ? "approveAddW" : "approveAdd", { name: s.name, when }),
        command: plan.commands.join("\n"),
        scope: s.cwd,
        destructive: s.write,
        reasonRequired: s.write,
        list: {
          heading: d.copy("units"),
          items: plan.files.map((f) => f.name),
          note: plan.files.map((f) => `# ${f.name}\n${f.text.trim()}`).join("\n\n"),
        },
      });
      if (!approved) return { ok: false, error: "", cancelled: true };
      return act(() => d.backend.add(root, clean, s.created), d.copy("added", { name: s.name }));
    },

    async remove(id: string): Promise<Done> {
      const i = itemOf(id);
      if (!i) return { ok: false, error: id };
      const s = i.schedule;
      const { approved } = await d.human.approve({
        title: d.copy("approveRemove", { name: s.name }),
        command: i.removeCommands.join("\n"),
        scope: s.cwd,
        destructive: true,
      });
      if (!approved) return { ok: false, error: "", cancelled: true };
      return act(() => d.backend.remove(s.id), d.copy("removed", { name: s.name }));
    },

    async run(id: string): Promise<Done> {
      const i = itemOf(id);
      if (!i) return { ok: false, error: id };
      const s = i.schedule;
      const { approved } = await d.human.approve({
        title: d.copy(s.write ? "approveRunW" : "approveRun", { name: s.name }),
        command: [...i.runCommands, `# ${firstLine(s.prompt)}`].join("\n"),
        scope: s.cwd,
        destructive: s.write,
      });
      if (!approved) return { ok: false, error: "", cancelled: true };
      return act(() => d.backend.run(s.id), d.copy("started", { name: s.name }));
    },

    async pause(id: string, paused: boolean): Promise<Done> {
      const s = byId(id);
      if (!s) return { ok: false, error: id };
      return act(async () => {
        const r = parseSchedule(await d.backend.pause(s.id, paused));
        if (!r) throw new Error("unexpected answer");
      }, d.copy(paused ? "paused" : "resumed", { name: s.name }));
    },
  };
}

export type SchedulesService = ReturnType<typeof makeSchedules>;
