# ADR-0015 — Platform, DevOps e SRE (o que falta e a validação com serviços reais)

- **Estado:** aceite em âmbito (2026-12-16); em curso desde 2026-12-17 — as fatias seguintes detalham-se quando chegar a vez
- **Data:** 2026-12-16
- **Decisor:** responsável do projecto
- **Relacionado:** `docs/v2/NOTAS-r23.md` (§1–§5; L244, L246–247, L251, L326–327, L361–363, L409, L454–456, L490)

## Contexto

As fases r23 (deploy guiado, canary, credenciais curtas do Vault, IaC com Helm, runbooks, incidentes, métricas e logs)
estão feitas e testadas com falsos ou com ferramentas locais. Ficou: o blue-green, o Terragrunt, a imagem do
`dx-secret-check`, a autenticação básica no Prometheus/Loki, a renovação do lease do Vault durante um rollout longo, o
separador «Golden paths» (precisa de definição), o `ENVX.hist` que já não é escrito, e as decisões adiadas de propósito
(on-call, custo da cloud, inventário, CloudTrail, catálogo/GitOps — Q9/Q10 do AUDIT-r23). E a validação com serviços
reais: OIDC do Vault, credenciais dinâmicas com uma base de dados, um cluster de staging partilhado, a revisão de um PR
real, o infracost com chave.

## Decisão

Uma fatia por item técnico, com falsos nos testes e o serviço real na checklist ao vivo. As decisões adiadas continuam
adiadas até o dono as reabrir; não se inventa uma fonte de dados.

## Fatias (a detalhar quando começar)

| Id | O quê | Estado |
|---|---|---|
| O1 | Sair o `ENVX.hist` (já não é escrito) | feita (#329, 2026-12-17) |
| O2 | Renovar o lease do Vault durante um rollout longo | feita (2026-12-18); a prova com um Vault real e um rollout longo fica para a checklist |
| O3 | Autenticação básica no Prometheus/Loki | feita (#341, 2026-12-17); a prova com o proxy do dono fica para a checklist |
| O4 | Blue-green no deploy guiado: a versão nova inteira sem tráfego, o tráfego muda por um rótulo do selector do Service, voltar atrás sem porta, concluir com o tráfego no green (`tutor_platform::deploy::green`, 7 comandos) | feita (#407, 2026-12-21; tutor-platform 69/69; ui:test 2180/2180 sem diff de golden; e2e `deploy-green` e `ops`; auto-teste isolado `ui,deploy` PASSOU); a prova com um cluster real fica para a checklist |
| O5 | Terragrunt no pipeline de IaC: uma unidade corre as etapas pelo `terragrunt`, com o mesmo plano revisto e o mesmo bloqueio (`tutor_eval::terragrunt`) | em PR (`feat/o5-terragrunt`); tutor-eval 413/413, tutor-agent 281/281 e tutor-platform 69/69 em macOS, com um `terragrunt` falso; ui:test 2400/2400 sem diff de golden; e2e não se aplica (nenhum markup muda); passo `iac` do auto-teste escrito e por correr; a prova com um `terragrunt` real fica para a checklist |
| O6a | A imagem do `dx-secret-check`: o programa (`crates/tutor-secret-check`), a imagem (`secret-check/`) e o fluxo que a constrói, prova e publica em `ghcr.io/ngolacloud/dx-secret-check`, amd64 e arm64 | feita (#599, 2026-12-25); a 0.1.0 publicada no mesmo dia; detalhe abaixo |
| O6b | A etapa `secret-check` do deploy guiado corre a imagem, fixada por digest, num Job do cluster | feita (#600, 2026-12-25); a prova num cluster de staging fica para a checklist |
| O7a | O primeiro «golden path»: o serviço Go do Novo projecto com o pipeline da imagem e o deploy guiado já ligados | feita (#601, 2026-12-25); a prova ao vivo fica para a checklist |
| O7b | O mesmo para os cinco que não guardam estado: Rust, Node.js, FastAPI, NestJS e Next.js | feita (#602, 2026-12-25); a prova ao vivo é a da O7a |
| O7c | O mesmo para o Django e o Laravel, que precisam de base de dados persistente e de segredos para arrancarem | feita (#603, 2026-12-25); detalhe abaixo |

### O6 — a imagem do `dx-secret-check` (decisão do dono, 2026-12-25: no GHCR das imagens dos cursos)

- **O que diz:** para cada Secret montado em `/dxtutor/secrets/<nome>`, se existe, se cada chave tem valor e se o endereço
  para onde o valor aponta resolve dentro do cluster. Uma linha de JSON (`protocol: 1`); saída 0, 1 (algo falha) ou 2
  (argumentos errados).
- **Nunca um valor nem um bocado dele:** nem no relatório, nem num erro, nem numa pergunta ao DNS. O próprio endereço não se
  diz, e um valor de que não se lê o endereço sem dúvida (uma palavra-passe com `/` ou `@` por escapar) fica `not_checked`.
- **A imagem** tem só o binário estático: sem shell, sem root. Não se publica `latest`, e uma versão publicada nunca se troca.
- **Publicar** é empurrar a tag `secret-check-v<versão do crate>`, só com o OK do dono. O digest fica no resumo da execução. Na
  primeira vez, o pacote do GHCR tem de ficar público, senão o cluster não o descarrega.
- **Publicada:** a 0.1.0 a 2026-12-25 (tag `secret-check-v0.1.0`), pública, amd64 e arm64, com atestado verificado; digest
  `sha256:bb01eadbb5207a1f5a76cec1c8b9dd7b72347925634b4e65c5a7db1c4a283f98`.
- **De fora:** entrar no serviço com as credenciais («login ok», previsto no AUDIT-r23). Pede o protocolo de cada serviço e
  TLS; fica por decidir.

Provas da O6a: `cargo test -p tutor-secret-check` 4/4; `secret-check/smoke.sh` (sem root, raiz só de leitura, sem capacidades,
segredos montados como o kubelet) passa no Mac com um binário estático de glibc, e o PR prova o de musl em amd64 e arm64;
auto-teste e e2e não se aplicam (a app não muda); ao vivo: a publicação, e um cluster real na O6b.

### O6b — a etapa `secret-check` corre a imagem num Job (`crates/tutor-platform/src/deploy/secret_check.rs`)

- **Montar o plano não a corre.** O passo dos segredos tem «Verificar no cluster…»: diálogo partilhado com os comandos do
  backend (produção: motivo), auditoria antes e com o resultado (`secret-check`, `-ok`/`-failed`/`-not-run`).
- **O Job** monta só os Secrets que os manifestos referem, com `optional` (um que falta monta vazio e a resposta di-lo; sem
  isso o pod nunca arrancava). Sem root, sem capacidades, sem token do cluster, raiz só de leitura, 32 MiB, 120 s. É apagado
  no fim, corra bem ou mal, e expira sozinho se isso falhar. Com `kubeCreds`, corre com a credencial curta do Vault, cujo
  papel tem de deixar criar e apagar Jobs e ler pods e logs.
- **A resposta decide:** verde só com tudo certo; falhada (bloqueia, sem excepção) com um segredo em falta, vazio ou com um
  endereço que não resolve; «não ligado», com o motivo, se o Job não chegou a correr ou a resposta não se lê.
- **Corrigido de caminho, porque a etapa depende disso:** `expected_secrets` não via a forma habitual `envFrom: [- secretRef]`
  quando os manifestos não declaravam o próprio Secret. A verificação `secrets` passa a contá-los também, por isso pode
  falhar onde antes passava em falso. Os marcados `optional` não se pedem.

Provas da O6b: `cargo test -p tutor-platform` 77/77 (com um `kubectl` falso: o Job que se cria, as três respostas, o Job
apagado também quando falha, os comandos corridos são os aprovados); ui:test 2777/2777 sem mudar goldens; auto-teste `ui`,
`deploy` e `csp` PASS no macOS (sem cluster não se oferece, e pedi-lo é recusado antes da auditoria); e2e `deploy-secrets` e
`deploy-green` 2/2. O Job nunca correu num cluster a sério: é a lista abaixo.

**Ao vivo, pelo dono (num cluster de staging, nunca o de produção primeiro):**

1. Com um manifesto que refere um Secret, planear para Staging: `secret-check` diz que ainda não se verificou.
2. «Verificar no cluster…», aprovar: a linha fica verde, com as chaves e os endereços; `kubectl get jobs` já não mostra o Job.
3. Pôr um endereço que não existe numa chave desse Secret e repetir: falha, diz a chave (nunca o valor) e o deploy fecha.

### O7 — os «golden paths» (decisão do dono, 2026-12-25: um modelo do Novo projecto com o pipeline e o deploy já ligados)

- **O que é:** um template do Delonix com os ficheiros que o ligam à produção por cima (`templates/golden/<template>/`, nossos;
  os do Delonix não se tocam). Aparece no Novo projecto em «Prontos para deploy». Não há separador «Golden paths»: a definição
  do dono põe o caminho no projecto, onde se revê e se muda.
- **O caminho:** merge na `main` → o fluxo `image` verifica, publica em `ghcr.io` (amd64 e arm64) e assina sem chave → um PR
  põe a imagem no manifesto por digest (`scripts/use-image.sh`) → aprovado e fundido, o deploy guiado leva-o a staging e à
  produção. O PR do manifesto é o commit que o segundo aprovador aprovou.
- **Assina-se na `main` e não numa tag:** o `deploy.json` compara a identidade exacta, e a de uma tag muda em cada versão.
- **O dono do repositório** (`owner`) pede-se no formulário e verifica-se no Rust: vai na imagem, na identidade da assinatura e
  no fluxo. A IDE não cria o repositório nem mexe no GitHub.
- **Um pod só** no exemplo, porque as notas vivem em memória; com isso o canary não se aplica até haver armazenamento.
- **Fica por ligar, e diz-se:** Vault, orçamento de erro e janelas de mudança. Não se inventa uma fonte.

Provas da O7a: `cargo test -p tutor-scaffold` 11/11 e `scaffold` da app 9/9, com um projecto criado que o plano do deploy
guiado lê sem bloqueios (o `cosign` é falso, mas recebe a identidade e a imagem certas); ui:test 2778/2778 sem mudar goldens;
passos `ui`, `newproject` e `csp` do auto-teste PASS no macOS (o auto-teste inteiro não correu); e2e `newproject-golden` 1/1.
O fluxo `image` não correu no GitHub, nem a imagem foi construída ou posta num cluster: é a prova ao vivo.

**Ao vivo, pelo dono (conta do GitHub e um cluster de staging):** criar o projecto, empurrar para um repositório novo, ver a
imagem publicada e assinada, fundir o PR do `use-image.sh` e fazer o deploy para staging com `cosign` instalado: a verificação
`signature` fica verde e o rollout acaba.

**O7b — os cinco sem estado** (o dono mandou avançar antes da prova ao vivo da O7a):
- **Um só molde:** o fluxo, os manifestos, o `deploy.json`, o script e o guia são os mesmos para todos
  (`templates/golden/_common/`); cada template só diz a memória, as arquitecturas e os passos do CI dele. O que a prova ao vivo
  do Go corrigir fica corrigido em todos.
- **`/tmp` escrevível** e o resto só de leitura, como no `compose.yaml` de cada um.
- **amd64 por omissão**, menos no Go: a outra arquitectura compila-se por emulação, lenta no Rust e no Next.js. Muda-se numa
  linha (`PLATFORMS`), e o guia do projecto di-lo.
- **Django e Laravel ficam para a O7c:** em produção recusam arrancar sem chave (e o Django sem `ALLOWED_HOSTS` nem
  `DATABASE_URL`), e guardam os dados em disco. É outro manifesto: um volume ou uma base, e segredos.

- **Os modelos do Delonix sincronizados** (estavam em 2026-12-03). Correr os projectos a sério mostrou que o golden path do Go,
  já na `develop`, não publicava a primeira imagem: `make vuln` dava 18 vulnerabilidades em dependências fixadas. O NestJS e
  o Next.js também falhavam no `check` deles. Corrigido na raiz (ngolacloud/delonix#1675), com os três modelos de Node no CI
  de lá. A sincronização traz ainda um `Dockerfile` só de desenvolvimento: o fluxo `image` publica o `Dockerfile.prod`.
- **A formatação não trava uma imagem:** fica para o `ci.yml` do projecto.

Provas da O7b: os passos do `check.yml` corridos nos seis projectos gerados (Go 1.26 e 1.27, NestJS 11 e 12), todos a passar com a
correcção do Delonix; as seis imagens construídas do `Dockerfile.prod` (arm64) e arrancadas com o utilizador, a memória, a raiz
só de leitura e as capacidades do manifesto: prontas em ~1 s, `smoke.sh` a passar, saída 0 ao SIGTERM. `tutor-scaffold` 11/11 e
`scaffold` da app 9/9, com o plano do deploy guiado a ler os seis; ui:test 2778/2778 sem mudar goldens; passos `ui`, `newproject`
e `csp` do auto-teste PASS no macOS (o auto-teste inteiro não correu); e2e `newproject-golden` 1/1. O fluxo no GitHub, a imagem
amd64 e o cluster continuam a ser a prova ao vivo da O7a.

**O7c — o Django e o Laravel** (decisão do dono, 2026-12-25: SQLite num volume, não PostgreSQL):
- **Um `app.yaml` próprio de cada um:** um volume de 1Gi, um pod só e `Recreate`, porque dois pods escreviam no mesmo ficheiro. Cada
  deploy é uma paragem curta. O canary (um só pod) e o blue-green (volume persistente) já recusavam este caso; o deploy não mudou.
- **A chave só pelo nome** (`secretKeyRef`): o valor fica no Vault. Sem ela a aplicação recusa arrancar, e o plano pede o segredo.
- **As migrações do Django num init container**, sem o `MIGRATE_ON_START` do modelo, que cria um administrador e escreve a
  palavra-passe dele nos logs. As do Laravel são as do entrypoint dele. O worker da fila do Laravel corre no mesmo pod, sobre o mesmo ficheiro.
- **Nada faz cópias do volume:** o guia do projecto di-lo, e diz como o Django passa a PostgreSQL. O modelo do Laravel só configura SQLite.

Provas da O7c: os passos do `check.yml` a passar nos dois projectos gerados (os do Laravel depois da correcção
no modelo do Delonix, ngolacloud/delonix#1676, que o põe também no CI de lá); as duas imagens (arm64) arrancadas com o utilizador, a memória, a raiz só de leitura e as
capacidades do manifesto, sobre um volume do grupo do pod: sem a chave recusam arrancar, com ela ficam prontas em ~1 s, `smoke.sh`
passa, respondem à sonda com o IP do pod no `Host`, o worker fica de pé, saída 0 ao SIGTERM, e uma nota criada antes continua lá depois
de um segundo arranque. `tutor-scaffold` 11/11 e `scaffold` da app 9/9, com o plano a ler os oito; ui:test 2778/2778 sem mudar goldens;
passos `ui`, `newproject` e `csp` do auto-teste PASS no macOS (o auto-teste inteiro não correu); e2e `newproject-golden` 1/1. Nenhum
manifesto foi aplicado num cluster.

**Ao vivo, pelo dono:** o mesmo da O7a com um destes dois, com a chave no Vault e lida para o segredo do projecto antes do primeiro deploy.

## Defeitos encontrados, por corrigir

- **O apply do primeiro plano é recusado numa pasta sem `.terraform.lock.hcl`** (visto na O5 com um `tofu` falso,
  2026-12-22): o hash da configuração lê-se antes do `init`, que escreve o ficheiro de lock, e o `iac_apply_command` diz
  «the configuration changed after this plan». A segunda corrida passa. Numa unidade do Terragrunt já se lê depois do
  `init`; falta fazer o mesmo para o resto (`iac::run`).

## Validação ao vivo (dono, com os serviços dele)

- [ ] OIDC do Vault com um fornecedor de identidade real.
- [ ] Credenciais dinâmicas com um motor de base de dados no Vault.
- [ ] Deploy guiado para um cluster de staging partilhado (canary e blue-green incluídos: preparar, mandar o tráfego, voltar atrás, concluir).
- [ ] A revisão de um PR de infra real (`gh` com sessão).
- [ ] A O5 com um `terragrunt` real: o pipeline numa unidade com `source`, com o JSON do `validate`, do `show` e do `state pull` lido sem linhas de log a estragá-lo; o apply do plano revisto; o drift; o estado e o lock lidos da `.terragrunt-cache`.
- [ ] O infracost com chave (`infracost auth login`) no pipeline de IaC.

## Riscos

Tocar num cluster do dono por engano: os testes e o auto-teste continuam com kubeconfigs temporários; só a checklist ao
vivo usa os reais, e só com o dono.
