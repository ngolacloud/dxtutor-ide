# Segurança do dxtutor, aprovação e auditoria, protecção de dados

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (S1–S5, `app/approval.ts`, `audit_record`, `tutor_protect`). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Segurança do próprio dxtutor (S1–S5, `docs/v2/AUDIT-security.md`)

O plano S1–S5 (pedido do dono, 2026-12-04: nem injecção de código nem ataques pelo dxtutor, e o código do Co-Dev sempre
dentro do OWASP Top 10). Regras do S1, todas no Rust e com testes:
- **Nada do repositório dá permissões sozinho.** `.dxtutor/permissions.json`: as `deny` valem sempre, as `allow` só com o
  ficheiro confiado (`trust::is_trusted`, tipo `permissions` no `codev_agent_trust`; gravar as regras no painel confia-as
  tal como gravadas; confiar aplica-as já às sessões abertas). O «permitir sempre» grava no `folder-permissions.json` do
  utilizador (ao lado do `trusted.json`, por pasta), NUNCA no repositório (`Rules::remember(folder_file, root, regra)`).
- **A confiança é SHA-256** (`trust::fingerprint`, `sha256:…`); uma gravada com o FNV antigo pede confiança outra vez.
- **Sem sandbox do sistema** (`Policy::sandboxed = false`: Windows, Linux sem bubblewrap, macOS com o IDE já numa sandbox), um comando que lê fora do
  projecto (`Assessment::reads_outside`: caminho num argumento, no valor de uma opção, num `<`, num `cd`; `printenv`/`env`)
  pergunta em todos os modos, sem «permitir sempre».
- **O git do IDE não corre comandos do `.git/config` de uma pasta recebida:** `tutor_eval::git::harden_process_env` no
  `main` (`core.fsmonitor=false`, `core.pager=cat` por `GIT_CONFIG_COUNT`; o PTY do humano tira-os) e `--no-ext-diff
  --no-textconv` em cada diff/show com patch (um `diff.external` vazio parte o `git diff`). Diff novo do IDE = com as duas.
- **O verbo de um comando de cluster lê-se depois das opções** (ADR-0013 S6.1, `permissions/shell.rs::verb_of`): o
  subcomando do `kubectl`/`oc`/`helm` é o primeiro que não é opção nem o valor de uma (`-n`, `--context`,
  `--kubeconfig`, `--kube-context`…); antes, `kubectl -n prod delete pod x` tomava o namespace pelo verbo e ficava
  «desconhecido» (o Auto corria-o). Uma lista FECHADA de verbos de leitura (`get`, `describe`, `logs`, `top`… do
  kubectl; `list`, `status`, `history`, `template`… do helm) só tira a regra da palavra `deploy` — continuam
  «desconhecidos», não seguros (`kubectl get secret -o yaml` pergunta no Manual). O `rollout` é sempre perigoso.
  Testes: `cargo test -p tutor-agent --test permissions`, `cargo test -p dxtutor-ide --test headless_agent`.
- **Dependências (S2):** uma vulnerabilidade publicada bloqueia o PR e põe o develop a vermelho no dia em que sai (o
  `security.yml` corre também todos os dias). Uma excepção no `deny.toml` leva o id, o motivo e a data de revisão; nunca
  se baixa o `--audit-level`. Actions novas entram fixadas por SHA (com a versão em comentário); cargo no CI com
  `--locked`; um segredo vai só para o passo que o usa, nunca para um passo que corre código do PR (`npm ci`, build).
- **O código do Co-Dev segue o OWASP Top 10:2025 (S3).** O núcleo do prompt leva `context::SECURITY_RULES` (curto: vai em
  cada pedido) e o prompt da issue a secção «Segurança (obrigatória)»; o detalhe por categoria é a skill embutida
  `secure-coding` (o teste exige A01–A10). O revisor do Co-Dev devolve sempre a lista `security` no `review_verdict`
  (`[]` quando nada), com ficheiro e linhas do candidato verificados; um achado `high` fecha a porta (`gate`, código
  `security`) e pára a autonomia, mesmo com todos os critérios cumpridos. Mudar o texto do prompt não pede versão nova
  do conjunto (grava-se com a sessão); mudar a descrição de uma ferramenta do Co-Dev pede.
- **A análise de segurança obrigatória do candidato (S4a, `tutor_eval::secscan`).** Cada revisão corre-a depois do secret
  scan e ANTES do revisor: regras próprias (A04/A05/A08…, por linguagem) só nas linhas que o candidato ACRESCENTA (fora de
  testes e comentários), o ruff `S`, o gosec e o semgrep (só com o `.semgrep.yml` do projecto) quando estão instalados,
  o **clippy** (S6.2b, só na revisão: 15 lints fechados em `secscan::clippy::LINTS`, com `--force-warn`), e
  as vulnerabilidades dos pacotes que ele acrescenta ou actualiza (lock do candidato menos o da base: cargo-audit,
  `npm audit --package-lock-only`, o `pip-audit` para um `requirements*.txt` fixado — só os pins, `--no-deps
  --disable-pip`, nada se instala —, o `osv-scanner` para os outros locks — um módulo Go pelo `go.mod` — e por fim o
  trivy; S6.2a). Uma gravidade que a ferramenta não dá conta como ALTA (o pip-audit nunca a dá), e as versões
  comparam-se sem o `v` inicial (o `v0.17.0` do go.sum contra o `0.17.0` do osv dava um falso «limpo»). Um verificador de dependências em falta ou que falha é um achado ALTO
  (`sca-not-installed`/`sca-failed`), nunca verde. Grava-se em `integration_reviews.security` (migração 24); a porta
  (condição das verificações) diz `security` com os altos não aceites, ou `security_missing` numa revisão de antes.
  Aceitar um risco (`codev_review_accept_risk`): só uma pessoa, com motivo, Tech Lead/Arquitecto/PO quando o `team.json`
  tem pessoas, um achado da última revisão, ≤ 30 dias, auditado (`review.risk.accept`) antes e com o resultado, na tabela
  dos riscos do IaC (tipo `security`); a porta lê os aceites quando é perguntada (expira → volta a bloquear). A autonomia
  nunca aceita: pára (`security`) e espera que uma pessoa aceite e peça a revisão outra vez. A chave de um achado é
  estável (regra, ficheiro, sha256 do texto da linha). Testes: `cargo test -p tutor-eval secscan`, `-p tutor-board
  integration`, `-p dxtutor-ide codev_review codev_autonomy`, `tests/integration.test.ts`.
- **Só uma pessoa desliga o revisor (ADR-0021 R3),** com motivo, papel e auditoria (`review.reviewer`), e a revisão de uma
  pessoa (`review.person`) toma o lugar dele. Nenhum dos dois é uma `Op`, uma acção delegável ou uma ferramenta de um agente.
- **Compilar o candidato corre código dele** (`build.rs`, macros): só por `Ctx::compile`, dentro de
  `OsSandbox::for_candidate` — sem rede, só a pasta temporária escrevível, o resto da pasta de dados da app escondido.
  Nunca o `OsSandbox::for_project` (deixa escrever no checkout e nas caches, e não esconde uma pasta que contém o projecto).
  O que não corre diz-se e não bloqueia. Testes: `cargo test -p dxtutor-ide codev_security`, passo `clippyReview`.
- **O Co-Dev vê os achados enquanto escreve e não fecha uma issue com um alto (S4b, `src-tauri/src/codev_security.rs`).**
  O `Agent::advisor` (de todas as sessões) passa as linhas que um `write`/`edit`/`edit_lines` pôs no ficheiro
  (`secscan::call_lines`) pelas nossas regras e junta os achados ao resultado da chamada (só regras: tem de ser
  instantâneo). Numa sessão de issue, a porta do `finish_issue` (`FlowState::finish_gate`, `FinishIssue::gate`; fora da
  descrição e do esquema — nenhuma versão nova do conjunto) analisa o trabalho como está — commits do ramo, o que não
  está commitado e os ficheiros novos que o git não ignora (`secscan::worktree_snapshot`, índice privado) — desde onde
  saiu do ramo da pasta do projecto (`worktree_base`), com as regras e os SAST instalados, SEM as dependências
  (`scan_code`: o que não se verifica precisa de uma pessoa, na porta de integração). Um alto que nenhum risco aceite
  cobre retém-no: nada se grava, a issue não anda e o modelo recebe os achados (um falso positivo vai ao humano por
  `ask_human`). Fora de um repositório a análise não corre e di-lo. Testes: `cargo test -p tutor-eval secscan`,
  `-p tutor-agent -- finish advisor`, `-p dxtutor-ide codev_security an_issue_session_is_held`.
- **Os comandos só trabalham nas pastas que a pessoa abriu (S5, `src-tauri/src/grants.rs`).** O Rust guarda a lista
  (`<config da app>/granted-folders.json`, 0600; a página nunca a escreve): entra uma pasta escolhida no diálogo de
  pastas do sistema (`pick_folder`), dada na linha de comandos, ou confirmada no diálogo NATIVO que o `load_workspace` (e
  o `git_clone_plan`/`project_new_plan`, para a pasta onde se cria) mostra para qualquer outra; uma recusa não se repete
  na execução, uma pergunta de cada vez, e o auto-teste (`DXTUTOR_SELFTEST`) não pergunta nem guarda a lista. O `grants::guarded` à volta do
  `generate_handler!` corre ANTES de cada comando: `root`/`workspace` dentro de uma pasta aberta (ligações resolvidas;
  `null` = sem pasta, `""` recusado), os caminhos livres de `read_text_file`/`list_dir`/`run_path`/`read_folder_sources`
  também, e o `git_clone`/`project_new` só criam dentro de uma. Recusa = `FOLDER_NOT_OPENED: …`. Comando novo com uma
  pasta ou um caminho livre: o argumento chama-se `root` (ou entra no `PATH_COMMANDS`) — nunca um nome que o guarda não
  conhece. O terminal, o `exec` e o `run_shell` continuam a ser a shell da pessoa (a barreira contra um script é o CSP).
  **A pasta dos projectos do Co-Dev (ADR-0017):** o `codev_project_create` pergunta pela PRÓPRIA pasta dos projectos
  (`Purpose::ProjectsHome`: criada se não existe, e só ela fica autorizada — nunca a `~` de cima) e cria lá dentro só uma
  pasta nova; ele e o `codev_project_home` estão no `OWN_DECISION`.
  Testes: `cargo test -p dxtutor-ide grants::`.
- **O que o repositório põe à frente do agente é lido antes de ser confiado (`tutor_agent::integrity`, 2026-12-06).**
  Cada ficheiro das skills (`.dxtutor/skills/<pasta>/`, todos) e dos comandos (`.dxtutor/commands/*.md`) do projecto, e o
  `hooks.json`/`mcp.json` com os scripts do projecto que nomeiam, passam por regras fixas, linha a linha: injecção
  (ignorar instruções, esconder da pessoa, agir sem perguntar, caracteres invisíveis — sempre alto —, comentários
  HTML), segredos e dados pessoais (`~/.ssh`, `~/.aws`, keychain, `printenv`, `$…_TOKEN`, `.env`, browsers), rede (envios,
  sockets, `scp`, webhooks/paste, `curl … | sh`), destrutivos (`rm -rf ~`, `push --force`, `destroy`, `dd`) e código
  escondido (`base64 -d | sh`, `eval(atob(…))`). Segredo + rede no mesmo item = `exfiltration` (alto); um ficheiro que
  não se lê (ligação, binário, > 256 KB, > 64 ficheiros) é alto. O excerpto é mascarado. Nenhum modelo decide.
  Uma skill ou comando com um alto fica RETIDO (`extensions::skills`/`commands` com o `trust::default_store()`: fora do
  índice, da ferramenta `skill` e do `/nome`, que avisa) até a pessoa confiar (chaves `skill:<pasta>`/`command:<nome>`,
  impressão de TODOS os ficheiros). A impressão dos hooks/MCP cobre os scripts nomeados (`integrity::config_bundle`; sem
  scripts é a do ficheiro, como antes — as confianças antigas continuam). `codev_agent_trust(root, kind, ask {reason,
  fingerprint})` → `codev_agent::trust_reviewed`: motivo obrigatório com um alto (`REASON_REQUIRED`), só o que foi revisto
  (`CHANGED`), auditado antes e com o resultado (`codev`/`trust.<tipo>`; sem auditoria não confia). UI: `ExtensionsStatus.
  integrity`, linhas no «Co-Dev run» (`integrityRows`, `ui/integrity-messages.ts`), o diálogo partilhado com os achados
  (`integrityApproval`), e o `/comandos` lista os retidos e nunca oferece confiar num hooks/MCP com um alto. Fora: VSIX
  (nenhum código deles corre nem chega ao modelo) e uma opinião do modelo. Testes: `cargo test -p tutor-agent
  integrity:: trust::`, `cargo test -p dxtutor-ide --lib a_skill_with_a_high`, `tests/codev.harness.test.ts`,
  `tests/codev.agent-chat.test.ts`.
- Um ref vindo de fora passa por `git::ref_arg_ok` (nunca uma opção) e leva `--`. O browser só abre `https:` (ou `http:`
  desta máquina), sem shell (`commands/vault.rs::open_browser`). Ids de aprovação: `crypto.randomUUID()`. Texto do
  modelo no chat: sempre por `esc`.
- **O que o par do PairCode manda é lido como dados, à porta** (ADR-0011 C3f, `app/pair-protocol.ts`): cada mensagem do
  outro computador passa pelo `parsePeerMsg` antes de o `pair.ts` lhe tocar — o tipo (`hello`, `snap`, `files`, `view`,
  `ctl`, `cmd`, `rtc`, `vf`, `af`…), cada campo com o seu tipo, só os campos que o protocolo lê (um nome numa linha, ≤ 120
  caracteres; um frame só `data:image/(jpeg|png|webp);base64`; o áudio só base64; o SDP e os candidatos só os campos do
  WebRTC). Uma mensagem fora disto vai fora INTEIRA (nunca meia aplicada: antes, um ficheiro cujo conteúdo não era texto
  entrava no editor do convidado) e fica no Output «paircode». Quem pode mandar o quê (só o anfitrião manda o snapshot,
  só o convidado que conduz um comando) e que caminhos são seguros continuam no `pair.ts`, com o estado da sessão.
  Testes: `tests/pair.protocol.test.ts`, `tests/pair.sharing.test.ts` e `scripts/pairtest.sh` (duas instâncias da app,
  `xvfb-run`).

## Aprovação e auditoria partilhadas (r23 F1, `docs/v2/AUDIT-r23.md`)

Tudo o que muda algo fora do editor (push, reset, apply, deploy, sync, exec, delete) pede aprovação com
o comando EXACTO e vai para o registo de auditoria.

- **`app/approval.ts`** — o único diálogo para isso (`requestApproval(pedido)` → decisão; não corre nada).
  Título, comando, onde corre, motivo obrigatório e palavra a escrever opcionais. Uma feature declara na
  sua porta um `approve(pedido)` com a mesma forma (tipagem estrutural, sem importar `app/` na aplicação)
  e a composição liga-o.
- **`app/ask.ts`** — as perguntas simples, sem comando nem motivo: `askConfirm(texto)` e `askText(texto, inicial)`, na
  língua da interface, com o foco em «Cancelar» (Esc e clicar fora também recusam). São promessas: quem chama espera. O
  `confirm`, o `prompt` e o `alert` do browser estão proibidos (ESLint). GOTCHA (provado na app em 2026-12-23): o
  `tauri-plugin-dialog` troca o `window.confirm` por uma função assíncrona, e uma promessa num `if` vale sempre «sim»:
  dezasseis perguntas (apagar uma issue, voltar a um checkpoint, confiar nos hooks) avançavam antes da resposta. O `prompt`
  não existe no WebKit do macOS e dava logo `null`. Nem o `tsc` nem os testes o viam: a resposta simulada de um teste
  também é uma promessa. Provam-no `tests/ask.test.ts` e, na app real, o passo `askWaits` do auto-teste.
- **`audit_record`** (`board.rs`, cliente `platform/tauri/audit.ts`) — a mesma tabela do registo do
  Co-Dev, origem `ide` (`tool` = feature, `call` = acção, `path` = onde). Quem e quando decide-os o
  backend; os segredos mascaram-se no Rust. A aprovação que não se consegue auditar não corre.
- **A actualização do próprio IDE** (`features/update`, `commands/update.rs`) pede a mesma aprovação (de que versão
  para que versão, e que o IDE reinicia) e audita na pasta aberta (`feature: update`, `action: app.update`). É a
  ÚNICA excepção à regra de cima: sem pasta aberta não há registo de projecto, e a aprovação basta — o que corre não
  vem da página (endereço e chave pública fixos na build) e cada download verifica-se pela assinatura e pela versão
  assinada (`requireSignedVersion`).
- **O browser do agente** (`tutor_agent::browser`, H8) só chega a esta máquina: a regra é do próprio Chromium (proxy
  morto para tudo menos o loopback, nenhum nome resolvido além de `localhost`, WebRTC só pelo proxy), por isso nem um
  link ou um script da página sai. Perfil descartável (sem os cookies e logins da pessoa), transferências recusadas, um
  `confirm`/`prompt` recusado, refs num mundo isolado que a página não vê. Testado com o browser real
  (`the_real_browser_never_leaves_this_machine`).

## Protecção de dados (r23 F4a, `crates/tutor-protect`, `ui-app/src/features/protect/`)

Nenhum segredo sai da máquina, e a regra vive no Rust:
- **Redacção antes de QUALQUER pedido a um modelo** (X02): `tutor_protect::redact::guard_json`/`guard_body` no último passo
  do `tutor-llm` (chat, tutor), do agente (`tutor-agent`, Anthropic e OpenAI, uma vez antes das tentativas) e do
  `llm.rs`. A redacção saiu do `tutor-agent` (que a reexporta como `redact`). Junta às regras os valores secretos dos
  `.env` da pasta aberta (`protect_learn`, ao abrir a pasta). Cada pedido que perdeu segredos chega à UI pelo evento
  `protect://redacted` (contagem na barra de estado, `#st-protect`, e uma linha no registo de auditoria).
- **Secret scan antes de CADA commit da app** (X03): `tutor_protect::scan::guard_commit` corre no backend, em cada sítio
  que comita: o `exec` quando é `git commit` (só o auto-teste o corre assim: a página não corre `git` pelo `exec`, ADR-0012 B3), o amend (`gitx::amend`: o índice, antes do
  `commit --amend`; na página pelo mesmo `guard` do commit), o merge/Composer/lanes do
  `gitwork`, `git::commit`, as regras de arquitectura e o bash do agente (âmbito = todas as mudanças; o agente não tem
  excepção). As regras próprias correm SEMPRE; o gitleaks, se estiver instalado, junta as dele no índice (`tool:
  gitleaks + built-in` — medido: o gitleaks 8.30 não apanha `postgres://u:p@h`, por isso nunca as substitui); ficheiros
  proibidos (`.env`, `.tfstate`, chaves). Bloqueado, devolve `SECRET_SCAN_BLOCKED:{relatório}` (pré-visualizações MASCARADAS). Na UI,
  `services.protect.guard(f)` (o commit do desktop, o Composer e as lanes) mostra os achados no diálogo partilhado; passar
  exige motivo, auditado ANTES de `secret_scan_allow` (um commit, 2 min) e com o resultado. Um commit que o humano
  faz no seu terminal só passa por aqui com o hook de pre-commit: «Protect: Install the Pre-commit Hook…» (paleta,
  `services.protect.installHook`) mostra o ficheiro e o texto exactos no diálogo partilhado; `protect_hook_install`
  audita no Rust antes de escrever e nunca substitui um hook alheio (`tutor_protect::hook`, pasta pelo
  `git rev-parse --git-path hooks`). O hook corre `dxt secret-scan --staged` (`crates/tutor-cli`, o mesmo `scan`);
  sem o `dxt` no PATH bloqueia e diz porquê. Teste ponta a ponta: `cargo test -p tutor-cli --test secret_scan`.
- **Dados pessoais como marcadores** (pedido do dono de 2026-12-04, `tutor_protect::pii`): no mesmo `guard_json`/
  `guard_body`, DEPOIS da redacção, cada email, telefone, IBAN, cartão, NIF/BI de Angola e CPF/CNPJ do Brasil passa a um
  marcador estável `{{PII_<TIPO>_<n>_<4 hex da execução>}}`; o que o modelo responde volta com os valores nesta máquina:
  `tutor_agent::provider::restoring` (texto e chamadas de ferramentas, no stream — um marcador cortado espera pelo pedaço
  seguinte — e na resposta final; os blocos `thinking` assinados ficam como vieram e nunca se pseudonimizam), o
  `Deltas` do `tutor-llm` (chat, tutor, gateway) e o `llm.rs`. O mapa vive só na memória do processo (nunca no disco,
  no registo da sessão nem na auditoria); o evento `protect://pseudonymized` leva só os tipos dos valores NOVOS. Só o que
  se valida: IBAN (mod 97 + comprimento do país), cartão (Luhn + emissor), CPF/CNPJ (dígitos de controlo), BI
  (`\d{9}[A-Z]{2}\d{3}`), email (sem `example.*`, `git@`, `*.png`…); o NIF e um telefone sem `+` só ao lado da palavra
  («NIF», «tel», «telefone»…), e depois em toda a execução. Os segredos continuam mascarados para sempre. Testes:
  `cargo test -p tutor-protect pii redact`, `-p tutor-agent --test anthropic_stream personal`, `-p tutor-llm
  the_assistant_answer`, `tests/protect.test.ts`.
- **Máscara** (X04): o PTY (`tutor_protect::stream::Masker`) e a saída do depurador. Uma shell interactiva não pode
  esperar pelo pedaço seguinte (o eco vem tecla a tecla, um prompt não tem fim de linha): o `Retaining` (ADR-0013
  S6.6; medido: um token do GitHub partido entre duas leituras chegava inteiro ao terminal) retém o mesmo fim de linha
  durante no máximo `RETAIN` (25 ms) e depois mostra-o mascarado sozinho — o resto de uma escrita chega microssegundos
  depois; duas metades a mais de 25 ms uma da outra ainda podem passar. Uma TAREFA (`pty_spawn` com `command`) retém o fim de uma linha que pode ser o início de um segredo até à leitura seguinte e despeja o resto
  no fim — uma linha que acaba em `:` (um pedido, `Password:`) mostra-se logo.
- **IaC no editor** (P03/C03): `tutor_eval::iacfind` (regras próprias sobre `.tf`: um argumento com nome de segredo a
  partir de `var.`/literal é erro — fica no state e no plano —; variável secreta sem `sensitive`) entra no scan do
  Problems (`dxtutor-iac`). O tflint/checkov/trivy entram na pipeline da F4b.
- Testes: `cargo test -p tutor-protect` (os critérios de aceitação: pedido redigido, commit com `postgres://u:p@h`
  bloqueado), `cargo test -p tutor-eval iacfind` (`password = var.x` é erro), `tests/protect.test.ts` e o passo `protect` do
  auto-teste.
