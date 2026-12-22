# O editor ligado ao servidor de linguagem

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/lsp/`, `lsp.rs`, registo de linguagens, overrides, receitas). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## O editor ligado ao servidor de linguagem (`ui-app/src/features/lsp/`)

Feature nova e tipada, só na app desktop (governada por A7/A8). Até aqui a UI oficial nunca
chamava os comandos `lsp_*` (quem os usava era a `ui-next`, apagada em `e2a89b3`).

- **Registo de linguagens (LSP P1): UM ficheiro de dados, `languages/registry.json`.** O backend embute-o
  (`tutor_eval::langreg`, `include_str!`) e a UI importa o MESMO ficheiro pelo Vite
  (`features/lsp/domain/registry.ts`; o browser não precisa do backend). Por linguagem: `id`, `name` (barra de
  estado), `lspLanguageId`, `extensions` (sem distinguir maiúsculas), `filenames` (`Dockerfile`, `Makefile`; ganham à
  extensão), `firstLine` (shebang, só quando o nome não diz nada), `lineComment` (Ctrl+/ sem VSIX), `outline` (a
  linguagem do `file_outline`/codemap) e `server`. Por servidor (uma sessão por servidor e raiz: o `id` é a chave e
  a `language` que a UI ouve): `label`, `command`+`args`, `resolver` (`path`/`node`/`go`/`rustup`), `envOverride`
  (`DXTUTOR_RUST_ANALYZER`, `DXTUTOR_GOPLS`), `searchDirs` (`~/`, um `*` = a versão mais alta primeiro),
  `rootMarkers`, `readySignal`, `initOptions` (o jdtls), `oneShot` (o cliente de um pedido do `tutor_eval::lsp`
  pode arrancá-lo: rust/go/ts/python, nunca um JVM), `quirks` (só `nodePath` e `rustupProxy` mudam código; os
  outros registam o que já é genérico), `install` (SÓ texto, a instrução à mão quando nenhuma receita serve),
  `recipes` (LSP P3, abaixo), `vscodeExtensions` (o `KNOWN_LANGUAGE_SERVERS`) e `vscodeLanguages` (LSP P4,
  abaixo). Leram-se daqui as
  nove cópias antigas: `LANGS`/`server_cmd`/pistas/`init_options` do `lsp.rs`, a tabela do `tutor_eval::lsp`,
  `codeintel::outline_lang`, `languages.ts`, `server-status.ts`, `ext/domain/contributions.ts`, os comentários do
  `ext.ts`, o `OUTLINE_LANG` do explorador e os nomes da barra de estado (o `LANG` do `editor.ts` saiu, e com
  ele as mutações do boot4/boot6). Uma linguagem nova é uma entrada no JSON; `langreg::validate` (teste
  `the_bundled_registry_is_well_formed`) reprova ids repetidos, uma extensão/nome em duas linguagens, um servidor
  inexistente, quirks/resolvers desconhecidos e campos com erros de escrita.
- **Encontrar o servidor** (`lsp/resolver.rs::resolve_server`, com um `Host` injectável nos testes): o PATH é o da shell de
  login (`shellenv`) + o da app + `/usr/local/go/bin` e `~/go/bin`, juntos com `join_paths` (sem versão do node
  escrita no código); um servidor node arranca com a pasta dele à frente do PATH (o `node` com que foi instalado)
  e o `NODE_PATH` é o `lib/node_modules` ao lado dele. O rust-analyzer vem de uma toolchain (`rustup which
  --toolchain stable`, `~/.rustup/toolchains/*/bin`) ou de um binário no PATH que NÃO seja o proxy do rustup;
  sem nenhum, `lsp_server_status` diz «não instalado» (antes caía num `rust-analyzer` solto e o aviso nunca
  aparecia). Os resolvers que correm um programa (`rustup`, `go`) guardam só o que encontraram, nunca a falta.
- **Linguagens dos VSIX instalados (LSP P4, `tutor_eval::langcontrib`).** Só se perguntam quando o registo não reconhece
  o ficheiro pelo nome; dentro delas, nome inteiro → padrão mais comprido → extensão mais comprida; a primeira linha só
  quando o nome não diz nada (a do registo primeiro). Uma linguagem com o id de uma do registo É essa. O servidor de uma
  só do VSIX é o do registo que nomeia a extensão em `vscodeExtensions` E a linguagem em `vscodeLanguages` (o gopls:
  `go.mod`/`go.sum`/`go.work`; o `pip-requirements` do `ms-python.python` fica sem servidor), e o id do VSIX é o
  `languageId`. A UI (`registry.ts`, `glob.ts`) e o Rust têm as mesmas regras e os mesmos casos de teste; o backend
  recebe a lista inteira por `lsp_contributions` antes de o cliente decidir a linguagem de um ficheiro
  (`application/contributions.ts`, só quando mudou) e o cliente fecha os documentos que perderam o servidor
  (`onLanguagesChanged`). Um VSIX nunca traz um comando: aprovação, overrides e receitas ficam iguais.
- **Overrides do registo (LSP P2, `tutor_eval::lspconf`, `docs/lsp/overrides.md`).** Ordem: o registo embutido →
  o `lsp.json` do utilizador (`app_config_dir`, p.ex. `~/.config/ao.ngolacloud.dxtutor-ide/lsp.json`) → o
  `.dxtutor/lsp.json` da pasta aberta. Mesmo formato do registo (`languages[]`/`servers[]` por `id`), JSON com
  comentários e vírgulas no fim (`langreg::strip_jsonc`). Uma entrada com id conhecido muda só os campos que dá
  (`settings`/`initOptions` juntam-se chave a chave, `null` repõe o valor por omissão); um id novo é uma entrada
  inteira. Cada ficheiro junta-se e passa pelo `langreg::validate` SOZINHO (`langreg::apply_overlay`): inválido →
  ignorado inteiro, os de baixo ficam, e o `FileReport` diz o ficheiro e o sítio (`servers[1] (rust): unknown field
  comand`, `line 4 column 3`). O `lsp/config.rs` guarda o registo efectivo por pasta (`effective`), um fio vê as datas dos
  ficheiros de 2 em 2 s (`init`, `reload_changed`) e `reconcile` pára o servidor que saiu, reinicia o que mudou de
  arranque (`fingerprint`: comando, args, resolver, pastas, initOptions, marcadores, quirks) e manda
  `workspace/didChangeConfiguration` ao que só mudou de definições; o evento `lsp://config` avisa a UI. O
  `workspace/configuration` responde pelas `settings` da entrada, por secção (`settings_section`: `java.format`
  → `settings.java.format`; chaves com pontos no topo contam como aninhadas), `null` sem definições (como antes).
  As sessões arrancam com `current_dir` na raiz. O editor guarda o texto dos documentos abertos (`docs()`): um
  servidor que (re)arranca recebe o `didOpen` de cada um antes do primeiro pedido (`ensure_doc_open`).
- **Confiança (regra no Rust).** O `lsp.json` do utilizador é dele: confiado. Do `.dxtutor/lsp.json` nada que possa
  pôr um servidor a correr algo vale sem o humano: (1) um servidor que ele ACRESCENTA, ou cujo
  `command`/`args`/`resolver`/`searchDirs`/`envOverride` muda em relação ao valor confiado (embutido + utilizador;
  `LAUNCH_FIELDS`), não arranca; (2) `settings`/`initOptions` diferentes das de confiança (`CONFIG_FIELDS`; p.ex. o
  `check.overrideCommand` do rust-analyzer corre um comando) não se aplicam — o servidor arranca com as de confiança
  (`Effective::trusted_config`) para a linguagem continuar a funcionar. `lsp/sessions.rs::gate` decide (em `open_session`,
  `lsp_start`, `restart` e `reconcile`); `lsp_server_status` devolve o `approval` (programa resolvido, args, pasta,
  ficheiro, campos mudados, `blocksStart`, `config` — as definições/initOptions do projecto e o que substituem —,
  hash); a faixa do editor tem «Review…», o diálogo partilhado mostra o comando e as definições, e
  `lsp_approve_server` confere o hash, grava a decisão no registo de auditoria ANTES (`lsp.server.approve`, com o
  comando e as definições; sem auditoria não aprova), guarda-a em `<app_config_dir>/lsp-trusted.json` (0600; nunca no
  projecto) e reconcilia as sessões do projecto (definições → `didChangeConfiguration`; initOptions → reinício). O
  hash (`approval_hash`) junta o projecto, o servidor, o programa encontrado, os campos de arranque, as definições e
  initOptions efectivas e, para um programa DENTRO do projecto, o conteúdo dele: mudou → volta a pedir. Marcadores,
  nomes e extensões não correm nada e não pedem aprovação. O `install` continua só texto, e o «Install» sai quando um
  override troca o `command` (instalaria outro programa). O cliente de um pedido (`tutor_eval::lsp`) e o `codeintel`
  continuam com o registo embutido.
- **UI dos overrides** (`application/overrides.ts`, `ui/config-view.ts`, catálogo `application/override-messages.ts`):
  o registo efectivo entra em uso ao abrir a pasta (`lsp_config` → `useRegistry`, lido também pelo editor, explorador
  e extensões), a paleta tem «LSP: Open User Language Server Settings» (`#lsp-config`, um editor próprio: o ficheiro
  vive fora da pasta; grava por `lsp_user_config_save`, que só escreve esse caminho), «LSP: Open Project Language
  Server Settings» (num separador, com o modelo comentado do `lspconf::PROJECT_TEMPLATE` se não existe) e «LSP: Show
  Effective Language Server Configuration» (`#lsp-effective`); os ficheiros ignorados aparecem em
  `#lsp-config-errors`, e a faixa de servidor em falta lembra os overrides («Configure…»). Comandos: `lsp_config`,
  `lsp_config_file`, `lsp_user_config_save`, `lsp_approve_server`. Testes: `cargo test -p tutor-eval lspconf langreg`,
  `cargo test -p dxtutor-ide lsp::override_tests`, `tests/lsp.overrides.test.ts`, `tests/lsp.notice.test.ts`.
- **`domain/`:** `registry.ts` (o registo, `languageFor`/`languageForName`/`serverOf`), `languages.ts` (o
  `languageId` LSP, só das linguagens com servidor),
  `positions.ts` (offset ↔ `{line, character}` e ponto do rato → offset, com tabs),
  `results.ts` (hover e definição normalizados; `plainMarkdown` limpa o markdown do servidor),
  `paths.ts` (chave do `FS` ↔ caminho absoluto). PURO.
- **`application/lsp-client.ts`:** `lsp_start` uma vez por pasta, `didOpen` uma vez por
  ficheiro (bus `editor:tab`), `didChange` com versões (bus `workspace:changed`), hover,
  definição, e repinta o editor quando chegam diagnósticos do ficheiro aberto.
- **`ui/editor-hooks.ts`:** rato parado → cartão `#lsp-hover` (com o depurador parado, o valor vem primeiro: `app/hover-value.ts`); F12 ou Ctrl+clique → definição (o Ctrl+clique usa o
  PONTO clicado, no `mousedown`: o WebKitGTK não põe o cursor onde se clicou com o Ctrl);
  Shift+F12 → lista de referências; F2 → caixa de rename (`ui/popups.ts`: `#lsp-refs`,
  `#lsp-rename`). Listeners delegados no `document`, sem mexer no `editor.ts`; não publica globais.
- **Completion** (`domain/completion.ts`, `ui/completion-hooks.ts` + `ui/completion-view.ts`, comando
  `lsp_completion`): Ctrl+Espaço, depois de `.` ou com 2+ letras de um nome; ↑/↓, Enter/Tab, Esc
  apanhados na fase de captura (antes do Tab do editor). Aceitar expande o snippet e aplica os
  `additionalTextEdits`. Filtro: prefixo, depois início de palavra (camelCase), sem repetidos.
- **Assinatura** (`domain/signature.ts`, `ui/signature-hooks.ts`, comando `lsp_signature_help`):
  depois de `(`/`,` ou Ctrl+Shift+Espaço, um cartão por cima do cursor com o parâmetro activo a
  negrito; acompanha a escrita e fecha quando o servidor deixa de responder (cursor fora da
  chamada), com Esc ou ao sair. O jdtls traz o signatureHelp DESLIGADO por omissão: o `lsp.rs`
  liga-o nas `initializationOptions` (`init_options`).
- **Code actions** (`domain/code-actions.ts`, menu em `ui/popups.ts`, comandos `lsp_code_action` +
  `lsp_execute_command`): Ctrl+. na selecção ou no cursor; correcções primeiro (a preferida à frente).
  Uma acção com `edit` aplica-se como o rename; um comando executa-se no servidor, que devolve as
  edições por `workspace/applyEdit` (o backend emite-as como `lsp://apply-edit`, a UI aplica-as);
  `java.apply.workspaceEdit` aplica-se localmente. O backend junta ao contexto os diagnósticos das
  LINHAS pedidas e, logo após uma edição, espera (até 2 s) pelos diagnósticos do texto novo.
- **Formatação** (`domain/formatting.ts`, `ui/format-hooks.ts`, comando `lsp_format`): Shift+Alt+F
  no editor formata o documento (ou só a selecção, por `rangeFormatting`) pelo servidor, com o
  cursor entre os mesmos caracteres visíveis. Com o formatador ligado (desktop com pasta), o atalho
  global do «Format Document» do dxtutor (`features/shortcuts.ts`) cede-lhe a tecla
  (`services.lspFormat`, LSP P5) e só corre quando não há servidor ou ele não formata o documento. O kotlin-language-server (ktfmt) não
  formata selecções: a UI avisa e não mexe no texto.
- **Símbolos do ficheiro** (`domain/symbols.ts`, `ui/symbol-hooks.ts` + `showSymbolPicker` em
  `ui/popups.ts`, comando `lsp_document_symbols`): Ctrl+Shift+O no editor, ou «Go to Symbol in Editor…»
  na paleta (o menu Go sai no `boot5`, por isso não há item de menu), abre `#lsp-symbols` com um campo de filtro;
  ↑/↓ e Enter levam ao nome do símbolo. A árvore `DocumentSymbol` (ou a lista `SymbolInformation`)
  é achatada com a profundidade. Os mesmos símbolos dão o **Outline** das linguagens que o
  `file_outline` não cobre (Java, Kotlin, C#, C++, Swift, SQL…): porta `desktopPorts.outline`
  (`OutlineDesktop`, definida no `features/explorer.ts`, registada pelo `lsp/index.ts`), com a cache
  por conteúdo do explorador; sem resposta do servidor fica a extracção local `symbols()`.
  GOTCHA-arranque: o Outline foi o primeiro a pedir em PARALELO com a abertura do ficheiro, e
  apanhou uma corrida antiga — o pedido saía antes do `initialize` do servidor e do `didOpen`, e o
  jdtls respondia vazio ao completion/signatureHelp a sessão inteira (o kotlin-language-server
  perdia as referências). Agora o backend só usa uma sessão do mapa depois de `initialized`
  (`Session::initialized`, `wait_initialized`) e o cliente espera pelo `lsp_start`/`didOpen` em curso.
  O `initialize` tem 180 s (`INIT_BUDGET`: a JVM do jdtls sob carga levou 39 s; um servidor que morre falha logo) e quem
  espera recebe um ERRO se a sessão não acabou o handshake — nunca a usa a meio (2026-11-27: o `didOpen` antes do
  `initialized` deixava o jdtls sem projecto, sem diagnósticos).
- **Símbolos da pasta** (`domain/workspace-symbols.ts`, `ui/workspace-symbol-hooks.ts` +
  `showWorkspaceSymbolPicker`, comando `lsp_workspace_symbols(root, query)`): Ctrl+T (no editor, ou
  fora de campos de texto e do terminal) ou «Go to Symbol in Workspace…» na paleta abre `#lsp-wsymbols`;
  cada tecla (pausa de 150 ms) pergunta o `workspace/symbol` a CADA servidor que já corre na pasta
  (em paralelo, até 5 s cada; não arranca servidores — sem nenhum, o cartão diz para abrir um
  ficheiro). GOTCHAs medidos: o jdtls só devolve TIPOS sem `java.symbols.includeSourceMethodDeclarations`
  (ligado no `init_options`) e nada a uma consulta vazia; o kotlin-language-server manda só o URI
  (sem linha) e `containerName: "null"` — abrir um desses abre o ficheiro e procura a posição pelo
  `documentSymbol` (`locateInFile`).
- **Hierarquia de tipos** (`domain/type-hierarchy.ts`, `ui/type-hierarchy-hooks.ts` + `showTypeHierarchy`,
  comandos `lsp_prepare_type_hierarchy` + `lsp_type_hierarchy`): Shift+Alt+T no editor (ou «Show Type
  Hierarchy» na paleta) abre `#lsp-types` junto ao cursor: o tipo no topo e os subtipos por baixo (Tab troca
  para os supertipos), carregados a pedido ao abrir cada nó; ←/→ fecham/abrem, Enter abre o tipo. Cada
  `TypeHierarchyItem` volta ao servidor TAL COMO VEIO (o jdtls põe lá um `data`). A sessão guarda as
  capacidades que o servidor anunciou (`Session::server_caps`, `server_supports`): o kotlin-language-server
  não anuncia `typeHierarchyProvider` (e responde com erro) → `supported: false` e o editor diz que o
  servidor não a tem. Os tipos fora da pasta (ex. `jdt://` do JDK) mostram-se mas não se abrem.
- **Pedidos do servidor ao cliente:** o `id` pode ser número ou TEXTO (o jdtls usa texto); o
  `dispatch` responde a ambos. Sem resposta ao `workspace/configuration`, o jdtls bloqueava.
- **Sincronização:** antes de QUALQUER pedido o cliente envia o texto actual (`didChange`), se mudou
  — o `didChange` normal só sai 180 ms depois da última tecla. Um rename que volta `null` (o jdtls
  logo após uma edição) é perguntado mais duas vezes.
- **Rename:** o cliente aplica a `WorkspaceEdit` (`changes` ou `documentChanges`; `domain/edits.ts`)
  aos ficheiros da pasta pelo `writeFile` (o autosave leva-as ao disco), envia `didChange` dos que o
  servidor tem abertos e conta o que salta (fora da pasta, operações de ficheiro).
- **Servidor em falta:** sem servidor instalado o backend não abre sessão nem dá erro; o cliente
  pergunta `lsp_server_status` (uma vez por linguagem; diz também onde o encontrou: `foundAt`, `managed`) e o
  editor mostra uma faixa (`#lsp-missing`, `domain/server-status.ts`) com o servidor que falta e as maneiras de o
  instalar, reposta a cada desenho da vista pelo evento `editor:file-view` do bus; «Check again» volta a procurar
  (depois de uma instalação à mão); «Dismiss» fecha-a para essa linguagem na sessão.
- **Instalar a partir das receitas (LSP P3, `tutor_eval::lspinstall`, `commands/lsp_install.rs`):** cada servidor tem
  `recipes` no registo (npm, pip, pipx, go, cargo, dotnet, gem, rustup, brew, apt, github; `langreg::validate` reprova
  um gestor desconhecido, uma release sem `sha256` ou com um URL que não seja `https://github.com/<o>/<r>/releases/download/…`,
  um pacote que pareça uma opção). O BACKEND constrói o comando (`lsp_install_plan`, só leitura, como o `git_clone_plan`):
  só das receitas do registo de confiança (embutido + `lsp.json` do utilizador; as de um `.dxtutor/lsp.json` nunca, nem
  as do embutido quando o `lsp.json` troca o programa — `withheld`), com os gestores achados no PATH da shell de login. A
  UI nunca compõe nem envia um comando: mostra o do plano no diálogo partilhado, audita (`lsp.install`; sem auditoria não
  corre) e corre-o num terminal de tarefa com o `cwd`/`env` do plano; uma release vai por `lsp_install_download(path,
  id da maneira)`, que descarrega o ficheiro fixado, confere o SHA-256 ANTES de desempacotar (não confere → nada
  instalado, o que lá estava fica) e desempacota em `<app_local_data_dir>/lsp-servers/<servidor>`. Os gestores do
  utilizador instalam também lá (npm `--global --prefix`, venv, `GOBIN`, `--root`, `--tool-path`, `PIPX_*`,
  `--install-dir`); o `resolve_server` procura lá primeiro (depois do `envOverride`), por isso o servidor arranca sem
  reiniciar. apt e brew só se mostram (o apt pede sudo: o dxtutor nunca os corre). Um servidor instalado assim arranca
  com o `GEM_PATH`/`DOTNET_ROOT` de que precisa (`lspinstall::launch_env`). Testes: `cargo test -p tutor-eval langreg
  lspinstall` (gestores falsos num PATH temporário, servidor HTTP falso para o checksum) e `tests/lsp.install.test.ts`.
- **Sem servidor de linguagem (LSP P5, `lsp/fallback.ts`; browser e app):**
  - **Gramáticas do dxtutor:** `languages/grammars/` (Python/MagicPython, Go, Java, Shell, Makefile e Dockerfile, 291 199
    bytes, cada uma no seu pedaço do Vite) — o ficheiro EXACTO do VS Code (tag 1.148.0), fixado por sha256 no
    `manifest.json`, licenças em `THIRD-PARTY-NOTICES.md`; `npm run grammars:verify` descarrega e confere
    (`grammars:check` só os ficheiros). O `paintEd` pergunta primeiro ao `vsxHighlight` (uma extensão ganha), depois ao
    `application/fallback-highlight.ts`: `import()` por gramática e realce INCREMENTAL (HTML e estado do tokenizador por
    linha; ≤ 300 linhas por pintura, o resto em pedaços e repinta) — o tokenizador custa ~0,25 ms/linha. Gramática nova =
    entrada no manifesto + linha no `infrastructure/grammars.ts` + teste num excerto real. De fora: C# e Swift (o «lite»
    não os percebe), C++ (678 KB), CSS (`(?xi)`); Ruby, Lua, Dart e C funcionam mas ficaram de fora (conjunto pequeno).
  - **Tokenizador** (`ext/domain/textmate.ts`, também para as extensões): cada linha vai com o seu `\n` (os tokens são
    cortados no fim da linha) e o `$` do Oniguruma é «antes do `\n` final»; o `\G` só é verdadeiro na âncora (onde
    acabou o `begin` da regra aberta, nessa linha; repõe-se ao fechar), por duas variantes compiladas (ancorada com a
    flag `y`, e com o `\G` falso a partir da posição seguinte). Antes, uma regra que acaba em `\n` ou `(?!\G)` nunca
    fechava (o comentário do Java/Perl pintava o resto do ficheiro). Uma correspondência vazia que muda o estado já não
    salta um carácter.
  - **Palavras:** sem sugestões do servidor (ou sem servidor/pasta), os ganchos do completion pedem as palavras dos ficheiros
    abertos (`application/word-completion.ts`, `domain/words.ts`): a mesma lista e teclas, com a linha `.lsp-c-note`;
    nunca misturadas com as do servidor; não abre sozinha em Markdown/sem linguagem.
  - **Comentários:** `blockComment` no registo (`[abre, fecha]`, `langreg::validate`). Ctrl+Shift+A/Shift+Alt+A no editor de
    um ficheiro = Toggle Block Comment (`domain/comments.ts`, como o VS Code; fora do editor continua o assistente); o
    Ctrl+/ de uma linguagem sem `lineComment` comenta as linhas num bloco. A language-configuration de uma extensão ganha.
  - **Formatar:** o `formatDoc` usa o `domain/safe-format.ts`: espaços no fim, re-indentação no estilo do próprio ficheiro,
    quebra final; nunca reescreve código; não mexe onde o espaço é sintaxe (Markdown, Makefile, shell, YAML, Haskell,
    `.diff`); o aviso diz o que fez. GOTCHA-ordem: o listener do atalho global regista-se antes do do servidor no mesmo nó
    e corriam os dois; agora, com o formatador do servidor ligado, o global cede-lhe (`services.lspFormat`).
- Os diagnósticos já chegavam ao Problems e ao gutter pelo `features/panel`. O backend usa a pasta
  aberta como raiz de reserva de um ficheiro sem marcador de projecto (o SQL não tem nenhum).
- **Recursos (LSP P6, `src-tauri/src/lsp/lifecycle.rs`, módulo filho do `lsp.rs`):** um servidor pára com
  `shutdown` (só depois do `initialize`) + `exit`, espera 2 s + 1 s e depois é morto com o seu grupo de processos
  (`process_group(0)`); é SEMPRE recolhido (no Linux o `waitid(WNOWAIT)` vê a saída sem recolher, para o
  `kill(-pgid)` não apanhar um pid reutilizado). Pára ao fechar/trocar de pasta (`lsp_folder_closed`, pelo
  `dx:workspace`), ao sair (`RunEvent::Exit` → `shutdown_all`), nos reinícios do P2 (o antigo sai do mapa já e pára
  antes de a thread arrancar o novo) e com «Stop»/«Restart». Um servidor que morre sozinho sai do mapa pela thread
  do stdout dele. `didClose` pelo bus `editor:tab-closed` e por um ficheiro aberto que desaparece do `FS`
  (`workspace:changed`). Sem ficheiros abertos e sem uso durante `idleMinutes` pára (reaper de 30 s); no máximo
  `maxServers` (pára o LRU sem ficheiros; nunca um com ficheiros: `lsp://limit`). Os `resources` só vêm do `lsp.json`
  do utilizador (`lspconf::Resources`; num projecto é erro). GOTCHA-arranque continua fechado: o reaper decide e o
  `get_or_start` entrega/toca o `last_used` com o lock do mapa, e um lock por chave (`start_lock`) faz com que
  pedidos em corrida esperem pelo mesmo arranque em vez de lançar cada um o seu processo. O stderr e o
  `window/logMessage` (≤ info) vão mascarados (`tutor_protect`) para um anel por servidor (500 linhas/256 KiB) com os
  eventos do ciclo de vida: `lsp://log` → canal «Language servers» do Output (o painel junta o `lsp_server_log`
  pelo `seq`); a paleta «LSP: Show Running Language Servers» lista os vivos (`lsp_servers`, memória do `tutor_eval::procinfo`, Linux e macOS).
  Uma chave de sessão leva `\0`: nunca num atributo HTML (vira U+FFFD) — a lista usa o índice.
  Testes: `cargo test -p dxtutor-ide --lib lifecycle` (servidor falso em Python), `tests/lsp.resources.test.ts`,
  `tests/panel.lsp-log.test.ts` e o passo `lspResources` do auto-teste.
- **Testes:** `lsp.domain.test.ts`, `lsp.client.test.ts`, `lsp.editor-hooks.test.ts`, `lsp.symbols.test.ts`, `lsp.workspace-symbols.test.ts`, `lsp.type-hierarchy.test.ts`, e o passo
  `lsp-java`/`lsp-kotlin` do auto-teste desktop (`DXTUTOR_SELFTEST`, Xvfb), que conduz o editor real.
  GOTCHA: o backend procura o `jdtls` no PATH e em `$HOME/.local/share/jdtls/bin`; sem servidor não
  abre sessão (sem erro). Correndo o auto-teste com um HOME temporário, põe essa pasta no PATH
  (`PATH="$HOME/.local/share/jdtls/bin:$PATH" HOME=/tmp/… DXTUTOR_SELFTEST=…`) — senão o passo
  `lsp-java` diz que o servidor não foi encontrado (e verifica que o editor mostra o aviso).
- **Quem usa cada função (ADR-0018 G2).** Só Rust e por NOME, sem servidor: `file_usages`
  (`tutor_eval::codemap::file_usages`) dá a conta de cada função com o texto do ecrã, e o `symbol_relations` a lista; a
  mesma regra nos dois, para os números baterem certo. Cada ficheiro do projecto guarda a sua conta até a data ou o
  tamanho mudarem (este repositório, 505 ficheiros em debug: 3,5 s da primeira vez, 78 ms depois). O pedido é ao abrir e
  após uma pausa na escrita, nunca a cada tecla; entretanto `domain/usages.ts::placeUsages` põe cada conta na linha onde
  a função está agora. A nota é uma `.us-inline` do realce (`app/line-lens.ts`; entra no `clearMarks`), por baixo da
  textarea: o clique procura-a com `elementsFromPoint`. Não há espaço por cima da linha porque a textarea tem de ter as
  mesmas linhas do realce. Testes: `cargo test -p tutor-eval codemap`, `tests/lsp.usages.test.ts`, passo `usages`.
  Uma worktree do mesmo repositório dentro da pasta (`.worktrees/`) não conta; um submódulo conta. Um nome escrito num
  atributo (`#[serde(default = "f")]`) é um uso, e um método de `impl Trait for` sem usos por nome não leva nota.
