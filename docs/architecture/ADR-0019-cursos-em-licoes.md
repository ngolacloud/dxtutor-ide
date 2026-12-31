# ADR-0019 — Os cursos que faltam em lições interactivas

- **Estado:** aceite (2026-12-25): o dono decidiu a ordem — C#, Kotlin, C e C++, SQL, Swift, depois Django e Docker
- **Data:** 2026-12-21
- **Decisor:** responsável do projecto
- **Relacionado:** ADR-0005 (plugins de curso), ADR-0008 (devcontainer), `docs/areas/learn.md`, `docs/plugins/README.md`

## Contexto

Rust, Go, Python, TypeScript, Java e C# têm todas as unidades em lições (`[[unit.step.lesson]]`: texto, código que corre,
falhas, traços, perguntas). Os outros plugins existem, avaliam os exercícios, e ainda estão no formato antigo.

## Decisão

1. O mesmo formato e o mesmo método dos cinco feitos: 5 a 6 unidades por PR, os passos antigos mantêm o id e o progresso.
2. O conteúdo é nosso. O `aprenderust.dev` é referência de estrutura, nunca de texto.
3. Cada bloco que corre é provado pelo `dxtutor-grade --check` no contentor do curso; texto em inglês e em pt-AO.
4. Publicar um plugin é uma ordem do dono, e só o curso que mudou.

## Fatias

| Id | Curso | Unidades | Estado |
|---|---|---|---|
| K1a | C#: 1 a 6 (básico) | 6 | feita (#604, 2026-12-25); provas abaixo |
| K1b | C#: 7 a 11 (arrays e listas, dicionários e conjuntos, classes, herança e interfaces, records e structs) | 5 | feita (#605, 2026-12-25); provas abaixo |
| K1c | C#: 12 a 16 (excepções, genéricos, delegates e lambdas, LINQ, anuláveis) | 5 | feita (#606, 2026-12-25); provas abaixo |
| K1d | C#: 17 a 21 (datas, ficheiros, texto e regex, igualdade e ordem, imutabilidade) | 5 | feita (#607, 2026-12-26); provas abaixo |
| K1e | C#: 22 a 27 (padrões, iteradores, async, concorrência, canais, spans) | 6 | feita (#608, 2026-12-26); provas abaixo |
| K1f | C#: 28 a 34 (estruturas de dados e algoritmos) | 7 | feita (#611, 2026-12-26); provas abaixo |
| K2a | Kotlin: 1 a 6 (básico) | 6 | feita (#613, 2026-12-26); provas abaixo |
| K2b | Kotlin: 7 a 11 (null safety, colecções e as suas operações, classes, data classes) | 5 | feita (#614, 2026-12-26); provas abaixo |
| K2c | Kotlin: 12 a 15 (herança e interfaces, sealed e when, extensões, funções de ordem superior) | 4 | feita (#617, 2026-12-26); provas abaixo |
| K2d | Kotlin: 16 a 21 (scope functions, erros, genéricos, sequências, objects e enums, delegação) | 6 | feita (#619, 2026-12-26); provas abaixo |
| K2e | Kotlin: 22 a 28 (corrotinas, concorrência estruturada, Flow, canais, DSLs, operadores, value classes) | 7 | feita (#622, 2026-12-26); provas abaixo |
| K2f | Kotlin: 29 a 34 (estruturas de dados e algoritmos) | 6 | feita (#623, 2026-12-27); provas abaixo |
| K3a | C++: 1 a 6 (básico) | 6 | feita (#624, 2026-12-27); provas abaixo |
| K3b | C++: 7 a 11 (referências e ponteiros, vectores, mapas, classes, RAII) | 5 | feita (#625, 2026-12-27); provas abaixo |
| K3c | C++: 12 a 15 (ponteiros inteligentes, erros, algoritmos e lambdas, movimento) | 4 | feita (#628, 2026-12-27); provas abaixo |
| K3d | C++: bases de dados, `cpp-udb1` a `cpp-udb6` | 6 | feita (#631, 2026-12-27); provas abaixo |
| K3e | C++: 16 a 22 (modelos, conceitos, operadores e iteradores, threads, mutexes e atómicos, tarefas assíncronas) | 7 | feita (#633, 2026-12-27); provas abaixo |
| K3f | C++: 23 a 28 (estruturas de dados e algoritmos) | 6 | feita (#635, 2026-12-27); provas abaixo |
| K4a | SQL: 1 a 6 (básico) | 6 | feita (#637, 2026-12-27); provas abaixo |
| K4b | SQL: 7 a 11 (grupos, junções, junções externas, subconsultas, operações de conjuntos) | 5 | feita (#638, 2026-12-27); provas abaixo |
| K4c | SQL: 12 a 15 (mudar dados, restrições, normalização, lógica do `NULL`) | 4 | feita (#640, 2026-12-27); provas abaixo |
| K4d | SQL: engenharia, `sql-udb1` a `sql-udb6` | 6 | feita (#641, 2026-12-27); provas abaixo |
| K4e | SQL: 16 a 22 (CTE, CTE recursivas, janelas, JSON, datas, triggers) | 7 | feita (#643, 2026-12-27); provas abaixo |
| K4f | SQL: 23 a 28 (optimização, hierarquias, falhas e sequências, tabelas dinâmicas, limpeza, análise) | 6 | feita (#645, 2026-12-27); provas abaixo |
| K5a | Swift: 1 a 6 (básico) | 6 | feita (#653, 2026-12-27); provas abaixo |
| K5b | Swift: 7 a 11 (opcionais, colecções e as suas operações, estruturas, classes) | 5 | feita (#654, 2026-12-27); provas abaixo |
| K5c | Swift: 12 a 16 (enumerações, protocolos, closures, erros, genéricos) | 5 | feita (#656, 2026-12-27); provas abaixo |
| K5d | Swift: 17 a 21 (JSON, datas, tratar texto, igualdade e hash, tipos de valor) | 5 | feita (#657, 2026-12-27); provas abaixo |
| K5e | Swift: 22 a 28 (async/await, grupos de tarefas, actores, sequências assíncronas, result builders, ARC, iteradores) | 7 | feita (#658, 2026-12-27); provas abaixo |
| K5f | Swift: 29 a 34 (estruturas de dados e algoritmos) | 6 | feita (#659, 2026-12-27); provas abaixo |
| K6a | Django: 1 a 5 (vistas e URLs, modelos e migrações, o ORM, templates, formulários) | 5 | feita (#661, 2026-12-27); provas abaixo |
| K6b | Django: 6 a 9 (o admin, testar, API em JSON, projecto final) | 4 | feita (#662, 2026-12-27); provas abaixo |
| K7a | Docker e Podman: o «Correr» das lições constrói e corre (avaliador 0.12.0) | código | feita (#663, 2026-12-27); provas abaixo |
| K7b | Docker: 1 a 5 (imagens, instruções, ENTRYPOINT e CMD, várias etapas, utilizadores) | 5 | feita (#664, 2026-12-27); provas abaixo |
| K7c | Docker: 6 a 10 (volumes, redes, Compose, testes de saúde, tamanho e cache) | 5 | feita (#666, 2026-12-27); provas abaixo |
| K7d | Podman: 1 a 5 (as mesmas matérias, com o que o Podman tem de diferente) | 5 | feita (#674, 2026-12-27); provas abaixo |
| K7e | Podman: 6 a 10 (volumes, redes e pods, Compose, testes de saúde, tamanho e cache) | 5 | feita (#675, 2026-12-29); provas abaixo |
| K8a | Kubernetes: o «Correr» das lições, com e sem cluster (avaliador 0.13.0) | código | feita (#676, 2026-12-29); provas abaixo |
| K8b | Kubernetes: 1 a 6 (objectos, Pods, Deployments, Services, configuração, sondas) | 6 | feita (#677, 2026-12-29); provas abaixo |
| K8c | Kubernetes: 7 a 11 (recursos, namespaces, Ingress, Kustomize, projecto final) | 5 | feita (#679, 2026-12-29); provas abaixo |
| K8d | Kubernetes: 12 a 18, no cluster de prática | 7 | feita (#682, 2026-12-29); provas abaixo |
| K9a | Dxjs: 1 a 6 (signals, computeds, effects, batch e untrack, donos, contexto e erros) | 6 | feita (#684, 2026-12-29); provas abaixo |
| K9b | Dxjs: 7 a 12 (um store em módulos, queries, formulários, templates, componentes, a app) | 6 | feita (#687, 2026-12-29); provas abaixo |
| K9c | Seiva: as 7 unidades (domínio, portas, casos de uso, contrato, web, cinco crates) | 7 | feita (#688, 2026-12-29); provas abaixo |
| K9d1 | Delonix: o «Correr» das lições mostra o que o Delonix lê (avaliador 0.14.0) | código | feita (#689, 2026-12-29); provas abaixo |
| K9d2 | Delonix: as 9 unidades (manifestos, Pods, volumes, redes, segredos, réplicas, compose, Stack) | 9 | feita (#692, 2026-12-30); provas abaixo |
| K10a | Odoo: o «Correr» das lições instala o módulo num Odoo a sério (avaliador 0.15.0) | código | feita (#693, 2026-12-30); provas abaixo |
| K10b | Odoo: 1 a 5 (anatomia de um módulo, modelos, vistas, segurança, wizards) | 5 | feita (#694, 2026-12-30); provas abaixo |
| K10c | Odoo: 6 a 10 (dados, localização, plano de contas, impostos, posições fiscais) | 5 | feita (#695, 2026-12-30); provas abaixo |
| K10d | Odoo: 11 a 15 (NIF, recursos humanos, feriados, processamento de salários, testes e versões) | 5 | feita (#696, 2026-12-30); provas abaixo |

## Validação

`npm run ui:test`, `cargo test -p tutor-core lesson`, `-p tutor-grade`, o e2e `learn-lesson` e a validação estrita do
plugin (`docs/plugins/README.md`).

### K1a — C#, unidades 1 a 6 (2026-12-25)

Seis lições em inglês e pt-AO (44 programas) e 18 desafios. O primeiro desafio de cada unidade mantém o id, os testes e a
solução; os exercícios de copiar destas unidades saíram, como no Java. O curso passa a 164 passos, com a apresentação em
português; o plugin fica na 2.1.0 (por publicar) e a imagem no avaliador 0.11.0.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede: 164 passaram, 0 falharam;
   `dxt plugin validate courses/csharp --strict`: 0 avisos; `ui:test` 2778/2778; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade`; arch, formato, lint, clippy e fmt a 0. As seis lições e os enunciados foram ainda
   desenhados pelo leitor da app nas duas línguas (um enunciado com `*` seguidos dentro de código saía a negrito: corrigido).
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K1b — C#, unidades 7 a 11 (2026-12-25)

Cinco lições em inglês e pt-AO (31 programas) e 15 desafios. Como na K1a, o primeiro desafio de cada unidade mantém o id, os
testes, a solução e o código inicial, e os exercícios de copiar saíram. O curso passa a 159 passos; o plugin continua na 2.1.0,
ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede: 159 passaram, 0 falharam;
   `dxt plugin validate courses/csharp --strict`: 0 avisos; `ui:test` 2778/2778; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade`; arch, formato, lint, clippy e fmt a 0. À parte: a resposta de cada pergunta e a saída
   de cada desenho passo a passo foram corridas no contentor, e os 15 códigos iniciais falham nos testes. Lições e enunciados
   desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K1c — C#, unidades 12 a 16 (2026-12-25)

Cinco lições em inglês e pt-AO (34 programas) e 15 desafios. Como nas anteriores, o primeiro desafio de cada unidade mantém o
id, os testes, a solução e o código inicial, e os exercícios de copiar saíram. O curso passa a 154 passos; o plugin continua na
2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede: 154 passaram, 0 falharam;
   `dxt plugin validate courses/csharp --strict`: 0 avisos; `ui:test` 2778/2778; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade`; arch, formato, lint, clippy e fmt a 0. À parte: a resposta de cada pergunta e a saída
   de cada desenho passo a passo foram corridas no contentor, e os 15 códigos iniciais falham nos testes. Lições e enunciados
   desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K1d — C#, unidades 17 a 21 (2026-12-26)

Cinco lições em inglês e pt-AO (27 programas) e 15 desafios. Como nas anteriores, o primeiro desafio de cada unidade mantém o
id, os testes, a solução e o código inicial, e os exercícios de copiar saíram. O curso passa a 149 passos; o plugin continua na
2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede: 149 passaram, 0 falharam;
   `dxt plugin validate courses/csharp --strict`: 0 avisos; `ui:test` 2778/2778; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade`; arch, formato, lint, clippy e fmt a 0. À parte: a resposta de cada pergunta e a saída
   de cada desenho passo a passo foram corridas no contentor, e os 15 códigos iniciais falham nos testes. Lições e enunciados
   desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K1e — C#, unidades 22 a 27 (2026-12-26)

Seis lições em inglês e pt-AO (37 programas) e 18 desafios. Como nas anteriores, o primeiro desafio de cada unidade mantém o
id, os testes, a solução e o código inicial, e os exercícios de copiar saíram. O curso passa a 143 passos; o plugin continua na
2.1.0, ainda por publicar. O teste do desafio `cs-u25-x2-seats` depende de uma corrida entre duas threads: as duas esperam uma
pela outra em cada um dos 20 000 lugares, e em cinco corridas o código com defeito falhou sempre (7600 a 9400 lugares vendidos
duas vezes).

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede: 143 passaram, 0 falharam;
   `dxt plugin validate courses/csharp --strict`: 0 avisos; `ui:test` 2778/2778; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade`; arch, formato, lint, clippy e fmt a 0. À parte: a resposta de cada pergunta e a saída
   de cada desenho passo a passo foram corridas no contentor, e os 18 códigos iniciais falham nos testes. Lições e enunciados
   desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

Defeito encontrado fora da fatia, corrigido no #609 (e o mesmo no chat do Co-Dev, no #610): o `mdFull` (`ui-app/src/core.ts`) aplica o negrito e o itálico também dentro do
código em linha, e um texto como `x ** y ** z` entre acentos graves perde os asteriscos. O enunciado do `cs-u27-x3-mask` usa um
bloco de código, que não tem o problema.

### K1f — C#, unidades 28 a 34 (2026-12-26)

Sete lições em inglês e pt-AO (48 programas) e 21 desafios: colecções ordenadas, pilhas e filas, listas ligadas, tabelas de
dispersão, árvores, ordenar e procurar, recursão e programação dinâmica. O primeiro desafio de cada unidade mantém o id, os
testes, a solução e o código inicial, e os exercícios de copiar saíram. Com esta fatia o C# tem as 34 unidades em lições; o
curso fica com 136 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede: 136 passaram, 0 falharam;
   `dxt plugin validate courses/csharp --strict`: 0 avisos; `ui:test` 2802/2802; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: a resposta de cada pergunta e a
   saída de cada desenho passo a passo foram corridas no contentor, e os 21 códigos iniciais falham nos testes. Lições e
   enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K2a — Kotlin, unidades 1 a 6 (2026-12-26)

Seis lições em inglês e pt-AO (37 programas) e 18 desafios: o primeiro programa, variáveis e conversões, strings e templates,
`if` e `when`, ciclos e intervalos, funções. O primeiro desafio de cada unidade mantém o id, os testes, a solução e os pontos;
os exercícios de copiar destas unidades saíram, como no C#. O curso passa de 170 para 164 passos, com a apresentação em
português; o plugin fica na 2.1.0 (por publicar) e a imagem no avaliador 0.11.0.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 164 passaram, 0
   falharam; `dxt plugin validate courses/kotlin --strict`: 0 avisos; `ui:test` 2802/2802; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas de cinco das sete
   perguntas (as outras duas são sobre um programa que não compila e sobre um teste) e a saída de cada desenho passo a passo
   foram corridas no contentor, os 18 códigos iniciais falham nos testes, e as mensagens de erro que as lições citam são as do
   compilador. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

**Defeito encontrado fora da fatia (por corrigir):** o avaliador corre os programas com `LANG=C` (`tutor-eval`, `plugin.rs`), e
com essa língua a JVM escreve `?` no lugar de cada letra acentuada. Um teste falhado mostra `p?o` em vez de `pão`; o veredicto
não muda, porque a comparação é feita dentro do programa.

### K2b — Kotlin, unidades 7 a 11 (2026-12-26)

Cinco lições em inglês e pt-AO (27 programas) e 15 desafios: null safety, listas, conjuntos e mapas, operações sobre
colecções, classes e propriedades, data classes. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a
solução e os pontos; os exercícios de copiar destas unidades saíram. O curso passa de 164 para 159 passos, e o plugin
continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 159 passaram, 0
   falharam; `dxt plugin validate courses/kotlin --strict`: 0 avisos; `ui:test` 2802/2802; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas de três das cinco
   perguntas (as outras duas são sobre o conjunto a escolher e sobre uma declaração) e a saída de cada desenho passo a passo
   foram corridas no contentor, os 15 códigos iniciais falham nos testes, e as mensagens de erro que as lições citam são as do
   compilador. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K2c — Kotlin, unidades 12 a 15 (2026-12-26)

Quatro lições em inglês e pt-AO (25 programas) e 12 desafios: herança e interfaces, tipos selados e o `when` exaustivo,
extensões, funções de ordem superior. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os
pontos; os exercícios de copiar destas unidades saíram. O curso passa de 159 para 155 passos, e o plugin continua na 2.1.0, ainda
por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 155 passaram, 0
   falharam; `dxt plugin validate courses/kotlin --strict`: 0 avisos; `ui:test` 2809/2809; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas de três das quatro
   perguntas (a outra é sobre a razão para não usar o `else`) e a saída de cada desenho passo a passo foram corridas no
   contentor, os 12 códigos iniciais falham nos testes, e as mensagens de erro que as lições citam são as do compilador. Lições e
   enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K2d — Kotlin, unidades 16 a 21 (2026-12-26)

Seis lições em inglês e pt-AO (33 programas) e 18 desafios: funções de escopo, erros e `Result`, genéricos, sequências, objectos e
enums, delegação. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os exercícios
de copiar destas unidades saíram. O curso passa de 155 para 149 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 149 passaram, 0
   falharam; `dxt plugin validate courses/kotlin --strict`: 0 avisos; `ui:test` 2809/2809; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas de cinco das seis
   perguntas (a outra é sobre a escolha entre um `enum` e um tipo selado) e a saída de cada desenho passo a passo foram corridas no
   contentor, os 18 códigos iniciais falham nos testes, e as mensagens de erro que as lições citam são as do compilador ou da JVM.
   Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K2e — Kotlin, unidades 22 a 28 (2026-12-26)

Sete lições em inglês e pt-AO (39 programas) e 21 desafios: corrotinas, concorrência estruturada, Flow, canais, DSLs, operadores,
classes de valor. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os exercícios
de copiar destas unidades saíram. O curso passa de 149 para 142 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 142 passaram, 0
   falharam; `dxt plugin validate courses/kotlin --strict`: 0 avisos; `ui:test` 2809/2809; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas de seis das sete
   perguntas (a outra é sobre o que é o `this` de um bloco) e a saída de cada desenho passo a passo foram corridas no contentor, os
   21 códigos iniciais falham nos testes, e as mensagens de erro que as lições citam são as do compilador ou da JVM. Lições e
   enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K2f — Kotlin, unidades 29 a 34 (2026-12-26)

Seis lições em inglês e pt-AO (33 programas) e 18 desafios: pilhas e filas, listas ligadas, tabelas de dispersão, árvores
binárias de pesquisa, ordenar e procurar, recursão e programação dinâmica. O primeiro desafio de cada unidade mantém o id, o
código inicial, os testes, a solução e os pontos, e os exercícios de copiar saíram. Com esta fatia o Kotlin tem as 34 unidades
em lições, e a apresentação do curso di-lo nas duas línguas; o curso fica com 136 passos, e o plugin continua na 2.1.0, ainda
por publicar. A K3 fica dividida em seis fatias, como o C# e o Kotlin.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 136 passaram, 0
   falharam; `dxt plugin validate courses/kotlin --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas das perguntas que se
   podem correr e a saída de cada desenho passo a passo foram corridas no contentor, os 18 códigos iniciais falham nos
   testes, e as mensagens de erro que as lições citam são as do compilador ou da JVM. Lições e enunciados desenhados pelo
   leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K3a — C++, unidades 1 a 6 (2026-12-26)

Seis lições em inglês e pt-AO (34 programas) e 18 desafios: o primeiro programa, variáveis e conversões, texto, `if` e
`switch`, ciclos, funções. O primeiro desafio de cada unidade mantém o id, os testes, a solução e os pontos (na primeira, o
código inicial passa a ser um programa para corrigir); os exercícios de copiar destas unidades saíram. O curso passa de 170
para 164 passos, com a apresentação em português; o plugin passa à 2.1.0 (por publicar) e a imagem ao avaliador 0.11.0,
porque as lições pedem o 0.9.0 ou mais novo.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 164 passaram, 0
   falharam; `dxt plugin validate courses/cpp --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas de cinco das seis
   perguntas e a saída de cada desenho passo a passo foram corridas no contentor, os 18 códigos iniciais falham nos
   testes, e as mensagens de erro que as lições citam são as do compilador ou do programa. Lições e enunciados desenhados
   pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K3b — C++, unidades 7 a 11 (2026-12-27)

Cinco lições em inglês e pt-AO (23 programas) e 15 desafios: referências e ponteiros, vectores e arrays, mapas e conjuntos,
classes, RAII e ficheiros. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos;
os exercícios de copiar destas unidades saíram. O curso passa de 164 para 159 passos, e o plugin continua na 2.1.0, ainda por
publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 159 passaram, 0
   falharam; `dxt plugin validate courses/cpp --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas de quatro das cinco
   perguntas (a outra é sobre o que o `private` garante) e a saída de cada desenho passo a passo foram corridas no
   contentor, os 15 códigos iniciais falham nos testes, e as mensagens de erro que as lições citam são as do compilador ou do
   programa. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K3c — C++, unidades 12 a 15 (2026-12-27)

Quatro lições em inglês e pt-AO (18 programas) e 12 desafios: ponteiros inteligentes, erros (excepções, `optional`,
`variant`), algoritmos e lambdas, copiar e mover. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a
solução e os pontos; os exercícios de copiar destas unidades saíram. O curso passa de 159 para 155 passos, e o plugin continua
na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 155 passaram, 0
   falharam; `dxt plugin validate courses/cpp --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas de duas das quatro
   perguntas (as outras são sobre que tipo escolher) e a saída de cada desenho passo a passo foram corridas no contentor, os
   12 códigos iniciais falham nos testes, e as mensagens de erro que as lições citam são as do compilador ou do programa.
   Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K3d — C++, bases de dados (2026-12-27)

Seis lições em inglês e pt-AO (22 programas, com a API em C do SQLite) e 18 desafios: consultas, transacções, WAL e ligações,
N+1, paginação e índices. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os
exercícios de copiar destas unidades saíram. O curso passa de 155 para 149 passos, e o plugin continua na 2.1.0, ainda por
publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 149 passaram, 0
   falharam; `dxt plugin validate courses/cpp --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: a saída de cada desenho passo a
   passo foi corrida no contentor, os 18 códigos iniciais falham nos testes, e as mensagens de erro que as lições citam são as
   do SQLite. As perguntas são de escolha, sem um programa que as prove. Lições e enunciados desenhados pelo leitor da app nas
   duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K3e — C++, unidades 16 a 22 (2026-12-27)

Sete lições em inglês e pt-AO (35 programas) e 21 desafios: modelos de função e de classe, conceitos, operadores e iteradores,
threads, mutexes e atómicos, tarefas assíncronas. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a
solução e os pontos; os exercícios de copiar destas unidades saíram. O curso passa de 149 para 142 passos, e o plugin continua na
2.1.0, ainda por publicar. O teste do desafio `cpp-u21-x2-tickets` depende de uma corrida entre oito threads: em cinco corridas o
código com defeito falhou sempre, e a solução passou sempre.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 142 passaram, 0
   falharam; `dxt plugin validate courses/cpp --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas de cinco das sete
   perguntas (as outras duas são sobre quando se pode ler um resultado e sobre uma corrida possível) e a saída de cada desenho
   passo a passo foram corridas no contentor, os 21 códigos iniciais falham nos testes, e as mensagens de erro que as lições citam
   são as do compilador ou da biblioteca. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K3f — C++, unidades 23 a 28 (2026-12-27)

Seis lições em inglês e pt-AO (31 programas) e 18 desafios: pilhas e filas, listas ligadas, tabelas de dispersão, árvores
binárias de pesquisa, ordenar e procurar, recursão e programação dinâmica. O primeiro desafio de cada unidade mantém o id, o
código inicial, os testes, a solução e os pontos; os exercícios de copiar destas unidades saíram. O curso passa de 142 para 136
passos e fica completo: todas as unidades são lições, e a apresentação diz isso nas duas línguas. O plugin continua na 2.1.0,
ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 136 passaram, 0
   falharam; `dxt plugin validate courses/cpp --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas de quatro das seis
   perguntas (as outras duas comparam custos) e a saída de cada desenho passo a passo foram corridas no contentor, os 18 códigos
   iniciais falham nos testes, e as mensagens de erro que as lições citam são as do compilador ou da biblioteca. Lições e
   enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K4a — SQL, unidades 1 a 6 (2026-12-27)

Seis lições em inglês e pt-AO (38 programas) e 18 desafios: `SELECT` e expressões, tabelas, filtros, ordenação, funções e
`CASE`, totais. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os
exercícios de copiar destas unidades saíram. O curso passa de 170 para 164 passos, com a apresentação em português; o plugin
passa à 2.1.0 (por publicar) e a imagem ao avaliador 0.11.0, porque as lições pedem o 0.9.0 ou mais novo. A K4 fica dividida
em seis fatias, como o C++.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 164 passaram, 0
   falharam; `dxt plugin validate courses/sql --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas das seis perguntas
   e a saída de cada desenho passo a passo foram corridas no contentor, os 18 códigos iniciais falham nos testes, e as
   mensagens de erro que as lições citam são as do SQLite. Lições e enunciados desenhados pelo leitor da app nas duas línguas,
   sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

Um defeito anotado, fora da fatia: ao correr um programa de SQL, duas instruções na mesma linha dão «You can only execute one
statement at a time» (o `run_cmd` do SQL em `crates/tutor-eval/src/plugin.rs` só separa as instruções no fim da linha).

### K4b — SQL, unidades 7 a 11 (2026-12-27)

Cinco lições em inglês e pt-AO (31 programas) e 15 desafios: grupos, junções, junções externas, subconsultas e operações de
conjuntos. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os exercícios de
copiar destas unidades saíram. O curso passa de 164 para 159 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 159 passaram, 0
   falharam; `dxt plugin validate courses/sql --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas das cinco perguntas e a saída de cada
   desenho passo a passo foram corridas no contentor, os 15 códigos iniciais falham nos testes, e as mensagens de erro que as
   lições citam são as do SQLite. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K4c — SQL, unidades 12 a 15 (2026-12-27)

Quatro lições em inglês e pt-AO (22 programas) e 12 desafios: mudar dados, restrições, desenho de tabelas e a lógica do
`NULL`. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os exercícios de
copiar destas unidades saíram. O curso passa de 159 para 155 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 155 passaram, 0
   falharam; `dxt plugin validate courses/sql --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas das três perguntas que se podem correr e a saída de cada
   desenho passo a passo foram corridas no contentor, os 12 códigos iniciais falham nos testes, e as mensagens de erro que as
   lições citam são as do SQLite. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K4d — SQL, as seis unidades de bases de dados (2026-12-27)

Seis lições em inglês e pt-AO (28 programas) e 18 desafios: transacções, índices e planos, o N+1, paginação, vistas e
`ON CONFLICT`. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os exercícios de
copiar destas unidades saíram. O curso passa de 155 para 149 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 149 passaram, 0
   falharam; `dxt plugin validate courses/sql --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas das duas perguntas que se podem correr e a saída de cada
   desenho passo a passo foram corridas no contentor, os 18 códigos iniciais falham nos testes, e as mensagens de erro que as
   lições citam são as do SQLite. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K4e — SQL, unidades 16 a 22 (2026-12-27)

Sete lições em inglês e pt-AO (27 programas) e 21 desafios: `WITH`, recursão, janelas, JSON, datas e gatilhos. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os exercícios de
copiar destas unidades saíram. O curso passa de 149 para 142 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 142 passaram, 0
   falharam; `dxt plugin validate courses/sql --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas das cinco perguntas que se podem correr e a saída de cada
   desenho passo a passo foram corridas no contentor, os 21 códigos iniciais falham nos testes, e as mensagens de erro que as
   lições citam são as do SQLite. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K4f — SQL, unidades 23 a 28, e o curso completo (2026-12-27)

Seis lições em inglês e pt-AO (31 programas) e 18 desafios: optimização, hierarquias, falhas e sequências, tabelas dinâmicas,
limpeza de dados e análise. Com esta fatia as 34 unidades do curso são lições, e a apresentação e o README passam a dizê-lo. O
primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os exercícios de copiar que
restavam saíram. O curso passa de 142 para 136 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso, com as opções sem rede (arm64): 136 passaram, 0
   falharam; `dxt plugin validate courses/sql --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas das duas perguntas
   que se podem correr e a saída de cada desenho passo a passo foram corridas no contentor, os 18 códigos iniciais falham nos
   testes, e as mensagens de erro que as lições citam são as do SQLite. Lições e enunciados desenhados pelo leitor da app nas
   duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K5a — Swift, unidades 1 a 6 (2026-12-27)

Seis lições em inglês e pt-AO (30 programas) e 18 desafios: o primeiro programa, valores e tipos, texto, decisões, ciclos,
funções. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os exercícios de
copiar destas unidades saíram. O curso passa de 170 para 164 passos, com a apresentação em português; o plugin passa à 2.1.0
(por publicar) e a imagem ao avaliador 0.11.0, porque as lições pedem o 0.9.0 ou mais novo.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso (Swift 6.4.3), com as opções sem rede (arm64): 164
   passaram, 0 falharam; `dxt plugin validate courses/swift --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do
   `tutor-core`, do `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas das
   perguntas que se podem correr e a saída de cada desenho passo a passo foram corridas no contentor, os 18 códigos iniciais
   falham nos testes, e as mensagens de erro que as lições citam são as do compilador. Lições e enunciados desenhados pelo
   leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K5b — Swift, unidades 7 a 11 (2026-12-27)

Cinco lições em inglês e pt-AO (27 programas) e 15 desafios: opcionais, colecções, operações sobre colecções, estruturas, classes. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os exercícios de
copiar destas unidades saíram. O curso passa de 164 para 159 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso (Swift 6.4.3), com as opções sem rede (arm64): 159
   passaram, 0 falharam; `dxt plugin validate courses/swift --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do
   `tutor-core`, do `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: as respostas das quatro perguntas que se podem correr e a
   saída de cada desenho passo a passo foram corridas no contentor, os 15 códigos iniciais falham nos testes, e as mensagens de
   erro que as lições citam são as do compilador. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K5c — Swift, unidades 12 a 16 (2026-12-27)

Cinco lições em inglês e pt-AO (25 programas) e 15 desafios: enumerações, protocolos, closures, erros, genéricos. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os exercícios de
copiar destas unidades saíram. O curso passa de 159 para 154 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso (Swift 6.4.3), com as opções sem rede (arm64): 154
   passaram, 0 falharam; `dxt plugin validate courses/swift --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do
   `tutor-core`, do `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: a resposta da pergunta que se pode correr e a
   saída de cada desenho passo a passo foram corridas no contentor, os 15 códigos iniciais falham nos testes, e as mensagens de
   erro que as lições citam são as do compilador. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K5d — Swift, unidades 17 a 21 (2026-12-27)

Cinco lições em inglês e pt-AO (26 programas) e 15 desafios: JSON, datas, tratar texto, igualdade e hash, tipos de valor. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os exercícios de
copiar destas unidades saíram. O curso passa de 154 para 149 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso (Swift 6.4.3), com as opções sem rede (arm64): 149
   passaram, 0 falharam; `dxt plugin validate courses/swift --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do
   `tutor-core`, do `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: a saída de cada desenho passo a passo foi corrida no contentor,
   os 15 códigos iniciais falham nos testes, e as mensagens de
   erro que as lições citam são as do compilador. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K5e — Swift, unidades 22 a 28 (2026-12-27)

Sete lições em inglês e pt-AO (35 programas) e 21 desafios: async/await, grupos de tarefas, actores, sequências assíncronas, result builders, ARC, iteradores. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os exercícios de
copiar destas unidades saíram. O curso passa de 149 para 142 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso (Swift 6.4.3), com as opções sem rede (arm64): 142
   passaram, 0 falharam; `dxt plugin validate courses/swift --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do
   `tutor-core`, do `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: a saída de cada desenho passo a passo foi corrida no contentor,
   os 21 códigos iniciais falham nos testes, e as mensagens de
   erro que as lições citam são as do compilador. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K5f — Swift, unidades 29 a 34, e o curso completo (2026-12-27)

Seis lições em inglês e pt-AO (26 programas) e 18 desafios: pilhas e filas, listas ligadas, tabelas de hash, árvores de pesquisa,
ordenar e procurar, recursão e programação dinâmica. Com esta fatia as 34 unidades do curso são lições, e a apresentação e o
README passam a dizê-lo. O primeiro desafio de cada unidade mantém o id, o código inicial, os testes, a solução e os pontos; os
exercícios de copiar que restavam saíram. O curso passa de 142 para 136 passos, e o plugin continua na 2.1.0, ainda por publicar.

1. **Testes automáticos:** `dxtutor-grade --check` na imagem do curso (Swift 6.4.3), com as opções sem rede (arm64): 136
   passaram, 0 falharam; `dxt plugin validate courses/swift --strict`: 0 avisos; `ui:test` 2828/2828; `cargo test` do
   `tutor-core`, do `tutor-plugins` e do `tutor-grade` 131/131; arch, formato, lint, clippy e fmt a 0. À parte: a saída de cada
   desenho passo a passo foi corrida no contentor, os 18 códigos iniciais falham nos testes, e as mensagens de erro que as
   lições citam são as do compilador. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K6a — Django, unidades 1 a 5 (2026-12-27)

Cinco lições em inglês e pt-AO (33 programas) e 10 desafios de um só ficheiro: vistas e URLs, modelos e migrações, o ORM, templates,
formulários. Cada unidade continua a acabar no seu projecto Django, com o mesmo id, ficheiros, testes, solução e pontos, agora com
o enunciado em português e dicas. Os passos de conceito e os exercícios de copiar destas unidades saíram; o curso continua com 36
passos. O plugin passa à 2.1.0 (por publicar) e a imagem ao avaliador 0.11.0, porque as lições pedem o 0.9.0 ou mais novo.

1. **Testes automáticos:** `dxtutor-grade --check` numa imagem com o mesmo Python 3.12 e o mesmo Django 5.2.19 (pelos sha256 do
   curso), com as opções sem rede (arm64): 36 passaram, 0 falharam; `dxt plugin validate courses/django --strict`: 0 avisos;
   `ui:test` 2828/2828; `cargo test` do `tutor-core`, do `tutor-plugins` e do `tutor-grade` 131/131, e o `django_course` do
   `tutor-cli` 2/2; arch, formato, lint, clippy e fmt a 0. À parte: a saída de cada desenho passo a passo foi corrida no
   contentor, os 10 códigos iniciais novos falham nos testes, e as mensagens de erro que as lições citam são as do Django. Lições
   e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

A regra do `tutor-core` para as unidades de lições pedia um `gabarito` a cada desafio; num passo de projecto a solução está em
`project`, por isso a regra passa a exigi-lo só aos outros.

Por fazer fora da fatia: a explicação da solução de um passo de projecto (`project.explanation`) só existe em inglês, porque o
formato não tem campo para a tradução.

### K6b — Django, unidades 6 a 9 (2026-12-27)

Quatro lições em inglês e pt-AO (23 programas) e 8 desafios de um só ficheiro: o admin, testar código Django, uma API em JSON, e as
peças do projecto final (validadores, médias, `commit=False`, `transaction.atomic`). Os quatro projectos mantêm o id, os ficheiros,
os testes, a solução e os pontos, com o enunciado em português e dicas. Os passos de conceito e os exercícios de copiar que restavam
saíram: as 9 unidades são lições, a apresentação e o README passam a dizê-lo, e o curso continua com 36 passos, na 2.1.0 (por
publicar).

1. **Testes automáticos:** `dxtutor-grade --check` numa imagem com o mesmo Python 3.12 e o mesmo Django 5.2.19 (pelos sha256 do
   curso), com as opções sem rede (arm64): 36 passaram, 0 falharam; `dxt plugin validate courses/django --strict`: 0 avisos;
   `ui:test` 2828/2828; `cargo test` do `tutor-core`, do `tutor-plugins` e do `tutor-grade` 131/131, e o `django_course` do
   `tutor-cli` 2/2; arch, formato, lint, clippy e fmt a 0. À parte: a saída de cada desenho passo a passo foi corrida no
   contentor, os 8 códigos iniciais novos falham nos testes, e as mensagens de erro que as lições citam são as do Django. Lições
   e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K7a — O «Correr» das lições de contentores (2026-12-27)

Decisão do dono (2026-12-27): numa lição de Docker ou de Podman, o «Correr» constrói a imagem e corre o contentor no motor da
máquina, pelo mesmo caminho dos projectos, em vez de só ler o Dockerfile. Um programa é um só texto: o Dockerfile, os outros ficheiros
(`### menu.txt`) e os comandos (`### $ docker run --rm app`), que o aluno também pode mudar. `tutor_core::podlesson` lê-o,
`tutor_eval::container_lesson` corre-o comando a comando, e quem decide o que chega ao motor continua a ser a IDE
(`tutor_course_env::practice`): as mesmas imagens, a mesma gramática, sem rede, com limites, e tudo apagado no fim. Sem o motor,
responde `LIVE_UNAVAILABLE`. O `dxt plugin validate` lê os programas e o `dxt plugin test` corre-os. O formato está em
`docs/plugins/README.md`. A prova de um curso usava um só espaço no motor para tudo: um volume ou o nome de um contentor passava de um
programa para o seguinte, e da solução para o código inicial, que assim podia falhar pelo motivo errado. Agora cada programa e cada
avaliação da prova tem a sua corrida (`EngineCall.run`), como quando o aluno carrega em Correr. Os cursos não mudam nesta fatia: os exercícios que ainda têm continuam só a ler-se.

A K7 fica dividida em K7a (o código), K7b e K7c (Docker) e K7d e K7e (Podman). As lições pedem o avaliador 0.12.0, desta fatia: a
imagem dele tem de ser publicada (ordem do dono) antes de os dois cursos a poderem fixar.

1. **Testes automáticos:** `cargo test` do `tutor-core`, do `tutor-plugins`, do `tutor-grade` e do `tutor-course-env` sem falhas. No
   `tutor-eval`, 485 passaram e 2 falharam no macOS, e falham igual sem esta fatia: o limite de memória
   (`a_execucao_medida_contem_uma_bomba_de_memoria`) e o `delonix` sem máquina criada
   (`real_tools_run_offline_in_the_sandbox_when_installed`). Dois testes de tempo (`real_growth_fits_quadratic`,
   `real_reading_grows_with_the_work`) falharam com a carga da máquina acima de 80 e passaram 3 em 3 com ela mais calma. `ui:test` 2828/2828; arch, formato, lint e fmt a 0.
   Num Docker a sério (29.10.2, arm64, com a Alpine 3.22 fixada pelo digest), `lesson_real`: construir e correr, um ficheiro que
   falta, um `RUN` que falha, um servidor em segundo plano com um cliente, um volume entre dois contentores, e uma imagem e dois
   comandos recusados; nada ficou no motor.
2. **Auto-teste na app real:** não se aplica: a app não muda; o `run_lesson` já oferecia o motor nos cursos de contentores.
3. **e2e:** `learn-lesson` 2/2 (o leitor não muda).
4. **Ao vivo:** não se aplica à fatia: ainda não há lições de contentores. Por provar: o Podman (nesta máquina a VM está parada; o CI
   corre-o em Linux quando houver lições) e o avaliador publicado.

### K7b — Docker, unidades 1 a 5 (2026-12-27)

Cinco lições em inglês e pt-AO (30 programas), as primeiras que constroem e correm contentores: imagens e camadas, instruções,
`ENTRYPOINT` e `CMD`, várias etapas, utilizadores. Dez desafios novos, dois por unidade, em formato de projecto com o seu
`checks.toml`: um para corrigir e um para completar. Os cinco projectos mantêm o id, os ficheiros, as verificações, a solução e os
pontos, com o enunciado em português e dicas. Os passos de conceito e os exercícios de copiar destas unidades saíram. O curso
continua com 40 passos, na 2.1.0 (por publicar). O teste da forma dos cursos de contentores (`tutor-core`) aceita as duas formas de
unidade, porque o de Kubernetes ainda usa a antiga (K8).

O avaliador 0.12.0 foi publicado por ordem do dono (2026-12-28, tag `grader-v0.12.0`,
`ghcr.io/ngolacloud/dxtutor-grade:0.12.0@sha256:774541f1…`, atestado, só amd64) e está fixado no `Containerfile` do curso, que
apontava para a 0.10.0, sem o «Correr» das lições.

O CI apanhou num Podman o que o Docker deixava passar: sem privilégios (`--cap-drop=ALL`), o `root` de um contentor do Podman não
grava na raiz (`/note.txt: Permission denied`). Um programa de uma lição que grava em execução usa o `/tmp`. O CI apanhou
o mesmo em dois programas da K7c (o `limits` da unidade 8 e o `exit-code` da 9), corrigidos; as escritas dos `RUN` não têm este limite.

1. **Testes automáticos:** num Docker a sério (29.10.2, arm64), pelo caminho da IDE, os 20 passos das cinco unidades: a saída de cada programa é
   a que a lição mostra, os erros citados aparecem, as soluções passam e os códigos iniciais falham; nada ficou no motor.
   `dxt plugin validate courses/docker --strict`: 0 avisos; `cargo test` do `tutor-core`, do `tutor-plugins` e do `tutor-grade` sem
   falhas; `ui:test` 2828/2828; arch, formato, lint, clippy (`tutor-core`) e fmt a 0. Lições e enunciados desenhados pelo leitor da
   app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor não muda).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono. Por provar: o
   Podman (a VM desta máquina está parada; o CI corre-o em Linux).

### K7c — Docker, unidades 6 a 10 (2026-12-27)

Cinco lições em inglês e pt-AO (25 programas): volumes, redes, Compose, testes de saúde, tamanho e cache. Dez desafios novos, dois por
unidade. Os cinco projectos mantêm o id, os ficheiros, a solução e os pontos, com o enunciado em português e dicas.
As verificações também ficam, menos no projecto 10, que tinha dois defeitos. O tamanho da imagem não serve de medida: o Docker com o
armazenamento do containerd (o de uma instalação nova do 29) soma as camadas comprimidas, e a solução passava dos 65 MB; agora mede-se
a camada do passo lento (menos de 10 MB). E uma resposta com a ordem errada passava à segunda tentativa, porque a cache já tinha essa
construção: agora compara-se também a hora do ficheiro que o passo criou. No curso de Podman só muda a segunda: ver na K7e.
O curso de Docker fica todo em lições, com os mesmos 40 passos, na 2.1.0 (por publicar).

O Compose não se corre, como já acontecia no projecto: criaria redes e abriria portas na máquina da pessoa. A lição di-lo, e corre à
mão os comandos que ele faria. As redes com nome e o `-p` também só se explicam. O `docker healthcheck run` não existe no Docker (é a
IDE que o faz): a lição di-lo, e as saídas que ela mostra vêm do `docker exec`.

1. **Testes automáticos:** num Docker a sério (29.10.2, arm64), pelo caminho da IDE, os 20 passos das cinco unidades: a saída de cada programa é
   a que a lição mostra, os erros citados aparecem, as soluções passam e os códigos iniciais falham, cada um num motor limpo; nada ficou
   no motor. `dxt plugin validate courses/docker --strict`: 0 avisos; `cargo test` do `tutor-core`, do `tutor-plugins` e do
   `tutor-grade` sem falhas; `ui:test` 2828/2828; arch, formato, lint e fmt a 0. Lições e enunciados desenhados pelo leitor da app
   nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor não muda).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono. Por provar: o
   Podman (a VM desta máquina está parada; o CI corre-o em Linux).

### K7d — Podman, unidades 1 a 5 (2026-12-27)

Cinco lições em inglês e pt-AO (30 programas) e dez desafios novos, dois por unidade. As matérias, os programas e os desafios curtos são os
da K7b, escritos com `podman` e `Containerfile`: quem faz um dos cursos não precisa do outro. O que é diferente no Podman está nas
lições: os nomes completos das imagens e o `localhost/`, nenhum serviço central, o `root` do contentor que cá fora é o utilizador da
pessoa, o `--no-cache` com o `--build-arg` (o Buildah 1.33 pode trazer da cache um `ENV` antigo) e os sítios temporários que o
`--read-only` deixa abertos. Os cinco projectos são os que o curso já tinha, com o mesmo id, ficheiros, verificações, solução e
pontos, e agora com o enunciado em português e dicas. O curso continua com 10 unidades e 40 passos, na 2.1.0 (por publicar).

O `Containerfile` deste curso também fixa o avaliador 0.12.0 publicado.

1. **Testes automáticos:** os 20 passos das cinco unidades num Docker a sério (29.10.2, arm64), pelo caminho da IDE, com uma cópia do
   curso traduzida para `docker`: a saída de cada programa é a que a lição mostra, os erros citados aparecem, as soluções passam e
   os códigos iniciais falham; nada ficou no motor. **Não prova o Podman**: a VM desta máquina está parada, e é o CI que corre o
   curso num Podman sem root, em Linux, antes do merge. `dxt plugin validate courses/podman --strict`: 0 avisos; `cargo test` do
   `tutor-core`, do `tutor-plugins` e do `tutor-grade` sem falhas; `ui:test` 2828/2828; arch, formato, lint e fmt a 0. Lições e
   enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor não muda).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K7e — Podman, unidades 6 a 10 (2026-12-27)

Cinco lições em inglês e pt-AO (26 programas) e dez desafios curtos novos: as matérias, os programas e os desafios da K7c, escritos com
`podman`. O que é diferente está nas lições: os pods, as portas abaixo da 1024 sem root, o programa ajudante do `podman compose`, os
segredos, o `podman healthcheck run`, e o `HEALTHCHECK` que o formato OCI deita fora sem o `--format docker` (um programa da lição
mostra o erro). Os cinco projectos mantêm o id, os ficheiros, a solução e os pontos, com o enunciado em português e dicas. O curso de
Podman fica todo em lições, com os mesmos 40 passos, na 2.1.0 (por publicar).

As verificações também ficam, com uma a mais no projecto 10: a hora do ficheiro que o passo lento criou, porque uma resposta com a ordem
errada podia passar à segunda tentativa, com a cache já cheia. O limite de 65 MB fica: o Podman conta o tamanho sem compressão, e o curso
só corre no Podman.

1. **Testes automáticos:** os 20 passos das cinco unidades num Docker a sério (29.10.2, arm64), pelo caminho da IDE, com uma cópia do
   curso traduzida para `docker`: a saída de cada programa é a que a lição mostra, os erros citados aparecem, as soluções passam e
   os códigos iniciais falham; nada ficou no motor. A cópia não leva o que só o Podman faz (o programa do formato OCI e as verificações
   OCI do projecto 9) e sobe o limite de tamanho do projecto 10, que o Docker conta de outra maneira. **Não prova o Podman**: a VM
   desta máquina está parada, e é o CI que corre o curso num Podman sem root, em Linux, antes do merge. `dxt plugin validate
   courses/podman --strict`: 0 avisos; `cargo test` do `tutor-core`, do `tutor-plugins` e do `tutor-grade` sem falhas; `ui:test`
   2828/2828; arch, formato, lint e fmt a 0. Lições e enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor não muda).
4. **Ao vivo:** não se aplica à fatia; instalar o curso novo pede a publicação do plugin, que é uma ordem do dono.

### K8a — O «Correr» das lições de Kubernetes (2026-12-27)

Decisão do dono (2026-12-27): «Misto». Nas unidades 1 a 11 o «Correr» funciona sem cluster, porque hoje elas não pedem o Delonix nem
descargas; nas 12 a 18 corre no cluster de prática. O que decide é o programa: só um comando do cluster (`### $ kubectl apply …`) o usa.
`tutor_core::kubelesson` lê o texto (os manifestos, `### ficheiro`, `### $ comando`) e `tutor_eval::kube_lesson` corre-o:

- **Sem cluster:** o leitor do dxtutor (`tutor_core::manifest`) procura o que o Kubernetes recusaria (campos, tipos, valores, selectores)
  e o que ele aceitaria sem funcionar (um Service sem Pods, uma chave que o ConfigMap não tem); depois o `kubectl kustomize` mostra o que
  se enviaria. O esquema é escrito à mão, da v1.36, só com os tipos do curso: a saída diz sempre que foi o dxtutor a ler, e a lição
  não pode dar essa frase como do Kubernetes. Lê o YAML como o `kubectl` (`on` sem aspas é um booleano, `0644` é octal).
- **Com cluster:** cada comando vai à IDE, num namespace novo apagado no fim, com as mesmas regras dos `[[live]]`. O `get` ganha a tabela
  (sem `-o`) e o `-o jsonpath`, só de leitura e só nas lições. Um `rollout status` que falha a meio não pára o programa, para uma
  lição poder mostrar uma versão má e desfazê-la.

A K8 fica dividida em K8a (o código), K8b (1 a 6), K8c (7 a 11) e K8d (12 a 18). As lições pedem o avaliador 0.13.0, desta fatia: a
imagem dele tem de ser publicada (ordem do dono) antes de o curso a poder fixar.

1. **Testes automáticos:** `cargo test` do `tutor-core`, do `tutor-plugins`, do `tutor-grade` e do `tutor-course-env`: 184 passaram,
   0 falharam. Todos os manifestos que o curso dá como certos passam no leitor. No `tutor-eval`, 492 passaram e 2 falharam nesta
   máquina, por razões de fora da fatia: o `delonix` sem máquina criada (`real_tools_run_offline_in_the_sandbox_when_installed`) e o
   `field-offset` 0.3.6, retirado do crates.io nesse dia (`real_cargo_report_offline`). Testes `learn` da UI 111/111; arch, formato,
   lint e fmt a 0. A parte com cluster está provada com um cluster de papel, não com um Kubernetes a sério.
2. **Auto-teste na app real:** não se aplica: a app não muda; o `run_lesson` já oferecia o cluster no curso de Kubernetes.
3. **e2e:** não se aplica: a UI não muda.
4. **Ao vivo:** por provar no cluster de prática, com a K8d: criá-lo e descarregar as imagens pede o OK do dono.

### K8b — Kubernetes, unidades 1 a 6 (2026-12-27)

Seis lições em inglês e pt-AO (34 programas), todas sem cluster: objectos e YAML, Pods, etiquetas e Deployments, Services, ConfigMaps e
Secrets, sondas. O «Correr» usa o leitor do dxtutor e o `kubectl kustomize` (K8a); cada lição diz de quem é a mensagem, e distingue o
que o Kubernetes recusa do que aceita sem funcionar (um Service sem Pods, uma chave que não existe). Doze desafios novos, dois por
unidade, em formato de projecto com o seu `checks.toml`. Os seis projectos mantêm o id, os ficheiros, as verificações, a solução e os
pontos, com o enunciado em português e dicas. Os passos de conceito e os exercícios de copiar destas unidades saíram. O curso continua
com 18 unidades e 72 passos, na 2.1.0 (por publicar).

O avaliador 0.13.0 foi publicado por ordem do dono (2026-12-29, tag `grader-v0.13.0`,
`ghcr.io/ngolacloud/dxtutor-grade:0.13.0@sha256:22ebd6ac…`, atestado, só amd64) e está fixado no `Containerfile` do curso.

1. **Testes automáticos:** com o `kubectl` 1.36.1, pelo caminho do avaliador, os 24 passos das seis unidades: a saída de cada programa é
   a que a lição mostra, os erros citados aparecem, as versões corrigidas correm, as soluções passam e os códigos iniciais falham.
   `dxt plugin validate courses/kubernetes --strict`: 0 avisos; `cargo test` do `tutor-core`, do `tutor-plugins`, do `tutor-grade` e do
   `tutor-course-env` sem falhas; `ui:test` 2837/2837; arch, formato, lint e fmt a 0. Lições e enunciados desenhados pelo leitor da app
   nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** não se aplica: o leitor de lições não muda.
4. **Ao vivo:** não se aplica à fatia: estas unidades não usam cluster. Por provar: o avaliador publicado.

### K8c — Kubernetes, unidades 7 a 11 (2026-12-28)

Cinco lições em inglês e pt-AO (25 programas), todas sem cluster: pedidos e limites, namespaces e quotas, Ingress, Kustomize e o projecto
final (definições geradas e patches). As de Kustomize correm `kubectl kustomize` sobre uma base e um overlay, com vários ficheiros no
mesmo programa. Dez desafios novos, dois por unidade; os cinco projectos mantêm o id, os ficheiros, as verificações, a solução e os
pontos, com o enunciado em português e dicas. Os passos de conceito e os exercícios de copiar destas unidades saíram. O curso continua
com 18 unidades e 72 passos, na 2.1.0 (por publicar).

1. **Testes automáticos:** com o `kubectl` 1.36.1, pelo caminho do avaliador, os 20 passos das cinco unidades: a saída de cada
   programa é a que a lição mostra, os erros citados aparecem, as versões corrigidas correm, as soluções passam e os códigos
   iniciais falham. `dxt plugin validate courses/kubernetes --strict`: 0 avisos; `cargo test` do `tutor-core`, do `tutor-plugins`,
   do `tutor-grade` e do `tutor-course-env` sem falhas; `ui:test` 2844/2844; arch, formato, lint e fmt a 0. Lições e enunciados
   desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** não se aplica: o leitor de lições não muda.
4. **Ao vivo:** não se aplica: estas unidades não usam cluster. Por provar: o avaliador publicado.

### K8d — Kubernetes, unidades 12 a 18, no cluster de prática (2026-12-28)

Sete lições em inglês e pt-AO (31 programas), que correm num Kubernetes a sério: mudar de versão, Services com endereços, sondas, Jobs,
configuração montada, limites aplicados e voltar atrás. Catorze desafios novos, dois por unidade, que se verificam sem cluster; os
sete projectos mantêm o id, os ficheiros, as verificações, a solução e os pontos, com o enunciado em português e dicas. Os passos de
conceito e os exercícios de copiar destas unidades saíram: o curso inteiro está em lições, com 18 unidades e 72 passos, na 2.1.0 (por
publicar).

O digest do `busybox:1.37.0` mudou no curso: a imagem oficial foi reconstruída a 2026-12-09 com a mesma tag, e a preparação puxa pela
tag e recusa um digest diferente do fixado. Volta a acontecer quando uma das outras tags for reconstruída.

1. **Testes automáticos:** `dxt plugin validate courses/kubernetes --strict`: 0 avisos; `cargo test` do `tutor-core`, do `tutor-plugins`, do
   `tutor-grade` e do `tutor-course-env` sem falhas; `ui:test` 2844/2844; arch, formato, lint e fmt a 0. Lições e enunciados
   desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** não se aplica: o leitor de lições não muda.
4. **Ao vivo:** feita a 2026-12-28, com o OK do dono, num cluster de prática com o Kubernetes 1.36.4 criado pelo código da IDE
   (`PracticeCluster`) com o Delonix 0.2.1, no Linux da máquina do Delonix de um Mac: os 28 passos das sete unidades. A saída de cada
   programa é a que a lição mostra, os erros citados aparecem, as versões corrigidas correm; nos sete projectos a solução passa e o
   código inicial falha. Por provar: o avaliador publicado e o «Correr» na janela.

**Defeito encontrado, já corrigido (#660):** num Mac o cluster de prática não se criava pela IDE (`no such machine "default" on this
host`). A prova acima correu o Delonix dentro da máquina que já existia, por um guião de fora do repositório; a do #660 correu os sete
projectos ao vivo só com o código da IDE.

### K9a — Dxjs, unidades 1 a 6 (2026-12-29)

A K9 fica dividida em K9a (Dxjs 1 a 6), K9b (Dxjs 7 a 12), K9c (Seiva) e K9d (Delonix). A tabela dizia 30 unidades no Odoo: são 15.

Seis lições em inglês e pt-AO (37 programas): signals, computeds, effects, batch e untrack, donos, contexto e erros. Doze desafios novos,
dois por unidade (corrigir e completar); o desafio de escrever que já lá estava mantém o id, os testes, a solução e os pontos, com o
enunciado em português e dicas. Os passos de conceito e os exercícios de copiar destas unidades saíram; o curso continua com 45
passos. O plugin passa à 2.1.0 (por publicar) e a imagem ao avaliador 0.13.0, porque as lições pedem o 0.9.0 ou mais novo.

1. **Testes automáticos:** `dxtutor-grade --check` (0.11.0, arm64) num contentor com o Node 22.24 e sem rede: 45 passaram, 0 falharam;
   `dxt plugin validate courses/dxjs --strict`: 0 avisos; `ui:test` 2852/2852; `cargo test` do `tutor-core`, do `tutor-plugins` e do
   `tutor-grade` 150/150; `tutor-eval` 497, e uma falha só desta máquina (`real_tools_run_offline_in_the_sandbox_when_installed`, que
   pede o Delonix); arch, formato, lint, clippy e fmt a 0. À parte: a saída de cada desenho passo a passo foi corrida no contentor, os
   códigos iniciais dos desafios falham nos testes, e as mensagens de erro que as lições citam são as que o dxjs dá. Lições e enunciados
   desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; publicar o plugin é uma ordem do dono. Por correr: a imagem do curso com o avaliador 0.13.0
   publicado, que só existe para amd64; o CI constrói-a.

### K9b — Dxjs, unidades 7 a 12, e o fecho do curso (2026-12-29)

Seis lições em inglês e pt-AO (33 programas): um store em módulos, queries, formulários, templates, componentes e a app. Doze desafios
novos, dois por unidade; os dois desafios de um ficheiro e os quatro projectos que já lá estavam mantêm o id, os testes, a solução e os
pontos, com o enunciado em português e dicas. Saíram os passos de conceito, os textos de conceitos e os exercícios de copiar que
restavam: o curso inteiro está em lições, com 12 unidades e 48 passos (eram 45), na 2.1.0 (por publicar).

Provas: (1) `dxtutor-grade --check` (0.11.0, arm64) num contentor com o Node 22.24 e sem rede: 48 passaram, 0 falharam (cada unidade numa corrida); `dxt plugin validate
courses/dxjs --strict`: 0 avisos; `ui:test` 2852/2852; `cargo test` do `tutor-core`, do `tutor-plugins` e do `tutor-grade` 150/150; `tutor-eval` 497, e uma falha só desta máquina
(`real_tools_run_offline_in_the_sandbox_when_installed`, que pede o Delonix); arch, formato, lint, clippy e fmt a 0; à parte, 67 verificações no contentor (saídas, erros citados e desenhos
passo a passo das lições, soluções que passam e códigos iniciais que falham); (2) não se aplica: nenhum código da app mudou e os cursos não vão dentro dela; (3) e2e `learn-lesson` 2/2;
(4) não se aplica à fatia: publicar o plugin é uma ordem do dono. Por correr: a imagem do curso com o avaliador 0.13.0 publicado, que só existe para amd64; o CI constrói-a.

### K9c — Seiva, as sete unidades (2026-12-29)

Sete lições em inglês e pt-AO (36 programas): o domínio, as portas, um caso de uso e uma transacção, mudar o que já existe, o contrato,
os endereços da web e os cinco crates. Catorze desafios novos, dois por unidade (corrigir e completar); os três desafios de um
ficheiro e os quatro projectos que já lá estavam mantêm o id, os testes, a solução e os pontos, com o enunciado em português e dicas.
Saíram os passos de conceito, os textos de conceitos e os exercícios de copiar: o curso continua com 7 unidades e 28 passos. O plugin
passa à 2.1.0 (por publicar) e a imagem ao avaliador 0.13.0, porque as lições pedem o 0.9.0 ou mais novo.

As dependências da `[build]` só chegam aos drills e aos desafios (`tutor_core::build::resolve`): um programa de uma lição não compila contra
a Seiva. Cada lição passa a dizer as suas em `dependencies`, com as mesmas linhas, o que o avaliador 0.13.0 já aceita. Não se
mudou o `resolve`: pedia publicar outro avaliador.

1. **Testes automáticos:** `dxtutor-grade --check` (0.13.0) num Mac, sem rede, com as dependências do `seed` já compiladas: 28 passaram, 0
   falharam; `dxt plugin validate courses/seiva --strict`: 0 avisos; `ui:test` 2852/2852; `cargo test` do `tutor-core`, do
   `tutor-plugins` e do `tutor-grade` 151/151; `tutor-eval` 497, e uma falha só desta máquina
   (`real_tools_run_offline_in_the_sandbox_when_installed`, que pede o Delonix); arch, formato, lint, clippy e fmt a 0. À parte: os
   códigos iniciais dos 17 desafios de um ficheiro falham nos testes, e a saída de cada desenho passo a passo foi vista. Lições e
   enunciados desenhados pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; publicar o plugin é uma ordem do dono. Por correr: a imagem do curso com o avaliador 0.13.0
   publicado, que só existe para amd64; o CI constrói-a.

### K9d1 — As lições do Delonix correm (2026-12-29)

A K9d fica dividida, por ordem do dono (2026-12-29), em K9d1 (o código) e K9d2 (as 9 unidades). O «Correr» de uma lição do Delonix só
lia o YAML e contava os documentos. Agora corre `delonix manifest render` e `delonix compose config`, os dois comandos que as
verificações já usam: lêem ficheiros, não criam nada e não falam com o motor.

- **O programa** (`tutor_core::delonixlesson`) escreve-se como o de Kubernetes: o texto antes do primeiro `### ` é o `app.yaml` (ou o
  `compose.yaml`, se tiver `services:` à margem), `### <ficheiro>` começa outro e `### $ <comando>` corre. Sem comandos, cada
  ficheiro YAML corre com o seu.
- **A corrida** (`tutor_eval::delonix_lesson`) usa a caixa e as guardas das verificações. A saída e os erros são os do Delonix; só o
  caminho da pasta temporária passa a `.`, para a lição poder mostrar uma saída certa.
- **A validação** do plugin recusa um programa com outro comando ou com um ficheiro que não tem.

As lições pedem o avaliador 0.14.0, desta fatia: a imagem dele tem de ser publicada (ordem do dono) antes de o curso a poder fixar.

1. **Testes automáticos:** `cargo test` do `tutor-core`, do `tutor-plugins`, do `tutor-grade`, do `tutor-course-env` e do
   `tutor-eval`: 703 passaram, e uma falha só desta máquina (`real_tools_run_offline_in_the_sandbox_when_installed`, que pede o
   Delonix); arch, clippy e fmt a 0.
2. **Auto-teste na app real:** não se aplica: a app não muda; a corrida é do avaliador, no contentor do curso.
3. **e2e:** não se aplica: a UI não muda.
4. **Ao vivo:** feita a 2026-12-29, com o OK do dono para a descarga: o executável oficial do Delonix 0.2.1 (arm64, soma confirmada) num
   contentor sem rede. Pelo caminho do avaliador, 53 programas de lição, com manifestos e ficheiros de compose certos e errados; os 36
   passos do curso actual passam, e o teste do `tutor-eval` que falha nesta máquina também. Por provar: o avaliador publicado.

### K9d2 — Delonix, as nove unidades (2026-12-29)

Nove lições em inglês e pt-AO (36 programas): os quatro campos, um Pod, volumes, redes e etiquetas, Config e Secret, réplicas e Jobs,
compose, a ordem de arranque e uma Stack. Dezoito desafios novos, dois por unidade (corrigir e completar); os nove projectos que já lá
estavam mantêm o id, as verificações, a solução e os pontos, com o enunciado em português e dicas. Saíram os passos de conceito,
os textos de conceitos e os exercícios de copiar: o curso continua com 9 unidades e 36 passos. O plugin passa à 2.1.0 (por publicar) e a imagem
ao avaliador 0.14.0, publicado a 2026-12-30.

As saídas e os erros das lições são os do Delonix 0.2.1 verdadeiro. Duas coisas que o próprio Delonix deixa passar em
silêncio ficam anotadas para o projecto dele: um campo desconhecido em `metadata` (`lables:`) desaparece, do que a lição das redes
avisa, e o `valueFrom` do `env` de um Pod passa a um texto vazio.

1. **Testes automáticos:** `dxtutor-grade --check` (0.14.0) num Mac, com o executável oficial do Delonix 0.2.1 num contentor sem rede: 36
   passaram, 0 falharam (cada lição corre, cada solução passa, cada código inicial falha); `dxt plugin validate --strict`: 0
   avisos; `ui:test` 2852/2852; `cargo test` do `tutor-core`, do `tutor-plugins` e do `tutor-grade` 156/156, do `tutor-eval` 503;
   arch, formato, lint, clippy e fmt a 0. Lições desenhadas pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; publicar o plugin é uma ordem do dono. Por correr: a imagem do curso com o avaliador 0.14.0
   publicado; o CI constrói-a.

### K10a — As lições de Odoo correm (2026-12-30)

O «Correr» de uma lição de Odoo só confirmava que o ficheiro estava bem escrito. Por decisão do dono (2026-12-30), instala o módulo num
Odoo a sério, no contentor do curso, com o PostgreSQL da imagem, como os desafios.

- **O programa** (`tutor_core::odoolesson`) é um só texto com os ficheiros do módulo `cantina`; o `try.py` corre na consola do Odoo depois
  da instalação. O manifesto e os `__init__.py` que faltam escreve-os o dxtutor, para a lição mostrar só o que ensina.
- **A corrida** (`tutor_eval::odoo_lesson`) demora uns 10 segundos por versão. Um erro mostra só as linhas do módulo e a mensagem final
  do Odoo. Os avisos mostram-se e não reprovam.
- **As versões** (pedido do dono, 2026-12-30): o 18, o 19 e o 20 diferem no Python, nas vistas, nos wizards, nas ACL e noutros sítios.
  `### $ odoo <série>` escolhe a versão, e um programa pode correr em várias, uma a seguir à outra. Regra das lições: cada
  programa corre nas três antes de se gravar; o que não serve para todas diz quais, e a lição mostra a forma das outras.

A K10 divide-se em K10a (o código), K10b (1 a 5), K10c (6 a 10) e K10d (11 a 15). As lições pedem o avaliador 0.15.0, desta fatia,
cuja publicação é uma ordem do dono.

1. **Testes automáticos:** `cargo test` do `tutor-core`, do `tutor-plugins`, do `tutor-grade`, do `tutor-course-env` e do
   `tutor-eval`: 720 passaram, e uma falha só desta máquina (`real_tools_run_offline_in_the_sandbox_when_installed`, que pede o
   Delonix); arch, clippy e fmt a 0.
2. **Auto-teste na app real:** não se aplica: a app não muda; a corrida é do avaliador, no contentor do curso.
3. **e2e:** não se aplica: a UI não muda.
4. **Ao vivo:** feita a 2026-12-30, com o OK do dono para a descarga: as três imagens oficiais que o curso fixa, com o PostgreSQL 17, sem
   rede e com o utilizador do curso. Pelo caminho do avaliador, programas certos e errados (modelo, vista, erro de escrita, regra
   antiga, testes, ACL) no 18, no 19 e no 20, um programa nas três versões seguidas e um que depende da contabilidade. Os
   desafios das unidades 1 e 4 do curso, que usam o mesmo arranque, continuam a passar nas três versões. Por provar: o avaliador publicado.

### K10b — Odoo, unidades 1 a 5 (2026-12-30)

Cinco lições em inglês e pt-AO (33 programas): o manifesto, os modelos, as vistas, a segurança e os wizards. Dez desafios novos, dois por
unidade (corrigir e completar), cada um no 18, no 19 e no 20; os cinco que já lá estavam mantêm o id, os testes, as soluções e os
pontos, com o enunciado em português e dicas. Saíram, destas unidades, os textos de conceitos e os exercícios de copiar. O plugin passa
à 2.1.0 (por publicar) e a imagem ao avaliador 0.15.0, publicado a 2026-12-30.

- **As versões** aparecem na lição do seu tema, com um programa para correr: `_sql_constraints` (18) e `models.Constraint` (19, 20),
  `groups_id` e `group_ids`, `ir.model.access` com `ir.rule` (18, 19) e `ir.access` (20).
- **O gerador** (`scripts/build-odoo-course.py`) ganhou `#@lesson uN` (`src/lessons/uN.toml`) e os desafios pequenos `xNNa`/`xNNb`, com os
  ficheiros no próprio TOML e o que muda por versão em `[series."18.0"]`.
- **O PostgreSQL pára a bem** (`odoo_check::Server`): morto à força, deixava cinco processos por recolher em cada corrida, e a prova do
  curso inteiro, que corre num só contentor, esgotava os 512 dele a meio da unidade 4 (o CI deste PR). Uma avaliação normal, com um
  contentor só para ela, não dava por isso.
- **Por corrigir no avaliador:** quando o Odoo recusa um registo («somewhere inside»), a lição mostra o registo mas não a causa
  (`External ID not found`, `Invalid field`), que o Odoo põe no erro anterior da cadeia. Fica para a próxima versão do avaliador.

1. **Testes automáticos:** `dxtutor-grade --check` (0.15.0) num Mac, com as três imagens oficiais do Odoo num contentor sem rede: 50
   passaram, 0 falharam (cada lição corre, cada solução passa e cada código inicial falha, no 18, no 19 e no 20);
   `dxt plugin validate --strict`: 0 avisos; `ui:test` 2852/2852; `cargo test` do `tutor-core`, do `tutor-plugins` e do `tutor-grade` 164/164,
   do `tutor-eval` 512, e uma falha só desta máquina (`real_tools_run_offline_in_the_sandbox_when_installed`, que pede o Delonix); arch,
   formato, lint, clippy e fmt a 0. Lições desenhadas pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; publicar o plugin é uma ordem do dono. Por correr: a imagem do curso com o avaliador 0.15.0
   publicado; o CI constrói-a.

### K10c — Odoo, unidades 6 a 10 (2026-12-30)

Cinco lições em inglês e pt-AO (33 programas): os ficheiros de dados, o que é uma localização, o plano de contas, os impostos e as posições
fiscais. Dez desafios novos, dois por unidade, cada um no 18, no 19 e no 20; os quatro que já lá estavam (a 7 não tinha) mantêm o id, os
testes, as soluções e os pontos, com o enunciado em português e dicas, e trazem agora as tabelas da lei que estavam no texto da unidade.
Saíram, destas unidades, os textos de conceitos e os exercícios de copiar. O plugin continua na 2.1.0 (por publicar).

- **O engano que não dá erro** é o centro destas unidades: o Odoo ignora em silêncio, num molde de plano de contas, os nomes e as colunas que
  não conhece. Um molde do 18 no 19 deixa a conta das vendas vazia, e a primeira factura falha; o mapa de impostos do 19, posto no 18,
  cobra 14% a uma exportação. A lição mostra-o a correr, e um desafio (`x08a`) dá a cada versão o molde de outra.
- **Medido e escrito em `courses/odoo/VERSIONS.md`:** os moldes só se procuram em módulos com a categoria `Accounting/Localizations/Account
  Charts`; quando duas posições automáticas servem, o 18 fica com a mais específica, e o 19 e o 20 com a primeira pela `sequence`; no 20 um
  imposto com uma lista de posições desaparece nas outras.
- **O CI prova o curso em três partes ao mesmo tempo** (`course-images.yml`, `scripts/course-part.py`): inteiro levou 52 minutos no PR da K10b
  e, com estas unidades, passava dos 90 do limite. As três juntas são as 15 unidades, com o Docker e com o Podman.
- **O gerador** passa a preencher também os `@@nome@@` dos testes dos desafios pequenos, para os que mudam por versão.

1. **Testes automáticos:** `dxtutor-grade --check` (0.15.0) num Mac, com as três imagens oficiais do Odoo num contentor sem rede: 47
   passaram, 0 falharam (cada lição corre, cada solução passa e cada código inicial falha, no 18, no 19 e no 20);
   `dxt plugin validate --strict`: 0 avisos; `ui:test` 2852/2852; `cargo test` do `tutor-core`, do `tutor-plugins` e do `tutor-grade` 164/164,
   do `tutor-eval` 512, e uma falha só desta máquina (`real_tools_run_offline_in_the_sandbox_when_installed`, que pede o Delonix); arch,
   formato, lint, clippy e fmt a 0. Lições desenhadas pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; publicar o plugin é uma ordem do dono.

### K10d — Odoo, unidades 11 a 15 (2026-12-30)

Cinco lições em inglês e pt-AO (29 programas): o NIF, o IRT e o INSS, os feriados, o recibo de salário, e os testes com a passagem de versão. Dez
desafios novos, dois por unidade, cada um no 18, no 19 e no 20; os cinco que já lá estavam mantêm o id, os testes, as soluções e os pontos, com
o enunciado em português e dicas. Saíram, destas unidades, os textos de conceitos e o exercício de copiar. **É a última fatia do curso e da fila
dos cursos em lições:** o título, o resumo e a apresentação do curso também estão em português. O plugin continua na 2.1.0 (por publicar).

- **Uma mudança de versão que não dá erro** volta a ser o centro. O `check_vat_ao` sem o `base_vat` funciona no 20 e, no 18 e no 19, deixa
  gravar um NIF errado sem dizer nada; o `_sql_constraints` no 19 instala-se só com um aviso, e a regra desaparece da base de dados. As lições
  mostram-no a correr, e o desafio `x15b` pede para passar um módulo do 17 para o 18, do 18 para o 19 e do 19 para o 20.
- **Um teste que não corre também passa:** um método sem `test_` no nome não corre, e o Odoo não avisa. É uma lição e um desafio (`x15a`).
- **Os salários do Enterprise** só existem para quem o tem. A lição e os dois desafios novos usam um pequeno motor de regras nosso, que corre no
  Odoo gratuito nas três versões; o desafio do Enterprise continua a saltar-se sem ele.
- **Fica igual e está dito nas lições:** o tecto do INSS, a tabela do IRT de 2027 e o IRT dos subsídios de férias e de Natal não ficam claros
  nas leis lidas, e o módulo recusa a conta em vez de os adivinhar.

1. **Testes automáticos:** `dxtutor-grade --check` (0.15.0) num Mac, com as três imagens oficiais do Odoo num contentor sem rede: 47
   passaram, 0 falharam e 2 saltaram-se (o desafio do Enterprise, no 18 e no 19, sem os módulos dele); `dxt plugin validate --strict`: 0
   avisos; `ui:test` 2852/2852; `cargo test` do `tutor-core`, do `tutor-plugins` e do `tutor-grade` 164/164, do `tutor-eval` 512, e uma falha
   só desta máquina (`real_tools_run_offline_in_the_sandbox_when_installed`, que pede o Delonix); arch, formato, lint, clippy e fmt a 0.
   Lições desenhadas pelo leitor da app nas duas línguas, sem defeitos.
2. **Auto-teste na app real:** não se aplica: nenhum código da app mudou e os cursos não vão dentro dela.
3. **e2e:** `learn-lesson` 2/2 (o leitor, com o curso de Rust).
4. **Ao vivo:** não se aplica à fatia; publicar o plugin é uma ordem do dono, e o desafio do Enterprise pede a licença dele.

## Riscos

O que já custou tempo: um programa que lança uma excepção num bloco `run` falha a unidade; uma saída com acentos pode
mudar com a língua do contentor; no Java, a primeira classe do ficheiro é a que corre.
