# Testing real

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/testing/`, separador «Tests»). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Nona feature: Testing real (`ui-app/src/features/testing/`)

Feature NOVA (ADR-0006, R2a) que substitui `features/test.ts`: o pane «Testing» e o
`#st-tests` sobre os comandos reais do backend. Nasceu tipada e em camadas (governada por A7/A8):

```
features/testing/
  domain/          types.ts (TestItem/TestRun/TestState), results.ts (testKey/groupByFile;
                   parseSuiteOutput — estado de cada teste na saída de «Run all»: cargo
                   `test x ... ok|FAILED|ignored`, go `--- PASS|FAIL|SKIP`, unittest -v;
                   statesAfterSuite/countStates/statusBarText). PURO.
  application/     ports.ts (TestsPort/WorkspacePort) + testing-service.ts (descoberta, uma
                   corrida de cada vez, trocar de pasta descarta resultados em voo).
  ui/              testing-view.ts (markup) + actions.ts (chave __testingActionHandler__).
  infrastructure/  tauri.ts (list_tests/run_test/run_all_tests) + legacy-bridge.ts (ÚNICO com
                   window: DXR.root/projectCmd, PANE; o runTask pelo services.terminal; publica renderTestPane).
  index.ts         raiz de composição; dona do `#st-tests` (o panel/diagnostics já não o limpam).
```

**Separador «Tests» do painel (2026-11-26):** `domain/live.ts` lê a saída da suite linha a linha (cargo, go -v,
pytest -v, unittest -v, vitest, jest), `application/live-runner.ts` corre-a pelo `DXR.streamCmd` (o `run_shell`
→ `proc-line`, sem Rust novo) e `ui/live-view.ts` desenha-a; o separador nasce na primeira corrida (só desktop,
fora dos goldens). `runLive` está em `services.tests`: o «Accept & test» do Code review e o `run_tests` do Co-Dev
(desktop) correm lá. O parser das falhas (`domain/test-report.ts`) é desta feature.

A descoberta do backend cobre Rust/Go/Python; para o resto (p.ex. `npm test`) o pane mostra o
comando de testes detectado e corre-o num terminal de tarefa. Sem pasta (browser), o pane diz
como abrir uma e nada chama o backend. Rede: `tests/testing.{domain,application,wiring}.test.ts`
(o wiring arranca a cadeia real com um `__TAURI__` falso) + o passo `testing` do selftest
desktop (teste Python real: list_tests → run_all_tests → run_test).

## Redesenho do Testing (2026-12-22, pedido do dono)

Decisão do dono: o pane «Testing» e o separador «Tests» ganham um estilo mais claro — o que está a correr, o que passou
e o que falhou vê-se à primeira. É uma mudança VISUAL aprovada (o markup das duas vistas mudou de propósito):

- **Peças partilhadas** (`ui/bits.ts`): o ícone de estado (os `check`/`close` do conjunto da app; ignorado, por correr e
  a correr em CSS — nada de glifos unicode), a **barra segmentada** passou/falhou/ignorado/por correr (um SVG 100×1
  esticado com as larguras como atributos — `style="…"` continua proibido —, `role="progressbar"` com o valor,
  indeterminada quando a ferramenta não diz quantos testes há, um brilho a passar enquanto corre), as pastilhas de
  contagem e as linhas do detalhe com o tom (esperado a verde, obtido a vermelho, o erro, o sítio). As regras puras
  (`detailTone`, `barFractions`, `passRate`, `liveGroups`, o filtro) estão em `domain/detail.ts`.
- **Separador «Tests»**: selo do estado, título/comando/quem pediu, o tempo; pastilhas e percentagem sobre a barra
  grande; a faixa «Agora» com o teste em curso e uma linha fantasma a rodar no fim da lista; filtros Todos/Falharam/
  Passaram/Ignorados com contagens; a lista por suite (cabeçalho com mini-barra quando há mais de um grupo) e cada
  falha abre/fecha (`live:toggle`; `LiveUi.closed`, reposto a cada corrida nova).
- **Pane «Testing»**: cartão de resumo (veredicto, barra, pastilhas, taxa, filtros `filter` Todos/Falharam/Passaram que
  valem também para os runners), mini-barra por ficheiro, o teste a correr realçado, a «Última corrida da suíte» num
  `<details>` (aberto quando falhou), os runners em cartões com a barra indeterminada a correr e o resumo da corrida,
  e o histórico com a taxa colorida e a barra da duração dos mais lentos.
- **Texto e teclado**: todo o texto das duas vistas é por chave (`ui/pane-messages.ts`, `ui/live-messages.ts`; o ptAO
  reaproveita o que o motor dava para os textos que já existiam — os pares do bloco A6 do motor ficaram onde
  estavam; podá-los é outra tarefa). As linhas com acção têm `role="button"` + `tabindex="0"` e
  o despachante da feature trata Enter/Espaço nelas como o clique (`ui/actions.ts`).
- **Goldens**: nenhum snapshot cobre o Testing (o separador nasce só no desktop e o pane não tem golden), por isso
  nenhum foi regenerado. Mudaram de propósito as asserções que liam markup antigo: `.tl-now` → `.tl-now .tl-now-name`
  (`testing.live`), «Última corrida da suíte» → `[data-suite-run]` com o texto inglês (`testing.wiring`) e, no
  auto-teste, o `testRuns` lê o estado pela classe da linha (`.tr-case.passed`/`.failed`) em vez do glifo, e o
  `testing` vê a corrida da suíte por `[data-suite-run]`. Rede nova: `tests/testing.ui.test.ts`.
- **2.ª volta (2026-12-22, pedido do dono: «estão muito feios»)**: o pane deixou de ter caixas dentro de caixas (o resumo, os
  runners e o histórico são secções à largura do pane, separadas por uma linha), as contagens são texto sem moldura e o nome do
  teste vem antes do módulo (`testName` em `ui/bits.ts`): num pane estreito corta-se o módulo, nunca o nome.

## O Python do projecto (2026-12-27)

- **O ambiente virtual da pasta primeiro** (`.venv`, senão `venv`), depois o `python3`: `testrun::python` nos runners e na cobertura,
  `dbglang::python_for` num só teste, `withPython` na corrida ao vivo. O `python` sozinho não existe no macOS.
- **O comando detectado (`projectCmd`) diz sempre `python3`**, porque também corre em worktrees, onde o `.venv` não existe. Só a corrida na
  pasta aberta o troca (porta `resolve` do `live-runner`), e só se for o da convenção: um comando escrito em `.dxtutor/commands.json` corre tal e qual.
- **O agente v2 (`run_tests`) e a verificação do fim do turno de um agente externo (`acp_verify`) seguem a mesma ordem** (`tutor_agent::workspace`, 2026-12-28): o `.venv`/`venv` do projecto, senão o do workspace,
  visto na pasta onde a conversa trabalha — numa worktree sem ambiente fica o `python3`. No agente v2 o comando grava-se com a sessão: vale nas conversas novas.
- **Listar os runners nunca corre o Python da pasta** (pode ter vindo com o repositório): os módulos lêem-se nos ficheiros do ambiente (`venv_has`).
- **Um comando que falha sem correr testes** (`LiveRun.cause`) mostra o que disse; «não compilou» fica para erros de compilação.

## Cobertura (ADR-0018 G6)

- **Um âmbito, não um comando novo:** `test_run` com `{kind:"coverage"}` corre a suite inteira com a ferramenta de cobertura do
  runner (`tutor_eval::testrun::coverage`): `cargo llvm-cov`, `go test -coverprofile`, `coverage.py`, `@vitest/coverage-*`,
  `jest --coverage`. O `c8` não entra: os runners de JS que a app conhece trazem a cobertura deles. Fica no histórico
  como uma corrida «all».
- **Nada se instala:** o `Runner.coverageMissing` diz o que falta e o botão fica apagado com esse texto. O `cargo llvm-cov` com `CI=1`
  (que o `base_env` põe) descarregaria as ferramentas do LLVM sem perguntar: por isso o `CARGO_LLVM_COV_SETUP=no`.
- **Os relatórios ficam na pasta temporária da corrida**, nunca no projecto. Lêem-se dois formatos: o lcov e o perfil do Go (que conta
  instruções, não linhas: a `unit` di-lo).
- **A última cobertura de cada runner fica à vista** (`RunsState.coverage`) quando se corre outra coisa; a hora diz de quando é.
- Provado com o `go` real; o jest, o vitest e o `coverage.py` com substitutos nos testes; o `cargo llvm-cov` só pela documentação.

## Benchmarks e testes de carga (ADR-0018 G8)

- **Outro âmbito do `test_run`:** `{kind:"bench"}` (`tutor_eval::testrun::bench`). Lê o `estimates.json` do criterion (a pasta `target` vem do
  `cargo metadata`, e só conta o que esta corrida escreveu), as linhas `Benchmark…` do Go e o resumo exportado do k6. Não vai
  para o histórico dos testes.
- **Um script do k6 é um runner próprio** (`k6:<ficheiro>`) que só aceita este âmbito: o backend recusa os outros, e o
  «correr todos» e o «Watch» saltam-no. Manda carga para os endereços do script: pede aprovação com eles à vista e audita (`k6.run`);
  sem auditoria não corre.
- **A comparação:** a do criterion é dele (`change/estimates.json`); a do Go e do k6 é com a corrida anterior em memória
  (`RunsState.benches`). Abaixo de 5% (`BENCH_NOISE`) não se pinta.
- Provado com o `go` real e com o criterion 0.5 real (`-- --ignored real_criterion`, compila-o do registo local); o k6 só pela documentação.

## Playwright, etiquetas e nextest (ADR-0018 G7)

- **O Playwright é um runner** (`playwright:<configuração>`), com o programa do `node_modules` mais próximo dentro da pasta
  (`tutor_eval::testrun::playwright`). O relatório JSON vai para a pasta temporária; as capturas ficam onde a configuração as põe. O `CI` sai do
  ambiente: muda as repetições e recusa o servidor que já está de pé.
- **As capturas vêm pelo `test_artifact`**: só imagens (pelos bytes, não pela extensão), até 10 MB, com as ligações resolvidas e dentro da pasta. Um
  ficheiro que o relatório ponha fora da pasta não se oferece. Uma corrida nova fecha a captura aberta, porque o ficheiro muda.
- **O «Watch» salta o Playwright e o k6** (`isUnit`).
- **As etiquetas** (`Runner.tags`, âmbito `{kind:"tag"}`): as do código no Playwright, as declaradas em `markers` no pytest. O backend só aceita uma que o runner tem.
- **O nextest** corre em vez do `cargo test` quando a pasta tem `.config/nextest.toml` e o `cargo-nextest` está instalado. Não corre os testes de documentação.
- Provado com o Playwright 1.66 real (`-- --ignored real_playwright`, sem browser); o nextest e o `pytest -m` só com texto de exemplo e a documentação.

## O vigia de ficheiros do «Watch» (ADR-0018 G7)

- **`tutor_eval::testrun::watch`** (sobre o `notify`) diz os ficheiros que mudam no disco, sem os que o git ignora; o `test_watch` liga-o e emite
  `tests://changed`. Há um só, e só com o «Watch» ligado. No macOS e no Windows a pasta vigia-se de uma vez; em Linux, pasta a pasta, porque o
  modo recursivo do `notify` entraria no `node_modules` e no `target`.
- **GOTCHA: a corrida que se chama a si própria.** Testes que escrevem ficheiros não ignorados disparariam o «Watch» sem fim. O serviço guarda o que mudou durante
  cada volta (`echo`) e não repete, na seguinte, o que mudou nas duas. As gravações do editor (`dx:saved`) contam sempre; a mesma gravação vista
  pelo disco não conta outra vez.
- **Sem vigia, ficam as gravações do editor** (o `test_watch` falhou).
- Provas: `cargo test -p tutor-eval testrun::watch` no macOS e em Linux (contentor).
