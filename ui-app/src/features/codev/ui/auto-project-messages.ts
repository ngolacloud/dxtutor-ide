/* Textos do Co-Dev que abre a pasta do projecto sozinho (ADR-0017 D2 — texto novo, sem par no motor): en + ptAO. */
import type { Messages } from "../../../app/i18n";

export const CODEV_AUTO_PROJECT_MESSAGES = {
  en: {
    preparing: "No folder is open: I am creating the project folder so that I can work with my tools…",
    opened: "I created and opened <b>{dir}</b> with the {n} file(s) the editor had. I carry on there. Your request is saved in <b>docs/spec/brief.md</b>, with the secrets masked.",
    openedEmpty: "I created and opened <b>{dir}</b>. I carry on there. Your request is saved in <b>docs/spec/brief.md</b>, with the secrets masked.",
    failed: "I could not create the project folder: {error}. Open a folder (File › Open Folder…) or try again.",
    notOpened: "I created <b>{dir}</b> but could not open it. Open it with File › Open Folder… and send your request again.",
    preparingBeside: "A new project: I am creating its folder next to <b>{previous}</b>…",
    openedBeside:
      "I created and opened <b>{dir}</b>, empty, and I carry on there. The conversation about <b>{previous}</b> stays with that folder: open it again and use /resume to continue it. Your request is saved in <b>docs/spec/brief.md</b>, with the secrets masked.",
    busyBeside:
      "{n} Co-Dev session(s) are still working in <b>{previous}</b>: the new project would take the folder from under them. Stop them or wait, then ask again.",
  },
  ptAO: {
    preparing: "Não há pasta aberta: estou a criar a pasta do projecto para trabalhar com as minhas ferramentas…",
    opened: "Criei e abri <b>{dir}</b> com os {n} ficheiro(s) que o editor tinha. Continuo lá. O teu pedido ficou em <b>docs/spec/brief.md</b>, com os segredos mascarados.",
    openedEmpty: "Criei e abri <b>{dir}</b>. Continuo lá. O teu pedido ficou em <b>docs/spec/brief.md</b>, com os segredos mascarados.",
    failed: "Não consegui criar a pasta do projecto: {error}. Abre uma pasta (File › Open Folder…) ou tenta outra vez.",
    notOpened: "Criei <b>{dir}</b> mas não a consegui abrir. Abre-a com File › Open Folder… e envia o pedido outra vez.",
    preparingBeside: "Um projecto novo: estou a criar a pasta dele ao lado de <b>{previous}</b>…",
    openedBeside:
      "Criei e abri <b>{dir}</b>, vazia, e continuo lá. A conversa sobre <b>{previous}</b> fica com essa pasta: reabre-a e usa /retomar para a continuar. O teu pedido ficou em <b>docs/spec/brief.md</b>, com os segredos mascarados.",
    busyBeside:
      "Ainda há {n} sessão(ões) do Co-Dev a trabalhar em <b>{previous}</b>: o projecto novo tirava-lhes a pasta. Pára-as ou espera, e pede outra vez.",
  },
} satisfies Messages<string>;
