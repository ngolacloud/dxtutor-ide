# ADR-0021 — Uma equipa de Co-Devs que fecha o backlog, com um revisor que encontra defeitos

- **Estado:** em curso (2026-12-31); aceite pelo dono em 2026-12-31
- **Data:** 2026-12-31
- **Decisor:** responsável do projecto
- **Relacionado:** `docs/areas/multi-codev.md` (fases 1 a 5), `docs/areas/harness.md`, `docs/areas/security.md` (S3, S4),
  ADR-0010 (o revisor na conta da pessoa), `src-tauri/src/codev_review/`, `src-tauri/src/codev_autonomy.rs`

## Contexto

O dono (2026-12-31) quer vários Co-Devs a trabalhar em paralelo para fechar o backlog, de forma orquestrada, autónoma e
combinada. No fim de cada tarefa o trabalho passa para um «Co-Dev revisor», que faz a revisão fina do código, identifica
bugs, lacunas e outros problemas de engenharia, abre issues e reprova a integração. Um humano liga e desliga o revisor.

O levantamento do mesmo dia, no código:

- **Já existe:** o plano paralelo da sprint (1 a 8 Co-Devs), uma sessão e uma worktree por issue, as reservas de ficheiros,
  a porta de integração com três condições e a autonomia delegada, com pausa geral.
- **Falta:** quem arranque as issues do plano (é só de leitura); um revisor que procure defeitos (julgava só os critérios e
  a segurança); issues a partir do que ele encontra; a devolução ao Co-Dev (uma reprovação pára e espera por uma pessoa);
  um interruptor do revisor; mensagens entre Co-Devs; sub-agentes que corram testes.
- **Face ao Claude Code:** as equipas dele têm uma lista comum de tarefas e mensagens entre agentes, e a revisão dele procura
  defeitos mas não bloqueia o merge por si só. A porta do dxtutor bloqueia. As duas metades juntas são este ADR.

## Decisão

1. **O revisor procura defeitos, além de julgar os critérios.** Lê as funções mudadas e quem as chama, e devolve `findings`:
   gravidade, tipo (`bug`, `gap`, `test`, `design`), ficheiro e linhas do candidato, o que está errado e o cenário em que
   falha. Um `high` fecha a porta mesmo com todos os critérios cumpridos.
2. **O que ele encontra tem destino.** Os graves voltam ao Co-Dev da issue, com o texto do achado, no máximo 2 voltas;
   depois a issue fica bloqueada e espera por uma pessoa. Os outros viram issues do Project, ligadas à de origem e sem
   duplicados (a mesma chave de achado nunca abre duas).
3. **Só um humano liga e desliga o revisor**, por projecto e por sprint, com registo de auditoria. Desligado, a segunda
   condição da porta passa a ser a revisão de uma pessoa, registada com o nome dela. A porta nunca fica sem revisor.
4. **Um orquestrador arranca o plano da sprint.** Com uma delegação para isso, abre as sessões da onda, passa à issue seguinte
   quando uma acaba, e respeita as dependências, as reservas, um orçamento e a pausa.
5. **A autonomia passa a poder fazer commit** (muda a regra da fase 5, «a autonomia nunca faz commit»). Só com a acção
   `commit` delegada, só na worktree da issue e no ramo dela, só depois da análise de segredos ESTRITA (um achado pára e
   espera por uma pessoa) e com auditoria antes e com o resultado. Nunca no ramo por omissão. Uma delegação de antes desta
   mudança não ganha a acção.
6. **Os Co-Devs combinam-se.** Mensagens curtas entre as sessões da mesma sprint (um contrato que mudou, um ficheiro que o
   outro tem), tratadas como dados e nunca como ordens da pessoa; e sub-agentes que correm testes na sandbox.
7. **Depois do pull request,** o Co-Dev vê o CI e os comentários do PR que abriu e propõe a correcção no ramo dele.

**O que não muda:** a aprovação funcional é sempre de uma pessoa; a autonomia nunca salta a porta, nunca aceita um risco e
nunca faz merge de um PR; nenhum `push --force`.

## Âmbito

**Dentro:** as seis fatias abaixo, no Project e no Co-Dev v2 da app desktop.

**Fora:** mais eventos de hook e plugins com hooks e MCP (não travam este ciclo); workflows com guião; agentes externos em
terminais como membros da equipa; a revisão de PRs no CI (`agent review`, H6b), que continua aconselhadora.

## Fatias

| Id | O quê | Testes automáticos | Auto-teste na app | e2e | Ao vivo (dono) | Estado |
|---|---|---|---|---|---|---|
| R1 | O revisor fino: a lista `findings` verificada, um grave fecha a porta e pára a autonomia, o painel e o PR mostram-na | `cargo test -p tutor-board` (185 na biblioteca), `cargo test -p dxtutor-ide --lib` (556), `ui:test` 2857/2857, `arch:check`; nenhum golden mudou | passo `reviewFindings` PASS (2026-12-31, macOS): o revisor falso esquece a lista e é-lhe devolvida; o bug grave fecha a porta, o painel mostra-o e «Integrate» é recusado no Rust; corrigido, um médio não bloqueia | não se aplica: o painel só existe na app desktop | uma revisão real com o Claude: uma issue com um bug plantado e uma sem ele | feita (#702, 2026-12-31); falta a prova ao vivo |
| R2 | Issues e devolução: os graves voltam ao Co-Dev (≤ 2 voltas), os outros viram issues ligadas, sem duplicados | `cargo test -p tutor-board` (188 na biblioteca), `-p tutor-agent` (302), `-p dxtutor-ide --lib` (560), `ui:test` 2867/2867, `arch:check`; nenhum golden mudou | passo `reviewFindings` PASS (2026-12-31, macOS): o grave volta ao Co-Dev uma vez e fica no pedido seguinte; o botão do painel abre uma issue para o médio, e pedida outra vez não abre outra | não se aplica ao painel, que só existe na app desktop; `multi-codev` corrido pelas sessões | a volta completa com o Claude: devolver, corrigir, rever outra vez | feita (#709, 2026-12-31); falta a prova ao vivo |
| R3 | O interruptor do revisor por projecto e sprint, e a revisão de uma pessoa no lugar dele | `cargo test -p tutor-board` (202 na biblioteca), `-p dxtutor-ide --lib` (571), `ui:test` 2882/2882, `arch:check`; nenhum golden mudou | passo `reviewerSwitch` PASS (2026-12-31, macOS): desligar sem motivo é recusado; desligado, nenhum modelo corre e a porta espera; a aprovação dada no painel abre-a; ligado outra vez, deixa de contar | não se aplica: o painel só existe na app desktop | não se aplica: não precisa de conta, crédito nem hardware | em revisão (ramo `feat/r3-interruptor-do-revisor`) |
| R4 | O orquestrador da sprint, o commit delegado, o orçamento e um limite de acções por hora que sirva 8 Co-Devs (hoje 6 por projecto) | | | | uma sprint pequena com 2 Co-Devs e um orçamento | por fazer |
| R5 | Mensagens entre Co-Devs e sub-agentes que correm testes na sandbox | | | | | por fazer |
| R6 | O PR que o Co-Dev abriu: CI e comentários, com a correcção proposta | | | | um PR real com o CI a falhar | por fazer |

## O que a R1 decide

- **Um defeito grave tem de se poder contar:** `high` só para um `bug` ou um `gap`, e com o cenário (a entrada ou o estado, e o
  resultado errado). Falta de um teste ou um problema de desenho nunca bloqueia sozinho; se faz algo falhar, é um bug.
- **O sítio é verificado no candidato,** como a evidência: um ficheiro ou linhas que não existem voltam ao revisor.
- **Esquecer não é «nada encontrado»:** sem a lista, o veredicto volta-lhe. Um veredicto de antes da R1 lê-se sem ela
  (`None`), não fecha a porta, e o painel diz que ninguém procurou.
- **Sem comando novo nem migração:** os achados vão no JSON do veredicto (`integration_reviews.verdict`).
- **Gasta mais:** o esforço do revisor passou de médio a alto e o limite de 24 para 40 passos, porque tem de ler quem chama o
  código mudado. Quanto custa mede-se na prova ao vivo.

## O que a R2 decide

- **Uma acção delegável nova, `follow`,** e dois botões para uma pessoa. As delegações que já existem não a ganham.
- **Uma volta é uma revisão:** a mesma revisão não devolve duas vezes, e só devolve com o ramo onde foi revisto. À terceira
  a issue fica bloqueada; quem a desbloqueia recomeça a conta.
- **O mesmo achado reconhece-se pelo tipo, pelo ficheiro e pelas palavras,** não pelas linhas, que mudam com a correcção. Um
  modelo não se repete à letra: com 60% das palavras em comum (e pelo menos 4) é o mesmo. O risco é juntar dois achados
  parecidos; o painel diz a issue de cada um.
- **As issues abertas não estão Ready** nem têm critérios: uma pessoa decide se valem o trabalho.
- **Os achados de segurança do revisor seguem o mesmo caminho.** Os da análise automática (S4) não: ou se corrigem, ou uma
  pessoa aceita o risco.
- **Limites que ficam:** a volta autónoma precisa da sessão da issue aberta na janela, e depois da correcção espera pelo
  commit de uma pessoa, até à R4 delegar o commit. Um critério não cumprido, sem achado grave, continua a parar.

## O que a R3 decide

- **A escolha da sprint ganha à do projecto,** nos dois sentidos: um projecto sem revisor pode ligá-lo numa sprint. Sem
  escolha, está ligado.
- **Com pessoas no `team.json`,** liga e desliga um Product Owner ou um Tech Lead, com motivo para desligar; quem revê é um
  Developer, Tech Lead ou Arquitecto, nunca o responsável da issue. Sem pessoas, é quem está ao teclado, como no resto.
- **A pessoa revê um commit, não uma issue:** as verificações correm na mesma, e a revisão dela cai com uma ponta ou um
  critério que mude, como a do revisor.
- **Uma revisão só conta para o modo em que foi pedida.** Mudar o interruptor depois obriga a pedi-la outra vez: um veredicto
  do modelo não vale por uma pessoa, nem o contrário.
- **A autonomia espera.** Não desliga o revisor nem revê no lugar de alguém; depois da aprovação da pessoa, segue pela porta.
- **Limites que ficam:** a escolha é desta máquina e não vai no `.dxtutor/board.json`; uma alteração não aprovada não volta
  sozinha ao Co-Dev; e o autor dos commits não se compara com quem revê, só o responsável da issue.

## Validação ao vivo (dono)

- [ ] **R1** (gasta crédito): numa issue com um bug plantado que os testes não apanham, pedir a revisão. O revisor deve
  apontar o ficheiro e as linhas, com um cenário verdadeiro, e «Integrate» fica desligado. Numa issue igual sem o bug, nenhum
  achado grave. Escrever a data, o modelo, os tokens e os falsos positivos.

- [ ] **R2** (gasta crédito): na mesma issue, «Return to the Co-Dev» com a sessão aberta. O Co-Dev deve corrigir o bug com um
  teste e acabar a issue; a revisão seguinte não o encontra. Escrever a data, o modelo e os tokens.

## Riscos

- **Um falso positivo grave pára uma integração.** O pedido ao revisor manda-o tentar provar que está errado antes de dizer
  `high`, e pedir a revisão outra vez dá um veredicto novo. Se a prova ao vivo mostrar que não chega, entra uma segunda
  leitura independente só para os graves.
- **Duas sessões em ciclo** (corrige, reprova, corrige): por isso o máximo de 2 voltas da R2.
- **O custo cresce com o número de Co-Devs:** o orçamento da R4 é obrigatório na delegação, não uma opção.
- **Uma instrução escondida no código revisto** pode pedir ao revisor que aprove: ele só lê, a evidência é verificada, e as
  verificações e a aprovação funcional não dependem dele.
