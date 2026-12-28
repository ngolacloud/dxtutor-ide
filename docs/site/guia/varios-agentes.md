# Vários agentes

Podes ter mais do que um Co-Dev a trabalhar, e juntar-lhes outros agentes de código que já tenhas instalados.

## Várias issues ao mesmo tempo

Cada issue que entregas ao Co-Dev tem a sua conversa. Com mais de uma, aparece a faixa **Co-Devs** por cima da conversa, com o estado, o tempo e os tokens de cada um. Um clique mostra a conversa desse Co-Dev.

Num repositório git, cada Co-Dev a mais trabalha numa worktree: uma cópia do projecto num ramo próprio. Assim não mexem nos mesmos ficheiros.

No fim, **Rever e integrar** só deixa juntar o trabalho ao ramo principal quando:

1. as verificações obrigatórias passaram nesse código;
2. o revisor confirmou cada critério de aceitação;
3. alguém aprovou o resultado.

Vê [Rever e integrar](/referencia/accoes/integration).

## Outras CLIs de agentes

Na paleta, **Agents: Lançar um Agente…** abre o Claude Code, o Codex CLI, o Gemini CLI, o Aider ou o OpenCode num separador, na pasta aberta ou numa worktree só dele. Fechar o separador não pára o agente.

::: warning Correm com as regras deles
Um agente externo é o programa do fabricante, com a tua conta. Trabalha fora da sandbox, das permissões e da protecção de segredos do dxtutor.
:::

## O Co-Dev na tua conta

Com **Definições › Agentes › Permitir os agentes da minha conta**, uma conversa do Co-Dev pode correr num agente instalado. A conversa e a revisão por blocos são as mesmas; o uso conta no plano da tua conta. É experimental.

## Saber quem precisa de ti

- **Sessões** mostra os projectos, as worktrees, as conversas e os agentes num só sítio.
- **Precisa de ti** junta as perguntas, as aprovações e as falhas à espera.
- <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>J</kbd> salta para qualquer um deles.

## Agentes a horas certas

Um agente agendado corre sozinho, por exemplo todas as noites, e deixa o resultado para leres. Vê [Agentes agendados](/referencia/accoes/schedules).
