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
allowed) replaces them, for the tests. The person's local data (the «dataDir» step: the Project base `board.sqlite3`, its
schema version and how many rows it has for temporary folders): macOS `~/Library/Application Support/ao.ngolacloud.dxtutor-ide`,
Linux `~/.local/share/ao.ngolacloud.dxtutor-ide`; `DXTUTOR_SELFTEST_DATA_DIRS` replaces them. The person's config
folder (the «configDir» step: each JSON file by its hash, the granted folders by their temporary ones): on macOS the
same folder, on Linux `~/.config/ao.ngolacloud.dxtutor-ide`; `DXTUTOR_SELFTEST_CONFIG_DIRS` replaces them.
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
# the app's local data (`crate::local_data_dir`): the Project base. The self-test has its own (`DXTUTOR_DATA_DIR`); the
# person's must not be migrated (its schema version) nor get rows for temporary folders (the self-test's projects).
# Not its size or mtime: the person's own dxtutor, open at the same time, writes it for its own folders
DATA_STEP = "dataDir"
DATA_FILES = ["board.sqlite3"]


# the app's config folder (`crate::config_dir`): the self-test has its own (`DXTUTOR_CONFIG_DIR`). Each JSON file at
# its top (the model policy, the language-server overrides and trust, the agent's settings…) by its SHA-256, and the
# granted folders by how many temporary folders they hold (the person's own app adds the folders it opens)
CONFIG_STEP = "configDir"
GRANTS = "granted-folders.json"


def temp_prefixes():
    out = set()
    for t in {os.environ.get("TMPDIR") or "", "/tmp", "/var/tmp"}:
        t = t.rstrip("/")
        if t:
            out.update({t + "/", os.path.realpath(t).rstrip("/") + "/"})
    return sorted(out)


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


def data_files():
    spec = os.environ.get("DXTUTOR_SELFTEST_DATA_DIRS")
    if spec:
        dirs = [d for d in spec.split(":") if d]
    else:
        home = os.path.expanduser("~")
        dirs = [
            os.path.join(home, "Library/Application Support/ao.ngolacloud.dxtutor-ide"),
            os.path.join(os.environ.get("XDG_DATA_HOME") or os.path.join(home, ".local/share"), "ao.ngolacloud.dxtutor-ide"),
        ]
    return [os.path.join(d, f) for d in dirs if os.path.isdir(d) for f in DATA_FILES]


def config_dirs():
    spec = os.environ.get("DXTUTOR_SELFTEST_CONFIG_DIRS")
    if spec:
        return [d for d in spec.split(":") if d]
    home = os.path.expanduser("~")
    return [
        os.path.join(home, "Library/Application Support/ao.ngolacloud.dxtutor-ide"),
        os.path.join(os.environ.get("XDG_CONFIG_HOME") or os.path.join(home, ".config"), "ao.ngolacloud.dxtutor-ide"),
    ]


def read_config():
    """{file: SHA-256 (or, for the granted folders, «N temporary folders»)} for each JSON file of the config folders."""
    out = {}
    for d in config_dirs():
        if not os.path.isdir(d):
            continue
        for name in sorted(os.listdir(d)):
            f = os.path.join(d, name)
            if not name.endswith(".json") or not os.path.isfile(f):
                continue
            try:
                with open(f, "rb") as fh:
                    raw = fh.read()
            except OSError as e:
                out[f] = f"unreadable: {e}"
                continue
            if name == GRANTS:
                try:
                    folders = json.loads(raw).get("folders") or []
                except (ValueError, AttributeError):
                    folders = []
                temp = sum(1 for p in folders if isinstance(p, str) and any(p.startswith(t) for t in temp_prefixes()))
                out[f] = f"{temp} temporary folders"
            else:
                out[f] = hashlib.sha256(raw).hexdigest()
    return out


def read_base(path):
    """"schema N · M rows for temporary folders" of one Project base (read-only)."""
    con = sqlite3.connect("file:" + path + "?mode=ro", uri=True, timeout=5)
    try:
        schema = con.execute("SELECT MAX(version) FROM schema_version").fetchone()[0]
        tables = [r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")]
        like = " OR ".join("root LIKE ?" for _ in temp_prefixes())
        rows = 0
        for t in tables:
            if any(c[1] == "root" for c in con.execute(f'PRAGMA table_info("{t}")')):
                rows += con.execute(f'SELECT COUNT(*) FROM "{t}" WHERE {like}', [p + "%" for p in temp_prefixes()]).fetchone()[0]
    finally:
        con.close()
    return f"schema {schema} · {rows} rows for temporary folders"


def read_data():
    """{file: what `read_base` says} for the person's Project bases ("absent" where there is none)."""
    out = {}
    for f in data_files():
        if not os.path.exists(f):
            out[f] = "absent"
            continue
        try:
            out[f] = read_base(f)
        except sqlite3.Error as e:
            out[f] = f"unreadable: {e}"
    return out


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
    return {"stores": snapshot_stores(), "data": read_data(), "config": read_config()}


def snapshot_stores():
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
    if not isinstance(steps, dict):
        return 0
    try:
        with open(before_path, encoding="utf-8") as fh:
            snap = json.load(fh)
        before, data_before, config_before = snap["stores"], snap["data"], snap["config"]
        missing = None
    except (OSError, ValueError, KeyError, TypeError) as e:
        before, data_before, config_before = {}, {}, {}
        missing = f"nothing was read before the run, so nothing proves it did not change ({e})"
    failed = check_data(steps, data_before, missing)
    failed = check_config(steps, config_before, missing) or failed
    value = steps.get(STEP)
    if STEP not in steps or (isinstance(value, str) and (value.startswith("FAIL") or value.lower().startswith("skipped"))):
        return write(report_path, report, failed)
    changed = [missing] if missing else changes(before, snapshot_stores())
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
    return write(report_path, report, failed or bool(changed))


def check_data(steps, before, missing):
    """The «dataDir» step: the person's Project base and Tasks board, unchanged. True when it fails."""
    value = steps.get(DATA_STEP)
    if DATA_STEP not in steps or (isinstance(value, str) and (value.startswith("FAIL") or value.lower().startswith("skipped"))):
        return False
    after = read_data()
    changed = [missing] if missing else [
        f"{f}: {before.get(f, 'absent')} → {after.get(f, 'absent')}"
        for f in sorted(set(before) | set(after))
        if before.get(f, "absent") != after.get(f, "absent") and not after.get(f, "").startswith("unreadable")
    ]
    if changed:
        steps[DATA_STEP] = (
            "FAIL: the person's Project base: " + "; ".join(changed)
            + " (another self-test from a build without DXTUTOR_DATA_DIR at the same time also does this: run it again)"
        )
        return True
    value = value if isinstance(value, dict) else {"page": value}
    present = [v for v in before.values() if v != "absent"]
    value["devAppData"] = f"{len(present)} base(s) read before and after ({'; '.join(present)}): unchanged" if present else "none on this machine"
    steps[DATA_STEP] = value
    return False


def check_config(steps, before, missing):
    """The «configDir» step: the person's config files, unchanged (only their names in the report). True when it fails."""
    value = steps.get(CONFIG_STEP)
    if CONFIG_STEP not in steps or (isinstance(value, str) and (value.startswith("FAIL") or value.lower().startswith("skipped"))):
        return False
    after = read_config()
    def say(f):
        b, a = before.get(f, "absent"), after.get(f, "absent")
        if os.path.basename(f) == GRANTS and "absent" not in (b, a):
            return f"{f}: {b} → {a}"
        return f"{f} {'appeared' if b == 'absent' else 'went' if a == 'absent' else 'changed'}"
    changed = [missing] if missing else [
        say(f) for f in sorted(set(before) | set(after))
        if before.get(f, "absent") != after.get(f, "absent") and not after.get(f, "").startswith("unreadable")
    ]
    if changed:
        steps[CONFIG_STEP] = (
            "FAIL: the person's config folder: " + "; ".join(changed)
            + " (if you changed a setting in the dxtutor app meanwhile, run it again)"
        )
        return True
    value = value if isinstance(value, dict) else {"page": value}
    value["devAppConfig"] = f"{len(before)} file(s) read before and after: unchanged" if before else "none on this machine"
    steps[CONFIG_STEP] = value
    return False


def write(report_path, report, failed):
    with open(report_path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2, ensure_ascii=False)
    return 1 if failed else 0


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
