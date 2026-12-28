# Instalar

Os instaladores estão na [página de versões no GitHub](https://github.com/ngolacloud/dxtutor-ide/releases/latest).

| Sistema | Ficheiro |
|---|---|
| macOS (Apple Silicon e Intel) | `.dmg` |
| Windows (64 bits) | `-setup.exe` ou `.msi` |
| Debian e Ubuntu | `.deb` |
| Fedora e outros com RPM | `.rpm` |
| Outras distribuições Linux | `.AppImage` |

## macOS

1. Descarrega o `.dmg` e abre-o.
2. Arrasta o **dxtutor IDE** para a pasta Aplicações.
3. Abre-o a partir das Aplicações.

## Windows

Corre o `-setup.exe` e segue os passos. O WebView2, de que a app precisa, já vem no Windows 11.

## Linux

```bash
sudo apt install ./dxtutor.IDE_*_amd64.deb
```

Para o AppImage, dá-lhe permissão de execução e corre-o:

```bash
chmod +x dxtutor.IDE_*_amd64.AppImage
```

```bash
./dxtutor.IDE_*_amd64.AppImage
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

Numa versão assinada, o IDE procura actualizações sozinho e mostra-as na barra de estado. Nada se instala sem carregares em **Instalar e reiniciar**. No Linux só o AppImage se actualiza sozinho; um `.deb` ou `.rpm` actualiza-se instalando o ficheiro novo.

Detalhes em [Actualizações](/referencia/accoes/update).
