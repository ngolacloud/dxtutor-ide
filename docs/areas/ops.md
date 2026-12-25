# Ops e Platform: IaC, Vault, deploy guiado, runbooks, incidentes, métricas e logs

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`tutor_eval::iac`, `tutor_platform`, `features/ops`/`vault`/`deploy`). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Pipeline de IaC, plano revisto, drift e estado (r23 F4b, `tutor_eval::iac`, `features/ops`)

**A página (2026-12-23):** cada parte é um título e o seu conteúdo, separadas por uma linha, sem caixas dentro de caixas; uma linha por CLI de
cloud; a lista do que o pipeline corre está recolhida em «What it runs». O Platform segue a mesma forma: a fila e os incidentes são uma lista só, com a urgência num ponto e as acções
à direita; a cronologia de um incidente vem antes dos botões que lhe juntam provas.

O separador IaC do Ops tem Pipeline · Plano · Segurança e política · Drift · Estado. As regras vivem no Rust
(`crates/tutor-eval/src/iac.rs`, ferramentas pela fábrica `shellenv::command` que o `commands/iac.rs` injecta):
- **Etapas:** init → fmt → validate → regras internas (`iacfind`) → tflint → checkov → trivy → segredos guardados no
  estado (`state pull`, só os nomes) → plan → drift → conftest (se houver `policy/`) → infracost. Cada uma `ok`/`failed`/
  `not_installed` (com a dica; NUNCA verde)/`not_connected` (infracost sem chave)/`skipped`; evento `iac://stage`.
- **Uma etapa falhada bloqueia o apply, no Rust:** o plano fica em `app_local_data_dir/iac-plans/<sha256>.bin` (0600, um
  dia) com o hash da configuração; `iac_apply_command` só devolve `… apply -input=false <esse ficheiro>` se a corrida não
  bloqueou, o ficheiro é o revisto e a configuração não mudou. A UI aprova, audita, corre num terminal e audita o código
  de saída. O antigo `iacApply` (que re-planeava: `plan -out=tfplan && apply tfplan`) saiu.
- **Achados com chave estável** (fonte, regra, ficheiro e o texto da linha ou o recurso): aceitar o risco pede motivo,
  dura 30 dias (migração 10 do Project, `iac_accepted`) e vai primeiro para o registo de auditoria (`iac_risk_accept`, no
  Rust); revogar expira-o. O drift ignorado usa o mesmo mecanismo (`drift:<dir>:<endereço>`).
- **Drift:** verificado de 6 em 6 horas enquanto a pasta está aberta (e à mão); reverter = pipeline dirigido
  (`-target`); escrever no código = Co-Dev; quem o mudou = «not connected» (precisa de uma fonte como o CloudTrail).
- **Estado:** endereços, ids, backend, serial, lock e cópia (só no backend local); force-unlock aprovado; `moved` e
  `import` são rascunhos que o Co-Dev escreve nos `.tf`. O editor nunca abre um `.tfstate` (o carregador do workspace
  salta-o, `read_text_file`/`write_text_file`/`write_file` recusam-no, o `openPath` avisa).
- O plano ganhou módulo, motivo do replace, atributos que o forçam, raio de impacto (do `configuration` do `show -json`),
  argumentos write-only e custo (infracost). O raio de impacto entra nos módulos (ADR-0013 S6.4, medido com o `tofu`
  real): o argumento de um `module_calls` liga ao `var.<nome>` lá dentro, e o `count`/`for_each` contam (vêm em
  `count_expression`/`for_each_expression`, que se perdiam também na raiz); sem as expressões (os `locals` não vêm no
  plano), o módulo conta como um todo.
- **O infracost nunca é interactivo** (o 2.x sem credenciais abre um login no browser, ou um código de dispositivo, e
  espera): sem chave (`INFRACOST_API_KEY`/…, o `token.json` do `infracost auth login` ou o `api_key` do `credentials.yml`
  do HOME que o comando recebe) a etapa é `not_connected` e o infracost NÃO corre (`infracost_signed_in`); com chave corre
  sem stdin, sem `DISPLAY`/`WAYLAND_DISPLAY`/D-Bus/`XDG_RUNTIME_DIR`/`XDG_CURRENT_DESKTOP`, `BROWSER=false`, fluxo de
  dispositivo, no seu grupo de processos, morto a um pedido de login (→ `not_connected`) ou aos 180 s (→ `failed`).
  GOTCHA (medido): o Xvfb NÃO chega — com `DISPLAY=:99` o `xdg-open` pediu ao `systemd --user` da sessão, pelo
  `$XDG_RUNTIME_DIR/bus`, e o browser abriu no ecrã real do utilizador. Correr o infracost à mão só sem essas variáveis.
- GOTCHA: o ficheiro do plano guarda os valores (segredos incluídos) — por isso 0600 e apagado ao fim de um dia; o JSON
  do plano para conftest/infracost vive numa pasta temporária apagada no fim da corrida.
- **Charts do Helm (NOTAS-r23 ponto 4):** uma pasta com `Chart.yaml` e sem `.tf` é um chart (`chart_of`/`has_tf`; com os
  dois manda o Terraform) e corre OUTRAS etapas — `lint` → `template` → `checkov` → `trivy` → `conftest` (`ORDER_HELM`);
  o `PipelineRun.kind` diz qual dos dois correu. O `helm template` é o plano que se lê (objectos e o template de cada um,
  pelo `# Source:`) e não há ficheiro de plano nem `apply`: aplicar um chart é o deploy guiado. Medido: o `trivy config`
  desenha o chart ele mesmo e aponta a linha real do template (argumentos iguais aos do Terraform); o `checkov
  --framework helm` desenha para uma pasta sua e devolve `/<chart>/templates/…` com as linhas do desenho (o prefixo
  tira-se, `fix_chart_paths`); o `conftest` recebe o YAML desenhado, não o chart; o `helm lint` lê-se da saída
  (`parse_helm_lint`: `[ERROR]`/`[WARNING]` com as linhas indentadas a seguir no mesmo achado, `[INFO]` não é achado) e o
  código de saída dele não é de fiar. Um `template` que falha bloqueia e deixa os scanners `skipped`; dependências não
  vendoradas dão a dica `helm dependency build`.
- **Terragrunt (ADR-0015 O5, `tutor_eval::terragrunt`):** uma pasta com um `terragrunt.hcl` que tem `include`, um
  `terraform { source }` ou `.tf` ao lado é uma UNIDADE (`is_unit`; o pai que os outros só incluem não é), e o
  `kind` da corrida é `terragrunt`. As etapas são as do Terraform, pelo `terragrunt` (`iac::tool_for`, também no `drift`,
  no `state` e no `ops::iac_plan`); sem ele instalado a corrida bloqueia e diz como instalar, NUNCA corre o `tofu` sozinho
  (ignorava os inputs e o estado da unidade). O `fmt` é o `hcl fmt --check --file terragrunt.hcl` mais o `tofu fmt` dos
  `.tf` da pasta; sem `.tf`, o tflint, o checkov e o trivy ficam `skipped` (o módulo verifica-se na pasta dele). O bucket
  do estado nunca se cria (`TG_BACKEND_BOOTSTRAP=false`). O hash da configuração cobre todos os `.tf` e `.hcl` do projecto
  (a unidade herda de fora da pasta) e lê-se DEPOIS do `init`, que escreve o ficheiro de lock. O estado local e o lock dele
  estão na cópia em `.terragrunt-cache` (`work_home`). A revisão de um PR não corre o Terragrunt (`run_cmd` e hooks executam
  o que o PR escreveu): a verificação fica `not_connected` e di-lo. Provado com um `terragrunt` falso, escrito pela
  documentação; o real está na checklist do ADR.
  GOTCHA-pastas: `ops::iac_dirs` é a lista do PIPELINE (charts incluídos; é a dela que o painel Infra faz linhas) e
  `ops::tf_dirs` é só o Terraform — quem pergunta por `.tf` usa o segundo (o portão de drift do deploy: um chart não tem
  estado, e com o `iac_dirs` um projecto só com chart ficava «não ligado» e BLOQUEAVA a produção).
- Testes: `cargo test -p tutor-eval --lib -- iac:: terragrunt` (parsers dos scanners, raio de impacto, e um pipeline real com o `tofu`:
  apply do ficheiro revisto, bloqueio, aceitação, segredo no estado; `real_pipeline_with_a_helm_chart` e
  `a_chart_that_does_not_render_fails` com um chart real), `cargo test -p tutor-board accepted_risks`,
  `tests/ops.test.ts` e o passo `iac` do auto-teste.

## Keychain e Vault (r23 F4c1, `crates/tutor-platform`, `ui-app/src/features/vault/`)

O token do Vault e as chaves de API dos modelos vivem no keychain do sistema (`tutor_protect::keychain`, reexportado
como `tutor_platform::keychain`; está no `tutor-protect` porque o `tutor-llm` também o usa; crate
`keyring` 3 com o Secret Service sobre D-Bus — precisa de `libdbus-1-dev` para compilar e de um GNOME Keyring/KWallet a
correr). Nenhum comando os devolve à UI. Regras (no Rust, com testes):
- **Entrar:** OIDC (`auth_url` → o Rust abre o browser → volta a `127.0.0.1:8250/oidc/callback`, o mesmo do CLI do
  Vault; o papel tem de o ter em `allowed_redirect_uris`) ou um token colado (verificado com `lookup-self`). Os dois vão
  para o keychain (conta `vault:<addr>#<namespace>`). Sair revoga e apaga.
- **Ambientes pelo caminho:** um segmento `local`/`dev`, `staging`/`qa`, `production`/`prod` diz o ambiente. Os
  metadados KV saem para todos (versões, datas, custom metadata); os NOMES das chaves só para `local`; os VALORES só
  para `local` (`vault_reveal_local`, auditado no Rust antes de ler, legível 20 s por `vault_reveal_read`, depois
  esquecido; o valor entra na redacção). Um caminho sem ambiente é tratado como não-local.
- **Mudar um valor** é no terminal: `vault kv patch -mount=… caminho chave=-` lê o stdin. O `pty_spawn` ganhou
  `vault: {addr, namespace?, lease?}`: o Rust põe `VAULT_ADDR`/`VAULT_NAMESPACE`/`VAULT_TOKEN` no ambiente (o token
  nunca atravessa o IPC) e aprende-o para a máscara do terminal.
- **Credenciais dinâmicas** (`<mount>/creds/<role>`): a UI recebe o lease (id, TTL, nomes dos campos); os valores
  ficam no backend até um terminal aberto com o lease os receber como `VAULT_DYN_*`; o lease é revogado quando esse
  terminal acaba (evento `vault://lease-revoked`) ou à mão.
- **Chaves dos modelos:** `keys.rs` guarda em `llm:<provider>`; uma chave ainda no `keys.json` passa para o keychain na
  primeira leitura (e sai do ficheiro). Sem keychain, fica no `keys.json` (0600), como antes. O mesmo para o
  `~/.config/dxtutor/providers.json` do assistente e do TUI (`tutor_llm::chat::load_config`/`save_config`, mesmas contas
  `llm:claude`/`llm:codex`/`llm:gemini`): uma chave no ficheiro passa para o keychain sem substituir uma que lá esteja,
  gravar põe-nas no keychain (uma apagada sai dele) e o ficheiro fica sem chaves.
- GOTCHA-keychain: o serviço é `dxtutor`, ou `DXTUTOR_KEYCHAIN_SERVICE` — o auto-teste usa um seu (o HOME temporário
  não isola o keychain, que é da sessão D-Bus): o `selftest.sh` dá `dxtutor-selftest-<corrida>` e esvazia-o no fim
  (`selftest-store.py clear-keychain`, que recusa outro nome). Com um serviço próprio também tem de ter o seu
  `providers.json` (`DXTUTOR_PROVIDERS_CONFIG`): senão uma chave no ficheiro da pessoa passava para o serviço da corrida
  e saía do ficheiro, e perdia-se com ele. GOTCHA-dev: `vault server -dev` escreve `~/.vault-token`; os testes
  correm-no com um HOME temporário.
- Testes: `cargo test -p tutor-platform` (keychain real com serviço próprio; Vault real em modo dev: token, metadados,
  recusa de produção/staging, revelar local, renovar, sair; OIDC e credenciais dinâmicas com um servidor falso),
  `cargo test -p dxtutor-ide keys`, `tests/vault.test.ts` e o passo `vault` do auto-teste.

## Deploy guiado (r23 F4c2, `tutor_platform::deploy`, `ui-app/src/features/deploy/`)

Staging e produção só se mudam pelo deploy guiado: o «Promote» e o «Redeploy» do Infra abrem-no (`services.deploy`).
Oito passos — Destino, Identidade, Segredos, Verificações, Estratégia, Aprovar, Rollout, Registo. Regras (no Rust):
- **Segredos só pelo Vault** (decisão do dono, 2026-11-26): os `Secret` do `deploy/k8s` NÃO são aplicados — o cluster
  lê-os do Vault (Vault Secrets Operator). O Infra já não aceita valores de staging/produção (as colunas dizem
  «Vault»); a verificação vê só nomes (`kubectl get secret … -o name`) e metadados do Vault.
- **O que bloqueia** (`deploy::blockers`): uma verificação falhada sempre; em produção, «not installed»/«not
  connected» também, salvo excepção com motivo — nunca para o segundo aprovador nem para staging (`NOT_WAIVABLE`: sem
  `gh` ou sem PR aprovado, a produção fica fechada). O rollout verifica outra vez (excepções, HEAD, manifestos, plano com
  ≤ 30 min). Produção: motivo e `production` escrito (verificados no Rust) e um **segundo aprovador** = PR fundido com
  o commit aprovado por outra pessoa (`gh`).
- Verificações: version (HEAD limpo), sbom (syft), signature (cosign + política em `.dxtutor/deploy.json`), vulns
  (trivy/grype), secrets, secret-check (abaixo), drift (IaC do
  ambiente: `iac::drift`), admission (`apply --dry-run=server`), slo («not connected»), window (janelas UTC), migrations,
  staging (produção: saudável e com esta versão) e approver.
- **`secret-check`** (`deploy/secret_check.rs`, ADR-0015 O6b): montar o plano nunca a corre, porque cria um Job no cluster. A
  pessoa aprova os comandos do plano (`secretCheck`), o `deploy_secret_check` audita antes e com o resultado, e o plano volta
  com a resposta. O que não correu é «not connected» com o motivo, nunca verde nem falhado. Mudar a imagem é mudar o digest
  no `IMAGE`. Provas: `cargo test -p tutor-platform secret_check`, o passo `deploy` do auto-teste e o e2e `deploy-secrets`.
- **A imagem do `dx-secret-check`** (`crates/tutor-secret-check`, `secret-check/`, O6a): nunca diz um valor nem um bocado
  dele, nem numa pergunta ao DNS. Mudar o relatório para quem o lê sobe o `PROTOCOL`; mudar o programa sobe a versão do
  crate. Provas: `cargo test -p tutor-secret-check` e `secret-check/smoke.sh IMAGEM`. Publica-se só por tag, com o OK do dono.
- Rollout (rolling, ou o canary e o blue-green abaixo): namespace, `apply -f -` sem os Secrets, anotação
  `dxtutor.io/version`, `rollout status`; linhas pelo `deploy://output`. Auditado antes e com o resultado; registo na
  base do Project (migração 11, `deploys`), que alimenta a coluna «environments» do ciclo de vida do commit (F3).
- Testes: `cargo test -p tutor-platform deploy` (kubectl e gh falsos por scripts, repositório git real),
  `cargo test -p tutor-board deploy_records`, `tests/deploy.test.ts`, `tests/infra.r5c1.test.ts` e o passo `deploy` do
  auto-teste (kubeconfig temporário vazio: nunca os clusters do utilizador).

### Canary por pods (NOTAS-r23 ponto 4, `tutor_platform::deploy::canary`)

O passo «Estratégia» a sério. Sem service mesh (nem Argo Rollouts nem Flagger: seriam dependências novas no cluster), o
Kubernetes simples só divide por NÚMERO DE PODS — um Deployment à parte `<nome>-dxt-canary` com os mesmos rótulos de
pod, atrás do Service que já serve o workload. Regras, todas no Rust:
- **A fatia é a alcançada, nunca a pedida** (1 pod ao lado de 3 são 25%, e é isso que se diz); tem de ficar ABAIXO de
  metade dos pods (`MAX_SHARE`), por isso com um só pod estável não há canary. Fatias oferecidas: 10, 25, 50%.
- **O estável não é tocado:** começar só aplica o canary, por isso abortar não repõe nada (`remove`: apaga e acabou, sem
  `undo`). Promover é o rollout normal e só depois o canary sai; se o rollout FALHAR o canary fica (está a servir a sua
  fatia). A UI nunca compõe um comando: o `plan` e o `analyse` dão-lhos (`abort_commands` incluído).
- **Recusas com motivo** (`Refusal`): `no-stable`, `no-service`, `share-too-big`, `other-namespace`, `name-taken`,
  `bad-manifest`. O que não é Deployment (ConfigMap, Ingress) só sai na promoção.
- **A análise é um conselho:** pods (prontos, reinícios) e a taxa de erro do canary só se o projecto declarar
  `canaryErrors`/`canaryTotal` no `.dxtutor/slo.json` — senão lê o serviço todo e DIZ que é o serviço todo. Em produção
  um ponto sem dados prende a promoção (excepção com motivo); em staging avisa. `may_promote` decide.
- **O cluster é a verdade:** encontram-se pelo rótulo `dxtutor.io/canary=<12 hex da versão>` (sobrevive a fechar a IDE).
  Começar/promover/abortar: diálogo partilhado + auditoria antes e com o resultado.
- **As excepções contam também ao começar** (2026-12-21): o plano do canary lê-se com o deploy bloqueado (`deploy::kept`,
  só mostra) e o `_start` passa pela porta com as excepções dadas, que ficam no diálogo e na auditoria. Antes ignorava-as:
  em produção, com uma verificação dispensada, não se conseguia começar um canary.
- GOTCHA-ETXTBSY (medido aqui, 1 em ~10 corridas de `cargo test -p tutor-platform`): num binário de teste com várias
  threads, escrever um executável falso e correr-se logo dá «Text file busy» — o `fork` de outra thread herda o
  descritor de escrita ainda aberto e o `execve` recusa enquanto esse filho viver. Todo o programa falso dos testes
  do workspace se escreve com o `tutor_testkit::write_exec` — crate `crates/tutor-testkit`, só `[dev-dependencies]`
  (nada dele entra na app): escreve o corpo num ficheiro temporário e manda o `cp` criar o destino, para que este
  processo nunca tenha um descritor de escrita aberto para o ficheiro que vai correr (um `rename` ou uma ligação dura
  não servem: trazem o inode do temporário, e o descritor com ele). Nunca `fs::write` + `chmod` para um falso.
- Comandos: `deploy_canary_plan`/`_start`/`_status`/`_promote`/`_abort` (367). Testes: `cargo test -p tutor-platform
  deploy::canary` (cluster falso: a aceitação de 1 pod em 4, cada recusa, o veredicto, o abort), `tests/deploy.test.ts`
  e o passo `deploy` do auto-teste (sem cluster: o plano bloqueado, começar recusado SEM auditoria, promover recusado
  por não haver canary, e o abort auditado antes de tentar).

### Blue-green (ADR-0015, `tutor_platform::deploy::green`)

A versão nova inteira num Deployment à parte (`<nome>-dxt-green`, com os pods que o blue tem agora), igual ao manifesto
salvo UM rótulo dos pods: um que todos os Services em frente do workload seleccionam, com outro valor (`<valor>-dxt-green`).
Sem tráfego até o humano o mandar, e o tráfego muda por um campo do selector. Regras, todas no Rust:
- **Mandar o tráfego** (`may_switch`): todos os pods prontos e da versão do plano, sem excepção possível, e a porta do
  deploy (produção: motivo e `production`). O patch leva um `test` do valor que substitui; se um Service falha, os que já
  mudaram voltam. **Voltar atrás** não tem porta nem plano. **Deitar fora** é recusado enquanto algum Service lhe manda
  tráfego (lido dos próprios Services, não da anotação).
- **Concluir** (`Way::Green` do `roll`): `settle` — com o tráfego no green, `apply` de tudo menos os Services mudados,
  espera pelo blue, os Services voltam — e só depois o `rollout` normal (que regista) e o apagar do green. Uma falha no
  `settle` fica no registo como passo «blue side» e o tráfego fica no green.
- **Recusas** (`Refusal`): `no-stable`, `no-service`, `no-label`, `network-policy` (também quando não se lêem),
  `label-too-long`, `shared-volume`, `other-workload`, `other-namespace`, `name-taken`, `canary-running`, `bad-manifest`.
- **O cluster é a verdade:** rótulo `dxtutor.io/green=<12 hex>` e a anotação `dxtutor.io/green-switch` (validada: o que não
  são nomes do Kubernetes nunca chega a um comando).
- O plano mostra-se com o `deploy::kept` (sem veredicto: só lê); o que escreve passa pelo `check` com as excepções.
- Comandos: `commands/deploy_green.rs` (7). Testes: `cargo test -p tutor-platform deploy::green` (cluster falso que GUARDA o
  estado: a ordem prova-se), `tests/deploy.test.ts` e o passo `deploy` do auto-teste (sem cluster).

### Credenciais curtas do Vault para o cluster (NOTAS-r23 ponto 4, `tutor_platform::deploy::creds`)

Um ambiente que declara `environments.<env>.kubeCreds {mount, role}` no `.dxtutor/deploy.json` deixa de usar o
kubeconfig da pessoa: o deploy corre com um token que o motor de segredos do Kubernetes do Vault emite
(`<mount>/creds/<role>`). Regras, todas no Rust (`creds.rs`):
- **O token NUNCA vai em argv** (o `/proc/<pid>/cmdline` é legível por todos): vai num kubeconfig temporário 0600 (o do
  `tempfile`), com o cluster e o CA da pessoa (`kubectl config view --minify --flatten`, que embute um ficheiro de CA) e
  um utilizador novo com o token — a credencial dela nunca entra no ficheiro. O contexto mantém o nome. Medido: o
  `kubectl` 1.36 lê um kubeconfig em JSON.
- **O que se MOSTRA não é o que CORRE:** `Target.run_kubeconfig` (`#[serde(skip)]`: a UI não o pode pôr) é o ficheiro
  com que `kubectl()` corre; `shown_kubectl()` continua a dizer o kubeconfig da pessoa, nos comandos do plano que ela
  aprova e em cada `$ …` do rollout. Mexer aqui = usar `kube_args_run` para correr e `kube_args` para mostrar.
- **Todas as chamadas ao cluster do deploy usam a credencial**, as verificações incluídas (um `--dry-run=server` que
  passa com uma identidade e um `apply` com outra é o buraco que isto fecha) e o canary (`plan`/`start`/`remove`).
  FORA: a verificação de staging de um deploy de produção (outro cluster — o `run_kubeconfig` é limpo ao construir esse
  alvo; nunca o deixes passar por um `..target.clone()`) e as leituras de conselho do canary chamadas de fora
  (`deploy_canary_status` → `found`/`analyse`); o `found` DENTRO do `remove` corre com ela, é a mesma operação.
- **Um lease por operação, revogado no `Drop`** (e o ficheiro apagado), mesmo quando a operação falha a meio.
- **Renovado enquanto a operação corre** (ADR-0015): um rollout de vários Deployments (cada `rollout status` espera até
  180 s) pode durar mais do que o TTL. Um lease renovável é renovado por uma thread a meio do TTL (`sys/leases/renew`, o
  mesmo incremento; o token é o da pessoa, lido uma vez), mais cedo depois de uma falha; o `Drop` pára-a ANTES de revogar.
  O max TTL do papel continua a mandar: quando o Vault já não estende (`lease_duration` 0) a thread acaba. O fim do
  rollout diz quantas vezes renovou e porque falhou, se falhou. Testes: `cargo test -p tutor-platform keeper_tests`.
- **A verificação `credentials` vive no passo da Identidade** (`STEP_GATES` na UI), não nas Verificações, e **não é
  dispensável**: sem `kubeCreds` fica `skipped`; o Vault não emitir, ou o cluster recusar o token (`Unauthorized`/`401`/
  `forbidden`), é `failed` e bloqueia — cair no kubeconfig do humano em silêncio é o que isto evita. Um cluster que não
  consegue confirmar (Kubernetes antigo, sem rota) fica verde com o motivo escrito.
- Nenhum comando novo (367). Testes: `cargo test -p tutor-platform deploy` (Vault e `kubectl` falsos: o ficheiro que o
  `kubectl` recebeu, o modo 600, apagado no fim, o lease revogado, as recusas), `tests/deploy.test.ts` e o passo
  `deploy` do auto-teste (declarado sem Vault: `failed`, bloqueia, e o rollout recusado no Rust mesmo com excepção).

## Runbooks, fontes de dados e evidências (r23 F5a, `tutor_platform::runbook`/`policy`/`sources`, `features/ops`)

- **Runbooks como código** em `runbooks/*.md`: `## n. título [check|action|decision]`, um bloco de comando, `expect:`
  (entre crases ou `/regex/` verifica-se contra a saída; prosa julga-a a pessoa, com nota). Editar o ficheiro muda os
  passos. O separador Ops tem a secção Runbooks (correr passo a passo, uma execução por «New run»).
- **A regra (no Rust, `runbook::may_run`):** um `check` só corre se cada comando for só de leitura
  (`policy::read_only`: o classificador do agente `tutor_agent::permissions::assess` comando a comando, mais os verbos de
  leitura de kubectl/aws/gcloud/az/tofu/gh/helm/docker/vault/argocd/curl GET/psql SELECT; nada de `>` para ficheiros nem
  de verbos que leiam segredos — `kubectl get secret -o yaml`, `vault kv get`, `get-secret-value`…) — senão
  `not_read_only`; uma `action` só com aprovação e motivo (auditada no Rust antes) e com o ambiente do Vault só para esse
  passo; uma `decision` regista palavras. GOTCHA: o classificador do agente vê «deploy» em `kubectl get deploy` e chama-lhe
  perigoso — por isso a decisão é comando a comando, com os verbos de leitura de infra primeiro.
- Cada passo fica na base do Project (migração 12, `runbook_runs`): comando, saída mascarada, código, resultado contra a
  expectativa, quem e quando. «✦ Ask Co-Dev» comenta a saída e sugere o passo seguinte (não corre nada).
- **Fontes de dados** (`sources_status`): CI/CD pelo `gh` (só leitura); custo, métricas/logs e inventário «not connected»
  com como ligar — nunca um número estimado.
- **Evidências ISO/IEC 27001:2022** (`audit_export_evidence`, botão «Export evidence» do Ops): escreve
  `docs/audit/evidence-AAAA-MM.md` DENTRO do projecto a partir das linhas reais do registo (origem `ide`), dos deploys e
  das execuções de runbooks, por controlo (A.8.32, A.8.9, A.5.17/A.8.12, A.8.13, A.5.24–A.5.27) e as «não mapeadas»;
  gerador puro em `tutor_board::project::evidence`. A exportação vai ao registo.
- Decisões do dono (2026-11-26): incidentes são registos locais (on-call e alertas «not connected» até haver fonte);
  catálogo/scorecards, GitOps, custo e inventário adiados; F5 em duas partes (F5b: fila, revisão de PR, incidentes).
- Testes: `cargo test -p tutor-platform runbook sources`, `cargo test -p tutor-board runbook_runs`, `tests/ops.test.ts` e
  o passo `runbook` do auto-teste.

## A actividade Platform: a fila, a revisão de PR e os incidentes (r23 F5b, `tutor_platform::queue`/`review`, `features/ops`)

Vista «Platform» da feature `ops` (`VIEW.platform`, paleta «Platform: …»; serviço `application/platform-service.ts`,
vista `ui/platform-view.ts`, acções `pf:*` no despachante partilhado):
- **A minha fila** (`queue_items`): itens calculados do estado real — revisões pedidas pelo `gh`
  (`review-requested:@me`) com a regra do CODEOWNERS, achados de IaC bloqueantes em `.tf` que a pessoa mudou nos últimos
  90 dias (`git log --author` + `iacfind`, menos os riscos aceites), runbooks com `schedule:` sem execução completa no
  prazo, incidentes que comanda, o seu último deploy falhado num ambiente. Cada item diz porque é seu e tem UMA acção. Só
  passa a «feito» quando `queue_verify` o prova contra o estado (gravado com a prova); «passar» exige destinatário e
  motivo (vista Team, auditado). «Medido neste workspace» = só contagens locais. O on-call fica «not connected».
- **Revisão de PR de infra** (`pr_infra_review`): o diff (mascarado) e «Before you merge» — ci (`statusCheckRollup`),
  plan/policy/cost (o pipeline de IaC numa worktree temporária da cabeça do PR, `git fetch origin pull/N/head`, removida
  no fim), window, rollback (migrações), incidentes locais semelhantes, capacity/error budget/on-call «not connected»;
  cada uma com a fonte. `pr_review_submit`: o PR tem de ser o revisto (mesma cabeça); aprovar com uma verificação a
  falhar exige motivo (no Rust), que vai para o PR; auditado antes e com o resultado.
  **Comentários do Co-Dev nas linhas (P6 do ADR-0014, `ops/domain/pr-comments.ts`):** o diff vai numerado ao modelo em
  uso por `codevAsk.answer` (fora da conversa; sem modelo, a pergunta vai ao chat) e a resposta em JSON casa-se com as
  linhas: cada comentário por baixo da sua, e um cuja linha não está no diff fica à parte, nunca noutra. Nada se publica
  sem a pessoa o incluir (`keep`). **P6b:** os incluídos vão para as linhas do PR num só pedido
  (`gh api …/pulls/N/reviews`, preso ao commit revisto: publica-se tudo ou nada), também ao aprovar; os que não têm linha
  no diff vão no texto. O pedido inteiro está na aprovação (`shownCommand`) e é o que o `review::submission` monta: muda um,
  muda o outro. Teste: `tests/ops.pr-comments.test.ts`.
- **Incidentes locais** (migração 13: `incidents`, `incident_events`, `queue_events`; decisão §5 Q9): abrir (INC-n),
  evidência, verificações feitas e NÃO feitas (com porquê), mitigar, resolver (com resumo), «a causa principal estava
  certa?» (uma vez; precisão do Co-Dev). A confiança nunca passa de «low» sem uma fonte de métricas. O Co-Dev ordena
  causas (proposta) e escreve o rascunho do postmortem em `docs/postmortems/INC-n.md` (proposta no editor).
- GOTCHA: as leituras (fila, lista, um incidente, a revisão) não se bloqueiam umas às outras — abrir um incidente
  enquanto a lista carrega era ignorado; só as acções que mudam algo vão uma de cada vez.
- Testes: `cargo test -p tutor-platform queue review`, `cargo test -p tutor-board incidents`, `tests/platform.test.ts` e
  o passo `platform` do auto-teste.

## Fonte de métricas (NOTAS-r23 ponto 3, `tutor_platform::metrics`)

O Prometheus do projecto, só lido (`GET /api/v1/…`). Desbloqueia o portão `slo` do deploy, as verificações `capacity` e
`error-budget` da revisão de PR e a confiança dos incidentes (decisões do dono, 2026-11-26):
- **Configuração no projecto:** `.dxtutor/metrics.json` (`prometheus.url` e `auth`: `none`, `keychain` — o token em
  `metrics:<url>`, posto pelo Ops com `metrics_token_set` —, ou `vault` — `addr`/`mount`/`path`/`field`, lido no backend por
  `vault::credential`; nenhum comando o devolve e entra na redacção) e `.dxtutor/slo.json` (por serviço: `objective` em
  percentagem, `window`, `errors` e `total` em PromQL com `$window`, `deployments`).
- **Autenticação básica** (ADR-0015, para um Prometheus/Loki atrás de um proxy): `keychain` e `vault` aceitam um
  `username` opcional; com ele o mesmo segredo é a palavra-passe e vai `Authorization: Basic` (RFC 7617: sem `:` nem
  caracteres de controlo no nome, verificado antes de qualquer pedido); o par codificado entra na redacção. Sem
  `username`, tudo como antes (um ficheiro antigo lê-se e grava-se byte a byte). Provado contra um Prometheus 3.16 real
  com `--web.config.file` (`cargo test -p tutor-platform metrics`).
- **Orçamento:** `1 − taxa_de_erro ÷ (1 − objectivo)` na janela; a queima é a taxa da última hora sobre a permitida. Sem
  pedidos, nenhum número (`remaining: null`, «no requests»). Capacidade = pedidos ÷ alocável do kube-state-metrics
  (`capacity.maxPercent`, 85 por omissão); sem essas séries diz que não o encontra.
- **Deploy:** orçamento gasto → produção `failed`, mas DISPENSÁVEL com motivo (`FAILED_WAIVABLE`, a única falha que se
  dispensa); staging → `warning` (estado novo: amarelo, nunca bloqueia). Consulta falhada ou sem pedidos → «not connected».
- **Incidentes:** «Check metrics» (`incident_metrics_check`) regista na cronologia, como verificação feita, a taxa de erro
  de cada SLO na hora antes da abertura e desde 15 min antes dela; com o Prometheus a responder a confiança deixa de estar
  presa em «low».
- GOTCHA-A8: o código da subárvore de uma feature não pode dizer `window` (nem em texto): o orçamento sai como `period`.
- Testes: `cargo test -p tutor-platform metrics` (um Prometheus real quando está no PATH: as consultas inválidas à própria
  API são os erros), `deploy::tests::the_slo_gate_and_its_waiver`, `review::…capacity_and_error_budget_from_metrics`,
  `tests/ops.test.ts`, `tests/platform.test.ts` e o passo `metrics` do auto-teste (Prometheus e Vault dev do runner).

## Fonte de logs (NOTAS-r23 ponto 3(b), `tutor_platform::logs`)

O Loki do projecto, só lido (`GET /loki/api/v1/…`), para a cronologia de um incidente e para o Ops:
- **Configuração:** o campo `loki` do MESMO `.dxtutor/metrics.json` (URL + `auth` `none`/`keychain`/`vault`, o cliente e
  o token da fonte de métricas; a conta do keychain é o URL, por isso o `metrics_token_set` serve os dois).
- **Que streams são de um serviço di-lo o projecto:** no `.dxtutor/slo.json`, ao lado do SLO, `logs` (selector LogQL,
  p.ex. `{app="web"}`; o `load_slos` recusa um que não comece por `{`) e, opcional, `logErrors` (o filtro de linha de um
  erro). **Nada é adivinhado:** um serviço sem selector é reportado como não verificado, com o porquê; sem `logErrors`
  conta-se TODA a linha e a frase di-lo.
- **Incidente:** `incident_logs_check` põe na cronologia, como verificações feitas, quantas linhas cada serviço registou
  na hora antes da abertura e desde 15 min antes dela, as últimas 3 linhas e quais os serviços sem selector.
- **Segredos:** cada linha de log passa pela redacção (`tutor_protect`) e é cortada aos 200 caracteres, numa linha só —
  um log é o sítio mais provável para um segredo aparecer. O token nunca chega à UI.
- **UI:** a fonte `logs` nas Fontes de dados (o `obs` passou a ser só «Métricas») e a secção «Loki» do Ops
  (`features/ops`: `domain/logs.ts`, `logs_status`), com «Check logs» no painel do incidente.
- GOTCHA-A8: o código da subárvore da feature não pode dizer `window` — a janela de contagem é «a última hora»/`period`.
- **GOTCHA-buildinfo (medido no Loki 3.7.11, 2026-12-02):** ao contrário do Prometheus (3.16.0: `{"status":"success",
  "data":{…}}`), o Loki responde ao `/loki/api/v1/status/buildinfo` com o objecto NU — sem o envelope `{status, data}`
  que a API de consultas dele usa. Lê-se pelo `Api::get_body` (o corpo como vem) e aceitam-se as duas formas (um gateway
  à frente pode embrulhar); lido pelo `Api::get`, QUALQUER Loki a sério aparecia como «não ligado». O Loki falso dos
  testes dizia o envelope — foi essa suposição que o servidor real desmentiu.
- Testes: `cargo test -p tutor-platform logs::` (Loki falso: as consultas enviadas, a ordem das linhas, o segredo que
  não sai, o selector recusado, o Loki que não responde), `tests/ops.test.ts`, `tests/platform.test.ts` e o passo `logs`
  do auto-teste (com `DXTUTOR_SELFTEST_LOKI` lê a sério — provado a 2026-12-02 contra o Loki 3.7.11: versão, 148
  linhas da última hora e a cronologia do incidente; sem ele prova que um endereço que não serve `/loki/api/v1` nunca
  é dado como ligado).
