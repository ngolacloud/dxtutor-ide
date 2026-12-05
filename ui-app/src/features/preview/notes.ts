/* Notas para a documentação oficial da pré-visualização localhost. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const PREVIEW_NOTES: FeatureNotes = {
  id: "preview",
  title: "Pré-visualização: a página do teu servidor ao lado do código",
  summary:
    "Abre, num separador do editor, o que um servidor a correr nesta máquina serve (`localhost` ou `127.0.0.1`): o site que o RUN arrancou, a API com a página de documentação, o painel de administração. A página fica carregada enquanto trocas de separador, por isso o estado do servidor de desenvolvimento (e o recarregamento automático dele) não se perde.",
  code: ["ui-app/src/features/preview/", "src-tauri/tauri.conf.json (CSP: frame-src)"],
  updated: "2026-12-05",
  actions: [
    {
      title: "Pré-visualizar um servidor local",
      where: ["paleta › Preview: Abrir Localhost…", "painel › Services › Ports › Preview", "painel › Services › cartão Run › Pré-visualizar"],
      what: "Escolhes uma porta em escuta (as do RUN e as dos processos desta pasta aparecem primeiro) ou escreves o endereço, e a página abre num separador. Um segundo endereço com a mesma porta usa o mesmo separador.",
      howTo: [
        "Arranca o projecto (Ctrl+R) ou o teu servidor no terminal.",
        "Na paleta, escolhe «Preview: Abrir Localhost…» e a porta — ou carrega em «Preview» na linha da porta, no Services.",
        "Para outro caminho, escreve-o na barra do separador (`localhost:3000/admin`, ou só `3000`) e carrega em Enter.",
        "⟳ recarrega; ↗ abre o mesmo endereço no browser do sistema.",
      ],
      flow: [
        "O endereço é validado no domínio (`preview/domain/url.ts`): só http/https em `localhost` ou `127.0.0.1`; `0.0.0.0` e `[::1]` passam a `localhost`; sem utilizador nem palavra-passe.",
        "No desktop, antes de carregar, pergunta-se ao `ports_list` (o mesmo do Services) se a porta escuta: sem nada a escutar, o separador diz-o em vez de mostrar uma moldura vazia.",
        "A moldura vive numa camada dentro da área do editor (`#pv-layer`), por cima do espaço do separador; trocar de separador só a esconde. É uma moldura de outra origem, com `sandbox` (sem janelas novas nem descargas) e sem referrer.",
        "O CSP da app só deixa abrir molduras de `localhost` e `127.0.0.1` (`frame-src`); qualquer outro endereço é recusado também pelo webview.",
      ],
      tips: [
        "Se o servidor arrancar depois de abrires o separador, carrega em ⟳.",
      ],
      limits: [
        "Só servidores desta máquina: um endereço da rede local ou da Internet abre-se no browser do sistema.",
        "As ligações que segues dentro da página não aparecem na barra de endereço (a página é de outra origem e o webview não o diz).",
        "Os separadores de pré-visualização não ficam guardados ao fechar a app.",
      ],
      covers: ["preview:open", "sv-preview"],
    },
  ],
};
