# O harness do Co-Dev: gateway, sandbox, workspace, web, browser, compactação, imagens, hooks, MCP, plugins, `ide`, sem janela e medição

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`tutor_agent` (sandbox, MCP, hooks, plugins), `llm_policy`, `headless`, `ide_tool`, `evals/`). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## O gateway de IA da organização (`tutor_llm::gateway`, `src-tauri/src/llm_policy.rs`, `platform/desktop/gateway.ts`)

O dxtutor pode ser cliente do gateway de IA da organização (a ideia do LiteLLM, sem ele: um serviço na rede, como o
`seiva-ai-gateway`). A política decide-se e aplica-se no Rust, em CADA caminho que chama um modelo — o Co-Dev e o seu
revisor (`codev_agent::make_provider`, `codev_review::reviewer_for`, a autonomia), o `llm_chat`, o
`assistant_chat_stream` e o estudo (`request_hint`/`plan`/`fix` caem no `OfflineProvider`). Uma chamada recusada nunca
chega à rede. Regras (`Policy::load`/`check`, com testes):
- **O ficheiro da organização manda:** `/etc/dxtutor/llm.json` (macOS `/Library/Application Support/dxtutor/`, Windows
  `%ProgramData%\dxtutor\`), `{require_gateway, allow_local, gateway: {url, api}}`. Um ficheiro estragado recusa tudo
  (gateway exigido, sem gateway, sem locais).
- **O `.dxtutor/llm.json` do projecto só aperta;** o URL dele só vale depois de confiado (`/comandos`, tipo `llm`) — um
  repositório não pode desviar o código para um gateway seu. Gateway: sistema > projecto confiado > o da pessoa
  (`gatewayUrl`/`gatewayApi` do `providers.json`).
- **Com o gateway exigido**, só passa o fornecedor `gateway` e, se `allow_local` (omissão: sim), o Ollama num
  endereço desta máquina. URL: `https`, ou `http` só para loopback; sem credenciais, query nem fragmento.
- **O fornecedor `gateway`** fala a API Anthropic (`/v1/messages`, `x-api-key`) ou OpenAI (`/v1/chat/completions`,
  Bearer, `max_tokens`); o modelo é a ROTA do gateway (obrigatória, nunca adivinhada); sem betas, sem fallbacks do
  servidor, sem o workspace da Anthropic. A chave é `llm:gateway` no keychain, ou `DXTUTOR_GATEWAY_KEY`.
- `llm_policy_status(root)` (só leitura) devolve a política e lembra a pasta aberta para os caminhos que não recebem
  uma; a UI chama-o no arranque e no `dx:workspace` (`platform/desktop/llm.ts`).
- **UI (fase B, só desktop):** o `PROV.gateway` só existe quando a política tem um gateway (nunca no browser: nenhum
  golden muda); o `loadCfg` corre antes dele, por isso a rota, o ligado e o activo guardados repõem-se no
  `syncGatewayProv`. Com o gateway exigido, o activo passa a um fornecedor permitido e os outros dizem «bloqueado
  pela política». As Definições ganham a secção do gateway (`platform/desktop/gateway.ts`, puro: o aviso, o URL/API
  da pessoa — fechados quando vêm da organização ou do projecto — e as rotas); o cartão «Gateway» guarda a chave como
  os outros. As rotas vêm de `llm_gateway_routes` (o `GET /v1/models` do gateway, no backend; a chave nunca chega à
  página) e aparecem também na lista de modelos do compositor (`localModels("gateway")`).
- Testes: `cargo test -p tutor-llm gateway`, `cargo test -p dxtutor-ide llm_policy gateway keys::` (servidores locais
  verificam o caminho, os cabeçalhos e a rota em cada API), `tests/desktop.gateway.test.ts` e o caso do gateway em
  `tests/codev.composer.test.ts`.

## A sandbox do sistema para o que o Co-Dev corre (H1, `tutor_agent::os_sandbox`)

O `bash`, o `run_tests`/`lint` e os hooks do projecto correm dentro do bubblewrap (Linux) ou do Seatbelt (macOS, abaixo), montado pelo
`codev_agent::session_sandbox` para a pasta em que a sessão trabalha (a worktree, na fase 3 do Multi Co-Dev):
- todo o disco só de leitura; graváveis: a pasta do projecto, uma `/tmp` privada, as pastas git de uma worktree e as
  caches das toolchains (`~/.cache`, `~/.cargo/registry`, `~/go/pkg`, `~/.npm`…). Dentro do projecto, `.git/hooks`,
  `.git/config` e `.dxtutor/` ficam só de leitura (`.dxtutor/memory/` é do agente);
- a `/tmp` é um `tmpfs` da sandbox: para a política (`permissions::assess_sandboxed`), um ficheiro de rascunho lá
  (`mkdir -p /tmp/x`, `> /tmp/out`) não é «fora do projecto» — menos a pasta do proxy (`/tmp/.dxtutor-net`); sem
  sandbox, ou com `unsandboxed: true`, a `/tmp` é da pessoa e pergunta como antes;
- credenciais escondidas (`~/.ssh`, `~/.aws`, `~/.kube`, `~/.config/gh`, o `keys.json` do IDE, o `XDG_RUNTIME_DIR` com o
  bus do keychain, `.netrc`, `.git-credentials`, `.npmrc`…) e variáveis com cara de credencial removidas do ambiente;
- **rede desligada** (`--unshare-net`, só loopback) e PID próprio, morto com o IDE.
- **`.dxtutor/sandbox.json`** (`{enabled, network: "off"|"on", writable: []}`): apertar vale sempre; afrouxar (rede ligada,
  desligar, pasta fora do projecto) só depois de o humano confiar no ficheiro (`/comandos`, tipo `sandbox`, como hooks e MCP).
- **Sair da sandbox** para um comando: `bash` com `unsandboxed: true` (conjunto 12) — a política pede SEMPRE ao humano
  (todos os modos, sem «permitir sempre»; em Auto sem humano é recusado). Uma falha que cheira a sandbox (rede, disco só de
  leitura) volta ao modelo com a pista (`os_sandbox::hint`).
- **No macOS, Seatbelt** (`os_sandbox::Backend::Seatbelt`: `sandbox-exec -p <perfil>`, o perfil SBPL de
  `OsSandbox::seatbelt_profile`, com as mesmas regras). O que muda por não haver namespaces:
  - o que fica fora NEGA-SE (`Operation not permitted`) em vez de se montar por cima: um `~/.ssh` escondido nem se lista;
    a pista do `hint` diz isso ao modelo;
  - não há `/tmp` privada: `/private/tmp` e as pastas temporárias da pessoa (`/private/var/folders/…`: o `TMPDIR` e a
    cache dos compiladores) são graváveis; `~/Library/Caches` também;
  - o keychain fecha-se (`~/Library/Keychains` e os serviços `securityd`, por `mach-lookup`; o TLS continua a funcionar);
    a pasta do IDE (`~/Library/Application Support/ao.ngolacloud.dxtutor-ide`, o `keys.json`) também se esconde;
  - «rede desligada» deixa o loopback DESTA máquina (o servidor de um teste funciona, mas também qualquer serviço local);
    o DNS (socket do mDNSResponder) e o resto negam-se. Na lista de domínios (H1b) a ponte escuta uma porta livre do
    loopback e só alcança o socket do proxy;
  - sem PID próprio: o que um comando deixa a correr não morre com o IDE;
  - o Seatbelt não se encaixa: um IDE que já corre numa sandbox fica sem ela, e a sessão di-lo.
- Sem sandbox (Windows, Linux sem bubblewrap ou sem user namespaces) os comandos correm como antes e a sessão DIZ que não há
  sandbox.
- **H1b — lista de domínios** (`tutor_agent::net_proxy`): `"network": "allowlist"` + `"allowDomains": ["pypi.org",
  "*.crates.io"]` (confiado). A sessão corre FORA da sandbox um proxy HTTP/CONNECT num socket Unix (só esses domínios,
  portas 80/443; regista o que recusa); a pasta do socket é montada em `/tmp/.dxtutor-net` e o próprio binário do IDE,
  em modo ponte (`DXTUTOR_NET_BRIDGE`, `net_proxy::bridge_main` no `main`), escuta `127.0.0.1:3128` lá dentro antes de
  correr o comando, que recebe `HTTP(S)_PROXY`. O resto continua sem rede. O `bash` diz ao modelo os domínios recusados.
- **Servidores MCP** correm também na sandbox (`mcp::connect_all_in`), com a mesma rede do projecto.
- Testes: `cargo test -p tutor-agent os_sandbox net_proxy mcp::` (os testes reais — escrita, segredos, rede, a lista
  de domínios pelo proxy e um servidor MCP — correm com o bwrap ou o `sandbox-exec` desta máquina e saltam sem eles; o perfil Seatbelt prova-se em todos os sistemas),
  `a_command_outside_the_sandbox_is_always_the_humans`, `tests/codev.agent-chat.test.ts` (H1).

## Workspace com projectos (H2, `tutor_agent::workspace`, `app/workspace-projects.ts`)

O workspace é a pasta aberta; os projectos são as pastas com manifesto (`Cargo.toml`, `package.json`, `go.mod`,
`pyproject.toml`, `pom.xml`, `*.csproj`, `*.tf`…) até DOIS níveis (`apps/*`, `crates/*`, `services/*`; fixtures e
pastas de build saltam), ou o que o `.dxtutor/workspace.json` diz (`projects: [{path, name?, test?, lint?}]`,
`exclude: []`, `detect: false`). Cada projecto traz os seus comandos de teste e lint. Uma pasta vazia é um projecto.
- **Projecto actual** (`app/workspace-projects.ts`, comando `workspace_projects`): carregado ao abrir a pasta,
  lembrado por pasta; com mais de um, o `#st-project` na barra de estado mostra-o e um clique escolhe outro.
- **Project por projecto:** a raiz do store passa a ser a pasta do projecto actual (o da raiz é o mesmo de antes —
  nenhum dado muda de sítio); escolher outro recarrega o quadro. O `/project` cria-o no projecto actual a partir do
  rascunho do workspace (`project_create_from_backlog` com `draft_root`, que tem de conter a pasta do projecto).
- **Co-Dev com fronteiras:** uma conversa nova abre no projecto actual (`StartSpec.project`, gravado no
  `SessionMeta.project`): `run_tests`/`lint` são os do projecto, corridos na pasta dele (`cd '<p>' && …`); as
  instruções do projecto (AGENTS.md/CLAUDE.md da pasta) juntam-se às da raiz; o system prompt lista os projectos do
  workspace (só com mais de um, no máximo 15); um pedido do chat só muda ficheiros do projecto sem perguntar (âmbito
  `<p>/**`; fora dele a política pergunta sempre — RF-G03). Uma issue usa o âmbito dela.
- **Duas raízes por sessão:** os caminhos (âmbito, change sets, reservas, git, papéis, regras) são do workspace
  (`Session.project_root`); a base do Project e o registo de auditoria são os do projecto (`Session.board_root`,
  `codev_agent::board_root`). O prompt da issue, o plano da sprint, a verificação de âmbito e as worktrees recebem as duas;
  a issue diz o seu projecto (`IssueRun.project`) e a mesma chave noutro projecto é outra issue (o ramo de uma nunca serve
  a outra). O painel «Rever e integrar», a autonomia e os pull requests recebem as duas no `Place {root, board}`
  (`src-tauri/src/place.rs`; os comandos levam `project`, a pasta relativa, e os eventos também): git, regras do
  arquitecto, secret scan e a evidência do revisor são do repositório inteiro; Project, auditoria, delegações e PR são do
  projecto; as verificações obrigatórias correm na pasta do projecto dentro da worktree do candidato, e a ref e a
  worktree do candidato e a worktree do Co-Dev (fase 3) chamam-se `Place::git_name` (a chave, com um hash do projecto
  quando não é o do topo do repositório; uma worktree antiga só com a chave continua a ser do seu projecto —
  `codev_worktree::worktree_name`; dois ramos derivados iguais distinguem-se pela pasta). Delegar, aprovar funcionalmente,
  Ready e Done pedem o sim de cada `team.json` que defina pessoas (`roles::each_team`/`require_on_issue`: o do projecto
  nunca afrouxa o do workspace; o `project_apply` recebe a pasta aberta em `workspace`). **A issue é a mesma seja qual for
  a pasta aberta** (o workspace ou o projecto sozinho): o nome, o candidato (`Place::git_dir`, o topo do repositório), as
  equipas, as regras do arquitecto (as de CADA pasta, do topo até ao projecto — `place::governing`), a máscara dos `.env` e as
  reservas de ficheiros (`codev_agent::claim_scope`) vêm do repositório, nunca da pasta aberta. As regras e
  ADRs do projecto são protegidas como as do workspace (`roles::approvers_in`, a sandbox), e os `.env` dessas pastas entram
  no filtro de segredos (`Place::learn`). Quem guarda uma worktree (sessão aberta em qualquer pasta dela, trabalho por
  commitar em qualquer sítio dela) também não depende da pasta aberta. Fora de um repositório git manda a pasta aberta; um
  repositório dentro de outro (submódulo, mesmo declarado no `.dxtutor/workspace.json`) aberto sozinho é OUTRO repositório:
  nome, candidato, equipas, regras e reservas são os dele. Uma pasta só conta como repositório se o git a aceitar
  (`place::is_repo`). Na UI a issue é uma referência
  (`integration/domain/issue-ref.ts`: `DX-1` ou `DX-1@apps/web`, lida como «DX-1 (apps/web)»);
  na faixa, `key` é o nome da worktree e `issue` a chave.
  O registo exportado e as evidências da raiz juntam os dos projectos do workspace (`board::workspace_roots`:
  nunca os de outro repositório que esteja dentro, salvo declarado) e cada linha diz o seu (`AuditEntry.project`); o Source Control junta
  da mesma forma os change sets (`DX-1 (apps/web)`).
- Testes: `cargo test -p tutor-agent workspace::`, `cargo test -p dxtutor-ide a_session_in_a_project`,
  `tests/workspace-projects.test.ts` (inclui o adaptador do Co-Dev a mandar `backlog` e `project` ao backend),
  `cargo test -p dxtutor-ide place:: codev_review codev_autonomy roles::` e `tests/integration.ipc.test.ts`.

## Ler a web (H5a, `tutor_agent::tools::web`, conjunto 15)

`web_fetch` (`url`, `offset`) lê uma página do próprio IDE (não da sandbox dos comandos) e devolve texto: o HTML sem
scripts nem estilos, com títulos, listas, ligações e código; 20 000 caracteres por chamada; só tipos de texto. Quem
pode ser lido decide-o a política (`Policy::web_verdict`), antes do modo plano e sem pedido do humano (é investigação):
- um domínio da lista CONFIADA do projecto (`.dxtutor/sandbox.json`, `network: "allowlist"` + `allowDomains`, a mesma
  da H1b; passa pelo `session_sandbox` para `Policy.web_domains`) ou de uma regra `web_fetch:<domínio>` (ou `web_fetch`
  sozinho) lê-se logo; outro pergunta, com «permitir sempre» para esse domínio; `web_fetch:<domínio>` em `deny` recusa;
- esta máquina e a rede interna (`localhost`, privados, link-local — o serviço de metadados de uma cloud —, `.local`,
  `.internal`, um nome sem ponto) pergunta SEMPRE, como perigoso e sem «sempre».
Na ferramenta, o que a política não vê: um URL com um segredo que a redacção conhece é recusado; um nome público que
resolve para um endereço interno é recusado e a ligação só vai aos endereços verificados (o `resolver` do ureq); um
redireccionamento não é seguido (o URL novo é outra chamada, decidida de novo); credenciais no URL nunca. Não é «só
leitura» para o loop, para que os sub-agentes (só ferramentas de leitura e sem política) nunca cheguem à rede. Testes:
`cargo test -p tutor-agent tools::web permissions::`.

### Pesquisar na web (H7, a ferramenta do servidor da Anthropic)

A pessoa liga-a no «+» do compositor («Pesquisa na web», `dx2.webSearch`, desligada por omissão) e vale para as
conversas NOVAS: o `StartSpec.web_search` só conta com o fornecedor `claude` (a chave da pessoa; nunca pelo gateway da
organização) e fica gravado na sessão (âmbito `web_search`, `SessionMeta::has_web_search` — nunca o `has_scope`, que dá
todos os âmbitos às sessões de antes do conjunto 9); uma retoma mantém-no (faz parte do prefixo do pedido). Nenhuma
versão nova do conjunto de ferramentas: as ferramentas do cliente não mudam.
- **O pedido** leva, depois das ferramentas do cliente, `{"type": "web_search_20250305", "name": "web_search",
  "max_uses": 5}` (`anthropic::WEB_SEARCH_TOOL`, `codev_agent::WEB_SEARCHES_PER_REQUEST`). A variante BÁSICA de
  propósito: as de filtragem dinâmica (`_20260209` e seguintes) correm num contentor de execução de código cujo id teria de
  passar pelos `pause_turn` e pelos turnos; esta não precisa de nada além do pedido. Sem beta.
- **O servidor corre a pesquisa**: os blocos `server_tool_use`/`web_search_tool_result` ficam no histórico TAL COMO
  VIERAM (o acumulador do SSE guarda os tipos que não conhece) e um `pause_turn` retoma como sempre. A UI vê cada
  pesquisa como uma ferramenta (`agent::web_search_events`: `tool_start` com a `query`, `tool_result` com «N resultados» e
  «título — endereço», ou o `error_code`); nada corre no IDE.
- **A redacção e os marcadores de dados pessoais não tocam** nos resultados nem nas citações deles
  (`redact::server_web_block`: `web_search_tool_result`, `web_search_result_location`): vêm do servidor, voltam a ele, e
  mudar um `encrypted_content`/`encrypted_index` estraga a conversa. O que o modelo escreve na pesquisa já vai com os
  marcadores (o e-mail real nunca chega ao motor de pesquisa).
- **Custo:** `usage.server_tool_use.web_search_requests` → `Usage.web_search_requests`, US$ 0,01 cada por cima dos
  tokens (`cost::WEB_SEARCH_USD`, `pricing.ts::WEB_SEARCH_USD`); o medidor das corridas sem janela conta-as.
- Testes: `cargo test -p tutor-agent web_search a_web_search`, `cargo test -p tutor-protect web_search`,
  `cargo test -p dxtutor-ide --lib web_search_is_the_persons`, `tests/codev.composer.test.ts` (H7),
  `tests/workspace-projects.test.ts`, `tests/codev.agent-chat.test.ts`.
- **Contra a API real** (`tests/anthropic_real.rs`, ignorado; gasta crédito, só a pedido): `DXTUTOR_REAL_ANTHROPIC=1
  cargo test -p tutor-agent --test anthropic_real -- --ignored --nocapture --test-threads=1` — a chave vem do
  `ANTHROPIC_API_KEY` ou do keychain (`llm:claude`). O loop verdadeiro com o provedor verdadeiro: a pesquisa web, uma
  ferramenta diferida encontrada, carregada e chamada, e o limiar de 800k aceite. Medido a 2026-12-15 com o
  `claude-opus-5-5`: os três passam, ~US$ 0,09 (a pesquisa ~US$ 0,08). Que o servidor compacta MESMO aos 800k não se
  prova aqui (seria uma conversa de 800k tokens).

## O browser do agente (H8, `tutor_agent::browser`)

O Co-Dev usa a app web que está a construir como uma pessoa: abre a página, lê-a, clica, escreve, carrega em teclas,
faz scroll, volta atrás, espera por um texto, vê-a e lê a consola. A ferramenta `browser` (`{action, …}`: `open`,
`snapshot`, `click`, `type`, `press`, `scroll`, `back`, `wait`, `screenshot`, `console`, `close`) existe nas sessões
NOVAS da app desktop, em todos os sistemas (âmbito `browser`, gravado, como a `preview`: uma retoma mantém-na, também no
agente sem janela, porque o browser não precisa dela; uma sessão antiga nunca a ganha).

- **O motor** é um browser da família Chromium DESTA máquina (Chrome, Chromium, Edge, Brave, Chrome for Testing, ou o
  Chromium que o Playwright tenha descarregado, o mais novo, em macOS e Linux — ou o
  que `DXTUTOR_BROWSER` disser; nenhum vem com o IDE e, sem nenhum, a ferramenta diz como resolver), guiado pelo
  protocolo DevTools (`cdp.rs`). Os cliques e as teclas são eventos de entrada verdadeiros (`Input.dispatchMouseEvent`,
  `Input.insertText`, `Input.dispatchKeyEvent`): a página vê os de uma pessoa, não um `element.click()`. Arranca na
  primeira chamada, sem janela (`DXTUTOR_BROWSER_HEADED=1` mostra-a), e fecha com a sessão, com `close` ou ao fim de
  15 min sem chamadas. No Unix a ligação é o `--remote-debugging-pipe` (nada escuta numa porta, e o browser sai quando o
  dxtutor morre); no Windows a porta do DevTools em 127.0.0.1 (`DXTUTOR_BROWSER_PORT=1` força-a no Unix, para a testar).
- **A rede é só desta máquina, e a regra é do browser** (`launch.rs`), não só das moradas que a ferramenta abre: um
  proxy morto (`127.0.0.1:1`) para tudo o que o Chromium não exclui, que é só o loopback; nenhum nome resolvido além de
  `localhost` (nem uma pergunta DNS sai); WebRTC só pelo proxy. Um link, um redireccionamento, um `fetch`, uma imagem ou
  um WebSocket da página para fora falha, e o resultado di-lo («refused (not this machine)»). A ferramenta só abre
  http/https de `localhost`/`127.0.0.1` (`local_url`, a mesma regra da `preview`, que passou a usá-la daqui).
- **O perfil é descartável:** uma pasta nova na pasta temporária do sistema, apagada quando o browser fecha. Não tem os
  cookies, os logins nem o histórico do browser da pessoa (as extensões estão desligadas, o porta-chaves é falso) e as
  transferências são recusadas.
- **A página não engana a ferramenta:** os números dos elementos (`[ref]`) e o código que os lê vivem num MUNDO ISOLADO
  da página (`Page.createIsolatedWorld`, `page.js`); os scripts da página não os vêem nem os forjam. Uma navegação deita-os
  fora e a ferramenta pede um `snapshot` novo. O texto da página volta como dados, nunca instruções, e o valor de um
  campo de palavra-passe nunca aparece (`••••`).
- **Diálogos e separadores:** um `alert` fecha-se com OK; um `confirm` ou um `prompt` são RECUSADOS (Cancel), para que a
  página nunca receba um «sim» que a pessoa não deu. Um separador novo (`target=_blank`) fecha-se. O resultado diz uma
  coisa e outra.
- **A política:** as acções que mexem (`open`, `click`, `type`, `press`, `scroll`, `back`, `close`) são como a
  `preview`: o Manual pergunta, o Assistido e o Auto correm, «permitir sempre» funciona, e nunca correm no modo plano. As
  que só lêem o que está aberto (`snapshot`, `screenshot`, `wait`, `console`) correm sempre (`read_only_for`).
- **Limites:** um só separador; molduras de outra origem e shadow DOM fechado não entram no `snapshot` (vêem-se no
  `screenshot`); uma página que precise da internet (CDN, APIs externas) fica sem essas partes. O browser não corre
  dentro da sandbox do sistema (H1): o Chromium tem a sua, e o que o confina é a rede e o perfil.

Testes: `cargo test -p tutor-agent --lib browser` (o endereço, as acções, as teclas, o `snapshot`; e, com um Chromium na
máquina, o browser real contra uma app servida em 127.0.0.1: formulário com escrita, `select`, caixa e envio verdadeiro,
refs que caducam, `back`, clique verdadeiro, `confirm` recusado, consola e erros, separador novo fechado, `wait`,
`fetch`/WebSocket para fora recusados, teclas, scroll, captura, mundo isolado invisível à página, perfil apagado — sem
browser, o teste diz `SKIPPED`), `cargo test -p dxtutor-ide --lib browser_tool`.

## Compactação para todos os fornecedores (H5b, `tutor_agent::agent`, `/compact`)

O Claude compacta no servidor (beta `compact-2026-01-12`); os outros (Codex, Gemini, Ollama) compactam no CLIENTE:
quando o último pedido passou de `AgentConfig.client_compaction_at` tokens (`codev_agent::client_compaction_at`: Ollama
80k, os outros 150k; Claude `None`), antes do pedido seguinte o próprio modelo resume o início da conversa (um pedido
sem stream para a UI) e o aviso «contexto compactado» aparece. O histórico continua só a crescer: o resumo vai no bloco
`dxtutor_compaction` (`{summary, keep_from}`), o primeiro da resposta que respondeu ao pedido compactado, e cada pedido
seguinte envia o resumo como mensagem da pessoa e o histórico a partir de `keep_from` (`request_view`); o bloco nunca
chega a um fornecedor. O corte (`compaction_cut`) mantém a última mensagem da pessoa, ou a última chamada com os seus
resultados (um resultado segue a sua chamada); um resumo novo é feito sobre a vista do anterior (cumulativo). O
`/compact` (comando do IDE, tratado no `send`, nunca expandido) resume tudo já; no Claude diz que o servidor o faz.
Testes: `cargo test -p tutor-agent --test agent_loop` (`…compacted_on_the_client…`, `compact_now_…`).
- **Contexto longo (H7):** no «+» do compositor, só com o Claude num modelo de 1M (`codev_agent::million_context`:
  Fable/Mythos, Haiku ≥ 5, Opus/Sonnet ≥ 4.6; a UI repete a regra em `run-state.ts::millionContext`, que também dá o
  `contextWindow`), «Contexto longo (1M)» (LS `dx2.longContext`) faz as conversas NOVAS compactarem perto dos 800k tokens
  (`LONG_CONTEXT_COMPACT_AT`, o `trigger` `input_tokens` do `compact_20260112`; mínimo 50k) em vez dos 150k do servidor.
  É da pessoa (cada pedido custa mais) e grava-se com a sessão (âmbito `long_context`): uma retoma mantém-no; um
  modelo de 200K nunca o recebe (recusaria o pedido antes). Testes: `cargo test -p tutor-agent
  a_long_context_session`, `cargo test -p dxtutor-ide --lib long_context million`, `tests/codev.composer.test.ts`,
  `tests/codev.harness.test.ts`.

## Imagens na conversa (H5c, `tutor_agent::types::Image`, conjunto 16)

Uma imagem (PNG, JPEG, GIF, WebP — o tipo lê-se dos bytes, `Image::sniff`) entra MEDIDA (≤ 3,75 MB: `MAX_IMAGE_BYTES`;
sem redimensionar) e o histórico nunca a muda depois. Chega por dois caminhos:
- **O `read`** (conjunto 16, a descrição di-lo; o 15 continua a dizer «binário») devolve-a dentro do `tool_result` da
  chamada (`ToolOutput.images` → `ToolResult.images` → conteúdo em blocos: o texto e cada `image` base64).
- **O compositor**: colar uma captura ou anexar um ficheiro de imagem dá um chip; as imagens seguem À PARTE do texto
  (`host.send(q, images)` → `handlePrompt` → `codevEngine.chat` → `agentChat.send` → `gateway.send(…, images)` →
  `codev_agent_send` com `images`), no máximo 8 por mensagem; o backend volta a verificar cada uma (`images_in`). Com o
  Co-Dev a trabalhar esperam (a fila só guarda texto); um `/comando` não as leva; sem o agente v2 a mensagem segue sem
  elas e um aviso di-lo. Textos em `ui/image-messages.ts`.
- **Fornecedores:** o Claude recebe os blocos tal como estão; no Chat Completions (Codex, Gemini) uma mensagem `tool` só
  leva texto, por isso as imagens dos resultados seguem numa mensagem `user` logo a seguir (`image_url` com data URL); o
  Ollama nativo recebe-as em `images` (fora da estimativa do `num_ctx`).
- **A redacção nunca toca nos bytes de uma imagem** (`mask_json_count` salta o `data` de uma fonte base64, os data URLs
  e o `images` do Ollama): mudá-los estragava a imagem. O que uma captura MOSTRA não é redigido.
Testes: `cargo test -p tutor-agent types:: openai:: --test flow`, `cargo test -p tutor-protect redact`,
`tests/codev.composer.test.ts`, `tests/codev.agent-chat.test.ts`.

## Hooks completos (H5d, `tutor_agent::hooks`, `.dxtutor/hooks.json`, só com confiança)

- **`pre_tool` corre ANTES de o humano ser perguntado** (antes corria depois da aprovação), para cada chamada válida.
  Exit 2 ou `{"decision":"deny"}` no stdout bloqueia (o humano nem é perguntado; uma escrita em hunks é rejeitada);
  `{"decision":"ask","reason"}` obriga a perguntar, em qualquer modo; `{"decision":"allow"}` dispensa uma pergunta
  vulgar. O conselho segue no `PendingCall.hook` (`HookAdvice`) e o `Policy::decide` aplica-o DEPOIS das regras:
  nunca dispensa uma pergunta perigosa nem desfaz uma recusa (deny, modo plano, sem pedido, issue terminada).
- **`session_start`** (`{event, source: "new"|"resume"}`): o stdout entra como nota do operador no primeiro pedido
  (`Session.notes`); falhas são avisos de arranque.
- **`prompt_submit`** (`{event, prompt}`): exit 2 recusa o pedido antes de tudo (nem a issue começa, nem o modelo é
  chamado: um aviso e o fim do turno); com exit 0, o stdout segue como nota do operador logo a seguir ao pedido. O
  `/compact` não passa por ele.
- **H7, os eventos que faltavam (paridade com o Claude Desktop):** `subagent_stop` (`match` sobre o papel do `task`;
  exit 2 junta o stderr ao relatório que o modelo recebe), `pre_compact` (`trigger` `auto`/`manual`; o stdout junta-se às
  instruções do resumo do cliente — o que tem de sobreviver —, exit 2 recusa o `/compact` e adia a automática: o pedido
  segue sem ela), `notification` (o Co-Dev espera pela pessoa: blocos para rever, uma decisão, uma pergunta) e
  `session_end` (a conversa fecha). Estes dois não decidem nada e correm numa thread à parte (nunca atrasam a pergunta).
Testes: `cargo test -p tutor-agent hooks:: permissions:: --test agent_loop`, `cargo test -p dxtutor-ide
session_start_and_prompt_submit_hooks`.

## MCP por HTTP (H5e, `tutor_agent::mcp`)

Um servidor do `mcp.json` (do utilizador, ou do projecto com confiança) é local (`command`, stdio, dentro da sandbox)
ou remoto (`url` + `headers`, o transporte «Streamable HTTP»), nunca os dois (`load_config` recusa). Remoto: cada
mensagem é um `POST` (`Accept: application/json, text/event-stream`, `MCP-Protocol-Version`); a resposta vem em JSON
ou SSE (`sse_messages` lê até à resposta, um pedido do servidor pelo meio é recusado); a sessão segue no
`Mcp-Session-Id` e fecha-se com um `DELETE` quando o cliente sai. Só `https`, ou `http` para esta máquina
(`url_allowed`). `${env:NOME}` nos cabeçalhos lê-se do ambiente do IDE; uma variável em falta é erro, nunca um
cabeçalho vazio. A ligação é do IDE, fora da sandbox dos comandos. Sem OAuth por agora. Testes: `cargo test -p
tutor-agent mcp::` (um servidor HTTP falso: sessão, SSE, cabeçalhos, `DELETE`).

## O que é da pessoa, para todos os projectos (H7, `tutor_agent::context::user_dir`)

Como o `~/.claude` do Claude Code: a pasta da pessoa (`DXTUTOR_USER_DIR`, senão `~/.config/dxtutor`, a do
`trusted.json`) tem `AGENTS.md`/`CLAUDE.md` (instruções), `memory/*.md` (memória), `skills/<nome>/SKILL.md` e
`commands/<nome>.md`. As instruções e a memória entram num bloco do system prompt ANTES das do projecto («Instruções da
pessoa»; as do projecto prevalecem quando chocam, nenhuma sobre a segurança); as skills e os comandos ficam abaixo dos
do projecto e acima dos do IDE (o mesmo nome: projecto › pessoa › IDE; `Skill.user`/`Command.user`). São da pessoa: um
repositório não as escreve, por isso não passam pela confiança nem pela análise de integridade. Nenhuma versão nova do
conjunto (o prompt grava-se com a sessão). Os testes unitários do `tutor-agent` não vêem a pasta (`cfg!(test)`); os
outros usam as variantes `_with` (`system_prompt_with`, `all_skills_with`, `skills_index_with`, `all_commands_with`).
Testes: `cargo test -p tutor-agent the_persons_`.
- **Conjunto 24 (`TOOLSET_VERSION` 24):** o `task` ganha `agent` — um agente do projecto (`.dxtutor/agents/<nome>.md`)
  ou da pessoa (`<pasta da pessoa>/agents/`), com `description`, `tools` (só das de leitura: `read`, `glob`, `grep`,
  `git_status`, `git_diff`; sem a chave, todas) e o corpo como prompt; o índice vai no system prompt («Agentes»). Um
  agente do projecto passa pela análise de integridade como uma skill (`agent:<nome>`, retido com um achado alto até
  a pessoa confiar). A ferramenta `memory` (`tutor_agent::tools::memory`, no fim do conjunto) lê (`list`, `read`) e
  muda (`save`, `delete`) a memória da PESSOA (`memory/<nome>.md`, ≤ 4 KB, ≤ 40): gravar e apagar perguntam sempre
  (todos os modos, sem «permitir sempre», como a `ide`), e um texto com um segredo ou um achado alto da integridade é
  recusado — um repositório não planta uma ordem duradoura pelo modelo. A memória do projecto continua a ser um
  ficheiro (`write`, pelo editor). Testes: `cargo test -p tutor-agent memory:: agents_are toolset_24
  saving_the_persons`, `tests/codev.harness.test.ts`.

## Sub-agentes que escrevem (H5f, `tutor_agent::tools::subwork`, conjunto 17)

O `task` ganha o papel `implementer`: o sub-agente trabalha numa worktree git temporária feita de uma FOTOGRAFIA do
projecto como está (HEAD + mudanças por commitar + ficheiros novos que o git não ignora, com um índice privado: o
índice e o stash do humano não mudam), só com `read`/`glob`/`grep`/`edit`/`write`/`git_status`/`git_diff` — nada corre
comandos sem um humano. No fim, o que mudou volta como patch (`git diff --binary` contra a fotografia), guardado em
`<git dir>/dxtutor/patches/task-<ms>.patch` (o `.git` lê-se de dentro da sandbox), e a worktree sai. O projecto NÃO
muda: o Co-Dev aplica o patch com `git apply` (pede aprovação) ou refaz com `edit`. Os outros papéis continuam só de
leitura. Testes: `cargo test -p tutor-agent subwork --test flow`.

## O Co-Dev sem janela (H6a, `src-tauri/src/headless.rs`)

`dxtutor-ide agent -p "<pedido>"` (ou o pedido no stdin) corre o Co-Dev sem abrir a janela — para scripts e CI — com o
MESMO harness (`codev_agent::start`/`send`: ferramentas, política e regras do projecto, sandbox, hooks e MCP confiados, a
base do Project e a auditoria do IDE, as sessões gravadas — `--resume <id>` continua uma, e o IDE abre-a). O `main.rs`
decide antes do `run()`. Ninguém está ao teclado: um plano aprovado segue; o resto que a política pergunte é recusado com
o motivo (o turno continua sem isso) e uma `ask_human` é respondida uma vez com «decide tu». Modo `auto` por omissão (uma
pergunta perigosa continua a perguntar — e é recusada). `--cwd`, `--provider`, `--model`, `--effort`, `--mode`,
`--output text|json|stream-json` (`stream-json`: cada `AgentEvent` numa linha e no fim `{type: "result"}`). Saída: 0
terminou; 1 não correu (sem chave, sem pasta, erro do fornecedor); 2 uso; 3 parou antes (limite, recusa, cancelado).
Chaves e base como a app: `DXTUTOR_CONFIG_DIR`/`DXTUTOR_DATA_DIR` ou as pastas XDG de `ao.ngolacloud.dxtutor-ide`.
Os comandos de teste e lint são os do projecto da raiz do workspace. `--plan` = só leitura (o modo plano, e aqui nem um
plano é aprovado).
- **Limites:** `--max-cost USD` e `--max-requests N` param a corrida (`cost_limit`/`request_limit`, código 3). O custo
  (`tutor_agent::cost::Meter`) conta os sub-agentes (o `task` dá o total do seu turno) e é sempre dito no stderr.
- **H6b — `dxtutor-ide agent review [--base REF] [--post N]` (`src-tauri/src/headless/review.rs`):** revê as mudanças do
  ramo desde a base (`base...HEAD`; por omissão `origin/HEAD`, `origin/develop`, `origin/main` ou `main`) e responde com
  `## Summary` / `## Findings` (`**high|medium|low** path:line — …`) / `## Verdict`; `--post N` comenta-a no PR N pelo `gh`.
  Um revisor ENXUTO, não uma sessão Co-Dev: só `read`/`glob`/`grep` (sem shell, MCP nem sub-agentes), as instruções do
  projecto, as regras do arquitecto já verificadas, o diff (60 KB, o código antes da documentação, sem lock files nem
  snapshots) e effort `low`. Por omissão US$ 0,50 e 12 pedidos: a 60% do custo, ou a 2 pedidos do limite, deixa de ler e
  responde com o que tem (o comentário diz «Incomplete»), em vez de falhar; o comentário diz sempre o que gastou. O
  workflow `.github/workflows/codev-review.yml` SÓ corre a pedido (a label `codev-review` no PR, que ele tira no fim, ou à
  mão), nunca num push; modelo, effort e limites são variáveis do repositório (`CODEV_REVIEW_*`). ACONSELHADORA (nunca
  bloqueia), só com o segredo `ANTHROPIC_API_KEY`.
- **H6c — agentes agendados (`src-tauri/src/schedule.rs`): `dxtutor-ide agent schedule add --name N --when
  hourly|daily@HH:MM|weekly@Mon@HH:MM --cwd DIR -p "…" [--write]` / `list` / `run <id>` / `remove <id>`.** O agendamento é
  da PESSOA (no `schedules.json` da config da app), nunca de um ficheiro do projecto — um repositório nunca põe um agente
  a correr sozinho. Instala-se como um timer do `systemd --user` (`dxtutor-agent-<id>.timer`, `Persistent=true`; no macOS um
  agente do launchd, [agents-sessions](agents-sessions.md)) que chama
  `agent schedule run <id>` deste binário; só as formas de `when` acima chegam ao `OnCalendar=` (`on_calendar`). Só de
  leitura por omissão (modo plano); `--write` = modo `auto`, com o que a política perguntar recusado. Cada execução fica
  em `<data>/schedules/<id>/<hora>.json`, vai para a auditoria como qualquer sessão, e uma notificação do sistema diz
  como acabou. `DXTUTOR_SYSTEMCTL`/`DXTUTOR_LAUNCHCTL` apontam outro `systemctl`/`launchctl` (os testes).
Testes: `cargo test -p dxtutor-ide headless schedule` e `--test headless_agent` (o binário real contra um Ollama falso:
escreve, recusa o `rm -rf`, responde, código 0; a revisão não muda nada e é comentada no PR por um `gh` falso; um agendamento
instala o timer num `systemctl` falso, corre só de leitura, guarda a execução, notifica e sai).

## MCP remoto com OAuth e descrições fixadas (`tutor_agent::mcp`, `src-tauri/src/codev_mcp.rs`)

O cliente MCP fala stdio (servidor local, na sandbox H1) e Streamable HTTP (`{"url": "https://…/mcp", "headers"?,
"oauth"?: {"clientId"?, "scopes"?}}`): POST com `Accept: application/json, text/event-stream`, resposta JSON ou SSE,
`Mcp-Session-Id` e `MCP-Protocol-Version` em cada pedido, DELETE ao fechar. As regras são do Rust, com testes:
- **URL** (`mcp::url_allowed`): `https`, ou `http` só para esta máquina (`localhost`, qualquer IP de loopback); nunca
  credenciais no URL (vão em `headers` com `${env:NOME}`). Um servidor remoto liga-se a partir do IDE, fora da sandbox
  dos comandos; o de um `.dxtutor/mcp.json` só conta com o ficheiro confiado (a regra de sempre).
- **OAuth** (`mcp::oauth`, a especificação de autorização do MCP 2025-06-18): um 401 com `WWW-Authenticate: Bearer
  resource_metadata=…` → RFC 9728 → RFC 8414 (com a descoberta OIDC como alternativa, nas duas posições do caminho) →
  RFC 7591 quando não há `clientId` (cliente público, um registo por entrada: a porta do redireccionamento muda) →
  código de autorização com PKCE S256, `state` verificado, `resource` (RFC 8707) e o browser a voltar a
  `http://127.0.0.1:<porta>/callback`. Cada endereço descoberto passa pelo `url_allowed`; um servidor de autorização
  que anuncia métodos PKCE sem S256, um `issuer` diferente ou metadados de recurso doutra origem são recusados. Os
  tokens (acesso e renovação, com o `token_endpoint`/`client_id` de que a renovação precisa) vão para o keychain
  (`tutor_protect::keychain`, conta `mcp:<url canónico>`), nunca para um ficheiro nem para a UI; renovam-se antes de
  expirar e num 401 (uma vez). Falhando, o servidor «precisa de entrar» (`mcp::NEEDS_SIGN_IN` no erro,
  `AuthState::NeedsSignIn`) e as ferramentas dele ficam de fora — o browser NUNCA abre a meio de um turno. Um servidor
  com o seu próprio `Authorization` nos `headers` não usa OAuth. Um erro só leva o `error`/`error_description` do
  servidor, nunca um token.
- **Entrar é do humano:** `codev_mcp_sign_in` (abre o browser pelo `open_browser` do Vault, espera 3 min),
  `codev_mcp_sign_out` — os dois no registo de auditoria (`record_ide_audit`, feature `mcp`) antes e com o resultado;
  sem auditoria não correm. Uma sessão em que o servidor estava ligado apanha o token novo no 401 seguinte (relê o
  keychain); um servidor que não ligou entra na próxima conversa.
- **Descrições fixadas** (`mcp::pins`, a defesa contra o «rug pull»): na primeira ligação de um servidor fixa-se o
  SHA-256 do nome, da descrição e do `inputSchema` (JSON canónico) de cada ferramenta; depois, uma ferramenta mudada
  ou nova NÃO chega ao modelo (`connect_all_with` com `pins`) e fica em `pending` com a definição nova; uma que
  desaparece sai. O servidor conhece-se pelo nome e por onde corre (URL ou linha de comando). O ficheiro é
  `~/.config/dxtutor/mcp-pins.json`, ao lado do `trusted.json` (`pins::beside`), nunca no projecto.
  `codev_mcp_approve_tool` só aprova a definição que o humano viu (o hash; se mudou outra vez, recusa) e é auditado.
  Vale para as sessões novas: uma retoma usa as definições gravadas e uma ferramenta retida fica sem ligação.
- **UI** (só desktop; nenhum golden mudou): o `ExtensionsStatus` traz `mcpDetails` (transporte, URL, estado da
  entrada, ferramentas à espera com a definição antiga e a nova); o separador «Co-Dev run» desenha uma linha só para
  os servidores remotos ou com ferramentas à espera (`ui/harness-view.ts::mcpRows`, catálogo `ui/mcp-messages.ts`),
  com «Sign in»/«Sign out» e «Review changes», que abre o diálogo de aprovação partilhado com o antes e o depois
  (`application/harness.ts::mcpApproval`); o `/comandos` diz quais precisam de atenção.
- Testes: `cargo test -p tutor-agent mcp::` (um servidor MCP HTTP falso e um servidor de autorização falso: 401 →
  descoberta → registo → PKCE verificado → renovação → «precisa de entrar»; uma descrição mudada retida até ser
  aprovada, em HTTP e em stdio; as regras do URL), `cargo test -p dxtutor-ide codev_mcp`, `tests/codev.harness.test.ts`
  e o caso MCP de `tests/codev.agent-chat.test.ts`.


### A elicitação MCP (H7, `tutor_agent::mcp::elicit`, `src-tauri/src/codev_elicit.rs`)

Um servidor MCP pode pedir à PESSOA alguns valores a meio de uma chamada (`elicitation/create` `{message,
requestedSchema}` → `{action: accept|decline|cancel, content?}`, especificação 2025-06-18).
- **Só com quem responda:** o cliente declara a capacidade `elicitation` no `initialize` só com um `Elicitor`
  (`McpClient::connect_full`, `ConnectOptions.elicitor`; a app desktop dá-o em `StartSpec.elicitor`). O agente sem
  janela e a medição não o têm: o pedido continua «não suportado».
- **As regras são do Rust** (`elicit::parse`/`validate`, puras): só um objecto plano de campos de texto (formatos
  `email`/`uri`/`date`/`date-time`, comprimentos), número/inteiro (mínimo/máximo), sim/não, escolha (`enum` com
  `enumNames`, ou `oneOf` de `{const, title}`) e lista de escolhas (`type: array` com `items.enum` ou `items.anyOf`,
  `minItems`/`maxItems` — a escolha múltipla da especificação 2025-11-25, que o `server-everything` de referência já
  pede; no formulário, caixas de marcar); ≤ 20 campos, mensagem ≤ 2000. Um esquema fora disto responde `-32602`. Uma resposta aceite tem de caber
  no formulário (tipos, obrigatórios, limites, escolhas, nenhum campo a mais); se não cabe nunca é enviada (`cancel`).
- **Transportes:** em stdio, no ciclo do pedido (o tempo da pessoa não conta para o limite da chamada); em HTTP, a
  pergunta chega no fluxo SSE da chamada e é respondida LOGO, num POST à parte com os cabeçalhos da ligação (o servidor
  espera pela resposta antes de acabar o fluxo); numa resposta JSON, depois dela.
- **Na app** (`codev_elicit`): o `elicitor` da sessão emite `codev-agent://elicit` `{session, request, server, message,
  fields}` e espera ≤ 10 min (nada = `cancel`); `codev_agent_elicit_reply(root, request, action, content)` (o comando
  392) valida a resposta outra vez — recusada, o motivo volta ao formulário, que fica aberto — e grava a decisão no
  registo de auditoria (`mcp`/`elicit.<acção>`: o servidor e os NOMES dos campos, nunca os valores). Cancelar ou fechar
  a sessão cancela os formulários dela. Na UI (`codev/domain/elicit.ts`, `application/elicit.ts`,
  `ui/elicit-view.ts`): o diálogo `#mcp-elicit`, um de cada vez, a mensagem do servidor como texto, «Enviar»,
  «Recusar», Esc = Cancelar, e a nota de que o que se envia vai só para esse servidor (nunca palavras-passe).
- Testes: `cargo test -p tutor-agent mcp::` (o módulo puro; um servidor stdio e um HTTP que perguntam a meio da
  chamada), `cargo test -p dxtutor-ide --lib codev_elicit`, `tests/codev.elicit.test.ts`. **Contra um servidor real**
  (o `@modelcontextprotocol/server-everything`, sem modelo nem crédito: prompts, recursos, `/mcp__…`, `@mcp:…`, `/mcp`,
  e as duas ferramentas que pedem elicitação, com todos os tipos de campo): `npm i @modelcontextprotocol/server-everything`
  numa pasta à parte e `DXTUTOR_REAL_MCP_EVERYTHING=<pasta>/node_modules/.bin/mcp-server-everything cargo test -p
  tutor-agent --test mcp_real -- --ignored --nocapture`.
### Prompts e recursos MCP (H7, `tutor_agent::mcp::catalog`)

Como no Claude Code, sem ferramentas novas para o modelo (o conjunto não muda): o `initialize` guarda as capacidades
(`McpClient.caps`) e um servidor só de prompts/recursos (sem `tools`) também liga; a sessão guarda os clientes por nome
(`ConnectOptions.clients` → `Session.mcp_clients`). Um **prompt** é um comando da pessoa: `/mcp__<servidor>__<prompt>
args` manda o texto do `prompts/get` (os argumentos pela ordem das palavras, o último fica com o resto; um obrigatório
em falta é dito e nada vai ao modelo). Um **recurso** é anexado pela pessoa: `@mcp:<servidor>:<uri>` na mensagem junta
o texto do `resources/read` num bloco `<mcp-resource>` marcado como dados (≤ 20 000 caracteres, ≤ 5 por mensagem; um
binário é nomeado, não mostrado). `/mcp` (tratado no anfitrião, como o `/compact`) lista os dois. Testes: `cargo test
-p tutor-agent mcp::catalog`, `cargo test -p dxtutor-ide --lib mcp_prompts_and_resources`.

### Ferramentas MCP carregadas a pedido (H7, a procura de ferramentas do servidor da Anthropic)

Uma sessão NOVA com o fornecedor `claude` que liga `DEFER_MCP_TOOLS_AT` (10) ou mais ferramentas MCP difere-as: todas as
definições continuam a ir em cada pedido, mas com `defer_loading: true`, e o pedido ganha, depois das ferramentas do
cliente, `{"type": "tool_search_tool_bm25_20251119", "name": "tool_search_tool_bm25"}` (`anthropic::TOOL_SEARCH_TOOL`;
GA, sem beta). O modelo procura em linguagem natural, o servidor carrega as que encontrou e a chamada a uma delas é um
`tool_use` como outro qualquer (corre no IDE, pela política de sempre). Regras:
- A decisão fica gravada (âmbito `deferred_tools`, `SessionMeta::has_deferred_tools` — nunca o `has_scope`); uma retoma
  mantém-na mesmo que o servidor anuncie agora menos ferramentas (o prefixo do pedido não muda). Menos de 10, outro
  fornecedor, ou uma sessão que não diferiu ao começar: tudo carregado, como antes. Nenhuma versão nova do conjunto.
- As ferramentas do próprio Co-Dev nunca são diferidas (são as mais usadas, e um pedido com tudo diferido é recusado); a
  ferramenta de procura só vai quando há alguma diferida.
- Os blocos `server_tool_use`/`tool_search_tool_result` ficam no histórico tal como vieram; nenhum `tool_result` responde
  a um `srvtoolu_…`. A UI vê cada procura como a ferramenta `tool_search` (`agent::server_tool_events`: a `query`, depois
  «N ferramentas: a, b» ou o `error_code`). A redacção e os marcadores de dados pessoais não tocam no resultado
  (`redact::server_tool_block`). A procura não é cobrada à parte; as definições carregadas contam como entrada.
- Testes: `cargo test -p tutor-agent deferred a_deferred_tool`, `cargo test -p tutor-protect tool_search`,
  `cargo test -p dxtutor-ide --lib many_mcp_tools` (um servidor MCP falso com 10 e com 9 ferramentas),
  `tests/codev.agent-chat.test.ts`; contra a API real, o `tests/anthropic_real.rs` (ver «Pesquisar na web»).

## Os plugins da pessoa (H7, `tutor_agent::plugins`, `src-tauri/src/codev_plugins.rs`)

Um plugin no formato do Claude Code (`.claude-plugin/plugin.json`, `skills/<s>/SKILL.md`, `commands/<c>.md`,
`agents/<a>.md`) instala-se na pasta da pessoa (`~/.config/dxtutor/plugins/<nome>`, `DXTUTOR_USER_DIR`) e serve todos os
projectos. O que traz tem o nome dele à frente (`/plugin:comando`, as skills e os agentes `plugin:nome`) e entra por
baixo do projecto e do que é da pessoa (`extensions::all_*_with`); os agentes só com ferramentas de leitura (os nomes do
Claude Code, `Read`/`Grep`, lêem-se sem maiúsculas). Hooks, MCP, `bin/` e o resto NUNCA carregam (o `contents.ignored`
di-lo). Regras, no Rust:
- **Instalar é a confiança:** `codev_plugin_fetch(root, source, path?, gitRef?)` clona (`https://` ou `dono/repo`, sem
  credenciais; `git clone --depth 1 --no-recurse-submodules [--branch <ref>]`; um ref nunca é uma opção) para `app_local_data_dir/plugin-staging` e devolve o
  manifesto, o conteúdo e o relatório de integridade dos ficheiros que CARREGAM (`integrity::plugin_report`, as regras
  da S1; uma ligação ou um ficheiro por ler é alto) — ou, num marketplace (`.claude-plugin/marketplace.json`), a lista
  com as origens do Claude Code (`codev_plugins::offer_of`): uma pasta do próprio repositório, `url`, `github` (`repo`)
  e `git-subdir` (`url` + `path` + `ref`); um `sha` fixado não se cumpre (instala-se o que se reviu), um `command` ou uma
  pasta fora do repositório não se buscam (`supported: false`). Medido com o `anthropics/claude-plugins-official`: as
  200 entradas lêem-se e os plugins locais carregam; a S1 dá «alto» a 6 deles por frases que parecem injecção
  (`<system>` num caminho, «you are now attempting») — instalá-los pede motivo, como deve
  (`DXTUTOR_REAL_MARKETPLACE=<pasta> cargo test -p dxtutor-ide --lib real_marketplace -- --ignored --nocapture`). `codev_plugin_install(root, staging, fingerprint, reason?)` só instala os ficheiros
  revistos (a cópia sem ligações tem de dar a mesma impressão), um alto pede motivo, e grava a impressão em
  `~/.config/dxtutor/plugins.json`. Um plugin cujos ficheiros mudaram depois deixa de carregar (`plugins::active`) até
  ser instalado outra vez. `codev_plugin_remove`. Buscar, instalar e remover vão ao registo de auditoria antes e com o
  resultado (`plugins`/`plugin.*`); sem auditoria nada corre.
- **UI** (só desktop): a secção «Plugins» do separador «Co-Dev run» (`ui/harness-view.ts::pluginsSection`, catálogo
  `ui/plugin-messages.ts`), o diálogo de aprovação partilhado com o que carrega, o que fica de fora e os achados
  (`application/harness.ts::pluginApproval`).
- Testes: `cargo test -p tutor-agent plugins::`, `cargo test -p dxtutor-ide --lib codev_plugins`,
  `tests/codev.plugins.test.ts`. **Na app real** (rede, sem modelo): o passo `plugins` do auto-teste, com
  `DXTUTOR_SELFTEST_PLUGINS=1` (o marketplace oficial) e `DXTUTOR_USER_DIR=<pasta temporária>` (sem ela salta: nunca
  instala na pasta da pessoa) — busca o marketplace, o primeiro plugin local com uma skill e sem achados altos, instala-o
  com a impressão revista, vê a skill `plugin:nome` no Co-Dev e remove-o (medido a 2026-12-14: 200 ofertas, o
  `champion-kit`).

## A ferramenta `ide` e as skills do IDE (H3/H4, `src-tauri/src/ide_tool.rs`, `ide_tool/ops.rs`, `tutor_agent::extensions`)

Decisão D4: o Co-Dev chega ao que o IDE sabe por UMA ferramenta, `ide`, com `action` e `args`, decidida no Rust. Uma
ferramenta por acção custaria dezenas de definições em cada pedido e mudaria o prefixo sempre que uma acção nascesse.
- **Conjunto 13 (H3), só leituras:** `workspace.projects`, `project.board`, `project.issue` (o Project nunca é criado
  por uma leitura), `git.refs`, `git.log`, `gh.prs`, `gh.runs`, `deps.report`, `codebase.map`, `arch.conformance`,
  `slo.status`. Uma sessão do 13 retoma com esta ferramenta byte a byte (`IdeTool { ops: false }`, `DESCRIPTION_13`;
  `StartSpec.host_tools_v13` só para `toolset == 13`, o `host_tools_v14` toma-lhe o lugar a partir do 14).
- **Conjunto 14 (H4), Platform/SRE/DevOps, cada acção com o seu NÍVEL (`ops::ACTIONS`, decidido no Rust):**
  - *leitura* (corre logo): `runbook.list`/`show`, `incident.list`/`show`, `queue.items`, `sources.status`,
    `iac.dirs`, `kube.state`/`history` — sempre com o kubeconfig do humano, nunca um que o modelo indique (um
    kubeconfig pode correr um programa pelo `exec`);
  - *revisto*: `runbook.check` corre um passo `check` (a regra do runbook: só comandos de leitura) logo só quando o
    runbook é o revisto — no git, igual ao HEAD, a última mudança num ramo remoto, não uma ligação (`ops::reviewed`);
    senão pergunta (o modelo pode tê-lo escrito). Fica nas execuções do runbook com o actor `Co-Dev (<pessoa>)`;
  - *acção* (pergunta SEMPRE, em todos os modos, sem «permitir sempre», e vai para o registo com a acção e os
    argumentos): `incident.open`/`add`/`metrics`, `iac.plan` e `deploy.plan` (o `plan` corre programas do projecto
    — um `data "external"` — com as credenciais do humano);
  - *humana* (`ops::HUMAN`, a resposta diz onde no IDE): passos `action`/`decision`, mitigar/resolver, `iac apply`,
    rollout, aprovar um PR, Vault, mudar o cluster.
  O loop pergunta à ferramenta POR CHAMADA (`Tool::read_only_for`, que o paralelismo também usa) e o
  `permissions::decide` pergunta ao humano por qualquer `ide` que não seja leitura (`ide_action_reason`).
- **Skills embutidas** (`extensions::BUILTIN_SKILLS`, sempre no índice do system prompt; um
  `.dxtutor/skills/<nome>/SKILL.md` com o mesmo nome substitui-as): `workspace`, `project-board`, `source-control`,
  `dependencies`, `architecture`, `codebase-onboarding`, `sre-slo` e, do 14, `incidents`, `runbooks`,
  `platform-queue`, `iac-pipeline`, `kubernetes-ops`, `guided-deploy` — cada uma diz que acções usar e o que nunca
  fazer sem o humano. O postmortem é um `write` em `docs/postmortems/INC-n.md` (proposta revista no editor).
- Testes: `cargo test -p dxtutor-ide ide_tool backlog_tools_enter` (a aceitação da H4: um incidente do fixture aberto,
  métricas tentadas, os `check` do runbook corridos e gravados, a cronologia), `cargo test -p tutor-agent extensions::
  permissions::`.

## Medir o harness do Co-Dev (H0, `src-tauri/src/eval.rs`, `evals/`)

`cargo run -p dxtutor-ide --example codev-eval -- run` corre o conjunto de tarefas reais (`evals/tasks/`, ≥ 30, Rust,
Python, JavaScript, Go e DevOps/Platform, só com a biblioteca padrão) com o MESMO harness do IDE (`codev_agent::start`/
`send`, modo Auto, sem humano: o plano é aprovado, o resto que a política pergunte é recusado, uma pergunta é respondida
uma vez com «decide tu»), e escreve em `evals/results/` a taxa de resolvidas, tokens, custo e tempo por tarefa. Cada
fase do `docs/v2/AUDIT-harness.md` mede-se contra a última linha de base. `verify` (sem modelo) prova cada tarefa: por
resolver falha a verificação, com a solução de referência passa — uma tarefa nova só entra com o `verify` verde. Ver
`evals/README.md`. H8: as tarefas difíceis (`--category multi-file,debug,ambiguous`: várias pastas, só o sintoma, a
especificação nos `docs/`) e o subcomando `claude-code`, que corre as MESMAS tarefas no Claude Code (`claude -p`, só as
definições do projecto; `eval::claude_code`, provado com um `claude` falso) — os dois gastam crédito: só com o OK do dono.
**Rumo e modos (2026-12-27):** `--mode auto|assist|manual` (uma pessoa simulada aceita os blocos e, em Manual/Assistido,
aprova comandos não perigosos só com a sandbox activa), `--budget` para a corrida inteira, e tarefas longas (categoria
`long`: `steps` na mesma conversa, com retoma a meio, e `scope`). O `eval/track.rs` conta perguntas à pessoa, chamadas
repetidas, linhas refeitas, reparações e ficheiros fora do âmbito. O medidor passou a usar a revisão da app
(`review_edits`): os resultados anteriores correram sem ela e não se comparam directamente. Falta medir os agentes da
conta (ACP), que correm fora da sandbox. Prova sem modelo: `tests/headless_agent.rs` (`evaluation`).
**Do prompt ao projecto (N1 do ADR-0024, `eval/project.rs`, categoria `project`):** três pedidos que começam numa pasta vazia,
com a mensagem que a app manda hoje (`project::first_message` é cópia do `continuation` do `auto-project.ts`: um teste
reprova se uma mudar sem a outra) e com a porta guiada ligada. A pessoa é um guião por assunto, nunca um modelo. Os testes
escondidos usam só a linha de comandos ou o HTTP e imprimem `criterion <id> ok|failed`. O relatório diz as fases com algo
feito, os requisitos com código e teste, as perguntas e o que o agente assumiu mal sem perguntar. Só correm com
`--category project` ou `--only`. GOTCHA: um critério que passe na pasta vazia não prova nada, e o `verify` recusa-o.
