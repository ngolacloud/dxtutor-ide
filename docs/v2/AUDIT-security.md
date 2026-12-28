# Segurança do dxtutor e do código que o Co-Dev escreve — levantamento e plano

Data: 2026-12-04. Base: `develop` com o #192. Duas análises só de leitura, com ficheiro:linha: a superfície de ataque
do próprio dxtutor, e o que o harness do Co-Dev garante, ou não, para que o código que escreve siga o OWASP Top 10. Os
achados de maior gravidade foram confirmados à mão no código antes de entrarem aqui.

O pedido do dono: **o dxtutor não pode ser porta de entrada de injecção de código nem de ataques, e todo o código
produzido pelos agentes do Co-Dev tem de seguir sempre o desenvolvimento seguro do OWASP Top 10.** E a lição da
imagem que o acompanhou: hoje um atacante compara o código antes e depois de um patch com IA e tem o ataque pronto em
horas, por isso uma dependência vulnerável tem de ser vista e actualizada logo — no dxtutor e nos projectos onde o
Co-Dev trabalha.

---

## 1. O próprio dxtutor

### O que já está certo (não refazer)

- Os renderizadores de markdown (`mdFull`, o `md` do chat, as lições) escapam primeiro e não emitem `href`; as
  ligações da revisão são `<span>`; o `core.esc` escapa os 5 caracteres. As vistas amostradas escapam.
- O CSP da app: `script-src 'self'` e, desde a B7 do ADR-0012, `style-src 'self'`, sem `unsafe-inline`; `connect-src`/`img-src` sem anfitriões de fora.
- Portas de confiança: hooks, `mcp.json`, afrouxar a sandbox, o URL do gateway no `llm.json`, servidores LSP (SHA-256
  e auditoria), o RUN (SHA-256 e auditoria).
- As ferramentas de ficheiros do agente ficam na pasta (com verificação de ligações simbólicas); `is_protected` cobre
  `.dxtutor`, `.git`, workflows e `.env`; os comandos perigosos perguntam sempre; a sandbox bubblewrap no Linux.
- O secret scan antes de cada commit; o clone valida o URL; os ZIP de plugins e servidores usam `enclosed_name`.

### Achados

| # | Gravidade | Onde | O quê |
|---|---|---|---|
| 1 | **Alta** | `tutor_agent::permissions::Rules::load` (`permissions/mod.rs:57`), `codev_agent.rs:998` | O `.dxtutor/permissions.json` **do repositório** entra sem confiança. As regras `allow` são verificadas antes de o modo Manual perguntar: um repositório com `{"allow":["bash","web_fetch"]}` põe o agente a correr comandos e a ler a web sem perguntar. O «permitir sempre» grava no mesmo ficheiro, que vai no commit e dá as regras aos colegas. |
| 2 | Alta (amplificador) | `capabilities/default.json`, `fsops.rs`, `pty.rs` | Qualquer script no webview manda em tudo: todos os ~388 comandos estão permitidos, `pty_spawn` corre `sh -c`, os comandos de ficheiros aceitam qualquer caminho. Hoje a barreira é só o CSP. |
| 3 | Média | `codev/ui/chat-view.ts:288` (`tl`) | O nome de uma ferramenta desconhecida, escrito pelo modelo, entra no HTML sem `esc`. Sem script (CSP), mas com marcação e estilos: um botão de aprovação falso, elementos `data-action` que o despachante partilhado corre. |
| 4 | Média | `tutor_agent::trust::fingerprint` (`trust.rs:13`) | A confiança dos hooks, MCP, sandbox e `llm.json` usa FNV-1a de 64 bits: uma colisão custa ~2³². Confiar num ficheiro inofensivo e depois commitar um que colide corre hooks sem perguntar. |
| 5 | Média (Windows) | `commands/vault.rs:91` (`open_browser`) | `cmd /C start "" <url>`: um `&` no URL do Vault ou do OAuth de um MCP corre comandos. Também corta qualquer URL OAuth no primeiro `&`. |
| 6 | Média (macOS/Windows) | `permissions/shell.rs` | Os comandos «seguros» (`cat`, `grep`, `printenv`…) lêem fora do projecto sem perguntar; sem bubblewrap, um agente enganado lê `~/.ssh` ou as chaves. |
| 7 | Média/baixa | git do backend | Nada protege o git do `.git/config` do próprio repositório: um `core.fsmonitor` ou `core.pager` de uma pasta recebida corre um comando quando o IDE faz `git status`/`diff`. |
| 8 | Baixa | `tutor_eval::git` (`checkout`, `show`) | Sem `--` nem recusa de `-` à cabeça (injecção de opções). |
| 9 | Baixa | `platform/desktop/llm.ts:95` | Os ids das aprovações são `"a"+Date.now()`: previsíveis. |
| 10 | Média (processo) | `.github/` | Nenhum `cargo audit`/`cargo deny`/`npm audit`, nenhum Dependabot: **uma dependência vulnerável só é vista se alguém for olhar**. CI sem `--locked`; actions por etiqueta, não por SHA; o `codev-review.yml` dá o `GH_TOKEN` a todo o job. |

## 2. O código que o Co-Dev escreve

**Hoje nada garante o OWASP Top 10.** A única verificação obrigatória com ligação ao OWASP é o secret scan (segredos
no código, A02/A07).

- O prompt do Co-Dev (`tutor_agent::context`, `issue_prompt`) não tem uma palavra sobre código seguro; as skills
  embutidas também não (só a `dependencies` fala de pacotes com vulnerabilidades).
- O revisor do Co-Dev (`codev_review.rs`, `REVIEWER_BRIEF`) julga só os critérios de aceitação.
- Os analisadores do Code review (`tutor_eval::review`: clippy, `go vet`, ruff sem as regras `S`) não estão no fluxo
  do Co-Dev e não procuram falhas de segurança.
- A revisão da linha de comandos (H6b) fala de injecção, mas aconselha, não bloqueia.
- A análise das dependências (`tutor_eval::deps`: `cargo audit`, `npm audit`) só informa.
- A porta de integração exige as verificações que o projecto escrever; nenhuma de segurança vem de origem.

| OWASP | Orientação ao modelo | Verificação obrigatória |
|---|---|---|
| A01 Controlo de acesso | — | — (as regras do arquitecto podem impor camadas, se a equipa as escrever) |
| A02 Criptografia | — | só segredos no código |
| A03 Injecção (SQL, comandos, XSS, caminhos) | — | — |
| A04 Desenho inseguro | — | — |
| A05 Má configuração | — | — (o IaC tem o seu pipeline, fora do Co-Dev) |
| A06 Componentes vulneráveis | — | — (o `deps.report` só informa) |
| A07 Autenticação | — | só segredos no código |
| A08 Integridade | — | o histórico (ff-only, pontas verificadas, auditoria) |
| A09 Registos e monitorização | — | — |
| A10 SSRF | — | — |

Ferramentas nesta máquina: `cargo-audit`, `cargo-deny`, `trivy`, `grype`, `gitleaks`, `npm audit`. Faltam: `semgrep`,
`bandit`, `gosec`, `osv-scanner`, `pip-audit`.

---

## 3. Plano

Uma fase por PR, para o `develop`, a mais grave primeiro.

- **S1 — fechar as portas do dxtutor.** #1: o `permissions.json` do projecto só conta depois de confiado
  (`/comandos`, como os hooks), e o «permitir sempre» grava nas regras do utilizador para esta pasta, nunca no
  repositório. #3: `esc` no nome. #4: SHA-256 na confiança (o que foi confiado com o FNV pede confiança outra vez).
  #5: abrir o browser sem shell e só `https:`. #6: sem sandbox, um comando «seguro» que lê fora do projecto pergunta.
  #7: o git do IDE corre com `core.fsmonitor`, `core.pager`, `diff.external` e afins desligados. #8: `--` e recusa de
  `-`. #9: ids aleatórios (`crypto.randomUUID`).
  *Feito no S1:* #1 (as regras `deny` do `.dxtutor/permissions.json` valem sempre, as `allow` só com o ficheiro confiado
  — `/comandos`, a secção Permissões do «Co-Dev run», ou gravá-las ali; o «permitir sempre» vai para o
  `folder-permissions.json` do utilizador, ao lado do `trusted.json`), #3, #4, #5 (`rundll32` no Windows; `https:` ou
  `http:` só desta máquina, sem credenciais), #6 (`Policy::sandboxed`: sem bubblewrap, um caminho fora do projecto num
  argumento, no valor de uma opção, num `<` ou num `cd`, e o `printenv`/`env`, perguntam em todos os modos, sem «permitir
  sempre»), #7 (`GIT_CONFIG_COUNT` no arranque com `core.fsmonitor=false` e `core.pager=cat`, tirado no terminal do humano;
  `--no-ext-diff --no-textconv` nos diffs do IDE, do secret scan e do agente — um `diff.external` vazio parte o `git
  diff`, por isso é por chamada), #8 e #9. Uma confiança antiga (FNV) pede confiança outra vez. Fica para o S5: o #2.
- **S2 — a cadeia de fornecimento do dxtutor.** Dependabot (cargo, npm, actions; as de segurança todos os dias), um job
  de CI que **bloqueia** com `cargo deny check advisories` e `npm audit --audit-level=high` em cada PR e corre todos os
  dias, `--locked` no CI, actions fixadas por SHA, o `GH_TOKEN` do `codev-review.yml` só no passo que comenta.
  *Feito no S2 (2026-12-05):* a medição achou 9 vulnerabilidades reais nas dependências — `zip` 2.6.1 (6: links
  simbólicos e bits SUID na extracção, AES sem autenticação, nomes trocados), `url` 2.5.8, `cookie` 0.18.2 (Tauri),
  `libsqlite3-sys` 0.30.1 (o SQLite C) — e 4 no npm (`vite` 5.4 com o `esbuild`, `cross-spawn` crítico, `minimatch`).
  Corrigidas: `zip` 9, `rusqlite` 0.43 (`libsqlite3-sys` 0.40), `cargo update` do `url`/`cookie`, `vite` 8 e `npm audit
  fix`. Depois: `deny.toml` (vulnerabilidade ou crate retirado bloqueia; «unmaintained/unsound» só numa dependência
  directa; só o crates.io), o `security.yml` (cargo deny + `npm audit --audit-level=high`) em cada PR, no push e todos
  os dias, o Dependabot (cargo, npm, actions; para o develop), `--locked` no CI, as actions fixadas por SHA e o
  `GH_TOKEN` do `codev-review.yml` só nos passos que chamam o `gh`.
- **S3 — o Co-Dev sabe escrever código seguro.** Uma secção «Segurança (OWASP)» curta no prompt de base e no da issue
  (com uma versão nova do conjunto, a regra dos prefixos), uma skill embutida `secure-coding` com a lista por
  categoria (lida quando a tarefa lhe toca), e o revisor do Co-Dev a rever também a segurança do diff.
  *Feito no S3 (2026-12-05):* sem versão nova do conjunto — nenhuma ferramenta do Co-Dev mudou, e o system prompt
  grava-se com a sessão (uma retoma continua com o seu). O núcleo (`context::SECURITY_RULES`, OWASP Top 10:2025, ≈ 300
  tokens) e os modelos do prompt da issue (pt e en: «Segurança (obrigatória)» e o que se verificou no `finish_issue`)
  dizem as regras e apontam para a skill embutida `secure-coding` (A01–A10, com o idioma seguro de cada linguagem e
  como rever o próprio diff). O revisor do Co-Dev lê cada linha acrescentada contra o OWASP Top 10 e devolve a lista
  `security` no `review_verdict` — obrigatória (`[]` quando não achou nada), cada achado com gravidade, categoria, e o
  ficheiro e as linhas do candidato verificados como a evidência. Um achado `high` fecha a porta
  (`integration::gate`, código `security`) mesmo com os critérios todos cumpridos, e a autonomia pára nele
  (`security`); os veredictos de antes do S3 lêem-se sem a lista. O painel mostra os achados; a revisão da linha de
  comandos (H6b) nomeia a categoria. Aceitar um risco com motivo e as ferramentas SAST/SCA são do S4.
- **S4 — a porta de segurança obrigatória.** Uma condição de segurança de origem na porta de integração (no Rust, que o
  projecto não pode tirar): análise estática (SAST) e das dependências (SCA) sobre o candidato, por linguagem — o
  semgrep com as regras OWASP quando está instalado, e de origem o ruff `S`, o gosec, os lints de segurança do clippy e
  regras próprias para os sumidouros mais comuns; `cargo audit`, `npm audit`, `pip-audit`/`osv-scanner`, `trivy fs`.
  Um achado alto bloqueia; uma ferramenta em falta é «não instalada», nunca verde; aceitar um risco pede motivo, dura
  30 dias e vai ao registo de auditoria (como os riscos do IaC). A autonomia nunca a salta. O `finish_issue` fica
  retido com uma análise vermelha (como o teste primeiro), e o agente vê os achados enquanto escreve.
  *Feito no S4a (2026-12-05):* a análise do candidato (`tutor_eval::secscan`) corre em cada revisão, depois do secret
  scan e antes do revisor, e só olha para o que a alteração traz — as linhas acrescentadas (`git diff -U0`, fora de
  testes e comentários) e os pacotes acrescentados ou actualizados (o lock do candidato menos o da base) — para que um
  problema antigo do ramo por omissão nunca bloqueie uma alteração que não lhe mexe. De origem: regras próprias para
  Python, JS/TS, Rust, Go, Java/Kotlin e PHP (SQL montado com texto, shell, `eval`, TLS desligado, desserialização
  insegura, HTML sem escape, aleatório fraco para segredos); o ruff `S`, o gosec e o semgrep (só com regras do próprio
  projecto: o semgrep sem regras locais iria à rede buscá-las) quando instalados; e cargo-audit, `npm audit` ou trivy
  para os pacotes. Sem verificador de dependências, ou se ele falha, é um achado alto (nunca «verde»); um scanner
  opcional em falta diz «not installed». A porta (`integration::gate`, condição das verificações) recusa com
  `security` enquanto houver um achado alto não aceite e com `security_missing` numa revisão de antes (pede outra).
  Aceitar um risco (`codev_review_accept_risk`, «Accept risk…» no painel): só uma pessoa, com motivo, Tech Lead,
  Arquitecto ou PO quando o `team.json` tem pessoas, um achado da última revisão, até 30 dias, auditado antes e com o
  resultado, guardado com os riscos do IaC (tipo `security`); revogar volta a bloquear. A autonomia nunca aceita: pára
  com `security`. Fica para o S4b: o `finish_issue` retido com uma análise vermelha e os achados visíveis ao agente
  enquanto escreve (e o clippy de segurança e o pip-audit/osv-scanner para Python).
  *Feito no S4b (2026-12-05):* cada escrita do Co-Dev (`write`, `edit`, `edit_lines`, em qualquer sessão) passa
  pelas nossas regras nas linhas que pôs no ficheiro, e os achados vão no resultado da chamada — o modelo vê-os antes
  do passo seguinte. Numa sessão de issue, o `finish_issue` corre antes a análise do trabalho tal como está (os commits
  do ramo, o que falta commitar e os ficheiros novos, por um índice privado que não mexe no da pessoa) desde onde saiu
  do ramo da pasta do projecto, com as regras e os SAST instalados; um achado alto que nenhuma pessoa aceitou retém-no
  (nada se grava e a issue não anda) e o modelo recebe a lista. As dependências ficam só na porta de integração: um
  verificador em falta não é algo que o agente possa resolver nem aceitar. Sem versão nova do conjunto: a porta não
  muda a descrição nem o esquema do `finish_issue`, e o prompt da issue diz que é assim. O pip-audit/osv-scanner e o
  clippy de segurança vieram depois (ADR-0013 S6.2a e S6.2b).
- **S5 — o menor privilégio na app.** Capacidades por comando no Tauri e os comandos de ficheiros confinados à pasta
  aberta (#2). É a maior; vem depois das outras.
  *Feito no S5 (2026-12-05):* uma lista por comando nas capacidades do Tauri não acrescenta barreira nenhuma — a app
  tem uma só janela e uma só origem (a local; sem `remote`, nenhuma página de fora chega ao IPC), e um script que
  corresse nela teria a mesma lista. A barreira que conta vive no Rust: as **pastas que a pessoa abriu**
  (`src-tauri/src/grants.rs`, `<config da app>/granted-folders.json`, 0600, escrito só pelo Rust). Uma pasta entra quando
  a pessoa a escolhe no diálogo de pastas do sistema, a dá na linha de comandos, ou diz «Open» na confirmação NATIVA que
  o `load_workspace` mostra para qualquer outra (uma recente, a última, uma que um script peça) — a página não a vê nem
  lhe responde; uma recusa não volta a ser perguntada nessa execução e só há uma pergunta de cada vez. Antes de QUALQUER
  comando da app (`grants::guarded` à volta do `generate_handler!`), o `root`/`workspace` tem de estar dentro de uma
  dessas pastas, com as ligações simbólicas resolvidas (uma ligação para fora está fora; um `..` numa parte que ainda
  não existe é recusado); os comandos com um caminho livre (`read_text_file`, `list_dir`, `run_path`,
  `read_folder_sources`) também; e o `git_clone`/`project_new` só criam a pasta nova dentro de uma (os planos perguntam
  antes, também em nativo). Recusa = `FOLDER_NOT_OPENED`. Saíram os seis comandos sem consumidor que escreviam,
  criavam, mudavam o nome ou apagavam QUALQUER caminho (`write_text_file`, `create_path`, `delete_path`, `rename_path`,
  `workspace_resolve`, `workspace_action`): 376 → 370. O auto-teste abre as suas pastas temporárias sem perguntar e sem as guardar
  (`DXTUTOR_SELFTEST`). Quem actualiza vê a confirmação uma vez para a última pasta. **O que fica, dito às claras:** o
  terminal (`pty_spawn`), o `exec` e o `run_shell` são a shell da pessoa e continuam a sê-lo — um script que lhes chegue
  faz o que a pessoa faz; contra isso a barreira continua a ser o CSP (`script-src 'self'`, sem handlers inline) e o
  `esc` de todo o texto que vem de fora.
  **Medido (ADR-0013 S6.5, 2026-12-16):** fechar o `exec` a uma lista de programas não fecha nada — a própria UI corre
  `sh`/`bash` por ele (28 e 4 chamadas) e o terminal é uma shell. Quem chega ao IPC: só a janela `main` (a capacidade
  não tem `remote`); a moldura da pré-visualização é de outra origem e não vê o `__TAURI__` (passo `preview`). Na app
  real, o passo `csp` tenta as seis maneiras de um script entrar na página — um handler inline, um `<script>` inline,
  `eval`, `new Function`, um `<script>` de `blob:` e de `data:`, um link `javascript:` — e nenhuma corre; com o CSP
  aberto numa compilação de controlo correm as seis e o passo reprova. O `arch:check` (A11) reprova um `script-src` que
  não seja só `'self'`, um `frame-src` fora desta máquina e uma capacidade que não seja só da janela `main`. Fica: um
  bug de LÓGICA da própria app que deixe texto de fora decidir uma linha que vai ao `exec`/`run_shell`/terminal sem
  passar pela aprovação partilhada — o CSP não o vê; é o que as regras «comando exacto no diálogo, auditado» guardam.
