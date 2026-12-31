# O que falta — a fila única do dxtutor-ide

Escrita em 2026-12-21, com a develop e a main iguais. É por aqui que a skill `/adr` escolhe o trabalho: a primeira
linha da secção 1 é a próxima. O detalhe e o estado de cada fatia vivem na tabela do ADR dela; aqui fica a ordem e o que
a trava. Quem fecha uma fatia tira a linha daqui no mesmo commit em que muda o estado no ADR.

## 1. Prontas a começar (por esta ordem)

As R são do [0021](ADR-0021-equipa-de-codevs.md), a equipa de Co-Devs (a R1, o revisor fino, entrou no #702; a R2, a devolução e as issues, está no ramo `feat/r2-devolucao`);
as W são do [0022](ADR-0022-workflow-visual-de-agentes.md), o workflow que os agentes seguem:

| Fatia | O quê | Ainda por fazer se |
|---|---|---|
| W1 | O id estável da issue e a retoma que não a perde | o `SessionMeta` não guarda a issue |
| R3 | O interruptor do revisor, só para humanos, e a revisão de uma pessoa no lugar dele | a porta exige sempre o veredicto do revisor |
| R4 | O orquestrador da sprint, com o commit delegado e um orçamento | `ACTIONS` do `autonomy.rs` não tem `commit` |
| R5 | Mensagens entre Co-Devs e sub-agentes que correm testes | o papel `implementer` só tem ferramentas de ficheiros |
| R6 | O CI e os comentários do PR que o Co-Dev abriu | o `codev_pr` só lê o estado do PR |
| W6a | A regra que confere que nenhum merge perdeu código | a porta não compara o candidato com as linhas dos dois lados |
| W3 | Sem issue não há código, também nos agentes da conta | os `acp_*.rs` não passam pela porta guiada |
| W2 | As ligações entre issues (depois da W1) | o `issue_links` só tem `commit` e `pr` |
| W4 | TDD em qualquer método | a regra `tdd` só corre com `methods::test_first` |
| W12 | O mutation testing das linhas mudadas, só a mostrar (depois da W4) | nenhum código o corre |
| W13 | As cinco barreiras à vista, por issue | o painel da issue não as mostra em sequência |
| W5 | Os padrões de arquitectura escolhidos no plano | o `architecture.toml` só se escreve à mão |
| W7 | O formato do workflow, a validação e a simulação | não há `project/workflow.rs` |
| W8 | O separador que o desenha (depois da W7) | não há `features/workflow/` |
| W6b | O integrador que resolve conflitos (depois da W2 e da W6a) | um conflito só dá os ficheiros |
| N1 | O eval que vai de um prompt a um projecto ([0024](ADR-0024-do-prompt-ao-projecto.md)) | não há a categoria `project` em `evals/` |
| N2 | O brief do projecto, em todas as issues (depois da W1) | nada escreve `docs/spec/brief.md` |
| N3 | A triagem do pedido: pequeno ou produto (depois da N2) | o `Intent` do `codev_project.rs` não tem o tamanho |
| N4 | As fases ligadas (depois da N3) | nenhuma fase propõe a seguinte num botão |
| N5 | O arranque do projecto (depois da N4) | uma issue começa sem verificações nem commit |

A W9 a W11 (a execução, os pares, o fecho do projecto) esperam pela R3 a R5 do ADR-0021. A N6 do 0024 espera pela R4 e pela W9.

À parte desta ordem, já em curso: o [0023](ADR-0023-lingua-do-backend.md), a língua do texto que nasce no Rust, da T6 à T8 (a T5 em PR;
a tabela está no ADR).

Tudo o resto espera por uma resposta do dono (secção 2) ou por uma prova ao vivo (secção 3). Uma resposta da secção 2 traz a
fatia dela para aqui.

## 2. À espera de uma decisão do dono

Uma pergunta de cada vez, com a recomendação primeiro. Nada disto se começa sem resposta escrita no ADR.

| Pergunta | Trava | Recomendação |
|---|---|---|
| O agente da conta pode usar as acções do `ide` que mudam algo (`work.bind`, `incident.*`, `iac.plan`…), pela aprovação da janela? | as fatias depois da A9 ([0010](ADR-0010-ia-pela-conta-da-pessoa.md), «Paridade com o agente v2») | Só leitura até a A6.5 mostrar que o agente usa o `ide` |
| Os termos da Anthropic, da Google e da OpenAI permitem o motor «a tua conta» numa versão publicada? | A0 ([0010](ADR-0010-ia-pela-conta-da-pessoa.md)) | Ler as três páginas; até lá fica atrás do interruptor experimental |
| O rascunho da versão v0.8.0 publica-se ou é substituído? | a próxima versão | Substituir por uma versão nova a partir da main: o rascunho é de 2026-12-16 |
| O TLS passa do `ring` para o `aws-lc`? | nada, por agora | Esperar: o `ring` só está marcado como a descontinuar |

## 3. Provas ao vivo que só o dono corre

As listas estão no fim de cada ADR. Precisam de conta, crédito ou hardware; o resultado escreve-se com a data.

- **0010:** A6 (as CLIs reais, com a conta da pessoa; a A6.7 é uma linha por agente do ecrã das Definições), que mede o que a A3 precisa — a A6.5 diz se o Claude Code edita
  pela ferramenta dele depois do contexto do IDE e se a revisão da shell o apanha; A5 (Co-Dev com um modelo pago).
- **0021:** a R1, o revisor fino com um modelo pago (uma issue com um bug plantado e uma sem ele); a R2, a devolução desse bug até à revisão seguinte.
- **macOS:** um agente agendado com a app em Aplicações (a checklist em [agents-sessions](../areas/agents-sessions.md)).
- **0024:** o ponto de partida da N1, com um modelo pago e um tecto de $10 (depois de a N1 entrar).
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
