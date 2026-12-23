/* ═════════ feature `update` — caso de uso: há versão nova, e instalá-la ═════════
   - `check()`: uma pergunta de cada vez (uma que chega com outra em curso espera pela mesma); uma que falha mantém o
     que se sabia e fica com o erro.
   - `install()`: só com uma versão nova à vista, depois de o humano a aprovar no diálogo partilhado (o comando EXACTO:
     de que versão para que versão, e que o IDE reinicia) e com a decisão no registo de auditoria da pasta aberta
     (r23 F1). Sem pasta aberta não há registo de projecto onde a escrever: a aprovação continua a ser pedida.
     Correndo bem, o IDE reinicia e nada volta; falhando, fica o erro e a linha `failed`. */
import { errorCode, type Progress, type UpdateErrorCode, type UpdateStatus } from "../domain/update";
import type { UpdateDeps } from "./ports";

export type Phase = "idle" | "checking" | "installing";

export interface UpdateService {
  check(): Promise<void>;
  install(): Promise<"declined" | "failed" | "nothing">;
  status(): UpdateStatus | null;
  phase(): Phase;
  progress(): Progress | null;
  error(): UpdateErrorCode | null;
  onChange(f: () => void): () => void;
}

export function makeUpdate(deps: UpdateDeps): UpdateService {
  let st: UpdateStatus | null = null;
  let phase: Phase = "idle";
  let prog: Progress | null = null;
  let err: UpdateErrorCode | null = null;
  let busy: Promise<void> | null = null;
  const subs = new Set<() => void>();
  const notify = (): void => subs.forEach((f) => f());

  deps.backend.onProgress((p) => {
    if (phase !== "installing") return;
    prog = p;
    notify();
  });

  const check = (): Promise<void> => {
    if (busy) return busy;
    if (phase === "installing") return Promise.resolve();
    phase = "checking";
    notify();
    busy = (async () => {
      try {
        const r = await deps.backend.check();
        if (r) st = r;
        err = null;
      } catch (e) {
        err = errorCode(e);
      }
      phase = "idle";
      busy = null;
      notify();
    })();
    return busy;
  };

  const install = async (): Promise<"declined" | "failed" | "nothing"> => {
    const a = st?.available;
    if (!st || !a || !st.configured || !st.installable || phase === "installing") return "nothing";
    const command = deps.copy("approveCommand", { from: a.current, to: a.version });
    const scope = deps.copy("approveScope");
    const d = await deps.human.approve({ title: deps.copy("approveTitle", { version: a.version }), command, scope });
    const root = deps.root();
    const audit = (extra: { approved: boolean; outcome?: "failed" }): void => {
      if (root) void deps.audit.record(root, { action: "app.update", command, scope, reason: d.reason, decidedAt: d.decidedAt, ...extra }).catch(() => undefined);
    };
    audit({ approved: d.approved });
    if (!d.approved) return "declined";
    phase = "installing";
    prog = null;
    err = null;
    notify();
    try {
      await deps.backend.install();
    } catch (e) {
      err = errorCode(e);
      audit({ approved: true, outcome: "failed" });
    }
    phase = "idle";
    notify();
    // correndo bem o IDE reinicia antes daqui
    return err ? "failed" : "nothing";
  };

  return {
    check,
    install,
    status: () => st,
    phase: () => phase,
    progress: () => prog,
    error: () => err,
    onChange(f) {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}
