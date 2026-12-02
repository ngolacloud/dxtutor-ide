/* Notas para a documentação oficial do que o editor faz enquanto se escreve. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const EDITING_NOTES: FeatureNotes = {
  id: "editing",
  title: "Escrever código: pares, aspas e indentação automáticos",
  summary:
    "O editor fecha os parênteses, os colchetes, as chavetas e as aspas, mantém a indentação quando carregas em Enter (e sobe um nível depois de um `{` ou do `:` do Python), põe o `}` no nível do `{` dele e indenta com a unidade do ficheiro. Vale no editor de ficheiros e no do Learning Track.",
  code: ["ui-app/src/features/editing/"],
  updated: "2026-12-02",
  actions: [
    {
      title: "Pares, aspas e indentação ao escrever",
      where: ["editor: ao escrever `(` `[` `{` `\"` `'` `` ` ``", "editor: Enter, Tab, Shift+Tab, Backspace", "Learning Track: o editor do exercício"],
      what:
        "Escrever `(` dá `()` com o cursor no meio; com texto seleccionado, envolve-o. Escrever o fecho que já lá está passa por cima dele. O Enter entre `{` e `}` abre o bloco com o fecho na linha de baixo. O Backspace num par vazio apaga os dois, e nos espaços à cabeça da linha apaga um nível. O Tab com várias linhas seleccionadas indenta-as todas; o Shift+Tab tira um nível.",
      howTo: [
        "Escreve normalmente: `func main() {` e Enter dá a linha de dentro já indentada e o `}` por baixo.",
        "Para envolver uma palavra em aspas ou parênteses, selecciona-a e escreve a aspa ou o parêntese.",
        "Selecciona várias linhas e carrega em Tab (ou Shift+Tab) para mudar a indentação de todas.",
      ],
      flow: [
        "As regras são puras (`editing/domain/auto-edit.ts`): recebem o texto e a selecção e devolvem a edição; a linguagem vem do registo de linguagens pelo nome do ficheiro. `editing/ui/keys.ts` aplica-a pelo `insertText` do browser, por isso o Ctrl+Z desfaz cada passo e o ficheiro grava-se como quando escreves.",
        "A unidade de indentação é a que o ficheiro já usa (tabs ou N espaços, a mesma detecção do «Format Document» sem servidor); num ficheiro sem indentação, tabs no Go e no Makefile, a do curso no Learning Track e 4 espaços no resto.",
        "Uma aspa não se fecha depois de uma letra (`don't`), depois de `\\` nem quando está a fechar uma string já aberta na linha; o `'` nunca se fecha no Rust (os lifetimes). Um parêntese só se fecha antes de espaço, do fim da linha, de outro fecho ou de `,` `;` `:`.",
        "Com a lista de sugestões aberta, o Enter e o Tab são dela (aceitam a sugestão).",
      ],
      tips: ["O `{` e o `[` de um teclado português (AltGr) também contam: o AltGr chega ao editor como Ctrl+Alt."],
      limits: [
        "Num ficheiro sem linguagem conhecida (um `.txt`) nada se fecha sozinho; o Enter só mantém a indentação.",
        "O fecho passa por cima do que já está escrito à frente do cursor, mesmo que não tenha sido o editor a pô-lo.",
      ],
      covers: ["editing:keys"],
    },
  ],
};
