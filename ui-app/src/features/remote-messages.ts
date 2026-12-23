/* Textos NOVOS da vista Remote: os hosts SSH acrescentados à mão (vieram do painel Infra na I2). Dados puros. */
import type { Messages } from "../app/i18n";

export const REMOTE_MESSAGES = {
  en: {
    manual: "added by hand", add: "user@host", addTitle: "Add an SSH host (Enter)", remove: "Remove",
    none: "No hosts in ~/.ssh/config. Add one below, or in ~/.ssh/config.",
    testing: "testing…",
  },
  ptAO: {
    manual: "acrescentado à mão", add: "utilizador@host", addTitle: "Acrescentar um host SSH (Enter)", remove: "Remover",
    none: "Não há hosts no ~/.ssh/config. Acrescenta um aqui em baixo, ou no ~/.ssh/config.",
    testing: "a testar…",
  },
} satisfies Messages<string>;

export type RemoteKey = keyof typeof REMOTE_MESSAGES.en;
