/* Notas para a documentação oficial da feature Project: o plano paralelo da sprint (Multi Co-Dev, fase 1), as
   regras de cada método (Board B) e os relatórios com os insights para o gestor (Board A); o resto do Project entra
   aqui quando for documentado. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const PROJECT_NOTES: FeatureNotes = {
  id: "project",
  title: "Project",
  summary:
    "O Project guarda o trabalho da pasta aberta (issues, sprints, releases, relatórios) na base SQLite da app desktop. O método do quadro (Kanban, Scrum, XP, Scrum + XP) muda as regras, e o Co-Dev segue-as. Na vista «Planning», cada sprint diz quantos Co-Devs a trabalham ao mesmo tempo e mostra o plano paralelo: que issue cada Co-Dev faz, por que ordem, e porque é que nenhum par mexe nos mesmos ficheiros ao mesmo tempo. Guarda também os dados da porta de integração: as verificações obrigatórias do projecto e a aprovação funcional de cada issue. Na vista «Spec», a especificação da pasta (`docs/spec`, `docs/adr`) com os problemas que as regras encontram e as issues que implementam cada requisito; no painel da issue, os requisitos que ela implementa. Na vista «Reports», os gráficos da sprint lêem o âmbito e as estimativas como eram em cada dia, e o painel «Insights» diz ao gestor o que o histórico mostra: se a sprint acaba, o que mudou desde o início, quanto do compromisso se cumpre, o que está parado ou bloqueado, quanto custa e quanto se refaz.",
  code: [
    "crates/tutor-board/src/project/methods.rs",
    "crates/tutor-board/src/project/mod.rs (move_check, capacity_rule, tdd_gap)",
    "crates/tutor-agent/src/issue_prompt.rs (methodology_block)",
    "src-tauri/src/codev_agent.rs (start_work, tdd_observe)",
    "crates/tutor-board/src/project/plan.rs",
    "src-tauri/src/board.rs (project_sprint_plan, project_method_preview, project_reports, project_spec)",
    "crates/tutor-board/src/project/spec.rs (view)",
    "ui-app/src/features/project/domain/spec.ts",
    "ui-app/src/features/project/ui/spec-view.ts",
    "crates/tutor-board/src/project/reports.rs",
    "crates/tutor-board/src/project/insights.rs",
    "ui-app/src/features/project/domain/plan.ts",
    "ui-app/src/features/project/ui/plan-view.ts",
    "ui-app/src/features/project/ui/reports-view.ts",
    "ui-app/src/features/project/domain/gate.ts",
    "ui-app/src/features/project/domain/criteria.ts",
    "ui-app/src/features/project/ui/issue-view.ts",
    "src-tauri/src/roles.rs (functional_check)",
  ],
  updated: "2026-12-31",
  actions: [
    {
      title: "Ler uma issue no painel",
      where: ["Project › clicar num cartão ou numa linha"],
      what:
        "O painel abre ao lado do quadro, que continua utilizável: sem espaço para as cinco colunas, elas passam a uma lista, uma por baixo da outra. No topo estão o estado, o título e o passo seguinte. Enquanto a issue está em actividade, ao lado da chave aparece o id dela (`SHOP-12 · k7f3q9x2ma`), que nunca muda e vai nos commits dos agentes. Depois vêm a descrição e os critérios de aceitação, cada um com a resposta do Co-Dev e a prova. O resto está recolhido, com um resumo de uma linha.",
      howTo: [
        "Clica num cartão do quadro ou numa linha do backlog.",
        "Num critério, carrega em «Co-Dev's proof» para ver a prova.",
        "Carrega no título de uma secção para a abrir ou fechar.",
        "Fecha o painel no X para voltares ao quadro inteiro.",
      ],
      flow: [
        "A resposta do Co-Dev (`criteriaReport`) junta-se ao critério com o mesmo texto (`domain/criteria.ts`), nunca pela posição: um critério mudado depois da resposta aparece sem ela, e a resposta antiga fica em «Answers to earlier criteria».",
        "O que falta para a issue estar pronta vem do Rust (`readiness`) como código, com a frase já na língua da interface; o painel decide pelo código.",
      ],
      tips: ["As secções ficam como as deixaste enquanto a issue estiver aberta.", "Um critério por cumprir mostra logo a prova."],
      limits: ["Com o separador muito estreito, o painel ocupa-o todo: fecha-o para voltares ao quadro."],
      covers: ["pj-card", "pj-open", "pj-close", "pj-crit"],
    },
    {
      title: "Escolher o método",
      where: ["Project › Settings › cartões «Method»"],
      what:
        "Escolhe Kanban, Scrum, XP ou Scrum + XP. Cada cartão diz as regras do método; ao escolher um, o Project mostra antes o que muda nas definições (duração da iteração, limites de WIP, Definition of Ready e of Done) e o que fica porque foste tu que o definiste. Só muda com «Apply».",
      howTo: [
        "Abre o Project e a vista «Settings».",
        "Carrega no cartão do método: aparece a caixa «Switch to …» com o que muda e o que fica.",
        "Carrega em «Apply» para mudar, ou em «Cancel» para deixar como está.",
      ],
      flow: [
        "O comando `project_method_preview` (só leitura) calcula a mudança no Rust (`tutor_board::project::methods::change`): uma definição é tua quando difere do valor do método anterior (uma DoR/DoD vazia nunca é tua); essas ficam, as outras passam aos valores do método novo.",
        "«Apply» manda `settings` com `method` (e a língua das sugestões) ao `project_apply`, que aplica a mesma mudança.",
        "Regras por método: os limites de WIP valem em todos; a Definition of Ready para sair de To Do, a capacidade da sprint e o teste primeiro do XP valem nos métodos com iterações; o expedite que passa o WIP só no Kanban.",
      ],
      tips: ["Uma definição que mudares à mão depois de escolher o método fica tua: uma mudança de método seguinte já não lhe mexe."],
      limits: ["As sugestões de DoR/DoD ficam na língua da interface no momento em que escolhes o método."],
      covers: ["pj-method", "pj-method-apply", "pj-method-cancel"],
    },
    {
      title: "Definition of Ready do projecto, por issue",
      where: ["Project › painel da issue › secção «Ready to start»"],
      what:
        "Os itens da Definition of Ready que o projecto escreveu nas definições aparecem em cada issue com uma caixa a marcar, como os da Definition of Done. Fazem parte do «Ready»: sem eles marcados a issue não fica Ready nem sai de To Do (Scrum e XP), e o Co-Dev não trabalha nela.",
      howTo: ["Abre a issue.", "Marca cada item da Definition of Ready que a issue já cumpre.", "Marca «A person approves the start» quando a lista «Still missing» ficar vazia."],
      flow: [
        "A caixa manda `update_issue` com `dor_done` (uma marca por item, coluna `issues.dor_done`, migração 17).",
        "A prontidão (`readiness`) junta às verificações fixas um «DoR: \"item\"» por cada item por marcar; o «Ready» só se aprova sem nada em falta.",
        "Um item acrescentado depois de a issue estar Ready faz a saída de To Do pedir um motivo (Scrum e XP).",
      ],
      limits: ["As marcas são por posição: reordenar a lista nas definições muda a que item cada marca corresponde (o mesmo que na DoD)."],
      covers: ["pj-dor"],
    },
    {
      title: "Capacidade da sprint",
      where: ["Project › Planning › «Add to …» e o cartão da sprint", "Project › Backlog › a selecção da sprint"],
      what:
        "Em Scrum, XP e Scrum + XP a capacidade da sprint é uma regra: planear uma issue, criar uma directamente na sprint ou aumentar uma estimativa que a passasse é recusado. Com um motivo, avança e o motivo fica na actividade da issue como excepção.",
      howTo: [
        "Dá à sprint uma capacidade em pontos ao criá-la.",
        "Planeia as issues; o cartão da sprint diz quantos pontos faltam.",
        "Se o Project recusar, escreve o motivo para avançar mesmo assim, ou cancela.",
      ],
      flow: [
        "O `project_apply` verifica `capacity_rule` em `plan_issue`, `create_issue` com sprint e `update_issue` com pontos: soma os pontos da sprint e recusa (`capacity`, ultrapassável) só quando a mudança acrescenta pontos e passa a capacidade.",
        "Com `reason`, a mudança faz-se e fica uma entrada `override` com «excepção (capacity): motivo» na actividade, na língua da interface.",
      ],
      limits: [
        "Uma issue sem estimativa não conta pontos.",
        "Fechar uma sprint e passar o trabalho por terminar para a seguinte não é recusado; o cartão da sprint mostra se ficou acima da capacidade.",
        "O Kanban não tem capacidade.",
      ],
      covers: ["pj-plan-to", "pj-plan"],
    },
    {
      title: "Mover uma issue (regras do método)",
      where: ["Project › Board (arrastar o cartão)", "Project › painel da issue › botões de estado"],
      what:
        "Cada mudança de coluna passa pelas regras do método: um passo de cada vez, limites de WIP, bloqueios, Definition of Ready para sair de To Do (Scrum e XP), Definition of Done para Done e, em XP e Scrum + XP, a prova de teste primeiro para o trabalho do Co-Dev chegar a Review. No Kanban um cartão «expedite» pode passar o limite de WIP de uma coluna por um, e os cartões ordenam-se por classe de serviço.",
      howTo: ["Arrasta o cartão para a coluna seguinte, ou usa os botões do painel da issue.", "Se uma regra recusar, escreve o motivo para avançar mesmo assim."],
      flow: [
        "O `move` do `project_apply` corre `move_check` no Rust; a primeira regra partida volta com o seu código (`step`, `wip`, `blocked`, `dor`, `dod`, `tdd`) e com motivo a mudança faz-se como `override`.",
        "Expedite (Kanban): entra numa coluna cheia se ela estiver exactamente no limite; a actividade diz «expedite acima do limite de WIP».",
        "Teste primeiro (XP, Scrum + XP): para uma issue com alterações do Co-Dev, de Em curso para Review exige uma linha `tdd`/`red` do registo de auditoria — um `run_tests` que falhou quando só os testes tinham mudado — cujos ficheiros de teste estejam nas alterações aceites.",
      ],
      limits: ["O trabalho feito à mão, sem alterações do Co-Dev, não tem como provar o teste primeiro: não é verificado."],
      covers: ["pj-col", "pj-move"],
    },
    {
      title: "Os testes ao entrar em Testing",
      where: ["Project › Board, coluna «Testing» («Acceptance tests» no XP, «Acceptance» no Scrum + XP)"],
      what:
        "Quando moves uma issue para Testing, os testes do projecto correm sozinhos. Se passarem, a issue fica. Se falharem, ou se não houver testes, é rejeitada e volta a Em curso, com o motivo na actividade; à segunda rejeição seguida fica bloqueada até alguém ajudar.",
      howTo: ["Arrasta o cartão para Testing, ou usa o botão de estado no painel da issue.", "O cartão diz «a testar» enquanto correm; no fim, um aviso diz o resultado."],
      flow: [
        "O `project_test_issue` corre as verificações obrigatórias das definições do Project ou, sem nenhuma, o comando de testes detectado na pasta.",
        "Correm na pasta onde o ramo da issue está aberto (a do projecto ou uma worktree); sem ramo, na pasta do projecto.",
        "O resultado é a operação `tests_run`. Um comando que acaba bem mas diz que não correu nenhum teste conta como «sem testes».",
      ],
      limits: [
        "Se o ramo da issue não está aberto em nenhuma pasta, ou se os testes passam dos 30 minutos, nada se sabe sobre eles: a issue volta a Review, com o motivo.",
        "Se fechares a app a meio, a issue fica em Testing sem resultado: move-a para Review e outra vez para Testing.",
        "«Nenhum teste correu» só se reconhece nas mensagens do cargo, go, pytest, unittest, vitest, jest, mocha e npm.",
      ],
      covers: ["project_test_issue"],
    },
    {
      title: "Componente do Studio na issue",
      where: ["Project › painel da issue › secção «Properties», campo «Component»"],
      what:
        "Diz a que componente do desenho (Studio de arquitectura) a issue pertence. O backlog gerado a partir do Studio preenche-o; podes mudá-lo no painel da issue. O Co-Dev recebe-o no prompt, com o ramo, o épico e os ficheiros, e a pesquisa do quadro também o encontra.",
      howTo: ["Abre a issue.", "Escreve o nome do componente no campo «Component» (vazio = nenhum)."],
      flow: [
        "O campo manda `update_issue` com `component` (coluna `issues.component`, migração 25); o `/backlog` grava nela o `component` de cada issue do rascunho, que antes ia como uma linha da descrição.",
        "A migração 25 copiou para a coluna a linha «Componente do Studio: …» das issues que já existiam, sem mexer na descrição.",
        "O bloco «Ligações da issue» do prompt (`project_issue_prompt`) escreve «Componente: …».",
      ],
      limits: ["É um nome livre: mudar o nome de um componente no Studio não muda as issues."],
      covers: ["pj-field"],
    },
    {
      title: "Trabalhar com o Co-Dev no método",
      where: ["Project › painel da issue › «Work on it with Co-Dev»"],
      what:
        "Quando a sessão do Co-Dev começa, a issue passa a Em curso pelas regras normais (WIP, prontidão); se a coluna Em curso já estiver no limite, o Project pergunta antes o motivo e sem ele o Co-Dev não começa. O prompt leva um bloco curto do método: método, sprint e dias que faltam, DoD, WIP de Em curso e Review, par, classe de serviço e, em XP, a regra de TDD. No fim, o `finish_issue` responde também a cada item da DoD e a issue só passa a Review pelas regras.",
      howTo: [
        "Prepara a issue até ficar Ready e carrega em «Work on it with Co-Dev».",
        "Se a coluna Em curso estiver cheia, escreve o motivo ou espera.",
        "No fim, vê na actividade se a issue passou a Review ou ficou em Em curso, e porquê.",
      ],
      flow: [
        "O anfitrião (`codev_agent::send`) faz o `move` para `progress` quando a sessão manda o primeiro pedido da issue em To Do e bloqueia o pedido se o Project recusar; uma sessão que espera pelos ficheiros de outra só move a issue quando começa.",
        "Antes, se o limite de WIP de Em curso já a recusaria (`startWipRefusal`), a UI pede o motivo e manda o `move` com ele (fica como `override`).",
        "O prompt (`project_issue_prompt`) ganhou o bloco «Método» (`methodology_block`), que um template do projecto sem o marcador `{{metodologia}}` recebe por cima do código.",
        "Conjunto de ferramentas 10: o `finish_issue` exige uma resposta com prova por item da DoD; o `codev_finished` usa a mudança normal para Review e, se uma regra a recusar (WIP, um passo, DoD por responder, teste primeiro), deixa a issue onde está com uma entrada `held` na actividade.",
        "XP: o anfitrião regista no registo de auditoria (`tdd`, `red`) o primeiro `run_tests` que falhou quando a sessão só tinha mudado testes (ficheiros de teste, ou texto com `#[test]`, `def test_`, `@Test`…).",
      ],
      limits: [
        "Sessões antigas (conjunto 9) retomam sem as respostas da DoD: o Project não as exige a esses relatórios.",
        "Ficheiros escritos pelo `bash` não entram no rasto do teste primeiro.",
      ],
      covers: ["pj-work"],
    },
    {
      title: "Co-Devs da sprint",
      where: ["Project › Planning › cartão da sprint, campo «Co-Devs»"],
      what: "Diz quantos Co-Devs (agentes de código) trabalham a sprint ao mesmo tempo, de 1 a 8. Fica gravado na sprint, na base do Project; vazio quer dizer um.",
      howTo: ["Abre o Project e a vista «Planning».", "No cartão da sprint, escreve o número no campo «Co-Devs» e sai do campo."],
      flow: [
        "O campo manda a operação `set_sprint_codevs` ao `project_apply`; o store recusa um número fora de 1–8 (o campo também o diz antes).",
        "A coluna `sprints.codevs` nasceu na migração 14 da base do Project.",
        "Se o plano paralelo dessa sprint estiver aberto, é recalculado com o número novo.",
      ],
      limits: ["Nesta fase o número só desenha o plano: nada corre em paralelo ainda."],
      covers: ["pj-sprint-codevs"],
    },
    {
      title: "Plano paralelo",
      where: ["Project › Planning › cartão da sprint, botão «Parallel plan»"],
      what:
        "Mostra como as issues Ready da sprint se repartiriam pelos Co-Devs: uma coluna por Co-Dev com as issues por ordem, as ondas (uma issue só começa quando as das ondas anteriores acabaram), as issues que ficaram de fora com o motivo, e as sobreposições (que ficheiros e que entradas do âmbito se cruzam). Só leitura: nada corre e nada muda.",
      howTo: [
        "Dá a cada issue da sprint um âmbito de ficheiros (`src/cart/**`, `Cargo.toml`) e as dependências, e aprova-a como Ready.",
        "Carrega em «Parallel plan» no cartão da sprint; «Recompute» volta a calcular e o ✕ fecha.",
        "Clica num cartão ou numa linha para abrir a issue.",
      ],
      flow: [
        "O comando `project_sprint_plan` (só leitura) junta as issues da sprint, os ficheiros da pasta (com o `.gitignore` respeitado), os ficheiros dos change sets do Co-Dev, dos commits ligados e do ramo de cada issue, e prevê com `git merge-tree` se o ramo tem conflitos com o HEAD.",
        "O planeador (`tutor_board::project::plan`) põe de fora o que não está Ready (as dependências à parte), o que já está no fluxo, o que espera por uma dependência que não está em Done nem no plano, os ciclos, e o que se sobrepõe a uma issue já no fluxo.",
        "Duas issues sobrepõem-se quando um ficheiro pode ser mudado pelas duas: um ficheiro da pasta (ou conhecido) apanhado por uma entrada do âmbito de cada uma, ou conhecido de ambas. Uma entrada literal conta como ficheiro mesmo antes de existir.",
        "Por ondas: em cada onda entram, por prioridade e rank, as issues com as dependências feitas que não se sobrepõem a nenhuma já escolhida; a mais pesada vai para o Co-Dev com menos pontos.",
        "Qualquer mudança no Project com o plano aberto volta a calculá-lo.",
      ],
      tips: [
        "Âmbitos estreitos dão mais paralelismo: `src/cart/**` e `src/pay/**` correm lado a lado, `src/**` fica sozinho.",
        "Uma issue «serialised after» outra pode mexer nos mesmos ficheiros: vai na onda seguinte.",
      ],
      limits: [
        "Dois globs que só se cruzariam em ficheiros que ainda não existem (`src/*.rs` e `src/a*`) não são detectados.",
        "As ondas são barreiras: uma onda começa quando a anterior acabou toda (o tempo de cada issue não entra).",
        "Fases seguintes: uma sessão por Co-Dev, uma worktree e ficheiros reservados por Co-Dev, o revisor que integra num worktree temporário só com os testes a passar, e a autonomia delegada com PRs.",
      ],
      covers: ["pj-sprint-plan", "pj-plan-close"],
    },
    {
      title: "Daily, Team & pairs e a sprint na barra de estado",
      where: ["Barra de estado, ao lado dos testes", "Project › Daily", "Project › Team & pairs (Scrum, XP e Scrum + XP)"],
      what:
        "A barra de estado mostra a sprint a decorrer: o nome, os dias que faltam e os pontos feitos (ou as issues, sem estimativas). O «Daily» mostra, por pessoa, o que terminou e o que avançou desde o último dia útil, o que tem em curso e o que vem a seguir, com as issues bloqueadas no topo. A «Team & pairs» mostra o que cada pessoa tem em curso, os pontos da sprint, quem trabalha com quem e quem ainda não partilhou uma issue.",
      howTo: [
        "Dá um responsável e, se for caso disso, um par às issues, no painel de cada uma.",
        "Abre o «Daily» na reunião da manhã; «Last 7 days» mostra a semana.",
        "Clica na sprint da barra de estado para abrir o quadro; clica numa issue para abrir o painel dela.",
      ],
      flow: [
        "O `project_team` (`tutor_board::project::team`) lê as mudanças de estado e os commits ligados desde o início do período, e o responsável e o par de cada issue. Uma issue que foi e voltou ao mesmo estado não conta como avanço.",
        "O `project_sprint` dá a linha da barra de estado quando a pasta abre, quando o Project muda e quando a janela volta a estar à vista. Nenhum dos dois cria um Project.",
      ],
      tips: ["À segunda-feira o período começa na sexta, e inclui o fim-de-semana.", "O trabalho sem responsável fica num grupo à parte: não é dado a quem moveu o cartão."],
      limits: [
        "Cada issue conta para o responsável e o par que tem agora: quem fazia par antes de uma mudança não fica guardado.",
        "Os feriados não se conhecem: contam como dias úteis.",
        "Em Kanban não há sprint, nem estas duas vistas.",
      ],
      covers: ["project_team", "project_sprint", "pj-team-span", "pj-team-reload", "pj-sprint-open"],
    },
    {
      title: "Planning poker",
      where: ["Project › painel da issue › Properties › Points › Estimate…"],
      what:
        "Estima uma issue com cartas (0, 1, 2, 3, 5, 8, 13, 21 e «?»). Sozinho, escolhes a carta e vês as estimativas das issues terminadas parecidas. Numa sessão PairCode, a outra pessoa vota na máquina dela, e nenhum dos dois vê o voto do outro antes de ambos votarem.",
      howTo: [
        "Abre a issue, abre as propriedades e carrega em «Estimate…» ao lado dos pontos.",
        "Escolhe uma carta. Numa sessão PairCode, o convidado recebe a votação sozinho, mesmo sem o Project aberto.",
        "Com os dois votos à vista, grava o valor em que estão de acordo, escolhe outra carta depois de conversarem, ou carrega em «Vote again».",
      ],
      flow: [
        "Ao votar, cada máquina diz só que votou. A carta só é enviada quando as duas pessoas já votaram, por isso nem o canal a leva antes.",
        "Quem abre a votação e grava é o anfitrião, que tem o Project. A estimativa passa pelas regras do costume (a capacidade da sprint) e fica no histórico das estimativas.",
        "As issues parecidas são as terminadas e estimadas do mesmo componente, com ficheiros do âmbito em comum ou com palavras do título em comum.",
      ],
      tips: ["Até a outra pessoa votar, podes mudar a tua carta.", "Um «?» diz que falta saber mais: não se grava."],
      limits: [
        "O PairCode junta duas pessoas: votam no máximo duas.",
        "O convidado recebe o título, a descrição (até 2000 caracteres) e os critérios da issue em votação, e mais nada do Project.",
        "As issues parecidas mostram a estimativa que tiveram, não o tempo que demoraram. Numa votação a dois só aparecem ao anfitrião, depois dos votos.",
        "A outra pessoa precisa de uma versão do dxtutor com o planning poker: uma anterior ignora a votação.",
      ],
      covers: ["pj-poker", "pj-poker-card", "pj-poker-again", "pj-poker-save", "pj-poker-close"],
    },
    {
      title: "Burndown, burnup e velocidade",
      where: ["Project › Reports (Scrum, XP e Scrum + XP)"],
      what:
        "O burndown mostra, dia a dia, os pontos que faltavam nesse dia, com o âmbito e as estimativas desse dia, contra a linha ideal que parte do que a sprint comprometeu ao começar. O burnup mostra os pontos feitos contra a linha do âmbito (sobe quando entra trabalho ou uma estimativa cresce, desce quando sai) e o compromisso a tracejado. A velocidade mostra, por sprint fechada, o comprometido ao lado do feito.",
      howTo: [
        "Planeia a sprint e carrega em «Start»: o que está nela nesse momento fica registado como o compromisso.",
        "Abre a vista «Reports». Passa o rato por uma barra da velocidade para ver o comprometido, o feito, o acrescentado, o retirado e o que transitou.",
      ],
      flow: [
        "Desde a migração 16 da base do Project, cada operação que mexe numa sprint grava o histórico: a issue que entra ou sai (criada já na sprint, planeada, retirada, transitada no fecho ou apagada), com a estimativa desse momento (`sprint_scope`); cada mudança de estimativa com o valor antigo e o novo (`estimate_changes`); e o que a sprint tinha ao começar e ao fechar (`sprint_snapshots`, `start` e `close`).",
        "O `project_reports` (`tutor_board::project::reports`) reconstrói cada dia a partir desse histórico: quem estava na sprint, com que estimativa e em que estado. Uma issue que já estava em Done quando a sprint começou não conta.",
        "A velocidade lê as fotografias do início e do fecho: o «comprometido vs feito» sobrevive à transição das issues por acabar para outra sprint.",
      ],
      tips: [
        "Uma issue sem estimativa não aparece nos gráficos: o burndown lista-a por baixo, para a estimares.",
        "Reestimar a meio da sprint é legítimo, mas aparece no burnup como mudança de âmbito.",
      ],
      limits: [
        "Uma sprint que começou antes da migração 16 aparece como parcial: o compromisso não se conhece e, antes de o registo começar, o âmbito e as estimativas são os de hoje. Nada é inventado para trás.",
        "Os dias contam-se em UTC e por calendário (fins-de-semana incluídos).",
      ],
      covers: ["project_reports"],
    },
    {
      title: "Insights para o gestor",
      where: ["Project › Reports, painel «Insights» (no topo, em todos os métodos)"],
      what:
        "Frases curtas para o gestor do projecto, cada uma com a gravidade (risco, atenção, info), os números por trás e as issues envolvidas: previsão do fim da sprint, mudança de âmbito desde o início, issues da sprint sem estimativa, fiabilidade do compromisso nas últimas sprints (com a velocidade recente como tamanho realista para a próxima), cartões envelhecidos, issues bloqueadas e o tempo bloqueado, custo do Co-Dev por ponto e issues que já gastaram demais, e a taxa de retrabalho (testes que falham depois do trabalho do Co-Dev).",
      howTo: [
        "Abre a vista «Reports»: os insights mais graves vêm primeiro.",
        "Clica numa chave de issue para a abrir no painel da issue.",
        "Abre «Not enough data yet» para ver o que ainda falta ao histórico para cada insight.",
      ],
      flow: [
        "O módulo puro `tutor_board::project::insights` recebe o que os relatórios reconstruíram e devolve, para cada insight, um código, a gravidade, os parâmetros e as chaves; a interface tem a frase de cada código em inglês e em português (`ui/reports-messages.ts`).",
        "Previsão: o ritmo é a média dos pontos terminados nos últimos dias da sprint (até 5); com ele diz se o que falta cabe nos dias que restam, quantos pontos ficariam feitos e quantos dias a mais seriam precisos.",
        "Âmbito: compara o compromisso do início com o que está na sprint agora (entradas, saídas e reestimativas).",
        "Fiabilidade: soma o comprometido e o feito do compromisso nas últimas 5 sprints fechadas com o compromisso registado.",
        "Envelhecidos: compara a idade de cada cartão no fluxo (desde que entrou em curso) com o percentil 85 do tempo de ciclo das issues terminadas.",
        "Bloqueios: lêem-se do registo de actividade (incluindo o bloqueio automático depois de duas falhas dos testes). Custo: os turnos do Co-Dev com preço no registo de auditoria. Retrabalho: as corridas de testes depois do Co-Dev.",
      ],
      tips: ["Um insight sem dados suficientes não é adivinhado: aparece na lista do que falta, com quanto falta."],
      limits: [
        "A previsão precisa de 2 dias de sprint; a fiabilidade de 2 sprints fechadas com compromisso registado; os envelhecidos de 5 issues terminadas; o custo por ponto de 3 issues terminadas, estimadas e com custo; o retrabalho de 3 corridas de testes.",
        "Quem mudou uma estimativa fica no histórico, mas o insight não o mostra.",
      ],
      covers: ["pj-open"],
    },
    {
      title: "Verificações obrigatórias",
      where: ["Project › Settings › «Mandatory checks»"],
      what:
        "A lista das verificações que cada mudança tem de passar antes de ser integrada (o nome e o comando exacto, uma por linha: `tests: cargo test --workspace`). Sem nenhuma definida, vale o comando de testes detectado na pasta, e a página di-lo.",
      howTo: ["Abre o Project e a vista «Settings».", "Escreve uma verificação por linha, `nome: comando`, e carrega em «Save»; deixa vazio para voltar ao comando detectado."],
      flow: [
        "O «Save» manda a operação `settings` com `checks` ao `project_apply`; o store guarda-as na coluna `projects.checks` (migração 15), aparadas, sem nomes repetidos, até 12.",
        "O comando `project_checks` lê-as para as fases seguintes (a porta de integração corre-as no commit actual).",
      ],
      limits: ["Nesta fase a lista só se guarda: quem a corre é a porta de integração (fase 4)."],
      covers: ["pj-submit"],
    },
    {
      title: "Exportar e importar o Project",
      where: ["Project › Settings › «Project file»"],
      what:
        "Guarda o Project da pasta em `.dxtutor/board.json` (definições, issues com critérios e actividade, sprints, releases, retrospectiva e caixa de entrada), para ir num commit com o código ou para outra máquina, e lê-o de volta sem perdas.",
      howTo: [
        "«Export…»: o diálogo diz o que vai no ficheiro e o que ele substitui; depois de aprovares, faz commit do ficheiro.",
        "Na outra máquina, com o ficheiro na pasta, «Import…»: o diálogo diz o que é novo, o que muda, o que só existe aqui e se perde, e o que o ficheiro decide (verificações obrigatórias, porta guiada desligada, aprovações funcionais).",
        "Para voltar atrás depois de importar, copia para `.dxtutor/board.json` a cópia que a mensagem indica e importa outra vez.",
      ],
      flow: [
        "`project_export` lê todas as colunas das tabelas do Project (`tutor_board::project::portable`), mascara os segredos (os padrões conhecidos e os valores dos `.env`) e escreve o ficheiro inteiro ou nada, nunca por uma ligação para fora da pasta.",
        "`project_import_preview` verifica o ficheiro todo e compara-o com o Project, sem escrever nada; `project_import` só aceita a versão que viste (`hash`), guarda o Project de agora em `board-backups/`, na pasta de dados da app, e substitui-o numa só transacção.",
        "As duas acções ficam no registo de auditoria; com pessoas definidas em `.dxtutor/team.json`, importar é do Product Owner ou do Tech Lead.",
      ],
      tips: ["O mesmo Project dá sempre o mesmo texto: o diff do ficheiro no git mostra só o que mudou."],
      limits: [
        "Importar substitui, não junta: duas pessoas que mudem o Project ao mesmo tempo têm de resolver o conflito no git antes de importar.",
        "O registo de auditoria, os change sets, as corridas de testes, as revisões e as entregas ficam nesta máquina; o gasto do Co-Dev por issue vem da auditoria, por isso também não vai.",
        "O ficheiro leva os nomes das pessoas: lê-o antes de o publicares.",
        "Se o `.gitignore` do repositório ignora `.dxtutor/`, o ficheiro não entra no commit sem uma excepção.",
      ],
      covers: ["pj-board-export", "pj-board-import"],
    },
    {
      title: "Co-Dev guiado (porta guiada)",
      where: ["Project › Settings › «Co-Dev guided»"],
      what:
        "Ligado (por omissão), o Co-Dev só muda código de produção quando o pedido é de uma issue ou está ligado a um requisito da especificação (`RF-n` com critérios). Um pedido solto no chat leva primeiro perguntas e um mini-requisito com critérios que aprovas; uma mudança trivial pode passar sem requisito, com o motivo, só nesse pedido, e fica no registo de auditoria. Testes e documentos mudam sempre sem isto; o Explain e o Learning Track não são afectados.",
      howTo: [
        "Abre o Project e a vista «Settings».",
        "Marca ou desmarca «Co-Dev guided» e carrega em «Save».",
        "Numa conversa, quando o Co-Dev pedir para ligar o trabalho a um requisito (ou dizer que é trivial), confirma ou recusa no diálogo de aprovação.",
      ],
      flow: [
        "O «Save» manda a operação `settings` com `guided` ao `project_apply`; o store guarda-a na coluna `projects.guided` (migração 21, ligada por omissão nos projectos que já existiam).",
        "No backend, antes de cada escrita, a porta (`guided_gate` do `codev_agent`) recusa um ficheiro de produção (`reverse::is_production`: código-fonte que não é teste, documento nem vendored) quando a conversa não tem issue nem requisito ligado, e explica ao modelo o caminho: `spec.trace`, perguntar, escrever o requisito, `ide` `work.bind`.",
        "Na revisão de integração, com a porta ligada, a especificação tem de ter acompanhado a mudança (o requisito da issue cobre o código que mudou, nenhum código de produção fica sem requisito, sem erros novos na especificação): ver «Pedir revisão» em «Rever e integrar».",
        "O `work.bind` (conjunto 21) pergunta SEMPRE à pessoa: com `requirement` o requisito tem de existir e ter critérios, e a ligação vale para a conversa; com `trivial` vale só para o pedido actual. A decisão vai para o registo de auditoria como as outras acções `ide`.",
      ],
      limits: [
        "Só as conversas novas (conjunto 21) passam pela porta; uma conversa antiga retoma como era.",
        "O Co-Dev sem janela (`agent -p`) e as medições do harness não têm quem responda: não são guiados.",
      ],
      covers: ["pj-submit"],
    },
    {
      title: "Ver a especificação (vista «Spec»)",
      where: ["Project › Spec"],
      what:
        "Mostra a especificação da pasta aberta tal como o backend a lê: quantos requisitos, regras de negócio, requisitos de qualidade, restrições e decisões (ADR) há, quantos foram só deduzidos do código e esperam confirmação, os problemas que as regras encontram (erros e lacunas) e, para cada item, a prioridade, o estado, o código que cobre, os critérios e as issues do Project que o implementam — ligadas à mão (moldura cheia) ou que o nomeiam no texto (tracejado).",
      howTo: [
        "Abre o Project e carrega em «Spec».",
        "Clica num problema, num id ou num ADR para abrir o ficheiro na linha onde está.",
        "Clica numa issue para abrir o painel dela.",
        "Sem especificação, pede-a ao Co-Dev: `/spec` para um produto novo, `/reverse` para código que já existe; depois carrega em «Reload».",
      ],
      flow: [
        "A vista pede `project_spec` (só leitura) com a pasta do Project; o backend lê `docs/spec` e `docs/adr` (`spec::load`), corre as regras (`spec::check`) e junta a cada id as issues que o implementam (`spec::view`, pela mesma regra de `issue_requirements`).",
        "Lê outra vez ao abrir a vista, depois de cada operação no Project e no «Reload»; uma leitura antiga nunca pinta por cima de uma nova (outra pasta pode ter aberto entretanto).",
        "Sem Project na pasta, a vista mostra a especificação sem issues e não cria o Project.",
      ],
      limits: [
        "Só na app desktop, com uma pasta aberta.",
        "A vista lê os ficheiros: mudar um requisito é no editor (ou pelo Co-Dev) e depois «Reload».",
      ],
      covers: ["pj-view", "pj-spec-open", "pj-spec-reload"],
    },
    {
      title: "Ligar uma issue a requisitos",
      where: ["Project › painel da issue › secção «Story and scope», «Requirements»"],
      what:
        "Diz que requisitos da especificação a issue implementa. Contam os que ligas aqui e os que o título, a história, a descrição ou os critérios nomeiam (`RF-3`, `RN-1`…). Um id que a especificação não tem aparece a vermelho. A revisão de integração usa esta lista para confirmar que a especificação acompanhou a mudança, e o revisor recebe os critérios desses requisitos.",
      howTo: [
        "Abre a issue no Project.",
        "Em «Requirements», escreve o id (a lista sugere os da especificação) e carrega em Enter.",
        "Para desligar, carrega no ✕ do id; os que só o texto nomeia saem mudando o texto.",
      ],
      flow: [
        "Ligar manda `update_issue` com `requirements` ao `project_apply`; o store aceita só ids `RF-n`, `RNF-n`, `RN-n` ou `RT-n` (em maiúsculas, sem repetidos) e grava-os na coluna `issues.requirements` (migração 23), com uma linha «requisitos» na actividade.",
        "A revisão de integração (`codev_review`) junta os ligados aos que o título, a descrição e os critérios nomeiam.",
      ],
      limits: [
        "O store não verifica que o id existe na especificação (a especificação muda nos ficheiros, a ligação fica): a vista e o painel dizem quando não existe.",
      ],
      covers: ["pj-req-add", "pj-req-del"],
    },
    {
      title: "Ver o processo da issue",
      where: ["Project › painel da issue › secção «Process»"],
      what:
        "Mostra onde a issue está no percurso requisitos → arquitectura → implementação → testes → documentação → revisão. Cada passo diz se está feito, em curso, por fazer ou se precisa de ti, e porquê: os requisitos que a especificação tem (ou não), as decisões (ADR) que os nomeiam e as regras do arquitecto, as mudanças do Co-Dev e os commits, os testes mudados, a prova do teste primeiro, as corridas dos testes e as verificações da revisão, se a especificação regista o código que mudou, a última revisão, a aprovação funcional e a porta de integração de agora. Nada é estimado: um passo sem dados diz que não há nada gravado.",
      howTo: [
        "Abre uma issue no Project: a secção «Process» aparece por baixo dos critérios: a barra diz o estado dos seis passos e a frase diz qual é o próximo; «See each step» mostra tudo.",
        "A faixa de cima diz o estado de cada passo e o próximo por fazer; por baixo, cada passo com o que o compõe (verde: bom; vermelho: a corrigir ou decidir).",
        "«⟳» lê outra vez (depois de uma revisão, de um commit ou de mudar a especificação).",
      ],
      flow: [
        "Ao abrir a issue (e depois de cada operação), o serviço pede `project_issue_process` (só leitura) com a pasta aberta e o projecto do workspace em que a issue está.",
        "O backend junta a issue, os change sets, as linhas `tdd`/`red` do registo de auditoria, as corridas de testes dos commits ligados (`test_results`), a especificação da pasta do projecto (`docs/spec`, `docs/adr`), a revisão de integração mais recente e a porta de agora (só com ramo ou revisão: lê as pontas do git), e a função pura `tutor_board::project::process::process` decide o estado de cada passo.",
      ],
      limits: [
        "As mudanças vêm dos change sets do Co-Dev e dos commits que citam a issue: trabalho feito fora do IDE sem citar a issue não aparece (o passo di-lo).",
        "A documentação compara a especificação com as mudanças gravadas; a revisão de integração compara-a com o candidato.",
      ],
      covers: ["pj-process-reload"],
    },
    {
      title: "Aprovação funcional",
      where: ["Project › painel da issue › secção «Review and approval»"],
      what:
        "O responsável pela issue regista que ela faz o que os critérios de aceitação pedem. Fica na issue quem aprovou, quando e a nota, e vai para o registo de auditoria. É a terceira condição da porta de integração: uma mudança só é integrada quando todas as verificações obrigatórias passam no commit actual, o revisor Co-Dev confirma os critérios e o responsável registou a aprovação funcional.",
      howTo: [
        "Abre a issue (precisa de critérios de aceitação: sem eles o botão fica desligado).",
        "Carrega em «Record functional approval» e escreve, se quiseres, como verificaste.",
        "«Withdraw» retira-a, com um motivo.",
      ],
      flow: [
        "As operações `approve_functional` e `revoke_functional` vão ao `project_apply`; o backend decide quem e quando (como em todas as operações), recusa sem critérios ou uma segunda aprovação, e grava a actividade e uma linha no registo de auditoria (origem `ide`, `functional.approve`/`functional.revoke`) na mesma transacção.",
        "Quem pode: o responsável da issue (o campo «Assignee», pelo `user.name`/`user.email` do git) ou, com pessoas no `.dxtutor/team.json`, um Product Owner ou um Tech Lead (os mesmos que levam uma issue a Done). Sem equipa definida e sem responsável, quem está ao teclado.",
        "Se os critérios de aceitação mudarem depois, a aprovação cai (fica na actividade): foi dada contra os critérios antigos.",
      ],
      limits: ["A aprovação guarda os critérios para que foi dada: a porta de integração (painel «Rever e integrar») só a aceita se forem os critérios de agora."],
      covers: ["pj-functional-approve", "pj-functional-revoke"],
    },
  ],
};
