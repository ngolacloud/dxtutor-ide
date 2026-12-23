/* Textos dos fornecedores nas Definições, na app desktop: o estado, a chave e o teste da ligação (2026-12-22). Texto novo,
   sem par no motor de tradução. Dados puros, sem DOM. */
import type { Messages } from "../../app/i18n";

export const PROVIDER_MESSAGES = {
  en: {
    ready: "ready", needsKey: "needs a key", notRunning: "not running", blocked: "blocked by the policy",
    keySaved: "saved — type to replace it", keyPaste: "paste your key",
    keyEnv: "Paste a key above, or set {env} before opening the app.",
    ollamaOff: "Start Ollama on this machine and pull a model, for example: ollama pull qwen3.",
    stored: "{name}: key saved", removed: "{name}: key removed", storeFailed: "Could not save the key: {e}",
    addressSaved: "{name}: address saved", addressFailed: "Could not save the address: {e}",
    test: "Test connection", testing: "testing…", answered: "{model} answered: {text}",
  },
  ptAO: {
    ready: "pronto", needsKey: "falta a chave", notRunning: "parado", blocked: "bloqueado pela política",
    keySaved: "guardada — escreve para a substituir", keyPaste: "cola a tua chave",
    keyEnv: "Cola a chave acima, ou define {env} antes de abrir a aplicação.",
    ollamaOff: "Arranca o Ollama nesta máquina e descarrega um modelo, por exemplo: ollama pull qwen3.",
    stored: "{name}: chave guardada", removed: "{name}: chave removida", storeFailed: "Não consegui guardar a chave: {e}",
    addressSaved: "{name}: endereço guardado", addressFailed: "Não consegui guardar o endereço: {e}",
    test: "Testar ligação", testing: "a testar…", answered: "{model} respondeu: {text}",
  },
} satisfies Messages<string>;
