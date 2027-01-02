# Decisões de arquitectura (ADR) do dxtutor-ide

Este ficheiro é o índice dos ADR e a regra de quando um está **pronto**. Trabalha-se um ADR com a skill
`/adr <número>` (ou `/adr` sem número: a primeira linha da fila) — `.claude/skills/adr/SKILL.md`.

**O que falta, por ordem, está em [PENDENTES.md](PENDENTES.md):** o que se pode começar já, o que espera pelo dono, o que só
se prova ao vivo e o que está travado por terceiros.

## O que é «pronto» (decisão do dono, 2026-12-16)

Uma fatia só fica feita, e um ADR só fecha, com as QUATRO provas escritas na tabela de fatias do próprio ADR:

1. **Testes automáticos** — `npm run ui:build`, `npm run ui:test`, `npm run arch:check` e os `cargo test` dos crates
   que a fatia toca, verdes; nenhum golden mudado (um golden só muda com decisão do dono, registada).
2. **A app real, fora do ecrã** — um passo do auto-teste (`platform/desktop/selftest.ts`, corrido com
   `xvfb-run -a sh scripts/selftest.sh`, sem `WAYLAND_DISPLAY` e com `GDK_BACKEND=x11`) que prova a fatia na app
   construída. O passo FICA no código (não é um passo temporário que se tira depois).
3. **e2e** — quando a fatia muda a interface: um teste Playwright (`ui-app/e2e/`, corrido com `CI=1`).
4. **Ao vivo, pelo dono** — só quando a prova precisa de uma conta, de crédito de modelos ou de hardware que a máquina
   de desenvolvimento não tem: uma checklist no ADR, corrida pelo dono (ou com o OK dele, com limites), e o resultado
   escrito com a data.

Uma prova que não se aplica diz-se («não se aplica: só Rust, sem UI»); nunca se deixa vazia. Uma prova que falhou
fica escrita com o que falhou até ser corrigida.

## Estado

| ADR | Título | Estado |
|---|---|---|
| [0001](ADR-0001-ui-app-oficial.md) | A UI oficial é `ui-app/` | histórico (fechado) |
| [0002](ADR-0002-codev-clean-architecture.md) | Clean Architecture do Co-Dev | histórico (fechado) |
| [0003](ADR-0003-codev-harness-v2.md) | Harness v2 do Co-Dev | histórico (fechado a 2026-12-16; a validação ao vivo passou para o ADR-0010) |
| [0004](ADR-0004-ui-app-clean-architecture.md) | Clean Architecture da ui-app | histórico (fechado a 2026-12-16; o que falta passou para o ADR-0011) |
| [0005](ADR-0005-learning-track-plugins.md) | Learning Track em plugins | histórico (fechado) |
| [0006](ADR-0006-ide-real.md) | IDE real, sem demonstrações | histórico (fechado) |
| [0007](ADR-0007-studio-arquitectura-sistema.md) | Studio de arquitectura de sistema | histórico (fechado) |
| [0008](ADR-0008-cursos-no-devcontainer.md) | Cursos no devcontainer | histórico (fechado) |
| [0009](ADR-0009-harness-do-projecto.md) | O harness do projecto: `/adr`, verificação, lições | **pronto** (2026-12-17) |
| [0010](ADR-0010-ia-pela-conta-da-pessoa.md) | A IA pela conta da pessoa (ACP) e a validação ao vivo do Co-Dev | **em curso** |
| [0011](ADR-0011-fecho-da-ui-limpa.md) | O fecho da UI limpa | **em curso** |
| [0012](ADR-0012-backend-limpo.md) | O backend limpo | **em curso** |
| [0013](ADR-0013-seguranca-residual.md) | A segurança que falta | **em curso** |
| [0014](ADR-0014-project-backlog-colaboracao.md) | Project, backlog e colaboração | **em curso** |
| [0015](ADR-0015-platform-sre.md) | Platform, DevOps e SRE | **em curso** |
| [0016](ADR-0016-depurador-python-go.md) | O depurador para Python e Go | **em curso** (D1–D3 feitas em 2026-12-23, com a L5 do 0020) |
| [0017](ADR-0017-codev-abre-o-projecto.md) | O Co-Dev abre a pasta do projecto sozinho e a conversa continua | **pronto** (2026-12-21; passou à frente: o Co-Dev parava sem pasta aberta) |
| [0018](ADR-0018-lacunas-da-ui.md) | As funcionalidades que o levantamento da UI deixou por fazer | proposto (2026-12-21) |
| [0019](ADR-0019-cursos-em-licoes.md) | Os cursos que faltam em lições interactivas | aceite (2026-12-25); todos os cursos em lições e publicados na 2.1.0 (2026-12-30); as lições 12 a 18 do Kubernetes pedem a app 0.10.0 |
| [0020](ADR-0020-codev-conduz-o-f5.md) | O Co-Dev conduz o depurador do F5 (a sessão que a pessoa vê) | **em curso** (L1–L5 feitas e provadas ao vivo em 2026-12-23; falta só um pormenor da L2) |
| [0021](ADR-0021-equipa-de-codevs.md) | Uma equipa de Co-Devs que fecha o backlog, com um revisor que encontra defeitos | **em curso** (aceite em 2026-12-31) |
| [0022](ADR-0022-workflow-visual-de-agentes.md) | Um workflow desenhado pela pessoa, que os agentes seguem para fechar o projecto | aceite (2026-12-31); feitas a W7 e a W8, a W1 em PR |
| [0023](ADR-0023-lingua-do-backend.md) | O texto que nasce no Rust sai na língua da interface | aceite (2026-12-31); em curso: T1 a T7 feitas, a T8 (a última) em PR |
| [0024](ADR-0024-do-prompt-ao-projecto.md) | Do prompt ao projecto pronto a construir: brief, triagem, arranque e eval | aceite (2026-12-31); em curso: a N1, a N2 e a N3 feitas, a N4 em PR |

**Ordem** (decisão do dono, 2026-12-16): 0009 → 0010 → 0011 → 0012 → 0013 → 0014 → 0015 → 0016; o 0018 e o 0019 vêm
depois. A ordem fatia a fatia, com o que está travado posto de lado, é a do `PENDENTES.md`. Uma fatia de outro
ADR pode passar à frente quando é um defeito que bloqueia o trabalho; diz-se no PR.

## Como se escreve um ADR novo

`ADR-NNNN-<assunto>.md` com, por esta ordem: o cabeçalho (`Estado`, `Data`, `Decisor`, `Relacionado`), Contexto,
Decisão, Âmbito (dentro e fora), Fatias (tabela: id, o quê, as quatro provas, estado), Validação ao vivo (checklist),
Riscos. O estado de cada fatia é `por fazer`, `em PR #N` ou `feita (#N, AAAA-MM-DD)`. Um ADR fechado não se reescreve:
uma mudança de decisão é um ADR novo que o substitui.
