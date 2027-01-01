# ADR-0022 — Um workflow desenhado pela pessoa, que os agentes seguem para fechar o projecto

- **Estado:** aceite (2026-12-31), com as quatro respostas do dono abaixo; feitas a W7 e a W8; a W1 em PR
- **Data:** 2026-12-31
- **Decisor:** responsável do projecto
- **Relacionado:** ADR-0021 (a equipa de Co-Devs: o revisor e o orquestrador; no ramo `feat/r1-revisor-fino`),
  ADR-0007 (o Studio), ADR-0014 (o Project), `docs/areas/multi-codev.md`, `docs/areas/project.md`, `docs/areas/codev.md`
  (E2 a E4), `crates/tutor-board/src/project/`, `src-tauri/src/codev_review/`

## Contexto

O dono (2026-12-31) pediu, para acrescentar aos ADR:

1. um workflow visual, **opcional**, que a pessoa desenha e que diz como os agentes se orquestram para fechar um projecto:
   quantas issues, tasks ou user stories resolver numa sprint, o que corre em paralelo e onde há pair programming entre agentes;
2. agentes de integração, para não se perder nem sobrepor código escrito ao mesmo tempo nos mesmos ficheiros, e agentes de
   merge que conhecem todo o trabalho dos agentes programadores;
3. nenhum agente executa uma tarefa sem uma issue, task ou user story;
4. todo o código produzido por agentes leva TDD;
5. o plano do projecto define os padrões de arquitectura a usar (DDD, Clean Architecture, design patterns…);
6. cada issue em actividade tem um identificador próprio (hash), para um agente não perder a referência do trabalho quando
   lhe dá continuidade;
7. cada Co-Dev conhece as issues em que os outros trabalham; as que se relacionam ganham uma ligação, para que se
   complementem em vez de resolverem o mesmo problema duas vezes;
8. (no mesmo dia) o fluxo em cinco fases, especificação → implementação → testes → revisão → entrega, e uma «qualidade
   automática» antes de abrir o PR: code review, testes, segurança, mutation testing e requisitos.

O que o código tem hoje (levantamento de 2026-12-31, por leitura):

| Pedido | Já existe | Falta |
|---|---|---|
| Workflow | O plano paralelo da sprint em ondas (`plan_sprint`, 1 a 8 Co-Devs), só de leitura; o orquestrador é a R4 do ADR-0021 | O desenho, o formato e a execução de um fluxo escolhido pela pessoa |
| Paralelo sem sobreposição | Uma worktree por issue e a reserva de ficheiros (`file_claims`): a segunda sessão que escreve o mesmo ficheiro é recusada | Nada nesta parte |
| Pair programming | O par de uma issue é um nome de pessoa (`issues.pair`) | Dois agentes na mesma issue |
| Integração e merge | O candidato em `git merge-tree`, as verificações nesse commit, o revisor e a porta | Com um conflito, diz os ficheiros e pára: ninguém o resolve. Nada confere que um merge sem conflito, ou uma resolução feita à mão, guardou o código dos dois lados |
| Sem issue não há código | A porta guiada (`guided_gate`): produção só com issue ou requisito | Aceita `trivial` com o OK da pessoa; desliga-se por projecto; os agentes da conta (ACP) não passam por ela |
| TDD | A prova do teste vermelho (`tdd_gap`) para passar a Review | Só nos métodos XP e Scrum + XP; e só confere que houve UM vermelho na issue |
| Padrões | `.dxtutor/architecture.toml` (camadas, bibliotecas, nomes), no prompt da issue e na porta | Escolher um padrão e daí nascerem as regras; os design patterns |
| Identificador | A chave (`SHOP-12`), um contador da base de cada máquina | Um id que não se repete entre máquinas. O `/retomar` não devolve a issue: o `SessionMeta` não a guarda e a UI não a envia |
| Qualidade antes do PR | Testes, segurança (`secscan`), requisitos (`spec::follow` e critérios) e o revisor já fecham a porta, e um PR do Co-Dev só se abre com ela aberta | Mutation testing: não há nada. As barreiras não se vêem como uma sequência, nem por issue |
| Conhecer os outros | As dependências, a sobreposição de âmbito e a recusa da reserva, que diz a issue e a sessão dona | A ligação entre issues que não são dependência, e o agente saber dela antes de começar |

## Decisão

1. **O workflow é opcional e é um ficheiro do projecto.** `.dxtutor/workflow.json`, versionado com o código, desenhado num
   separador próprio. Sem ele tudo fica como está: a pessoa trabalha issue a issue ou usa o orquestrador do ADR-0021. O
   workflow não é um segundo orquestrador: **é a configuração desse**, e a execução é uma só.
2. **O desenho tem poucas peças, e nenhuma corre comandos escritos nele.**

   | Peça | O que define |
   |---|---|
   | Especificar | A issue só avança com requisito, critérios e âmbito (a prontidão do Project); o que falta volta à pessoa |
   | Sprint | Quantas issues entram (por número ou por pontos), de que tipo (story, task, bug) e por que ordem |
   | Programar | Quantos agentes em paralelo (1 a 8) e o motor (modelo com chave ou agente da conta) |
   | Par | Dois agentes numa issue, e em que issues (todas, por pontos, por etiqueta) |
   | Verificar | As barreiras automáticas da decisão 14: testes, segurança, requisitos e mutação |
   | Rever | O revisor do ADR-0021 e as voltas que uma reprovação pode dar (no máximo 2) |
   | Integrar | A entrega: merge local ou PR, por que ordem, e quem resolve um conflito (o integrador ou uma pessoa) |
   | Pessoa | Uma paragem à espera de uma decisão |
   | Fim | Parar, ou passar à sprint seguinte |

   As setas dizem para onde se vai com sucesso, com reprovação ou com bloqueio.
3. **O desenho não abre portas.** O Rust valida-o e recusa: um caminho de Programar até Integrar sem Verificar e sem Rever,
   um ciclo sem limite, uma peça sem saída. A aprovação funcional é sempre de uma pessoa e a porta de integração é
   perguntada na mesma, qualquer que seja o desenho.
4. **Começar é um acto da pessoa.** Um workflow que veio no repositório é só um ficheiro. Correr pede uma delegação, com
   orçamento e prazo, depois de uma simulação que mostra as issues que entram, as ondas, os pares e onde vai parar. A corrida
   usa uma cópia fixa do desenho: mudá-lo a meio só conta para a corrida seguinte.
5. **Cada issue tem um id estável.** Um hash curto (10 caracteres), gerado uma só vez, com aleatoriedade, quando a issue nasce,
   e nunca recalculado: um hash do conteúdo mudaria a cada edição e perderia a referência. Mostra-se quando está em
   actividade (`SHOP-12 · k7f3q9x2ma`). Vai na sessão gravada, na worktree, nos commits dos agentes (linha
   `Issue: SHOP-12 k7f3q9x2ma`), na auditoria e no `board.json`. A chave continua a ser o nome que as pessoas usam.
6. **Dar continuidade parte do que está gravado, não da memória do modelo.** Quem pega numa issue começada (a mesma sessão,
   outra, outro motor) recebe um ponto da situação feito pelo anfitrião: plano e tarefas, ficheiros e commits, a última
   corrida de testes, o que o revisor devolveu e o que falta nos critérios.
7. **As issues relacionadas ligam-se.** Três relações, além das dependências: `complementa`, `sobrepõe` e `duplica`. O Rust
   propõe-nas com um motivo que se pode conferir (o mesmo requisito `RF`, ficheiros do âmbito em comum, o mesmo componente).
   `duplica` só uma pessoa confirma, e até lá a segunda issue não começa numa corrida.
8. **Cada Co-Dev sabe do trabalho dos outros.** O prompt da issue leva as issues ligadas e as que estão em curso (id, título,
   estado, ficheiros reservados, resumo do que já fizeram) e uma leitura nova do `ide` actualiza-o a meio. É informação
   marcada como dados: nunca uma ordem de outro agente.
9. **Sem issue não há código, em todos os motores.** Numa corrida só conta uma issue: nem `trivial` nem um requisito solto. A
   regra passa a valer também para os agentes da conta. O trabalho que um agente descobre a meio vira uma issue proposta,
   ligada à de origem; ele não o faz.
10. **TDD em todo o código de produção dos agentes,** com qualquer método, por uma definição do projecto separada do método.
    Um agente nunca pode pedir a excepção; uma pessoa pode, com motivo gravado, como hoje.
11. **Os padrões de arquitectura escolhem-se no plano do projecto e viram regras.** Dois níveis, ditos como são:
    - **o que se verifica sem modelo** (Clean Architecture, hexagonal, camadas, módulos por contexto do DDD): a escolha gera uma
      proposta de `.dxtutor/architecture.toml`, que a pessoa revê, e a porta de integração cumpre-a;
    - **o que só se julga lendo** (design patterns, agregados e linguagem ubíqua do DDD): vai para o prompt e para o revisor
      como critério, e nunca se apresenta como verificado.
    A escolha e o porquê ficam num ADR do próprio projecto.
12. **O integrador conhece o trabalho todo e não pode perder código.** Quando dois ramos chocam, um agente recebe as duas
    issues (critérios, relatórios, ligações, diffs dos dois lados e da base) e propõe a resolução numa worktree temporária,
    nunca no ramo por omissão. Depois, uma regra **sem modelo** confere o resultado, haja ou não conflito: cada linha que um dos
    lados acrescentou está no candidato, e nenhuma que um lado apagou voltou. O que faltar lista-se por ficheiro e issue. Só
    passa com uma explicação do integrador **e** o OK de uma pessoa; sem isso, a porta fica fechada.
13. **O par de agentes tem um só a escrever de cada vez.** Um conduz e o outro só lê. Em ping-pong: o agente A escreve o
    teste que falha, o B fá-lo passar, e trocam. A reserva dos ficheiros é do par, na mesma worktree. O par não substitui o
    revisor.
14. **As issues andam por cinco fases, e entre a implementação e a entrega há cinco barreiras.** As fases (especificação,
    implementação, testes, revisão, entrega) são as colunas do desenho por omissão. As barreiras correm sobre o **candidato**, o
    resultado do merge e não só o ramo, da mais barata para a mais cara:

    | Ordem | Barreira | O que deixa passar | Quem decide |
    |---|---|---|---|
    | 1 | Testes | Todas as verificações obrigatórias a verde | Regra |
    | 2 | Segurança | Nenhum segredo nem achado grave por aceitar | Regra |
    | 3 | Requisitos | Havendo `docs/spec`, os `RF` da issue cobrem o código mudado e a especificação acompanhou-o | Regra |
    | 4 | Mutation testing | Os testes falham quando se estraga o código que mudou | Regra |
    | 5 | Code review | Cada critério cumprido, com evidência, e nenhum defeito grave | Revisor (modelo) |

    O code review fica no fim porque é o único que gasta modelo: não se paga a revisão de um código que nem passa nos testes. A
    regra da W6a (nenhum código perdido) corre com o candidato, antes de todas. O que uma barreira recusa volta à implementação
    com o motivo exacto, dentro do limite de voltas. **Só depois das cinco, e da aprovação funcional da pessoa, se faz o merge ou
    se abre o PR.** Uma correcção muda o commit, e as barreiras correm outra vez desde a primeira.
    Enquanto o mutation testing só mostrar (resposta 4), não conta para fechar.
15. **O mutation testing prova que os testes testam.** O TDD mostra que houve um teste vermelho; a mutação mostra que ele daria
    por um erro. Corre só sobre as linhas que a issue mudou, na worktree temporária, com a ferramenta da linguagem
    (`cargo-mutants`, Stryker, `mutmut`…: a escolha confirma-se na fatia) e um limite de tempo. Um mutante que sobrevive volta ao
    Co-Dev como «falta um teste para isto», com ficheiro e linha. Um que não muda o comportamento aceita-o uma pessoa, com motivo.
    Tempo esgotado ou ferramenta em falta diz-se assim, nunca como «passou».

**O que não muda:** as regras do ADR-0021 (a aprovação funcional é de uma pessoa, a autonomia nunca salta a porta, nunca faz
merge de um PR, nunca `push --force`), a reserva de ficheiros e a auditoria antes de cada acção.

## Âmbito

**Dentro:** as fatias abaixo, no Project e no Co-Dev da app desktop.

**Fora:** scripts, condições livres ou comandos dentro do desenho; vários workflows a **correr** ao mesmo tempo no mesmo projecto (vários **desenhados**, um por tipo de issue, já se pode: pedido do dono de 2026-12-31); corridas na
cloud ou em várias máquinas; agentes em terminais (`features/agents`) como peças do desenho; um workflow que faz deploy.

**A fronteira com o ADR-0021:** lá ficam o revisor (R1, R3), a devolução (R2), o orquestrador, o commit delegado e o orçamento
(R4) e as mensagens entre Co-Devs (R5). Aqui não se refaz nenhum. As issues que a R2 abre usam as ligações da W2, se esta
entrar primeiro; senão, a W2 adopta as da R2.

## Fatias

As provas escrevem-se quando a fatia começa; «Prova principal» é o que ela tem de mostrar.

| Id | O quê | Depende de | Prova principal | Estado |
|---|---|---|---|---|
| W1 | O id estável da issue (migração, `board.json`, painel, commits dos agentes); a sessão gravada guarda a issue; o ponto da situação ao retomar | — | Fechar a app a meio de uma issue, `/retomar`, e a sessão ainda é dela: os hunks aceites e o `finish_issue` contam para a issue certa | em PR (2026-12-31). As issues de antes da migração 31 ganham o id da chave e da data em que nasceram, e não ao acaso, para que duas máquinas com o mesmo `board.json` cheguem ao mesmo. Provas: `ui:test` 2886/2886 sem diff de golden; `cargo test` do `tutor-board`, do `tutor-agent` e do `dxtutor-ide` verdes; passo `issueResume` PASS na app real em macOS, com um modelo falso (2 blocos aceites, um antes e outro depois de fechar, e a issue em Review); e2e `multi-codev`, `project` e `codev-acp-engine` 14/14; checklist ao vivo não se aplica (sem conta, crédito nem hardware) |
| W2 | As ligações entre issues, com o motivo; as issues ligadas e em curso no prompt e no `ide` | W1 | Duas issues do mesmo `RF` ganham a proposta de ligação, e a segunda sessão sabe o que a primeira já fez | por fazer |
| W3 | Sem issue não há código: a porta também nos agentes da conta; numa corrida, só issues; o trabalho descoberto vira uma issue proposta | — | Um agente ACP sem issue é recusado ao escrever produção e nada muda no disco | por fazer |
| W4 | TDD em qualquer método, por definição do projecto, e por critério de aceitação em vez de um só vermelho por issue | — | Um projecto Kanban recusa a passagem a Review de código do Co-Dev sem o teste vermelho antes | por fazer |
| W5 | Escolher os padrões no plano do projecto: a proposta do `architecture.toml`, o ADR do projecto, o prompt e o revisor | — | «Clean Architecture» gera regras que recusam um import do domínio para a infra-estrutura | por fazer |
| W6a | A regra sem modelo que confere que nenhum merge perdeu código | — | Um candidato a que falta uma função de um dos lados fecha a porta e diz qual, em que ficheiro e de que issue | por fazer |
| W6b | O integrador: resolve o conflito com o contexto das duas issues, numa worktree temporária | W2, W6a | Dois ramos que mudam a mesma função: a resolução guarda as duas mudanças e as verificações passam | por fazer |
| W7 | O formato do workflow, a validação e a simulação, no Rust, sem modelo nem interface | — | Cada desenho proibido da decisão 3 é recusado com o motivo; a simulação bate com o `plan_sprint` | feita: `tutor_board::project::workflow`, com vários workflows por ficheiro. A simulação diz as issues que entram e onde pára; ainda não se compara com o `plan_sprint` |
| W8 | O separador que o desenha, com modelos prontos («Só eu e um Co-Dev», «Sprint em paralelo», «Pares com TDD») | W7 | Desenhar, gravar, fechar e abrir dá o mesmo desenho; um erro mostra-se na peça | feita: `features/workflow/`, e também o `/workflow` (o Co-Dev desenha a partir de um pedido, a pessoa aceita). Ainda não obriga nem lança agentes: o workflow activo entra nas instruções de cada conversa. Isso é a W9. Os erros mostram-se por cima do desenho, não na peça |
| W9 | A execução: a corrida segue o desenho, vê-se nele ao vivo, pausa-se e continua depois de fechar a app | W1, W3, W7, W8 e a R2, R3 e R4 do ADR-0021 | Com um modelo falso, uma sprint de 3 issues vai até à aprovação da pessoa; fechar a app a meio não repete nem perde uma issue | por fazer |
| W10 | O par de agentes em ping-pong | W4, W9 e a R5 do ADR-0021 | O segundo agente nunca escreve fora da vez dele; o vermelho e o verde são de agentes diferentes | por fazer |
| W11 | Fechar o projecto: sprint após sprint até acabar o backlog, com uma paragem para a pessoa entre sprints (por omissão) | W9 | O backlog acaba, a corrida pára sozinha e diz o que ficou por fazer e porquê | por fazer |
| W12 | O mutation testing das linhas mudadas, como barreira da porta (Rust primeiro; depois TypeScript e Python) | W4 | Um teste que corre o código sem conferir o resultado passa nos testes e é apanhado aqui, com a linha | por fazer |
| W13 | As cinco barreiras à vista, por issue: onde está, o que a parou e quantas voltas deu | — | Uma issue recusada na segurança mostra-o nessa barreira, e as seguintes aparecem por correr | por fazer |

**Ordem:** W1, W6a, W3, W2, W4, W12, W13, W5 (cada uma vale por si, mesmo sem workflow), depois W7 e W8, W6b, e por
fim W9 a W11, que esperam pela equipa do ADR-0021. A W1 vem primeiro porque hoje uma conversa retomada perde a issue.

## Respostas do dono (2026-12-31)

1. **O `trivial` fica só fora de uma corrida,** numa conversa, com a pessoa presente e o OK dela. Numa corrida nunca se aceita.
2. **O TDD vem ligado nos projectos novos.** Nos que já existem, a app pergunta uma vez, para não bloquear issues a meio.
3. **As ligações `complementa` e `sobrepõe` entram logo,** com o motivo à vista, e a pessoa pode tirá-las. Só `duplica` espera
   por ela, porque pára trabalho.
4. **O mutation testing primeiro só mostra.** Passa a fechar a porta quando se medir, em issues reais, quanto demora e quantos
   mutantes são falsos alarmes. Liga-se por projecto.

## Validação ao vivo (dono)

- [ ] **W6b** (gasta crédito): duas issues que mudam a mesma função, com um modelo pago. Escrever se a resolução guardou as duas
  mudanças, os tokens e o custo.
- [ ] **W9** (gasta crédito): uma sprint pequena com 2 Co-Devs, um desenho feito pelo dono e um orçamento. Escrever onde parou, o
  custo e o que a pessoa teve de fazer.
- [ ] **W10** (gasta crédito): a mesma issue com um agente e com um par. Escrever o custo e os defeitos que o revisor achou em
  cada uma; se o par não achar menos, não fica nos modelos prontos.

## Critério de pronto

Um projecto novo, com os padrões escolhidos e o backlog pronto, corre um workflow desenhado pelo dono até à última issue.
Cada commit tem a issue e o id, cada mudança de produção dos agentes tem o teste vermelho antes e passou as cinco barreiras,
e nenhum merge perdeu uma linha sem o OK de uma pessoa.

## Riscos

- **Dois orquestradores.** Se a W9 começar antes da R4, nascem dois. Por isso depende dela.
- **A regra da W6a dá alarmes falsos:** uma linha movida, reformatada ou reescrita de propósito parece perdida. Compara-se sem
  espaços e procura-se no candidato inteiro; o que sobrar vai à pessoa. Mede-se em merges reais antes de fechar a porta.
- **Linhas presentes não são comportamento certo:** a W6a não vê uma chamada que ficou no sítio errado. Isso é das verificações,
  e é mais uma razão para o TDD.
- **O mutation testing é lento:** cada mutante compila e corre testes. Por isso só as linhas mudadas, com limite de tempo, e só
  depois de as barreiras baratas passarem.
- **Um par custa cerca do dobro.** O orçamento conta os dois e a simulação di-lo antes de começar.
- **Contexto a mais:** cada Co-Dev a saber de todos gasta tokens. A lista tem um tecto e leva resumos, nunca diffs.
- **O desenho promete mais do que os agentes cumprem.** Uma peça que ficou à espera, falhou ou foi saltada diz isso no próprio
  desenho, com o motivo.
