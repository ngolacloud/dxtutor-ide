# ADR-0017 — O Co-Dev abre a pasta do projecto sozinho e a conversa continua

- **Estado:** pronto (2026-12-21): D1–D5 feitas; validado ao vivo a 2026-12-20 (US$ 0,82)
- **Data:** 2026-12-20
- **Decisor:** responsável do projecto
- **Relacionado:** ADR-0013 (S5, as pastas que a pessoa abriu: `src-tauri/src/grants.rs`), `crates/tutor-scaffold`
  (Novo projecto), `features/codev` (o agente v2 e o chat antigo), `docs/areas/codev.md`

## Contexto

Medido pelo dono a 2026-12-20, na app desktop sem pasta aberta: pediu ao Co-Dev «quero criar um projecto CLI em Rust
para consultar DNS…». O Co-Dev criou os ficheiros, mas eles ficaram só na memória da janela (o explorador mostrava a
raiz «dxtutor», o terminal estava em `~`). A seguir:

- o `/project` respondeu «/backlog and /project need the desktop app, with a folder open and a provider with an agent»
  — sem dizer qual das condições faltava nem o que fazer;
- as mensagens seguintes foram respondidas pelo chat antigo («CO-DEV · CLAUDE AO VIVO», `application/live-chat.ts`),
  que só lê e propõe ficheiros: escreve as chamadas como texto (`{"tool":"read_file",…}`), não corre comandos nem
  testes («Run `cargo test`, then send me the output»), não tem `/backlog`, `/project`, `/spec`, worktrees nem a
  revisão bloco a bloco com os testes a seguir. O projecto nasceu e não evoluiu.

A causa: o agente v2 só arranca com uma pasta no disco (`agentGateway.available()`: desktop, `DXR.root`, um
fornecedor com agente, o Co-Dev antigo desligado). Sem ela, o `chat` recua EM SILÊNCIO para o chat antigo. O Dev teria
de adivinhar que precisava de abrir uma pasta — e, abrindo-a, perdia o que estava na memória.

O Claude Desktop trabalha numa pasta escolhida e a conversa continua nela. O dxtutor deve fazer o mesmo, sem que o Dev
tenha de pensar nisso.

## Decisão

1. **Na app desktop o Co-Dev trabalha sempre numa pasta do disco.** Sem pasta aberta, um pedido ao Co-Dev que precisa
   de código (criar, construir, mudar ficheiros, ou um `/backlog`, `/project`, `/spec`, `/debug`, `/pricing`) faz,
   sem perguntar ao Dev o que já se sabe:
   1. o Co-Dev decide se o pedido precisa de um projecto e propõe-lhe o nome (o modelo LEVE do fornecedor activo, o
      `git_ai::light_provider`; sem modelo, o nome tira-se do pedido); uma pergunta solta («o que é um trait?») é
      respondida sem criar nada;
   2. cria a pasta `<pasta dos projectos>/<nome>` (o `-2`, `-3`… se o nome já está ocupado; nunca uma pasta com
      ficheiros), com `git init` em `main` e, se a janela já tinha ficheiros na memória, esses ficheiros lá dentro;
   3. abre-a como workspace e a MESMA conversa continua no agente v2, com o pedido e o que já se tinha dito.
2. **A pasta dos projectos é da pessoa.** Por omissão a primeira que existir de `~/Projects`, `~/projects`, `~/Code`,
   `~/code`, `~/workspaces`, `~/src`, senão `~/Projects` (criada). A primeira vez, o diálogo NATIVO pergunta se o
   Co-Dev pode criar projectos lá (S5: a página não o pode responder) — e só essa pasta fica autorizada, nunca a `~`
   inteira. Depois, criar um projecto lá dentro não pergunta mais nada. Pode mudar-se nas Definições.
3. **Tudo no registo de auditoria:** criar a pasta é `codev`/`project.create`, antes e com o resultado; sem auditoria
   nada é criado.
4. **Nunca em silêncio.** O que continuar sem o agente (um fornecedor sem agente, o Co-Dev antigo ligado, um modelo sem
   ferramentas, o browser) diz qual é a razão e oferece a acção que a resolve. O `/project` sem rascunho diz que
   primeiro é o `/backlog`.

## Âmbito

**Dentro:** a pasta dos projectos e a criação da pasta de um projecto (Rust, com as regras S5); o fluxo automático na UI
(decidir, criar, abrir, continuar a conversa); a migração dos ficheiros que estavam na memória; as mensagens honestas
dos casos que sobram; a pasta dos projectos nas Definições; já com uma pasta aberta, «cria um projecto novo…» cria-o
ao lado e muda para ele.

**Fora:** escolher um template do Novo projecto pelo Co-Dev (o agente cria o que o pedido pede — `cargo init`, `go mod
init` — dentro da pasta nova, pela sandbox; o «Novo projecto…» com os templates do Delonix continua no menu); o
browser (não tem disco: diz-o).

## Fatias

| Id | O quê | Testes | Auto-teste | e2e | Ao vivo | Estado |
|---|---|---|---|---|---|---|
| D1 | A pasta dos projectos e criar a pasta de um projecto: `codev_project_home` (a pasta por omissão, se existe, se está autorizada) e `codev_project_create(home?, name, files)` — o nome é o do Novo projecto (`check_project_name`), o `-2`… se ocupado, os ficheiros da memória escritos com os limites do carregador (relativos, sem `..` nem `.git/`, ≤ 4000, ≤ 768 KB cada, ≤ 48 MB), `git init` em `main` (commit `chore: scaffold` só com ficheiros), auditado antes e com o resultado; o S5 ganha `Purpose::ProjectsHome` (pergunta pela própria pasta dos projectos, cria-a e autoriza só ela) | `cargo test -p dxtutor-ide --lib codev_project grants::` (14 verdes) | passo `codevProject` verde (2026-12-20): a pasta dos projectos nasce e fica autorizada só ela, os ficheiros entram com commit em `main`, o mesmo nome dá `-2`, `../` recusado, um comando guardado trabalha na pasta nova sem a abrir à mão, a auditoria com as duas linhas | não se aplica: só Rust, sem UI | não se aplica | feita (#391, 2026-12-21) |
| D2 | O fluxo automático: no desktop sem pasta (`agentGateway.missing() === "folder"`), um pedido → `codev_project_intent` (o modelo leve diz se precisa de um projecto e o nome; sem modelo, ou uma resposta que não se lê, a regra `guess`/`name_of`; uma `/comando` precisa sempre) → `codev_project_create` (com os ficheiros que estavam na memória) → abrir → o agente v2 continua com o pedido (a mensagem não se repete: `send(…, {echoed, text})`) e, por baixo, o contexto do IDE com a pasta e a conversa anterior; os `/backlog`, `/project`, `/plano`, `/debug`, `/pricing` criam a pasta e correm outra vez; uma pergunta solta é respondida sem criar nada; um cartão diz onde ficou o projecto | `cargo test -p dxtutor-ide --lib codev_project` (o nome, a regra, a resposta do modelo, um modelo falso), `tests/codev.auto-project.test.ts` (domínio e caso de uso) | passo `codevAuto` verde (2026-12-20): sem pasta, «cria um CLI em Rust que verifica domínios DNS» cria e abre `…/Projects/cli-verifica-dominios` com o ficheiro da memória e o commit, o agente fica disponível lá e o cartão diz a pasta (o Ollama local ou a regra, nunca um modelo pago; o turno do agente não corre) | não se aplica: só no desktop | o dono, com o Claude: do pedido inicial a um projecto que compila e evolui em 3 pedidos seguidos | feita (#393, 2026-12-21) |
| D3 | Nunca em silêncio: o motor e a razão (fornecedor sem agente, Co-Dev antigo, modelo sem ferramentas, browser) com a acção que a resolve, uma vez por conversa; as recusas dos `/comando` dizem a razão (saíram os «precisa da app desktop, com uma pasta… e um provedor…»); o `/project` sem `.dxtutor/backlog.json` manda ao `/backlog` sem gastar um turno; a pasta dos projectos nas Definições (só no desktop) | `tests/codev.engine-reason.test.ts` (domínio, vista, a app no browser), `codev.agent-chat.test.ts` (`missing()` = `tools`) | passo `codevAuto` verde (2026-12-20): na pasta nova o `/project` sem backlog dá o cartão do `/backlog` (lido no disco), o Co-Dev antigo ligado dá a razão e «Usar o agente» devolve o agente, as Definições mostram a pasta dos projectos autorizada | `e2e/codev-engine-reason.e2e.ts` verde: no browser a razão uma vez, sem botão, e o `/debug` diz porque não corre | não se aplica | feita (#395, 2026-12-21) |
| D4 | Com uma pasta aberta, «cria um projecto novo…» (só a frase explícita, `wantsNewProject`) cria-o vazio na pasta dos projectos e a conversa muda para ele; nada da pasta aberta nem da conversa vai com ele; com Co-Devs a trabalhar, nada se cria. A sessão do agente passa a guardar a pasta em que nasceu: outra pasta aberta é outra sessão (antes o agente continuava na pasta antiga). A barra Sessions é da pasta aberta, por isso a conversa anterior fica com a pasta dela (reabre-se e `/retomar`) — corrige o «fica na barra Sessions» deste plano | `codev.auto-project.test.ts` (a frase, o contexto, ao lado sem ficheiros nem conversa), `codev.agent-chat.test.ts` (outra pasta = outra sessão, lá) | passo `codevBeside` verde (2026-12-20): com `…/loja` aberta, «cria um projecto novo para gerir stocks» cria e abre `…/Projects/<nome>` vazio em `main`, o `README.md` da loja não entra e fica no disco, o agente disponível antes e depois, o cartão diz as duas pastas | não se aplica: só no desktop | o dono, com o Claude: a meio de um projecto, um projecto novo e a conversa continua nele | feita (#396, 2026-12-21) |
| D5 | O 1.º pedido num projecto que o Co-Dev criou já dá código: o contexto do IDE (`continuation`, `besideContext`) diz que o pedido é o primeiro requisito — o agente escreve o RF-1 em `docs/spec/requirements.md` a partir dele (o que só a pessoa decide fica como pergunta em aberto, com uma suposição reversível), pede o `work.bind` (a pessoa aprova, como sempre) e constrói no MESMO turno, com testes. A porta guiada não muda | `tests/codev.auto-project.test.ts` (o texto, antes da conversa anterior) | não se aplica: o texto vai ao modelo; prova-se ao vivo | não se aplica | ✓ ao vivo (2026-12-20, Claude Sonnet 5.5, US$ 0,21): o 1.º pedido escreveu o RF-1, `decision.rs`, `dns.rs`, `main.rs` e `cargo test` com 8 a passar (250 s) | feita (#397, 2026-12-21) |

## Validação ao vivo (dono, com crédito: limite US$ 1)

1. App sem pasta aberta, Co-Dev com o Claude: «quero criar um CLI em Rust que verifica se um domínio está livre».
   Esperado: o cartão diz a pasta criada, o explorador mostra-a, o agente corre `cargo init`/`cargo test` na sandbox.
2. «Acrescenta a opção --json.» Esperado: os blocos no editor, os testes a passar, sem pedir para correr nada à mão.
3. `/backlog` e `/project` na mesma conversa: o Project nasce na pasta nova.

### Resultado (2026-12-20, pedido do dono: «podes validar»)

Na app real, fora do ecrã, com o Claude Sonnet 5.5, o modo Auto (os blocos e os comandos aprovados como uma pessoa) e
uma pasta dos projectos temporária; um passo temporário do auto-teste, que não ficou no código. **US$ 0,61 no total**
(tecto de 0,90), 30 pedidos ao modelo.

| Pedido | Resultado |
|---|---|
| 1. «quero criar um CLI em Rust que verifica se um domínio está livre…» (sem pasta aberta) | ✓ a pasta `…/Projects/dns-domain-check` nasceu e abriu-se sozinha e a conversa seguiu no agente, que correu `cargo init` e `cargo add`. ✗ **não ficou código** (só `Cargo.toml` e `.gitignore`): a porta guiada (conjunto 21) pede um requisito ou uma issue antes do código de produção, e o turno acabou aí (49 s, US$ 0,06) |
| 2. «acrescenta a opção --json…» | ✓ escreveu os requisitos (RF-1, RF-2 em `docs/spec/requirements.md`) e o código: `decision.rs`, `dns.rs` (um cliente DNS sem dependências), `output.rs`, `main.rs`; `cargo test`: **25 passaram** (167 s) |
| 3. `/backlog …` e `/project kanban` | ✓ `.dxtutor/backlog.json` com épicos e issues; as 3 já feitas trazem a evidência (ficheiros e testes); o `/project` propôs o Project com «Create the Project» (não carregado) |
| 4. «cria um projecto novo para gerir stocks em Go…» | ✓ nasceu e abriu-se `…/Projects/stock-manager-go` ao lado; `go mod init`, `main.go`, `main_test.go`; `go test`: ok (27 s) |

**Achado:** no projecto que o Co-Dev acaba de criar, o primeiro pedido esbarra na porta guiada: o pedido da pessoa é o
requisito, mas o agente não o escreveu nem ligou nesse turno. Desta vez foi o segundo pedido a construir tudo. Fica
para decisão do dono: num projecto criado pelo próprio pedido, o Co-Dev escreve o requisito a partir dele e liga-o
(`work.bind`) no MESMO turno, e o primeiro pedido já dá código. **Resolvido na D5** (o dono: «avança»): o mesmo 1.º pedido, outra vez ao vivo,
escreveu o RF-1 e o código e deixou `cargo test` com 8 a passar (US$ 0,21; o ADR gastou US$ 0,82 ao vivo, dentro do
limite de US$ 1).

## Riscos

- **Criar pastas sem perguntar:** só dentro da pasta dos projectos que a pessoa autorizou uma vez no diálogo nativo;
  nunca uma pasta com ficheiros; cada criação auditada.
- **Um pedido mal classificado** (uma pergunta solta tratada como projecto): o cartão diz o que foi criado e onde, e a
  pasta vazia não estraga nada; o Dev pode apagá-la.
- **Ficheiros da memória com segredos:** escrevem-se só na pasta nova do próprio Dev (o que o editor já tinha), e o
  secret scan continua antes de cada commit.
