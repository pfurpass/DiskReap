//! Realistische Beispieldaten für Entwicklung und WSL.

use crate::models::{Disk, DiskKind, Health, LockReason, Partition};

const MIB: u64 = 1024 * 1024;
const GIB: u64 = 1024 * MIB;

pub fn disks() -> Vec<Disk> {
    vec![
        disk(
            "/dev/nvme0n1",
            "Samsung SSD 990 PRO 1TB",
            DiskKind::Nvme,
            1_000_204_886_016,
            Some(41),
            vec![
                part(
                    "/dev/nvme0n1p1",
                    "EFI",
                    "vfat",
                    512 * MIB,
                    64 * MIB,
                    "/boot",
                ),
                part("/dev/nvme0n1p2", "Root", "ext4", 120 * GIB, 47 * GIB, "/"),
                part(
                    "/dev/nvme0n1p3",
                    "Home",
                    "ext4",
                    480 * GIB,
                    212 * GIB,
                    "/home",
                ),
                part(
                    "/dev/nvme0n1p4",
                    "Windows",
                    "ntfs",
                    250 * GIB,
                    138 * GIB,
                    "",
                ),
            ],
        ),
        disk(
            "/dev/sda",
            "Seagate IronWolf 4TB",
            DiskKind::Hdd,
            4_000_787_030_016,
            Some(34),
            vec![part(
                "/dev/sda1",
                "Backups",
                "ext4",
                3000 * GIB,
                1240 * GIB,
                "",
            )],
        ),
        Disk {
            lock: Some(LockReason::BootMedium),
            ..disk(
                "/dev/sdb",
                "SanDisk Ultra Fit 32GB",
                DiskKind::Usb,
                30_765_219_840,
                None,
                vec![
                    part(
                        "/dev/sdb1",
                        "DISKREAP",
                        "iso9660",
                        1400 * MIB,
                        1400 * MIB,
                        "",
                    ),
                    part("/dev/sdb2", "ARCHISO_EFI", "vfat", 180 * MIB, 90 * MIB, ""),
                ],
            )
        },
    ]
}

fn disk(
    path: &str,
    model: &str,
    kind: DiskKind,
    size_bytes: u64,
    temperature_celsius: Option<i32>,
    partitions: Vec<Partition>,
) -> Disk {
    let allocated: u64 = partitions.iter().map(|p| p.size_bytes).sum();
    Disk {
        path: path.into(),
        model: model.into(),
        serial: None,
        kind,
        size_bytes,
        unallocated_bytes: size_bytes - allocated,
        temperature_celsius,
        usb_mbps: None,
        health: Health::Good,
        lock: None,
        in_use: partitions.iter().any(|p| !p.mount_points.is_empty()),
        partitions,
    }
}

fn part(path: &str, label: &str, fs: &str, size: u64, used: u64, mount: &str) -> Partition {
    Partition {
        path: path.into(),
        label: Some(label.into()),
        filesystem: Some(fs.into()),
        uuid: Some(mock_uuid(path, fs)),
        is_efi: fs == "vfat",
        size_bytes: size,
        used_bytes: Some(used),
        mount_points: if mount.is_empty() {
            vec![]
        } else {
            vec![mount.into()]
        },
    }
}

/// Erfundene, aber je Partition stabile UUID im Format des Dateisystems.
fn mock_uuid(path: &str, fs: &str) -> String {
    let hash = path.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |hash, byte| {
        (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3)
    });
    match fs {
        "vfat" => format!("{:04X}-{:04X}", hash >> 48, hash & 0xffff),
        "ntfs" => format!("{hash:016X}"),
        "iso9660" => "2026-12-23-10-00-00-00".into(),
        _ => format!(
            "{:08x}-{:04x}-4{:03x}-a{:03x}-{:012x}",
            hash >> 32,
            hash & 0xffff,
            (hash >> 16) & 0xfff,
            (hash >> 28) & 0xfff,
            hash.rotate_left(23) & 0xffff_ffff_ffff
        ),
    }
}
