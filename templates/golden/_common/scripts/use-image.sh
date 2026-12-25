#!/bin/sh
# Points deploy/k8s/app.yaml at an image the `image` workflow published:
#   sh scripts/use-image.sh ghcr.io/__OWNER_LOWER__/__NAME__:sha-…@sha256:…
# Only this project's image, and only by digest: a tag can change under a
# deploy that was already approved.
set -eu
cd "$(dirname "$0")/.."
ref=${1:-}
file=deploy/k8s/app.yaml
if ! printf '%s\n' "$ref" | grep -Eq '^ghcr\.io/__OWNER_LOWER__/__NAME__(:[A-Za-z0-9_.-]+)?@sha256:[0-9a-f]{64}$'; then
  echo "usage: sh scripts/use-image.sh ghcr.io/__OWNER_LOWER__/__NAME__:<tag>@sha256:<digest>" >&2
  exit 2
fi
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
sed "s|^\( *image: \)ghcr\.io/__OWNER_LOWER__/__NAME__[:@].*|\1$ref|" "$file" > "$tmp"
grep -qF "image: $ref" "$tmp" || { echo "no image line for this project in $file" >&2; exit 1; }
cat "$tmp" > "$file"
echo "$file → $ref"
