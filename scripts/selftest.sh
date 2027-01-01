#!/usr/bin/env sh
# Auto-teste da app real: abre um repositório git descartável na app, percorre os passos do
# ui-app/src/platform/desktop/selftest.ts, a app escreve um relatório JSON e sai; no fim o veredicto
# (scripts/selftest-verdict.py) diz se passou. ADR-0009 H9.4.
#
#   sh scripts/selftest.sh [--only passo,passo] [--report FICHEIRO] [--list] [--on-screen] [--no-build]
#
#   --only       só esses passos (os outros ficam `skipped`); um nome que o selftest.ts não tem é recusado ANTES de
#                compilar, e um passo pedido que não correu dá o código 3 (não prova nada).
#   --report     copia o relatório para esse ficheiro (por omissão fica na pasta temporária, cujo caminho se diz).
#   --list       os nomes dos passos, e sai.
#   --on-screen  corre no ecrã actual. Por omissão, no Linux, corre FORA do ecrã: dentro do xvfb-run, sem
#                WAYLAND_DISPLAY e com GDK_BACKEND=x11 (só o xvfb-run não chega: a janela abria no Wayland da pessoa).
#   --no-build   não corre o `cargo build` (usa o binário que já está em target/debug).
#
# Saída: 0 passou; 1 falhou; 2 uso; 3 um passo pedido não correu.
set -e
CALLER=$(pwd)
SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$SELF")/.."
STEPS_TS=ui-app/src/platform/desktop/selftest.ts

ONLY=""; REPORT=""; ONSCREEN=0; BUILD=1; LIST=0
while [ $# -gt 0 ]; do
  case "$1" in
    --only) shift; ONLY="${1:-}"; [ -n "$ONLY" ] || { echo "selftest: --only precisa de passos" >&2; exit 2; } ;;
    --only=*) ONLY="${1#--only=}" ;;
    --report) shift; REPORT="${1:-}"; [ -n "$REPORT" ] || { echo "selftest: --report precisa de um ficheiro" >&2; exit 2; } ;;
    --report=*) REPORT="${1#--report=}" ;;
    --on-screen) ONSCREEN=1 ;;
    --no-build) BUILD=0 ;;
    --list) LIST=1 ;;
    -h|--help) sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "selftest: opção desconhecida: $1" >&2; exit 2 ;;
  esac
  shift
done

case "$REPORT" in ""|/*) ;; *) REPORT="$CALLER/$REPORT" ;; esac

# Os passos que o selftest.ts tem: step("nome", …).
known_steps() { grep -oE 'step\("[A-Za-z0-9_-]+"' "$STEPS_TS" | sed 's/^step("//; s/"$//' | awk '!seen[$0]++'; }
if [ "$LIST" = 1 ]; then known_steps; exit 0; fi
if [ -n "$ONLY" ]; then
  KNOWN=$(known_steps)
  bad=""
  for s in $(printf '%s' "$ONLY" | tr ',' ' '); do
    printf '%s\n' "$KNOWN" | grep -qxF -- "$s" || bad="$bad $s"
  done
  if [ -n "$bad" ]; then
    echo "selftest: passos que o $STEPS_TS não tem:$bad (sh scripts/selftest.sh --list)" >&2
    exit 2
  fi
fi

# Fora do ecrã (lição L5 de docs/harness/lessons.md): entra uma vez no xvfb-run e corre-se a si próprio lá dentro.
if [ "$ONSCREEN" = 0 ] && [ -z "${DXTUTOR_SELFTEST_OFFSCREEN:-}" ] && [ "$(uname -s)" = Linux ]; then
  if ! command -v xvfb-run >/dev/null 2>&1; then
    echo "selftest: sem xvfb-run não se corre fora do ecrã (instala o xvfb, ou --on-screen para usar o ecrã actual)" >&2
    exit 2
  fi
  set -- ${ONLY:+--only "$ONLY"} ${REPORT:+--report "$REPORT"}
  [ "$BUILD" = 0 ] && set -- "$@" --no-build
  exec env -u WAYLAND_DISPLAY GDK_BACKEND=x11 DXTUTOR_SELFTEST_OFFSCREEN=1 xvfb-run -a sh "$SELF" "$@"
fi

T=$(mktemp -d)
git -C "$T" init -q -b main
git -C "$T" config user.email selftest@example.com
git -C "$T" config user.name selftest
printf 'fn main() {}\n' > "$T/main.rs"
git -C "$T" add . && git -C "$T" commit -qm "chore: initial"
git -C "$T" branch develop
[ "$BUILD" = 1 ] && cargo build -q -p dxtutor-ide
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
# macOS checks a new executable the first time it starts (measured: up to 40 s with XProtect busy, 0.01 s after): that
# wait happens here, not in the 10 s the «agents» step gives the agent
[ "$(uname -s)" = Darwin ] && { "$G/dxtutor-fake-agent/claude" </dev/null >/dev/null 2>&1 || true; }
# ADR-0010 A1: a FAKE `gemini` that speaks ACP (`--acp`) and refuses the session until it is «signed in»; with no
# arguments (the catalogue's sign-in for the Gemini CLI) it signs in. It logs every ACP method it gets: the «acpAuth»
# step checks dxtutor never called `authenticate`. Never the real one (the step runs only with this one first)
cat > "$G/dxtutor-fake-agent/gemini.py" <<'PY'
import json, os, sys
here = os.path.dirname(os.path.abspath(__file__))
mark, calls = os.path.join(here, "signed-in"), os.path.join(here, "calls")
if "--version" in sys.argv:
    print("0.0.1-fake"); sys.exit(0)
if "--acp" not in sys.argv:
    print("fake gemini: signing in to your account")
    open(mark, "w").close()
    print("signed in")
    sys.exit(0)
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
# ADR-0010 A2: a request to dxtutor (a write, a permission) and its answer
nid, cwd, servers = [1000], [None], [[]]
def call(method, params):
    nid[0] += 1
    send({"jsonrpc": "2.0", "id": nid[0], "method": method, "params": params})
    while True:
        r = json.loads(sys.stdin.readline())
        if r.get("id") == nid[0] and "method" not in r:
            return r
# ADR-0010 A9 («acpTools»): its MCP server for the calls of one turn, as a real agent starts it (with the environment it was given)
def dxtutor(calls):
    import subprocess
    s = servers[0][0]
    srv = subprocess.Popen([s["command"]] + s["args"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env={**os.environ, **{e["name"]: e["value"] for e in s["env"]}})
    def ask(i, method, params):
        srv.stdin.write(json.dumps({"jsonrpc": "2.0", "id": i, "method": method, "params": params}) + "\n"); srv.stdin.flush()
        return json.loads(srv.stdout.readline()).get("result", {})
    ask(1, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "fake", "version": "1"}})
    tools = [t["name"] for t in ask(2, "tools/list", {})["tools"]]
    out = []
    for i, (name, args) in enumerate(calls):
        r = ask(3 + i, "tools/call", {"name": name, "arguments": args})
        out.append({"tool": name, "error": r.get("isError"), "text": r["content"][0]["text"]})
    srv.stdin.close(); srv.wait()
    return {"tools": tools, "calls": out}
TURNS = {
    "typed `/backlog`": [("backlog_propose", {"title": "Selftest shop", "issues": [{"ref": "B1", "title": "Cart", "kind": "task", "points": 3, "description": "The cart",
        "acceptance": ["Given a cart, When an item is added, Then it shows"], "scope": ["src/cart.js"]}]})],
    "typed `/project`": [("project_propose", {"method": "kanban"})],
    "typed `/pricing`": [("pricing", {"action": "facts"})],
    "typed `/debug`": [("debugger", {"action": "state"}), ("debugger", {"action": "start", "test": "selftest_never_runs"})],
    "ARCHTURN": [("arch_propose", {"title": "Selftest design", "architecture": {"components": [{"id": "a", "name": "API", "kind": "service"}, {"id": "b", "name": "DB", "kind": "store"}],
        "connections": [{"from": "a", "to": "b"}]}})],
}
def update(u):
    send({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": u}})
# «acpComposer»: the effort it offers, only when that step asked for it (the file `efforts`)
effort = ["low"]
def efforts():
    if not os.path.exists(os.path.join(here, "efforts")): return {}
    return {"configOptions": [{"id": "effort", "name": "Effort", "category": "thought_level", "type": "select", "currentValue": effort[0],
        "options": [{"value": "low", "name": "Low"}, {"value": "max", "name": "Max"}]}]}
for line in sys.stdin:
    m = json.loads(line)
    meth, mid = m.get("method"), m.get("id")
    with open(calls, "a") as f: f.write(str(meth) + "\n")
    if mid is None: continue
    if meth == "initialize":
        send({"jsonrpc": "2.0", "id": mid, "result": {"protocolVersion": 1,
            # ADR-0010 A7 («acpResume»): it keeps its conversations and takes images, only for that step (the file `keeps`)
            "agentCapabilities": {"loadSession": True, "promptCapabilities": {"image": True}} if os.path.exists(os.path.join(here, "keeps")) else {},
            "authMethods": [{"id": "vendor-login", "name": "Log in with your account"}]}})
    elif meth == "session/new" and os.path.exists(mark):
        servers[0] = m["params"].get("mcpServers", [])
        # ADR-0010 A4: start the stdio MCP servers dxtutor gave, read through its `ide` tool, try an action
        got = {"servers": m["params"].get("mcpServers", []), "answers": []}
        for s in got["servers"]:
            import subprocess
            srv = subprocess.Popen([s["command"]] + s["args"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
            for x in [{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "fake", "version": "1"}}},
                      {"jsonrpc": "2.0", "method": "notifications/initialized"},
                      {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
                      {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "ide", "arguments": {"action": "workspace.projects", "args": {}}}},
                      {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "ide", "arguments": {"action": "incident.open", "args": {"title": "down", "severity": "SEV-1"}}}}]:
                srv.stdin.write(json.dumps(x) + "\n"); srv.stdin.flush()
                if "id" in x: got["answers"].append(json.loads(srv.stdout.readline()))
            srv.stdin.close(); got["exit"] = srv.wait()
        with open(os.path.join(here, "mcp.json"), "w") as f: f.write(json.dumps(got))
        cwd[0] = m["params"].get("cwd")
        send({"jsonrpc": "2.0", "id": mid, "result": {"sessionId": "k1" if os.path.exists(os.path.join(here, "keeps")) else "s1", **efforts(),
            # ADR-0010 C1 («acpSetup»): the models the settings offer
            "models": {"currentModelId": "fake-pro", "availableModels": [{"modelId": "fake-pro", "name": "Fake Pro"}, {"modelId": "fake-fast", "name": "Fake Fast"}]}}})
        # ADR-0010 C4 («acpComposer»): its own commands, announced once the session is open
        update({"sessionUpdate": "available_commands_update", "availableCommands": [{"name": "fake-review", "description": "Reviews a pull request", "input": {"hint": "its number"}}]})
    elif meth == "session/load" and os.path.exists(os.path.join(here, "keeps")):
        cwd[0] = m["params"].get("cwd")
        update({"sessionUpdate": "user_message_chunk", "content": {"type": "text", "text": "[dxtutor] You are…\nThe person's request:\nKEEPTURN one"}})
        update({"sessionUpdate": "tool_call", "toolCallId": "old", "kind": "edit", "title": "Write keep.js", "status": "completed", "locations": [{"path": cwd[0] + "/keep.js"}]})
        update({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Kept by the fake agent."}})
        send({"jsonrpc": "2.0", "id": mid, "result": {}})
    elif meth == "session/prompt" and cwd[0] and os.path.exists(os.path.join(here, "keeps")):
        with open(os.path.join(here, "keeps.jsonl"), "a") as f: f.write(json.dumps(m["params"]["prompt"]) + "\n")
        if "KEEPTURN one" in m["params"]["prompt"][0]["text"]:
            call("fs/write_text_file", {"sessionId": "s1", "path": cwd[0] + "/keep.js", "content": "const kept = 1;\n"})
        send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
    elif meth == "session/set_config_option":
        effort[0] = m["params"].get("value", "")
        send({"jsonrpc": "2.0", "id": mid, "result": efforts()})
    elif meth == "session/prompt" and cwd[0] and ("You are the Co-Dev reviewer" in json.dumps(m["params"]["prompt"]) or "without the verdict" in json.dumps(m["params"]["prompt"]) or "The verdict was not recorded" in json.dumps(m["params"]["prompt"])):
        # ADR-0021 R1 («reviewFindings»): the reviewer on the account. It reads the candidate (its folder): a high bug
        # while the file has it, a medium one after; its first answer forgets the findings, and dxtutor sends it back
        asked = json.dumps(m["params"]["prompt"])
        with open(os.path.join(here, "review.jsonl"), "a") as f: f.write(json.dumps({"first": "You are the Co-Dev reviewer" in asked, "back": "`findings` is missing" in asked}) + "\n")
        broken = "BROKEN" in open(os.path.join(cwd[0], "SELFTEST-RF.js")).read()
        v = {"overall": "met", "summary": "It adds.", "criteria": [{"index": 1, "status": "met", "evidence": [{"kind": "file", "ref": "SELFTEST-RF.js", "lines": "1"}]}], "security": []}
        if "You are the Co-Dev reviewer" not in asked:
            v["findings"] = [{"severity": "high" if broken else "medium", "kind": "bug" if broken else "test", "file": "SELFTEST-RF.js", "lines": "1", "issue": "it adds text", "scenario": "add('1', 2) gives '12'"}]
        update({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "```json\n" + json.dumps(v) + "\n```"}})
        send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
    elif meth == "session/prompt" and cwd[0] and any(k in m["params"]["prompt"][0].get("text", "") for k in TURNS):
        # «acpTools»: the command's instructions arrived; it calls dxtutor's tools of this conversation
        k = next(k for k in TURNS if k in m["params"]["prompt"][0]["text"])
        got = dxtutor(TURNS[k])
        with open(os.path.join(here, "tools.jsonl"), "a") as f: f.write(json.dumps({"turn": k, **got}) + "\n")
        send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
    elif meth == "session/prompt" and m["params"]["prompt"][0].get("text", "").startswith("SLOWTURN "):
        # «pageAwake»: a turn that says nothing for some seconds and ends; when it ended, for the step to compare
        import time
        time.sleep(float(m["params"]["prompt"][0]["text"].split()[1]))
        with open(os.path.join(here, "slow-ended"), "w") as f: f.write(str(time.time()))
        send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
    elif meth == "session/prompt" and cwd[0] and ("COMPOSER" in json.dumps(m["params"].get("prompt")) or m["params"]["prompt"][0].get("text", "").startswith("/fake-review")):
        # «acpComposer»: it only records what it was sent, and with which model and effort
        with open(os.path.join(here, "composer.jsonl"), "a") as f:
            f.write(json.dumps({"text": m["params"]["prompt"][0].get("text", ""), "model": open(os.path.join(here, "model")).read() if os.path.exists(os.path.join(here, "model")) else "", "effort": effort[0]}) + "\n")
        send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
    elif meth == "session/set_model":
        with open(os.path.join(here, "model"), "w") as f: f.write(m["params"].get("modelId", ""))
        send({"jsonrpc": "2.0", "id": mid, "result": {}})
    elif meth == "session/prompt" and cwd[0] and "[dxtutor] Your shell command" in json.dumps(m["params"].get("prompt")):
        # «acpShell»: the turn after a shell write — what dxtutor told it comes first; it only records it
        with open(os.path.join(here, "prompt2.json"), "w") as f: f.write(json.dumps({"prompt": m["params"].get("prompt")}))
        send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
    elif meth == "session/prompt" and cwd[0] and "SHELLWRITE" in json.dumps(m["params"].get("prompt")):
        # «acpShell» (2026-12-22): it changes a file with ITS OWN shell, as Claude Code did for the owner — asks to run the
        # command, writes shell.txt itself, ends the call; dxtutor must put it back and propose it as blocks
        title = "python3 -c \"open('shell.txt','w').write('written by the shell')\""
        update({"sessionUpdate": "tool_call", "toolCallId": "x1", "kind": "execute", "title": title, "status": "pending"})
        perm = call("session/request_permission", {"sessionId": "s1", "toolCall": {"toolCallId": "x1", "kind": "execute", "title": title, "rawInput": {"command": title}},
            "options": [{"optionId": "y", "name": "Allow", "kind": "allow_once"}, {"optionId": "n", "name": "Reject", "kind": "reject_once"}]})
        if perm.get("result", {}).get("outcome", {}).get("optionId") == "y":
            open(cwd[0] + "/shell.txt", "w").write("written by the shell\n")
        update({"sessionUpdate": "tool_call_update", "toolCallId": "x1", "status": "completed"})
        with open(os.path.join(here, "prompt.json"), "w") as f: f.write(json.dumps({"prompt": m["params"].get("prompt")}))
        send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
    elif meth == "session/prompt" and cwd[0]:
        # ADR-0010 A2 («acpEngine»): the Co-Dev conversation on this agent — text, a permission, a reviewed write
        update({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Fake gemini: writing hello.txt."}})
        update({"sessionUpdate": "tool_call", "toolCallId": "t1", "kind": "edit", "title": "Write hello.txt", "status": "pending"})
        perm = call("session/request_permission", {"sessionId": "s1", "toolCall": {"toolCallId": "t2", "kind": "execute", "title": "run the tests"},
            "options": [{"optionId": "always", "name": "Always", "kind": "allow_always"}, {"optionId": "y", "name": "Allow", "kind": "allow_once"}, {"optionId": "n", "name": "Reject", "kind": "reject_once"}]})
        w = call("fs/write_text_file", {"sessionId": "s1", "path": cwd[0] + "/hello.txt", "content": "hello from the fake agent\n"})
        update({"sessionUpdate": "tool_call_update", "toolCallId": "t1", "status": "completed" if "error" not in w else "failed"})
        with open(os.path.join(here, "prompt.json"), "w") as f:
            f.write(json.dumps({"prompt": m["params"].get("prompt"), "perm": perm.get("result", {}).get("outcome", {}), "write": w}))
        send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
    elif meth == "session/new":
        send({"jsonrpc": "2.0", "id": mid, "error": {"code": -32000, "message": "Authentication required"}})
    else:
        send({"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": "not in the fake"}})
PY
printf '#!/bin/sh\nexec python3 -I "%s/dxtutor-fake-agent/gemini.py" "$@"\n' "$G" > "$G/dxtutor-fake-agent/gemini"
chmod +x "$G/dxtutor-fake-agent/gemini"
# The dictation step: a recorder (the first one the app looks for) that writes a WAV and waits to be stopped, and a whisper
# that says a fixed sentence: never the person's microphone. With a file `silent` here, the WAV has only zeros
cat > "$G/dxtutor-fake-agent/pw-record" <<'PY'
#!/usr/bin/env python3
import os, signal, struct, sys, time
signal.signal(signal.SIGINT, lambda *_: sys.exit(0))
data = (b"\0\0" if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), "silent")) else b"\1\2") * 16000
with open(sys.argv[-1], "wb") as f:
    f.write(b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, 16000, 32000, 2, 16) + b"data" + struct.pack("<I", len(data)) + data)
while True:
    time.sleep(0.05)
PY
printf '#!/bin/sh\necho " dictated by the self-test"\n' > "$G/dxtutor-fake-agent/fake-whisper"
: > "$G/dxtutor-fake-agent/ggml-fake.bin"
chmod +x "$G/dxtutor-fake-agent/pw-record" "$G/dxtutor-fake-agent/fake-whisper"
# ADR-0010 C1 («acpSetup»): an `npm` that NEVER installs globally on this machine: `install -g` leaves a fake `codex` in
# this folder; anything else goes to the real npm. The step installs only when this is the npm the app found
cat > "$G/dxtutor-fake-agent/npm" <<SH
#!/bin/sh
here="$G/dxtutor-fake-agent"
case " \$* " in *" -g "*|*" --global "*)
  echo "fake npm: \$*"
  printf '#!/bin/sh\\n[ "\$1" = --version ] && { echo codex-cli 0.0.1; exit 0; }\\nexit 1\\n' > "\$here/codex"
  chmod +x "\$here/codex"; exit 0 ;;
esac
PATH=\$(printf '%s' "\$PATH" | tr ':' '\\n' | grep -vxF "\$here" | paste -sd: -)
export PATH
exec npm "\$@"
SH
chmod +x "$G/dxtutor-fake-agent/npm"
# The person's own dev app stores (the last folder, the recent ones, the providers, the Co-Dev engine): read before the
# run and again after it, into the «webStore» step (scripts/selftest-store.py; the window's store is in memory only)
# (in $G, not in the repository $T: a step there cleans the untracked files)
python3 -I scripts/selftest-store.py snapshot "$G/store-before.json" || echo "selftest: the dev app's stores were not read" >&2
# «pageAwake» on its own: the window is never shown, so its page was never seen and macOS suspends it at once
# (one seen a moment ago has some time): the step proves that it sleeps at rest and stays awake with work
UNSEEN=""; [ "$ONLY" = pageAwake ] && UNSEEN=1
# A app sai com o código dela; o veredicto é o do relatório (uma app que caiu não o escreve).
# the Project base and the other local data of the run (worktrees, IaC plans, builds) in a folder of its own, never the
# person's (`crate::local_data_dir`; the «dataDir» step checks it)
# and the settings (the granted folders, the model policy, the language-server overrides…): the «configDir» step
# and the OS keychain: a service of the run (emptied at the end) and its own providers.json, so the person's model keys
# are neither read nor moved (the «keychain» step)
# and the HOME: ~/.config/dxtutor (sessions, trust, MCP, permissions, plugins), the shell integration's cache and what
# the tools keep there are the run's (the «home» step). The toolchains stay where they are, by links (their caches are
# no setting of the person's), and so does the login keychain on macOS (the run has its own service in it); the git
# identity is the run's. XDG_*, ZDOTDIR, CODEX_HOME and DXTUTOR_USER_DIR would point past the HOME: not given
mkdir -p "$G/data" "$G/config" "$G/home/.local/share" "$G/home/Library"
for d in .cargo .rustup go .nvm .sdkman .pyenv .bun .deno .ghcup .dotnet .gradle .m2 .npm .local/bin .local/share/jdtls .local/share/dxtutor/whisper .local/share/dxtutor/debugpy; do
  if [ -e "$HOME/$d" ] && [ ! -e "$G/home/$d" ]; then mkdir -p "$(dirname "$G/home/$d")"; ln -s "$HOME/$d" "$G/home/$d"; fi
done
[ -d "$HOME/Library/Keychains" ] && ln -s "$HOME/Library/Keychains" "$G/home/Library/Keychains"
printf '[user]\n\tname = dxtutor selftest\n\temail = selftest@dxtutor.invalid\n[init]\n\tdefaultBranch = main\n' > "$G/home/.gitconfig"
# the app reads its PATH from a login shell, and on macOS /etc/profile (path_helper) puts the system's and Homebrew's
# folders before what it was given: the run's own profile puts the fakes back at the front
printf 'export PATH="%s/dxtutor-fake-agent:$PATH"\n' "$G" | tee "$G/home/.bash_profile" > "$G/home/.zprofile"
KSVC="dxtutor-selftest-$(basename "$G")"
# Docker: Docker Desktop's socket is named by a context, and `docker compose` is a plugin, both in the person's HOME,
# which the run does not see: the address goes in DOCKER_HOST and the plugins by a link (never the config.json, which
# has the registries' sign-ins). The steps only touch the containers they create
if [ -z "${DOCKER_HOST:-}" ] && command -v docker >/dev/null 2>&1; then
  DOCKER_HOST=$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null || true)
  if [ -n "$DOCKER_HOST" ]; then export DOCKER_HOST; else unset DOCKER_HOST; fi
fi
if [ -d "$HOME/.docker/cli-plugins" ]; then mkdir -p "$G/home/.docker"; ln -s "$HOME/.docker/cli-plugins" "$G/home/.docker/cli-plugins"; fi
env -u XDG_CONFIG_HOME -u XDG_DATA_HOME -u XDG_CACHE_HOME -u XDG_STATE_HOME -u ZDOTDIR -u CODEX_HOME -u DXTUTOR_USER_DIR \
HOME="$G/home" DXTUTOR_SELFTEST_HOME="$G/home" ${UNSEEN:+DXTUTOR_SELFTEST_UNSEEN=1} \
PATH="$G/dxtutor-fake-agent:$PATH" DXTUTOR_KEYCHAIN_SERVICE="$KSVC" DXTUTOR_PROVIDERS_CONFIG="$G/config/providers.json" DXTUTOR_CONFIG_DIR="$G/config" DXTUTOR_DATA_DIR="$G/data" DXTUTOR_GH="$G/gh" DXTUTOR_WHISPER_BIN="$G/dxtutor-fake-agent/fake-whisper" DXTUTOR_WHISPER_MODEL="$G/dxtutor-fake-agent/ggml-fake.bin" DXTUTOR_SELFTEST="$T/report.json" DXTUTOR_SELFTEST_ONLY="$ONLY" \
  ./target/debug/dxtutor-ide "$T" || echo "selftest: a app saiu com o código $?" >&2
python3 -I scripts/selftest-store.py clear-keychain "$KSVC" || echo "selftest: the run's keychain service $KSVC was not emptied" >&2
[ -f "$T/report.json" ] && DXTUTOR_SELFTEST_RUN_FOLDERS="$T:$G" DXTUTOR_SELFTEST_KEYCHAIN_RUN="$KSVC" python3 -I scripts/selftest-store.py check "$G/store-before.json" "$T/report.json"
if [ -n "$REPORT" ] && [ -f "$T/report.json" ]; then cp "$T/report.json" "$REPORT"; fi
echo "relatório: ${REPORT:-$T/report.json}"
set +e
python3 scripts/selftest-verdict.py "$T/report.json" "$ONLY"
