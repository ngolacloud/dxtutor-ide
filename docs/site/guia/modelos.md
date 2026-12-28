# Ligar um modelo

O Co-Dev precisa de um modelo de linguagem. Podes usar um serviço, com a tua chave de API, ou um modelo que corre na tua máquina.

![Definições, na categoria dos modelos, com uma linha por fornecedor](/img/definicoes-modelos.png)

## Um modelo local com o Ollama

Não precisa de chave, não tem custo e o código não sai da máquina.

1. Instala o [Ollama](https://ollama.com) e descarrega um modelo que saiba usar ferramentas:

   ```bash
   ollama pull qwen3.5:9b
   ```

2. No dxtutor, abre as Definições com <kbd>Ctrl</kbd> <kbd>,</kbd> e escolhe **Modelos**.
3. Liga o **Ollama** e testa a ligação.
4. Na caixa de escrita do Co-Dev, escolhe o modelo no botão com o nome dele.

::: warning Nem todos os modelos servem
O Co-Dev precisa de chamadas de ferramentas para editar ficheiros e correr comandos. O `qwen3.5:9b`, o `qwen3` e o `llama3.1` têm-nas. O `qwen2.5-coder` diz que sim, mas escreve a chamada como texto e o Co-Dev não age.
:::

### Código mais certo com um modelo pequeno

O `qwen3.5:9b` vem afinado para conversa: penaliza a repetição, e isso leva-o a trocar nomes de variáveis. Cria uma variante para código, sem voltar a descarregar o modelo. Guarda isto num ficheiro `Modelfile`:

```
FROM qwen3.5:9b
PARAMETER temperature 0.3
PARAMETER presence_penalty 0
```

E cria a variante:

```bash
ollama create qwen3.5-codigo:9b -f Modelfile
```

Depois escolhe `qwen3.5-codigo:9b` no Co-Dev. É o modelo do vídeo em [O primeiro projecto](./primeiro-projecto).

## Um serviço com chave de API

| Fornecedor | Variável de ambiente, em alternativa |
|---|---|
| Claude (Anthropic) | `ANTHROPIC_API_KEY` |
| OpenAI | `OPENAI_API_KEY` |
| Gemini (Google) | `GEMINI_API_KEY` |

1. Em **Definições › Modelos**, abre a linha do fornecedor.
2. Cola a chave e guarda.
3. Testa a ligação e activa o fornecedor.

A chave fica no porta-chaves do sistema e nunca volta à interface. Sem porta-chaves, fica num ficheiro que só o teu utilizador lê. Os pedidos ao fornecedor são cobrados na tua conta.

## A tua conta num agente instalado

Se já usas o Claude Code, o Codex ou o Gemini CLI, podes pôr uma conversa do Co-Dev a correr nesse agente, com a tua conta e sem chave no dxtutor. É experimental e liga-se em **Definições › Agentes**. Precisa de uma pasta aberta. Vê [Vários agentes](./varios-agentes#o-co-dev-na-tua-conta).

## O gateway da tua organização

Uma organização pode obrigar todos os pedidos a passar pelo gateway dela. Nesse caso os outros fornecedores aparecem como bloqueados pela política. Vê [Usar o gateway de IA](/referencia/accoes/codev#usar-o-gateway-de-ia-da-organizacao).
