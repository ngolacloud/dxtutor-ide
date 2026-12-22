# Explain · Code review · Under the hood

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/codereview/`, o painel `#cr-side`). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Segunda feature extraída: Explain · Code review · Under the hood (`ui-app/src/features/codereview/`)

Primeira aplicação do procedimento da skill `extract-feature` a uma segunda
feature (ADR-0002, Fases 0–4 concluídas). Mesmas camadas e mesma regra de
dependências do Co-Dev, em menor escala:

```
features/codereview/
  domain/          types.ts, review.ts (reviewFindings), scoring.ts (severidade/score). PURO.
  application/     ports.ts + review-engine.ts (orquestração Explain/Code-Review/Hood, deps injectadas).
  ui/              actions.ts (1 listener delegado no document: data-action + data-on).
  infrastructure/  legacy-bridge.ts — ÚNICO ficheiro que toca window.*.
features/codereview.ts  RESÍDUO strangler + raiz de composição: compõe o motor com os
                   adaptadores do bridge, é dono do DOM/markup (renderCreviewView/renderHoodView)
                   e re-publica os shims window.* (v6.ts/debug.ts ainda resolvem por global).
```

Governada pelas mesmas A7/A8 (está em `FEATURES`). No desktop com pasta, a tab de Code
review junta às regras locais os analisadores reais do projecto (`review_code`, âmbito
`file`, pelo adaptador `infrastructure/tauri.ts`; ADR-0006 R2e2).

**Painel de documento ao lado do código (2026-11-26).** O Explain e o Code review já NÃO respondem no chat
do Co-Dev: abrem o `<aside id="cr-side">` dentro da `.ebody` (irmão do `#ebody`, sobrevive à troca de
separadores, mas só se vê ao lado de um separador com ficheiro — nos outros o `tabs.ts` põe `no-file` na `#ebody` e o CSS
tira-o do caminho; a classe `.cr-split` e a var `--cr-w` encolhem o editor e o minimapa; arrastável). O caso de
uso é `application/doc-session.ts` (portas `ai`/`files`/`tests`/`view`; um pedido novo nunca deixa o antigo
pintar), o markdown é analisado no domínio (`domain/markdown.ts`, sem lookbehind — WebKitGTK) e desenhado
em `ui/doc-view.ts` com o `hlLine` do editor; os pedidos ao modelo estão em `domain/prompts.ts` (secções
fixas, linhas `L12` clicáveis). Sem modelo, o Explain mostra o resumo local. A revisão pede o ficheiro inteiro
num bloco ```<lang> improved: o painel mostra-o com realce ou diferenças, «Apply», «Apply & test» (a suite
pelo `run_tests`, o mesmo do agente) e «Revert»; a falhar, «Fix the failing tests» manda a saída ao modelo.
A revisão interactiva (filtros por severidade, excerto do código por achado, «Fix with AI», «Dismiss») é a
mesma no painel e na tab `creview` (o «Open as tab»); as acções da revisão levam `caminho|valor` no `data-on`.
Os 3 goldens da tab de Code review foram regenerados de propósito nesta mudança (ecrã novo pedido pelo
dono); os do «Under the hood» não mudaram. Testes: `tests/codereview.doc.test.ts`.

**As sugestões sabem onde vão (2026-12-20).** Uma sugestão do Explain deixou de ser um bloco solto numerado de 1:
o pedido manda o modelo pôr no info do bloco as linhas que ela substitui (```` ```rust L12-L20 ````), e
`domain/suggestion.ts` (PURO) lê esse alvo — do info, ou da última linha citada na prosa antes do bloco — e
confere-o contra o ficheiro. Com alvo, o bloco leva os números REAIS, o rótulo `L12–L20` abre o ficheiro lá
(`cr:goto`) e «Rever no código» (`cr:block-review`) põe a sugestão no sítio e manda o ficheiro para a MESMA
revisão de hunks do Co-Dev (`proposeInEditor`): a decisão é no editor, bloco a bloco, **sem pedir nada ao
modelo** — o «Apply» antigo (`cr:apply-block`, uma ida ao modelo para integrar) fica só para os blocos que não
dizem o sítio. **GOTCHA-linhas-velhas:** o modelo contou as linhas do ficheiro como ele estava, e a pessoa (ou
um bloco aceite antes) pode tê-lo mudado — por isso o `retarget` confere o texto que estava naquelas linhas e,
se andaram, procura-o no ficheiro actual; aparecendo mais do que uma vez, ou nenhuma, **não se escreve nada** e
diz-se porquê. Um bloco que não é código do ficheiro (`bash`, `text`, `json`, `diff`…) nunca ganha alvo. Nenhum
golden mudou. Testes: a parte «onde vai uma sugestão» e «view — um bloco que diz onde vai» de
`tests/codereview.doc.test.ts`.

Nota: ao contrário do Co-Dev,
o markup (`renderCreviewView`/`renderHoodView`) vive no resíduo de composição
`features/codereview.ts`, não num `ui/*-view.ts` — por isso `ui/` só tem
`actions.ts`. A tabela de acções fica no resíduo (único sítio com o bridge à mão).
- **O motor do «Under the hood» (2026-12-22):** a execução medida e os traços correm num contentor: Delonix, senão o Docker,
  senão o Podman desta máquina (`container::settle_default_engine`, numa thread do `setup`, pelo PATH da shell de login);
  nunca a máquina sem contentor, a não ser por `DXTUTOR_SANDBOX_ENGINE=host`. Uma imagem em falta descarrega-se ANTES da
  corrida (`ensure_image`, até 15 min; a `rust:1-slim` tem ~1 GB), fora do tempo limite do programa. O `hoodReal` só corre
  essas partes com as imagens já cá: um auto-teste não descarrega nada.
- **Os tokens e a árvore de uma linha (ADR-0018 G9a, 2026-12-23, `tutor_eval::hood::syntax`):** o separador «Tokens & tree»
  do «Under the hood (real)» chama o `hood_syntax` uma vez por ficheiro aberto. O código só é LIDO: o Rust pelo
  `proc-macro2` e o `syn`, o Python pelo `tokenize` e o `ast` do `python3 -I`. A árvore vem plana, pela ordem de leitura e
  com a profundidade; o que está numa linha e o que a envolve sai do `syntaxAt` (`domain/rules.ts`). GOTCHA: um comentário
  `///` chega ao Rust como `#[doc = "…"]`, com o lugar do comentário em todos os tokens (mostra-se como foi escrito); um
  `//` não é um token. Um ficheiro que não faz parse fica com os tokens e diz a linha do erro. Até 20 000 tokens e nós
  (`cut`). Testes: `hood/syntax/tests.rs`, `tests/hood.test.ts` e o passo `hoodSyntax` do auto-teste.
