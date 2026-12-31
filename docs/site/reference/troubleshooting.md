# Troubleshooting

## Co-Dev answers but does not touch the files

The card in the conversation says why and has the button that fixes it. The most common reasons:

- **The model does not use tools.** Choose another one. On Ollama, `qwen3.5:9b` works.
- **No folder is open** and the request is not for a new project. Open a folder.

## Co-Dev is slow with a local model

Speed depends on memory and on the graphics card. Close other heavy applications, try a smaller model and split the request into parts.

## A Co-Dev command fails without a network

Commands run in a sandbox without a network. Approve the request to run it outside, or allow the domains in [`sandbox.json`](./files#sandbox).

## "Permission denied" when opening a folder

Only the folders you authorized are accessible. Open it with **Open Folder** and accept in the system dialog.

## No errors or suggestions appear in the code

The language server is missing. Press **Install** in the banner at the top of the file, or check its status with **LSP: Show Running Language Servers**.

## The window opens empty, on Linux

An incompatible font cache blocks startup. Rebuild the cache and open the IDE again:

```bash
mv ~/.cache/fontconfig ~/.cache/fontconfig.bak && fc-cache -r
```

## The microphone does not transcribe

Click it: if a program is missing, it shows the commands to copy. On macOS, also check the microphone permission in System Settings. Avoid the automatic language, which gets short phrases wrong.

## Get help

Open an [issue on GitHub](https://github.com/ngolacloud/dxtutor-ide/issues) with the version, the operating system and the steps that lead to the problem. Do not include keys or private code.
