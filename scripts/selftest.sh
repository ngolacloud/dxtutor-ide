#!/usr/bin/env sh
# Smoke test: opens a throw-away git repo in the app, checks autosave, commit, gitflow and the terminal,
# writes a JSON report and quits. Needs a display (on a headless Linux box: xvfb-run sh scripts/selftest.sh).
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d)
git -C "$T" init -q -b main
git -C "$T" config user.email selftest@example.com
git -C "$T" config user.name selftest
printf 'fn main() {}\n' > "$T/main.rs"
git -C "$T" add . && git -C "$T" commit -qm "chore: initial"
git -C "$T" branch develop
cargo build -q -p dxtutor-ide
# Multi Co-Dev phase 5: a fake gh for the app's pull requests (never the real GitHub): it logs any call and fails;
# the «autonomy» step checks it was never reached (the gate stays closed without a model)
G=$(mktemp -d)
printf '#!/bin/sh\necho "$@" >> "%s/calls"\nexit 3\n' "$G" > "$G/gh"
chmod +x "$G/gh"
# external agents: a FAKE `claude` (never the real one, which would use the person's account) at the front of the PATH;
# the «agents» step runs only when the claude it finds lives in a dxtutor-fake-agent folder
mkdir -p "$G/dxtutor-fake-agent"
printf '#!/bin/sh\necho "fake agent ready in $(pwd)"\nread line\necho "agent got: $line"\nexit 3\n' > "$G/dxtutor-fake-agent/claude"
chmod +x "$G/dxtutor-fake-agent/claude"
# ADR-0010 A1: a FAKE `gemini` that speaks ACP (`--acp`) and refuses the session until it is «signed in»; with no
# arguments (the catalogue's sign-in for the Gemini CLI) it signs in. It logs every ACP method it gets: the «acpAuth»
# step checks dxtutor never called `authenticate`. Never the real one (the step runs only with this one first)
cat > "$G/dxtutor-fake-agent/gemini.py" <<'PY'
import json, os, sys
here = os.path.dirname(os.path.abspath(__file__))
mark, calls = os.path.join(here, "signed-in"), os.path.join(here, "calls")
if "--acp" not in sys.argv:
    print("fake gemini: signing in to your account")
    open(mark, "w").close()
    print("signed in")
    sys.exit(0)
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
for line in sys.stdin:
    m = json.loads(line)
    meth, mid = m.get("method"), m.get("id")
    with open(calls, "a") as f: f.write(str(meth) + "\n")
    if mid is None: continue
    if meth == "initialize":
        send({"jsonrpc": "2.0", "id": mid, "result": {"protocolVersion": 1, "agentCapabilities": {},
            "authMethods": [{"id": "vendor-login", "name": "Log in with your account"}]}})
    elif meth == "session/new" and os.path.exists(mark):
        send({"jsonrpc": "2.0", "id": mid, "result": {"sessionId": "s1"}})
    elif meth == "session/new":
        send({"jsonrpc": "2.0", "id": mid, "error": {"code": -32000, "message": "Authentication required"}})
    else:
        send({"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": "not in the fake"}})
PY
printf '#!/bin/sh\nexec python3 -I "%s/dxtutor-fake-agent/gemini.py" "$@"\n' "$G" > "$G/dxtutor-fake-agent/gemini"
chmod +x "$G/dxtutor-fake-agent/gemini"
PATH="$G/dxtutor-fake-agent:$PATH" DXTUTOR_GH="$G/gh" DXTUTOR_SELFTEST="$T/report.json" ./target/debug/dxtutor-ide "$T"
cat "$T/report.json"
echo
git -C "$T" log --all --oneline --graph
