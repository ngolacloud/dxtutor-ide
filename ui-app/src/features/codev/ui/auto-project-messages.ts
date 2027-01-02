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
    asking: "Before I create the project: how big is it?",
    blocked: "Co-Devs started working in the open folder meanwhile, so I created nothing. Stop them or wait, then ask again.",
    sizeAsk: "I can build it right away from one requirement, or write the specification first and then the backlog. What you write meanwhile joins the request.",
    sizeWhy: "Why: {reason}.",
    askSmall: "Small: build it now",
    askProduct: "Product: specify it first",
    isSmall: "I take it as <b>small</b>: one requirement, built now.",
    isProduct: "I take it as a <b>product</b>: the specification first, then <b>/backlog</b>, then the code.",
    toProduct: "It is a product",
    toSmall: "It is small",
    changedProduct: "It is a product: start with the specification.",
    changedSmall: "It is small: build it now.",
    sizeElsewhere: "This project is not the open folder. Open {dir} to change how it starts.",
    sizeStuck: "The turn in progress did not stop. Stop it and try again.",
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
    asking: "Antes de criar o projecto: que tamanho tem?",
    blocked: "Entretanto há Co-Devs a trabalhar na pasta aberta, por isso não criei nada. Pára-os ou espera, e pede outra vez.",
    sizeAsk: "Posso construí-lo já, a partir de um requisito, ou escrever primeiro a especificação e depois o backlog. O que escreveres entretanto junta-se ao pedido.",
    sizeWhy: "Porquê: {reason}.",
    askSmall: "Pequeno: constrói já",
    askProduct: "Produto: especifica primeiro",
    isSmall: "Trato-o como <b>pequeno</b>: um requisito, construído já.",
    isProduct: "Trato-o como um <b>produto</b>: primeiro a especificação, depois o <b>/backlog</b>, depois o código.",
    toProduct: "É um produto",
    toSmall: "É pequeno",
    changedProduct: "É um produto: começa pela especificação.",
    changedSmall: "É pequeno: constrói já.",
    sizeElsewhere: "Este projecto não é a pasta aberta. Abre {dir} para mudar por onde ele começa.",
    sizeStuck: "O turno em curso não parou. Pára-o e tenta outra vez.",
  },
} satisfies Messages<string>;
