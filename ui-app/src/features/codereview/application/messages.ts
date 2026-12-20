/* Textos que o caso de uso do painel de documento escreve (o resumo local do Explain sem modelo).
   Texto NOVO (sem par no motor de tradução): o teste do catálogo verifica-lhe só a estrutura.
   O motor recebe-os pela porta `copy` — não importa o `translator` (lê o `window`). */
export const DOC_COPY = {
  en: {
    summary: "Summary",
    lines: "{n} lines",
    defines: "defines {list}",
    rightNow: "Right now",
    watch: "What to watch",
    noModel: "This is a summary from the code itself. Connect a model in Settings (Claude, OpenAI, Gemini or Ollama) and Explain writes the full document: how it works, the key pieces, the risks and suggestions.",
    stopped: "Stopped.",
    blockReason: "Explain suggestion",
    blockApplied: "In the file: {n} of {total} blocks accepted. Ctrl+Z undoes it.",
    blockDenied: "Refused in the editor: the file is as it was.",
    blockSame: "This suggestion is already what the file says at those lines.",
    blockMoved: "Those lines are no longer what the explanation saw — ask for the explanation again before applying this.",
    blockFailed: "The suggestion could not be opened in the editor: {e}",
  },
  ptAO: {
    summary: "Resumo",
    lines: "{n} linhas",
    defines: "define {list}",
    rightNow: "Neste momento",
    watch: "A que ter atenção",
    noModel: "Este é um resumo tirado do próprio código. Liga um modelo nas Definições (Claude, OpenAI, Gemini ou Ollama) e o Explain escreve o documento completo: como funciona, as peças principais, os riscos e as sugestões.",
    stopped: "Parado.",
    blockReason: "Sugestão do Explain",
    blockApplied: "No ficheiro: {n} de {total} blocos aceites. O Ctrl+Z desfaz.",
    blockDenied: "Recusada no editor: o ficheiro ficou como estava.",
    blockSame: "Esta sugestão já é o que o ficheiro diz nessas linhas.",
    blockMoved: "Essas linhas já não são as que a explicação viu — pede a explicação outra vez antes de aplicar esta.",
    blockFailed: "A sugestão não pôde abrir no editor: {e}"
  },
} as const;

export type DocCopyKey = keyof typeof DOC_COPY.en;
