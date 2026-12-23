/* Os textos do Daily, da «Team & pairs» e da sprint na barra de estado (ADR-0018 G5a) — nascem com chave. */
import type { Messages } from "../../../app/i18n";

export const PROJECT_TEAM_MESSAGES = {
  en: {
    span_day: "Since the last working day", span_week: "Last 7 days", since: "since {d}",
    loading: "Reading the history…", failed: "Could not read the history", retry: "Try again",
    dailyEmpty: "No one has work to tell yet. Give the issues an owner and move them on the board.",
    did: "Finished", movedOn: "Moved on", nowOn: "Working on", next: "Next", nothing: "nothing in this period", noNow: "nothing in progress", nextFree: "Up for grabs",
    noOwner: "No owner", commits: "{n} commit(s)", days: "{n} d in this state", with: "with {n}", blocked: "Blocked: {b}", blockers: "Blocked now",
    teamEmpty: "No one yet. Set the owner and the pair of an issue in its panel.",
    people: "People", person: "Person", inProgress: "In progress", sprintPoints: "Sprint points", pairs: "Pairs", pairsHint: "issues they share: open ones, and finished in the last {n} days",
    noPairs: "No issue has a pair. Set it in the issue's panel, next to the owner.", working: "working together now", apart: "Have not shared an issue yet",
    pairNote: "Each issue counts for its owner and pair as they are now: who paired before a change is not kept.",
    sprintBar: "{name} · {d} d · {done}/{total} pts", sprintBarIssues: "{name} · {d} d · {done}/{total} issues", sprintLate: "{name} · over · {done}/{total}",
    sprintTitle: "{goal}\n{di} of {i} issues and {dp} of {p} points done. Click to open the board.",
  },
  ptAO: {
    span_day: "Desde o último dia útil", span_week: "Últimos 7 dias", since: "desde {d}",
    loading: "A ler o histórico…", failed: "Não foi possível ler o histórico", retry: "Tentar outra vez",
    dailyEmpty: "Ainda ninguém tem trabalho para contar. Dá um responsável às issues e move-as no quadro.",
    did: "Terminou", movedOn: "Avançou", nowOn: "Está em", next: "A seguir", nothing: "nada neste período", noNow: "nada em curso", nextFree: "Por apanhar",
    noOwner: "Sem responsável", commits: "{n} commit(s)", days: "{n} d neste estado", with: "com {n}", blocked: "Bloqueada: {b}", blockers: "Bloqueadas agora",
    teamEmpty: "Ainda ninguém. Escolhe o responsável e o par de uma issue no painel dela.",
    people: "Pessoas", person: "Pessoa", inProgress: "Em curso", sprintPoints: "Pontos da sprint", pairs: "Pares", pairsHint: "issues que partilham: as abertas e as terminadas nos últimos {n} dias",
    noPairs: "Nenhuma issue tem par. Escolhe-o no painel da issue, ao lado do responsável.", working: "a trabalhar juntos agora", apart: "Ainda não partilharam uma issue",
    pairNote: "Cada issue conta para o responsável e o par que tem agora: quem fazia par antes de uma mudança não fica guardado.",
    sprintBar: "{name} · {d} d · {done}/{total} pts", sprintBarIssues: "{name} · {d} d · {done}/{total} issues", sprintLate: "{name} · acabou · {done}/{total}",
    sprintTitle: "{goal}\n{di} de {i} issues e {dp} de {p} pontos feitos. Clica para abrir o quadro.",
  },
} satisfies Messages<string>;
