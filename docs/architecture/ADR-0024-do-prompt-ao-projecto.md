# ADR-0024 — Do prompt ao projecto pronto a construir: brief, triagem, arranque e um eval que o mede

- **Estado:** aceite (2026-12-31), com as quatro respostas do dono abaixo; a N1 a N4 feitas, a N5 em PR
- **Data:** 2026-12-31
- **Decisor:** responsável do projecto
- **Relacionado:** ADR-0017 (a pasta criada pelo pedido, D2 e D5), ADR-0021 (o revisor e o orquestrador), ADR-0022 (o que
  acontece depois de haver backlog), `docs/areas/codev.md`, `docs/areas/project.md`, `docs/areas/newproject.md`,
  `evals/README.md`

## Contexto

O dono (2026-12-31) quer que um só prompt chegue a um projecto completo, pelas fases que o dxtutor promete, sem perder
qualidade e com contextos bem definidos. A revisão do harness do mesmo dia mostrou que as fases existem e têm boas portas,
mas nada as liga. O ADR-0021 e o ADR-0022 tratam do que vem **depois** de haver um backlog. Este trata do que vem **antes**,
e de medir o caminho todo.

O que o código tem hoje (levantamento de 2026-12-31, por leitura):

| Passo | Já existe | Falta |
|---|---|---|
| O pedido | Cria a pasta e a conversa continua nela (ADR-0017) | Fica só na conversa. As issues recebem os requisitos, nunca o pedido, as respostas da pessoa ou o que o modelo supôs |
| O tamanho do pedido | Um modelo leve, ou uma regra, diz se é preciso uma pasta e que nome lhe dar (`codev_project::Intent`) | Ninguém distingue um programa pequeno de um produto. Ambos recebem o mesmo texto (`FIRST_REQUIREMENT`): escrever um só RF-1 e construir tudo no mesmo turno |
| As fases | `/spec`, `/backlog` e `/project`, cada uma com as suas regras no Rust | A pessoa tem de saber os comandos e a ordem. O `/backlog` começa uma conversa nova e perde o que se disse antes |
| O arranque | Os modelos do «Novo projecto» (`tutor-scaffold`), só pelo diálogo; o primeiro commit, só quando a pasta já traz ficheiros | Um projecto nascido de um prompt vazio não tem commit, esqueleto nem verificações obrigatórias. Sem verificações a porta de integração nunca abre |
| A medida | `codev-eval`: tarefas de código, com testes escondidos e custo | Nenhuma tarefa vai de um prompt a um projecto. Não se sabe se a promessa se cumpre, nem quanto custa |

## Decisão

1. **Mede-se primeiro.** O eval nasce antes das outras fatias e corre contra o comportamento de hoje. Sem esse ponto de
   partida, não se sabe se o brief, a triagem e o arranque ajudam ou só gastam mais.

### O brief

2. **O pedido fica num ficheiro do projecto,** `docs/spec/brief.md`, com secções fixas:

   | Secção | O que tem | Quem escreve |
   |---|---|---|
   | Pedido | As palavras da pessoa, tal como as escreveu | O anfitrião |
   | Respostas | Cada pergunta feita nas fases deste ADR e a resposta dada, com a data | O anfitrião |
   | Suposições | O que o modelo assumiu sem resposta, com a consequência e se é fácil de reverter | O modelo, no editor |
   | Decisões | Uma linha por decisão, com ligação ao ADR do projecto | O modelo, no editor |

   O modelo não pode mudar o Pedido nem as Respostas: o Rust recusa essa edição. Assim distingue-se sempre o que a pessoa
   disse do que o modelo supôs. Uma pessoa edita o ficheiro como quiser.
3. **O brief não repete a especificação.** O produto e o contexto (mercado, moeda, público) continuam no
   `docs/spec/README.md`, e os requisitos no `requirements.md`. Quando se contradizem, manda o requisito, por ser o que a
   pessoa aprovou, e o `spec.check` mostra a suposição que ele desmente.
4. **Todas as issues o recebem, em todos os motores,** pelo prompt da issue: um resumo com tecto (2 KB, a medir) e o caminho
   do ficheiro. Se não couber, cortam-se primeiro as Respostas mais antigas e nunca as Suposições em aberto; o corte diz-se.
5. **Os segredos são mascarados antes de escrever** (`tutor_protect::redact`), porque o ficheiro é versionado e o repositório
   pode ser público. O diálogo que cria o projecto diz que o pedido fica gravado nele.

### A triagem

6. **O pedido é classificado uma vez, quando nasce um projecto,** na mesma chamada ao modelo leve que hoje dá o nome à pasta
   (`Intent` ganha o tamanho e o motivo). Não há um pedido a mais.

   | Tamanho | Sinais | Caminho |
   |---|---|---|
   | Pequeno | Uma capacidade, sem contas nem dados guardados, sem serviços de fora | O de hoje: RF-1 e construir no mesmo turno |
   | Produto | Vários tipos de utilizador, dados guardados, integrações, ou mais do que um requisito com vida própria | As fases: especificação, backlog, Project, arranque |
   | Em dúvida | Sinais dos dois lados, ou sem modelo leve e com a regra sem certeza | Uma pergunta com as duas opções |

7. **A pessoa vê a escolha e o motivo, e muda-a num clique.** A triagem nunca salta uma porta: só escolhe por onde se começa.
   Um pequeno que cresce passa a produto sem recomeçar: o RF-1 e o código ficam, e o backlog dá-os como feitos (o `done` do
   conjunto 18).

### As fases ligadas

8. **A fase em que o projecto está lê-se dos ficheiros e da base, nunca da memória do modelo,** por uma função pura no Rust,
   como o plano do `/reverse`. Fechar a app, trocar de motor ou voltar uma semana depois dá a mesma resposta.
9. **Cada fase acaba com a proposta da seguinte:** um botão que a começa numa conversa própria, com o brief e os documentos da
   fase anterior. Nenhuma fase começa sozinha. A pessoa aprova os requisitos e a criação do Project; `/spec`, `/backlog` e
   `/project` continuam a servir para quem os quer usar à mão.

### O arranque

10. **Entre o Project criado e a primeira issue há um arranque,** com cinco condições que o Rust confere:
    1. a stack está escolhida num ADR do projecto, aceite por uma pessoa;
    2. há um esqueleto que compila: um modelo do `tutor-scaffold` quando há um para a stack; senão, a primeira issue é
       criá-lo, só com o mínimo que compila e um teste;
    3. as verificações obrigatórias (testes e, quando a stack os tem, lint e build) estão gravadas no Project. O dxtutor
       propõe os comandos que detecta e a pessoa aceita-os;
    4. essas verificações **correram e passaram** no esqueleto;
    5. há um commit na `main`, com o autor da pessoa, e abre-se uma worktree a partir dele.
11. **Enquanto faltar uma condição, nenhuma issue de produção arranca,** e o ecrã diz qual falta e como a resolver. A issue do
    esqueleto é a única excepção. Só vale para projectos que nasceram por este caminho: os que já existem ficam como estão.
12. **O que o arranque instala ou descarrega passa pela aprovação e pela auditoria** de hoje. Os padrões de arquitectura são da
    W5 do ADR-0022: se ela já existir, o arranque usa a proposta dela; se não, segue sem regras e di-lo.

### O eval

13. **Uma categoria nova do `codev-eval`, `project`,** que parte de uma pasta vazia e de um prompt. Três projectos:

    | Projecto | O que prova |
    |---|---|
    | Um programa de linha de comandos pequeno | A triagem não o enche de cerimónia: custo perto do de hoje |
    | Uma API com contas, papéis e dados guardados | O caminho das fases até ao fim |
    | O mesmo produto, com um pedido vago | As perguntas certas são feitas e as suposições ficam escritas |

14. **A pessoa é simulada por um guião fixo,** não por outro modelo: respostas por assunto, e aprovações com regras escritas. Uma
    pergunta fora do guião recebe «decide tu» e é contada. Assim duas corridas comparam-se.
15. **O resultado julga-se por fora.** Os testes escondidos usam só a interface que o prompt fixa (a linha de comandos ou o HTTP) e
    dizem que critérios do produto passam. Mede-se também: a fase onde parou e porquê, requisitos com código e teste, perguntas
    feitas, suposições erradas, pedidos, tokens e dólares. «Resolvido» é tudo a passar; o relatório mostra sempre a parte cumprida.
16. **Corre em duas formas.** Sem modelo, em cada PR: um guião de respostas gravadas prova que as fases, o arranque e a contagem
    funcionam. Com modelo, só com o OK do dono e com `--budget`.

**O que não muda:** a porta guiada, a aprovação funcional de uma pessoa, a porta de integração, e nenhum deploy sem uma pessoa.
Nenhuma peça deste ADR lança sessões em paralelo: isso é a R4 do ADR-0021 e a W9 do ADR-0022.

## Âmbito

**Dentro:** o caminho do pedido até à primeira issue de produção, na app desktop, e o eval que mede do prompt ao fim.

**Fora:** o id da issue e a retoma (W1), os padrões (W5), o workflow e o fecho do projecto (W7 a W11), que são do ADR-0022; o
orquestrador (R4 do ADR-0021); o deploy (ADR-0015); a triagem de pedidos num projecto que já existe; modelos novos no
`tutor-scaffold`; o modo browser.

## Fatias

As provas escrevem-se quando a fatia começa; «Prova principal» é o que ela tem de mostrar.

| Id | O quê | Depende de | Prova principal | Estado |
|---|---|---|---|---|
| N1 | O eval `project`: o formato, os três projectos, a pessoa simulada, o relatório e a corrida sem modelo | — | O `verify` recusa a pasta vazia e aceita a solução de referência dos três; uma corrida gravada dá sempre o mesmo relatório | feita (#720, 2027-01-01) |
| N2 | O brief: o formato e as regras no Rust, escrito ao criar o projecto, no prompt da issue de todos os motores | a W1 do ADR-0022 (feita, #714) | Uma edição do modelo ao Pedido é recusada; a mesma issue leva o mesmo brief no agente v2 e no da conta; um segredo no pedido não chega ao ficheiro | feita (#723, 2027-01-02); `ui:test` 2943/2943 sem diff de golden; `arch:check` e `clippy` sem erros; os `cargo test` dos crates tocados passam; passos `codevBrief`, `codevProject`, `codevAuto` e `codevBeside` PASS na app; e2e `codev-engine-reason` PASS; ver «A N2, como ficou» |
| N3 | A triagem: o tamanho e o motivo no `Intent`, a regra sem modelo, o cartão que a mostra e deixa mudar | N2 | Uma tabela de pedidos nas duas línguas dá o tamanho esperado sem modelo; mudar para «produto» não perde o pedido | feita (#724, 2027-01-02); `ui:test` 2950/2950 sem diff de golden; `arch:check` e `clippy` sem erros; `cargo test` do workspace passa, menos um teste do `tutor-eval` que pede a máquina `default` do `delonix` no Mac; passos `codevTriage`, `codevBrief`, `codevProject`, `codevAuto` e `codevBeside` PASS na app; e2e `codev-engine-reason` PASS; ver «A N3, como ficou» |
| N4 | As fases ligadas: a fase calculada no Rust e o botão que propõe a seguinte | N2, N3 | Fechar a app entre duas fases e abri-la mostra a mesma fase; a conversa do backlog conhece o que se respondeu na especificação | feita (#725, 2027-01-02); `ui:test` 2958/2958 sem diff de golden; `arch:check` e `clippy` sem erros; `cargo test` do workspace passa, menos um teste do `tutor-eval` que pede a máquina `default` do `delonix` no Mac; passos `codevPhases`, `codevTriage`, `codevBrief`, `codevProject`, `codevAuto` e `codevBeside` PASS na app; e2e `codev-engine-reason` PASS; ver «A N4, como ficou» |
| N5 | O arranque: as cinco condições, o ecrã que as mostra e a recusa enquanto faltar uma | N4 | Um projecto nascido de um prompt chega à primeira issue com verificações verdes, um commit e uma worktree que abre; sem elas a issue é recusada e diz o que falta | em PR; `ui:test` 2970/2970 sem diff de golden; `arch:check` e `clippy` sem erros; `cargo test` do workspace passa, menos um teste do `tutor-eval` que pede a máquina `default` do `delonix` no Mac; passos `projectStart`, `codevPhases`, `codevTriage`, `codevBrief`, `codevProject`, `codevAuto`, `codevBeside` e `newproject` PASS na app; e2e `codev-engine-reason` PASS; ver «A N5, como ficou» |
| N6 | O eval até ao fim: do prompt ao último critério integrado | N1 a N5, a R4 do ADR-0021 e a W9 do ADR-0022 | Os três projectos correm com um modelo falso até ao backlog fechado, com a aprovação simulada em cada paragem | por fazer |

**Ordem:** N1, N2, N3, N4, N5, e a N6 quando a R4 e a W9 existirem. A N2 vale por si, mesmo sem as fases.

### A N2, como ficou

- **O formato e as regras** estão no crate `tutor-brief`, que o `tutor-agent` e o `tutor-board` usam. O ficheiro escreve-se na
  língua da interface e lê-se nas duas.
- **Entra no primeiro commit** (`chore: scaffold`): um projecto nascido de um pedido passa a ter sempre um commit, mesmo sem
  ficheiros do editor.
- **As Respostas ficam vazias até à N4.** São as das fases deste ADR, e as fases ainda não existem. O formato, a recusa e o corte no
  prompt já contam com elas.
- **A suposição desmentida** aparece no `spec.check` quando nomeia um requisito que já existe (`ASSUMPTION_SETTLED`). Se os dois se
  contradizem mesmo, só quem lê o sabe.
- **O `codevBeside` do auto-teste mudou:** um projecto vazio criado ao lado de outro nasce com um commit, só com o brief (antes ficava
  sem commits).
- **O que a recusa não cobre:** a CLI e a TUI, onde o que um comando de shell escreve não é revisto, e o chat antigo sem
  ferramentas, que escreve como a pessoa.

### A N3, como ficou

- **O caminho «produto» é o `/spec` que já existia,** com o pedido inteiro. Ele acaba a propor o `/backlog`; o botão que propõe a
  fase seguinte é da N4.
- **A pergunta faz-se antes de a pasta nascer.** O que a pessoa escrever entretanto junta-se ao pedido e entra no brief.
- **Mudar de caminho pára o turno em curso** e manda o pedido inteiro outra vez, na mesma conversa. O que já foi escrito fica.
- **A regra sem modelo** pergunta quando vê sinais dos dois lados, ou nenhum. Nos três pedidos do eval dá pequeno, produto e produto.
- **O tamanho não fica gravado:** depois de fechar a app, o cartão já não o muda. A N4, que lê a fase dos ficheiros, decide se é preciso.
- **O eval continua no caminho «pequeno»** nos três projectos: corre uma só conversa, e um produto acaba o primeiro turno na
  especificação. As fases entram nele com a N6, por isso a medida da N5 só as vê se o eval as souber correr antes.

### A N4, como ficou

- **As fases são quatro:** especificação, backlog, Project e construção. A última ainda não propõe nada: o arranque é da N5, e até lá
  valem os botões que o cartão do Project já tinha.
- **Carregar em «Rascunhar o backlog» é concordar com os requisitos,** e o cartão di-lo. As perguntas em aberto mostram-se, mas não
  travam; um erro do `spec.check` trava.
- **O tamanho não precisou de ficar gravado.** Um só requisito, sem descrição do produto, é um programa pequeno e não tem fases. Ao
  segundo requisito as fases aparecem.
- **As respostas guardam-se em qualquer conversa do projecto enquanto ele não tiver issues,** não só nas que um botão começou.
- **O que não se guarda:** a resposta a uma pergunta feita antes de fechar a app, e a uma que um agente da conta faça por palavras, sem
  cartão.
- **Um produto que nasce com código do editor** e pára antes de escrever a especificação não mostra a proposta: pelos ficheiros, não se
  distingue de um programa pequeno. O «/spec» continua a servir.

### A N5, como ficou

- **A recusa é do Project,** não do ecrã: nem um motivo escrito a salta. O chat, o agente da conta, o quadro e a worktree relêem o projecto
  antes de começar uma issue.
- **«Aceite por uma pessoa» é o texto que ela aceitou.** O estado escrito no ADR não chega, porque o modelo também o escreve. Mudar o
  ADR antes de o arranque acabar pede outra aceitação.
- **As verificações correm numa worktree limpa do último commit,** como na porta de integração. Assim, passar prova também que uma worktree abre.
  Por isso a proposta inclui instalar as dependências.
- **O modelo de esqueleto só acrescenta.** Há sugestão quando a decisão nomeia a tecnologia de um modelo; senão, a primeira issue cria o
  esqueleto. Entre dois modelos possíveis escolhe a pessoa.
- **O commit é da pessoa,** no Source Control, com as protecções que já lá estão. O cartão só lá a leva.
- **Cumpridas as cinco, o arranque acaba de vez.** Uma verificação que falhe depois é assunto da porta de integração.
- **Limites:**
  - O `main` da decisão 10 é o ramo em que a pasta está.
  - As verificações propostas lêem-se da pasta aberta. Uma issue do esqueleto feita numa worktree só conta depois de integrada.
  - O dxtutor exige um comando de testes que passa; não conta quantos testes correram.
  - O arranque é desta máquina: outra que importe o quadro volta a conferir, se nenhuma issue tiver começado.
  - A W5 do ADR-0022 ainda não existe: sem um `.dxtutor/architecture.toml`, o projecto arranca sem regras de arquitectura e o cartão di-lo.
  - O eval continua a medir só o caminho «pequeno»: o arranque entra nele com a N6.

## Respostas do dono (2026-12-31)

1. **O brief é versionado,** com os segredos mascarados e o aviso no diálogo. Fora do git, uma worktree e um colega não o teriam.
2. **Na dúvida, a triagem pergunta,** uma só vez. Errar para «produto» enche um programa pequeno de documentos; errar para
   «pequeno» é o defeito de hoje.
3. **O arranque é obrigatório nos projectos que nascem de um prompt,** sem o poder saltar, porque sem ele a porta de integração nunca
   abre. Quem quer experimentar tem o caminho «pequeno».
4. **O ponto de partida da N1 gasta no máximo $10 no total:** uma corrida de cada um dos três projectos, com o comportamento de hoje.

## Validação ao vivo (dono)

- [ ] **N1** (gasta crédito): o ponto de partida, com o comportamento de hoje. **Corre-se no commit `15999788`**, o último sem
  o brief: desde a N2 o eval escreve-o, como a app, e já não mede o comportamento antigo. Escrever, por projecto, os critérios cumpridos, onde
  parou, os tokens e o custo.
- [ ] **N5** (gasta crédito): os mesmos três projectos com a N2 a N5. Escrever as mesmas colunas, ao lado das primeiras.
- [ ] **N5** (sem guião): um projecto do dono, do prompt à primeira issue integrada. Escrever as perguntas a mais, as que faltaram e as
  vezes em que teve de sair do caminho.
- [ ] **N6** (gasta crédito): do prompt ao backlog fechado, com um orçamento.

## Critério de pronto

O dono escreve um prompt de produto numa janela sem pasta e, só a responder e a aprovar, chega à primeira issue de produção com
requisitos, backlog, verificações verdes e um commit. No eval, a API com contas cumpre mais critérios do que no ponto de partida, e
o programa pequeno não custa mais de 20 % acima do dele. Se um dos dois falhar, o ADR não fecha: revê-se a decisão que o causou.

## Riscos

- **Cerimónia a mais.** Quatro fases para um pedido simples afastam a pessoa. Por isso existe o caminho «pequeno», e o eval mede-lhe o
  custo.
- **A triagem engana-se.** O erro tem de ser barato: vê-se logo, muda-se num clique e não deita nada fora.
- **O brief envelhece.** Uma suposição desmentida por um requisito novo engana todas as issues seguintes. O `spec.check` aponta-a, mas
  só vê o que nomeia um requisito; o resto depende de quem lê.
- **Uma instrução escondida no pedido colado** passa a acompanhar todas as issues. O brief vai marcado como dados do projecto e não
  abre nenhuma porta.
- **O eval mede três projectos.** Chega para ver uma regressão grande, não para provar que qualquer prompt resulta. Duas corridas do
  mesmo código diferem: uma diferença pequena não é um resultado.
- **Os testes escondidos fixam a interface** e tornam o prompt mais preciso do que o de uma pessoa. O pedido vago compensa em parte.
- **Conflitos com o trabalho em curso:** o prompt da issue e a sessão mudam também na W1 do ADR-0022. A N2 começa depois de ela entrar.
