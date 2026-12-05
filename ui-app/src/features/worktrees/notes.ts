/* Notas para a documentação oficial do setup das worktrees. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const WORKTREES_NOTES: FeatureNotes = {
  id: "worktrees",
  title: "Worktrees prontas a usar: o que cada worktree nova recebe",
  summary:
    "Uma worktree nova só traz os ficheiros do git: sem `node_modules`, sem venv, sem o `.env`, o projecto não corre lá. Aqui dizes, por repositório, o que cada worktree nova — de um Co-Dev ou de um agente externo — recebe da árvore principal: caminhos ligados (partilhados) e ficheiros copiados. Cada worktree nova mostra esses passos no diálogo de aprovação.",
  code: ["ui-app/src/features/worktrees/", "crates/tutor-eval/src/gitwork/setup.rs", "crates/tutor-eval/src/gitwork/codev.rs", "src-tauri/src/worktree_setup.rs"],
  updated: "2026-12-05",
  actions: [
    {
      title: "Configurar o setup das worktrees",
      where: ["paleta › Worktrees: Configurar o setup…"],
      what: "Abre um editor com duas listas — Ligar e Copiar — e o que uma worktree nova receberia agora, com o motivo do que fica de fora.",
      howTo: [
        "Abre a pasta do repositório e, na paleta, escolhe «Worktrees: Configurar o setup…».",
        "Em «Ligar», escreve os caminhos grandes que podem ser partilhados (um por linha), por exemplo `node_modules`.",
        "Em «Copiar», os ficheiros que cada worktree precisa de ter seus, por exemplo `.env`.",
        "Carrega em «Gravar» e confere a lista «Uma worktree nova receberia agora».",
      ],
      flow: [
        "O setup é TEU: fica na configuração da app (`worktree-setup.json`), por repositório (o id do repositório git), nunca num ficheiro do projecto — um repositório nunca põe o IDE a copiar nada.",
        "As regras são do Rust (`tutor_eval::gitwork::setup`): caminhos relativos ao topo, sem `..` nem `.git`; só o que existe na árvore principal e o git IGNORA (um ficheiro versionado já vem com o checkout); uma cópia é de um ficheiro normal até 1 MB.",
        "Quando o Co-Dev ou um agente planeia uma worktree, o setup entra no plano: cada ligação e cópia é uma linha do comando que aprovas, e só o plano aprovado corre.",
        "Uma ligação não é apanhada por um padrão só de pastas (`node_modules/`), por isso cada caminho ligado entra uma vez, ancorado, no `info/exclude` do repositório — a árvore principal já o ignorava, nada muda lá — e a worktree fica limpa no `git status`.",
        "Um `.env` copiado é aprendido pela redacção de segredos, como o da pasta aberta.",
      ],
      tips: [
        "Liga o que é pesado e só se lê (dependências instaladas); copia o que cada worktree pode mudar à sua maneira.",
      ],
      limits: [
        "Escrever através de uma ligação muda a cópia da árvore principal (um `npm install` numa worktree instala para todas).",
        "Dentro da sandbox do Co-Dev só a worktree é gravável: através de uma ligação, o Co-Dev lê mas não escreve.",
        "As ligações precisam de Linux ou macOS. Uma worktree que já existe não muda: o setup vale para as novas.",
      ],
      covers: ["worktrees:save", "worktrees:close", "worktree_setup_get", "worktree_setup_save"],
    },
    {
      title: "Acompanhar a criação de uma worktree",
      where: ["canto inferior direito da janela (aparece enquanto uma worktree é criada)"],
      what: "Quando um Co-Dev ou um agente externo precisa de uma worktree nova, um cartão mostra cada passo do comando que aprovaste — o `git worktree add`, depois cada ligação e cópia do setup — com o estado: a correr, feito, já lá estava ou falhou. Continuas a trabalhar enquanto corre.",
      howTo: [
        "Aprova a worktree como sempre; o cartão aparece sozinho e sai pouco depois de acabar.",
        "Se o `git worktree add` falhar (um ramo trancado por outro programa, o disco cheio), o cartão mostra o erro do git: resolve a causa e carrega em «Tentar outra vez», ou em «Cancelar».",
        "Se só parte do setup falhou, a worktree existe e o cartão fica com o passo que falhou: faz esse passo à mão (ou corrige o setup) e carrega em «Fechar».",
      ],
      flow: [
        "O backend diz cada passo pelo evento `worktree://progress` (`owner`: `codev` ou `agent`, a chave, o passo, o total, a linha do comando, o estado e o erro). A linha é a do comando aprovado, que o diálogo já mostrou.",
        "«Tentar outra vez» corre outra vez o MESMO comando aprovado: o Rust volta a planear e, se o repositório mudou entretanto (por exemplo, o ramo foi criado na tentativa anterior), recusa e diz os comandos novos — então cancelas e começas de novo, com uma aprovação nova. Cada tentativa vai ao registo de auditoria.",
        "Um passo do setup que falha não desfaz a worktree; os outros correm na mesma.",
      ],
      tips: ["Um ramo novo pergunta antes de onde começa: o ramo actual, outro ramo local (trabalho empilhado), um remoto ou uma tag."],
      limits: [
        "Começar outra issue no Co-Dev espera que esta worktree esteja pronta (as sessões já abertas continuam a trabalhar).",
        "Uma criação interrompida por um crash da app não é retomada: o que o git já tinha feito fica como estava.",
      ],
      covers: ["worktrees:retry", "worktrees:cancel", "worktrees:dismiss"],
    },
  ],
};
