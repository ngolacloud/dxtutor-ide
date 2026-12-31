# Connect a model

Co-Dev needs a language model. You can use a service, with your API key, or a model that runs on your machine.

![Settings, in the models category, with one row per provider](/img/en/definicoes-modelos.png)

## A local model with Ollama

It needs no key, costs nothing and your code never leaves your machine.

1. Install [Ollama](https://ollama.com) and pull a model that can use tools:

   ```bash
   ollama pull qwen3.5:9b
   ```

2. In dxtutor, open Settings with <kbd>Ctrl</kbd> <kbd>,</kbd> and choose **Models**.
3. Turn on **Ollama** and test the connection.
4. In the Co-Dev composer, choose the model with the button that shows its name.

::: warning Not every model works
Co-Dev needs tool calls to edit files and run commands. `qwen3.5:9b`, `qwen3` and `llama3.1` have them. `qwen2.5-coder` says it does, but writes the call as text and Co-Dev does not act.
:::

### Better code from a small model

`qwen3.5:9b` comes tuned for conversation: it penalizes repetition, and that leads it to change variable names. Create a variant for code, without downloading the model again. Save this in a `Modelfile`:

```
FROM qwen3.5:9b
PARAMETER temperature 0.3
PARAMETER presence_penalty 0
```

Then create the variant:

```bash
ollama create qwen3.5-codigo:9b -f Modelfile
```

Then choose `qwen3.5-codigo:9b` in Co-Dev. This is the model in the video in [Your first project](./first-project).

## A service with an API key

| Provider | Environment variable, as an alternative |
|---|---|
| Claude (Anthropic) | `ANTHROPIC_API_KEY` |
| OpenAI | `OPENAI_API_KEY` |
| Gemini (Google) | `GEMINI_API_KEY` |

1. In **Settings › Models**, open the provider's row.
2. Paste the key and save.
3. Test the connection and turn the provider on.

The key is stored in the system keychain and never returns to the interface. Without a keychain, it is stored in a file that only your user can read. Requests to the provider are billed to your account.

## Your account in an installed agent

If you already use Claude Code, Codex or Gemini CLI, you can run a Co-Dev conversation in that agent, with your account and without a key in dxtutor. It is experimental and you turn it on in **Settings › Agents**. It needs an open folder. See [Multiple agents](./multiple-agents#co-dev-on-your-account).

## Your organization's gateway

An organization can require every request to go through its gateway. In that case the other providers appear as blocked by policy. See [Use the AI gateway](/reference/actions/codev#use-the-organization-s-ai-gateway).
