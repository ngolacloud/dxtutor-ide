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
- **Tokens e árvore por linha (ADR-0018 G9a):** `hood_syntax` (`tutor_eval::syntax`) lê o ficheiro sem o correr — Rust no
  próprio processo, Python pelo `python3` — e o separador «Tokens and tree» mostra os da linha escolhida. Os comentários
  normais do Rust não são tokens; um `///` é um só, como está escrito. Testes: `cargo test -p tutor-eval syntax`.
- **O bytecode da JVM (ADR-0018 G9b, 2026-12-23, `tutor_eval::jvm`):** `hood_java_bytecode` compila só o ficheiro no ecrã
  numa pasta temporária (`javac -proc:none`: nenhum processador de anotações corre, e o programa também não) e lê o
  `javap -c -l`. Um ficheiro que usa outras classes do projecto mostra os erros do `javac`. O JDK procura-se no `JAVA_HOME`,
  no `PATH`, nos sítios do plugin de Java e nos `openjdk@N` do Homebrew. O Java não tem traço, tokens nem corrida medida
  (`isTraced`). Testes: `cargo test -p tutor-eval jvm`, `hood.test.ts`, passo `hoodJava`.
- **O motor do «Under the hood» (2026-12-22):** a execução medida e os traços correm num contentor: Delonix, senão o Docker,
  senão o Podman desta máquina (`container::settle_default_engine`, numa thread do `setup`, pelo PATH da shell de login);
  nunca a máquina sem contentor, a não ser por `DXTUTOR_SANDBOX_ENGINE=host`. Uma imagem em falta descarrega-se ANTES da
  corrida (`ensure_image`, até 15 min; a `rust:1-slim` tem ~1 GB), fora do tempo limite do programa. O `hoodReal` só corre
  essas partes com as imagens já cá: um auto-teste não descarrega nada.

- **As threads no traço de execução (ADR-0018 G9c, 2026-12-23, `tutor_eval::timeline`):** cada passo leva a thread, o
  relógio e o CPU dela (`Mark`); as faixas (`lanes`) dão a cada linha o tempo até ao passo seguinte DESSA thread. O Python
  segue-as pelo `threading.settrace`; no Rust instrumentam-se as closures com bloco dadas a um `spawn`, que só mostram as
  variáveis delas (referir uma de fora movia-a para dentro). «Parada» é medido (≥ 5 ms, a maior parte fora do CPU), nunca
  adivinhado; o CPU por thread do Rust vem do `/proc/thread-self/schedstat`, por isso só existe no contentor ou no Linux.
  Um programa que não acaba pára aos 10 s com o que já se viu (`STOP_S`, `__dxtutor_watch`), antes do limite de quem o
  corre. A pilha e «o que mudou» são os da thread do passo. GOTCHA: no Python um passo vem ANTES da linha dele; no Rust vem
  depois, salvo numa expressão de cauda ou num desvio (`before`). Uma só thread: a vista não muda. Testes: `timeline.rs`,
  os `trace_*` com `--ignored` (também com `DXTUTOR_SANDBOX_ENGINE=docker`) e o passo `traceThreads` do auto-teste.
- **O heap no traço de execução (ADR-0018 G9d, 2026-12-23):** cada variável leva o objecto para onde aponta (`Var.at`) e
  cada passo os objectos (`HeapObject`; `None` = os do passo anterior dessa thread). É lido do programa, nunca deduzido do
  código: no Python o `id()` e os elementos (sem correr o `__iter__` nem as propriedades do aluno), até 30 objectos de 8
  elementos por passo e `HEAP_TOTAL` no traço, dito nas notas; no Rust o endereço do que um `Vec`, `String`, `Box`, `Rc` ou
  `Arc` guarda e os contadores dele (`__DxtutorOwns`) — o que está dentro vem do `Debug`, sem setas entre objectos, porque o
  Rust não o diz a correr. O desenho é `domain/heap.ts` (SVG com medidas próprias, sem layout). **As variáveis do Rust:** cada
  leitura vai numa linha só dela e tiram-se só as que o `rustc` recusa (`without_failed_reads`; um valor já movido); antes,
  uma só referência ou um valor movido fazia perder as variáveis todas. GOTCHA: o `rustc` acusa só a PRIMEIRA leitura depois
  de um valor movido, por isso são várias voltas. Testes: `trace_*heap*` com `--ignored`, `hood.test.ts` e o passo
  `traceHeap`.
