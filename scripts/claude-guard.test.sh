#!/usr/bin/env bash
# Prova o scripts/claude-guard.sh (ADR-0009 H9.5): cada caso dá ao hook o JSON que o Claude Code lhe dá e confere o
# veredicto — deny (código 2), ask (JSON com permissionDecision "ask") ou allow (código 0, sem nada no stdout).
set -u
here=$(cd "$(dirname "$0")" && pwd)
guard="$here/claude-guard.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
pass=0
fail=0

json_of() { python3 -c 'import json,sys; print(json.dumps({"tool_name": sys.argv[1], "tool_input": {"command": sys.argv[2]}}))' "$1" "$2"; }

verdict_of() { # stdin = JSON do hook → deny|ask|allow
  local out code
  out=$(sh "$guard" 2>/dev/null)
  code=$?
  if [ "$code" = 2 ]; then echo deny
  elif [ "$code" = 0 ] && printf '%s' "$out" | grep -q '"permissionDecision": "ask"'; then echo ask
  elif [ "$code" = 0 ] && [ -z "$out" ]; then echo allow
  else echo "unexpected(code=$code out=$out)"
  fi
}

check() { # esperado, comando [, ferramenta]
  local want=$1 cmd=$2 tool=${3:-Bash} got
  got=$(json_of "$tool" "$cmd" | verdict_of)
  if [ "$got" = "$want" ]; then pass=$((pass + 1))
  else fail=$((fail + 1)); printf 'FALHOU: esperava %s, deu %s: %s\n' "$want" "$got" "$cmd"
  fi
}

trailer="Co-Authored-By: Claude Opus <noreply@anthropic.com>"
printf 'feat: x\n\n%s\n' "$trailer" > "$tmp/msg-ai"
printf 'feat: x\n\nsem atribuicao\n' > "$tmp/msg-ok"

# L2 — rm -rf em .worktrees/
check deny  'rm -rf .worktrees/old'
check deny  'rm -fr /home/w/repo/.worktrees/*'
check deny  'cd /x && rm -r -f .worktrees/a'
check deny  'sudo env A=1 rm -Rf .worktrees/b'
check deny  'find . -maxdepth 1 | xargs rm -rf .worktrees/c'
check allow 'rm -rf target/debug/old'
check allow 'git worktree remove .worktrees/old'
check allow 'rm .worktrees/notes.txt'

# A pilha partilhada do git stash
check deny  'git stash'
check deny  'git stash push -u'
check deny  'git -C .worktrees/x stash'
check deny  'git stash pop'
check deny  'git stash clear'
check deny  'git stash apply'
check deny  'git stash drop'
check allow 'git stash push -u -m "h9-5 wip"'
check allow 'git stash push --message=tag'
check allow 'git stash list --format="%H %gs"'
check allow 'git stash apply 0123abcd'
check allow 'git stash drop stash@{2}'
check allow 'grep -rn "git stash" docs'

# L7 — atribuição a IA
check deny  "git commit -m \"feat: x

$trailer\""
check deny  "git commit -F - <<'EOF'
feat: x

$trailer
EOF"
check deny  "git commit -F $tmp/msg-ai"
check deny  'gh pr create --title x --body "🤖 Generated with [Claude Code](https://claude.com/claude-code)"'
check allow "git commit -F $tmp/msg-ok"
check allow 'git commit -m "fix: the guard refuses AI attribution lines"'
check allow "echo '$trailer' > /dev/null"

# Push forçado
check deny  'git push --force origin feat/x'
check deny  'git push -f origin feat/x'
check deny  'git push origin +feat/x'
check deny  'git push --force-with-lease origin feat/x'
check deny  'git push -uf origin feat/x'
check allow 'git push -u origin feat/x'
check allow 'git push origin feat/x:feat/x'

# Scripts de produção — pergunta à pessoa
check ask   'tools/smoke-prod-review.sh'
check ask   'sh scripts/prod-campaign-multinode.sh --nodes 3'
check ask   './scripts/prod-campaign-when-idle.sh'
check allow 'cat scripts/prod-campaign-multinode.sh'

# Fora do âmbito
check allow 'rm -rf .worktrees/old' Read
got=$(printf 'isto não é json' | verdict_of)
if [ "$got" = allow ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FALHOU: JSON inválido deu $got"; fi

echo "claude-guard: $pass passaram, $fail falharam"
[ "$fail" = 0 ]
