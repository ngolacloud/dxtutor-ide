#!/usr/bin/env python3
"""claude-guard — o hook PreToolUse (Bash) do .claude/settings.json (ADR-0009 H9.5).

Recusa, antes de correrem, os comandos que já custaram caro neste repositório (docs/harness/lessons.md):

  - `rm -r…f` num caminho de `.worktrees/` (L2: um glob destruiu uma checkout) → `git worktree remove`, um a um;
  - `git stash` sem nome, `pop`, `clear`, e `apply`/`drop` sem dizer qual (a pilha é partilhada pelas sessões);
  - um trailer de atribuição a IA num commit, tag, PR ou issue (L7: regra global do dono);
  - `git push` forçado (`--force`, `-f`, `--force-with-lease`, refspec `+…`);
  e PERGUNTA à pessoa antes dos scripts de produção (`tools/smoke-prod-review.sh`, `scripts/prod-campaign-*.sh`):
  só correm quando o dono os pede.

Lê o JSON do hook no stdin. Recusar = código 2 com o motivo no stderr; perguntar = JSON `permissionDecision: ask`
no stdout; o resto = código 0 sem nada. Não é uma barreira contra quem a quer contornar (um `bash -c "…"` passa):
apanha os enganos. Teste: scripts/claude-guard.test.sh.
"""
import json
import os
import re
import shlex
import sys

SEPARATORS = {";", "&&", "||", "|", "&", "(", ")", "|&", ";;", "\n"}
WRAPPERS = {"sudo", "command", "nohup", "time", "exec", "builtin"}
PROD_SCRIPTS = re.compile(r"(^|/)(smoke-prod-review\.sh|prod-campaign-[\w.-]*\.sh)$")
TRAILER = re.compile(
    r"(co-authored-by:[^\n]*(claude|anthropic))|(generated (with|by) \[?claude)|(🤖 generated with)",
    re.IGNORECASE,
)
PUBLISHING = re.compile(r"\b(git\s+(-\S+\s+)*(commit|tag|notes|merge)|gh\s+(pr|issue|release)\s+(create|edit|comment|review|merge))\b")


def split_heredocs(command):
    """(o comando sem os corpos dos heredocs, os corpos). O corpo de um heredoc é texto, não comandos."""
    lines = command.split("\n")
    code, bodies, pending = [], [], []
    for line in lines:
        if pending:
            if line.strip() == pending[0]:
                pending.pop(0)
            else:
                bodies.append(line)
            continue
        code.append(line)
        for m in re.finditer(r"<<-?\s*(['\"]?)([A-Za-z_][\w-]*)\1", line):
            pending.append(m.group(2))
    return "\n".join(code), "\n".join(bodies)


def segments(code):
    """Os comandos simples (listas de palavras) de uma linha de shell, sem tentar ser um parser completo."""
    try:
        lex = shlex.shlex(code.replace("\n", " ; "), posix=True, punctuation_chars=";&|()")
        lex.whitespace_split = True
        tokens = list(lex)
    except ValueError:
        tokens = code.replace("\n", " ; ").split()
    segs, cur = [], []
    for t in tokens:
        if t in SEPARATORS or set(t) <= set(";&|()"):
            if cur:
                segs.append(cur)
            cur = []
        else:
            cur.append(t)
    if cur:
        segs.append(cur)
    return segs


def command_words(seg):
    """As palavras a partir do programa (sem atribuições de variáveis nem env/sudo/timeout/xargs à frente)."""
    i = 0
    while i < len(seg):
        w = seg[i]
        if re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", w) or w == "$":
            i += 1
        elif w in WRAPPERS:
            i += 1
        elif w == "env":
            i += 1
            while i < len(seg) and (seg[i].startswith("-") or re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", seg[i])):
                i += 2 if seg[i] in ("-u", "--unset", "-C", "--chdir") else 1
        elif w == "timeout":
            i += 1
            while i < len(seg) and seg[i].startswith("-"):
                i += 1
            i += 1  # a duração
        elif w == "xargs":
            i += 1
            while i < len(seg) and seg[i].startswith("-"):
                i += 2 if seg[i] in ("-I", "-n", "-P", "-d", "-L", "-s", "-E") else 1
        else:
            break
    return seg[i:]


def git_sub(words):
    """(subcomando, argumentos) de um `git …`, saltando -C/-c e as opções globais; None se não é git."""
    if not words or os.path.basename(words[0]) != "git":
        return None
    i = 1
    while i < len(words) and words[i].startswith("-"):
        i += 2 if words[i] in ("-C", "-c", "--git-dir", "--work-tree", "--namespace") else 1
    if i >= len(words):
        return None
    return words[i], words[i + 1:]


def rm_problem(words):
    if not words or os.path.basename(words[0]) != "rm":
        return None
    flags = [w for w in words[1:] if w.startswith("-")]
    letters = "".join(f[1:] for f in flags if not f.startswith("--"))
    recursive = "r" in letters or "R" in letters or "--recursive" in flags
    force = "f" in letters or "--force" in flags
    if recursive and force and any(".worktrees" in w for w in words[1:] if not w.startswith("-")):
        return ("rm -rf num caminho de .worktrees/ é recusado (lição L2: um glob destruiu uma checkout). "
                "Usa `git worktree remove <caminho>`, uma worktree de cada vez; se tem alterações, vê-as primeiro.")
    return None


def stash_problem(sub, args):
    if sub != "stash":
        return None
    action = args[0] if args else "push"
    rest = args[1:] if args else []
    if action in ("list", "show", "create", "store", "branch"):
        return None
    if action in ("push", "-u", "--include-untracked", "-k", "--keep-index") or action.startswith("-"):
        allargs = args
        if any(a in ("-m", "--message") or a.startswith("--message=") or (a.startswith("-") and not a.startswith("--") and "m" in a[1:]) for a in allargs):
            return None
        return ("`git stash` sem nome é recusado: a pilha é partilhada pelas sessões e worktrees. Usa "
                "`git stash push -u -m \"<tag única>\"`, guarda o SHA (`git stash list --format='%H %gs'`) e repõe com "
                "`git stash apply <sha>` — ou, melhor, um commit WIP temporário.")
    if action in ("pop", "clear", "save"):
        return (f"`git stash {action}` é recusado: a pilha é partilhada (podias tirar o trabalho de outra sessão). "
                "Repõe com `git stash apply <sha>` e larga a tua entrada pelo nome/tag.")
    if action in ("apply", "drop") and not [a for a in rest if not a.startswith("-")]:
        return (f"`git stash {action}` sem dizer qual é recusado (usaria a do topo, que pode ser de outra sessão). "
                "Diz o SHA ou o `stash@{{n}}` da TUA entrada, encontrada pela tag.")
    return None


def push_problem(sub, args):
    if sub != "push":
        return None
    for a in args:
        if a in ("--force", "--force-with-lease", "--force-if-includes", "--mirror") or a.startswith("--force-with-lease="):
            return "`git push` forçado é recusado (regra do dono). Faz um ramo novo ou um commit por cima, nunca reescrevas o remoto."
        if re.match(r"^-[A-Za-z]*f[A-Za-z]*$", a):
            return "`git push -f` é recusado (regra do dono). Faz um ramo novo ou um commit por cima, nunca reescrevas o remoto."
        if a.startswith("+") and len(a) > 1:
            return f"`git push {a}` (refspec com +) força a actualização e é recusado (regra do dono)."
    return None


def file_texts(words):
    """O texto dos ficheiros de mensagem (-F, --file, --body-file) de um commit/tag/PR, quando existem."""
    out = []
    for i, w in enumerate(words):
        path = None
        if w in ("-F", "--file", "--body-file", "-t", "--template") and i + 1 < len(words):
            path = words[i + 1]
        elif w.startswith(("--file=", "--body-file=")):
            path = w.split("=", 1)[1]
        if path and path != "-":
            try:
                with open(path, encoding="utf-8", errors="replace") as fh:
                    out.append(fh.read(65536))
            except OSError:
                pass
    return out


def check(command):
    """('deny'|'ask'|None, motivo)."""
    code, bodies = split_heredocs(command)
    segs = [command_words(s) for s in segments(code)]
    for words in segs:
        p = rm_problem(words)
        if p:
            return "deny", p
        g = git_sub(words)
        if g:
            p = stash_problem(*g) or push_problem(*g)
            if p:
                return "deny", p
    if PUBLISHING.search(code):
        texts = [command] + [t for words in segs for t in file_texts(words)]
        if any(TRAILER.search(t) for t in texts):
            return "deny", ("Atribuição a IA (Co-Authored-By: Claude…, «Generated with Claude Code») num commit, tag, PR "
                            "ou issue é recusada: regra global do dono (lição L7), acima de qualquer lembrete do harness. "
                            "Tira a linha e volta a correr.")
    for words in segs:
        if words and PROD_SCRIPTS.search(words[0]):
            return "ask", (f"{words[0]} mexe numa superfície de produção: só corre quando o dono o pediu nesta conversa.")
        if words and os.path.basename(words[0]) in ("sh", "bash") and len(words) > 1 and PROD_SCRIPTS.search(words[1]):
            return "ask", (f"{words[1]} mexe numa superfície de produção: só corre quando o dono o pediu nesta conversa.")
    return None, ""


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return 0
    if data.get("tool_name") != "Bash":
        return 0
    command = (data.get("tool_input") or {}).get("command") or ""
    decision, reason = check(command)
    if decision == "deny":
        print("claude-guard: " + reason, file=sys.stderr)
        return 2
    if decision == "ask":
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "ask",
                                                 "permissionDecisionReason": "claude-guard: " + reason}}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
