# ADR-0012 — O backend limpo (módulos grandes, git só pelo backend, CSP dos estilos, dependências)

- **Estado:** aceite em âmbito (2026-12-16); por começar — as fatias detalham-se quando chegar a vez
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
| B1 | Confirmar a E12 do `MIGRATION.md` (medir; fechar ou criar a fatia) | por fazer |
| B2… | `codev_agent.rs` por módulos (uma responsabilidade por fatia) | por fazer |
| B… | `lib.rs` só composição | por fazer |
| B… | O `git` cru da UI → comandos `git_*` (uma área por fatia), e por fim o `exec` recusa `git` | por fazer |
| B… | `style-src 'self'` e o `dangerousDisableAssetCspModification` | por fazer |
| B… | ureq 3 (#248), sha2 0.11 | por fazer |

## Critério de pronto

Nenhum ficheiro do `src-tauri/src` com mais de ~1 500 linhas sem justificação escrita; nenhum `git` cru vindo da UI; CSP
sem `'unsafe-inline'`; as dependências bloqueadas actualizadas ou com o motivo no `deps`.

## Validação ao vivo

Não precisa de conta. A prova 2 é o auto-teste inteiro (o passo `csp` prova o CSP novo na app real).

## Riscos

Partir o `codev_agent.rs` mudar a ordem de uma verificação de segurança: cada fatia só move código, e os testes de
ordem (política → arquitecto → papéis → porta guiada → reservas) correm em cada uma.
