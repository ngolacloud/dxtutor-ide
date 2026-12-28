# ADR-0008 — Os cursos correm no devcontainer do curso, não na IDE

- **Estado (2026-12-16):** histórico — fechado a 2026-12-16 (índice em [README](README.md)). O estado abaixo é o da data em que fechou.
- **Estado:** aceite (2026-11-28). F1 e F2 implementadas (o curso de Python 2.0.0 é o primeiro com `.devcontainer/`); F3 feita (F3a–F3e); F4a feita (a IDE só avalia no contentor do curso) e F4c feita (saiu o caminho antigo). Todas as fases feitas: fechado (revisto a 2026-12-15).
- **Substitui em parte:** o ADR-0005 (onde e como se avalia um curso). Os plugins de curso continuam a
  ser dados num repositório `ngolacloud/dxtutor-course-<id>`; muda quem os corre.

## Contexto

Hoje o binário da IDE traz, além do editor e do LSP:

- o texto de 18 cursos, embutido com `include_str!` (`tutor_core::course`), e ficheiros de apoio vendorizados
  (o `dxjs.js` e um bundle do happy-dom, no curso Dxjs);
- um avaliador por linguagem (`tutor_eval::plugin`, `runner`, `go_runner`, `js_runner`), que corre os compiladores
  e intérpretes **da máquina do aluno**;
- os avaliadores dos cursos de ferramentas (`tool_runner`, `container_check`, `odoo_check`);
- ambientes próprios: a sandbox Podman sem root (`tutor_eval::sandbox`) e o cluster kind (`kindbox`);
- as caches preparadas de cargo, pip e imagens (`course_cache`);
- a avaliação simulada de Rust e Go no browser, com o JSON dos cursos gerado para a UI.

Cada tecnologia nova de um curso era código novo na IDE e uma ferramenta nova na máquina de quem estuda. A IDE
crescia com toolchains e runtimes que nada têm a ver com editar código.

## Decisão (do dono, 2026-11-28)

1. **O executor é o devcontainer do curso, e só ele.** A avaliação nunca corre no processo da IDE. A máquina precisa
   de um runtime de contentores; as ferramentas do curso (compiladores, delonix, kubectl, node com o dxjs, …) vêm
   instaladas na imagem do devcontainer, montada no setup do curso.
2. **Nenhum curso embutido** no binário: nem o texto, nem os testes ocultos, nem os ficheiros de apoio. Os cursos
   instalam-se dos repositórios oficiais (ou de outro repositório, como hoje).
3. **A sandbox Podman própria e o cluster kind saem da IDE.** Os cursos de contentores exigem o delonix instalado, ou
   correm no devcontainer; o setup do curso verifica-o e diz o que falta.
4. **O browser não avalia.** Sai a avaliação simulada e o JSON gerado dos cursos.
5. A IDE fica com a UI do Learning Track, a instalação dos cursos e o LSP (que corre no anfitrião: editar não precisa
   do contentor).

## O contrato

### O repositório do curso

```text
dxtutor-plugin.json            o manifesto (como hoje)
courses/<id>.toml              o curso, com os testes ocultos (como hoje)
support/…                      ficheiros de apoio (como hoje; deixam de ser embutidos)
.devcontainer/devcontainer.json  "build": { "dockerfile": "Containerfile" }
.devcontainer/Containerfile    a imagem do curso, com as bases fixadas por digest
```

O `Containerfile` instala as ferramentas do curso com versões fixadas e traz o avaliador:

```dockerfile
FROM ghcr.io/ngolacloud/dxtutor-grade:0.7.0@sha256:… AS grader
FROM docker.io/library/python:3.12-slim-bookworm@sha256:…
COPY --from=grader /dxtutor-grade /usr/local/bin/dxtutor-grade
USER 1000
```

**Porque uma fase com nome e não `COPY --from=<imagem>`:** o delonix 0.2.0 só conhece fases (ngolacloud/delonix#1080); a fase
constrói-se nos três runtimes, e a IDE recusa a outra forma.

**Porque `COPY --from` e não uma *devcontainer feature*:** o motor de devcontainers da IDE
(`src-tauri/src/devcontainer.rs`) só conhece `image` e `build.dockerfile`, não features. Um `COPY --from` fica fixado
por digest e funciona igual no podman, no docker, no delonix e no CLI `devcontainer`.

As dependências de um curso (crates, rodas pip, pacotes npm, imagens) passam a ser instaladas na imagem quando ela é
construída. O `[build] prepare` e a cache preparada (`course_cache`) deixam de ser precisos (F3): preparar o curso é
construir a imagem.

### O avaliador: `dxtutor-grade` (crate `tutor-grade`)

Lê um pedido no stdin e escreve um relatório no stdout, os dois em JSON (`tutor_core::grade`, protocolo 1):

```json
{"protocol":1,"step":"ch1-greet","language":"python","submission":{"kind":"code","code":"…"}}
{"protocol":1,"step":"p1","submission":{"kind":"files","files":{"src/app.py":"…"}}}
```

```json
{"protocol":1,"step":"ch1-greet","course":"python-basics","outcome":"passed",
 "correctness":{"passed":true,"summary":"…","raw":"…"},"grader":"dxtutor-grade 0.7.0"}
```

- `outcome` é `passed`, `failed` (os testes correram; `correctness.raw` diz o que falhou) ou `error` (não houve
  avaliação; `error.code` é um de `tutor_core::grade::codes`: `BAD_REQUEST`, `PROTOCOL`, `COURSE_INVALID`,
  `STEP_NOT_FOUND`, `NOT_A_CHALLENGE`, `NOT_A_PROJECT`, `LANGUAGE_UNSUPPORTED`, `COURSE_NOT_PREPARED`,
  `LIVE_UNAVAILABLE`, `EVAL`).
- Um lado que recebe outro número de protocolo recusa com `PROTOCOL` antes de ler o resto.
- **O relatório nunca traz a solução.** A IDE tem o curso instalado e só a mostra depois de os testes passarem: o
  contrato de honestidade continua do lado dela.
- A IDE recusa um relatório incoerente (`passed` com testes que falharam, `error` sem erro, …).
- Saída 0: avaliado (passou ou falhou). Saída 3: relatório de erro. Saída 2: argumentos errados, sem relatório.
- O avaliador procura o passo, constrói o `Phase` com os ficheiros de apoio e avalia-o com o mesmo motor de sempre
  (`tutor_eval::assess`/`assess_project`), com o motor `Host`: já está no contentor e nunca lança outro.

### A imagem do avaliador

`ghcr.io/ngolacloud/dxtutor-grade:<versão>` tem só o binário estático (musl, `FROM scratch`, `grader/Containerfile`),
para entrar em qualquer imagem de curso (Debian, Alpine, distroless). O `.github/workflows/grader-image.yml` compila-o,
constrói a imagem e prova-a em cada PR que lhe toca — numa imagem de curso (`grader/smoke/`) corrida com as opções
abaixo, a solução do curso de Python passa e o início falha — e publica-a numa tag `grader-v<versão>` (a versão do
crate; nunca `latest`, nunca substitui uma versão publicada), com a atestação da proveniência e o digest no resumo.
Só `linux/amd64` por agora.

Para o binário ser estático, o keychain do `tutor-protect` passou a uma feature (`keychain`, ligada por omissão):
o `tutor-eval` usa-o sem ela, e o avaliador nunca guarda um segredo.

### Como a IDE o corre (F2, hoje no crate `tutor-course-env`)

- `run --rm -i --network none` da imagem do devcontainer, e não um `exec` no devcontainer em uso: um `exec` não
  consegue desligar a rede, e o código do aluno não deve ter rede nem deixar nada para a avaliação seguinte.
- O curso montado **só de leitura** em `/dxtutor/course`. Nada da pasta do aluno é montado: os ficheiros entregues vão
  dentro do pedido.
- Raiz só de leitura (`--read-only`) com um `/tmp` em memória **executável** (`--tmpfs /tmp:rw,exec,nosuid`: o
  `--tmpfs` do docker é `noexec` por omissão, e os cursos que compilam correm o binário lá); limites de memória,
  processos e CPU, `--cap-drop=ALL`, `no-new-privileges`, utilizador sem root, e o tempo limite do lado da IDE
  (mata o contentor).
- O setup do curso é o «Prepare course» de sempre (`course_prepare_status`/`course_prepare`, tipo `container`):
  o runtime é o primeiro na PATH da shell de login (podman, docker, delonix; sem nenhum, a mensagem diz o que
  instalar), ou o da variável `DXTUTOR_COURSE_RUNTIME` (nome ou caminho; uma escolha que não existe é um erro, nunca
  se cai noutro); o comando é o `build` da imagem, a **única ida à rede**, aprovado no diálogo partilhado (com as imagens
  base listadas) e auditado antes e com o resultado; só corre se for o plano de agora.
- O `devcontainer.json` tem de ter `build.dockerfile` (e `build.context`, por omissão a pasta `.devcontainer`), os
  dois dentro do curso, e todas as imagens dos `FROM` e dos `COPY --from` fixadas por digest — senão o curso é
  recusado com o porquê. A etiqueta é `localhost/dxtutor-course-<curso>:<hash do contexto>`: um curso mudado é outra
  imagem e volta a pedir a preparação.
- Um relatório de outro passo, sem JSON ou incoerente nunca é uma nota; um relatório de erro chega à UI com o código
  do avaliador à frente (`COURSE_NOT_PREPARED` faz a UI oferecer a preparação).
- Provado com o podman 4.9.3 a 2026-11-28 (`a_real_runtime_prepares_and_grades_a_course` (`tutor-course-env`), só a
  pedido com `DXTUTOR_REAL_COURSE_ENV`): o curso de Python com o seu `.devcontainer/` e uma imagem local do avaliador
  — o build pelo plano aprovado, a solução passa e o início falha no contentor, com as opções acima.
- Provado também com o Docker 29.10 e o delonix 0.2.0 (2026-11-28, o mesmo teste com `DXTUTOR_COURSE_RUNTIME`; o
  avaliador copiado do contexto, porque a imagem dele ainda não está publicada). Medido dentro do contentor, igual nos
  dois: só `lo`, raiz e curso só de leitura, sem capacidades, `no-new-privileges`, seccomp, 512 processos, 2 CPU, 1 GB
  no `/tmp`. Diferenças: o `--tmpfs` do delonix recusa `exec`/`nosuid` (ngolacloud/delonix#1079; já é executável), por
  isso as opções são por runtime; sem memória, o delonix mata o contentor inteiro (saída 137, que a IDE explica) e o
  docker só o processo; sem o `--memory-swap` abaixo, o docker
  deixava usar mais 1 GB de swap.
- Provado com a imagem publicada e o `courses/python` tal como está no repositório (2026-11-28, Docker 29.10 e delonix
  0.2.0): o build descarrega o avaliador sem sessão no GHCR, a solução passa e o início falha. A atestação da imagem
  confere (`gh attestation verify`: a tag `grader-v0.7.0`, o commit e07a80f0). No Docker, a preparação e as duas
  avaliações levaram 1794 s com o disco saturado por outros trabalhos (≈65 % de espera de I/O), e no delonix 8 s (com a
  imagem do Python já descarregada): os 30 minutos do build são curtos para uma máquina assim.
- O que o `run` impõe, qualquer que seja a imagem: `--user 1000:1000` (nunca root), `--pull=never`, sem swap
  (`--memory-swap` igual à memória) e, no podman e no docker, `label=disable` (com o SELinux o contentor não leria a
  pasta do curso; `:z` mudaria as etiquetas dela no anfitrião).
- O build tem 30 minutos (`BUILD_TIMEOUT`); depois é morto com os filhos e auditado como falhado.
- A lista de imagens que o humano aprova só vale se a IDE as vir todas: as linhas continuadas juntam-se, contam também
  as de `RUN --mount=…,from=`, e um `Containerfile` com `# syntax=`, `# escape=`, `ONBUILD`, um heredoc, aspas ou `\` numa opção `--…`, um espaço que
  não é ASCII ou um `FROM` a meio de uma continuação, ou uma continuação sem espaço antes do `\`, é recusado. O que um `RUN` descarrega com a rede do build não se vê.
- Num curso com `.devcontainer/`, as dependências do `cargo` e do `pip` vêm na imagem: o avaliador não pede a cache preparada
  (`Course::dependencies_in_image`). O `[build]` continua no curso como declaração (o `.devcontainer/` instala as mesmas
  linhas, e um teste confere-o); as imagens de prática dos cursos de contentores e de cluster ficam lá, para a IDE as puxar
  e confirmar. Sem a IDE do outro lado, um passo que as usa responde `LIVE_UNAVAILABLE` (F4c).
- No tempo limite mata-se primeiro o cliente e só depois se remove o contentor, com novas tentativas: um daemon lento
  acabava de o criar depois do `rm` e deixava-o órfão (medido com o Docker e o disco ocupado).

### Provar o conteúdo de um curso (F3a)

`dxt plugin prepare <curso>` constrói a imagem (o mesmo comando que a IDE mostra) e `dxt plugin test <curso>` prova lá
cada passo: corre `dxtutor-grade --check` com as opções de uma avaliação e lê uma linha JSON por passo
(`tutor_core::grade::CheckLine`: o curso, cada passo, o fim). Um drill tem de correr; um desafio tem de passar com a
solução e falhar com o início. Sem a linha do fim a prova é um erro, nunca verde. `--grader <ficheiro>` monta outro
avaliador por cima do da imagem (para quem o desenvolve); o `--host`, que usava as ferramentas da máquina, saiu na F4c, e um
curso sem `.devcontainer/` é recusado pelos dois comandos. Precisa do
avaliador 0.8.0: o crate `tutor-grade` passou a ter versão própria.

O `.github/workflows/course-images.yml` faz isto em cada PR que toca num curso com `.devcontainer/` (ou no que o avalia),
com o Docker e com o Podman sem root.

### Dependências já compiladas na imagem (F3c)

Uma avaliação não tem rede, a raiz é só de leitura e o `/tmp` é pequeno: compilar o SQLite em cada passo não cabe no
tempo nem na memória. A imagem compila as dependências uma vez e diz onde ficaram: `DXTUTOR_CARGO_SEED` (uma pasta com
`Cargo.lock` e `target/`) ou `DXTUTOR_GO_SEED` (uma `GOCACHE`). O avaliador põe na pasta da avaliação ligações para esses
ficheiros (`tutor_eval::seed`); o que se escreve de novo fica na pasta, e o que a imagem traz nunca muda. Os ficheiros que
o cargo e o Go escrevem no sítio (cadeados, estado) nunca se ligam. Precisa do avaliador 0.8.1. Medido no CI: um cadeado
ligado só de leitura faz falhar todos os passos com dependências; e o `go mod tidy` de um passo pede os módulos dos testes
das dependências, por isso a imagem prepara cada módulo como um passo o usa.

### Pontos que ficam para a F3

- **Contentores de prática** (cursos de Docker, Podman e Kubernetes ao vivo) — decidido a 2026-11-28: correm no runtime
  da máquina do aluno (o delonix, se estiver instalado), conduzidos pela IDE; o código do aluno nunca recebe acesso ao
  motor, e o devcontainer nunca é privilegiado. Ensaio feito a 2026-11-30 (abaixo). O Kubernetes ao vivo usa o
  `delonix cluster create` (decidido a 2026-11-30), não o kind.
- **Odoo Enterprise** (feito na F3e): a cópia do aluno entra numa segunda montagem só de leitura, só num curso de módulos
  Odoo; nunca na imagem nem no repositório.

### Contentores de prática no motor da máquina (ensaio, 2026-11-30)

O avaliador continua no devcontainer, sem motor e sem rede. Os comandos de contentores de um passo (`[[run]]` do
`checks.toml`) atravessam o stdin e o stdout do próprio `dxtutor-grade`:

- **O protocolo.** O pedido traz `engine` (o runtime que a IDE oferece) e vai na PRIMEIRA linha do stdin, que fica
  aberto. Cada comando é uma linha `{"engineCall": {id, argv, files, images}}` no stdout (`files` = o contexto de uma
  construção, só ficheiros de texto, até 4 MiB; uma ligação simbólica recusa-a) e a resposta uma linha
  `EngineReply` no stdin (`ok`, `stdout`, `stderr`, `refused`, `timedOut`). O relatório final é a última linha.
  Um avaliador anterior lê o stdin até ao fim e nunca vê o motor; a IDE só o oferece aos cursos com imagens de
  prática (`tutor_core::grade::EngineCall`/`EngineReply`, `tutor_eval::engine_proxy`).
- **A IDE decide, não o pedido** (`tutor_course_env::practice`): lê outra vez cada comando pela gramática
  (`tutor_core::podcmd`) e cada Containerfile pela guarda (`tutor_core::containerfile::guard`) com as imagens do curso
  INSTALADO; as do pedido não contam. Traduz para o Docker ou o Podman com `--pull=never`, `--network=none` (ou o espaço
  de rede de um contentor da mesma corrida), `--cap-drop=ALL` + só as capacidades da gramática, `no-new-privileges`,
  512 MiB sem swap, 128 processos e um CPU; construções sem rede, 1 GiB, dois CPUs e `nproc` 512. Tudo leva o id da
  corrida no nome (`dx-<id>-web`, `localhost/dxtutor-<id>/app:latest`) e a etiqueta `io.dxtutor.practice=<id>`, e sai
  no fim, pela etiqueta e pelas tags.
- **As imagens da pessoa não se tocam.** As do curso confirmam-se no motor pelo digest antes de avaliar (em falta =
  `COURSE_NOT_PREPARED`, «Prepare course»); a IDE escreve-as pelo digest numa cópia do Containerfile
  (`FROM alpine:3.24.4` → `FROM docker.io/library/alpine:3.24.4@sha256:…`) e nos `run`, e nunca etiqueta, puxa ou
  apaga uma imagem que não criou. As saídas mostram ao aluno os nomes curtos.
- **Diferenças medidas** (Docker 29.10 com o BuildKit, Podman 4.9.3 sem root): o Docker não tem `healthcheck run` (a
  IDE lê o `Config.Healthcheck` do contentor e corre o teste por `exec`, com a resposta do Podman); o `docker build`
  não aceita `--cap-drop` nem limite de processos (os limites vão por `--resource memory=…`/`cpu-quota=…` e
  `--ulimit nproc`; os `RUN` correm sem rede); o Podman só guarda o `HEALTHCHECK` no formato Docker e, na máquina, o
  `run` leva `--health-interval=disable` (o passo corre o teste quando o pede).
- **Delonix 0.2.1: ainda não.** Três falhas impedem as mesmas garantias, abertas como issues: `--net container:` põe o
  contentor na rede do anfitrião (ngolacloud/delonix#1082), o `build` não tem `--network none` (#1083) e `exec -u` falha
  com `--cap-drop ALL` (#1084). O delonix entra quando estiverem fechadas.
- **Provado** (`crates/tutor-course-env/tests/practice_real.rs`, com `DXTUTOR_PRACTICE_RUNTIMES=docker,podman` e um
  `dxtutor-grade` estático): o passo `dk-p1-banner` do curso de Docker no Docker e no Podman da máquina — a solução
  passa (7 de 7 verificações, ≈3 s), o `CMD` em forma shell falha só na verificação do `Config.Cmd`, um `FROM debian:13`
  é recusado pela guarda da IDE sem correr nada — e nada da corrida fica no motor.
- **Os cursos de Docker e de Podman 2.0.0** (migração, 2026-11-30): cada um tem `.devcontainer/` (o avaliador e um
  Alpine fixado) e o `[build] dependencies` das imagens base passa a ser o das imagens de PRÁTICA
  (`CourseEnv.practice`, `practice_of`): o plano do «Prepare course» acrescenta um `<runtime> pull <imagem@digest>` por
  imagem a seguir à construção do devcontainer (o mesmo diálogo e a mesma auditoria), e a imagem só conta como pronta
  com todas presentes. Um curso com imagens de prática no Delonix recusa com o motivo (`practice_unsupported`). O
  `dxt plugin test` corre o `dxtutor-grade --check --engine <runtime>` e responde às chamadas pela mesma
  `Practice`. As diferenças que sobraram ficaram na IDE, não nos cursos: o Docker corre os contentores destacados com
  `--health-interval=1s` e espera pelo `healthy` (o `State.Health` do `inspect` é o do daemon); o `image inspect`
  leva o health check nos dois sítios (`Config.Healthcheck` e `Healthcheck`); o `podman build` recebe o
  `--ignorefile` do contexto (o Containerfile fixado vive fora dele). A verificação da cache aceita as duas saídas
  (`--> Using cache` do Buildah, `#N CACHED` do BuildKit). O ficheiro de exclusões do contexto vai explícito (o
  Containerfile fixado vive fora dele): `--ignorefile` no Buildah, `<ficheiro>.dockerignore` ao lado dele no BuildKit,
  que não lê o `.containerignore`. No Podman, um Containerfile com `ARG` (ou `--build-arg`) constrói sem a cache (o
  Buildah 1.33 reutiliza um `ENV`/`LABEL` velho); a regra não guarda estado, porque no `--check` uma só corrida serve
  todos os passos. **O curso de Podman só corre no Podman** (`CourseEnv.practice_runtimes`: as verificações escrevem
  `podman …`): a unidade 9 avalia que o formato OCI deita fora o `HEALTHCHECK`, e o BuildKit guarda-o sempre; noutro
  motor, a IDE recusa com o motivo antes de construir. O de Docker corre nos dois.
- **Publicado** (2026-12-01): o avaliador 0.10.0 (`ghcr.io/ngolacloud/dxtutor-grade:0.10.0@sha256:ed8b691f…`, atestado),
  fixado nos dois `.devcontainer/`; os cursos de Docker e de Podman republicados em 2.0.0.
- **Kubernetes ao vivo** (2026-12-01): o curso de Kubernetes 2.0.0 tem o seu `.devcontainer/` (kubectl v1.36.4
  conferido pelo SHA-256 da release, para o `kubectl kustomize` das unidades 1–11) e os passos ao vivo (12–18) correm
  no cluster de prática que a IDE mantém com o delonix da máquina (`tutor_course_env::cluster`). O avaliador
  (≥ 0.11.0) pede cada `kubectl` à IDE pelo mesmo canal (`EngineCall.namespace`; `tutor_eval::engine_proxy::
  ProxyCluster`); a IDE decide-o (`livecheck::cluster_call`: só a arrumação dos namespaces que a corrida criou e a
  gramática dos `[[live]]`), volta a verificar o manifesto de um `apply` com as imagens do curso INSTALADO, e corre-o
  com o seu kubeconfig e contexto. O estado do cluster é da IDE (`<dados>/dxtutor/practice-cluster`: o
  `DELONIX_ROOT`, o kubeconfig, a `HOME` do kubectl): o `~/.kube/config` nunca é tocado. «Prepare course» puxa o nó e
  as imagens dos passos pela tag para esse armazenamento e confere o digest (o delonix 0.2 não carrega uma imagem
  puxada pelo digest: ngolacloud/delonix#1081); a avaliação nunca puxa. O cluster nasce na primeira avaliação ao vivo
  (≈4 min), pára ao fim de 20 min sem uso (recomeça com o `cluster start` em ≈10 s, mas a API só responde depois: 1–3 min com a máquina carregada; a IDE espera pelo `/readyz`) e só sai com «Delete cluster». Sem delonix ou kubectl,
  os passos ao vivo respondem `LIVE_UNAVAILABLE` (saltados no `--check`) e os outros avaliam-se. Desde a F4a a IDE já não
  tem o caminho do kind: um curso sem devcontainer pede para ser actualizado.
- **Kubernetes ao vivo num Mac** (2026-12-28): o `delonix` do macOS leva os comandos a uma máquina Linux e lê o `DELONIX_ROOT`
  como o sítio dessa máquina; com o do cluster respondia `no such machine "default" on this host`, e o cluster nunca se criava. A
  IDE corre agora o motor dentro da máquina da pessoa (`delonix machine ssh`), com o armazenamento e o kubeconfig numa pasta só do
  cluster (`~/.local/share/dxtutor-practice` de lá), os `sbin` no PATH e um cgroup delegado, e copia o kubeconfig para a pasta
  dela. A máquina tem de existir e estar ligada (`delonix machine init`/`start`): a IDE não a cria nem a arranca, diz o que falta.
  Provado num Mac (Delonix 0.2.1) só com este código: preparar (65 s), criar (208 s), os sete projectos ao vivo com a
  solução a passar e o código inicial a falhar, parar por falta de uso, recomeçar (33 s) e apagar.
- **Publicado** (2026-12-01): o avaliador 0.11.0 (`ghcr.io/ngolacloud/dxtutor-grade:0.11.0@sha256:cdd5ef23…`, atestado),
  fixado no `.devcontainer/` do curso de Kubernetes; o curso republicado em 2.0.0.

## Fases

| Fase | O quê | Estado |
|---|---|---|
| F1 | Este ADR; o contrato (`tutor_core::grade`); o avaliador `dxtutor-grade` (`crates/tutor-grade`); `tutor_plugins::load_dir` (ler um curso de uma pasta com erros explícitos) | feito |
| F2 | A imagem do avaliador (`grader/`, `grader-image.yml`); na IDE, `src-tauri/src/course_env.rs`: um curso instalado com `.devcontainer/` prepara-se construindo a imagem (o «Prepare course» de sempre, tipo `container`, com o diálogo e a auditoria) e avalia-se no contentor (`submit_step`); os outros seguem o caminho antigo. O curso de Python 2.0.0 traz o seu `.devcontainer/` com a imagem publicada | feito |
| F3a | O crate `tutor-course-env` (partilhado pela IDE e pelo `dxt`), o `dxtutor-grade --check` e o `dxt plugin prepare`/`test` no devcontainer; o CI que prova cada curso | feito |
| F3b | TypeScript, SQL, C++, Java, C#, Kotlin e Swift no seu devcontainer (2.0.0), com o avaliador 0.8.0 publicado | feito, republicado a 2026-11-29 |
| F3c | Go e Rust no seu devcontainer (2.0.0), com as dependências já compiladas na imagem (`tutor_eval::seed`, avaliador 0.8.1; o Rust 2.1.0 precisa do 0.9.0, que corre os programas das lições) | feito, republicado a 2026-11-29 (o Rust já vai na 2.9.0, publicada) |
| F3d | Dxjs, Django, Seiva e Delonix (só ficheiros) no seu devcontainer (2.0.0); Django e Seiva precisam do avaliador 0.8.2 | feito, republicado a 2026-11-29 |
| F3e | Odoo 18, 19 e 20 no seu devcontainer (2.0.0): PostgreSQL e Odoo como processos do contentor, com a memória que o curso pede (`hostRequirements.memory`, até 4 GB) e os addons Enterprise do aluno montados só de leitura (avaliador 0.9.1) | feito, republicado (o `.devcontainer/` publicado usa o avaliador 0.9.1) |
| F3 | Os outros cursos migrados (devcontainer + dependências na imagem) e republicados com versão major nova; o `dxt plugin test` a correr no devcontainer, o que serve de CI aos repositórios dos cursos | feito — nas F3a–F3e acima |
| F4a | A IDE deixa de avaliar fora do contentor: `study.rs` só conhece cursos instalados (`all_courses` = plugins), `submit_step` e `learn_run` só correm no contentor do curso (um curso sem `.devcontainer/` dá `COURSE_NEEDS_UPDATE` e a UI oferece «Update the course»), o «Prepare course» é só o build da imagem e o cluster de prática só o Delonix. Saem o comando `submit` (356 comandos), o JSON da UI (`ui-app/src/content/courses/`), o `sync-ui-courses.py` e a avaliação simulada no browser; um cartão oficial por instalar diz «Install» (instala o plugin oficial pelo id). Os testes da UI usam o DTO real de duas unidades do Rust (`ui-app/tests/fixtures/learn/rust-course.json`, verificado contra o backend) | feito |
| F4c | Apagar o que já nenhum caminho usa: os `include_str!` e o `builtin_courses`/`load_course` do `tutor-core` (os testes lêem `courses/` do disco: `course::repo_courses`), o `builtin` do `Store::install` e do `Taken` (só os plugins instalados ocupam ids), o sandbox Podman (`sandbox`, `container_check`), o cluster kind (`kindbox`), a cache preparada na máquina (`course_cache`; fica o `course_build`: o tempo limite e as dependências compiladas na imagem) e o `odoo_check::run` (fica o `run_local`), o `dxt plugin test --host`/`--keep-cluster` e o `dxt plugin prepare` sem `.devcontainer/`. O avaliador sem a IDE responde `LIVE_UNAVAILABLE` num passo de contentores ou ao vivo (antes `COURSE_NOT_PREPARED`). A fixture de projecto prova-se pelo `dxtutor-grade --check` (`tutor-grade/tests/project_fixture.rs`). Os runners por linguagem (`runner`, `go_runner`, `js_runner`, `tool_runner`, os descritores do `plugin.rs`) ficam no `tutor-eval`: são o motor do `dxtutor-grade` dentro da imagem | feito |

Até à F4a, as regras de procura do passo viviam em dois sítios: `tutor_grade::grade` e o `study::grade_in` da IDE. A F4a
apagou o segundo: a IDE só localiza o passo (`study::located`) e o avaliador da imagem decide o resto.

## Consequências

- **A favor:** a IDE deixa de carregar toolchains e runtimes de cada curso; um curso avalia-se igual em qualquer
  máquina e no CI do seu repositório; uma tecnologia nova num curso é uma linha no `Containerfile`, não código na IDE;
  o código do aluno corre sem rede num contentor descartável.
- **Contra:** sem runtime de contentores não há avaliação (o setup diz o que instalar); a primeira preparação de um
  curso descarrega a imagem (centenas de MB); o browser deixa de avaliar.
