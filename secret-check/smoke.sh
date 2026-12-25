#!/usr/bin/env bash
# Prova a imagem do `dx-secret-check` como o Job a vai correr: sem root, raiz só de leitura, sem capacidades, com os
# segredos montados como o kubelet os monta. Uso: secret-check/smoke.sh IMAGEM
set -euo pipefail
image="${1:?usage: smoke.sh IMAGE}"
dir=$(mktemp -d)
trap 'rm -r "$dir"' EXIT
pw="hunter2-S3cr3t"

secret() { # NOME CHAVE VALOR: o ficheiro atrás do `..data`, como no cluster
  mkdir -p "$dir/$1/..2026"
  [ -L "$dir/$1/..data" ] || ln -s ..2026 "$dir/$1/..data"
  printf %s "$3" > "$dir/$1/..2026/$2"
  ln -s "..data/$2" "$dir/$1/$2"
}
secret web-env DB_URL "postgres://app:$pw@db.internal:5432/shop"
secret web-env API_KEY "$pw"
secret old-env CACHE_URL "redis://:$pw@gone.invalid:6379"
secret old-env BLANK " "
mkdir "$dir/optional"
chmod -R a+rX "$dir"

check() {
  docker run --rm --read-only --cap-drop=ALL --security-opt no-new-privileges --memory 32m --pids-limit 16 \
    --add-host db.internal:127.0.0.1 -v "$dir:/dxtutor/secrets:ro" "$image" "$@"
}
says() { # SAÍDA-ESPERADA TEXTO-ESPERADO ARGS…
  local want="$1" text="$2" rc=0 out
  shift 2
  out=$(check "$@" 2>&1) || rc=$?
  echo "($rc) $out"
  [ "$rc" = "$want" ] || { echo "expected exit $want"; exit 1; }
  [[ "$out" == *"$text"* ]] || { echo "expected: $text"; exit 1; }
  for leak in "$pw" db.internal gone.invalid; do
    [[ "$out" != *"$leak"* ]] || { echo "it said a value"; exit 1; }
  done
}
[ "$(check --protocol)" = 1 ]
[ "$(docker image inspect -f '{{.Config.User}}' "$image")" = 65532:65532 ]
says 0 '"host":"resolves"' web-env
says 1 '"host":"does_not_resolve"' old-env
says 1 '"nonEmpty":false' old-env/BLANK
says 1 '"exists":false' web-env optional
says 1 '"exists":false' web-env/MISSING
says 2 'usage:' "$pw/../x"
echo "ok: $image"
