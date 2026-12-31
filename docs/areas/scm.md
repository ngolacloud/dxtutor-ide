# Source Control, git real e IA nas acções git

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/scm/`, `tutor_eval::gitwork`, mensagens de commit e pull requests). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Terceira feature extraída: Source Control + motor git (`ui-app/src/features/scm/`)

Terceira aplicação do procedimento `extract-feature` (ADR-0002, Fases 0–4
concluídas). Mesmas camadas e regra de dependências:

```
features/scm/
  domain/          types.ts, graph.ts (computeGraphLayout — lanes do DAG),
                   status.ts (statusOf/listChanges), gitflow.ts (isFlow/slug),
                   author.ts (resolveAuthor). PURO.
  application/     ports.ts + scm-engine.ts (makeScmEngine: gitInit/commit[v4]/
                   commitV2/checkout/gitMerge/gfStart/gfFinish/stage/discard, deps
                   injectadas; Date.now/Math.random como clock/ids; `store.repo()` e a
                   porta `flow` — ver abaixo).
  ui/              actions.ts (1 listener delegado: data-action + data-on).
  infrastructure/  legacy-bridge.ts — ÚNICO ficheiro que toca window.*.
features/scm.ts    RESÍDUO strangler + raiz de composição: DONO do estado (GIT/LANE/
                   STAGED/BRANCH/COMMIT_MSG/COMMITS/AUTHOR/GSEL) e do DOM
                   (renderScmPane/gfGuide/gfPrompt/pickBranch/drawTimeline/openGraph);
                   compõe o motor com os adaptadores do bridge e re-publica os shims
                   window.* (app.ts/v5/v6/bridge/pair + VIEW.graph/XC.git/checkpoint
                   ainda resolvem o motor por global).
```

Governada pelas mesmas A7/A8 (está em `FEATURES`). Como o codereview, o markup vive
no resíduo de composição `features/scm.ts` e `ui/` só tem `actions.ts`. **Sem git simulado
(ADR-0006, R1d):** `gitInit` dá um modelo VAZIO (sem ramo nem commits); só há repositório
quando `store.repo()` — no desktop `DXR.git` (a pasta aberta é um repo), no browser nunca.
Sem repo, commit/checkout/merge/gitflow recusam com aviso e o pane diz-o (com `git init` no
desktop com pasta); com repo, o motor é o espelho optimista e o git real vem da porta
`desktopPorts.scm` (platform/desktop/git.ts; o `syncGit` reconstrói o DAG do `git log`).
**Numa sessão PairCode, o git é do anfitrião:** as seis operações publicadas (`commit`, `commitGit`, checkout, merge,
início e fim do gitflow) perguntam ao `pairState.gitAt()` antes de tudo o resto e, no convidado, param e dizem em que
máquina corre o git. Não se volta a guardar isto trocando nomes no `window` (era assim até 2026-12-21): quem os chama por
dentro não passa por lá, e um nome que sai do `window` perde o guarda sem nada falhar. O repositório do convidado
nunca esteve em risco (`R.root`/`R.git` ficam vazios durante a sessão); o que se perdia era a explicação.
GOTCHA-commit: o botão «Commit» usa o commit v2 (`commit` do `scm.ts`); o Ctrl+Enter e os
auto-commits (board, terminal, agentes) usam o v4 git-aware (`commitGit`); no desktop
OS DOIS passam pela porta (commit real), tal como checkout/gitMerge/gfStart/gfFinish. As
acções do pane (commit, ramos, Ctrl+Enter, prompt e fim do gitflow) chamam as versões
PUBLICADAS (A0.5, docs/v2/UI-AUDIT.md: o bug aberto desde f07dbc1 está fechado), e o gitflow do motor (`gfStart`/`gfFinish`)
encadeia checkout/merge pela porta `flow`, ligada às mesmas — nunca às locais. Rede
de segurança em `tests/scm.golden.test.ts` (goldens do pane + caracterização do motor sobre
o histórico da fixture `tests/fixtures/sample-history.ts`, que o harness aplica com
`REPO=true`), `tests/scm.norepo.test.ts` (sem repositório + ligação do gitflow),
`tests/scm.desktop-port.test.ts` (cada entrada do pane consulta a porta desktop) e
`tests/scm.domain.test.ts` (domínio puro).

**Acabar um ramo de gitflow (2026-12-31).** A paleta, o menu Project, o painel e o grafo chamam o `finishFlow`
(`application/gitflow-finish.ts`): pede a aprovação com os comandos exactos, audita e só diz o resultado quando o git acabou
(`MergeResult.done`). Sem `develop` (ou `main`, numa release) recusa; antes criava-o. No desktop é um só trabalho da fila, que
pára no primeiro passo que falhe ou deixe conflitos: uma release nunca leva a tag sem o merge, e o ramo só se apaga no fim.
Testes: `tests/scm.gitflow-finish.test.ts`.

### Git real da r23 F3 (`features/scm/`, `tutor_eval::gitwork`)

O Commit Graph saiu de `features/graph.ts` para `features/scm/` (`domain/refs.ts`, `search.ts`, `activity.ts`,
`conflicts.ts`; `application/graph-screen.ts`, `hunks.ts`, `undo.ts`, `merge3.ts`; `ui/graph-view.ts`,
`hunks-view.ts`, `merge3-view.ts`; composição em `graph-screen.ts` e `extras.ts`). O backend é o módulo
`crates/tutor-eval/src/gitwork.rs` (refs, hunks, undo, previsão de conflitos, merge): git CLI e saída de máquina,
com testes contra repositórios reais. Regras:
- Tudo o que muda o repositório fora do editor passa por `approved(…)` (diálogo partilhado + `audit_record`
  antes e com o resultado); o commit, o checkout e o merge locais não pedem aprovação porque o undo os repõe.
- Antes de cada operação, `undo.snapshot(rótulo)` (refs em `refs/dxtutor/undo/<n>`). A fotografia guarda também os
  ficheiros não seguidos que o git não ignora (ADR-0013 S6.3; medido: o `read-tree --reset -u` do restauro escrevia POR
  CIMA de um e perdia-o), num commit próprio feito com um índice privado (terceiro pai do commit do undo, para o
  `git gc` o guardar); o restauro devolve-os com `git restore --source=<ele> --worktree` depois da árvore e antes do
  índice, mostrado na aprovação. Tecto dito no plano (`# not kept …`): 1 MiB por ficheiro, 16 MiB e 1000 ficheiros.
  Testes: `cargo test -p tutor-eval gitwork` e o passo `undo` do auto-teste.
- As referências internas do dxtutor (`refs/dxtutor/*`: undo, review, cp, pr) não são história da pessoa: quem lê «todas
  as refs» usa `git::ALL_REFS` (`--exclude=refs/dxtutor/*` ANTES do `--all`), nunca o `--all` sozinho — senão o JSON do
  undo aparece como um commit no Changelog, no grafo e nos contribuidores. Teste: `the_history_leaves_out_dxtutors_own_refs`.
- O commit do desktop respeita o índice (hunks em stage); a UI de hunks e o undo só aparecem no desktop com
  repositório, por isso os goldens do pane não mudam.
- F3b: sync (`git_sync_plan`/`git_sync`, nunca `--force`, o backend só corre o comando aprovado), o módulo
  `tutor_eval::gh` (só leitura; sem `gh` diz «not installed») com o Launchpad, o ciclo de vida do commit (tabela
  `test_results` na base do Project, migração 8, gravada pelo Testing), o Commit Composer (`git_commit_paths`) e as
  lanes (`git_lane_commit`, sem checkout) atrás de «Git: Lanes (experimental) on/off», desligadas por omissão.

### O git da UI pelo backend (ADR-0012, uma área por fatia)

Cada área passou a um comando `git_*` com as regras do backend, e o `exec` recusa `git` (`GIT_VIA_EXEC`) salvo no
auto-teste, que verifica o repositório com o próprio git; o A12 do `arch-check` reprova um `git` pelo `exec` escrito na
página. Uma área nova que precise de git ganha um comando `git_*`. Passaram:
- **A pasta aberta** (`platform/desktop/workspace.ts`): `git_opened(root)` diz se a pasta está num repositório, o prefixo
  dela e o `git status --porcelain=v1 -z` debaixo dela (sem o prefixo; o caminho antigo de um rename salta);
  `git_head_texts(root, paths)` dá o texto do `HEAD` de cada caminho num só `git cat-file --batch`, lido em bytes (um
  binário chega com U+FFFD, como o `exec` o dava; um caminho com fim de linha vai sozinho). `tutor_eval::gitwork::opened`.
- **O grafo** (`platform/desktop/git.ts`, o `syncGit`): `git_graph(root)` dá o ramo actual (`rev-parse --abbrev-ref
  HEAD`, mesmo antes do 1.º commit), os últimos 400 commits de todas as refs (`log` com `ALL_REFS`, `--date-order --name-only`, hashes
  inteiros, hora em segundos) e os ramos e as tags (`for-each-ref`, uma tag anotada já com o commit).
  `tutor_eval::gitwork::graph`.
- **O ramo e o repositório** (`platform/desktop/git.ts`): o «git init» (`git_init`, `init -b main`), o checkout e o ramo
  novo do pane e do gitflow (`git_checkout`/`git_create_branch`, sempre com `--`; o ramo confirma-se depois com
  `git_branch`), a tag do release/hotfix (`git_tag`, anotada; uma tag que existe nunca é movida) e o fim de um ramo do
  gitflow (`git_delete_branch`, `branch -d`, nunca `-D`). Nomes com ar de opção são recusados (`git::ref_arg_ok`); uma
  recusa chega ao aviso com as mesmas palavras de antes («git checkout: …»). `tutor_eval::git`.
- **O commit e o merge** (`platform/desktop/git.ts`): o commit do pane, do Ctrl+Enter e dos auto-commits
  (`git_commit_changes(root, message, paths, whole)`: o que já está no índice vai como está — os hunks em stage —, os
  `paths` que lá não estão juntam-se quando foram postos inteiros ou com o índice vazio, como no VS Code; um ficheiro
  novo que já não está no disco — apagado fora do editor, num terminal, com o pane ainda a listá-lo — fica de fora, porque o
  `git add` recusava-o e levava o commit inteiro; os trailers do
  RF-T02 num parágrafo da mensagem; a identidade do git e o secret scan antes, e uma recusa do scan chega ao `guard`
  partilhado com o mesmo texto de antes; devolve a linha de resumo do git; um commit recusado — um hook, o scan — deixa o
  índice como estava (`IndexCopy`) e o pane recupera a mensagem, as alterações e o stage: `keepAfterRefusal`) e o merge do grafo e do gitflow
  (`git_merge_branch(root, src, message)`: `merge --no-ff -m … -- <ramo>`; em conflito fica a meio e abre o separador
  Merge, outra falha é desfeita com `merge --abort`). `tutor_eval::git::commit_changes`/`merge_branch`.
- **A identidade e os commits do Project**: o pane Conta (`bridge.ts`) e o «meu» do Project lêem quem assina os commits
  por `git_identity(root)` (`config --get user.name`/`user.email` da pasta, a dela e depois a global; `null` = a pasta
  pessoal), e o Project liga às issues os commits de `git_stamps(root, max)` (`log` com `ALL_REFS`, `-n <max>`: hash, assunto, hora em
  ms; o erro do git fora de um repositório). `tutor_eval::git::identity`/`stamps`.
- Testes: `cargo test -p tutor-eval gitwork::opened gitwork::graph git::tests` (repositórios reais) e os passos `open`,
  `graph`, `commit`, `gitflow`, `merge3`, `scm` e `scmPaneButtons` do auto-teste.

### Arrastar um ramo no Commit Graph (ADR-0018 G3)

A etiqueta de um ramo (na linha ou na barra lateral, local ou remoto; nunca uma tag) larga-se sobre outra:
`graph:branch` no `graph-screen.ts` → `gitExtras.dropBranch` → `domain/branch-drop.ts`. O git só faz merge e rebase no
ramo actual, por isso um dos dois tem de ser ele e o gesto nunca troca de ramo: largado sobre o actual sugere o merge,
o actual largado sobre outro sugere o rebase. Um gesto pode ser um engano: ao contrário do merge do gitflow, este merge
pede aprovação com o comando e fica auditado; o rebase abre o plano de sempre. Os dois tiram antes a fotografia do undo.
Sem rato: «Git: Merge or Rebase with a Branch…» na paleta. O plano do rebase diz quantos commits a base tem a mais
(`behind`): sem isso, só com `pick` dizia «não muda nada» e um rebase simples nunca arrancava. Testes: `scm.git-extras`,
`scm.graph`, `cargo test -p tutor-eval gitx`, passo `branchDrop` do auto-teste.

### O pane e o grafo à GitLens (2026-12-22)

Pedido do dono: o Source Control no estilo de um GitLens avançado. O markup do pane saiu do `renderScmPane` para
**`ui/pane-view.ts`** (puro: recebe o modelo que o `features/scm.ts` monta e devolve HTML; sem `window`). O que mudou:

- **Cartão do repositório** (`.sc-repo`): o ramo numa etiqueta, o upstream com `↑`/`↓` (ícones `arrow-up`/`arrow-down`)
  e os botões Fetch/Pull/Push (a mesma `sync.run` do Commit Graph, com aprovação), o projecto, «último commit há …» e as
  alterações. O upstream vem das refs do grafo (`setPaneTrack`, ligado em `graph-screen.ts`): no desktop com repositório
  o pane pede o `git_refs` uma vez e redesenha quando chegam (não enquanto se escreve a mensagem). No browser e nos
  goldens não há upstream: o cartão mostra só o ramo.
- **Secções que recolhem** (`scm-sec`, `aria-expanded`), com contagem e acções ao passar: «tudo para o stage»
  (`scm-stage-all`) e «tirar tudo» (`scm-unstage-all`) — só chamam o `stage` de cada ficheiro, sem regra nova.
- **Ficheiros**: selo do estado (`M`/`U` num quadrado), o «+n −n» das linhas (`domain/status.ts::lineDelta`, por
  multiconjunto de linhas, O(n), sem LCS — exacto quando as linhas não se repetem) e ícones em vez dos glifos `↗ ↶ + −`.
- **Ramos** com a cor da lane e HEAD; **commits** num carril de grafo (ponto da lane, merge oco, o primeiro com anel),
  iniciais com cor por autor (`avatarOf`, 8 cores), data relativa pelo catálogo (`ago`, «1 d ago»/«há 1 d»), etiquetas
  de ramos e tags, e um **cartão ao passar** (autor, data, mensagem inteira, hash, refs).
- **Commit Graph**: as etiquetas ganham ícone (ramo, remoto, tag), a linha seleccionada a barra da sua lane, as iniciais a
  cor do autor, a barra lateral um cabeçalho mais limpo. Os textos das etiquetas ficaram iguais (`● develop`, `↓2`).
- **Nenhum `style=` novo**: as cores das lanes e dos autores são classes (`ln-0…6`, as do `LANE`, e `av-0…7`); saíram os
  `style=` das linhas de ramo/commit do pane, da mini-timeline (`.sc-tl`) e o `--c`/`background` das etiquetas e
  iniciais do grafo. Ícones novos no `P` do `boot.ts`: `minus`, `discard`, `tag`, `commit`, `stash`, `arrow-down`
  (`minus` e `commit` na lista `THIN` do `icons:check`).
- **Teclado**: as linhas de ficheiro, ramo e commit têm `role="button"` e `tabindex="0"`; o `ui/actions.ts` corre a acção
  de clique com Enter/Espaço quando o foco está NA linha (nunca num botão dentro dela).
- **Goldens regenerados de propósito**: os 4 do pane com repositório (`scm.golden.test.ts`: develop, staged, feature/,
  main). Os 2 sem repositório (`scm.norepo`) não mudaram. Testes que mudaram por decisão: `i18n.catalogs` (o «✓» do
  botão é um ícone, o texto é «Commit em …») e `scm.git-extras` (o pane do desktop lê também o `git_refs`). Novo:
  `tests/scm.pane.test.ts` (`lineDelta`, cores, secções, stage de tudo, teclado).

### O Commit Graph em colunas, à GitLens (2026-12-22)

Pedido do dono: com muitos ramos as lanes empurravam a mensagem, o autor e a data para fora do ecrã.

- **Colunas** com cabeçalho sempre à vista: ramo/tag · grafo · mensagem · autor · commit · data (`.gl-cols`, a mesma grelha das
  linhas, `--cols`). O `.gl-scroll` é o que rola; a barra, a actividade e o commit escolhido (`.gl-det`) ficam fixos.
- **A coluna do grafo tem um tecto** (`graphScale`: 260 px ou 22% de um separador estreito, nunca menos de 96): as lanes
  apertam-se. Com espaço, o nó leva a inicial do autor; apertadas, é um ponto; um merge é sempre um ponto pequeno. Há um só
  `<circle>` por commit (o auto-teste conta-os). As linhas saem de lado com cantos redondos.
- **Etiquetas** à esquerda, ligadas ao nó por uma `<line>` (não um `path`): a primeira e «+n»; ao passar, todas.
- **Mensagem**: o tipo já está no chip, por isso fica o âmbito e o texto; a mensagem inteira está no `title` e no detalhe. As dos
  merges ficam mais apagadas.
- **Largura do separador** (container `glview`): sai primeiro a barra lateral e o hash, depois o autor. Um `ResizeObserver`
  redesenha só quando a largura muda de escalão (60 px).
- Secções vazias da barra lateral nascem fechadas. Testes: `tests/graph.layout.test.ts`, `tests/scm.graph.test.ts`.

## A IA nas acções git (fase 7a, `src-tauri/src/git_ai.rs`, `features/scm`, 2026-12-06)

Fase 7 (Orca/Cursor/T3 só como referência), partida em duas: a 7a (esta) e a 7b (o «Create PR» do Source Control, com
título e corpo redigidos, base e PRs empilhados). Regras:
- **A mensagem de commit** (`git_ai_commit_message(root, paths, provider, model)`, async, o comando 376): o RUST lê o
  diff (o índice quando tem algo — hunks incluídos —, senão os caminhos nomeados contra o HEAD e os novos que o git não
  ignora; `--no-ext-diff --no-textconv`; 20 KB, 6 KB por ficheiro, lock files só pelo nome; `NOTHING_TO_COMMIT:` sem
  nada), os 12 últimos assuntos (o estilo e a língua do repositório) e o ramo, e pede ao modelo LEVE do fornecedor do
  Co-Dev (`git_ai::light_model`: Haiku no Claude, um Flash no Gemini, senão o configurado; a rota do gateway nunca é
  adivinhada — sem rota, erro), esforço baixo, 400 tokens, sem fallbacks; a política do gateway e a redacção valem como
  em qualquer chamada. A resposta é limpa (`clean_message`: cercas, aspas, `Co-Authored-By`/`Signed-off-by`/«generated
  with» fora) e vai para a caixa — NUNCA se commita sozinha; o aviso diz o modelo, os tokens e o custo. A UI só manda os
  caminhos que o pane commitaria (`commitRels`), nunca o diff.
- **A caixa da mensagem** no desktop com repositório é um `<textarea id="scm-msg">` com «✦» (`extras.ts::commitBox`; o
  corpo de uma mensagem precisa de linhas); no browser e nos goldens fica o `<input>` (nenhum golden mudou). O «✦ Write
  the commit message» e a paleta «Co-Dev: Write Commit Message» passaram a este rascunho barato.
- **«Corrigir com IA»** (`application/git-ai.ts`): um commit do desktop que falha (o `gitOk` guarda a saída inteira em
  `output`; uma recusa do secret scan guarda o erro do backend em `cause`) fica num cartão por baixo do botão
  (`commitFailureCard`: `secret`/`hook`/`other`, as pré-visualizações já mascaradas) até ao commit seguinte passar ou a
  pessoa o fechar. O botão põe no compositor (`codev.ask`, `intent: "fix"`, `send: false`) um pedido de REPARAÇÃO no
  código, que diz sempre para nunca contornar (`--no-verify`, lista de excepções, desligar o hook) e, num segredo, para o
  ler do ambiente/Vault e dizer que tem de ser rodado. O `tests/scm.git-ai.test.ts` prova o texto nas duas línguas.
- **Operações pausadas** (`gitwork::paused_op`, `MergeState.kind`): o separador Merge serve também um rebase, um
  cherry-pick e um revert parados em conflitos — «Continuar» é `git <op> --continue` (com `GIT_EDITOR=true`, depois do
  secret scan) e «Abortar» `git <op> --abort`, aprovados e auditados (`git.<op>.continue`/`.abort`); os lados dizem o que
  o git quer dizer (num rebase o «nosso» é a base nova); «✦ Resolver tudo com IA» junta os ficheiros em conflito num só
  pedido (`conflictBlocks`, 6 KB por ficheiro). Um «Git: Pull» que pára num rebase abre o separador.
- Testes: `cargo test -p dxtutor-ide --lib git_ai`, `cargo test -p tutor-eval gitwork::` (`a_paused_rebase_…`,
  `a_paused_cherry_pick_…`) e `tests/scm.git-ai.test.ts`.

### Criar um pull request do Source Control (fase 7b, `tutor_eval::gitwork::prnew`, `features/scm`)

O separador «Create pull request» (`kind: "git-pr"`; paleta «Git: Create Pull Request…», o botão no «mais git» do pane e
«New pull request…» no Launchpad) propõe o ramo ACTUAL numa base. Regras, no Rust e com testes contra repositórios reais:
- **O plano** (`git_pr_plan(root, base, title, draft)`, só leitura): recusa um HEAD destacado, o ramo por omissão do
  remoto (e `main`/`master`/`trunk`, `publish::NEVER`) como cabeça, uma base igual ao ramo, uma base que o remoto não tem
  em `refs/remotes/<r>/` («fetch first») e nada para propor. As bases oferecidas são o ramo por omissão e os ramos remotos
  em que este assenta (`for-each-ref --merged HEAD --no-merged <r>/<omissão>`, os mais próximos primeiro, ≤ 20); uma base
  é `stack` quando o `gh` tem um pull request aberto com esse ramo como cabeça. Sugere-se a mais próxima que não é a de
  omissão (o empilhado), senão a de omissão. Dá os commits (≤ 50) e os ficheiros (≤ 300) que entram, as alterações por
  commitar que ficam de fora, o pull request que o ramo JÁ tem (então nada se cria: os commits novos chegam lá com o
  push) e os comandos EXACTOS: o push de `<commit>:refs/heads/<ramo>` do `publish` (nunca forçado), o `branch
  --set-upstream-to` se o ramo não o tem, e `gh pr create --base --head --title [--draft] --body-file -`.
- **Criar** (`git_pr_create(…, expected)`): planeia outra vez e só corre se os comandos forem os aprovados; recusa sem
  `gh` ou sem sessão (nunca um login) e com um pull request já aberto; corre o secret scan dos commits (`guard_commit`,
  `Scope::Between(merge-base, cabeça)`: um achado pára antes do push e o `guard` partilhado da UI pede o motivo); mascara
  o título e o corpo (a redacção + os `.env` da pasta); depois o push, o upstream e o `gh`.
- **O rascunho** (`git_ai_pr_message(root, base, provider, model)`): o Rust lê os commits (≤ 30) e o diff desde a base e
  o modelo de pull request do repositório (`.github`/`docs`/raiz, `pull_request_template.md`, ≤ 4 KB), e pede ao modelo
  LEVE (o mesmo `light_model` da 7a, 900 tokens) o título e a descrição — nunca inventa testes; a resposta vai para o
  formulário, nada se cria sozinho.
- **UI** (`domain/pr-new.ts`, `application/pr-new.ts`, `ui/pr-new-view.ts`): «Create» planeia com o título final,
  mostra os comandos no diálogo partilhado, audita (`git.pr.create`) antes e com o resultado e corre pelo `guard` do
  secret scan; uma recusa do backend fica no formulário. Só no desktop com repositório: nenhum golden mudou.
- Testes: `cargo test -p tutor-eval gitwork::prnew` (um remoto bare local e um `gh` falso: a base empilhada sugerida, o
  push de exactamente o commit planeado, o upstream, o corpo mascarado, as recusas sem nada no remoto, o segredo que pára
  o push, o push que precisaria de força), `cargo test -p dxtutor-ide --lib git_ai` e `tests/scm.pr-new.test.ts`.

### O commit que partiu um teste (ADR-0018 G4, `tutor_eval::gitwork::bisect`, `features/scm`, 2026-12-23)

«Git: Find the Commit That Broke a Test (bisect)…» na paleta abre um separador: onde o teste passava, onde falha (`HEAD`),
a ferramenta de testes do projecto (`test_runners`) e, se a pessoa quiser, um só teste.
- **Numa worktree temporária**, destacada, fora da pasta aberta: o ramo, o índice e o trabalho por commitar da pessoa não
  mudam, e um bisect que ela tenha em curso também não (o estado do bisect é por worktree). Sai com a resposta, ao parar ou
  se algo falhar (`Drop` da `Session`). Leva as ligações que a pessoa escolheu para as worktrees e o `node_modules` do
  vitest/jest (sem ele nenhum commit se testava). Os hooks do repositório não correm.
- **As pontas testam-se primeiro.** Se o teste passa onde devia falhar, ou falha onde devia passar, a procura pára e di-lo:
  continuar era culpar um commit inocente. Uma ponta boa que não corre fica como a palavra da pessoa, com aviso.
- **Um commit em que o teste não correu salta-se** (não compila, o teste ainda não existe, falta o runner), nunca conta como
  bom nem mau. Se só sobram saltados, a resposta é a lista de candidatos.
- **Um commit por chamada** (`git_bisect_step`): a UI mostra cada resultado, e «Parar» actua entre dois testes; o teste em
  curso acaba primeiro. Uma procura por pasta (`src-tauri/src/commands/git_bisect.rs`).
- Aprovação com os comandos exactos e auditoria `git.bisect` antes e com o resultado; o backend só corre se os comandos
  ainda forem os aprovados.
- GOTCHA: a prosa do `git bisect` muda entre versões («first bad commit» passou a «first 'bad' commit» no 2.56). O
  resultado lê-se das refs (`refs/bisect/*`), nunca do texto.
- Testes: `gitwork/bisect/tests.rs` (repositórios e testes reais), `commands/git_bisect.rs`, `tests/scm.bisect.test.ts`; passo
  `bisect` do auto-teste.

## A superfície do scm está a sair do `window` (U7p16a, 2026-12-21)

O `features/scm.ts` publicava dez nomes. Saíram quatro — **`gitInit`, `changes`, `commitGit`, `renderScmPane`** — e
ficaram seis.

- **Quem avalia DEPOIS do scm** (ordem do `main.ts`: o scm é o 46.º) **importa-os**: `features/workspace.ts`,
  `features/shell.ts` (o contador do pane), `features/explorer.ts`, `features/termgit.ts`, a ponte do quadro,
  `platform/desktop/git.ts` e o auto-teste.
- **Quem avalia ANTES** usa o registo: a ponte do Code review (44) chama `services.scm!.changes()` no acto.
- O `commitGit` exportado é a versão **publicada** (a que passa pela porta desktop), não a base do motor.

**GOTCHA-declarações-em-dois-sítios.** Um global do scm pode estar declarado em três sítios diferentes, e o
`app/ide-globals.d.ts` **não** é um deles: o `interface Window` do `core.ts`, um `const` solto no
`platform/desktop/types.ts` e, no caso do `commitGit`, um `var` no `pair.ts`. É por isso que cinco módulos chamavam
`changes()` como nome livre e o `tsc` não dizia nada. Antes de tirar um nome do `window`, procura-o nos três e corre o
`npm run ui:test` **inteiro** — nos testes o `w` é `any` e um `w.<nome>` em falta só rebenta em execução.

### As funções do scm fora do `window` (U7p16b, 2026-12-22)

O `commit`, o `checkout`, o `gfStart`, o `gfFinish`, o `stOf` e o `openGraph` já não estão no `window`: importam-se do
`features/scm.ts`, que exporta as versões PUBLICADAS (o guarda do PairCode e a porta desktop), nunca as do motor. Quem os
quer no acto, e trocáveis num teste, lê o `services.scm` (`checkout`, `gfFinish`, `openGraph`, `gitMerge`). No `window` fica
só o estado (`GIT`, `STAGED`, `COMMITS`, `BRANCH`, `AUTHOR`).

Quatro leitores procuravam-nos por nome e teriam ficado sem efeito, sem o `tsc` acusar: «To develop» e «Finish» no Commit
Graph, o botão do grafo nos cartões do quadro e o «criar ramo» do Project, que tinha o `checkout` como opcional. O
`scm.no-window.test.ts` e o passo `scmDoor` do auto-teste carregam em cada um. O `globalCalls` saiu: já ninguém o usava.

**O defeito que lá havia (corrigido em 2026-12-21, #410):** o guarda antigo só trocava um nome `if (typeof f ===
"function")`; desde a U7p3 o `gitMerge` já não estava no `window` e o ciclo saltava-o em silêncio. Nunca foi um buraco de
segurança (na sessão o convidado tem `R.root = null` e o motor recusa); perdia-se a mensagem, e no browser (sem `DXR`) o
merge mexia no espelho em memória do convidado.

A regra fica: **um nome que sai do `window` deixa qualquer decorador que o procure lá mudo, sem erro
nenhum** — é isso que o `if (typeof f === "function")` esconde.

**Os commits no pane estreito (2026-12-23):** abaixo de 260 px a mensagem ocupa a linha e as refs passam para baixo dela;
abaixo de 220 px a data fica só no cartão e as acções do git são uma lista à largura do pane.

**O pane estreito (2026-12-23):** o `.sc` é um contentor (`scm-pane`); abaixo de 300 px a linha de um ramo perde o resumo do
commit, e abaixo de 220 px a etiqueta HEAD e a data: o nome do ramo é o último a ceder.

**Criar o repositório (2026-12-27):** o cartão do chat numa pasta sem git (`platform/desktop/repo-card.ts`) segue o comando:
a correr, a resposta do git (e o botão sai) ou o motivo da falha com «Tentar de novo». Há uma só oferta, a da pasta aberta: a
de outra pasta sai do chat, porque o botão actua sempre sobre a aberta. O «git init» do Source Control partilha o estado. Um
repositório sem commits está no seu ramo (`git symbolic-ref`), não «(detached)». Prova: `tests/repo-card.test.ts`.
