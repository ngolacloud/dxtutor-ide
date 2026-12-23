# ADR-0012 — O backend limpo (módulos grandes, git só pelo backend, CSP dos estilos, dependências)

- **Estado:** aceite em âmbito (2026-12-16); em curso desde 2026-12-17 — as fatias seguintes detalham-se quando chegar a vez
- **Data:** 2026-12-16
- **Decisor:** responsável do projecto
- **Relacionado:** ADR-0002/0006 (fechados), `docs/architecture/ARCHITECTURE.md` (§6, CSP), `docs/v2/AUDIT-r23.md`
  (L544), `docs/architecture/MIGRATION.md` (E12), PR #248

## Contexto

A UI ficou em camadas; o backend cresceu por acumulação. `src-tauri/src/codev_agent.rs` tem ~7 500 linhas (arranque
da sessão, política, reservas, porta guiada, revisão de hunks, diff do turno, compactação) e `src-tauri/src/lib.rs`
~67 KB (registo de comandos, arranque, estado). A UI ainda corre `git …` cru pelo `exec` em vários sítios
(`platform/desktop/git.ts`, p.ex. a linha 90), onde o backend já tem comandos `git_*` com as regras. O CSP da app ainda
tem `style-src 'unsafe-inline'` e o `dangerousDisableAssetCspModification`. A E12 do `MIGRATION.md` está por confirmar.
O PR #248 (ureq 2 → 3) não compila sem migrar o código; o `sha2` 0.11 também pede código.

## Decisão

1. `codev_agent.rs` parte-se por responsabilidade (sessão, política e portas, reservas, hunks, turno, compactação) em
   módulos com testes próprios, sem mudar comportamento nem a ordem das verificações.
2. `lib.rs` fica só com a composição; o registo de comandos e o estado vão para módulos próprios (o A1–A3 continua a
   bater certo).
3. Toda a operação git que a UI faz passa por um comando `git_*` do backend com as regras (`--no-ext-diff
   --no-textconv`, `ref_arg_ok`, sem `--force`); o `exec` deixa de aceitar `git` vindo da UI quando o último sair.
4. Os estilos inline saem (classes), e o CSP passa a `style-src 'self'`; o `dangerousDisableAssetCspModification` sai se
   a medição mostrar que já não é preciso.
5. As dependências bloqueadas migram com o código (ureq 3, sha2 0.11) numa fatia cada.

## Fatias (a detalhar quando começar)

| Id | O quê | Estado |
|---|---|---|
| B1 | Confirmar a E12 do `MIGRATION.md` (medir; fechar ou criar a fatia) | feita (#330, 2026-12-17): a E12 confirmada e corrigida no `tutor-track` |
| B2a–B2m | `codev_agent.rs` por módulos, byte a byte: `project_trust`, `file_claims`, `providers`, `issue_flow`, `rule_gates`, `decisions`, `lifecycle`, `budget`, `hunk_gate`, `session_tools`, `turn_end`, `turn_report`, `session_setup` (5639 linhas ficam no pai) | feitas (#337, #338, #342–#344, #346–#353, 2026-12-17) |
| B2n | Os testes do pai (`mod tests`, ~3400 linhas) num ficheiro, como os `gateway_tests`/`worktree_tests`: 5639 → 2228 linhas; a mesma lista de 74 testes, iguais tirando o que o `rustfmt` reembrulhou | feita (2026-12-18) |
| B2o | O turno num módulo (`turn`: o `send`/`send_with_images`) e o que o anfitrião verifica à volta de uma escrita noutro (`write_gates`: os ficheiros que um `bash` mudou contra o âmbito, a porta guiada da E4, a reescrita da E1): 2228 → 1289 linhas no pai, o código igual tirando o `pub(super)` e uma assinatura que o `rustfmt` reembrulhou; os mesmos testes | feita (2026-12-19) |
| B2… | O `start` e o que só ele usa | fechada sem se fazer (decisão do dono, 2026-12-21): o pai tem 1292 linhas, abaixo das ≈ 1500 do critério |
| B5a | `lsp.rs` por módulos, como a B2: `resolver` (encontrar e lançar o programa), `wire` (o protocolo), `sessions` (do arranque ao pedido, a porta de aprovação), `config` (os overrides e o registo efectivo), `diagnostics` (a cache e a ferramenta do agente) e os quatro módulos de testes, cada um no seu ficheiro. Os 29 comandos ficam no pai: 3361 → 1121 linhas. Só mudou a visibilidade e o que o `rustfmt` reembrulhou; os mesmos nomes de testes | em PR #506 (2026-12-22): `cargo test -p dxtutor-ide` verde (490 na lib); ui:test 2399/2399, zero diff de golden; arch:check verde; passos `ui`, `lspOverrides` e `csp` PASS no macOS, com os mesmos valores da develop; `lspResources` não correu (sem `typescript-language-server` na máquina); e2e não se aplica (só Rust) |
| B5b | `board.rs` por módulos, como a B2: `audit` (as linhas de auditoria do que o IDE faz fora do editor), `commits` (o que o git diz dos commits e a ligação às issues), `prompt` (o prompt de uma issue), `plan` (o plano paralelo da sprint e a verificação de âmbito) e os testes no seu ficheiro. Os comandos ficam no pai: 2436 → 988 linhas. Só mudou a visibilidade e o que o `rustfmt` reembrulhou; os mesmos 14 testes | em PR (2026-12-23): `cargo test -p dxtutor-ide` verde (511 na lib); ui:test 2785/2785, zero diff de golden; arch:check verde; auto-teste na app real (macOS): 18 passos PASS (`project*`, `tasksProject`, `board`, `audit`, `deploy`, `runbook`, `worktrees`, `integration`, `launchpad`, `testing`, `codevProject`, `csp`, `ui`), com a mesma forma de resultado da develop; `iac` não correu (sem OpenTofu nem Terraform na máquina); e2e e ao vivo não se aplicam (só Rust) |
| B5c | `codev_review.rs` por módulos, como a B2: `risk` (aceitar e revogar um risco), `reviewer` (o briefing, a `review_verdict` e o agente que revê) e `integration` (a integração); 1961 → 1232 linhas no pai, o código igual tirando três `pub(super)`. Provas: os 490 testes da lib (os mesmos, `tests.rs` sem mudanças); auto-teste: não corrido, só muda código de sítio; e2e e ao vivo: não se aplicam (só Rust) | em PR #503 |
| B4 | `lib.rs` só composição: os DTOs dos cursos, do estudo e das missões e os seus mappers num módulo (`dto`, reexportado com `pub(crate) use dto::*`, por isso os `crate::CourseDto`/`crate::report_dto`… de quem os usa não mudam; o `TelemetryDto` passa a `pub(crate)`, o que na raiz já era), os testes deles com eles, o do scaffold da arquitectura nos testes do `agent.rs`, e as notas da Etapa 3 sobre onde foi cada comando trocadas por um parágrafo (o `use commands::…` é o índice): 1735 → 764 linhas, só os módulos, o estado gerido, o `setup` e o registo dos comandos; os mesmos 431 testes da lib | feita (2026-12-20) |
| B3a–B3c | O `git` cru da UI → comandos `git_*`: a pasta aberta (`git_opened`/`git_head_texts`), o grafo (`git_graph`, #365), o ramo e o repositório (`git_init`/`git_checkout`/`git_create_branch`/`git_tag`/`git_delete_branch`, #366) | feitas (2026-12-18) |
| B3d | O commit do Source Control (`git_commit_changes`: o índice como está, os ficheiros do painel inteiros ou com o índice vazio, identidade e secret scan) e o merge do grafo e do gitflow (`git_merge_branch`: `--no-ff`, conflitos ficam a meio, o resto desfeito) | feita (2026-12-18) |
| B3e | A identidade git (`git_identity`: o pane Conta do `bridge.ts` e o «meu» do Project) e os commits que o Project liga às issues (`git_stamps`), que a página lia pelo `exec`. O amend já passa pelo secret scan (#373); a continuação e o abandono de uma operação pausada já eram o `git_merge` (os comandos do diálogo são só o texto mostrado) | feita (2026-12-19) |
| B3f | O `exec` recusa `git` (`bridge::git_refused`: o nome do programa, `git`/`git.exe` em qualquer caixa, `GIT_VIA_EXEC`) salvo no auto-teste (`DXTUTOR_SELFTEST`), que verifica o repositório com o próprio git — um leitor independente do código que testa; o `git`/`gitOk` saíram do contexto desktop (o `gitOk` já não tinha quem o chamasse) e o A12 do `arch-check` reprova um `git` pelo `exec` escrito na página. Regra de estrutura, não fronteira de segurança: um `sh -c` continua a correr tudo, a barreira é o CSP | feita (2026-12-19) |
| B6a | Os atributos `style="…"` do Studio de arquitectura (47) → classes (`features/arch/styles.css` e as utilitárias `u-*` do `app/styles/util.css`), o `cursor` do SVG como atributo de apresentação e a cor do painel posta no elemento. Sem golden. Uma métrica nova do `ui-metrics.sh` conta-os (338 → 291) e só desce | feita (#413, 2026-12-21): estilos calculados iguais no Chromium em 96 cenas, 2974 elementos; ui:test 2183/2183, zero diff de golden; e2e 47/47; passos `archRules` e `csp` PASS |
| B6b | As vistas sem golden com mais atributos: `team.ts` (12), `pair.ts` (9), as de `testing/ui` (14, saíram com o redesenho de 2026-12-22), `studio.ts` (7), `changelog.ts` (6). Os valores calculados viajam em `data-sty-*` e o `app/drawn-styles.ts` põe-nos no elemento; a métrica passa de 261 a 199 | em PR (`refactor/b6b-inline-styles`, 2026-12-22): estilos calculados iguais no Chromium em 21 cenas, 1415 elementos, antes de três letras passarem à escala nova (11,5→12, 12,5→13 e 14→15 px); ui:test 2404/2404, zero diff de golden; passos `team`, `studio`, `changelog` e `csp` PASS; e2e no CI |
| B6c | O resto sem golden, com 1 a 4 por ficheiro (`platform/desktop`, `tabs`, `search`, `run`, `remote`, `welcome`, `runner`, `panel`, `hood`, `quota`, `project`, `codebase`…) e o `#toast` do `index.html`. O `tests/drawn-styles.test.ts` reprova um atributo novo fora das vistas com golden. O `#toast` fica de fora: o `opacity:0` do atributo dele ganha à classe `.show`, por isso os avisos rápidos nunca se vêem, e corrigi-lo muda o que se vê (PR próprio) | em PR (`refactor/b6c-inline-styles`, 2026-12-22): 199 → 124; estilos calculados iguais no Chromium em 22 cenas, 718 elementos; auto-teste na app real (`ui`, `account`, `run`, `search`, `hoodReal`, `team`, `project`, `remote`, `csp`), falta a `outline` e o `panel`, que param com o ecrã do Mac bloqueado, com ou sem esta mudança |
| B6d | As extensões (`ext.ts`, 10 atributos): `ex-page`/`ex-head`/`ex-acts` na feature, `u-m0`/`u-mt8`/`u-mt12` e `hidden` no resto, e a cor do ícone em `data-sty-bg`. **Decisão do dono (2026-12-23): os goldens da B6 podem mudar de `style="…"` para classe ou `data-sty-*`; cada diff mostra-se antes, e qualquer outra diferença pára a fatia.** | feita (#588, 2026-12-23): 109 → 99; o golden das extensões mudou só nesses atributos; estilos calculados e posições iguais no Chromium em 18 cenas, 550 elementos; ui:test 2749/2749; auto-teste na app real (macOS): `ui`, `extStyles` (novo), `extensions` e `csp` PASS; e2e `boot`, `acceptance`, `lsp-fallback` e `layout` 12/12; ao vivo: não se aplica (sem conta, crédito ou hardware) |
| B6e | O Code review e o «Under the hood» (`codereview.ts` e o anel da nota do `doc-view.ts`): as cores dos estados e das classes de achado pelas `.tag.live/.bad/.warn` que já existiam (e `opp`/`other`), `cr-runs`/`rv-ev`/`cr-hood` na feature, `u-*` no resto, e o arco do anel em `data-sty-deg`. O passo `review` do auto-teste só esperava pelo texto em português (em inglês acabava antes dos analisadores): espera na língua da interface e verifica os estilos | feita (#589, 2026-12-23): 99 → 84; o golden mudou só nesses atributos (24); estilos calculados e posições iguais no Chromium em 41 cenas, 1619 elementos; ui:test 2750/2750; auto-teste na app real (macOS): `ui`, `codereview`, `review`, `hoodReal` e `csp` PASS; e2e `boot`, `acceptance`, `hood-real` e `layout` 12/12; ao vivo: não se aplica |
| B6f | O quadro do browser (`board.ts`): `u-mla` no sprint do cartão, `kb-pts`/`kb-empty`/`kc-you` na feature, a cor do assistente em `data-sty-bg` e a barra em `data-sty-w`. **Decisão do dono (2026-12-23): dois tamanhos que a escala não tem arredondam-se, os pontos do sprint de 11,5 para 12 px e o título do quadro vazio de 14 para 15 px** (vale só para esta fatia) | feita (#590, 2026-12-23): 84 → 73; o golden mudou só nesses atributos (28); estilos calculados e posições iguais no Chromium em 27 cenas, 1949 elementos, com os dois arredondamentos aplicados também ao estado antigo; ui:test 2752/2752; auto-teste na app real (macOS): `ui`, `board` (verifica os estilos), `tasksProject` e `csp` PASS; e2e `boot`, `acceptance`, `locale`, `project` e `layout` 16/16; ao vivo: não se aplica |
| B6g | A Infra (`infra.ts`, o painel do projecto e a janela da promoção bloqueada): as bolinhas pelas `u-bg-*` (a `.pdot.off` continua a ganhar), `ip-rt`/`ip-kube`/`ip-fld` na feature e `ip-still` nas linhas que não abrem nada, sem `!important` porque o código volta a pôr o cursor de mão nas que abrem | em PR (2026-12-23): 73 → 57; o golden mudou só nesses atributos (47); estilos calculados e posições iguais no Chromium em 42 cenas, 3280 elementos; ui:test 2752/2752; auto-teste na app real (macOS): `ui`, `infra`, `infraProject` (verifica os estilos) e `csp` PASS; e2e `boot`, `acceptance`, `ops` e `layout` 11/11; ao vivo: não se aplica |
| B6h → B6j | As outras com golden, uma por fatia (atributos nos snapshots): Co-Dev (51), visualizador (81), Source Control (106), e o depurador (4). Mostra-se o diff ao dono antes de o golden mudar, e um tamanho de letra fora da escala pergunta-se. Um valor fixo passa a classe (`u-mla`); um calculado passa a `data-*` aplicado depois de desenhar | por fazer (aprovadas em 2026-12-23, ver a B6d) |
| B8 | A base do Project dava `database is locked` na primeira abertura com o disco saturado. Medido com um VFS de teste em que cada `fsync` demora: o SQLite grava em disco com a base trancada em dois sítios, a passagem de uma base nova a WAL (4 `fsync`) e o fecho da última ligação (2), e quem abre entretanto esgotava os 5 s. Só quem está a ABRIR espera ali, por isso a abertura passa a esperar até 60 s (`OPEN_WAIT`) e as escritas continuam nos 5 s (`BUSY_WAIT`). O `NO_CKPT_ON_CLOSE` não foi preciso: o que se pode perder num corte de energia fica igual | feita (#466, 2026-12-22): `first_open_slow_disk` 3/3 (com a espera antiga, 0/3); ui:test 2266/2266; arch:check verde; passos `ui`, `board` e `project` PASS no macOS; e2e não se aplica (sem mudança de UI). A corrida com três auto-testes e o disco saturado não se repetiu: o disco lento é o do teste |
| B7 | `style-src 'self'` no CSP e fora o `dangerousDisableAssetCspModification`, com o passo `csp` do auto-teste a prová-lo; as `<style>` criadas em execução (extensões e PairCode) saem ou passam a `adoptedStyleSheets` | por fazer (depois da B6) |
| B3a–B3d | ureq 3 em todos os crates, com o comportamento do ureq 2 (sem proxy do ambiente, os mesmos redireccionamentos, TLS com ring, JSON compacto; a `web_fetch` com resolvedor próprio), em vez do #248; sha2 0.11 (#288) | feitas (#356–#359, 2026-12-18) |

### Como se prova que a B6 não muda o que se vê

Capturar cada `innerHTML` que os testes desenham antes e depois da mudança, abrir os dois no Chromium e comparar os
estilos calculados e os rectângulos de cada elemento. Marcar cada cena com o ficheiro de teste e ordenar: os ficheiros
não correm sempre pela mesma ordem. Na B6a foram 96 cenas e 2974 elementos.

## Critério de pronto

Nenhum ficheiro do `src-tauri/src` com mais de ~1 500 linhas sem justificação escrita; nenhum `git` cru vindo da UI; CSP
sem `'unsafe-inline'`; as dependências bloqueadas actualizadas ou com o motivo no `deps`.

## Validação ao vivo

Não precisa de conta. A prova 2 é o auto-teste inteiro (o passo `csp` prova o CSP novo na app real).

## Riscos

Partir o `codev_agent.rs` mudar a ordem de uma verificação de segurança: cada fatia só move código, e os testes de
ordem (política → arquitecto → papéis → porta guiada → reservas) correm em cada uma.
