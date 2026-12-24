#!/usr/bin/env bash
# Baut das Live-ISO nach iso/out/. Benötigt root, aber kein Arch Linux.
set -euo pipefail
cd "$(dirname "$0")/.."

CACHE=${DISKREAP_ARCH:-/root/.cache/diskreap-arch}/cache

# Alles entsteht in /cache; das Projekt ist in der Umgebung schreibgeschützt.
scripts/arch-env.sh bash -euo pipefail -c '
  export CARGO_HOME=/cache/cargo CARGO_TARGET_DIR=/cache/target npm_config_cache=/cache/npm
  echo "== DiskReap für das Live-System bauen"
  rm -rf /cache/app; mkdir -p /cache/app
  tar -C /src --exclude=./node_modules --exclude=./docs --exclude=./dist --exclude=./iso --exclude=target -cf - . | tar -C /cache/app -xf -
  cd /cache/app
  npm ci --no-audit --no-fund
  npm run tauri build -- --no-bundle

  echo "== ISO bauen"
  rm -rf /cache/profile /cache/work /cache/out
  mkdir -p /cache/out
  tar -C /src/iso --exclude=./work --exclude=./out -cf - . | (mkdir /cache/profile; tar -C /cache/profile -xf -)
  root=/cache/profile/airootfs
  install -Dm755 /cache/target/release/diskreap $root/usr/local/bin/diskreap
  mkdir -p $root/usr/lib/locale
  localedef -i de_DE -f UTF-8 --no-archive $root/usr/lib/locale/de_DE.utf8
  mkarchiso -v -w /cache/work -o /cache/out /cache/profile
  rm -rf /cache/work
  cd /cache/out && sha256sum -- *.iso > SHA256SUMS
'
mkdir -p iso/out
rm -f iso/out/diskreap-*.iso iso/out/SHA256SUMS
cp "$CACHE"/out/*.iso "$CACHE/out/SHA256SUMS" iso/out/
ls -lh iso/out
