# Novo projecto (templates do Delonix)

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`crates/tutor-scaffold`, `features/newproject/`). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Novo projecto: os templates do Delonix (`crates/tutor-scaffold`, `ui-app/src/features/newproject/`)

O mesmo princípio do `delonix init -t`, com os mesmos templates: **13** (Rust, Go, Node.js, FastAPI, Django, NestJS,
Next.js, Laravel, nginx, Apache httpd, HAProxy, Odoo, WordPress), cada um um projecto completo (código, testes,
Dockerfile, compose, CI, ADRs, runbooks, dotfiles).
- **Fonte:** `templates/projects/` é uma CÓPIA de `bins/delonix/templates` do Delonix, feita por
  `scripts/sync-delonix-templates.sh` (lê o `origin/develop` do checkout do Delonix com `git archive`; o commit fica em
  `templates/projects/SOURCE`). Não se editam aqui: muda-se no Delonix e corre-se o script.
- **Regras no Rust** (`tutor-scaffold`, as do `scaffold.rs` do Delonix): nome = etiqueta DNS; versão simples dentro do
  `versions=` do `template.meta`; tokens `__NAME__`/`__MODULE__`/`__PORT__`/`__TLS_PORT__`/`__TEMPLATE_VERSION__`/
  `__DISTROLESS_REGISTRY__` nos conteúdos e nos caminhos; `.env.tmpl` → `.env` 0600 com `__SECRET_<NOME>__` aleatório
  (o mesmo nome, o mesmo valor) e `{random32}`; pasta nova ou vazia; lockfile pelo gestor de pacotes se existir;
  `git init` em `main` e commit `chore: scaffold`. O `build.rs` embute os ficheiros (com o bit de execução). Um template
  novo vindo do Delonix precisa de uma linha no `CATALOG` (o teste `every_template_has_a_catalog_row…` reprova-o).
- **Comandos** (`commands/scaffold.rs`): `project_templates`, `project_new_plan` (o que vai acontecer; não escreve) e
  `project_new` (cria, auditado no projecto novo antes e com o resultado).
- **Fases e dependências (2026-12-02):** `project_new` instala as dependências com o comando do backend
  (`tutor_scaffold::install_command`: `cargo fetch`, `go mod download`, `uv sync`, `pnpm install`, `composer install …`;
  escreve o lockfile, que entra no primeiro commit), mostrado no diálogo de aprovação; com `install: false` só gera o
  lockfile, como antes. Cada fase (`files`, `secrets`, `install`, `git`; a UI junta `open`) vai por `scaffold://progress`
  e a saída da instalação por `scaffold://output`; corre no seu grupo de processos (o `killpg` aos 15 min leva os filhos,
  que seguravam os pipes). Passo `newproject` do auto-teste (o último: abre o projecto novo como workspace). O certificado local (`tls/`) dos templates
  com HTTPS não é gerado: o resumo diz como.
- **Golden paths** (ADR-0015 O7, `templates/golden/`, embutidos pelo mesmo `build.rs`): os ficheiros que ligam um
  template à produção (o fluxo `image`, `deploy/k8s/`, `.dxtutor/deploy.json`, `scripts/use-image.sh`, `docs/golden-path.md`),
  postos por cima dos do Delonix. São nossos: mudam-se aqui. Os comuns a todos estão em `_common/`; a pasta de cada template só tem o `golden.meta` (memória e
  arquitecturas) e o `check.yml` (os passos do CI dele). Um novo precisa dessa pasta e de uma linha no `GOLDEN_CATALOG`.
  Os que guardam dados (Django, Laravel) têm ainda o `guide.md` (a secção deles no guia) e um `deploy/k8s/app.yaml` próprio: SQLite num
  volume, um pod com `Recreate`, a chave por `secretKeyRef` (o valor só no Vault). O que mudar no `app.yaml` comum muda-se nos dois. Pedem
  o `owner` do GitHub (`__OWNER__`, e `__OWNER_LOWER__` na imagem); os outros templates recusam-no. As acções do GitHub vão
  por commit. Depois de sincronizar os modelos, correm-se os passos do `check.yml` num projecto gerado: os testes daqui só
  vêem que os comandos existem, não que passam. Quem prova que o deploy guiado os lê é o `the_guided_deploy_reads_every_golden_path_as_it_comes`.
- **UI** (`features/newproject`, governada por A7/A8): um modal como o do Learning Track (Linguagens, Frameworks,
  Servidores web, Aplicações), o formulário (nome, pasta, versão), o diálogo de aprovação partilhado e a pasta aberta
  logo como workspace. Entradas: Boas-vindas › Começar › «Novo projecto…», File › New Project…, paleta «File: New Project…».
- Testes: `cargo test -p tutor-scaffold` (nenhum token sobra em nenhum template, segredos, modos, git), `cargo test -p
  dxtutor-ide scaffold`, `tests/newproject.test.ts`.
