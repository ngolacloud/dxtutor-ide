/* Notas para a documentação oficial do quadro (backlog, sprints e kanban). Dados puros (ver
   `app/notes/types.ts`); `npm run docs:notes` escreve-as em `docs/notes/NOTAS.md`. Por agora só
   as acções que criam issues (backlog fase 1: nenhuma issue fica fora de um projecto); as outras
   acções do quadro ganham nota quando mudarem. */

import type { FeatureNotes } from "../../app/notes/types";

export const BOARD_NOTES: FeatureNotes = {
  id: "board",
  title: "Quadro (backlog, sprints e kanban)",
  summary:
    "O backlog da actividade Tasks e o quadro kanban: as issues de cada sprint, que o agente implementa quando as delegas. **Cada issue pertence a um projecto**: o quadro vive com a pasta aberta (gravado por pasta, na app desktop) e, sem pasta, não se criam issues.",
  code: [
    "ui-app/src/features/board.ts",
    "ui-app/src/features/board/application/board-engine.ts",
    "ui-app/src/features/board/domain/persist.ts",
    "src-tauri/src/board.rs",
  ],
  updated: "2026-12-23",
  actions: [
    {
      title: "Ver as issues do Project no painel Tasks",
      where: ["ícone Tasks da barra de actividade, com uma pasta que tenha um Project"],
      what: "O painel mostra as issues do Project da pasta, agrupadas pelo estado, com os pontos feitos e as que esperam pela tua validação.",
      howTo: [
        "Abre a pasta do projecto e carrega em Tasks (Ctrl+Shift+T).",
        "Carrega no nome de um estado para o recolher ou abrir. As feitas começam recolhidas.",
        "Carrega numa issue para a abrir no Project, onde a mudas.",
      ],
      flow: [
        "O painel pede a lista por `services.project.tasks()`, que lê o Project com o `project_peek`. Esta leitura nunca cria um Project.",
        "Relê depois de cada mudança no Project e, ao desenhar, se a última leitura tiver mais de 2 segundos.",
        "Se a pasta tinha issues no quadro antigo, passam para o Project na primeira vez que a abres, e um aviso diz quantas. As que lá já existiam com o mesmo título não se duplicam.",
        "Se a passagem falhar, um aviso diz porquê. As issues continuam no ficheiro antigo, e a app volta a tentar quando abrires a pasta de novo.",
      ],
      limits: [
        "No painel só se lê: o estado, o dono e o resto mudam-se no Project.",
      ],
      covers: ["tasks:openProjectIssue"],
    },
    {
      title: "Nova issue",
      where: ["botão «+ Issue» do quadro", "«+» e «New issue…» do painel Tasks", "paleta: «Projecto: Nova issue…»"],
      what: "Cria uma issue no backlog do projecto aberto a partir de um título (o prefixo «fix:» faz dela uma correcção).",
      howTo: [
        "Abre a pasta do projecto (File → Open Folder…, na app desktop).",
        "Carrega em «+ Issue» (ou usa a paleta) e escreve o título.",
        "Na app desktop, a issue nasce no Project da pasta, fora de qualquer sprint, e um aviso diz a chave dela.",
      ],
      flow: [
        "O motor (`board-engine.ts`, `newIssue`) confirma que há uma pasta de projecto aberta (porta `store.project()`).",
        "Sem pasta, mostra o aviso e não cria nada — nenhuma issue fica fora de um projecto.",
        "Com pasta, abre a paleta e cria a issue no Project (`services.project.createIssue`). As regras do Project valem: se ele recusar, um aviso diz porquê e nada se cria.",
      ],
      limits: [
        "No browser não há pastas: o quadro mostra-se, mas não cria issues.",
        "No browser o quadro só existe enquanto a página está aberta.",
      ],
      covers: ["board:new-issue", "tasks:newIssue", "cmd:Projecto: Nova issue…"],
    },
    {
      title: "Gerar backlog a partir do Studio",
      where: ["botão «Generate backlog & delegate →» do Studio", "botão do quadro vazio", "menu Projecto", "paleta: «Projecto: Gerar backlog a partir do Studio»"],
      what: "Cria as issues dos componentes planeados no Studio (o ADR, um serviço, aplicação web ou esquema por componente, os artefactos de execução e o teste de fumo) e envia-as como propostas para a caixa de entrada do Project.",
      howTo: [
        "Abre a pasta do projecto.",
        "No Studio, acrescenta componentes planeados (contorno tracejado) e corrige os erros do desenho.",
        "Carrega em «Generate backlog & delegate →».",
      ],
      flow: [
        "O motor (`genBacklog`) recusa sem pasta de projecto aberta, com o aviso.",
        "Recusa também um desenho com erros ou sem componentes planeados novos.",
        "Prepara as issues (`genBacklogIssues`), manda-as como propostas à caixa de entrada do Project (`projectInbox.propose`), marca os componentes como em curso e abre-a.",
        "Se alguma proposta não chegar, uma mensagem diz quantas chegaram e os componentes continuam planeados, para gerares de novo.",
      ],
      tips: ["O contexto de cada componente (tecnologia, pasta e ligações) passa a ser a descrição da issue quando a aceitas."],
      covers: ["board:gen-backlog", "studio:genBacklog", "cmd:Projecto: Gerar backlog a partir do Studio"],
    },
  ],
};
