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
      where: ["Ctrl+R ou Ctrl+F5", "F5, quando não há nada para depurar", "barra do editor › RUN", "menu Run › ▶ RUN the whole stack", "paleta › Run: Run Project"],
      what: "Corre o projecto pela configuração escolhida para esta pasta. Da primeira vez mostra as maneiras que encontrou (a recomendada primeiro) e lembra a que escolheres. Cada comando pede aprovação da primeira vez, e outra vez só se o comando ou o texto que o define mudar.",
      howTo: [
        "Abre a pasta do projecto e carrega em Ctrl+R.",
        "Escolhe como corre (por exemplo, «Docker Compose» ou «make dev»); fica lembrado para esta pasta.",
        "Confirma no diálogo, que mostra o comando exacto, a pasta e o pedaço do ficheiro do projecto que o define.",
        "O projecto corre num terminal de tarefa «RUN · …»: é interactivo, por isso Ctrl+C lá dentro também o pára.",
      ],
      flow: [
        "`run_plan(root)` (no Rust, `tutor_eval::runplan::plan`) detecta as configurações pela ordem: `.dxtutor/run.json` › devcontainer › Compose (Delonix primeiro quando o projecto tem Delonixfile ou manifesto; só motores instalados) › manifesto Delonix › Makefile (`dev`, `run`, `start`, `serve`, `up`, `watch`) › package.json (`dev`, `start:dev`, `start`, `serve`, `preview`) › nativo (`cargo run`, `go run`, Django, FastAPI, `python3 main.py`). Cada uma traz o comando, a pasta, como parar, a ferramenta em falta e uma impressão digital.",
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
      title: "Parar o que está a correr",
      where: ["Shift+F5", "paleta › Run: Stop"],
      what: "Pára a depuração, se houver uma; senão pára o que o RUN pôs a correr: Ctrl+C no terminal da tarefa (e, se não sair em 8 segundos, mata-o) e, num Compose ou Delonix, o comando de paragem do projecto (`docker compose down`, `delonix stack destroy`, `make down`).",
      howTo: ["Carrega em Shift+F5."],
      flow: ["O comando de paragem também corre num terminal de tarefa, com o rótulo «RUN · … · stop»."],
      tips: [],
      limits: [],
      covers: ["cmd:Debug: Stop", "runner:stop"],
    },
  ],
};
