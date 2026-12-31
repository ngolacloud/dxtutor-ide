//! What the Co-Dev session says to the person (ADR-0023). So far, the review of a change; the turn's notices come next.

tutor_text::texts! {
    review_auto() {
        en: "Auto mode without automatic validation (a test or lint command and a git repository): you review each change in this turn",
        pt: "modo Auto sem validação automática (comando de testes ou lint e repositório git): revês cada alteração neste turno",
    }
    review_assist() { en: "Assisted mode: you accept each change in the editor", pt: "modo Assistido: aceitas cada alteração no editor" }
    review_manual() { en: "Manual mode: you accept each change in the editor", pt: "modo Manual: aceitas cada alteração no editor" }
    changed_by_mcp(tool) { en: "the MCP tool `{tool}` changed this file", pt: "a ferramenta MCP `{tool}` mudou este ficheiro" }
    changed_by_hook(cmd) { en: "the project hook `{cmd}` changed this file", pt: "o hook do projecto `{cmd}` mudou este ficheiro" }
    changed_by_command(cmd) { en: "the command `{cmd}` changed this file", pt: "o comando `{cmd}` mudou este ficheiro" }
    changes_not_recorded(why) { en: "the changes could not be recorded in the Project: {why}", pt: "não foi possível registar as alterações no Project: {why}" }
}
