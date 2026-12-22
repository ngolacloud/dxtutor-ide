/* Textos novos do harness de equipa (sem par no motor de tradução): en + ptAO. O aviso de quando o harness do projecto
   limita o modo de autonomia que a pessoa escolheu (`team.ts` `capModeToCeiling`). */
import type { Messages } from "../app/i18n";

export const TEAM_NOTICE_MESSAGES = {
  en: {
    modeCapped:
      "This project's harness ({tpl}) caps Co-Dev's autonomy at {ceiling}: the {mode} mode you chose does not apply. For {mode}, apply a template that allows it in Team (Cloud-native team).",
  },
  ptAO: {
    modeCapped:
      "O harness deste projecto ({tpl}) limita a autonomia do Co-Dev a {ceiling}: o modo {mode} que escolheste não se aplica. Para {mode}, aplica em Equipa um template que o permita (Cloud-native team).",
  },
} satisfies Messages<string>;
