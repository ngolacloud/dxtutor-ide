# Install

Each system has its own installer, on the [releases page on GitHub](https://github.com/ngolacloud/dxtutor-ide/releases/latest). You do not need Node.js, Rust or a browser to use the app.

| System | File to download |
|---|---|
| [macOS](#macos) 13.3 or later (Apple Silicon and Intel) | `dxtutor.IDE_…_universal.dmg` |
| [Windows](#windows) 10 and 11 (64-bit) | `dxtutor.IDE_…_x64-setup.exe` |
| [Debian 12+ and Ubuntu 22.04+](#debian-and-ubuntu) (64-bit) | `dxtutor.IDE_…_amd64.deb` |
| [Fedora and others with RPM](#fedora-and-others-with-rpm) (64-bit) | `dxtutor.IDE-…x86_64.rpm` |
| [Other Linux distributions](#other-linux-distributions) (64-bit) | `dxtutor.IDE_…_amd64.AppImage` |

::: warning The installers do not have an Apple or Microsoft certificate yet
That is why macOS and Windows warn you the first time you open the app. Download it only from the page above and, if you want to be sure the file is the published one, [verify the checksum](#verify-the-file).
:::

## macOS

1. Download the `.dmg` and open it.
2. Drag **dxtutor IDE** to the **Applications** folder.
3. Open it from Applications. The first time, macOS says it could not verify the app: close the warning.
4. Open **System Settings → Privacy & Security**, scroll down to the notice about dxtutor IDE and click **Open Anyway**.

You only need to do this once for each installed version. The app asks for permission to use the microphone and camera only when you use them (dictation and PairCode).

To uninstall, drag the app to the Trash.

## Windows

1. Download the `-setup.exe` and open it.
2. If "Windows protected your PC" appears, click **More info** and then **Run anyway**.
3. Follow the steps. The app is added to the Start menu and is installed for your user only.

WebView2, which the app needs, already comes with Windows 11; on Windows 10 the installer downloads it if it is missing.

To install for all users of the computer, or through company policy, use the `.msi`:

```powershell
msiexec /i (Get-Item .\dxtutor.IDE_*_x64_en-US.msi).FullName
```

To uninstall: **Settings → Apps → Installed apps**.

## Debian and Ubuntu

In the folder where you downloaded the file:

```bash
sudo apt install ./dxtutor.IDE_*_amd64.deb
```

`apt` also installs what the app needs, and the app appears in the applications menu. In the terminal it is called `dxtutor-ide`.

To uninstall:

```bash
sudo apt remove dxtutor-ide
```

## Fedora and others with RPM

```bash
sudo dnf install ./dxtutor.IDE-*.x86_64.rpm
```

To uninstall:

```bash
sudo dnf remove dxtutor-ide
```

## Other Linux distributions

The AppImage runs without installing. Make it executable and open it:

```bash
chmod +x dxtutor.IDE_*_amd64.AppImage
```

```bash
./dxtutor.IDE_*_amd64.AppImage
```

If it says FUSE is missing, install your distribution's `libfuse2` or run it like this:

```bash
APPIMAGE_EXTRACT_AND_RUN=1 ./dxtutor.IDE_*_amd64.AppImage
```

## Verify the file

The page of each release, from 0.9.0 on, has a `SHA256SUMS.txt`. Download it to the same folder as the installer. On Linux:

```bash
sha256sum --ignore-missing -c SHA256SUMS.txt
```

On macOS:

```bash
shasum -a 256 --ignore-missing -c SHA256SUMS.txt
```

On Windows, compare the result with the file's line in `SHA256SUMS.txt`:

```powershell
Get-FileHash .\dxtutor.IDE_*_x64-setup.exe
```

## What is worth having installed

dxtutor uses the tools on your machine and tells you when one is missing. Only git is needed for almost everything.

| Tool | What for |
|---|---|
| git | Version control, undoing Co-Dev requests, worktrees |
| The ones for your language (Node.js, Python, Rust, Go…) | Run and test the project |
| Docker or Podman | Projects with Compose, dev containers, preparing courses |
| [Ollama](https://ollama.com) | Use local models |

## Build from source

You need stable [Rust](https://rustup.rs), Node.js 20 or later and git. On macOS, also the Command Line Tools (`xcode-select --install`); on Windows, the Microsoft C++ Build Tools. On Debian or Ubuntu:

```bash
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev libssl-dev patchelf
```

Then:

```bash
git clone https://github.com/ngolacloud/dxtutor-ide.git
```

```bash
cd dxtutor-ide && npm install && npm run build
```

The installer is in `target/release/bundle/`. For development, use `npm run dev`.

## Update

The published releases do not include the update key yet: to update, download the new installer and install it over the old one. Your settings and conversations are kept.

Once a release includes it, the IDE checks for updates on its own and shows them in the status bar. Nothing is installed until you click **Install and restart**. On Linux only the AppImage updates itself; a `.deb` or `.rpm` is updated by installing the new file.

Details in [Updates](/reference/actions/update).
