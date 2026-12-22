#!/usr/bin/env python3
"""The person's own dev app keeps its settings in a WebKit localStorage on disk; the self-test must leave it as it was.

    python3 -I scripts/selftest-store.py snapshot <before.json>
    python3 -I scripts/selftest-store.py check <before.json> <report.json>

Until 2026-12-22 every unbundled `target/debug/dxtutor-ide` run (the owner's `tauri dev` and every self-test) shared
one store, and a self-test left its temporary folder as `dx-last-folder`: the next start of the dev app opened a folder
that was gone, or the self-test's project. Now the self-test window's store is in memory only (`incognito`,
`src-tauri/src/lib.rs`); this script proves it from the outside.

`snapshot` reads the watched keys (the last folder, the recent ones, the providers, the Co-Dev engine and every per-folder
`dbgcfg:`/`run-dev:` key) of every dev-app store it finds (read-only) and writes a SHA-256 of each value, never
the value (`dx2.cfg` can hold provider settings). `check` reads them again and writes the outcome into the self-test's
`webStore` step in the report, which the verdict then reads: a watched value that changed makes the step FAIL. It acts
only when the step ran (with `--only` other steps the report keeps `skipped`).

The stores: macOS `~/Library/WebKit/dxtutor-ide/WebsiteData/Default/*/*/LocalStorage/localstorage.sqlite3`; Linux
(WebKitGTK) `~/.local/share/dxtutor-ide/**/*.localstorage`. `DXTUTOR_SELFTEST_STORES` (paths separated by «:», globs
allowed) replaces them, for the tests.
"""
import glob
import hashlib
import json
import os
import sqlite3
import sys

WATCHED = ["dx2.dx-last-folder", "dx2.dx-recent", "dx2.cfg", "dx2.codevEngine", "dx2.codevAcp"]
# per-folder settings, one key per folder: the debugger's (`dbgcfg:<folder>`) and RUN's dev command (`run-dev:<folder>`);
# a self-test run used to leave one for each of its temporary folders
WATCHED_PREFIXES = ["dx2.dbgcfg:", "dx2.run-dev:"]


def watched(key):
    return key in WATCHED or any(key.startswith(p) for p in WATCHED_PREFIXES)
STEP = "webStore"


def store_files():
    spec = os.environ.get("DXTUTOR_SELFTEST_STORES")
    if spec:
        patterns = [p for p in spec.split(":") if p]
    else:
        home = os.path.expanduser("~")
        patterns = [
            os.path.join(home, "Library/WebKit/dxtutor-ide/WebsiteData/Default/*/*/LocalStorage/localstorage.sqlite3"),
            os.path.join(os.environ.get("XDG_DATA_HOME") or os.path.join(home, ".local/share"), "dxtutor-ide/**/*.localstorage"),
        ]
    found = set()
    for p in patterns:
        found.update(f for f in glob.glob(p, recursive=True) if os.path.isfile(f))
    return sorted(found)


def read_store(path):
    """{key: sha256 of the value} for the watched keys of one store; raises when it cannot be read."""
    con = sqlite3.connect("file:" + path + "?mode=ro", uri=True, timeout=5)
    try:
        rows = [r for r in con.execute("SELECT key, value FROM ItemTable").fetchall() if watched(r[0])]
    finally:
        con.close()
    out = {}
    for key, value in rows:
        raw = value if isinstance(value, (bytes, bytearray)) else str(value).encode("utf-8")
        out[key] = hashlib.sha256(raw).hexdigest()
    return out


def snapshot():
    stores = {}
    for f in store_files():
        try:
            stores[f] = read_store(f)
        except sqlite3.Error as e:
            stores[f] = {"error": str(e)}
    return stores


def changes(before, after):
    """The watched keys whose value changed, appeared or went, per store («store: key»)."""
    out = []
    for f in sorted(set(before) | set(after)):
        b, a = before.get(f), after.get(f)
        if b is None:
            out.append(f"{f}: a new store appeared during the run")
            continue
        if a is None or "error" in b or "error" in a:
            continue  # a store that went, or that cannot be read, says nothing about the watched values
        for k in sorted(set(b) | set(a)):
            if b.get(k) != a.get(k):
                what = "appeared" if k not in b else "went" if k not in a else "changed"
                out.append(f"{f}: {k} {what}")
    return out


def check(before_path, report_path):
    with open(report_path, encoding="utf-8") as fh:
        report = json.load(fh)
    steps = report.get("steps") if isinstance(report, dict) else None
    if not isinstance(steps, dict) or STEP not in steps:
        return 0
    value = steps[STEP]
    if isinstance(value, str) and (value.startswith("FAIL") or value.lower().startswith("skipped")):
        return 0
    try:
        with open(before_path, encoding="utf-8") as fh:
            before = json.load(fh)
        changed = changes(before, snapshot())
    except (OSError, ValueError) as e:
        before, changed = {}, [f"the stores were not read before the run, so nothing proves they did not change ({e})"]
    if changed:
        steps[STEP] = (
            "FAIL: the dev app's localStorage: " + "; ".join(changed)
            + " (if your own dev app was open and you changed a setting meanwhile, run it again)"
        )
    else:
        value = value if isinstance(value, dict) else {"page": value}
        keys = sum(len(v) for v in before.values() if "error" not in v)
        value["devAppStores"] = f"{len(before)} read before and after, {keys} watched keys: unchanged" if before else "none on this machine"
        steps[STEP] = value
    with open(report_path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2)
    return 1 if changed else 0


def main(argv):
    if len(argv) == 3 and argv[1] == "snapshot":
        with open(argv[2], "w", encoding="utf-8") as fh:
            json.dump(snapshot(), fh)
        return 0
    if len(argv) == 4 and argv[1] == "check":
        try:
            check(argv[2], argv[3])
        except (OSError, ValueError) as e:
            print(f"selftest-store: {e}", file=sys.stderr)
        return 0
    print(__doc__.strip(), file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
