/* Notas para a documentação oficial do deploy guiado (r23 F4c2). Ver `app/notes/types.ts`. */
import type { FeatureNotes } from "../../app/notes/types";

export const DEPLOY_NOTES: FeatureNotes = {
  id: "deploy",
  title: "Deploy guiado — staging e produção",
  summary:
    "Staging e produção mudam-se só pelo deploy guiado: oito passos (destino, identidade, segredos, verificações, estratégia, aprovar, rollout, registo), cada verificação com o seu estado, e o bloqueio decidido no backend. Os segredos não viajam com os manifestos: o cluster lê-os do Vault.",
  code: ["crates/tutor-platform/src/deploy.rs", "src-tauri/src/commands/deploy.rs", "src-tauri/src/commands/deploy_green.rs", "crates/tutor-board/src/project/deploys.rs", "ui-app/src/features/deploy/"],
  updated: "2026-12-25",
  actions: [
    {
      title: "Planear um deploy",
      where: ["paleta: «Deploy: Guided Deploy to Staging or Production»", "pane Infra › Ambientes › «Deploy…»", "pane Infra › Entrega e operação › o último deploy de um ambiente", "Environments › «Promote…» e «Redeploy»"],
      what: "Verifica tudo antes de mudar o que quer que seja: a versão (o commit em HEAD, sem alterações por commitar), SBOM, assinatura, vulnerabilidades, segredos, drift do IaC, a política de admissão do cluster, SLO, janela de mudança, migrações e, em produção, a saúde de staging e um segundo aprovador.",
      howTo: [
        "Escolhe o cluster de cada ambiente em Environments.",
        "Abre o deploy e escolhe Staging ou Production; «Check again» repete as verificações.",
        "Clica numa verificação para ver o detalhe e como instalar o que falta.",
        "Para o deploy não correr com a tua identidade de sempre, declara no `.dxtutor/deploy.json` o motor de segredos do Kubernetes do Vault desse ambiente: `environments.<ambiente>.kubeCreds` com `mount` e `role`. A verificação «credentials», no passo da Identidade, diz o que o Vault emitiu e quem o cluster vê.",
      ],
      flow: [
        "`deploy_plan` lê os manifestos de `deploy/k8s` (os `Secret` ficam de fora: o cluster lê-os do Vault), corre cada verificação e devolve os comandos exactos.",
        "O segredo vê-se só pelo nome no namespace e pelos metadados no Vault.",
        "Configuração opcional em `.dxtutor/deploy.json`: manifestos, pasta de IaC e caminho do Vault de cada ambiente, política do cosign, janelas de mudança.",
        "O SLO vem do Prometheus do projecto (`.dxtutor/metrics.json` e `.dxtutor/slo.json`): com o orçamento de erro gasto, produção falha (dispensável com motivo) e staging só avisa.",
        "Com `kubeCreds` declarado, o backend pede ao Vault uma credencial curta para o cluster (`<mount>/creds/<role>`) e TODAS as chamadas ao cluster — as verificações, incluindo o ensaio da política de admissão, o rollout e o canary — correm com ela, num kubeconfig temporário 0600 que leva o teu cluster e o certificado dele mas nunca a tua credencial; o token nunca vai na linha de comandos. No fim da operação a credencial é revogada e o ficheiro apagado. Os comandos que aprovas continuam a nomear o teu kubeconfig.",
        "A verificação «credentials» nunca tem excepção: o Vault não emitir, ou o cluster recusar o token, bloqueia o deploy — voltar à tua identidade em silêncio é precisamente o que isto evita. Sem `kubeCreds`, fica «ignorada» e o deploy corre com o teu kubeconfig, como antes.",
      ],
      covers: ["deploy:plan", "deploy:toggle", "cmd:Deploy: Guided Deploy to Staging or Production"],
    },
    {
      title: "Verificar os segredos dentro do cluster",
      where: ["Deploy › Segredos › «Verificar no cluster…»"],
      what: "Confirma, dentro do cluster, que cada Secret que o deploy espera existe, tem valor e, quando o valor é um endereço, que esse endereço resolve. Nunca mostra um valor. Planear o deploy não a corre: o Job só nasce quando aprovas.",
      howTo: ["No passo dos segredos carrega «Verificar no cluster…» e aprova os comandos; em produção escreve também um motivo.", "Clica na linha «secret-check» para ver a resposta chave a chave."],
      flow: [
        "O backend cria um Job temporário no namespace do ambiente, com a imagem `dx-secret-check` fixada por digest: sem root, sem capacidades, sem token do cluster, disco só de leitura, e só com os Secrets que os manifestos referem.",
        "Lê a resposta e apaga o Job, corra bem ou mal; se não o conseguir apagar, ele expira sozinho.",
        "Um segredo em falta, vazio ou com um endereço que não resolve faz a verificação falhar e bloqueia o deploy, sem excepção. Se o Job não chegou a correr (a imagem não veio, o cluster recusou-o), fica «não ligado» com o motivo.",
        "O pedido e o resultado vão ao registo de auditoria.",
      ],
      limits: ["O cluster tem de poder ir buscar a imagem a `ghcr.io`.", "Não entra nos serviços com as credenciais: diz que o endereço resolve, não que a palavra-passe está certa.", "Um Secret marcado `optional` no manifesto não é verificado."],
      covers: ["deploy:secret-check"],
    },
    {
      title: "Excepções com motivo",
      where: ["Deploy › Verificações › «Waive…»"],
      what: "Em produção, uma verificação «não instalada» ou «não ligada» bloqueia, a não ser que lhe dês uma excepção com motivo. Uma verificação falhada nunca tem excepção — salvo o SLO, porque com o orçamento de erro gasto a correcção urgente é justamente o deploy que tem de sair —, nem o segundo aprovador ou a saúde de staging.",
      howTo: ["Carrega «Waive…» na verificação e escreve porquê; «Undo» tira a excepção."],
      flow: ["As excepções vão com o deploy para o registo de auditoria; o backend volta a verificá-las no rollout."],
      covers: ["deploy:waive", "deploy:unwaive"],
    },
    {
      title: "Fazer o deploy",
      where: ["Deploy › Aprovar › «Deploy…»"],
      what: "Aplica os manifestos (sem os `Secret`), anota a versão nos Deployments desses manifestos (não nos outros do namespace) e espera pelo rollout de cada um, com as linhas à vista; no fim fica o registo do deploy.",
      howTo: ["Quando nada bloqueia, carrega «Deploy…» e aprova os comandos.", "Em produção escreve um motivo e a palavra «production».", "O segundo aprovador é um PR fundido com este commit, aprovado por outra pessoa no GitHub."],
      flow: [
        "O backend verifica outra vez: excepções, HEAD, manifestos e um plano com menos de 30 minutos.",
        "Vai ao registo de auditoria antes e com o resultado; o registo do deploy alimenta a coluna «environments» do ciclo de vida do commit e o histórico em Environments.",
      ],
      covers: ["deploy:rollout"],
    },
    {
      title: "Canary: uma parte dos pods primeiro",
      where: ["Deploy › Estratégia › «Canary»", "Deploy › Aprovar › «Começar o canary…»"],
      what: "Em vez de passar o workload inteiro de uma vez, põe a versão nova num Deployment à parte (`<nome>-dxt-canary`) com os mesmos rótulos de pod, atrás do mesmo Service que já serve o workload. O estável não é tocado: abortar não repõe nada, só apaga o canary.",
      howTo: [
        "Em «Estratégia» escolhe «Canary» e a fatia (10, 25 ou 50% dos pods) e o tempo que a análise olha para trás.",
        "Carrega «Começar o canary…» e aprova os comandos; o painel passa a mostrar os pods do canary e o que as métricas dizem.",
        "«Ler outra vez» actualiza; «Promover…» passa o workload inteiro para a versão nova e o canary sai; «Abortar o canary…» apaga-o.",
      ],
      flow: [
        "O Kubernetes simples divide por NÚMERO DE PODS: aqui não há encaminhamento por peso, por cabeçalho nem por sessão (isso pedia um service mesh). A fatia que vês é a que os pods dão, não a que pediste.",
        "O backend recusa, com o motivo, o que não pode ser canary: sem Deployment estável, sem Service que selecione os pods, uma fatia que chegaria a metade dos pods, outro namespace, o nome já usado ou um manifesto que não se lê. O que não é Deployment (ConfigMap, Ingress) só sai na promoção.",
        "A análise é um conselho: os pods (prontos, reinícios) e, se o projecto declarar `canaryErrors`/`canaryTotal` no `.dxtutor/slo.json`, a taxa de erro SÓ do canary — senão lê o serviço todo e diz que é o serviço todo. Em produção, um ponto sem dados também prende a promoção (com excepção e motivo).",
        "Promover passa pela porta do deploy outra vez e é o rollout normal; se ele falhar, o canary FICA (está a servir a sua fatia e a decisão de o tirar é tua). Começar, promover e abortar vão ao registo de auditoria antes e com o resultado.",
        "O cluster é a verdade: os canaries encontram-se pelo rótulo `dxtutor.io/canary`, mesmo depois de fechar e abrir a IDE.",
      ],
      limits: [
        "A fatia tem de ficar abaixo de metade dos pods: com um pod estável não há canary.",
        "Sem fonte de métricas, a análise diz só o que os pods dizem.",
      ],
      covers: ["deploy:strategy", "deploy:share", "deploy:period", "deploy:canary-start", "deploy:canary-refresh", "deploy:canary-waive", "deploy:canary-unwaive", "deploy:promote", "deploy:abort"],
    },
    {
      title: "Blue-green: as duas versões lado a lado",
      where: ["Deploy › Estratégia › «Blue-green»", "Deploy › Aprovar"],
      what: "Põe a versão nova INTEIRA (`<nome>-dxt-green`, com tantos pods como a que está a servir) ao lado da actual, sem receber tráfego. Quando está pronta, mandas todo o tráfego de uma vez — e, se correr mal, volta tudo atrás de uma vez.",
      howTo: [
        "Em «Estratégia» escolhe «Blue-green»; vês o que vai ser preparado, por que Services passa o tráfego e o que não pode, com o motivo.",
        "«Preparar a versão nova…» cria-a ao lado e espera que fique pronta: ninguém a usa ainda.",
        "«Mandar o tráfego…» muda os Services para ela (em produção pede motivo e «production»). O painel mostra os pods e a taxa de erro do serviço.",
        "«Voltar atrás…» devolve o tráfego à versão que estava a servir; está sempre disponível enquanto não concluíres.",
        "«Concluir…» passa o próprio workload para a versão nova, devolve-lhe o tráfego e apaga a cópia. «Deitar fora…» apaga a versão preparada, só quando não está a servir.",
      ],
      flow: [
        "O tráfego muda por UM rótulo do selector do Service: os pods da versão nova nascem com outro valor nesse rótulo, por isso nenhum Service lhes manda nada até tu mandares.",
        "Só muda com todos os pods prontos e da versão deste plano — nenhuma excepção abre isso. Cada mudança confirma primeiro o valor que substitui; se um Service falhar, os que já tinham mudado voltam atrás.",
        "Ao concluir, os manifestos saem com o tráfego ainda na versão nova (todos menos esses Services); só com o workload pronto é que os Services voltam para ele, e só depois a cópia é apagada. Se falhar a meio, o tráfego fica onde está.",
        "O backend recusa, com o motivo: um workload sem Deployment a servir ou sem Service, Services sem um rótulo em comum, um NetworkPolicy que escolhe os pods por esse rótulo, um volume persistente (duas versões a escrever), outro workload atrás do mesmo Service, um canary a correr ou o nome já usado.",
        "O cluster é a verdade: a versão preparada encontra-se pelo rótulo `dxtutor.io/green`, mesmo depois de fechar e abrir a IDE. Cada passo vai ao registo de auditoria antes e com o resultado.",
      ],
      limits: [
        "Precisa de espaço no cluster para o dobro dos pods enquanto dura.",
        "O registo do deploy (histórico, coluna «environments» do commit) escreve-se ao concluir; mandar o tráfego fica na auditoria.",
        "Aplicar os manifestos por outra via a meio devolve o tráfego à versão que estava a servir.",
      ],
      covers: ["deploy:green-start", "deploy:green-switch", "deploy:green-back", "deploy:green-finish", "deploy:green-discard", "deploy:green-refresh"],
    },
  ],
};
