#!/usr/bin/env python3
"""The person's own dev app keeps its settings in a WebKit localStorage on disk; the self-test must leave it as it was.

    python3 -I scripts/selftest-store.py snapshot <before.json>
    python3 -I scripts/selftest-store.py check <before.json> <report.json>
    python3 -I scripts/selftest-store.py clear-keychain <dxtutor-selftest-…>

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
same folder, on Linux `~/.config/ao.ngolacloud.dxtutor-ide`; `DXTUTOR_SELFTEST_CONFIG_DIRS` replaces them. The
person's `~/.config/dxtutor` (the «home» step: each file by its hash, the Co-Dev sessions by whether this run is in
one); `DXTUTOR_SELFTEST_USER_DIRS` replaces it.
"""
import glob
import hashlib
import json
import os
import sqlite3
import subprocess
import sys

WATCHED = ["dx2.dx-last-folder", "dx2.dx-recent", "dx2.cfg", "dx2.codevEngine", "dx2.codevAcp"]
# per-folder settings, one key per folder: the debugger's (`dbgcfg:<folder>`) and RUN's dev command (`run-dev:<folder>`);
# a self-test run used to leave one for each of its temporary folders
WATCHED_PREFIXES = ["dx2.dbgcfg:", "dx2.run-dev:"]


# the keys that hold folders (the last one, the recent ones, and the per-folder keys by their name): not compared by
# their value, which another dxtutor open at the same time changes for its own folders, but by whether one of THIS run's
# folders got into them. The others (the providers, the Co-Dev engine) are compared by their hash
FOLDER_KEYS = ["dx2.dx-last-folder", "dx2.dx-recent"]


def watched(key):
    return key in WATCHED or any(key.startswith(p) for p in WATCHED_PREFIXES)


def hashed(key):
    return key in WATCHED and key not in FOLDER_KEYS


def run_folders():
    """This run's own folders (`DXTUTOR_SELFTEST_RUN_FOLDERS`, «:»-separated, from `selftest.sh`), with their real paths."""
    out = set()
    for f in (os.environ.get("DXTUTOR_SELFTEST_RUN_FOLDERS") or "").split(":"):
        f = f.rstrip("/")
        if f:
            out.update({f, os.path.realpath(f)})
    return sorted(out)


def is_ours(path, t0, known):
    """`path` is a folder of this run: inside one of its own folders, or a temporary folder the person's state did not
    know before the run (`known`: the ids read then) that was made during it, or is already gone."""
    if not isinstance(path, str) or not path:
        return False
    path = path.rstrip("/")
    if any(path == r or path.startswith(r + "/") for r in run_folders()):
        return True
    if not any(path.startswith(t) for t in temp_prefixes()) or root_id(path) in known:
        return False
    return t0 > 0 and born_after(path, t0)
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


# the OS keychain (`DXTUTOR_KEYCHAIN_SERVICE`): the person's `dxtutor` entries by account and modification date (never
# a value), the person's providers.json by its hash, and the run's own service, which must be empty at the end
KEYCHAIN_STEP = "keychain"
PERSON_SERVICE = "dxtutor"
RUN_PREFIX = "dxtutor-selftest"


def keychain_entries(service):
    """[«account|modified»] of `service` in the login keychain, or None where it cannot be read without the values
    (only macOS's `security dump-keychain`, which prints no secret without -d). `DXTUTOR_SELFTEST_KEYCHAIN_DUMP` (a
    file with that output) replaces it, for the tests."""
    fake = os.environ.get("DXTUTOR_SELFTEST_KEYCHAIN_DUMP")
    if fake:
        with open(fake, encoding="utf-8") as fh:
            dump = fh.read()
    elif sys.platform == "darwin":
        try:
            dump = subprocess.run(["security", "dump-keychain"], capture_output=True, text=True, timeout=60).stdout
        except (OSError, subprocess.SubprocessError):
            return None
    else:
        return None
    out, item = [], {}
    def flush():
        if item.get("svce") == service:
            out.append(f"{item.get('acct', '')}|{item.get('mdat', '')}")
    for line in dump.splitlines():
        if line.startswith("keychain:"):
            flush()
            item = {}
            continue
        line = line.strip()
        for attr in ("svce", "acct", "mdat"):
            if line.startswith(f'"{attr}"<'):
                value = line.split("=", 1)[1] if "=" in line else ""
                item[attr] = value.strip().strip('"')
    flush()
    return sorted(out)


def providers_file():
    return os.environ.get("DXTUTOR_SELFTEST_PROVIDERS_FILE") or os.path.join(os.path.expanduser("~"), ".config/dxtutor/providers.json")


def read_keychain():
    entries = keychain_entries(PERSON_SERVICE)
    try:
        with open(providers_file(), "rb") as fh:
            providers = hashlib.sha256(fh.read()).hexdigest()
    except FileNotFoundError:
        providers = "absent"
    except OSError as e:
        providers = f"unreadable: {e}"
    return {
        "entries": None if entries is None else hashlib.sha256("\n".join(entries).encode()).hexdigest(),
        "count": None if entries is None else len(entries),
        "providers": providers,
    }


def clear_keychain(service):
    """Empties the run's own service (never one that is not `dxtutor-selftest…`). 0 when it is empty."""
    if not service.startswith(RUN_PREFIX):
        print(f"selftest-store: «{service}» is not a self-test keychain service: not touched", file=sys.stderr)
        return 2
    if os.environ.get("DXTUTOR_SELFTEST_KEYCHAIN_DUMP"):
        return 0
    if sys.platform == "darwin":
        for _ in range(200):
            r = subprocess.run(["security", "delete-generic-password", "-s", service], capture_output=True)
            if r.returncode != 0:
                return 0
        return 1
    try:
        subprocess.run(["secret-tool", "clear", "service", service], capture_output=True, timeout=30)
    except (OSError, subprocess.SubprocessError):
        pass
    return 0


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
                out[f] = {"folders": sorted(root_id(p.rstrip("/")) for p in granted(raw))}
            else:
                out[f] = hashlib.sha256(raw).hexdigest()
    return out


def granted(raw):
    try:
        folders = json.loads(raw).get("folders") or []
    except (ValueError, AttributeError):
        folders = []
    return [p for p in folders if isinstance(p, str)]


def base_roots(path):
    """(schema version, {temporary folder: rows}) of one Project base, read-only."""
    con = sqlite3.connect("file:" + path + "?mode=ro", uri=True, timeout=5)
    try:
        schema = con.execute("SELECT MAX(version) FROM schema_version").fetchone()[0]
        tables = [r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")]
        like = " OR ".join("root LIKE ?" for _ in temp_prefixes())
        roots = {}
        for t in tables:
            if any(c[1] == "root" for c in con.execute(f'PRAGMA table_info("{t}")')):
                q = f'SELECT root, COUNT(*) FROM "{t}" WHERE {like} GROUP BY root'
                for root, n in con.execute(q, [p + "%" for p in temp_prefixes()]):
                    roots[root] = roots.get(root, 0) + n
    finally:
        con.close()
    return schema, roots


def root_id(root):
    return hashlib.sha256(root.encode("utf-8")).hexdigest()[:16]


def read_data():
    """{file: {schema, roots: [id of each temporary folder it has rows for]}} for the person's Project bases (the
    folders by a hash, never their paths); "absent" where there is none."""
    out = {}
    for f in data_files():
        if not os.path.exists(f):
            out[f] = "absent"
            continue
        try:
            schema, roots = base_roots(f)
            out[f] = {"schema": schema, "roots": sorted(root_id(r) for r in roots)}
        except sqlite3.Error as e:
            out[f] = f"unreadable: {e}"
    return out


def born_after(path, t0):
    """The folder was made after `t0` (or is gone): a folder of this run, not one that was there before it."""
    try:
        st = os.stat(path)
    except FileNotFoundError:
        return True
    return getattr(st, "st_birthtime", st.st_ctime) >= t0


def store_rows(path):
    con = sqlite3.connect("file:" + path + "?mode=ro", uri=True, timeout=5)
    try:
        return [r for r in con.execute("SELECT key, value FROM ItemTable").fetchall() if watched(r[0])]
    finally:
        con.close()


def decode(value):
    raw = value if isinstance(value, (bytes, bytearray)) else str(value).encode("utf-8")
    for enc in ("utf-16-le", "utf-8"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            text = ""
    try:
        return json.loads(text)
    except ValueError:
        return text


def store_folders(rows):
    """The folders a store holds: the last one, the recent ones, and those named by a per-folder key."""
    out = []
    for key, value in rows:
        if key in FOLDER_KEYS:
            v = decode(value)
            out.extend([v] if isinstance(v, str) else [p for p in v if isinstance(p, str)] if isinstance(v, list) else [])
        for p in WATCHED_PREFIXES:
            if key.startswith(p):
                out.append(key[len(p):])
    return [f for f in out if f]


def read_store(path):
    """{"keys": {key: sha256 of the value} for the hashed keys, "folders": [id of each folder]} of one store (never a
    value, never a path); raises when it cannot be read."""
    rows = store_rows(path)
    keys = {}
    for key, value in rows:
        if hashed(key):
            raw = value if isinstance(value, (bytes, bytearray)) else str(value).encode("utf-8")
            keys[key] = hashlib.sha256(raw).hexdigest()
    return {"keys": keys, "folders": sorted({root_id(f.rstrip("/")) for f in store_folders(rows)})}


def snapshot():
    import time
    return {"at": time.time(), "stores": snapshot_stores(), "data": read_data(), "config": read_config(), "keychain": read_keychain(), "home": read_home()}


def snapshot_stores():
    stores = {}
    for f in store_files():
        try:
            stores[f] = read_store(f)
        except sqlite3.Error as e:
            stores[f] = {"error": str(e)}
    return stores


def changes(before, t0):
    """What the run did to the stores: a store that appeared, a hashed key that changed, appeared or went, and a folder
    of this run in one of them («store: …»)."""
    out = []
    for f in store_files():
        b = before.get(f)
        if b is None:
            out.append(f"{f}: a new store appeared during the run")
            continue
        if "error" in b:
            continue
        try:
            rows = store_rows(f)
        except sqlite3.Error:
            continue  # a store that cannot be read now says nothing about the watched values
        a = read_store(f)
        for k in sorted(set(b["keys"]) | set(a["keys"])):
            if b["keys"].get(k) != a["keys"].get(k):
                what = "appeared" if k not in b["keys"] else "went" if k not in a["keys"] else "changed"
                out.append(f"{f}: {k} {what}")
        ours = sorted({x.rstrip("/") for x in store_folders(rows) if is_ours(x, t0, set(b["folders"]))})
        if ours:
            out.append(f"{f}: this run's folder(s) in the dev app's folders ({', '.join(ours[:3])})")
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
        before, data_before, config_before, keychain_before = snap["stores"], snap["data"], snap["config"], snap["keychain"]
        missing = None
    except (OSError, ValueError, KeyError, TypeError) as e:
        before, data_before, config_before, keychain_before = {}, {}, {}, {}
        missing = f"nothing was read before the run, so nothing proves it did not change ({e})"
    failed = check_data(steps, data_before, missing, snap.get("at", 0) if not missing else 0)
    failed = check_config(steps, config_before, missing, snap.get("at", 0) if not missing else 0) or failed
    failed = check_keychain(steps, keychain_before, missing) or failed
    failed = check_home(steps, {} if missing else snap.get("home", {}), missing) or failed
    value = steps.get(STEP)
    if STEP not in steps or (isinstance(value, str) and (value.startswith("FAIL") or value.lower().startswith("skipped"))):
        return write(report_path, report, failed)
    changed = [missing] if missing else changes(before, snap.get("at", 0))
    if changed:
        steps[STEP] = (
            "FAIL: the dev app's localStorage: " + "; ".join(changed)
            + " (if your own dev app was open and you changed a setting meanwhile, run it again)"
        )
    else:
        value = value if isinstance(value, dict) else {"page": value}
        keys = sum(len(v["keys"]) for v in before.values() if "error" not in v)
        value["devAppStores"] = (
            f"{len(before)} read before and after: {keys} setting(s) unchanged, none of this run's folders" if before else "none on this machine"
        )
        steps[STEP] = value
    return write(report_path, report, failed or bool(changed))


def check_data(steps, before, missing, t0):
    """The «dataDir» step: the person's Project base neither migrated nor given rows for a temporary folder of this run
    (one it had no rows for, made during the run). Rows the person's own app adds for a folder that was there before —
    an older self-test's folder it reopened — are not this run's. True when it fails."""
    value = steps.get(DATA_STEP)
    if DATA_STEP not in steps or (isinstance(value, str) and (value.startswith("FAIL") or value.lower().startswith("skipped"))):
        return False
    changed = [missing] if missing else []
    if not missing:
        for f in data_files():
            b = before.get(f, "absent")
            if not os.path.exists(f):
                if b != "absent":
                    changed.append(f"{f} went")
                continue
            try:
                schema, roots = base_roots(f)
            except sqlite3.Error:
                continue
            if b == "absent":
                changed.append(f"{f} appeared")
                continue
            if isinstance(b, str):
                continue
            if schema != b.get("schema"):
                changed.append(f"{f}: schema {b.get('schema')} → {schema}")
            old = set(b.get("roots") or [])
            ours = [r for r in roots if is_ours(r, t0, old)]
            if ours:
                changed.append(f"{f}: rows for {len(ours)} temporary folder(s) of this run ({', '.join(sorted(ours)[:3])})")
    if changed:
        steps[DATA_STEP] = (
            "FAIL: the person's Project base: " + "; ".join(changed)
            + " (another self-test from a build without DXTUTOR_DATA_DIR at the same time also does this: run it again)"
        )
        return True
    value = value if isinstance(value, dict) else {"page": value}
    present = [v for v in before.values() if isinstance(v, dict)]
    value["devAppData"] = (
        f"{len(present)} base(s) read before and after: same schema ({', '.join(str(v['schema']) for v in present)}), no rows for this run's folders"
        if present else "none on this machine"
    )
    steps[DATA_STEP] = value
    return False


def check_config(steps, before, missing, t0):
    """The «configDir» step: the person's config files unchanged, and none of this run's folders in the granted ones
    (the person's own app adds the folders it opens). Only file names in the report. True when it fails."""
    value = steps.get(CONFIG_STEP)
    if CONFIG_STEP not in steps or (isinstance(value, str) and (value.startswith("FAIL") or value.lower().startswith("skipped"))):
        return False
    after = read_config()
    changed = [missing] if missing else []
    if not missing:
        for f in sorted(set(before) | set(after)):
            b, a = before.get(f, "absent"), after.get(f, "absent")
            if os.path.basename(f) == GRANTS and isinstance(a, dict):
                with open(f, "rb") as fh:
                    ours = [p for p in granted(fh.read()) if is_ours(p, t0, set(b.get("folders", [])) if isinstance(b, dict) else set())]
                if ours:
                    changed.append(f"{f}: this run's folder(s) granted ({', '.join(ours[:3])})")
                continue
            if b != a and not str(a).startswith("unreadable"):
                changed.append(f"{f} {'appeared' if b == 'absent' else 'went' if a == 'absent' else 'changed'}")
    if changed:
        steps[CONFIG_STEP] = (
            "FAIL: the person's config folder: " + "; ".join(changed)
            + " (if you changed a setting in the dxtutor app meanwhile, run it again)"
        )
        return True
    value = value if isinstance(value, dict) else {"page": value}
    value["devAppConfig"] = f"{len(before)} file(s) read before and after: unchanged, none of this run's folders granted" if before else "none on this machine"
    steps[CONFIG_STEP] = value
    return False


def check_keychain(steps, before, missing):
    """The «keychain» step: the person's entries and providers.json unchanged, the run's service empty."""
    value = steps.get(KEYCHAIN_STEP)
    if KEYCHAIN_STEP not in steps or (isinstance(value, str) and (value.startswith("FAIL") or value.lower().startswith("skipped"))):
        return False
    after = read_keychain()
    changed = [missing] if missing else []
    if not missing:
        if before.get("entries") != after["entries"]:
            changed.append(f"the «{PERSON_SERVICE}» entries changed ({before.get('count')} → {after['count']})")
        if before.get("providers") != after["providers"] and not after["providers"].startswith("unreadable"):
            changed.append(f"{providers_file()} changed")
    run = os.environ.get("DXTUTOR_SELFTEST_KEYCHAIN_RUN", "")
    left = keychain_entries(run) if run else None
    if left:
        changed.append(f"the run's service «{run}» still has {len(left)} entr(ies)")
    if changed:
        steps[KEYCHAIN_STEP] = "FAIL: the keychain: " + "; ".join(changed) + " (if you saved a key in the dxtutor app meanwhile, run it again)"
        return True
    value = value if isinstance(value, dict) else {"page": value}
    entries = "not readable here without the values" if after["entries"] is None else f"{after['count']} «{PERSON_SERVICE}» entr(ies) unchanged"
    value["devAppKeychain"] = f"{entries}; providers.json unchanged" + (f"; the run's service empty" if left == [] else "")
    steps[KEYCHAIN_STEP] = value
    return False


# the person's ~/.config/dxtutor (Co-Dev sessions, trust, MCP, permissions, plugins): the «home» step. The sessions
# are compared by whether one of THIS run's folders is in one (another dxtutor open at the same time writes its own);
# every other file by its hash. providers.json is the «keychain» step's
HOME_STEP = "home"
SESSIONS = "sessions/"


def user_dirs():
    env = os.environ.get("DXTUTOR_SELFTEST_USER_DIRS")
    if env is not None:
        return [d for d in env.split(":") if d]
    out = [os.path.expanduser("~/.config/dxtutor")]
    xdg = os.environ.get("XDG_CONFIG_HOME")
    if xdg and os.path.isabs(xdg) and os.path.join(xdg, "dxtutor") not in out:
        out.append(os.path.join(xdg, "dxtutor"))
    return out


def user_files():
    """{path: (dir, path relative to it)} of every file under the user dirs (links not followed)."""
    out = {}
    for d in user_dirs():
        for root, dirs, files in os.walk(d):
            for f in files:
                full = os.path.join(root, f)
                rel = os.path.relpath(full, d)
                if rel != "providers.json" and os.path.isfile(full) and not os.path.islink(full):
                    out[full] = rel
    return out


def read_home():
    """{file: sha256} of the person's ~/.config/dxtutor files (never their content)."""
    out = {}
    for full in user_files():
        try:
            with open(full, "rb") as fh:
                out[full] = hashlib.sha256(fh.read()).hexdigest()
        except OSError as e:
            out[full] = f"unreadable: {e.strerror}"
    return out


def mentions_run(path):
    try:
        with open(path, "rb") as fh:
            raw = fh.read()
    except OSError:
        return False
    return any(f.encode("utf-8") in raw for f in run_folders())


def check_home(steps, before, missing):
    """The «home» step: the person's ~/.config/dxtutor unchanged, and no session of this run in it. True when it fails."""
    value = steps.get(HOME_STEP)
    if HOME_STEP not in steps or (isinstance(value, str) and (value.startswith("FAIL") or value.lower().startswith("skipped"))):
        return False
    after, rels = read_home(), user_files()
    changed = [missing] if missing else []
    if not missing:
        for f in sorted(set(before) | set(after)):
            b, a = before.get(f, "absent"), after.get(f, "absent")
            if b == a or str(a).startswith("unreadable"):
                continue
            if rels.get(f, "").startswith(SESSIONS) or os.sep + "sessions" + os.sep in f:
                if a != "absent" and mentions_run(f):
                    changed.append(f"{f}: a session of this run")
                continue
            changed.append(f"{f} {'appeared' if b == 'absent' else 'went' if a == 'absent' else 'changed'}")
    if changed:
        steps[HOME_STEP] = (
            "FAIL: the person's HOME: " + "; ".join(changed)
            + " (if you changed a setting in the dxtutor app meanwhile, run it again)"
        )
        return True
    value = value if isinstance(value, dict) else {"page": value}
    value["devAppHome"] = (
        f"{len(before)} file(s) of ~/.config/dxtutor read before and after: unchanged, no session of this run" if before else "nothing in ~/.config/dxtutor on this machine"
    )
    steps[HOME_STEP] = value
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
    if len(argv) == 3 and argv[1] == "clear-keychain":
        return clear_keychain(argv[2])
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
