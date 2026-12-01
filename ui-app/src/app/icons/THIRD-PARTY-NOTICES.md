# Third-party notices — icons

## Codicons

- **What:** the icons listed in `manifest.json`, drawn by `svg()` in the title, activity, side, panel and status bars.
- **Source:** [`@vscode/codicons`](https://github.com/microsoft/vscode-codicons) 0.0.46-24, the npm tarball pinned by
  its `integrity` in `manifest.json`.
- **Author:** © Microsoft Corporation.
- **Licence:** [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/legalcode)
  (the icons; the package's code is MIT, and none of it is used here).
- **Changes:** none to the drawings. `scripts/vendor-codicons.mjs` keeps each icon's `viewBox` and its `<path>`
  elements as they are and drops the `<svg>` wrapper (dxtutor writes its own, with its classes); the icons appear
  under dxtutor's names (`manifest.json` maps them).
- The licence grants no right to Microsoft's names, logos or trademarks; dxtutor uses none.
