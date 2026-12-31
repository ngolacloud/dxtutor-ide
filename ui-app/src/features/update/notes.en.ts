/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const UPDATE_NOTES_EN: FeatureText = {
  id: "update",
  title: "dxtutor IDE updates",
  summary:
    "The IDE looks on its own for a new version, published and signed, and shows it in the status bar. Installing is always your decision: you see what changes, you approve, and the IDE downloads, verifies the signature and restarts.",
  updated: "2026-12-21",
  actions: [
    {
      key: "update:toggle",
      title: "Seeing and installing a new version",
      where: ['status bar › "Update …" (before ctx)', 'command palette › "dxtutor: Check for Updates"'],
      what: 'With a new version in sight, the status bar shows it. A click opens the version, the date and the release notes, with "Install and restart" and "Later". Installing asks for the usual approval, downloads with progress in the bar, verifies the signature and restarts the IDE.',
      howTo: [
        'Wait for the notice in the status bar (the IDE asks 30 s after opening and every 6 hours) or run "dxtutor: Check for Updates" in the command palette.',
        "Click the notice to read the version notes.",
        'Click "Install and restart" and approve in the dialog. Save your work first: the IDE restarts at the end.',
      ],
      flow: [
        "`app_update_check` asks the `latest.json` of the repository's last PUBLISHED release on GitHub; a draft release does not count.",
        "The address and the public key come from the build; the page chooses nothing. A build without a key (development) does not ask the network and says that updates come with the next signed release.",
        "`app_update_install` asks again, downloads (`update://progress` event), verifies the minisign signature and the version it signs (`requireSignedVersion`: an old version with a new number is not installed), installs and restarts.",
        "The decision goes to the audit log of the open folder (`audit_record`, feature `update`, action `app.update`); a failure is recorded with result `failed`.",
      ],
      tips: ['Esc, ✕, "Later" or a click outside close the notice; it comes back at the next check.'],
      limits: [
        "On Linux only the AppImage updates itself: a .deb or .rpm is updated through the system package manager.",
        "With no folder open, approval is asked but there is no project log to write it to.",
        "It does not exist in the browser.",
      ],
    },
  ],
};
