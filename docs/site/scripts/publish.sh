#!/usr/bin/env bash
# Põe o site já construído (docs/site/.vitepress/dist) no ramo gh-pages, que o GitHub Pages serve. Um commit por
# publicação, sem `--force`: o histórico do ramo diz de que commit veio cada versão. Corre no docs.yml e à mão.
set -euo pipefail
SITE="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$SITE/.vitepress/dist"
[ -f "$DIST/index.html" ] || { echo "publish: falta o build (npm run build em docs/site)" >&2; exit 1; }
cd "$SITE"
FROM="$(git rev-parse --short HEAD)"
W="$(mktemp -d)"
trap 'git worktree remove --force "$W/site" >/dev/null 2>&1 || true' EXIT
if git fetch -q origin gh-pages 2>/dev/null; then
  git worktree add -q --detach "$W/site" FETCH_HEAD
  git -C "$W/site" rm -rqf --ignore-unmatch .
else
  git worktree add -q --detach "$W/site"
  git -C "$W/site" checkout -q --orphan gh-pages-new
  git -C "$W/site" rm -rqf --ignore-unmatch .
fi
cp -R "$DIST/." "$W/site/"
touch "$W/site/.nojekyll"
git -C "$W/site" add -A
if git -C "$W/site" diff --cached --quiet; then echo "publish: nada mudou"; exit 0; fi
git -C "$W/site" commit -qm "docs: site de $FROM"
git -C "$W/site" push -q origin HEAD:refs/heads/gh-pages
echo "publish: gh-pages actualizado a partir de $FROM"
