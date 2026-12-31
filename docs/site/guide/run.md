# Run the project

<kbd>Ctrl</kbd> <kbd>R</kbd> runs the project the way the project itself defines. dxtutor reads the folder and finds the dev container, Compose, the Makefile, `package.json`, Cargo, Go, Django or FastAPI.

1. Press <kbd>Ctrl</kbd> <kbd>R</kbd>.
2. The first time, choose one of the ways it found. It is remembered for this folder.
3. Confirm the command. It only asks again if the command changes.
4. <kbd>Shift</kbd> <kbd>F5</kbd> stops it.

To change your choice, use **Run: Select Configuration…** in the command palette.

## Pin it for the team

A `.dxtutor/run.json` in the project defines the configurations and which one is the default:

```json
{
  "default": "run.json:dev",
  "configs": [{ "name": "dev", "command": "npm run dev" }]
}
```

## Read the output

The **Run log** tab shows the output live. Filter by errors, by service or by text. A click on `src/main.rs:4:5` opens the file at that line.

## See the page next to the code

**Preview: Open Localhost…**, in the command palette, opens in a tab what a server on your machine serves.

![The preview of a running application, inside the IDE](/img/en/preview.png)

On that tab's bar:

- **Select** sends Co-Dev the element you click, with the file it comes from.
- **Capture** sends a region of the page as an image.

Then you write what you want to change. It only opens addresses on this machine; others open in the system browser.

## The terminal

<kbd>Ctrl</kbd> <kbd>&#96;</kbd> opens a terminal with your shell in the project folder.

Details in [RUN](/reference/actions/runner) and [Preview](/reference/actions/preview).
