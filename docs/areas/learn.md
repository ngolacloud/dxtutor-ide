# Learning Track e plugins de curso

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/learn/`, `crates/tutor-plugins`, `courses/`, avaliação no devcontainer). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Learning Track + plugins de curso (`ui-app/src/features/learn/`, `crates/tutor-plugins/`)

**A escolha de cursos (`#onb`, 2026-12-23):** uma linha por curso (ícone, nome, «Install» ou «Available»); só o instalado leva resumo, e de onde vêm os
cursos diz-se uma vez, no topo. Fecha-se pelo botão, pelo Escape e fora da caixa, mesmo sem linguagem escolhida (antes ficava presa no ecrã), e
redesenhar no mesmo passo mantém o scroll.

ADR-0005. Os cursos de linguagem são **plugins** (dados, não código): um repo GitHub com
`dxtutor-plugin.json` + cursos no formato `tutor_core::Course` (TOML/JSON), com
`Course.overview` e `Unit.concepts` (o texto de leitura de cada tópico). Os oficiais vivem em
`github.com/ngolacloud/dxtutor-course-<id>`. O catálogo oficial tem no máximo 10 linguagens
(`learn/domain/catalog.ts`): rust, go, python, typescript, java, kotlin, swift, csharp,
cpp, sql.

- **A avaliação sai da IDE (ADR-0008, decisão do dono de 2026-11-28).** O executor é o devcontainer do curso e só
  ele; nenhum curso fica embutido; a sandbox Podman própria, o kind e a avaliação no browser saem; a IDE fica com a UI,
  a instalação dos cursos e o LSP. O contrato é o `tutor_core::grade` (protocolo 1: `GradeRequest` no stdin,
  `GradeReport` no stdout, sem a solução, códigos estáveis) e o avaliador é o `dxtutor-grade` (`crates/tutor-grade`),
  que entra na imagem do curso por uma fase com nome (`FROM …@sha256:… AS grader`) e corre com `run --rm -i --network none`, o curso
  só de leitura em `/dxtutor/course`. `tutor_plugins::load_dir` lê um curso de uma pasta com erros explícitos. Na IDE (F2, crate `tutor-course-env`), um
  curso instalado com `.devcontainer/` prepara-se construindo a imagem (o «Prepare course» de sempre, tipo `container`) e o
  `submit_step` avalia-o no contentor. **Desde a F4a a IDE só avalia no contentor:** `study::all_courses` são só os
  plugins instalados, `submit_step`/`learn_run` correm só no contentor (um curso sem `.devcontainer/` dá
  `COURSE_NEEDS_UPDATE` e a UI oferece «Update the course»), o «Prepare course» é só o build da imagem, o cluster de
  prática só o Delonix, e um cartão oficial por instalar diz «Install» (`lt-get`, instala o plugin oficial pelo id). A imagem do avaliador (`grader/`) publica-se
  numa tag `grader-v<versão>` (`.github/workflows/grader-image.yml`, que a prova em cada PR numa imagem de curso). O primeiro curso assim é o `courses/python` 2.0.0. O conteúdo prova-se com
  `dxt plugin prepare` + `dxt plugin test` (F3a: `dxtutor-grade --check` no contentor do curso; um curso sem
  `.devcontainer/` é recusado pelos dois) e no CI (`course-images.yml`, Docker e Podman). As dependências de um curso
  compilam-se na imagem (`DXTUTOR_CARGO_SEED`/`DXTUTOR_GO_SEED`, `tutor_eval::seed`: ligações só de leitura para a pasta
  da avaliação). **A F4c apagou o caminho antigo:** nenhum curso dentro do binário (o `tutor-core` não tem
  `builtin_courses`; os testes lêem `courses/` do disco por `course::repo_courses`), a cache preparada na máquina
  (`course_cache`; fica o `tutor_eval::course_build`: tempo limite e sementes da imagem), o sandbox Podman, o cluster
  kind, o `odoo_check::run` e o `dxt plugin test --host`. Os runners por linguagem ficam: são o motor do `dxtutor-grade`.
  No avaliador, um passo de contentores ou ao vivo sem a IDE do outro lado responde `LIVE_UNAVAILABLE`. Trabalho novo de
  cursos vai para o devcontainer, nunca para runners novos nem `include_str!`. Testes:
  `cargo test -p tutor-grade` (o binário com o curso de Python do repositório), `-p tutor-core grade` e
  `cargo test -p tutor-course-env` (um runtime falso: plano, build aprovado, opções do `run`, relatórios);
  os passos ao vivo do Kubernetes correm no cluster de prática que a IDE mantém com o delonix da máquina
  (`tutor_course_env::cluster`, estado só dela em `<dados>/dxtutor/practice-cluster`): o avaliador pede cada `kubectl`
  à IDE (`EngineCall.namespace`) e ela decide-o pelo `livecheck::cluster_call` e volta a verificar o manifesto; num Mac
  (`Host::guest`) o delonix corre dentro da máquina Linux dele por `delonix machine ssh`, com o armazenamento do cluster em
  `~/.local/share/dxtutor-practice` de lá: **nunca** pôr um `DELONIX_ROOT` no `delonix` do Mac, que com ele procura outra
  máquina;
  com um runtime a sério, `DXTUTOR_REAL_COURSE_ENV=<curso com .devcontainer/> cargo test -p tutor-course-env -- --ignored` (usa o
  armazenamento de imagens do utilizador: só a pedido; ≈7 min na primeira vez).
- **Fonte única dos cursos: `courses/<id>/`** (plugin oficial completo, publicado em
  `ngolacloud/dxtutor-course-<id>` com `scripts/publish-course.sh`). A UI não traz nenhum curso (o JSON e o
  `sync-ui-courses.py` saíram na F4a); os testes da UI usam `ui-app/tests/fixtures/learn/rust-course.json`, o DTO do
  backend de duas unidades do Rust (`get_course`), que o teste `the_ui_learn_fixture_is_the_backends_course_dto` compara
  (`DXTUTOR_WRITE_UI_FIXTURE=1` reescreve-o), servido por um backend falso (`tests/learn-backend.ts`).
- A avaliação procura o passo por **(linguagem, id)** (`submit_step` com `language`), porque Rust e
  Go repetem ids de passo.
- As 8 linguagens novas (**Python**, **C++**, **TypeScript**, **SQL**, **Java**, **Kotlin**, **C#** e **Swift**, em `courses/<id>/`) são avaliadas
  no contentor do curso pelos descritores em `crates/tutor-eval/src/plugin.rs` (Python com `unittest`; C++ com um mini-framework `TEST`/`CHECK`; TypeScript no Node com `dxt.test`; SQL no SQLite do Python com `query`/`script`; Java no source launcher do JDK 21 com `test(...)`; Kotlin com `kotlinc` e coroutines; C# com o Roslyn do SDK do .NET 8; Swift com `swiftc` em modo Swift 6). As linguagens novas
  seguem a mesma receita: um descritor ou runner, um curso, e `dxt plugin test courses/<id>`
  com 0 falhas antes de commitar.
- `crates/tutor-plugins` — manifesto, validação, origem, instalação e registo. É partilhado
  pelos comandos Tauri `plugin_*` (`commands/plugins.rs`) e pelo `dxt plugin …` (tutor-cli).
- `src-tauri/src/study.rs::all_courses()` — fonte única de cursos (os plugins instalados, em
  cache pelo mtime do registo). O `tutor-core` não traz cursos (F4c).
- `features/learn/` (governada por A7/A8, tipada): `domain/` (catalog, course-adapter), `application/`
  (CourseGateway + catalog-service), `ui/actions.ts`, `infrastructure/legacy-bridge.ts`. O
  resíduo `features/learn.ts` é dono do DOM e do motor. No browser não há cursos (os cartões dizem «In the desktop
  app»); no desktop todos usam o `submit_step` real.
- **Frameworks e ferramentas** (emenda de 2026-11-26 ao ADR-0005): categoria À PARTE das
  linguagens (o tecto de 10 é só delas). `Course.category` (`language` omisso, `framework`, `tool`)
  + `Course.subject` (`django`); o `language` continua a ser o que AVALIA (`python`) e a chave da
  unicidade dos ids de passo. Manifesto: `category` + `subject {id,name,icon,docs}`, validados no
  `tutor-plugins`. `study::course(language)` só devolve cursos de linguagem;
  `get_course(language, subject?)` o do framework. Na UI, `FRAMEWORK_CATALOG` (8 oficiais) e a
  secção «Frameworks & tools»; o percurso fica com a chave do subject (`LTS.lang = "django"`) e a
  linguagem do curso dá extensão, indentação e avaliador. Sem curso: «Coming soon», como uma
  linguagem sem plugin.
- **Lições interactivas** (`tutor_core::lesson`; no Rust, todas as unidades: `u1` a `u26` e as de bases de dados `udb1` a `udb6`; no Go, todas as unidades: `u1` a `u20` e
  `udb1` a `udb6`; no Python, todas as unidades: `py-u01` a `py-u28` e `py-udb1` a `py-udb6`; no TypeScript, todas as unidades:
  `ts-u01` a `ts-u28` e `ts-udb1` a `ts-udb6`; no Java, todas as unidades: `java-u01` a `java-u34`; no C#, todas as unidades: `cs-u01` a `cs-u34`; no Kotlin, todas as unidades: `kt-u01` a `kt-u34`; no C++, todas as unidades: `cpp-u01` a `cpp-u28` e `cpp-udb1` a `cpp-udb6`; no SQL, todas as unidades: `sql-u01` a `sql-u28` e `sql-udb1` a `sql-udb6`; no Swift, todas as unidades: `sw-u01` a `sw-u34`; no Django, todas as unidades: `dj-u01` a `dj-u09`; no Docker, todas as unidades: `dk-u1` a `dk-u10`; no Podman, todas as unidades: `pm-u1` a `pm-u10`; no Kubernetes, todas as unidades: `k8s-u1` a `k8s-u18`; no Dxjs, todas as unidades: `dxjs-u01` a `dxjs-u12`; na Seiva, todas as unidades: `sv-u1` a `sv-u7`; no Delonix, todas as unidades: `dlx-u1` a `dlx-u9`; no Odoo, as unidades 1 a 10: `od-u1` a `od-u10`): um passo
  `concept` com `[[unit.step.lesson]]` (text/note/run/fail/trace/ask/table) abre num leitor a toda a largura no lugar do
  `body`. Cada texto é `{en, pt}` e o curso segue a língua da IDE (`[unit.pt]`, `[unit.step.pt]`, `justification_pt`): o backend manda as
  duas e só o `learn/domain/lesson.ts` (`localizeCourse`) escolhe, ao ler (`course()`; o `LOCALE` ainda não existe no eval).
  Nos desafios: `task`, `hints` (uma a uma) e `forbid` (recusado no Rust antes de compilar: `ANSWER_FORBIDDEN`). Os programas são
  PROVADOS pelo `dxtutor-grade --check` e correm pelo `learn_run` (só passos com lição; no contentor do curso se o tem —
  `Submission::Run`, avaliador ≥ 0.9.0, um mais antigo dá `GRADER_TOO_OLD` —, senão como um drill; no browser mostra-se a saída
  provada). UI: `application/lesson-session.ts` (estado por passo, uma corrida por bloco), `ui/lesson-view.ts`; um bloco redesenha-se
  sozinho. No `mdFull` o código em linha sai tal como foi escrito,
  também dentro de negrito/itálico (`tests/md-inline-code.test.ts`).
  Uma lição não recebe as `dependencies` da `[build]` do curso (só os drills e os desafios): repete as linhas de que os programas dela
  precisam no seu próprio `dependencies` (a Seiva).
  Testes: `cargo test -p tutor-core lesson`, `-p tutor-grade`, `-p dxtutor-ide a_forbidden_answer`, `tests/learn.lessons.test.ts`,
  `e2e/learn-lesson.e2e.ts`.
- **Código com realce nos textos do curso** (2026-12-02): o markdown do Learning Track (enunciado, leitura, conceitos,
  dicas, justificações, os blocos de texto das lições) passa por `mdFull(s, fenceHl)` — cada bloco de código é realçado
  pela língua da cerca (```go, ```rust, ```sql; `syntax.ts::extOfLang`) com o `hlLines` do editor; uma cerca sem língua
  (saídas, diagramas) fica texto. A solução de referência é realçada pela extensão. Sem o segundo argumento o `mdFull` dá o
  HTML de sempre (os outros ecrãs e os goldens). O realce conhece as palavras-chave de cada linguagem dos cursos
  (`LANG_KW`: `func` no Go, `def` no Python…), também no editor. Testes: `tests/syntax.test.ts`, `tests/learn.lessons.test.ts`.
- **O Co-Dev completa o exercício, sem pontos** (`src-tauri/src/learn_complete.rs`, `learn/domain/assist.ts`,
  `application/complete-exercise.ts`, 2026-12-07): «✦ Completar com o Co-Dev» num desafio (só desktop), ou «completa o
  exercício» no chat com o passo aberto (`services.learn.wantsCompletion`/`completeOpen`, antes do `codevEngine.chat`).
  `learn_complete` (async) lê o passo do curso INSTALADO (`study::find_step`) e manda ao modelo LEVE do fornecedor do
  Co-Dev (`git_ai::light_provider`) só o enunciado, as dicas, o `forbid`, o código inicial, o actual e o fim da última
  avaliação falhada — NUNCA os testes ocultos nem a solução (o teste `the_prompt_never_carries…` prova-o); num projecto só
  os ficheiros editáveis voltam (os outros em `ignored`); uma resposta com o proibido é pedida outra vez uma vez, depois
  `ANSWER_FORBIDDEN`. A resposta é proposta no editor do exercício pela MESMA revisão de hunks do Co-Dev
  (`services.proposals.proposeInEditor`; o `editorOverlay.onTextView` deixa a textarea do Learning Track mostrar e editar
  a proposta) — nada se escreve sem aceitar; depois o aluno carrega em Submit. Um bloco aceite marca o passo `assisted`
  (`LTS.assisted`): passar vale 0 pontos (`pointsOf`). «Tentar sozinho» volta ao código inicial, tira a ajuda e, num passo
  já passado, deixa-o aberto (`LTS.redo`) até passar sem ajuda — então ganha os pontos; os passos seguintes continuam
  desbloqueados. Testes: `cargo test -p dxtutor-ide --lib learn_complete`, `tests/learn.assist.test.ts`.
- **O treino de escrita compara só as linhas com código** (`learn/domain/drill.ts::drillState`, 2026-12-02): as linhas
  vazias do alvo não contam (nem no «n/N linhas»), uma linha vazia a mais no que se escreveu não desalinha nada, e a
  indentação não conta (tabs ou espaços). O alvo mostra-se com o ✓ ao lado da linha (o `.tl` global do Testing era
  coluna: `.lt-target .tl` repõe a linha). Testes: `tests/learn.drill.test.ts`.
- **Passos de projecto** (`tutor_core::ProjectFiles`, `crates/tutor-core/src/project.rs`): um
  desafio com `project` (starter/tests/solution em ficheiros, `main`, `readonly`) no lugar de
  `starter`/`tests`/`gabarito`. As regras (caminhos seguros, só editáveis na entrega, só de leitura
  com a cópia do curso) vivem no modelo; o descritor escreve a árvore e corre o `project_test_cmd`
  (o Python e o TypeScript; o `RustRunner` corre-os também: um crate `student`, ou um workspace cujo
  `Cargo.toml` raiz declara `[workspace]` e recebe as `[workspace.dependencies]` do passo).
  `submit_step` ganhou `files` (o `code` continua). Na UI, a lista de ficheiros por cima do editor
  (`lt-file`). Testes e solução nunca vão para o webview.
- **Ficheiros de apoio** (`tutor_core::support`, Learn P1): um curso declara uma vez `[support]`
  (caminho na pasta de trabalho → ficheiro do plugin), só de leitura e partilhados por TODOS os passos.
  Quem lê o curso carrega-os (`tutor_plugins::support::load_support` do disco, sem ligações simbólicas);
  `Course::phase(step)` junta-os ao `Phase.support` e o descritor escreve-os depois dos do
  passo, sem nunca substituir nada (`create_new`). Os runners nativos (Rust/Go) recusam-nos. Nunca vão
  para o webview. Use SEMPRE `course.phase(step, …)` (não `step.as_phase`) onde se avalia.
- **Curso Dxjs** (`courses/dxjs/`, o 1.º framework oficial, avaliado pelo descritor TypeScript): o dxjs não está no npm, por isso o `support/` traz o `cdn/dxjs.js` 1.3.0
  (reconstruído dos tarballs da release e do `cdn/dxjs.entry.ts` da tag, sha256 fixo, igual byte a byte
  ao do `npm run build` na tag), um shim por pacote `@dxjs/*` (os nomes do `src/index.ts`, seguindo os
  `export * from "./…"`: o `asyncView`/`awaitBlock`/`asyncList` do `@dxjs/dom`), o happy-dom 15.11.7
  num só ficheiro e o `@dxtutor/dom` (DOM no `globalThis`, como os testes do dxjs). Regenerar/verificar
  com `node scripts/vendor-dxjs.mjs <checkout dxjs> <tarballs> --check`. Os passos de projecto TS correm
  `node --test` sobre os `*.test.ts` ocultos; os desafios de um ficheiro importam por alias
  (`effect as effectForTest`) para não chocar com os nomes do aluno. O 1.3.0 corrigiu as linhas de
  `list`: cada uma tem a sua raiz e as ligações vivem enquanto a linha existe (no 1.2.0 morriam na 1.ª
  mudança da lista); a unidade 11 chaveia pelo `id` e liga o que muda, e um teste dela falha com o 1.2.0.
  O `@dxjs/stream` não está no bundle cdn nem tem shim. O `dxt plugin test` diz a versão da ferramenta
  (`version_cmd` dos descritores).
- **`[build]` de um curso** (`tutor_core::build`): as dependências declaram-se UMA vez (`[build.vars]`, p.ex. a origem
  do Seiva, `git … tag = "v0.2.0"`; `resolve` junta-as às de cada passo no parse) e `prepare = true` diz que a avaliação
  nunca vai à rede. Desde o ADR-0008 quem as instala é a imagem do `.devcontainer/` do curso (o Seiva compila-as numa
  semente, o Django faz `pip install --require-hashes` das mesmas linhas — `tutor-cli/tests/django_course.rs` confere
  que batem certo —) e o avaliador tira-as do curso (`Course::dependencies_in_image`). Num curso Python cada linha é
  `nome==versão --hash=sha256:…` (`tutor_core::pip_requirement`: sem intervalos, URLs, índices nem opções). O
  «Prepare course» é o build da imagem: o backend constrói o comando (`course_prepare_status`), o diálogo partilhado
  mostra-o com as imagens base (`ApprovalRequest.list`), `course_prepare` só corre o aprovado, auditado antes e com o
  resultado. `timeout_secs` dá o tempo limite de cada compilação (`tutor_eval::course_build`). Testes: `cargo test
  -p tutor-core build`, `tests/learn.prepare.test.ts`, `tests/approval.test.ts`.
- **Cursos de ferramentas** (`courses/kubernetes/`, `courses/delonix/`, linguagem `yaml`; `courses/podman/` e
  `courses/docker/`, linguagem `dockerfile`; categoria `tool`). Avaliam-se por verificações (`tutor_core::toolcheck` =
  forma, lista permitida e avaliação; `tutor_eval::tool_runner` = YAML e comandos): cada desafio é um passo de projecto
  com um `checks.toml` oculto — `[[check]]` (caminho num documento + uma afirmação: `equals`, `matches`, `only_keys`,
  `selects`, `among`, `doc_count`…) e `[[run]]` SÓ de `kubectl kustomize <dir>`, `delonix manifest render -f`, `delonix
  compose config -f -p` (provados sem rede nem motor; `kubectl apply|create --dry-run=client` liga à API e `delonix
  manifest validate` lê os stores: recusados) e, nos cursos de contentores, a gramática de `tutor_core::podcmd`
  (build/run/volume create/exec/healthcheck run/inspect/history/logs/stop + `append`; o de Docker escreve `docker …`).
  Sem shell, ambiente limpo, `HOME`/`XDG_*`/`DELONIX_ROOT` e um `KUBECONFIG` vazio temporários; guardas no Rust:
  kustomization sem rede nem Helm, compose com a porta do anfitrião e sem `$`. **Contentores e cluster são da IDE:** o
  avaliador no contentor do curso não tem motor; cada comando de contentores vai à IDE (`tutor_eval::engine_proxy` →
  `tutor_course_env::practice`, que relê o comando, guarda o Containerfile com `tutor_core::containerfile` contra as
  imagens do curso INSTALADO e corre-o no Docker ou no Podman da máquina com `--pull=never`, `--network=none`,
  `--cap-drop=ALL`, limites, nomes da corrida e a etiqueta `io.dxtutor.practice`, apagando tudo no fim). **O «Correr» de
  uma lição de contentores constrói e corre pelo mesmo caminho** (ADR-0019 K7a; `tutor_core::podlesson` lê o programa — o
  Dockerfile, `### <ficheiro>` e `### $ <comando>` — e `tutor_eval::container_lesson` corre-o; sem motor é
  `LIVE_UNAVAILABLE`, nunca uma leitura a fingir; os exercícios antigos continuam só a ler-se). **O de uma lição de
  Kubernetes** (K8a; `tutor_core::kubelesson` lê o programa, `tutor_eval::kube_lesson` corre-o) só usa o cluster de prática se
  tiver um comando dele; sem nenhum, o leitor do dxtutor (`tutor_core::manifest`: esquema da v1.36 e referências entre os
  objectos do programa) procura os erros e o `kubectl kustomize` mostra o que se enviaria. O `get` sem `-o` e com `-o jsonpath`
  é só das lições: o `check_live` recusa-o num `[[live]]`. **O de uma lição de Odoo** (K10a; `tutor_core::odoolesson`
  lê o programa, `tutor_eval::odoo_lesson` corre-o) instala o módulo `cantina` num Odoo a sério, no contentor do curso, e corre o `try.py`
  na consola dele; o manifesto e os `__init__.py` que faltam escreve-os o dxtutor, e `### $ odoo <série>` escolhe a versão (omissa: 19.0;
  várias: uma a seguir à outra). GOTCHA: o 18, o 19 e o 20 diferem no Python, nas vistas, nos wizards e nas ACL
  (`courses/odoo/VERSIONS.md`): um programa corre-se nos três antes de se gravar, e o que não serve para todos diz quais. **O de uma lição do Delonix** (K9d1; `tutor_core::delonixlesson` lê o
  programa, `tutor_eval::delonix_lesson` corre-o) corre os dois comandos das verificações, `manifest render` e `compose config`, com a
  mesma caixa e as mesmas guardas; nada fala com o motor. As unidades
  12–18 do Kubernetes são **ao vivo** (`tutor_core::livecheck`: `apply`, `get -o json|yaml`, `rollout status|undo|history`,
  `wait --for=condition`, `logs`; `manifest_problems` antes de cada `apply`: só tipos com namespace, sem `hostPath`/
  `hostPort`/privilegiados, só as imagens do curso) no cluster de prática da IDE no Delonix (acima), num namespace novo
  por avaliação (`dxt-<passo>-…`, apagado no fim); as `[[check]]` que não lêem saídas ao vivo correm antes e, falhando,
  o cluster nem é tocado. As imagens de prática são o `[build] dependencies` (`registo/repo:tag@sha256`,
  `CacheKind::Images`/`Cluster`), puxadas pelo digest no «Prepare course»; a avaliação nunca puxa. Ferramenta em falta
  = erro com o que instalar. Testes: `cargo test -p tutor-core toolcheck tool_course podcmd containerfile livecheck kubelesson delonixlesson manifest`,
  `-p tutor-eval tool_runner engine_proxy container_lesson kube_lesson delonix_lesson odoo_lesson`, `-p tutor-course-env`, `-p tutor-plugins --test tool_courses`,
  `tests/learn.tools.test.ts`, `tests/learn.cluster.test.ts`; guia em `docs/plugins/README.md`.
- **Curso de Odoo (Learn P3c):** `courses/odoo/` (framework `odoo`, linguagem de avaliação `odoo-module`)
  constrói o `l10n_ao` (PGC, impostos, posições fiscais, NIF, províncias) e o `l10n_ao_hr`
  (INSS, IRT, feriados) para o **Odoo 18, 19 e 20**, um desafio por série (ids `odoo<série>-sNN-…`). O TOML
  é **GERADO** por `scripts/build-odoo-course.py` a partir de `courses/odoo/src/` (texto, estágios e
  módulos reais por camada `common`/`18.0`/`19.0`/`20.0`; `--check`, `--tree série estágio pasta`):
  nunca se edita à mão. As lições estão em `src/lessons/uN.toml` e os desafios pequenos (`xNNa`, `xNNb`, módulo
  `cantina`, com os ficheiros no próprio TOML) em `src/challenges/`. Cada desafio declara no `checks.toml` uma tabela `[odoo]` (`tutor_core::odootest`:
  série, módulos, etiquetas, `min_tests`, `enterprise`) e o `tutor_eval::odoo_check::run_local` corre-a no contentor
  do curso, cuja imagem traz o PostgreSQL e os Odoo (`DXTUTOR_PG_BIN`, `DXTUTOR_ODOO_HOME`): `-i … --test-tags …
  --stop-after-init` (`--without-demo=all` só no 18), e lê o registo: módulos carregados, a linha
  `odoo.tests.result` e NENHUM aviso ou erro (a lista `BENIGN_WARNINGS` só tem o que se mediu numa
  instalação limpa). Os passos Enterprise (o `l10n_ao_hr_payroll`, só 18 e 19) só correm com
  `DXTUTOR_ODOO_ENTERPRISE_<major>` (montado `:ro`); sem ele o `--check` salta-os
  (`ODOO_ENTERPRISE_MISSING`); o dxtutor nunca descarrega nem copia código Enterprise. Regra do módulo
  (decisão do dono): todo o valor legal é um registo editável na UI, semeado com a fonte e
  `noupdate="1"`; um valor não confirmado vai vazio e a conta recusa nomeando-o. Os factos legais e o que
  ficou de fora estão em `courses/odoo/README.md`; as diferenças entre séries em `courses/odoo/VERSIONS.md`.
  Testes: `cargo test -p tutor-core odoo`, `-p tutor-eval odoo_check`; `dxt plugin prepare courses/odoo` +
  `dxt plugin test courses/odoo`.
- Testes: `cargo test -p tutor-plugins`, `ui-app/tests/learn.domain.test.ts`,
  `learn.onboarding.test.ts`, `learn.frameworks.test.ts`; o plugin-fixture só de testes
  `crates/tutor-plugins/tests/fixtures/framework-project` passa pelo `dxtutor-grade --check`
  (`tutor-grade/tests/project_fixture.rs`; o `dxt plugin test` recusa-o, não tem `.devcontainer/`), pelo `study`
  (`src-tauri/tests/learn_project_step.rs`) e pela UI. Guia de autoria: `docs/plugins/README.md`.
- **«Perguntar ao Tutor» (`ltAsk`, P7a do ADR-0014):** vai pelo `codevAsk` (`explain`, `remember`) ao modelo em uso, com
  o contexto de `learn/domain/tutor.ts`: enunciado, código do aluno e a avaliação falhada, com tectos. Nunca a solução nem
  os testes ocultos, e nada se propõe no editor. Teste: `tests/learn.tutor.test.ts`.

**A lista de passos (`features/tutor.ts`, 2026-12-23):** cada linha é o estado (feito, fechado, por fazer), o nome e os pontos. O tipo e a dificuldade vão na
dica: em linha, as estrelas e a etiqueta deixavam o nome em «Two r…». O «Visualize» só aparece nos exercícios (uma lição de leitura não tem programa).
