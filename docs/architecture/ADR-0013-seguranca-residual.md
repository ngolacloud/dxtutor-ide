# ADR-0013 — A segurança que falta (classificador, terminal, análise, raio de impacto, undo)

- **Estado:** aceite em âmbito (2026-12-16); em curso desde 2026-12-17 — as fatias seguintes detalham-se quando chegar a vez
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
| S6.1 | `kubectl get deploy` e os outros verbos de leitura de infra deixam de ser «perigosos»; `kubectl rollout`/`apply`/`delete` continuam | feita (#327, 2026-12-17) |
| S6.2a | `pip-audit`/`osv-scanner` na análise do candidato (achado em falta = alto, como os outros SCA) | feita (#332, 2026-12-17); a corrida real das duas ferramentas fica para a checklist do dono |
| S6.2b | `clippy` de segurança no candidato: uma lista fechada de lints, a compilar só dentro da sandbox e sem rede | feita (#598, 2026-12-24); detalhe abaixo |
| S6.3 | O undo guarda os ficheiros não seguidos (com tecto de tamanho, dito) | feita (#331, 2026-12-17) |
| S6.4 | O raio de impacto segue os `module_calls` com os valores do plano | feita (#334, 2026-12-17) |
| S6.5 | Medir o risco do `exec`/`run_shell` (quem pode chamar o quê) e fechá-lo ou escrevê-lo | feita (#335, 2026-12-17): o CSP é a barreira, provado pelo passo `csp` e guardado pelo A11 do `arch:check` |
| S6.6 | A máscara da shell interactiva: medir o caso partido e decidir (aviso, ou retenção curta) | feita (#333, 2026-12-17) |

### S6.2b — o clippy na revisão do candidato (decisão do dono, 2026-12-24)

Compilar Rust corre código do candidato (`build.rs`, macros), que ainda ninguém aprovou. Por isso:
- **Só na revisão de integração** (o `finish_issue` não compila) e **só dentro da sandbox do sistema**
  (`OsSandbox::for_candidate`): sem rede, credenciais escondidas, a escrita limitada a uma pasta temporária — nem o checkout,
  nem as pastas do git, nem as caches do cargo. A configuração de sandbox do projecto não conta. O checkout vive na pasta de
  dados da app, que no macOS tem o `keys.json`: o resto dessa pasta fica escondido.
- **Lista fechada** (`secscan::clippy::LINTS`, 15). Bloqueiam: `uninit_assumed_init`, `uninit_vec`, `invalid_value`;
  `transmuting_null`, `transmute_null_to_fn`, `wrong_transmute`, `unsound_collection_transmute`, `eager_transmute`,
  `cast_slice_different_sizes`, `invalid_reference_casting`; `not_unsafe_ptr_arg_deref`, `size_of_in_element_count`. Só
  avisam: `undocumented_unsafe_blocks`, `non_octal_unix_permissions`, `permissions_set_readonly_false`.
- Vão com `--force-warn`: um `#[allow]` do candidato não os esconde. Só contam as linhas acrescentadas, fora de testes.
- Sem sandbox, sem clippy, com uma dependência por descarregar, um `Cargo.lock` em falta ou um candidato que não compila, a
  análise diz que não correu e **não bloqueia**.

Limites: só as features de origem e o alvo desta máquina; cada revisão compila de raiz (56 s neste repositório, num Mac); um
`build.rs` que escreve no checkout falha, e a análise di-lo. As verificações obrigatórias do projecto continuam a correr fora
da sandbox, como antes: é outra decisão.

Provas (macOS): `cargo test -p tutor-eval secscan`, `-p tutor-agent os_sandbox`, `-p dxtutor-ide codev_security` (o clippy
verdadeiro, com um `build.rs` que tenta escrever no checkout e chegar à rede) e as suites completas (1447 testes Rust dos três crates; ui:test 2774/2774, nenhum golden mudou); passo
`clippyReview` do auto-teste PASS (`ran`, porta `security`); e2e não se aplica (o painel não mudou: mostra as ferramentas
que a análise der); checklist do dono não se aplica (não precisa de conta). No Linux só foi provado o que o CI correr.

## Critério de pronto

Cada item com o teste que o reproduzia a passar, ou com o limite medido e escrito aqui com a data.

## Validação ao vivo

Não precisa de conta. A prova 2 inclui um passo do auto-teste por fatia que muda a app (S6.1, S6.3).

## Riscos

Afrouxar o classificador de mais: a fatia S6.1 lista os verbos permitidos (lista fechada), e um verbo desconhecido
continua a perguntar.
