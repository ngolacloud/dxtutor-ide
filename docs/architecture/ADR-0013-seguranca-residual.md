# ADR-0013 — A segurança que falta (classificador, terminal, análise, raio de impacto, undo)

- **Estado:** aceite em âmbito (2026-12-16); por começar — as fatias detalham-se quando chegar a vez
- **Data:** 2026-12-16
- **Decisor:** responsável do projecto
- **Relacionado:** `docs/v2/AUDIT-security.md` (S4b L146–147, S5 L164–167), `docs/v2/NOTAS-r23.md` §3 (L232, L235–237),
  `crates/tutor-agent/src/permissions/shell.rs`

## Contexto

O plano S1–S5 está feito. Ficaram, medidos e escritos:
- **Defeito confirmado:** o classificador do Co-Dev chama «faz deploy» (perigoso) a `kubectl get deploy` — vê a
  palavra `deploy` (`permissions/shell.rs`, ~L592–597); os testes não têm esse caso.
- S4b: o `clippy` com as regras de segurança e o `pip-audit`/`osv-scanner` na análise do candidato.
- Um segredo partido entre duas leituras de uma shell INTERACTIVA ainda pode passar a máscara (nas tarefas já não).
- O `exec`/`run_shell` continuam a ser a shell da pessoa (a barreira contra um script é o CSP): o risco residual do S5
  está descrito mas não medido.
- O raio de impacto do IaC pára na fronteira de um módulo.
- O undo do git não cobre os ficheiros não seguidos (o `git stash create` só cobre os seguidos): perder trabalho.

## Decisão

Uma fatia por item, cada uma com o teste que reproduz o problema ANTES da correcção. O classificador decide pelo verbo
do programa (`kubectl get|describe|logs|top` é leitura, como os runbooks já fazem com `policy::read_only`), nunca por uma
palavra solta. Nada desliga uma protecção para fazer passar um teste.

## Fatias (a detalhar quando começar)

| Id | O quê | Estado |
|---|---|---|
| S6.1 | `kubectl get deploy` e os outros verbos de leitura de infra deixam de ser «perigosos»; `kubectl rollout`/`apply`/`delete` continuam | por fazer |
| S6.2 | `clippy` de segurança e `pip-audit`/`osv-scanner` na análise do candidato (achado em falta = alto, como os outros SCA) | por fazer |
| S6.3 | O undo guarda os ficheiros não seguidos (com tecto de tamanho, dito) | por fazer |
| S6.4 | O raio de impacto segue os `module_calls` com os valores do plano | por fazer |
| S6.5 | Medir o risco do `exec`/`run_shell` (quem pode chamar o quê) e fechá-lo ou escrevê-lo | por fazer |
| S6.6 | A máscara da shell interactiva: medir o caso partido e decidir (aviso, ou retenção curta) | por fazer |

## Critério de pronto

Cada item com o teste que o reproduzia a passar, ou com o limite medido e escrito aqui com a data.

## Validação ao vivo

Não precisa de conta. A prova 2 inclui um passo do auto-teste por fatia que muda a app (S6.1, S6.3).

## Riscos

Afrouxar o classificador de mais: a fatia S6.1 lista os verbos permitidos (lista fechada), e um verbo desconhecido
continua a perguntar.
