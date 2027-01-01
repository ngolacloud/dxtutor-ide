# Vários agentes

Podes ter mais do que um Co-Dev a trabalhar, e juntar-lhes outros agentes de código que já tenhas instalados.

## Várias issues ao mesmo tempo

Cada issue que entregas ao Co-Dev tem a sua conversa. Com mais de uma, aparece a faixa **Co-Devs** por cima da conversa, com o estado, o tempo e os tokens de cada um. Um clique mostra a conversa desse Co-Dev.

Num repositório git, cada Co-Dev a mais trabalha numa worktree: uma cópia do projecto num ramo próprio. Assim não mexem nos mesmos ficheiros.

No fim, **Rever e integrar** só deixa juntar o trabalho ao ramo principal quando:

1. as verificações obrigatórias passaram nesse código;
2. o revisor confirmou cada critério de aceitação e não encontrou nenhum defeito grave;
3. alguém aprovou o resultado.

Quando o revisor encontra defeitos graves, **Devolver ao Co-Dev** manda-os corrigir. Depois de duas voltas, a issue fica bloqueada e espera por ti. **Abrir issues** põe os outros achados no backlog, sem duplicados.

Podes desligar o revisor no projecto ou numa sprint, com um motivo. Nesse caso, uma pessoa lê cada alteração e aprova-a, e o nome dela fica na porta. Numa equipa, nunca é o responsável da issue.

Vê [Rever e integrar](/pt/reference/actions/integration).

## Outras CLIs de agentes

Carrega em **+ Agente**, por cima da conversa, ou escolhe **Agents: Lançar um Agente…** na paleta. Depois diz onde queres trabalhar com ele:

| Onde | O que acontece |
|---|---|
| **No chat do Co-Dev** | Conversas com o agente no painel do Co-Dev, com a revisão por blocos. É a opção dos agentes que falam o Agent Client Protocol (ACP), como o Claude Code, o Codex e o Gemini CLI |
| Na pasta aberta | O programa do agente abre num terminal, num separador |
| Numa worktree só dele | O mesmo, numa cópia do projecto com o seu ramo |

Fechar o separador de um agente em terminal não o pára.

::: warning Correm com as regras deles
Um agente externo é o programa do fabricante, com a tua conta. Trabalha fora da sandbox, das permissões e da protecção de segredos do dxtutor.
:::

## O Co-Dev na tua conta

Uma conversa do Co-Dev pode correr num agente que já tens instalado, com a tua conta e sem chave de API. O chat é o mesmo: não se abre outro. O uso conta no teu plano. É experimental.

1. Em **+ Agente**, escolhe o agente e **No chat do Co-Dev**. Também o podes escolher no botão do modelo, na caixa de escrita.
2. Escreve o pedido na conversa. Na primeira mensagem, o dxtutor mostra o comando que vai correr e pede a tua aprovação.
3. Se o agente pedir que entres na conta, o programa dele abre num terminal. Entra lá e envia a mensagem outra vez.
4. Aceita ou recusa no editor cada bloco que ele escreve.

Para voltar ao teu modelo, escolhe-o no botão do modelo.

O `/backlog`, o `/project`, o `/debug`, o `/pricing` e os pedidos de arquitectura também correm neste agente, sem chave de API:

- As propostas de backlog, de Project e de desenho aparecem no dxtutor. Só valem quando as aceitas.
- O `/debug` usa o depurador do dxtutor, à tua vista. Lançar um programa pergunta-te sempre.
- O programa do agente pode pedir também a sua própria permissão antes de usar estas ferramentas.

::: info O que continua no modelo com chave
As revisões que a autonomia pede sozinha precisam de um [modelo ligado](./models), porque nesse momento ninguém está lá para aprovar o comando do agente.
:::

## Saber quem precisa de ti

- **Sessões** mostra os projectos, as worktrees, as conversas e os agentes num só sítio.
- **Precisa de ti** junta as perguntas, as aprovações e as falhas à espera.
- <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>J</kbd> salta para qualquer um deles.

## Agentes a horas certas

Um agente agendado corre sozinho, por exemplo todas as noites, e deixa o resultado para leres. Vê [Agentes agendados](/pt/reference/actions/schedules).
