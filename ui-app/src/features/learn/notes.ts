/* Notas para a documentação oficial do Learning Track: o selector (linguagens e frameworks/ferramentas), a instalação e a
   preparação dos cursos, os passos de projecto, as lições e o cluster de prática. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const LEARN_NOTES: FeatureNotes = {
  id: "learn",
  title: "Learning Track",
  summary:
    "Percursos guiados para aprender uma linguagem, um framework ou uma ferramenta: ler o conceito, escrever o programa linha a linha e aplicar num desafio que os testes ocultos avaliam. Os cursos chegam como plugins (`ngolacloud/dxtutor-course-<id>`).",
  code: [
    "ui-app/src/features/learn/domain/catalog.ts",
    "ui-app/src/features/learn/domain/project.ts",
    "ui-app/src/features/learn/application/catalog-service.ts",
    "ui-app/src/features/learn.ts",
    "crates/tutor-core/src/project.rs",
    "crates/tutor-core/src/support.rs",
    "crates/tutor-core/src/build.rs",
    "crates/tutor-course-env/src/lib.rs",
    "ui-app/src/features/learn/application/prepare-service.ts",
    "src-tauri/src/study.rs",
    "crates/tutor-core/src/lesson.rs",
    "ui-app/src/features/learn/domain/lesson.ts",
    "ui-app/src/features/learn/application/lesson-session.ts",
    "ui-app/src/features/learn/ui/lesson-view.ts",
    "ui-app/src/features/learn/domain/assist.ts",
    "ui-app/src/features/learn/application/complete-exercise.ts",
    "src-tauri/src/learn_complete.rs",
  ],
  updated: "2026-12-07",
  actions: [
    {
      title: "Escolher o que aprender: linguagens e «Frameworks & tools»",
      where: ["Learning Track › «Choose what to learn»", "o selector que abre quando não há percurso"],
      what: "Mostra as 10 linguagens oficiais e, numa secção à parte, os frameworks e as ferramentas oficiais (Dxjs, Seiva, Django, Delonix Engine, Docker, Podman, Kubernetes, Odoo). Um cartão com curso instalado diz «Available» e abre a escolha do nível; um oficial por instalar diz «Install» e instala o plugin oficial (`ngolacloud/dxtutor-course-<id>`) com um clique.",
      howTo: [
        "Abre o Learning Track e carrega em «Choose what to learn».",
        "Escolhe uma linguagem, ou um cartão da secção «Frameworks & tools».",
        "Escolhe os níveis (Basic, Intermediate, Advanced) e carrega em «Start».",
      ],
      flow: [
        "No desktop, o catálogo pergunta ao backend os plugins instalados (`plugin_list`) e os cursos (`list_courses`, com a categoria e o `subject` de cada um).",
        "Um curso de linguagem carrega-se com `get_course(language)`; um de framework/ferramenta com `get_course(language, subject)`, e o percurso fica com a chave do `subject` (por exemplo `django`).",
        "A linguagem do curso (por exemplo `python` num curso de Django) é a que escreve e avalia os exercícios: dá a extensão dos ficheiros, a indentação e o avaliador.",
        "«Install» chama `plugin_install` com o id do cartão (o backend descarrega o repositório oficial); no fim o catálogo recarrega-se e o cartão passa a «Available».",
        "A IDE não traz nenhum curso: todos são plugins instalados (ADR-0008). Os cartões oficiais sem curso não têm progresso nem conteúdo de demonstração; os frameworks de plugins da comunidade com curso entram no fim, como «Community».",
      ],
      tips: [
        "Um framework ou ferramenta instala-se como uma linguagem: em «Course plugins», escreve o id (`django`) para o plugin oficial, ou `owner/repo` para outro.",
        "No primeiro passo, «About» mostra a documentação oficial e o que instalar para praticar.",
      ],
      limits: [
        "No browser não há cursos: os cartões ficam desactivados, «In the desktop app».",
        "Instalar precisa de rede (o GitHub); depois, o curso prepara-se uma vez (ver «Preparar um curso»).",
      ],
      covers: ["lt-pick", "lt-onboard", "lt-install", "lt-get", "lt-remove"],
    },
    {
      title: "Passo de projecto: vários ficheiros",
      where: ["Learning Track › um desafio com a lista de ficheiros por cima do editor"],
      what: "Um desafio pode ser um pequeno projecto: vários ficheiros (um aberto primeiro, alguns só de leitura) e testes ocultos que correm sobre o projecto inteiro. «Submit» envia todos os ficheiros que podes editar.",
      howTo: [
        "Abre o desafio: o ficheiro principal abre no editor.",
        "Carrega no nome de outro ficheiro, na lista por cima do editor, para o abrir; os marcados «read-only» lêem-se mas não se mudam.",
        "Escreve a solução nos ficheiros que for preciso e carrega em «Submit».",
      ],
      flow: [
        "Cada ficheiro do passo entra no workspace do Learning Track com o conteúdo inicial, uma só vez (o que escreveste fica).",
        "«Submit» chama `submit_step` com `files`: os ficheiros editáveis com o conteúdo actual. Os só de leitura nunca vão.",
        "O backend monta a árvore (`ProjectFiles::learner_tree`): recusa um ficheiro só de leitura ou desconhecido, põe os que faltam como no início e os só de leitura sempre com a cópia do curso.",
        "O avaliador escreve a árvore e os testes ocultos numa pasta nova (caminhos verificados, sem `..`) e corre o comando de projecto do avaliador da linguagem (`project_test_cmd`). Código de saída 0 = passou.",
        "Ao passar, a solução de referência chega em ficheiros, com a explicação; antes disso, nem os testes nem a solução saem do backend.",
      ],
      tips: [
        "Os testes ocultos correm sobre todos os ficheiros: um módulo por fazer faz falhar o passo, mesmo com o principal certo.",
      ],
      limits: [
        "Só na app desktop.",
        "Hoje os avaliadores de Python (`unittest`; num projecto com `manage.py` na raiz, o `manage.py test` do Django), de TypeScript (`node --test`) e de Rust (`cargo test`, um crate ou um workspace) correm passos de projecto; as outras linguagens dizem que ainda não o suportam.",
        "Não se criam ficheiros novos: o passo traz todos os ficheiros com que se trabalha.",
      ],
      covers: ["lt-file", "learn:go"],
    },
    {
      title: "O curso Dxjs: da primeira signal a uma pequena app",
      where: ["Learning Track › «Choose what to learn» › «Frameworks & tools» › Dxjs"],
      what: "O curso oficial do dxjs, o motor de interfaces reactivas da NgolaCloud: 12 unidades, das signals, computeds e effects ao `@dxjs/query`, ao `@dxjs/forms`, aos templates `html`, aos componentes e a uma app de tarefas. Os exercícios escrevem-se em TypeScript e correm contra o dxjs 1.3.0 verdadeiro.",
      howTo: [
        "Escolhe o cartão Dxjs na secção «Frameworks & tools» e os níveis que queres.",
        "Lê o texto de conceitos de cada unidade, escreve os drills linha a linha e resolve os desafios; quatro deles são projectos de vários ficheiros.",
        "Escreve `import { signal } from \"@dxjs/core\"` como num projecto real: o curso traz a biblioteca.",
      ],
      flow: [
        "O curso é o plugin oficial `ngolacloud/dxtutor-course-dxjs`, na categoria `framework`, avaliado no seu contentor pelo descritor de TypeScript (Node com remoção de tipos).",
        "O dxjs não está no npm: o curso declara ficheiros de apoio (`[support]`), só de leitura — o bundle `cdn/dxjs.js` da versão 1.3.0, um módulo por pacote `@dxjs/*` e um DOM para o Node (happy-dom) — que o avaliador escreve ao lado dos ficheiros de cada passo. A avaliação corre sem rede.",
        "Um ficheiro de apoio nunca substitui um ficheiro do passo, nem o contrário; os ficheiros de apoio nunca vão para a interface.",
      ],
      tips: [
        "O contentor do curso traz o Node.js e o dxjs: na máquina basta um runtime de contentores (Podman, Docker ou Delonix).",
        "No primeiro passo, «About» leva à documentação oficial, em ngolacloud.github.io/dxjs.",
        "Numa lista com chave (`list`), cada linha é desenhada uma vez por chave e as suas ligações reactivas continuam vivas enquanto a linha existir: a unidade 11 ensina a chavear pelo `id` e a ligar o que muda na linha (corrigido no dxjs 1.3.0; no 1.2.0 essas ligações paravam na primeira mudança da lista).",
      ],
      limits: [
        "Só na app desktop; no browser o cartão fica desactivado.",
      ],
      covers: ["lt-pick", "submit_step"],
    },
    {
      title: "O curso Django: de uma vista a uma pequena app de leituras",
      where: ["Learning Track › «Choose what to learn» › «Frameworks & tools» › Django"],
      what: "O curso oficial de Django 5.2 LTS: 9 unidades — vistas e URLs, modelos e migrações, o ORM, templates, formulários, o admin, testes e uma API JSON só com Django — que constroem uma pequena app de leituras (livros, autores e críticas). Os exercícios correm contra o Django verdadeiro, com o próprio executor de testes do Django.",
      howTo: [
        "Escolhe o cartão Django na secção «Frameworks & tools» e os níveis que queres.",
        "Na primeira vez, prepara o curso (cartão «Prepare this course»): constrói o contentor do curso, com o Python e o Django.",
        "Lê os conceitos de cada unidade, escreve os drills linha a linha e resolve os projectos: cada um é um projecto Django com `manage.py`, onde só os ficheiros da tarefa são editáveis.",
      ],
      flow: [
        "O curso é o plugin oficial `ngolacloud/dxtutor-course-django`, na categoria `framework`, avaliado no seu contentor pelo descritor de Python.",
        "O Django e as suas dependências são instalados na imagem do curso, com as versões exactas; a avaliação corre nessa imagem, sem rede e só com SQLite.",
        "Num passo de projecto, o descritor vê o `manage.py` na raiz e corre `manage.py test`: a base de dados de teste é criada em memória, as migrações correm e os testes ocultos decidem; um teste que não corre nunca conta como aprovado.",
      ],
      tips: [
        "O teu Python não é usado nem tocado: o contentor do curso traz o seu.",
        "No primeiro passo, «About» leva à documentação oficial do Django 5.2, em docs.djangoproject.com/en/5.2.",
      ],
      limits: [
        "Só na app desktop; no browser o cartão fica desactivado.",
        "Não se criam ficheiros novos: uma migração a escrever já vem no passo, vazia.",
      ],
      covers: ["lt-pick", "submit_step"],
    },
    {
      title: "Os cursos de Kubernetes e do Delonix: manifestos avaliados sem cluster",
      where: ["Learning Track › «Choose what to learn» › «Frameworks & tools» › Kubernetes ou Delonix Engine"],
      what: "Dois cursos de ferramentas em que se escreve YAML: o de Kubernetes (11 unidades, dos objectos e Pods ao Kustomize) e o do Delonix Engine 0.2.1 (9 unidades, dos manifestos e Pods aos ficheiros compose e a um projecto inteiro num Stack). Cada desafio é avaliado na tua máquina, sem cluster e sem tocar no motor de contentores.",
      howTo: [
        "Escolhe o cartão Kubernetes ou Delonix Engine na secção «Frameworks & tools» e os níveis que queres.",
        "Lê os conceitos, escreve os drills linha a linha (o drill de YAML só confirma que o ficheiro se lê) e resolve os desafios: cada um é um pequeno projecto de ficheiros YAML.",
        "Carrega em «Submit»: o resultado lista cada verificação, ✓ ou ✗, com o que se esperava e o que se encontrou.",
      ],
      flow: [
        "Os cursos são os plugins oficiais `ngolacloud/dxtutor-course-kubernetes` e `-delonix`, na categoria `tool`; escrevem-se e avaliam-se em `yaml`, no contentor do curso (que traz o kubectl e o delonix).",
        "Cada desafio traz, nos ficheiros ocultos, um `checks.toml`: verificações sobre o YAML (um caminho e uma afirmação — igual, corresponde a, só estas chaves, um selector que escolhe as etiquetas de outro documento, um nome que existe noutro ficheiro) e, às vezes, um comando de uma ferramenta.",
        "Os comandos só podem ser os da lista do backend (`tutor_core::toolcheck`): `kubectl kustomize <pasta>`, `delonix manifest render -f <ficheiro>` e `delonix compose config -f <ficheiro> -p <projecto>`. Nenhum vai à rede, a um cluster ou ao motor de contentores.",
        "Correm sem shell, com o ambiente limpo, um `HOME` e um `KUBECONFIG` vazios numa pasta temporária (os teus contextos do kubectl nunca são lidos) e um tempo limite. Um kustomization que aponte para a rede ou use o Helm, ou uma porta de compose sem a porta do anfitrião, é recusado antes de correr.",
      ],
      tips: [
        "O kubectl e o delonix 0.2.1 vêm no contentor do curso: na máquina basta um runtime de contentores para o construir.",
        "O relatório da avaliação mostra a saída do comando que falhou: é a mesma mensagem que verias no terminal.",
      ],
      limits: [
        "Só na app desktop; no browser os cartões ficam desactivados.",
        "As unidades 1 a 11 do Kubernetes são offline; as unidades 12 a 18 correm os manifestos no cluster de prática do curso (ver «O cluster de prática do Kubernetes»).",
        "O `delonix manifest validate` não é usado na avaliação: lê o estado do motor (e mexe nos cgroups do anfitrião); as referências entre documentos são verificadas pelo curso, a partir dos teus ficheiros.",
      ],
      covers: ["lt-pick", "submit_step"],
    },
    {
      title: "Preparar um curso: construir o seu contentor uma vez",
      where: ["Learning Track › um passo de um curso instalado › cartão «Prepare this course»"],
      what: "Cada curso avalia-se no seu próprio contentor: uma imagem com as ferramentas do curso e o avaliador (`dxtutor-grade`), construída uma vez a partir do devcontainer do curso com o teu runtime de contentores. Depois, cada passo corre nessa imagem, sem rede.",
      howTo: [
        "Abre um passo do curso: enquanto o contentor não está construído, aparece o cartão «Prepare this course».",
        "Carrega em «Prepare course» e lê, no diálogo, as imagens base (cada uma fixada pelo digest sha256) e o comando exacto.",
        "Aprova: a construção demora de um a vários minutos, conforme o curso; no fim o cartão desaparece e «Submit» já avalia.",
      ],
      flow: [
        "O backend constrói o plano (`course_prepare_status`): o build da imagem do devcontainer com o runtime da máquina (`podman build` ou `docker build`, etiqueta `localhost/dxtutor-course-<curso>:<versão>-<hash>`) e a lista das imagens base.",
        "O diálogo de aprovação partilhado mostra as imagens e o comando. Uma recusa vai para o registo de auditoria e nada corre.",
        "Aprovado, `course_prepare` só corre se o comando aprovado for o plano actual; regista a operação na auditoria antes de correr e outra vez com o resultado.",
        "Daí em diante cada «Submit» corre o `dxtutor-grade` dessa imagem (`run --rm -i --network none --read-only`, sem capacidades, com limites), com o curso montado só de leitura e o trabalho do aluno enviado no pedido; nada da pasta do aluno é montado.",
        "Sem a imagem (ou com um curso actualizado, que é outra imagem), a avaliação recusa com `COURSE_NOT_PREPARED` e o cartão volta a aparecer.",
        "Um curso instalado sem `.devcontainer/` (de antes do ADR-0008) não se avalia: o passo diz `COURSE_NEEDS_UPDATE` e oferece «Update the course», que o instala outra vez da sua origem.",
      ],
      tips: [
        "Na linha de comandos, `dxt plugin prepare courses/<id>` constrói a mesma imagem e `dxt plugin test courses/<id>` prova cada passo nela.",
        "A imagem aparece nas tuas imagens como `localhost/dxtutor-course-…`; apagá-la só obriga a preparar outra vez.",
        "Um curso de terceiros pode declarar as imagens base que quiser: confere a lista do diálogo antes de aprovar.",
      ],
      limits: [
        "Só na app desktop, com um runtime de contentores (Podman, Docker ou Delonix).",
        "Precisa de rede na preparação (as imagens base e o que o devcontainer instala).",
      ],
      covers: ["lt-prepare"],
    },
    {
      title: "O cluster de prática do Kubernetes: arrancar, apagar, e avaliar ao vivo",
      where: ["Learning Track › Kubernetes › um passo das unidades 12 a 18 › cartões «Prepare this course» e «Practice cluster»"],
      what: "As sete últimas unidades do curso de Kubernetes aplicam os teus manifestos num Kubernetes a sério — um cluster de um nó (Kubernetes v1.36.4) que o dxtutor cria na tua máquina com o Delonix (`delonix cluster create`, modo kind) — e verificam o que o Kubernetes fez: um rollout, Pods prontos, um Job completo, um Service com endpoints, um contentor morto por passar o limite de memória.",
      howTo: [
        "Prepara o curso uma vez («Prepare course»): o diálogo mostra a imagem do curso, a imagem do nó e as três imagens que as unidades usam, cada uma conferida pelo digest (cerca de 1 GB).",
        "Carrega em «Submit» num passo ao vivo: na primeira vez o cluster é criado (cerca de quatro minutos); depois é reutilizado e, se estava parado, volta a arrancar (um a três minutos até o Kubernetes responder).",
        "O cartão «Practice cluster» diz se o cluster está a correr e a que horas pára se ninguém o usar. «Start practice cluster» arranca-o antes de submeteres; «Delete cluster» apaga-o.",
      ],
      flow: [
        "O avaliador corre no contentor do curso, que não tem cluster: cada `kubectl` de um passo ao vivo vai à IDE (`engineCall` com o namespace), que o volta a decidir (`livecheck::cluster_call`) e o corre no cluster com o kubeconfig e o contexto dela.",
        "Cada avaliação cria um namespace novo (`dxt-<passo>-<aleatório>`), aplica os teus ficheiros com `kubectl apply`, espera pelo que o passo pede (`rollout status`, `wait --for=condition`, ou uma consulta repetida até um valor bater) e lê o resultado com `kubectl get -o json`; no fim apaga o namespace.",
        "Antes de tocar no cluster correm as verificações que não precisam dele; se falharem, a parte ao vivo nem começa.",
        "A IDE só corre os comandos da lista permitida (`apply`, `get`, `rollout status|undo|history`, `wait`, `logs`) e só nos namespaces que a avaliação criou: nada de `exec`, `port-forward` nem escritas fora do namespace.",
        "Antes de cada `apply`, a IDE volta a ler o manifesto e recusa o que sairia do namespace ou do cluster: tipos fora da lista (Namespace, RBAC, CRDs…), `metadata.namespace`, `hostNetwork`, `hostPath`, `hostPort`, contentores privilegiados, e imagens que não sejam as do curso instalado (`:latest` e `imagePullPolicy: Always` incluídos).",
        "O cluster tem o seu armazenamento do Delonix (`DELONIX_ROOT`) e o seu kubeconfig na pasta de dados do dxtutor (`practice-cluster`): não descarrega nada durante a avaliação, e o teu `~/.kube/config`, os teus contentores e as tuas imagens nunca são lidos nem mudados.",
        "«Start practice cluster» e «Delete cluster» mostram o comando exacto no diálogo partilhado; `learn_cluster_start`/`learn_cluster_delete` só correm esse, e registam na auditoria antes e com o resultado. Uma recusa também fica registada.",
        "Um cluster sem uso há 20 minutos pára (o estado fica); só «Delete cluster» o apaga, e as imagens preparadas ficam.",
      ],
      tips: [
        "Na linha de comandos: `dxt plugin prepare courses/kubernetes` e `dxt plugin test courses/kubernetes` (cria o cluster se for preciso e prova cada passo).",
        "Quando acabares o curso, «Delete cluster» liberta o disco do nó (cerca de 3 GB com as imagens).",
      ],
      limits: [
        "Só na app desktop, com o Delonix 0.2 ou mais recente e o kubectl na máquina. Sem eles, o cartão diz o que falta e as unidades offline continuam a ser avaliadas.",
      ],
      covers: ["lt-cluster-start", "lt-cluster-delete", "learn_cluster_status"],
    },
    {
      title: "Ler uma lição interactiva: correr, ver o erro, seguir a memória",
      where: ["Learning Track › um curso com lições (o Rust, as primeiras unidades do Go) › o primeiro passo da unidade"],
      what: "A lição ocupa o editor inteiro, na língua da IDE (português de Angola ou inglês): texto com índice e tempo de leitura, programas que corres e mudas ali mesmo, programas que não compilam com o erro a sério e como o ler, a pilha e o heap passo a passo, perguntas e tabelas.",
      howTo: [
        "Usa o índice «Nesta lição» para saltar para uma secção.",
        "Num programa, muda o código e carrega em «Correr»; «Repor» volta ao original. Num que falha, «Ver corrigido» mostra uma solução.",
        "Na memória, «Seguinte» e «Anterior» andam linha a linha.",
        "«Explica isto» manda o programa (e o erro, se o correste) ao Co-Dev.",
        "No fim, «Continue» marca a lição como lida e abre o primeiro desafio.",
      ],
      flow: [
        "«Correr» chama `learn_run`, que só aceita passos com lição: o programa corre no contentor do curso.",
        "Uma resposta que chega depois de mudares o programa é deitada fora.",
        "Os textos vêm nas duas línguas e a interface mostra a activa; o código é o mesmo.",
      ],
      tips: ["Tenta ler o erro antes de ver a explicação: ela só aparece depois de correres o programa."],
      limits: [
        "Só na app desktop, com o curso preparado; sem backend, mostra-se a saída do curso, provada com o compilador quando o curso foi verificado.",
        "Um curso com um avaliador anterior ao 0.9.0 na imagem pede que o actualizes e o prepares outra vez.",
      ],
      covers: ["lb-run", "lb-code", "lb-reset", "lb-fixed", "lb-answer", "lb-frame", "lb-explain", "lb-goto", "learn_run"],
    },
    {
      title: "Desafios com pistas e com o que não se pode usar",
      where: ["Learning Track › um desafio de uma unidade com lição"],
      what: "O desafio diz o que se pede (escrever, corrigir ou completar), o que a resposta não pode usar e dá pistas, uma de cada vez.",
      howTo: ["Carrega em «Ver uma pista» quando precisares; a seguinte só aparece se a pedires.", "Submete como num desafio normal."],
      flow: ["Uma resposta que usa o proibido (por exemplo `.clone()`) é recusada antes de se compilar; os comentários não contam."],
      tips: [],
      limits: ["Só na app desktop: a avaliação corre no contentor do curso."],
      covers: ["lb-hint"],
    },
    {
      title: "Perguntar ao Tutor",
      where: ["Learning Track › qualquer passo › «Perguntar ao Tutor», no fundo do painel"],
      what: "O Tutor dá-te uma pista ou uma pergunta sobre o passo aberto, a partir do que já escreveste. Responde o modelo que estiver em uso no Co-Dev, de qualquer fornecedor. Só explica: não escreve no teu editor, e os pontos do passo não mudam.",
      howTo: ["Carrega em «Perguntar ao Tutor».", "Lê a resposta na conversa do Co-Dev; se quiseres saber mais, escreve a pergunta seguinte ali mesmo."],
      flow: [
        "Vão no pedido o enunciado do passo, o teu código (num projecto, os ficheiros do passo) e, se a última avaliação falhou, o que ela disse. A solução e os testes ocultos nunca vão: a página não os tem.",
        "O pedido segue pelo `codevAsk` com a intenção `explain`, sem ferramentas; a pergunta e a resposta ficam na conversa.",
      ],
      tips: ["Depois de um «Submit» que não passou, pergunta logo: o Tutor lê o que falhou."],
      limits: ["Precisa de um fornecedor com chave, ou do Ollama; se o modelo não responder, o cartão diz porquê.", "Um passo muito grande vai cortado (12 000 caracteres de código, 4000 da avaliação)."],
      covers: ["learn:ask"],
    },
    {
      title: "Completar o exercício com o Co-Dev (sem pontos)",
      where: ["Learning Track › um desafio por passar › «✦ Completar com o Co-Dev»", "o chat, com o exercício aberto: «completa o exercício», «delega ao Co-Dev escrever o código no editor», «implementa a função»"],
      what: "O Co-Dev escreve o que falta no editor do exercício, bloco a bloco, para aceitares ou rejeitares; depois carregas em «Submit» como sempre. Se os testes ocultos passarem com blocos do Co-Dev, avanças para o passo seguinte, mas o passo vale 0 pontos. «Tentar sozinho» volta ao código inicial e passar sem ajuda dá os pontos.",
      howTo: [
        "Abre um desafio e carrega em «✦ Completar com o Co-Dev» (ou pede no chat: «completa o exercício», «escreve o código no editor», «implementa a função»; uma pergunta — porquê, explica, dica — vai para o tutor).",
        "Os blocos aparecem no editor: «Aceitar» ou «Rejeitar» cada um.",
        "Carrega em «Submit»: com os testes a passar, «Continue →» abre o passo seguinte.",
        "Para ganhar os pontos, carrega em «Tentar sozinho» e resolve sem ajuda.",
      ],
      flow: [
        "A página manda ao backend (`learn_complete`) o id do passo, o teu código e a saída da última avaliação que falhou; o backend lê o passo do curso INSTALADO e monta o pedido com as instruções, as pistas, o código inicial e os ficheiros só de leitura — nunca os testes ocultos nem a solução, que a página também não tem.",
        "O pedido vai ao modelo barato do fornecedor do Co-Dev (Haiku no Claude, um Flash no Gemini), com a política de modelos e a redacção de segredos de qualquer chamada; uma resposta que usa o que o exercício proíbe é pedida outra vez, uma vez.",
        "Cada ficheiro que muda é proposto pela mesma revisão de hunks do Co-Dev (`proposeInEditor`); num projecto só os ficheiros que podes editar.",
        "Com algum bloco aceite, o passo fica «com a ajuda do Co-Dev» (`LTS.assisted`): os pontos do percurso não o contam. «Tentar sozinho» repõe o código inicial; se o passo já tinha passado, fica aberto (`LTS.redo`) sem os pontos até passares outra vez, e os passos seguintes continuam desbloqueados.",
      ],
      tips: ["Lê o que o Co-Dev escreveu antes de aceitar: o cartão diz o que fez e porquê, e o modelo e o custo do pedido."],
      limits: [
        "Só na app desktop e com um modelo do Co-Dev ligado (nas Definições).",
        "No chat, só um pedido claro para completar (não uma pergunta) segue este caminho, e só com o exercício à vista.",
      ],
      covers: ["lt-complete", "lt-try", "learn_complete"],
    },
  ],
};
