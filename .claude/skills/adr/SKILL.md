---
name: adr
description: >-
  Continua o trabalho dos ADR do dxtutor-ide pela fila docs/architecture/PENDENTES.md, uma fatia por PR, até «pronto
  e validado». «/adr» pega na próxima fatia da fila; «/adr 11» na próxima do ADR-0011; «/adr U7p20» nessa fatia;
  «/adr list» só mostra o que está pronto a começar e o que espera pelo dono. Usar quando o dono pede para continuar,
  implementar ou fechar um ADR, ou a próxima fatia do plano, incluindo numa conta ou máquina nova. Nunca faz merge,
  nunca publica uma versão, nunca gasta crédito de modelos sem o dono.
---

# /adr [número | fatia | list]

Leva um ADR até «pronto» (as quatro provas do `docs/architecture/README.md`), **uma fatia = um ramo = um commit = um PR
para a `develop`**. Fala com o dono em pt-AO (pré-AO90).

Tudo o que é preciso está no repositório: esta skill serve de qualquer conta Claude ou máquina com um clone de
`ngolacloud/dxtutor-ide`. Não contes com a memória de sessões anteriores.

## 0. Antes de tudo

1. `git fetch -q origin` e lê a fila **da develop**, não do checkout, que pode estar atrasado:
   `git show origin/develop:docs/architecture/PENDENTES.md`.
2. `/adr list`: mostra a secção 1 (prontas) e a 2 (perguntas ao dono) e pára.
3. Escolhe: sem argumento, a primeira linha da secção 1; com um número, a primeira fatia aberta desse ADR; com um id
   (`U7p20`), essa. Uma fatia das secções 2 a 5 **não se começa**: diz ao dono a pergunta ou o que falta, e pára.
4. Lê o ADR inteiro, o `docs/architecture/README.md` (a definição de «pronto»), o `docs/harness/lessons.md` (os erros que
   já se cometeram) e o ficheiro da área em `docs/areas/`.
5. **Confirma que ainda está por fazer** (a coluna «Ainda por fazer se»). Se já estiver feita, corrige a linha, di-lo e
   passa à seguinte.
6. **Confirma que ninguém a tem:** `gh pr list --search "<id>"`, `git ls-remote origin 'refs/heads/*'` e
   `git worktree list`. Se alguém a tem, pára e diz quem.

## 0b. Na primeira vez numa conta ou máquina

- Ferramentas: Node pelo nvm, Rust estável pelo `rustup`, `gh auth status` com acesso ao repositório,
  `xvfb-run`, e `npx playwright install chromium` para o e2e.
- A autorização não passa de uma conta para a outra: o dono diz, nesta sessão, se podes empurrar ramos e abrir PRs. O
  merge pede-se sempre, PR a PR.
- O repositório é público: nada de dados pessoais, chaves ou caminhos da máquina do dono em commits, PRs ou issues.

## 1. Onde se trabalha

- **Nunca no checkout principal** (é partilhado por outras sessões): `git fetch origin && git worktree add
  .worktrees/<id-da-fatia> -b <tipo>/<id-da-fatia> origin/develop`. Todos os comandos com caminho absoluto e
  `cd "$W" || exit 1`.
- Nada de `git stash` nu, nada de `rm -rf` em `.worktrees/` (remove-se com `git worktree remove <caminho>`, uma de cada
  vez), nada de `push --force`, nada dos scripts `prod-*`/`smoke-prod-*`.
- O alvo do cargo é partilhado entre worktrees: depois de trocar de ramo, `cargo clean -p <crate tocado>` antes de
  confiar num resultado. Uma compilação cargo de cada vez (a máquina tem outras sessões).
- Uma worktree nova precisa de `npm ci`, de `mkdir -p ../.target && ln -s ../.target target` (o alvo partilhado) e de
  `npm run ui:build` ANTES do primeiro `cargo build`: o Tauri embute o `ui-app/dist`, e um `dist` vazio dá uma janela
  branca. Antes de remover a worktree: `rm <worktree>/target` (é uma ligação; nunca `rm -rf`).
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
   tocados (`scripts/verify.sh --plan` diz quais pelos caminhos). Zero diff de golden.
2. **Auto-teste na app real, fora do ecrã:** um passo PERMANENTE em `ui-app/src/platform/desktop/selftest.ts` que prova a
   fatia. Corre-se SEMPRE isolado, para não tocar nos dados nem nas chaves da pessoa:

   ```bash
   T=$(mktemp -d); env -u WAYLAND_DISPLAY GDK_BACKEND=x11 XDG_DATA_HOME="$T" DXTUTOR_KEYCHAIN_SERVICE=dxtutor-selftest \
     xvfb-run -a sh scripts/selftest.sh --only ui,<passo> --report "$T/report.json"
   ```

   Sem o `XDG_DATA_HOME` o auto-teste migra a base verdadeira da pessoa; com o `DXTUTOR_KEYCHAIN_SERVICE` de fora, os
   passos `llm*` chamam o modelo pago dela. Os nomes dos passos vêm de `--list`. Lê a linha `VEREDICTO` e os VALORES dos
   passos no relatório: um passo que devolve nulos onde antes dava valores também é uma falha.
3. **e2e** (`CI=1 npx playwright test -c ui-app/e2e/playwright.config.ts <nome>`) quando a fatia mexe na UI. `CI=1`
   para nunca reutilizar o servidor de outra sessão.
4. **Checklist ao vivo do dono** só quando precisa de conta, crédito ou hardware: escreve os passos no ADR; o dono
   corre-os e a data e o resultado ficam lá. Corridas com crédito (CLIs reais de agentes, modelos pagos) só com o OK do
   dono, poucas e curtas, e diz quanto gastaram.

Uma prova que não se aplica escreve-se «não se aplica» com o porquê. Nunca fica em branco.

## 4. Entregar

1. Tira a linha da fatia do `PENDENTES.md` (ou corrige-a, se só fizeste parte) e actualiza a linha dela no ADR: `em PR #N` e as provas com o resultado (ex.: «ui:test 2412/2412; passo `vault`
   PASS; e2e não se aplica»).
2. Se aprendeste um erro novo que outra sessão repetiria, acrescenta-o ao `docs/harness/lessons.md` no mesmo commit.
3. Se a fatia muda uma acção da UI, actualiza o `notes.ts` da feature e corre `npm run docs:notes`.
4. **Um commit, sem qualquer trailer de atribuição a IA** (nem `Co-Authored-By: Claude`, nem «Generated with»), push e
   `gh pr create --base develop` com o resumo e as quatro provas. O corpo do PR também sem atribuição a IA.
5. **Nunca faças merge.** O dono diz «faz merge do #N». Antes de um merge pedido: CI verde no JSON
   (`gh pr checks <N> --json bucket`), ramo em dia com a `develop`.
6. Quando o PR entra, a linha passa a `feita (#N, AAAA-MM-DD)`; quando todas as fatias estão feitas e a checklist ao
   vivo tem data, o ADR passa a «pronto» no README. Remove a worktree (`git worktree remove`).
7. Termina com um resumo curto para o dono: o que ficou feito e provado, o PR, o que falhou ou ficou por decidir, e qual é
   a próxima linha da fila. Trabalho a meio escreve-se no PR ou no ADR: a sessão seguinte pode ser noutra máquina.

## 5. Parar e perguntar

Pára e pergunta ao dono (uma pergunta curta, com a recomendação primeiro) quando: a decisão é de produto ou de UI
aprovada; a fatia precisa de conta, crédito, hardware ou de um cluster real; os termos de um fornecedor estão em causa;
um teste só passa mudando um golden ou baixando uma métrica; ou o ADR está errado. Nunca contornes uma regra para
acabar a fatia.
