//! What the language servers say to the person (ADR-0023). The reasons of the log of servers stay in English.

tutor_text::texts! {
    not_found(name) {
        en: "language server `{name}` not found: install it and put it on the PATH",
        pt: "servidor de linguagem `{name}` não encontrado — instala-o e põe-no no PATH",
    }
    no_such_file(var, value) { en: "{var}={value}: that file does not exist", pt: "{var}={value}: esse ficheiro não existe" }
    override_too_big() { en: "an override file is at most 512 KiB", pt: "um ficheiro de overrides tem no máximo 512 KiB" }
    no_config_folder() { en: "dxtutor has no config folder here", pt: "o dxtutor não tem aqui uma pasta de configuração" }
    no_server(server) { en: "no language server `{server}` in this project", pt: "não há servidor de linguagem `{server}` neste projecto" }
    no_approval_needed() {
        en: "this language server needs no approval (or it is approved already)",
        pt: "este servidor de linguagem não precisa de aprovação (ou já foi aprovado)",
    }
    project_command_changed() {
        en: "the project's command changed since it was shown — review it again",
        pt: "o comando do projecto mudou desde que foi mostrado: revê-o outra vez",
    }
    too_many_open(running, limit) {
        en: "{running} language servers are running (the limit is {limit}); none was stopped because each has open files",
        pt: "já correm {running} servidores de linguagem (o limite é {limit}); nenhum foi parado porque todos têm ficheiros abertos",
    }
    not_running() { en: "that language server is not running any more", pt: "esse servidor de linguagem já não está a correr" }
    server_gone(server) { en: "no language server `{server}` any more", pt: "já não há servidor de linguagem `{server}`" }
    not_restarted(name) {
        en: "{name} did not start again (not installed, or waiting for an approval)",
        pt: "{name} não voltou a arrancar (não está instalado, ou espera por uma aprovação)",
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn every_text_is_in_both_languages() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }
}
