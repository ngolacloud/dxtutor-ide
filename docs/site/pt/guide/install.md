# Instalar

Cada sistema tem o seu instalador, na [página de versões no GitHub](https://github.com/ngolacloud/dxtutor-ide/releases/latest). Não precisas de Node.js, de Rust nem de um browser para usar a app.

| Sistema | Ficheiro a descarregar |
|---|---|
| [macOS](#macos) 13.3 ou mais recente (Apple Silicon e Intel) | `dxtutor.IDE_…_universal.dmg` |
| [Windows](#windows) 10 e 11 (64 bits) | `dxtutor.IDE_…_x64-setup.exe` |
| [Debian 12+ e Ubuntu 22.04+](#debian-e-ubuntu) (64 bits) | `dxtutor.IDE_…_amd64.deb` |
| [Fedora e outros com RPM](#fedora-e-outros-com-rpm) (64 bits) | `dxtutor.IDE-…x86_64.rpm` |
| [Outras distribuições Linux](#outras-distribuicoes-linux) (64 bits) | `dxtutor.IDE_…_amd64.AppImage` |

::: warning Os instaladores ainda não têm certificado da Apple nem da Microsoft
Por isso o macOS e o Windows avisam na primeira vez que abres a app. Descarrega-a só da página acima e, se quiseres ter a certeza de que o ficheiro é o publicado, [confirma a soma](#confirmar-o-ficheiro).
:::

## macOS

1. Descarrega o `.dmg` e abre-o.
2. Arrasta o **dxtutor IDE** para a pasta **Aplicações**.
3. Abre-o a partir das Aplicações. Na primeira vez, o macOS diz que não conseguiu verificar a app: fecha o aviso.
4. Abre **Definições do Sistema → Privacidade e segurança**, desce até ao aviso sobre o dxtutor IDE e carrega em **Abrir na mesma**.

Só é preciso uma vez por versão instalada. A app pede autorização para o microfone e a câmara só quando os usas (ditado e PairCode).

Para desinstalar, arrasta a app para o Lixo.

## Windows

1. Descarrega o `-setup.exe` e abre-o.
2. Se aparecer «O Windows protegeu o seu PC», carrega em **Mais informações** e depois em **Executar mesmo assim**.
3. Segue os passos. A app fica no menu Iniciar e instala-se só para o teu utilizador.

O WebView2, de que a app precisa, já vem no Windows 11; no Windows 10 o instalador descarrega-o se faltar.

Para instalar para todos os utilizadores do computador, ou por política da empresa, usa o `.msi`:

```powershell
msiexec /i (Get-Item .\dxtutor.IDE_*_x64_en-US.msi).FullName
```

Para desinstalar: **Definições → Aplicações → Aplicações instaladas**.

## Debian e Ubuntu

Na pasta onde descarregaste o ficheiro:

```bash
sudo apt install ./dxtutor.IDE_*_amd64.deb
```

O `apt` instala também o que a app precisa, e ela fica no menu de aplicações. No terminal chama-se `dxtutor-ide`.

Para desinstalar:

```bash
sudo apt remove dxtutor-ide
```

## Fedora e outros com RPM

```bash
sudo dnf install ./dxtutor.IDE-*.x86_64.rpm
```

Para desinstalar:

```bash
sudo dnf remove dxtutor-ide
```

## Outras distribuições Linux

O AppImage corre sem instalar. Dá-lhe permissão de execução e abre-o:

```bash
chmod +x dxtutor.IDE_*_amd64.AppImage
```

```bash
./dxtutor.IDE_*_amd64.AppImage
```

Se disser que falta o FUSE, instala o `libfuse2` da tua distribuição ou corre-o assim:

```bash
APPIMAGE_EXTRACT_AND_RUN=1 ./dxtutor.IDE_*_amd64.AppImage
```

## Confirmar o ficheiro

A página de cada versão, a partir da 0.9.0, tem um `SHA256SUMS.txt`. Descarrega-o para a mesma pasta do instalador. No Linux:

```bash
sha256sum --ignore-missing -c SHA256SUMS.txt
```

No macOS:

```bash
shasum -a 256 --ignore-missing -c SHA256SUMS.txt
```

No Windows, compara o resultado com a linha do ficheiro no `SHA256SUMS.txt`:

```powershell
Get-FileHash .\dxtutor.IDE_*_x64-setup.exe
```

## O que convém ter instalado

O dxtutor usa as ferramentas da tua máquina e diz-te quando falta uma. Só o git é preciso para quase tudo.

| Ferramenta | Para quê |
|---|---|
| git | Controlo de versões, desfazer pedidos do Co-Dev, worktrees |
| As da tua linguagem (Node.js, Python, Rust, Go…) | Correr e testar o projecto |
| Docker ou Podman | Projectos com Compose, dev containers, preparar cursos |
| [Ollama](https://ollama.com) | Usar modelos locais |

## Compilar a partir do código

Precisas de [Rust](https://rustup.rs) estável, Node.js 20 ou mais recente e git. No macOS, também das Command Line Tools (`xcode-select --install`); no Windows, das Microsoft C++ Build Tools. No Debian ou Ubuntu:

```bash
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev libssl-dev patchelf
```

Depois:

```bash
git clone https://github.com/ngolacloud/dxtutor-ide.git
```

```bash
cd dxtutor-ide && npm install && npm run build
```

O instalador fica em `target/release/bundle/`. Para desenvolver, usa `npm run dev`.

## Actualizar

As versões publicadas ainda não trazem a chave das actualizações: para actualizar, descarrega o instalador novo e instala por cima. As tuas definições e conversas ficam.

Quando a versão a trouxer, o IDE procura actualizações sozinho e mostra-as na barra de estado. Nada se instala sem carregares em **Instalar e reiniciar**. No Linux só o AppImage se actualiza sozinho; um `.deb` ou `.rpm` actualiza-se instalando o ficheiro novo.

Detalhes em [Actualizações](/pt/reference/actions/update).
