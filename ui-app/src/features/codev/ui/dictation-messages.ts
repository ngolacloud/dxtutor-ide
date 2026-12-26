/** Textos do ditado na caixa de escrita: o que falta instalar e o que correu mal (os códigos do `dictation.rs`). */
import { translator, type Messages } from "../../../app/i18n";

export const DICTATION_MESSAGES = {
  en: {
    setup: "Dictation runs on this computer and is not set up yet. Run what is missing in a terminal, then click the microphone again:",
    need_whisper: "The transcriber (whisper.cpp)", need_model: "The speech model (about 550 MB)", need_recorder: "The audio recorder",
    copy: "Copy", copied: "Command copied", notCopied: "Not copied — select the command and copy it", close: "Close",
    err_setup: "Dictation is not set up yet — click the microphone again to see what is missing.",
    err_busy: "A recording is already in progress.",
    err_recorder: "The recorder stopped. Check that a microphone is connected and that dxtutor may use it (on macOS: System Settings › Privacy & Security › Microphone).",
    err_empty: "The recording came out empty. Is the microphone connected?",
    err_silent: "The microphone gave only silence. On macOS, allow it in System Settings › Privacy & Security › Microphone (dxtutor, or the terminal it was started from) and open the app again; if it is allowed, check that the microphone is not muted.",
    "err_too-long": "The recording went over 10 minutes and was discarded.",
    err_whisper: "The transcription failed.", err_none: "There was no recording in progress.", err_state: "Dictation is in a bad state — restart the app.",
  },
  ptAO: {
    setup: "O ditado corre neste computador e ainda não está configurado. Corre num terminal o que falta e volta a clicar no microfone:",
    need_whisper: "O transcritor (whisper.cpp)", need_model: "O modelo de voz (cerca de 550 MB)", need_recorder: "O gravador de áudio",
    copy: "Copiar", copied: "Comando copiado", notCopied: "Não foi copiado — selecciona o comando e copia-o", close: "Fechar",
    err_setup: "O ditado ainda não está configurado — clica outra vez no microfone para veres o que falta.",
    err_busy: "Já há uma gravação em curso.",
    err_recorder: "O gravador parou. Confirma que há um microfone ligado e que o dxtutor o pode usar (no macOS: Definições do Sistema › Privacidade e Segurança › Microfone).",
    err_empty: "A gravação ficou vazia. O microfone está ligado?",
    err_silent: "O microfone só deu silêncio. No macOS, permite-o em Definições do Sistema › Privacidade e Segurança › Microfone (o dxtutor, ou o terminal de onde o arrancaste) e volta a abrir a app; se já estiver permitido, vê se o microfone não está sem som.",
    "err_too-long": "A gravação passou dos 10 minutos e foi descartada.",
    err_whisper: "A transcrição falhou.", err_none: "Não havia nenhuma gravação em curso.", err_state: "O ditado ficou num estado inválido — reinicia a app.",
  },
} satisfies Messages<string>;

export const dictationText = translator(DICTATION_MESSAGES);
