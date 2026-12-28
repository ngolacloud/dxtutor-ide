#!/usr/bin/env bash
# Instala o que o build.yml acabou de construir, como a pessoa o faz, e arranca a app. Só para o CI: instala pacotes
# na máquina. No Windows é o install-check.ps1.
set -euo pipefail
[ "${CI:-}" = true ] || { echo "install-check: só no CI (instala pacotes na máquina)" >&2; exit 2; }
fail() { echo "::error::install-check: $*"; exit 1; }

# a linha de comandos responde (o uso sai com o código 2)
answers() {
  local out
  out=$("$@" agent --help 2>&1 || true)
  case "$out" in *"usage: dxtutor-ide agent"*) echo "ok: $1 responde" ;; *) fail "$1 não respondeu: $out" ;; esac
}
# a janela fica aberta: 20 s sem sair
stays() {
  "$@" >/tmp/app.log 2>&1 & local pid=$!
  sleep 20
  kill -0 "$pid" 2>/dev/null || { cat /tmp/app.log; fail "a app saiu ao arrancar"; }
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  echo "ok: a app arranca"
}

case "$(uname -s)" in
Linux)
  sudo apt-get install -y xvfb rpm
  deb=$(ls "$PWD"/target/release/bundle/deb/*.deb)
  sudo apt-get install -y "$deb"
  dpkg -s dxtutor-ide | grep -E '^(Package|Version|Architecture|Depends):'
  answers dxtutor-ide
  stays xvfb-run -a dxtutor-ide
  sudo apt-get remove -y dxtutor-ide
  ! command -v dxtutor-ide || fail "a remoção deixou o programa"
  rpm -qip target/release/bundle/rpm/*.rpm
  rpm -qlp target/release/bundle/rpm/*.rpm | grep -x /usr/bin/dxtutor-ide || fail "o rpm não traz o programa"
  img=$(ls "$PWD"/target/release/bundle/appimage/*.AppImage)
  chmod +x "$img"
  APPIMAGE_EXTRACT_AND_RUN=1 answers "$img"
  ;;
Darwin)
  dmg=$(find "$PWD/target" -maxdepth 6 -path '*/bundle/dmg/*.dmg' | head -1)
  [ -n "$dmg" ] || fail "sem .dmg"
  mnt=$(mktemp -d)
  hdiutil attach -nobrowse -readonly -mountpoint "$mnt" "$dmg"
  ditto "$mnt/dxtutor IDE.app" "/Applications/dxtutor IDE.app"
  hdiutil detach "$mnt"
  app="/Applications/dxtutor IDE.app"
  codesign --verify --deep --strict --verbose=2 "$app"
  codesign -d --entitlements - "$app" 2>/dev/null | grep -q com.apple.security.device.audio-input || fail "a assinatura não leva as permissões"
  bin="$app/Contents/MacOS/dxtutor-ide"
  for a in arm64 x86_64; do lipo -archs "$bin" | grep -qw "$a" || fail "falta $a"; done
  answers "$bin"
  stays "$bin"
  ;;
*) fail "sistema sem prova: $(uname -s)" ;;
esac
