# dxtutor IDE — desktop (Tauri 2 + Rust)

A aplicação desktop do protótipo dxtutor IDE (v7). A interface é a mesma do protótipo; aqui as partes que no browser eram simuladas passam a ser reais: pastas no disco, terminal, git, modelos de LLM, Docker/Podman e Kubernetes.

**Documentação:** <https://ngolacloud.github.io/dxtutor-ide/> — guias, vídeo e referência (o código do site está em `docs/site/`).

## Instalar

Os instaladores estão na [página de versões](https://github.com/ngolacloud/dxtutor-ide/releases/latest): `.dmg` para macOS, `-setup.exe` ou `.msi` para Windows, `.deb` para Debian e Ubuntu, `.rpm` para Fedora e `.AppImage` para as outras distribuições. Os passos de cada sistema, incluindo o aviso da primeira abertura, estão no [guia de instalação](https://ngolacloud.github.io/dxtutor-ide/guia/instalar).

O resto deste ficheiro é para quem compila a partir do código.

## Pré-requisitos

| Sistema | O que instalar |
|---|---|
| Todos | [Rust](https://rustup.rs) estável, Node.js 20+ e git |
| Linux (Debian/Ubuntu) | `sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev libssl-dev patchelf` |
| macOS | Xcode Command Line Tools (`xcode-select --install`) |
| Windows | Microsoft C++ Build Tools e WebView2 (já vem no Windows 11) |

Opcional, para as funções de infra: `docker` (ou `podman`) com compose, `kubectl`, e `kind`/`minikube`/`k3d` se o cluster for local.

## Correr

```bash
npm install
npm run dev        # abre a aplicação em modo de desenvolvimento
npm run build      # gera o instalador em target/release/bundle/
npm test           # testes da UI (vitest) + backend Rust (cargo test --workspace)
npm run ui:test    # só os testes da UI
npm run lint       # ESLint: estrito nos domínios (features/*/domain), avisos no código legado
npm run format     # Prettier no código novo
npm run arch:check # fronteiras de arquitectura e matriz IPC
```

Por ser um workspace Cargo, os artefactos saem em `<raiz>/target/` (um só
`target/` para toda a app); ignora o `src-tauri/target/` órfão.

Para abrir logo uma pasta: `target/debug/dxtutor-ide /caminho/do/projecto`.
A última pasta aberta é reaberta no arranque seguinte.

## Chaves dos modelos

Em **Definições → Modelos e provedores**, cola a chave no campo de cada provedor e usa **Test connection**.
As chaves ficam em `keys.json` na pasta de configuração da aplicação (só legível pelo teu utilizador) e nunca passam pela interface depois de guardadas. Em alternativa, a aplicação lê as variáveis de ambiente:

| Provedor | Variável | Formato da API |
|---|---|---|
| Claude | `ANTHROPIC_API_KEY` | Anthropic Messages |
| Codex / OpenAI | `OPENAI_API_KEY` | OpenAI Chat Completions |
| Gemini | `GEMINI_API_KEY` | endpoint compatível com OpenAI da Google |
| Ollama | — (local, `http://localhost:11434`) | OpenAI Chat Completions |

O modelo e o endpoint de cada provedor editam-se nas Definições (por omissão: `claude-opus-5-5`, `gpt-4.1`, `gemini-2.5-flash`, `qwen3.5:9b`).

## O que é real e o que continua a ser protótipo

**Real no desktop**
- **Pastas**: *File → Open Folder…* (Ctrl+O), pastas recentes, *Close Folder*. Ignora `.git`, `node_modules`, `target`, `dist`, etc.; carrega até 4000 ficheiros de texto até 768 KB.
- **Auto Save** para o disco; criar, renomear e apagar ficheiros reflecte-se no disco. Os caminhos nunca saem da pasta aberta.
- **Terminal**: shell real na pasta do projecto, saída em tempo real, `cd`, Ctrl+C para parar.
- **Git**: o grafo, os ramos e as tags vêm do repositório; commit, checkout, merge e o gitflow (feature/release/hotfix, com tag na release) correm `git` de verdade. Num conflito, o merge é abortado e o IDE diz como resolver no terminal. Pastas sem git oferecem `git init`.
- **Co-Dev ao vivo** com Claude, Codex, Gemini ou Ollama (o que estiver seleccionado e configurado), com ferramentas para ler e escrever ficheiros e uma ferramenta `run_command` que corre comandos na pasta. Nos modos Manual e Assistido cada comando pede aprovação; comandos destrutivos (`git push`, `rm -rf`, `--force`…) pedem sempre.
- **Infra**: *Connect* testa o socket do Docker/Podman/Delonix e o `KUBECONFIG` com `docker info` e `kubectl`; os contextos vêm do kubeconfig real.
- **RUN** (Ctrl+F5) corre `docker compose up --build -d` e mostra os serviços reais; **Stop** corre `compose down`.
- **Deploy** constrói as imagens, carrega-as no cluster local (kind/minikube/k3d), aplica `deploy/k8s` e espera pelos rollouts.
- **Logs**: na vista de observabilidade, *Stream in terminal* segue os logs reais (`compose logs -f` ou `kubectl logs -f`).
- **Extensões VSIX**: o JSZip vem com a aplicação, por isso instalar um `.vsix` funciona offline.

**Continua a ser protótipo (modelado no browser)**
- As missões guionadas, o conselho de modelos com juiz e as execuções de sprint. Com uma pasta real aberta ficam bloqueadas, para não escreverem código de demonstração no teu repositório; funcionam no workspace de exemplo (*Close Folder*).
- As métricas e gráficos da observabilidade, a narração do Debug assistant, o modelo do *Visualize execution* e as verificações do Learning Track.
- O indicador de testes da barra de estado e o `/test` e `/lint` do chat referem-se ao projecto de exemplo.

## PairCode (pair programming XP)

*Pair → host a session* (Ctrl+Alt+P) gera um token `dxp_…` para enviar ao outro developer; ele faz *Pair → join with a token* e cola-o.

- **Workspace remoto**: o convidado vê o projecto do anfitrião em tempo real. A pasta dele fica guardada à parte e volta quando sai da sessão.
- **Driver e navigator**: um conduz (escreve no editor e no terminal partilhado), o outro segue o ficheiro aberto, o scroll e o cursor do driver, com o editor só de leitura. *Follow* desliga o seguimento para explorar à vontade.
- **Passar o comando**: o navigator carrega em *Request control*; o driver recebe o pedido e escolhe *Give control* ou *Not now*. O driver também pode dar o controlo por iniciativa própria, e o anfitrião pode retomá-lo (*Take back*), porque a máquina é dele.
- **O anfitrião é a fonte de verdade**: as edições do convidado são gravadas no disco do anfitrião. O terminal partilhado corre na máquina do anfitrião. O git fica com o anfitrião: o convidado usa-o pelo terminal partilhado quando conduz.
- **Videochamada**: abre ao ligar, numa janela pequena que se arrasta, com a câmara do outro, a tua em miniatura, e botões para mic, câmara, controlo e sair. Usa WebRTC quando os dois lados o têm (Windows, macOS). O WebKitGTK da maioria das distribuições Linux vem sem WebRTC; aí a chamada passa pelo próprio canal do PairCode (vídeo JPEG a 8 fps e áudio de 16 kHz), o que chega numa rede local ou VPN mas gasta mais rede. O selo **relay** na janela indica esse modo.
- **Segurança**: o token traz os endereços do anfitrião, a porta (47821 por omissão) e uma chave de 256 bits gerada para a sessão. Todo o tráfego, incluindo a sinalização da chamada, vai cifrado com ChaCha20-Poly1305 com essa chave; quem não tiver o token não entra nem lê nada. Um convidado de cada vez. Trata o token como uma palavra-passe.
- **Rede**: as duas máquinas têm de se ver, seja na mesma rede ou numa VPN como Tailscale ou WireGuard. Pela internet sem VPN, o anfitrião abre a porta TCP no router e o convidado preenche o campo *via* com `endereço:porta`. Ainda não há um servidor de relay público.
- **Câmara e microfone**: o macOS pede autorização na primeira chamada (texto em `src-tauri/Info.plist`); no Linux a aplicação liga a câmara e o microfone no WebKitGTK.

## Estrutura

O repositório é um workspace Cargo: o «cérebro» dxtutor (crates `tutor-*`) +
a casca desktop Tauri. **A UI oficial e activa é o `ui-app/`** (ver
`docs/architecture/ADR-0001-ui-app-oficial.md`) — o protótipo v7
componentizado em módulos TypeScript (Vite): `npm run ui:build` compila com
`tsc` e empacota para `ui-app/dist`, que o Tauri embute (`frontendDist`).

As pastas `ui/` e `ui-next/` são referências históricas/experimentais, fora do
grafo de build activo; não as alterar como se fossem a UI de produção. As
regras de manutenção estão em `AGENTS.md` e a arquitectura em
`docs/architecture/`.

```
crates/
  tutor-core           modelo de domínio + currículo (competências/CS2023/labs)
  tutor-eval           avaliador (testes isolados), sonda de complexidade, review,
                       CodeMap, LSP, git (DAG + worktree isolada), arch (System Design)
  tutor-llm            fornecedores de dica/plano/correcção, chat, policy do tutor
  tutor-track          registo institucional de tentativas (SQLite)
  tutor-board          Board kanban durável por workspace (SQLite)
  tutor-tui            editor TUI (ratatui)
  tutor-cli            prova ponta-a-ponta do cérebro (dxt demo)
ui-app/index.html      interface que embarca (protótipo v7 componentizado)
ui-app/src/boot.ts     arranque: globais no window que o resto consome por nome
ui-app/src/app/        composição: estado (store), acções delegadas, comandos/menus, arranque, estilos (styles.ts)
ui-app/src/features/   as features (cada uma com o seu CSS)
ui-app/src/bridge.ts   liga a interface ao backend (só actua dentro da aplicação)
ui-app/src/pair.ts     PairCode: sessão, sincronização, controlo, chamada
ui-app/public/         estáticos servidos tal-e-qual (jszip.min.js)
src-tauri/src/
  main.rs              entrada fina; lib.rs regista os 133 comandos IPC
  lib.rs               comandos ricos do dxtutor (estudo, git, debug, LSP, agent,
                       devcontainers, arch, board) + PairCode
  bridge.rs            comandos genéricos da v7 (workspace/exec/llm/keys/vsix)
  fsops.rs lsp.rs pty.rs debug.rs board.rs …  módulos por domínio
  pair.rs              PairCode: token, canal WebSocket cifrado, um convidado de cada vez
src-tauri/Info.plist   textos de autorização da câmara e do microfone (macOS)
src-tauri/Entitlements.plist   o que a app assinada pode pedir ao macOS: a câmara e o microfone
scripts/selftest.sh    teste de fumo ponta a ponta
scripts/pairtest.sh    duas instâncias emparelhadas, com câmara e microfone falsos
.github/workflows/     builds para Linux, Windows e macOS (instaladores numa release em rascunho)
```

## Releases: assinatura, notarização e actualizações

Uma tag `v*` corre o `build.yml` nos três sistemas e cria a release **em rascunho**. Cada peça só entra quando os
segredos dela existem (`scripts/release-config.mjs` diz no log o que entrou e o que faltou; `scripts/release-tauri.sh`
passa ao Tauri só os segredos com valor):

| Peça | Segredos (`Settings → Secrets → Actions`) | Variáveis (`… → Variables`) |
|---|---|---|
| **Actualizações** (minisign do Tauri, `latest.json`) | `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | `TAURI_UPDATER_PUBKEY` |
| **macOS**: Developer ID | `APPLE_CERTIFICATE` (o `.p12` em base64), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY` (`Developer ID Application: Nome (TEAMID)`) | — |
| **macOS**: notarização (API do App Store Connect) | `APPLE_API_ISSUER`, `APPLE_API_KEY` (o id), `APPLE_API_KEY_P8` (o conteúdo do `AuthKey_<id>.p8`) | — |
| **Windows**: Authenticode pelo Azure Artifact Signing | `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_TENANT_ID` (uma app registada com o papel *Artifact Signing Certificate Profile Signer*) | `AZURE_SIGNING_ENDPOINT` (`https://<região>.codesigning.azure.net`), `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE` |
| **Exigir tudo** numa tag (falta de uma peça falha o build) | — | `REQUIRE_SIGNING=true` |

- **A chave das actualizações** gera-se uma vez, fora do repositório: `npx tauri signer generate -w ~/.tauri/dxtutor.key`.
  O conteúdo do ficheiro vai para `TAURI_SIGNING_PRIVATE_KEY`, o do `.pub` para `TAURI_UPDATER_PUBKEY`. **Perder a chave
  privada deixa as instalações existentes sem actualizações**: guarda-a num cofre.
- **Publicar é a decisão:** a app pergunta pelo `latest.json` da última release **publicada**; um rascunho não chega a
  ninguém. Cada download verifica-se pela assinatura e pela versão que ela assina (`requireSignedVersion`, sem
  downgrades). No Linux só o AppImage se actualiza sozinho.
- **Sem certificado da Apple**, a app do macOS leva uma assinatura local (`signingIdentity: "-"`): sem ela, uma app
  descarregada aparece como «danificada». Com o segredo `APPLE_SIGNING_IDENTITY`, é esse que assina.
- **Cada pacote é instalado no seu sistema** antes de alguém o publicar (`scripts/install-check.sh` e `.ps1`): instala, a
  linha de comandos responde e a janela fica aberta. O `SHA256SUMS.txt` faz-se dos ficheiros que estão na release.
- **Experimentar antes da tag:** o `build.yml` corrido à mão (`workflow_dispatch`) deixa os instaladores na corrida.
- Depois de cada build assinada, o workflow prova-o: `codesign --verify`, `spctl --assess` e `stapler validate` no
  macOS, `Get-AuthenticodeSignature` no Windows.

## Teste de fumo

`sh scripts/selftest.sh` cria um repositório temporário, abre-o na aplicação e percorre os passos do auto-teste; no Linux corre sempre fora do ecrã (dentro do `xvfb-run`, sem `WAYLAND_DISPLAY`; `--on-screen` para usar o ecrã) e acaba com o veredicto lido do relatório JSON (0 passou, 1 falhou, 3 um passo pedido não correu). `--only passo,passo` corre só esses (`--list` mostra os nomes), `--report FICHEIRO` guarda o relatório, `--no-build` usa o binário que já existe.

`sh scripts/pairtest.sh` abre duas instâncias na mesma máquina. Testa a entrada com o token, o modo só-leitura, o seguimento, o pedido e a aceitação de controlo, a edição do convidado gravada no disco do anfitrião, o terminal partilhado e o vídeo e áudio nos dois sentidos.

## Segurança

A CSP só permite scripts e estilos da própria aplicação (`script-src 'self'`, `style-src 'self'`): nenhum script, handler ou estilo inline tem efeito. A interface não faz pedidos de rede: as chamadas aos modelos saem do backend Rust.

## Resolução de problemas

- **A janela abre vazia (só o fundo escuro).** Em Linux, uma cache de tipos de letra
  incompatível (`~/.cache/fontconfig`, escrita por um fontconfig mais novo, por exemplo de
  uma app Flatpak/Snap) faz o WebKitGTK bloquear antes de desenhar a página. Regenera-a:
  `mv ~/.cache/fontconfig ~/.cache/fontconfig.bak && fc-cache -r`.
- **Retomar uma conversa do Co-Dev.** Com uma pasta aberta e um provedor seleccionado,
  escreve `/retomar` no painel do Co-Dev para escolher uma conversa anterior do projecto.
  As conversas ficam em `~/.config/dxtutor/sessions/` (fora do repositório).
- **Comandos do Co-Dev (agente v2).** `/plano <pedido>` — investiga só com leitura e
  propõe um plano para aprovares antes de mexer em ficheiros; `/reverter` — repõe os
  ficheiros como estavam antes de um pedido (só em repositórios git; a conversa fica);
  `/retomar` — continua uma conversa anterior.
- **Estender o Co-Dev por projecto** (`/comandos` mostra o que existe):
  - `.dxtutor/commands/<nome>.md` — um comando `/nome`; o texto é o pedido, `$ARGUMENTS`
    recebe o resto da linha;
  - `.dxtutor/skills/<nome>/SKILL.md` — instruções especializadas (cabeçalho `name:` e
    `description:`), lidas pelo agente quando se aplicam;
  - `.dxtutor/memory/*.md` — memória do projecto, lida no início de cada conversa;
  - `.dxtutor/hooks.json` — comandos antes/depois das ferramentas e no fim do turno;
  - `.dxtutor/mcp.json` (e `~/.config/dxtutor/mcp.json`) — servidores MCP
    (`{"mcpServers": {"nome": {"command": "...", "args": [...]}}}`).
  Hooks e servidores MCP do projecto correm comandos definidos pelo repositório: só
  arrancam depois de confiares neles em `/comandos`, e voltam a pedir confiança se o
  ficheiro mudar.
- **Compositor do Co-Dev** (como o chat do Claude): **＋** anexa ficheiros de texto do
  computador ou menciona ficheiros do projecto (vão como chips por cima da caixa, com o
  ficheiro activo); **/** (ou `/` numa caixa vazia) abre as acções — limpar, reverter,
  retomar, exportar a conversa em Markdown, modelo e esforço, `/plano`, `/comandos`,
  testes, lint; o chip do modelo escolhe modelo e esforço (o esforço vale para novas
  conversas e só o Claude o usa); o botão do modo escolhe Manual, Assistido, Plano
  (a próxima mensagem vai como `/plano`) ou Auto — **Shift+Tab** percorre-os; o chip
  «agentes» mostra os sub-agentes da conversa. Enquanto o agente trabalha, Enter põe a
  mensagem na fila (sai quando o turno acaba) e o botão de enviar passa a parar. O
  microfone usa o whisper.cpp local (ver abaixo).
- **O mesmo chat para todos os provedores.** O compositor do Claude é o padrão: trocar de
  provedor muda só os modelos listados no chip do modelo (os desse provedor; no Ollama, os
  instalados no servidor local) e o que ele suporta (o esforço é só do Claude). «Outros
  provedores…» troca de provedor; «Definições de modelos» abre as chaves e endpoints.
- **Ditado local (microfone) com whisper.cpp.** O áudio não sai da máquina: grava com o
  gravador do sistema (`pw-record`, `parecord`, `arecord` ou `ffmpeg`) e transcreve com o
  `whisper-cli`. Instala uma vez com `scripts/setup-whisper.sh` (compila o whisper.cpp e
  descarrega o modelo `large-v3-turbo-q5_0` para `~/.local/share/dxtutor/whisper`;
  `scripts/setup-whisper.sh small` para um 3× mais rápido em CPU mas com mais erros). No
  compositor: clica no microfone para gravar, e outra vez (ou Enter) para transcrever; Esc cancela.
  - **macOS:** `brew install whisper-cpp ffmpeg` e o modelo em `~/.local/share/dxtutor/whisper` (sem nada instalado, o
    microfone mostra os comandos para copiar). Na primeira gravação o sistema pergunta se o dxtutor pode usar o microfone.
  - **Língua:** português por omissão; muda em «/ → Língua do ditado» (Português, English,
    Automática). Evita a automática: em frases curtas o whisper troca o português por
    lixo («ande, ande, ande…»).
  - **Velocidade:** em CPU, ~5–9 s por frase com o modelo turbo; com GPU, ~0,8 s (medido
    numa RTX 4060). Para GPU: `sudo apt install libvulkan-dev glslc` e volta a correr
    `scripts/setup-whisper.sh` — compila com Vulkan (NVIDIA, AMD e Intel), escolhe a GPU
    dedicada (num portátil a integrada é mais lenta do que a CPU) e guarda-a em
    `~/.local/share/dxtutor/whisper/gpu-device` (`DXTUTOR_WHISPER_DEVICE` sobrepõe-se).
  - `DXTUTOR_WHISPER_BIN` e `DXTUTOR_WHISPER_MODEL` apontam para outro binário/modelo.
- **Co-Dev com outros provedores.** O agente (ferramentas reais, permissões, checkpoints,
  `/plano`, `/reverter`, `/retomar`, hooks, MCP, skills) funciona com Claude, Codex/OpenAI,
  Gemini e Ollama — escolhe no seletor de modelo da conversa. Só o Claude tem raciocínio
  visível, compactação automática de conversas longas e fallback do servidor; a primeira
  resposta de outro provedor diz o que falta. Modelos do Ollama sem suporte a ferramentas
  (ex.: `gemma2:2b`) passam sozinhos ao modo de texto; para o agente completo usa um com
  chamadas de ferramentas nativas (`qwen3.5:9b`, o de omissão, `qwen3`, `llama3.1`). O `qwen2.5-coder` diz que as
  tem, mas escreve a chamada como texto JSON e o agente não age.
- **Board → agente.** Num cartão do Board, «⚡ Agente» entrega a issue ao Co-Dev: investiga,
  propõe um plano para aprovares e implementa.
- **Voltar ao harness antigo do Co-Dev.** Na consola da página:
  `localStorage.setItem("dx2.codevLegacy", "true")` (e `removeItem` para voltar).
