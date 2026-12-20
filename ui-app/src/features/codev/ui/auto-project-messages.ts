/* Textos do Co-Dev que abre a pasta do projecto sozinho (ADR-0017 D2 — texto novo, sem par no motor): en + ptAO. */
import type { Messages } from "../../../app/i18n";

export const CODEV_AUTO_PROJECT_MESSAGES = {
  en: {
    preparing: "No folder is open: I am creating the project folder so that I can work with my tools…",
    opened: "I created and opened <b>{dir}</b> with the {n} file(s) the editor had. I carry on there.",
    openedEmpty: "I created and opened <b>{dir}</b>. I carry on there.",
    failed: "I could not create the project folder: {error}. Open a folder (File › Open Folder…) or try again.",
    notOpened: "I created <b>{dir}</b> but could not open it. Open it with File › Open Folder… and send your request again.",
  },
  ptAO: {
    preparing: "Não há pasta aberta: estou a criar a pasta do projecto para trabalhar com as minhas ferramentas…",
    opened: "Criei e abri <b>{dir}</b> com os {n} ficheiro(s) que o editor tinha. Continuo lá.",
    openedEmpty: "Criei e abri <b>{dir}</b>. Continuo lá.",
    failed: "Não consegui criar a pasta do projecto: {error}. Abre uma pasta (File › Open Folder…) ou tenta outra vez.",
    notOpened: "Criei <b>{dir}</b> mas não a consegui abrir. Abre-a com File › Open Folder… e envia o pedido outra vez.",
  },
} satisfies Messages<string>;
