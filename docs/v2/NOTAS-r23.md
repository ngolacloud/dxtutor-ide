# Notas das fases r23

Notas de fecho de cada fase da r23, em português: o que mudou, como foi verificado, que decisões ficam para rever e
que limitações ficam. O registo técnico (em inglês, com os ficheiros) está em `docs/v2/AUDIT-r23.md`.

## F4a — protecção de dados (no `develop` em `52bd720`)

**O que mudou**
- **Redacção antes de qualquer pedido a um modelo:** o agente do Co-Dev, o chat, o tutor e o `llm.rs` passam todos
  pelo filtro. O filtro conhece os padrões de segredos e os valores dos `.env` da pasta aberta. A barra de estado
  mostra quantos segredos já saíram dos pedidos, e cada pedido que perdeu algum fica no registo de auditoria.
- **Secret scan no backend antes de cada commit da app:** o pane, o Ctrl+Enter, o quadro, o amend, o merge, o
  Composer, as lanes, as regras de arquitectura e o bash do agente. Usa o gitleaks se estiver instalado; sem ele,
  aplica as regras próprias e recusa ficheiros como `.env`, `.tfstate` e chaves. No diálogo de aprovação os achados
  aparecem mascarados; para avançar é preciso um motivo, e esse motivo fica auditado.
- **Máscara de segredos** na saída do terminal e do depurador.
- **Achados `.tf` no Problems e no editor**, ao gravar.

**Verificação:** auto-teste desktop com 63 passos sem falhas (`password = var.x` dá erro na linha 7; o commit com
`postgres://u:p@h` é bloqueado e passa uma vez com motivo; o terminal mostra `postgres://app:••••@db/app`); os
critérios de aceitação também como testes unitários; 1113 testes da UI, `arch:check` e 31 e2e.

**Decisões para rever:** o crate novo `tutor-protect`; a redacção saiu do `tutor-agent`, que a reexporta pelo mesmo
caminho; o `tutor-eval` passou a depender do `regex`.

**Limitações:**
- Um commit feito à mão no teu terminal não passa pelo scan (não instalo hooks de git no teu repositório). Desde o
  endurecimento: passa, se instalares o hook de pre-commit pela paleta (ver a secção 3, mais abaixo).
- O terminal mascara pedaço a pedaço: um segredo partido entre duas leituras pode passar.
- O cabeçalho «Executing task» das tarefas mostra o comando tal como foi escrito, porque vem da própria UI.

## F4b — pipeline de IaC, plano revisto, drift e estado (no `develop` em `dce9710`)

**O que mudou** — a secção IaC do Ops tem cinco separadores:
- **Pipeline:** init, fmt, validate, regras internas, tflint, checkov, trivy, segredos guardados no estado, plan,
  drift, conftest e infracost, à medida que correm. Uma ferramenta em falta aparece como «not installed» com o
  comando para a instalar, nunca a verde. Uma etapa que falha bloqueia o apply, e a regra está no Rust.
- **Apply:** aplica o ficheiro do plano que leste, não um plano novo. O backend guarda o plano com o hash do ficheiro
  e da configuração e recusa-o se a corrida bloqueou, se o ficheiro é outro, se os `.tf` mudaram depois ou se tem
  mais de um dia. Depois de aprovado, corre num terminal e o código de saída vai para o registo de auditoria. Saiu o
  comando antigo, que fazia `plan -out=tfplan && apply tfplan` e voltava a planear.
- **Plano:** por recurso, o módulo, o motivo e os atributos de um replace, o raio de impacto, os argumentos
  write-only e o custo (quando o infracost existir).
- **Segurança e política:** os achados de todas as etapas. «Aceitar o risco» pede motivo, dura 30 dias, fica na
  base do Project (migração 10) e passa primeiro pelo registo de auditoria, no Rust. «Corrigir no editor» pede a
  correcção ao Co-Dev.
- **Drift:** verificado de 6 em 6 horas com a pasta aberta, e à mão. Reverter corre um pipeline só para esse
  recurso; «escrever no código» vai para o Co-Dev; ignorar pede motivo e dura 30 dias. «Quem mudou» diz «not
  connected» (precisa de uma fonte de auditoria da cloud).
- **Estado:** só endereços e ids, o backend, o serial, o bloqueio e a cópia anterior. O desbloqueio forçado pede
  aprovação e o nome da pasta escrito; `moved` e `import` são rascunhos que o Co-Dev escreve nos `.tf`. O editor
  nunca abre, lê nem grava um `.tfstate`.
- 6 comandos novos: de 262 para 268.

**Verificação:**
- Auto-teste desktop: 64 passos, zero erros. No passo `iac`, com o `tofu` real: os scanners em falta dizem «not
  installed» com a dica; o apply do ficheiro revisto corre num terminal e sai com 0; o estado mostra os dois recursos
  com ids; um segredo no código bloqueia o apply no Rust e, aceite o risco, a corrida seguinte passa e a aceitação
  aparece no registo de auditoria; o `.tfstate` é recusado.
- Testes Rust do `tutor-eval`, `tutor-board`, `tutor-protect` e `dxtutor-ide`, incluindo um pipeline real com o
  `tofu`; `fmt` limpo.
- UI: 1120 testes, 31 e2e, `arch:check` e métricas; nenhum aviso de lint novo. A primeira passagem teve timeouts de
  15 s por carga da máquina (~24, outras sessões); voltou a correr e passou toda.

**Decisões para rever:**
- O e2e `ops.e2e.ts` foi reescrito: fixava o apply que voltava a planear, o defeito que o brief manda corrigir.
  Agora prova o pipeline bloqueado, a aceitação do risco com motivo, o pipeline verde e o apply do ficheiro revisto.
- O formato e o drift também bloqueiam o apply: um ficheiro por formatar falha o `fmt`; um drift por resolver
  bloqueia até ser revertido, escrito no código ou ignorado com motivo.

**Limitações:**
- Só o `tofu` está instalado: tflint, checkov, trivy, conftest e infracost só foram testados como «not installed» na
  app real e pelos seus JSON nos testes unitários.
- O ficheiro do plano contém os valores, segredos incluídos (o `tofu` grava-os assim): fica com 0600 na pasta de
  dados da app e é apagado ao fim de um dia.
- O raio de impacto pára num módulo como um todo; não segue as variáveis lá dentro.
- Terragrunt, Helm e o separador «Golden paths» ficam fora da F4b.

## F4c1 — keychain e Vault

**O que mudou**
- **Crate novo `tutor-platform`** (sem Tauri): o keychain do sistema (crate `keyring`, Secret Service por D-Bus) e o
  cliente do Vault pela API HTTP.
- **Entrar no Vault** pelo browser (OIDC: o browser volta a `127.0.0.1:8250`, como o CLI do Vault) ou colando um token.
  Os dois vão para o keychain e nunca voltam à UI. Renovar e sair (o Vault revoga o token e ele sai do keychain).
- **Segredos KV:** metadados de todos os ambientes (versões, datas, metadados); os nomes das chaves e os valores só
  de `local`. O ambiente vem do caminho (`…/local/…`, `…/staging/…`, `…/production/…`); um caminho que não o diz
  conta como não-local. A recusa está no Rust.
- **Mostrar um valor local** pede aprovação com motivo, fica no registo de auditoria (no Rust, antes de ler) e só se
  lê durante 20 segundos; o valor passa a ser filtrado dos pedidos aos modelos e do terminal.
- **Mudar um valor** é no terminal: `vault kv patch … chave=-` lê-o do stdin, por isso o IDE nunca o vê. O terminal
  recebe o token do Rust (`VAULT_TOKEN`) e mascara-o na saída. Aprovado e auditado, com o código de saída.
- **Credenciais dinâmicas:** a UI só recebe o lease (id, TTL, nomes dos campos); um terminal aberto com ele recebe os
  valores como `VAULT_DYN_*`, e o lease é revogado quando esse terminal acaba (ou à mão).
- **Chaves de API dos modelos no keychain:** uma chave que ainda esteja no `keys.json` passa para o keychain na
  primeira leitura e sai do ficheiro. Sem keychain, fica no `keys.json` como antes.
- O separador «Vault» (paleta: «Vault: …») e o estado do token na barra de estado (`#st-vault`).
- 10 comandos novos: de 268 para 278.

**Verificação**
- `cargo test -p tutor-platform`: o keychain real desta sessão (com um serviço só do teste) e um Vault 2.2.2 real em
  modo dev (token, metadados, recusa de staging e produção, mostrar local durante 20 s, renovar, sair); OIDC e
  credenciais dinâmicas contra um Vault falso.
- O passo `vault` do auto-teste, contra um Vault dev que o runner arranca, com um serviço de keychain próprio (o HOME
  temporário não isola o keychain da sessão).

**Decisões para rever**
- A F4c foi partida em duas: F4c1 (isto) e F4c2 (deploy guiado, registos de deploy, `dx-secret-check`).
- O ambiente de um segredo vem de um segmento do caminho; sem segmento, os valores não se mostram.

**Limitações**
- O OIDC e as credenciais dinâmicas só foram testados contra um Vault falso: aqui não há fornecedor de identidade nem
  motor de base de dados no Vault dev.
- O antigo `~/.config/dxtutor/providers.json` (UI pré-v7) continua com chaves em texto e só é lido, não movido.

## F4c2 — deploy guiado

**Decisões tuas (início da F4c2):** os segredos de staging e produção vêm só do Vault; o segundo aprovador da produção é
um PR fundido e aprovado por outra pessoa no GitHub; uma verificação falhada bloqueia sempre, e em produção «não
instalado»/«não ligado» também bloqueiam, salvo excepção com motivo. O segundo aprovador e a saúde de staging nunca
admitem excepção (o auto-teste apanhou a primeira versão a deixar fazê-lo quando o `gh` não estava ligado).

**O que mudou**
- **O assistente de deploy** (paleta «Deploy: …», e o «Promote»/«Redeploy» do Infra abrem-no), em oito passos: destino,
  identidade, segredos, verificações, estratégia, aprovar, rollout e registo.
- **Verificações:** versão (HEAD sem alterações por commitar), SBOM, assinatura (cosign), vulnerabilidades, segredos,
  `dx-secret-check` («não disponível» até a imagem existir), drift do IaC do ambiente, política de admissão do cluster
  (dry-run no servidor), orçamento de SLO, janela de mudança, migrações e, em produção, a saúde e a versão de staging e o
  segundo aprovador. Uma ferramenta em falta aparece «não instalado» com a dica, nunca a verde.
- **Segredos:** o deploy não aplica os `Secret` dos manifestos — o cluster lê-os do Vault. A verificação vê só nomes no
  namespace e metadados no Vault. O ecrã Environments deixou de aceitar valores de staging e produção (diz «Vault»).
- **O bloqueio está no Rust** e é verificado outra vez no rollout (excepções com motivo, HEAD, manifestos, plano com
  menos de 30 minutos). Produção: motivo e «production» escrito, também verificados no Rust.
- **Rollout** rolling: namespace, `kubectl apply` sem os Secrets, anotação da versão, `rollout status`, com as linhas à
  vista. Auditado antes e com o resultado, e registado na base do Project.
- **Ciclo de vida do commit:** a coluna «environments» mostra os deploys de cada ambiente (antes, «não ligado»).
- 3 comandos novos: de 278 para 281.

**Verificação**
- `cargo test -p tutor-platform`: um staging e uma produção completos com `kubectl` e `gh` falsos sobre um repositório
  git real (o que é aplicado não leva o Secret nem o valor; a produção só passa com todas as excepções com motivo); a
  árvore suja, o HEAD movido e a política de admissão a recusar bloqueiam.
- O passo `deploy` do auto-teste, na app real, contra um kubeconfig temporário vazio: plano, produção recusada sem
  «production» escrito, rollout de staging que falha no cluster inexistente, registado e auditado.

**Limitações**
- Não houve deploy num cluster real aqui.
- Canary e blue-green, e credenciais dinâmicas durante o rollout (usa a identidade do kubeconfig), ficam para depois.
- O antigo histórico de promoções do Infra (`ENVX.hist`) já não é escrito; o ecrã Environments mostra os registos de
  deploy.

## F5a — runbooks, fontes de dados e evidências

**Decisões tuas (início da F5):** incidentes são registos locais (on-call e alertas «não ligados» até haver fonte);
catálogo/scorecards, GitOps, custo e inventário ficam para depois; a F5 em duas partes.

**O que mudou**
- **Runbooks como código** em `runbooks/*.md`, na secção Runbooks do Ops: passos `[check|action|decision]` com o comando
  e o esperado. Editar o ficheiro muda os passos.
- **A regra, no Rust:** uma verificação só corre se cada comando for só de leitura (o classificador do agente mais os
  verbos de leitura de kubectl, aws, tofu, gh, vault…; nada que escreva ficheiros nem que leia segredos) — senão é
  recusada com `not_read_only`. Uma acção pede aprovação com o comando e um motivo, fica no registo antes de correr, e
  recebe as credenciais do Vault só para esse passo. Uma decisão regista as tuas palavras.
- **Cada passo fica guardado** (saída mascarada, código, resultado contra o esperado, quem e quando). Uma expectativa em
  prosa julga-a a pessoa. «✦ Perguntar ao Co-Dev» comenta a saída e sugere o passo seguinte, sem correr nada.
- **Fontes de dados:** CI/CD pelo `gh` (só leitura); custo, métricas/logs e inventário dizem «não ligada» e como ligar.
- **Evidências ISO 27001:** o botão «Export evidence» escreve `docs/audit/evidence-AAAA-MM.md` dentro do projecto, a
  partir das linhas reais do registo de auditoria, dos deploys e das execuções de runbooks, por controlo, e abre-o.
- 8 comandos novos: de 281 para 289.

**Limitações**
- O classificador do agente chama «perigoso» a `kubectl get deploy` (vê a palavra «deploy»); a política dos runbooks
  decide comando a comando e não mexe no classificador do Co-Dev.
- Não há ligadores para custo, métricas/logs e inventário: ficam «não ligados».

## F5b — a fila, a revisão de PR de infra e os incidentes

**O que mudou** — uma vista nova, «Platform» (paleta «Platform: …»), com três separadores:
- **A minha fila:** só o que é teu, calculado do estado real — PRs que pedem a tua revisão (com a regra do CODEOWNERS),
  achados de IaC bloqueantes em `.tf` que mudaste, runbooks recorrentes em atraso, incidentes que comandas, o teu último
  deploy falhado. Cada item diz porque é teu e tem uma acção. «Verificar» só o marca feito quando o estado o prova, e
  guarda a prova; «Passar» pede a quem e porquê, e aparece na vista da equipa. «Medido neste workspace» são só contagens
  locais; o on-call diz «não ligado».
- **Revisão de PR de infra:** o diff e «Antes do merge» — o CI do PR, o plano, a política e o custo (o pipeline de IaC
  corre sobre a cabeça do PR numa worktree temporária), a janela de mudança, o rollback (migrações), incidentes
  semelhantes; capacidade, orçamento de erro e on-call «não ligados». Cada verificação diz de onde vem. Publicar a revisão
  mostra o comando `gh` exacto; aprovar com uma verificação a falhar pede um motivo (no Rust), que vai para o PR.
- **Incidentes locais** (decisão tua): abrir, evidência, verificações feitas e não feitas (com porquê), mitigar, resolver
  com um resumo, «a causa principal estava certa?» (mede a precisão do Co-Dev). A confiança nunca passa de «baixa» sem
  uma fonte de métricas. O Co-Dev ordena as causas prováveis e escreve o rascunho do postmortem (propostas).
- 11 comandos novos: de 289 para 300.

**Limitações**
- Os comentários do Co-Dev a um PR vêm no chat, não ancorados às linhas do diff.
- O drift «onde estás de on-call» não entra na fila (não há fonte de on-call).
- A revisão de PR foi testada com um `gh` falso e, na app real, sem sessão no `gh` (diz porquê); nenhum PR real foi
  revisto aqui.

## O que ficou adiado e porquê (revisão de 2026-11-26)

A r23 (F1–F6) está toda no `develop`. Esta revisão junta o que ficou de fora em cada fase, arrumado pelo **motivo** —
porque o motivo diz o que o desbloqueia. Nada disto foi esquecido: cada item está registado na fase em que surgiu
(`docs/v2/AUDIT-r23.md`).

### 1. Falta uma fonte de dados real (não há de onde ler, e a regra é nunca inventar números)

| Item | Fase | Porquê | O que desbloqueia |
|---|---|---|---|
| On-call, alertas e o drift «onde estás de on-call» na fila | F5b | Não há fonte de pager (PagerDuty, Opsgenie, Grafana OnCall); tu decidiste incidentes locais (Q9) | Escolher e ligar uma fonte de pager |
| Capacidade, orçamento de erro (SLO) na revisão de PR e no deploy; confiança dos incidentes acima de «baixa» | F4c2, F5b | Não há fonte de métricas | **Feito**: métricas (Prometheus) e logs (Loki) — ver «Fonte de métricas» e «Fonte de logs», abaixo |
| Custo da cloud e inventário (e a cobertura de IaC / «codify») | F5a | Não há ligadores; credenciais de leitura teriam de vir do Vault | Um ligador por fornecedor (AWS Cost Explorer, inventário com `aws/creds/…-readonly`) |
| Quem mudou um recurso com drift | F4b | Precisa do registo de auditoria da cloud | Ligar o CloudTrail (ou equivalente) |
| `dx-secret-check` (validar os segredos montados dentro do cluster) | F4c2 | A imagem do Job ainda não existe | Construir e publicar a imagem; o passo já está previsto e diz «não disponível» |
| Catálogo/scorecards e GitOps (Argo CD) | F5 | Não têm ID UI-PLAT, precisam do `argocd` e de um catálogo de serviços; tu decidiste adiar (Q10) | Uma decisão tua sobre o catálogo e o `argocd` instalado |

### 2. Decisão tua (adiado de propósito)

| Item | Fase | Porquê |
|---|---|---|
| Ecrãs de catálogo, GitOps, custo e inventário | F5 | Q10: fora dos UI-PLAT-09…14 e sem fontes |
| «New Project from a Template» nas boas-vindas | F6 | Q11: não há templates reais (o `delonix new` não existe) |
| Lanes do git ligadas por omissão | F3b | Q6: experimentais, desligadas até provarem que não confundem a árvore de trabalho |
| Incidentes sem fonte externa | F5b | Q9: registos locais abertos por uma pessoa |

### 3. Limite técnico medido (a ferramenta não o permite hoje)

| Item | Fase | Porquê | Caminho possível |
|---|---|---|---|
| Andar para trás com botões (`stepBack`/`reverseContinue` do DAP) | F2b | O gdb 15 em modo DAP não os tem; andar para trás é pela consola do rr | Uma versão do gdb que os implemente, ou um adaptador próprio sobre o gdb/MI |
| «Restart frame» com o lldb-dap | F2a | O lldb-dap não anuncia `supportsRestartFrame` | Fica disponível no modo rr (gdb) |
| codelldb | F2a | O `dapc` não o consegue conduzir (Q15b) | Só se houver motivo para trocar de adaptador |
| Um segredo partido entre duas leituras do terminal pode passar | F4a | O eco interactivo não pode esperar pela linha inteira | **Feito para as tarefas** (`feat/r23-hardening`): retêm o possível início de um segredo até à leitura seguinte. Numa shell interactiva continua a poder passar |
| Um commit feito à mão no teu próprio terminal não passa pelo secret scan | F4a | Não se instalam hooks de git no repositório sem o dono pedir | **Feito** (`feat/r23-hardening`): «Protect: Install the Pre-commit Hook…» instala, com aprovação e auditado, um hook que corre `dxt secret-scan --staged` (as mesmas regras). Precisa do `dxt` no PATH (`cargo install --path crates/tutor-cli`); sem ele, bloqueia e diz porquê. Um hook alheio nunca é substituído; `--no-verify` salta-o |
| O ficheiro do plano guarda os valores (segredos incluídos) | F4b | É assim que o tofu/terraform gravam o plano | Já mitigado: 0600, pasta de dados da app, apagado ao fim de um dia |
| O raio de impacto pára num módulo | F4b | Seguir as variáveis dentro de um módulo exige avaliar as expressões | Avaliar `module_calls` com os valores do plano |
| O undo do git não cobre ficheiros não seguidos | F3a | O `git stash create` só cobre ficheiros seguidos | Guardar também os não seguidos (com cuidado com o tamanho) |
| O classificador do agente chama «perigoso» a `kubectl get deploy` | F5a | Vê a palavra «deploy»; o Co-Dev está fora do âmbito | Corrigir no classificador do Co-Dev numa sessão própria (os runbooks já decidem comando a comando) |

### 4. Mais trabalho, sem bloqueio externo (candidatos a uma próxima fase)

| Item | Fase | Notas |
|---|---|---|
| As chaves antigas em `~/.config/dxtutor/providers.json` continuam em texto | F4c1 | **Feito** (`feat/r23-hardening`): passam para o keychain na primeira leitura (o ficheiro é do assistente e do TUI, não só da UI antiga) |
| Canary e blue-green no deploy | F4c2 | **Canary feito** (ponto 4, abaixo); blue-green continua de fora |
| Credenciais dinâmicas do Vault durante o rollout | F4c2 | **Feito** (ponto 4, parte b, abaixo) |
| Terragrunt e Helm no pipeline de IaC | F4b | **Helm feito** (ponto 4, parte c, abaixo); o Terragrunt continua de fora |
| Separador «Golden paths» | F4b | Precisa de definir o que é um golden path no projecto |
| Comentários do Co-Dev ancorados às linhas do diff de um PR | F5b | Hoje vêm no chat; exige um tipo de contexto novo no Co-Dev (fora do âmbito, Q3) |
| Depurador: watches fixos no código, «condition insights», Parallel Stacks, vistas de deque, layout de memória, heap | F2a/F2b | Listados no brief; nenhum bloqueio |
| Depurador: valores previstos e linhas esbatidas, cadeia de causas automática, «reconstruir e reproduzir até ao passo n» | F2b | Precisam de mais trabalho sobre o rr; o cartão oferece «última escrita a…» |
| O histórico antigo de promoções do Infra (`ENVX.hist`) | F4c2 | Já não é escrito; o ecrã mostra os registos de deploy — pode sair |

### 5. Feito, mas só testado com falsos (falta prová-lo num ambiente real)

| Item | Fase | O que falta |
|---|---|---|
| OIDC do Vault | F4c1 | Um fornecedor de identidade real |
| Credenciais dinâmicas | F4c1 | Um motor de base de dados no Vault |
| Deploy para um cluster real | F4c2 | **Provado** num kind local (ver «Ferramentas reais», abaixo). Falta um cluster de staging partilhado |
| Revisão de um PR real | F5b | `gh` com sessão e um PR de infra |
| tflint, checkov, trivy, conftest, infracost, gitleaks | F4a/F4b | **Instalados e provados** (ver «Ferramentas reais», abaixo). O infracost precisa de uma chave (`infracost auth login`) |

### Recomendação de ordem

1. ~~**Segurança, pequeno:** mover as chaves do `providers.json` para o keychain; o hook `pre-commit` opcional (com o teu
   OK); a retenção do `Masker` nas tarefas do terminal.~~ **Feito** em `feat/r23-hardening`.
2. ~~**Provar o que só foi testado com falsos:** instalar tflint/checkov/trivy/conftest/infracost/gitleaks, e fazer um
   deploy num cluster de staging (kind serve) — sem código novo, só verificação.~~ **Feito**; a prova encontrou dois
   defeitos, corrigidos (ver «Ferramentas reais»).
3. ~~**Uma fonte de métricas** (Prometheus): desbloqueia de uma vez o SLO, a capacidade e a confiança dos incidentes.
   Parte (a), métricas; parte (b), logs (Loki).~~ **Feito**: parte (a) em «Fonte de métricas», parte (b) em «Fonte de
   logs» (abaixo).
4. **Funcionalidades sem bloqueio:** canary, credenciais dinâmicas no rollout, Terragrunt/Helm.
5. O resto (catálogo, GitOps, custo, inventário, pager) espera pelas tuas decisões sobre as fontes.

## Ferramentas reais (ponto 2, 2026-11-26)

Instaladas em `~/.local/bin` a partir das releases oficiais, com o SHA-256 verificado contra o ficheiro de checksums de
cada release, e só versões com pelo menos duas semanas: tflint 0.66.0, trivy 0.76.2, conftest 0.71.1, gitleaks 8.30.1,
infracost 0.10.49 (diz `v0.10.48`; a linha 0.10 é a antiga, o projecto passou para `infracost/cli` 2.x), kind 0.33.0 e
checkov 3.4.4 (num venv próprio, `~/.local/share/checkov-venv`).

**Pipeline de IaC** (sonda com um `.tf` AWS com problemas conhecidos e uma política Rego): os quatro scanners correm e os
parsers lêem a saída real — tflint (`terraform_required_version`), checkov (14 achados, p. ex. `CKV_AWS_24` SSH aberto),
trivy (8 erros + 3 avisos, p. ex. `AWS-0086`), conftest (a regra `deny` da política); as regras próprias apanham as
credenciais literais do provider; o plano (+3) e o drift correm com o provider AWS real, sem credenciais; o apply fica
bloqueado por `rules`, `checkov`, `trivy` e `conftest`. O infracost sem chave fica «not connected».

**Deploy** num cluster kind (`dxtutor-staging`, Kubernetes 1.37, kubeconfig próprio — o `~/.kube/config` não foi tocado):
o syft e o trivy correm sobre a imagem real; sem o Secret no namespace, o deploy é bloqueado por `secrets`; com ele, o
rollout aplica os manifestos SEM o Secret (o do cluster fica intacto), anota a versão e espera pelas réplicas (2/2).

**Defeitos encontrados e corrigidos** (`feat/r23-hardening`):
- Com o gitleaks instalado, o secret scan usava SÓ o gitleaks, que não tem regra para `postgres://u:p@h`: instalar a
  ferramenta piorava a detecção. Agora as regras próprias correm sempre e o gitleaks junta as dele (`gitleaks + built-in`;
  uma linha apontada pelos dois aparece uma vez). Teste: `scan::tests::gitleaks_adds_to_our_rules`.
- O rollout anotava a versão com `annotate deploy --all`: num namespace partilhado, os Deployments de outras aplicações
  ficavam com a versão deste deploy (medido no kind). Agora só os Deployments dos manifestos — também no deploy do pane
  Infra e na promoção de ambientes (`platform/desktop/infra.ts`).
- A dica do infracost sem chave dizia para o instalar; agora diz para fazer `infracost auth login`.
- No auto-teste (HOME temporário, sem chave) o infracost 2.21 abriu um login no browser do utilizador e ficou à espera
  até ser morto (o `breakdown` passou a correr o `scan`, que pede login). Agora, sem credenciais, a etapa é «not
  connected» sem correr o infracost; com elas, corre sem stdin nem ecrã, é parado num pedido de login e tem um prazo.
  Testes: `iac::tests::infracost_*` (com um infracost falso pela fábrica de comandos).
- O protect do auto-teste deixou passar o commit com `postgres://u:p@h` (`blockedCode: 0`): o binário era de um ramo
  sem a correcção acima (o gitleaks a substituir as regras próprias). Teste de regressão sem depender do gitleaks
  instalado: `scan::tests::the_self_test_commit_is_blocked_with_or_without_gitleaks` (gitleaks falso pela fábrica). O
  relatório do gitleaks passou a ser um ficheiro por corrida (dois scans ao mesmo tempo partilhavam um nome por processo).

## Fonte de métricas (ponto 3, parte a — 2026-11-26)

Decisões do dono: os SLOs vivem no repositório (`.dxtutor/slo.json`); o token do Prometheus vem do keychain ou do Vault
(ou nenhum); com o orçamento de erro gasto, produção falha mas é dispensável com motivo, e staging só avisa; métricas e
logs, em duas partes.

- **Backend** (`tutor_platform::metrics`): configuração em `.dxtutor/metrics.json`, cliente Prometheus só de leitura, o
  orçamento e a queima de cada SLO, a capacidade (pedidos vs alocável do kube-state-metrics), as linhas de um incidente.
  O token nunca sai do backend (keychain, ou `vault::credential`) e entra na redacção.
- **Ligado a:** a fonte `obs` das Fontes de dados; o portão `slo` do deploy (estado novo `warning` em staging; `failed`
  dispensável em produção); `capacity` e `error-budget` na revisão de PR; a confiança dos incidentes e o botão «Check
  metrics». Comandos novos: `metrics_status`, `metrics_token_set`, `metrics_token_clear`, `incident_metrics_check` (311 comandos).
- **Prova:** Prometheus 3.16.0 instalado (checksum verificado). Os testes Rust correm-no a sério quando está no PATH
  (as consultas inválidas à própria API são os erros: 10 em 30 gastam um orçamento de 99 %); o passo `metrics` do
  auto-teste usa um Prometheus e o Vault dev do runner — o token de leitura vem do Vault, a fonte fica ligada, o orçamento
  medido está gasto, a capacidade diz que falta o kube-state-metrics e a confiança do incidente sobe de «low».
- **Limites:** a capacidade é do cluster inteiro (não o delta do PR); o on-call continua «não ligado» (não há pager);
  um Prometheus com autenticação básica (em vez de bearer) não é suportado.

## Fonte de logs (ponto 3, parte b — 2026-12-02)

A parte que faltava do ponto 3: o Loki do projecto, só lido. Mesmas decisões da parte (a), e uma nova, pela regra de
nunca adivinhar: **que streams são de um serviço declara-o o projecto**, não o dxtutor.

- **Backend** (`tutor_platform::logs`): o endpoint é o campo `loki` do MESMO `.dxtutor/metrics.json` (o espaço já estava
  declarado lá desde a parte (a)), com o mesmo cliente, as mesmas três autenticações e o mesmo token no keychain — a
  conta é o URL, por isso o `metrics_token_set` serve os dois. No `.dxtutor/slo.json`, ao lado do SLO que já nomeia o
  serviço: `logs` é o selector LogQL (`{app="web"}`, verificado ao carregar o ficheiro) e `logErrors`, opcional, o
  filtro de linha de um erro.
- **O que não se adivinha:** um serviço sem `logs` aparece como **não verificado, com o porquê** (na cronologia do
  incidente e no Ops) — nunca com um selector inventado; sem `logErrors` conta-se **toda** a linha do serviço e a frase
  di-lo, em vez de supor o que é um erro nos logs daquele projecto. Sem linhas na hora, não há número.
- **Ligado a:** a fonte `logs` das Fontes de dados (o `obs` passou a ser só as métricas: o rótulo dizia «Métricas e
  logs» para uma fonte que só media métricas), a secção «Loki» do Ops (endpoint, versão, selector e linhas da última
  hora por serviço, token) e o botão «Check logs» de um incidente. Comandos novos: `logs_status` e
  `incident_logs_check` (**360** comandos).
- **Segredos:** um log é o sítio mais provável para um segredo aparecer, por isso **cada linha** que sai do backend
  passa pela redacção do projecto e é cortada aos 200 caracteres, numa linha só. O token nunca chega à UI.
- **Prova:** 10 testes contra um Loki falso (`cargo test -p tutor-platform logs::`) — o que se envia (`sum(count_over_time(
  {app="web"} |= "level=error"[1h]))`, o `time` de 15 minutos antes da abertura, o `direction=backward` e o `limit` da
  amostra), a ordem das linhas (a mais recente primeiro), um segredo numa linha de log que não sai, um serviço sem
  selector, um `logs` que não é um selector recusado ao carregar, a forma da resposta do `buildinfo` (nua e embrulhada)
  e um Loki que não responde; 7 na UI (`ops.test.ts`, `platform.test.ts`); e o passo `logs` do auto-teste, na app real.
- **Medido contra um Loki a sério (3.7.11, 2026-12-02), e o que isso apanhou:** com `DXTUTOR_SELFTEST_LOKI` o passo
  `logs` lê a versão, as 148 linhas da última hora e a cronologia do incidente («64 linhas na hora antes, 89 desde 15 min
  antes de abrir»), com três linhas de exemplo. O servidor real desmentiu uma suposição que o Loki falso repetia: o
  `/loki/api/v1/status/buildinfo` do Loki responde o objecto **nu**, sem o envelope `{status, data}` que a API de
  consultas dele usa (o Prometheus 3.16.0 embrulha o mesmo caminho) — lido pelo `Api::get`, que exige o envelope,
  QUALQUER Loki a sério aparecia como «não ligado». Corrigido com o `Api::get_body` (o corpo como vem), as duas formas
  aceites (um gateway à frente pode embrulhar) e um teste para cada uma. O `metrics` no mesmo arranque continua a ler o
  Prometheus pelo envelope (versão 3.16.0, token do Vault, linha do incidente).
- **Limites:** sem suporte para autenticação básica (como na parte (a)); o Loki só aceita uma linha até ~1 h atrás
  (`max_chunk_age/2`), o que limita até onde a cronologia de um incidente antigo pode ir buscar linhas novas; e os logs
  ainda não entram em nenhum portão do deploy nem da revisão de PR: para já, servem o incidente e o Ops.

## Canary no deploy guiado (ponto 4, parte a — 2026-12-02)

O primeiro item do ponto 4. O passo «Estratégia», que até aqui só dizia «rolling», passa a ser uma escolha a sério.

- **Divide-se por número de pods, porque é o que o Kubernetes simples dá.** Sem service mesh (nem Argo Rollouts nem
  Flagger, que seriam dependências novas a instalar no cluster), não há encaminhamento por peso, por cabeçalho nem por
  sessão: o que existe é um Deployment à parte (`<nome>-dxt-canary`) com os MESMOS rótulos de pod, atrás do Service que
  já serve o workload — o Service equilibra entre todos os pods que o selector apanha, e a fatia é a dos pods. A fatia
  que a UI mostra é a **alcançada**, nunca a pedida: 1 pod ao lado de 3 são 25%, e é isso que se diz.
- **O estável não é tocado.** Começar o canary só aplica o Deployment novo; por isso abortar não repõe nada — apaga o
  canary e acabou (`undo` nenhum, porque nada mudou). Promover é o rollout normal da versão, e só depois o canary sai;
  se o rollout falhar, o canary **fica** (está a servir a sua fatia, e tirá-lo é decisão de quem está lá).
- **O que não pode ser canary recusa-se com o motivo** (`canary::Refusal`, regras no Rust): sem Deployment estável
  (`no-stable`), sem Service que selecione os seus pods (`no-service`), uma fatia que chegaria a metade dos pods
  (`share-too-big` — com um só pod estável não há canary), um manifesto de outro namespace (`other-namespace`), o nome
  já usado (`name-taken`) ou um manifesto que não se lê (`bad-manifest`). O que não é Deployment (ConfigMap, Ingress) só
  sai na promoção, e a UI di-lo.
- **A análise é um conselho, não um portão automático:** os pods (prontos, reinícios, estados) do `kubectl`, e a taxa de
  erro do canary SÓ se o projecto declarar `canaryErrors`/`canaryTotal` no `.dxtutor/slo.json` — senão lê o serviço todo
  e **diz que é o serviço todo** (a mesma regra dos logs: que séries são do canary declara-o o projecto). Em produção um
  ponto sem dados também prende a promoção, com excepção e motivo; em staging só avisa. O `may_promote` decide no Rust.
- **O cluster é a verdade:** os canaries encontram-se pelo rótulo `dxtutor.io/canary=<12 hex da versão>`, por isso
  fechar e abrir a IDE (ou outra máquina) encontra o que está a correr. Começar, promover e abortar passam pelo diálogo
  de aprovação partilhado com os comandos exactos do backend (a UI nunca compõe um) e pelo registo de auditoria antes e
  com o resultado (`canary-start`, `canary-promote`, `canary-abort`, `canary-removed`).
- Comandos novos: `deploy_canary_plan`, `deploy_canary_start`, `deploy_canary_status`, `deploy_canary_promote` e
  `deploy_canary_abort` (**367** comandos).
- **Prova:** 9 testes contra um cluster falso (`cargo test -p tutor-platform deploy::canary`) — a aceitação de 1 pod em
  4 (os comandos exactos, só o canary aplicado), cada código de recusa, a fatia e o período mal dados, encontrar o que
  está a correr, o veredicto com os seus bloqueios e excepções, a frase diferente quando as métricas são do serviço
  todo, o abort que só apaga o canary, e um cluster que não responde; 4 na UI (`deploy.test.ts`); e o passo `deploy` do
  auto-teste, na app real contra o mesmo kubeconfig vazio: sem cluster o plano vem bloqueado, começar o canary é
  recusado ANTES de qualquer linha de auditoria (nada correu), uma fatia de 90% é recusada no Rust, a análise diz
  `pods:not_connected`, promover é recusado porque não há canary nenhum, e o abort grava a decisão ANTES de tentar.
- **GOTCHA-ETXTBSY** (apanhado ao escrever estes testes, 1 corrida em ~10): num binário de teste com várias threads,
  escrever um executável falso e correr-se logo pode dar «Text file busy» — o `fork` de outra thread herda o descritor
  ainda aberto para escrita e o `execve` recusa enquanto esse processo filho viver. Medido com um reprodutor de 8
  threads: **18–22 recusas em 3200** escritas directas, **0 em 9600** quando é o `cp` a criar o ficheiro (o descritor
  passa a ser dele, e ele já saiu; uma ligação dura ou um `rename` não servem — trazem o inode do temporário e o
  descritor com ele). Fechado em TODO o workspace: o crate novo `tutor-testkit` (só `[dev-dependencies]`, nada dele
  entra na app) tem o `write_exec`, e os 10 sítios que escreviam um falso à mão passaram a usá-lo — `tutor-platform`
  (`deploy`, `review`, o canary), `tutor-eval` (`gh`, `dbgtools`), `tutor-course-env` (podman/docker falsos) e
  `src-tauri` (`codev_autonomy`, `dictation`, `lsp`). O `tutor-protect::hook` e o `tutor-scaffold` também escrevem
  executáveis, mas são de produção e para a PESSOA correr depois: não entram nesta regra.
- **Limites:** só pods, como acima; blue-green continua de fora; e a análise não para o canary sozinha (não há
  rollback automático: quem decide é o humano).

## Credenciais curtas do Vault para o cluster (ponto 4, parte b — 2026-12-03)

O segundo item do ponto 4. Até aqui um deploy corria com a identidade do `~/.kube/config` de quem está ao teclado:
quem consegue abrir a IDE aplica em produção com os direitos dessa identidade, e essa identidade não expira.

- **Declara-se por ambiente**, no `.dxtutor/deploy.json`: `environments.<ambiente>.kubeCreds` com `mount` e `role` — o
  motor de segredos do Kubernetes do Vault (`<mount>/creds/<role>`), que emite um token de uma service account com o
  TTL do lease. Sem a declaração nada muda: a verificação fica «ignorada» e o deploy corre com o kubeconfig da pessoa,
  como antes.
- **O token nunca vai na linha de comandos.** O `/proc/<pid>/cmdline` é legível por qualquer processo da máquina, por
  isso `--token` está fora de questão: o token vai num kubeconfig temporário **0600** (o que o `tempfile` cria),
  apagado quando a operação acaba. Esse ficheiro leva o cluster e o certificado do humano
  (`kubectl config view --minify --flatten`, que embute um `certificate-authority` em ficheiro) e um utilizador NOVO
  com o token do Vault — a credencial da pessoa nunca entra lá. O contexto mantém o nome, por isso o comando só difere
  do dela no caminho do kubeconfig. Medido: o `kubectl` 1.36 lê um kubeconfig em JSON (YAML é um superconjunto).
- **O que se mostra não é o que corre** (`Target.run_kubeconfig`, `#[serde(skip)]` — só o backend o pode pôr, nunca a
  UI): os comandos do plano que a pessoa aprova, e cada linha `$ …` do rollout, continuam a nomear o kubeconfig dela;
  um caminho numa pasta temporária não lhe diria nada e o comando aprovado tem de ser o que ela consegue ler.
- **Todas as chamadas ao cluster do deploy usam a credencial** — as verificações incluídas, e o ensaio da política de
  admissão à frente delas: um `--dry-run=server` que passa com uma identidade e um `apply` que corre com outra é
  precisamente o buraco que isto fecha. Também o canary (planear, começar, abortar). Ficam de fora a verificação de
  staging num deploy de produção (é outro cluster — o `run_kubeconfig` é limpo de propósito ao construir esse alvo) e
  as leituras de conselho do canary pedidas de fora (`deploy_canary_status`), que só informam um humano e custariam um
  lease por clique — a listagem que o abort faz antes de apagar já corre com a credencial, é a mesma operação.
- **Um lease por operação, revogado no fim** (`Drop` da sessão: revogar e apagar o ficheiro, mesmo quando a operação
  falha a meio). O plano pede o seu, o rollout pede outro — nenhum vive mais do que a operação que o pediu, e o token
  deixa de servir quando ela acaba, não quando o TTL se esgota.
- **Não a ter bloqueia, e nenhuma excepção a levanta.** A verificação nova, `credentials`, mostra-se no passo 2
  (Identidade) e não nas Verificações, porque é a identidade do deploy: «ok» diz o que o Vault emitiu, a service
  account e o TTL, e quem o cluster vê (`kubectl auth whoami`); o Vault não emitir, ou o cluster **recusar** o token
  (`Unauthorized`, `401`, `forbidden`), é `failed` — voltar à identidade do humano em silêncio é exactamente o que esta
  funcionalidade evita. Um cluster que não consegue CONFIRMAR (um Kubernetes mais antigo, sem rota) deixa a verificação
  verde com o motivo escrito: emitir é a parte que esta verificação possui.
- Nenhum comando novo (continuam **367**): é a mesma `deploy_plan`/`deploy_rollout` e as do canary.
- **Prova:** 3 testes novos (`cargo test -p tutor-platform deploy`) contra um Vault falso e um `kubectl` falso — o
  caminho feliz (o ficheiro que o `kubectl` recebeu tem o token do Vault, o cluster e o certificado do humano e **não**
  o token dele, tem modo 600, já não existe quando o plano volta, as verificações correram com ele, os comandos
  aprovados continuam a nomear o kubeconfig do humano, e cada lease foi revogado), o Vault a recusar (verificação
  `failed`, bloqueia, sem excepção, e o rollout não aplica nada) e o cluster a recusar o token; 1 na UI
  (`deploy.test.ts`: a verificação está na Identidade, nunca nas Verificações, e falhada não tem botão de excepção); e o
  passo `deploy` do auto-teste, na app real: declarado sem Vault, a verificação vem `failed`, bloqueia e o rollout é
  recusado no Rust mesmo com uma excepção escrita.
- **Limites:** só o motor de segredos do Kubernetes do Vault (um `exec` de credential plugin, ou o IAM de uma cloud,
  seria outro caminho); o lease não se renova a meio de uma operação longa (o TTL do role tem de cobrir o rollout); e um
  `kubectl` que a pessoa corra no seu terminal continua a ser a identidade dela.

## Charts do Helm no pipeline de IaC (ponto 4, parte c — 2026-12-03)

Uma pasta de infraestrutura nem sempre é Terraform. O pipeline passou a conhecer **charts do Helm**: as mesmas etapas
que já existiam, pela ordem que faz sentido num chart.

- **Como se decide:** uma pasta com um `Chart.yaml` e SEM ficheiros `.tf` é um chart (`iac::chart_of`/`has_tf`); com os
  dois, continua a ser Terraform e nada muda. O `iac_dirs` do Ops passou a listar também as pastas de charts (e já não
  entra nos `charts/`/`templates/` delas, que não são pastas de infraestrutura por si).
- **«Pasta do pipeline» e «pasta de Terraform» deixaram de ser a mesma pergunta** (apanhado pelo CI deste PR): o
  `iac_dirs` é a lista do pipeline (charts incluídos — as linhas «IaC folders» do painel Infra abrem o pipeline nelas),
  e o `tf_dirs` é só o Terraform. Quem pergunta por `.tf` usa o segundo: o portão de **drift** do deploy, porque um
  chart não tem estado e nada deriva dele — com o `iac_dirs` um projecto só com chart passava de «não tem IaC»
  (saltado) a «não ligado», e em produção isso BLOQUEIA o deploy por um drift que ninguém pode ligar
  (`a_chart_only_project_has_no_drift_to_connect`).
- **As etapas:** `lint` → `template` → `checkov` → `trivy` → `conftest` (`ORDER_HELM`). O `helm template` É o plano:
  escreve o que o chart desenha e a etapa diz quantos objectos são e qual template deu cada um (`# Source:`). O
  `PipelineRun` ganhou `kind` (`"terraform"` ou `"helm"`) e, num chart, não há ficheiro de plano nem `apply` — aplicar
  um chart é o deploy guiado, e a UI di-lo em vez de dizer «sem alterações».
- **Medido, não adivinhado** (helm 4.3.0, checkov 3.2, trivy 0.58, conftest 0.56):
  - o `trivy config <pasta do chart>` desenha o chart ele mesmo e aponta para a linha REAL do template — por isso os
    argumentos não mudaram e não há mapeamento de linhas nenhum a fazer;
  - o `checkov --framework helm` desenha para uma pasta sua e devolve caminhos `/<nome do chart>/templates/x.yaml`,
    com as linhas do YAML desenhado: o prefixo tira-se (`fix_chart_paths`) para o caminho ser o do ficheiro que a
    pessoa edita, e a linha fica a do desenho (é o que o checkov sabe);
  - o `conftest` não lê um chart: lê YAML — por isso recebe o ficheiro que o `template` escreveu;
  - o `helm lint` devolve `[INFO]`/`[WARNING]`/`[ERROR]` com as linhas seguintes indentadas a pertencerem ao mesmo
    achado, e o código de saída não é de fiar: lê-se a saída (`parse_helm_lint`); o `INFO` é conselho sobre o
    `Chart.yaml`, não um achado.
- **O que falha, falha:** um template que não desenha bloqueia (`template` falhado) e os scanners que precisavam do
  desenho ficam «saltado» em vez de verdes. Dependências não vendoradas dão a dica exacta (`helm dependency build`).
  Os achados têm a mesma chave estável dos de Terraform, por isso aceitar um risco funciona igual.
- **Limites:** o chart desenha-se com os `values.yaml` dele (não com os valores de um ambiente — isso é o deploy
  guiado); sem `infracost` para charts; e o **Terragrunt continua de fora** (precisa do binário, que não está nesta
  máquina).
- **Prova:** `cargo test -p tutor-eval --lib iac::` — `reads_what_helm_says` (os parsers, sem ferramentas),
  `real_pipeline_with_a_helm_chart` (chart real com um contentor privilegiado e uma política rego: as 5 etapas, os
  objectos desenhados, o conftest a apanhá-lo, aceitar o achado a passar a etapa, o trivy a apontar para
  `templates/deployment.yaml` com a linha, e nenhum caminho do checkov com o nome do chart) e
  `a_chart_that_does_not_render_fails` (o `template` falhado, o conftest saltado, e a dica das dependências) — cada um salta com o motivo escrito quando a ferramenta não está instalada;
  `cargo test -p tutor-platform --lib deploy:: infra::` (o portão de drift de um projecto só com chart, e a lista do
  painel); e `tests/ops.test.ts` na UI (as etapas do chart, nenhum «apply», e o achado a apontar para o template).

## A seguir

A r23 está completa. O que vem a seguir depende das tuas escolhas na secção anterior.
