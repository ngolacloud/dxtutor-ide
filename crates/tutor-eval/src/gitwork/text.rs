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
    // --- the rest of git: branches, commits, merges, pushes, pull requests
    git_not_started(why) { en: "could not start git: {why}", pt: "não consegui arrancar o git: {why}" }
    no_current_branch() { en: "no current branch", pt: "não há ramo actual" }
    session_open(slug) { en: "a session '{slug}' is already open", pt: "a sessão «{slug}» já está aberta" }
    no_session(slug) { en: "no open session '{slug}'", pt: "não há nenhuma sessão «{slug}» aberta" }
    merge_failed(base, why) { en: "merge into {base} failed: {why}", pt: "a junção em {base} falhou: {why}" }
    integrated_into(base) { en: "integrated into {base}", pt: "integrado em {base}" }
    nothing_to_integrate() { en: "nothing to integrate", pt: "não há nada para integrar" }
    empty_branch() { en: "empty branch name", pt: "o nome do ramo está vazio" }
    bad_tag(name) { en: "not a tag name: {name}", pt: "não é um nome de etiqueta: {name}" }
    no_identity() {
        en: "git has no user.name/user.email: the commits belong to whoever does the work (git config user.name \"Name\"; git config user.email \"email\")",
        pt: "o git não tem user.name/user.email: os commits são de quem trabalha (git config user.name «Nome»; git config user.email «email»)",
    }
    log_failed() { en: "git log failed", pt: "git log falhou" }
    not_a_path(path) { en: "not a path: {path}", pt: "não é um caminho: {path}" }
    index_not_back(why, index) { en: "{why}\n(the index was not put back: {index})", pt: "{why}\n(o índice não voltou ao que era: {index})" }
    index_unread(why) { en: "could not read the index: {why}", pt: "não consegui ler o índice: {why}" }
    give_url() { en: "give a repository URL", pt: "indica o endereço de um repositório" }
    bad_url(url) { en: "not a repository URL: {url}", pt: "não é o endereço de um repositório: {url}" }
    unsupported_url(url) {
        en: "unsupported repository URL: {url} (use https://, ssh://, git@host:path or file://)",
        pt: "endereço de repositório não suportado: {url} (usa https://, ssh://, git@servidor:caminho ou file://)",
    }
    absolute_folder(path) { en: "the destination folder must be absolute: {path}", pt: "a pasta de destino tem de ser um caminho absoluto: {path}" }
    no_folder_name(url) { en: "cannot tell the folder name from {url}", pt: "não sei que nome dar à pasta a partir de {url}" }
    already_exists(path) { en: "{path} already exists", pt: "{path} já existe" }
    git_failed(command) { en: "git {command} failed", pt: "o git {command} falhou" }
    bad_revision(rev) { en: "not a revision: {rev}", pt: "revisão inválida: {rev}" }
    bad_path(path) { en: "not a valid path: {path}", pt: "caminho inválido: {path}" }
    nothing_to_stash() { en: "there are no changes to stash", pt: "não há alterações para guardar" }
    bad_folder(path) { en: "not a valid folder: {path}", pt: "pasta inválida: {path}" }
    bad_folder_or_number(path, number) { en: "not a valid folder or number: {path} #{number}", pt: "pasta ou número inválidos: {path} #{number}" }
    unknown_worktree(path) { en: "unknown worktree: {path}", pt: "worktree desconhecida: {path}" }
    open_stays() { en: "the worktree open in the IDE is never removed", pt: "não se remove a worktree aberta no IDE" }
    dirty_rebase() { en: "there are uncommitted changes: commit or stash them before the rebase", pt: "há alterações por commitar: faz commit ou stash antes do rebase" }
    rebase_plan_old() { en: "the plan no longer matches the commits of the branch: open it again", pt: "o plano já não corresponde aos commits do ramo: abre-o de novo" }
    first_not_squash() { en: "the first commit that stays cannot be a squash or a fixup", pt: "o primeiro commit que fica não pode ser squash nem fixup" }
    reword_missing(commit) { en: "the new message of {commit} is missing", pt: "falta a mensagem nova de {commit}" }
    odd_temp_folder() { en: "the temporary folder has an unexpected name", pt: "pasta temporária com um nome inesperado" }
    rebase_undone(why) {
        en: "the rebase stopped and was undone (the branch is as it was): {why}",
        pt: "o rebase parou e foi desfeito (o ramo ficou como estava): {why}",
    }
    nothing_to_amend() { en: "there is no commit to amend yet", pt: "ainda não há commits para emendar" }
    amend_published() {
        en: "this commit is already on a remote branch; amending it needs a forced push",
        pt: "este commit já está num ramo remoto; emendá-lo obriga a um push forçado",
    }
    no_hunk() { en: "no hunk chosen", pt: "nenhum bloco escolhido" }
    binary_whole(path) { en: "{path} is binary: stage the whole file", pt: "{path} é binário: prepara o ficheiro inteiro" }
    hunks_old() { en: "the file changed since the hunks were read: read them again", pt: "o ficheiro mudou desde que os blocos foram lidos: lê-os outra vez" }
    no_snapshot(id) { en: "no undo snapshot {id}", pt: "não há nenhum ponto de retorno {id}" }
    snapshot_before_first() {
        en: "the snapshot was taken before the first commit: nothing to restore",
        pt: "o ponto de retorno é de antes do primeiro commit: não há nada para repor",
    }
    undo_failed(command, why, id) {
        en: "git {command}: {why} (the state before the undo is snapshot #{id})",
        pt: "git {command}: {why} (o estado de antes de desfazer é o ponto de retorno #{id})",
    }
    too_many_branches() { en: "too many branches (100 at most)", pt: "ramos a mais (100 no máximo)" }
    no_merge() { en: "no merge in progress", pt: "não há nenhuma junção a decorrer" }
    not_written(path, why) { en: "could not write {path}: {why}", pt: "não consegui escrever {path}: {why}" }
    still_unmerged(paths) { en: "still unmerged: {paths}", pt: "ainda por juntar: {paths}" }
    no_remote() { en: "this repository has no remote", pt: "este repositório não tem nenhum remoto" }
    detached_pull() { en: "HEAD is detached: check out a branch to pull", pt: "a HEAD está solta: muda para um ramo para fazer pull" }
    no_upstream(branch) { en: "{branch} has no upstream to pull from: push it first", pt: "{branch} não tem de onde fazer pull: faz push primeiro" }
    detached_push() { en: "HEAD is detached: check out a branch to push", pt: "a HEAD está solta: muda para um ramo para fazer push" }
    command_changed(command) { en: "the command changed since it was approved: now `{command}`", pt: "o comando mudou desde a aprovação: agora é `{command}`" }
    no_file() { en: "no file to commit", pt: "não há nenhum ficheiro para commitar" }
    is_current(branch) { en: "{branch} is the current branch: commit normally", pt: "{branch} é o ramo actual: faz commit normalmente" }
    no_branch(branch) { en: "no branch {branch}", pt: "não há nenhum ramo {branch}" }
    not_applied(branch, why) { en: "the changes do not apply on {branch}: {why}", pt: "as mudanças não se aplicam em {branch}: {why}" }
    neither(path) { en: "{path} is neither tracked nor a file", pt: "{path} não está no git nem é um ficheiro" }
    nothing_changes(branch) { en: "nothing changes on {branch}", pt: "nada muda em {branch}" }
    folder_detached() {
        en: "the project folder is not on a branch (detached HEAD): check out the default branch first",
        pt: "a pasta do projecto não está em nenhum ramo (HEAD solta): muda primeiro para o ramo principal",
    }
    branch_no_commit_yet(branch) { en: "the branch {branch} has no commit yet", pt: "o ramo {branch} ainda não tem nenhum commit" }
    same_branch(branch) {
        en: "the project folder has {branch} checked out: there is no other branch to integrate it into",
        pt: "a pasta do projecto está em {branch}: não há outro ramo onde o integrar",
    }
    branch_no_commit(branch) { en: "the branch {branch} has no commit", pt: "o ramo {branch} não tem nenhum commit" }
    branch_missing(branch) { en: "the branch {branch} does not exist", pt: "o ramo {branch} não existe" }
    no_tree(text) { en: "git merge-tree gave no tree: {text}", pt: "o git merge-tree não deu nenhuma árvore: {text}" }
    integration_no_parent() { en: "the integration folder has no parent", pt: "a pasta de integração não tem uma pasta acima" }
    not_integration(path) { en: "{path} is not an integration worktree", pt: "{path} não é uma worktree de integração" }
    cannot_remove(path, why) { en: "could not remove {path}: {why}", pt: "não consegui remover {path}: {why}" }
    folder_moved(now, before) {
        en: "the project folder is on {now} now, not {before}: review again",
        pt: "a pasta do projecto está agora em {now}, não em {before}: corre a revisão outra vez",
    }
    moved_since(branch) { en: "{branch} moved since the review: review again", pt: "{branch} mudou desde a revisão: corre a revisão outra vez" }
    not_follow(commit, base) { en: "{commit} does not follow {base}", pt: "{commit} não vem a seguir a {base}" }
    at_after_merge(branch, now, commit) { en: "{branch} is at {now} after the merge, not {commit}", pt: "{branch} está em {now} depois da junção, não em {commit}" }
    bad_full_hash(sha) { en: "not a full commit hash: {sha}", pt: "não é o identificador completo de um commit: {sha}" }
    no_remote_push() { en: "this repository has no remote to push to", pt: "este repositório não tem nenhum remoto para onde fazer push" }
    no_origin(branch, remotes) {
        en: "{branch} tracks no remote and there is no origin among {remotes}: set the upstream of {branch}",
        pt: "{branch} não segue nenhum remoto e não há origin entre {remotes}: define o upstream de {branch}",
    }
    default_of_folder(branch) {
        en: "{branch} is the default branch (the project folder's): dxtutor only pushes issue branches",
        pt: "{branch} é o ramo principal (o da pasta do projecto): o dxtutor só faz push de ramos de issues",
    }
    never_pushes(branch) { en: "dxtutor never pushes {branch}", pt: "o dxtutor nunca faz push de {branch}" }
    remote_no_url(remote) { en: "the remote {remote} has no URL", pt: "o remoto {remote} não tem endereço" }
    default_of_remote(branch, remote) {
        en: "{branch} is the default branch of {remote}: dxtutor only pushes issue branches",
        pt: "{branch} é o ramo principal de {remote}: o dxtutor só faz push de ramos de issues",
    }
    remote_has_branch(remote, branch) {
        en: "{remote} already has {branch} and dxtutor did not create it: push it yourself, or use another branch",
        pt: "{remote} já tem {branch} e não foi o dxtutor que o criou: faz tu o push, ou usa outro ramo",
    }
    remote_not_followed(remote, branch, sha, head) {
        en: "{remote}/{branch} is at {sha}, which {head} does not follow: dxtutor never force-pushes",
        pt: "{remote}/{branch} está em {sha}, e {head} não vem a seguir: o dxtutor nunca faz push forçado",
    }
    push_changed(command) { en: "the push changed since it was approved: it is now\n{command}", pt: "o push mudou desde a aprovação: agora é\n{command}" }
    never_forces() { en: "dxtutor never force-pushes", pt: "o dxtutor nunca faz push forçado" }
    at_after_push(remote, branch, now, head) {
        en: "{remote}/{branch} is at {now} after the push, not {head}",
        pt: "{remote}/{branch} está em {now} depois do push, não em {head}",
    }
    detached_propose() { en: "HEAD is detached: check out a branch to propose it", pt: "a HEAD está solta: muda para um ramo para o propor" }
    gh_signed_out() {
        en: "gh is not signed in: run `gh auth login` yourself (dxtutor never logs in for you)",
        pt: "o gh não tem sessão iniciada: corre tu `gh auth login` (o dxtutor nunca inicia sessão por ti)",
    }
    nothing_new(branch, base) {
        en: "{branch} has no commit that {base} does not have: commit the work first",
        pt: "{branch} não tem nenhum commit que {base} não tenha: faz commit do trabalho primeiro",
    }
    this_no_commit() { en: "this branch has no commit yet", pt: "este ramo ainda não tem nenhum commit" }
    propose_default(branch) {
        en: "{branch} is a default branch: create a branch for the work and propose that",
        pt: "{branch} é um ramo principal: cria um ramo para o trabalho e propõe esse",
    }
    no_base(remote) { en: "{remote} has no branch this one can go into: fetch first", pt: "{remote} não tem nenhum ramo onde este possa entrar: faz fetch primeiro" }
    into_itself(branch) { en: "{branch} cannot be proposed into itself", pt: "{branch} não se pode propor a si próprio" }
    no_such_base_stack(remote, base) {
        en: "{remote} has no branch {base} here: fetch first, or push {base} before stacking on it",
        pt: "{remote} não tem aqui o ramo {base}: faz fetch primeiro, ou faz push de {base} antes de empilhar sobre ele",
    }
    needs_title() { en: "a pull request needs a title", pt: "um pull request precisa de um título" }
    commands_changed(commands) {
        en: "the commands changed since they were approved: they are now\n{commands}",
        pt: "os comandos mudaram desde a aprovação: agora são\n{commands}",
    }
    pr_open(branch, number, url) { en: "{branch} already has the open pull request #{number}: {url}", pt: "{branch} já tem o pull request #{number} aberto: {url}" }
    no_common_commit() { en: "the branch and its base have no common commit", pt: "o ramo e a base não têm nenhum commit em comum" }
    not_a_commit(rev) { en: "{rev}: not a commit", pt: "{rev}: não é um commit" }
    no_such_commit(rev) { en: "{rev}: no such commit", pt: "{rev}: esse commit não existe" }
    bad_test_name(name) { en: "not a test name: {name}", pt: "não é um nome de teste: {name}" }
    same_commits() { en: "the good and the bad commit are the same", pt: "o commit bom e o mau são o mesmo" }
    not_in_history(good, bad) {
        en: "{good} is not in the history of {bad}: pick an earlier commit of the same line",
        pt: "{good} não está na história de {bad}: escolhe um commit anterior da mesma linha",
    }
    no_runner(runner) { en: "no test runner {runner} in this folder", pt: "não há {runner} para correr testes nesta pasta" }
    test_not_run() { en: "the test did not run on this commit", pt: "o teste não correu neste commit" }
    runner_failed() { en: "the runner failed without a failing test", pt: "a corrida falhou sem nenhum teste a falhar" }
    bisect_changed() { en: "the repository changed since the approval: look at the plan again", pt: "o repositório mudou desde a aprovação: vê o plano outra vez" }
    bisect_no_temp(why) { en: "could not create a temporary folder: {why}", pt: "não consegui criar uma pasta temporária: {why}" }
    bisect_empty() { en: "git bisect has no commit left", pt: "o git bisect já não tem commits para ver" }
    commit_no_runner() { en: "this commit does not have that test runner", pt: "este commit não tem como correr esses testes" }
    gh_missing(hint) { en: "gh is not installed. {hint}", pt: "o gh não está instalado. {hint}" }
    gh_not_started(why) { en: "could not start gh: {why}", pt: "não consegui arrancar o gh: {why}" }
    gh_not_written(why) { en: "could not write to gh: {why}", pt: "não consegui escrever para o gh: {why}" }
    gh_failed(why) { en: "gh failed: {why}", pt: "o gh falhou: {why}" }
    gh_not_json(why) { en: "gh returned something that is not JSON: {why}", pt: "o gh devolveu algo que não é JSON: {why}" }
    gh_not_signed_in() { en: "Not signed in: run `gh auth login`.", pt: "Sem sessão iniciada: corre `gh auth login`." }
    bad_hash(sha) { en: "not a commit hash: {sha}", pt: "não é o identificador de um commit: {sha}" }
    pr_create_failed() { en: "gh pr create failed", pt: "o gh pr create falhou" }
    pr_create_mute(out) { en: "gh pr create did not say which pull request it opened: {out}", pt: "o gh pr create não disse que pull request abriu: {out}" }
    pr_view_empty() { en: "gh pr view returned no pull request", pt: "o gh pr view não devolveu nenhum pull request" }
    no_such_base(remote, base) { en: "{remote} has no branch {base} here: fetch first", pt: "{remote} não tem aqui o ramo {base}: faz fetch primeiro" }
    no_ai_message() { en: "the model gave no message", pt: "o modelo não deu nenhuma mensagem" }
    no_ai_title() { en: "the model gave no title", pt: "o modelo não deu nenhum título" }
}

#[cfg(test)]
mod tests {
    #[test]
    fn both_languages_say_the_same() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }
}
