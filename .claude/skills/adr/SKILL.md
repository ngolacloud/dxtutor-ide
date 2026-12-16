---
name: adr
description: >-
  Leva um ADR do dxtutor-ide até «pronto e validado ao vivo», uma fatia por PR. «/adr 10» trabalha o ADR-0010;
  «/adr» sem número pega no primeiro ADR por acabar pela ordem do docs/architecture/README.md (0009 → 0016).
  Usar quando o dono pede para implementar, continuar ou fechar um ADR, ou a próxima fatia do plano.
  Nunca faz merge, nunca publica um release, nunca gasta crédito de modelos sem o dono.
---

# /adr [número]

Leva um ADR até «pronto» (as quatro provas do `docs/architecture/README.md`), **uma fatia = um ramo = um commit = um PR
para a `develop`**. Fala com o dono em pt-AO (pré-AO90).

## 0. Antes de tudo

1. Lê o `docs/architecture/README.md` (a definição de «pronto» e a ordem) e o ADR pedido. Sem número: o primeiro da
   ordem cuja tabela de fatias ainda tem uma linha `por fazer`.
2. Lê o `docs/harness/lessons.md` (quando existir: fatia H9.2) — os erros que já se cometeram e como se evitam.
3. Escolhe a **primeira fatia `por fazer`** cujas dependências estão `feita`. Uma fatia que precisa de uma decisão do
   dono, de uma conta, de crédito ou de hardware **não se começa**: diz ao dono o que falta e passa à seguinte.
4. Vê se já há um PR aberto para ela (`gh pr list --search "<id da fatia>"`). Se há, continua esse; não abras outro.

## 1. Onde se trabalha

- **Nunca no checkout principal** (é partilhado por outras sessões): `git fetch origin && git worktree add
  .worktrees/<id-da-fatia> -b <tipo>/<id-da-fatia> origin/develop`. Todos os comandos com caminho absoluto e
  `cd "$W" || exit 1`.
- Nada de `git stash` nu, nada de `rm -rf` em `.worktrees/` (remove-se com `git worktree remove <caminho>`, uma de cada
  vez), nada de `push --force`, nada dos scripts `prod-*`/`smoke-prod-*`.
- O alvo do cargo é partilhado entre worktrees: depois de trocar de ramo, `cargo clean -p <crate tocado>` antes de
  confiar num resultado. Uma compilação cargo de cada vez (a máquina tem outras sessões).
- `node`/`npm` via nvm: `export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"`.

## 2. Fazer

- Segue o `CLAUDE.md` (as regras da área que a fatia toca) e as skills `extract-feature`, `add-port-adapter`,
  `ui-golden-check` quando se aplicam.
- Regras no Rust; a UI nunca compõe um comando que corre; o que muda algo fora do editor passa pelo diálogo partilhado
  e pela auditoria.
- Comando Tauri novo: `async`, na `IPC-MATRIX.md`, e o argumento de pasta chama-se `root`.
- **Um golden nunca se regenera para passar.** Um diff de golden é um defeito do código, salvo decisão escrita do dono.
- Um defeito encontrado fora da fatia **anota-se** (no ADR ou numa pergunta ao dono), não se corrige de passagem.

## 3. As quatro provas (todas antes do PR)

1. **Testes automáticos:** `npm run ui:build`, `npm run ui:test`, `npm run arch:check`, os `cargo test` dos crates
   tocados (quando existir: `scripts/verify.sh`, que os escolhe pelos caminhos — fatia H9.3). Zero diff de golden.
2. **Auto-teste na app real, fora do ecrã:** um passo PERMANENTE em `ui-app/src/platform/desktop/selftest.ts` que prova a
   fatia; corre com `env -u WAYLAND_DISPLAY GDK_BACKEND=x11 xvfb-run -a sh scripts/selftest.sh` (nunca no ecrã da
   pessoa). O veredicto é o JSON do relatório (`"errors": []`, `"stepErrors": {}`), não o fim do log.
3. **e2e** (`CI=1 npx playwright test -c ui-app/e2e/playwright.config.ts <nome>`) quando a fatia mexe na UI. `CI=1`
   para nunca reutilizar o servidor de outra sessão.
4. **Checklist ao vivo do dono** só quando precisa de conta, crédito ou hardware: escreve os passos no ADR; o dono
   corre-os e a data e o resultado ficam lá. Corridas com crédito (CLIs reais de agentes, modelos pagos) só com o OK do
   dono, poucas e curtas, e diz quanto gastaram.

Uma prova que não se aplica escreve-se «não se aplica» com o porquê. Nunca fica em branco.

## 4. Entregar

1. Actualiza a linha da fatia no ADR: `em PR #N` e as provas com o resultado (ex.: «ui:test 2412/2412; passo `vault`
   PASS; e2e não se aplica»).
2. Se aprendeste um erro novo que outra sessão repetiria, acrescenta-o ao `docs/harness/lessons.md` no mesmo commit.
3. Se a fatia muda uma acção da UI, actualiza o `notes.ts` da feature e corre `npm run docs:notes`.
4. **Um commit, sem qualquer trailer de atribuição a IA** (nem `Co-Authored-By: Claude`, nem «Generated with»), push e
   `gh pr create --base develop` com o resumo e as quatro provas. O corpo do PR também sem atribuição a IA.
5. **Nunca faças merge.** O dono diz «faz merge do #N». Antes de um merge pedido: CI verde no JSON
   (`gh pr checks <N> --json bucket`), ramo em dia com a `develop`.
6. Quando o PR entra, a linha passa a `feita (#N, AAAA-MM-DD)`; quando todas as fatias estão feitas e a checklist ao
   vivo tem data, o ADR passa a «pronto» no README. Remove a worktree (`git worktree remove`).

## 5. Parar e perguntar

Pára e pergunta ao dono (uma pergunta curta, com a recomendação primeiro) quando: a decisão é de produto ou de UI
aprovada; a fatia precisa de conta, crédito, hardware ou de um cluster real; os termos de um fornecedor estão em causa;
um teste só passa mudando um golden ou baixando uma métrica; ou o ADR está errado. Nunca contornes uma regra para
acabar a fatia.
