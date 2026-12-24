#!/usr/bin/env bash
# Führt einen Befehl in einer abgeschotteten Arch-Umgebung aus, denn mkarchiso
# gibt es nur dort. Beim ersten Aufruf wird sie eingerichtet (rund 7 GB).
#
#   scripts/arch-env.sh <befehl> [argumente…]
#
# Das Projekt liegt darin schreibgeschützt unter /src, /cache bleibt erhalten.
# Laufwerke des Rechners sind nicht sichtbar. Benötigt root.
set -euo pipefail

SRC=$(cd "$(dirname "$0")/.." && pwd)
ENV_DIR=${DISKREAP_ARCH:-/root/.cache/diskreap-arch}
ROOT=$ENV_DIR/root.x86_64
MIRROR=https://geo.mirror.pkgbuild.com
RELEASE_KEY=3E80CA1A8B89F69CBA57D98A76A5EF9054449A5C # Pierre Schmitz, Arch Linux

[[ $EUID -eq 0 ]] || { echo "Bitte als root starten." >&2; exit 1; }

run() {
  unshare --mount --uts --ipc --pid --fork --kill-child --propagation private bash -c '
    set -e
    R=$1 SRC=$2 CACHE=$3; shift 3
    mount --bind "$R" "$R"
    mount -t proc proc "$R/proc"
    mount -t sysfs -o ro sysfs "$R/sys"
    # Eigenes /dev ohne die Laufwerke des Rechners.
    mount -t tmpfs -o mode=755 dev "$R/dev"
    for n in null zero full random urandom tty kvm; do
      [ -e "/dev/$n" ] || continue
      touch "$R/dev/$n"; mount --bind "/dev/$n" "$R/dev/$n"
    done
    mkdir "$R/dev/pts" "$R/dev/shm"
    mount -t devpts -o newinstance,ptmxmode=0666 devpts "$R/dev/pts"
    mount -t tmpfs shm "$R/dev/shm"
    ln -s pts/ptmx "$R/dev/ptmx"; ln -s /proc/self/fd "$R/dev/fd"
    ln -s fd/0 "$R/dev/stdin"; ln -s fd/1 "$R/dev/stdout"; ln -s fd/2 "$R/dev/stderr"
    mount -t tmpfs tmp "$R/tmp"; mount -t tmpfs run "$R/run"
    cat /etc/resolv.conf > "$R/etc/resolv.conf"
    mkdir -p "$R/src" "$R/cache" "$CACHE"
    mount --bind "$SRC" "$R/src"; mount -o remount,ro,bind "$R/src"
    mount --bind "$CACHE" "$R/cache"
    exec chroot "$R" /usr/bin/env -i HOME=/root TERM=dumb LANG=C.UTF-8 \
      PATH=/usr/local/sbin:/usr/local/bin:/usr/bin "$@"
  ' _ "$ROOT" "$SRC" "$ENV_DIR/cache" "$@"
}

if [[ ! -e $ENV_DIR/ready ]]; then
  echo "Richte die Arch-Umgebung in $ENV_DIR ein …" >&2
  dl=$ENV_DIR/dl
  mkdir -p "$dl"
  if [[ ! -d $ROOT ]]; then
    curl -fL --retry 3 -o "$dl/b.tar.zst" "$MIRROR/iso/latest/archlinux-bootstrap-x86_64.tar.zst"
    curl -fsSL --retry 3 -o "$dl/b.sig" "$MIRROR/iso/latest/archlinux-bootstrap-x86_64.tar.zst.sig"
    export GNUPGHOME=$ENV_DIR/gnupg
    mkdir -p -m 700 "$GNUPGHOME"
    gpg --quiet --auto-key-locate clear,wkd --locate-external-key pierre@archlinux.org >/dev/null
    gpg --status-fd 1 --verify "$dl/b.sig" "$dl/b.tar.zst" 2>/dev/null | grep -q "VALIDSIG $RELEASE_KEY" ||
      { echo "Die Signatur des Arch-Archivs ist ungültig." >&2; exit 1; }
    # Erst in einen Nebenordner: Ein Abbruch hinterlässt so keine halbe Umgebung.
    rm -rf "$ENV_DIR/unpack"; mkdir "$ENV_DIR/unpack"
    # Node kann zstd, tar braucht dafür ein eigenes Programm.
    node -e 'require("stream").pipeline(require("fs").createReadStream(process.argv[1]),
      require("zlib").createZstdDecompress(), process.stdout, (e) => { if (e) { console.error(e); process.exit(1); } })' \
      "$dl/b.tar.zst" | tar -xpf - -C "$ENV_DIR/unpack" --numeric-owner --warning=no-unknown-keyword
    mv "$ENV_DIR/unpack/root.x86_64" "$ROOT"
    rm -rf "$ENV_DIR/unpack"
  fi
  run bash -c '
    set -e
    echo "Server = '"$MIRROR"'/\$repo/os/\$arch" > /etc/pacman.d/mirrorlist
    sed -i "s/^CheckSpace/#CheckSpace/; s/^DownloadUser/#DownloadUser/" /etc/pacman.conf
    pacman-key --init; pacman-key --populate archlinux
    pacman -Syu --noconfirm --needed archiso base-devel webkit2gtk-4.1 rust nodejs npm \
      qemu-system-x86 edk2-ovmf' >&2
  touch "$ENV_DIR/ready"
fi

run "$@"
