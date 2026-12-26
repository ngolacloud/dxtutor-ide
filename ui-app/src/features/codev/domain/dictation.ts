/* ═══════════ Co-Dev — domínio: o ditado (o que falta instalar e o que correu mal) ═══════════
   O backend (`src-tauri/src/dictation.rs`) diz códigos; o texto é dos catálogos e os comandos são estes. */

export type DictationMissing = "whisper" | "model" | "recorder";

export type DictationProblem = "setup" | "busy" | "recorder" | "empty" | "silent" | "too-long" | "whisper" | "none" | "state" | "other";

const CODES: readonly string[] = ["setup", "busy", "recorder", "empty", "silent", "too-long", "whisper", "none", "state"];

/** Um erro do backend (`DICTATION:<código>[:<o que o programa disse>]`); o que não tiver código fica como veio. */
export function dictationProblem(raw: string): { code: DictationProblem; detail: string } {
  const m = /^DICTATION:([a-z-]+)(?::([\s\S]*))?$/.exec(raw.trim());
  return m && CODES.includes(m[1]) ? { code: m[1] as DictationProblem, detail: (m[2] ?? "").trim() } : { code: "other", detail: raw.trim() };
}

const MODEL = "ggml-large-v3-turbo-q5_0.bin";

/** O comando que instala cada peça que falta, no sistema da pessoa. O modelo fica onde o backend o procura. */
export function installCommand(what: DictationMissing, os: string): string {
  if (what === "model")
    return `curl -fL --create-dirs -o ~/.local/share/dxtutor/whisper/${MODEL} https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${MODEL}`;
  if (os === "macos") return what === "whisper" ? "brew install whisper-cpp" : "brew install ffmpeg";
  return what === "whisper" ? "scripts/setup-whisper.sh" : "sudo apt install alsa-utils";
}

/** A língua do ditado para o reconhecimento de voz do browser (`""` = a do browser). */
export const speechLocale = (lang: string): string => (lang === "pt" ? "pt-PT" : lang === "en" ? "en-US" : "");
