/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */
import type { FeatureText } from "../../app/notes/types";

export const PREVIEW_NOTES_EN: FeatureText = {
  id: "preview",
  title: "Preview: your server's page next to the code",
  summary:
    "Opens, in an editor tab, what a server running on this machine serves (`localhost` or `127.0.0.1`): the site RUN started, the API with its documentation page, the admin panel. The page stays loaded while you switch tabs, so the development server's state (and its automatic reload) is not lost.",
  updated: "2026-12-06",
  actions: [
    {
      key: "preview:open",
      title: "Preview a local server",
      where: ["command palette › Preview: Open Localhost…", "panel › Services › Ports › Preview", "panel › Services › Run card › Preview"],
      what: "You pick a listening port (those of RUN and of this folder's processes come first) or type the address, and the page opens in a tab. A second address with the same port uses the same tab.",
      howTo: [
        "Start the project (Ctrl+R) or your server in the terminal.",
        "In the command palette, choose “Preview: Open Localhost…” and the port, or click “Preview” on the port's line in Services.",
        "For another path, type it in the tab's bar (`localhost:3000/admin`, or just `3000`) and press Enter.",
        "⟳ reloads; ↗ opens the same address in the system browser.",
      ],
      flow: [
        "The address is validated in the domain (`preview/domain/url.ts`): only http/https on `localhost` or `127.0.0.1`; `0.0.0.0` and `[::1]` become `localhost`; no user or password.",
        "On desktop, before loading, `ports_list` (the same as Services) is asked whether the port is listening: with nothing listening, the tab says so instead of showing an empty frame.",
        "The frame lives in a layer inside the editor area (`#pv-layer`), over the tab's space; switching tabs only hides it. It is a cross-origin frame, with `sandbox` (no new windows or downloads) and no referrer.",
        "The app's CSP only lets it open frames from `localhost` and `127.0.0.1` (`frame-src`); any other address is also refused by the webview.",
      ],
      tips: [
        "If the server starts after you open the tab, click ⟳.",
      ],
      limits: [
        "Servers on this machine only: an address on the local network or the Internet opens in the system browser.",
        "Links you follow inside the page do not appear in the address bar (the page is from another origin and the webview does not report it).",
        "Preview tabs are not saved when you close the app.",
      ],
    },
    {
      key: "pv-design",
      title: "Pick a page element for Co-Dev",
      where: ["preview tab › ◎ Select"],
      what: "You click an element of the page and it goes to the Co-Dev composer as a chip: the selector, the file it comes from (when the framework says so in development: React, Vue, Svelte), the size, the text, the computed styles and the HTML. Then you write what you want to change and send it; nothing is sent on its own.",
      howTo: [
        "Open the page in the preview and wait for it to load (“◎ Select” becomes enabled).",
        "Click “◎ Select” and move the mouse over the page: the element underneath is highlighted, with the tag and size.",
        "Click the element. The click does not reach the page (a button does not fire). Esc, or “◎” again, cancels.",
        "In the composer, write the request (“give this button the primary style”) and send it.",
      ],
      flow: [
        "The app injects an inspector into every frame of the window (`src-tauri/src/preview_design.rs`, a plugin with no commands; the script runs before the page's own). It only wakes up in a direct child frame of the app window and only talks to it through `postMessage`; Tauri IPC still exists only in the main window.",
        "After each load the view asks (`hello`) and the inspector answers (`ready`): only then is the button enabled. The view only accepts messages from its OWN frame, and a selection only counts when the app asked for it (a page does not put anything in the composer by itself).",
        "What arrives is validated and trimmed in the domain (`preview/domain/design.ts`); the HTML is sent without the values of hidden and password fields, and the context tells the model that the text comes from the page (data, not instructions). Secret redaction runs, as always, before any request to a model.",
      ],
      tips: [
        "In a React (up to version 18), Vue or Svelte project in development mode, the chip carries the component's file: Co-Dev goes straight to it.",
      ],
      limits: [
        "Desktop app only. You pick one element at a time; to show Co-Dev how an area looks, use “▭ Capture”.",
        "Frames inside the page (an iframe of the page itself) are not inspected.",
      ],
    },
    {
      key: "pv-shot",
      title: "Capture a region of the page for Co-Dev",
      where: ["preview tab › ▭ Capture"],
      what: "You draw a rectangle over the page and the image of that area goes to the Co-Dev composer, attached, with a chip that says which page it is from. It is for showing what you see (an alignment, a color, an extra gap) and asking for the change. Nothing is sent on its own.",
      howTo: [
        "Open the page in the preview and wait for it to load (“▭ Capture” becomes enabled).",
        "Click “▭ Capture” and drag over the page to choose the area. A click without dragging takes the whole page; Esc, or “▭” again, cancels.",
        "In the composer, write the request (“this card is out of line with the one above”) and send it: the image goes with the message.",
      ],
      flow: [
        "The rectangle is drawn on a layer of the app ITSELF over the frame: the page does not receive those clicks. The layer is removed before the picture.",
        "The `preview_snapshot` command (`src-tauri/src/commands/preview.rs`) asks the webview for the image of the visible part of the window and crops the region, in screen pixels (on a scale 2 screen, a 120×60 area gives 240×120). The longest side is at most 1600 pixels and the PNG at most 3.75 MB.",
        "The image enters the composer under the same rules as a pasted one (type read from the bytes, size, at most 8) and the context tells the model that what is written in it comes from the page (data, not instructions).",
      ],
      tips: [
        "Add a capture and an element picked with “◎ Select”: Co-Dev sees how it looks and knows where it is in the code.",
      ],
      limits: [
        "Desktop app on Linux and macOS only; on Windows the button does not appear.",
        "Only what is visible: the part of the page that needs scrolling is not included.",
        "The text in the image does not go through secret redaction (the image bytes are never changed): do not capture an area with a token or password visible.",
      ],
    },
  ],
};
