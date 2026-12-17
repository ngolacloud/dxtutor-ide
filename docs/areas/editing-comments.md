# Escrever código e comentários de linha

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/editing/`, `features/comments/`). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Escrever código: pares, aspas e indentação (`ui-app/src/features/editing/`, 2026-12-02)

Feature tipada (A7/A8). `domain/auto-edit.ts` (puro: texto + selecção → a edição, ou `null` e a tecla segue) fecha
`()`/`[]`/`{}` e as aspas da linguagem (nunca o `'` no Rust; nunca depois de uma letra, de `\` ou a fechar uma string
aberta na linha), passa por cima do fecho que está à frente, envolve a selecção, indenta no Enter (um nível depois de
um opener ou do `:` do Python/YAML; `{|}` abre o bloco), põe o `}` no nível do `{` dele, indenta várias linhas com
Tab/Shift+Tab e apaga um par vazio ou um nível com o Backspace. A unidade é a do ficheiro (`detectIndent` do
`lsp/domain/safe-format.ts`); sem indentação, tabs no Go/Makefile, a do curso no Learning Track, senão 4 espaços.
`ui/keys.ts::autoEditKey` é chamado no `keydown` da vista do ficheiro (`editor.ts`) e do Learning Track (`learn.ts`),
depois dos atalhos deles; aplica pelo `insertText` (o Ctrl+Z e o `input` de sempre). GOTCHA: o AltGr chega como
Ctrl+Alt no WebKitGTK (o `{` de um teclado português) — só Ctrl ou só Alt é atalho. A textarea do Learning Track tem
o `data-path` do ficheiro do exercício (sem ele o completion por palavras não sabia a linguagem e só abria com
Ctrl+Espaço); sem servidor, as sugestões juntam às palavras dos ficheiros as palavras-chave da linguagem
(`lsp/domain/keywords.ts`, kind 14). Testes: `tests/editing.test.ts`, `tests/learn.frameworks.test.ts`, os de
`lsp.fallback-*` e o passo `editing` do auto-teste (o `insertText` real, o cursor, a gravação e o Ctrl+Z).

## Comentários de linha para o Co-Dev (`ui-app/src/features/comments/`)

Feature nova e tipada (governada por A7/A8), ao estilo do «Start discussion» do Antigravity: com o
ponteiro no editor, um botão na margem da linha abre uma caixa por baixo dela; «Add Comment to Chat»
(ou Ctrl+Enter) põe o comentário no compositor do Co-Dev como um chip com o código dessas linhas,
pelo `codev.ask` partilhado (`intent: "chat"`, `send: false`, contexto `kind: "comment"`) — juntam-se
vários e o humano escreve o pedido. Uma selecção que contém a linha alarga o comentário a ela toda.

```
features/comments/
  domain/comment.ts          linhas (offset/ponteiro → linha), intervalo pela selecção, rótulo e o
                             contexto para o agente. PURO.
  application/               ports.ts (EditorPort, AskPort) + line-comments.ts (abrir/descartar/juntar).
  ui/                        view.ts (botão e caixa DENTRO da .ed-wrap, fora do #ed-gut/#ed-hl que o
                             paintEd redesenha — e longe dos cliques de breakpoint da margem),
                             hooks.ts (rato, teclado, acções `comments:*` no despachante partilhado),
                             messages.ts (en/ptAO: o `.ed` está no TR_SKIP do motor de tradução).
  infrastructure/editor.ts   a textarea `#ed-ta` e a raiz do workspaceStore (sem window).
  index.ts                   raiz de composição (corre no browser e na app).
```

Não comenta por cima de uma proposta do Co-Dev (os números de linha não seriam os do ficheiro).
Testes: `tests/comments.domain.test.ts` (domínio + caso de uso) e `tests/comments.editor.test.ts`
(no editor real do harness: posição do botão, caixa, Ctrl+Enter/Esc/lixo, o pedido ao `codev.ask`).

**Fase 8 (Orca/Cursor/T3 só como referência, 2026-12-06): comentar linhas de um diff e arrastar para o compositor.**
- **Num diff:** o painel do turno (`#td-side`, a tabela `.td-patch`) e o separador de diferenças (`features/diff.ts`,
  a `.diff`) marcam o diff (`data-dc-path`, `data-dc-src`: o turno ou o rótulo do separador) e cada linha de código
  (`data-dc="add|antiga|nova"`, o código em `.td-code`/`.dc-code`; os cabeçalhos `@@` não têm marca). A feature lê isso
  (`ui/diff-view.ts`), o caso de uso `application/diff-comments.ts` guarda o intervalo (Shift+clique noutra linha do mesmo
  diff alarga a partir da linha onde abriu) e o domínio puro `domain/diff-comment.ts` faz o chip (`main.rs:+2–3`, ou
  `−n` só com removidas) e o texto: onde (as linhas da versão nova; só removidas, as de antes), o diff escolhido e até 3
  linhas de cada lado (`AROUND`), o comentário. O botão `#dc-btn` é fixo no ecrã por cima da linha (os dois diffs rolam
  em contentores diferentes; rolar esconde-o) e a caixa `#dc-box` entra NO FLUXO logo a seguir à última linha escolhida
  (uma `tr` com `colspan` na tabela). Acções `comments:diff-*` no despachante partilhado; outro separador fecha-a.
- **Arrastar:** cada linha do explorador é `draggable` e leva o tipo próprio `application/x-dxtutor-path` (`app/drag.ts`:
  a chave e se é pasta; o `text/plain` é o caminho relativo); a `#ag-compose` só aceita esse tipo ou ficheiros do
  sistema (estes vão ao `readFiles`, como o «+»). A chave passa a relativa pelo `ComposerHost.shortPath` e o
  `mentionOf` (uma pasta acaba em `/`, a raiz é `./`); no pedido, as pastas vão numa linha à parte («Pastas
  mencionadas») e o texto dos ficheiros não mudou. Os listeners ficam na `#ag-compose` (sobrevive às remontagens; cada
  avaliação troca os da anterior). Nenhum golden mudou (o explorador e os diffs não entram neles).
- Testes: `tests/comments.diff.test.ts` (domínio, caso de uso e as duas vistas reais), o caso «largar» de
  `tests/codev.composer.test.ts` e o de `tests/explorer.u4c.test.ts`.
