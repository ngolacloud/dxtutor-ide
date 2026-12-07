/* Notas para a documentação oficial do painel dos agentes agendados. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const SCHEDULES_NOTES: FeatureNotes = {
  id: "schedules",
  title: "Agentes agendados: o Co-Dev a trabalhar sozinho, a horas certas",
  summary:
    "Um agente agendado é uma execução do Co-Dev sem janela que o sistema começa sozinho — de hora a hora, todos os dias ou uma vez por semana — numa pasta tua: rever os commits de ontem, procurar vulnerabilidades nas dependências, apanhar testes instáveis. O painel mostra cada um, quando corre a seguir, como correram as últimas vezes, e deixa-te correr agora, pausar, remover ou acrescentar outro.",
  code: ["ui-app/src/features/schedules/", "src-tauri/src/schedule.rs", "src-tauri/src/commands/schedules.rs", "src-tauri/src/headless.rs"],
  updated: "2026-12-06",
  actions: [
    {
      title: "Ver os agentes agendados",
      where: ["paleta › Agentes: Agentes agendados…"],
      what: "Abre o painel com cada agente agendado: o estado (agendado, a correr, em pausa, falta o timer), quando corre, a pasta, se pode escrever, a próxima e a última execução, e as últimas execuções com o resultado, o número de pedidos, o custo e o que foi recusado.",
      howTo: [
        "Na paleta, escolhe «Agentes: Agentes agendados…».",
        "Abre «Últimas execuções» de um agente para ler o que respondeu de cada vez.",
        "O painel relê sozinho de 5 em 5 segundos enquanto está aberto; «Actualizar» relê já.",
      ],
      flow: [
        "Os agendamentos são TEUS: ficam no `schedules.json` da configuração da app, nunca num ficheiro do projecto — um repositório nunca põe um agente a correr sozinho.",
        "Cada um é um timer do `systemd --user` (`dxtutor-agent-<id>.timer`, com `Persistent=true`: uma hora perdida com o computador desligado corre ao ligar) que chama este mesmo binário: `dxtutor-ide agent schedule run <id>`.",
        "O estado vem do systemd (`list-timers` e `list-units` em JSON); as execuções guardadas (`<dados>/schedules/<id>/`) mostram-se com o resultado já mascarado pelo filtro de segredos.",
        "«Falta o timer» quer dizer que o agendamento existe mas o systemd já não tem as unidades dele: remove-o e acrescenta-o outra vez.",
      ],
      tips: ["Um agente agendado vai ao registo de auditoria da pasta como qualquer sessão do Co-Dev, e uma notificação do sistema diz como acabou."],
      limits: [
        "Precisa do systemd de utilizador (Linux). Sem ele o painel diz porquê e nada se instala, pausa ou corre.",
        "Cada execução gasta crédito do modelo do fornecedor — prefere agendamentos espaçados e pedidos curtos.",
      ],
      covers: ["schedules:refresh", "schedules:close", "schedules_status"],
    },
    {
      title: "Acrescentar um agente agendado",
      where: ["paleta › Agentes: Agentes agendados… › Novo agente agendado"],
      what: "Agenda um pedido ao Co-Dev para a pasta aberta, a partir de um modelo («Rever os commits de ontem», «Vulnerabilidades das dependências», «Testes instáveis e lentos», «TODOs acrescentados esta semana») ou escrito por ti.",
      howTo: [
        "Abre a pasta do projecto e o painel.",
        "Escolhe um modelo (ou escreve de raiz): o nome, quando (de hora a hora, todos os dias, ou um dia da semana, a uma hora), e o que deve fazer.",
        "Deixa «Deixá-lo mudar ficheiros» desligado, salvo se o agente tiver mesmo de escrever.",
        "Carrega em «Acrescentar…», confere no diálogo os comandos e os ficheiros de unidade e aprova.",
      ],
      flow: [
        "O backend planeia primeiro (`schedule_plan`): valida o nome, o `when`, o pedido e a pasta, e devolve o agendamento com o id, os dois ficheiros de unidade e os comandos (`daemon-reload`, `enable --now`). O diálogo mostra-os tal e qual.",
        "Aprovado, o `schedule_add` instala exactamente o plano aprovado (o mesmo id), regista-o no registo de auditoria da pasta antes e com o resultado, e desfaz a instalação se o systemd recusar.",
        "Só de leitura = modo plano: o agente lê e responde. A escrever = modo auto: o que a política perguntaria a uma pessoa é recusado (ninguém está ao teclado), e o diálogo pede um motivo.",
      ],
      tips: ["Os modelos são só de leitura e podes mudar o texto antes de acrescentar."],
      limits: ["O nome leva letras, dígitos, `-` e `_` (até 40) e é único. O pedido tem no máximo 8000 caracteres."],
      covers: ["schedules:add", "schedules:template", "schedules:kind", "schedule_plan", "schedule_add"],
    },
    {
      title: "Correr agora, pausar, retomar ou remover",
      where: ["paleta › Agentes: Agentes agendados… › os botões de cada agente"],
      what: "«Correr agora» faz a mesma execução que o timer faria, já. «Pausar» pára o timer até o retomares. «Remover» apaga o agendamento e as unidades dele (as execuções guardadas ficam).",
      howTo: [
        "Carrega no botão do agente; «Correr agora» e «Remover» mostram o comando e pedem aprovação.",
        "Uma execução começada aparece «a correr»; o painel mostra o resultado quando acaba.",
      ],
      flow: [
        "Correr = `systemctl --user start --no-block` do serviço do agendamento: corre fora da app (fechá-la não o pára) e com as mesmas regras do timer.",
        "Pausar e retomar = `disable --now`/`enable --now` do timer; a pausa só se grava se o systemd aceitar. Não pedem aprovação: voltam a um estado que já aprovaste.",
        "Cada acção vai ao registo de auditoria da pasta do agendamento (`schedules`, `schedule.run`/`pause`/`resume`/`remove`) antes e com o resultado; sem auditoria não se faz.",
      ],
      limits: ["Um agente que já está a correr não se corre outra vez até acabar."],
      covers: ["schedules:run", "schedules:pause", "schedules:resume", "schedules:remove", "schedule_run", "schedule_pause", "schedule_remove"],
    },
  ],
};
