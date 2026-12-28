/* Notas para a documentação oficial da feature Testing. Por agora o separador «Tests» do painel (a
   corrida ao vivo); o pane «Testing» entra aqui quando for documentado. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const TESTING_NOTES: FeatureNotes = {
  id: "testing",
  title: "Testes",
  summary:
    "Os testes do projecto correm à vista, no separador «Tests» do painel inferior (ao lado do Terminal): cada teste a chegar com PASS/FAIL/SKIP, o progresso, o que está a acontecer agora, e cada falha com o sítio no código a um clique.",
  code: ["ui-app/src/features/testing/domain/live.ts", "ui-app/src/features/testing/application/live-runner.ts", "ui-app/src/features/testing/ui/live-view.ts", "ui-app/src/features/testing/ui/testing-view.ts", "ui-app/src/features/testing/ui/bits.ts"],
  updated: "2026-12-22",
  actions: [
    {
      title: "Separador «Tests»: a corrida ao vivo",
      where: ["painel inferior › «Tests»", "paleta: «Tests: Run All (live)»", "«Aceitar e testar» do painel Explain / Code review", "o run_tests do Co-Dev"],
      what: "Corre a suite do projecto e mostra-a a acontecer: o selo do estado, a barra de progresso segmentada (verde passou, vermelho falhou, amarelo ignorado; animada enquanto corre), as pastilhas com as contagens e a taxa de sucesso, o tempo, a faixa «Agora» com o teste em curso, e a lista por suite (cada uma com a sua mini-barra) com a duração de cada teste. As falhas vêm abertas, com o sítio `ficheiro:linha` e o detalhe, o esperado e o obtido realçados.",
      howTo: [
        "Corre os testes pela paleta («Tests: Run All (live)») ou pelo «Aceitar e testar»; o separador abre sozinho.",
        "Vê os testes a chegar; os filtros «Todos», «Falharam», «Passaram» e «Ignorados» (com as contagens) escolhem o que a lista mostra, e «Saída» mostra a saída da ferramenta tal e qual.",
        "A seta à esquerda de uma falha abre e fecha o detalhe dela.",
        "Clica num teste (ou no sítio da falha) para abrir o código no editor nessa linha; com o teclado, Tab até à linha e Enter.",
        "«Parar» mata a corrida (os processos filhos também); «Correr de novo» repete o mesmo pedido.",
      ],
      flow: [
        "Grava o editor no disco e corre o comando de testes detectado no projecto, na pasta aberta, com a saída a chegar linha a linha (`run_shell` → `proc-line`).",
        "Num projecto Python, usa o interpretador do ambiente virtual da pasta (`.venv`, senão `venv`); sem ambiente virtual, o `python3` (no Windows, o `python`). Um comando escrito em `.dxtutor/commands.json` corre tal e qual.",
        "O go corre com `-v` e o pytest com `-v` (para dizerem cada teste); o cargo, o unittest, o vitest e o jest correm tal e qual.",
        "Cada linha alimenta `domain/live.ts`: a fase (a compilar, a correr), quantos testes há («running N tests», «collected N items», a percentagem do pytest), cada teste e o bloco de detalhe de cada falha, com o sítio lido por `domain/test-report.ts`.",
        "Quem pediu recebe o resultado no fim (passou/falhou e a saída), como com o `run_tests` do backend; o Co-Dev recebe o mesmo que antes.",
        "Abrir um teste: o sítio da falha, senão onde ele está definido (`fn`, `def`, `func`, `it(`/`test(` com o nome).",
      ],
      tips: [
        "Uma corrida de cada vez: pedir outra pára a anterior.",
        "Sem nenhum teste na lista e a vermelho, não compilou ou o comando falhou (falta o programa, ou o pytest): o que ele disse aparece em baixo.",
      ],
      limits: [
        "Só na app desktop com uma pasta aberta.",
        "Corre no anfitrião (não dentro da sessão de contentor, como o run_tests do backend faz quando há uma).",
        "O agente v2 do Co-Dev corre os testes no backend; esses ainda não aparecem aqui ao vivo.",
      ],
      covers: ["live:open", "live:stop", "live:rerun", "live:filter", "live:log", "live:toggle"],
    },
    {
      title: "Pane «Testing»: o resumo e os filtros",
      where: ["barra de actividade › Testing"],
      what: "No topo dos testes descobertos, um cartão de resumo diz o veredicto à primeira («Todos os 12 passaram», «2 de 12 a falhar», «A correr…»), com a barra segmentada passou/falhou/ignorado/por correr, as pastilhas e a taxa de sucesso. Cada ficheiro tem a sua mini-barra; o teste que está a correr fica realçado e a rodar. Os runners reais mostram o mesmo resumo por corrida e por suite, e o histórico tem a taxa de sucesso com a tendência e os mais lentos com a barra da duração.",
      howTo: [
        "Os filtros «Todos», «Falharam» e «Passaram» do cartão escolhem o que as listas mostram (os testes descobertos e os resultados dos runners).",
        "A «Última corrida da suíte» abre sozinha quando falhou; clica no título para a abrir ou fechar.",
      ],
      flow: [
        "As contagens vêm do estado de cada teste (`countStates`) e dos resultados de cada runner (`counts`); a barra é um SVG com as fracções de `domain/detail.ts` (`barFractions`), sem estilos no markup.",
        "O filtro é da vista (`PANE_UI` na composição); mudar de filtro só redesenha o pane.",
      ],
      tips: ["As linhas aceitam o teclado: Tab até ao teste e Enter abre-o no editor."],
      limits: ["O filtro não é guardado entre sessões."],
      covers: ["filter"],
    },
    {
      title: "Medir a cobertura dos testes",
      where: ["barra de actividade › Testing › um runner › o botão das camadas"],
      what: "Corre todos os testes do runner e mostra que parte do código eles correram: a percentagem, quantas linhas (em Go, instruções) e os ficheiros, com os menos cobertos primeiro.",
      howTo: [
        "No cartão do runner, carrega no terceiro botão. Os resultados dos testes aparecem como numa corrida normal e a cobertura fica por baixo.",
        "Clica num ficheiro para o abrir na primeira linha que nenhum teste corre; passa o rato por cima para ver as outras.",
      ],
      flow: [
        "`test_run` com o âmbito `coverage`: o backend junta ao comando do runner o que a ferramenta de cobertura pede e lê o relatório dela (`tutor_eval::testrun::coverage`).",
        "Rust: `cargo llvm-cov`. Go: `go test -coverprofile`. Python: `coverage.py`. Vitest: `@vitest/coverage-v8` (ou `-istanbul`). Jest: a dele.",
        "O relatório fica numa pasta temporária; o projecto não ganha ficheiros.",
      ],
      tips: [
        "Se o botão estiver apagado, passa o rato por cima: diz que ferramenta falta e como a instalar.",
        "A cobertura fica à vista até à medição seguinte; a hora diz de quando é.",
      ],
      limits: [
        "O dxtutor não instala a ferramenta de cobertura.",
        "Só contam os ficheiros que a ferramenta inclui: no Python, um ficheiro que nenhum teste importa só aparece se o `source` da configuração do coverage o disser.",
        "Ainda não lê a cobertura do Maven e do Gradle, e as linhas por correr não ficam marcadas no editor.",
      ],
      covers: ["runner-coverage", "cov-open"],
    },
    {
      title: "Correr os benchmarks e os testes de carga",
      where: ["barra de actividade › Testing › um runner com benchmarks › o botão do pulso", "barra de actividade › Testing › um script do k6"],
      what: "Mostra quanto demora cada benchmark (criterion em Rust, `go test -bench` em Go) e quanto mudou contra a corrida anterior. Um script do k6 aparece como um runner próprio e mostra o tempo médio dos pedidos e o p95.",
      howTo: [
        "O botão só aparece num runner que tem benchmarks. Carrega nele e espera: os benchmarks repetem-se de propósito.",
        "Num script do k6, lê os endereços no diálogo antes de aprovar: o teste manda-lhes carga a sério.",
      ],
      flow: [
        "`test_run` com o âmbito `bench` (`tutor_eval::testrun::bench`): `cargo bench --workspace --bench '*'`, `go test -run ^$ -bench . -benchmem ./...` ou `k6 run`.",
        "Lê os ficheiros `estimates.json` do criterion, as linhas `Benchmark…` do Go e o resumo exportado do k6.",
        "O k6 pede aprovação com o comando exacto e fica no registo de auditoria (`k6.run`), aprovado ou recusado.",
      ],
      tips: ["Uma diferença abaixo de 5% não se pinta: costuma ser ruído. Fecha o que estiver a ocupar a máquina antes de comparar."],
      limits: [
        "A comparação do Go e do k6 é com a corrida anterior desde que a pasta foi aberta; o criterion guarda a dele no disco.",
        "Em Rust só se lêem os benchmarks do criterion.",
        "«Watch» e «correr todos» nunca correm um teste de carga.",
        "Uma corrida pára aos 30 minutos.",
      ],
      covers: ["runner-bench"],
    },
    {
      title: "Correr os testes de ponta a ponta do Playwright e ver o que deixaram",
      where: ["barra de actividade › Testing › playwright"],
      what: "Um projecto com um `playwright.config` ganha um runner próprio. Cada teste mostra o resultado, a linha onde começa e o que deixou: as capturas abrem no próprio painel, o rasto abre no visualizador do Playwright e o vídeo no programa do sistema.",
      howTo: [
        "Corre todos no cartão «playwright», ou um só com o botão da linha.",
        "Clica num teste que falhou e depois no nome da captura para a ver; outro clique fecha-a.",
        "«Abrir o rasto» corre `playwright show-trace` num terminal.",
      ],
      flow: [
        "`test_run` corre o Playwright do `node_modules` do projecto com o relatório JSON (`tutor_eval::testrun::playwright`); a configuração do projecto manda no resto.",
        "A captura vem pelo comando `test_artifact`, que só lê imagens dentro da pasta aberta.",
      ],
      tips: ["As capturas, os vídeos e os rastos só existem se a configuração os pedir (`screenshot`, `video`, `trace` em `use`)."],
      limits: [
        "O dxtutor não instala o Playwright nem os browsers dele.",
        "«Watch» não corre testes de ponta a ponta: demoram e podem precisar de um servidor.",
        "Correr um só teste corre-o em todos os browsers da configuração.",
        "Ainda não lê o Cypress.",
      ],
      covers: ["shot-toggle", "trace-open", "video-open"],
    },
    {
      title: "Correr só os testes de uma etiqueta",
      where: ["barra de actividade › Testing › um runner com etiquetas"],
      what: "Por baixo do comando do runner aparecem as etiquetas do projecto; clicar numa corre só os testes dela.",
      howTo: ["No Playwright, marca o teste com `{ tag: \"@lento\" }` ou `@lento` no título.", "No pytest, declara o marcador em `markers`, na configuração."],
      flow: ["`test_run` com o âmbito `tag`: `playwright test --grep` ou `pytest -m`. O backend recusa uma etiqueta que o runner não tem."],
      limits: ["Os marcadores do pytest só aparecem se estiverem declarados na configuração.", "O cargo e o Go não têm etiquetas."],
      covers: ["runner-tag"],
    },
    {
      title: "Watch: correr os testes quando os ficheiros mudam",
      where: ["barra de actividade › Testing › «Watch»"],
      what: "Ligado, corre os testes afectados sempre que um ficheiro do projecto muda no disco: uma gravação do editor, uma mudança do Co-Dev, um comando num terminal ou uma troca de ramo.",
      howTo: ["Liga o interruptor por baixo dos runners. Fica ligado até o desligares ou abrires outra pasta."],
      flow: [
        "`test_watch` liga o vigia (`tutor_eval::testrun::watch`), que junta as mudanças seguidas e emite `tests://changed` sem os ficheiros que o git ignora.",
        "Cada volta chama `test_run` com o âmbito `changed` e esses ficheiros. O que muda durante uma volta espera pela seguinte.",
      ],
      tips: ["Se os testes escrevem ficheiros no projecto, põe-nos no `.gitignore`."],
      limits: [
        "Um ficheiro que muda em duas voltas seguidas, enquanto os testes correm, não conta na segunda: seria a corrida a chamar-se a si própria. As gravações do editor contam sempre.",
        "Numa pasta com mais de 5000 pastas (Linux) contam só as gravações do editor.",
        "Não corre testes de ponta a ponta nem de carga.",
      ],
      covers: ["watch"],
    },
  ],
};
