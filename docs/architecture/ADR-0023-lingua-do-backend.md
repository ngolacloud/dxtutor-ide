# ADR-0023 — O texto que nasce no Rust sai na língua da interface

- **Estado:** aceite (2026-12-31); T1 a T7 feitas, T8 em PR
- **Data:** 2026-12-31
- **Decisor:** responsável do projecto
- **Relacionado:** ADR-0011 (os textos da página em catálogos), `docs/areas/ui-shell.md` («Textos por chave»),
  `ui-app/src/app/i18n.ts`, `crates/tutor-agent/src/context.rs` (`ReplyLang`)

## Contexto

O dono pediu o inglês por omissão na IDE e na documentação, com o português de Angola completo. A página já o faz: os textos vêm
de catálogos `en`/`ptAO`. O que nasce no Rust não: com a interface em inglês, um erro, um aviso do turno ou a razão de uma
aprovação aparecem em português.

Contagem de 2026-12-31 na `develop` (`76975646`): 1114 literais fora de testes têm acentos, «» ou palavras portuguesas. A
separação foi feita por ficheiro e serve para dimensionar o trabalho; cada fatia confirma a sua lista.

| O que são | Literais (aprox.) | O que se faz |
|---|---|---|
| Lidos pela pessoa: turno e sessão | 220 | tratar |
| Lidos pela pessoa: Project, worktrees, autonomia, papéis | 215 | tratar |
| Lidos pela pessoa: correr, testes, cursos, git, LSP | 100 | tratar |
| Lidos pela pessoa: razões das permissões | 50 | tratar |
| Lidos pela pessoa: `tutor-tui` e `tutor-cli` | 45 | fora (não é a IDE) |
| Só para o modelo: prompts, descrições e respostas das ferramentas | 260 | não mudar |
| Já em inglês (só têm «»), endereços, dados, pânicos | 230 | não mudar |

Três factos condicionam a solução:

- **Há código que lê o texto português.** O relatório do Project conta uma falha dos testes quando a nota da actividade começa por
  «os testes falharam» (`tutor-board`, `project/reports.rs`), e a medição do Co-Dev (`evals/`) procura «sem sandbox» num aviso
  (`src-tauri/src/eval.rs`). A página já traduz três razões por expressão regular
  (`reviewReason`, em `agent-chat.ts`). Traduzir sem tratar isto estraga as métricas sem erro nenhum.
- **O registo de actividade fica gravado** e viaja no ficheiro do quadro, que a equipa partilha. Se for gravado como frase, fica
  para sempre na língua de quem a escreveu.
- **Quase todos os comandos devolvem o erro como `String`**, e a mesma frase vai para a página, a auditoria, o agente sem janela e,
  às vezes, o modelo.

## Decisão

A regra: **o que se diz no momento traduz-se no Rust; o que fica gravado guarda-se como código e parâmetros.**

1. **O que se diz no momento** (erros, avisos do turno, razões das aprovações): catálogos no Rust, um por área, com `en` e `ptAO`
   lado a lado. Um crate pequeno, `tutor-text`, dá a macro do catálogo e a língua actual, que nasce `en`. A página diz a língua ao
   arrancar, num comando novo (`ui_language_set`); mudar de língua já recarrega a interface. Os erros continuam a ser `String`, por isso
   nenhum comando muda de assinatura.
2. **O que fica gravado** (a actividade do Project): grava-se um código e os parâmetros, e o texto faz-se ao ler, na língua da
   interface. Uma nota antiga, sem código, mostra-se como foi escrita. Os relatórios passam a ler o código e continuam a
   reconhecer as notas antigas.
   *Ajuste da T4:* a proposta punha estes textos nos catálogos da página. Ficam no Rust (`tutor_board::project::said`), porque
   as mesmas frases também são o erro de uma mudança recusada, o aviso do turno e o que o agente lê: na página seriam uma
   segunda cópia. A página recebe a nota já na língua certa e não muda.
3. **O que só o modelo lê** não muda: alterar um prompt ou a resposta de uma ferramenta muda o comportamento do agente e pede uma medição.
   Quando a mesma frase vai aos dois, segue a língua da interface.
4. **Código nenhum decide pelo texto.** Onde hoje se compara uma frase, passa a haver um código.
   *Na T5:* o que falta a uma issue para Ready é um `Lack` (código, o que está em causa e a frase). A página, o planeador e o
   `project.start` decidem pelo código. O que a validação do `/backlog` e do `/spec` diz ao modelo para se corrigir fica em inglês,
   e o motivo de uma linha da auditoria também, como o resto da linha: é um registo, não uma frase para o ecrã.
   *Na T6:* o mesmo vale para o que uma revisão ou o registo da autonomia guardam (a página diz o código deles na língua certa e
   mostra o pormenor como foi gravado) e para quem agiu («Co-Dev (autonomy)»). Saber que um servidor MCP pede início de sessão
   deixou de depender da frase do erro. O que só o agente da conta lê (as recusas do ACP, a nota sobre a shell dele) fica em inglês.

### Porque não código e parâmetros em tudo

É o mais puro e foi a primeira ideia. Obriga a mudar o tipo do erro em centenas de comandos, e o agente sem janela, a auditoria e o
modelo continuam a precisar de uma frase no Rust: ficavam duas cópias de cada texto, uma em cada lado. Só compensa onde o texto
sobrevive ao momento.

## Fatias

Uma por PR. Cada uma leva um teste que falha se um texto do catálogo não tiver as duas línguas ou os mesmos parâmetros, e outro que corre
o fluxo em inglês e não encontra português.

| Id | O quê | Estado |
|---|---|---|
| T1 | `/plan`, `/revert`, `/resume` e `/commands`; não depende desta decisão | **feita** (#703) |
| T2 | O `tutor-text`, a língua dada pela página, e a primeira área: as razões das permissões (`permissions/`, `hunk_gate.rs`), com o fim do `reviewReason` | **feita** (#705) |
| T3 | Os avisos e os erros da sessão e do turno (`codev_agent*`, `agent.rs`, `checkpoint.rs`), com os do provedor e do ficheiro da sessão | **feita** (#708) |
| T4 | A actividade do Project em código e parâmetros, os relatórios a lerem o código, e as recusas das regras do fluxo (WIP, um passo, DoR, DoD, teste primeiro, capacidade), que são as mesmas frases | **feita** (#712) |
| T5 | Os outros erros do Project (`tutor-board`, `board*.rs`, os testes de uma issue), o que falta para Ready em código (`project/lack.rs`), as recusas por papel (`roles.rs`) e as regras do arquitecto (`conformance.rs`, `arch_rules.rs`) | **feita** (#715) |
| T6 | Worktrees (com as regras em `gitwork/codev.rs`, `setup.rs` e `resources.rs`), autonomia, revisão, pull request, análise de segurança, MCP, plugins, hooks, agentes da conta e agendados | **feita** (#716) |
| T7 | O que estava em português no git, em correr e medir código, nos cursos (com a língua dada ao avaliador no contentor), nas dicas, nos servidores de linguagem, no PairCode e na porta guiada; o git, a integração, o push e o `gh` também em português | **feita** (#719) |
| T8 | Uma porta no `arch:check`: um literal português novo no Rust fora dos catálogos e da lista do modelo reprova; a lista só encolhe | em PR |

*Na T7:* o avaliador dos cursos corre num contentor e recebe a língua em `DXTUTOR_LANG`; as imagens já publicadas ignoram-na e
continuam a dar o resumo em português até levarem um avaliador novo. A dica do tutor é texto para o ecrã, por isso o pedido ao modelo
diz a língua da resposta. O código `published:` fica antes dos dois pontos, porque a página decide por ele. O que só existia em
inglês noutras áreas (o RUN, a preparação dos cursos, o registo dos servidores de linguagem, o Ops) continua em inglês nas duas línguas.

*Na T8:* a porta é o A13 do `arch:check` (`scripts/rust-pt.sh`, em `awk`, sem compilar). Um texto é português com um acento, ou
quando tem mais palavras portuguesas do que inglesas: o inventário da T1 não via frases como «foi terminado». A lista
(`scripts/rust-pt-allow.txt`) separa os ficheiros que só falam com o modelo, sem número, dos outros, com o número exacto. Os
limites: uma palavra só, sem acentos, não se apanha; nos ficheiros sem número, um texto novo para a pessoa passa.

## Âmbito

Fora: os prompts do modelo, a `tutor-tui` e a `tutor-cli`, os registos internos e as notas de actividade já gravadas.

## Riscos

- **Testes que comparam frases portuguesas.** Passam a comparar o inglês, a língua por omissão, na fatia que muda o texto.
- **A língua actual é uma só por processo.** Chega, porque a IDE tem uma interface; os testes recebem a língua por argumento.
- **Uma versão antiga da app lê um quadro com notas em código.** A nota leva também a frase em inglês, que a versão antiga mostra.
