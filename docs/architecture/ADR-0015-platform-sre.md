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
| O6 | A imagem do `dx-secret-check` (construir, publicar, o passo deixa de dizer «não disponível») | por fazer |
| O7 | «Golden paths»: a definição (dono) e depois o separador | por fazer (**dono**) |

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
