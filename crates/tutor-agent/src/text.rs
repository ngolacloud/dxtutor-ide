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

    // ── hooks ──
    hook_failed(event, command, code, why) { en: "the {event} hook \"{command}\" ended with {code}: {why}", pt: "o hook {event} «{command}» terminou com {code}: {why}" }
    hook_no_code() { en: "no exit code", pt: "sem código de saída" }
    hook_changed(event) { en: "the project's {event} hook changed files", pt: "o hook {event} do projecto mudou ficheiros" }
    hook_accepted(files) { en: "; proposed in the editor, only what was accepted stayed: {files}", pt: "; propostos no editor e ficou só o aceite: {files}" }
    hook_kept(files) { en: "; not reviewed: {files}", pt: "; ficaram sem revisão: {files}" }

    // ── what a command, an MCP tool or a hook changed in the project ──
    kept_deleted() { en: "deleted", pt: "apagado" }
    kept_binary() { en: "binary", pt: "binário" }
    kept_large() { en: "large", pt: "grande" }
    kept_too_many() { en: "too many files to review", pt: "demasiados ficheiros para rever" }
    kept_existed() { en: "moved, or it existed before", pt: "movido, ou já existia" }
    changed_command() { en: "This command changed", pt: "Este comando mudou" }
    changed_mcp() { en: "This MCP tool changed", pt: "Esta ferramenta MCP mudou" }
    changed_hook() { en: "A project hook changed", pt: "Um hook do projecto mudou" }
    changed_head(who) {
        en: "\n\n[dxtutor] {who} project files. In the IDE code only changes through the editor: ",
        pt: "\n\n[dxtutor] {who} ficheiros do projecto. No IDE o código só muda pelo editor: ",
    }
    changed_reviewed() {
        en: "these changes were put back and proposed to the person as blocks of lines, and only what they accepted stayed:\n",
        pt: "estas mudanças foram repostas e propostas ao humano como blocos de linhas, e ficou só o que ele aceitou:\n",
    }
    left_by_command() { en: "these stayed as the command left them (not reviewed):\n", pt: "ficaram como o comando as deixou (sem revisão):\n" }
    left_by_mcp() { en: "these stayed as the tool left them (not reviewed):\n", pt: "ficaram como a ferramenta as deixou (sem revisão):\n" }
    left_by_hook() { en: "these stayed as the hook left them (not reviewed):\n", pt: "ficaram como o hook as deixou (sem revisão):\n" }
    changed_advice() {
        en: "To change code use `edit`/`edit_lines` (and `write` only for new files), never the shell.",
        pt: "Para mudar código usa `edit`/`edit_lines` (e `write` só para ficheiros novos), nunca a shell.",
    }

    // ── MCP, plugins and the agents of the account (ACP) ──
    hook_bad_match(pattern, why) { en: "invalid match \"{pattern}\": {why}", pt: "match inválido «{pattern}»: {why}" }
    hook_feedback(text) { en: "\n\n[project hook] {text}", pt: "\n\n[hook do projecto] {text}" }
    mcp_url_credentials() {
        en: "an MCP server's URL never carries credentials: put them in `headers` (with ${{env:NAME}}) or sign in",
        pt: "o URL de um servidor MCP nunca leva credenciais: põe-nas em `headers` (com ${{env:NOME}}) ou inicia sessão",
    }
    not_http(url) { en: "\"{url}\" is not an http(s) URL", pt: "«{url}» não é um URL http(s)" }
    mcp_needs_https(url) {
        en: "\"{url}\": a remote MCP server needs https (http only for this machine)",
        pt: "«{url}»: um servidor MCP remoto precisa de https (http só para esta máquina)",
    }
    mcp_env_unset(name) { en: "${{env:{name}}} is not set in the IDE's environment", pt: "${{env:{name}}} não está definido no ambiente do IDE" }
    mcp_needs_command(file, name) { en: "{file}: {name}: needs `command` or `url`", pt: "{file}: {name}: precisa de `command` ou de `url`" }
    mcp_one_of(file, name) { en: "{file}: {name}: `command` or `url`, not both", pt: "{file}: {name}: `command` ou `url`, não os dois" }
    mcp_oauth_local(file, name) {
        en: "{file}: {name}: `oauth` is only for a remote server (`url`)",
        pt: "{file}: {name}: o `oauth` é só para um servidor remoto (`url`)",
    }
    mcp_not_started(name, command, why) { en: "MCP {name}: \"{command}\" did not start: {why}", pt: "MCP {name}: não arrancou «{command}»: {why}" }
    mcp_session_ended() { en: " (the server ended the session)", pt: " (o servidor terminou a sessão)" }
    mcp_not_json(name, why) { en: "MCP {name}: the response is not JSON ({why})", pt: "MCP {name}: a resposta não é JSON ({why})" }
    mcp_no_answer(name, method) { en: "MCP {name} {method}: no answer in the response", pt: "MCP {name} {method}: a resposta não traz o que foi pedido" }
    mcp_timeout(name, method, secs) { en: "MCP {name} {method}: no answer in {secs}s", pt: "MCP {name} {method}: sem resposta em {secs}s" }
    mcp_ended(name) { en: "MCP {name}: the server ended", pt: "MCP {name}: o servidor terminou" }
    mcp_not_shown(kind) { en: "[{kind} content not shown]", pt: "[conteúdo {kind} não mostrado]" }
    mcp_not_connected(name) { en: "the MCP server \"{name}\" is not connected in this session", pt: "o servidor MCP «{name}» não está ligado nesta sessão" }
    mcp_held(name, n, tools) {
        en: "MCP {name}: {n} tool(s) with a new definition stay out until you approve them in /commands: {tools}",
        pt: "MCP {name}: {n} ferramenta(s) com uma definição nova ficam de fora até as aprovares em /comandos: {tools}",
    }
    mcp_pins_failed(name, why) {
        en: "MCP {name}: the tool pins could not be kept ({why})",
        pt: "MCP {name}: não foi possível guardar as definições aprovadas das ferramentas ({why})",
    }
    mcp_needs_sign_in(name) {
        en: "MCP {name}: needs sign-in — the server refused the request (HTTP 401); sign in from /commands (the \"Co-Dev run\" tab)",
        pt: "MCP {name}: precisa de início de sessão — o servidor recusou o pedido (HTTP 401); inicia sessão em /comandos (separador «Co-Dev run»)",
    }
    mcp_error() { en: "error", pt: "erro" }
    mcp_prompt_empty(server, name) { en: "MCP {server}: the prompt \"{name}\" came empty", pt: "MCP {server}: o prompt «{name}» veio vazio" }
    mcp_binary(mime) { en: "[binary content {mime} not shown]", pt: "[conteúdo binário {mime} não mostrado]" }
    mcp_prompt_needs(command, missing, names) {
        en: "the prompt {command} needs \"{missing}\" (arguments, in order: {names})",
        pt: "o prompt {command} precisa de «{missing}» (argumentos, por ordem: {names})",
    }
    mcp_max_resources(n) { en: "only the first {n} MCP resources go with the message", pt: "só os primeiros {n} recursos MCP vão com a mensagem" }
    mcp_mention_offline(server, uri) {
        en: "@mcp:{server}:{uri} — the server \"{server}\" is not connected in this conversation",
        pt: "@mcp:{server}:{uri} — o servidor «{server}» não está ligado nesta conversa",
    }
    mcp_mention_failed(server, uri, why) { en: "@mcp:{server}:{uri} — could not be read: {why}", pt: "@mcp:{server}:{uri} — não foi possível ler: {why}" }
    mcp_none_connected() { en: "no MCP server is connected in this conversation", pt: "nenhum servidor MCP está ligado nesta conversa" }
    mcp_offers(server, prompts, resources) {
        en: "MCP \"{server}\": {prompts} prompt(s), {resources} resource(s)",
        pt: "MCP «{server}»: {prompts} prompt(s), {resources} recurso(s)",
    }
    pins_none(key) { en: "no pinned tools for this MCP server ({key})", pt: "não há ferramentas fixadas para este servidor MCP ({key})" }
    pins_nothing_waiting(tool) { en: "\"{tool}\" has no change waiting for approval", pt: "«{tool}» não tem nenhuma alteração à espera de aprovação" }
    pins_changed_again(tool) {
        en: "\"{tool}\" changed again since you reviewed it: review it once more",
        pt: "«{tool}» voltou a mudar desde que a reviste: revê-a outra vez",
    }
    form_not_object() { en: "the answer must be an object", pt: "a resposta tem de ser um objecto" }
    form_no_field(name) { en: "{name} is not a field of the form", pt: "{name} não é um campo do formulário" }
    form_required(field) { en: "{field} is required", pt: "{field} é obrigatório" }
    form_text(field) { en: "{field}: a text", pt: "{field}: um texto" }
    form_too_long(field) { en: "{field}: too long", pt: "{field}: demasiado longo" }
    form_too_short(field) { en: "{field}: too short", pt: "{field}: demasiado curto" }
    form_bad_format(field, format) { en: "{field}: not a valid {format}", pt: "{field}: não é um {format} válido" }
    form_number(field) { en: "{field}: a number", pt: "{field}: um número" }
    form_whole(field) { en: "{field}: a whole number", pt: "{field}: um número inteiro" }
    form_range(field) { en: "{field}: out of range", pt: "{field}: fora dos limites" }
    form_bool(field) { en: "{field}: yes or no", pt: "{field}: sim ou não" }
    form_choice(field) { en: "{field}: one of the choices", pt: "{field}: uma das opções" }
    form_not_choice(field) { en: "{field}: not one of the choices", pt: "{field}: não é uma das opções" }
    form_list(field) { en: "{field}: a list of the choices", pt: "{field}: uma lista das opções" }
    form_twice(field) { en: "{field}: a choice twice", pt: "{field}: uma opção repetida" }
    form_too_few(field) { en: "{field}: too few choices", pt: "{field}: poucas opções" }
    form_too_many(field) { en: "{field}: too many choices", pt: "{field}: demasiadas opções" }
    oauth_not_json(what, why) { en: "{what}: not JSON ({why})", pt: "{what}: não é JSON ({why})" }
    oauth_not_object(url) { en: "{url}: not a JSON object", pt: "{url}: não é um objecto JSON" }
    oauth_not_http() { en: "not an http(s) URL", pt: "não é um URL http(s)" }
    oauth_no_resource(why) { en: "no protected resource metadata (RFC 9728): {why}", pt: "sem os metadados do recurso protegido (RFC 9728): {why}" }
    oauth_other_resource(found, asked) { en: "the resource metadata is for {found}, not for {asked}", pt: "os metadados do recurso são de {found}, não de {asked}" }
    oauth_no_auth_server() { en: "the resource metadata names no authorization server", pt: "os metadados do recurso não indicam um servidor de autorização" }
    oauth_auth_server_url() { en: "the authorization server is not an http(s) URL", pt: "o servidor de autorização não é um URL http(s)" }
    oauth_no_metadata(why) {
        en: "no authorization server metadata (RFC 8414 / OIDC): {why}",
        pt: "sem os metadados do servidor de autorização (RFC 8414 / OIDC): {why}",
    }
    oauth_other_issuer(found, asked) { en: "the authorization server says it is {found}, not {asked}", pt: "o servidor de autorização diz que é {found}, não {asked}" }
    oauth_no_pkce() { en: "the authorization server does not support PKCE with S256", pt: "o servidor de autorização não suporta PKCE com S256" }
    oauth_no_endpoint(what) { en: "the authorization server has no {what}", pt: "o servidor de autorização não tem {what}" }
    oauth_reg_refused(code, detail) { en: "registration refused: HTTP {code}{detail}", pt: "o registo foi recusado: HTTP {code}{detail}" }
    oauth_no_client() { en: "the registration gave no client_id", pt: "o registo não devolveu um client_id" }
    oauth_timeout() { en: "the browser did not come back: the sign-in timed out", pt: "o browser não voltou: o início de sessão excedeu o tempo" }
    oauth_refused(error, detail) { en: "the authorization server refused: {error}{detail}", pt: "o servidor de autorização recusou: {error}{detail}" }
    oauth_token_refused(code, detail) { en: "the token endpoint refused: HTTP {code}{detail}", pt: "o endereço dos tokens recusou: HTTP {code}{detail}" }
    oauth_no_token() { en: "the token endpoint gave no access_token", pt: "o endereço dos tokens não devolveu um access_token" }
    oauth_not_bearer(kind) { en: "the token endpoint gave a {kind} token, not a bearer", pt: "o endereço dos tokens devolveu um token {kind}, não um bearer" }
    oauth_no_refresh() { en: "no refresh token: sign in again", pt: "sem token de renovação: inicia sessão outra vez" }
    oauth_not_asked(why) { en: "this server did not ask for a sign-in and {why}", pt: "este servidor não pediu início de sessão e {why}" }
    oauth_no_listen(why) { en: "cannot listen on 127.0.0.1 for the browser ({why})", pt: "não consigo escutar em 127.0.0.1 a resposta do browser ({why})" }
    oauth_no_registration() {
        en: "the authorization server has no registration endpoint: set `oauth.clientId` for this server",
        pt: "o servidor de autorização não tem endereço de registo: define `oauth.clientId` para este servidor",
    }
    oauth_page_done() {
        en: "<html><body style='font-family:sans-serif'><h3>Signed in to the MCP server.</h3><p>You can close this tab and go back to dxtutor.</p></body></html>",
        pt: "<html><body style='font-family:sans-serif'><h3>Sessão iniciada no servidor MCP.</h3><p>Podes fechar este separador e voltar ao dxtutor.</p></body></html>",
    }
    oauth_page_refused() {
        en: "<html><body style='font-family:sans-serif'><h3>The sign-in was refused.</h3><p>Go back to dxtutor.</p></body></html>",
        pt: "<html><body style='font-family:sans-serif'><h3>O início de sessão foi recusado.</h3><p>Volta ao dxtutor.</p></body></html>",
    }
    plugin_no_manifest(file) { en: "not a plugin: {file} is missing", pt: "não é um plugin: falta o {file}" }
    plugin_bad_name(file, name) {
        en: "{file}: the name {name} must be letters, digits, `-` or `_` (at most 64)",
        pt: "{file}: o nome {name} só pode ter letras, algarismos, `-` ou `_` (no máximo 64)",
    }
    plugin_too_many(n, max) { en: "the plugin has {n} files that would load (at most {max})", pt: "o plugin tem {n} ficheiros que seriam carregados (no máximo {max})" }
    plugin_changed() { en: "CHANGED: the plugin is not the one that was reviewed", pt: "CHANGED: o plugin não é o que foi revisto" }
    plugin_needs_reason() { en: "REASON_REQUIRED: the plugin has a high finding", pt: "REASON_REQUIRED: o plugin tem um achado alto" }
    plugin_copy_differs() { en: "CHANGED: the copy differs from what was reviewed (a link?)", pt: "CHANGED: a cópia é diferente do que foi revisto (uma ligação?)" }
    plugin_name(name) { en: "not a plugin name: {name}", pt: "não é um nome de plugin: {name}" }
    acp_error() { en: "the agent answered with an error", pt: "o agente respondeu com um erro" }
    acp_not_started(why) { en: "the agent did not start: {why}", pt: "o agente não arrancou: {why}" }
    acp_exited(detail) { en: "the agent exited{detail}", pt: "o agente terminou{detail}" }
    acp_closed_why(why) { en: "the agent connection closed: {why}", pt: "a ligação ao agente fechou: {why}" }
    acp_closed() { en: "the agent connection closed", pt: "a ligação ao agente fechou" }
    acp_version(theirs, ours) {
        en: "the agent speaks ACP version {theirs}, dxtutor speaks {ours}",
        pt: "o agente fala a versão {theirs} do ACP, o dxtutor fala a {ours}",
    }
    acp_no_session() { en: "the agent did not give a session id", pt: "o agente não deu um id de sessão" }
    acp_no_resume() { en: "the agent does not take up earlier conversations", pt: "o agente não retoma conversas anteriores" }
    acp_no_mode(mode, why) {
        en: "the agent did not switch to the mode \"{mode}\", which asks before each edit: {why}",
        pt: "o agente não mudou para o modo «{mode}», que pergunta antes de cada edição: {why}",
    }
    acp_no_option() { en: "the agent no longer offers this option", pt: "o agente já não oferece esta opção" }
    acp_no_value(value) { en: "the agent no longer offers \"{value}\"", pt: "o agente já não oferece «{value}»" }
}

#[cfg(test)]
mod tests {
    #[test]
    fn both_languages_say_the_same() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }
}
