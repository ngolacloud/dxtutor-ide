/* Notas para a documentação oficial — o painel «Rever e integrar» (Multi Co-Dev, fases 4 e 5). Português de Angola
   (pré-AO90), para o utilizador final; os identificadores técnicos ficam no «Fluxo» e no `covers`. */
import type { FeatureNotes } from "../../app/notes/types";

export const INTEGRATION_NOTES: FeatureNotes = {
  id: "integration",
  title: "Rever e integrar (a porta de integração do Multi Co-Dev)",
  summary:
    "O trabalho de um Co-Dev só entra no ramo por omissão quando três condições valem ao mesmo tempo, para o código tal como está agora: as verificações obrigatórias do projecto passaram exactamente na árvore que ia entrar, o revisor Co-Dev confirmou cada critério de aceitação com evidência (ou, com o revisor desligado, uma pessoa reviu a alteração), e o responsável registou a aprovação funcional para os critérios actuais. O painel mostra as três com a sua evidência e só deixa integrar quando todas valem — e quem decide é o backend, outra vez, no momento do clique.",
  code: [
    "ui-app/src/features/integration/",
    "src-tauri/src/codev_review.rs",
    "src-tauri/src/commands/codev_review.rs",
    "crates/tutor-board/src/project/integration.rs",
    "crates/tutor-board/src/project/reviewer.rs",
    "crates/tutor-eval/src/gitwork/integrate.rs",
    "crates/tutor-eval/src/secscan.rs",
    "src-tauri/src/codev_autonomy.rs",
    "src-tauri/src/codev_pr.rs",
    "src-tauri/src/commands/codev_autonomy.rs",
    "crates/tutor-board/src/project/autonomy.rs",
    "crates/tutor-eval/src/gitwork/publish.rs",
  ],
  updated: "2026-12-31",
  actions: [
    {
      title: "Abrir o painel «Rever e integrar»",
      where: ["Faixa «Co-Devs» › botão ⇥ de uma issue com ramo", "Project › painel da issue › secção «Integration» › «Review & integrate…»"],
      what:
        "Mostra a porta de integração da issue: o ramo e quantos commits tem que o ramo por omissão não tem, e as três condições — cada uma com um ✓ ou um ✕ e o porquê — e, por baixo, porque é que «Integrate» está desligado.",
      howTo: [
        "Na faixa «Co-Devs», carrega no ⇥ do cartão da issue (ou de uma worktree guardada); ou abre a issue no Project e carrega em «Review & integrate…».",
        "⟳ relê a porta; Esc ou ✕ fecham o painel.",
      ],
      flow: [
        "`codev_review_state` (só leitura) lê a revisão mais recente da issue, as pontas de agora (o ramo que a pasta do projecto tem — o ramo por omissão — e o ramo da issue), as verificações obrigatórias, os critérios e a aprovação funcional, e pergunta a porta (`tutor_board::project::integration::gate`).",
        "Cada condição vem como um código (por exemplo `stale_head`: o ramo da issue andou desde a revisão) que o painel diz por palavras; um código que o painel não conhece nunca aparece como «ok».",
        "O comando de cada botão (pedir a revisão, integrar) vem do backend: o painel mostra-o no diálogo de aprovação tal como vai correr.",
      ],
      tips: [
        "Alterações por commitar na worktree do Co-Dev não entram em nenhuma revisão: o painel avisa. Faz «Commit» na faixa antes de pedir a revisão.",
        "Num workspace com vários projectos, o título diz o projecto da issue («DX-2 (apps/web)»): a mesma chave noutro projecto é outra issue. As verificações obrigatórias são as do projecto e correm na pasta dele; o merge é no repositório do workspace.",
      ],
      covers: ["codev:codevs-integrate", "pj-integration", "integration:close", "integration:refresh"],
    },
    {
      title: "Pedir revisão",
      where: ["Painel «Rever e integrar» › «Request review»"],
      what:
        "Funde o ramo da issue na ponta actual do ramo por omissão numa worktree temporária, corre lá as verificações obrigatórias e as regras de arquitectura e, se tudo passar, pede ao revisor Co-Dev que confirme os critérios de aceitação um a um, com evidência. Nada muda nos teus ramos.",
      howTo: [
        "Carrega em «Request review»: o diálogo de aprovação mostra os comandos exactos (o merge, a worktree temporária e cada verificação, com a pasta onde corre). Aprova.",
        "Acompanha os passos no painel («A correr tests…», «O revisor Co-Dev está a ler a alteração…»); «Stop» pára a revisão.",
        "No fim vês cada verificação (comando, exit, tempo e o fim da saída, com os segredos mascarados) e a tabela do revisor: critério, cumprido / não cumprido / por esclarecer, e a evidência (ficheiros e linhas, testes, saída).",
        "Por baixo, em «Bugs, gaps and engineering», vês os defeitos que o revisor encontrou: a gravidade, o tipo, o ficheiro e as linhas, quando falha e como corrigir. Um grave desliga o «Integrate»; os outros são avisos.",
        "Sem verificações obrigatórias, o painel oferece o comando de testes detectado na pasta («Use … as the mandatory check»); senão, define-as nas definições do Project.",
      ],
      flow: [
        "`codev_review_request` corre só o plano aprovado (se as pontas ou as verificações mudaram entretanto, recusa e mostra o plano novo) e regista-o no registo de auditoria antes de correr (`review.request`, sem auditoria não corre) e com o resultado.",
        "O candidato é calculado sem tocar em nada (`git merge-tree --write-tree`) e guardado como um commit de merge que nenhum ramo aponta ainda (`git commit-tree`, com `refs/dxtutor/review/<issue>` para não se perder); um conflito diz os ficheiros e acaba aí.",
        "A worktree temporária fica em `<dados da app>/integration/<repositório>/<issue>`, destacada nesse commit, e sai no fim. As verificações correm lá, uma a uma, todas (mesmo depois de uma falhar), com o ambiente da shell de login; o fim da saída é mascarado.",
        "As regras do arquitecto (`.dxtutor/architecture.toml`) correm sobre cada ficheiro que o candidato muda; o secret scan do que ele traz também corre (mostrado agora, exigido ao integrar).",
        "Com a porta guiada do projecto ligada e uma especificação (`docs/spec`), a revisão confirma que ela acompanhou a mudança, lida como o candidato a tem (`spec::follow`): um requisito que a issue nomeia e não existe, um `RF` da issue cujo `Código:` não cobre o código de produção que mudou, código de produção que nenhum requisito cobre, um erro num ficheiro da especificação que a mudança tocou ou num item que lhe diz respeito. Cada achado fecha a primeira condição da porta (como uma regra partida) e fica em `integration_reviews.spec` (migração 22).",
        "Só com tudo verde corre o revisor: um agente com ferramentas só de leitura (`read`, `glob`, `grep`) na worktree temporária e a ferramenta `review_verdict`; recebe o diff, os critérios, a DoD, os resultados das verificações e os requisitos da especificação que a mudança toca, com os critérios deles (um critério cumprido à custa de contradizer um requisito que não foi actualizado é «não cumprido»), não o repositório inteiro. A evidência que dá é verificada contra o candidato (o ficheiro existe e tem essas linhas, o teste existe, a verificação correu); o que não bate volta-lhe para corrigir. Corre com o provedor e o modelo do Co-Dev.",
        "O `review_verdict` traz também `findings`: bugs, lacunas, testes em falta e problemas de desenho, cada um com ficheiro e linhas verificados no candidato. Só um bug ou uma lacuna, com o cenário em que falha, pode ser grave; um grave fecha a porta (`defects`) e pára a autonomia.",
        "Tudo fica na base do Project (`integration_reviews`, migração 19) com as pontas, o commit e a árvore exactos.",
      ],
      limits: [
        "As verificações correm numa árvore acabada de sair do git: têm de instalar o que precisam (por exemplo `npm ci && npm test`).",
        "Se uma verificação falhar, uma regra partir ou a especificação não acompanhar, o revisor não corre (não gasta tokens numa alteração que não pode entrar).",
        "O revisor pode enganar-se. Se um defeito grave não o for, pede a revisão outra vez: o veredicto novo substitui o antigo.",
        "Uma revisão feita antes de o revisor procurar defeitos di-lo no painel: não quer dizer que não os haja.",
        "A especificação lê-se no momento da revisão: ligar a porta guiada depois não torna velha uma revisão já feita.",
        "O revisor nunca age sozinho: só corre quando pedes a revisão.",
      ],
      covers: ["integration:request", "integration:cancel", "integration:detected"],
    },
    {
      title: "Devolver os achados ao Co-Dev, ou abrir issues para eles",
      where: ["Painel «Rever e integrar» › condição 2 › «Return to the Co-Dev» e «Open N issue(s)»"],
      what:
        "Dá destino ao que o revisor encontrou. Os achados graves voltam ao Co-Dev da issue com o texto deles, no máximo 2 voltas; depois a issue fica bloqueada e espera por uma pessoa. Cada um dos outros vira uma issue no backlog, ligada a esta, e o mesmo achado nunca abre duas.",
      howTo: [
        "Clica «Return to the Co-Dev»: a issue volta a «Em curso». A sessão Co-Dev aberta dela recebe os achados; sem sessão, a issue começa outra vez com eles no pedido.",
        "Quando o Co-Dev acabar a issue outra vez, commita o trabalho e pede outra revisão.",
        "Clica «Open N issue(s)» para os achados que não bloqueiam. O painel passa a mostrar a chave de cada uma.",
        "Se a issue ficar bloqueada depois das 2 voltas, lê os achados, desbloqueia-a no Project e decide: as voltas recomeçam.",
      ],
      flow: [
        "`codev_review_return` só aceita a revisão mais recente, com o ramo onde foi revisto, uma vez por revisão; regista `review.return` no registo de auditoria antes e com o resultado. As voltas ficam em `review_returns` (migração 28).",
        "`project_issue_prompt` junta ao pedido da issue os achados da revisão mais recente, marcados como dados.",
        "`codev_review_open_issues` reconhece um achado pelo tipo, pelo ficheiro e pelas palavras, mesmo dito de outra forma (`finding_issues`, migração 28), e liga a issue nova a esta (`found_in`); regista `review.issues`.",
      ],
      limits: [
        "As issues novas não estão Ready e não têm critérios de aceitação: decide-as uma pessoa.",
        "Um achado cuja issue apagaste não abre outra.",
        "Dois achados do mesmo tipo no mesmo ficheiro, ditos quase com as mesmas palavras, contam como um.",
      ],
      covers: ["integration:return", "integration:issues"],
    },
    {
      title: "Desligar o revisor e rever no lugar dele",
      where: ["Painel «Rever e integrar» › condição 2 › «Turn off…», «Approve the change…» e «Do not approve…»"],
      what:
        "Liga ou desliga o revisor Co-Dev, no projecto inteiro ou só na sprint da issue. Desligado, nenhum modelo revê: depois das verificações, uma pessoa lê a alteração e aprova-a, ou diz o que está mal, e o nome dela fica na porta. A porta nunca fica sem revisão.",
      howTo: [
        "Clica «Turn off…» na linha do projecto ou na da sprint e escreve o motivo. O painel passa a dizer quem o desligou, quando e porquê.",
        "Pede a revisão: correm as verificações, as regras e a análise de segurança, e a condição 2 fica à espera de uma pessoa.",
        "Lê a alteração com o `git diff` que o painel mostra, à luz dos critérios listados por baixo.",
        "Clica «Approve the change…», ou «Do not approve…» com o que está mal. Podes mudar de ideias até a alteração ser integrada.",
        "Para o ligar outra vez, clica «Turn on». Na sprint, «As the project» volta a seguir a escolha do projecto.",
      ],
      flow: [
        "`codev_reviewer_set` grava a escolha (`reviewer_switch`, migração 29) e regista `review.reviewer` no registo de auditoria antes e com o resultado. A escolha da sprint ganha à do projecto.",
        "`codev_review_person` pergunta primeiro a porta: só aceita a revisão mais recente, com as verificações a valer para as pontas e os critérios de agora. Grava quem, quando e a nota (`integration_reviews.person`) e regista `review.person`.",
        "Com a autonomia delegada, ela pára e espera por essa pessoa; aprovada a alteração, segue pela porta.",
      ],
      tips: ["O pull request diz que foi uma pessoa a rever, e quem, em vez do revisor."],
      limits: [
        "Com pessoas no `team.json`, só um Product Owner ou um Tech Lead liga e desliga o revisor, e quem revê é um Developer, Tech Lead ou Arquitecto que não seja o responsável da issue. Sem pessoas, é quem está ao teclado.",
        "Uma revisão só conta para o modo em que foi pedida: ligar ou desligar o revisor depois obriga a pedi-la outra vez.",
        "A escolha fica nesta máquina: não vai no ficheiro do Project partilhado.",
        "«Do not approve…» não devolve a issue ao Co-Dev: corrige-a no ramo e pede outra revisão.",
      ],
      covers: ["integration:reviewer", "integration:person-approve", "integration:person-refuse"],
    },
    {
      title: "Ler a análise de segurança e aceitar um risco",
      where: ["Painel «Rever e integrar» › condição 1 › «Security analysis of the change»"],
      what:
        "Cada revisão analisa a segurança da alteração antes do revisor (OWASP Top 10:2025): as regras do dxtutor nas linhas acrescentadas, os scanners instalados (ruff, gosec, semgrep com as regras do projecto), o clippy com uma lista fechada de 15 verificações no código Rust (memória por inicializar, conversões inválidas e ponteiros crus desprotegidos bloqueiam; um `unsafe` sem explicação e permissões de ficheiros mal dadas só avisam) e as vulnerabilidades conhecidas dos pacotes que a alteração acrescenta ou actualiza (cargo-audit, npm audit, pip-audit para um requirements com versões fixas, ou o osv-scanner — que lê um módulo Go pelo go.mod — ou o trivy). Um achado alto bloqueia a porta; um verificador de dependências em falta ou que falha também é um achado alto — nunca passa a verde; e uma vulnerabilidade sem gravidade conhecida (o pip-audit nunca a dá) conta como alta.",
      howTo: [
        "Corrige o achado no ramo da issue e pede a revisão outra vez — é o caminho normal.",
        "Se o risco for aceitável, escolhe por quantos dias (7, 14 ou 30) e carrega em «Accept risk…»: o diálogo de aprovação pede um motivo. Depois pede a revisão outra vez: o achado aceite já não bloqueia.",
        "«Revoke» num risco aceite volta a fazê-lo bloquear.",
      ],
      flow: [
        "A revisão grava a análise (`integration_reviews.security`, migração 24) e a porta lê os riscos aceites no momento em que é perguntada: um risco que expira volta a bloquear sem mais nada.",
        "`codev_review_accept_risk` só aceita um achado da última revisão, com motivo, e pergunta o papel no Rust (Tech Lead, Arquitecto ou PO quando o `team.json` define pessoas); regista `review.risk.accept` no registo de auditoria antes e com o resultado, e guarda-o na mesma tabela dos riscos de IaC (no máximo 30 dias). `codev_review_revoke_risk` revoga-o (auditado).",
        "A autonomia delegada nunca aceita um risco: pára e diz porquê.",
      ],
      limits: [
        "Só se analisam as linhas que a alteração acrescenta e os pacotes que ela traz: o que já estava no ramo por omissão não bloqueia uma alteração que não lhe mexe.",
        "O clippy compila a alteração, o que corre código dela (`build.rs`, macros): só o faz dentro da sandbox do sistema, sem rede e sem escrever no projecto. Sem sandbox, sem clippy, ou com uma dependência que nunca foi descarregada, a análise diz que não correu e isso não bloqueia. Uma revisão de um projecto Rust demora mais, porque compila de raiz.",
        "As regras próprias são padrões de linha; o revisor Co-Dev lê o diff inteiro contra o OWASP à parte (condição 2).",
      ],
      covers: ["integration:risk-accept", "integration:risk-revoke"],
    },
    {
      title: "Integrar",
      where: ["Painel «Rever e integrar» › «Integrate»"],
      what:
        "Avança o ramo por omissão para exactamente o commit revisto (fast-forward), só quando as três condições valem para as pontas de agora. Nunca faz push, nunca força.",
      howTo: [
        "Com os três ✓, carrega em «Integrate»: o diálogo de aprovação mostra o comando exacto (`git -C … merge --ff-only <commit>`, e a remoção da worktree do Co-Dev se estiver limpa). Aprova.",
        "Se o secret scan encontrar algo no que a alteração traz, pede um motivo (fica registado) antes de continuar.",
        "No fim, a issue anda no Project pelas regras do método (para Done se a DoD estiver cumprida; senão fica e a actividade diz porquê) e o Co-Dev da issue fecha.",
      ],
      flow: [
        "`codev_review_integrate` pergunta a porta outra vez com os factos lidos nesse momento; com uma condição a falhar, recusa e diz qual. Depois confirma que o comando é o aprovado e regista `review.integrate` no registo de auditoria antes (sem auditoria não corre) e com o resultado.",
        "Tira um undo snapshot (o «Undo» do Commit Graph repõe o ramo), corre o secret scan do que o commit revisto traz e faz `git merge --ff-only` na pasta do projecto: a árvore de trabalho acompanha; alterações por commitar que o git sobreporia param tudo e nada muda.",
        "O Project liga o commit à issue, regista «integrada» e anda com ela passo a passo pelas regras normais (WIP, test-first, DoD), sem excepções; onde uma regra recusa, fica com uma entrada «held».",
        "Pelas regras da fase 3: a sessão Co-Dev aberta da issue fecha (as reservas voltam e a worktree sai se estiver limpa); sem sessão, a worktree sai se estiver limpa (auditado). O ramo fica.",
      ],
      limits: [
        "O ramo por omissão é o que a pasta do projecto tem em uso; se mudares de ramo depois da revisão, a revisão deixa de valer.",
        "Se o ramo da issue, o ramo por omissão, as verificações ou os critérios mudarem depois da revisão, ela deixa de valer: pede outra. Uma aprovação funcional dada para outros critérios também não vale.",
      ],
      covers: ["integration:integrate"],
    },
    {
      title: "Abrir um pull request (em vez do merge local)",
      where: ["Painel «Rever e integrar» › secção «Autonomy and pull request» › «Open a pull request»"],
      what:
        "Com a porta aberta (as três condições a valer para as pontas de agora), envia o ramo da issue para o remoto e abre um pull request no GitHub cujo texto leva a evidência da porta: cada verificação com o commit candidato, o veredicto do revisor critério a critério com a evidência, e quem deu a aprovação funcional e quando. O merge fica com o GitHub e os revisores de lá: o dxtutor não faz merge de pull requests.",
      howTo: [
        "Abre o painel da issue; com os três ✓, a secção «Autonomy and pull request» mostra «Open a pull request» e o estado do `gh` (instalado, com sessão iniciada).",
        "Carrega no botão: o diálogo de aprovação mostra o push exacto (o remoto, o commit revisto e o ramo) e o `gh pr create` que se segue. Aprova.",
        "Se o secret scan encontrar algo no que o ramo traz, pede um motivo (fica registado) antes de enviar.",
        "Depois, o painel mostra o pull request aberto e o estado dele no GitHub (aberto, merged, revisão, verificações), só de leitura.",
      ],
      flow: [
        "`codev_pr_state` (só leitura) pergunta a porta, o remoto (`git ls-remote`) e o `gh` (`gh --version`, `gh auth status`; com um pull request aberto, `gh pr view`).",
        "`codev_pr_open` pergunta a porta outra vez, confirma que o texto é o aprovado, confirma que o `gh` está instalado e com sessão ANTES de enviar nada, regista `review.pr` no registo de auditoria antes (sem auditoria não corre) e com o resultado, corre o secret scan e faz `git push --porcelain -- <remoto> <commit revisto>:refs/heads/<ramo da issue>`.",
        "Regras do push (no Rust, `tutor_eval::gitwork::publish`): nunca o ramo por omissão nem o ramo por omissão do remoto (nem `main`/`master`/`trunk`), nunca forçado (nada de `--force` nem `+`; um push que não seria fast-forward é recusado), nunca para um ramo remoto que o dxtutor não criou, e nunca pede credenciais (um remoto que precise de login falha e diz porquê).",
        "O texto do pull request (`tutor_board::project::autonomy::pr_body`) é mascarado antes de sair da máquina; o pull request fica na base do Project (`integration_prs`, migração 20) e na actividade da issue.",
      ],
      limits: [
        "Sem o `gh` instalado, ou sem sessão iniciada, o painel diz-o e nada é enviado: inicia tu a sessão (`gh auth login`); o dxtutor nunca o faz por ti.",
        "Um pull request por revisão: para abrir outro, pede uma revisão nova.",
        "A issue não anda no Project com o pull request: anda quando o trabalho for integrado.",
      ],
      covers: ["integration:pr-open"],
    },
    {
      title: "Delegar no Co-Dev (autonomia)",
      where: ["Painel «Rever e integrar» › secção «Autonomy and pull request» › «Delegations» › «Delegate»"],
      what:
        "Deixa o Co-Dev fazer sozinho, numa issue ou em toda a sprint dela e por um tempo (no máximo 7 dias), uma ou mais destas acções: pedir a revisão quando a sessão Co-Dev acaba a issue; devolver ao Co-Dev os achados graves e abrir issues para os outros; integrar localmente quando a porta está aberta; ou enviar o ramo e abrir um pull request quando a porta está aberta (estas duas excluem-se). A autonomia nunca salta a porta e nunca dá a aprovação funcional: essa é sempre de uma pessoa.",
      howTo: [
        "Escolhe as acções, o âmbito (esta issue, ou a sprint dela) e a validade (8 h, 24 h, 3 dias ou 7 dias) e carrega em «Delegate».",
        "O diálogo de aprovação mostra o que fica delegado; aprova. A delegação aparece na lista, com quem a deu e quando expira.",
        "«Revoke» retira uma delegação já.",
        "Por baixo, «What the autonomy did» mostra cada passo — feito, ou parado e porquê — com as linhas do registo de auditoria que escreveu («audit #N» mostra a linha).",
      ],
      flow: [
        "Quem pode delegar decide o backend (`roles::delegation_check`, com o `.dxtutor/team.json`): numa issue, o responsável dela ou um Product Owner / Tech Lead; numa sprint, um Product Owner / Tech Lead. Sem pessoas no `team.json` nada é imposto (como nos outros papéis). O papel de quem delegou é verificado outra vez antes de cada uso.",
        "`codev_autonomy_grant` grava a delegação e a linha de auditoria na mesma transacção (`autonomy_delegations`, migração 20); `codev_autonomy_revoke` igual.",
        "O ciclo vive no backend: quando a sessão Co-Dev da issue a acaba (`finish_issue`, a issue em Review), pede a revisão com o mesmo plano que uma pessoa aprovaria; quando uma revisão acaba com todos os critérios cumpridos, ou quando uma pessoa regista a aprovação funcional, integra pelo mesmo caminho do clique (undo snapshot, secret scan, auditoria antes e com o resultado, as regras de movimento do Project sem excepções) — ou abre o pull request.",
        "Antes de cada acção o backend lê o interruptor geral, o papel de quem delegou e o limite (6 acções autónomas por hora e por projecto). Cada falha — ponta que andou, conflito, critério não cumprido ou por esclarecer, verificação que falhou, secret scan, `gh` sem sessão — pára e avisa, uma vez: nunca tenta outra vez sozinho.",
        "As linhas de auditoria de um passo autónomo dizem-no: modo `autonomous`, decidido por `delegation:<n>:<quem delegou>`.",
      ],
      tips: [
        "Se a sessão acabou mas o trabalho não está commitado na worktree, a autonomia pára («commita-o»); quando o commitares na faixa «Co-Devs», ela pede a revisão.",
        "Devolver os achados sozinho precisa da sessão Co-Dev da issue aberta nesta janela; sem ela, a autonomia pára e avisa-te. A correcção também precisa do teu commit antes da revisão seguinte.",
        "Um achado do secret scan nunca é ultrapassado pela autonomia: integra tu, à mão, e dá o motivo.",
      ],
      covers: ["integration:delegate", "integration:revoke", "integration:audit"],
    },
    {
      title: "Pausar a autonomia",
      where: ["Painel «Rever e integrar» › secção «Autonomy and pull request» › «Pause autonomy» / «Resume autonomy»"],
      what:
        "O travão de toda a app: com a autonomia em pausa, nenhuma acção autónoma corre em nenhum projecto (o backend verifica-o antes de cada uma), e as revisões autónomas a correr param.",
      howTo: [
        "Carrega em «Pause autonomy»: pára logo, sem diálogo.",
        "Para voltar, carrega em «Resume autonomy» e aprova no diálogo: o que está delegado volta a poder agir.",
      ],
      flow: [
        "`codev_autonomy_pause` grava o interruptor (uma linha para toda a app, `autonomy_switch`) e a linha de auditoria (`autonomy.pause` / `autonomy.resume`) na mesma transacção.",
      ],
      covers: ["integration:pause", "integration:resume"],
    },
  ],
};
