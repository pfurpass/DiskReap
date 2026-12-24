#!/usr/bin/env bash
# shellcheck disable=SC2034
# archiso-Profil für DiskReap.

iso_name="diskreap"
iso_label="DISKREAP_$(date --date="@${SOURCE_DATE_EPOCH:-$(date +%s)}" +%Y%m)"
iso_publisher="DiskReap"
iso_application="DiskReap Live-System"
iso_version="$(date --date="@${SOURCE_DATE_EPOCH:-$(date +%s)}" +%Y.%m.%d)"
install_dir="diskreap"
bootmodes=('bios.syslinux'
           'uefi.systemd-boot')
pacman_conf="pacman.conf"
airootfs_image_type="squashfs"
airootfs_image_tool_options=('-comp' 'zstd')
file_permissions=(
  ["/usr/local/bin/diskreap"]="0:0:755"
)
