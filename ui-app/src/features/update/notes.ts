/* Notas para a documentação oficial das actualizações do IDE. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const UPDATE_NOTES: FeatureNotes = {
  id: "update",
  title: "Actualizações do dxtutor IDE",
  summary:
    "O IDE procura sozinho uma versão nova, publicada e assinada, e mostra-a na barra de estado. Instalar é sempre decisão tua: vês o que muda, aprovas, e o IDE descarrega, verifica a assinatura e reinicia.",
  code: ["ui-app/src/features/update/", "src-tauri/src/commands/update.rs", ".github/workflows/build.yml"],
  updated: "2026-12-21",
  actions: [
    {
      title: "Ver e instalar uma versão nova",
      where: ["barra de estado › «Actualizar para …» (antes do ctx)", "paleta › «dxtutor: Procurar actualizações»"],
      what: "Com uma versão nova à vista, a barra de estado mostra-a. Um clique abre a versão, a data e as notas da release, com «Instalar e reiniciar» e «Mais tarde». Instalar pede a aprovação do costume, descarrega com o progresso na barra, verifica a assinatura e reinicia o IDE.",
      howTo: [
        "Espera pelo aviso na barra de estado (o IDE pergunta 30 s depois de abrir e de 6 em 6 horas) ou corre «dxtutor: Procurar actualizações» na paleta.",
        "Clica no aviso para ler as notas da versão.",
        "Carrega em «Instalar e reiniciar» e aprova no diálogo. Grava o trabalho antes: o IDE reinicia no fim.",
      ],
      flow: [
        "O `app_update_check` pergunta ao `latest.json` da última release PUBLICADA do repositório no GitHub; uma release em rascunho não conta.",
        "O endereço e a chave pública vêm da build; a página não escolhe nada. Uma build sem chave (desenvolvimento) não pergunta à rede e diz que as actualizações chegam com a próxima release assinada.",
        "O `app_update_install` volta a perguntar, descarrega (evento `update://progress`), verifica a assinatura minisign e a versão que ela assina (`requireSignedVersion`: não se instala uma versão antiga com um número novo), instala e reinicia.",
        "A decisão vai para o registo de auditoria da pasta aberta (`audit_record`, feature `update`, acção `app.update`); uma falha fica com o resultado `failed`.",
      ],
      tips: [
        "Esc, ✕, «Mais tarde» ou um clique fora fecham o aviso; ele volta na próxima verificação.",
      ],
      limits: [
        "No Linux só o AppImage se actualiza sozinho: um .deb ou .rpm actualiza-se pelo gestor de pacotes do sistema.",
        "Sem pasta aberta, a aprovação é pedida mas não há registo de projecto onde a escrever.",
        "No browser não existe.",
      ],
      covers: ["update:toggle", "update:close", "update:install", "app_update_check", "app_update_install"],
    },
  ],
};
