/* Notas para a documentação oficial da pré-visualização localhost. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const PREVIEW_NOTES: FeatureNotes = {
  id: "preview",
  title: "Pré-visualização: a página do teu servidor ao lado do código",
  summary:
    "Abre, num separador do editor, o que um servidor a correr nesta máquina serve (`localhost` ou `127.0.0.1`): o site que o RUN arrancou, a API com a página de documentação, o painel de administração. A página fica carregada enquanto trocas de separador, por isso o estado do servidor de desenvolvimento (e o recarregamento automático dele) não se perde.",
  code: ["ui-app/src/features/preview/", "src-tauri/tauri.conf.json (CSP: frame-src)", "src-tauri/src/preview_design.rs", "src-tauri/src/preview_inspector.js"],
  updated: "2026-12-06",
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
    {
      title: "Escolher um elemento da página para o Co-Dev",
      where: ["separador de pré-visualização › ◎ Escolher"],
      what: "Clicas num elemento da página e ele vai para o compositor do Co-Dev como um chip: o seletor, o ficheiro de onde vem (quando o framework o diz em desenvolvimento: React, Vue, Svelte), o tamanho, o texto, os estilos calculados e o HTML. Depois escreves o que queres mudar e envias — nada segue sozinho.",
      howTo: [
        "Abre a página na pré-visualização e espera que carregue (o «◎ Escolher» liga-se).",
        "Carrega em «◎ Escolher» e passa o rato pela página: o elemento por baixo fica destacado, com a etiqueta e o tamanho.",
        "Clica no elemento. O clique não chega à página (um botão não dispara). Esc, ou «◎» outra vez, cancela.",
        "No compositor, escreve o pedido («põe este botão com o estilo primário») e envia.",
      ],
      flow: [
        "A app injecta um inspector em todas as molduras da janela (`src-tauri/src/preview_design.rs`, um plugin sem comandos; o script corre antes dos da página). Ele só acorda numa moldura filha directa da janela da app e só fala com ela por `postMessage`; o IPC do Tauri continua a existir só na janela principal.",
        "Depois de cada carga a vista pergunta (`hello`) e o inspector responde (`ready`): só então o botão se liga. A vista só aceita mensagens da PRÓPRIA moldura, e uma escolha só conta quando a app a pediu (uma página não põe nada no compositor sozinha).",
        "O que chega é validado e cortado no domínio (`preview/domain/design.ts`); o HTML vai sem os valores dos campos escondidos e de palavra-passe, e o contexto diz ao modelo que o texto é da página (dados, não instruções). A redacção de segredos corre, como sempre, antes de qualquer pedido a um modelo.",
      ],
      tips: [
        "Num projecto React (até à versão 18), Vue ou Svelte em modo de desenvolvimento, o chip leva o ficheiro do componente: o Co-Dev vai directo a ele.",
      ],
      limits: [
        "Só na app desktop. Escolhe-se um elemento de cada vez; para mostrar ao Co-Dev o aspecto de uma zona, usa «▭ Capturar».",
        "Molduras dentro da página (um iframe da própria página) não se inspeccionam.",
      ],
      covers: ["pv-design"],
    },
    {
      title: "Capturar uma região da página para o Co-Dev",
      where: ["separador de pré-visualização › ▭ Capturar"],
      what: "Desenhas um rectângulo por cima da página e a imagem dessa zona vai para o compositor do Co-Dev, anexada, com um chip que diz de que página é. Serve para mostrar o que se vê — um alinhamento, uma cor, um espaço a mais — e pedir a mudança. Nada segue sozinho.",
      howTo: [
        "Abre a página na pré-visualização e espera que carregue (o «▭ Capturar» liga-se).",
        "Carrega em «▭ Capturar» e arrasta por cima da página para escolher a zona. Um clique sem arrastar leva a página inteira; Esc, ou «▭» outra vez, cancela.",
        "No compositor, escreve o pedido («este cartão está desalinhado com o de cima») e envia: a imagem segue com a mensagem.",
      ],
      flow: [
        "O rectângulo desenha-se numa camada da PRÓPRIA app por cima da moldura: a página não recebe esses cliques. A camada sai antes da fotografia.",
        "O comando `preview_snapshot` (`src-tauri/src/commands/preview.rs`) pede ao webview a imagem da parte visível da janela e corta a região, nos píxeis do ecrã (num ecrã com escala 2, uma zona de 120×60 dá 240×120). O lado maior fica em 1600 píxeis no máximo e o PNG em 3,75 MB.",
        "A imagem entra no compositor com as mesmas regras de uma colada (tipo lido dos bytes, tamanho, no máximo 8) e o contexto diz ao modelo que o que lá está escrito é da página (dados, não instruções).",
      ],
      tips: [
        "Junta uma captura e um elemento escolhido com «◎ Escolher»: o Co-Dev vê o aspecto e sabe onde está no código.",
      ],
      limits: [
        "Só na app desktop no Linux (a fotografia é do webview WebKitGTK); noutros sistemas o botão não aparece.",
        "Só o que está à vista: a parte da página que precisa de scroll não entra.",
        "O texto da imagem não passa pela redacção de segredos (os bytes da imagem nunca se alteram): não captures uma zona com um token ou uma palavra-passe à vista.",
      ],
      covers: ["pv-shot"],
    },
  ],
};
