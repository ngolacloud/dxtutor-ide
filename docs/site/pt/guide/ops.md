# Infra, Ops e deploy

Estas vistas lêem as ferramentas reais do projecto. Por omissão só lêem: tudo o que muda alguma coisa é um comando que vês por inteiro e aprovas.

![O painel Infra do projecto aberto](/img/infra.png)

## Infra

Mostra o que corre na tua máquina, os ambientes do projecto e o que falta para o entregar. O botão do Co-Dev ao lado de um problema pergunta-lhe a causa; o das peças em falta pede-lhe uma proposta.

## Ops

**Ops: IaC Plan, Kubernetes and Cloud**, na paleta, junta:

- o plano da infraestrutura como código, com o que muda, os riscos e o custo;
- o estado do Kubernetes;
- os runbooks do repositório, passo a passo;
- a exportação de evidências para auditoria.

## Deploy guiado

**Deploy: Guided Deploy to Staging or Production** leva uma versão até ao cluster em oito passos: destino, identidade, segredos, verificações, estratégia, aprovação, rollout e registo.

As verificações incluem a assinatura da imagem, as vulnerabilidades e a saúde do ambiente. Uma que falhe bloqueia o deploy, ou exige um motivo escrito. Podes entregar a versão de uma vez, a uma parte dos utilizadores (canary) ou lado a lado com a antiga (blue-green).

## Segredos no Vault

O IDE liga-se ao HashiCorp Vault para ler segredos e pedir credenciais que expiram. Os segredos nunca viajam com os manifestos: o cluster lê-os do Vault.

Detalhes em [Ops](/pt/reference/actions/ops), [Deploy guiado](/pt/reference/actions/deploy) e [Vault](/pt/reference/actions/vault).
