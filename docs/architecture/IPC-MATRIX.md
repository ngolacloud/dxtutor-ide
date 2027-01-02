# DXTUTOR IDE — matriz IPC detalhada (367 comandos)

Entregável da **Etapa 1**. Estende o índice do `MIGRATION.md §2` com a matriz
por comando: **args**, **retorno**, **erro**, **evento**, **consumidor na UI** e
**política**. Fonte autoritativa da lista: `src-tauri/src/lib.rs:2483`
(`tauri::generate_handler!`). Fonte das assinaturas: `#[tauri::command]` em
`lib.rs`, `bridge.rs`, `fsops.rs`, `lsp.rs`, `pty.rs`, `board.rs` (extracção
estática sobre o HEAD da Etapa 0, commit de referência).

> Documento de **referência**, não um contrato executável. As verificações
> automáticas (`scripts/arch-check.sh`) garantem que a *contagem* e a *lista*
> registada aqui não divergem do `generate_handler!`.

## Convenções

**Erro** — `String` = o comando devolve `Result<_, String>` (erro propagado à
UI como `string`); `—` = infalível (assinatura sem `Result`; não pode falhar
pelo contrato, embora possa entrar em `panic`).

**Args** — omitem-se os parâmetros de infra-estrutura injectados pelo Tauri
(`app: AppHandle`, `state/sessions: State<'_, …>`); a sua presença é assinalada
pela política **S** (usa estado/sessão viva). Os nomes dos args são os do Rust;
na UI chegam em *camelCase* (ex. `timeout_ms` → `timeoutMs`).

**Evento** — nome do evento Tauri emitido pelo comando (streaming/assíncrono);
`—` = resposta só por valor de retorno.

**Consumidor na UI** — ficheiro(s) de `ui-app/src` que invocam o comando.
`—` = **registado mas não consumido pela `ui-app`** (a UI oficial simula a
funcionalidade no browser, ou usa outro caminho — ver nota — ou o comando só é
consumido pela experiência `ui-next`, que está fora do grafo de build activo).

**Política** (tags acumuláveis):

| tag | significado |
|---|---|
| **R** | leitura pura — sem efeitos mutantes (pode ler FS/git/rede-local) |
| **W** | escreve no sistema de ficheiros (cria/muta/apaga) |
| **X** | **executa processo/shell** — execução de código arbitrário do hóspede |
| **G** | muta repositório git |
| **N** | rede externa / LLM — usa chaves de provedores |
| **K** | segredos — lê/grava chaves de API |
| **S** | usa estado/sessão viva da app (`State`/`AppHandle`) |
| **E** | emite eventos Tauri |

### Nota de arquitectura (fronteira IPC na UI)

Na `ui-app`, **toda** a invocação do backend passa por um único ponto:
`ui-app/src/bridge.ts` (`inv(c,a) = __TAURI__.core.invoke(c,a)`), mais
`pair.ts` (PairCode) e um par de usos em `features/codev.ts`. Não há wrapper
tipado por comando — é o alvo da **Etapa 4** (`platform/tauri/` + `contracts/`).

Dos 360 comandos, **277 são consumidos pela `ui-app`** e **83 não o são**: a UI
oficial é maioritariamente uma simulação de browser que `bridge.ts` substitui em
runtime (E06) apenas para o subconjunto ligado. Caso notável: as operações de
**git mutantes** (`git_stage/commit/checkout/…`) aparecem como *não-consumidas*
porque o painel SCM corre git real pela via genérica `exec("git", …)`, não pelos
comandos dedicados `git_*` (só `git_changes/log/show` são consumidos). Isto é
baseline para a Etapa 2 (primeira fatia vertical) e Etapa 3 (backend).

### Aprovação de ferramentas (E14)

A decisão de aprovar execuções do agente/Co-Dev vive **no frontend**:
`bridge.ts` (`askApproval(cmd)`, `R.approve`) e a matriz de política por modo
(Manual/Assistido/Auto) em `features/codev.ts` (`POLICY`). Mover esta decisão
para o backend é trabalho da **Etapa 5**. Os comandos `study_policy`/
`codev_policy` já devolvem o contrato de política a partir do backend, mas não
são hoje consumidos pela `ui-app`.

---

## 1. PairCode — `commands/pair.rs` (4)

Exclusivo do dxtutor-ide. Sessão de colaboração; emite estado/mensagens.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `pair_host` | `name: String`, `port: Option<u16>` | `String` (token) | String | `pair-status` | `platform/tauri/pair.ts` (via `pair.ts`) | S · E |
| `pair_join` | `token: String`, `via: Option<String>` | `String` | String | `pair-status`, `pair-msg` | `platform/tauri/pair.ts` (via `pair.ts`) | S · N · E |
| `pair_send` | `msg: String` | `()` | String | `pair-msg` | `platform/tauri/pair.ts` (via `pair.ts`) | S · E |
| `pair_stop` | — | `()` | — | `pair-status` | `platform/tauri/pair.ts` (via `pair.ts`) | S · E |

> **Etapa 3:** extraídos de `lib.rs` para `commands/pair.rs` (adaptadores finos) sobre o
> caso de uso Tauri-free `crate::pair` (mecanismo TCP + ChaCha20-Poly1305 + WebSocket, já
> Tauri-free — grupo de passagens como `debug`). O adaptador desembrulha o
> `tauri::State<pair::Pair>` e veste a emissão dos eventos `pair-status`/`pair-msg` (helper
> `pair_events`, migrado de `lib.rs`). Nomes, args, contratos serde, eventos e mensagens
> preservados (consumido por `pair.ts`).

## 2. v7 desktop bridge — `bridge.rs` + `fsops::pick_folder` (17)

Comandos genéricos da casca desktop; a espinha dorsal consumida pela `ui-app`.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `pick_folder` | — | `Option<String>` | — | — | `platform/tauri/fs.ts` (via `bridge.ts`) | S (diálogo) |
| `load_workspace` | `root: String` | `workspace::Loaded` | String | — | `bridge.ts` | R |
| `write_file` | `root: String`, `rel: String`, `content: String` | `()` | String | — | `platform/tauri/fs.ts` (via `bridge.ts`, `features/codev.ts`, `pair.ts`) | W |
| `delete_file` | `root: String`, `rel: String` | `()` | String | — | `platform/tauri/fs.ts` (via `bridge.ts`) | W |
| `expand_path` | `path: String` | `String` | — | — | `platform/tauri/fs.ts` (via `bridge.ts`) | R |
| `exec` | `program: String`, `args: Vec<String>`, `cwd: Option<String>`, `env: Option<HashMap<String,String>>`, `stdin: Option<String>`, `timeout_ms: Option<u64>` | `procs::ExecOut` | String | — | `platform/tauri/shell.ts` (via `bridge.ts`, `pair.ts`) | **X** |
| `run_shell` | `id: String`, `line: String`, `cwd: Option<String>`, `env: Option<HashMap<String,String>>` | `()` | String | `proc-line`, `proc-exit` | `platform/tauri/shell.ts` (via `bridge.ts`) | **X** · S · E |
| `kill_shell` | `id: String` | `bool` | — | — | `platform/tauri/shell.ts` (via `bridge.ts`) | X · S |
| `keys_status` | — | `HashMap<String,bool>` | String | — | — | K · S |
| `save_key` | `provider: String`, `key: String` | `()` | String | — | — | **K** · S |
| `llm_chat` | `req: llm::ChatReq`, `mode: Option<String>` | `llm::ChatResp` | String | — | `platform/tauri/providers.ts` (via `bridge.ts`) | **N** · K · S |
| `llm_plan` | `req: llm::ChatReq`, `mode: Option<String>` | `serde_json::Value` | — | — | — | N · K |
| `llm_policy_status` | `root: Option<String>` (a pasta aberta; o backend lembra-a para o chat, o streaming e o estudo) | `tutor_llm::gateway::Policy {requireGateway, allowLocal, gateway: {url, api}?, gatewayFrom, requiredBy, problems}` — a política de chamadas a modelos: o `/etc/dxtutor/llm.json` da organização manda, o `.dxtutor/llm.json` do projecto só aperta (o URL dele só depois de confiado) | String | — | `platform/tauri/providers.ts` (via `platform/desktop/llm.ts`, no `dx:workspace`) | R · async |
| `llm_gateway_routes` | `root: Option<String>` | `Vec<String>` — as rotas que a chave do gateway efectivo pode usar (`GET /v1/models` do gateway, o `id` de cada entrada de `data`); recusa sem gateway na política ou sem chave; a chave nunca sai do backend | String | — | `platform/tauri/providers.ts` (Definições e compositor do Co-Dev, desktop) | **N** · K · async |
| `quota_status` | — | `Vec<Snapshot>` (`tutor_agent::quota`) — as quotas como os fornecedores as dizem: os cabeçalhos de limite da última resposta de cada provedor do Co-Dev neste processo (Anthropic `anthropic-ratelimit-*`, formato OpenAI `x-ratelimit-*`; um 429 marca `limited`) e os limites do plano da sessão mais recente do Codex CLI (`$CODEX_HOME`/`~/.codex/sessions`, só o fim do ficheiro, ≤ 8 dias); não lê credenciais de ninguém nem envia nada | String | — | `features/quota/infrastructure/tauri.ts` (a barra de estado, desktop) | **N** · async |
| `notify_desktop` | `title: String`, `body: String` | `bool` — `true` se o programa do sistema correu bem (`notify-send` no Linux e BSD, `osascript` com o texto como argumentos no macOS); `false` onde não há (Windows, `notify-send` por instalar). O programa é fixo no Rust (nunca uma linha da UI), o texto passa pela redacção, vai cortado (80/300 caracteres, ≤ 4 linhas) e nunca começa por `-` | String | — | `features/inbox/infrastructure/tauri.ts` (a caixa «Precisa de ti», com a janela sem foco, fase 6) | X · async |
| `git_ai_commit_message` | `root: String`, `paths: Vec<String>`, `provider: String`, `model: Option<String>` | `Draft {message, provider, model, files, cut, staged, inputTokens, outputTokens, costUsd}` — a mensagem de commit escrita pelo modelo barato do provedor (Anthropic → Haiku, Gemini → Flash, os outros o da pessoa) a partir do diff que o Rust lê: o índice, ou (índice vazio) os `paths` que o Source Control comitaria (relativos, dentro da pasta), com cortes (20 KB, 6 KB por ficheiro; lockfiles e binários só pelo nome). A política de modelos decide antes e o provedor redige o pedido; nada é comitado nem escrito | String | — | `features/scm/infrastructure/tauri.ts` (o «✦» da mensagem de commit, fase 7a) | X · async |
| `git_ai_pr_message` | `root: String`, `base: String`, `provider: String`, `model: Option<String>` | `PrDraft {title, body, provider, model, commits, cut, template, inputTokens, outputTokens, costUsd}` — o título e o corpo do pull request do ramo actual para `base`, pelo modelo barato do provedor, a partir dos commits (assunto e corpo, até 30), dos ficheiros e do diff `<remoto>/<base>...HEAD` que o Rust lê (os mesmos cortes da mensagem de commit) e do modelo de PR do repositório (`.github/pull_request_template.md`); nunca inventa testes. Nada é enviado nem aberto | String | — | `features/scm/infrastructure/tauri.ts` (o «✦» do separador «Create pull request», fase 7b) | X · async |
| `schedules_status` | — | `Status {available, reason, items: [{schedule, state (scheduled\|running\|paused\|missing), timer: {nextMs, lastMs}, runs: [{at, outcome, result, requests, costUsd, refused}], runCommands, removeCommands}]}` — os agentes agendados da PESSOA (`schedules.json` da config da app), com o timer do `systemd --user` (`list-timers`/`list-units` em JSON) ou do launchd (macOS), se correm agora e as últimas 10 execuções guardadas (o resultado mascarado e cortado); sem systemd, `available: false` com o motivo e a lista na mesma. Só leitura | — | — | `features/schedules/infrastructure/tauri.ts` (o painel «Agentes agendados», fase 10a) | R · async |
| `schedule_plan` | `root: String`, `input: ScheduleInput {name, when, prompt, write, provider?, model?, effort?}` | `Plan {schedule, files: [{name, text}], unit, commands}` — o agendamento como ficaria (id, pasta canónica), os ficheiros de unidade e os comandos que o diálogo mostra; valida nome, `when` (`hourly`, `daily@HH:MM`, `weekly@Mon@HH:MM`), pedido (≤ 8000) e nome único. Não escreve nada | String | — | `features/schedules/infrastructure/tauri.ts` (o painel «Agentes agendados», fase 10a) | R · async |
| `schedule_add` | `root: String`, `input: ScheduleInput`, `created: u64` | `Schedule` — acrescenta o agendamento planeado (o `created` do plano aprovado mantém o id, até uma hora) e instala o timer (`daemon-reload` + `enable --now`; desfaz-se se falhar). Auditado na pasta (`schedules`/`schedule.add`) antes e com o resultado; sem auditoria não corre | String | — | `features/schedules/infrastructure/tauri.ts` (o painel «Agentes agendados», fase 10a) | **X** · W · async |
| `schedule_remove` | `id: String` | `()` — pára e desliga o timer, apaga as unidades; as execuções guardadas ficam. Auditado na pasta do agendamento | String | — | `features/schedules/infrastructure/tauri.ts` (o painel «Agentes agendados», fase 10a) | **X** · W · async |
| `schedule_pause` | `id: String`, `paused: bool` | `Schedule` — `disable --now`/`enable --now` do timer e só depois grava a pausa (o systemd recusar = nada gravado). Auditado | String | — | `features/schedules/infrastructure/tauri.ts` (o painel «Agentes agendados», fase 10a) | X · W · async |
| `schedule_run` | `id: String` | `Schedule` — `systemctl --user start --no-block` do serviço do agendamento (a mesma execução que o timer faria, sem prender a app). Auditado | String | — | `features/schedules/infrastructure/tauri.ts` (o painel «Agentes agendados», fase 10a) | **X** · async |
| `worktrees_overview` | `root: String` | `Overview {measured, items: [{path, branch, head, main, locked, prunable, dirty, lastCommitMs, lastChangeMs, size: {bytes, files, partial}, kind (main\|codev\|agent\|other), key, issue, project, session, processes: [{pid, start, command, rssKb}], remove}]}` — cada worktree do repositório (`git worktree list`): de quem é (a pasta das worktrees do Co-Dev ou dos agentes, pelo id do repositório), a issue e a sessão Co-Dev, o tamanho no disco (sem seguir ligações, até 400 000 entradas), as alterações por commitar, o último commit e a última mudança, os processos cujo directório de trabalho está nela (`/proc`, só Linux; nunca a própria IDE) e o comando exacto que a remove. Só leitura | String | — | `features/worktrees/infrastructure/tauri.ts` (a vista dos recursos das worktrees, fase 10b) | R · async |
| `worktree_remove` | `root: String`, `path: String`, `command: String`, `decided_at: Option<i64>` | `Removal {key, path, branch, command, removed, dirty}` — remove a worktree ligada em `path` (só uma que o `git worktree list` dá; nunca a principal) com o comando aprovado (`git worktree remove`, nunca `--force`; `prune` sem pasta): alterações por commitar mantêm-na, o ramo fica. Recusa com uma sessão Co-Dev ou processos lá dentro. Uma do Co-Dev vai pela limpeza dele (`codev_worktree::remove`); as outras auditadas (`worktrees`/`worktree.remove`) antes e com o resultado | String | — | `features/worktrees/infrastructure/tauri.ts` (a vista dos recursos das worktrees, fase 10b) | **X** · W · async |
| `worktree_sleep` | `root: String`, `path: String`, `targets: [{pid, start}]` | `Slept {stopped, remaining, skipped}` — SIGTERM aos processos aprovados de uma worktree ligada, cada um verificado outra vez (o mesmo pid, a mesma hora de arranque, ainda lá dentro; nunca a IDE nem os antepassados), e espera até 5 s; a worktree fica. Auditado (`worktrees`/`worktree.sleep`) com as linhas de comando. Fora do Linux, recusa | String | — | `features/worktrees/infrastructure/tauri.ts` (a vista dos recursos das worktrees, fase 10b) | **X** · async |
| `vsix_manifest` | `b64: String` | `serde_json::Value` | String | — | — | R |
| `vsix_fetch_open_vsx` | `id: String` (`publisher.name`) | `String` (VSIX em base64) | String | — | `platform/tauri/extensions.ts` | **N** (só open-vsx.org; valida que é um VSIX; ≤ 100 MiB) · async |
| `vsix_search_open_vsx` | `query: String`, `size: Option<u32>` (1..=50, 30 por omissão) | `Vec<vsix::OvsxHit>` | String | — | `platform/tauri/extensions.ts` | **N** (só open-vsx.org) · async |
| `app_info` | — | `serde_json::Value` | — | — | `platform/tauri/app.ts` (via `bridge.ts`) | R · S |
| `ui_language_set` | `lang: String` (`en`, `ptAO`; outro código é inglês) | `()` — a língua do que o backend diz à pessoa (ADR-0023); a página di-la antes de qualquer outro pedido | — | — | `platform/tauri/app.ts` (via `bridge.ts`) | W (só memória) |
| `selftest_report` | `report: serde_json::Value` | `()` | — | — | `platform/tauri/app.ts` (via `bridge.ts`, `pair.ts`) | W · S |
| `selftest_unseen` | `ms: u64` (até 60 000) | `()` — só no auto-teste: durante `ms` esconde a janela e larga a retenção da corrida, para o passo «pageAwake» ver a página dormir em repouso e ficar acordada com trabalho (`awake.rs`) | String | — | `platform/desktop/selftest.ts` | W · async |

## 3. Estudo / missões — `commands/study.rs` (17) + `commands/missions.rs` (4)

Núcleo do «cérebro» dxtutor (currículo/avaliação). **Nenhum consumido pela
`ui-app`** hoje (origem do protótipo de estudo / consumido por `ui-next`).

> **Etapa 3 (13º e último grupo):** extraídos de `lib.rs` — os 11 comandos de
> estudo para `commands/study.rs` (adaptadores finos sobre o caso de uso
> Tauri-free `crate::study`: classificação de passos, política, carregamento com
> erro tipado `StudyError`, avaliação honesta `grade_phase`/`grade_step`), e os 4
> de missões/execução para `commands/missions.rs` (passagens sobre `tutor_eval`;
> única regra isolada = o despacho `missions::drill_language`). Nomes, args, serde
> e mensagens de erro preservados; `lib.rs` fica sem `#[tauri::command]` e guarda
> só os DTOs/mappers `pub(crate)`.
>
> `get_diagnostics` saiu desta secção para `commands/assistant.rs` (§5) — fica
> documentado com o grupo `assistant`, com que partilha agora o ficheiro.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `list_phases` | — | `ProjectDto` | String | — | — | R |
| `submit_step` | `step_id: String`, `code: String`, `language: Option<String>` (procura só nos cursos dessa linguagem: Rust e Go repetem ids de passo), `files: Option<BTreeMap<String,String>>` (passo de projecto: os ficheiros editáveis); avaliado no contentor do curso (ADR-0008) | `AssessmentDto` (+ `gabarito.files` de um projecto, só ao passar) | String (`COURSE_NEEDS_UPDATE`: o curso instalado não tem `.devcontainer/`; `COURSE_NOT_PREPARED`) | — | `platform/tauri/learn.ts` | R |
| `learn_run` | `step_id: String`, `code: String`, `language: Option<String>` (corre um programa de uma lição no contentor do curso; só passos com lição; um curso sem `.devcontainer/` recusa com `COURSE_NEEDS_UPDATE`) | `RunDto {ok, stdout, stderr}` | String (`GRADER_TOO_OLD`: o avaliador da imagem ainda não corre lições) | — | `platform/tauri/learn.ts` | R |
| `learn_complete` | `step_id: String`, `language: Option<String>`, `code: String`, `files: Option<BTreeMap<String,String>>`, `grader: Option<String>`, `locale: Option<String>`, `provider: String`, `model: Option<String>` (o Co-Dev completa o exercício aberto: o backend lê o passo do curso instalado e pede ao modelo barato do fornecedor os ficheiros, das instruções, pistas, starter, o que o aluno tem e a última avaliação falhada — nunca os testes ocultos nem a solução; só um `challenge`; uma resposta com o que o exercício proíbe é pedida outra vez uma vez; não escreve nada) | `Completion {code?, files, ignored, note, provider, model, inputTokens, outputTokens, costUsd?}` | String (`ANSWER_FORBIDDEN:`; a política de modelos) | rede (modelo) | `platform/tauri/learn.ts` | R |
| `request_hint` | `phase_id: String`, `code: String`, `level: u8` | `HintDto` | String | — | — | R |
| `request_plan` | `phase_id: String`, `comment: String`, `code: String` | `PlanDto` | String | — | — | R |
| `request_fix` | `phase_id: String`, `code: String`, `line: u32`, `message: String` | `String` | String | — | — | R |
| `get_course` | `language: String`, `subject: Option<String>` (o curso desse framework/ferramenta) | `CourseDto` (+ `overview`, unidade + `concepts`, `category`/`subject`, passo + `project`) | String | — | `platform/tauri/learn.ts` | R |
| `list_courses` | — | `Vec<CourseSummaryDto>` (embutidos + plugins) | — | — | `platform/tauri/learn.ts` | R |
| `get_glossary` | `language: String` | `GlossaryDto` | String | — | — | R |
| `get_study_guide` | `language: String`, `unit_id: String` | `StudyGuideDto` | String | — | — | R |
| `run_drill` | `code: String`, `language: String`, `dependencies: Vec<String>` | `RunDto` (Rust/Go nativos; Python/C/drop-ins pelo descritor de `tutor_eval::plugin`) | String | — | — | **X** |
| `run_measured` | `code: String` | `MeasuredRunDto` | String | — | `features/hood` (A8) | **X** |
| `compile_pipeline` | `code: String` | `PipelineDto` | String | — | `features/hood` (A8) | **X** |
| `trace_execution` | `language: String`, `code: String` | `ExecutionTraceDto` (os passos com a thread, o momento e os objectos do heap, e as faixas das threads) | String | — | `features/hood` (A8) | **X** |
| `study_policy` | `mode: String`, `step_id: Option<String>` | `StudyPolicy` | — | — | — | R |
| `course_prepare_status` | `course_id: String` | `CoursePrepareDto` (`needed`, `state` `not-needed`/`missing`/`stale`/`ready`, `command` exacto a aprovar, `kind` `cargo`/`pip`, `packages` a descarregar `{name, version, source, pinned}` — listados no diálogo, `dir` da cache do curso, `timeoutSecs`, tempos medidos) | String | — | `platform/tauri/learn.ts` | R |
| `course_prepare` | `course_id: String`, `decision: {command, reason?, decidedAt?}` (o comando aprovado tem de ser o plano actual) | `CoursePreparedDto` (`ok`, fim da saída, estado novo) | String | — | `platform/tauri/learn.ts` | **X N W S** (a ÚNICA ida à rede do Learning Track: `cargo fetch` + primeira compilação para a cache do curso, ou — curso Python — `venv` + `pip install --require-hashes` + `pip check`; auditado antes e com o resultado; num curso de cluster — Learn P3b — o kind fixado verificado pelo sha256 e `podman pull` das imagens pelo digest para o armazenamento Podman do curso, mais `podman save` do arquivo que o cluster carrega) |
| `learn_cluster_status` | `course_id: String` | `ClusterDto` (`live`, `prepared`, `support {ok, podman, reason, fix}` — Podman, cgroup v2, delegação, user namespaces, D-Bus —, `status {name, exists, running, createdAt, lastUsed, createSecs, memoryBytes, idleDeadline}`, `startCommand`/`deleteCommand` exactos, `dir`, `idleMinutes`) | String | — | `platform/tauri/learn.ts` | R (`kind get clusters`/`podman inspect` só na caixa do curso; nada se cria) |
| `learn_cluster_start` | `course_id: String`, `decision: {command, reason?, decidedAt?}` (tem de ser o `startCommand` actual) | `ClusterDto` | String | — | `platform/tauri/learn.ts` | **X S** (cria ou reutiliza `dxtutor-<curso>`: kind sobre Podman sem root, rede interna, kubeconfig da caixa; `kind load image-archive`; auditado antes e com o resultado) |
| `learn_cluster_delete` | `course_id: String`, `decision: {command, reason?, decidedAt?}` (tem de ser o `deleteCommand` actual) | `ClusterDto` | String | — | `platform/tauri/learn.ts` | **X S** (`kind delete cluster`, a rede e o processo de pausa do Podman da caixa; as imagens preparadas ficam; auditado antes e com o resultado) |

## 4. Review de código — `commands/review.rs` (3)

> **Etapa 3:** extraídos de `lib.rs` para `commands/review.rs` (adaptadores finos)
> sobre o caso de uso Tauri-free `review::run_review` (erro tipado `ReviewError`).
> O erro de `review_code` continua a ser `String` na fronteira, com as mesmas
> mensagens (`"file scope needs a path"`, `"review failed: …"`).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `review_code` | `root: String`, `scope: String`, `path: Option<String>`, `version: Option<String>` | `review::ReviewReport` | String | — | `features/codereview` | R |
| `list_review_analyzers` | — | `Vec<review::AnalyzerInfo>` | — | — | — | R |
| `verify_review_fix` | `current_source: String`, `analyzed_version: String`, `fix: review::SuggestedFix` | `review::FixVerification` | — | — | — | R |

## 5. Assistant / provedores — `commands/assistant.rs` (8)

> **Etapa 3:** extraídos de `lib.rs` para `commands/assistant.rs` (adaptadores finos)
> sobre o caso de uso Tauri-free `crate::assistant`. A *regra* (política de estudo +
> validação de provider, erro tipado `StreamError` com a mensagem histórica), o dispatch
> SSE e o registo de cancelamento vivem no caso de uso; a emissão dos eventos
> `llm://token|done|error` e a thread ficam no adaptador. `get_diagnostics` junta-se aqui
> (partilha o ficheiro) mapeando `tutor_eval::diagnostics_for` → DTO `assistant::Diagnostic`
> (antes `DiagnosticDto` em `lib.rs`; mesmo serde). Nomes, args, contratos serde, eventos e
> mensagens preservados.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `assistant_models` | — | `Vec<String>` | — | — | `platform/tauri/assistant.ts` (lista de modelos do Ollama no compositor do Co-Dev) | R |
| `assistant_chat` | `messages: Vec<assistant::ChatMsg>`, `model: Option<String>` | `assistant::ChatReply` | String | — | — | **N** · K |
| `assistant_chat_stream` | `messages: Vec<assistant::ChatMsg>`, `provider: Option<String>`, `model: Option<String>`, `request_id: String`, `mode: Option<String>`, `step_id: Option<String>` | `()` (via eventos) | — | `llm://token` `{requestId,delta}`, `llm://done` `{requestId,model}`, `llm://error` `{requestId,error}` | `platform/tauri/providers.ts` (via `bridge.ts`) | **N** · K · S · E |
| `assistant_cancel` | `request_id: String` | `()` | — | — | `platform/tauri/providers.ts` (via `bridge.ts`) | S |
| `list_providers` | — | `Vec<assistant::ProviderInfo>` | — | — | `platform/tauri/providers.ts` (via `bridge.ts`) | R |
| `get_providers_config` | — | `assistant::ProvidersConfig` | — | — | `platform/tauri/providers.ts` (via `bridge.ts`) | K (lê config) |
| `save_providers_config` | `config: assistant::ProvidersConfig` | `()` | String | — | `platform/tauri/providers.ts` (via `bridge.ts`) | **K** · W |
| `get_diagnostics` | `step_id: String`, `code: String` | `Vec<assistant::Diagnostic>` | String | — | — | R |

## 6. Inteligência de código — `commands/codeintel.rs` (11)

Análise estática + resolução (definições/referências/hover). Não consumidos
pela `ui-app` (editor usa simulação/`ui-next`); baseline para a Etapa 2.

> **Etapa 3:** extraídos de `lib.rs` para `commands/codeintel.rs` (adaptadores
> finos) sobre o caso de uso Tauri-free `codeintel` (erro tipado `CodeIntelError`,
> DTO `ResolvedDef`, tradução de coordenadas editor↔LSP e a coordenação
> «servidor-de-língua primeiro, mapa sintáctico como recurso» do outline).
> `symbol_ranges`/`list_symbols`/`diff_lines`/`propose_entrypoint`/
> `project_entrypoint` são passagens directas (sem regra) e não têm camada nova.
> O erro continua a ser `String` na fronteira, com as mesmas mensagens.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `symbol_relations` | `root: String`, `symbol: String` | `codemap::Relations` | String | — | `features/lsp` (a lista dos usos) | R |
| `file_usages` | `root: String`, `file: String`, `code: String` | `Vec<codemap::FnUsage>` | String | — | `features/lsp` (a conta no fim da linha da função) | R |
| `list_symbols` | `root: String`, `max: Option<usize>` | `Vec<codemap::SymbolRef>` | String | — | — | R |
| `symbol_ranges` | `code: String`, `name: String` | `Vec<codemap::SymbolRange>` | String | — | — | R |
| `file_outline` | `code: String`, `lang: String`, `root: Option<String>`, `file: Option<String>` | `Vec<codemap::SymbolRange>` | String | — | `features/explorer.ts` | R |
| `diff_lines` | `old: String`, `new: String` | `Vec<textdiff::DiffLine>` | String | — | — | R |
| `propose_entrypoint` | `lang: String`, `code: String` | `Option<entrypoint::EntrypointProposal>` | String | — | — | R |
| `project_entrypoint` | `root: String` | `Option<String>` | — | — | — | R |
| `resolve_definition` | `root: String`, `file: String`, `line: u32`, `col: u32`, `text: Option<String>` | `Option<ResolvedDef>` | String | — | — | R |
| `resolve_references` | `root: String`, `file: String`, `line: u32`, `col: u32`, `text: Option<String>` | `Vec<ResolvedDef>` | String | — | — | R |
| `resolve_hover` | `root: String`, `file: String`, `line: u32`, `col: u32`, `text: Option<String>` | `Option<String>` | String | — | — | R |

## 7. Testes e execução — `commands/tests.rs` (10)

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `list_tests` | `root: String` | `Vec<testnav::TestItem>` | String | — | `features/testing` | R |
| `run_test` | `root: String`, `path: String`, `lang: Option<String>` | `testnav::TestRun` | String | — | `features/testing` | **X** |
| `run_all_tests` | `root: String` | `testnav::TestRun` | String | — | `features/testing` | **X** |
| `run_tests` | `root: String` | `SuiteRun` | String | — | `bridge.ts`, `features/codev.ts` | **X** |
| `run_path` | `path: String`, `args: Option<String>` | `RunDto` | String | — | — | **X** |
| `test_runners` | `root: String` | `Vec<testrun::Runner>` (cargo/go/pytest/unittest/vitest/jest/maven/gradle; `available` + motivo) | String | — | `features/testing` (A6) | R |
| `test_run` | `root: String`, `runner: String`, `scope: Scope` (`all` \| `case {name}` \| `changed {files}`; `files` vazio = `git diff HEAD` + não seguidos) | `testrun::TestRunReport` (um resultado por teste: estado, duração, mensagem, saída) | String | — | `features/testing` (A6) | **X** · **W** (guarda a execução no histórico SQLite) |
| `test_history` | `root: String` | `testhist::TestHistory` (execuções recentes; por teste: resultados recentes, trocas, flaky, duração média) | String | — | `features/testing` (A6) | R |
| `test_artifact` | `root: String`, `path: String` (relativo à pasta) | `String` (URL `data:` de um PNG, JPEG, GIF ou WebP até 10 MB; fora da pasta ou outro tipo = erro) | String | — | `features/testing` (ADR-0018 G7) | R |
| `test_watch` | `root: String`, `on: bool` | `()`; ligado, emite `tests://changed` `{root, files}` com os ficheiros que mudaram no disco (um de cada vez) | String | — | `features/testing` (ADR-0018 G7) | R |

> **Etapa 3:** extraídos de `lib.rs` para `commands/tests.rs` (adaptadores finos)
> sobre o caso de uso Tauri-free `testexec` — despacho por língua de `run_test`
> (`TestLang`/`run_one`), escolha sessão-vs-host de `run_tests` (erro tipado
> `TestError`, DTO `SuiteRun`, antes `TestRun` em `lib.rs`) e split de argumentos de
> `run_path` (`split_args`). `list_tests`/`run_all_tests` são passagens directas (sem
> regra). O erro continua a ser `String` na fronteira, com as mesmas mensagens
> (`"No known test command for this project."`). `run_path` reusa `RunDto` (partilhado
> com `run_drill`/`run_measured`, que ficam em `lib.rs`).
>
> `run_tests` (o único consumido) coexiste com `run_test`/`run_all_tests`
> (dedicados, não consumidos) — sobreposição a resolver na Etapa 3.

## 8. Git — `commands/git.rs` (53)

Só `git_changes/git_log/git_show` são consumidos; os mutantes correm por
`exec("git", …)` no `bridge.ts` (ver nota de arquitectura). **Etapa 3**:
adaptadores finos sobre o caso de uso Tauri-free `gitops` (página por omissão do
histórico, default de diff, erro tipado `GitError` — mesmas mensagens).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `git_changes` | `root: String` | `Vec<git::GitChange>` | String | — | `platform/tauri/git.ts` (via `bridge.ts`) | R |
| `git_opened` | `root: String` | `Option<gitwork::opened::Opened {prefix, entries: [{xy, path}]}>` (a pasta aberta no repositório: o prefixo e o `git status --porcelain=v1 -z` debaixo dela, sem o prefixo; `None` fora de um repositório — ADR-0012) | String | — | `platform/tauri/git.ts` (`platform/desktop/workspace.ts`) | R |
| `git_head_texts` | `root: String`, `paths: Vec<String>` | `Vec<Option<String>>` (o texto de `HEAD` de cada caminho, pela ordem, num só `git cat-file --batch`; `None` onde não é um ficheiro no `HEAD` — ADR-0012) | String | — | `platform/tauri/git.ts` (`platform/desktop/workspace.ts`) | R |
| `git_graph` | `root: String` | `gitwork::graph::Graph {head, commits: [{hash, parents, author, time, subject, files}], branches: [{name, sha}], tags: [{name, sha}]}` (o ramo actual, os últimos 400 commits de todas as refs com os ficheiros, os ramos e as tags já com o commit — ADR-0012) | String | — | `platform/tauri/git.ts` (`platform/desktop/git.ts`) | R |
| `git_diff` | `root: String`, `file: Option<String>`, `staged: Option<bool>` | `String` | String | — | — | R |
| `git_log` | `root: String`, `max: Option<usize>` | `Vec<git::GitCommit>` | String | — | `platform/tauri/git.ts` (via `bridge.ts`) | R |
| `git_show` | `root: String`, `hash: String` | `String` | String | — | `platform/tauri/git.ts` (via `bridge.ts`) | R |
| `git_branch` | `root: String` | `Option<String>` | String | — | `platform/tauri/git.ts` (`platform/desktop/git.ts`: confirma o ramo depois de um checkout — ADR-0012) | R |
| `git_branches` | `root: String` | `Vec<String>` | String | — | — | R |
| `git_clone` | `url: String`, `parent_dir: String` | `String` (a pasta nova, `parent_dir/<nome>`; corre `git -C <parent> clone -- <url> <nome>` sem prompt de credenciais e recusa uma pasta que já existe — r23 F6) | String | — | `features/welcome` («Clone Git Repository…», depois da aprovação) | **N** · W · **G** |
| `git_clone_plan` | `url: String`, `parent_dir: String` | `ClonePlan {url, parent, name, target, exists, command}` (o comando exacto que o diálogo de aprovação mostra; a mesma validação do `git_clone`: https/http/ssh/git/file ou `user@host:path`, nada que comece por `-`, sem `ext::`) | String | — | `features/welcome` | R |
| `git_stage` | `root: String`, `path: String` | `()` | String | — | — (via `exec`) | **G** |
| `git_unstage` | `root: String`, `path: String` | `()` | String | — | — (via `exec`) | **G** |
| `git_stage_all` | `root: String` | `()` | String | — | — (via `exec`) | **G** |
| `git_commit` | `root: String`, `message: String` | `()` | String | — | — (via `exec`) | **G** |
| `git_checkout` | `root: String`, `branch: String` | `()` (`checkout <ramo> --`; um nome com ar de opção é recusado) | String | — | `platform/tauri/git.ts` (`platform/desktop/git.ts`: o checkout do pane e do gitflow — ADR-0012) | **G** |
| `git_create_branch` | `root: String`, `name: String` | `()` (`checkout -b <ramo> --`) | String | — | `platform/tauri/git.ts` (`platform/desktop/git.ts`: um ramo novo do pane e do gitflow — ADR-0012) | **G** |
| `git_init` | `root: String` | `String` (`git init -b main` na pasta aberta: o que o git respondeu — ADR-0012) | String | — | `platform/tauri/git.ts` (`platform/desktop/git.ts`, o «git init» do Source Control) | **G** |
| `git_tag` | `root: String`, `tag: String`, `message: String` | `()` (`tag -a -m <msg> -- <tag>` no HEAD; uma tag que existe é recusada, nunca movida — ADR-0012) | String | — | `platform/tauri/git.ts` (`platform/desktop/git.ts`, a tag do release/hotfix do gitflow) | **G** |
| `git_delete_branch` | `root: String`, `name: String` | `()` (`branch -d -- <ramo>`, nunca `-D`: um ramo com commits que não estão noutro fica — ADR-0012) | String | — | `platform/tauri/git.ts` (`platform/desktop/git.ts`, o fim de um ramo do gitflow) | **G** |
| `git_commit_changes` | `root: String`, `message: String`, `paths: Vec<String>`, `whole: bool` | `String` (a linha de resumo do git; o índice como está, mais os `paths` que lá não estão quando foram postos inteiros ou com o índice vazio; identidade e secret scan antes — ADR-0012) | String | — | `platform/tauri/git.ts` (`platform/desktop/git.ts`, o commit do Source Control) | **G** |
| `git_merge_branch` | `root: String`, `src: String`, `message: String` | `MergeOutcome` (`merged`, ou `conflicts` com os ficheiros: o merge fica a meio para o separador Merge; outra falha é desfeita com `merge --abort` — `merge --no-ff -m <msg> -- <ramo>`, ADR-0012) | String | — | `platform/tauri/git.ts` (`platform/desktop/git.ts`, o merge do grafo e do gitflow) | **G** |
| `git_identity` | `root: Option<String>` | `Identity` (`name`/`email`, `null` onde não está posto: o `config --get user.name`/`user.email` da pasta, ou da pasta pessoal sem pasta — ADR-0012) | String | — | `platform/tauri/git.ts` (o pane Conta no `bridge.ts`; o «meu» do Project) | **R** |
| `git_stamps` | `root: String`, `max: usize` (1–5000) | `Vec<Stamp>` (`hash`, `subject`, `at` em ms: `log --all -n <max>`, mais recente primeiro; o erro do git fora de um repositório — ADR-0012) | String | — | `platform/tauri/git.ts` (`features/project`, os commits que citam issues) | **R** |
| `git_blame` | `root: String`, `path: String` | `gitx::Blame` (por linha: commit, autor, data, assunto; autores com linhas/percentagem/última) | String | — | `features/scm` (A4) | R |
| `git_history` | `root: String`, `path: String`, `start/end: Option<u32>`, `max: Option<usize>` | `Vec<gitx::HistCommit>` (`--follow`, ou `-L` com linhas) | String | — | `features/scm` (A4) | R |
| `git_show_path` | `root: String`, `hash: String`, `path: String` | `String` (mensagem + diff desse ficheiro) | String | — | `features/scm` (A4) | R |
| `git_compare` | `root: String`, `base: String`, `target: String` | `gitx::Compare` (à frente, atrás, ficheiros desde a base comum) | String | — | `features/scm` (A4) | R |
| `git_stash` | `root: String`, `op: StashOp` (`list` \| `push {message, untracked}` \| `apply {index, pop}` \| `drop {index}` \| `show {index}`) | `gitx::StashResult` | String (o do git) | — | `features/scm` (A4) | **G** · W |
| `git_worktree` | `root: String`, `op: WorktreeOp` (`list` \| `add {path, branch, create}` \| `remove {path}` \| `add_pr {number, path, remote}` — r23 F3: `git fetch <remote> pull/<n>/head:pr/<n>` e a worktree) | `Vec<gitx::Worktree>` | String | — | `features/scm` (A4) | **G** · W |
| `git_refs` | `root: String` | `gitwork::Refs {head, headSha, branches[{name, sha, upstream, ahead, behind, gone, current}], remotes, remoteBranches, tags[{name, sha, annotated}], stashes, worktrees, contributors[{name, email, commits}]}` (a barra lateral do Commit Graph numa só leitura — r23 F3) | String | — | `features/scm` (Commit Graph) | R |
| `git_hunks` | `root: String`, `path: String`, `staged: bool` | `gitwork::FileHunks {path, staged, binary, hunks[{id, header, oldStart, oldLines, newStart, newLines, lines, added, removed}]}` (os hunks da árvore de trabalho, ou do índice com `staged`; `id` estável enquanto o texto do hunk for o mesmo — r23 F3, UI-SCM-10) | String | — | `features/scm` (pane, desktop) | R |
| `git_stage_hunks` | `root: String`, `path: String`, `ids: Vec<String>`, `unstage: bool` | `gitwork::FileHunks` (o lado de onde vieram, depois; um patch só com esses hunks, `git apply --cached [--reverse]`; um id que já não existe recusa tudo) | String | — | `features/scm` (pane, desktop) | **G** · W |
| `git_undo_snapshot` | `root: String`, `label: String` | `gitwork::UndoEntry {id, label, at, head, headSha, refs[{name, sha}], index, worktree}` (o estado antes de uma operação: HEAD, ramos e tags, a árvore do índice e um `git stash create`, num commit em `refs/dxtutor/undo/<n>` — o `gc` guarda tudo; ficam as 50 mais recentes — r23 F3, UI-SCM-12) | String | — | `features/scm` (antes de commit/checkout/merge/stash/amend/discard, desktop) | **G** · W |
| `git_undo_list` | `root: String` | `Vec<UndoEntry>` (da mais recente) | String | — | `features/scm` (lista «Undo») | R |
| `git_undo_plan` | `root: String`, `id: u32` | `UndoPlan {entry, commands, display}` (os comandos git exactos que a reposição corre, para o diálogo de aprovação) | String | — | `features/scm` | R |
| `git_undo_restore` | `root: String`, `id: u32` | `UndoEntry` (a fotografia do presente tirada antes de repor: o undo também se desfaz; corre exactamente o `git_undo_plan`; os ramos criados depois e os ficheiros não seguidos ficam) | String | — | `features/scm` (depois da aprovação; auditado) | **G** · W |
| `git_predict_conflicts` | `root: String`, `branches: Vec<String>` (até 100) | `Vec<gitwork::Prediction {branch, clean, files, error}>` (se juntar cada ramo ao HEAD daria conflito e em que ficheiros — `git merge-tree --write-tree --name-only`, git ≥ 2.38; nada muda no repositório — r23 F3, UI-SCM-13) | String | — | `features/scm` (Commit Graph) | R |
| `git_merge` | `root: String`, `op: MergeOp` (`status` \| `resolve {path, content}` \| `commit {message?}` \| `abort`) | `gitwork::MergeState {merging, message, conflicts, output}` (o merge em curso: escrever e fazer stage de um ficheiro resolvido — só dentro da pasta —, commit recusado enquanto houver ficheiros por juntar, ou `git merge --abort` — r23 F3, UI-SCM-13) | String | — | `features/scm` (separador do merge a três; commit depois da verificação do projecto e da aprovação) | **G** · W |
| `git_conflict_stages` | `root: String`, `path: String` | `gitwork::ConflictStages {path, base, ours, theirs, working}` (`git show :1:/:2:/:3:` e o ficheiro com os marcadores) | String | — | `features/scm` (merge a três) | R |
| `git_sync_plan` | `root: String`, `op: SyncOp` (`fetch` \| `pull` \| `push`) | `gitwork::SyncPlan {op, branch, upstream, remote, ahead, behind, setsUpstream, argv, display}` (o comando exacto: `git fetch --all --prune`, `git pull --rebase --autostash`, `git push <remote> <b>:<dst>` ou `git push -u <remote> <b>`; nunca `--force` — r23 F3) | String | — | `features/scm` (Commit Graph) | R |
| `git_sync` | `root: String`, `op: SyncOp`, `expected: String` | `String` (a saída do git; recusa se o comando já não for o `expected` aprovado; sem prompts de credenciais, `ssh -o BatchMode=yes`) | String | — | `features/scm` (depois da aprovação; auditado) | **G** · **N** · W |
| `git_bisect_plan` | `root: String`, `request: {good, bad, runner, test}` | `gitwork::bisect::Plan {good, bad: {sha, short, subject, author, time}, commits, runs, commands, display}` — ADR-0018 G4: as duas pontas, quantos commits e corridas dos testes, e os comandos exactos (worktree temporária, `git bisect`, o runner do projecto); recusa pontas iguais, uma ponta boa fora da história da má, um runner que não existe | String | — | `features/scm` (só leitura) | — |
| `git_bisect_start` | `root: String`, `request`, `expected: String` | `gitwork::bisect::State {phase: checkBad\|checkGood\|search\|done, next, left, tried: [{commit, phase, verdict: good\|bad\|skip, note, durationMs}], outcome: {kind: found\|candidates\|badPasses\|badDidNotRun\|goodFails, commits}}` — cria a worktree temporária, só se os comandos ainda forem o `expected` aprovado; sem os hooks do repositório; a pasta da pessoa não muda | String | — | `features/scm` (depois da aprovação; auditado antes e com o resultado) | **G** · W |
| `git_bisect_step` | `root: String` | `State` — corre os testes num só commit e diz onde a procura vai a seguir; com a resposta, a worktree sai. `STOPPED` se a procura parou a meio | String | — | `features/scm` | **X** · **G** |
| `git_bisect_stop` | `root: String` | `bool` (havia uma procura) — tira a worktree (no fim do teste em curso) | String | — | `features/scm` | **G** · W |
| `git_pr_plan` | `root: String`, `base: Option<String>`, `title: String`, `draft: bool` | `gitwork::prnew::PrPlan {branch, head, remote, base, bases: [{branch, kind: default\|stack\|branch, pr, ahead}], commits, total, files, uncommitted, existing, gh, commands, display}` — o pull request do ramo actual: as bases (o ramo por omissão do remoto e os ramos remotos em que este assenta; um com PR aberto é um PR empilhado, o mais próximo é o sugerido), os commits e os comandos EXACTOS (o push de `<sha>:refs/heads/<ramo>`, o upstream quando falta, o `gh pr create`); recusa um `HEAD` destacado, o ramo por omissão, uma base que o remoto não tem e um ramo sem commits novos (fase 7b) | String | — | `features/scm` (o separador «Create pull request») | R |
| `git_pr_create` | `root: String`, `base: String`, `title: String`, `body: String`, `draft: bool`, `expected: String` | `gitwork::prnew::Opened {number, url, base, branch, head, masked, allowed}` — só se os comandos ainda forem o `expected` aprovado; `gh` instalado e com sessão antes de enviar; secret scan do que os commits trazem sobre a base (`SECRET_SCAN_BLOCKED:` sem a autorização da pessoa); título e corpo mascarados; push nunca forçado (o git recusa o que não é fast-forward); um ramo com PR aberto não tem outro | String | — | `features/scm` (depois da aprovação; auditado antes e com o resultado) | **G** · **N** · W |
| `gh_status` | — | `gh::GhStatus {installed, version, signedIn, notes}` (sem `gh`: «not installed» com a dica de instalação — r23 F3) | String | — | `features/scm` (Launchpad, ciclo de vida) | R |
| `gh_prs` | `root: String`, `filter: PrFilter` (`review` \| `mine` \| `open`) | `Vec<gh::Pr {number, title, author, head, base, url, draft, state, review, checks{passed, failed, pending}, updatedAt}>` (`gh pr list --json`, só leitura) | String | — | `features/scm` (Launchpad) | R · **N** |
| `gh_runs_for` | `root: String`, `sha: String` | `Vec<gh::Run {id, name, status, conclusion, url, createdAt}>` (`gh run list --commit`) | String | — | `features/scm` (ciclo de vida do commit) | R · **N** |
| `gh_prs_for` | `root: String`, `sha: String` | `Vec<gh::Pr>` (os PRs, em qualquer estado, que contêm o commit) | String | — | `features/scm` (ciclo de vida do commit) | R · **N** |
| `git_commit_paths` | `root: String`, `paths: Vec<String>`, `message: String` | `String` (o commit novo; `git add -A -- <paths>` + `git commit --only -- <paths>`: o resto do stage fica — r23 F3, Commit Composer) | String | — | `features/scm` (Composer; fotografia de undo antes) | **G** · W |
| `git_lane_commit` | `root: String`, `branch: String`, `paths: Vec<String>`, `message: String` | `String` (commit noutro ramo sem checkout: índice temporário da ponta, o diff dos ficheiros contra o HEAD aplicado, `commit-tree` + `update-ref` com o valor antigo verificado; a árvore e o HEAD ficam; um diff que não aplica recusa — r23 F3, UI-SCM-11, experimental) | String | — | `features/scm` (Composer com as lanes ligadas) | **G** · W |
| `git_rebase` | `root: String`, `op: RebaseOp` (`plan {onto}` \| `run {onto, steps}`) | `gitx::RebasePlan` | String (o rebase é desfeito se parar) | — | `features/scm` (A4) | **G** · W |
| `git_amend` | `root: String`, `message: Option<String>`, `allow_published: Option<bool>` | `String` (o hash curto novo) | String (`published: …` se já está num remoto) | — | `features/scm` (A4) | **G** · W |
| `git_diff_range` | `root`, `base`, `target`, `path: Option<String>` | `String` (o diff de `base...target`) | String | — | `features/scm` (A10, revisão de ramos) | R |

## 9. Agente / arquitectura — `commands/agent.rs` (16)

> **Etapa 3:** extraídos de `lib.rs` para `commands/agent.rs` (adaptadores finos)
> sobre o caso de uso Tauri-free `agent` — regra do scaffold com erro tipado
> `ScaffoldError`, registo de tarefa cloud-shaped (RF-AG-01) como orquestração pura,
> executor isolado `worktree_patch` re-exportado. Nomes/args/serde/mensagens preservados.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `agent_isolated_patch` | `root: String`, `writes: Vec<(String,String)>` | `String` | String | — | — | **W** |
| `agent_task_submit` | `root: String`, `writes: Vec<(String,String)>` | `String` (id) | String | — | `platform/tauri/agent-tasks.ts` (via `bridge.ts`) | **W** · S |
| `agent_task_status` | `id: String` | `Option<AgentTask>` | — | — | `platform/tauri/agent-tasks.ts` (via `bridge.ts`) | R · S |
| `agent_task_cancel` | `id: String` | `bool` | — | — | `platform/tauri/agent-tasks.ts` (via `bridge.ts`) | S |
| `arch_validate` | `arch: arch::Architecture` | `Vec<arch::Finding>` | String | — | `platform/tauri/arch.ts` (`features/arch`) | R |
| `arch_scaffold` | `root: String`, `arch: arch::Architecture` | `Vec<String>` | String | — | `platform/tauri/arch.ts` (`features/arch`) | **W** |
| `arch_scaffold_preview` | `arch: arch::Architecture` | `Vec<(String,String)>` | — | — | `platform/tauri/arch.ts` (`features/arch`) | R |
| `arch_export_mermaid` | `arch: arch::Architecture` | `String` | — | — | `platform/tauri/arch.ts` (`features/arch`) | R |
| `arch_import_mermaid` | `source: String` | `arch::mermaid::MermaidImport` (`{ arch, warnings }`) | String | — | `platform/tauri/arch.ts` (`features/arch`) | R |
| `arch_save_export` | `root: String`, `rel: String`, `bytes: Vec<u8>` | `String` (caminho relativo escrito) | String | — | `platform/tauri/arch.ts` (`features/arch`) | **W** (só dentro de `root`, só svg/png/mmd/md/json) |
| `arch_conformance` | `root: String` | `Option<Vec<Violation {rule, message, path, line}>>` (o repositório contra `.dxtutor/architecture.toml`: bibliotecas proibidas/não aprovadas, dependências entre camadas, nomes; menos o que um ADR aceite desculpa — RF-A05) | String | — | `features/panel` (Problems, com a fonte «arquitectura»); `platform/tauri/project.ts` (o drift das regras por issue no painel da issue, RF-A05) | R |
| `arch_rules_load` | `root: String` | `RulesDoc {exists, rules, error, canEdit, note}` (`.dxtutor/architecture.toml` como formulário para o Studio e se quem está ao teclado o pode alterar — F5.2/F5.7) | — | — | `features/arch` (painel «Rules») | R · X (`git config`) |
| `arch_rules_save` | `root: String`, `rules: Rules` | `RulesDoc` (validadas por `conformance::validate`; só o Arquitecto quando o `team.json` nomeia pessoas) | String | — | `features/arch` | **W** (só `.dxtutor/architecture.toml`) |
| `adr_list` | `root: String` | `Vec<Adr {path, id, title, status, accepted}>` (`docs/adr/`, `docs/decisions/`, `docs/architecture/ADR*`) | — | — | `features/arch` | R |
| `adr_accept` | `root: String`, `path: String` | `Adr` (o estado passa a aceite e fica escrito quem aprovou; só o Arquitecto — F5.5) | String | — | `features/arch` | **W** (só o ADR) · X (`git config`) |
| `arch_rules_commit` | `root: String`, `paths: Vec<String>`, `message: String` | `String` (hash curto; `git commit --only` do ficheiro de regras, dos ADR e dos templates de prompt `.dxtutor/prompts/*.md`, o resto preparado fica de fora; só o Arquitecto — só templates: também o Tech Lead (F4.4) —, com identidade git humana) | String | — | `features/arch`, `features/project` («Commit template») | **G** · X |

## 10. Co-Dev — `commands/codev.rs` (5)

> **Etapa 3:** extraídos de `lib.rs` para `commands/codev.rs` (adaptadores finos)
> sobre o caso de uso Tauri-free `crate::codev`: a regra `policy_for_mode` (parse da
> modebar → `CoDevPolicy`) e a fachada do mecanismo de sessões (worktrees `codev/<slug>`
> re-exportado de `tutor_eval::git`). Mesmos nomes/args/serde/mensagens — a modebar e
> `features/codev.ts` governam-se por este contrato.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `codev_policy` | `mode: String` | `CoDevPolicy` | — | — | — | R |
| `codev_session_start` | `root: String`, `name: String` | `git::SessionInfo` | String | — | — | **G** |
| `codev_session_deliver` | `root: String`, `slug: String`, `message: String` | `git::DeliverInfo` | String | — | — | **G** |
| `codev_session_discard` | `root: String`, `slug: String` | `()` | String | — | — | **G** |
| `codev_session_list` | `root: String` | `Vec<git::SessionInfo>` | String | — | — | R |

## 10b. Agente Co-Dev v2 — `commands/codev_agent.rs` (29)

> **ADR-0003 (F1):** adaptadores finos sobre o caso de uso Tauri-free
> `crate::codev_agent`, que gere sessões do loop do crate `tutor-agent` (tool use
> nativo, histórico append-only). O turno corre numa thread e responde por eventos.
> F4: consumidos pela UI através de `platform/tauri/codev-agent.ts` (porta `AgentGateway`
> da feature Co-Dev). F5: sessões gravadas em `~/.config/dxtutor/sessions/<projecto>/`
> (JSONL append-only, 0600); `resume` reabre uma com o prefixo do pedido tal como foi
> gravado (system prompt, ferramentas, modelo). F6: modo plano, checkpoints de ficheiros
> (commits git em refs ocultas `refs/dxtutor/cp/<sessão>/<n>`, sem tocar no index nem nos
> ramos) e rewind. F7: `codev_agent_start` passa a assíncrono (liga servidores MCP) e
> o `send` pode correr hooks do projecto (só se confiados — `codev_agent_trust`); a
> sessão inclui `lsp_diagnostics` (cache dos diagnósticos que o `lsp.rs` já publica). F8:
> `codev_agent_start` aceita `provider` (`claude`/`codex`/`gemini`/`ollama`; a chave é a desse
> provedor, e numa retoma vale o gravado na sessão); os não-Claude usam o adaptador
> OpenAI-compatível de `tutor_agent::openai`. Um modelo sem tool calling devolve no
> `codev-agent://error` um erro com o prefixo `[sem-ferramentas] ` (a UI recua para o harness antigo). F2: o turno usa as ferramentas reais
> (ler/pesquisar/editar/escrever ficheiros, `bash`, git só leitura, testes/lint) —
> F3: as permissões decidem-se no backend (`tutor_agent::permissions`: modo + regras
> `.dxtutor/permissions.json` + piso de segurança); só o que pergunta chega à UI pelo
> evento `codev-agent://approval`, com a razão e a regra que «permitir sempre» gravaria.
> MCP sobre HTTP com OAuth e descrições fixadas: o `ExtensionsStatus` ganha `mcpDetails` (cada servidor com o
> transporte, o estado da entrada — `none`/`header`/`signed_in`/`signed_out`/`needs_sign_in` — e as ferramentas à
> espera de aprovação, com a definição antiga e a nova); `codev_mcp_sign_in`/`_sign_out`/`_approve_tool` são acções do
> humano, auditadas no Rust antes e com o resultado (origem `ide`, feature `mcp`). Os tokens ficam no keychain
> (`mcp:<url>`) e nenhum comando os devolve; as fixações em `~/.config/dxtutor/mcp-pins.json`.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `codev_agent_start` | `root: String`, `model: Option<String>`, `effort: Option<String>`, `test_cmd: Option<String>`, `lint_cmd: Option<String>`, `mode: Option<String>`, `resume: Option<String>`, `provider: Option<String>`, `review_edits: Option<bool>`, `issue: Option<String>` (as alterações aceites ficam ligadas a esta issue do Project), `language: Option<String>` (a língua da interface, `en`/`ptAO`: o Co-Dev e os sub-agentes respondem nela; fica gravada com a sessão), `architecture: Option<bool>` (conjunto 9: sessão de arquitectura — o Studio aberto ou o primeiro pedido sobre arquitectura —, a única que leva `arch_propose`; fica gravada com a sessão, como o `issue` dá o `finish_issue`), `worktree: Option<bool>` (Multi Co-Dev fase 3: a sessão da issue trabalha na worktree dela, que o backend encontra entre as da app — tem de existir; as ferramentas ficam lá dentro, o Project continua o da pasta; fica gravada com a sessão), `backlog: Option<bool>` (conjunto 11: sessão de backlog — `/backlog` e `/project` —, a única que leva `backlog_propose`/`project_propose`; as propostas chegam pelo evento `backlog://proposal` `{session, proposal: {kind, path, hash, draft, plan}}`) | `String` (id da sessão) | String | — | `platform/tauri/codev-agent.ts` | **K** · S |
| `codev_agent_send` | `session_id: String`, `text: Option<String>`, `origin: Option<Origin>`, `images: Option<Vec<{name?, data}>>` (H5c: base64, ≤ 8, PNG/JPEG/GIF/WebP ≤ 3,75 MB) | `()` (via eventos) | — | `codev-agent://event` `{session,event}`, `codev-agent://approval` `{session,request:{call,reason,dangerous,suggestedRule}}`, `codev-agent://error` `{session,error}` | `platform/tauri/codev-agent.ts` | **N** · K · **W** · **X** · S · E |
| `codev_agent_preview_reply` | `request: String`, `data: Option<String>`, `width: Option<u32>`, `height: Option<u32>`, `error: Option<String>` | `bool` | — | — | `features/preview/infrastructure/tauri.ts` | — (H7: a captura da pré-visualização volta à ferramenta `preview`) |
| `codev_agent_debug_reply` | `request: String`, `state: Option<Value>`, `error: Option<String>` | `bool` | — | — | `features/debug/infrastructure/tauri.ts` | — (ADR-0020 L1: o estado da sessão do F5 volta à ferramenta `debugger`) |
| `codev_agent_elicit_reply` | `root: String`, `request: String`, `action: String`, `content: Option<Value>` | `Result<bool, String>` | — | — | `platform/tauri/codev-agent.ts` | W (registo de auditoria: o servidor e os nomes dos campos; H7, a elicitação MCP) |
| `codev_agent_approve` | `session_id: String`, `tool_use_id: String`, `allow: bool`, `reason: Option<String>`, `remember: Option<bool>` | `bool` | — | — | `platform/tauri/codev-agent.ts` | S · W (`remember` grava `.dxtutor/permissions.json`) |
| `codev_agent_review` | `session_id: String`, `call: String`, `decisions: Vec<{hunk: String, accept: bool, reason?: String}>` | `()` | String | — | `platform/tauri/codev-agent.ts` | S · **W** (escreve só os hunks aceites) |
| `codev_agent_override` | `session_id: String`, `call: String`, `adr: String` | `()` (o override do Arquitecto a uma alteração em revisão que viola as regras: só com o papel Arquitecto e um ADR aceite; fica no registo de auditoria; depois disso os hunks podem ser aceites — RF-A03/A04) | String | — | `platform/tauri/codev-agent.ts` | S · X (`git config`) |
| `codev_agent_set_mode` | `session_id: String`, `mode: String` | `bool` | — | — | `platform/tauri/codev-agent.ts` | S |
| `codev_agent_sessions` | `root: String` | `Vec<session::SessionSummary>` | — | — | `platform/tauri/codev-agent.ts` | R |
| `codev_agent_live` | — | `Vec<LiveSession {id, root, board, model, issue, busy, opened, worktree, branch}>` (`board`: a pasta do Project da issue) (as sessões abertas nesta execução da app, para o mapa de agentes; os sub-agentes de cada uma chegam no `codev-agent://event` como `{kind: "subagent", call, step}`) | — | — | `platform/tauri/codev-agent.ts` | R |
| `codev_agent_history` | `session_id: String` | `Vec<session::HistoryItem>` | String | — | `platform/tauri/codev-agent.ts` | S |
| `codev_agent_set_plan` | `session_id: String`, `on: bool` | `()` | String | — | `platform/tauri/codev-agent.ts` | S |
| `codev_agent_checkpoints` | `session_id: String` | `Vec<CheckpointView>` (o checkpoint + `conversation`: a conversa também pode voltar a esse ponto) | String | — | `platform/tauri/codev-agent.ts` | S |
| `codev_agent_turn_file` | `session_id: String, checkpoint: u32, tree: String, path: String` | `FileDiff` (o patch e as duas versões de um ficheiro do diff de um turno, do checkpoint à árvore do fim do turno; fase 3) | String | — | `platform/tauri/codev-agent.ts` | S |
| `codev_agent_rewind` | `session_id: String`, `checkpoint: u32`, `conversation: Option<bool>` («Rewind to here»: a conversa volta também, e o JSONL da sessão é reescrito) | `String` | String | — | `platform/tauri/codev-agent.ts` | **W** · S |
| `codev_agent_permissions` | `root: String` | `PermissionsView {project, user, projectFile, userFile}` | — | — | `platform/tauri/codev-agent.ts` | R |
| `codev_agent_save_permissions` | `root: String`, `rules: Rules {allow, deny}` | `()` | String (regra inválida) | — | `platform/tauri/codev-agent.ts` | **W** (`.dxtutor/permissions.json`; aplica às sessões abertas da pasta) |
| `codev_agent_extensions` | `root: String` | `ExtensionsStatus` | — | — | `platform/tauri/codev-agent.ts` | R |
| `codev_agent_trust` | `root: String`, `kind: String` | `()` | String | — | `platform/tauri/codev-agent.ts` | W (`~/.config/dxtutor/trusted.json`) |
| `codev_mcp_sign_in` | `root: String`, `server: String` | `SignedIn {issuer, scopes, registered}` (nunca os tokens; um servidor do projecto só com o `.dxtutor/mcp.json` confiado; o browser abre no servidor de autorização e volta a `http://127.0.0.1:<porta>/callback`, até 3 min) | String | — | `platform/tauri/codev-agent.ts` | **N** · **K** · S (auditado) |
| `codev_mcp_sign_out` | `root: String`, `server: String` | `()` (os tokens saem do keychain) | String | — | `platform/tauri/codev-agent.ts` | **K** · S (auditado) |
| `codev_mcp_approve_tool` | `root: String`, `server: String`, `tool: String`, `hash: String` (só a definição revista: se o servidor a mudou outra vez, recusa) | `()` | String | — | `platform/tauri/codev-agent.ts` | W (`~/.config/dxtutor/mcp-pins.json`) · S (auditado) |
| `codev_plugins` | — | `{dir, plugins: [Status]}` (`tutor_agent::plugins::status`) | String | — | `platform/tauri/codev-agent.ts` | R (`~/.config/dxtutor/plugins.json`) |
| `codev_plugin_fetch` | `root: String`, `source: String` (`https://` git ou `dono/repo`), `path: Option<String>` (a pasta num marketplace) | `Fetched` (`plugin` com manifesto, conteúdo e relatório de integridade, ou `marketplace` com a lista) | String | — | `platform/tauri/codev-agent.ts` | N (git clone) · W (pasta da app) · S (auditado) |
| `codev_plugin_install` | `root: String`, `staging: String`, `fingerprint: String` (só o revisto), `reason: Option<String>` (obrigatório com um achado alto) | `Installed` | String | — | `platform/tauri/codev-agent.ts` | W (`~/.config/dxtutor/plugins`) · S (auditado) |
| `codev_plugin_remove` | `root: String`, `name: String` | `bool` | String | — | `platform/tauri/codev-agent.ts` | W · S (auditado) |
| `codev_agent_cancel` | `session_id: String` | `bool` | — | — | `platform/tauri/codev-agent.ts` | S |
| `codev_agent_interject` | `session_id: String`, `text: String` | `bool` (`false`: nenhum turno corre — a UI manda-a como um turno seu) | — | `codev-agent://event` (`notice`: entrou no turno, ou o turno acabou antes de a ler) | `features/codev` | async (H7: a mensagem entra no turno em curso, com os resultados das chamadas ou como mensagem nova) |
| `codev_agent_close` | `session_id: String`, `keep_worktree: Option<bool>` (Multi Co-Dev fase 3: a worktree da sessão fica — a mesma issue recomeça nela) | `bool` (assíncrono: as reservas de ficheiros da sessão voltam; a worktree dela sai se não tiver alterações por commitar, depois de esperar até 10 s que o turno pare, e fica no registo de auditoria) | — | — | `platform/tauri/codev-agent.ts` | S · **G** |

## 10b'. Worktrees e ficheiros reservados do Co-Dev — `commands/codev_worktree.rs` (7)

> Multi Co-Dev, fase 3. Adaptadores finos sobre o caso de uso `crate::codev_worktree` (sem Tauri) e
> `tutor_eval::gitwork::codev` / `tutor_board::project::claims`. As worktrees vivem em
> `app_local_data_dir/worktrees/<repositório>/<issue>` (fora do projecto). Criar e limpar correm só o comando
> aprovado e vão ao registo de auditoria (`audit`, origem `ide`, feature `codev`) antes e com o resultado; uma
> operação que não se consegue auditar não corre. Consumidos por `features/codev` (`platform/tauri/codev-worktree.ts`).

| Comando | Args | Retorno | Erro | Eventos | Consumidor | Efeitos |
|---|---|---|---|---|---|---|
| `codev_worktree_plan` | `root: String`, `key: String`, `project: Option<String>` (o projecto do workspace em que a issue está; omisso = o da raiz), `from: Option<String>` (onde começa um ramo NOVO: ramo, tag ou commit; omisso = o HEAD da árvore principal) | `WorktreePlan {available, reason, key, branch, path, exists, newBranch, base, from, setup, skipped, command}` (o `command` inclui as ligações e cópias do setup da pessoa — fase 5a) (o ramo é o registado na issue ou o nome do Project para ela; `available: false` numa pasta sem git ou sem commits; `command` vazio quando a worktree existe) | String (issue desconhecida, ramo noutra worktree, pasta no caminho) | — | `platform/tauri/codev-worktree.ts` | R |
| `codev_worktree_create` | `root: String`, `key: String`, `command: String` (o aprovado, tal como o plano o mostrou), `decided_at: Option<i64>`, `project: Option<String>` (o projecto do workspace em que a issue está; omisso = o da raiz), `from: Option<String>` (o mesmo do plano) | `WorktreeInfo {key, path, dir, branch, head, prunable, dirty, changed}` (o ramo fica registado na issue) | String (o plano mudou, auditoria falhou, git) | `worktree://progress` (cada passo: `{owner: "codev", root, key, project, step, total, line, state, error}` — fase 5b) | `platform/tauri/codev-worktree.ts` | **G** · W (`app_local_data_dir/worktrees`) · auditado |
| `codev_worktrees` | `root: String` | `Vec<Listed {…WorktreeInfo, session, issue, project?, remove}>` (`key` é o nome da worktree, o que os outros comandos recebem; `issue`, a chave da issue; só as da pasta aberta; `project`: o projecto do workspace da issue, ausente na raiz) (cada worktree do Co-Dev do repositório com a sessão aberta que lá trabalha e o comando exacto que a limpa) | String | — | `platform/tauri/codev-worktree.ts` | R |
| `codev_worktree_remove` | `root: String`, `key: String` (o nome da worktree), `command: String` (o aprovado), `decided_at: Option<i64>` | `Removal {key, path, branch, command, removed, dirty}` (`git worktree remove`, nunca forçado; com alterações por commitar fica; o ramo fica sempre) | String (sessão aberta lá, comando mudou, auditoria falhou) | — | `platform/tauri/codev-worktree.ts` | **G** · auditado |
| `codev_worktree_file` | `root: String`, `key: String` (o nome da worktree), `path: String` | `FilePair {path, abs, branch, before, now}` (como estava onde o ramo saiu e como está; nunca um ficheiro de estado) | String | — | `platform/tauri/codev-worktree.ts` | R |
| `codev_worktree_commit` | `root: String`, `key: String` (o nome da worktree), `message: String` | `String` (o commit curto, no ramo da issue, na worktree; nada é integrado) | String (`SECRET_SCAN_BLOCKED:{…}`, nada para commitar, HEAD solto) | — | `platform/tauri/codev-worktree.ts` | **G** · auditado |
| `codev_claims` | `root: String` | `Vec<Claim {path, session, issue, pid, at}>` (as reservas da pasta aberta, do registo do repositório; as abandonadas saem) | String | — | `platform/tauri/codev-worktree.ts` | R · W (larga as abandonadas) |

## 10b''. Revisão Co-Dev e porta de integração — `commands/codev_review.rs` (11)

> Multi Co-Dev, fase 4. Adaptadores finos sobre o caso de uso `crate::codev_review` (sem Tauri),
> `tutor_eval::gitwork::integrate` e `tutor_board::project::integration` (a porta, pura). O candidato é o ramo da
> issue fundido na ponta do ramo por omissão (`git merge-tree` + `commit-tree`, guardado em
> `refs/dxtutor/review/<issue>`), destacado numa worktree temporária em `app_local_data_dir/integration/<repositório>/<issue>`
> (removida no fim da revisão). Pedir a revisão e integrar correm só o comando aprovado e vão ao registo de auditoria
> (origem `ide`, feature `codev`, acções `review.request`/`review.integrate`) antes e com o resultado. Consumidos por
> `features/integration` (`platform/tauri/codev-review.ts`).

| Comando | Args | Retorno | Erro | Eventos | Consumidor | Efeitos |
|---|---|---|---|---|---|---|
| `codev_review_state` | `root: String`, `key: String`, `project: Option<String>` (H2: o projecto do workspace em que a issue está; sem ele, o da raiz) | `ReviewState {key, title, review, running, tips, tipsError, ahead, checks, criteria, gate {checks, reviewer, functional, ok}, accepted (os riscos de segurança aceites e em vigor, S4a), request, requestBlocked, integrate, uncommitted, session, followUp {rounds, limit, serious, returned, others} (R2), reviewer {on, project, sprint {id, name, own}} (R3)}` (cada condição `{ok, code, items}`; `request`/`integrate`: o comando exacto de cada botão, `integrate` só com a porta aberta) | String (issue desconhecida, base) | — | `platform/tauri/codev-review.ts` | R |
| `project_issue_process` | `root: String`, `key: String`, `project: Option<String>` (H2: o projecto do workspace em que a issue está; sem ele, o da raiz) | `Process {key, steps: [{id (requirements, architecture, implementation, tests, documentation, review), state (done, doing, attention, todo), items: [{code, ok, subject, args}]}]}` (`tutor_board::project::process`: a especificação, os change sets, os `tdd`/`red`, os testes dos commits ligados, a revisão mais recente e a porta de agora; nada estimado) | String (issue desconhecida, base) | — | `platform/tauri/project.ts` | R |
| `codev_review_request` | `root: String`, `key: String`, `command: String` (o aprovado), `decided_at: Option<i64>`, `provider: Option<String>`, `model: Option<String>`, `language: Option<String>`, `project: Option<String>` | `i64` (o id da revisão; um conflito grava-a com os ficheiros e acaba) | String (o plano mudou, sem verificações/critérios, uma revisão a correr, auditoria falhou) | `codev-review://event` `{root, project, key, review, stage, …}` | `platform/tauri/codev-review.ts` | **X** (as verificações obrigatórias na worktree temporária) · **G** (commit-tree, ref, worktree) · **K** (a chave do revisor) · auditado |
| `codev_review_accept_risk` | `root: String`, `key: String` (a issue), `finding: String` (a chave do achado da última revisão), `reason: String` (≥ 3 caracteres), `days: i64` (1–30), `decided_at: Option<i64>`, `project: Option<String>` | `AcceptedRisk {id, key, kind: "security", label, reason, actor, at, expires}` | String (sem papel — Tech Lead/Arquitecto/PO quando o `team.json` tem pessoas —, sem motivo, achado que a revisão não tem, auditoria falhou) | — | `platform/tauri/codev-review.ts` | W (`iac_accepted`, migração 10) · auditado (`review.risk.accept`) antes e com o resultado · S4a |
| `codev_review_revoke_risk` | `root: String`, `key: String`, `id: i64`, `decided_at: Option<i64>`, `project: Option<String>` | `bool` (estava em vigor) | String (auditoria falhou) | — | `platform/tauri/codev-review.ts` | W · auditado (`review.risk.revoke`) · S4a |
| `codev_review_return` | `root: String`, `key: String`, `decided_at: Option<i64>`, `language: Option<String>`, `project: Option<String>` | `SentBack {key, round, limit, blocked, state, session, message}` (ADR-0021 R2: `message` é o que a sessão aberta recebe, e quem lho diz é a interface; sem ele, a issue ficou bloqueada) | String (sem achados graves, o ramo andou desde a revisão, já devolvida por essa revisão, bloqueada, concluída, auditoria falhou) | — | `platform/tauri/codev-review.ts` | W (`review_returns`, migração 28; a issue volta a `progress`) · auditado (`review.return`) antes e com o resultado |
| `codev_review_open_issues` | `root: String`, `key: String`, `decided_at: Option<i64>`, `project: Option<String>` | `Vec<FindingIssue {finding, key, created}>` (ADR-0021 R2: uma por achado que não bloqueia; `created: false`: já a tinha) | String (sem veredicto, auditoria falhou) | — | `platform/tauri/codev-review.ts` | W (`issues`, `issue_links` `found_in`, `finding_issues`, migração 28) · auditado (`review.issues`) antes e com o resultado |
| `codev_reviewer_set` | `root: String`, `key: String`, `scope: String` (`project` ou `sprint`, a da issue), `on: Option<bool>` (`null`: a sprint segue o projecto), `reason: String` (≥ 3 caracteres para desligar), `decided_at: Option<i64>`, `project: Option<String>` | `ReviewerSwitch {on, project, sprint}` (ADR-0021 R3; cada escolha `{on, by, at, reason}`) | String (sem papel — PO/Tech Lead quando o `team.json` tem pessoas —, sem motivo, issue sem sprint, auditoria falhou) | — | `platform/tauri/codev-review.ts` | W (`reviewer_switch`, migração 29) · auditado (`review.reviewer`) antes e com o resultado |
| `codev_review_person` | `root: String`, `key: String`, `review: i64` (a que o painel mostrou), `approved: bool`, `note: String` (≥ 3 caracteres para não aprovar), `decided_at: Option<i64>`, `project: Option<String>` | `PersonReview {by, at, approved, note}` (ADR-0021 R3: no lugar do revisor desligado) | String (sem papel, o responsável da issue, nada à espera de uma pessoa, uma revisão mais recente, auditoria falhou) | — | `platform/tauri/codev-review.ts` | W (`integration_reviews.person`) · auditado (`review.person`) antes e com o resultado |
| `codev_review_cancel` | `root: String`, `key: String`, `project: Option<String>` | `bool` (havia uma revisão a correr) | — | — | `platform/tauri/codev-review.ts` | mata a verificação em curso / pára o revisor |
| `codev_review_integrate` | `root: String`, `key: String`, `command: String` (o aprovado), `decided_at: Option<i64>`, `project: Option<String>` | `Integrated {key, target, commit, snapshot, state, session, worktreeRemoved, worktreeKept}` | String (a porta não vale — com as condições —, `SECRET_SCAN_BLOCKED:{…}`, alterações por commitar que o git sobreporia, auditoria falhou) | — | `platform/tauri/codev-review.ts` | **G** (`git merge --ff-only` do commit revisto no ramo por omissão, undo snapshot antes; nunca push nem force; a worktree do Co-Dev sai se estiver limpa) · auditado |

## 10b'''. Autonomia delegada e pull requests — `commands/codev_autonomy.rs` (6)

> Multi Co-Dev, fase 5. Adaptadores finos sobre `crate::codev_autonomy` (as delegações, o interruptor, o ciclo
> autónomo), `crate::codev_pr` (o modo «abrir um pull request»), `tutor_board::project::autonomy` (migração 20) e
> `tutor_eval::gitwork::publish`/`tutor_eval::gh`. A autonomia nunca salta a porta da fase 4 (verificações no
> candidato exacto, o revisor `met` com evidência, a aprovação funcional humana para os critérios de agora); quem
> delega (o papel, perguntado ao delegar e antes de cada uso) e o que delega vivem no Rust. O push nunca é do ramo
> por omissão, nunca forçado, nunca para um ramo remoto que o dxtutor não criou; o `gh` nunca faz login nem merge.
> Auditado (origem `ide`, feature `codev`, acções `autonomy.grant`/`.revoke`/`.pause`/`.resume` e `review.pr`; os
> passos autónomos com `mode = autonomous` e `decided_by = delegation:<id>:<quem delegou>`). Consumidos por
> `features/integration` (`platform/tauri/codev-autonomy.ts`).

| Comando | Args | Retorno | Erro | Eventos | Consumidor | Efeitos |
|---|---|---|---|---|---|---|
| `codev_autonomy_state` | `root: String`, `key: Option<String>`, `project: Option<String>` | `Overview {switch {paused, by, at, reason}, delegations, events (com as linhas de auditoria), used, limit, now, sprint, mode}` | String | — | `platform/tauri/codev-autonomy.ts` | R |
| `codev_autonomy_grant` | `root: String`, `grant: Grant {scope: issue ou sprint, target, actions: review/integrate/pr, hours (1–168), provider?, model?, language?, note}`, `project: Option<String>` | `Delegation` | String (papel — `.dxtutor/team.json` —, acções inválidas, integrate e pr juntos, mais de 7 dias, issue/sprint desconhecida, auditoria falhou) | — | `platform/tauri/codev-autonomy.ts` | W · auditado (na mesma transacção) |
| `codev_autonomy_revoke` | `root: String`, `id: i64`, `reason: Option<String>`, `project: Option<String>` | `Delegation` | String (desconhecida, já inactiva) | — | `platform/tauri/codev-autonomy.ts` | W · auditado |
| `codev_autonomy_pause` | `root: String`, `paused: bool`, `reason: Option<String>` | `Switch` | String | — | `platform/tauri/codev-autonomy.ts` | W (toda a app; pausar pára as revisões autónomas a correr) · auditado |
| `codev_pr_state` | `root: String`, `key: String`, `project: Option<String>` | `PrState {key, gh?, plan, blocked, push, record, live, liveError}` | String | — | `platform/tauri/codev-autonomy.ts` | R (`git ls-remote`, `gh --version`/`auth status`/`pr view`) |
| `codev_pr_open` | `root: String`, `key: String`, `command: String` (o aprovado), `decided_at: Option<i64>`, `project: Option<String>` | `Opened {key, number, url, remote, branch, head, createdBranch}` | String (a porta não vale, o texto mudou, `gh` em falta ou sem sessão, `SECRET_SCAN_BLOCKED:{…}`, ramo remoto alheio, não seria fast-forward, auditoria falhou) | — | `platform/tauri/codev-autonomy.ts` | **G** (`git push` do commit revisto para o ramo da issue) · **N** (`gh pr create`) · auditado |

Evento do backend: `codev-autonomy://event` `{root, project, event {id, key, delegation, action, trigger, outcome, code, detail, review, audit, at}, integrated?, pr?}` — cada passo da autonomia, feito ou recusado.

## 10c. Ditado local (whisper.cpp) — `commands/dictation.rs` (4)

> Microfone do compositor do Co-Dev no desktop (o WebKitGTK não tem reconhecimento de voz).
> Caso de uso `crate::dictation` (Tauri-free): um gravador do sistema (`pw-record`,
> `parecord`, `arecord` ou `ffmpeg`) grava WAV 16 kHz mono num temporário; ao parar, o
> `whisper-cli` transcreve-o com um modelo `ggml-*.bin` local (`scripts/setup-whisper.sh`
> instala ambos em `~/.local/share/dxtutor/whisper`). O áudio não sai da máquina e o WAV
> é apagado depois da transcrição. Os programas procuram-se no `PATH` da shell de login. Uma gravação de cada vez (estado global no caso de uso).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `dictation_status` | — | `dictation::Status` (`ready`, `binary`, `model`, `recorder`, `missing: [whisper\|model\|recorder]`, `recording`, `device`, `os`) | String | — | `platform/tauri/dictation.ts` | R · async |
| `dictation_start` | — | `()` | String (`DICTATION:<código>[:<detalhe>]`: `busy`, `setup`, `recorder`…; os textos são da UI) | — | `platform/tauri/dictation.ts` | **X** · async |
| `dictation_stop` | `lang: Option<String>` | `String` (texto) | String (`DICTATION:empty`, `silent`, `too-long`, `whisper`…) | — | `platform/tauri/dictation.ts` | **X** · async (whisper numa thread de bloqueio) |
| `dictation_cancel` | — | `()` | String | — | `platform/tauri/dictation.ts` | async |

## 10d. Plugins de curso — `commands/plugins.rs` (3)

> Adaptador fino sobre o crate `tutor-plugins` (manifesto `dxtutor-plugin.json`, validação,
> origem GitHub/zip/pasta, registo `installed.json`), partilhado com o CLI `dxt plugin`.
> Os plugins ficam em `$DXTUTOR_PLUGINS_DIR` ou na pasta de dados do utilizador
> (`~/.local/share/dxtutor/plugins`). Plugins são **dados**: a instalação não executa nada
> do plugin. Os cursos instalados entram em `list_courses`/`get_course`/`submit_step` via
> `study::all_courses` (cache invalidada pelo mtime do registo). Guia de autoria:
> `docs/plugins/README.md`.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `plugin_list` | — | `Vec<tutor_plugins::Installed>` (`entry`, `manifest`, `error`) | String | — | `platform/tauri/learn.ts` | R |
| `plugin_install` | `source: String` | `tutor_plugins::Outcome` (`entry`, `language`, `courseIds`, `replaced`, `warnings`) | String | — | `platform/tauri/learn.ts` | **N** (HTTPS GitHub/zip) · W (pasta de plugins) · async |
| `plugin_remove` | `id: String` | `String` (id removido) | String | — | `platform/tauri/learn.ts` | W (pasta de plugins) |

## 11. Debug (DAP) — `commands/debug_cmds.rs` (37)

> **Etapa 3:** extraídos de `lib.rs` para `commands/debug_cmds.rs` (adaptadores finos)
> sobre o caso de uso Tauri-free `debug` — grupo de **passagens** (o motor gdb/MI já era
> Tauri-free; a fatia ganhou a fachada `capabilities()`). Nomes/args/serde/mensagens
> preservados; A1 mantém-se em 133.

Motor de depuração; os que precisam de sessão usam `State<DebugSessions>`. Consumidos pela
`ui-app` desde a R4 do ADR-0006 (`features/debug/infrastructure/tauri.ts`): o pane Run and
Debug corre sessões reais pelo gdb. `debug_launch`/`debug_run`/`debug_continue`/`debug_step`
são `async` (esperam pelo gdb; síncronos congelavam a thread principal).

**A7 (docs/v2/UI-AUDIT.md item 4):** com um adaptador DAP no PATH (lldb-dap), `debug_launch` abre uma
sessão DAP (`tutor_eval::dapc`, registo `State<DapSessions>`) e os mesmos comandos seguem por ela; sem
adaptador, o gdb/MI. Os nove novos (breakpoints com condição/contagem/logpoint, parar em panic, threads,
variáveis com diff, watch, pause, breakpoints guardados, snapshot) — a saída do programa chega pelo evento
`debug://output` `{id, category, text}`.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `debug_capabilities` | — | `dap::DebugCapability` (+ `timeTravel {available, reason, perfEventParanoid, error}`, r23 F2; F2b: uma gravação de teste do rr decide o `rr-cannot-record`) | — | — | `features/debug` (r23 F2: uma vez por sessão, esconde o que não há) | R |
| `debug_available` | — | `bool` | — | `features/debug` | — | R |
| `debug_targets` | `root: String` | `Vec<dbgtargets::Target {id, kind, label, program, cwd, build}>` (binários e exemplos Cargo pelo `cargo metadata`, pacotes `main` do Go, ou os executáveis da pasta) | String | — | `features/debug` (o F5, D1) | R |
| `debug_build` | `root: String, id: String` | `dbgtargets::Built {ok, out}` (o comando do alvo, do backend, no ambiente da shell de login) | String | — | `features/debug` (o F5, D1) | X |
| `debug_launch` | `id: String`, `program: String`, `cwd: Option<String>`, `engine: Option<String>` (`"gdb"` força o gdb), `args: Option<Vec<String>>` (r23 F2: `--exact <teste> --nocapture`) | `LaunchInfo {engine, adapter, caps}` (`caps`: `dapc::SessionCaps` do `initialize`, r23 F2) | String | — | `features/debug` | **X** · S |
| `debug_break` | `id: String`, `file: String`, `line: u32` | `u32` | String | — | `features/debug` | S |
| `debug_run` | `id: String` | `debug::Stop` | String | — | `features/debug` | X · S |
| `debug_continue` | `id: String` | `debug::Stop` | String | — | `features/debug` | X · S |
| `debug_step` | `id: String`, `into: bool`, `kind: Option<String>` (`"out"`, DAP) | `debug::Stop` | String | — | `features/debug` | X · S |
| `debug_locals` | `id: String` | `Vec<debug::Var>` | String | — | `features/debug` | R · S |
| `debug_stack` | `id: String`, `thread: Option<i64>` (DAP) | `Vec<debug::Frame>` | String | — | `features/debug` | R · S |
| `debug_stop` | `id: String` | `()` | String | — | `features/debug` | S |
| `debug_set_breakpoints` | `id: String`, `file: String`, `breakpoints: Vec<BreakpointSpec {line, condition?, hitCondition?, logMessage?}>` | `Vec<dapc::BreakpointState>` | String | — | `features/debug` (A7) | S |
| `debug_stop_on_panic` | `id: String`, `on: bool` | `bool` (o adaptador encontrou `rust_panic`) | String | — | `features/debug` (A7) | S |
| `debug_threads` | `id: String` | `Vec<dapc::DapThread>` | String | — | `features/debug` (A7) | R · S |
| `debug_variables` | `id: String`, `frame: u32`, `reference: Option<i64>` | `Vec<dapc::VarNode>` (com `changed` desde a paragem anterior) | String | — | `features/debug` (A7) | R · S |
| `debug_evaluate` | `id: String`, `expression: String`, `frame: u32`, `context: Option<String>` (`watch`\|`repl`\|`hover`, r23 F2) | `dapc::VarNode` | String | — | `features/debug` (A7) | R · S |
| `debug_set_variable` | `id: String`, `reference: i64`, `name: String`, `value: String` (uma linha) | `String` (o valor depois; nunca numa gravação) | String | — | `features/debug` (ADR-0020 L4) | X · S |
| `debug_pause` | `id: String` | `()` | String | — | `features/debug` (A7) | S |
| `debug_run_to` | `id`, `file`, `line: u32` | `debug::Stop` (breakpoint temporário + continue; sai onde quer que pare) | String | — | `features/debug` (r23 F2) | X · S |
| `debug_restart_frame` | `id`, `frame: u32` | `debug::Stop` (só com `supportsRestartFrame`; o lldb-dap não o tem) | String | — | `features/debug` (r23 F2) | X · S |
| `debug_data_breakpoints` | `id`, `add: Option<DataTarget {frame, reference?, name, accessType?}>`, `remove: Option<String>` (dataId) | `Vec<dapc::DataBreakpoint>` (`dataBreakpointInfo` + `setDataBreakpoints`) | String | — | `features/debug` (r23 F2) | S |
| `debug_read_memory` | `id`, `memoryReference`, `offset: i64`, `count: u32` (≤ 4096) | `dapc::MemoryBlock {address, bytes, unreadable}` | String | — | `features/debug` (r23 F2) | R · S |
| `debug_exception_filters` | `id`, `filters: Vec<String>` | `Vec<String>` (os filtros postos: só os que o adaptador oferece) | String | — | `features/debug` (r23 F2) | S |
| `debug_test_targets` | `root: String` | `Vec<testbins::TestBinary {target, kind, executable, cwd, tests}>` (`cargo test --no-run --message-format=json` + `--list`) | String | — | `features/debug` (r23 F2: «Debug Test…») | X |
| `debug_record` | `id`, `program`, `args: Option<Vec<String>>`, `cwd` | `rr::Recording {trace, program, exitCode, output}` (`rr record --bind-to-cpu=<núcleo P>`; guarda as 5 últimas) | String | — | `features/debug` (r23 F2b) | X |
| `debug_replay` | `id`, `trace`, `program`, `cwd` | `LaunchInfo` (`rr replay -s 0` + `gdb -i dap -x <rr gdbinit>`; `caps.stepBack`) | String | `debug://output` | `features/debug` (r23 F2b) | X · S |
| `debug_reverse` | `id`, `kind` (`next`\|`step`\|`out`\|`continue`) | `debug::Stop` (`reverse-*` do gdb) | String | — | `features/debug` (r23 F2b) | S |
| `debug_position` | `id` | `dapc::Position {event, ticks, startEvent, startTicks, endEvent, endTicks}` (`when`/`when-ticks` do rr) | String | — | `features/debug` (r23 F2b) | R · S |
| `debug_travel` | `id`, `event: u64`, `ticks: u64`, `file`, `line` (file vazio: início/fim), `watch: Option<String>` (uma escrita: viaja pelo watchpoint, que pára a meio da linha) | `debug::Stop` (breakpoint temporário, para trás ou para a frente até o momento (evento, ticks) bater: os ticks são por thread) | String | — | `features/debug` (r23 F2b) | S |
| `debug_last_write` | `id`, `frame: u32`, `expression` | `debug::Stop` (`watch -l` + `reverse-continue`; `description` = o valor) | String | — | `features/debug` (r23 F2b) | S |
| `debug_writes` | `id`, `frame: u32`, `expression`, `max: Option<usize>` | `Vec<dapc::WriteHit {event, ticks, location, func, file, line, values}>` (cada mudança enquanto a função corre) | String | — | `features/debug` (r23 F2b) | S |
| `debug_usage` | `id` | `Option<procusage::Usage {cpuMs, mem, memPeak, diskRead, diskWritten, gpuMs, npuMem, npuMs, energyMj}>` (`null`: contentor, pod ou gravação; um campo `null`: o sistema não o conta por processo) | String | — | `features/debug` (a correr de 400 em 400 ms e em cada paragem) | R · S |
| `debug_snapshot` | `root`, `id`, `issue: Option<String>`, `title`, `markdown` | `()` (artefacto na base do projecto, ligado à issue) | String | — | `features/debug` (A7) | W |
| `breakpoints_load` | `root: String` | `Vec<project::breakpoints::Breakpoint>` | String | — | `features/debug` (A7) | R |
| `breakpoints_save` | `root`, `file`, `breakpoints: Vec<Breakpoint>` | `()` | String | — | `features/debug` (A7) | W |
| `debug_attach_targets` | `target: attach::Target {kind: local\|docker\|podman\|kubectl, name, context, namespace, kubeconfig}` | `attach::Targets` (contentores/pods, ou processos e o adaptador que lá existe) | String | — | `features/debug` (A10) | **X** · R |
| `debug_attach` | `id`, `target`, `pid: u32`, `adapter: Option<String>`, `root`, `remote_root` (sourceMap) | `LaunchInfo` (o adaptador corre onde o processo corre: `docker exec -i … lldb-dap`) | String | `debug://output` | `features/debug` (A10) | **X** · S |

## 16c. Protecção de dados — `commands/protect.rs` (5)

r23 F4a (docs/v2/AUDIT-r23.md §4.4, X02/X03): adaptadores finos sobre `tutor_protect` (crate sem Tauri). Todo o
pedido a um modelo sai filtrado (`tutor_protect::redact::guard_*`, no `tutor-llm`, no `tutor-agent` e no `llm.rs`); a
contagem chega pelo evento `protect://redacted` `{origin, count, total}`. O secret scan corre antes de CADA commit
que a app faz (o `exec` de um `git commit`, o merge/Composer/lanes do `gitwork`, `git::commit`, as regras de
arquitectura e o bash do agente): bloqueado, devolve `SECRET_SCAN_BLOCKED:{relatório}` (pré-visualizações mascaradas).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `protect_learn` | `root: String` | `usize` (total já redigido) — os valores secretos dos `.env` da pasta passam a ser filtrados | String | — | `features/protect` (r23 F4a) | R |
| `secret_scan` | `root`, `scope: Option<String>` (`staged`\|`tracked`\|`working`\|`paths`), `paths: Option<Vec<String>>` | `scan::ScanReport {tool, files, findings[{file, line, rule, preview}]}` (gitleaks se instalado, senão as regras próprias) | String | — | `features/protect` (r23 F4a) | R |
| `secret_scan_allow` | `root`, `reason: String` (obrigatório) | `()` — o próximo commit nessa pasta passa (um, 2 min); a UI audita antes | String | — | `features/protect` (r23 F4a) | W |
| `protect_hook_plan` | `root: String` | `hook::HookPlan {path, state (`missing`\|`installed`\|`foreign`), content}` — onde o git procura o `pre-commit` (`rev-parse --git-path hooks`) e o texto que se escreveria | String (não é um repositório git) | — | `features/protect` (endurecimento r23) | R |
| `protect_hook_install` | `root: String` | `HookPlan` (`state: installed`) — escreve o hook (0755) que corre `dxt secret-scan --staged`; vai primeiro para o registo de auditoria (sem auditoria não instala); um hook que não é do dxtutor nunca é substituído | String | — | `features/protect` (endurecimento r23; a UI aprova antes) | W |

## 16d. Pipeline de IaC — `commands/iac.rs` (3)

r23 F4b (docs/v2/AUDIT-r23.md §4.4, P01/P02/P05): adaptadores finos sobre `tutor_eval::iac`, com as ferramentas
resolvidas no ambiente da shell de login. As regras vivem no módulo: uma etapa falhada bloqueia o apply, o apply
aplica o FICHEIRO do plano revisto (guardado em `app_local_data_dir/iac-plans/<sha256>.bin`, 0600, apagado ao fim de
um dia), e o estado sai só com endereços e ids. Os riscos aceites vêm da base do Project (§17, `iac_risk_*`).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `iac_pipeline_run` | `root`, `dir` (relativo), `target: Option<String>` (um plano dirigido, para reverter um drift) | `PipelineRun {id (sha256 do plano), tool, dir, target, stages[{id, status (ok\|failed\|not_installed\|not_connected\|skipped), summary, detail, hint, command, findings[{source, rule, file, line, severity, message, resource, key, accepted}], ms}], plan: IacPlan (módulos, motivo do replace, raio de impacto, write-only, custo), blocked, blockers, notes}` — init, fmt, validate, regras internas, tflint, checkov, trivy, segredos no estado, plan, drift, conftest, infracost | String | `iac://stage` `{root, dir, stage}` (ao começar e ao acabar cada etapa) | `features/ops` (r23 F4b) | X (`tofu`/`terraform`, os scanners) · **W** (o ficheiro do plano nos dados da app) |
| `iac_apply_command` | `root`, `dir`, `planId` | `ApplyInfo {command, planFile, tool, dir, destroy}` — o comando exacto `… apply -input=false <plano>`; recusado (Err) se a corrida bloqueou, se o ficheiro não é o revisto, se a configuração mudou depois ou se tem mais de um dia | String | — | `features/ops` (aprovação → terminal → auditoria com o resultado) | R |
| `iac_state` | `root`, `dir` | `IacState {ok, tool, dir, backend, serial, lineage, resources[{address, kind, mode, module, id, sensitive (nomes, nunca valores)}], lock {id, who, operation, created}, lockReadable, backupSerial, notes}` (`state pull`; o lock e a cópia só no backend local) | String | — | `features/ops` (separador Estado) | X (`state pull`, `init` se o pedir) |

## 23. Under the hood real — `commands/hood.rs` (5)

A8 (docs/v2/UI-AUDIT.md item 7): passagens directas para `tutor_eval::hood`, num worker bloqueante. Com os
já existentes `compile_pipeline`, `run_measured` e `trace_execution` (secção dos missions), alimentam o
separador «Under the hood (real)» e o «Execution trace» (`features/hood`).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `hood_line_asm` | `code: String`, `release: bool` | `hood::LineAsm` (por linha do `main.rs`: funções e instruções; `rustc -C debuginfo=2` + `objdump -d -l`) | String | — | `features/hood` (A8) | **X** |
| `hood_python_bytecode` | `code: String` | `hood::Bytecode` (por linha e por função: as operações do `dis`) | String | — | `features/hood` (A8) | **X** |
| `hood_java_bytecode` | `name: String` (o nome do ficheiro), `code: String` | `hood::Bytecode` (por linha e por método: `javac -g:lines -proc:none` + `javap -c -l`; não corre o programa) | String | — | `features/hood` (ADR-0018 G9b) | **X** |
| `hood_syntax` | `language: String` (`rust`/`python`), `code: String` | `syntax::Syntax {ok, tokens[{line, kind, text}], nodes[{line, endLine, depth, kind, name}], notes}` — o que o compilador lê: `proc_macro2`+`syn` ou o `tokenize`+`ast` do `python3`; não corre o programa; até 60 000 de cada, e di-lo | String | — | `features/hood` (ADR-0018 G9a) | R |
| `measure_growth` | `code: String`, `sizes: Vec<u64>` | `hood::Growth` (tempo por N, linha de base descontada, classe de complexidade, R², confiança) | String | — | `features/hood` (A8) | **X** |

## 24. DevOps em só leitura — `commands/ops.rs` (6)

A9 (docs/v2/UI-AUDIT.md item 10): passagens directas para `tutor_eval::ops`, num worker bloqueante. Nada
muda infraestrutura: aplicar, fazer rollback, escalar ou apagar são comandos que o humano aprova e corre
num terminal (`features/ops` mostra-os por extenso).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `ops_iac_dirs` | `root: String` | `Vec<String>` (pastas com `.tf`) | String | — | `features/ops` (A9) | R |
| `ops_iac_plan` | `root`, `dir`, `refresh_only: bool` | `ops::IacPlan` (diff por recurso/atributo, drift, o comando de apply) | String | — | `features/ops` (A9) | **X** · R |
| `ops_kube_state` | `context`, `namespace`, `kubeconfig: Option<String>` | `ops::KubeState` (pods, serviços, deployments, eventos) | String | — | `features/ops` (A9) | **X** · R |
| `ops_kube_history` | `context`, `namespace`, `deployment`, `kubeconfig: Option<String>` | `Vec<ops::Revision>` | String | — | `features/ops` (A9) | **X** · R |
| `ops_cloud_status` | — | `Vec<ops::CloudCli>` (aws/gcloud/az: instalado, versão, perfil local) | String | — | `features/ops` (A9) | **X** · R |
| `ops_cloud_inventory` | `provider: String` | `ops::CloudInventory` (recursos e os comandos só de leitura corridos) | String | — | `features/ops` (A9) | **X** · R |

## 25. Base de código — `commands/codebase.rs` (2)

A10 (docs/v2/UI-AUDIT.md §3): passagens directas, só leitura (`features/codebase`).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `deps_report` | `root: String`, `online: bool` | `deps::DepsReport` (por ecossistema: desactualizadas — compatível/última/salto/directa — e vulnerabilidades/avisos; os comandos corridos) | String | — | `features/codebase` (A10) | **X** · R |
| `onboard_map` | `root: String` | `onboard::OnboardMap` (linguagens, pontos de entrada com o comando para correr, docs, ficheiros mais mexidos, pessoas, módulos) | String | — | `features/codebase` (A10) | R |

## 12. Devcontainers — `commands/devcontainer.rs` (8)

Todos lançam processos de container (no motor do sandbox do backend: delonix/docker/podman). A sessão (`up`/`status`/`down`) é consumida pelo pane Infra no desktop (ADR-0006, R5b); os outros não são consumidos pela `ui-app`.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `devcontainer_info` | `root: String` | `DevcontainerInfo` | String | — | — | R |
| `devcontainer_up` | `root: String` | `DevcontainerUp` | String | — | — | **X** |
| `devcontainer_exec` | `root: String`, `cmd: String` | `DevcontainerUp` | String | — | — | **X** |
| `devcontainer_session_up` | `root: String` | `DevcontainerUp` | String | — | `platform/tauri/devcontainer.ts` (via `platform/desktop/infra.ts`) | **X** |
| `devcontainer_session_exec` | `root: String`, `cmd: String` | `DevcontainerUp` | String | — | — | **X** |
| `devcontainer_session_run` | `root: String`, `file: String` | `DevcontainerUp` | String | — | — | **X** |
| `devcontainer_session_status` | `root: String` | `SessionStatus` | String | — | `platform/tauri/devcontainer.ts` (via `platform/desktop/infra.ts`) | R |
| `devcontainer_session_down` | `root: String` | `()` | String | — | `platform/tauri/devcontainer.ts` (via `platform/desktop/infra.ts`) | **X** |

## 13. Projecto / sandbox / run — `commands/sandbox.rs` (3)

> Os três comandos de sandbox/run saíram na **Etapa 3** de `lib.rs` para
> `commands/sandbox.rs` (adaptadores finos) sobre o caso de uso Tauri-free
> `crate::sandbox` (shaping puro do `docker compose ps` + validação de motor com
> erro tipado `SandboxError`). Antes, `run_path` (correr um ficheiro do Explorer)
> saíra para `commands/tests.rs` (grupo testes/execução — ver §7) e os quatro
> comandos de pesquisa/projecto (`search_project`, `list_files`,
> `read_folder_sources`, `detect_projects`) para `commands/search.rs` (ver §18).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `compose_ps` | `root: String` | `Vec<ComposeService>` | String | — | — | **X** |
| `get_sandbox_engine` | — | `String` | — | — | `platform/tauri/devcontainer.ts` (via `platform/desktop/infra.ts`) | R |
| `set_sandbox_engine` | `engine: String` | `String` | String | — | — | W (config) |

## 14. Sistema de ficheiros — `fsops.rs` (3)

`pick_folder` está na secção 2 (registado no bloco bridge). O acesso a disco passa por
`write_file`/`load_workspace` do `bridge.rs`. Desde a S5 (segurança) os três só aceitam um
caminho dentro de uma pasta que a pessoa abriu (`grants::check`, antes de qualquer comando), e
saíram os seis sem consumidor que escreviam, criavam, mudavam o nome ou apagavam QUALQUER caminho
(`write_text_file`, `create_path`, `delete_path`, `rename_path`, `workspace_resolve`,
`workspace_action`).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `list_dir` | `path: String` | `Vec<EntryDto>` | String | — | `features/testing` (o Python do ambiente virtual da pasta) | R |
| `read_text_file` | `path: String` | `String` | String | — | `platform/tauri/arch.ts` (`features/arch`: abrir do projecto) | R |
| `workspace_tree` | `root: String`, `max_depth: u32`, `max_entries: u32` | `String` | String | — | — | R |

## 15. LSP — `lsp.rs` (29)

Todos usam `State<LspState>` + `AppHandle`. Na app desktop, a feature `features/lsp` liga o
editor: `lsp_start` (uma vez por pasta aberta, que também passa a ser a raiz de reserva de um
ficheiro sem marcador de projecto), `lsp_did_open`/`lsp_did_change` (ao abrir/editar),
`lsp_hover` (rato parado), `lsp_definition` (F12 / Ctrl+clique), `lsp_references` (Shift+F12) e
`lsp_prepare_rename` + `lsp_rename` (F2; a UI aplica a `WorkspaceEdit` aos ficheiros da pasta) e
`lsp_completion` (Ctrl+Espaço, depois de `.` ou ao escrever um nome), `lsp_signature_help` (depois de `(`/`,` ou Ctrl+Shift+Espaço: a assinatura com o
parâmetro activo), `lsp_server_status` (o aviso no editor quando o servidor da linguagem
não está instalado) e `lsp_code_action` + `lsp_execute_command` (Ctrl+.: correcções e
refactorings; as edições de um comando voltam do servidor por `workspace/applyEdit`, que o
backend emite como `lsp://apply-edit`) e `lsp_format` (Shift+Alt+F: o documento, ou só a selecção;
sem servidor, ou se ele não formatar, fica o «Format Document» do dxtutor) e `lsp_document_symbols`
(Ctrl+Shift+O / Go → Go to Symbol…, e o Outline das linguagens que o `file_outline` não cobre) e
`lsp_workspace_symbols` (Ctrl+T / «Go to Symbol in Workspace…»: pergunta a cada servidor já a
correr na pasta) e `lsp_prepare_type_hierarchy` + `lsp_type_hierarchy` (Shift+Alt+T / «Show Type
Hierarchy»: supertipos e subtipos; `supported: false` quando o servidor não a anuncia).
Os overrides do registo (LSP P2, `tutor_eval::lspconf`): `lsp_config` (o registo efectivo da pasta — embutido +
`lsp.json` do utilizador + `.dxtutor/lsp.json` — com o estado de cada ficheiro e as aprovações em falta),
`lsp_config_file` (o texto de um dos ficheiros, ou o modelo comentado), `lsp_user_config_save` (grava SÓ o
`lsp.json` do utilizador e aplica-o) e `lsp_approve_server` (a decisão do humano sobre um comando que o projecto
pede: confere o hash, audita primeiro, guarda em `lsp-trusted.json` e arranca o servidor dos ficheiros abertos).
Quando um ficheiro de overrides muda, o backend reinicia os servidores afectados e emite `lsp://config`;
`lsp_server_status` passou a trazer `approval` (o comando por aprovar).
Os recursos (LSP P6, `src-tauri/src/lsp/lifecycle.rs`): um servidor pára com `shutdown` + `exit` e é recolhido (morto
com o seu grupo de processos se não sair a tempo) — ao fechar/trocar de pasta (`lsp_folder_closed`), ao sair da app
(`RunEvent::Exit`), nos reinícios do P2 e com «Stop»/«Restart» (`lsp_server_stop`/`lsp_server_restart`); `lsp_did_close`
fecha um ficheiro no servidor; um servidor sem ficheiros abertos e sem uso durante `idleMinutes` pára sozinho e
correm no máximo `maxServers` (os `resources` do `lsp.json` do utilizador; 10 min e 6 por omissão). `lsp_servers`
lista os vivos (pid, raiz, ficheiros, tempo inactivo, memória do `/proc`) e `lsp_server_log` o registo de cada um
(stderr e `window/logMessage` mascarados, e os eventos do ciclo de vida), que também chega por `lsp://log`;
`lsp://servers` diz que a lista mudou e `lsp://limit` que o tecto não se cumpre (todos têm ficheiros abertos).
As linguagens dos VSIX instalados (LSP P4, `tutor_eval::langcontrib`): `lsp_contributions` recebe a lista inteira (ao
arrancar e depois de cada instalação ou desinstalação) e só muda o encaminhamento dos ficheiros que o registo não conhece:
o registo ganha sempre, e o servidor de uma linguagem só de um VSIX é o do registo que nomeia a extensão em
`vscodeExtensions` e a linguagem em `vscodeLanguages` (o gopls para `go.mod`/`go.sum`/`go.work`). Um VSIX nunca traz um
comando.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `lsp_start` | `root: String` | `()` | String | `lsp://status` | `features/lsp` | **X** · S |
| `lsp_did_open` | `path: String`, `text: String`, `language_id: String` | `()` | String | `lsp://diagnostics` | `features/lsp` | S |
| `lsp_did_change` | `path: String`, `text: String`, `version: i64` | `()` | String | `lsp://diagnostics` | `features/lsp` | S |
| `lsp_definition` | `path: String`, `line: u32`, `character: u32` | `Value` | String | — | `features/lsp` | R · S |
| `lsp_references` | `path: String`, `line: u32`, `character: u32` | `Value` | String | — | `features/lsp` | R · S |
| `lsp_hover` | `path: String`, `line: u32`, `character: u32` | `Value` | String | — | `features/lsp` | R · S |
| `lsp_completion` | `path: String`, `line: u32`, `character: u32`, `trigger_character: Option<String>` | `Value` (CompletionList \| CompletionItem[]) | String | — | `features/lsp` | R · S |
| `lsp_signature_help` | `path: String`, `line: u32`, `character: u32`, `trigger_character: Option<String>`, `is_retrigger: Option<bool>` | `Value` (SignatureHelp \| null) | String | — | `features/lsp` | R · S |
| `lsp_code_action` | `path: String`, `start_line: u32`, `start_character: u32`, `end_line: u32`, `end_character: u32` | `Value` ((Command \| CodeAction)[] \| null) | String | — | `features/lsp` | R · S |
| `lsp_execute_command` | `path: String`, `command: String`, `arguments: Option<Value>` | `Value` | String | `lsp://apply-edit` | `features/lsp` | W · S |
| `lsp_format` | `path: String`, `tab_size: u32`, `insert_spaces: bool`, `start_line`/`start_character`/`end_line`/`end_character: Option<u32>` | `Value` (TextEdit[] \| null) | String | — | `features/lsp` | R · S |
| `lsp_document_symbols` | `path: String` | `Value` (DocumentSymbol[] \| SymbolInformation[] \| null) | String | — | `features/lsp` | R · S |
| `lsp_workspace_symbols` | `root: String`, `query: String` | `Value` (`[{ language, result: SymbolInformation[] \| WorkspaceSymbol[] }]`) | String | — | `features/lsp` | R · S |
| `lsp_prepare_type_hierarchy` | `path: String`, `line: u32`, `character: u32` | `Value` (`{ supported, items: TypeHierarchyItem[] }` \| null) | String | — | `features/lsp` | R · S |
| `lsp_type_hierarchy` | `path: String`, `item: Value`, `direction: String` (`supertypes` \| `subtypes`) | `Value` (TypeHierarchyItem[] \| null) | String | — | `features/lsp` | R · S |
| `lsp_rename` | `path: String`, `line: u32`, `character: u32`, `new_name: String` | `Value` | String | — | `features/lsp` | R · S |
| `lsp_prepare_rename` | `path: String`, `line: u32`, `character: u32` | `Value` | String | — | `features/lsp` | R · S |
| `lsp_server_status` | `path: String` | `Option<lsp::ServerStatus>` (`{ language, server, installed, problem, foundAt, managed, approval: lspconf::Approval \| null }` — `foundAt`: o programa encontrado; `managed`: instalado pelo dxtutor em `<app_local_data_dir>/lsp-servers`, onde o `resolve_server` procura primeiro, LSP P3) | String | — | `features/lsp` (aviso no editor quando falta o servidor, ou quando o projecto pede um comando por aprovar) | R · async |
| `lsp_config` | `root: Option<String>` | `lsp::LspConfigView` (`{ root, userFile, projectFile: FileReport \| null, languages, servers: [entrada + sources, projectLaunch, approval] }`) | String | `lsp://config` (quando um ficheiro muda) | `features/lsp` (registo efectivo, aviso dos ficheiros ignorados, configuração efectiva) | R · async |
| `lsp_config_file` | `kind: String` (`user` \| `project`), `root: Option<String>` | `lsp::ConfigFile` (`{ path, exists, text }`; o modelo comentado se não existe) | String | — | `features/lsp` (paleta) | R · async |
| `lsp_user_config_save` | `text: String` | `lspconf::FileReport` | String | `lsp://config` | `features/lsp` (editor do `lsp.json`) | **W** (só `<app_config_dir>/lsp.json`) · async |
| `lsp_approve_server` | `root: String`, `server: String`, `hash: String`, `approved: bool`, `reason: Option<String>`, `decided_at: Option<i64>` | `()` | String (hash diferente, sem auditoria) | — | `features/lsp` (faixa «Review…») | **X** · **W** (auditoria + `lsp-trusted.json`) · async |
| `lsp_did_close` | `path: String` | `()` | String | — | `features/lsp` (separador fechado, ficheiro apagado/renomeado) | S · async |
| `lsp_folder_closed` | `root: String` | `()` | String | `lsp://log`, `lsp://servers` | `features/lsp` (outra pasta aberta) | **X** (pára processos) · async |
| `lsp_servers` | — | `lifecycle::ServersView` (`{ servers: [{ key, server, label, root, project, pid, state, documents, idleSecs, stopsInSecs, uptimeSecs, memoryKib }], idleMinutes, maxServers }`) | String | — | `features/lsp` (paleta «LSP: Show Running Language Servers») | R · async |
| `lsp_server_log` | `key: Option<String>` | `Vec<lifecycle::LogLine>` (`{ seq, at, key, server, root, kind: stderr\|log\|event, text, code, detail }`, mascarado) | String | `lsp://log` | `features/panel` (canal «Language servers» do Output) | R |
| `lsp_server_stop` | `key: String` | `()` | String (já não corre) | `lsp://log`, `lsp://servers` | `features/lsp` (lista de servidores) | **X** (pára o processo) · async |
| `lsp_server_restart` | `key: String` | `()` | String (não arrancou: não instalado ou à espera de aprovação) | `lsp://log`, `lsp://servers` | `features/lsp` (lista de servidores) | **X** · async |
| `lsp_contributions` | `languages: Vec<langcontrib::ContribLanguage>` (`[{ id, extensions, filenames, filenamePatterns, firstLine, from }]`, juntadas por id) | `()` | — | — | `features/lsp` (as linguagens dos VSIX instalados, LSP P4) | S (só o encaminhamento) · async |

## 15b. Instalar um servidor de linguagem — `commands/lsp_install.rs` (2)

LSP P3: as receitas do registo de linguagens (`servers[].recipes`, validadas por `tutor_eval::langreg::validate`) passam a
comandos EXACTOS em `tutor_eval::lspinstall`, como o `git_clone_plan`: a UI só os mostra no diálogo de aprovação, regista o
`audit_record` (acção `lsp.install`) antes de correr e com o resultado, e corre-os. Só as receitas do registo de confiança
(embutido + `lsp.json` do utilizador; nunca as de um `.dxtutor/lsp.json`). Os gestores procuram-se no PATH da shell de login
(`shellenv`). npm, pip (venv), pipx, go, cargo, dotnet e gem instalam em `<app_local_data_dir>/lsp-servers/<servidor>` e correm
num terminal de tarefa (`pty_spawn` com o `command`, o `cwd` e o `env` do plano); o rustup acrescenta um componente à toolchain;
brew e apt só se mostram (o apt pede sudo: o dxtutor nunca os corre); uma release do GitHub descarrega-a o backend.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `lsp_install_plan` | `path: String` | `Option<lspinstall::InstallPlan>` (`{ server, label, name, dir, platform, options: [{ id, manager, mode: terminal\|download\|manual, available, missing, command, steps, cwd, env, target, packages, url, sha256 }], recommended, manual, withheld: project\|command\|null }`) | String | — | `features/lsp` (faixa de servidor em falta) | R · async |
| `lsp_install_download` | `path: String`, `option: String` (o id da maneira, nunca um URL) | `Option<lsp::ServerStatus>` (o estado depois de instalar) | String (checksum diferente — nada instalado —, sem versão para a plataforma, download falhado) | — | `features/lsp` («Install» de uma release, depois da aprovação e da auditoria) | **W** (só `<app_local_data_dir>/lsp-servers/<servidor>`; SHA-256 conferido antes de desempacotar) · async |

## 16. PTY — `pty.rs` (8) e `system_terminal.rs` (1)

Terminais reais (várias instâncias por `id`); `State<PtyState>` (mapa id → sessão) +
`AppHandle`. Consumidos pelo painel inferior (`features/panel/infrastructure/tauri.ts`,
xterm.js). A saída de cada terminal vai pelo `Channel` dele (`on_data`), em lotes de 5 ms e só com caracteres UTF-8
completos; a última mensagem é `{ exit: code }` (o código de saída real), que sai também no evento `pty://exit` =
`{ id, code }`. A página diz o que já desenhou (`pty_ack`): com mais de 384 Ki por desenhar o backend pára de ler o
programa até ela descer dos 96 Ki. Shells bash/zsh arrancam com integração de shell (`shell_integration.rs`: OSC 7 cwd +
OSC 633 comando/código) e, no macOS, como shells de login.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `pty_spawn` | `id: String`, `rows: u16`, `cols: u16`, `cwd: Option<String>`, `shell: Option<String>`, `command: Option<String>`, `env: Option<HashMap<String,String>>`, `vault: Option<PtyVault {addr, namespace?, lease?}>` (r23 F4c: o backend põe o token e as credenciais do lease no ambiente; revoga o lease no fim), `on_data: Channel` | `()` | String | `pty://exit`, `vault://lease-revoked` | `features/panel` | **X** · S · E |
| `pty_spawn_in_session` | `id: String`, `rows: u16`, `cols: u16`, `root: String`, `on_data: Channel` | `()` | String | `pty://exit` | — | **X** · S · E |
| `pty_write` | `id: String`, `data: String` | `()` | String | — | `features/panel` | X · S |
| `pty_ack` | `id: String`, `units: usize` (unidades UTF-16 já desenhadas) | `()` | String | — | `features/panel` | S · async |
| `pty_resize` | `id: String`, `rows: u16`, `cols: u16` | `()` | String | — | `features/panel` | S |
| `pty_kill` | `id: String` | `bool` | — | `pty://exit` | `features/panel` | X · S |
| `pty_shells` | — | `Vec<ShellProfile>` | — | — | `features/panel` | R |
| `pty_info` | `id: String` | `PtyInfo` (shell, processo em 1.º plano, cwd) | String | — | `features/panel` | R · S · async (`tutor_eval::procinfo`, sem processos) |
| `open_system_terminal` | `root: String` (a pasta aberta), `dir: String` (essa ou uma dentro dela) | `String` (o que abriu) | String (`FOLDER_NOT_OPENED`, nenhum terminal) | — | `features/panel` | **X** · async (programa de uma lista fixa; a pasta é um argumento, sem shell) |

## 16a. Agentes externos — `commands/agents.rs` (21)

As CLIs de agentes de outros (Claude Code, Codex CLI, Gemini CLI, Aider, OpenCode — o `CATALOG` de
`src-tauri/src/agents.rs`) correm num terminal do dxtutor e, se a pessoa quiser, numa worktree só delas
(`app_local_data_dir/agent-worktrees/<repo>/<agente>-<n>`, ramo NOVO `agent/<agente>-<n>`). A UI nomeia o agente
pelo id; o programa vem do PATH da shell de login. O agente corre FORA da política, da sandbox e da redacção do
dxtutor: a aprovação di-lo e cada arranque vai ao `audit_record`.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `agents_detect` | — | `Vec<AgentCli {id, label, program, found, install}>` | String | — | `features/agents` | R · async |
| `agents_spawn` | `id: String`, `rows: u16`, `cols: u16`, `agent: String` (id do catálogo), `cwd: String`, `login: Option<String>` (ADR-0010 A1: a linha de entrada APROVADA — o Rust recompõe-a do catálogo, `agents::login_command`, e recusa se não for a mesma; corre o programa do fabricante para a pessoa entrar na conta dela), `on_data: Channel` (a saída em lotes de 5 ms e, no fim, `{exit}`) | `String` (o programa encontrado) | String (agente desconhecido, não instalado, sem entrada no catálogo, linha diferente da aprovada, pasta inválida) | `pty://exit` (a saída vai só pelo canal) | `features/agents` | **X** · async (depois da aprovação e da auditoria) |
| `agents_worktree_plan` | `root: String`, `agent: String`, `from: Option<String>` (ramo, tag ou commit onde começa o ramo novo; omisso = o HEAD) | `WorktreePlan` (nome e ramo novos, comandos exactos com o setup da pessoa) | String | — | `features/agents` | R · async |
| `agents_worktree_create` | `root: String`, `key: String`, `command: String` (o aprovado), `from: Option<String>` (o mesmo do plano) | `WorktreeInfo` | String (o repositório mudou desde a aprovação, ramo noutra worktree) | `worktree://progress` (`owner: "agent"`, fase 5b) | `features/agents` | **G** · async |
| `worktree_setup_get` | `root: String` | `SetupState {repo, top, setup: {link, copy}, steps, skipped}` — o que cada worktree nova do repositório recebe da árvore principal (a configuração da PESSOA, `app_config_dir/worktree-setup.json`, por repositório) e o que receberia agora | String (não é um repositório) | — | `features/worktrees` | R · async |
| `worktree_setup_save` | `root: String`, `link: Vec<String>`, `copy: Vec<String>` | `SetupState` — grava o setup do repositório (caminhos relativos ao topo, sem `..` nem `.git`; no máximo 32 por lista; validado no Rust); só escreve o ficheiro da pessoa | String (os problemas, um por linha) | — | `features/worktrees` | async |
| `agents_worktrees` | `root: String` | `Vec<WorktreeInfo>` (só as de agentes) | String | — | `features/agents` | R · async |
| `agents_worktree_remove` | `root: String`, `key: String`, `command: Option<String>` (sem ele, só o plano) | `Removal {command, removed, dirty}` (nunca forçado; o ramo fica) | String | — | `features/agents` | **G** · async |
| `agents_acp_start` | `root: String` (a pasta aberta), `agent: String` (id do catálogo), `command: String` (a linha aprovada), `issue`, `worktree`, `project`, `resume: Option<String>` (A7: o `id` de `agents_acp_sessions`), `tools: Option<Vec<String>>` (A9: `architecture`, `backlog`, `debug`, `pricing`) | `Started {run, agent, label, command, root, agentInfo, optionsRefused, images, history}` | String (sem ponto de entrada ACP, não instalado, o comando mudou desde a aprovação, o agente não respondeu ao `initialize`) | `acp://event` | `features/agents` | **X** · async (W4: depois da aprovação e da auditoria) |
| `agents_acp_sessions` | `root: String` | `Vec<{id, label, agent, session, root, title, messages, created, updated}>` (as desta pasta, a mais recente primeiro; `<config>/acp-sessions.json`, 0600) | String (o ficheiro não se lê) | — | `features/codev` (`infrastructure/acp-gateway.ts`) | R · async (ADR-0010 A7) |
| `agents_acp_prompt` | `run: String`, `text: String`, `images: Option<Vec<{name, data}>>`, `checks: Option<{tests, lint, mode}>` (A7: a verificação final), `planning: Option<bool>` (modo plano: só passam comandos que lêem) | `String` (o `stopReason`) | String (o agente saiu, com o fim do stderr) | `acp://event` (`update`, `hunk`, `permission`, `engine`) | `features/agents` | **X** · async |
| `agents_acp_options` | `run: String`, `options: Map<String, String>` (`{}`: só pergunta) | `Offer {options: [{id, name, category, current, values}], commands: [{name, description, hint?}], refused: [{option, why}]}` (nenhum pedido ao modelo; o modo nunca se oferece) | String (a corrida acabou) | `acp://event` (`offer`) | `features/codev` (`infrastructure/acp-gateway.ts`) | async (ADR-0010 C4) |
| `agents_acp_cancel` | `run: String` | `()` | String | — | `features/agents` | async |
| `agents_acp_review` | `run: String`, `call: String`, `decisions: Vec<HunkVerdict {hunk, accept, reason?}>` | `()` (só os blocos aceites vão ao disco) | String (bloco desconhecido, nada à espera) | `acp://event` (`hunk_applied`/`hunk_rejected`) | `features/codev` (a revisão de hunks) | **W** · async |
| `agents_acp_permission` | `run: String`, `request: String`, `option: Option<String>` (omisso = recusado) | `()` | String | — | `features/agents` | async |
| `agents_acp_stop` | `run: String` | `()` (o processo sai; o que esperava é recusado) | String | — | `features/agents` | async |
| `agents_install` | `id: String`, `rows: u16`, `cols: u16`, `agent: String` (id do catálogo), `part: String` (`cli`/`acp`), `command: String` (a linha APROVADA: recusada se não for a do catálogo), `on_data: Channel` | `()` (o comando do fabricante num PTY, na pasta pessoal) | String (parte desconhecida, o comando mudou, falta o npm/curl/brew) | `pty://exit` | `features/agents` | **X** · async (ADR-0010 C1: depois da aprovação e da auditoria) |
| `agents_check` | `agent: String` | `Check {agent, version, signedIn}` (só o código de saída do comando do fabricante) | String | — | `features/agents` | **X** · async |
| `agents_acp_test` | `agent: String`, `command: String` (a linha à vista) | `Tested {agent, name, version, signedIn, opened, message, methods, options}` (nenhum pedido ao modelo) | String (o comando mudou, não respondeu em 60 s) | — | `features/agents` | **X** · async (auditado pela UI) |
| `agents_options_save` | `agent: String`, `options: Map<String, String>` | `()` (`<config>/acp-agents.json`, 0600) | String | — | `features/agents` | **W** · async |
| `agents_own_save` | `label: String`, `program: String`, `args: Vec<String>`, `command: Option<String>` (a linha APROVADA; omissa = só o plano) | `OwnPlan {id, command, saved}` (`<config>/acp-agents.json`, 0600) | String (o programa não existe, um argumento com espaços ou com ar de chave, o comando mudou, o nome já existe) | — | `features/agents` | **W** · async (ADR-0010 C3: depois da aprovação e da auditoria; não corre nada) |
| `agents_own_remove` | `agent: String` (`own-…`) | `()` | String (não é um agente da pessoa) | — | `features/agents` | **W** · async (ADR-0010 C3; auditado pela UI) |
| `agents_acp_turn_diff` | `run: String` | `Option<TurnDiff {checkpoint, tree, files: [{path, status, added, removed}], more}>` (o que o turno que acabou de responder mudou, dado uma vez; `null`: nada, ou sem git) | String (o git falhou) | — | `features/codev` (`platform/tauri/codev-agent.ts`) | R · async (ADR-0010 A2e) |
| `agents_acp_turn_file` | `run: String`, `checkpoint: u32`, `tree: String`, `path: String` | `FileDiff {patch, before, after, binary, truncated}` | String (não é a árvore de um turno, o caminho sai da pasta) | — | `features/codev` (`platform/tauri/codev-agent.ts`) | R · async (ADR-0010 A2e) |

## 16b. Painel inferior — `commands/panel.rs` (2)

Adaptadores finos sobre `problems.rs` (checkers do projecto com saída estruturada, no
ambiente da shell de login resolvido por `shellenv.rs`) e `ports.rs` (portas TCP em escuta).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `problems_scan` | `root: String` | `problems::ScanResult` | String | `problems://check` | `features/panel` | **X** · R |
| `ports_list` | `root: Option<String>` | `Vec<ports::PortInfo>` | String | — | `features/panel` | R |

## 16e. Vault — `commands/vault.rs` (10)

r23 F4c (docs/v2/AUDIT-r23.md §4.4, K01–K05): adaptadores finos sobre `tutor_platform::vault` (crate sem Tauri),
com o token no keychain do sistema (`tutor_platform::keychain`, crate `keyring`: Secret Service no Linux). **Nenhum
comando devolve o token.** Um caminho KV diz o ambiente por um segmento (`…/local/…`, `…/staging/…`,
`…/production/…`); os valores de staging/produção nunca saem do Vault (recusado no Rust). O `pty_spawn` ganhou
`vault: {addr, namespace?, lease?}`: o backend põe `VAULT_ADDR`/`VAULT_NAMESPACE`/`VAULT_TOKEN` (e, com o lease,
`VAULT_DYN_*`) no ambiente do terminal e revoga o lease quando ele acaba (evento `vault://lease-revoked`).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `vault_status` | `addr`, `namespace?` | `Status {addr, namespace, reachable, initialized, sealed, version, signedIn, displayName, policies, ttl, renewable, notes, cli, keychain, keychainNote}` (`sys/health` + `auth/token/lookup-self` com o token do keychain) | String | — | `features/vault` | R |
| `vault_login_token` | `addr`, `namespace?`, `token` | `Status` — o token colado é verificado no Vault e vai para o keychain; nunca volta | String | — | `features/vault` | **W** (keychain) |
| `vault_login_oidc` | `addr`, `namespace?`, `mount?` (`oidc`), `role` | `Status` — `auth_url` → o browser abre (no Rust) → volta a `127.0.0.1:8250/oidc/callback` → `callback` → token no keychain (espera até 3 min) | String | — | `features/vault` | **W** (keychain) · X (browser) |
| `vault_renew` | `addr`, `namespace?` | `Status` (`renew-self`) | String | — | `features/vault` | **W** |
| `vault_revoke` | `addr`, `namespace?` | `Status` — `revoke-self` e o token sai do keychain (mesmo sem Vault) | String | — | `features/vault` | **W** |
| `vault_kv_meta` | `addr`, `namespace?`, `mount`, `path` | `KvMeta {mount, path, env, exists, currentVersion, versions[], created, updated, customMetadata, keys (só local), children}` — nunca valores | String | — | `features/vault` | R |
| `vault_reveal_local` | `root`, `addr`, `namespace?`, `mount`, `path`, `key`, `reason?` | `Reveal {id, path, key, ttlMs: 20000}` — só `local` (recusado no Rust), auditado ANTES (`vault` · `reveal-local`); o valor entra na redacção | String | — | `features/vault` | R · **W** (auditoria) |
| `vault_reveal_read` | `id` | `String` (o valor, durante 20 s; depois Err) | String | — | `features/vault` | R |
| `vault_dynamic` | `root`, `addr`, `namespace?`, `mount`, `role`, `reason?` | `Lease {leaseId, ttl, renewable, fields, env}` (`<mount>/creds/<role>`) — os valores ficam no backend até um terminal os levar; auditado antes | String | — | `features/vault` | **W** · S |
| `vault_lease_revoke` | `root`, `addr`, `namespace?`, `lease` | `()` (`sys/leases/revoke`, auditado) | String | — | `features/vault` | **W** |

## 16f. Deploy guiado e o canary — `commands/deploy.rs` (8)

r23 F4c2 (docs/v2/AUDIT-r23.md §4.4, D01–D04): adaptadores finos sobre `tutor_platform::deploy`. A regra vive lá: uma
verificação falhada bloqueia sempre; em produção, «not installed»/«not connected» também, salvo excepção com motivo;
o rollout verifica outra vez (excepções, HEAD, manifestos, idade ≤ 30 min). Os `Secret` dos manifestos NÃO são
aplicados (o cluster lê-os do Vault pelo Vault Secrets Operator). O segundo aprovador da produção é um PR fundido com
o commit, aprovado por outra pessoa (`gh`). Configuração opcional em `.dxtutor/deploy.json` (manifestos, pasta de IaC e
caminho do Vault por ambiente, política do cosign, janelas de mudança).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `deploy_plan` | `root`, `target: TargetArg {env (staging\|production), context, namespace, kubeconfig?, stagingContext?, stagingNamespace?, vaultAddr?, vaultNamespace?, kvMount?}` | `DeployPlan {id, env, context, namespace, version, subject, issue, identity {git, cluster, vault}, manifests, deployments, images, secretsFromVault, gates[{id, status (ok\|failed\|not_installed\|not_connected\|skipped), summary, detail, hint}], strategy, blockers, waivable, commands, approver}` — verificações: version, sbom (syft), signature (cosign), vulns (trivy/grype), secrets (nomes no namespace + metadados no Vault), secret-check («not available»), drift (IaC), admission (`apply --dry-run=server`), slo, window, migrations, staging e approver (produção) | String | — | `features/deploy` | X (`git`, `kubectl` só leitura, `gh`, scanners) |
| `deploy_rollout` | `root`, `planId`, `confirm?` (produção: `production`), `reason?` (produção: obrigatório), `waivers: [{gate, reason}]` | `DeployRecord` — auditado ANTES (`deploy` · `rollout`), o namespace, `kubectl apply -f -` sem os Secrets, a anotação da versão, `rollout status`; o registo na base do Project e a auditoria do resultado | String | `deploy://output` `{planId, line}` | `features/deploy` (aprovação partilhada) | **W** (cluster) · S |
| `deploy_secret_check` | `root`, `planId`, `reason?` (produção: obrigatório) | `DeployPlan` com a resposta na verificação `secret-check` e os bloqueios relidos — auditado ANTES (`deploy` · `secret-check`) e com o resultado (`-ok`/`-failed`/`-not-run`); `kubectl create` de um Job temporário (imagem fixada por digest, só os Secrets que os manifestos referem), a resposta lida e o Job apagado; nunca um valor | String | `deploy://output` `{planId, line}` | `features/deploy` (aprovação partilhada) | **W** (cluster) · S |
| `deploy_canary_plan` | `planId`, `share` (10\|25\|50), `period` (`15m`) | `CanaryPlan {planId, env, context, namespace, version, askedShare, analysisPeriod, workloads[{deployment, canary, stableReplicas, canaryReplicas, share, service, doc}], refusals[{deployment, code (no-stable\|no-service\|share-too-big\|other-namespace\|name-taken\|bad-manifest), why}], notCanaried, commands, blocked?}` — o canary é POR RÉPLICAS (o único corte do Kubernetes simples): um Deployment `<nome>-dxt-canary` com os mesmos rótulos de pod, atrás do Service que já serve o workload; o estável não é tocado. Só mostra: um plano bloqueado também se vê | String | — | `features/deploy` | X (`kubectl` só leitura) |
| `deploy_canary_start` | `root`, `planId`, `share`, `period`, `reason?`, `waivers: [{gate, reason}]` | `CanaryPlan` — a porta do deploy, com as excepções dadas; auditado ANTES (`deploy` · `canary-start`), `kubectl apply -f -` só do canary e `rollout status` dele; auditoria do resultado. Sem confirmação escrita: o estável fica como está | String | `deploy://output` `{planId, line}` | `features/deploy` (aprovação partilhada) | **W** (cluster) · S |
| `deploy_canary_status` | `root`, `target: TargetArg`, `version`, `period`, `deployments: [String]` | `Analysis {env, namespace, version, analysisPeriod, found[{canary, deployment, version, desired, ready, restarts, podStates}], points[{id (pods\|errors), status, summary, detail}], verdict (healthy\|degraded\|unknown\|none), blockers, waivable, notes}` — os pods como o cluster os tem (um canary deixado por uma IDE fechada também se encontra, pelo rótulo) e os erros pelas consultas do projecto; sem `canaryErrors`/`canaryTotal` no `slo.json` o número é das duas versões e a frase di-lo | String | — | `features/deploy` | X (`kubectl` só leitura, Prometheus) |
| `deploy_canary_promote` | `root`, `planId`, `period`, `confirm?`, `reason?`, `waivers: [{gate, reason}]`, `canaryWaivers: [{gate, reason}]` | `DeployRecord` — a porta do deploy outra vez (bloqueios, HEAD, manifestos, idade do plano) + a regra do canary (`may_promote`: um ponto falhado bloqueia sempre, «not connected» bloqueia na produção, uma excepção leva motivo) → o rollout normal → só depois o canary é apagado (se o rollout falhar, FICA) | String | `deploy://output` | `features/deploy` | **W** (cluster) · S |
| `deploy_canary_abort` | `root`, `target: TargetArg`, `version`, `reason?` | `[String]` (os canaries apagados) — auditado antes e com o resultado; `kubectl delete deploy -l dxtutor.io/canary=<versão>` e nada mais. Nada há para desfazer: o estável nunca mudou | String | `deploy://output` | `features/deploy` | **W** (cluster) · S |

## 16f-b. Blue-green — `commands/deploy_green.rs` (7)

ADR-0015: adaptadores finos sobre `tutor_platform::deploy::green` (as regras vivem lá; `docs/areas/ops.md`). Cada escrita é
auditada antes (`deploy` · `green-…`; sem auditoria nada corre) e com o resultado (`-ok`/`-failed`).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `deploy_green_plan` | `planId` | `GreenPlan {planId, env, context, namespace, version, workloads[{deployment, green, replicas, switch {key, blue, green, services}, doc}], refusals[{deployment, code, why}], notIncluded, commands, blocked?}` | String | — | `features/deploy` | X (`kubectl` só leitura) |
| `deploy_green_start` | `root`, `planId`, `reason?`, `waivers: [{gate, reason}]` | `GreenPlan` — a porta do deploy, `apply` só do green e `rollout status`; nada do que serve é tocado | String | `deploy://output` | `features/deploy` (aprovação partilhada) | **W** (cluster) · S |
| `deploy_green_status` | `root`, `target: TargetArg`, `period`, `deployments: [String]` | `State {env, namespace, found[{green, deployment, version, desired, ready, restarts, podStates, services, traffic}], phase (none\|waiting\|live\|mixed), ready, points, switchCommands, backCommands, finishCommands, discardCommands}` | String | — | `features/deploy` | X (`kubectl` só leitura, Prometheus) |
| `deploy_green_switch` | `root`, `planId`, `confirm?`, `reason?`, `waivers` | `()` — a porta do deploy, produção com motivo e `production`, e todos os pods prontos da versão do plano (sem excepção); `patch svc` com `test` | String | `deploy://output` | `features/deploy` (aprovação partilhada) | **W** (cluster) · S |
| `deploy_green_back` | `root`, `target: TargetArg`, `reason?` | `[String]` (os Services que voltaram) — sem porta nem plano | String | `deploy://output` (`planId` vazio) | `features/deploy` (aprovação partilhada) | **W** (cluster) · S |
| `deploy_green_finish` | `root`, `planId`, `confirm?`, `reason?`, `waivers` | `DeployRecord` — o blue vai para a versão nova com o tráfego no green, os Services voltam, o rollout normal, e só depois o green é apagado | String | `deploy://output` | `features/deploy` (aprovação partilhada) | **W** (cluster) · S |
| `deploy_green_discard` | `root`, `target: TargetArg`, `reason?` | `[String]` (os Deployments apagados) — recusado enquanto algum Service lhes manda tráfego | String | `deploy://output` (`planId` vazio) | `features/deploy` (aprovação partilhada) | **W** (cluster) · S |

## 16g. Runbooks e fontes de dados — `commands/runbook.rs` (6)

r23 F5a (docs/v2/AUDIT-r23.md §4.5, RF-BK-R01–R03, Q03): adaptadores finos sobre `tutor_platform::runbook`/`policy`/
`sources`. Gramática de `runbooks/*.md`: `## n. título [check|action|decision]`, um bloco de comando, `expect:` (entre
crases ou `/regex/` verifica-se contra a saída; prosa julga-a a pessoa). A regra vive no crate: um `check` só corre se
cada comando for só de leitura (o classificador do agente + os verbos de leitura das ferramentas de infra; nada de
`>` nem de verbos que leiam segredos) — senão `not_read_only`; uma `action` só com aprovação (auditada aqui, antes) e
com o ambiente do Vault só para esse passo; uma `decision` regista palavras, não corre nada.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `runbook_list` | `root` | `Vec<Runbook {path, title, about, schedule, steps[{n, title, kind, command, expect, refused}], problems}>` | — | — | `features/ops` | R |
| `runbook_parse` | `root`, `path` (só `runbooks/…md`) | `Runbook` | String | — | `features/ops` | R |
| `runbook_step` | `root`, `path`, `n`, `runId`, `approval?: {reason}` (acção), `vault?: {addr, namespace?}` (acção) | `RunbookStepRun {id, runId, path, runbook, n, title, kind, command, exitCode, output (mascarada, ≤ 20 000), expect, matched, note, actor, at, ms}` — guardado (migração 12) | String (`not_read_only: …`, «an action runs only with an approval») | — | `features/ops` | X · **W** (acção) · S |
| `runbook_decide` | `root`, `path`, `n`, `runId`, `note` | `RunbookStepRun` (uma decisão, auditada) | String | — | `features/ops` | **W** (registo) |
| `sources_status` | `root` | `Vec<Source {kind (cicd\|cost\|obs\|cloud), connected, via, notes, hint}>` — CI/CD pelo `gh` (só leitura); o resto «not connected» | String | — | `features/ops` | R |
| `infra_overview` | `root` | `Infra {tools[{name, path}], devcontainer, compose[{path, services, ports}], manifests[{dir, kind (kubernetes\|kustomize\|helm\|delonix), files, resources[{apiVersion, kind, name, namespace}], deploy}] (só objectos `*delonix.io/*` = delonix), deployManifests, iac, environments[{name, iac, iacFound, vaultPath}], runbooks[{path, title, steps, schedule}], slos[{name, objective, period}], metrics, missing, problems}` — o que o projecto aberto declara (I1); lê ficheiros, não corre nada | String | — | `features/infra` (o painel do projecto, I2) | R |

## 16h. A actividade Platform — `commands/platform.rs` (11)

r23 F5b (docs/v2/AUDIT-r23.md §4.5, RF-BK-Q01/Q02, UI-PLAT-09/11/12): adaptadores finos sobre `tutor_platform::queue`/
`review` e `tutor_board::project::incidents` (migração 13: `incidents`, `incident_events`, `queue_events`). Quem e quando
decide-os o backend; o que muda alguma coisa vai primeiro ao registo de auditoria. Decisão do dono (§5 Q9): os
incidentes são registos locais; o on-call e os alertas ficam «not connected».

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `queue_items` | `root` | `Queue {me {name, email, gh}, items[{id, kind (review\|iac\|recurring\|incident\|deploy), title, why, action, arg, line, done, proof}], done[], team[], measured[[chave, valor]], missing[]}` — itens do estado real (revisões pedidas pelo `gh` + CODEOWNERS, achados de IaC bloqueantes em `.tf` que a pessoa mudou, runbooks com `schedule:` em atraso, incidentes que comanda, o seu último deploy falhado); sem os verificados nem os passados | String | — | `features/ops` (Platform) | R · X (`git`, `gh`) |
| `queue_verify` | `root`, `id`, `title` | `{done, proof}` — verifica contra o estado real agora; feito só se passar (gravado com a prova) | String | — | `features/ops` | R · **W** (registo) |
| `queue_handover` | `root`, `id`, `title`, `recipient`, `reason` (obrigatórios) | `i64` — passa o item (vista Team), auditado | String | — | `features/ops` | **W** · S |
| `pr_infra_review` | `root`, `pr: u64` | `PrReview {number, title, url, author, head, base, headSha, files, diff (mascarado), checks[{id, status (ok\|failed\|pending\|not_installed\|not_connected\|skipped), summary, source}], failing}` — ci (`statusCheckRollup`), plan/policy/cost (o pipeline de IaC numa worktree temporária da cabeça do PR), window, rollback, incidents (locais), capacity/error-budget/on-call («not connected») | String | — | `features/ops` | R · X (`gh`, `git fetch`/`worktree`, `tofu`) |
| `pr_review_submit` | `root`, `pr`, `decision` (approve\|request-changes\|comment), `body`, `reason?`, `comments?` (`[{path, line, side: new\|old, text}]`) | `String` (saída do `gh pr review`; com comentários, o endereço da revisão criada num só `gh api …/pulls/N/reviews`) — recusa um PR não revisto aqui ou que mudou; aprovar com verificações a falhar exige motivo (vai para o PR); auditado antes e com o resultado | String | — | `features/ops` | **W** (PR) · S |
| `incident_open` | `root`, `title`, `severity` (SEV-1…4) | `Incident {id, key (INC-n), title, severity, status, commander, openedAt, mitigatedAt, resolvedAt}` (auditado) | String | — | `features/ops` | **W** · S |
| `incident_list` | `root` | `Vec<Incident>` | String | — | `features/ops` | R |
| `incident_get` | `root`, `id` | `IncidentView {incident, events[{kind, text, reason, actor, at}], confidence {level, reasons} (nunca acima de «low» sem fonte de métricas), precision (certas, julgadas)}` | String | — | `features/ops` | R |
| `incident_add` | `root`, `id`, `kind` (evidence\|checked\|not-checked\|note), `text`, `reason?` (obrigatório em not-checked) | `()` | String | — | `features/ops` | **W** |
| `incident_status` | `root`, `id`, `status` (mitigated\|resolved\|investigating), `note` (resolver exige o resumo) | `Incident` (auditado) | String | — | `features/ops` | **W** · S |
| `incident_feedback` | `root`, `id`, `right: bool` | `()` — uma vez, depois de mitigado: mede a precisão do Co-Dev | String | — | `features/ops` | **W** |

## 16i. Fontes de observabilidade: métricas e logs — `commands/metrics.rs` (6)

NOTAS-r23 ponto 3 (docs/v2/AUDIT-r23.md §4.5 — fontes, portão de SLO, capacidade e orçamento de erro, confiança dos
incidentes): adaptadores finos sobre `tutor_platform::metrics`. O Prometheus é só lido (`GET /api/v1/…`). A
configuração vive no projecto: `.dxtutor/metrics.json` (URL e autenticação `none`\|`keychain`\|`vault`) e
`.dxtutor/slo.json` (por serviço: objectivo, janela, consultas de erros e total com `$window`, `deployments`). O token
nunca chega à UI: fica no keychain (`metrics:<url>`) ou é lido do Vault no backend, e entra na redacção. O portão `slo`
do `deploy_plan` e as verificações `capacity`/`error-budget` do `pr_infra_review` usam o mesmo módulo; o `incident_get`
deixa a confiança subir de «low» quando o Prometheus responde.

NOTAS-r23 ponto 3(b) (fonte de logs): o Loki é a parte que faltava, em `tutor_platform::logs`, com o MESMO ficheiro de
configuração (o campo `loki` do `.dxtutor/metrics.json`), o mesmo cliente e o mesmo token no keychain (a conta é o URL,
por isso o `metrics_token_set` serve os dois). Que streams são de um serviço di-lo o `.dxtutor/slo.json`, ao lado do SLO
que já o nomeia: `logs` (selector LogQL, p.ex. `{app="web"}`) e, opcional, `logErrors` (o filtro de linha que distingue
um erro). **Nada é adivinhado:** um serviço sem selector é reportado como não verificado, com o porquê; sem `logErrors`
conta-se TODA a linha e a frase di-lo. Só GETs em `/loki/api/v1/…`, e cada linha de log passa pela redacção antes de
sair do backend.

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `metrics_status` | `root` | `Overview {configured, url, auth, connected, version, notes, hint, budgets[{service, objective, period, errorRatio, remaining, burn1h, exhausted, queries, notes}], budgetErrors, capacity {cpu, memory {requested, allocatable, percent}, maxPercent, over, queries}, capacityNotes}` — sem pedidos no período não há número | — (o que falha diz-se em `notes`) | — | `features/ops` (Fontes de dados) | R |
| `metrics_token_set` | `root`, `url`, `token` | `()` — o token de leitura vai para o keychain (nunca é devolvido); auditado antes | String | — | `features/ops` | **W** (keychain) |
| `metrics_token_clear` | `root`, `url` | `()` — apaga-o do keychain; auditado antes | String | — | `features/ops` | **W** (keychain) |
| `incident_metrics_check` | `root`, `id` | `Vec<String>` — a taxa de erro de cada SLO na hora antes da abertura e desde 15 min antes dela, contra a permitida; cada linha fica na cronologia como `checked` | String (sem fonte, sem SLOs) | — | `features/ops` (Incidentes) | R · **W** (cronologia) |
| `logs_status` | `root` | `Overview {configured, url, auth, connected, version, notes, hint, services[{service, selector, errorFilter, lastHour, notes}]}` — sem linhas na última hora não há número | — (o que falha diz-se em `notes`) | — | `features/ops` (Fontes de dados) | R |
| `incident_logs_check` | `root`, `id` | `Vec<String>` — quantas linhas cada serviço registou na hora antes da abertura e desde 15 min antes dela, as últimas linhas (mascaradas e cortadas) e quais os serviços sem selector; cada linha fica na cronologia como `checked` | String (sem fonte, sem serviços) | — | `features/ops` (Incidentes) | R · **W** (cronologia) |

## 16j. Pré-visualização — `commands/preview.rs` (1)

Fase 9b da UI de agentes (o modo de design da pré-visualização localhost): a captura de uma região do que a pessoa vê.
A página da moldura é de outra origem; a fotografia é a do webview inteiro, já composto, cortada à região desenhada
por cima da pré-visualização. Nada sai da máquina: o PNG volta à UI, que o põe no compositor do Co-Dev.

| Comando | Args | Retorno | Erro | Eventos | Consumidor | Classes |
|---|---|---|---|---|---|---|
| `preview_snapshot` | `region: {x, y, width, height}` (píxeis CSS do webview), `viewport: f64` (a largura do webview em píxeis CSS) | `Shot {width, height, data (PNG em base64), bytes}` — no Linux o `snapshot` do WebKitGTK da parte visível da janela que pede, cortado em píxeis da fotografia (o zoom e o HiDPI pela razão entre a largura dela e a do webview), reduzido ao lado maior de 1600 e a ≤ 3,75 MB; a conversão e o PNG fora da thread da UI. Recusa uma região que não é número, fora da vista ou com menos de 4 px (`PREVIEW_SNAPSHOT_REGION`); no macOS o `takeSnapshot` do WKWebView, com as mesmas regras; no Windows `PREVIEW_SNAPSHOT_UNSUPPORTED` | String | — | `features/preview/infrastructure/tauri.ts` («▭ Capturar» da pré-visualização) | R · async |

## 16k. As actualizações do próprio IDE — `commands/update.rs` (2)

O `tauri-plugin-updater`, só pelo Rust (a página não tem a permissão do plugin): o endpoint (o `latest.json` da última
release PUBLICADA) e a chave pública vêm da configuração da build; a UI não escolhe nada. Sem chave (build de
desenvolvimento, ou release sem os segredos do updater) o updater fica desligado e nem pergunta à rede. Cada download
verifica-se pela assinatura minisign e pela versão que ela assina (`requireSignedVersion`).

| Comando | Args | Retorno | Erro | Eventos | Consumidor | Classes |
|---|---|---|---|---|---|---|
| `app_update_check` | — | `UpdateStatus {configured, installable, current, available: {version, current, notes, date} \| null}` — `configured: false` sem chave pública (sem rede); `installable: false` num Linux fora de um AppImage | String (`UPDATE_CHECK`) | — | `features/update/infrastructure/tauri.ts` (a barra de estado, desktop) | **N** · async |
| `app_update_install` | — | — (o IDE reinicia no fim) — volta a perguntar, descarrega, verifica, instala e reinicia; só com o clique da pessoa | String (`UPDATE_OFF`, `UPDATE_NOT_INSTALLABLE`, `UPDATE_NONE`, `UPDATE_CHECK`, `UPDATE_INSTALL`) | `update://progress` `{downloaded, total}` | `features/update/infrastructure/tauri.ts` («Instalar e reiniciar») | **N** · **W** · async |

## 17. Project (SQLite) e quadro Tasks — `board.rs` (22)

Project (docs/v2/UI-AUDIT.md, item 5; fase A5): Kanban, Scrum, XP ou Scrum + XP sobre o store
`tutor_board::project` (`app_local_data_dir/board.sqlite3`, tabela `schema_version` e migrações só
para a frente; a migração 1 importa o Board antigo que lá estivesse). O quadro da actividade Tasks
(ADR-0006, R3b) tinha um ficheiro próprio (`app_local_data_dir/tasks.sqlite3`); desde a P4b do ADR-0014 as issues são do
Project. Ao abrir uma pasta, as que lá estejam passam uma vez (`board_move_to_project`; a tabela `legacy_moved` marca a
pasta). O ficheiro antigo só se lê e fica no disco. As regras de fluxo (um passo, WIP, DoR, DoD, bloqueio) são verificadas no store, numa
transacção por operação; uma regra só se ultrapassa com motivo, registado na actividade. Erros:
`ProjectError {code, message, overridable}`. Quem age = `git config user.name` do projecto (ou o
utilizador do SO).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `board_move_to_project` | `root: String`, `project: Option<String>` (H2: o projecto da pasta que as recebe; ausente, a própria pasta), `lang: String` | `Option<Moved>` `{created: [[id antigo, chave]], present: [[id antigo, chave]]}`; `None` se não havia nada ou já tinham passado (ADR-0014 P4b3) | `ProjectError` | — | `features/board` (ao abrir a pasta) | **W** (o Project; o `tasks.sqlite3` só se lê) · S |
| `project_load` | `root: String` | `Project` | `ProjectError` | — | `platform/tauri/project.ts` | R · **W** (cria o projecto vazio no 1.º uso) · S |
| `project_peek` | `root: String` | `Option<Project>` (ADR-0014 P4b1: o Project da pasta, ou `None` se não tem nenhum; nunca o cria) | `ProjectError` | — | `platform/tauri/project.ts` (o painel Tasks) | R · S |
| `project_apply` | `root: String`, `op: Op` (`{op: "create_issue" \| "move" \| "settings" \| …}`), `workspace: Option<String>` (H2: a pasta aberta, quando `root` é a de um projecto dentro dela; o `team.json` dela conta também na aprovação funcional) | `Project` | `ProjectError` | — | `platform/tauri/project.ts` | **W** · S |
| `project_link_head` | `root: String` | `Option<Project>` (ADR-0014 P2: o commit em `HEAD`, lido do git no Rust com o ramo em uso, liga-se às issues que o assunto ou o nome do ramo citam — `feature/DXT-12-…` — e à issue que tem esse ramo registado; só com um Project na pasta: sem ele, `None` e nada é criado) | `ProjectError` | — | `platform/tauri/project.ts` (depois de cada commit da app) | **W** · S |
| `project_test_issue` | `root: String`, `key: String`, `workspace: Option<String>` (H2) | `Tested {outcome: passed \| failed \| no_tests \| not_run \| moved, summary, commands, project}` (corre as verificações do Project, ou o comando de testes detectado, onde o ramo da issue está aberto, e aplica o `tests_run`) | `ProjectError` | — | `platform/tauri/project.ts` (depois de um `move` para `accept`) | **W** · P · S |
| `project_issue` | `root: String`, `key: String` | `IssueDetail {activity, changeSets, reports, usage}` (`usage`: turnos, sessões, modelos, tokens e custo do Co-Dev na issue, somados do registo de auditoria — RF-B08/T04) | `ProjectError` | — | `platform/tauri/project.ts` | R |
| `project_change_sets` | `root: String` | `Vec<ChangeSetGroup {issueKey, project?, title, rows}>` (os change sets do Co-Dev aceites depois do commit do `HEAD`, agrupados por issue — RF-E08; com os dos projectos do workspace, cada um com o seu `project`) | `ProjectError` | — | `features/scm` (secção «Co-Dev change sets» do Source Control) | R · X (`git log -1`) |
| `project_reports` | `root: String` | `Reports` (cycle time, throughput, CFD, burndown, velocity — do histórico) | `ProjectError` | — | `platform/tauri/project.ts` | R |
| `project_sprint` | `root: String` | `SprintNow?` `{id, name, goal, start, end, daysLeft, points, donePoints, issues, doneIssues}` — a sprint a decorrer; `null` sem Project (não cria nenhum) ou em Kanban | `ProjectError` | — | `platform/tauri/project.ts` (a barra de estado, ADR-0018 G5a) | R |
| `project_team` | `root: String`, `since: i64` (ms) | `Team?` `{since, pairDays, people: [{name, done, moved, now, next: [{key, title, state, from?, commits, entered, blocked?, with}], points, donePoints}], pairs: [{a, b, keys, active}], apart: [[a, b]]}` — do histórico de mudanças de estado, dos commits ligados e do responsável e par de cada issue; `null` sem Project | `ProjectError` | — | `platform/tauri/project.ts` (Daily e Team & pairs, ADR-0018 G5a) | R |
| `project_audit` | `root: String`, `issue: Option<String>` | `Vec<AuditEntry>` (cada decisão do Co-Dev sobre uma acção, mudança de modo e turno: origem, quem pediu, modo, ferramenta, ficheiro/linhas, comando, veredicto, quem decidiu e quando, modelo, tokens; segredos mascarados — RF-T01/T05; sem `issue`, junta o registo dos projectos do workspace (H2; nunca o de outro repositório que esteja dentro, salvo declarado no `.dxtutor/workspace.json`) e cada linha de um deles traz `project`, a pasta relativa) | `ProjectError` | — | `platform/tauri/project.ts` («Export audit log» no painel da issue) | R |
| `audit_record` | `root: String`, `entry: IdeAudit {feature, action, command, scope?, approved, reason?, outcome? (sent\|ok\|failed), decidedAt?}`, `project?: String` (H2: o projecto do workspace em cujo registo fica; quem e os segredos a mascarar são os da `root`) | `()` (uma linha no mesmo registo do `project_audit`, com origem `ide`: o backend decide quem (`git config user.name`) e quando, e mascara os segredos do `.env` e os padrões conhecidos no comando, no âmbito e no motivo — r23 F1, RF-BK-L01) | `ProjectError` (`invalid`: feature/action fora de `[a-z0-9._-]`, comando vazio ou > 8 KiB, resultado desconhecido) | — | `platform/tauri/audit.ts` (as aprovações do `app/approval.ts`: Ops) | **W** · S |
| `test_results_record` | `root: String`, `run: NewTestRun {runner, command, passed, failed, ignored?}` | `bool` (`false` sem commit: nada gravado; o commit é o HEAD e `dirty` se a árvore tinha alterações — decididos no backend — r23 F3, UI-SCM-09) | `ProjectError` | — | `features/testing` (depois de cada corrida, desktop) | **W** · S |
| `test_results_for` | `root: String`, `shas: Vec<String>` (hashes ou prefixos de 7+) | `Vec<TestResult {sha, dirty, at, runner, command, passed, failed, ignored, ok}>` (da mais recente) | `ProjectError` | — | `features/scm` (ciclo de vida do commit) | R |
| `iac_risk_accept` | `root`, `key`, `kind` (`finding`\|`drift`), `label`, `reason` (obrigatório) | `AcceptedRisk {id, key, kind, label, reason, actor, at, expires}` — guardado 30 dias (migração 10, `iac_accepted`); vai primeiro para o registo de auditoria (`iac` · `risk.accept`/`drift.ignore`): sem auditoria não se guarda — r23 F4b, P03/P04 | `ProjectError` | — | `features/ops` (Segurança e política, Drift) | **W** · S |
| `iac_risks` | `root` | `Vec<AcceptedRisk>` (as que ainda valem) | `ProjectError` | — | `features/ops` | R |
| `iac_risk_revoke` | `root`, `id: i64` | `bool` (expira-a agora, auditado: o pipeline volta a bloquear nela) | `ProjectError` | — | `features/ops` | **W** · S |
| `deploy_records` | `root`, `shas: Option<Vec<String>>` (7+) | `Vec<DeployRecord {id, env, context, namespace, version, issue, actor, approver, at, ok, failedStep, waivers (JSON), gates (JSON), reason}>` (migração 11, `deploys`; da mais recente) — r23 F4c2, D04 | `ProjectError` | — | `features/deploy` (histórico), `features/scm` (ciclo de vida: «environments») | R |
| `runbook_judge` | `root`, `id`, `matched: bool`, `note` | `bool` (o juízo da pessoa sobre um resultado com expectativa em prosa) — r23 F5a | `ProjectError` | — | `features/ops` | **W** · S |
| `runbook_runs` | `root`, `path: Option<String>` | `Vec<RunbookStepRun>` (últimos 90 dias) | `ProjectError` | — | `features/ops` | R |
| `audit_export_evidence` | `root`, `from?`, `to?` (ms; por omissão o mês corrente) | `EvidenceFile {path, content}` — escreve `docs/audit/evidence-AAAA-MM.md` DENTRO do projecto (`workspace::write`), a partir das linhas reais do registo de auditoria (origem `ide`; com as dos projectos do workspace, como o `project_audit`, e cada uma diz o seu), dos registos de deploy e das execuções de runbooks, por controlo ISO/IEC 27001:2022 (A.8.32, A.8.9, A.5.17/A.8.12, A.8.13, A.5.24–A.5.27, e «não mapeadas»); a exportação vai ao registo — r23 F5a, RF-BK-A03 | `ProjectError` | — | `features/ops` | **W** (ficheiro no projecto) · S |
| `project_issue_prompt` | `root: String`, `key: String`, `lang: Option<String>` (`pt`/`en`; omisso = pelo texto da issue), `workspace: Option<String>` (a pasta aberta, a que os caminhos são relativos; omisso = `root`) | `Rendered {text, lang, source, version, tokens}` (o prompt exacto com que a issue vai ao Co-Dev: template do projecto em `.dxtutor/prompts/issue.{pt,en}.md` ou o embutido, versão do template, tokens estimados — RF-B03/B04) | `ProjectError` | — | `platform/tauri/project.ts` («Ver prompt» e «Work on it with Co-Dev») | R |
| `project_templates` | — | `Vec<TemplateInfo {id, name, group (language\|framework\|server\|app\|other), language, icon, summary, version, versions, port, tlsPort, health, files}>` (o catálogo do «New Project»: os templates do Delonix, `delonix init -t`, embutidos pelo `tutor-scaffold`) | String | — | `features/newproject` | R |
| `project_new_plan` | `parent: String` (pasta absoluta que existe), `name: String` (etiqueta DNS), `template: String`, `version: Option<String>`, `install: Option<bool>`, `owner: Option<String>` (o dono no GitHub: só e sempre num golden path) | `NewProjectPlan {dir, template, version, files, port, tlsPort, command}` (onde fica e o que acontece, para o diálogo de aprovação; não escreve nada; recusa nome, versão ou pasta não vazia) | String | — | `features/newproject` | R |
| `project_new` | os mesmos | `NewProject {dir, template, version, files, port, health, tlsPort, lock: {kind: none\|generated\|missing\|failed, file, command, detail}, git: {kind: committed\|inside_repository\|needs_author\|failed, detail}}` (escreve o projecto numa pasta nova ou vazia — tokens substituídos, `.env` 0600 com segredos aleatórios —, o lockfile se o gestor de pacotes existir, `git init` em `main` e o commit `chore: scaffold`; auditado no projecto novo antes e com o resultado) | String | — | `features/newproject` | **W** · **X** · **G** · S |
| `codev_project_home` | `home: Option<String>` (outra pasta dos projectos, absoluta; omisso = a por omissão) | `ProjectsHome {path, exists, granted}` (ADR-0017 D1: a pasta onde o Co-Dev cria os projectos — a primeira que existe de `~/Projects`, `~/projects`, `~/Code`, `~/code`, `~/workspaces`, `~/src`, senão `~/Projects` —, se existe e se a pessoa já a autorizou) | String | — | `features/codev` (`infrastructure/auto-project.ts`) e o passo `codevProject` do auto-teste | R |
| `codev_project_create` | `home: Option<String>`, `name: String` (etiqueta DNS, a regra do Novo projecto), `files: Vec<{path, text}>` (os ficheiros que a janela tinha na memória, relativos; ≤ 4000, ≤ 768 KB cada, ≤ 48 MB; nada em `.git/`), `request: Option<String>` (o pedido de que o projecto nasce) | `Created {dir, name, files, git: committed\|initialised\|inside_repository\|needs_author\|failed: …}` (ADR-0017 D1: cria `<pasta dos projectos>/<nome>` — `-2`, `-3`… se ocupado, nunca uma pasta com ficheiros —, escreve os ficheiros e, com `request`, o `docs/spec/brief.md` com os segredos mascarados (ADR-0024 N2), e faz `git init` em `main`, com o commit `chore: scaffold` só com ficheiros (o brief conta); a pasta dos projectos é perguntada no diálogo NATIVO na 1.ª vez e só ela fica autorizada (`grants::Purpose::ProjectsHome`); auditado (`codev`/`project.create`) antes e com o resultado) | String (nome, ficheiros, pasta recusada) | — | `features/codev` (`infrastructure/auto-project.ts`) e o passo `codevProject` do auto-teste | **W** · **G** · S |
| `codev_project_intent` | `request: String`, `context: Option<String>` (a conversa até aqui), `provider: String`, `model: Option<String>` | `Intent {project, name, size: small\|product\|unsure, reason, source: model\|guess, provider, model, costUsd, inputTokens, outputTokens}` (ADR-0017 D2: sem pasta aberta, o pedido precisa de um projecto? e o nome da pasta — o modelo LEVE do fornecedor do Co-Dev (`git_ai::light_provider`, a política vale), o tamanho e o motivo na mesma chamada (ADR-0024 N3); ou a regra do `codev_project::guess` e do `triage::guess` sem modelo ou com uma resposta que não se lê; nunca falha) | String | — | `features/codev` (`infrastructure/auto-project.ts`) | **K** |
| `codev_project_phase` | `root: String` | `Standing {phase: spec\|backlog\|project\|build, requirements, errors, gaps, issues, start}` ou `null` (`start`, da N5: o que falta ao arranque, `null` quando acabou ou não há; ADR-0024 N4: a fase em que está um projecto que nasceu de um pedido, lida do brief, de `docs/spec`, do `.dxtutor/backlog.json` e do Project, pela regra pura `tutor_board::project::phase`; `null` sem brief ou num programa pequeno) | String | — | `features/codev` (`infrastructure/auto-project.ts`) | R |
| `codev_project_answers` | `root: String`, `answers: Vec<{question, answer}>` (≤ 24, 8 KB cada texto) | `usize` (quantas ficaram: 0 sem brief, num programa pequeno, ou já com issues no Project) — junta-as às Respostas de `docs/spec/brief.md`, com a data e os segredos mascarados (ADR-0024 N4) | String | — | `features/codev` (`infrastructure/auto-project.ts`) | **W** · S |
| `codev_kickoff_stack` | `root: String`, `path: String` (um ADR de `docs/adr`) | `()` — aceita essa decisão como a stack do projecto: muda o estado do ADR (o papel de arquitecto, onde há equipa) e grava o caminho e o hash do texto (ADR-0024 N5) | String | — | `features/codev` (`infrastructure/auto-project.ts`) | **W** · S |
| `codev_kickoff_template` | `root: String`, `template: String`, `write: bool` | `FromTemplate {writes, keeps, install, problem}` — o esqueleto de um modelo na pasta do projecto: com `write: false` só diz o que faria; com `true` escreve o que falta (nunca por cima do que existe) e instala as dependências (ADR-0024 N5) | String | — | `features/codev` (`infrastructure/auto-project.ts`) | **W** · S |
| `codev_kickoff_issue` | `root: String` | `String` (a chave) — a issue que cria o esqueleto, feita uma vez e já Ready (Product Owner ou Tech Lead, onde há equipa; ADR-0024 N5) | String | — | `features/codev` (`infrastructure/auto-project.ts`) | **W** |
| `codev_kickoff_run` | `root: String`, `checks: Vec<Check>` (as que a pessoa aprovou) | `bool` (passaram todas) — corre as verificações obrigatórias no último commit, numa worktree limpa que sai no fim; recusa-as se já não forem as do Project (ADR-0024 N5) | String | — | `features/codev` (`infrastructure/auto-project.ts`) | **W** · S |
| `project_create_from_backlog` | `root: String`, `hash: String` (a versão de `.dxtutor/backlog.json` que o plano mostrou), `plan` (`Plan {method?, iterDays?, keyPrefix?, dor?, dod?, sprints: [{name, goal?, capacity?, issues: [ref]}]}`, o que o `project_propose` propôs), `ready: bool` (aprovar como Ready as issues a que não falta mais nada — do PO/Tech Lead, como o `ready` do `project_apply`), `lang: Option<String>`, `draft_root: Option<String>` (H2: a pasta do workspace onde está o rascunho, quando o Project é de um projecto dentro dele; tem de o conter) | `Created {project, created: [[ref, key]], existing: [[ref, key]], sprints, ready, notReady: [{key, missing}]}` (`/project`: cria o Project a partir do rascunho e do plano numa só transacção — definições, sprints depois da última, issues com história, critérios, âmbito, dependências e épico; uma issue com um título que o projecto já tem não é criada outra vez; auditado antes e com o resultado) | `ProjectError` (`stale`: o ficheiro mudou depois do plano; `invalid`: rascunho ou plano com problemas; `role`) | — | `platform/tauri/project.ts` (o cartão do `/project` no chat do Co-Dev) | **W** · S |
| `project_sprint_plan` | `root: String`, `sprint: Option<String>` (omisso = a activa, ou a próxima planeada), `codevs: Option<u32>` (1–8; omisso = o da sprint, ou 1), `workspace: Option<String>` (a pasta aberta, a que os caminhos são relativos; omisso = `root`) | `SprintPlan {sprint, codevs, lanes: [{codev, points, unestimated, issues: [{key, title, points, priority, wave, after, serialisedAfter, branchConflicts}]}], waves, leftOut: [{key, title, reason (`not_ready`\|`in_flow`\|`blocked_by_deps`\|`dep_cycle`\|`overlaps_in_flow`), missing, keys}], overlaps: [{a, b, paths, total, globs}], files}` (o plano paralelo da sprint: uma lane por Co-Dev, ondas pelas dependências, duas issues que podem mudar o mesmo ficheiro nunca na mesma onda; lê a pasta com o `.gitignore`, os change sets, os commits ligados, o ramo de cada issue e o `merge-tree` dos ramos com o HEAD — Multi Co-Dev, fase 1) | `ProjectError` (`invalid`: Co-Devs fora de 1–8; `not_found`: sem sprint) | — | `platform/tauri/project.ts` («Parallel plan» no Planning) | R |
| `project_scope_overlap` | `root: String`, `key: String`, `running: Vec<String>` (as issues com uma sessão Co-Dev aberta), `project: Option<String>` (o projecto do workspace em que a issue está; omisso = o da raiz), `running_projects: Option<Vec<String>>` (um por cada `running`) | `ScopeCheck {overlaps: [{a, b, paths, total, globs}], files}` (pode outra sessão Co-Dev começar `key` enquanto as de `running` correm na MESMA árvore de trabalho? a regra das sobreposições do plano paralelo, `plan::overlaps_with`: um ficheiro que as duas podem mudar pelo âmbito ou por ser conhecido — change sets, commits ligados, o ramo; vazio = pode — Multi Co-Dev, fase 2) | `ProjectError` (`not_found`: issue que não existe) | — | `features/codev` (`infrastructure/scope-gateway.ts`, antes de abrir outra sessão) | R |
| `project_checks` | `root: String` | `Vec<Check {name, command}>` (as verificações obrigatórias do projecto, `projects.checks` da migração 15; vazio = não definidas — vale o comando de testes detectado; a porta de integração da fase 4 corre-as no commit actual — Multi Co-Dev, fase 2) | `ProjectError` | — | — (a UI lê-as do `project_load`) | R |

## 17b. Custo e qualidade dos agentes — `agent_turns.rs` (1)

| Comando | Argumentos | Devolve | Erros | Eventos | Consumidor na UI | R/W |
|---|---|---|---|---|---|---|
| `agent_costs` | `root: String`, `since: i64` (ms) | `AgentCosts` (por agente e modelo: tokens, custo, à primeira, retrabalho, conselhos; por dia) | `ProjectError` | — | `features/costs/infrastructure/tauri.ts` | R |

## 17c. O workflow que os agentes seguem — `workflows.rs` (2)

| Comando | Argumentos | Devolve | Erros | Eventos | Consumidor na UI | R/W |
|---|---|---|---|---|---|---|
| `workflow_load` | `root: String` | `Loaded` (o desenho ou os exemplos, se está activo, os problemas, a simulação) | `ProjectError` | — | `features/workflow/infrastructure/tauri.ts` | R |
| `workflow_save` | `root: String`, `file: File`, `seen: Option<String>`, `on: bool` | `Loaded` | `ProjectError` (inválido, ou o ficheiro mudou) | escreve `.dxtutor/workflow.json` e a confiança da pessoa | `features/workflow/infrastructure/tauri.ts` | W |

Evento: `workflow://proposal` (`{session, file, simulations}`), da ferramenta `workflow_propose` de uma conversa `/workflow`.

## 18. Pesquisa / projecto — `commands/search.rs` (4)

Saíram de `lib.rs` (§13) na **Etapa 3** para adaptadores finos sobre o caso de uso
Tauri-free `crate::search` (defaults de página como contrato + walk de projectos/fontes;
grupo infalível, sem erro tipado). Não consumidos via `invoke` pela `ui-app` (as
ocorrências de `list_files` em `bridge.ts`/`features/codev.ts` são o **nome de uma
ferramenta LLM** local, não o comando IPC).

| Comando | Args | Retorno | Erro | Evento | Consumidor UI | Política |
|---|---|---|---|---|---|---|
| `search_project` | `root: String`, `query: String`, `max: Option<usize>`, `ignore_case: Option<bool>` | `Vec<search::SearchHit>` | String | — | `features/search.ts` | R |
| `list_files` | `root: String`, `max: Option<usize>` | `Vec<String>` | String | — | — | R |
| `read_folder_sources` | `dir: String`, `max_files: Option<usize>`, `max_bytes: Option<usize>` | `Vec<FolderSource>` | String | — | — | R |
| `project_export` | `root: String` (a pasta do Project), `workspace: Option<String>` (a pasta aberta, quando o Project é o de um projecto dentro dela) | `Exported {path, issues, masked}` | `ProjectError` | — | `features/project` («Export…», nas definições) | W · escreve `.dxtutor/board.json` inteiro ou nada, nunca por uma ligação para fora da pasta; segredos mascarados; diálogo partilhado e auditoria (`project`/`export`) |
| `project_import_preview` | `root: String` | `BoardFile {path, hash, issues, sprints, added, changed, removed, settingsChanged, planningChanged, checks, guidedOff, approvals, same}` ou `null` (não há ficheiro) | `ProjectError` (`invalid`: o ficheiro não é válido) | — | `features/project` (antes de exportar e de importar) | R |
| `project_import` | `root: String`, `hash: String` (a versão do ficheiro que a pessoa viu), `workspace: Option<String>` | `Imported {project, backup}` (`backup`: onde ficou o Project de antes) | `ProjectError` (`stale`, `role`, `backup`, `invalid`) | — | `features/project` («Import…») | W · substitui o Project numa transacção, depois de guardar o de agora em `board-backups/` na pasta de dados; do PO/Tech Lead (RF-A06); diálogo partilhado e auditoria (`project`/`import`) |
| `project_method_preview` | `root: String`, `method: String` (`kanban`\|`scrum`\|`xp`\|`scrumxp`), `lang: Option<String>` (`pt`; senão inglês — a língua das sugestões de DoR/DoD) | `MethodChange {from, to, changes: [{field, from, to}], kept: [{field, from, to}]}` (o que escolher o método muda nas definições — iteração, WIP de `progress`/`review`/`accept`, DoR, DoD — e o que fica porque o utilizador o definiu, i.e. difere do valor do método anterior; não escreve nada: o `settings` com `method` aplica a mesma mudança — Board B) | `ProjectError` (`invalid`: método desconhecido) | — | `platform/tauri/project.ts` (Settings → Method) | R |
| `project_spec` | `root: String` (a pasta do Project) | `spec::View` — a `Spec` (`exists`, requisitos/regras/qualidade/restrições com id, título, ficheiro, linha, campos, critérios, código; ADRs), `problems` (o `spec::check`), `confirmed`/`inferred`/`inferredIds` e `issues` (id → `[{key, title, state, linked}]`: as ligadas à mão — `Issue.requirements`, migração 23 — e as que nomeiam o id no texto). Só leitura; sem Project na pasta, sem issues (não o cria) — E2b | `ProjectError` | — | `platform/tauri/project.ts` (Project → Spec) | R |
| `workspace_projects` | `root: String` | `Workspace {projects: [{name, path (relativo, "." = raiz), language, markers, test, lint, declared}], notes}` (H2: os projectos do workspace — manifestos até dois níveis e o `.dxtutor/workspace.json`, que declara, exclui ou desliga a detecção — com os comandos de teste e lint de cada um) | String | — | `app/workspace-projects.ts` | R |
| `run_plan` | `root: String` | `RunPlan {configs: [{id, kind (custom/devcontainer/compose/delonix/make/node/native), label, detail, cwd, command, stop, detached, engine, services, logs: [{service, command}], env, ports, needsDevcontainer, missing: {tool, hint}, definedBy: {file, excerpt}, fingerprint}], pinned, recommended, notes}` (RUN R1: cada maneira de correr a pasta, com o comando exacto; `tutor_eval::runplan`; só leitura) | String | — | — (R2) | R |
| `detect_projects` | `root: String` | `Vec<ProjectInfo>` | String | — | `features/run.ts` | R |

---

## Resumo quantitativo

| Dimensão | Valor |
|---|---|
| Comandos registados | **473** |
| Por ficheiro | `system_terminal.rs` 1 · `agent_turns.rs` 1 · `workflows.rs` 2 · `awake.rs` 1 · `commands/language.rs` 1 · `commands/update.rs` 2 · `board_file.rs` 3 · `commands/git_bisect.rs` 4 · `lib.rs` 0 · `commands/study.rs` 17 · `commands/missions.rs` 4 · `commands/review.rs` 3 · `commands/codeintel.rs` 11 · `commands/tests.rs` 10 · `commands/git.rs` 53 · `commands/codev.rs` 5 · `commands/codev_agent.rs` 30 · `commands/codev_worktree.rs` 9 · `commands/agents.rs` 22 · `commands/codev_review.rs` 11 · `commands/dictation.rs` 4 · `commands/search.rs` 6 · `commands/agent.rs` 16 · `commands/assistant.rs` 8 · `commands/debug_cmds.rs` 38 · `commands/hood.rs` 5 · `commands/ops.rs` 6 · `commands/codebase.rs` 2 · `commands/devcontainer.rs` 8 · `commands/sandbox.rs` 3 · `commands/scaffold.rs` 8 · `commands/pair.rs` 4 · `commands/plugins.rs` 3 · `bridge.rs` 16 · `fsops.rs` 4 · `lsp.rs` 29 · `pty.rs` 8 · `commands/panel.rs` 2 · `commands/protect.rs` 5 · `board.rs` 29 · `commands/deploy_green.rs` 7 · `commands/lsp_install.rs` 2 · `commands/llm_policy.rs` 3 · `commands/notify.rs` 1 · `commands/preview.rs` 1 · `commands/git_ai.rs` 2 · `commands/schedules.rs` 6 · `commands/worktree_resources.rs` 3 |
| Consumidos pela `ui-app` | **396** (`codev_kickoff_stack`, `codev_kickoff_template`, `codev_kickoff_issue` e `codev_kickoff_run` (`features/codev`, ADR-0024 N5) · `codev_project_phase` e `codev_project_answers` (`features/codev`, ADR-0024 N4) · `codev_reviewer_set` e `codev_review_person` (`features/integration`, ADR-0021 R3) · `codev_review_return` e `codev_review_open_issues` (`features/integration`, ADR-0021 R2) · `workflow_load`/`workflow_save` (`features/workflow`, ADR-0022: o workflow que os agentes seguem) · `agent_costs` (`features/costs`: o custo e o retrabalho por agente e modelo) · `ui_language_set` (`bridge.ts`, ADR-0023) · `list_dir` (`features/testing`: o Python do ambiente virtual da pasta) · `agents_acp_sessions` (`features/codev`, ADR-0010 A7: as conversas dos agentes da conta que o «/retomar» mostra) · `selftest_unseen` (`platform/desktop/selftest.ts`, o passo «pageAwake») · `agents_acp_options` (`features/codev`, ADR-0010 C4: o modelo, o esforço e os comandos do agente da conta) · `app_update_check`/`app_update_install` (`features/update`, as actualizações do próprio IDE) · `board_move_to_project` (`features/board`, ADR-0014 P4b3: o quadro antigo passa para o Project) · `project_peek` (`features/project`, ADR-0014 P4b1: as issues do Project no painel Tasks) · `hood_java_bytecode` (`features/hood`, ADR-0018 G9b: bytecode da JVM por linha) · `hood_syntax` (`features/hood`, ADR-0018 G9a: tokens e árvore por linha) · `debug_set_variable` (`features/debug`, ADR-0020 L4: mudar uma variável na paragem) · `project_sprint`/`project_team` (`features/project`, ADR-0018 G5a) · `project_export`/`project_import_preview`/`project_import` (`features/project`, ADR-0014 P5: o Project em `.dxtutor/board.json`) · `file_usages` e `symbol_relations` (`features/lsp`, ADR-0018 G2: quem usa cada função) · `git_bisect_plan`/`start`/`step`/`stop` (`features/scm`, ADR-0018 G4) · `test_watch` (`features/testing`: o «Watch») · `test_artifact` (`features/testing`: as capturas de um teste) · `project_test_issue` (`features/project`: os testes ao entrar em Testing) · `debug_usage` (`features/debug`: o que o programa depurado gasta) · `codev_agent_debug_reply` (`features/debug`, ADR-0020 L1: a resposta da janela à ferramenta `debugger`) · `agents_own_save`/`agents_own_remove` (`features/agents`, ADR-0010 C3: um agente ACP da própria pessoa) · `agents_acp_turn_diff`/`agents_acp_turn_file` (`features/codev`, ADR-0010 A2e: o diff do turno de um agente da conta) · `agents_install`/`agents_check`/`agents_acp_test`/`agents_options_save` (`features/agents`, ADR-0010 C1: os agentes ACP nas Definições) · os 7 `deploy_green_*` (`features/deploy`, ADR-0015: o blue-green) · `codev_project_home`/`codev_project_create`/`codev_project_intent` (`features/codev`, ADR-0017 D2: o Co-Dev abre a pasta do projecto sozinho) · `git_identity`/`git_stamps` (`platform/tauri/git.ts`, ADR-0012: a identidade git do pane Conta e do Project e os commits que o Project liga às issues, que a página lia pelo `exec`) · `git_commit_changes`/`git_merge_branch` (`platform/tauri/git.ts`, ADR-0012: o commit do Source Control e o merge do grafo e do gitflow, que a página corria pelo `exec`) · `git_init`/`git_tag`/`git_delete_branch`/`git_checkout`/`git_create_branch`/`git_branch` (`platform/tauri/git.ts`, ADR-0012: o init, o checkout e o fim do gitflow que a página corria pelo `exec`) · `git_graph` (`platform/tauri/git.ts`, ADR-0012: o grafo de commits que o `syncGit` lia pelo `exec` com `git log`/`for-each-ref`) · `git_opened`/`git_head_texts` (`platform/tauri/git.ts`, ADR-0012: o estado git da pasta aberta e o HEAD dos alterados, que a página lia pelo `exec`) · `project_link_head` (`platform/tauri/project.ts`, ADR-0014 P2: liga o commit da app às issues pelo ramo) · `codev_agent_interject` (`platform/tauri/codev-agent.ts`, H7: a mensagem a meio do turno) · os 6 `agents_acp_*` (`features/agents` e a revisão de hunks do `features/codev`, W4: agentes externos pelo ACP) · `learn_complete` (`platform/tauri/learn.ts`, o Co-Dev completa o exercício do Learning Track) · `project_issue_process` (`platform/tauri/project.ts`, o percurso da issue no painel do Project) · os 3 de `commands/worktree_resources.rs` (`features/worktrees`, a vista dos recursos das worktrees, fase 10b) · `preview_snapshot` (`features/preview`, a captura de uma região da pré-visualização, fase 9b) · os 6 de `commands/schedules.rs` (`features/schedules`, o painel «Agentes agendados», fase 10a) · `git_pr_plan`/`git_pr_create`/`git_ai_pr_message` (`features/scm`, o «Create pull request» do Source Control, fase 7b) · `git_ai_commit_message` (`features/scm`, a mensagem de commit pelo modelo barato, fase 7a) · `notify_desktop` (`features/inbox`, a notificação da caixa «Precisa de ti», fase 6) · `worktree_setup_get`/`worktree_setup_save` (`features/worktrees`, worktrees prontas a usar, fase 5a) · `quota_status` (`features/quota`, a quota na barra de estado, fase 4b) · `codev_agent_turn_file` (o diff do turno, fase 3) · `project_spec` (`platform/tauri/project.ts`, a vista «Spec» do Project, E2b) · os 6 de `commands/agents.rs` (`features/agents`, agentes externos) · `debug_targets`/`debug_build` (`features/debug`, o F5 encontra e constrói o programa, D1) · `infra_overview` (`features/infra/infrastructure/tauri.ts`, o painel Infra do projecto, I2) · `learn_run` (`platform/tauri/learn.ts`, lições interactivas) · `codev_mcp_sign_in`/`codev_mcp_sign_out`/`codev_mcp_approve_tool` (`platform/tauri/codev-agent.ts`, MCP sobre HTTP com OAuth) · `llm_policy_status` e `llm_gateway_routes` (`platform/desktop/llm.ts`, `features/codev`, gateway da organização) · os 6 de `commands/codev_autonomy.rs` (`features/integration`, Multi Co-Dev fase 5) · os 6 de `commands/codev_review.rs` (`features/integration`, Multi Co-Dev fase 4 e os riscos aceites da S4a) · os 7 de `commands/codev_worktree.rs` (`features/codev`, Multi Co-Dev fase 3) · `lsp_install_plan`/`lsp_install_download` (`features/lsp`, LSP P3) · `bridge.ts` 24 e `pair.ts` 4 — desde a U2 do ADR-0004 por clientes tipados de `platform/tauri/` (`shell`, `fs`, `git`, `providers`, `agent-tasks`, `app`, `pair`), sem `invoke` cru · `features/codev.ts` 3, com sobreposição · `platform/tauri/codev-agent.ts` 16 · `platform/tauri/dictation.ts` 4 · `platform/tauri/assistant.ts` 1 · `platform/tauri/learn.ts` 8 (+ `course_prepare_status`/`course_prepare`, Learn P1; + `learn_cluster_status`/`learn_cluster_start`/`learn_cluster_delete`, Learn P3b) · `platform/tauri/extensions.ts` 2 · `features/panel` 8 · `platform/tauri/arch.ts` 7 · `features/lsp` 27 e `features/panel` 1 (`lsp_server_log`), LSP P6, e `lsp_contributions` (`features/lsp`, LSP P4) · `platform/tauri/project.ts` 4 · `features/testing` 3 da A6: `test_runners`/`test_run`/`test_history` · `features/scm` 8 da A4: `git_blame`/`git_history`/`git_show_path`/`git_compare`/`git_stash`/`git_worktree`/`git_rebase`/`git_amend` · `features/debug` 9 da A7 · `features/hood` 6 da A8: `hood_line_asm`/`hood_python_bytecode`/`measure_growth` e os já existentes `trace_execution`/`compile_pipeline`/`run_measured` · `features/ops` 6 da A9 · 5 da A10: `deps_report`/`onboard_map` (`features/codebase`), `git_diff_range` (`features/scm`), `debug_attach_targets`/`debug_attach` (`features/debug`) · `project_change_sets` (`features/scm`, RF-E08) · 5 do bloco 3: `arch_rules_load`/`arch_rules_save`/`adr_list`/`adr_accept`/`arch_rules_commit` (`platform/tauri/arch.ts`, F5.2/F5.5) · `audit_record` (`platform/tauri/audit.ts`, r23 F1) · `git_clone`/`git_clone_plan` (`features/welcome`, r23 F6) · `git_refs` (`features/scm`, r23 F3) · `git_hunks`/`git_stage_hunks` (`features/scm`, r23 F3) · `git_undo_*` (4: `features/scm`, r23 F3) · `git_predict_conflicts` (`features/scm`, r23 F3) · `git_merge`/`git_conflict_stages` (`features/scm`, r23 F3) · `git_sync_plan`/`git_sync` (`features/scm`, r23 F3) · `gh_status`/`gh_prs`/`gh_runs_for`/`gh_prs_for` (`features/scm`, r23 F3) · `test_results_record` (`features/testing`) e `test_results_for` (`features/scm`), r23 F3 · `git_commit_paths`/`git_lane_commit` (`features/scm`, r23 F3) · `protect_learn`/`secret_scan`/`secret_scan_allow` (`features/protect`, r23 F4a) e `protect_hook_plan`/`protect_hook_install` (`features/protect`, endurecimento r23) · `iac_pipeline_run`/`iac_apply_command`/`iac_state`/`iac_risks`/`iac_risk_accept`/`iac_risk_revoke` (`features/ops`, r23 F4b) · os 10 `vault_*` (`features/vault`, r23 F4c) · os 8 de `commands/deploy.rs` — `deploy_plan`/`deploy_rollout`/`deploy_secret_check` e os 5 `deploy_canary_*` (`features/deploy`, r23 F4c2 e o canary do ponto 4) e `deploy_records` (`features/deploy`, `features/scm`) · os 5 de `commands/runbook.rs` e `runbook_judge`/`runbook_runs`/`audit_export_evidence` (`features/ops`, r23 F5a) · os 11 de `commands/platform.rs` (`features/ops`, vista Platform, r23 F5b) · os 6 de `commands/metrics.rs` (`features/ops`: fontes e incidentes, NOTAS-r23 ponto 3 — métricas e, no 3(b), logs) · `project_scope_overlap` (`features/codev`, Multi Co-Dev fase 2) · `project_method_preview` (`platform/tauri/project.ts`, Board B · `project_create_from_backlog` (`platform/tauri/project.ts`, `/project` · `project_templates`/`project_new_plan`/`project_new` (`features/newproject`, New Project · `workspace_projects` (`app/workspace-projects.ts`, H2)) |
| Não consumidos pela `ui-app` | **76** (o `submit`, que avaliava no anfitrião, saiu na F4a do ADR-0008; `project_checks`, Multi Co-Dev fase 2: lido pela porta de integração da fase 4 · `run_plan`, RUN R1: a UI chega na R2) |
| Eventos distintos | **25** — `update://progress` (o download de uma actualização do IDE), `acp://event` (W4: cada actualização, hunk e pedido de permissão de um agente ACP), `worktree://progress` (cada passo de uma worktree a ser criada, do Co-Dev ou de um agente → o cartão da feature `worktrees`, fase 5b), `codev-review://event` (os passos de uma revisão Co-Dev a correr → o painel de integração), `arch://proposal` (a ferramenta `arch_propose` do agente → Studio de arquitectura), `backlog://proposal` (as ferramentas `backlog_propose`/`project_propose` das sessões de backlog → o cartão no chat do Co-Dev), `llm://token`, `llm://done`, `llm://error`, `proc-line`, `proc-exit`, `pty://exit`, `pair-status`, `pair-msg`, `codev-agent://event`, `codev-agent://approval`, `codev-agent://error`, `lsp://diagnostics`, `lsp://status`, `lsp://apply-edit`, `lsp://config`, `lsp://log`, `lsp://servers`, `lsp://limit`, `problems://check` |
| Executam processo/shell (**X**) | 30+ (estudo-run, testes, debug, devcontainers, exec/run_shell/run_path, lsp_start, lsp_approve_server, pty, dictation_start/stop) |
| Tocam segredos (**K**) | `save_key`, `keys_status`, `llm_chat`, `llm_plan`, `assistant_chat*`, `get/save_providers_config`, `codev_agent_start/send`, `codev_mcp_sign_in/sign_out` |
| Mutam git (**G**) | `git_stage/unstage/stage_all/commit/checkout/create_branch`, `git_clone`, `codev_session_*`, `codev_worktree_create/remove/commit`, `codev_review_request/integrate`, `codev_agent_close` |

## Dívida mapeada (entrada para Etapas 2–5)

1. **Fronteira IPC por tipar** — toda a invocação passa por `bridge.ts` sem
   contrato tipado por comando (Etapa 4: `platform/tauri/` + `contracts/`).
2. **105 comandos não consumidos** — a `ui-app` simula no browser; a primeira
   fatia vertical (Etapa 2) deve ligar um fluxo real ponta-a-ponta (ex.
   `load_workspace`/`board_*`).
3. **Git por duas vias** — mutações por `exec("git",…)` em vez dos `git_*`
   dedicados; convergir na Etapa 3 (preservando `Assisted-by`, âmbito-de-ficheiro
   e autor, que os `git_*` ainda não cobrem).
4. **Sobreposição `run_tests` vs `run_test`/`run_all_tests`** — consolidar.
5. **Política de aprovação no frontend (E14)** — mover para o backend na Etapa 5;
   `study_policy`/`codev_policy` já existem no backend mas por consumir.
