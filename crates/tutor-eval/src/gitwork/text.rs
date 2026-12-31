//! What the Co-Dev's and the agents' worktrees say to the person (ADR-0023).

tutor_text::texts! {
    not_a_repo() { en: "not a git repository", pt: "não é um repositório git" }
    no_commit_yet() { en: "the repository has no commit yet", pt: "o repositório ainda não tem nenhum commit" }
    bad_key(key) { en: "not an issue key: {key}", pt: "não é a chave de uma issue: {key}" }
    not_a_repo_at(path) { en: "not a git repository: {path}", pt: "não é um repositório git: {path}" }
    bad_branch(name) { en: "not a branch name: {name}", pt: "não é um nome de ramo: {name}" }
    in_the_way(path) {
        en: "{path} is in the way and is not a worktree of this repository: move it away and try again",
        pt: "{path} está no caminho e não é uma worktree deste repositório: tira-o dali e tenta outra vez",
    }
    branch_in_use(branch, path) {
        en: "the branch {branch} is checked out in {path}: a branch lives in one worktree at a time — switch that one to another branch first",
        pt: "o ramo {branch} está em uso em {path}: um ramo vive numa worktree de cada vez — muda essa para outro ramo primeiro",
    }
    bad_ref(name) { en: "not a branch, tag or commit: {name}", pt: "não é um ramo, uma etiqueta nem um commit: {name}" }
    unknown_ref(name) { en: "not a branch, tag or commit of this repository: {name}", pt: "não é um ramo, uma etiqueta nem um commit deste repositório: {name}" }
    no_worktrees() { en: "worktrees are not available here", pt: "não há worktrees disponíveis aqui" }
    not_created(key) { en: "the worktree of {key} was not created", pt: "a worktree de {key} não foi criada" }
    repo_changed(commands) {
        en: "the repository changed since the approval: the commands are now\n{commands}",
        pt: "o repositório mudou desde a aprovação: os comandos são agora\n{commands}",
    }
    no_parent() { en: "the worktree has no parent folder", pt: "a worktree não tem uma pasta acima" }
    cannot_create(path, why) { en: "could not create {path}: {why}", pt: "não consegui criar {path}: {why}" }
    setup_not_run() { en: "the setup step did not run", pt: "o passo de preparação não correu" }
    no_worktree(key) { en: "there is no Co-Dev worktree for {key}", pt: "não há worktree do Co-Dev para {key}" }
    not_a_worktree(path) { en: "not a git worktree: {path}", pt: "não é uma worktree git: {path}" }
    main_stays() { en: "the main worktree is never removed", pt: "a worktree principal nunca é removida" }
    not_of_this_repo(path) { en: "{path} is not a worktree of this repository", pt: "{path} não é uma worktree deste repositório" }
    worktree_changed(command) {
        en: "the worktree changed since the approval: the command is now\n{command}",
        pt: "a worktree mudou desde a aprovação: o comando é agora\n{command}",
    }
    not_inside(path) { en: "not a path inside the project: {path}", pt: "não é um caminho dentro do projecto: {path}" }
    leads_out(path) { en: "{path} leads out of the worktree", pt: "{path} leva para fora da worktree" }
    empty_message() { en: "empty commit message", pt: "a mensagem do commit está vazia" }
    detached(key) {
        en: "the worktree of {key} is not on a branch (detached HEAD): check out its branch first",
        pt: "a worktree de {key} não está em nenhum ramo (HEAD solta): muda para o ramo dela primeiro",
    }
    nothing_to_commit(key) { en: "the worktree of {key} has nothing to commit", pt: "a worktree de {key} não tem nada para commitar" }
    commit_unread() { en: "commit made but HEAD unreadable", pt: "o commit foi feito, mas não consegui ler a HEAD" }
    entry_empty() { en: "an empty path", pt: "um caminho vazio" }
    entry_not_plain(path) { en: "{path}: not a plain path", pt: "{path}: não é um caminho simples" }
    entry_up(path) { en: "{path}: `..` leaves the repository", pt: "{path}: `..` sai do repositório" }
    entry_absolute(path) { en: "{path}: relative to the repository's top, not absolute", pt: "{path}: relativo ao topo do repositório, não absoluto" }
    entry_top(path) { en: "{path}: the repository's top itself", pt: "{path}: é o próprio topo do repositório" }
    entry_in_git(path) { en: "{path}: inside .git", pt: "{path}: dentro de .git" }
    entry_too_many(what, max) { en: "{what}: at most {max} paths", pt: "{what}: no máximo {max} caminhos" }
    entry_both(path) { en: "{path}: both linked and copied — choose one", pt: "{path}: ligado e copiado — escolhe um" }
    entry_gone() { en: "no longer a small regular file", pt: "já não é um ficheiro normal e pequeno" }
    links_unix() { en: "links need Linux or macOS", pt: "as ligações precisam de Linux ou macOS" }
}

#[cfg(test)]
mod tests {
    #[test]
    fn both_languages_say_the_same() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }
}
