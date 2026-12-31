//! What a turn, a checkpoint, a session's file and a provider's error say (ADR-0023). The refusals and failures of a
//! tool call are here too: the model reads them, and so does the person, in the call's card.

tutor_text::texts! {
    // ── the turn ──
    max_tokens_in_tool() { en: "the answer went over the token limit in the middle of a tool call", pt: "a resposta excedeu o máximo de tokens a meio de uma ferramenta" }
    unexpected_stop(why) { en: "the model stopped for an unknown reason: {why}", pt: "o modelo parou por um motivo desconhecido: {why}" }
    nothing_to_continue() { en: "there is nothing to continue", pt: "não há nada para continuar" }
    web_search_failed(why) { en: "the web search failed: {why}", pt: "a pesquisa falhou: {why}" }
    tool_search_failed(why) { en: "the tool search failed: {why}", pt: "a procura falhou: {why}" }
    unknown_error() { en: "unknown error", pt: "erro desconhecido" }
    messages_entered(n) { en: "messages of yours that entered the turn: {n}", pt: "mensagens tuas que entraram no turno: {n}" }
    checkpoint_failed(why) { en: "the checkpoint could not be created: {why}", pt: "não foi possível criar o checkpoint: {why}" }

    // ── the context's compaction ──
    compaction_postponed(why) {
        en: "a pre_compact hook put the compaction off ({why}): the request goes on without it",
        pt: "um hook pre_compact adiou a compactação ({why}): o pedido segue sem ela",
    }
    compacted_start(messages, tokens) {
        en: "context compacted: the start of the conversation ({messages} messages, ~{tokens}k tokens in the last request) was summarised",
        pt: "contexto compactado: o início da conversa ({messages} mensagens, ~{tokens}k tokens no último pedido) foi resumido",
    }
    compaction_empty() { en: "compacting the context gave no summary: going on without it", pt: "a compactação do contexto não devolveu um resumo: continua sem ela" }
    compaction_failed(why) { en: "compacting the context failed ({why}): going on without it", pt: "a compactação do contexto falhou ({why}): continua sem ela" }
    nothing_to_compact() { en: "nothing to compact: the conversation is empty or has just been summarised", pt: "nada para compactar: a conversa está vazia ou acabou de ser resumida" }
    compaction_on_server() {
        en: "this model compacts the context on the server when needed: /compact changes nothing",
        pt: "este modelo compacta o contexto no servidor quando é preciso: /compact não muda nada",
    }
    compaction_refused(why) { en: "a pre_compact hook refused the compaction: {why}", pt: "um hook pre_compact recusou a compactação: {why}" }
    compacted(messages) { en: "context compacted: {messages} messages summarised", pt: "contexto compactado: {messages} mensagens resumidas" }

    // ── a tool call that did not run, or broke ──
    invalid_input(why) { en: "invalid input: {why}", pt: "input inválido: {why}" }
    unknown_tool(name) { en: "unknown tool: {name}", pt: "ferramenta desconhecida: {name}" }
    cancelled_before() { en: "cancelled by the person before it ran", pt: "cancelado pelo utilizador antes de correr" }
    blocked_by_hook(why) { en: "blocked by a project hook: {why}", pt: "bloqueado por um hook do projecto: {why}" }
    denied_by_person(why) { en: "the person did not authorise this call: {why}", pt: "o humano não autorizou esta chamada: {why}" }
    /// Saying it was the person made the model ask again instead of following the way the refusal gives.
    denied_by_rule(why) { en: "a rule refused this call, and nobody was asked: {why}", pt: "uma regra recusou esta chamada, e ninguém foi perguntado: {why}" }
    tool_panicked() { en: "the tool failed (panic)", pt: "a ferramenta falhou (panic)" }
    not_run() { en: "not run", pt: "não executada" }

    // ── checkpoints ──
    no_checkpoint(id) { en: "checkpoint {id} does not exist", pt: "checkpoint {id} não existe" }
    not_a_turn_tree(tree) { en: "\"{tree}\" is not the tree of a turn", pt: "«{tree}» não é a árvore de um turno" }
    not_a_project_path(path) { en: "\"{path}\" is not a path of the project", pt: "«{path}» não é um caminho do projecto" }
    restored(id, label, back, gone) {
        en: "files restored to checkpoint {id} (\"{label}\"): {back} restored, {gone} deleted",
        pt: "ficheiros repostos para o checkpoint {id} («{label}»): {back} reposto(s), {gone} apagado(s)",
    }

    // ── a session's file ──
    bad_session_id(id) { en: "invalid session id: {id}", pt: "id de sessão inválido: {id}" }
    session_error(id, why) { en: "session {id}: {why}", pt: "sessão {id}: {why}" }
    session_header_misplaced(id, line) { en: "session {id}: header out of place (line {line})", pt: "sessão {id}: cabeçalho fora do sítio (linha {line})" }
    session_no_header(id) { en: "session {id}: no header", pt: "sessão {id}: sem cabeçalho" }
    no_messages() { en: "(no messages)", pt: "(sem mensagens)" }

    // ── the provider ──
    invalid_request(why) { en: "invalid request: {why}", pt: "pedido inválido: {why}" }
    no_connection(why) { en: "no connection to the provider: {why}", pt: "sem ligação ao provedor: {why}" }
    stream_error(kind, why) { en: "error in the middle of the answer ({kind}): {why}", pt: "erro a meio da resposta ({kind}): {why}" }
    malformed(why) { en: "malformed answer: {why}", pt: "resposta mal formada: {why}" }
    cancelled() { en: "cancelled", pt: "cancelado" }
    not_json(what, why) { en: "{what} is not JSON ({why})", pt: "{what} não é JSON ({why})" }
    cut_stream(missing) { en: "the stream ended before the end of the answer (no {missing})", pt: "o stream terminou antes do fim da resposta (sem {missing})" }
    stream_read(why) { en: "reading the stream: {why}", pt: "leitura do stream: {why}" }
    server_silent() { en: "the server stopped sending data (read timeout)", pt: "o servidor deixou de enviar dados (timeout de leitura)" }
    delta_unstarted(index) { en: "a delta for block {index}, which did not start", pt: "delta para o bloco {index} que não começou" }
    event_no_index(event) { en: "event without index: {event}", pt: "evento sem index: {event}" }
    first_not_user() { en: "the first message must be the user's", pt: "a primeira mensagem tem de ser do utilizador" }
    system_after_user() { en: "a system message must come after one of the user's", pt: "uma mensagem system tem de vir depois de uma do utilizador" }
    system_before_assistant() {
        en: "a system message must be the last one or be followed by the assistant's",
        pt: "uma mensagem system tem de ser a última ou ser seguida do assistente",
    }
    prefill() {
        en: "the last message is the assistant's (prefill): current models answer 400",
        pt: "a última mensagem é do assistente (prefill): os modelos actuais respondem 400",
    }
    no_model() { en: "no model given", pt: "modelo em falta" }

    // ── the architect's rules (conformance): what a change breaks ──
    library_forbidden(path, line, lib) {
        en: "{path}:{line} imports \"{lib}\", a library the architect forbids",
        pt: "{path}:{line} importa «{lib}», uma biblioteca proibida pelo arquitecto",
    }
    library_not_approved(path, line, lib) {
        en: "{path}:{line} imports \"{lib}\", which is not among the approved libraries",
        pt: "{path}:{line} importa «{lib}», que não está nas bibliotecas aprovadas",
    }
    layer_not_allowed(path, line, from, to, target) {
        en: "{path}:{line}: the layer \"{from}\" cannot depend on \"{to}\" (\"{target}\")",
        pt: "{path}:{line}: a camada «{from}» não pode depender de «{to}» («{target}»)",
    }
    name_off_convention(path, pattern) { en: "{path}: the name does not follow the convention {pattern}", pt: "{path}: o nome não segue a convenção {pattern}" }

    // ── the architect's rules: what is wrong in the file ──
    layer_no_name(n) { en: "layer {n}: it needs a name", pt: "camada {n}: precisa de um nome" }
    layer_twice(name) { en: "layer \"{name}\": the name is used more than once", pt: "camada «{name}»: o nome está repetido" }
    layer_no_path(name) { en: "layer \"{name}\": it needs at least one path (e.g. src/{name}/**)", pt: "camada «{name}»: precisa de pelo menos um caminho (por exemplo src/{name}/**)" }
    layer_lists_itself(name) { en: "layer \"{name}\": it does not need to list itself in may_use", pt: "camada «{name}»: não precisa de se pôr a si própria no may_use" }
    layer_unknown(name, other) { en: "layer \"{name}\": may_use names \"{other}\", which is not a layer", pt: "camada «{name}»: o may_use refere «{other}», que não é uma camada" }
    naming_no_path(n) { en: "naming rule {n}: it needs at least one path", pt: "regra de nomes {n}: precisa de pelo menos um caminho" }
    naming_bad_pattern(n, why) { en: "naming rule {n}: the pattern does not compile ({why})", pt: "regra de nomes {n}: o padrão não compila ({why})" }
    exception_no_adr(n) { en: "exception {n}: it needs the ADR that accepts it", pt: "excepção {n}: precisa do ADR que a aceita" }
    exception_bad_rule(n) {
        en: "exception {n}: the rule must be library:<name>, layer:<from>-><to> or naming:<path>",
        pt: "excepção {n}: a regra tem de ser library:<nome>, layer:<de>-><para> ou naming:<caminho>",
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn both_languages_say_the_same() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }
}
