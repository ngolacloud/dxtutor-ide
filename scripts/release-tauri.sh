#!/usr/bin/env bash
# O `tauri` do workflow de release (build.yml, `tauriScript` do tauri-action): assina, notariza e assina as
# actualizações QUANDO os segredos existem, e constrói sem eles quando não existem.
#
# Porquê um script: o GitHub passa um segredo que não existe como uma variável VAZIA, e o bundler do Tauri trata
# uma variável vazia como definida (`APPLE_CERTIFICATE=""` tenta importar um certificado vazio e falha). Aqui só
# ficam as que têm valor. Os segredos entram SÓ neste passo (security.md, S2) e nunca se imprimem.
#
#   macOS (Developer ID + notarização pela API do App Store Connect):
#     APPLE_CERTIFICATE (o .p12 em base64), APPLE_CERTIFICATE_PASSWORD, APPLE_SIGNING_IDENTITY,
#     APPLE_API_ISSUER, APPLE_API_KEY (o id da chave), APPLE_API_KEY_P8 (o conteúdo do AuthKey_<id>.p8)
#   Windows (Azure Trusted Signing, pelo `signCommand` que o build.yml acrescenta à configuração):
#     AZURE_CLIENT_ID, AZURE_CLIENT_SECRET, AZURE_TENANT_ID
#   Actualizações (minisign do Tauri; a chave pública vai na configuração):
#     TAURI_SIGNING_PRIVATE_KEY, TAURI_SIGNING_PRIVATE_KEY_PASSWORD
set -euo pipefail

for v in APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD APPLE_SIGNING_IDENTITY APPLE_API_ISSUER APPLE_API_KEY \
  APPLE_API_KEY_P8 AZURE_CLIENT_ID AZURE_CLIENT_SECRET AZURE_TENANT_ID TAURI_SIGNING_PRIVATE_KEY \
  TAURI_SIGNING_PRIVATE_KEY_PASSWORD; do
  if [ -z "${!v:-}" ]; then unset "$v"; fi
done

# a notarização lê a chave da API de um ficheiro: escreve-se fora do repositório, só legível por quem corre
if [ -n "${APPLE_API_KEY_P8:-}" ] && [ -n "${APPLE_API_KEY:-}" ] && [ -n "${APPLE_API_ISSUER:-}" ]; then
  dir="${RUNNER_TEMP:-$(mktemp -d)}/appstoreconnect"
  mkdir -p "$dir"
  umask 077
  printf '%s' "$APPLE_API_KEY_P8" > "$dir/AuthKey_${APPLE_API_KEY}.p8"
  export APPLE_API_KEY_PATH="$dir/AuthKey_${APPLE_API_KEY}.p8"
  trap 'rm -f "$APPLE_API_KEY_PATH"' EXIT
fi
unset APPLE_API_KEY_P8

# um certificado sem identidade, ou o contrário, não assina: melhor parar do que publicar meio assinado
if [ -n "${APPLE_CERTIFICATE:-}" ] && [ -z "${APPLE_SIGNING_IDENTITY:-}" ]; then
  echo "release-tauri: APPLE_CERTIFICATE sem APPLE_SIGNING_IDENTITY" >&2
  exit 1
fi

npx --no-install tauri "$@"
