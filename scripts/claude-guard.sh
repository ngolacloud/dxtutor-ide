#!/bin/sh
# O hook PreToolUse (Bash) do .claude/settings.json (ADR-0009 H9.5): a regra vive em claude-guard.py.
# Sem python3 deixa passar (um hook que falha não pode prender o trabalho) e di-lo no stderr.
here=$(dirname "$0")
if command -v python3 >/dev/null 2>&1; then
  exec python3 "$here/claude-guard.py"
fi
echo "claude-guard: python3 não encontrado; a guarda não correu" >&2
exit 0
