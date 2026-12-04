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
PATH="$G/dxtutor-fake-agent:$PATH" DXTUTOR_GH="$G/gh" DXTUTOR_SELFTEST="$T/report.json" ./target/debug/dxtutor-ide "$T"
cat "$T/report.json"
echo
git -C "$T" log --all --oneline --graph
