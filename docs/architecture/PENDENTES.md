# O que falta — a fila única do dxtutor-ide

Escrita em 2026-12-21, com a develop e a main iguais. É por aqui que a skill `/adr` escolhe o trabalho: a primeira
linha da secção 1 é a próxima. O detalhe e o estado de cada fatia vivem na tabela do ADR dela; aqui fica a ordem e o que
a trava. Quem fecha uma fatia tira a linha daqui no mesmo commit em que muda o estado no ADR.

## 1. Prontas a começar (por esta ordem)

Nenhuma. A K10d, a última fatia dos cursos em lições ([0019](ADR-0019-cursos-em-licoes.md)), entrou pelo #696.

Tudo o resto espera por uma resposta do dono (secção 2) ou por uma prova ao vivo (secção 3). Uma resposta da secção 2 traz a
fatia dela para aqui.

## 2. À espera de uma decisão do dono

Uma pergunta de cada vez, com a recomendação primeiro. Nada disto se começa sem resposta escrita no ADR.

| Pergunta | Trava | Recomendação |
|---|---|---|
| O agente da conta pode usar as acções do `ide` que mudam algo (`work.bind`, `incident.*`, `iac.plan`…), pela aprovação da janela? | as fatias depois da A9 ([0010](ADR-0010-ia-pela-conta-da-pessoa.md), «Paridade com o agente v2») | Só leitura até a A6.5 mostrar que o agente usa o `ide` |
| O workflow visual dos agentes é aceite com esta ordem, e o que se responde às quatro perguntas dele (o `trivial` fora de uma corrida, o TDD nos projectos que já existem, quem confirma uma ligação, se o mutation testing fecha a porta logo)? | a W1 a W13 ([0022](ADR-0022-workflow-visual-de-agentes.md)) | Aceitar e começar pela W1: hoje uma conversa retomada perde a issue. A W9 a W11 esperam pela R2 a R5 do ADR-0021 |
| Os termos da Anthropic, da Google e da OpenAI permitem o motor «a tua conta» numa versão publicada? | A0 ([0010](ADR-0010-ia-pela-conta-da-pessoa.md)) | Ler as três páginas; até lá fica atrás do interruptor experimental |
| O rascunho da versão v0.8.0 publica-se ou é substituído? | a próxima versão | Substituir por uma versão nova a partir da main: o rascunho é de 2026-12-16 |
| O TLS passa do `ring` para o `aws-lc`? | nada, por agora | Esperar: o `ring` só está marcado como a descontinuar |

## 3. Provas ao vivo que só o dono corre

As listas estão no fim de cada ADR. Precisam de conta, crédito ou hardware; o resultado escreve-se com a data.

- **0010:** A6 (as CLIs reais, com a conta da pessoa; a A6.7 é uma linha por agente do ecrã das Definições), que mede o que a A3 precisa — a A6.5 diz se o Claude Code edita
  pela ferramenta dele depois do contexto do IDE e se a revisão da shell o apanha; A5 (Co-Dev com um modelo pago).
- **macOS:** um agente agendado com a app em Aplicações (a checklist em [agents-sessions](../areas/agents-sessions.md)).
- **0014:** P8, o PairCode em duas máquinas.
- **0015:** a O6b num cluster de staging (3 passos no ADR); a O7a, a O7b e a O7c com um repositório e um cluster reais; a O5 com um `terragrunt` real; OIDC e credenciais dinâmicas do Vault, canary e blue-green num cluster de staging, revisão de um PR de infra
  real, infracost com chave.
- **0013:** a corrida real do `pip-audit` e do `osv-scanner`.

## 4. Travado por terceiros

- **crossterm 0.29 e ratatui 0.30:** à espera de um `tui-textarea` compatível (o 0.7.0 prende os antigos).
- **Tauri 2.13:** regressão medida (a pré-visualização falha e um arranque fica preso). Fica-se no 2.12; o
  `.github/dependabot.yml` já o ignora. Volta a medir-se com um `wry` novo.
- **G10, G11 (0018):** o flame graph precisa de `perf` autorizado na máquina; os logs das clouds, de contas reais.

## 5. Adiado de propósito

On-call e alertas, custo e inventário da cloud, CloudTrail, catálogo e GitOps com Argo CD: faltam fontes de dados reais e
o dono decidiu não as inventar (Q9 e Q10 do `docs/v2/AUDIT-r23.md`).
