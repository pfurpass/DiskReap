#!/usr/bin/env bash
# Startet das gebaute ISO in QEMU als USB-Stick und macht ein Bildschirmfoto.
#
#   scripts/qemu-run.sh [uefi|bios] [virtio|std] [eintrag]
#
# Als Laufwerk dient eine leere Testdatei, nie ein Laufwerk des Rechners.
# Danach klickt das Skript auf „Ausschalten“ und prüft, dass der Rechner
# ausgeht und das Testlaufwerk unverändert ist. Benötigt root.
set -euo pipefail
cd "$(dirname "$0")/.."

MODE=${1:-uefi} VGA=${2:-virtio} ENTRY=${3:-1}
CACHE=${DISKREAP_ARCH:-/root/.cache/diskreap-arch}/cache
NAME=$MODE-$VGA-$ENTRY
ls iso/out/diskreap-*.iso >/dev/null

scripts/arch-env.sh env "WAIT=${WAIT:-40}" "VISIT=${VISIT:-}" "CLICK=${CLICK:-}" "MEM=${MEM:-4096}" python3 /src/scripts/qemu-test.py "$MODE" "$VGA" "$ENTRY" /cache/qemu
cp "$CACHE/qemu/$NAME.png" iso/out/
echo "Bildschirmfoto: iso/out/$NAME.png"
