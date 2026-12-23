/* Notas para a documentação oficial do RUN. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const RUNNER_NOTES: FeatureNotes = {
  id: "runner",
  title: "RUN: correr o projecto como ele diz que corre",
  summary:
    "Ctrl+R (ou Ctrl+F5) lê a pasta — devcontainer, docker-compose/compose, Delonix (Delonixfile e manifesto), Makefile, package.json, Cargo, Go, Django/FastAPI ou o `.dxtutor/run.json` da equipa — e corre o projecto da maneira que ele próprio define, num terminal de tarefa do painel. O dxtutor não inventa comandos: usa os do projecto.",
  code: ["crates/tutor-eval/src/runplan.rs", "src-tauri/src/commands/search.rs", "ui-app/src/features/runner/", "ui-app/src/app/run-keys.ts"],
  updated: "2026-12-01",
  actions: [
    {
      title: "Correr o projecto",
      where: ["Ctrl+R ou Ctrl+F5", "F5, quando não há nada para depurar", "barra do editor «Executar»", "menu Run › ▶ RUN the whole stack", "paleta › Run: Run Project"],
      what: "Corre o projecto pela configuração escolhida para esta pasta. Da primeira vez mostra as maneiras que encontrou (a recomendada primeiro) e lembra a que escolheres. Cada comando pede aprovação da primeira vez, e outra vez só se o comando ou o texto que o define mudar.",
      howTo: [
        "Abre a pasta do projecto e carrega em Ctrl+R.",
        "Escolhe como corre (por exemplo, «Docker Compose» ou «make dev»); fica lembrado para esta pasta.",
        "Confirma no diálogo, que mostra o comando exacto, a pasta e o pedaço do ficheiro do projecto que o define.",
        "O projecto corre num terminal de tarefa «RUN · …»: é interactivo, por isso Ctrl+C lá dentro também o pára.",
      ],
      flow: [
        "`run_plan(root)` (no Rust, `tutor_eval::runplan::plan`) detecta as configurações pela ordem: `.dxtutor/run.json` › devcontainer › Compose (Delonix primeiro quando o projecto tem Delonixfile, manifesto ou `.delonixignore`; só motores instalados) › manifesto Delonix › Makefile (`dev`, `run`, `start`, `serve`, `up`, `watch`) › package.json (`dev`, `start:dev`, `start`, `serve`, `preview`) › nativo (`cargo run`, `go run`, Django, FastAPI, `python3 main.py`). Cada uma traz o comando, a pasta, como parar, a ferramenta em falta e uma impressão digital.",
        "A escolha: a tua (lembrada por pasta) › a `default` do `.dxtutor/run.json` › a única › pergunta.",
        "A aprovação usa o diálogo partilhado e cada arranque vai para o registo de auditoria (`run.start`); sem auditoria não corre.",
        "Numa configuração do devcontainer, a sessão do devcontainer arranca primeiro (com as `forwardPorts` publicadas) e o comando corre lá dentro (`exec -it`).",
        "Um Compose ou Delonix destacado (`up -d`, `stack apply`) fica de pé depois de o comando acabar, até o parares.",
      ],
      tips: [
        "Para fixar a configuração para a equipa, escreve-a no `.dxtutor/run.json` (`default` e `configs`).",
        "«Run: Select Configuration…» (paleta, ou menu Run) troca a configuração desta pasta e corre-a.",
      ],
      limits: [
        "Só na app desktop com uma pasta aberta; no browser, o RUN continua a ser o do Studio.",
        "Sem a ferramenta (make, docker, delonix, node…) não corre: o aviso diz o que instalar.",
      ],
      covers: ["tabs:dxRun", "cmd:Project: RUN the whole stack", "runner:run", "runner:select"],
    },
    {
      title: "Ver o registo da corrida («Run log»)",
      where: ["painel inferior › separador Run log (nasce no primeiro RUN)", "paleta › View: Run log"],
      what: "Mostra ao vivo a saída do que o RUN pôs a correr: a do terminal da tarefa e, num Compose destacado, os registos de cada serviço (`logs -f`), cada linha com o serviço e a cor do nível que ela própria diz. Filtra por nível, por serviço e por texto; um `ficheiro:linha` abre o ficheiro nessa linha.",
      howTo: [
        "Carrega em Ctrl+R: o separador Run log abre-se com a saída a chegar.",
        "Carrega em «Errors» (ou «Warnings») para ver só esses; as contagens dizem quantos há.",
        "Num Compose, carrega no nome de um serviço para ver só os registos dele.",
        "Clica num `src/main.rs:4:5` para abrir o ficheiro nessa linha.",
        "«Terminal» mostra o terminal da tarefa, que é interactivo (Ctrl+C, responder a uma pergunta).",
      ],
      flow: [
        "O terminal de tarefa entrega a saída, pedaço a pedaço, ao registo (`runTask` com `onData`); as sequências de controlo do terminal saem e uma barra de progresso que se reescreve fica só com o último estado.",
        "Num Compose ou Delonix destacado, quando o `up` acaba bem, o RUN corre os `logs -f` de cada serviço que o plano dá (`run_plan`), sem terminal (`streamCmd`), e pára-os no Stop.",
        "O nível lê-se da linha: JSON (`level`, os números do pino), logfmt (`level=`), `[INFO]`, `ERROR:` do Python, o pânico do Rust, um traceback, `error[E…]:` do compilador; uma linha de continuação (a pilha) herda o nível da anterior do mesmo serviço.",
        "O registo guarda as últimas 10 000 linhas; o separador mostra as últimas 2 000 que passam nos filtros, acrescentando só as novas.",
      ],
      tips: ["O número no separador é o de erros desta corrida."],
      limits: ["Uma linha sem nível conta como «Info».", "Os registos por serviço só existem num Compose; numa aplicação do Delonix o RUN ainda não sabe o nome dos pods."],
      covers: ["runlog:level", "runlog:levels-all", "runlog:service", "runlog:query", "runlog:open", "runlog:terminal", "runlog:clear", "runlog:rerun"],
    },
    {
      title: "Registos de debug (modo dev/debug)",
      where: ["Run log › 🐞 Debug logs", "paleta › Run: Toggle Debug Logs"],
      what: "Liga ou desliga, para esta pasta, as variáveis que as ferramentas mais comuns lêem para falar mais: RUST_LOG=debug, RUST_BACKTRACE=1, NODE_ENV=development, LOG_LEVEL=debug, DEBUG=* e PYTHONUNBUFFERED=1. O que está a correr volta a arrancar com elas.",
      howTo: ["No Run log, carrega em «🐞 Debug logs».", "Carrega outra vez para voltar ao normal."],
      flow: ["As variáveis juntam-se às do plano (ganham elas) e a linha do registo de auditoria mostra-as antes do comando."],
      tips: [],
      limits: ["Num Compose, só chegam aos contentores se o ficheiro as passar (`RUST_LOG: ${RUST_LOG}` no `environment`)."],
      covers: ["runlog:dev"],
    },
    {
      title: "O RUN na barra de estado e no Services",
      where: ["barra de estado › ▶ Run", "painel › Services › Run"],
      what: "A barra de estado diz o que o RUN está a fazer nesta pasta: «▶ Run» parado, «● nome» a correr, «✖ nome (código)» quando acabou mal. No painel Services, o cartão Run mostra a última corrida: o estado, o comando e a pasta, cada serviço com os erros e avisos que o Run log contou, e as portas do projecto em escuta ou não.",
      howTo: [
        "Clica em «▶ Run» na barra de estado para correr o projecto (o mesmo que Ctrl+R).",
        "A correr, ou depois de falhar, clica nele para abrir o Run log.",
        "No Services, clica no nome de um serviço para ver só os registos dele, ou no número de erros para ver só os erros dele.",
        "«Open» abre no browser uma porta que está em escuta; «■ Stop» e «▶ Run» param e correm.",
      ],
      flow: [
        "O runner guarda a última corrida da pasta (mesmo depois de acabar) e resume-a com as contagens do Run log; o painel lê esse resumo no acto e junta-lhe as portas em escuta do `/proc/net/tcp`.",
        "A barra e o cartão acompanham a saída no máximo 3 vezes por segundo; o cartão só se redesenha com o Services à vista.",
      ],
      tips: ["Ctrl+C (código 130) não conta como falha."],
      limits: ["As contagens são das linhas que o Run log ainda guarda (as últimas 10 000).", "Uma porta só aparece se o plano a declarar (Compose, devcontainer, `run.json`)."],
      covers: ["runlog:status", "sv-run-log", "sv-run-stop", "sv-run-start"],
    },
    {
      title: "Parar o que está a correr",
      where: ["Shift+F5", "paleta › Run: Stop"],
      what: "Pára a depuração, se houver uma; senão pára o que o RUN pôs a correr: Ctrl+C no terminal da tarefa (e, se não sair em 8 segundos, mata-o) e, num Compose ou Delonix, o comando de paragem do projecto (`docker compose down`, `delonix stack destroy`, `make down`).",
      howTo: ["Carrega em Shift+F5."],
      flow: ["O comando de paragem também corre num terminal de tarefa, com o rótulo «RUN · … · stop»."],
      tips: [],
      limits: [],
      covers: ["cmd:Debug: Stop", "runner:stop", "runlog:stop"],
    },
  ],
};
