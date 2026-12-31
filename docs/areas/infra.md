# Infra: o painel do projecto aberto

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/infra/`, `infra_overview`, ambientes). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Sétima feature extraída: Infra (`ui-app/src/features/infra/`)

Sétima aplicação do procedimento `extract-feature` (ADR-0002, Fases 0–4 concluídas) e
o ÚLTIMO resíduo @ts-nocheck de feature. Dois motores num só pane: runtime de
contentores / dev-container / Kubernetes + environments / drift / observabilidade.
Decisão do dono: a subárvore nasce INTEIRAMENTE TIPADA (nenhum `@ts-nocheck` novo; A6
fica 8). Mesmas camadas e regra de dependências:

```
features/infra/
  domain/          types.ts, constants.ts (RTN/KCTX/ENVL/DSTY + defaultEnvs/Envx),
                   kubernetes.ts (projectContext/devcontainerJson/appEnv/k8sInfra/k8sDocs),
                   secrets.ts (urlHosts/designApps/dbSlugs/localSecrets/deriveSecrets/
                   secretCheck), environments.ts (envDeps/envStateOf/envHealthOf/
                   driftReport/commitsBetween), observability.ts (seeded/spark/obsLine/
                   buildObs — relógio injectado). PURO e TIPADO; recebe o mundo por arg.
  application/     ports.ts (State/CatalogPort/Workspace/Scm/Persist/Terminal/Nav/
                   Notifier/View/Clock) + infra-engine.ts (makeInfraEngine: orquestração
                   rtConnect/k8sConnect/dcAttach/dxDeploy/k8sScale/k8sDown/promote/
                   redeployEnv/initSecrets/envState/driftReport/… + wrappers dos
                   geradores; deps injectadas; hidratação de LS preguiçosa em closure).
  ui/              actions.ts (1 listener delegado: data-action + data-on; chave própria
                   __infraActionHandler__).
  infrastructure/  legacy-bridge.ts — ÚNICO ficheiro que toca window.*.
features/infra.ts  RESÍDUO strangler (tipado desde a U4i1 do ADR-0004; FORA da subárvore) + raiz de composição:
                   DONO do estado (ENVS/ENVX/K8S/DEVC/OBS, nada no window) e do DOM
                   (renderInfraPane base v5+decoração v6 dobradas, renderEnvsView,
                   renderObserveView, drawRemote/infraDraw, cache OBS/polling); compõe o
                   motor com os adaptadores do bridge, tem a tabela ACTIONS, e re-publica
                   os shims window.* (envPrime/envDrift/envDriftStyle; rtConnect/k8sConnect/
                   dxDeploy publicados consultam a porta desktopPorts.infra (U4h4), e dcAttach/dcDetach/
                   k8sScale/k8sDown também (ADR-0006 R5b: sessão devcontainer_session_* e kubectl
                   reais; no browser não fingem); os ambientes staging/production lêem-se e
                   promovem-se pela porta EnvCluster (desktopPorts.infra.cluster, R5c1: kubectl
                   get/apply -f - com os segredos do ambiente) e a observabilidade pela porta
                   ObsSource (desktopPorts.infra.obs, R5c2: stats/compose logs, kubectl top/logs;
                   sem séries semeadas) — ACTIONS chama window.X).
```

Governada pelas mesmas A7/A8 (está em `FEATURES`). Particularidades: (1) o domínio é
TODO tipado — interfaces locais (Design/TechSpec/KindSpec/K8sState/Secrets/…) no centro,
os `any`/casts das formas opacas do monólito confinam-se ao bridge; (2) o `#pane-infra` nasce no `boot5`
(no `app/boot-steps.ts` desde a U4j5c), que não corre no harness → `infra.golden.test.ts` reproduz esta
fixture (e o antigo shim `RP.infra`) em `provideFixtures()`; (3) o estado window-backed PERSISTE entre testes no
jsdom mas a reavaliação de `infra.ts` reassigna `window.ENVS/ENVX/K8S/…` por `bootApp`;
LS é inoperante em headless (persistência é porta de infra, não se caracteriza). Rede de
segurança em `tests/infra.golden.test.ts` (3 goldens de #pane-infra + caracterização do
motor runtime/K8s/secrets/drift/obs + 6 testes de dispatch delegado) e
`tests/infra.domain.test.ts` (domínio puro, fixture sintética de design+catálogo).

## O painel Infra do projecto aberto (`tutor_platform::infra`, `features/infra`, 2026-12-01)

Decisões do dono depois da auditoria: o painel serve Platform/DevOps/SRE e fala do PROJECTO ABERTO, não de formulários
globais (hoje o estado é um só para a app, no LS `env5`/`envx7`; «Connect socket» não liga nada; −/+ e «Delete from
cluster» mexem nos contextos reais do utilizador com um clique). Secções: Local · Ambientes · Entrega e operação · Co-Dev.
As partes do desenho do Studio (▶ da stack, ⎈ dos manifestos gerados, segredos por app do desenho) SAEM do painel (o
RUN e o deploy guiado substituem-nas; o Studio fica com os geradores) e os «Remote hosts» passam para a vista Remote.
Fases: I1 o comando e o modelo · I2 Local e Ambientes · I3 Entrega e operação · I4 Co-Dev.
- **I1 — `infra_overview(root)`** (só leitura; `commands/runbook.rs`): as ferramentas no PATH da shell de login
  (`TOOLS`), o devcontainer, os Compose (serviços e portas, `runplan::compose_services`), os manifestos por pasta
  (Kubernetes — documentos com `apiVersion`+`kind` —, Kustomize, Helm — o `Chart.yaml` é uma unidade, os templates não se
  lêem —, Delonix — só objectos `*delonix.io/*`, seja qual for o nome do ficheiro), a pasta que o deploy guiado aplica
  (`manifests` do `.dxtutor/deploy.json`, `deploy/k8s` por omissão), as pastas de IaC (`ops::iac_dirs`), os ambientes do
  `deploy.json`, os runbooks, os SLO (`period`: a feature não pode dizer a outra palavra, A8), a fonte de métricas, o que
  falta (`missing`) e os ficheiros que não se lêem (`problems`). A procura não entra em pastas escondidas nem de build/
  dependências, vai até 5 níveis e lê no máximo 400 YAML de ≤ 512 KB (medido: ~90 ms neste repositório). Na UI,
  `infra/domain/overview.ts` (`parseOverview`, `workloads`) e `infra/infrastructure/tauri.ts`; o painel usa-o na I2.
  Testes: `cargo test -p tutor-platform infra::`, `tests/infra.overview.test.ts`.
- **I2 — Local e Ambientes** (só na app desktop; no browser fica o pane antigo e os goldens não mudam). Composição no
  resíduo `features/infra.ts` (`renderProjectPane`), domínio `infra/domain/project-panel.ts`, caso de uso
  `infra/application/project-panel.ts`, vista `infra/ui/project-view.ts` (catálogo `project-messages.ts`), acções
  `infra:*` no despachante partilhado. **Local:** o RUN (`services.runner`: estado, Correr/Parar, Run log — o bloco
  `#ip-run` redesenha-se sozinho pelo `services.infra.infraRunChanged`), as ferramentas no PATH (docker/podman ligam o
  motor do terminal, como antes), o dev container (Ligar/Desligar reais), os Compose e os manifestos (abrem o ficheiro).
  **Ambientes:** staging e production (os que o deploy guiado conhece), com o que o `deploy.json` diz (Vault, IaC); o
  contexto (de `kubectl config get-contexts`, porta `desktopPorts.infra.contexts`, com o kubeconfig do deploy — o
  `ENVS.kube`) e o namespace são POR PASTA (LS `infra-targets`; a primeira vez, os que a app tinha passam para a pasta
  aberta) e passam ao `ENVX`, que o deploy e a observabilidade lêem; escolher o contexto sem namespace usa o sugerido
  (o mais usado nos manifestos do deploy, senão o nome da pasta). Cada ambiente mostra os workloads que o projecto
  declara com o que o cluster diz (`EnvCluster.read`, só leitura; um clique abre os logs e as métricas) e «Deploy…»
  (o deploy guiado). Sem −/+, «Delete from cluster», socket, KUBECONFIG, ▶/⎈ do Studio nem hosts SSH (passaram para a
  vista Remote, que os acrescenta e tira: `features/remote.ts`, guardados no mesmo `ENVS.ssh`). GOTCHA-ordem: abrir uma
  pasta só passa os alvos ao `ENVX`; o painel lê o
  projecto, os contextos e os ambientes na primeira vez que se mostra (`ensure`), no «⟳» e ao mudar um alvo — abrir
  uma pasta sem abrir o Infra não toca em nenhum cluster. Testes: `tests/infra.project.test.ts`, `tests/remote.r6c.test.ts`
  e o passo `infraProject` do auto-teste (kubeconfig temporário com um contexto falso, nunca os clusters do utilizador).
- **Organização do painel (2026-12-22):** as três secções fecham-se (`infra:sec`, LS `infra-folded`). O que o projecto TEM ocupa
  linhas; o que NÃO tem é uma linha só (`absent`: o nome, o porquê e «Propor», com o caminho no `title`), nunca um título, uma
  frase e um botão largo. O «Deploy…» só é o botão de destaque quando o ambiente tem contexto e namespace. O botão «Ops — IaC ·
  Kubernetes · Cloud» do topo só existe sem estas secções (a entrada é o «Ops» da Entrega e operação).
- **Barra lateral estreita (2026-12-23):** abaixo de 260 px (`@container infra-pane`) o detalhe de cada linha passa para baixo do
  nome, e uma linha «falta» mostra só o nome e o «Propor» (a frase fica na dica; sem «Propor», a frase continua à vista).
- **A vista de um workload (`VIEW.observe`, 2026-12-23):** textos por chave (`ui/observe-messages.ts`), os dois gráficos a toda a
  largura, e o comando que lê os logs no título deles. Sem onde ler, diz o que falta e onde se resolve.
- **I3 — Entrega e operação** (só desktop, a mesma composição): o último deploy de cada ambiente (o registo do deploy
  guiado, `services.deploy.recent()`; o painel ouve o `services.deploy.subscribe`, ligado no primeiro desenho porque o
  deploy avalia depois), as pastas de IaC, os runbooks (título, passos, `schedule`), os SLO e a fonte de métricas (do
  `infra_overview`) e os incidentes POR RESOLVER (`incident_list`, só leitura, lido com o resto no `ensure`/«⟳»; SEV-1
  primeiro — `domain/project-panel.ts::delivery`). Cada linha leva a quem faz a coisa, pelo `services.ops` (que o
  `features/ops` regista): um deploy ao deploy guiado desse ambiente, uma pasta de IaC ao Ops com ela escolhida
  (`ops.selectDir`), um runbook ao Ops com ele escolhido (`selectRunbook`), um incidente ao Platform aberto nele, «A minha
  fila» à fila do Platform. O que falta diz-se em cada grupo (sem pastas `.tf`, sem `runbooks/*.md`, sem `slo.json`, sem
  fonte de métricas). A fila NÃO se conta no painel (o `queue_items` chama o `gh` e o `git log`): só se abre. Nada aqui
  muda alguma coisa. Testes: `tests/infra.project.test.ts` e o passo `infraProject` do auto-teste.
- **I4 — Co-Dev** (só desktop, com o Co-Dev carregado — `codevAsk.available()`): um «✦» onde há algo para perguntar —
  o RUN que saiu mal (o comando, o código e o excerto do Run log: `services.runner.excerpt()`, `runner/domain/log.ts::
  excerpt`), cada ambiente com alvo (aceso quando um workload caiu, não está pronto ou o cluster não respondeu), cada
  workload que caiu (o botão vive dentro da linha que abre os logs: o handler faz `c.stop()`) — e «✦ Propose …» por
  baixo do que falta (`infra/domain/codev.ts::proposals`: devcontainer, Compose, manifestos na pasta do deploy,
  `.dxtutor/deploy.json`, runbooks, `slo.json`; a fonte de métricas não, precisa do URL), mais a secção «Co-Dev» com
  «✦ Rever a infraestrutura». O contexto é texto de máquina do domínio (`overviewText`, `envText`, `workloadText`,
  `runText`); o caso de uso `infra/application/codev-assist.ts` pede pelo `codev.ask` partilhado: perguntar é `explain`
  e segue logo, propor é `change` e fica no compositor (o que o Co-Dev escrever é revisto no editor). Os pedidos dizem
  sempre para não mudar o cluster (o Co-Dev lê-o pela ferramenta `ide`, `kube.state`). GOTCHA-A8: o catálogo dos
  pedidos vive em `features/infra-codev-messages.ts`, FORA da subárvore, porque o do SLO nomeia o campo `window` do
  `slo.json`. Testes: `tests/infra.codev.test.ts` e o passo `infraProject` do auto-teste (o pedido é apanhado: nenhum
  modelo corre).
- **O socket do runtime (2026-12-22):** o caminho por omissão é o do Linux (`/var/run/docker.sock`), que o Docker Desktop
  do macOS não cria sempre. Se não responde, o `rtConnect` pergunta à CLI onde está (`domain/runtime-socket.ts`: o contexto
  do `docker`, a máquina ou o `info` do `podman`) e escreve-o no campo; um caminho escrito pela pessoa nunca se troca. O
  auto-teste dá o `DOCKER_HOST` e os plugins do `docker` ao HOME da corrida; o `containers`, o `devcontainer` e o `observe`
  falham se o Docker responde e a app não o usa. Uma lista pede-se
  com `rowFormat(rt)`, nunca com `--format json` (o Docker antes do 23 não o conhece). Testes: `tests/infra.runtime-socket.test.ts`.

**A página Ambientes (2026-12-23):** `renderEnvsView` (`features/infra.ts`), textos em `infra/ui/envs-messages.ts` (en e pt-AO).
Os três cartões passam para a linha de baixo quando não cabem; o ambiente escolhido tem a borda acesa e não mostra o
«Escolher». Prova-a `tests/infra.envs-page.test.ts`.
